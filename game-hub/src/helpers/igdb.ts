import Game from "../models/gameModel";
import Review from "../models/reviewModel";
import UserGame from "../models/userGameModel";
import SyncState from "../models/syncStateModel";
import {
  SIGNALS,
  SIGNAL_SIZE,
  buildSearchTerms,
  combineSignals,
  normalizeName,
  scoreGame,
  type ScorableGame,
} from "./gameRanking";

const PAGE_SIZE = 500; // IGDB's maximum per request
const REQUEST_DELAY_MS = 300; // stays under IGDB's limit of 4 requests per second
const REQUEST_TIMEOUT_MS = 30_000;
const MAX_ATTEMPTS = 5;
const SYNC_KEY = "igdb-games";
const SCORE_BATCH_SIZE = 1000;
const MAX_REMOVED_SHARE = 0.02; // of all games, in one cleanup

// Ranked below main games. Remakes, remasters and ports count as main games
const SECONDARY_TYPES = new Set([
  "Mod", "DLC", "Expansion", "Bundle", "Pack / Addon", "Update", "Fork", "Season",
]);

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
  alternative_names?: { name?: string }[];
  game_type?: { type?: string };
  version_parent?: number; // set on special editions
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

const buildSearchFields = (game: IgdbGame) => {
  const title = normalizeName(game.name ?? "");
  const nicknames = new Set(game.alternative_names?.map(({ name }) => normalizeName(name ?? "")));
  nicknames.delete("");
  nicknames.delete(title);
  return {
    nicknames: [...nicknames],
    searchTerms: buildSearchTerms([
      game.name ?? "",
      ...(game.alternative_names ?? []).map(({ name }) => name ?? ""),
    ]),
    isSecondary: !!game.version_parent || SECONDARY_TYPES.has(game.game_type?.type ?? ""),
  };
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
  ...buildSearchFields(game),
});

// $type repeats the partial index's condition; without it MongoDB can't use the
// index and scans the whole collection for each game
export const igdbIdFilter = (id: number) => ({ IGDBid: { $eq: id, $type: "number" as const } });

// How popular games are right now, 0-1 by IGDB id
type Trending = Map<number, number>;

// Matching on IGDBid keeps each game's _id, so libraries and reviews stay linked
export const upsertGames = (games: IgdbGame[], trending: Trending = new Map()) =>
  Game.bulkWrite(
    games.map((game) => {
      const fields = formatGame(game);
      const scores = scoreGame(fields, trending.get(game.id));
      return {
        updateOne: {
          filter: igdbIdFilter(game.id),
          update: { $set: { ...fields, ...scores, IGDBid: game.id } },
          upsert: true,
        },
      };
    }),
    { ordered: false }
  );

type IgdbQuery = (endpoint: string, body: string) => Promise<any>;

