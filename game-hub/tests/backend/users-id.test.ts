import { NextRequest } from "next/server";
import { GET, PATCH, DELETE } from "@/app/api/users/[id]/route";
import connect from "@/dbConfig/dbConfig";
import User from "@/models/userModel";
import Game from "@/models/gameModel";
import UserGame from "@/models/userGameModel";
import Review from "@/models/reviewModel";
import mongoose from "mongoose";
import bcryptjs from "bcryptjs";
import jwt from "jsonwebtoken";

const makeRequest = (
  url: string,
  method: string = "GET",
  body?: any,
  token?: string
) => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (token) headers.Cookie = `token=${token}`;

  return new NextRequest(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
};

describe("/api/users/[id] Route", () => {
  let testUser: any;
  let otherUser: any;
  let token: string;

  beforeAll(async () => {
    jest.resetModules();
    await connect();
    await User.deleteMany({});

    // Create users
    testUser = await User.create({
      username: "targetUser",
      email: "target@test.com",
      password: "password123",
      bio: "Initial bio",
    });

    otherUser = await User.create({
      username: "otherUser",
      email: "other@test.com",
      password: "password123",
    });

    // Token for first user
    token = jwt.sign(
      {
        id: testUser._id.toString(),
        username: testUser.username,
        email: testUser.email,
      },
      process.env.JWT_SECRET as string,
      { expiresIn: "1h" }
    );
  });

  afterAll(async () => {
    await User.deleteMany({});
    await mongoose.connection.close();
  });

  // --GET--
  it("retrieves a user successfully", async () => {
    const req = makeRequest(
      `http://localhost:3000/api/users/${testUser._id}`,
      "GET",
      undefined,
      token
    );

    const res = await GET(req, { params: Promise.resolve({ id: testUser._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.data.user.username).toBe("targetUser");
    expect(data.data.user.isCurrentUser).toBe(true);
    expect(data.data.user).not.toHaveProperty("password");
    expect(data.data.user).not.toHaveProperty("email");
  });

  it("returns 404 if user not found", async () => {
    const fakeId = new mongoose.Types.ObjectId();
    const req = makeRequest(
      `http://localhost:3000/api/users/${fakeId}`,
      "GET",
      undefined,
      token
    );

    const res = await GET(req, { params: Promise.resolve({ id: fakeId.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(404);
    expect(data.success).toBe(false);
    expect(data.error).toBe("User not found");
  });

  it("returns 400 for invalid ID", async () => {
    const req = makeRequest("http://localhost:3000/api/users/invalid-id", "GET", undefined, token);
    const res = await GET(req, { params: Promise.resolve({ id: "invalid-id" }) });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
    expect(data.error).toBe("Invalid ID");
  });

  it("prevents access when unauthorized", async () => {
    const req = makeRequest(`http://localhost:3000/api/users/${testUser._id}`);
    const res = await GET(req, { params: Promise.resolve({ id: testUser._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(401);
    expect(data.success).toBe(false);
  });

  // --PATCH--
  it("updates a user successfully", async () => {
    const req = makeRequest(
      `http://localhost:3000/api/users/${testUser._id}`,
      "PATCH",
      { username: "updatedUser", bio: "Updated bio" },
      token
    );

    const res = await PATCH(req, { params: Promise.resolve({ id: testUser._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    // Mixed-case input is normalized to lowercase, consistent with register/login
    expect(data.data.user.username).toBe("updateduser");
    expect(data.data.user.bio).toBe("Updated bio");
    expect(data.data.user.isCurrentUser).toBe(true);
  });

  it("saves the visibility setting and shows it only to its owner", async () => {
    const params = { params: Promise.resolve({ id: testUser._id.toString() }) };
    const url = `http://localhost:3000/api/users/${testUser._id}`;
    const otherToken = jwt.sign({ id: otherUser._id.toString() }, process.env.JWT_SECRET as string);

    expect((await PATCH(makeRequest(url, "PATCH", { hiddenFromPlayers: "yes" }, token), params)).status).toBe(400);
    expect((await PATCH(makeRequest(url, "PATCH", { hiddenFromPlayers: true }, token), params)).status).toBe(200);

    const own = (await (await GET(makeRequest(url, "GET", undefined, token), params)).json()).data.user;
    const others = (await (await GET(makeRequest(url, "GET", undefined, otherToken), params)).json()).data.user;
    expect(own.hiddenFromPlayers).toBe(true);
    expect(others.username).toBe(own.username); // the profile itself still opens
    expect(others).not.toHaveProperty("hiddenFromPlayers");
  });

  it("rejects updates from unauthorized user", async () => {
    const otherToken = jwt.sign(
      {
        id: otherUser._id.toString(),
        username: otherUser.username,
        email: otherUser.email,
      },
      process.env.JWT_SECRET as string,
      { expiresIn: "1h" }
    );

    const req = makeRequest(
      `http://localhost:3000/api/users/${testUser._id}`,
      "PATCH",
      { username: "unauthorizedChange" },
      otherToken
    );

    const res = await PATCH(req, { params: Promise.resolve({ id: testUser._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.success).toBe(false);
    expect(data.error).toBe("Unauthorized");
  });

  it("rejects invalid username", async () => {
    const req = makeRequest(
      `http://localhost:3000/api/users/${testUser._id}`,
      "PATCH",
      { username: "a" },
      token
    );

    const res = await PATCH(req, { params: Promise.resolve({ id: testUser._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe("Username must be 3-20 characters");
  });

  it("rejects too-long bio", async () => {
    const req = makeRequest(
      `http://localhost:3000/api/users/${testUser._id}`,
      "PATCH",
      { bio: "a".repeat(201) },
      token
    );

    const res = await PATCH(req, { params: Promise.resolve({ id: testUser._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe("Bio must be 200 characters or less");
  });

  it("rejects empty body update", async () => {
    const req = makeRequest(
      `http://localhost:3000/api/users/${testUser._id}`,
      "PATCH",
      {},
      token
    );

    const res = await PATCH(req, { params: Promise.resolve({ id: testUser._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe("No valid fields to update");
  });

  // --DELETE--
  it("deletes user successfully", async () => {
    const userToDelete = await User.create({
      username: "deleteUser",
      email: "delete@test.com",
      password: await bcryptjs.hash("password123", 4),
    });

    const deleteToken = jwt.sign(
      {
        id: userToDelete._id.toString(),
        username: userToDelete.username,
        email: userToDelete.email,
      },
      process.env.JWT_SECRET as string,
      { expiresIn: "1h" }
    );

    const req = makeRequest(
      `http://localhost:3000/api/users/${userToDelete._id}`,
      "DELETE",
      { currentPassword: "password123" },
      deleteToken
    );

    const res = await DELETE(req, { params: Promise.resolve({ id: userToDelete._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.success).toBe(true);
    expect(data.message).toBe("User deleted successfully");

    const check = await User.findById(userToDelete._id);
    expect(check).toBeNull();
  });

  it("cascades deletion to the user's library and reviews, and clears the auth cookie", async () => {
    const userToDelete = await User.create({
      username: "cascadeuser",
      email: "cascade@test.com",
      password: await bcryptjs.hash("password123", 4),
    });

    const game = await Game.create({
      title: "Cascade Game",
      summary: "A game for cascade testing",
      genres: ["RPG"],
      platforms: ["PC"],
      thumbnailUrl: "",
      IGDBid: 999,
      releaseDate: new Date(),
    });

    await UserGame.create({
      user: userToDelete._id,
      game: game._id,
      status: "Owned",
      notes: "Soon to be deleted",
    });

    await Review.create({
      user: userToDelete._id,
      game: game._id,
      rating: 8,
      title: "Cascade review",
      reviewBody: "This review should be removed with the account.",
    });

    const deleteToken = jwt.sign(
      {
        id: userToDelete._id.toString(),
        username: userToDelete.username,
        email: userToDelete.email,
      },
      process.env.JWT_SECRET as string,
      { expiresIn: "1h" }
    );

    const req = makeRequest(
      `http://localhost:3000/api/users/${userToDelete._id}`,
      "DELETE",
      { currentPassword: "password123" },
      deleteToken
    );
    const res = await DELETE(req, {
      params: Promise.resolve({ id: userToDelete._id.toString() }),
    });

    expect(res.status).toBe(200);

    // Library entries and reviews are gone with the account
    expect(await UserGame.countDocuments({ user: userToDelete._id })).toBe(0);
    expect(await Review.countDocuments({ user: userToDelete._id })).toBe(0);

    // The auth cookie is cleared in the response
    const setCookie = res.headers.get("set-cookie") || "";
    expect(setCookie).toContain("token=;");

    await Game.deleteMany({ _id: game._id });
  });

  it.each([
    [undefined, 400],
    ["wrong", 403],
  ])("doesn't delete anything when the password is %s", async (currentPassword, status) => {
    const user = await User.create({
      username: `keep${status}`, email: `keep${status}@test.com`, password: await bcryptjs.hash("password123", 4),
    });
    await Review.collection.insertOne({ user: user._id, game: new mongoose.Types.ObjectId() });
    const userToken = jwt.sign({ id: user._id.toString() }, process.env.JWT_SECRET as string);

    const res = await DELETE(
      makeRequest(`http://localhost:3000/api/users/${user._id}`, "DELETE", { currentPassword }, userToken),
      { params: Promise.resolve({ id: user._id.toString() }) }
    );

    expect(res.status).toBe(status);
    expect(await User.countDocuments({ _id: user._id })).toBe(1);
    expect(await Review.countDocuments({ user: user._id })).toBe(1);
    await Review.deleteMany({ user: user._id });
  });

  it("rejects delete by another user", async () => {
    const userToDelete = await User.create({
      username: "protectedUser",
      email: "protected@test.com",
      password: "password123",
    });

    const req = makeRequest(
      `http://localhost:3000/api/users/${userToDelete._id}`,
      "DELETE",
      undefined,
      token
    );

    const res = await DELETE(req, { params: Promise.resolve({ id: userToDelete._id.toString() }) });
    const data = await res.json();

    expect(res.status).toBe(403);
    expect(data.error).toBe("Unauthorized");
  });

  it("returns 400 for invalid delete ID", async () => {
    const req = makeRequest("http://localhost:3000/api/users/notvalid", "DELETE", undefined, token);
    const res = await DELETE(req, { params: Promise.resolve({ id: "notvalid" }) });
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toBe("Invalid ID");
  });

  it("rejects non-string bio with 400", async () => {
    const req = makeRequest(
      `http://localhost:3000/api/users/${testUser._id}`,
      "PATCH",
      { bio: 123 },
      token
    );

    const res = await PATCH(req, { params: Promise.resolve({ id: testUser._id.toString() }) });
    expect(res.status).toBe(400);
  });
});
