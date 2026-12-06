"use client";

import React from "react";
import {
  ArrowSquareOut,
  CheckCircle,
  MapPin,
  NavigationArrow,
  ShieldCheck,
  WarningCircle,
} from "@phosphor-icons/react";
import { CAMPUS_GATES } from "@/lib/campus-directory";
import type { LatLng } from "@/lib/nav/geo";
import { buildExternalMapsLinks } from "@/lib/nav/hooks/useNavigationSession";
import type { NavigationDestination, NavigationErrorCode } from "@/lib/nav/session";
import { navMessages as messages } from "@/lib/messages/nav-messages";

export function PermissionSheet({
  destination,
  onConfirm,
  onPickStart,
  onCancel,
}: {
  destination: NavigationDestination;
  onConfirm: () => void;
  onPickStart: () => void;
  onCancel: () => void;
}): React.JSX.Element {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm dark:bg-black/75 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nav-permission-title"
        className="w-full max-w-md space-y-4 rounded-[24px] border border-subtle bg-surface-sheet p-5 text-ink-primary shadow-layer-overlay"
      >
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-action/10 text-brand-action">
            <ShieldCheck size={24} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="nav-permission-title" className="text-ios-headline font-bold text-ink-primary">
              {messages.permissionTitle}
            </h2>
            <p className="mt-0.5 text-ios-subhead font-semibold text-brand-action">
              {destination.schoolName}
            </p>
            <p className="mt-2 text-ios-subhead leading-relaxed text-ink-secondary">
              {messages.permissionBody}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={onConfirm}
            className="interactive-cta flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-cta px-4 text-ios-callout font-bold text-white cursor-pointer"
          >
            <NavigationArrow size={18} weight="bold" aria-hidden="true" />
            <span>{messages.permissionConfirm}</span>
          </button>
          <button
            type="button"
            onClick={onPickStart}
            className="interactive-surface flex min-h-[44px] w-full items-center justify-center rounded-2xl bg-surface-inset/80 px-4 text-ios-subhead font-semibold text-ink-primary cursor-pointer"
          >
            {messages.permissionPickStart}
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="interactive-surface flex min-h-[44px] w-full items-center justify-center rounded-2xl px-4 text-ios-subhead font-semibold text-ink-secondary cursor-pointer"
          >
            {messages.permissionCancel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ResumeNavigationSheet({
  destination,
  onResume,
  onExit,
}: {
  destination: NavigationDestination;
  onResume: () => void;
  onExit: () => void;
}): React.JSX.Element {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm dark:bg-black/75 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nav-resume-title"
        className="w-full max-w-md space-y-4 rounded-[24px] border border-subtle bg-surface-sheet p-5 text-ink-primary shadow-layer-overlay"
      >
        <div>
          <h2 id="nav-resume-title" className="text-ios-headline font-bold text-ink-primary">
            {messages.resumeTitle}
          </h2>
          <p className="mt-1 text-ios-subhead text-ink-secondary">
            {messages.resumeBody} ({destination.schoolName})
          </p>
        </div>
        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={onExit}
            className="interactive-surface min-h-[44px] flex-1 rounded-2xl bg-surface-inset/80 px-4 text-ios-subhead font-bold text-ink-primary cursor-pointer"
          >
            {messages.exitButton}
          </button>
          <button
            type="button"
            onClick={onResume}
            className="interactive-cta min-h-[44px] flex-1 rounded-2xl bg-brand-cta px-4 text-ios-subhead font-bold text-white cursor-pointer"
          >
            {messages.resumeAction}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ArrivedOverlay({
  destination,
  onDone,
}: {
  destination: NavigationDestination;
  onDone: () => void;
}): React.JSX.Element {
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/45 p-4 backdrop-blur-sm dark:bg-black/70 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nav-arrived-title"
        className="w-full max-w-md space-y-4 rounded-[24px] border border-subtle bg-surface-sheet p-6 text-center text-ink-primary shadow-layer-overlay"
      >
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-status-success/15 text-status-success">
          <CheckCircle size={34} weight="fill" aria-hidden="true" />
        </div>
        <div>
          <h2 id="nav-arrived-title" className="text-ios-title-2 font-extrabold text-ink-primary">
            Llegaste a {destination.schoolName}
          </h2>
          <p className="mt-1 text-ios-subhead text-ink-secondary">{messages.arrivalSubtitle}</p>
        </div>
        <button
          type="button"
          onClick={onDone}
          className="interactive-cta min-h-[48px] w-full rounded-2xl bg-brand-cta px-4 text-ios-callout font-bold text-white cursor-pointer"
        >
          {messages.doneButton}
        </button>
      </div>
    </div>
  );
}

export function FallbackSheet({
  destination,
  errorCode,
  errorMessage,
  onSelectGate,
  onExit,
}: {
  destination: NavigationDestination;
  errorCode: NavigationErrorCode | null;
  errorMessage: string | null;
  onSelectGate: (point: LatLng) => void;
  onExit: () => void;
}): React.JSX.Element {
  const links = buildExternalMapsLinks(destination.point);
  const isPermissionFlow =
    errorCode === "PERMISSION_DENIED" || errorCode === "LOCATION_UNAVAILABLE";

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm dark:bg-black/75 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="nav-fallback-title"
        className="max-h-[85dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-[24px] border border-subtle bg-surface-sheet p-5 text-ink-primary shadow-layer-overlay"
      >
        <div className="flex items-start gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-surface-urgent text-status-urgent">
            <WarningCircle size={22} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id="nav-fallback-title" className="text-ios-headline font-bold text-ink-primary">
              {isPermissionFlow ? messages.fallbackStartTitle : destination.schoolName}
            </h2>
            <p className="mt-1 text-ios-subhead leading-snug text-ink-secondary">
              {errorMessage ?? messages.fallbackStartSubtitle}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="px-1 text-ios-caption-1 font-bold uppercase tracking-wider text-ink-secondary">
            {messages.fallbackGatesHeading}
          </p>
          <div className="divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface-card">
            {CAMPUS_GATES.map((gate) => (
              <button
                key={gate.id}
                type="button"
                onClick={() => onSelectGate(gate.point)}
                className="interactive-surface flex min-h-[48px] w-full items-center gap-3 px-3.5 py-2.5 text-left cursor-pointer"
              >
                <MapPin size={18} aria-hidden="true" className="shrink-0 text-brand-action" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ios-subhead font-semibold text-ink-primary">
                    {gate.name}
                  </span>
                  <span className="block truncate text-ios-caption-1 text-ink-secondary">
                    {gate.address}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <a
            href={links.googleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="interactive-cta flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-brand-cta px-4 text-ios-subhead font-bold text-white"
          >
            <span>{messages.openGoogleMaps}</span>
            <ArrowSquareOut size={16} aria-hidden="true" />
          </a>
          <a
            href={links.appleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="interactive-surface flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl bg-surface-inset/80 px-4 text-ios-subhead font-semibold text-ink-primary"
          >
            <span>{messages.openAppleMaps}</span>
            <ArrowSquareOut size={16} aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={onExit}
            className="interactive-surface flex min-h-[44px] w-full items-center justify-center rounded-2xl px-4 text-ios-subhead font-semibold text-ink-secondary cursor-pointer"
          >
            {messages.exitButton}
          </button>
        </div>
      </div>
    </div>
  );
}
