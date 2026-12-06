"use client";

import React from "react";
import {
  Bell,
  BellSlash,
  CheckCircle,
  DeviceMobile,
  PaperPlaneTilt,
  WarningCircle,
} from "@phosphor-icons/react";
import { useWebPush } from "@/hooks/useWebPush";
import { pushMessages } from "@/lib/messages/push-messages";

export interface PushNotificationSectionProps {
  token: string | null;
  isOnline: boolean;
}

/**
 * Modular native PWA Web Push control designed for the Notifications and Appearance sub-screen.
 */
export function PushNotificationSection({
  token,
  isOnline,
}: PushNotificationSectionProps): React.JSX.Element {
  const { status, busy, testing, feedback, error, enable, disable, sendTest } =
    useWebPush({
      token,
      isOnline,
    });

  const isActive = status === "active";
  const canToggle = status === "active" || status === "inactive";

  return (
    <section aria-labelledby="tu-push-section-title" className="space-y-2">
      <h2
        id="tu-push-section-title"
        className="px-1 text-ios-footnote font-bold uppercase tracking-wide text-ink-secondary"
      >
        {pushMessages.sectionTitle}
      </h2>
      <div className="overflow-hidden rounded-2xl border border-subtle bg-surface-card">
        <div className="space-y-3 px-4 py-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              {isActive ? (
                <Bell
                  size={22}
                  weight="regular"
                  className="mt-0.5 shrink-0 text-brand-action"
                />
              ) : status === "denied" ? (
                <BellSlash
                  size={22}
                  weight="regular"
                  className="mt-0.5 shrink-0 text-status-urgent"
                />
              ) : (
                <DeviceMobile
                  size={22}
                  weight="regular"
                  className="mt-0.5 shrink-0 text-ink-secondary"
                />
              )}
              <div className="min-w-0">
                <p className="text-ios-callout font-medium text-ink-primary">
                  {pushMessages.rowTitle}
                </p>
                <p className="text-ios-footnote leading-snug text-ink-secondary">
                  {isActive
                    ? pushMessages.rowSubtitleActive
                    : pushMessages.rowSubtitleInactive}
                </p>
              </div>
            </div>

            {canToggle ? (
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                aria-label={pushMessages.rowTitle}
                disabled={busy || !isOnline}
                onClick={() => void (isActive ? disable() : enable())}
                className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                  isActive ? "bg-status-success" : "bg-surface-elevated"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`block h-[27px] w-[27px] rounded-full bg-white shadow-layer-raised transition-transform ${
                    isActive ? "translate-x-5" : "translate-x-0.5"
                  }`}
                />
              </button>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1.5 text-ios-subhead text-ink-secondary">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    status === "denied" ? "bg-status-urgent" : "bg-control"
                  }`}
                />
                {status === "denied"
                  ? pushMessages.statusBlocked
                  : pushMessages.statusInactive}
              </span>
            )}
          </div>

          {status === "ios-install-required" && (
            <p className="rounded-xl bg-surface-inset px-3 py-2.5 text-ios-footnote text-ink-secondary">
              {pushMessages.iosInstallHint}
            </p>
          )}
          {status === "unsupported" && (
            <p className="text-ios-footnote text-ink-secondary">
              {pushMessages.unsupportedHint}
            </p>
          )}
          {status === "unconfigured" && (
            <p className="text-ios-footnote text-ink-secondary">
              {pushMessages.unconfiguredHint}
            </p>
          )}
          {status === "denied" && (
            <p className="text-ios-footnote text-status-urgent">
              {pushMessages.deniedHint}
            </p>
          )}
          {status === "signed-out" && (
            <p className="text-ios-footnote text-ink-secondary">
              {pushMessages.signInHint}
            </p>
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
                    className="interactive-surface inline-flex min-h-11 items-center gap-1.5 rounded-full bg-surface-inset px-4 py-2 text-ios-subhead font-semibold text-brand-action disabled:opacity-50"
                  >
                    <PaperPlaneTilt size={16} weight="regular" aria-hidden="true" />
                    <span>
                      {testing ? pushMessages.testing : pushMessages.testAction}
                    </span>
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
              <CheckCircle
                size={16}
                weight="regular"
                className="shrink-0 text-brand-action"
              />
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
      </div>
    </section>
  );
}
