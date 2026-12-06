"use client";

import React from "react";
import { formatDistanceEs } from "@/lib/nav/instructions";
import { navMessages as messages } from "@/lib/messages/nav-messages";

export interface NavigationBottomBarProps {
  remainingDistanceMeters: number;
  etaSeconds: number;
  previewOnly: boolean;
  onExit: () => void;
}

function formatArrivalClock(etaSeconds: number): string {
  const arrival = new Date(Date.now() + Math.max(0, etaSeconds) * 1000);
  const hh = String(arrival.getHours()).padStart(2, "0");
  const mm = String(arrival.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

/**
 * Bottom navigation summary bar showing ETA, distance, arrival time, and destructive exit button.
 */
export function NavigationBottomBar({
  remainingDistanceMeters,
  etaSeconds,
  previewOnly,
  onExit,
}: NavigationBottomBarProps): React.JSX.Element {
  const etaMinutes = Math.max(1, Math.round(etaSeconds / 60));

  return (
    <div className="pointer-events-auto rounded-t-[24px] border-t border-subtle bg-surface-card px-5 pb-[calc(env(safe-area-inset-bottom)+14px)] pt-3.5 shadow-layer-overlay">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-ios-title-1 font-extrabold leading-tight tracking-tight text-ink-primary tabular-nums">
            {messages.minutesShort(etaMinutes)}
          </p>
          <p className="mt-0.5 text-ios-subhead font-medium text-ink-secondary tabular-nums">
            {formatDistanceEs(remainingDistanceMeters)}
            {!previewOnly ? ` · ${messages.arrivalClockPrefix} ${formatArrivalClock(etaSeconds)}` : ""}
          </p>
        </div>

        <button
          type="button"
          onClick={onExit}
          className="interactive-cta min-h-[44px] shrink-0 rounded-full bg-brand-cta px-6 text-ios-callout font-bold text-white cursor-pointer"
        >
          {messages.exitButton}
        </button>
      </div>
    </div>
  );
}
