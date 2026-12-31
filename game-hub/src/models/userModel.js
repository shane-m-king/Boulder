import mongoose from "mongoose";
const { Schema, models, model } = mongoose;

mongoose.set("strictQuery", true);

const userSchema = new Schema(
  {
    username: {
      type: String,
      required: [true, "Please provide a username"],
      unique: true,
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Please provide an email"],
      unique: true,
      trim: true,
      match: [/^\S+@\S+\.\S+$/, "Please provide a valid email address"],
    },
    password: {
      type: String,
      required: [true, "Please provide a password"],
    },
    bio: {
      type: String,
      default: "",
    },
    // Raised to end every existing login (see helpers/verifyUser.ts)
    sessionVersion: {
      type: Number,
      default: 0,
    },
    hiddenFromPlayers: {
      type: Boolean, // left out of the Players page and its search
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

const User = models.User || model("User", userSchema);

export default User;
