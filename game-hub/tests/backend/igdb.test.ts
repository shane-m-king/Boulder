import connect from "@/dbConfig/dbConfig";
import { getLastSync, getTrending, igdbIdFilter, importGames, refreshScores, saveLastSync, upsertGames } from "@/helpers/igdb";
import Game from "@/models/gameModel";
import SyncState from "@/models/syncStateModel";
import mongoose from "mongoose";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const igdbGame = (id: number, extra = {}) => ({
  id,
  name: `Game ${id}`,
  first_release_date: 1700000000,
  ...extra,
});

describe("IGDB import", () => {
  let fetchMock: jest.SpyInstance;

  beforeAll(async () => {
    process.env.IGDB_CLIENT_ID = "id";
    process.env.IGDB_CLIENT_SECRET = "secret";
    await connect();
    await Game.init();
  });

  beforeEach(async () => {
    await Promise.all([Game.deleteMany({}), SyncState.deleteMany({})]);
    fetchMock = jest.spyOn(global, "fetch");
    fetchMock.mockResolvedValueOnce(json({ access_token: "fresh-token" }));
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await Promise.all([Game.deleteMany({}), SyncState.deleteMany({})]);
    await mongoose.connection.close();
  });

  it("pages by id and stops on an empty page", async () => {
    fetchMock
      .mockResolvedValueOnce(json({ count: 3 }))
      .mockResolvedValueOnce(json([igdbGame(1), igdbGame(7)]))
      .mockResolvedValueOnce(json([igdbGame(9)]))
      .mockResolvedValueOnce(json([]));

    const result = await importGames();

    expect(result).toEqual({ processed: 3, added: 3 });
    expect(await Game.distinct("IGDBid")).toEqual([1, 7, 9]);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer fresh-token");
    expect(fetchMock.mock.calls[3][1].body).toContain("id > 7");
    expect(fetchMock.mock.calls[4][1].body).toContain("id > 9");
  });

  it("filters by updated_at when syncing incrementally", async () => {
    fetchMock.mockResolvedValueOnce(json({ count: 0 })).mockResolvedValueOnce(json([]));

    await importGames({ updatedSince: new Date(1700000000_000) });

    expect(fetchMock.mock.calls[2][1].body).toContain("updated_at >= 1700000000");
  });

  it("retries a rate-limited request", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock
      .mockResolvedValueOnce(json({}, 429))
      .mockResolvedValueOnce(json({ count: 1 }))
      .mockResolvedValueOnce(json([igdbGame(1)]))
      .mockResolvedValueOnce(json([]));

    expect((await importGames()).processed).toBe(1);
  });

  it("fails straight away on bad credentials", async () => {
    fetchMock.mockResolvedValueOnce(json({}, 401));

    await expect(importGames()).rejects.toThrow("401");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("updates existing games without changing their _id", async () => {
    await upsertGames([igdbGame(1)]);
    const before = await Game.findOne({ IGDBid: 1 });
    await upsertGames([igdbGame(1, { name: "Renamed", total_rating_count: 12 })]);
    const after = await Game.findOne({ IGDBid: 1 });

    expect(after._id).toEqual(before._id);
    expect(after.title).toBe("Renamed");
    expect(after.IGDBratingCount).toBe(12);
    expect(await Game.countDocuments()).toBe(1);
  });

  it("stores nicknames and marks editions and add-ons", async () => {
    await upsertGames([
      igdbGame(1, { name: "Grand Theft Auto V", alternative_names: [{ name: "GTA 5" }, { name: "GTA V" }] }),
      igdbGame(2, { game_type: { type: "Mod" } }),
      igdbGame(3, { version_parent: 1 }),
      igdbGame(4, { game_type: { type: "Remake" } }),
    ]);
    const games = await Game.find().sort({ IGDBid: 1 }).select("nicknames searchTerms isSecondary").lean();

    expect(games[0].nicknames).toEqual(["gta 5"]);
    expect(games[0].searchTerms).toEqual(expect.arrayContaining(["grand", "theft", "auto", "5", "gta"]));
    expect(games.map((g) => g.isSecondary)).toEqual([false, true, true, false]);
  });

  describe("popularity scores", () => {
    const daysAgo = (days: number) => Math.floor(Date.now() / 1000) - days * 86400;
    const order = async () =>
      (await Game.find().sort({ browseScore: -1 }).lean()).map((g) => g.IGDBid);

    it("puts new and trending games first when browsing", async () => {
      const old = { total_rating_count: 450, first_release_date: daysAgo(4000) };
      const newHit = { total_rating_count: 450, hypes: 1500, first_release_date: daysAgo(40) };
      const games = [
        igdbGame(1, { ...old, total_rating_count: 6000 }), // classic
        igdbGame(2, newHit),
        igdbGame(3, old),
        igdbGame(4, old), // trending again
        igdbGame(5, { ...newHit, version_parent: 2 }), // special edition
      ];
      await upsertGames(games, new Map([[2, 0.8], [4, 0.4]]));

      const browse = await order();
      expect(browse[0]).toBe(2);
      expect(browse.indexOf(4)).toBeLessThan(browse.indexOf(3));
      expect(browse.indexOf(2)).toBeLessThan(browse.indexOf(5));
    });

    it("rescores only the games whose popularity moved", async () => {
      const old = { first_release_date: daysAgo(4000) };
      await upsertGames([igdbGame(1, old), igdbGame(2, old), igdbGame(3, old)], new Map([[2, 0.5]]));
      const before = await Game.findOne({ IGDBid: 1 });

      const trending = new Map([[1, 0.5]]);
      expect(await refreshScores(trending)).toBe(2);
      expect((await order())[0]).toBe(1);
      expect((await Game.findOne({ IGDBid: 1 })).updatedAt).toEqual(before.updatedAt);
      expect(await refreshScores(trending)).toBe(0);
    });

    it("combines IGDB's popularity lists", async () => {
      for (const ids of [[7, 8], [7], [7], [7], [9]]) {
        fetchMock.mockResolvedValueOnce(json(ids.map((game_id) => ({ game_id }))));
      }
      const trending = await getTrending();
      expect(trending.get(7)).toBeGreaterThan(0.8);
      expect(trending.get(7)).toBeGreaterThan(trending.get(8)!);
      expect(trending.get(9)).toBeLessThan(0.1); // on one list only
    });

    it("fails rather than scoring without a list", async () => {
      fetchMock.mockResolvedValueOnce(json([]));
      await expect(getTrending()).rejects.toThrow("no data");
    });
  });

  it("looks games up through the IGDBid index", async () => {
    const plan = await Game.collection.find(igdbIdFilter(1)).explain("queryPlanner");
    expect(JSON.stringify(plan.queryPlanner.winningPlan)).toContain("IGDBid_1");
  });

  it("remembers the last sync time", async () => {
    expect(await getLastSync()).toBeNull();
    const date = new Date();
    await saveLastSync(date);
    expect(await getLastSync()).toEqual(date);
  });
});
