import { NextRequest, NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { isValidObjectId } from "mongoose";
import connect from "@/dbConfig/dbConfig";
import User from "@/models/userModel";

export interface AuthenticatedUser {
  id: string;
  username: string;
  email: string;
}

const reject = (error: string) => {
  console.error("Authentication failed:", error);
  return NextResponse.json({ success: false, error }, { status: 401 });
};

// Checks the login token against the account, so it stops working once the
// account is deleted or its password changes. Database errors are thrown rather
// than answered with a 401, which would log the user out
export const verifyUser = async (
  request: NextRequest
): Promise<AuthenticatedUser | NextResponse> => {
  const token = request.cookies.get("token")?.value;
  if (!token) return reject("Authentication required");

  let payload: { id?: unknown; sessionVersion?: number };
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET!) as typeof payload;
  } catch {
    return reject("Invalid or expired token");
  }
  if (typeof payload.id !== "string" || !isValidObjectId(payload.id)) {
    return reject("Invalid or expired token");
  }

  await connect();
  const user = await User.findById(payload.id).select("username email sessionVersion").lean();
  // Tokens and accounts from before versions existed count as version 0
  if (!user || (payload.sessionVersion ?? 0) !== (user.sessionVersion ?? 0)) {
    return reject("Invalid or expired token");
  }
  return { id: payload.id, username: user.username, email: user.email };
};
