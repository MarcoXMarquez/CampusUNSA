"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  Pause,
  Play,
  X,
} from "@phosphor-icons/react";
import { ModalPortal } from "@/components/sheets/ModalPortal";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import {
  prefersReducedMotion,
  useOverlayMotion,
} from "@/hooks/useOverlayMotion";
import { useSheetSwipeDismiss } from "@/hooks/useSheetSwipeDismiss";
import { taskSyncMessages } from "@/lib/messages/task-board-messages";

export interface DuticTutorialSheetProps {
  opened: boolean;
  onClose: () => void;
  onProceedToSubscribe?: () => void;
}

const DUTIC_PORTAL_URL = "https://aulavirtual.unsa.edu.pe/";
const TUTORIAL_DURATION_SECONDS = 21;

function resolveStepIndex(currentTime: number): number {
  const steps = taskSyncMessages.duticTutorial.steps;
  for (let idx = steps.length - 1; idx >= 0; idx -= 1) {
    if (currentTime >= steps[idx].startSec) {
      return idx;
    }
  }
  return 0;
}

/**
 * iOS-native bottom sheet presenting the censored DUTIC iCal video walkthrough
 * with synchronized tap-to-seek steps, play/pause controls, and safe-area swipe dismissal.
 */
export function DuticTutorialSheet({
  opened,
  onClose,
  onProceedToSubscribe,
}: DuticTutorialSheetProps): React.JSX.Element | null {
  const messages = taskSyncMessages.duticTutorial;
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [activeStepIndex, setActiveStepIndex] = useState<number>(0);
  const [progressRatio, setProgressRatio] = useState<number>(0);

  useModalOverlayLock(opened);
  const overlay = useOverlayMotion(opened);
  const swipe = useSheetSwipeDismiss({
    open: opened,
    onClose,
  });

  useEffect(() => {
    if (!opened) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [opened, onClose]);

  useEffect(() => {
    const video = videoRef.current;
    if (!opened || !video) return;

    video.currentTime = 0;
    setActiveStepIndex(0);
    setProgressRatio(0);

    if (prefersReducedMotion()) {
      video.pause();
      setIsPlaying(false);
      return;
    }

    setIsPlaying(true);
    const playResult = video.play();
    if (playResult && typeof playResult.catch === "function") {
      playResult.catch(() => {
        setIsPlaying(false);
      });
    }
  }, [opened]);

  const handleTogglePlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (isPlaying) {
      video.pause();
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      const playResult = video.play();
      if (playResult && typeof playResult.catch === "function") {
        playResult.catch(() => {
          setIsPlaying(false);
        });
      }
    }
  };

  const handleReplay = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    setActiveStepIndex(0);
    setProgressRatio(0);
    setIsPlaying(true);
    const playResult = video.play();
    if (playResult && typeof playResult.catch === "function") {
      playResult.catch(() => {
        setIsPlaying(false);
      });
    }
  };

  const handleSelectStep = (stepIndex: number) => {
    const step = messages.steps[stepIndex];
    if (!step) return;
    setActiveStepIndex(stepIndex);
    const video = videoRef.current;
    if (video) {
      video.currentTime = step.startSec;
      const duration =
        Number.isFinite(video.duration) && video.duration > 0
          ? video.duration
          : TUTORIAL_DURATION_SECONDS;
      setProgressRatio(Math.min(1, Math.max(0, step.startSec / duration)));
    }
  };

  const handleTimeUpdate = () => {
    const video = videoRef.current;
    if (!video) return;
    const current = video.currentTime;
    setActiveStepIndex(resolveStepIndex(current));
    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : TUTORIAL_DURATION_SECONDS;
    setProgressRatio(Math.min(1, Math.max(0, current / duration)));
  };

  if (!overlay.isPresent) {
    return null;
  }

  return (
    <ModalPortal>
      <div
        ref={overlay.overlayRef}
        data-overlay-motion={overlay.motion}
        onKeyDown={overlay.trapTab}
        aria-hidden={!opened || undefined}
        className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 backdrop-blur-[2px] pt-[calc(env(safe-area-inset-top,0px)+1rem)] touch-none sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div
          ref={swipe.sheetRef}
          style={swipe.style}
          data-sheet-dragging={swipe.isDragging ? "true" : undefined}
          role="dialog"
          aria-modal={opened || undefined}
          data-modal-motion="sheet"
          aria-label={messages.headerTitle}
          onClick={(event) => event.stopPropagation()}
          className="flex w-full max-w-md max-h-[calc(100dvh-env(safe-area-inset-top,0px)-1.5rem)] sm:max-h-[90dvh] flex-col overflow-hidden rounded-t-[28px] sm:rounded-[28px] bg-canvas dark:bg-surface-sheet text-ink-primary shadow-layer-overlay"
        >
          <div
            data-sheet-handle="true"
            className="shrink-0 pt-2.5 pb-1 cursor-grab active:cursor-grabbing"
          >
            <div
              aria-hidden="true"
              className="mx-auto h-1 w-9 rounded-full bg-control"
            />
          </div>

          <div
            data-sheet-handle="true"
            className="grid shrink-0 min-h-[48px] grid-cols-[1fr_auto_1fr] items-center border-b border-subtle px-4 pb-2"
          >
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] justify-self-start px-1 text-ios-body font-normal text-brand-action"
            >
              {messages.cancelButton}
            </button>
            <h2 className="text-center text-ios-headline font-bold text-ink-primary">
              {messages.headerTitle}
            </h2>
            <button
              type="button"
              aria-label={messages.closeAriaLabel}
              onClick={onClose}
              className="interactive-surface tu-pill-neutral flex h-11 w-11 items-center justify-center justify-self-end rounded-full text-ink-secondary"
            >
              <X size={18} weight="bold" aria-hidden="true" />
            </button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-4 pt-3.5 pb-3 space-y-3.5">
            <p className="text-center text-ios-footnote leading-snug text-ink-secondary px-2">
              {messages.subtitle}
            </p>

            <div className="mx-auto w-full max-w-[244px]">
              <div className="relative overflow-hidden rounded-[24px] border border-subtle bg-surface-sunken shadow-layer-card">
                <video
                  ref={videoRef}
                  aria-label={messages.videoAriaLabel}
                  poster="/media/dutic-ical-poster.webp"
                  muted
                  loop
                  playsInline
                  preload="metadata"
                  onTimeUpdate={handleTimeUpdate}
                  onPlay={() => setIsPlaying(true)}
                  onPause={() => setIsPlaying(false)}
                  className="block w-full aspect-[720/1270] max-h-[42dvh] object-cover bg-surface-sunken"
                >
                  <source src="/media/dutic-ical-tutorial.webm" type="video/webm" />
                  <source src="/media/dutic-ical-tutorial.mp4" type="video/mp4" />
                </video>

                <div className="absolute right-2.5 bottom-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={
                      isPlaying ? messages.pauseAriaLabel : messages.playAriaLabel
                    }
                    onClick={handleTogglePlayback}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-subtle bg-surface-sheet/90 text-ink-primary backdrop-blur-md transition-transform active:scale-95"
                  >
                    {isPlaying ? (
                      <Pause size={18} weight="fill" aria-hidden="true" />
                    ) : (
                      <Play size={18} weight="fill" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label={messages.replayAriaLabel}
                    onClick={handleReplay}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-subtle bg-surface-sheet/90 text-ink-secondary backdrop-blur-md transition-transform active:scale-95"
                  >
                    <ArrowCounterClockwise
                      size={18}
                      weight="bold"
                      aria-hidden="true"
                    />
                  </button>
                </div>

                <div
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-1 bg-surface-inset/80"
                >
                  <div
                    className="h-full bg-brand-cta transition-[width] duration-200 ease-out"
                    style={{ width: `${Math.round(progressRatio * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="px-1 text-ios-caption-1 font-bold uppercase tracking-wider text-ink-secondary">
                {messages.stepsHeading}
              </p>
              <div className="overflow-hidden rounded-[20px] border border-subtle bg-surface-card divide-y divide-subtle">
                {messages.steps.map((step, idx) => {
                  const isActive = idx === activeStepIndex;
                  return (
                    <button
                      key={step.number}
                      type="button"
                      aria-label={`Paso ${step.number}: ${step.title}`}
                      aria-current={isActive ? "step" : undefined}
                      onClick={() => handleSelectStep(idx)}
                      className={`interactive-surface flex min-h-[52px] w-full items-start gap-3 px-3.5 py-2.5 text-left transition-colors ${
                        isActive ? "bg-surface-inset/60" : ""
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ios-caption-1 font-bold ${
                          isActive
                            ? "bg-brand-cta text-white"
                            : "bg-surface-inset text-ink-secondary"
                        }`}
                      >
                        {step.number}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className={`block text-ios-subhead font-semibold leading-snug ${
                            isActive ? "text-ink-primary" : "text-ink-secondary"
                          }`}
                        >
                          {step.title}
                        </span>
                        <span className="mt-0.5 block text-ios-caption-1 leading-snug text-ink-secondary">
                          {step.detail}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="shrink-0 space-y-2 border-t border-subtle bg-canvas dark:bg-surface-sheet px-4 pt-3 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
            <a
              href={DUTIC_PORTAL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="tu-pill-neutral inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[14px] px-4 text-ios-subhead font-semibold text-ink-primary"
            >
              <span>{messages.openPortalButton}</span>
              <ArrowSquareOut size={16} weight="regular" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={onProceedToSubscribe ?? onClose}
              className="interactive-cta min-h-[52px] w-full rounded-[14px] bg-brand-cta px-4 text-ios-headline font-bold text-white"
            >
              {onProceedToSubscribe ? messages.proceedButton : messages.doneButton}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
