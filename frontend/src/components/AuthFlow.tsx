"use client";

import React, { useState } from "react";
import { CaretLeft, WarningCircle } from "@phosphor-icons/react";
import { AUTH_MESSAGES, ONBOARDING_SLIDES } from "@/lib/messages/auth-messages";
import {
  authenticateWithGoogleCode,
  getGoogleClientId,
  loginWithCredentials,
  markOnboardingSeen,
  setStoredAccessToken,
} from "@/lib/api-client";
import { OnboardingCarousel } from "./auth/OnboardingCarousel";
import { CredentialsForm } from "./auth/CredentialsForm";
import { GoogleSignInButton } from "./auth/GoogleSignInButton";

export interface AuthFlowUser {
  id?: string | null;
  email: string;
  role: string;
  username?: string | null;
  has_password?: boolean;
  is_active?: boolean;
  full_name?: string | null;
  avatar_url?: string | null;
}

export interface AuthFlowProps {
  initialStep?: "welcome" | "auth";
  initialMode?: "signin" | "signup";
  onSuccess: (token: string, user: AuthFlowUser) => void;
  onCancel?: () => void;
}

/**
 * Full-screen institutional onboarding carousel and authentication orchestrator.
 */
export function AuthFlow({
  initialStep = "welcome",
  initialMode = "signin",
  onSuccess,
  onCancel,
}: AuthFlowProps): React.JSX.Element {
  const [currentStep, setCurrentStep] = useState<"welcome" | "auth">(initialStep);
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [authMode, setAuthMode] = useState<"signin" | "signup">(initialMode);
  const [fullName, setFullName] = useState<string>("");
  const [email, setEmail] = useState<string>("");
  const [password, setPassword] = useState<string>("");
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isLastSlide = slideIndex === ONBOARDING_SLIDES.length - 1;

  const handleFinishOnboarding = (targetMode: "signin" | "signup" = "signin") => {
    markOnboardingSeen();
    setAuthMode(targetMode);
    setErrorMessage(null);
    setCurrentStep("auth");
  };

  const handleNextSlide = () => {
    if (isLastSlide) {
      handleFinishOnboarding("signin");
    } else {
      setSlideIndex((prev) => Math.min(prev + 1, ONBOARDING_SLIDES.length - 1));
    }
  };

  const handleEmailPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanIdentifier = email.trim().toLowerCase();
    const cleanPassword = password.trim();

    if (!cleanIdentifier || !cleanPassword) {
      setErrorMessage(AUTH_MESSAGES.missingFieldsError);
      return;
    }

    if (cleanIdentifier.includes("@") && !cleanIdentifier.endsWith("@unsa.edu.pe")) {
      setErrorMessage(AUTH_MESSAGES.invalidDomainError);
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const data = await loginWithCredentials({
        identifier: cleanIdentifier,
        email: cleanIdentifier.includes("@") ? cleanIdentifier : undefined,
        password: cleanPassword,
        full_name: authMode === "signup" ? fullName.trim() || undefined : undefined,
      });
      markOnboardingSeen();
      setStoredAccessToken(data.access_token, rememberMe);
      onSuccess(data.access_token, data.user);
    } catch (err: unknown) {
      setErrorMessage(err instanceof Error ? err.message : AUTH_MESSAGES.signInError);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = () => {
    const clientId = getGoogleClientId();
    if (!clientId) {
      setErrorMessage(AUTH_MESSAGES.googleUnavailable);
      return;
    }

    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      setErrorMessage(AUTH_MESSAGES.googleSdkLoadingError);
      return;
    }

    setErrorMessage(null);
    const codeClient = oauth2.initCodeClient({
      client_id: clientId,
      scope: "openid email profile",
      ux_mode: "popup",
      hd: "unsa.edu.pe",
      select_account: true,
      callback: async (resp: GoogleCodeResponse) => {
        if (resp.error) {
          if (resp.error !== "access_denied") {
            setErrorMessage(AUTH_MESSAGES.signInError);
          }
          return;
        }
        if (!resp.code) {
          setErrorMessage(AUTH_MESSAGES.signInError);
          return;
        }
        setLoading(true);
        setErrorMessage(null);
        try {
          const data = await authenticateWithGoogleCode(resp.code, "postmessage");
          markOnboardingSeen();
          setStoredAccessToken(data.access_token, rememberMe);
          onSuccess(data.access_token, data.user);
        } catch (err: unknown) {
          setErrorMessage(err instanceof Error ? err.message : AUTH_MESSAGES.signInError);
        } finally {
          setLoading(false);
        }
      },
      error_callback: (err: GoogleClientError) => {
        if (err.type === "popup_closed") {
          return;
        }
        if (err.type === "popup_failed_to_open") {
          setErrorMessage(AUTH_MESSAGES.googlePopupBlockedError);
          return;
        }
        setErrorMessage(AUTH_MESSAGES.signInError);
      },
    });

    // Must be called synchronously inside the click gesture so Safari iOS allows the OAuth popup.
    codeClient.requestCode();
  };

  if (currentStep === "welcome") {
    return (
      <OnboardingCarousel
        slideIndex={slideIndex}
        onSelectSlide={setSlideIndex}
        onNext={handleNextSlide}
        onSkip={() => handleFinishOnboarding("signin")}
        onStartSignUp={() => handleFinishOnboarding("signup")}
        onStartSignIn={() => handleFinishOnboarding("signin")}
        onCancel={onCancel}
      />
    );
  }

  return (
    <main data-motion-enter="fade" className="w-full min-h-dvh bg-canvas text-ink-primary flex flex-col font-sans select-none safe-areas overflow-x-hidden">
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col px-6 pt-4 pb-8">
        <header className="w-full flex justify-between items-center z-20 mb-4">
          <button
            type="button"
            onClick={() => {
              setSlideIndex(ONBOARDING_SLIDES.length - 1);
              setCurrentStep("welcome");
            }}
            className="min-h-[44px] -ml-1 px-1 flex items-center gap-1 text-brand-action hover:opacity-80 transition-opacity font-medium text-ios-subhead cursor-pointer"
          >
            <CaretLeft size={20} weight="bold" aria-hidden="true" />
            <span>{AUTH_MESSAGES.backButton}</span>
          </button>
          {onCancel ? (
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[44px] px-1 text-ink-secondary hover:text-ink-primary transition-colors text-ios-subhead cursor-pointer"
            >
              {AUTH_MESSAGES.cancelButton}
            </button>
          ) : (
            <span className="w-12" />
          )}
        </header>

        <section className="text-center">
          <h1 className="text-ios-title-2 font-extrabold text-ink-primary tracking-tight">
            {authMode === "signin" ? AUTH_MESSAGES.signInGreeting : AUTH_MESSAGES.signUpGreeting}
          </h1>
          <p className="text-ios-footnote text-ink-secondary font-normal mt-1.5 max-w-[310px] mx-auto leading-snug">
            {authMode === "signin" ? AUTH_MESSAGES.signInSubtitle : AUTH_MESSAGES.signUpSubtitle}
          </p>
        </section>

        <div className="flex flex-col items-center justify-center my-6">
          <div className="w-16 h-16 flex items-center justify-center mb-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/onboarding/penguin-logo-minimal.svg"
              alt="CampusUNSA Logo Minimal"
              width={64}
              height={64}
              className="w-full h-full object-contain pointer-events-none"
            />
          </div>
          <h2 className="text-ios-headline font-black tracking-wider text-ink-primary uppercase">
            {AUTH_MESSAGES.welcomeBadge}
          </h2>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-2xl bg-surface-urgent border border-urgent-edge px-3.5 py-2.5 text-ios-footnote text-status-urgent flex items-center gap-2 mb-4"
          >
            <WarningCircle size={18} weight="bold" className="shrink-0" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        )}

        {authMode === "signin" ? (
          <div className="flex flex-col">
            <CredentialsForm
              authMode={authMode}
              fullName={fullName}
              email={email}
              password={password}
              rememberMe={rememberMe}
              showPassword={showPassword}
              loading={loading}
              onFullNameChange={setFullName}
              onEmailChange={setEmail}
              onPasswordChange={setPassword}
              onRememberMeChange={setRememberMe}
              onToggleShowPassword={() => setShowPassword((prev) => !prev)}
              onSubmit={handleEmailPasswordSubmit}
            />

            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              disabled={loading}
              variant="secondary"
            />
          </div>
        ) : (
          <section className="space-y-6">
            <div className="rounded-2xl bg-surface-card border border-subtle p-5 space-y-4 text-left">
              <h3 className="text-ios-headline font-bold text-ink-primary">
                {AUTH_MESSAGES.signUpVerificationTitle}
              </h3>
              <ol className="space-y-3.5">
                <li className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-ios-footnote font-bold bg-brand-action/15 text-brand-action mt-0.5"
                  >
                    1
                  </span>
                  <p className="text-ios-footnote text-ink-secondary leading-relaxed">
                    {AUTH_MESSAGES.signUpVerificationStep1}
                  </p>
                </li>
                <li className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="w-7 h-7 rounded-full shrink-0 flex items-center justify-center text-ios-footnote font-bold bg-brand-action/15 text-brand-action mt-0.5"
                  >
                    2
                  </span>
                  <p className="text-ios-footnote text-ink-secondary leading-relaxed">
                    {AUTH_MESSAGES.signUpVerificationStep2}
                  </p>
                </li>
              </ol>
            </div>

            <GoogleSignInButton
              onClick={handleGoogleSignIn}
              showDivider={false}
              disabled={loading}
              variant="primary"
            />
          </section>
        )}

        <footer className="text-center mt-auto pt-6">
          <p className="text-ios-footnote font-normal text-ink-secondary">
            {authMode === "signin"
              ? AUTH_MESSAGES.switchToSignUpPrompt
              : AUTH_MESSAGES.switchToSignInPrompt}{" "}
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === "signin" ? "signup" : "signin");
                setErrorMessage(null);
              }}
              className={`text-brand-action font-semibold hover:underline cursor-pointer min-h-[44px] inline-flex items-center ${
                authMode === "signup" ? "underline underline-offset-4" : ""
              }`}
            >
              {authMode === "signin"
                ? AUTH_MESSAGES.switchToSignUpAction
                : AUTH_MESSAGES.switchToSignInAction}
            </button>
          </p>
        </footer>
      </div>
    </main>
  );
}
