import { NextRequest, NextResponse } from "next/server";

// Reads a JSON object body, returning a 400 response for malformed JSON or
// non-object payloads (null, arrays, primitives) instead of letting the
// route's catch block turn them into a 500
export const parseJsonBody = async (
  request: NextRequest
): Promise<Record<string, unknown> | NextResponse> => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return NextResponse.json(
      { success: false, error: "Request body must be a JSON object" },
      { status: 400 }
    );
  }

  return body as Record<string, unknown>;
};
