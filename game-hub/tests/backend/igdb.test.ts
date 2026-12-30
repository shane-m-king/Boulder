import connect from "@/dbConfig/dbConfig";
import { getLastSync, igdbIdFilter, importGames, saveLastSync, upsertGames } from "@/helpers/igdb";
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
