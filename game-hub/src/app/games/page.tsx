"use client";
import { useEffect, useState, useRef } from "react";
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

export const GamesPage = () => {
  const [games, setGames] = useState<Game[]>([]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState(search);
  const [genre, setGenre] = useState("");
  const [platform, setPlatform] = useState("");
  const [debouncedPlatform, setDebouncedPlatform] = useState(platform);
  const [loading, setLoading] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const limit = 9;

  // Reference to top of page
  const topRef = useRef<HTMLDivElement | null>(null);

  // Debounce the text filters to reduce fetch frequency. The page resets along
  // with them, so typing on a later page doesn't refetch the old filters first
  useEffect(() => {
    if (search === debouncedSearch && platform === debouncedPlatform) return;
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setDebouncedPlatform(platform);
      setPage(1);
    }, 500);
    return () => clearTimeout(handler);
  }, [search, platform, debouncedSearch, debouncedPlatform]);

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
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (genre) params.set("genre", genre);
        if (debouncedPlatform) params.set("platform", debouncedPlatform);

        const data = await apiRequest<GamesResponse>(`/api/games?${params}`);
        if (stale) return;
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
  }, [debouncedSearch, genre, debouncedPlatform, page]);

  const clearFilters = () => {
    setSearch("");
    setDebouncedSearch("");
    setGenre("");
    setPlatform("");
    setDebouncedPlatform("");
    setPage(1);
  };

  return (
    <section ref={topRef} className="min-h-[calc(100vh-4.1rem)] bg-boulder-dark text-foreground">
      <div className="container mx-auto py-8 px-4">
        <h1 className="font-display text-3xl md:text-4xl font-bold text-boulder-gold mb-6">
          Browse Games
        </h1>

        <GameSearch
          search={search}
          setSearch={setSearch}
          genre={genre}
          setGenre={(val) => {
            setGenre(val);
            setPage(1);
          }}
          platform={platform}
          setPlatform={setPlatform}
          clearFilters={clearFilters}
          isSearching={isSearching}
        />

        <GameList games={games} loading={loading} clearFilters={clearFilters} />

        <GamePages page={page} totalPages={totalPages} setPage={setPage} />
      </div>
    </section>
  );
}

export default GamesPage;
