"use client";
import { useState } from "react";
import toast from "react-hot-toast";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/helpers/apiRequest";
import { toastAction } from "@/helpers/toastAction";
import { Field, Section, buttonStyle } from "./ui";

const EMPTY = { currentPassword: "", newPassword: "", repeated: "" };

export const PasswordSection = () => {
  const { user } = useAuth();
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const field = (name: keyof typeof EMPTY) => ({
    type: "password",
    required: true,
    value: form[name],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      setForm((prev) => ({ ...prev, [name]: e.target.value })),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const { currentPassword, newPassword, repeated } = form;
    if (newPassword !== repeated) {
      toast.error("The new passwords don't match.");
      return;
    }

    setSaving(true);
    const result = await toastAction(
      apiRequest<{ id: string }>(`/api/users/${user?.id}/password`, {
        method: "PATCH",
        body: JSON.stringify({ currentPassword, newPassword }),
      }),
      {
        loading: "Changing your password...",
        success: "Password changed! Your other devices have been logged out.",
        error: (err) => err.message || "Failed to change your password.",
      }
    );
    setSaving(false);
    if (result) setForm(EMPTY);
  };

  return (
    <Section title="Password">
      <form onSubmit={handleSubmit} className="space-y-5">
        {/* Tells password managers which account this is for */}
        <input type="text" autoComplete="username" value={user?.username ?? ""} readOnly hidden />
        <Field
          id="settings-current-password"
          label="Current password"
          autoComplete="current-password"
          {...field("currentPassword")}
        />
        <Field
          id="settings-new-password"
          label="New password"
          hint="6-30 characters. Changing it logs out all your other devices."
          autoComplete="new-password"
          minLength={6}
          maxLength={30}
          {...field("newPassword")}
        />
        <Field
          id="settings-repeat-password"
          label="Repeat new password"
          autoComplete="new-password"
          {...field("repeated")}
        />
        <button
          type="submit"
          disabled={saving || Object.values(form).some((value) => !value)}
          className={buttonStyle}
        >
          Change Password
        </button>
      </form>
    </Section>
  );
};

export default PasswordSection;
