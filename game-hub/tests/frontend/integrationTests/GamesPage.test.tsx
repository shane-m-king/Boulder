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

// Like Next, re-render when the URL changes through the History API
jest.mock("next/navigation", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  const { window } = globalThis; // jest.mock factories can't use the global directly
  const listeners = new Set<() => void>();
  const replaceState = window.history.replaceState.bind(window.history);
  window.history.replaceState = (...args) => {
    replaceState(...args);
    listeners.forEach((notify) => notify());
  };
  const subscribe = (notify: () => void) => {
    listeners.add(notify);
    return () => listeners.delete(notify);
  };
  return {
    useSearchParams: () =>
      new URLSearchParams(useSyncExternalStore(subscribe, () => window.location.search)),
  };
});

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
    window.history.replaceState(null, "", "/games");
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

  describe("filters in the URL", () => {
    const respondWith = (totalPages: number) =>
      (apiRequest as jest.Mock).mockResolvedValue({ games: mockGames, page: 1, totalPages, total: 2, limit: 9 });
    const lastUrl = () => (apiRequest as jest.Mock).mock.calls.at(-1)[0];

    it("restores search, filters and page after leaving and coming back", async () => {
      respondWith(5);
      const { unmount } = render(<GamesPage />);
      fireEvent.change(screen.getByLabelText(/genre/i), { target: { value: "Puzzle" } });
      fireEvent.change(screen.getByPlaceholderText(/search games/i), { target: { value: "Ring & Co" } });
      fireEvent.change(screen.getByLabelText(/platform/i), { target: { value: "PC" } });
      await waitFor(() => expect(window.location.search).toContain("search="));
      fireEvent.click(await screen.findByRole("button", { name: "3" }));
      await waitFor(() => expect(window.location.search).toContain("page=3"));
      unmount();
      (apiRequest as jest.Mock).mockClear();

      render(<GamesPage />);

      expect(await screen.findByText("Elden Ring")).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/search games/i)).toHaveValue("Ring & Co");
      expect(screen.getByLabelText(/genre/i)).toHaveValue("Puzzle");
      expect(screen.getByLabelText(/platform/i)).toHaveValue("PC");
      expect(apiRequest).toHaveBeenCalledTimes(1);
      expect(Object.fromEntries(new URLSearchParams(lastUrl().split("?")[1]))).toEqual({
        page: "3", limit: "9", search: "Ring & Co", genre: "Puzzle", platform: "PC",
      });
    });

    it("clears the boxes when the URL is reset from outside the page", async () => {
      respondWith(1);
      window.history.replaceState(null, "", "/games?search=Ring");
      render(<GamesPage />);
      await screen.findByText("Elden Ring");

      await act(async () => window.history.replaceState(null, "", "/games"));

      expect(screen.getByPlaceholderText(/search games/i)).toHaveValue("");
      expect(lastUrl()).toBe("/api/games?page=1&limit=9");
    });

    it("moves to the last page when the URL points past it", async () => {
      respondWith(2);
      window.history.replaceState(null, "", "/games?page=50");
      render(<GamesPage />);

      await waitFor(() => expect(window.location.search).toBe("?page=2"));
      expect(await screen.findByText("Elden Ring")).toBeInTheDocument();
    });

    it("applies unfinished typing when a game is clicked", async () => {
      respondWith(1);
      render(<GamesPage />);
      const game = await screen.findByText("Elden Ring");
      fireEvent.change(screen.getByPlaceholderText(/search games/i), { target: { value: "Ring" } });

      await act(async () => {
        fireEvent.click(game);
      });

      expect(window.location.search).toBe("?search=Ring");
    });
  });
});
