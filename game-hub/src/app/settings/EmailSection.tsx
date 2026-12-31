"use client";
import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/helpers/apiRequest";
import { toastAction } from "@/helpers/toastAction";
import { Field, Section, buttonStyle } from "./ui";

export const EmailSection = () => {
  const { user, refreshUser } = useAuth();
  const [email, setEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const result = await toastAction(
      apiRequest<{ email: string }>(`/api/users/${user?.id}/email`, {
        method: "PATCH",
        body: JSON.stringify({ email, currentPassword }),
      }),
      {
        loading: "Updating your email...",
        success: "Email updated!",
        error: (err) => err.message || "Failed to update your email.",
      }
    );
    setSaving(false);
    if (!result) return;
    setEmail("");
    setCurrentPassword("");
    await refreshUser();
  };

  return (
    <Section title="Email">
      <p className="text-sm text-gray-300 mb-4 break-words">
        Current email: <strong>{user?.email}</strong>. Only you can see it.
      </p>
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field
          id="settings-email"
          label="New email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          id="settings-email-password"
          label="Current password"
          type="password"
          autoComplete="current-password"
          required
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
        />
        <button
          type="submit"
          disabled={saving || !email.trim() || !currentPassword}
          className={buttonStyle}
        >
          Update Email
        </button>
      </form>
    </Section>
  );
};

export default EmailSection;
