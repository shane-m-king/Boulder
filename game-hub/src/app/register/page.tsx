"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { getNextPath } from "@/helpers/authRedirect";
import { toastAction } from "@/helpers/toastAction";
import AuthLink from "../components/AuthLink";
import { formatRetryAfter } from "@/helpers/retryAfter";

const RegisterPage = () => {
  const router = useRouter();
  const { login, user, loading } = useAuth();

  const [formData, setFormData] = useState({
    email: "",
    username: "",
    password: "",
  });

  const onRegister = async (e: React.FormEvent) => {
    e.preventDefault();

    await toastAction(
      (async () => {
        const res = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(formData),
          credentials: "include",
        });

        const data = await res.json();
        if (!res.ok) {
          if (res.status === 429) {
            const retryAfter = Number(res.headers.get("Retry-After"));
            throw new Error(
              `Too many attempts. Please try again in ${formatRetryAfter(retryAfter)}.`
            );
          }
          throw new Error(data.error || "Registration failed");
        }

        await login(formData.username, formData.password);
      })(),
      {
        loading: "Creating your account...",
        success: "Welcome to Boulder!",
        error: (err) => err.message || "Registration failed",
      }
    );
  };

  useEffect(() => {
    if (!loading && user) {
      // Replaces this page, so Back doesn't return to it and redirect again
      router.replace(getNextPath() ?? `/profile/${user.id}`);
    }
  }, [user, loading, router]);

  const buttonDisabled =
    !formData.email || !formData.username || !formData.password;

  return (
    <div className="flex items-center justify-center w-full min-h-[calc(100vh-4.1rem)] bg-gradient-to-br from-boulder-dark via-boulder-mid to-boulder-dark text-foreground overflow-hidden">
      <div className="w-full max-w-md bg-boulder-mid/70 backdrop-blur-md shadow-2xl rounded-2xl p-8 border border-boulder-gold animate-fadeIn">
        <h1 className="text-4xl font-display font-bold text-center mb-6 tracking-wide bg-gradient-to-r from-boulder-gold to-boulder-accent bg-clip-text text-transparent uppercase">
          Boulder
        </h1>
        <p className="text-center text-gray-400 mb-8 font-body">
          Every climb begins with a single push.
        </p>

        <form onSubmit={onRegister} noValidate className="space-y-5 font-body">
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-semibold text-gray-300 mb-1 uppercase tracking-wider"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              value={formData.email}
              onChange={(e) =>
                setFormData({ ...formData, email: e.target.value })
              }
              placeholder="you@example.com"
              className="w-full px-4 py-2 bg-boulder-dark/70 border border-boulder-mid rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-boulder-gold"
            />
          </div>

          <div>
            <label
              htmlFor="username"
              className="block text-sm font-semibold text-gray-300 mb-1 uppercase tracking-wider"
            >
              Username
            </label>
            <input
              id="username"
              type="text"
              value={formData.username}
              onChange={(e) =>
                setFormData({ ...formData, username: e.target.value })
              }
              placeholder="Choose a username"
              className="w-full px-4 py-2 bg-boulder-dark/70 border border-boulder-mid rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-boulder-gold"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-sm font-semibold text-gray-300 mb-1 uppercase tracking-wider"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              value={formData.password}
              onChange={(e) =>
                setFormData({ ...formData, password: e.target.value })
              }
              placeholder="••••••••"
              className="w-full px-4 py-2 bg-boulder-dark/70 border border-boulder-mid rounded-lg text-gray-100 focus:outline-none focus:ring-2 focus:ring-boulder-gold"
            />
          </div>

          <button
            type="submit"
            disabled={buttonDisabled}
            className={`w-full py-2 font-display font-semibold rounded-lg transition-all uppercase tracking-wide ${
              buttonDisabled
                ? "bg-boulder-mid text-gray-400 cursor-not-allowed"
                : "bg-boulder-gold text-boulder-dark hover:bg-boulder-accent hover:shadow-lg hover:-translate-y-0.5 cursor-pointer"
            }`}
          >
            Register
          </button>
        </form>

        <p className="text-center text-sm text-gray-400 mt-6">
          Already have an account?{" "}
          <AuthLink
            href="/login"
            className="text-boulder-gold hover:text-boulder-accent font-medium"
          >
            Login here
          </AuthLink>
        </p>
      </div>
    </div>
  );
};

export default RegisterPage;
