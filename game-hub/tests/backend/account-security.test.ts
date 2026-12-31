import { NextRequest } from "next/server";
import { POST as login } from "@/app/api/auth/login/route";
import { GET as verify } from "@/app/api/auth/verify/route";
import { PATCH as changeEmail } from "@/app/api/users/[id]/email/route";
import { PATCH as changePassword } from "@/app/api/users/[id]/password/route";
import { PATCH as updateUser } from "@/app/api/users/[id]/route";
import connect from "@/dbConfig/dbConfig";
import RateLimit from "@/models/rateLimitModel";
import User from "@/models/userModel";
import bcryptjs from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

type Handler = (request: NextRequest, context: { params: Promise<{ id: string }> }) => Promise<Response>;

const makeRequest = (method: string, token?: string, body?: object) =>
  new NextRequest("http://localhost:3000/api/test", {
    method,
    headers: { "Content-Type": "application/json", ...(token && { Cookie: `token=${token}` }) },
    body: body && JSON.stringify(body),
  });

describe("account security", () => {
  let id: string;
  let otherId: string;
  let token: string;

  const patch = (handler: Handler, body: object, userToken = token, target = id) =>
    handler(makeRequest("PATCH", userToken, body), { params: Promise.resolve({ id: target }) });
  const logIn = async (password: string) => {
    const res = await login(makeRequest("POST", undefined, { username: "secureuser", password }));
    return { status: res.status, token: res.cookies.get("token")?.value };
  };
  const verified = async (userToken?: string) => {
    const res = await verify(makeRequest("GET", userToken));
    return { status: res.status, user: (await res.json()).data?.user };
  };

  beforeAll(async () => {
    await connect();
    await User.init();
  });

  beforeEach(async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    await Promise.all([User.deleteMany({}), RateLimit.deleteMany({})]);
    const password = await bcryptjs.hash("oldpassword", 4);
    const [user, other] = await User.create([
      { username: "secureuser", email: "secure@test.com", password },
      { username: "otheruser", email: "other@test.com", password },
    ]);
    id = user._id.toString();
    otherId = other._id.toString();
    token = (await logIn("oldpassword")).token!;
  });

  afterEach(() => jest.restoreAllMocks());

  afterAll(async () => {
    await Promise.all([User.deleteMany({}), RateLimit.deleteMany({})]);
    await mongoose.connection.close();
  });

  describe("the login check", () => {
    it("uses the account's current details", async () => {
      await patch(updateUser, { username: "renamed" });
      expect(await verified(token)).toEqual({
        status: 200, user: { id, username: "renamed", email: "secure@test.com" },
      });
    });

    it("accepts logins from before session versions existed", async () => {
      await User.collection.updateOne({ username: "secureuser" }, { $unset: { sessionVersion: 1 } });
      const oldToken = jwt.sign({ id, username: "secureuser" }, process.env.JWT_SECRET!);
      expect((await verified(oldToken)).status).toBe(200);

      expect((await patch(changePassword, { currentPassword: "oldpassword", newPassword: "newpassword" }, oldToken)).status).toBe(200);
      expect((await verified(oldToken)).status).toBe(401);
    });

    it("rejects deleted accounts, forged tokens and malformed ids", async () => {
      expect((await verified(jwt.sign({ id: "nope" }, process.env.JWT_SECRET!))).status).toBe(401);
      expect((await verified(jwt.sign({ id }, "another secret"))).status).toBe(401);
      expect((await verified()).status).toBe(401);
      await User.deleteOne({ _id: id });
      expect((await verified(token)).status).toBe(401);
    });

    it("doesn't log anyone out over a database error", async () => {
      jest.spyOn(User, "findById").mockImplementation(() => {
        throw new Error("connection lost");
      });
      expect((await verified(token)).status).toBe(500);
    });
  });

  describe("changing the password", () => {
    const change = { currentPassword: "oldpassword", newPassword: "newpassword" };

    it("swaps the password, ends other logins and keeps this one", async () => {
      const otherDevice = (await logIn("oldpassword")).token;
      const res = await patch(changePassword, change);

      expect(res.status).toBe(200);
      expect(JSON.stringify(await res.json())).not.toMatch(/\$2|sessionVersion/);
      expect((await verified(otherDevice)).status).toBe(401);
      expect((await verified(token)).status).toBe(401);
      const newCookie = (res as unknown as { cookies: { get(n: string): { value: string } } }).cookies.get("token");
      expect((await verified(newCookie.value)).status).toBe(200);
      expect((await logIn("oldpassword")).status).toBe(401);
      expect((await logIn("newpassword")).status).toBe(200);
    });

    it.each([
      [{ ...change, currentPassword: "wrong" }, 403],
      [{ newPassword: "newpassword" }, 400],
      [{ ...change, currentPassword: { $ne: "" } }, 400],
      [{ ...change, newPassword: "short" }, 400],
      [{ ...change, newPassword: "x".repeat(31) }, 400],
      [{ ...change, newPassword: "oldpassword" }, 400],
      [{ currentPassword: "oldpassword" }, 400],
    ])("refuses %j", async (body, status) => {
      expect((await patch(changePassword, body)).status).toBe(status);
      expect((await verified(token)).status).toBe(200);
      expect((await logIn("oldpassword")).status).toBe(200);
    });

    it("limits wrong guesses, even once the right password follows", async () => {
      const wrong = { ...change, currentPassword: "wrong" };
      for (let i = 0; i < 5; i++) expect((await patch(changePassword, wrong)).status).toBe(403);
      const res = await patch(changePassword, change);
      expect(res.status).toBe(429);
      expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    });

    it("can't be used on someone else's account", async () => {
      expect((await patch(changePassword, change, token, otherId)).status).toBe(403);
      expect((await patch(changePassword, change, "")).status).toBe(401);
    });
  });

  describe("changing the email", () => {
    it("saves it in lowercase and keeps the login", async () => {
      const res = await patch(changeEmail, { currentPassword: "oldpassword", email: " New@Test.com " });
      expect(res.status).toBe(200);
      expect((await verified(token)).user.email).toBe("new@test.com");
    });

    it.each([
      [{ currentPassword: "wrong", email: "new@test.com" }, 403, "Current password is incorrect"],
      [{ currentPassword: "oldpassword", email: "nonsense" }, 400, "Invalid email address"],
      [{ currentPassword: "oldpassword", email: "OTHER@test.com" }, 400, "Email already in use"],
    ])("refuses %j", async (body, status, error) => {
      const res = await patch(changeEmail, body);
      expect(res.status).toBe(status);
      expect((await res.json()).error).toBe(error);
      expect((await verified(token)).user.email).toBe("secure@test.com");
    });
  });
});
