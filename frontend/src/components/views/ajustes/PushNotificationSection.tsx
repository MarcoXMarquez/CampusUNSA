"use client";

import React from "react";
import { BlockTitle, List } from "konsta/react";
import { Bell, BellSlash, CheckCircle, DeviceMobile, PaperPlaneTilt, WarningCircle } from "@phosphor-icons/react";
import { useWebPush } from "@/hooks/useWebPush";
import { pushMessages } from "@/lib/messages/push-messages";

export interface PushNotificationSectionProps {
  token: string | null;
  isOnline: boolean;
}

/**
 * Modular native PWA Web Push control designed for Ajustes and reusable in the future Profile view.
 */
export function PushNotificationSection({
  token,
  isOnline,
}: PushNotificationSectionProps): React.JSX.Element {
  const { status, busy, testing, feedback, error, enable, disable, sendTest } = useWebPush({
    token,
    isOnline,
  });

  const isActive = status === "active";
  const canToggle = status === "active" || status === "inactive";

  return (
    <>
      <BlockTitle>{pushMessages.sectionTitle}</BlockTitle>
      <List strong inset className="my-0">
        <div className="px-4 py-3.5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              {isActive ? (
                <Bell size={22} weight="regular" className="text-brand-action shrink-0 mt-0.5" />
              ) : status === "denied" ? (
                <BellSlash size={22} weight="regular" className="text-status-urgent shrink-0 mt-0.5" />
              ) : (
                <DeviceMobile size={22} weight="regular" className="text-ink-secondary shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-ios-body font-medium text-ink-primary">
                  {pushMessages.rowTitle}
                </p>
                <p className="text-ios-footnote text-ink-secondary leading-snug">
                  {isActive ? pushMessages.rowSubtitleActive : pushMessages.rowSubtitleInactive}
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-ios-subhead text-ink-secondary shrink-0">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  isActive
                    ? "bg-status-success"
                    : status === "denied"
                    ? "bg-status-urgent"
                    : "bg-control"
                }`}
              />
              {isActive
                ? pushMessages.statusActive
                : status === "denied"
                ? pushMessages.statusBlocked
                : pushMessages.statusInactive}
            </span>
          </div>

          {status === "ios-install-required" && (
            <p className="text-ios-footnote text-ink-secondary rounded-xl bg-surface-inset px-3 py-2.5">
              {pushMessages.iosInstallHint}
            </p>
          )}
          {status === "unsupported" && (
            <p className="text-ios-footnote text-ink-secondary">{pushMessages.unsupportedHint}</p>
          )}
          {status === "unconfigured" && (
            <p className="text-ios-footnote text-ink-secondary">{pushMessages.unconfiguredHint}</p>
          )}
          {status === "denied" && (
            <p className="text-ios-footnote text-status-urgent">{pushMessages.deniedHint}</p>
          )}
          {status === "signed-out" && (
            <p className="text-ios-footnote text-ink-secondary">{pushMessages.signInHint}</p>
          )}

          {canToggle && (
            <div className="flex flex-wrap items-center gap-2 pt-0.5">
              {!isActive ? (
                <button
                  type="button"
                  disabled={busy || !isOnline}
                  onClick={() => void enable()}
                  className="interactive-cta inline-flex min-h-11 items-center justify-center rounded-full bg-brand-cta px-4 py-2 text-ios-subhead font-semibold text-white disabled:opacity-50"
                >
                  {busy ? pushMessages.enabling : pushMessages.enableAction}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={testing || !isOnline}
                    onClick={() => void sendTest()}
                    className="interactive-surface inline-flex min-h-11 items-center gap-1.5 rounded-full border border-control bg-surface-elevated px-4 py-2 text-ios-subhead font-semibold text-brand-action disabled:opacity-50"
                  >
                    <PaperPlaneTilt size={16} weight="regular" aria-hidden="true" />
                    <span>{testing ? pushMessages.testing : pushMessages.testAction}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy || !isOnline}
                    onClick={() => void disable()}
                    className="interactive-surface inline-flex min-h-11 items-center justify-center rounded-full border border-control px-4 py-2 text-ios-subhead font-medium text-ink-secondary disabled:opacity-50"
                  >
                    {busy ? pushMessages.disabling : pushMessages.disableAction}
                  </button>
                </>
              )}
            </div>
          )}

          {feedback && (
            <p
              role="status"
              className="flex items-center gap-1.5 text-ios-footnote text-ink-primary"
            >
              <CheckCircle size={16} weight="regular" className="text-brand-action shrink-0" />
              <span>{feedback}</span>
            </p>
          )}
          {error && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-ios-footnote text-status-urgent"
            >
              <WarningCircle size={16} weight="regular" className="shrink-0" />
              <span>{error}</span>
            </p>
          )}
        </div>
      </List>
    </>
  );
}
