import { NextRequest } from "next/server";
import { GET } from "@/app/api/games/route";
import connect from "@/dbConfig/dbConfig";
import Game from "@/models/gameModel";
import mongoose from "mongoose";

const makeGetRequest = (url: string) => new NextRequest(url);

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
    ]);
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
      const game = (title: string, IGDBratingCount: number, genre: string, platform: string) => ({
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

    it("ranks exact titles first, then prefixes, then popularity", async () => {
      expect((await get("search=qzx")).titles).toEqual(["Qzx", "Qzx Racing", "The Qzx Saga"]);
    });

    // One- and two-letter searches use a different query
    it("ranks short searches the same way, across pages", async () => {
      await Game.create({
        title: "Qz", genres: ["Qzx Genre"], platforms: ["PC"], releaseDate: new Date("2020-01-01"),
      });
      const expected = ["Qz", "Qzx Racing", "Qzx", "The Qzx Saga"];

      expect(await get("search=qz")).toMatchObject({ titles: expected, total: 4 });
      const paged = [];
      for (const page of [1, 2, 3, 4]) paged.push(...(await get(`search=qz&limit=1&page=${page}`)).titles);
      expect(paged).toEqual(expected);
      expect((await get("search=qz&limit=3&page=2")).titles).toEqual(["The Qzx Saga"]);
      expect(await get("search=qz&platform=station")).toMatchObject({
        titles: ["Qzx Racing", "The Qzx Saga"], total: 2,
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
      expect(data).toMatchObject({ titles: ["The Qzx Saga"], total: 2, totalPages: 2 });
    });
  });
});
