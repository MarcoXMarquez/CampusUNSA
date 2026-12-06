"use client";

import React from "react";
import {
  ArrowBendUpLeft,
  ArrowBendUpRight,
  ArrowUp,
  ArrowUUpLeft,
  Compass,
  FlagCheckered,
  Stairs,
  Warning,
} from "@phosphor-icons/react";
import { formatDistanceEs, type ManeuverType, type RouteStep } from "@/lib/nav/instructions";
import { navMessages as messages } from "@/lib/messages/nav-messages";

function ManeuverIcon({ maneuver }: { maneuver: ManeuverType }): React.JSX.Element {
  const props = { size: 34, weight: "bold" as const, "aria-hidden": true as const, className: "shrink-0 text-white" };
  switch (maneuver) {
    case "depart":
      return <Compass {...props} />;
    case "slight-left":
    case "left":
    case "sharp-left":
      return <ArrowBendUpLeft {...props} />;
    case "slight-right":
    case "right":
    case "sharp-right":
      return <ArrowBendUpRight {...props} />;
    case "uturn":
      return <ArrowUUpLeft {...props} />;
    case "stairs":
      return <Stairs {...props} />;
    case "arrive":
      return <FlagCheckered {...props} />;
    default:
      return <ArrowUp {...props} />;
  }
}

export interface ManeuverBannerProps {
  currentStep: RouteStep | null;
  nextStep: RouteStep | null;
  distanceToManeuverM: number;
  isRerouting: boolean;
  lowAccuracy: boolean;
  isApproximate: boolean;
  wakeLockUnavailable: boolean;
  previewOnly: boolean;
}

/**
 * Top turn-by-turn maneuver banner in institutional crimson with live accessible announcements.
 */
export function ManeuverBanner({
  currentStep,
  nextStep,
  distanceToManeuverM,
  isRerouting,
  lowAccuracy,
  isApproximate,
  wakeLockUnavailable,
  previewOnly,
}: ManeuverBannerProps): React.JSX.Element {
  return (
    <div className="pointer-events-auto space-y-2">
      <div
        role="region"
        aria-label={messages.screenTitle}
        className="overflow-hidden rounded-[22px] bg-brand-cta text-white shadow-layer-overlay"
      >
        <div aria-live="polite" className="flex items-center gap-3.5 px-4 py-3.5">
          {currentStep ? (
            <>
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-white/15">
                <ManeuverIcon maneuver={currentStep.maneuver} />
              </div>
              <div className="min-w-0 flex-1">
                {currentStep.maneuver !== "arrive" && (
                  <p className="text-ios-title-2 font-extrabold leading-none tracking-tight text-white tabular-nums">
                    {formatDistanceEs(distanceToManeuverM)}
                  </p>
                )}
                <p className="mt-1 text-ios-headline font-bold leading-snug text-white line-clamp-2">
                  {isRerouting ? messages.rerouting : currentStep.instruction}
                </p>
              </div>
            </>
          ) : (
            <p className="py-1 text-ios-headline font-bold text-white">
              {messages.calculatingRoute}
            </p>
          )}
        </div>

        {nextStep && !isRerouting && (
          <div className="flex items-center gap-2 border-t border-white/15 bg-black/15 px-4 py-2 text-ios-footnote text-white/90">
            <span className="font-semibold text-white/75">{messages.nextStepPrefix}</span>
            <span className="truncate font-semibold">{nextStep.instruction}</span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5 px-1">
        {previewOnly && (
          <span className="campus-glass rounded-full border border-subtle px-3 py-1 text-ios-caption-1 font-semibold text-ink-primary shadow-layer-raised">
            {messages.previewBadge}
          </span>
        )}
        {lowAccuracy && (
          <span
            role="status"
            className="inline-flex items-center gap-1 rounded-full border border-urgent-edge bg-surface-urgent px-3 py-1 text-ios-caption-1 font-semibold text-status-urgent shadow-layer-raised"
          >
            <Warning size={14} weight="bold" aria-hidden="true" />
            <span>{messages.lowAccuracy}</span>
          </span>
        )}
        {isApproximate && (
          <span className="campus-glass rounded-full border border-subtle px-3 py-1 text-ios-caption-1 font-semibold text-ink-secondary shadow-layer-raised">
            {messages.approximateDestination}
          </span>
        )}
        {wakeLockUnavailable && !previewOnly && (
          <span className="campus-glass rounded-full border border-subtle px-3 py-1 text-ios-caption-1 font-semibold text-ink-secondary shadow-layer-raised">
            {messages.wakeLockHint}
          </span>
        )}
      </div>
    </div>
  );
}
