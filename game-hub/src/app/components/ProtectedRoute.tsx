"use client";

import { useAuth } from "@/contexts/AuthContext";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { withReturnPath } from "@/helpers/authRedirect";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export const ProtectedRoute = ({ children }: ProtectedRouteProps) => {
  const { user, loading, loggedOut } = useAuth();
  const router = useRouter();
  const hadUser = useRef(false);

  useEffect(() => {
    if (user) hadUser.current = true;
    if (loading || user) return;

    // Logging out while on this page already goes to a plain login page
    if (loggedOut && hadUser.current) return;

    // Redirect to login if no user found, and come back here afterwards.
    // Replaces this page, so Back doesn't return to it and redirect again
    const timer = setTimeout(() => router.replace(withReturnPath("/login")), 50);
    // toast.error("Must be logged in"); Eventually can have this, but not triggering on regular logouts.
    return () => clearTimeout(timer);
  }, [user, loading, loggedOut, router]);

  // Show loading during check
  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-boulder-dark text-foreground">
        <p className="text-lg font-body text-boulder-gold animate-pulse">
          Authenticating...
        </p>
      </div>
    );
  }

  if (user) return <>{children}</>;

  // If not authenticated, render nothing while redirecting
  return null;
}

export default ProtectedRoute;