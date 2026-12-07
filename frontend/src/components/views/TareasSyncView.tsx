"use client";

import React, { useState } from "react";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { ModalPortal } from "@/components/sheets/ModalPortal";
import { taskSyncMessages as messages } from "@/lib/messages/task-board-messages";

function ClassroomBoardIcon(): React.JSX.Element {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="12" rx="2.5" />
      <path d="M8 20h8M12 16v4" />
      <circle cx="12" cy="10" r="2" />
    </svg>
  );
}

function DuticCapIcon(): React.JSX.Element {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m2 9 10-5 10 5-10 5z" />
      <path d="M6 11.5V16c0 1.5 2.7 3 6 3s6-1.5 6-3v-4.5M22 9v6" />
    </svg>
  );
}

function ChevronRightIcon(): React.JSX.Element {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 5 7 7-7 7" />
    </svg>
  );
}

export interface TareasSyncViewProps {
  classroomConnected: boolean;
  moodleIcalConnected: boolean;
  hasExistingTasks?: boolean;
  onContinueToBoard?: () => void;
  onLinkClassroom: () => void;
  onSubscribeMoodleIcal: (url: string) => Promise<void>;
  onImportMoodleIcal?: (icsContent: string) => Promise<number>;
}

/**
 * First-time tasks synchronization screen aligned with Stitch screen
 * "CampusUNSA - Tareas (Conecta tus plataformas)" (94d259ffc1d14e25a870eabc509ce779).
 */
