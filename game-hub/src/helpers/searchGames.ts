import Game from "../models/gameModel";
import { escapeRegex } from "./escapeRegex";
import { parseSearch, scoreSearchMatch, type RankableGame, type SearchQuery } from "./gameRanking";

type Filter = Record<string, unknown>;

interface Page {
  skip: number;
  limit: number;
}

// Matches the { browseScore, title, _id } index, so games can be read in this
// order without sorting. _id keeps pagination stable between equal games
export const BROWSE_ORDER = { browseScore: -1, title: 1, _id: 1 } as const;

const SEARCH_ORDER = { searchScore: -1, _id: 1 } as const;

// Common words match many thousands of games. Only the most popular matches are
// ranked by how well the name fits; pages past those continue by popularity
const RANKED_MATCHES = 1000;

const startsWith = (word: string) => new RegExp(`^${escapeRegex(word)}`);

// Every word has to start one of the game's search terms, in any order
const buildMatch = ({ words, lastWordAsTyped }: SearchQuery): Filter => {
  const everyWord = words.map((word, i) => ({
    searchTerms:
      i === words.length - 1 && word !== lastWordAsTyped
        ? { $in: [startsWith(word), startsWith(lastWordAsTyped)] }
        : startsWith(word),
  }));
  if (words.length === 1) return everyWord[0];
  // "star craft" should find "StarCraft" too
  return { $or: [{ $and: everyWord }, { searchTerms: startsWith(words.join("")) }] };
};

export const searchGames = async (term: string, filter: Filter, { skip, limit }: Page) => {
  const query = parseSearch(term);
  if (!query) return { games: [], total: 0 };

  const match = { ...filter, ...buildMatch(query) };
  // The index alone can answer this, without loading every matching game
  const findIds = async (from: number, count: number) =>
    (await Game.find(match).sort(SEARCH_ORDER).skip(from).limit(count).select("_id").lean()).map(
      ({ _id }) => _id
    );

  const [topIds, total] = await Promise.all([
    findIds(0, RANKED_MATCHES),
    Game.countDocuments(match),
  ]);

  let pageIds: unknown[] = [];
  if (skip < topIds.length) {
    const candidates: (RankableGame & { _id: unknown })[] = await Game.find({ _id: { $in: topIds } })
      .select("title nicknames searchScore")
      .lean();
    pageIds = candidates
      .map((game) => ({ game, score: scoreSearchMatch(game, query) }))
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.game.title.localeCompare(b.game.title) ||
          String(a.game._id).localeCompare(String(b.game._id))
      )
      .slice(skip, skip + limit)
      .map(({ game }) => game._id);
  }
  if (pageIds.length < limit && total > RANKED_MATCHES) {
    pageIds.push(...(await findIds(Math.max(skip, RANKED_MATCHES), limit - pageIds.length)));
  }

  const games = await Game.find({ _id: { $in: pageIds } }).lean();
  const byId = new Map(games.map((game) => [String(game._id), game]));
  return { games: pageIds.map((id) => byId.get(String(id))).filter(Boolean), total };
};
