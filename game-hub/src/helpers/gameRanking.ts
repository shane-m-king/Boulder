// Everything that decides the order of games lives here. To tune it, change
// WEIGHTS or SIGNALS, then run `npm run games:sync` to recalculate the scores.

const YEAR_MS = 365.25 * 24 * 60 * 60 * 1000;

// How much each part counts. "known" is all-time popularity, "trending" is
// current activity, "fresh" is attention on new and upcoming games
const WEIGHTS = {
  browse: { known: 0.6, trending: 1.2, fresh: 1.1 }, // Games page
  search: { known: 1, trending: 1, fresh: 0.5 }, // someone wants a specific game
};
const SCORE_SCALE = 8;
const SECONDARY_PENALTY = 2; // mods, DLC, special editions...
const TEXT_WEIGHT = 1.5; // name match quality against popularity
const NICKNAME_PENALTY = 0.5; // matching a nickname counts less than the title

// IGDB popularity types (/popularity_types) and how much each one counts
export const SIGNALS = [
  { type: 1, weight: 1 }, // IGDB visits
  { type: 2, weight: 1 }, // IGDB "want to play"
  { type: 3, weight: 1 }, // IGDB "playing"
  { type: 5, weight: 0.7 }, // Steam 24h peak players
  { type: 34, weight: 0.5 }, // Twitch 24h hours watched
];
export const SIGNAL_SIZE = 500; // games fetched per signal
const TOTAL_SIGNAL_WEIGHT = SIGNALS.reduce((sum, { weight }) => sum + weight, 0);
const SINGLE_SIGNAL_FACTOR = 0.4; // high on only one list is often noise

const ROMAN_NUMERALS: Record<string, string> = {
  ii: "2", iii: "3", iv: "4", v: "5", vi: "6", vii: "7", viii: "8", ix: "9",
  xi: "11", xii: "12", xiii: "13", xiv: "14", xv: "15", xvi: "16",
};

const plainWords = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // accents
    .normalize("NFC")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

const toDigits = (word: string) => ROMAN_NUMERALS[word] ?? word;

// "Baldur's Gate III" -> "baldurs gate 3"
export const normalizeName = (name: string) => plainWords(name).map(toDigits).join(" ");

// The words a game can be found by, given its title and then its nicknames. Also
// joins words people often type as one: those written together ("Spider-Man" ->
// "spiderman") and the title's first two ("Elden Ring" -> "eldenring")
export const buildSearchTerms = (names: string[]) => {
  const terms = new Set<string>();
  for (const name of names) {
    for (const part of name.split(/\s+/)) {
      const words = plainWords(part);
      words.forEach((word) => terms.add(toDigits(word)));
      if (words.length > 1) terms.add(words.join(""));
    }
  }
  const [first, second] = plainWords(names[0] ?? "");
  if (second) {
    terms.add(first + second);
    terms.add(toDigits(first) + toDigits(second)); // "diabloii" and "diablo2"
  }
  return [...terms];
};

export interface SearchQuery {
  words: string[];
  // The last word may be unfinished, so "v" could be "5" or the start of "valorant"
  lastWordAsTyped: string;
}

export const parseSearch = (search: string): SearchQuery | null => {
  const typed = plainWords(search);
  if (typed.length === 0) return null;
  return { words: typed.map(toDigits), lastWordAsTyped: typed[typed.length - 1] };
};

const matchPhrase = (name: string, phrase: string, words: string[]) => {
  if (name === phrase) return 4;
  const padded = ` ${name} `;
  if (padded.startsWith(` ${phrase} `)) return 3;
  if (padded.includes(` ${phrase} `)) return 2.5;
  if (padded.includes(` ${phrase}`)) return 1.5;
  return words.every((word) => padded.includes(` ${word}`)) ? 1 : 0;
};

const matchName = (name: string, { words, lastWordAsTyped }: SearchQuery) => {
  const score = matchPhrase(name, words.join(" "), words);
  if (lastWordAsTyped === words[words.length - 1]) return score;
  const asTyped = [...words.slice(0, -1), lastWordAsTyped];
  return Math.max(score, matchPhrase(name, asTyped.join(" "), asTyped));
};

// Matches found only through joined words, or words spread over several names
const LOOSE_MATCH = 0.8;

export interface RankableGame {
  title: string;
  nicknames?: string[];
  searchScore?: number | null;
}

export const scoreSearchMatch = (game: RankableGame, query: SearchQuery) => {
  const match = Math.max(
    LOOSE_MATCH,
    matchName(normalizeName(game.title), query),
    ...(game.nicknames ?? []).map((name) => matchName(name, query) - NICKNAME_PENALTY)
  );
  return match * TEXT_WEIGHT + (game.searchScore ?? 0);
};

// Turns the signal lists (IGDB ids, most popular first) into one 0-1 value per
// game. Uses positions, not raw values, as those aren't comparable
export const combineSignals = (lists: { weight: number; gameIds: number[] }[]) => {
  const totals = new Map<number, { score: number; lists: number }>();
  for (const { weight, gameIds } of lists) {
    gameIds.forEach((id, i) => {
      const total = totals.get(id) ?? { score: 0, lists: 0 };
      total.score += weight * (1 - Math.log(1 + i) / Math.log(1 + SIGNAL_SIZE));
      total.lists += 1;
      totals.set(id, total);
    });
  }
  return new Map(
    [...totals].map(([id, { score, lists }]) => [
      id,
      (score / TOTAL_SIGNAL_WEIGHT) * (lists > 1 ? 1 : SINGLE_SIGNAL_FACTOR),
    ])
  );
};

export interface ScorableGame {
  IGDBratingCount?: number | null;
  IGDBhypes?: number | null;
  releaseDate: Date;
  isSecondary?: boolean | null;
}

export const scoreGame = (game: ScorableGame, trending = 0, now = Date.now()) => {
  const ratings = game.IGDBratingCount ?? 0;
  const hypes = game.IGDBhypes ?? 0;
  const age = (now - game.releaseDate.getTime()) / YEAR_MS; // negative before release

  const known = Math.log2(1 + ratings) / 13;
  const attention = Math.log2(1 + ratings + hypes) / 11;
  const fresh = attention * (age < 0 ? Math.exp(age) : Math.exp(-age / 1.2));

  const total = (weights: typeof WEIGHTS.browse) => {
    const score =
      SCORE_SCALE * (weights.known * known + weights.trending * trending + weights.fresh * fresh) -
      (game.isSecondary ? SECONDARY_PENALTY : 0);
    // Rounded so the daily sync only writes scores that really moved
    return Math.round(score * 100) / 100;
  };
  return { browseScore: total(WEIGHTS.browse), searchScore: total(WEIGHTS.search) };
};
