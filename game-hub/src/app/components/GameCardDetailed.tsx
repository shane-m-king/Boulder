"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiRequest } from "@/helpers/apiRequest";
import { useAuth } from "@/contexts/AuthContext";
import { toastAction } from "@/helpers/toastAction";
import { STATUSES } from "@/constants/statuses";
import toast from "react-hot-toast";
import Link from "next/link";
import ReviewModal from "./ReviewModal";
import DeleteReviewButton from "./DeleteReviewButton";
import GamePages from "./GamePages";

interface Game {
  _id: string;
  title: string;
  summary?: string;
  genres: string[];
  platforms: string[];
  thumbnailUrl?: string;
  releaseDate: string;
}

interface Review {
  _id: string;
  title: string;
  rating: number;
  reviewBody: string;
  user: { _id: string; username: string } | null; // null if the reviewer's account is gone
}

export const GameCardDetailed = ({ gameId }: { gameId?: string }) => {
  const { user } = useAuth();
  const [game, setGame] = useState<Game | null>(null);
  const [reviews, setReviews] = useState<Review[] | null>(null); // null until first loaded
  const [reviewPage, setReviewPage] = useState(1);
  const [reviewTotalPages, setReviewTotalPages] = useState(1);
  const [reviewsLoading, setReviewsLoading] = useState(true);
  const [reviewsVersion, setReviewsVersion] = useState(0); // bumped to force a refetch
  const reviewsRef = useRef<HTMLDivElement | null>(null);
  const [loading, setLoading] = useState(true);
  const [inLibrary, setInLibrary] = useState<boolean | null>(null);
  const [status, setStatus] = useState<string>("Not Owned");
  // undefined until we know whether the user has reviewed this game
  const [ownReview, setOwnReview] = useState<Review | null | undefined>(undefined);
  const [showReviewModal, setShowReviewModal] = useState(false);
  const userId = user?.id;

  // Looked up separately because the review list is paginated and may not
  // include the user's own review
  const fetchOwnReview = useCallback(async (): Promise<Review | null> => {
    try {
      const { reviews } = await apiRequest<{ reviews: Review[] }>(
        `/api/games/${gameId}/reviews?user=${userId}`
      );
      return reviews[0] ?? null;
    } catch (err) {
      console.error("Failed to fetch your review:", err);
      return null;
    }
  }, [gameId, userId]);

  useEffect(() => {
    if (!gameId || !userId) return;
    setOwnReview(undefined);

    let stale = false;
    fetchOwnReview().then((review) => {
      if (!stale) setOwnReview(review);
    });
    return () => {
      stale = true;
    };
  }, [gameId, userId, fetchOwnReview]);

  const handleReviewSaved = async () => {
    // Reviews are sorted by last update, so the saved one is now on page 1
    setReviewPage(1);
    setReviewsVersion((v) => v + 1);
    setOwnReview(await fetchOwnReview());
  };

  const handleReviewDeleted = () => {
    setOwnReview(null);
    setReviewsVersion((v) => v + 1);
  };

  const handleReviewPageChange = (page: number) => {
    setReviewPage(page);
    reviewsRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Fetch one page of reviews
  useEffect(() => {
    if (!gameId) return;

    // Set once a newer request replaces this one, so a slow response can't
    // overwrite newer results
    let stale = false;

    const fetchReviews = async () => {
      setReviewsLoading(true);
      try {
        const data = await apiRequest<{ reviews: Review[]; totalPages: number }>(
          `/api/games/${gameId}/reviews?page=${reviewPage}`
        );
        if (stale) return;

        // Reviews may have been deleted since the page count was loaded
        if (reviewPage > 1 && reviewPage > data.totalPages) {
          setReviewPage(Math.max(data.totalPages, 1));
          return;
        }
        setReviews(data.reviews);
        setReviewTotalPages(data.totalPages);
      } catch (err) {
        if (stale) return;
        console.error("Failed to load reviews:", err);
        toast.error("Failed to load reviews.");
      } finally {
        if (!stale) setReviewsLoading(false);
      }
    };

    fetchReviews();
    return () => {
      stale = true;
    };
  }, [gameId, reviewPage, reviewsVersion]);

  useEffect(() => {
    if (!gameId) return;

    const fetchGame = async () => {
      setLoading(true);
      try {
        const { game } = await apiRequest<{ game: Game }>(`/api/games/${gameId}`);
        setGame(game);
      } catch (err: any) {
        toast.error(err.message || "Failed to load game data.");
      } finally {
        setLoading(false);
      }
    };

    fetchGame();
  }, [gameId]);

  // If logged in, check if game is in user library and get status. Separate from
  // the game itself, which shouldn't load again once the login is confirmed
  useEffect(() => {
    if (!gameId || !userId) return;

    let stale = false;
    const fetchLibraryStatus = async () => {
      let libraryStatus: string | undefined;
      try {
        const data = await apiRequest<{ userGame?: { status: string } }>(
          `/api/users/${userId}/games/${gameId}`
        );
        libraryStatus = data.userGame?.status;
      } catch {
        // The API answers 404 when the game isn't in the library
      }
      if (stale) return;
      setInLibrary(libraryStatus !== undefined);
      setStatus(libraryStatus ?? "Not Owned");
    };

    fetchLibraryStatus();
    return () => {
      stale = true;
    };
  }, [gameId, userId]);

  // Handlers
  const handleAdd = async () => {
    if (!user || !game) return;
    setInLibrary(true);

    await toastAction(
      apiRequest(`/api/users/${user.id}/games`, {
        method: "POST",
        body: JSON.stringify({ game: game._id, status: "Not Owned", notes: "" }),
      }),
      {
        loading: "Adding to your library...",
        success: "Added to your library!",
        error: (err: any) => {
          setInLibrary(false);
          return err.message || "Failed to add game.";
        },
      }
    );
  };

  const handleRemove = async () => {
    if (!user || !game) return;
    setInLibrary(false);
    await toastAction(
      apiRequest(`/api/users/${user.id}/games/${game._id}`, {
        method: "DELETE",
      }),
      {
        loading: "Removing from your library...",
        success: "Removed from your library!",
        error: (err) => {
          setInLibrary(true);
          return err.message || "Failed to remove game.";
        },
      }
    );
  };

  const handleStatusChange = async (newStatus: string) => {
    if (!user || !game) return;
    const previousStatus = status;
    setStatus(newStatus);

    await toastAction(
      apiRequest(`/api/users/${user.id}/games/${game._id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: newStatus }),
      }),
      {
        loading: "Updating status...",
        success: `Status set to "${newStatus}"`,
        error: (err) => {
          setStatus(previousStatus);
          return err.message || "Failed to update status.";
        },
      }
    );
  };

  if (loading || !gameId)
    return (
      <div className="max-w-4xl mx-auto py-12 px-4 text-center text-gray-400 animate-pulse">
        <div className="h-64 bg-boulder-mid/40 rounded-xl mb-8"></div>
        <div className="space-y-3">
          <div className="h-6 bg-boulder-mid/50 rounded w-1/2 mx-auto"></div>
          <div className="h-4 bg-boulder-mid/40 rounded w-3/4 mx-auto"></div>
          <div className="h-4 bg-boulder-mid/40 rounded w-2/3 mx-auto"></div>
        </div>
      </div>
    );

  if (!game)
    return (
      <p className="text-center text-red-400 mt-10">
        Could not find game details.
      </p>
    );

  return (
    <div className="max-w-5xl mx-auto text-foreground py-10 px-4">
      {/* Game Info */}
      <div className="flex flex-col md:flex-row gap-8">
        {game.thumbnailUrl ? (
          <img
            src={game.thumbnailUrl}
            alt={game.title}
            className="rounded-xl shadow-lg w-full md:w-1/3 object-cover border border-boulder-gold/30"
          />
        ) : (
          <div className="flex items-center justify-center w-full md:w-1/3 h-64 bg-boulder-mid/60 rounded-xl text-gray-500 text-sm">
            No image available
          </div>
        )}

        <div className="flex-1">
          <h1 className="font-display text-4xl font-bold text-boulder-gold mb-2">
            {game.title}
          </h1>
          <p className="text-gray-400 mb-4">
            Released:{" "}
            {game.releaseDate
              ? new Date(game.releaseDate).toLocaleDateString(undefined, { timeZone: "UTC" })
              : "Unknown"}
          </p>

          {game.summary ? (
            <p className="mb-6 text-gray-300 leading-relaxed">{game.summary}</p>
          ) : (
            <p className="mb-6 italic text-gray-500">No summary provided.</p>
          )}

          <div className="space-y-1 text-sm">
            <p>
              <strong className="text-boulder-accent">Genres:</strong>{" "}
              {game.genres?.length > 0 ? game.genres.join(", ") : "N/A"}
            </p>
            <p>
              <strong className="text-boulder-accent">Platforms:</strong>{" "}
              {game.platforms?.length > 0 ? game.platforms.join(", ") : "N/A"}
            </p>
          </div>

          {user && (
            <div className="mt-8 flex flex-col sm:flex-row sm:items-center gap-4">
              {/* If not in library → Add button */}
              {inLibrary === false && (
                <button
                  onClick={handleAdd}
                  className="bg-boulder-gold text-boulder-dark font-semibold px-4 py-2 rounded-md hover:bg-boulder-accent hover:shadow-lg transition-all cursor-pointer"
                >
                  Add to Library
                </button>
              )}
          
              {/* If in library → Remove button + Status dropdown */}
              {inLibrary && (
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    onClick={handleRemove}
                    className="bg-red-500/80 hover:bg-red-500 text-white font-semibold px-4 py-2 rounded-md transition-all cursor-pointer"
                  >
                    Remove from Library
                  </button>
          
                  {/* Status Selector */}
                  <div className="flex items-center gap-2">
                    <select
                      id="status"
                      value={status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="bg-boulder-mid/60 border border-boulder-gold/40 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-boulder-gold cursor-pointer"
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </div>
          )}

        </div>
      </div>

      {/* Divider */}
      <div className="border-t border-boulder-gold/20 mt-10 mb-8"></div>

      {/* Reviews (scroll margin clears the sticky navbar) */}
      <div ref={reviewsRef} className="scroll-mt-24">
        <div className="flex flex-wrap justify-between items-center gap-4 mb-4">
          <h2 className="font-display text-2xl text-boulder-accent">Reviews</h2>
          {user && ownReview !== undefined && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => setShowReviewModal(true)}
                className="bg-boulder-gold text-boulder-dark font-semibold px-4 py-2 rounded-md hover:bg-boulder-accent hover:shadow-lg transition-all cursor-pointer"
              >
                {ownReview ? "Edit Your Review" : "Write a Review"}
              </button>
              {ownReview && (
                <DeleteReviewButton reviewId={ownReview._id} onDeleted={handleReviewDeleted} />
              )}
            </div>
          )}
        </div>
        {!reviews ? (
          <p className="text-gray-400 italic">
            {reviewsLoading ? "Loading reviews..." : "Reviews couldn't be loaded."}
          </p>
        ) : reviews.length > 0 ? (
          <ul className={`space-y-4 transition-opacity ${reviewsLoading ? "opacity-50" : ""}`}>
            {reviews.map((r) => (
              <li
                key={r._id}
                className="bg-boulder-mid/50 p-4 rounded-lg border border-boulder-gold/20 hover:border-boulder-gold/40 transition-all"
              >
                <div className="flex justify-between items-center mb-2">
                  <p className="font-semibold text-boulder-gold">
                    {r.user ? (
                      <Link
                        href={`/profile/${r.user._id}`}
                        className="hover:text-boulder-accent hover:underline"
                      >
                        {r.user.username}
                      </Link>
                    ) : (
                      "Deleted user"
                    )}
                  </p>
                  <p className="text-sm text-gray-400">⭐ {r.rating}/10</p>
                </div>
                <h3 className="font-display text-lg mb-1">{r.title}</h3>
                <p className="text-gray-300 text-sm leading-relaxed">
                  {r.reviewBody}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-gray-400 italic">
            No reviews yet. Be the first to review this game!
          </p>
        )}
        {reviewTotalPages > 1 && (
          <GamePages
            page={reviewPage}
            totalPages={reviewTotalPages}
            setPage={handleReviewPageChange}
          />
        )}
      </div>

      {/* Not tied to user, so an expired session doesn't discard a half-written review */}
      {showReviewModal && (
        <ReviewModal
          gameId={game._id}
          reviewId={ownReview?._id}
          existingReview={
            ownReview
              ? { title: ownReview.title, body: ownReview.reviewBody, rating: ownReview.rating }
              : null
          }
          onClose={() => setShowReviewModal(false)}
          onSuccess={handleReviewSaved}
        />
      )}
    </div>
  );
}

export default GameCardDetailed;
