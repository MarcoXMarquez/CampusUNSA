"use client";

import React, { useId, useState } from "react";
import { GearSix, PencilSimple, User } from "@phosphor-icons/react";
import { getUserDisplayName, type UserProfile } from "@/lib/api-client";
import { settingsMessages as messages } from "@/lib/messages/settings-messages";

interface TuCoverHeaderProps {
  user: UserProfile | null;
  onOpenAccount: () => void;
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
 * Panoramic Arequipa Misti and sillar cover header with overlapping circular avatar for the Tu hub.
 */
export function TuCoverHeader({
  user,
  onOpenAccount,
  onOpenEditProfile,
  onOpenLogin,
}: TuCoverHeaderProps): React.JSX.Element {
  const gradId = useId();
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const displayName = getUserDisplayName(user);
  const avatarUrl = user?.avatar_url || user?.profile?.avatar_url || null;
  const showAvatarImage = Boolean(avatarUrl && avatarUrl !== failedAvatarUrl);
  const initials = getInitials(displayName);
  const handle = user?.username ? `@${user.username}` : null;

  return (
    <header>
      <div
        className="relative h-36 overflow-hidden"
        style={{
          background:
            "linear-gradient(180deg, var(--tu-sky-top), var(--tu-sky-bot))",
        }}
      >
        <svg
          className="absolute inset-0 h-full w-full"
          viewBox="0 0 390 152"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <path
            d="M0 112 L78 72 L134 94 L196 36 L258 92 L322 68 L390 104 L390 152 L0 152 Z"
            fill="var(--tu-misti-1)"
          />
          <path
            d="M168 62 L196 36 L224 62 L208 56 L196 64 L184 56 Z"
            fill="var(--tu-misti-snow)"
            opacity="0.72"
          />
          <path
            d="M0 124 L108 102 L196 116 L296 98 L390 118 L390 152 L0 152 Z"
            fill="var(--tu-misti-2)"
            opacity="0.6"
          />
          <path d="M0 132 H390 V152 H0 Z" fill="var(--tu-sillar)" />
          <path
            d="M24 152 V138 A14 14 0 0 1 52 138 V152 M72 152 V138 A14 14 0 0 1 100 138 V152 M290 152 V138 A14 14 0 0 1 318 138 V152 M338 152 V138 A14 14 0 0 1 366 138 V152"
            fill="var(--tu-sillar-shade)"
          />
        </svg>

        <div className="relative z-10 flex items-center justify-between px-4 pt-4">
          <h1 className="text-ios-large-title font-extrabold text-ink-primary">
            {messages.title}
          </h1>
          <button
            type="button"
            aria-label={messages.accountShortcutAria}
            onClick={onOpenAccount}
            className="interactive-surface flex h-11 w-11 items-center justify-center rounded-full border border-subtle bg-surface-card/85 text-ink-primary backdrop-blur-md"
          >
            <GearSix size={22} weight="regular" aria-hidden="true" />
          </button>
        </div>
      </div>

      {user ? (
        <div className="relative z-20 -mt-12 flex flex-col items-center px-4 pb-4 text-center">
          <div className="relative h-24 w-24">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-canvas bg-surface-elevated shadow-layer-raised">
              {showAvatarImage ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={avatarUrl ?? ""}
                  alt={messages.avatarAlt}
                  referrerPolicy="no-referrer"
                  onError={() => setFailedAvatarUrl(avatarUrl)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <svg
                  viewBox="0 0 100 100"
                  className="h-full w-full"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="var(--tu-avatar-grad-start)" />
                      <stop offset="100%" stopColor="var(--tu-avatar-grad-end)" />
                    </linearGradient>
                  </defs>
                  <rect width="100" height="100" fill={`url(#${gradId})`} />
                  <text
                    x="50"
                    y="58"
                    textAnchor="middle"
                    fill="currentColor"
                    className="text-ios-title-2 font-extrabold text-white"
                  >
                    {initials}
                  </text>
                </svg>
              )}
            </div>
            <button
              type="button"
              aria-label={messages.editAvatarAria}
              onClick={onOpenEditProfile}
              className="interactive-surface absolute -bottom-1 -right-1 flex h-11 w-11 items-center justify-center rounded-full"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-subtle bg-surface-card text-ink-primary shadow-layer-raised">
                <PencilSimple size={15} weight="bold" aria-hidden="true" />
              </span>
            </button>
          </div>

          <h2 className="mt-2.5 text-ios-title-2 font-extrabold text-ink-primary">
            {displayName}
          </h2>
          {handle && (
            <p className="mt-0.5 text-ios-subhead font-medium text-ink-secondary">
              {handle}
            </p>
          )}
          <span className="mt-1.5 inline-flex items-center rounded-full bg-surface-hero px-3 py-1 text-ios-caption-1 font-semibold text-brand-action">
            {user.email}
          </span>
        </div>
      ) : (
        <div className="relative z-20 -mt-10 px-4 pb-4">
          <button
            type="button"
            onClick={onOpenLogin}
            className="interactive-surface flex w-full items-center gap-3 rounded-2xl border border-subtle bg-surface-card p-4 text-left shadow-layer-raised"
          >
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-surface-hero text-brand-action">
              <User size={24} weight="regular" aria-hidden="true" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-ios-headline font-semibold text-ink-primary">
                {messages.signIn}
              </span>
              <span className="block text-ios-footnote text-ink-secondary">
                {messages.institutionalAccess}
              </span>
            </span>
          </button>
        </div>
      )}
    </header>
  );
}
