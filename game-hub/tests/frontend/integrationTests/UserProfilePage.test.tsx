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

describe("viewing someone else's profile", () => {
  it("shows their reviews, including for games outside their library, and no edit button", async () => {
    const game = (_id: string) => ({ _id, title: `Game ${_id}` });
    const review = (id: string) => ({
      _id: `r${id}`, title: `Review of ${id}`, reviewBody: "Text", rating: 8, game: game(id),
    });
    (apiRequest as jest.Mock).mockImplementation(async (url: string) => {
      if (url.includes("/games")) {
        return { userGames: [{ _id: "ug1", status: "Owned", updatedAt: "2026-01-01", game: game("A") }] };
      }
      if (url.includes("/reviews")) return { reviews: [review("A"), review("B"), { ...review("C"), game: null }] };
      return { user: { _id: "u2", username: "someone" } };
    });
    render(<UserProfilePage params={Promise.resolve({ id: "u2" })} />);

    expect(await screen.findByRole("heading", { name: "someone" })).toBeInTheDocument();
    expect(screen.getAllByText(/Review of A/)).toHaveLength(1); // with its game, not repeated below
    expect(screen.getByText("Review of B")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Game B" })).toHaveAttribute("href", "/games/B");
    expect(screen.queryByText("Review of C")).not.toBeInTheDocument(); // game no longer exists
    expect(screen.queryByText(/^(Edit|Add Bio)$/)).not.toBeInTheDocument();
  });
});
