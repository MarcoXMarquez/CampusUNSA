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
import { useWebPush, type UseWebPushState } from "@/hooks/useWebPush";
import type { PushReminderPreferences } from "@/lib/api-client";
import { pushMessages } from "@/lib/messages/push-messages";

export interface PushNotificationSectionProps {
  token: string | null;
  isOnline: boolean;
  pushState?: UseWebPushState;
}

const REMINDER_WINDOWS: ReadonlyArray<{
  key: keyof PushReminderPreferences;
  label: string;
}> = [
  { key: "remind_24h", label: pushMessages.window24h },
  { key: "remind_1h", label: pushMessages.window1h },
  { key: "remind_15m", label: pushMessages.window15m },
];

function PushNotificationSectionContent({
  pushState,
  isOnline,
}: {
  pushState: UseWebPushState;
  isOnline: boolean;
}): React.JSX.Element {
  const {
    status,
    busy,
    testing,
    savingPreferences,
    preferences,
    feedback,
    error,
    enable,
    disable,
    sendTest,
    toggleWindow,
  } = pushState;

  const isActive = status === "active";
  const canToggle = status === "active" || status === "inactive";

  return (
    <section aria-labelledby="tu-push-section-title" className="space-y-2">
      <h2
        id="tu-push-section-title"
        className="px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary"
      >
        {pushMessages.sectionTitle}
      </h2>

      <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
        <div className="flex min-h-[60px] items-center gap-3 px-3.5 py-2.5">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${
              status === "denied"
                ? "tu-icon-tile-danger text-status-urgent"
                : "tu-icon-tile text-brand-action"
            }`}
            aria-hidden="true"
          >
            {status === "denied" ? (
              <BellSlash size={20} weight="regular" />
            ) : isActive || canToggle ? (
              <Bell size={20} weight="regular" />
            ) : (
              <DeviceMobile size={20} weight="regular" />
            )}
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-ios-callout font-semibold text-ink-primary">
              {pushMessages.rowTitle}
            </p>
            <p className="text-ios-footnote leading-snug text-ink-secondary">
              {isActive
                ? pushMessages.rowSubtitleActive
                : pushMessages.rowSubtitleInactive}
            </p>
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
                isActive ? "bg-status-success" : "tu-pill-neutral"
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
            <span className="tu-pill-neutral inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-ios-caption-1 font-bold text-ink-secondary">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  status === "denied" ? "bg-status-urgent" : "bg-ink-secondary"
                }`}
              />
              <span>
                {status === "denied"
                  ? pushMessages.statusBlocked
                  : pushMessages.statusInactive}
              </span>
            </span>
          )}
        </div>

        {isActive && (
          <>
            <div
              role="group"
              aria-label={pushMessages.windowsGroupAria}
              className="flex flex-wrap gap-2 px-3.5 pb-3.5"
            >
              {REMINDER_WINDOWS.map(({ key, label }) => {
                const pressed = Boolean(preferences[key]);
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={pressed}
                    disabled={savingPreferences || !isOnline}
                    onClick={() => void toggleWindow(key)}
                    className={`interactive-surface inline-flex min-h-11 items-center rounded-full px-4 text-ios-subhead font-semibold transition-colors disabled:opacity-50 ${
                      pressed
                        ? "bg-brand-cta text-white"
                        : "tu-pill-neutral text-ink-primary"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              disabled={testing || !isOnline}
              onClick={() => void sendTest()}
              className="interactive-surface flex min-h-[52px] w-full items-center justify-center gap-2 border-t border-subtle px-4 text-ios-callout font-semibold text-brand-action disabled:opacity-50"
            >
              <PaperPlaneTilt size={18} weight="regular" aria-hidden="true" />
              <span>
                {testing ? pushMessages.testing : pushMessages.testAction}
              </span>
            </button>
          </>
        )}

        {status === "inactive" && (
          <div className="border-t border-subtle px-3.5 py-3">
            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void enable()}
              className="interactive-cta flex min-h-11 w-full items-center justify-center rounded-[14px] bg-brand-cta px-4 text-ios-subhead font-bold text-white disabled:opacity-50"
            >
              {busy ? pushMessages.enabling : pushMessages.enableAction}
            </button>
          </div>
        )}

        {status === "ios-install-required" && (
          <p className="border-t border-subtle px-3.5 py-3 text-ios-footnote text-ink-secondary">
            {pushMessages.iosInstallHint}
          </p>
        )}
        {status === "unsupported" && (
          <p className="border-t border-subtle px-3.5 py-3 text-ios-footnote text-ink-secondary">
            {pushMessages.unsupportedHint}
          </p>
        )}
        {status === "unconfigured" && (
          <p className="border-t border-subtle px-3.5 py-3 text-ios-footnote text-ink-secondary">
            {pushMessages.unconfiguredHint}
          </p>
        )}
        {status === "denied" && (
          <p className="border-t border-subtle px-3.5 py-3 text-ios-footnote text-status-urgent">
            {pushMessages.deniedHint}
          </p>
        )}
        {status === "signed-out" && (
          <p className="border-t border-subtle px-3.5 py-3 text-ios-footnote text-ink-secondary">
            {pushMessages.signInHint}
          </p>
        )}

        {feedback && (
          <p
            role="status"
            className="flex items-center gap-1.5 border-t border-subtle px-3.5 py-2.5 text-ios-footnote text-ink-primary"
          >
            <CheckCircle
              size={16}
              weight="regular"
              className="shrink-0 text-brand-action"
              aria-hidden="true"
            />
            <span>{feedback}</span>
          </p>
        )}
        {error && (
          <p
            role="alert"
            className="flex items-center gap-1.5 border-t border-subtle px-3.5 py-2.5 text-ios-footnote text-status-urgent"
          >
            <WarningCircle
              size={16}
              weight="regular"
              className="shrink-0"
              aria-hidden="true"
            />
            <span>{error}</span>
          </p>
        )}
      </div>
    </section>
  );
}

function ManagedPushNotificationSection({
  token,
  isOnline,
}: {
  token: string | null;
  isOnline: boolean;
}): React.JSX.Element {
  const pushState = useWebPush({ token, isOnline });
  return <PushNotificationSectionContent pushState={pushState} isOnline={isOnline} />;
}

/**
 * Modular native PWA Web Push control designed for the Notifications and Appearance sub-screen.
 */
export function PushNotificationSection({
  token,
  isOnline,
  pushState,
}: PushNotificationSectionProps): React.JSX.Element {
  if (pushState) {
    return <PushNotificationSectionContent pushState={pushState} isOnline={isOnline} />;
  }
  return <ManagedPushNotificationSection token={token} isOnline={isOnline} />;
}
