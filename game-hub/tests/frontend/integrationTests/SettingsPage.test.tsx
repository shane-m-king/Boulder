import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import SettingsPage from "@/app/settings/page";
import { apiRequest } from "@/helpers/apiRequest";
import toast from "react-hot-toast";

jest.mock("@/helpers/apiRequest");
jest.mock("next/navigation", () => ({ useRouter: () => ({ replace: jest.fn() }) }));
const mockUser = { id: "u1", username: "tester", email: "t@example.com" };
const mockRefreshUser = jest.fn();
const mockLogout = jest.fn();
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mockUser, loading: false, refreshUser: mockRefreshUser, logout: mockLogout }),
}));

describe("SettingsPage", () => {
  let account: Record<string, unknown>;
  let failWith: string | null;
  const sent = () =>
    (apiRequest as jest.Mock).mock.calls
      .filter(([, options]) => options?.method === "PATCH")
      .map(([, options]) => JSON.parse(options.body));
  const saveButton = () => screen.getByRole("button", { name: "Save Profile" });

  beforeEach(async () => {
    jest.clearAllMocks();
    failWith = null;
    account = { _id: "u1", username: "tester", bio: "Old bio", hiddenFromPlayers: false };
    (apiRequest as jest.Mock).mockImplementation(async (_url: string, options?: RequestInit) => {
      if (options?.method === "PATCH") {
        if (failWith) throw new Error(failWith);
        account = { ...account, ...JSON.parse(options.body as string) };
      }
      return { user: account };
    });
    render(<SettingsPage />);
    await screen.findByLabelText("Username");
  });

  it("saves only what changed, and updates the logged-in name after a rename", async () => {
    expect(saveButton()).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Bio"), { target: { value: "New bio" } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(saveButton()).toBeDisabled());
    expect(mockRefreshUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Username"), { target: { value: " NewName " } });
    fireEvent.click(saveButton());
    await waitFor(() => expect(mockRefreshUser).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual([{ bio: "New bio" }, { username: "newname" }]);
    expect(screen.getByLabelText("Username")).toHaveValue("newname");
  });

  it("keeps what was typed when the name is taken", async () => {
    failWith = "Username already exists";
    fireEvent.change(screen.getByLabelText("Username"), { target: { value: "taken" } });
    fireEvent.click(saveButton());

    await waitFor(() => expect(saveButton()).toBeEnabled());
    expect(screen.getByLabelText("Username")).toHaveValue("taken");
    expect(mockRefreshUser).not.toHaveBeenCalled();
  });

  it("switches visibility straight away, without touching unsaved profile edits", async () => {
    fireEvent.change(screen.getByLabelText("Bio"), { target: { value: "Unsaved" } });
    const toggle = screen.getByLabelText("Show me on the Players page");
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);

    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(sent()).toEqual([{ hiddenFromPlayers: true }]);
    expect(screen.getByLabelText("Bio")).toHaveValue("Unsaved");
  });

  it("leaves the visibility as it was when saving fails", async () => {
    failWith = "Server is down";
    const toggle = screen.getByLabelText("Show me on the Players page");
    fireEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeEnabled());
    expect(toggle).toBeChecked();
  });

  const type = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const lastRequest = () => {
    const [url, options] = (apiRequest as jest.Mock).mock.calls.at(-1);
    return [url, options.method, JSON.parse(options.body)];
  };

  it("changes the email with the current password", async () => {
    const form = screen.getByRole("button", { name: "Update Email" }).closest("form")!;
    expect(screen.getByText("t@example.com")).toBeInTheDocument();
    type("New email", "new@example.com");
    fireEvent.change(form.querySelector("[type=password]")!, { target: { value: "secret1" } });
    fireEvent.click(screen.getByRole("button", { name: "Update Email" }));

    await waitFor(() => expect(mockRefreshUser).toHaveBeenCalled());
    expect(lastRequest()).toEqual([
      "/api/users/u1/email", "PATCH", { email: "new@example.com", currentPassword: "secret1" },
    ]);
    expect(screen.getByLabelText("New email")).toHaveValue("");
  });

  it("changes the password only when both new ones match", async () => {
    const toastError = jest.spyOn(toast, "error");
    fireEvent.change(document.getElementById("settings-current-password")!, { target: { value: "secret1" } });
    type("New password", "secret2");
    type("Repeat new password", "different");
    fireEvent.click(screen.getByRole("button", { name: "Change Password" }));
    expect(toastError).toHaveBeenCalledWith("The new passwords don't match.");
    expect(sent()).toEqual([]);

    type("Repeat new password", "secret2");
    fireEvent.click(screen.getByRole("button", { name: "Change Password" }));
    await waitFor(() => expect(screen.getByLabelText("New password")).toHaveValue(""));
    expect(lastRequest()).toEqual([
      "/api/users/u1/password", "PATCH", { currentPassword: "secret1", newPassword: "secret2" },
    ]);
  });

  it("deletes the account only after the password is confirmed", async () => {
    fireEvent.click(screen.getByRole("button", { name: "Delete Account" }));
    const confirm = () => screen.getByRole("button", { name: "Permanently Delete Account" });
    expect(confirm()).toBeDisabled();
    type("Enter your password to confirm", "wrong");
    (apiRequest as jest.Mock).mockRejectedValueOnce(new Error("Current password is incorrect"));
    fireEvent.click(confirm());
    await waitFor(() => expect(confirm()).toBeEnabled());
    expect(mockLogout).not.toHaveBeenCalled();

    type("Enter your password to confirm", "secret1");
    (apiRequest as jest.Mock).mockResolvedValueOnce(undefined); // the API sends no data back
    fireEvent.click(confirm());
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
    expect(lastRequest()).toEqual(["/api/users/u1", "DELETE", { currentPassword: "secret1" }]);
  });
});
