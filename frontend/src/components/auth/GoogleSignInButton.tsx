"use client";

import React from "react";
import { AUTH_MESSAGES } from "@/lib/messages/auth-messages";

export interface GoogleSignInButtonProps {
  onClick: () => void;
  showDivider?: boolean;
  disabled?: boolean;
  variant?: "secondary" | "primary";
}

/**
 * Official Google Identity sign-in section restricted to @unsa.edu.pe institutional accounts.
 */
export function GoogleSignInButton({
  onClick,
  showDivider = true,
  disabled = false,
  variant = "secondary",
}: GoogleSignInButtonProps): React.JSX.Element {
  const buttonClasses =
    variant === "primary"
      ? "w-full h-[54px] rounded-[14px] bg-auth-primary text-white font-extrabold text-ios-callout flex items-center justify-center gap-2.5 active:scale-[0.99] transition-transform cursor-pointer disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-auth-accent focus-visible:outline-offset-2"
      : "w-full h-[54px] rounded-[14px] border-[1.5px] border-auth-line bg-auth-card text-auth-ink font-extrabold text-ios-callout flex items-center justify-center gap-2.5 active:scale-[0.99] transition-transform cursor-pointer disabled:opacity-60 focus-visible:outline focus-visible:outline-2 focus-visible:outline-auth-accent focus-visible:outline-offset-2";

  return (
    <section className="flex flex-col gap-3.5">
      {showDivider && (
        <div className="flex items-center gap-3 text-ios-footnote text-auth-muted">
          <span aria-hidden="true" className="h-px flex-1 bg-auth-line" />
          <span>{AUTH_MESSAGES.dividerText}</span>
          <span aria-hidden="true" className="h-px flex-1 bg-auth-line" />
        </div>
      )}

      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={buttonClasses}
      >
        <svg className="w-5 h-5 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
          <path
            fill="#EA4335" // ui-gate-ignore: Google Identity brand logo
            d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.9 2.4 30.4 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"
          />
          <path
            fill="#4285F4" // ui-gate-ignore: Google Identity brand logo
            d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.4-4.8 7.1l7.6 5.9c4.4-4.1 7-10.1 7-17.5z"
          />
          <path
            fill="#FBBC05" // ui-gate-ignore: Google Identity brand logo
            d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.9-6.1A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.8l7.9-6.1z"
          />
          <path
            fill="#34A853" // ui-gate-ignore: Google Identity brand logo
            d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"
          />
        </svg>
        <span>{AUTH_MESSAGES.googleButton}</span>
      </button>
    </section>
  );
}
