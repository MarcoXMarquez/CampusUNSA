"use client";

import React, { useState } from "react";
import { AUTH_MESSAGES, ONBOARDING_SLIDES } from "@/lib/messages/auth-messages";
import {
  authenticateWithGoogleCode,
  getGoogleClientId,
  loginWithCredentials,
  markOnboardingSeen,
  setStoredAccessToken,
} from "@/lib/api-client";
import { AuthPenguinHero } from "./auth/AuthPenguinHero";
import { OnboardingCarousel } from "./auth/OnboardingCarousel";
import { CredentialsForm } from "./auth/CredentialsForm";
import { GoogleSignInButton } from "./auth/GoogleSignInButton";
import { useAuthHeroStatusBar } from "@/hooks/useAuthHeroStatusBar";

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

  useAuthHeroStatusBar();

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

  const isSignIn = authMode === "signin";

  return (
    <main
      data-motion-enter="fade"
      className="auth-font w-full min-h-dvh bg-auth-bg text-auth-ink flex flex-col select-none overflow-x-hidden"
    >
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col">
        <AuthPenguinHero variant={isSignIn ? "signin" : "signup"}>
          <header className="pt-[calc(env(safe-area-inset-top)+10px)] px-3 flex items-center justify-between">
            <button
              type="button"
              onClick={() => {
                setSlideIndex(ONBOARDING_SLIDES.length - 1);
                setCurrentStep("welcome");
              }}
              className="min-h-[44px] px-1 flex items-center gap-0.5 text-white font-bold text-ios-subhead hover:opacity-85 transition-opacity cursor-pointer"
            >
              <svg
                width="22"
                height="22"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m15 5-7 7 7 7" />
              </svg>
              <span>{AUTH_MESSAGES.backButton}</span>
            </button>

            {onCancel ? (
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[44px] px-2 text-ios-footnote font-bold text-white/90 hover:text-white transition-colors cursor-pointer"
              >
                {AUTH_MESSAGES.cancelButton}
              </button>
            ) : (
              <span aria-hidden="true" />
            )}
          </header>

          <div className="mt-auto px-6 pb-8 max-w-[216px]">
            <span className="block text-ios-caption-1 font-extrabold tracking-[0.16em] uppercase text-white mb-2.5">
              {AUTH_MESSAGES.welcomeBadge}
            </span>
            <h1 className="text-ios-title-1 font-extrabold leading-[1.1] tracking-tight text-white">
              {isSignIn ? AUTH_MESSAGES.signInGreeting : AUTH_MESSAGES.signUpGreeting}
            </h1>
            <p className="mt-2.5 text-ios-footnote font-medium leading-[1.4] text-white/95">
              {isSignIn ? AUTH_MESSAGES.signInSubtitle : AUTH_MESSAGES.signUpSubtitle}
            </p>
          </div>
        </AuthPenguinHero>

        <div className="flex-1 flex flex-col px-6 pt-6 pb-[calc(env(safe-area-inset-bottom)+26px)] gap-3.5">
          {errorMessage && (
            <div
              role="alert"
              className="rounded-[14px] bg-surface-urgent border border-urgent-edge px-3.5 py-2.5 text-ios-footnote text-status-urgent flex items-center gap-2"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="shrink-0"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
              <span>{errorMessage}</span>
            </div>
          )}

          {isSignIn ? (
            <div className="flex flex-col gap-3.5">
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
            <section className="flex flex-col gap-3.5">
              <div className="rounded-[20px] bg-auth-card border border-auth-line p-5 flex flex-col gap-4 text-left">
                <h2 className="text-ios-headline font-extrabold text-auth-ink">
                  {AUTH_MESSAGES.signUpVerificationTitle}
                </h2>
                <ol className="flex flex-col gap-4">
                  <li className="flex items-start gap-3.5">
                    <span
                      aria-hidden="true"
                      className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center bg-auth-step-bg text-auth-accent text-ios-footnote font-extrabold"
                    >
                      1
                    </span>
                    <p className="text-ios-footnote text-auth-muted leading-relaxed">
                      {AUTH_MESSAGES.signUpVerificationStep1}
                    </p>
                  </li>
                  <li className="flex items-start gap-3.5">
                    <span
                      aria-hidden="true"
                      className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center bg-auth-step-bg text-auth-accent text-ios-footnote font-extrabold"
                    >
                      2
                    </span>
                    <p className="text-ios-footnote text-auth-muted leading-relaxed">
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

          <footer className="text-center mt-auto pt-4">
            <p className="text-ios-footnote font-medium text-auth-muted">
              {isSignIn
                ? AUTH_MESSAGES.switchToSignUpPrompt
                : AUTH_MESSAGES.switchToSignInPrompt}{" "}
              <button
                type="button"
                onClick={() => {
                  setAuthMode(isSignIn ? "signup" : "signin");
                  setErrorMessage(null);
                }}
                className={`text-auth-accent font-extrabold hover:underline cursor-pointer min-h-[44px] inline-flex items-center ${
                  !isSignIn ? "underline underline-offset-4" : ""
                }`}
              >
                {isSignIn
                  ? AUTH_MESSAGES.switchToSignUpAction
                  : AUTH_MESSAGES.switchToSignInAction}
              </button>
            </p>
          </footer>
        </div>
      </div>
    </main>
  );
}
