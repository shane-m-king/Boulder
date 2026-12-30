"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import toast from "react-hot-toast";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/helpers/apiRequest";
import GamePages from "../components/GamePages";
import ProtectedRoute from "../components/ProtectedRoute";

interface Player {
  _id: string;
  username: string;
  bio?: string;
  isCurrentUser: boolean;
  gameCount: number;
  reviewCount: number;
}

interface PlayersResponse {
  users: Player[];
  totalPages: number;
}

const LIMIT = 12;

const countLabel = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

export const PlayersPage = () => {
  const { user } = useAuth();
  const userId = user?.id;

  // The URL holds the applied search, so it survives opening a profile and
  // coming back (same approach as the Games page)
  const searchParams = useSearchParams();
  const search = searchParams.get("search") ?? "";
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "", 10) || 1);

  const [searchText, setSearchText] = useState(search);
  const lastApplied = useRef(search);
  const [players, setPlayers] = useState<Player[] | null>(null); // null until first loaded
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);

  const applyFilters = useCallback((search: string, page: number) => {
    lastApplied.current = search;
    const params = new URLSearchParams();
    if (search) params.set("search", search);
    if (page > 1) params.set("page", String(page));
    const query = params.toString();
    window.history.replaceState(null, "", query ? `/players?${query}` : "/players");
  }, []);

  const applyPendingText = useCallback(() => {
    if (searchText !== search) applyFilters(searchText, 1);
  }, [searchText, search, applyFilters]);

  // Debounce typing to reduce fetch frequency
  useEffect(() => {
    const handler = setTimeout(applyPendingText, 400);
    return () => clearTimeout(handler);
  }, [applyPendingText]);

  // Follow URL changes from outside this page, e.g. the navbar's Players link
  useEffect(() => {
    if (search === lastApplied.current) return;
    lastApplied.current = search;
    setSearchText(search);
  }, [search]);

  useEffect(() => {
    if (!userId) return;
    // Set once a newer request replaces this one, so a slow response can't
    // overwrite newer results
    let stale = false;

    const fetchPlayers = async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: String(LIMIT),
          sortField: "username",
          sortOrder: "asc",
        });
        if (search) params.set("search", search);

        const data = await apiRequest<PlayersResponse>(`/api/users?${params}`);
        if (stale) return;

        // A saved link can point past the last page if the results have shrunk
        if (page > 1 && page > data.totalPages) {
          applyFilters(search, Math.max(data.totalPages, 1));
          return;
        }
        setPlayers(data.users);
        setTotalPages(data.totalPages);
      } catch (err) {
        if (!stale) toast.error((err instanceof Error && err.message) || "Failed to load players.");
      } finally {
        if (!stale) setLoading(false);
      }
    };

    fetchPlayers();
    return () => {
      stale = true;
    };
  }, [userId, search, page, applyFilters]);

  return (
    <ProtectedRoute>
      <section className="max-w-5xl mx-auto py-10 px-4 text-foreground">
        <h1 className="font-display text-3xl md:text-4xl font-bold text-boulder-gold mb-6">
          Players
        </h1>

        <input
          type="search"
          aria-label="Search players"
          placeholder="Search by username..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          className="w-full sm:max-w-md mb-8 bg-boulder-mid/60 border border-boulder-gold/40 rounded-md px-4 py-2 focus:outline-none focus:ring-2 focus:ring-boulder-gold"
        />

        {!players ? (
          <p className="text-gray-400 italic">
            {loading ? "Loading players..." : "Players couldn't be loaded."}
          </p>
        ) : players.length > 0 ? (
          // Applies unfinished typing before a click opens a profile, so the
          // timer can't change the URL in the middle of that navigation
          <ul
            onClickCapture={applyPendingText}
            className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 transition-opacity ${loading ? "opacity-50" : ""}`}
          >
            {players.map((player) => (
              <li key={player._id}>
                <Link
                  href={`/profile/${player._id}`}
                  className="flex flex-col h-full bg-boulder-mid/50 border border-boulder-gold/20 rounded-xl p-5 hover:border-boulder-gold/60 hover:shadow-lg transition-all"
                >
                  <h2 className="font-display text-lg font-semibold text-boulder-gold break-words">
                    {player.username}
                    {player.isCurrentUser && (
                      <span className="font-body text-xs font-normal text-gray-400"> (you)</span>
                    )}
                  </h2>
                  <p className="text-sm text-gray-300 my-2 line-clamp-2 break-words">
                    {player.bio?.trim() || <span className="italic text-gray-500">No bio yet.</span>}
                  </p>
                  <p className="mt-auto text-xs text-gray-400">
                    {countLabel(player.gameCount, "game")} · {countLabel(player.reviewCount, "review")}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-gray-400 italic">No players match that search.</p>
        )}

        {totalPages > 1 && (
          <GamePages
            page={page}
            totalPages={totalPages}
            setPage={(newPage) => applyFilters(search, newPage)}
          />
        )}
      </section>
    </ProtectedRoute>
  );
};

// useSearchParams needs a Suspense boundary for the page to be prerendered
const PlayersPageWithSuspense = () => (
  <Suspense>
    <PlayersPage />
  </Suspense>
);

export default PlayersPageWithSuspense;
