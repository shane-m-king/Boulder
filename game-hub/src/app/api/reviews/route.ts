import connect from "@/dbConfig/dbConfig";
import { NextRequest, NextResponse } from "next/server";
import Review from "@/models/reviewModel";
import Game from "@/models/gameModel";
import User from "@/models/userModel";
import { verifyUser } from "@/helpers/verifyUser";
import { invalidId } from "@/helpers/invalidId";
import { parseJsonBody } from "@/helpers/parseJsonBody";
import { isDuplicateKeyError } from "@/helpers/isDuplicateKeyError";

export const GET = async (request: NextRequest) => {
  try {
    return NextResponse.json(
      { success: false, error: "Reviews are available by game or user through the /games/id/reviews and /users/id/reviews routes"},
      { status: 404 }
    );
  } catch (error: any) {
    console.error("Error fetching API: ", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch API" },
      { status: 500 }
    );
  }
}

export const POST = async (request: NextRequest) => {
  try {
    await connect();

    // Verify token and get user data - return response on failure
    const userData = await verifyUser(request);
    if (userData instanceof NextResponse) return userData;

    // Reject tokens for accounts that no longer exist (a JWT stays valid for
    // up to 24h after the account is deleted)
    const userExists = await User.exists({ _id: userData.id });
    if (!userExists) {
      console.error("Token references a deleted account");
      return NextResponse.json(
        { success: false, error: "Invalid or expired token" },
        { status: 401 }
      );
    }

    const body = await parseJsonBody(request);
    if (body instanceof NextResponse) return body;
    const { game, rating } = body;

    // Trim before the emptiness check so whitespace-only fields are rejected
    const title = typeof body.title === "string" ? body.title.trim() : "";
    const reviewBody = typeof body.reviewBody === "string" ? body.reviewBody.trim() : "";

    // Validate fields
    if (typeof game !== "string" || !game || !title || !reviewBody) {
      console.error("Missing review fields");
      return NextResponse.json(
        { success: false, error: "Review fields missing." },
        { status: 400 }
      );
    }

    // Check if [id] is valid ObjectId
    const idCheckFailed = invalidId(game);
    if (idCheckFailed) return idCheckFailed;

    // Ensure rating is within range
    if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 0 || rating > 10) {
      console.error("Invalid rating");
      return NextResponse.json(
        { success: false, error: "Rating must be 0-10." },
        { status: 400 }
      );
    }

    // Check title length
    if (title.length > 40) {
      console.error("Review title too long");
      return NextResponse.json(
        { success: false, error: "Review title maximum 40 characters" },
        { status: 400 }
      );
    }

    // Check review body length
    if (reviewBody.length > 400) {
      console.error("Review body too long");
      return NextResponse.json(
        { success: false, error: "Review body maximum 400 characters" },
        { status: 400 }
      );
    }

    // Ensure the game exists before attaching a review to it
    const gameExists = await Game.exists({ _id: game });
    if (!gameExists) {
      console.error("Game not found");
      return NextResponse.json(
        { success: false, error: "Game not found." },
        { status: 404 }
      );
    }

    // Prevent duplicate reviews from user on one game
    const existingReview = await Review.findOne({
      user: userData.id,
      game,
    });

    if (existingReview) {
      console.error("User has already reviewed this game");
      return NextResponse.json(
        { success: false, error: "User already reviewed this game." },
        { status: 409 }
      );
    }

    // Create review
    const newReview = await Review.create({
      user: userData.id,
      game,
      rating,
      title,
      reviewBody,
    });

    // Show user and game in response
    const populatedReview = await newReview.populate([
      { path: "user", select: "username" },
      { path: "game", select: "title" }
    ]);

    return NextResponse.json(
      {
        success: true,
        message: "Review created successfully.",
        data: {
          review: populatedReview
        }  
      },
      { status: 201 }
    );
  } catch (error: any) {
    // Two identical requests at once can both pass the check above
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { success: false, error: "User already reviewed this game." },
        { status: 409 }
      );
    }
    console.error("Error creating review:", error);
    return NextResponse.json(
      { success: false, error: "Failed to create review." },
      { status: 500 }
    );
  }
};