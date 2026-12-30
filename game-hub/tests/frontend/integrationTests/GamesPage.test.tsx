import { render, screen, waitFor, fireEvent, act } from "@testing-library/react";
import "@testing-library/jest-dom";
import { GamesPage } from "@/app/games/page";
import { apiRequest } from "@/helpers/apiRequest";
import toast from "react-hot-toast";

// Mocks
jest.mock("@/helpers/apiRequest");
jest.mock("react-hot-toast", () => ({
  error: jest.fn(),
}));

describe("/games page integration", () => {
  const mockGames = [
    { _id: "1", title: "Elden Ring", genres: ["RPG"], platforms: ["PC"], thumbnailUrl: "", IGDBid: 1 },
    { _id: "2", title: "Celeste", genres: ["Platformer"], platforms: ["Switch"], thumbnailUrl: "", IGDBid: 2 },
  ];

  // Mock scrollIntoView just for this suite
  beforeAll(() => {
    Element.prototype.scrollIntoView = jest.fn();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders initial loading state and then fetched games", async () => {
    (apiRequest as jest.Mock).mockResolvedValueOnce({
      games: mockGames,
      page: 1,
      totalPages: 1,
      total: 2,
      limit: 9,
    });

    render(<GamesPage />);

    // Loading skeleton
    expect(screen.getByText(/browse games/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Elden Ring")).toBeInTheDocument();
      expect(screen.getByText("Celeste")).toBeInTheDocument();
    });
  });

  it("handles search input and triggers new fetch", async () => {
    (apiRequest as jest.Mock).mockResolvedValue({
      games: mockGames,
      page: 1,
      totalPages: 1,
      total: 2,
      limit: 9,
    });

    render(<GamesPage />);

    const searchInput = screen.getByPlaceholderText(/search games/i);
    fireEvent.change(searchInput, { target: { value: "Ring" } });

    await waitFor(() => {
      const calls = (apiRequest as jest.Mock).mock.calls.map((call) => call[0]);
      expect(calls.some((url) => url.includes("search=Ring"))).toBe(true);
    });
  });

  it("shows toast error if apiRequest fails", async () => {
    (apiRequest as jest.Mock).mockRejectedValueOnce(new Error("Network error"));

    render(<GamesPage />);

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("Network error");
    });
  });

  it("shows empty state message when no games found", async () => {
    (apiRequest as jest.Mock).mockResolvedValueOnce({
      games: [],
      page: 1,
      totalPages: 1,
      total: 0,
      limit: 9,
    });

    render(<GamesPage />);

    await waitFor(() => {
      expect(screen.getByText(/no games found/i)).toBeInTheDocument();
    });
  });

  it("scrolls to top when page changes", async () => {
    (apiRequest as jest.Mock).mockResolvedValue({
      games: mockGames,
      page: 1,
      totalPages: 2,
      total: 2,
      limit: 1,
    });

    render(<GamesPage />);

    // Simulate initial fetch
    await waitFor(() => {
      expect(screen.getByText("Elden Ring")).toBeInTheDocument();
    });

    // Simulate page change
    const nextPageButton = screen.getByText(/Next/i);
    fireEvent.click(nextPageButton);

    // Wait for the new page fetch
    await waitFor(() => {
      expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    });
  });

  describe("overlapping and debounced requests", () => {
    const response = (title: string, totalPages = 1) => ({
      games: [{ ...mockGames[0], title }],
      page: 1,
      totalPages,
      total: 1,
      limit: 9,
    });
    const urls = () => (apiRequest as jest.Mock).mock.calls.map((call) => call[0]);
    const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

    beforeEach(() => {
      jest.useFakeTimers();
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    // Requests stay pending until the test settles them by genre
    const mockPendingRequests = () => {
      const pending: Record<string, { resolve: (v: unknown) => void; reject: (e: Error) => void }> = {};
      (apiRequest as jest.Mock).mockImplementation(
        (url: string) =>
          new Promise((resolve, reject) => {
            pending[new URLSearchParams(url.split("?")[1]).get("genre") ?? ""] = { resolve, reject };
          })
      );
      return pending;
    };

    it("ignores a slow earlier response that arrives after a newer one", async () => {
      const pending = mockPendingRequests();
      render(<GamesPage />);
      fireEvent.change(screen.getByLabelText(/genre/i), { target: { value: "Puzzle" } });

      await act(async () => pending["Puzzle"].resolve(response("Newer Game")));
      await act(async () => pending[""].resolve(response("Older Game")));

      expect(screen.getByText("Newer Game")).toBeInTheDocument();
      expect(screen.queryByText("Older Game")).not.toBeInTheDocument();
    });

    it("doesn't show an error from an outdated request", async () => {
      const pending = mockPendingRequests();
      render(<GamesPage />);
      fireEvent.change(screen.getByLabelText(/genre/i), { target: { value: "Puzzle" } });

      await act(async () => pending[""].reject(new Error("Too slow")));

      expect(toast.error).not.toHaveBeenCalled();
    });

    it("sends one request once platform typing pauses", async () => {
      (apiRequest as jest.Mock).mockResolvedValue(response("Elden Ring"));
      render(<GamesPage />);
      await wait(0);

      const input = screen.getByLabelText(/platform/i);
      for (const value of ["P", "PC", "PC "]) {
        fireEvent.change(input, { target: { value } });
        await wait(100);
      }
      expect(urls()).toHaveLength(1);

      await wait(500);
      expect(urls()).toHaveLength(2);
      expect(urls()[1]).toContain("platform=PC");
    });

    it("returns to page 1 with a single request when searching from a later page", async () => {
      (apiRequest as jest.Mock).mockResolvedValue(response("Elden Ring", 3));
      render(<GamesPage />);
      await wait(0);
      fireEvent.click(screen.getByText("Next"));
      await wait(0);

      fireEvent.change(screen.getByPlaceholderText(/search games/i), { target: { value: "Ring" } });
      await wait(500);

      expect(urls()).toHaveLength(3);
      expect(urls()[2]).toContain("page=1");
      expect(urls()[2]).toContain("search=Ring");
    });

    it("clears every filter with a single request", async () => {
      (apiRequest as jest.Mock).mockResolvedValue(response("Elden Ring"));
      render(<GamesPage />);
      fireEvent.change(screen.getByPlaceholderText(/search games/i), { target: { value: "Ring" } });
      fireEvent.change(screen.getByLabelText(/platform/i), { target: { value: "PC" } });
      await wait(500);
      const before = urls().length;

      fireEvent.click(screen.getByText(/clear filters/i));
      await wait(1000);

      expect(urls()).toHaveLength(before + 1);
      expect(urls()[before]).toBe("/api/games?page=1&limit=9");
    });
  });
});
