"use client";
import { useEffect, useState } from "react";
import { apiRequest } from "@/helpers/apiRequest";
import { toastAction } from "@/helpers/toastAction";

interface DeleteReviewButtonProps {
  reviewId: string;
  onDeleted: () => void;
}

export const DeleteReviewButton = ({ reviewId, onDeleted }: DeleteReviewButtonProps) => {
  const [confirming, setConfirming] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Close on Escape, unless the delete is already on its way
  useEffect(() => {
    if (!confirming || isDeleting) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setConfirming(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [confirming, isDeleting]);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const request = apiRequest(`/api/reviews/${reviewId}`, { method: "DELETE" });
      await toastAction(request, {
        loading: "Deleting your review...",
        success: "Review deleted!",
        error: (err) => err.message || "Failed to delete review.",
      });

      // toastAction swallows errors, so await the request itself to keep the
      // confirmation open when deleting fails
      await request;
      setConfirming(false);
      onDeleted();
    } catch (err) {
      console.error("Error deleting review:", err);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="border border-red-500/60 text-red-400 font-semibold px-4 py-2 rounded-md hover:bg-red-500 hover:text-white transition-all cursor-pointer"
      >
        Delete Review
      </button>

      {confirming && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-center items-center p-4">
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-review-title"
            aria-describedby="delete-review-text"
            className="bg-boulder-dark border border-boulder-gold/30 rounded-xl p-6 w-full max-w-sm shadow-lg text-center"
          >
            <h2 id="delete-review-title" className="font-display text-xl text-boulder-gold mb-3">
              Delete your review?
            </h2>
            <p id="delete-review-text" className="text-sm text-gray-300 mb-6">
              This can&apos;t be undone.
            </p>
            <div className="flex justify-between">
              <button
                type="button"
                autoFocus
                onClick={() => setConfirming(false)}
                disabled={isDeleting}
                className="bg-gray-600 text-gray-200 px-4 py-2 rounded-md hover:bg-gray-500 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={isDeleting}
                className="bg-red-500/80 hover:bg-red-500 text-white font-semibold px-4 py-2 rounded-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default DeleteReviewButton;