const connectToIgdb = async (): Promise<IgdbQuery> => {
  const token = await getAccessToken();
  return async (endpoint, body) => {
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
};

interface ImportOptions {
  trending?: Trending; // from getTrending
  updatedSince?: Date; // only games IGDB has changed since then
  afterId?: number; // resume point: skip games up to this IGDB id
  onPage?: (progress: { lastId: number; processed: number; total: number }) => void;
}

export const importGames = async ({ trending, updatedSince, afterId = 0, onPage }: ImportOptions = {}) => {
  const query = await connectToIgdb();
  const filter =
    "first_release_date != null" +
    (updatedSince ? ` & updated_at >= ${Math.floor(updatedSince.getTime() / 1000)}` : "");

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
        cover.url, rating, total_rating, total_rating_count, hypes,
        alternative_names.name, game_type.type, version_parent;
      where ${filter} & id > ${lastId};
      sort id asc;
      limit ${PAGE_SIZE};`
    );
    if (games.length === 0) break;

    const result = await upsertGames(games, trending);
    added += result.upsertedCount;
    processed += games.length;
    lastId = games[games.length - 1].id;
    onPage?.({ lastId, processed, total });
  }

  return { processed, added };
};

export const getTrending = async (): Promise<Trending> => {
  const query = await connectToIgdb();
  const lists = [];
  for (const { type, weight } of SIGNALS) {
    const entries: { game_id: number }[] = await query(
      "popularity_primitives",
      `fields game_id; where popularity_type = ${type}; sort value desc; limit ${SIGNAL_SIZE};`
    );
    // Scoring without a list would wrongly push down every game on it
    if (entries.length === 0) throw new Error(`IGDB returned no data for popularity type ${type}`);
    lists.push({ weight, gameIds: entries.map((entry) => entry.game_id) });
  }
  return combineSignals(lists);
};

// Rescores every game, not just imported ones: trends move daily, and games lose
// their boost as they get older
export const refreshScores = async (trending: Trending) => {
  const now = Date.now();

  type StoredGame = ScorableGame & {
    _id: unknown;
    IGDBid?: number | null;
    browseScore?: number;
    searchScore?: number;
  };
  const games = Game.find()
    .select("IGDBid IGDBratingCount IGDBhypes releaseDate isSecondary browseScore searchScore")
    .lean()
    .cursor({ batchSize: 5000 });

  let updated = 0;
  let batch: any[] = [];
  const save = async () => {
    if (batch.length > 0) await Game.bulkWrite(batch, { ordered: false, timestamps: false });
    updated += batch.length;
    batch = [];
  };

  for await (const game of games as AsyncIterable<StoredGame>) {
    const scores = scoreGame(game, trending.get(game.IGDBid ?? -1), now);
    if (scores.browseScore === game.browseScore && scores.searchScore === game.searchScore) continue;
    batch.push({ updateOne: { filter: { _id: game._id }, update: { $set: scores } } });
    if (batch.length === SCORE_BATCH_SIZE) await save();
  }
  await save();
  return updated;
};

// Removes games IGDB has deleted or no longer has a release date for. Only valid
// after a full import: importing sets updatedAt, so older games weren't in it
export const removeDelistedGames = async (importStartedAt: Date) => {
  const missing: { _id: unknown; IGDBid: number }[] = await Game.find({
    IGDBid: { $type: "number" },
    updatedAt: { $lt: importStartedAt },
  })
    .select("IGDBid")
    .lean();
  if (missing.length === 0) return { removed: 0, kept: 0 };

  // More likely a problem with the import or IGDB than a real clear-out
  const limit = Math.floor((await Game.estimatedDocumentCount()) * MAX_REMOVED_SHARE);
  if (missing.length > limit) {
    throw new Error(
      `${missing.length} games look delisted, more than the safety limit of ${limit}. Nothing was removed.`
    );
  }

  // Ask about each one directly, in case the import missed any
  const query = await connectToIgdb();
  const listed = new Set<number>();
  for (let i = 0; i < missing.length; i += PAGE_SIZE) {
    const ids = missing.slice(i, i + PAGE_SIZE).map((game) => game.IGDBid);
    const found: { id: number }[] = await query(
      "games",
      `fields id; where id = (${ids.join(",")}) & first_release_date != null; limit ${PAGE_SIZE};`
    );
    found.forEach(({ id }) => listed.add(id));
  }
  const delisted = missing.filter((game) => !listed.has(game.IGDBid)).map((game) => game._id);

  // Never take away a game someone has in their library or has reviewed
  const inUse = (
    await Promise.all([
      UserGame.distinct("game", { game: { $in: delisted } }),
      Review.distinct("game", { game: { $in: delisted } }),
    ])
  ).flat();
  const keep = new Set(inUse.map(String));

  const { deletedCount } = await Game.deleteMany({
    _id: { $in: delisted.filter((id) => !keep.has(String(id))) },
  });
  return { removed: deletedCount, kept: keep.size };
};

export const getLastSync = async (): Promise<Date | null> =>
  (await SyncState.findOne({ key: SYNC_KEY }))?.lastSyncedAt ?? null;

export const saveLastSync = (lastSyncedAt: Date) =>
  SyncState.updateOne({ key: SYNC_KEY }, { $set: { lastSyncedAt } }, { upsert: true });
