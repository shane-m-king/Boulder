import { NextRequest, NextResponse } from "next/server";
import bcryptjs from "bcryptjs";
import User from "@/models/userModel";
import { invalidId } from "@/helpers/invalidId";
import { parseJsonBody } from "@/helpers/parseJsonBody";
import { AUTH_RATE_LIMIT, checkRateLimit, resetRateLimit } from "@/helpers/rateLimit";
import { verifyUser } from "@/helpers/verifyUser";

const fail = (error: string, status: number, headers?: HeadersInit) => {
  console.error("Account change refused:", error);
  return NextResponse.json({ success: false, error }, { status, headers });
};

// Guards sensitive account changes: only the logged-in owner, who also has to
// send their current password as `currentPassword`. Resolves to the request
// body, or to the response to return if any check fails
export const confirmOwner = async (request: NextRequest, id: string) => {
  const idCheckFailed = invalidId(id);
  if (idCheckFailed) return idCheckFailed;

  const userData = await verifyUser(request);
  if (userData instanceof NextResponse) return userData;
  if (userData.id !== id) return fail("Unauthorized", 403);

  const body = await parseJsonBody(request);
  if (body instanceof NextResponse) return body;
  const { currentPassword } = body;
  if (typeof currentPassword !== "string" || !currentPassword) {
    return fail("Please enter your current password", 400);
  }

  // Per account, so guessing doesn't get easier from several places at once
  const limitKey = `${id}:confirm-password`;
  const limit = await checkRateLimit(limitKey, AUTH_RATE_LIMIT);
  if (limit.limited) {
    return fail("Too many attempts. Please try again later.", 429, {
      "Retry-After": String(limit.retryAfter),
    });
  }

  const user = await User.findById(id).select("password").lean();
  // Not a 401, which the site treats as an expired session
  if (!user || !(await bcryptjs.compare(currentPassword, user.password))) {
    return fail("Current password is incorrect", 403);
  }

  await resetRateLimit(limitKey);
  return body;
};
