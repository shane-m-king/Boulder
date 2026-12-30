"use client";
import { useState, useEffect } from "react";
import { apiRequest } from "@/helpers/apiRequest";
import { toastAction } from "@/helpers/toastAction";

interface ReviewModalProps {
  gameId: string;
  reviewId?: string | null;
  onClose: () => void;
  onSuccess?: () => void;
  existingReview?: {
    title: string;
    body: string;
    rating: number;
  } | null;
}


export const ReviewModal = ({ gameId, reviewId, onClose, onSuccess, existingReview }: ReviewModalProps) => {
  const [title, setTitle] = useState(existingReview?.title || "");
  const [rating, setRating] = useState<number | "">(existingReview ? existingReview.rating : "");
  const [reviewBody, setReviewBody] = useState(existingReview?.body || "");
  const isEditMode = Boolean(existingReview);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Sets review data if data arrives late. Compares the values rather than the
  // object, which parents may recreate on every render while the user is typing
  const { title: savedTitle, body: savedBody, rating: savedRating } = existingReview ?? {};
  useEffect(() => {
    if (savedTitle === undefined || savedBody === undefined || savedRating === undefined) return;
    setTitle(savedTitle);
    setReviewBody(savedBody);
    setRating(savedRating);
  }, [savedTitle, savedBody, savedRating]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    // Validation (rating of 0 is valid, so check for empty string explicitly;
    // the API only accepts whole-number ratings)
    if (!title.trim() || !reviewBody.trim() || rating === "" || !Number.isInteger(rating) || rating < 0 || rating > 10) {
      setErrorMessage("Please fill out all fields and provide a whole-number rating (0-10).");
      return;
    }

    setIsSubmitting(true);

    try {
      const request = apiRequest(isEditMode ? `/api/reviews/${reviewId}` : `/api/reviews`, {
        method: isEditMode ? "PATCH" : "POST",
        // The server derives the user from the auth token, so it isn't sent here
        body: isEditMode ? JSON.stringify({
          title: title.trim(),
          reviewBody: reviewBody.trim(),
          rating,
        }) : JSON.stringify({
          game: gameId,
          title: title.trim(),
          reviewBody: reviewBody.trim(),
          rating,
        }),
      });

      await toastAction(request, {
        loading: isEditMode ? "Updating your review..." : "Submitting your review...",
        success: isEditMode ? "Review updated!" : "Review submitted!",
        error: (err) => err.message || "Failed to save review.",
      });

      // toastAction swallows errors, so await the request itself to keep the
      // form open when saving fails
      await request;

      // Close modal only if submission succeeds
      setTitle("");
      setRating("");
      setReviewBody("");
      onClose();
      if (onSuccess) onSuccess();
    } catch (err: any) {
      console.error("Error submitting review:", err);
      setErrorMessage(err.message || "Something went wrong while submitting.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-center items-center">
      <div className="bg-boulder-dark border border-boulder-gold/30 rounded-xl p-6 w-full max-w-md shadow-lg relative">
        <h2 className="font-display text-2xl text-boulder-gold mb-4 text-center">
          {isEditMode ? "Edit Your Review" : "Write a Review"}
        </h2>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="review-title" className="block text-sm text-gray-300 mb-1">Title</label>
            <input
              type="text"
              id="review-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full bg-boulder-mid/60 border border-boulder-gold/40 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-boulder-gold"
              placeholder="Enter review title..."
            />
          </div>

          <div>
            <label htmlFor="review-rating" className="block text-sm text-gray-300 mb-1">Rating (0-10)</label>
            <input
              type="number"
              id="review-rating"
              min="0"
              max="10"
              value={rating}
              onChange={(e) => setRating(e.target.value === "" ? "" : Number(e.target.value))}
              className="w-full bg-boulder-mid/60 border border-boulder-gold/40 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-boulder-gold"
            />
          </div>

          <div>
            <label htmlFor="review-body" className="block text-sm text-gray-300 mb-1">Review</label>
            <textarea
              id="review-body"
              value={reviewBody}
              onChange={(e) => setReviewBody(e.target.value)}
              rows={4}
              className="w-full bg-boulder-mid/60 border border-boulder-gold/40 rounded-md px-3 py-2 text-sm focus:ring-2 focus:ring-boulder-gold resize-none"
              placeholder="Write your thoughts about this game..."
            />
          </div>

          {/* Inline error feedback */}
          {errorMessage && (
            <p className="text-red-400 text-sm text-center">{errorMessage}</p>
          )}

          <div className="flex justify-between items-center mt-6">
            <button
              type="button"
              onClick={onClose}
              className="bg-gray-600 text-gray-200 px-4 py-2 rounded-md hover:bg-gray-500 transition-all cursor-pointer"
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              className={`px-4 py-2 rounded-md font-semibold cursor-pointer ${
                isSubmitting
                  ? "bg-boulder-gold/50 cursor-not-allowed"
                  : "bg-boulder-gold text-boulder-dark hover:bg-boulder-accent"
              }`}
            >
              {isSubmitting ? "Submitting..." : "Submit Review"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default ReviewModal;