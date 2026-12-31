import connect from "@/dbConfig/dbConfig";
import User from "@/models/userModel";
import { NextRequest, NextResponse } from "next/server";
import bcryptjs from "bcryptjs";
import { passwordSchema } from "@/helpers/accountSchemas";
import { setAuthCookie } from "@/helpers/authCookie";
import { confirmOwner } from "@/helpers/confirmOwner";

export const PATCH = async (request: NextRequest, context: { params: Promise<{ id: string }> }) => {
  try {
    await connect();
    const { id } = await context.params;

    const body = await confirmOwner(request, id);
    if (body instanceof NextResponse) return body;

    const newPassword = passwordSchema.safeParse(body.newPassword);
    if (!newPassword.success) {
      return NextResponse.json(
        { success: false, error: newPassword.error.issues[0].message },
        { status: 400 }
      );
    }
    if (newPassword.data === body.currentPassword) {
      return NextResponse.json(
        { success: false, error: "New password must be different from the current one" },
        { status: 400 }
      );
    }

    // Raising the version ends every existing login, on all devices
    const user = await User.findByIdAndUpdate(
      id,
      {
        $set: { password: await bcryptjs.hash(newPassword.data, 10) },
        $inc: { sessionVersion: 1 },
      },
      { returnDocument: "after" }
    );
    if (!user) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 });
    }

    const response = NextResponse.json(
      { success: true, message: "Password updated successfully", data: { id } },
      { status: 200 }
    );
    setAuthCookie(response, user); // keeps this device logged in
    return response;
  } catch (error) {
    console.error("Error updating password: ", error);
    return NextResponse.json({ success: false, error: "Failed to update password" }, { status: 500 });
  }
};
