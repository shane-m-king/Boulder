import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";

const SESSION_SECONDS = 24 * 60 * 60;

// Logs the user in on this response. See verifyUser for how the token is checked
export const setAuthCookie = (
  response: NextResponse,
  user: { _id: unknown; sessionVersion?: number }
) => {
  const token = jwt.sign(
    { id: String(user._id), sessionVersion: user.sessionVersion ?? 0 },
    process.env.JWT_SECRET!,
    { expiresIn: SESSION_SECONDS }
  );
  response.cookies.set("token", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: SESSION_SECONDS,
  });
};
