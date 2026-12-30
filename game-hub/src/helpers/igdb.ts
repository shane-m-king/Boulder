import Game from "../models/gameModel";
import SyncState from "../models/syncStateModel";

const PAGE_SIZE = 500; // IGDB's maximum per request
const REQUEST_DELAY_MS = 300; // stays under IGDB's limit of 4 requests per second
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 5;
const SYNC_KEY = "igdb-games";

export interface IgdbGame {
  id: number;
  name?: string;
  summary?: string;
  genres?: { name: string }[];
  platforms?: { name: string }[];
  first_release_date: number;
  cover?: { url?: string };
  rating?: number;
  total_rating?: number;
  total_rating_count?: number;
  hypes?: number;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Retries rate limits, server errors and network failures with backoff;
// other failures (e.g. bad credentials) won't fix themselves, so they throw
const fetchWithRetry = async (url: string, init: RequestInit): Promise<Response> => {
  for (let attempt = 1; ; attempt++) {
    let failure: string;
    try {
      const res = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (res.ok) return res;
      failure = `${res.status} ${res.statusText}`;
      if (res.status !== 429 && res.status < 500) attempt = MAX_ATTEMPTS;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }

    if (attempt >= MAX_ATTEMPTS) {
      throw new Error(`Request to ${new URL(url).hostname} failed: ${failure}`);
    }
    console.warn(`IGDB request failed (${failure}), retrying...`);
    await sleep(1000 * 2 ** (attempt - 1));
  }
};

// Tokens expire after about 60 days, so each run requests its own
const getAccessToken = async (): Promise<string> => {
  const { IGDB_CLIENT_ID, IGDB_CLIENT_SECRET } = process.env;
  if (!IGDB_CLIENT_ID || !IGDB_CLIENT_SECRET) {
    throw new Error("IGDB_CLIENT_ID and IGDB_CLIENT_SECRET must be defined");
  }

  const res = await fetchWithRetry("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: IGDB_CLIENT_ID,
      client_secret: IGDB_CLIENT_SECRET,
      grant_type: "client_credentials",
    }),
  });
  return (await res.json()).access_token;
};

export const formatGame = (game: IgdbGame) => ({
  title: game.name?.trim() || "Untitled",
  summary: game.summary?.trim() || "No summary available.",
  genres: game.genres?.map((g) => g.name) ?? ["Unknown"],
  platforms: game.platforms?.map((p) => p.name) ?? ["Unknown"],
  thumbnailUrl: game.cover?.url?.replace("t_thumb", "t_cover_big") ?? "",
  releaseDate: new Date(game.first_release_date * 1000),
  IGDBrating: game.rating ?? null,
  IGDBtotalRating: game.total_rating ?? null,
  IGDBratingCount: game.total_rating_count ?? null,
  IGDBhypes: game.hypes ?? null,
});

// $type repeats the partial index's condition; without it MongoDB can't use the
// index and scans the whole collection for each game
export const igdbIdFilter = (id: number) => ({ IGDBid: { $eq: id, $type: "number" as const } });

// Matching on IGDBid keeps each game's _id, so libraries and reviews stay linked
export const upsertGames = (games: IgdbGame[]) =>
  Game.bulkWrite(
    games.map((game) => ({
      updateOne: {
        filter: igdbIdFilter(game.id),
        update: { $set: { ...formatGame(game), IGDBid: game.id } },
        upsert: true,
      },
    })),
    { ordered: false }
  );

interface ImportOptions {
  updatedSince?: Date; // only games IGDB has changed since then
  afterId?: number; // resume point: skip games up to this IGDB id
  onPage?: (progress: { lastId: number; processed: number; total: number }) => void;
}

export const importGames = async ({ updatedSince, afterId = 0, onPage }: ImportOptions = {}) => {
  const token = await getAccessToken();
  const filter =
    "first_release_date != null" +
    (updatedSince ? ` & updated_at >= ${Math.floor(updatedSince.getTime() / 1000)}` : "");

  const query = async (endpoint: string, body: string) => {
    const res = await fetchWithRetry(`https://api.igdb.com/v4/${endpoint}`, {
      method: "POST",
      headers: {
        "Client-ID": process.env.IGDB_CLIENT_ID!,
        Authorization: `Bearer ${token}`,
      },
      body,
    });
    await sleep(REQUEST_DELAY_MS);
    return res.json();
  };

  const { count: total } = await query("games/count", `where ${filter} & id > ${afterId};`);
  let lastId = afterId;
  let processed = 0;
  let added = 0;

  // Page by id rather than offset, so games added or changed on IGDB mid-run
  // can't shift the pages and cause others to be skipped
  while (true) {
    const games: IgdbGame[] = await query(
      "games",
      `fields name, summary, genres.name, platforms.name, first_release_date,
        cover.url, rating, total_rating, total_rating_count, hypes;
      where ${filter} & id > ${lastId};
      sort id asc;
      limit ${PAGE_SIZE};`
    );
    if (games.length === 0) break;

    const result = await upsertGames(games);
    added += result.upsertedCount;
    processed += games.length;
    lastId = games[games.length - 1].id;
    onPage?.({ lastId, processed, total });
  }

  return { processed, added };
};

export const getLastSync = async (): Promise<Date | null> =>
  (await SyncState.findOne({ key: SYNC_KEY }))?.lastSyncedAt ?? null;

export const saveLastSync = (lastSyncedAt: Date) =>
  SyncState.updateOne({ key: SYNC_KEY }, { $set: { lastSyncedAt } }, { upsert: true });
