import { render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom";
import ProtectedRoute from "@/app/components/ProtectedRoute";
import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";

// Mock dependencies
jest.mock("@/contexts/AuthContext", () => ({
  useAuth: jest.fn(),
}));

jest.mock("next/navigation", () => ({
  useRouter: jest.fn(),
}));

jest.mock("react-hot-toast", () => ({
  error: jest.fn(),
}));

describe("ProtectedRoute Component", () => {
  const mockReplace = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useRouter as jest.Mock).mockReturnValue({ replace: mockReplace });
  });

  it("renders loading screen while authentication is in progress", () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: null,
      loading: true,
    });

    render(
      <ProtectedRoute>
        <div>Protected Content</div>
      </ProtectedRoute>
    );

    expect(screen.getByText(/authenticating/i)).toBeInTheDocument();
  });

  it("renders children when user is authenticated", () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: "123", username: "Tester" },
      loading: false,
    });

    render(
      <ProtectedRoute>
        <div>Protected Content</div>
      </ProtectedRoute>
    );

    expect(screen.getByText(/protected content/i)).toBeInTheDocument();
  });

  it("doesn't redirect again after logging out on the page", async () => {
    const auth = useAuth as jest.Mock;
    const page = <ProtectedRoute><div>Protected Content</div></ProtectedRoute>;
    auth.mockReturnValue({ user: { id: "123" }, loading: false, loggedOut: false });
    const { rerender } = render(page);
    auth.mockReturnValue({ user: null, loading: false, loggedOut: true });
    rerender(<ProtectedRoute><div>Protected Content</div></ProtectedRoute>);

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("remembers a protected page opened after logging out", async () => {
    window.history.replaceState(null, "", "/profile/2");
    (useAuth as jest.Mock).mockReturnValue({ user: null, loading: false, loggedOut: true });
    render(<ProtectedRoute><div>Protected Content</div></ProtectedRoute>);

    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/login?next=%2Fprofile%2F2"));
  });

  it("redirects to login and remembers the page when unauthenticated", async () => {
    window.history.replaceState(null, "", "/players?search=bob");
    (useAuth as jest.Mock).mockReturnValue({
      user: null,
      loading: false,
    });

    render(
      <ProtectedRoute>
        <div>Protected Content</div>
      </ProtectedRoute>
    );

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/login?next=%2Fplayers%3Fsearch%3Dbob");
    });
  });

  it("renders nothing while redirecting unauthenticated users", () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: null,
      loading: false,
    });

    const { container } = render(
      <ProtectedRoute>
        <div>Protected Content</div>
      </ProtectedRoute>
    );

    expect(container).toBeEmptyDOMElement();
  });
});