export function TareasSyncView({
  classroomConnected,
  moodleIcalConnected,
  hasExistingTasks = false,
  onContinueToBoard,
  onLinkClassroom,
  onSubscribeMoodleIcal,
  onImportMoodleIcal,
}: TareasSyncViewProps): React.JSX.Element {
  const [icalModalOpen, setIcalModalOpen] = useState<boolean>(false);
  const [tutorialModalOpen, setTutorialModalOpen] = useState<boolean>(false);
  const [icalUrl, setIcalUrl] = useState<string>("");
  const [icalSubmitting, setIcalSubmitting] = useState<boolean>(false);
  const [icalImporting, setIcalImporting] = useState<boolean>(false);
  const [icalError, setIcalError] = useState<string | null>(null);
  const icalFileRef = React.useRef<HTMLInputElement | null>(null);

  useModalOverlayLock(icalModalOpen || tutorialModalOpen);

  const syncedCount =
    (classroomConnected ? 1 : 0) + (moodleIcalConnected ? 1 : 0);

  const openIcalModal = () => {
    setIcalError(null);
    setIcalModalOpen(true);
  };

  const closeIcalModal = () => {
    if (icalSubmitting) return;
    setIcalError(null);
    setIcalModalOpen(false);
  };

  const handleIcalSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmedUrl = icalUrl.trim();
    if (!trimmedUrl) return;

    setIcalSubmitting(true);
    setIcalError(null);
    try {
      await onSubscribeMoodleIcal(trimmedUrl);
      setIcalUrl("");
      setIcalModalOpen(false);
    } catch (err: unknown) {
      setIcalError(
        err instanceof Error ? err.message : messages.icalErrorFallback
      );
    } finally {
      setIcalSubmitting(false);
    }
  };

  const handleImportIcalFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onImportMoodleIcal) return;
    setIcalImporting(true);
    setIcalError(null);
    try {
      const text = await file.text();
      await onImportMoodleIcal(text);
      setIcalModalOpen(false);
    } catch (err: unknown) {
      setIcalError(
        err instanceof Error ? err.message : messages.icalErrorFallback
      );
    } finally {
      setIcalImporting(false);
    }
  };

  return (
    <div className="w-full min-h-dvh bg-canvas text-ink-primary select-none safe-areas">
      <div className="w-full max-w-[430px] mx-auto px-4 pt-5 pb-dock-content flex flex-col">
        <header className="px-1 pb-4">
          <h1 className="text-ios-large-title font-extrabold tracking-tight text-ink-primary">
            {messages.headerTitle}
          </h1>
        </header>

        {/* Crimson Penguin Hero Card with safe text column preventing artwork overlap */}
        <section
          aria-label={messages.bannerTitle}
          className="relative overflow-hidden rounded-[28px] min-h-[208px] p-5 text-white auth-hero-bg flex items-center"
        >
          <div className="relative z-10 w-full">
            <span className="block text-ios-caption-2 font-extrabold tracking-[0.16em] uppercase text-white/85">
              CAMPUS UNSA
            </span>
            <h2 className="mt-2 pr-[clamp(108px,32vw,132px)] text-ios-title-2 font-extrabold leading-[1.12] tracking-tight text-white">
              {messages.bannerTitle}
            </h2>
            <p className="mt-2.5 pr-[clamp(136px,40vw,158px)] text-ios-footnote leading-relaxed text-white/90">
              {messages.bannerDescription}
            </p>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/onboarding/penguin-hero.png"
            alt={messages.bannerMascotAlt}
            className="absolute right-0 bottom-0 h-[clamp(146px,41vw,168px)] w-auto max-w-none pointer-events-none select-none"
          />
        </section>

        {/* Platforms List Section */}
        <section
          aria-label={messages.connectionStatusLabel}
          className="mt-7 flex flex-col gap-2.5"
        >
          <div className="flex justify-between items-baseline px-1">
            <h3 className="text-ios-headline font-bold text-ink-primary">
              {messages.connectionStatusLabel}
            </h3>
            <span className="text-ios-footnote text-ink-secondary font-normal">
              {messages.connectionProgress(syncedCount)}
            </span>
          </div>

          <ul className="bg-surface-card rounded-[20px] border border-subtle divide-y divide-subtle overflow-hidden">
            {/* Item 1: Google Classroom */}
            <li className="p-4 flex flex-col">
              <div className="flex items-center gap-3">
                <span className="flex-none w-11 h-11 rounded-xl bg-auth-step-bg text-auth-accent flex items-center justify-center">
                  <ClassroomBoardIcon />
                </span>
                <div className="flex-1 min-w-0">
                  <h4 className="text-ios-callout font-bold leading-tight text-ink-primary">
                    {messages.classroomTitle}
                  </h4>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full inline-block ${
                        classroomConnected ? "bg-status-success" : "bg-ink-muted"
                      }`}
                    />
                    <span
                      className={`text-ios-footnote font-normal ${
                        classroomConnected ? "text-status-success" : "text-ink-secondary"
                      }`}
                    >
                      {classroomConnected
                        ? messages.statusConnected
                        : messages.statusDisconnected}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onLinkClassroom}
                  disabled={classroomConnected}
                  className="shrink-0 min-h-[44px] px-4 rounded-xl bg-auth-primary text-white text-ios-subhead font-bold transition-all duration-150 active:opacity-80 active:scale-[0.98] disabled:bg-surface-elevated disabled:text-ink-secondary cursor-pointer disabled:cursor-default"
                >
                  {classroomConnected
                    ? messages.classroomConnectedButton
                    : messages.classroomConnectButton}
                </button>
              </div>

              <p className="text-ink-secondary text-ios-footnote mt-3 pl-[56px] leading-relaxed">
                {messages.classroomDescription}
              </p>
            </li>

            {/* Item 2: DUTIC (Aula Virtual) */}
            <li className="p-4 flex flex-col">
              <div className="flex items-center gap-3">
                <span className="flex-none w-11 h-11 rounded-xl bg-auth-step-bg text-auth-accent flex items-center justify-center">
                  <DuticCapIcon />
                </span>
                <div className="flex-1 min-w-0">
                  <h4 className="text-ios-callout font-bold leading-tight text-ink-primary">
                    {messages.duticTitle}
                  </h4>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full inline-block ${
                        moodleIcalConnected ? "bg-status-success" : "bg-ink-muted"
                      }`}
                    />
                    <span
                      className={`text-ios-footnote font-normal ${
                        moodleIcalConnected ? "text-status-success" : "text-ink-secondary"
                      }`}
                    >
                      {moodleIcalConnected
                        ? messages.statusConnected
                        : messages.statusDisconnected}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={openIcalModal}
                  className="shrink-0 min-h-[44px] px-4 rounded-xl bg-auth-primary text-white text-ios-subhead font-bold transition-all duration-150 active:opacity-80 active:scale-[0.98] cursor-pointer"
                >
                  {moodleIcalConnected
                    ? messages.duticConnectedButton
                    : messages.duticConnectButton}
                </button>
              </div>

              <div className="pl-[56px] mt-3 flex flex-col items-start">
                <p className="text-ink-secondary text-ios-footnote leading-relaxed">
                  {messages.duticDescription}
                </p>
                <button
                  type="button"
                  aria-label={messages.duticHelpAriaLabel}
                  onClick={() => setTutorialModalOpen(true)}
                  className="mt-0.5 min-h-[44px] inline-flex items-center gap-0.5 text-left text-auth-accent text-ios-footnote font-semibold hover:underline cursor-pointer"
                >
                  <span>{messages.duticHelpLink}</span>
                  <ChevronRightIcon />
                </button>
              </div>
            </li>
          </ul>

          {(syncedCount >= 1 || hasExistingTasks) && onContinueToBoard && (
            <button
              type="button"
              onClick={onContinueToBoard}
              className="w-full min-h-[48px] mt-2 px-4 py-2.5 rounded-xl bg-auth-primary text-white text-ios-subhead font-bold transition-opacity active:opacity-85 cursor-pointer"
            >
              Continuar al tablero
            </button>
          )}
        </section>
      </div>

      {/* DUTIC Moodle iCal Subscription Modal */}
      {icalModalOpen && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={closeIcalModal}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dutic-ical-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-sheet border border-subtle p-5 text-ink-primary shadow-layer-overlay space-y-4"
          >
            <div>
              <h2 id="dutic-ical-modal-title" className="text-ios-headline font-bold text-ink-primary">
                {messages.icalModalTitle}
              </h2>
              <p className="text-ios-caption-1 text-ink-secondary mt-1 leading-relaxed">
                {messages.icalModalDescription}
              </p>
            </div>

            {icalError && (
              <div
                role="alert"
                className="rounded-xl bg-surface-urgent border border-urgent-edge px-3 py-2 text-ios-caption-1 text-status-urgent"
              >
                {icalError}
              </div>
            )}

            <form onSubmit={handleIcalSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="dutic-ical-url-input"
                  className="block text-ios-caption-1 font-medium text-ink-secondary"
                >
                  {messages.icalInputLabel}
                </label>
                <input
                  id="dutic-ical-url-input"
                  type="url"
                  required
                  value={icalUrl}
                  onChange={(e) => setIcalUrl(e.target.value)}
                  placeholder={messages.icalInputPlaceholder}
                  className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-surface-elevated border border-control text-ios-subhead text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-brand-action"
                />
              </div>

              <div className="flex items-center justify-end space-x-2">
                <button
                  type="button"
                  onClick={closeIcalModal}
                  disabled={icalSubmitting}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-elevated hover:bg-surface-inset text-ios-caption-1 font-semibold text-ink-primary border border-subtle cursor-pointer"
                >
                  {messages.icalCancelButton}
                </button>
                <button
                  type="submit"
                  disabled={icalSubmitting || icalImporting || !icalUrl.trim()}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-cta interactive-cta disabled:opacity-50 text-ios-caption-1 font-semibold text-white cursor-pointer"
                >
                  {icalSubmitting
                    ? messages.icalSubmittingButton
                    : messages.icalSubmitButton}
                </button>
              </div>
            </form>

            {onImportMoodleIcal && (
              <div className="border-t border-subtle pt-3 space-y-2">
                <p className="text-center text-ios-caption-1 text-ink-secondary">
                  {messages.icalImportFallbackDivider}
                </p>
                <input
                  ref={icalFileRef}
                  type="file"
                  accept=".ics,text/calendar"
                  aria-label={messages.icalImportInputAria}
                  onChange={(e) => void handleImportIcalFile(e)}
                  className="sr-only"
                />
                <button
                  type="button"
                  disabled={icalSubmitting || icalImporting}
                  onClick={() => icalFileRef.current?.click()}
                  className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-surface-elevated border border-subtle text-ios-caption-1 font-semibold text-ink-primary disabled:opacity-50 cursor-pointer"
                >
                  {icalImporting
                    ? messages.icalImportingButton
                    : messages.icalImportButton}
                </button>
              </div>
            )}
          </div>
        </div>
        </ModalPortal>
      )}

      {/* Temporary Tutorial Modal */}
      {tutorialModalOpen && (
        <ModalPortal>
        <div
          className="fixed inset-0 z-50 bg-black/50 dark:bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={() => setTutorialModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dutic-tutorial-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl bg-surface-sheet border border-subtle p-5 text-ink-primary shadow-layer-overlay space-y-4"
          >
            <div>
              <h2
                id="dutic-tutorial-modal-title"
                className="text-ios-headline font-bold text-ink-primary"
              >
                {messages.tutorialModalTitle}
              </h2>
              <p className="text-ios-subhead text-ink-secondary mt-2 leading-relaxed">
                {messages.tutorialModalPlaceholder}
              </p>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setTutorialModalOpen(false)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-cta interactive-cta text-ios-caption-1 font-semibold text-white cursor-pointer"
              >
                {messages.tutorialCloseButton}
              </button>
            </div>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}
