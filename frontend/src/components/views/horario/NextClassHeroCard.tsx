"use client";

import React from "react";
import { BookOpen, Flask } from "@phosphor-icons/react";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { ModalPortal } from "@/components/sheets/ModalPortal";
import type { NextClassSummary } from "@/lib/schedule-calculator";
import { horarioMessages as messages, taskBoardMessages } from "@/lib/messages/task-board-messages";

export interface NextClassHeroCardProps {
  nextClass: NextClassSummary | null;
  courseTitle: string | null;
  verAulaOpen: boolean;
  onOpenVerAula: () => void;
  onCloseVerAula: () => void;
}

/**
 * Prominent crimson hero card showing the active or upcoming class session and campus room sheet.
 */
export function NextClassHeroCard({
  nextClass,
  courseTitle,
  verAulaOpen,
  onOpenVerAula,
  onCloseVerAula,
}: NextClassHeroCardProps): React.JSX.Element {
  useModalOverlayLock(verAulaOpen);

  return (
    <>
      <section
        data-purpose="next-class-card"
        aria-label={messages.nextLabel}
        className="horario-hero-bg rounded-[26px] p-[18px] mb-6 text-white"
      >
        {nextClass ? (
          <>
            <p className="text-ios-caption-1 font-bold tracking-wider uppercase text-white/85">
              {nextClass.subLabel}
            </p>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="horario-hero-clock text-white">
                {nextClass.block.start_time}
              </span>
              <span className="text-ios-title-3 font-semibold text-white/75 tabular-nums">
                – {nextClass.block.end_time}
              </span>
            </div>
            <h2 className="mt-2.5 text-ios-title-3 font-bold text-white leading-snug tracking-tight line-clamp-2">
              {courseTitle}
            </h2>
            <div className="mt-3.5 flex items-end justify-between gap-2.5">
              <div className="flex flex-wrap gap-1.5 min-w-0">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/20 px-2.5 py-1 text-ios-footnote font-semibold text-white">
                  {nextClass.block.component_type === "LABORATORIO" ? (
                    <Flask size={14} aria-hidden="true" className="shrink-0" />
                  ) : (
                    <BookOpen size={14} aria-hidden="true" className="shrink-0" />
                  )}
                  <span className="truncate">
                    {nextClass.block.component_type === "LABORATORIO"
                      ? taskBoardMessages.components.lab
                      : taskBoardMessages.components.theory}
                  </span>
                </span>
                {nextClass.block.room && (
                  <span className="inline-flex items-center rounded-full bg-white/20 px-2.5 py-1 text-ios-footnote font-semibold text-white max-w-full truncate">
                    {nextClass.block.room}
                  </span>
                )}
                {nextClass.block.pavilion && (
                  <span className="inline-flex items-center rounded-full bg-white/20 px-2.5 py-1 text-ios-footnote font-semibold text-white max-w-full truncate">
                    {nextClass.block.pavilion}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={onOpenVerAula}
                className="min-h-[44px] bg-white hover:bg-white/90 active:bg-white/80 text-brand-cta text-ios-subhead font-bold rounded-[14px] px-4 shrink-0 transition-colors cursor-pointer"
              >
                {messages.verAulaButton}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="text-ios-caption-1 font-bold tracking-wider uppercase text-white/85">
              {messages.nextLabel}
            </p>
            <h2 className="mt-1.5 text-ios-title-3 font-bold text-white leading-tight">
              {messages.emptySchedules}
            </h2>
            <p className="mt-1 text-ios-subhead text-white/80">
              {messages.emptySchedulesHint}
            </p>
          </>
        )}
      </section>

      {verAulaOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-50 bg-black/50 dark:bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
            onClick={onCloseVerAula}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ver-aula-placeholder-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-2xl bg-surface-sheet border border-subtle p-5 text-ink-primary shadow-layer-overlay space-y-4"
            >
              <div>
                <h2
                  id="ver-aula-placeholder-title"
                  className="text-ios-headline font-bold text-ink-primary"
                >
                  {messages.verAulaTitle}
                </h2>
                <p className="text-ios-subhead text-ink-secondary mt-2 leading-relaxed">
                  {messages.verAulaPlaceholder}
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onCloseVerAula}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-brand-cta interactive-cta text-ios-caption-1 font-semibold text-white cursor-pointer"
                >
                  {messages.verAulaCloseButton}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </>
  );
}
