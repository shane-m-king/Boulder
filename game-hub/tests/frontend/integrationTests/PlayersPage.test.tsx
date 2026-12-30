import { render, screen, fireEvent, act, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import PlayersPage from "@/app/players/page";
import { apiRequest } from "@/helpers/apiRequest";

jest.mock("@/helpers/apiRequest");
let mockUser: { id: string } | null;
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: mockUser, loading: false }),
}));
// Like Next.js, re-render when the URL changes through history.replaceState
jest.mock("next/navigation", () => {
  const { useSyncExternalStore } = jest.requireActual("react");
  const listeners = new Set<() => void>();
  const original = globalThis.history.replaceState.bind(globalThis.history);
  globalThis.history.replaceState = (...args) => {
    original(...args);
    listeners.forEach((listener) => listener());
  };
  return {
    useRouter: () => ({ push: jest.fn() }),
    useSearchParams: () =>
      new URLSearchParams(
        useSyncExternalStore(
          (listener: () => void) => {
            listeners.add(listener);
            return () => listeners.delete(listener);
          },
          () => globalThis.location.search
        )
      ),
  };
});

const player = (id: string, extra = {}) => ({
  _id: id, username: `player${id}`, bio: "", isCurrentUser: false, gameCount: 0, reviewCount: 0, ...extra,
});
const requests = () => (apiRequest as jest.Mock).mock.calls.map(([url]) => url as string);

describe("PlayersPage", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { id: "1" };
    window.history.replaceState(null, "", "/players");
    (apiRequest as jest.Mock).mockResolvedValue({
      users: [player("1", { isCurrentUser: true, gameCount: 1, reviewCount: 2 }), player("2", { bio: "Hi!" })],
      totalPages: 3,
    });
  });

  it("lists players with links to their profiles", async () => {
    render(<PlayersPage />);

    const own = await screen.findByRole("link", { name: /player1/ });
    expect(own).toHaveTextContent("(you)");
    expect(own).toHaveTextContent("1 game · 2 reviews");
    const other = screen.getByRole("link", { name: /player2/ });
    expect(other).toHaveAttribute("href", "/profile/2");
    expect(other).toHaveTextContent("Hi!");
    expect(other).not.toHaveTextContent("(you)");
  });

  it("searches once typing pauses, back on page 1, and keeps it in the URL", async () => {
    window.history.replaceState(null, "", "/players?page=2");
    render(<PlayersPage />);
    await screen.findByText("player2");
    expect(requests()[0]).toContain("page=2");

    for (const text of ["b", "bo", "bob"]) {
      fireEvent.change(screen.getByLabelText("Search players"), { target: { value: text } });
    }
    await waitFor(() => expect(requests()).toHaveLength(2));
    expect(requests()[1]).toMatch(/page=1&.*search=bob/);
    expect(window.location.search).toBe("?search=bob");
  });

  it("restores the search from the URL and clears it when the URL is reset", async () => {
    window.history.replaceState(null, "", "/players?search=bob");
    render(<PlayersPage />);
    expect(screen.getByLabelText("Search players")).toHaveValue("bob");
    await screen.findByText("player2");

    await act(async () => window.history.replaceState(null, "", "/players"));
    expect(screen.getByLabelText("Search players")).toHaveValue("");
  });

  it("says so when nobody matches", async () => {
    (apiRequest as jest.Mock).mockResolvedValue({ users: [], totalPages: 0 });
    render(<PlayersPage />);
    expect(await screen.findByText("No players match that search.")).toBeInTheDocument();
  });

  it("asks for nothing when logged out", () => {
    mockUser = null;
    render(<PlayersPage />);
    expect(apiRequest).not.toHaveBeenCalled();
  });
});
