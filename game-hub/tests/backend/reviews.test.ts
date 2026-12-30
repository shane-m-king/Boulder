import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/reviews/route";
import connect from "@/dbConfig/dbConfig";
import Review from "@/models/reviewModel";
import User from "@/models/userModel";
import Game from "@/models/gameModel";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

const makeRequest = (url: string, method: string = "GET", body?: any, token?: string) => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Cookie = `token=${token}`;

  return new NextRequest(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
};

describe("/api/reviews Route", () => {
  let testUser: any;
  let testGame: any;
  let token: string;

  beforeAll(async () => {
    jest.resetModules();
    await connect();

    await Promise.all([
      Review.deleteMany({}),
      User.deleteMany({}),
      Game.deleteMany({}),
    ]);

    testUser = await User.create({
      username: "username",
      email: "username@test.com",
      password: "password123",
    });

    testGame = await Game.create({
      title: "Test Game",
      summary: "A test game summary",
      genres: ["RPG"],
      platforms: ["PC"],
      thumbnailUrl: "",
      IGDBid: 1,
      releaseDate: new Date(),
    });

    token = jwt.sign(
      { id: testUser._id.toString(), username: testUser.username, email: testUser.email },
      process.env.JWT_SECRET as string,
      { expiresIn: "1h" }
    );
  });

  afterAll(async () => {
    await Promise.all([
      Review.deleteMany({}),
      User.deleteMany({}),
      Game.deleteMany({}),
    ]);
    await mongoose.connection.close();
  });

  // --GET--
  it("returns 404 with message about alternate routes", async () => {
    const req = makeRequest("http://localhost:3000/api/reviews");
    const res = await GET(req);
    const data = await res.json();

    expect(res.status).toBe(404);
    expect(data.success).toBe(false);
    expect(data.error).toMatch(/available by game or user/i);
  });

  // --POST--
  it("creates a review successfully", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      {
        game: testGame._id.toString(),
        rating: 9,
        title: "Excellent",
        reviewBody: "Loved this test game!",
      },
      token
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.data.review.title).toBe("Excellent");
    expect(data.data.review.rating).toBe(9);
  });

  it("rejects a token for a deleted account", async () => {
    const ghostUser = await User.create({
      username: "ghostuser",
      email: "ghost@test.com",
      password: "password123",
    });
    const ghostToken = jwt.sign(
      { id: ghostUser._id.toString(), username: ghostUser.username, email: ghostUser.email },
      process.env.JWT_SECRET as string,
      { expiresIn: "1h" }
    );
    await User.deleteOne({ _id: ghostUser._id });

    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      {
        game: testGame._id.toString(),
        rating: 5,
        title: "Ghost review",
        reviewBody: "Should never be created.",
      },
      ghostToken
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(401);
    expect(data.success).toBe(false);
    expect(await Review.countDocuments({ user: ghostUser._id })).toBe(0);
  });

  it("fails when missing required fields", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      {
        game: testGame._id.toString(),
        rating: 7,
      },
      token
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
    expect(data.error).toMatch(/missing/i);
  });

  it("fails with invalid ObjectId for game", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      {
        game: "invalid-id",
        rating: 7,
        title: "Bad ID",
        reviewBody: "Invalid game id test",
      },
      token
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
  });

  it("fails when rating is out of range", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      {
        game: testGame._id.toString(),
        rating: 15,
        title: "Too high rating",
        reviewBody: "Testing invalid rating",
      },
      token
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toMatch(/must be 0-10/i);
  });

  it("fails when title is too long", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      {
        game: testGame._id.toString(),
        rating: 8,
        title: "!".repeat(41),
        reviewBody: "Too long title test",
      },
      token
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toMatch(/title maximum 40 characters/i);
  });

  it("fails when review body is too long", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      {
        game: testGame._id.toString(),
        rating: 8,
        title: "Body too long",
        reviewBody: "!".repeat(401),
      },
      token
    );

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toMatch(/body maximum 400 characters/i);
  });

  it("fails when unauthorized", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      {
        game: testGame._id.toString(),
        rating: 8,
        title: "No Auth",
        reviewBody: "Should fail due to missing token",
      }
    );

    const res = await POST(req);
    const data = await res.json();

    expect([401, 403]).toContain(res.status);
    expect(data.success).toBe(false);
  });

  it("rejects whitespace-only title with 400", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      { game: testGame._id.toString(), rating: 5, title: "   ", reviewBody: "Body" },
      token
    );

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("rejects non-string title with 400", async () => {
    const req = makeRequest(
      "http://localhost:3000/api/reviews",
      "POST",
      { game: testGame._id.toString(), rating: 5, title: 123, reviewBody: "Body" },
      token
    );

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("rejects malformed JSON with 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/reviews", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: `token=${token}` },
      body: "{not json",
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe("Invalid JSON body");
  });

  it("rejects the second of two simultaneous reviews with 409", async () => {
    await Review.init(); // the unique index must exist
    await Review.deleteMany({});
    const body = { game: testGame._id.toString(), rating: 5, title: "Twice", reviewBody: "Body" };
    const results = await Promise.all(
      [1, 2].map(() => POST(makeRequest("http://localhost:3000/api/reviews", "POST", body, token)))
    );

    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  });
});
