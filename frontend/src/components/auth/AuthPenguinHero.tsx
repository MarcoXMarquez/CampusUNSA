"use client";

import React from "react";

export type AuthHeroVariant = "carousel" | "welcome" | "signin" | "signup";

export interface AuthPenguinHeroProps {
  variant: AuthHeroVariant;
  children: React.ReactNode;
}

const HERO_HEIGHT_CLASS: Record<AuthHeroVariant, string> = {
  carousel: "h-[clamp(300px,55.5dvh,470px)]",
  welcome: "h-[clamp(320px,61dvh,520px)]",
  signin: "h-[clamp(228px,34.6dvh,292px)]",
  signup: "h-[clamp(244px,37.4dvh,316px)]",
};

const PENGUIN_HEIGHT_CLASS: Record<AuthHeroVariant, string> = {
  carousel: "h-[clamp(200px,35.5dvh,300px)]",
  welcome: "h-[clamp(210px,37.6dvh,318px)]",
  signin: "h-[clamp(172px,26.5dvh,224px)]",
  signup: "h-[clamp(172px,26.5dvh,224px)]",
};

/**
 * Shared crimson gradient hero header with the Campus UNSA penguin intentionally anchored
 * and cropped at the bottom-right corner across onboarding, sign-in, and sign-up screens.
 */
export function AuthPenguinHero({
  variant,
  children,
}: AuthPenguinHeroProps): React.JSX.Element {
  return (
    <div
      className={`relative w-full shrink-0 rounded-b-[36px] auth-hero-bg overflow-hidden text-white ${HERO_HEIGHT_CLASS[variant]}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/onboarding/penguin-hero.png"
        alt="Pingüino de Campus UNSA"
        className={`absolute right-0 bottom-0 w-auto max-w-none pointer-events-none select-none ${PENGUIN_HEIGHT_CLASS[variant]}`}
      />
      <div className="relative z-10 h-full w-full flex flex-col">
        {children}
      </div>
    </div>
  );
}
