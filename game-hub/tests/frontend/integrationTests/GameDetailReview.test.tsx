import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import GameCardDetailed from "@/app/components/GameCardDetailed";
import { apiRequest } from "@/helpers/apiRequest";

jest.mock("@/helpers/apiRequest");

let mockUser: { id: string; username: string } | null;
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mockUser }),
}));

const game = {
  _id: "g1",
  title: "Celeste",
  genres: ["Platform"],
  platforms: ["PC"],
  releaseDate: "2018-01-25",
};
const review = (id: string, username: string, title: string) => ({
  _id: id,
  title,
  rating: 9,
  reviewBody: `${title} body`,
  user: { _id: `id-${username}`, username },
});

describe("reviews on the game page", () => {
  let allReviews: ReturnType<typeof review>[];
  let ownReviews: ReturnType<typeof review>[];

  beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { id: "u1", username: "tester" };
    allReviews = [];
    ownReviews = [];

    (apiRequest as jest.Mock).mockImplementation(async (url: string, options?: RequestInit) => {
      if (options?.method === "POST") {
        const body = JSON.parse(options.body as string);
        ownReviews = [review("r1", "tester", body.title)];
        allReviews = [...ownReviews, ...allReviews];
        return { review: ownReviews[0] };
      }
      if (options?.method === "DELETE") {
        const id = url.split("/").pop();
        ownReviews = ownReviews.filter((r) => r._id !== id);
        allReviews = allReviews.filter((r) => r._id !== id);
        return undefined; // the API sends no data back
      }
      if (url === "/api/games/g1") return { game };
      if (url.startsWith("/api/games/g1/reviews?page=")) {
        const page = Number(url.split("page=")[1]);
        return {
          reviews: allReviews.slice((page - 1) * 10, page * 10),
          totalPages: Math.ceil(allReviews.length / 10),
        };
      }
      if (url === "/api/games/g1/reviews?user=u1") return { reviews: ownReviews };
      if (url === "/api/users/u1/games/g1") throw new Error("Not in library");
      return {};
    });
  });

  it("hides the button when logged out", async () => {
    mockUser = null;
    render(<GameCardDetailed gameId="g1" />);

    expect(await screen.findByText("Celeste")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /review/i })).not.toBeInTheDocument();
  });

  it("lets a user review a game that isn't in their library", async () => {
    render(<GameCardDetailed gameId="g1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Write a Review" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Superb" } });
    fireEvent.change(screen.getByLabelText(/rating/i), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("Review"), { target: { value: "Loved it" } });
    fireEvent.click(screen.getByRole("button", { name: "Submit Review" }));

    // The list refreshes, the form closes and the button switches to editing
    expect(await screen.findByText("Superb")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit Your Review" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Title")).not.toBeInTheDocument();
  });

  it("edits the user's review even when it isn't in the visible list", async () => {
    allReviews = [review("r9", "someone", "Another review")];
    ownReviews = [review("r1", "tester", "My review")];
    render(<GameCardDetailed gameId="g1" />);

    fireEvent.click(await screen.findByRole("button", { name: "Edit Your Review" }));
    expect(screen.getByDisplayValue("My review")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Submit Review" }));

    await waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith(
        "/api/reviews/r1",
        expect.objectContaining({ method: "PATCH" })
      )
    );
    await waitFor(() => expect(screen.queryByLabelText("Title")).not.toBeInTheDocument());
  });

  describe("pagination", () => {
    const makeReviews = (count: number) =>
      Array.from({ length: count }, (_, i) => review(`x${i + 1}`, `user${i + 1}`, `Review ${i + 1}`));

    it("hides the page controls when everything fits on one page", async () => {
      allReviews = makeReviews(10);
      render(<GameCardDetailed gameId="g1" />);

      expect(await screen.findByText("Review 10")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Next" })).not.toBeInTheDocument();
    });

    it("moves between pages without reloading the game", async () => {
      allReviews = makeReviews(12);
      render(<GameCardDetailed gameId="g1" />);
      expect(await screen.findByText("Review 1")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Next" }));

      expect(await screen.findByText("Review 12")).toBeInTheDocument();
      expect(screen.queryByText("Review 1")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
      const gameCalls = (apiRequest as jest.Mock).mock.calls.filter(([url]) => url === "/api/games/g1");
      expect(gameCalls).toHaveLength(1);
    });

    it("returns to page 1 to show a review that was just saved", async () => {
      allReviews = makeReviews(12);
      render(<GameCardDetailed gameId="g1" />);
      await screen.findByText("Review 1");
      fireEvent.click(screen.getByRole("button", { name: "Next" }));
      await screen.findByText("Review 12");

      fireEvent.click(screen.getByRole("button", { name: "Write a Review" }));
      fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Superb" } });
      fireEvent.change(screen.getByLabelText(/rating/i), { target: { value: "9" } });
      fireEvent.change(screen.getByLabelText("Review"), { target: { value: "Loved it" } });
      fireEvent.click(screen.getByRole("button", { name: "Submit Review" }));

      expect(await screen.findByText("Superb")).toBeInTheDocument();
      expect(screen.getByText("Review 1")).toBeInTheDocument();
    });

    it("falls back to the last page if reviews were deleted meanwhile", async () => {
      allReviews = makeReviews(12);
      render(<GameCardDetailed gameId="g1" />);
      await screen.findByText("Review 1");

      allReviews = makeReviews(5);
      fireEvent.click(screen.getByRole("button", { name: "Next" }));

      await waitFor(() => expect(screen.queryByText("Review 10")).not.toBeInTheDocument());
      expect(screen.getByText("Review 5")).toBeInTheDocument();
    });
  });

  it("loads the game once even though the login is confirmed later", async () => {
    mockUser = null;
    const { rerender } = render(<GameCardDetailed gameId="g1" />);
    await screen.findByText("Celeste");

    mockUser = { id: "u1", username: "tester" };
    rerender(<GameCardDetailed gameId="g1" />);

    expect(await screen.findByRole("button", { name: "Add to Library" })).toBeInTheDocument();
    const gameCalls = (apiRequest as jest.Mock).mock.calls.filter(([url]) => url === "/api/games/g1");
    expect(gameCalls).toHaveLength(1);
  });

  it("shows the release date IGDB lists, whatever the time zone", async () => {
    const toLocale = jest.spyOn(Date.prototype, "toLocaleDateString");
    render(<GameCardDetailed gameId="g1" />);

    await screen.findByText("Celeste");
    expect(toLocale).toHaveBeenCalledWith(undefined, { timeZone: "UTC" });
    toLocale.mockRestore();
  });

  it("links reviewers to their profiles, unless the account is gone", async () => {
    allReviews = [review("r8", "someone", "One"), { ...review("r9", "x", "Two"), user: null as never }];
    render(<GameCardDetailed gameId="g1" />);

    expect(await screen.findByRole("link", { name: "someone" })).toHaveAttribute(
      "href", "/profile/id-someone"
    );
    expect(screen.getByText("Deleted user").closest("a")).toBeNull();
  });

  describe("deleting", () => {
    const deleteCalls = () =>
      (apiRequest as jest.Mock).mock.calls.filter(([, options]) => options?.method === "DELETE");

    beforeEach(async () => {
      ownReviews = [review("r1", "tester", "My review")];
      allReviews = [...ownReviews, review("r9", "someone", "Another review")];
      render(<GameCardDetailed gameId="g1" />);
      fireEvent.click(await screen.findByRole("button", { name: "Delete Review" }));
    });

    it("removes the review once confirmed and offers to write a new one", async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete" }));

      expect(await screen.findByRole("button", { name: "Write a Review" })).toBeInTheDocument();
      await waitFor(() => expect(screen.queryByText("My review")).not.toBeInTheDocument());
      expect(screen.getByText("Another review")).toBeInTheDocument();
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Delete Review" })).not.toBeInTheDocument();
      expect(deleteCalls()).toEqual([["/api/reviews/r1", { method: "DELETE" }]]);
    });

    it("deletes nothing when cancelled or dismissed with Escape", () => {
      fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Delete Review" }));
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
      expect(deleteCalls()).toHaveLength(0);
    });

    it("keeps the review and the confirmation when deleting fails", async () => {
      jest.spyOn(console, "error").mockImplementation(() => {});
      (apiRequest as jest.Mock).mockRejectedValueOnce(new Error("Server is down"));

      fireEvent.click(screen.getByRole("button", { name: "Delete" }));

      await waitFor(() => expect(screen.getByRole("button", { name: "Delete" })).toBeEnabled());
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Edit Your Review" })).toBeInTheDocument();
    });
  });
});
