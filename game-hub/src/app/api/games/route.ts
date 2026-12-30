import connect from "@/dbConfig/dbConfig";
import Game from "@/models/gameModel";
import { NextRequest, NextResponse } from "next/server";
import { escapeRegex } from "@/helpers/escapeRegex";
import { getPagination } from "@/helpers/pagination";
import { POPULARITY_ORDER, searchGames } from "@/helpers/searchGames";

export const GET = async (request: NextRequest) => {
  try {
    await connect();

    const { searchParams } = new URL(request.url);

    const { page, limit, skip } = getPagination(searchParams);

    const search = searchParams.get("search")?.trim();
    const genre = searchParams.get("genre")?.trim();
    const platform = searchParams.get("platform")?.trim();

    const match: Record<string, any> = {};

    // Genre values come from a fixed dropdown of IGDB names, so an exact
    // match is safe and lets MongoDB use the genres index (regex can't)
    if (genre) {
      match.genres = genre;
    }

    // Platform is free text. There are only a few hundred platform names, so
    // find the matching ones first and let MongoDB look those up by index
    if (platform) {
      const platformRegex = new RegExp(escapeRegex(platform), "i");
      const platformNames: string[] = await Game.distinct("platforms");
      match.platforms = { $in: platformNames.filter((name) => platformRegex.test(name)) };
    }

    // The page and the total are separate queries: combined in one $facet,
    // MongoDB has to load every matching game to return a single page
    const listGames = async () => {
      const [games, total] = await Promise.all([
        Game.find(match).sort(POPULARITY_ORDER).skip(skip).limit(limit).lean(),
        Object.keys(match).length > 0
          ? Game.countDocuments(match)
          : Game.estimatedDocumentCount(),
      ]);
      return { games, total };
    };

    const { games, total: totalGames } = search
      ? await searchGames(search, match, { skip, limit })
      : await listGames();
    const totalPages = Math.ceil(totalGames / limit);

    return NextResponse.json(
      {
        success: true,
        message: "Games retrieved successfully",
        data: {
          games,
          page,
          limit,
          total: totalGames,
          totalPages,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching games:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch games" },
      { status: 500 }
    );
  }
};
