"use client";

import React, { useEffect, useRef } from "react";
import {
  AUTH_MESSAGES,
  ONBOARDING_SLIDES,
  type OnboardingSlide,
} from "@/lib/messages/auth-messages";
import { AuthPenguinHero } from "./AuthPenguinHero";

export interface OnboardingCarouselProps {
  slideIndex: number;
  onSelectSlide: (idx: number) => void;
  onNext: () => void;
  onSkip: () => void;
  onStartSignUp: () => void;
  onStartSignIn: () => void;
  onCancel?: () => void;
}

function SlideBadgeIcon({ icon }: { icon: OnboardingSlide["icon"] }): React.JSX.Element | null {
  if (icon === "heart") {
    return (
      <svg
        width="44"
        height="44"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
      </svg>
    );
  }
  if (icon === "book") {
    return (
      <svg
        width="44"
        height="44"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
      </svg>
    );
  }
  if (icon === "bell") {
    return (
      <svg
        width="44"
        height="44"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </svg>
    );
  }
  return null;
}

/**
 * 4-step institutional onboarding carousel with crimson penguin hero,
 * horizontal swipe support, and dedicated sign-up / sign-in entry on slide 4/4.
 */
export function OnboardingCarousel({
  slideIndex,
  onSelectSlide,
  onNext,
  onSkip,
  onStartSignUp,
  onStartSignIn,
  onCancel,
}: OnboardingCarouselProps): React.JSX.Element {
  const currentSlide = ONBOARDING_SLIDES[slideIndex] || ONBOARDING_SLIDES[0];
  const isWelcomeSlide = slideIndex === ONBOARDING_SLIDES.length - 1;
  const previousSlide = useRef(slideIndex);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const direction =
    slideIndex === previousSlide.current
      ? undefined
      : slideIndex < previousSlide.current
      ? "page-previous"
      : "page-next";

  useEffect(() => {
    previousSlide.current = slideIndex;
  }, [slideIndex]);

  const handleTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    const touch = event.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy)) {
      return;
    }
    if (dx < 0 && slideIndex < ONBOARDING_SLIDES.length - 1) {
      onSelectSlide(slideIndex + 1);
    } else if (dx > 0 && slideIndex > 0) {
      onSelectSlide(slideIndex - 1);
    }
  };

  return (
    <main
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="auth-font w-full min-h-dvh bg-auth-bg text-auth-ink flex flex-col select-none overflow-x-hidden"
    >
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col">
        <AuthPenguinHero variant={isWelcomeSlide ? "welcome" : "carousel"}>
          {/* Safe-area top row: optional Cancel | pagination indicators | Saltar (slides 1-3 only) */}
          <div className="pt-[calc(env(safe-area-inset-top)+12px)] px-3 grid grid-cols-[1fr_auto_1fr] items-center">
            <div className="flex justify-start">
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
            </div>

            <nav
              aria-label="Paginación del carrusel"
              className="flex items-center justify-center gap-0.5"
            >
              {ONBOARDING_SLIDES.map((slide, idx) => {
                const isActive = idx === slideIndex;
                return (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => onSelectSlide(idx)}
                    aria-label={`Paso ${slide.id}`}
                    aria-current={isActive ? "step" : undefined}
                    className="min-h-[44px] px-[3px] flex items-center justify-center cursor-pointer"
                  >
                    <span
                      aria-hidden="true"
                      className={`h-2 rounded-full transition-all duration-200 ${
                        isActive ? "w-6 bg-white" : "w-2 bg-white/40 hover:bg-white/70"
                      }`}
                    />
                  </button>
                );
              })}
            </nav>

            <div className="flex justify-end">
              {!isWelcomeSlide ? (
                <button
                  type="button"
                  onClick={onSkip}
                  className="min-h-[44px] px-3 text-ios-footnote font-bold text-white hover:opacity-85 transition-opacity cursor-pointer"
                >
                  {AUTH_MESSAGES.skipButton}
                </button>
              ) : (
                <span aria-hidden="true" />
              )}
            </div>
          </div>

          {isWelcomeSlide ? (
            <div
              key={currentSlide.id}
              data-motion-enter={direction}
              className="px-6 pt-5 max-w-[228px]"
            >
              <span className="block text-ios-caption-1 font-extrabold tracking-[0.16em] uppercase text-white mb-2.5">
                {AUTH_MESSAGES.welcomeBadge}
              </span>
              <h1 className="text-ios-large-title font-extrabold leading-[1.1] tracking-tight text-white">
                {currentSlide.title}
              </h1>
            </div>
          ) : (
            <div
              key={currentSlide.id}
              data-motion-enter={direction}
              className="flex-1 flex flex-col justify-between px-6 pt-6 pb-9"
            >
              <div>
                <span className="block text-ios-caption-1 font-extrabold tracking-[0.16em] uppercase text-white">
                  {AUTH_MESSAGES.welcomeBadge}
                </span>
                <div aria-hidden="true" className="auth-slide-number -ml-1 mt-1 select-none">
                  {currentSlide.numberLabel}
                </div>
              </div>

              <div className="w-[92px] h-[92px] rounded-[26px] bg-white/15 border border-white/30 flex items-center justify-center text-white">
                <SlideBadgeIcon icon={currentSlide.icon} />
              </div>
            </div>
          )}
        </AuthPenguinHero>

        {/* Bottom adaptive content area with flexible spacing for small and large screens */}
        <div className="flex-1 flex flex-col justify-between px-6 pt-7 pb-[calc(env(safe-area-inset-bottom)+28px)] gap-6">
          {isWelcomeSlide ? (
            <>
              <p
                key={currentSlide.id}
                data-motion-enter={direction}
                className="text-ios-subhead font-medium text-auth-muted leading-relaxed"
              >
                {currentSlide.description}
              </p>

              <div className="flex flex-col gap-3">
                <button
                  type="button"
                  onClick={onStartSignUp}
                  className="w-full h-[54px] rounded-[14px] bg-auth-primary text-white font-extrabold text-ios-callout flex items-center justify-center active:scale-[0.99] transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-auth-accent focus-visible:outline-offset-2"
                >
                  {AUTH_MESSAGES.welcomeCreateAccountButton}
                </button>
                <button
                  type="button"
                  onClick={onStartSignIn}
                  className="w-full h-[54px] rounded-[14px] bg-auth-card text-auth-ink border-[1.5px] border-auth-line font-extrabold text-ios-callout flex items-center justify-center active:scale-[0.99] transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-auth-accent focus-visible:outline-offset-2"
                >
                  {AUTH_MESSAGES.welcomeHaveAccountButton}
                </button>
              </div>
            </>
          ) : (
            <>
              <div key={currentSlide.id} data-motion-enter={direction}>
                <h1 className="text-ios-title-1 font-extrabold text-auth-ink leading-[1.15] tracking-tight">
                  {currentSlide.title}
                </h1>
                <p className="mt-3 text-ios-subhead font-medium text-auth-muted leading-relaxed">
                  {currentSlide.description}
                </p>
              </div>

              <button
                type="button"
                onClick={onNext}
                className="w-full h-[54px] rounded-[14px] bg-auth-primary text-white font-extrabold text-ios-subhead tracking-[0.08em] uppercase flex items-center justify-center gap-2 active:scale-[0.99] transition-transform cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-auth-accent focus-visible:outline-offset-2"
              >
                <span>{AUTH_MESSAGES.welcomeNextButton}</span>
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="m9 5 7 7-7 7" />
                </svg>
              </button>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
