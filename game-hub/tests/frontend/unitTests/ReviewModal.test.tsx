import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import ReviewModal from "@/app/components/ReviewModal";
import { apiRequest } from "@/helpers/apiRequest";
import { toastAction } from "@/helpers/toastAction";

// Mock dependencies
jest.mock("@/helpers/apiRequest", () => ({
  apiRequest: jest.fn(),
}));

jest.mock("@/helpers/toastAction", () => ({
  toastAction: jest.fn(() => Promise.resolve()),
}));

jest.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "user123", username: "Tester" },
  }),
}));

// Helpers
const renderModal = (props = {}) => {
  const defaultProps = {
    gameId: "game123",
    reviewId: null,
    onClose: jest.fn(),
    onSuccess: jest.fn(),
    existingReview: null,
  };
  return render(<ReviewModal {...defaultProps} {...props} />);
};

describe("ReviewModal Component", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders correctly in 'write review' mode", () => {
    renderModal();
    expect(screen.getByText(/write a review/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/enter review title/i)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/write your thoughts/i)).toBeInTheDocument();
  });

  it("renders correctly in 'edit review' mode", () => {
    renderModal({
      existingReview: { title: "Old Review", body: "Good!", rating: 8 },
      reviewId: "r123",
    });

    expect(screen.getByDisplayValue("Old Review")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Good!")).toBeInTheDocument();
    expect(screen.getByDisplayValue("8")).toBeInTheDocument();
    expect(screen.getByText(/edit your review/i)).toBeInTheDocument();
  });

  it("shows validation error if fields are missing", async () => {
    renderModal();
    fireEvent.click(screen.getByText(/submit review/i));

    expect(await screen.findByText(/please fill out all fields/i)).toBeInTheDocument();
    expect(toastAction).not.toHaveBeenCalled();
  });

  it("calls toastAction with POST for new reviews", async () => {
    renderModal();

    fireEvent.change(screen.getByLabelText(/title/i), {
      target: { value: "Great Game" },
    });
    fireEvent.change(screen.getByLabelText(/rating/i), {
      target: { value: 9 },
    });
    fireEvent.change(screen.getByLabelText(/review/i), {
      target: { value: "Loved it!" },
    });

    fireEvent.click(screen.getByText(/submit review/i));

    await waitFor(() => {
      expect(toastAction).toHaveBeenCalled();
    });

    const [promise, messages] = (toastAction as jest.Mock).mock.calls[0];
    expect(messages.success).toMatch(/review submitted/i);
    expect(apiRequest).toHaveBeenCalledWith(
      "/api/reviews",
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining("Loved it!"),
      })
    );
  });

  it("calls toastAction with PATCH for existing review", async () => {
    renderModal({
      existingReview: { title: "Old Title", body: "Old text", rating: 5 },
      reviewId: "r123",
    });

    fireEvent.change(screen.getByLabelText(/title/i), {
      target: { value: "Updated Title" },
    });
    fireEvent.click(screen.getByText(/submit review/i));

    await waitFor(() => {
      expect(toastAction).toHaveBeenCalled();
    });

    expect(apiRequest).toHaveBeenCalledWith(
      "/api/reviews/r123",
      expect.objectContaining({
        method: "PATCH",
        body: expect.stringContaining("Updated Title"),
      })
    );
  });

  it("calls onClose when clicking cancel", () => {
    const onClose = jest.fn();
    renderModal({ onClose });
    fireEvent.click(screen.getByText(/cancel/i));
    expect(onClose).toHaveBeenCalled();
  });

  it("stays open with the user's text when saving fails", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    (apiRequest as jest.Mock).mockRejectedValueOnce(new Error("Server is down"));
    const onClose = jest.fn();
    renderModal({
      onClose,
      existingReview: { title: "My Title", body: "My text", rating: 5 },
      reviewId: "r123",
    });

    fireEvent.click(screen.getByText(/submit review/i));

    expect(await screen.findByText("Server is down")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("My text")).toBeInTheDocument();
  });

  it("keeps what the user typed when the parent re-renders", () => {
    const props = { gameId: "g1", reviewId: "r1", onClose: jest.fn() };
    const review = () => ({ title: "Old", body: "Text", rating: 5 });
    const { rerender } = render(<ReviewModal {...props} existingReview={review()} />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New title" } });

    rerender(<ReviewModal {...props} existingReview={review()} />);

    expect(screen.getByLabelText("Title")).toHaveValue("New title");
  });
});
