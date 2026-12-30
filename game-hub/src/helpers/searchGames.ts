import Game from "../models/gameModel";
import { escapeRegex } from "./escapeRegex";

type Filter = Record<string, unknown>;

interface Page {
  skip: number;
  limit: number;
}

// Matches the { IGDBratingCount, title, _id } index, so games can be read in
// this order without sorting. _id keeps pagination stable between equal games
export const POPULARITY_ORDER = { IGDBratingCount: -1, title: 1, _id: 1 } as const;

// Terms this short can match most of the catalog
const SHORT_TERM_LENGTH = 2;

// Finds games whose title contains the term: exact titles first, then titles
// starting with it, then the rest, each ordered by popularity
export const searchGames = (term: string, filter: Filter, page: Page) =>
  term.length <= SHORT_TERM_LENGTH
    ? searchByIndex(term, filter, page)
    : searchBySorting(term, filter, page);

// Quickest for specific terms, but sorting too many matches exceeds MongoDB's
// memory limit. Sorting only the needed fields leaves room for common words
const searchBySorting = async (term: string, filter: Filter, { skip, limit }: Page) => {
  const pattern = escapeRegex(term);
  const match = { ...filter, title: new RegExp(pattern, "i") };

  const [games, total] = await Promise.all([
    Game.aggregate([
      { $match: match },
      {
        $project: {
          title: 1,
          IGDBratingCount: 1,
          priority: {
            $switch: {
              branches: [
                {
                  case: { $regexMatch: { input: "$title", regex: new RegExp(`^${pattern}$`, "i") } },
                  then: 0,
                },
                {
                  case: { $regexMatch: { input: "$title", regex: new RegExp(`^${pattern}`, "i") } },
                  then: 1,
                },
              ],
              default: 2,
            },
          },
        },
      },
      { $sort: { priority: 1, ...POPULARITY_ORDER } },
      { $skip: skip },
      { $limit: limit },
      { $lookup: { from: Game.collection.name, localField: "_id", foreignField: "_id", as: "game" } },
      { $replaceRoot: { newRoot: { $first: "$game" } } },
    ]),
    Game.countDocuments(match),
  ]);

  return { games, total };
};

// Reads each group in index order, so nothing is sorted in memory. Slow for
// rare terms, which would mean walking the whole index to find a few games
const searchByIndex = async (term: string, filter: Filter, { skip, limit }: Page) => {
  const pattern = escapeRegex(term);
  const exact = new RegExp(`^${pattern}$`, "i");
  const prefix = new RegExp(`^${pattern}`, "i");
  const anywhere = new RegExp(pattern, "i");

  const [exactCount, prefixCount, total] = await Promise.all(
    [exact, prefix, anywhere].map((title) => Game.countDocuments({ ...filter, title }))
  );
  const groups = [
    { title: exact, count: exactCount },
    { title: { $regex: prefix, $not: exact }, count: prefixCount - exactCount },
    { title: { $regex: anywhere, $not: prefix }, count: total - prefixCount },
  ];

  // Take the requested page from wherever it falls across the three groups
  const queries = [];
  let toSkip = skip;
  let needed = limit;
  for (const { title, count } of groups) {
    const take = Math.min(needed, Math.max(0, count - toSkip));
    if (take > 0) {
      queries.push(
        Game.find({ ...filter, title }).sort(POPULARITY_ORDER).skip(toSkip).limit(take).lean()
      );
      needed -= take;
    }
    toSkip = Math.max(0, toSkip - count);
  }

  return { games: (await Promise.all(queries)).flat(), total };
};
