import connect from "@/dbConfig/dbConfig";
import Review from "@/models/reviewModel";
import User from "@/models/userModel";
import UserGame from "@/models/userGameModel";
import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/helpers/verifyUser";
import { escapeRegex } from "@/helpers/escapeRegex";
import { getPagination } from "@/helpers/pagination";

// Fields users are allowed to sort by (prevents arbitrary field injection)
const ALLOWED_SORT_FIELDS = ["createdAt", "username"];

export const GET = async (request: NextRequest) => {
  try {
    await connect();

    // Verify token and get user data - return response on failure
    const userData = await verifyUser(request);
    if (userData instanceof NextResponse) return userData;
    
    const { searchParams } = new URL(request.url);

    // Set up pagination
    const { page, limit, skip } = getPagination(searchParams);

    // Set up searching for specific usernames
    const search = (searchParams.get("search") || "").trim();
    const filter = {
      hiddenFromPlayers: { $ne: true },
      ...(search && { username: { $regex: escapeRegex(search), $options: "i" } }),
    };

    // Sort results (fall back to default if requested field isn't allowed)
    const requestedSortField = searchParams.get("sortField") || "createdAt";
    const sortField = ALLOWED_SORT_FIELDS.includes(requestedSortField)
      ? requestedSortField
      : "createdAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? 1 : -1;
    const sort: Record<string, 1 | -1> = { [sortField]: sortOrder, _id: 1 }; // _id keeps pagination stable

    // Protect emails and passwords
    const safeFields = { email: 0, password: 0, sessionVersion: 0 };

    // Get users
    const users = await User.find(filter, safeFields)
      .skip(skip)
      .limit(limit)
      .sort(sort);

    // How much each of these users has added
    const countByUser = [
      { $match: { user: { $in: users.map((user) => user._id) } } },
      { $group: { _id: "$user", count: { $sum: 1 } } },
    ];
    const [gameCounts, reviewCounts] = (
      await Promise.all([UserGame.aggregate(countByUser), Review.aggregate(countByUser)])
    ).map((counts) => new Map(counts.map(({ _id, count }) => [String(_id), count])));

    // Mark who is current user
    const updatedUsers = users.map((user) => ({
      ...user.toObject(),
      isCurrentUser: userData.id === user._id.toString(),
      gameCount: gameCounts.get(String(user._id)) ?? 0,
      reviewCount: reviewCounts.get(String(user._id)) ?? 0,
    }));

    const totalUsers = await User.countDocuments(filter);
    const totalPages = Math.ceil(totalUsers / limit);

    return NextResponse.json({
      success: true,
      message: "Users retrieved successfully",
      data: {
        users: updatedUsers,
        page,
        limit,
        total: totalUsers,
        totalPages,
      }
    }, { status: 200 });

  } catch (error: any) {
    console.error("Error fetching users: ", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch users" },
      { status: 500 }
    );
  }
};