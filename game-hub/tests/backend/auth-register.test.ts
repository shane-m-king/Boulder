import { NextRequest } from "next/server";
import { POST } from "@/app/api/auth/register/route";
import connect from "@/dbConfig/dbConfig";
import User from "@/models/userModel";
import RateLimit from "@/models/rateLimitModel";
import mongoose from "mongoose";

const makePostRequest = (body: any) =>
  new NextRequest("http://localhost:3000/api/auth/register", {
    method: "POST",
    body: JSON.stringify(body),
  });

describe("/api/auth/register Route", () => {

  beforeAll(async () => {
    jest.resetModules();
    await connect();
    await User.deleteMany({});
  });

  // Reset rate-limit counters so each test gets a fresh window
  beforeEach(async () => {
    await RateLimit.deleteMany({});
  });

  afterAll(async () => {
    await User.deleteMany({});
    await mongoose.connection.close();
  });

  it("creates a new user successfully", async () => {
    const req = makePostRequest({
      email: "test@example.com",
      username: "testuser",
      password: "password123",
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.success).toBe(true);
    expect(data.data.username).toBe("testuser");
    expect(data.data.email).toBe("test@example.com");
  });

  // --POST--
  it("rejects duplicate email registration", async () => {
    const req = makePostRequest({
      email: "test@example.com",
      username: "testuser2",
      password: "password456",
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
    expect(data.error).toBe("Email already in use");
  });

  it("rejects duplicate username registration", async () => {
    const req = makePostRequest({
      email: "email2@example.com",
      username: "testuser",
      password: "password789",
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
    expect(data.error).toBe("Username already exists");
  });

  it("rejects invalid email format", async () => {
    const req = makePostRequest({
      email: "invalid-email",
      username: "newuser",
      password: "password123",
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
    expect(data.error).toMatch(/Invalid email address/);
  });

  it("rejects too long username", async () => {
    const req = makePostRequest({
      email: "longuser@example.com",
      username: "looooooooooooooooooooooooooooooooooooooooooooooooooooooooonguser",
      password: "passwordabc",
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
    expect(data.error).toMatch(/Username maximum 20 characters/);
  });

  it("rejects too short password", async () => {
    const req = makePostRequest({
      email: "shortpass@example.com",
      username: "shortuser",
      password: "pass",
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.success).toBe(false);
    expect(data.error).toMatch(/Password minimum 6 characters/);
  });

  it("trims the username before checking its length", async () => {
    const req = makePostRequest({
      email: "padded@example.com",
      username: "  ab  ",
      password: "password123",
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(400);
    expect(data.error).toMatch(/Username minimum 3 characters/);
  });

  it("rejects malformed JSON with 400", async () => {
    const req = new NextRequest("http://localhost:3000/api/auth/register", {
      method: "POST",
      body: "{not json",
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("rejects the second of two simultaneous registrations cleanly", async () => {
    await User.init(); // the unique indexes must exist
    const body = { email: "twice@example.com", username: "twice", password: "password123" };
    const results = await Promise.all([1, 2].map(() => POST(makePostRequest(body))));

    expect(results.map((res) => res.status).sort()).toEqual([201, 400]);
  });
});
