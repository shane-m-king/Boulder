"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest } from "@/helpers/apiRequest";
import { toastAction } from "@/helpers/toastAction";
import ProtectedRoute from "../components/ProtectedRoute";
import DeleteAccountSection from "./DeleteAccountSection";
import EmailSection from "./EmailSection";
import PasswordSection from "./PasswordSection";
import { Field, Section, buttonStyle, hintStyle, inputStyle } from "./ui";

interface Account {
  _id: string;
  username: string;
  bio?: string;
  hiddenFromPlayers?: boolean;
}

const BIO_MAX_LENGTH = 200;

export const SettingsPage = () => {
  const { user, refreshUser } = useAuth();
  const userId = user?.id;
  const [account, setAccount] = useState<Account | null>(null);
  const [error, setError] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userId) return;
    apiRequest<{ user: Account }>(`/api/users/${userId}`)
      .then(({ user }) => {
        setAccount(user);
        setUsername(user.username);
        setBio(user.bio ?? "");
      })
      .catch((err) => setError(err.message || "Failed to load your settings."));
  }, [userId]);

  // Resolves to the updated account, or undefined if saving failed
  const save = async (changes: Partial<Account>, success: string) => {
    setSaving(true);
    const result = await toastAction(
      apiRequest<{ user: Account }>(`/api/users/${userId}`, {
        method: "PATCH",
        body: JSON.stringify(changes),
      }),
      {
        loading: "Saving...",
        success,
        error: (err) => err.message || "Failed to save your settings.",
      }
    );
    setSaving(false);
    if (result) setAccount(result.user);
    return result?.user;
  };

  // Usernames are stored in lowercase
  const newUsername = username.trim().toLowerCase();
  const usernameChanged = newUsername !== account?.username;
  const bioChanged = bio.trim() !== (account?.bio ?? "");

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const updated = await save(
      { ...(usernameChanged && { username: newUsername }), ...(bioChanged && { bio }) },
      "Profile updated!"
    );
    if (!updated) return;
    setUsername(updated.username);
    setBio(updated.bio ?? "");
    if (usernameChanged) await refreshUser();
  };

  const visible = !account?.hiddenFromPlayers;
  const handleToggleVisible = () =>
    save(
      { hiddenFromPlayers: visible },
      visible ? "You're now hidden from the Players page." : "You're now on the Players page."
    );

  return (
    <ProtectedRoute>
      <div className="max-w-2xl mx-auto py-10 px-4 text-foreground">
        <h1 className="font-display text-3xl md:text-4xl font-bold text-boulder-gold mb-6">
          Settings
        </h1>

        {!account ? (
          <p className={error ? "text-red-400" : "text-gray-400 italic"}>
            {error || "Loading your settings..."}
          </p>
        ) : (
          <>
            <Section title="Profile">
              <form onSubmit={handleSaveProfile} className="space-y-5">
                <Field
                  id="settings-username"
                  label="Username"
                  hint="3-20 characters, saved in lowercase. You'll log in with your new name."
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                  minLength={3}
                  maxLength={20}
                />
                <div>
                  <label htmlFor="settings-bio" className="block text-sm font-semibold text-gray-300 mb-1">
                    Bio
                  </label>
                  <textarea
                    id="settings-bio"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    rows={3}
                    maxLength={BIO_MAX_LENGTH}
                    placeholder="Write something about yourself..."
                    className={`${inputStyle} resize-none`}
                  />
                  <p className={hintStyle}>
                    {bio.length}/{BIO_MAX_LENGTH}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <button
                    type="submit"
                    disabled={saving || (!usernameChanged && !bioChanged)}
                    className={buttonStyle}
                  >
                    Save Profile
                  </button>
                  <Link
                    href={`/profile/${userId}`}
                    className="text-sm font-medium text-boulder-gold hover:text-boulder-accent transition-all"
                  >
                    View your profile →
                  </Link>
                </div>
              </form>
            </Section>

            <EmailSection />
            <PasswordSection />

            <Section title="Privacy">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={visible}
                  onChange={handleToggleVisible}
                  disabled={saving}
                  aria-describedby="settings-visible-hint"
                  className="mt-1 h-4 w-4 accent-boulder-gold cursor-pointer"
                />
                <span className="font-semibold text-gray-300">Show me on the Players page</span>
              </label>
              <p id="settings-visible-hint" className={`${hintStyle} ml-7`}>
                When this is off, you won&apos;t be listed or found in player searches. Your name on
                reviews still links to your profile.
              </p>
            </Section>

            <DeleteAccountSection />
          </>
        )}
      </div>
    </ProtectedRoute>
  );
};

export default SettingsPage;
