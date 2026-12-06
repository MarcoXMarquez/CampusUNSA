"use client";

import React, { useEffect, useState } from "react";
import {
  Crosshair,
  MapTrifold,
  NavigationArrow,
  Play,
  SpeakerHigh,
  SpeakerSlash,
  Stop,
} from "@phosphor-icons/react";
import type { Router } from "@/lib/nav/graph";
import { useNavigationSession } from "@/lib/nav/hooks/useNavigationSession";
import type { NavigationDestination } from "@/lib/nav/session";
import { navMessages as messages } from "@/lib/messages/nav-messages";
import { ManeuverBanner } from "./ManeuverBanner";
import { NavigationBottomBar } from "./NavigationBottomBar";
import { NavigationMap } from "./NavigationMap";
import {
  ArrivedOverlay,
  FallbackSheet,
  PermissionSheet,
  ResumeNavigationSheet,
} from "./NavigationModals";

export interface NavigationViewProps {
  destination: NavigationDestination;
  onExit: () => void;
  routerOverride?: Router;
  enableDevSimulator?: boolean;
}

/**
 * Full-screen turn-by-turn foreground pedestrian navigation view.
 * Hides the global bottom dock while mounted and restores it cleanly on exit.
 */
export function NavigationView({
  destination,
  onExit,
  routerOverride,
  enableDevSimulator,
}: NavigationViewProps): React.JSX.Element {
  const {
    state,
    heading,
    muted,
    wakeLockUnavailable,
    simulating,
    simSpeed,
    setSimSpeed,
    startNavigation,
    confirmPermission,
    selectFallbackStart,
    resumeNavigation,
    exitNavigation,
    toggleMute,
    startSimulation,
    stopSimulation,
  } = useNavigationSession({ routerOverride });

  const [followMode, setFollowMode] = useState(true);
  const [overviewMode, setOverviewMode] = useState(false);
  const [manualPickerRequested, setManualPickerRequested] = useState(false);

  const showSimulator = enableDevSimulator ?? process.env.NODE_ENV !== "production";

  useEffect(() => {
    startNavigation(destination);
  }, [destination, startNavigation]);

  const handleExit = () => {
    exitNavigation();
    onExit();
  };

  const currentStep = state.route?.steps[state.currentStepIndex] ?? null;
  const nextStep = state.route?.steps[state.currentStepIndex + 1] ?? null;

  return (
    <div
      data-testid="campus-navigation-view"
      className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-canvas text-ink-primary"
    >
      <NavigationMap
        destination={destination}
        route={state.route}
        lastFix={state.lastFix}
        heading={heading}
        followMode={followMode}
        overviewMode={overviewMode}
        previewOnly={state.previewOnly}
        onUserPan={() => {
          setFollowMode(false);
          setOverviewMode(false);
        }}
      />

      {/* Top Maneuver Banner */}
      <div className="pointer-events-none relative z-20 mx-auto w-full max-w-md px-3 pt-[calc(env(safe-area-inset-top)+12px)]">
        {(state.phase === "routing" ||
          state.phase === "navigating" ||
          state.phase === "rerouting") && (
          <ManeuverBanner
            currentStep={currentStep}
            nextStep={nextStep}
            distanceToManeuverM={state.distanceToNextManeuverM}
            isRerouting={state.phase === "rerouting"}
            lowAccuracy={state.lowAccuracy}
            isApproximate={destination.isApproximate}
            wakeLockUnavailable={wakeLockUnavailable}
            previewOnly={state.previewOnly}
          />
        )}
      </div>

      {/* Middle Floating Controls (Right: Mute + Overview + Dev Sim; Bottom-Left: Recentrar) */}
      <div className="pointer-events-none relative z-20 mx-auto flex w-full max-w-md flex-1 flex-col justify-between px-3 py-3">
        <div className="flex justify-end">
          {(state.phase === "navigating" || state.phase === "rerouting") && (
            <div className="pointer-events-auto flex flex-col gap-2">
              <button
                type="button"
                aria-label={muted ? messages.unmuteAria : messages.muteAria}
                onClick={toggleMute}
                className="campus-glass interactive-surface grid h-11 w-11 place-items-center rounded-full border border-subtle text-ink-primary shadow-layer-raised cursor-pointer"
              >
                {muted ? (
                  <SpeakerSlash size={20} aria-hidden="true" />
                ) : (
                  <SpeakerHigh size={20} aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                aria-label={overviewMode ? messages.followAria : messages.overviewAria}
                onClick={() => {
                  setOverviewMode((prev) => {
                    const next = !prev;
                    if (!next) setFollowMode(true);
                    return next;
                  });
                }}
                className="campus-glass interactive-surface grid h-11 w-11 place-items-center rounded-full border border-subtle text-ink-primary shadow-layer-raised cursor-pointer"
              >
                {overviewMode ? (
                  <NavigationArrow size={20} aria-hidden="true" />
                ) : (
                  <MapTrifold size={20} aria-hidden="true" />
                )}
              </button>

              {showSimulator && state.route && (
                <div className="flex flex-col items-end gap-1.5">
                  <button
                    type="button"
                    aria-label={simulating ? messages.simulateStop : messages.simulateStart}
                    onClick={simulating ? stopSimulation : startSimulation}
                    className="campus-glass interactive-surface grid h-11 w-11 place-items-center rounded-full border border-subtle text-brand-action shadow-layer-raised cursor-pointer"
                  >
                    {simulating ? (
                      <Stop size={18} weight="fill" aria-hidden="true" />
                    ) : (
                      <Play size={18} weight="fill" aria-hidden="true" />
                    )}
                  </button>
                  {simulating && (
                    <button
                      type="button"
                      aria-label={messages.simulateSpeedAria}
                      onClick={() =>
                        setSimSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))
                      }
                      className="campus-glass min-h-[36px] rounded-full border border-subtle px-2.5 text-ios-caption-1 font-bold text-ink-primary shadow-layer-raised cursor-pointer"
                    >
                      {simSpeed}x
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="flex items-end justify-start">
          {!followMode &&
            !state.previewOnly &&
            (state.phase === "navigating" || state.phase === "rerouting") && (
              <button
                type="button"
                onClick={() => {
                  setOverviewMode(false);
                  setFollowMode(true);
                }}
                className="campus-glass interactive-surface pointer-events-auto inline-flex min-h-[44px] items-center gap-2 rounded-full border border-subtle px-4 text-ios-subhead font-bold text-brand-action shadow-layer-raised cursor-pointer"
              >
                <Crosshair size={18} weight="bold" aria-hidden="true" />
                <span>{messages.recenter}</span>
              </button>
            )}
        </div>
      </div>

      {/* Bottom ETA + Exit Bar */}
      {(state.phase === "routing" ||
        state.phase === "navigating" ||
        state.phase === "rerouting") && (
        <div className="pointer-events-none relative z-20 mx-auto w-full max-w-md">
          <NavigationBottomBar
            remainingDistanceMeters={state.remainingDistanceMeters}
            etaSeconds={state.etaSeconds}
            previewOnly={state.previewOnly}
            onExit={handleExit}
          />
        </div>
      )}

      {/* Modal / Overlay States */}
      {state.phase === "permission" && !manualPickerRequested && (
        <PermissionSheet
          destination={destination}
          onConfirm={confirmPermission}
          onPickStart={() => setManualPickerRequested(true)}
          onCancel={handleExit}
        />
      )}

      {(manualPickerRequested || state.phase === "error") && (
        <FallbackSheet
          destination={destination}
          errorCode={manualPickerRequested ? "PERMISSION_DENIED" : state.errorCode}
          errorMessage={manualPickerRequested ? null : state.errorMessage}
          onSelectGate={(point) => {
            setManualPickerRequested(false);
            selectFallbackStart(point);
          }}
          onExit={handleExit}
        />
      )}

      {state.phase === "paused" && (
        <ResumeNavigationSheet
          destination={destination}
          onResume={resumeNavigation}
          onExit={handleExit}
        />
      )}

      {state.phase === "arrived" && (
        <ArrivedOverlay destination={destination} onDone={handleExit} />
      )}
    </div>
  );
}
