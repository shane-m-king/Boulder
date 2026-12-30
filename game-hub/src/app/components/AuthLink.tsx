"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { withReturnPath } from "@/helpers/authRedirect";

interface AuthLinkProps {
  href: "/login" | "/register";
  className?: string;
  children: React.ReactNode;
}

// A login or register link that brings people back to the page they were on
export const AuthLink = ({ href, className, children }: AuthLinkProps) => {
  const router = useRouter();
  return (
    <Link
      href={href}
      className={className}
      // The address is worked out on click, as filters change the URL without
      // re-rendering this link
      onNavigate={(e) => {
        e.preventDefault();
        router.push(withReturnPath(href));
      }}
    >
      {children}
    </Link>
  );
};

export default AuthLink;
