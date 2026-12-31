"use client";
import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/helpers/apiRequest";
import { toastAction } from "@/helpers/toastAction";
import { Field, Section } from "./ui";

export const DeleteAccountSection = () => {
  const { user, logout } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  const handleCancel = () => {
    setConfirming(false);
    setCurrentPassword("");
  };

  const handleDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleting(true);
    const deleted = await toastAction(
      apiRequest(`/api/users/${user?.id}`, {
        method: "DELETE",
        body: JSON.stringify({ currentPassword }),
      }).then(() => true),
      {
        loading: "Deleting your account...",
        success: "Your account has been deleted.",
        error: (err) => err.message || "Failed to delete your account.",
      }
    );
    setDeleting(false);
    if (deleted) await logout();
  };

  return (
    <Section title="Danger Zone" danger>
      <p className="text-sm text-gray-300 mb-4">
        Deleting your account also deletes your library, notes and reviews. This can&apos;t be
        undone.
      </p>
      {confirming ? (
        <form onSubmit={handleDelete} className="space-y-5">
          <Field
            id="settings-delete-password"
            label="Enter your password to confirm"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
          />
          <div className="flex flex-wrap justify-between gap-3">
            <button
              type="button"
              onClick={handleCancel}
              disabled={deleting}
              className="bg-gray-600 text-gray-200 px-4 py-2 rounded-md hover:bg-gray-500 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={deleting || !currentPassword}
              className="bg-red-500/80 hover:bg-red-500 text-white font-semibold px-4 py-2 rounded-md transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Permanently Delete Account
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="border border-red-500/60 text-red-400 font-semibold px-4 py-2 rounded-md hover:bg-red-500 hover:text-white transition-all cursor-pointer"
        >
          Delete Account
        </button>
      )}
    </Section>
  );
};

export default DeleteAccountSection;
