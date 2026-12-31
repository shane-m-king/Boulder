import connect from "@/dbConfig/dbConfig";
import User from "@/models/userModel";
import { NextRequest, NextResponse } from "next/server";
import { emailSchema } from "@/helpers/accountSchemas";
import { confirmOwner } from "@/helpers/confirmOwner";
import { isDuplicateKeyError } from "@/helpers/isDuplicateKeyError";

export const PATCH = async (request: NextRequest, context: { params: Promise<{ id: string }> }) => {
  try {
    await connect();
    const { id } = await context.params;

    const body = await confirmOwner(request, id);
    if (body instanceof NextResponse) return body;

    const email = emailSchema.safeParse(body.email);
    if (!email.success) {
      return NextResponse.json(
        { success: false, error: email.error.issues[0].message },
        { status: 400 }
      );
    }

    await User.updateOne({ _id: id }, { email: email.data });

    return NextResponse.json(
      { success: true, message: "Email updated successfully", data: { email: email.data } },
      { status: 200 }
    );
  } catch (error) {
    // The unique index catches addresses that belong to another account
    if (isDuplicateKeyError(error)) {
      return NextResponse.json({ success: false, error: "Email already in use" }, { status: 400 });
    }
    console.error("Error updating email: ", error);
    return NextResponse.json({ success: false, error: "Failed to update email" }, { status: 500 });
  }
};
