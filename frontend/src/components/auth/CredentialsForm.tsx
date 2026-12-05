"use client";

import React from "react";
import {
  Eye,
  EyeSlash,
  EnvelopeSimple,
  LockKey,
  User as UserIcon,
} from "@phosphor-icons/react";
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
 * Institutional email and password credentials form supporting sign-in and sign-up modes.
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
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {authMode === "signup" && (
        <div className="space-y-1.5 text-left">
          <label className="block text-ios-footnote font-semibold text-ink-primary">
            {AUTH_MESSAGES.fullNameLabel}
          </label>
          <div className="relative flex items-center">
            <div className="absolute left-3.5 pointer-events-none text-brand-action">
              <UserIcon size={19} weight="regular" aria-hidden="true" />
            </div>
            <input
              type="text"
              value={fullName}
              onChange={(e) => onFullNameChange(e.target.value)}
              placeholder={AUTH_MESSAGES.fullNamePlaceholder}
              className="w-full h-[48px] pl-11 pr-4 bg-surface-inset text-ink-primary placeholder:text-ink-muted text-ios-callout rounded-xl outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 transition-colors"
            />
          </div>
        </div>
      )}

      <div className="space-y-1.5 text-left">
        <label className="block text-ios-footnote font-semibold text-ink-primary">
          {AUTH_MESSAGES.emailLabel}
        </label>
        <div className="relative flex items-center">
          <div className="absolute left-3.5 pointer-events-none text-brand-action">
            <EnvelopeSimple size={19} weight="regular" aria-hidden="true" />
          </div>
          <input
            type="text"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            placeholder={AUTH_MESSAGES.emailPlaceholder}
            autoComplete="username"
            className="w-full h-[48px] pl-11 pr-4 bg-surface-inset text-ink-primary placeholder:text-ink-muted text-ios-callout rounded-xl outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 transition-colors"
          />
        </div>
      </div>

      <div className="space-y-1.5 text-left">
        <label className="block text-ios-footnote font-semibold text-ink-primary">
          {AUTH_MESSAGES.passwordLabel}
        </label>
        <div className="relative flex items-center">
          <div className="absolute left-3.5 pointer-events-none text-brand-action">
            <LockKey size={19} weight="regular" aria-hidden="true" />
          </div>
          <input
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder={AUTH_MESSAGES.passwordPlaceholder}
            autoComplete={authMode === "signup" ? "new-password" : "current-password"}
            className="w-full h-[48px] pl-11 pr-12 bg-surface-inset text-ink-primary placeholder:text-ink-muted text-ios-callout rounded-xl outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 transition-colors"
          />
          <button
            type="button"
            onClick={onToggleShowPassword}
            aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}
            className="absolute right-1 min-w-[44px] min-h-[44px] flex items-center justify-center text-ink-secondary hover:text-ink-primary transition-colors cursor-pointer"
          >
            {showPassword ? <EyeSlash size={19} weight="regular" /> : <Eye size={19} weight="regular" />}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-3 pt-0.5">
        <button
          type="button"
          role="switch"
          aria-checked={rememberMe}
          aria-label={AUTH_MESSAGES.rememberMeLabel}
          onClick={() => onRememberMeChange(!rememberMe)}
          className={`relative inline-flex h-[28px] w-[48px] shrink-0 items-center rounded-full p-0.5 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 ${
            rememberMe ? "bg-brand-cta" : "bg-control"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-6 w-6 rounded-full bg-white transition-transform ${
              rememberMe ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
        <span className="text-ios-footnote font-medium text-ink-primary">
          {AUTH_MESSAGES.rememberMeLabel}
        </span>
      </div>

      <div className="pt-1">
        <button
          type="submit"
          disabled={loading}
          className="w-full min-h-[50px] bg-brand-cta hover:bg-brand-cta-hover active:scale-[0.99] text-white font-semibold rounded-[14px] transition-all flex items-center justify-center text-ios-headline cursor-pointer disabled:opacity-60"
        >
          {loading
            ? AUTH_MESSAGES.submitting
            : authMode === "signin"
            ? AUTH_MESSAGES.signInSubmit
            : AUTH_MESSAGES.signUpSubmit}
        </button>
      </div>
    </form>
  );
}
