"use client";

import React, { useState } from "react";
import {
  CheckCircle,
  Eye,
  EyeSlash,
  LockKey,
  User as UserIcon,
  WarningCircle,
} from "@phosphor-icons/react";
import { AUTH_MESSAGES } from "@/lib/messages/auth-messages";
import { setAccountCredentials, type UserProfile } from "@/lib/api-client";

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export interface SetupCredentialsStepProps {
  token: string;
  user: UserProfile;
  onCompleted: (updatedUser: UserProfile) => void;
  onLogout: () => void;
}

function suggestUsername(email: string): string {
  const localPart = email.split("@")[0]?.toLowerCase() ?? "";
  const sanitized = localPart.replace(/[^a-z0-9._-]/g, "").slice(0, 32);
  return USERNAME_PATTERN.test(sanitized) ? sanitized : "";
}

/**
 * Post-Google-verification step that binds a unique username and password
 * to a verified @unsa.edu.pe account so the owner can later sign in with or without Google.
 */
export function SetupCredentialsStep({
  token,
  user,
  onCompleted,
  onLogout,
}: SetupCredentialsStepProps): React.JSX.Element {
  const [username, setUsername] = useState<string>(() => suggestUsername(user.email));
  const [password, setPassword] = useState<string>("");
  const [confirmPassword, setConfirmPassword] = useState<string>("");
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUsername = username.trim().toLowerCase();
    const cleanPassword = password.trim();
    const cleanConfirm = confirmPassword.trim();

    if (!USERNAME_PATTERN.test(cleanUsername)) {
      setErrorMessage(AUTH_MESSAGES.invalidUsernameError);
      return;
    }

    if (cleanPassword.length < 8) {
      setErrorMessage(AUTH_MESSAGES.weakPasswordError);
      return;
    }

    if (cleanPassword !== cleanConfirm) {
      setErrorMessage(AUTH_MESSAGES.passwordMismatchError);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);

    try {
      const updatedUser = await setAccountCredentials(token, {
        username: cleanUsername,
        password: cleanPassword,
      });
      onCompleted(updatedUser);
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : AUTH_MESSAGES.setupCredentialsError
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="w-full min-h-dvh bg-canvas text-ink-primary flex flex-col justify-between font-sans select-none safe-areas overflow-x-hidden">
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col justify-between px-6 py-6">
        <header className="w-full flex justify-between items-center z-20 mb-2">
          <span className="text-ios-caption-1 font-semibold tracking-wide text-ink-muted uppercase">
            {AUTH_MESSAGES.welcomeBadge}
          </span>
          <button
            type="button"
            onClick={onLogout}
            className="text-brand-action hover:opacity-80 transition-opacity font-semibold text-ios-footnote min-h-11 px-1 cursor-pointer"
          >
            {AUTH_MESSAGES.setupCredentialsSignOut}
          </button>
        </header>

        <section className="space-y-4 my-auto">
          <div className="text-center space-y-2">
            <h1 className="text-ios-title-2 font-extrabold text-ink-primary tracking-tight">
              {AUTH_MESSAGES.setupCredentialsTitle}
            </h1>
            <p className="text-ios-footnote text-ink-secondary font-medium leading-relaxed">
              {AUTH_MESSAGES.setupCredentialsSubtitle}
            </p>
          </div>

          <div
            role="status"
            className="rounded-xl bg-surface-card border border-subtle px-3.5 py-2.5 flex items-center space-x-2.5 text-ios-caption-1 text-ink-secondary"
          >
            <CheckCircle size={18} weight="fill" className="text-status-ok shrink-0" />
            <span className="truncate">
              {AUTH_MESSAGES.setupCredentialsVerifiedPrefix}{" "}
              <strong className="text-ink-primary font-semibold">{user.email}</strong>
            </span>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-xl bg-surface-urgent border border-urgent-edge px-3 py-2 text-ios-caption-1 text-status-urgent flex items-center space-x-2"
            >
              <WarningCircle size={16} weight="bold" className="shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="space-y-1.5 text-left">
              <label
                htmlFor="setup-username"
                className="block text-ios-footnote font-bold text-ink-primary"
              >
                {AUTH_MESSAGES.usernameLabel}
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-4 pointer-events-none text-brand-action">
                  <UserIcon size={18} weight="bold" />
                </div>
                <input
                  id="setup-username"
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={AUTH_MESSAGES.usernamePlaceholder}
                  autoComplete="username"
                  className="w-full h-[46px] pl-11 pr-4 bg-surface-inset text-ink-primary placeholder:text-ink-muted text-ios-footnote rounded-[14px] border border-control focus:ring-2 focus:ring-brand-action outline-none transition-all"
                />
              </div>
              <p className="text-ios-caption-2 text-ink-muted">
                {AUTH_MESSAGES.usernameHelper}
              </p>
            </div>

            <div className="space-y-1.5 text-left">
              <label
                htmlFor="setup-password"
                className="block text-ios-footnote font-bold text-ink-primary"
              >
                {AUTH_MESSAGES.passwordLabel}
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-4 pointer-events-none text-brand-action">
                  <LockKey size={18} weight="bold" />
                </div>
                <input
                  id="setup-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={AUTH_MESSAGES.passwordPlaceholder}
                  autoComplete="new-password"
                  className="w-full h-[46px] pl-11 pr-11 bg-surface-inset text-ink-primary placeholder:text-ink-muted text-ios-footnote rounded-[14px] border border-control focus:ring-2 focus:ring-brand-action outline-none transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
                  className="absolute right-4 text-ink-muted hover:text-ink-primary transition-colors"
                >
                  {showPassword ? <EyeSlash size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            <div className="space-y-1.5 text-left">
              <label
                htmlFor="setup-confirm-password"
                className="block text-ios-footnote font-bold text-ink-primary"
              >
                {AUTH_MESSAGES.confirmPasswordLabel}
              </label>
              <div className="relative flex items-center">
                <div className="absolute left-4 pointer-events-none text-brand-action">
                  <LockKey size={18} weight="bold" />
                </div>
                <input
                  id="setup-confirm-password"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder={AUTH_MESSAGES.confirmPasswordPlaceholder}
                  autoComplete="new-password"
                  className="w-full h-[46px] pl-11 pr-4 bg-surface-inset text-ink-primary placeholder:text-ink-muted text-ios-footnote rounded-[14px] border border-control focus:ring-2 focus:ring-brand-action outline-none transition-all"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="w-full h-[48px] bg-brand-cta interactive-cta active:scale-[0.99] text-white font-bold rounded-[14px] transition-all flex items-center justify-center text-ios-subhead cursor-pointer disabled:opacity-60"
              >
                {submitting
                  ? AUTH_MESSAGES.submitting
                  : AUTH_MESSAGES.setupCredentialsSubmit}
              </button>
            </div>
          </form>
        </section>

        <footer className="text-center pt-2 pb-1">
          <p className="text-ios-caption-2 text-ink-muted">
            {AUTH_MESSAGES.securityNotice}
          </p>
        </footer>
      </div>
    </main>
  );
}
