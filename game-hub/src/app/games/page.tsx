"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiRequest } from "@/helpers/apiRequest";
import toast from "react-hot-toast";
import GameSearch from "../components/GameSearch";
import GameList from "../components/GameList";
import GamePages from "../components/GamePages";

interface Game {
  _id: string;
  title: string;
  genres: string[];
  platforms: string[];
  thumbnailUrl?: string;
}

interface GamesResponse {
  games: Game[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface Filters {
  search: string;
  genre: string;
  platform: string;
  page: number;
}

export const GamesPage = () => {
  // The URL holds the applied filters, so they survive leaving the page and
  // coming back, refreshing, or sharing the link
  const searchParams = useSearchParams();
  const search = searchParams.get("search") ?? "";
  const genre = searchParams.get("genre") ?? "";
  const platform = searchParams.get("platform") ?? "";
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "", 10) || 1);

  // What's typed in the text filters, applied to the URL once typing pauses
  const [searchText, setSearchText] = useState(search);
  const [platformText, setPlatformText] = useState(platform);
  const lastApplied = useRef({ search, platform });

  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 9;

  // Reference to top of page
  const topRef = useRef<HTMLDivElement | null>(null);

  // Replaces the current history entry, so Back leaves the page instead of
  // stepping through every filter change
  const applyFilters = useCallback((filters: Filters) => {
    lastApplied.current = { search: filters.search, platform: filters.platform };
    const params = new URLSearchParams();
    if (filters.search) params.set("search", filters.search);
    if (filters.genre) params.set("genre", filters.genre);
    if (filters.platform) params.set("platform", filters.platform);
    if (filters.page > 1) params.set("page", String(filters.page));
    const query = params.toString();
    window.history.replaceState(null, "", query ? `/games?${query}` : "/games");
  }, []);

  const hasPendingText = searchText !== search || platformText !== platform;
  const applyPendingText = useCallback(() => {
    if (hasPendingText) {
      applyFilters({ search: searchText, genre, platform: platformText, page: 1 });
    }
  }, [hasPendingText, applyFilters, searchText, genre, platformText]);

  // Debounce the text filters to reduce fetch frequency
  useEffect(() => {
    const handler = setTimeout(applyPendingText, 500);
    return () => clearTimeout(handler);
  }, [applyPendingText]);

  // Update the text boxes when the URL changes from outside this page (e.g. the
  // navbar's Games link), but not for our own changes, which could undo typing
  useEffect(() => {
    if (search === lastApplied.current.search && platform === lastApplied.current.platform) return;
    lastApplied.current = { search, platform };
    setSearchText(search);
    setPlatformText(platform);
  }, [search, platform]);

  // Scroll to top when page changes
  useEffect(() => {
  topRef.current?.scrollIntoView({ behavior: "smooth" });
}, [page]);

  // Fetch games whenever filters or page change
  useEffect(() => {
    // Set once a newer request replaces this one, so a slow response can't
    // overwrite newer results
    let stale = false;

    const fetchGames = async () => {
      setIsSearching(true);
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("page", String(page));
        params.set("limit", String(limit));
        if (search) params.set("search", search);
        if (genre) params.set("genre", genre);
        if (platform) params.set("platform", platform);

        const data = await apiRequest<GamesResponse>(`/api/games?${params}`);
        if (stale) return;

        // A saved link can point past the last page if the results have shrunk
        if (page > 1 && page > data.totalPages) {
          applyFilters({ search, genre, platform, page: Math.max(data.totalPages, 1) });
          return;
        }
        setGames(data.games);
        setTotalPages(data.totalPages);
      } catch (err: any) {
        if (!stale) toast.error(err.message || "Failed to fetch games");
      } finally {
        if (!stale) {
          setLoading(false);
          setIsSearching(false);
        }
      }
    };

    fetchGames();
    return () => {
      stale = true;
    };
  }, [search, genre, platform, page, applyFilters]);

  const clearFilters = () => {
    setSearchText("");
    setPlatformText("");
    applyFilters({ search: "", genre: "", platform: "", page: 1 });
  };

  return (
    <section ref={topRef} className="min-h-[calc(100vh-4.1rem)] bg-boulder-dark text-foreground">
      <div className="container mx-auto py-8 px-4">
        <h1 className="font-display text-3xl md:text-4xl font-bold text-boulder-gold mb-6">
          Browse Games
        </h1>

        <GameSearch
          search={searchText}
          setSearch={setSearchText}
          genre={genre}
          setGenre={(val) =>
            applyFilters({ search: searchText, genre: val, platform: platformText, page: 1 })
          }
          platform={platformText}
          setPlatform={setPlatformText}
          clearFilters={clearFilters}
          isSearching={isSearching}
        />

        {/* Applies unfinished typing before a click opens a game, so the timer
            can't change the URL in the middle of that navigation */}
        <div onClickCapture={applyPendingText}>
          <GameList games={games} loading={loading} clearFilters={clearFilters} />
        </div>

        <GamePages
          page={page}
          totalPages={totalPages}
          setPage={(val) => applyFilters({ search, genre, platform, page: val })}
        />
      </div>
    </section>
  );
}

// useSearchParams needs a Suspense boundary for the page to be prerendered
const GamesPageWithSuspense = () => (
  <Suspense>
    <GamesPage />
  </Suspense>
);

export default GamesPageWithSuspense;
