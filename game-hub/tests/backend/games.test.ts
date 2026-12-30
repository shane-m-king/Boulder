import { NextRequest } from "next/server";
import { GET } from "@/app/api/games/route";
import connect from "@/dbConfig/dbConfig";
import Game from "@/models/gameModel";
import { buildSearchTerms, normalizeName, scoreGame } from "@/helpers/gameRanking";
import mongoose from "mongoose";

const makeGetRequest = (url: string) => new NextRequest(url);

// Adds what the IGDB sync works out for each game
const synced = <T extends { title: string; releaseDate: Date }>(game: T, nicknames: string[] = []) => {
  const names = nicknames.map(normalizeName);
  return {
    ...game,
    nicknames: names,
    searchTerms: buildSearchTerms([game.title, ...nicknames]),
    ...scoreGame(game),
  };
};

describe("/api/games Route", () => {
  
  beforeAll(async () => {
    jest.resetModules();
    await connect();

    await Game.deleteMany({});
    await Game.insertMany([
      {
        title: "Super Mario",
        summary: "A fun adventure platformer.",
        genres: ["Adventure"],
        platforms: ["Nintendo 64", "Super Nintendo Entertainment System"],
        thumbnailUrl: "",
        IGDBid: 1,
        releaseDate: new Date("1996-06-23"),
      },
      {
        title: "Stardew Valley",
        summary: "Farming and relationships.",
        genres: ["Simulation"],
        platforms: ["PC"],
        thumbnailUrl: "",
        IGDBid: 2,
        releaseDate: new Date("2016-02-26"),
      },
      {
        title: "Hearthstone",
        summary: "Collectible card game.",
        genres: ["Strategy"],
        platforms: ["PC"],
        thumbnailUrl: "",
        IGDBid: 3,
        releaseDate: new Date("2014-03-11"),
      },
    ].map((game) => synced(game)));
  });

  afterAll(async () => {
    await Game.deleteMany({});
    await mongoose.connection.close();
  });

  // --GET--
  it("returns a list of games", async () => {
    const req = makeGetRequest("http://localhost:3000/api/games");
    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.games.length).toBeGreaterThan(0);
  });

  it("filters games by search term", async () => {
    const req = makeGetRequest("http://localhost:3000/api/games?search=stardew");
    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.games.length).toBe(1);
    expect(data.data.games[0].title).toBe("Stardew Valley");
  });

  it("filters games by genre", async () => {
    const req = makeGetRequest("http://localhost:3000/api/games?genre=Strategy");
    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.games.length).toBe(1);
    expect(data.data.games[0].title).toBe("Hearthstone");
  });

  it("returns correct pagination data", async () => {
    const req = makeGetRequest("http://localhost:3000/api/games?page=1&limit=2");
    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.limit).toBe(2);
    expect(data.data.totalPages).toBeGreaterThanOrEqual(2);
  });

  describe("filter combinations and ordering", () => {
    const get = async (query: string) => {
      const res = await GET(makeGetRequest(`http://localhost:3000/api/games?${query}`));
      expect(res.status).toBe(200);
      const { data } = await res.json();
      return { ...data, titles: data.games.map((g: { title: string }) => g.title) };
    };

    beforeAll(async () => {
      const game = (title: string, IGDBratingCount: number, genre: string, platform: string) => synced({
        title,
        IGDBratingCount,
        genres: [genre],
        platforms: [platform],
        releaseDate: new Date("2020-01-01"),
      });
      await Game.create([
        game("The Qzx Saga", 900, "Qzx Genre", "Qzx Station 5"),
        game("Qzx Racing", 50, "Qzx Genre", "Qzx Station 4"),
        game("Qzx", 1, "Qzx Genre", "Other Qzxbox (New)"),
      ]);
    });

    it("ranks a popular game above an unknown one with the exact title", async () => {
      expect((await get("search=qzx")).titles).toEqual(["The Qzx Saga", "Qzx Racing", "Qzx"]);
    });

    it("ranks unfinished words, across pages", async () => {
      await Game.create(synced({
        title: "Qz", genres: ["Qzx Genre"], platforms: ["PC"], releaseDate: new Date("2020-01-01"),
      }));
      const expected = ["The Qzx Saga", "Qz", "Qzx Racing", "Qzx"];

      expect(await get("search=qz")).toMatchObject({ titles: expected, total: 4 });
      const paged = [];
      for (const page of [1, 2, 3, 4]) paged.push(...(await get(`search=qz&limit=1&page=${page}`)).titles);
      expect(paged).toEqual(expected);
      expect((await get("search=qz&limit=3&page=2")).titles).toEqual(["Qzx"]);
      expect(await get("search=qz&platform=station")).toMatchObject({
        titles: ["The Qzx Saga", "Qzx Racing"], total: 2,
      });
      await Game.deleteOne({ title: "Qz" });
    });

    it("treats special characters in a search literally", async () => {
      expect((await get("search=.*")).titles).toEqual([]);
      expect((await get("search=q.x")).titles).toEqual([]);
    });

    it("orders by popularity without a search", async () => {
      const { titles } = await get("genre=Qzx Genre");
      expect(titles).toEqual(["The Qzx Saga", "Qzx Racing", "Qzx"]);
    });

    it("matches part of a platform name, ignoring case", async () => {
      expect((await get("platform=qzx station")).titles).toEqual(["The Qzx Saga", "Qzx Racing"]);
      expect((await get("platform=qzxbox (")).titles).toEqual(["Qzx"]);
      expect(await get("platform=nosuchplatform")).toMatchObject({ titles: [], total: 0, totalPages: 0 });
    });

    it("combines filters and counts every match, not just the page", async () => {
      const data = await get("search=qzx&platform=station&genre=Qzx Genre&limit=1&page=2");
      expect(data).toMatchObject({ titles: ["Qzx Racing"], total: 2, totalPages: 2 });
    });

    it("doesn't send the search fields to the browser", async () => {
      const { games } = await get("search=qzx");
      for (const field of ["searchTerms", "nicknames", "browseScore", "searchScore"]) {
        expect(games[0]).not.toHaveProperty(field);
      }
    });
  });

  describe("forgiving search", () => {
    const titles = async (search: string) => {
      const res = await GET(
        makeGetRequest(`http://localhost:3000/api/games?search=${encodeURIComponent(search)}`)
      );
      return (await res.json()).data.games.map((g: { title: string }) => g.title);
    };

    beforeAll(async () => {
      const game = (title: string, nicknames: string[] = []) =>
        synced({ title, genres: ["Zz"], platforms: ["PC"], releaseDate: new Date("2020-01-01") }, nicknames);
      await Game.create([
        game("Zorblax's Gate III", ["ZG3"]),
        game("Zpider-Man & Friends"),
        game("Zokémon Red"),
        game("ZtarCraft"),
        game("Zalorant V"),
        game("Forzori"),
        game("Z.H.A.D.O.W."),
      ]);
    });

    it.each([
      ["zorblaxs gate", "Zorblax's Gate III"],
      ["Zorblax’s Gate 3", "Zorblax's Gate III"],
      ["gate zorblax", "Zorblax's Gate III"],
      ["zg3", "Zorblax's Gate III"],
      ["zpiderman", "Zpider-Man & Friends"],
      ["zpider man and friends", "Zpider-Man & Friends"],
      ["zhadow", "Z.H.A.D.O.W."],
      ["zalorantv", "Zalorant V"],
      ["zokemon", "Zokémon Red"],
      ["ztar craft", "ZtarCraft"],
      ["zalorant 5", "Zalorant V"],
      ["zalorant v", "Zalorant V"],
    ])("finds %s", async (search, title) => {
      expect(await titles(search)).toEqual([title]);
    });

    it("doesn't match the middle of a word", async () => {
      expect(await titles("zori")).toEqual([]);
    });
  });

  it("lists every match once when there are more than it ranks", async () => {
    await Game.insertMany(
      Array.from({ length: 1010 }, (_, i) =>
        synced({
          title: `Wqk ${i}`, IGDBratingCount: i, genres: ["Zz"], platforms: ["PC"],
          releaseDate: new Date("2020-01-01"),
        })
      )
    );
    const seen: string[] = [];
    let total = 0;
    for (let page = 1; page <= 15; page++) {
      const res = await GET(makeGetRequest(`http://localhost:3000/api/games?search=wqk&limit=70&page=${page}`));
      const { data } = await res.json();
      total = data.total;
      seen.push(...data.games.map((g: { title: string }) => g.title));
      if (page >= data.totalPages) break;
    }
    expect(total).toBe(1010);
    expect(seen).toHaveLength(1010);
    expect(new Set(seen).size).toBe(1010);
  }, 30_000);
});
