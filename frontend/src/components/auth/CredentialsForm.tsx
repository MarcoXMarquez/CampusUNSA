"use client";

import React, { useId } from "react";
import { AUTH_MESSAGES } from "@/lib/messages/auth-messages";

export interface CredentialsFormProps {
  authMode: "signin" | "signup";
  fullName: string;
  email: string;
  password: string;
  rememberMe: boolean;
  showPassword: boolean;
  loading: boolean;
  onFullNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onRememberMeChange: (checked: boolean) => void;
  onToggleShowPassword: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

/**
 * Institutional email/username and password credentials form with inline stroke icons,
 * 52px rounded fields, accessible remember-me toggle, and 54px primary submit button.
 */
export function CredentialsForm({
  authMode,
  fullName,
  email,
  password,
  rememberMe,
  showPassword,
  loading,
  onFullNameChange,
  onEmailChange,
  onPasswordChange,
  onRememberMeChange,
  onToggleShowPassword,
  onSubmit,
}: CredentialsFormProps): React.JSX.Element {
  const fullNameId = useId();
  const emailId = useId();
  const passwordId = useId();

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-3.5">
      {authMode === "signup" && (
        <div className="text-left">
          <label
            htmlFor={fullNameId}
            className="block mb-2 text-ios-footnote font-bold text-auth-ink"
          >
            {AUTH_MESSAGES.fullNameLabel}
          </label>
          <div className="h-[52px] px-4 rounded-[14px] bg-auth-field text-auth-muted flex items-center gap-3 focus-within:ring-2 focus-within:ring-auth-accent">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="shrink-0"
            >
              <circle cx="12" cy="8" r="4" />
              <path d="M5 20a7 7 0 0 1 14 0" />
            </svg>
            <input
              id={fullNameId}
              type="text"
              value={fullName}
              onChange={(e) => onFullNameChange(e.target.value)}
              placeholder={AUTH_MESSAGES.fullNamePlaceholder}
              className="flex-1 min-w-0 bg-transparent outline-none text-auth-ink placeholder:text-auth-muted text-ios-subhead font-medium"
            />
          </div>
        </div>
      )}

      <div className="text-left">
        <label
          htmlFor={emailId}
          className="block mb-2 text-ios-footnote font-bold text-auth-ink"
        >
          {AUTH_MESSAGES.emailLabel}
        </label>
        <div className="h-[52px] px-4 rounded-[14px] bg-auth-field text-auth-muted flex items-center gap-3 focus-within:ring-2 focus-within:ring-auth-accent">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="3" y="5" width="18" height="14" rx="3" />
            <path d="m4 7 8 6 8-6" />
          </svg>
          <input
            id={emailId}
            type="text"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            placeholder={AUTH_MESSAGES.emailPlaceholder}
            autoComplete="username"
            className="flex-1 min-w-0 bg-transparent outline-none text-auth-ink placeholder:text-auth-muted text-ios-subhead font-medium"
          />
        </div>
      </div>

      <div className="text-left">
        <label
          htmlFor={passwordId}
          className="block mb-2 text-ios-footnote font-bold text-auth-ink"
        >
          {AUTH_MESSAGES.passwordLabel}
        </label>
        <div className="h-[52px] pl-4 pr-1 rounded-[14px] bg-auth-field text-auth-muted flex items-center gap-3 focus-within:ring-2 focus-within:ring-auth-accent">
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="5" y="11" width="14" height="9" rx="2.5" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          <input
            id={passwordId}
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder={AUTH_MESSAGES.passwordPlaceholder}
            autoComplete={authMode === "signup" ? "new-password" : "current-password"}
            className="flex-1 min-w-0 bg-transparent outline-none text-auth-ink placeholder:text-auth-muted text-ios-subhead font-medium"
          />
          <button
            type="button"
            onClick={onToggleShowPassword}
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center text-auth-muted hover:text-auth-ink transition-colors cursor-pointer rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-auth-accent"
          >
            {showPassword ? (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M17.94 17.94A10.94 10.94 0 0 1 12 19c-6.4 0-10-7-10-7a18.45 18.45 0 0 1 5.06-5.94" />
                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c6.4 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19" />
                <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                <line x1="2" y1="2" x2="22" y2="22" />
              </svg>
            ) : (
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 min-h-[44px]">
        <button
          type="button"
          role="switch"
          aria-checked={rememberMe}
          aria-label={AUTH_MESSAGES.rememberMeLabel}
          onClick={() => onRememberMeChange(!rememberMe)}
          className={`relative inline-flex h-[26px] w-[44px] shrink-0 items-center rounded-full p-[3px] transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-auth-accent focus-visible:outline-offset-2 ${
            rememberMe ? "bg-auth-primary" : "bg-auth-line"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${
              rememberMe ? "translate-x-[18px]" : "translate-x-0"
            }`}
          />
        </button>
        <span className="text-ios-footnote font-medium text-auth-ink">
          {AUTH_MESSAGES.rememberMeLabel}
        </span>
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full h-[54px] rounded-[14px] bg-auth-primary text-white font-extrabold text-ios-callout flex items-center justify-center active:scale-[0.99] transition-transform cursor-pointer disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-auth-accent focus-visible:outline-offset-2"
      >
        {loading
          ? AUTH_MESSAGES.submitting
          : authMode === "signin"
          ? AUTH_MESSAGES.signInSubmit
          : AUTH_MESSAGES.signUpSubmit}
      </button>
    </form>
  );
}
