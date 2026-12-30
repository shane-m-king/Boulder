import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import UserProfilePage from "@/app/profile/[id]/page";
import { apiRequest } from "@/helpers/apiRequest";

jest.mock("@/helpers/apiRequest");
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
const mockUser = { id: "u1", username: "tester" };
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));

describe("editing the bio", () => {
  let save: jest.Mock;

  beforeEach(async () => {
    save = jest.fn();
    (apiRequest as jest.Mock).mockImplementation(async (url: string, options?: RequestInit) => {
      if (options?.method === "PATCH") return save();
      if (url.includes("/games")) return { userGames: [] };
      if (url.includes("/reviews")) return { reviews: [] };
      return { user: { _id: "u1", username: "tester", bio: "Old bio" } };
    });
    const params = Promise.resolve({ id: "u1" });
    render(<UserProfilePage params={params} />);
    fireEvent.click(await screen.findByText("Edit"));
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "New bio" } });
  });

  it("stays open with the text when saving fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    save.mockRejectedValue(new Error("Bio must be 200 characters or less"));
    await act(async () => {
      fireEvent.click(screen.getByText("Save"));
    });

    expect(screen.getByRole("textbox")).toHaveValue("New bio");
  });

  it("closes and shows the new bio once saved", async () => {
    save.mockResolvedValue({ user: { _id: "u1", username: "tester", bio: "New bio" } });
    fireEvent.click(screen.getByText("Save"));

    await waitFor(() => expect(screen.queryByRole("textbox")).not.toBeInTheDocument());
    expect(screen.getByText("New bio")).toBeInTheDocument();
  });

  it("discards the changes on cancel", () => {
    fireEvent.click(screen.getByText("Cancel"));
    fireEvent.click(screen.getByText("Edit"));

    expect(screen.getByRole("textbox")).toHaveValue("Old bio");
  });
});
