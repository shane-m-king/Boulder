import { z } from "zod";

// Rules shared by registration and settings
export const emailSchema = z
  .string({ message: "Invalid email address" })
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: "Invalid email address" }));

export const passwordSchema = z
  .string({ message: "Password is required" })
  .min(6, { message: "Password minimum 6 characters" })
  .max(30, { message: "Password maximum 30 characters" });
