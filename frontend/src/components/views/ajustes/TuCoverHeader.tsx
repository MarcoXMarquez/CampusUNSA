"use client";

import React, { useState } from "react";
import { CheckCircle, PencilSimple, User } from "@phosphor-icons/react";
import { getUserDisplayName, type UserProfile } from "@/lib/api-client";
import { settingsMessages as messages } from "@/lib/messages/settings-messages";

interface TuCoverHeaderProps {
  user: UserProfile | null;
  onOpenEditProfile: () => void;
  onOpenLogin: () => void;
}

function getInitials(displayName: string): string {
  const parts = displayName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "U";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

/**
 * Minimalist "Tu" header with crimson Arequipa Misti hero card, overlapping circular avatar,
 * handle, and verified institutional email badge.
 */
export function TuCoverHeader({
  user,
  onOpenEditProfile,
  onOpenLogin,
}: TuCoverHeaderProps): React.JSX.Element {
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const displayName = getUserDisplayName(user);
  const avatarUrl = user?.avatar_url || user?.profile?.avatar_url || null;
  const showAvatarImage = Boolean(avatarUrl && avatarUrl !== failedAvatarUrl);
  const initials = getInitials(displayName);
  const handle = user?.username ? `@${user.username}` : null;

  return (
    <header className="px-4 pt-5 pb-1">
      <h1 className="px-1 pb-3.5 text-ios-large-title font-extrabold tracking-tight text-ink-primary">
        {messages.title}
      </h1>

      <section className="tu-hero-card relative overflow-hidden rounded-[28px] px-4 pt-6 pb-5 text-center text-white shadow-layer-raised">
        <svg
          className="pointer-events-none absolute inset-x-0 bottom-0 h-[90px] w-full opacity-90"
          viewBox="0 0 360 90"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 90V62l40-22 36 24 52-34 40 40 34-14 44-18 38 26 38-20 38 22v24z"
            fill="var(--tu-hero-misti-back)"
          />
          <path
            d="M0 90V74l60-18 50 22 56-36 24 32 70-26 100 30v12z"
            fill="var(--tu-hero-misti-front)"
          />
        </svg>

        {user ? (
          <div className="relative z-10 flex flex-col items-center">
            <button
              type="button"
              aria-label={messages.editAvatarAria}
              onClick={onOpenEditProfile}
              className="interactive-surface relative flex h-[84px] w-[84px] items-center justify-center rounded-full bg-white text-ios-title-1 font-extrabold text-brand-cta ring-4 ring-white/35"
            >
              {showAvatarImage ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={avatarUrl ?? ""}
                  alt={messages.avatarAlt}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedAvatarUrl(avatarUrl)}
                  className="h-full w-full rounded-full object-cover"
                />
              ) : (
                <span>{initials}</span>
              )}
              <span
                aria-hidden="true"
                className="absolute -right-0.5 -bottom-0.5 flex h-[30px] w-[30px] items-center justify-center rounded-full border-2 border-white bg-brand-cta text-white"
              >
                <PencilSimple size={14} weight="bold" aria-hidden="true" />
              </span>
            </button>

            <h2 className="mt-3 text-ios-title-2 font-extrabold tracking-tight text-white">
              {displayName}
            </h2>
            {handle && (
              <p className="mt-0.5 text-ios-subhead text-white/85">{handle}</p>
            )}
            <span className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1.5 text-ios-footnote font-semibold text-white">
              <CheckCircle size={15} weight="regular" aria-hidden="true" />
              <span className="truncate">{user.email}</span>
            </span>
          </div>
        ) : (
          <div className="relative z-10 flex flex-col items-center py-1">
            <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-white/20 text-white">
              <User size={34} weight="regular" aria-hidden="true" />
            </div>
            <h2 className="mt-3 text-ios-title-3 font-extrabold text-white">
              {messages.signIn}
            </h2>
            <p className="mt-1 text-ios-footnote text-white/85">
              {messages.institutionalAccess}
            </p>
            <button
              type="button"
              onClick={onOpenLogin}
              className="interactive-surface mt-3.5 min-h-11 rounded-full bg-white px-5 text-ios-subhead font-bold text-brand-cta"
            >
              {messages.signIn}
            </button>
          </div>
        )}
      </section>
    </header>
  );
}
