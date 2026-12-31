"use client";

import Link from "next/link";
import { Settings } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import AuthLink from "./AuthLink";

const Navbar = () => {
  const { user, logout } = useAuth();

  return (
    <nav className="bg-boulder-dark/90 backdrop-blur-md border-b border-boulder-gold/40 text-foreground sticky top-0 z-50 w-full">
      <div className="container mx-auto flex justify-between items-center py-4 px-4 max-[400px]:px-3 max-[360px]:px-2 sm:px-6">
        {/* Logo */}
        <Link
          href="/"
          className="font-display text-lg max-[360px]:text-base sm:text-2xl font-bold bg-gradient-to-r from-boulder-gold to-boulder-accent bg-clip-text text-transparent sm:tracking-widest hover:opacity-90 transition-opacity"
        >
          Boulder
        </Link>

        {/* Links */}
        <div className="flex items-center gap-3 max-[400px]:gap-2 max-[360px]:gap-1.5 sm:gap-6 font-body text-sm max-[400px]:text-xs">
          <Link
            href="/games"
            className="hover:text-boulder-accent transition-colors"
          >
            Games
          </Link>

          {user ? (
            <>
              <Link
                href="/players"
                className="hover:text-boulder-accent transition-colors"
              >
                Players
              </Link>
              <Link
                href="/profile"
                className="hover:text-boulder-accent transition-colors"
              >
                Profile
              </Link>
              <button
                onClick={logout}
                className="bg-boulder-gold text-boulder-dark font-semibold rounded-md px-3 max-[360px]:px-2 py-1 hover:bg-boulder-accent hover:shadow-lg transition-all cursor-pointer"
              >
                Logout
              </button>
              <Link
                href="/settings"
                aria-label="Settings"
                title="Settings"
                className="hover:text-boulder-accent transition-colors"
              >
                <Settings className="w-5 h-5" aria-hidden />
              </Link>
            </>
          ) : (
            <>
              <AuthLink
                href="/login"
                className="hover:text-boulder-accent transition-colors cursor-pointer"
              >
                Login
              </AuthLink>
              <AuthLink
                href="/register"
                className="bg-boulder-gold text-boulder-dark font-semibold rounded-md px-3 py-1 hover:bg-boulder-accent hover:shadow-lg transition-all"
              >
                Register
              </AuthLink>
            </>
          )}
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
