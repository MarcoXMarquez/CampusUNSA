"use client";

import React, { useState } from "react";
import { BookOpen, CaretRight, Flask, PencilSimple, Plus } from "@phosphor-icons/react";
import type { AcademicCourse } from "@/hooks/useAcademicBoard";
import { formatBlockLocation, getCourseColor } from "@/lib/schedule-calculator";
import { formatAcademicTitle } from "@/lib/text-format";
import { horarioMessages as messages, taskBoardMessages } from "@/lib/messages/task-board-messages";

const VISIBLE_PENDING_LIMIT = 3;

export interface CourseListSectionProps {
  linkedCourses: AcademicCourse[];
  pendingCourses: AcademicCourse[];
  onOpenNewTask: (course?: AcademicCourse) => void;
  onEditSchedule: (course: AcademicCourse) => void;
  onOpenPendingLinker: (course: AcademicCourse) => void;
}

/**
 * Grouped enrolled course cards with day-badged session rows and collapsible pending catalog-link list.
 */
export function CourseListSection({
  linkedCourses,
  pendingCourses,
  onOpenNewTask,
  onEditSchedule,
  onOpenPendingLinker,
}: CourseListSectionProps): React.JSX.Element {
  const [showAllPending, setShowAllPending] = useState<boolean>(false);

  if (linkedCourses.length === 0 && pendingCourses.length === 0) {
    return (
      <p className="py-12 text-center text-ios-callout text-ink-secondary">
        {messages.emptyCourses}
      </p>
    );
  }

  const visiblePendingCourses = showAllPending
    ? pendingCourses
    : pendingCourses.slice(0, VISIBLE_PENDING_LIMIT);
  const hiddenPendingCount = Math.max(0, pendingCourses.length - VISIBLE_PENDING_LIMIT);

  return (
    <>
      {linkedCourses.length > 0 && (
        <section
          aria-label={messages.sectionTitle}
          data-purpose="enrolled-courses-list"
          className="space-y-4"
        >
          <div className="flex items-baseline justify-between gap-2 px-1">
            <h2 className="text-ios-title-2 font-extrabold tracking-tight text-ink-primary">
              {messages.sectionTitle}
            </h2>
            <span className="text-ios-subhead text-ink-secondary">
              {messages.courseCountLabel(linkedCourses.length)}
            </span>
          </div>

          {linkedCourses.map((course) => {
            const color = getCourseColor(course.course_code ?? course.id);
            const displayCourseName =
              formatAcademicTitle(course.name) || course.name;
            const blocks = course.schedule_blocks ?? [];

            return (
              <article key={course.id} className="space-y-2">
                <div className="flex items-center gap-2.5 px-1">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-[3px] inline-block shrink-0"
                    style={{ backgroundColor: color }}
                  />
                  <h3 className="flex-1 min-w-0 text-ios-callout font-bold text-ink-primary tracking-tight leading-snug line-clamp-2">
                    {displayCourseName}
                  </h3>
                  <button
                    type="button"
                    onClick={() => onOpenNewTask(course)}
                    aria-label={messages.addTaskAria(displayCourseName)}
                    className="min-h-[44px] px-3 rounded-xl inline-flex items-center gap-1 text-ios-footnote font-bold text-brand-action bg-brand-action/10 dark:bg-brand-action/15 interactive-surface shrink-0 cursor-pointer"
                  >
                    <Plus size={15} weight="bold" aria-hidden="true" />
                    <span>{messages.addTaskButton}</span>
                  </button>
                </div>

                {blocks.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => onEditSchedule(course)}
                    aria-label={messages.editScheduleAria(displayCourseName)}
                    className="w-full text-left rounded-[20px] bg-surface-card border border-subtle overflow-hidden interactive-surface cursor-pointer"
                  >
                    <div className="divide-y divide-subtle">
                      {blocks.map((block) => {
                        const location = formatBlockLocation(block);
                        const compName =
                          block.component_type === "LABORATORIO"
                            ? taskBoardMessages.components.lab
                            : taskBoardMessages.components.theory;
                        const subtitle = `${block.start_time}–${block.end_time}${location ? ` · ${location}` : ""}`;
                        const dayBadge = messages.dayBadges[block.day_of_week] ?? "LUN";

                        return (
                          <div
                            key={block.id}
                            className="flex items-center gap-3 px-4 py-3 min-w-0"
                          >
                            <div className="w-9 h-9 rounded-[10px] bg-surface-inset/70 flex items-center justify-center shrink-0 text-ink-secondary">
                              {block.component_type === "LABORATORIO" ? (
                                <Flask size={18} aria-hidden="true" />
                              ) : (
                                <BookOpen size={18} aria-hidden="true" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-ios-subhead font-semibold text-ink-primary truncate">
                                {compName}
                                {block.group_code ? ` · Grupo ${block.group_code}` : ""}
                              </p>
                              <p className="text-ios-footnote text-ink-secondary truncate tabular-nums">
                                {subtitle}
                              </p>
                            </div>
                            <span className="px-2 py-1 rounded-lg text-ios-caption-1 font-extrabold tracking-wide text-brand-action bg-brand-action/10 dark:bg-brand-action/15 shrink-0">
                              {dayBadge}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between min-h-[44px] px-4 border-t border-subtle text-ios-footnote font-semibold text-brand-action">
                      <span>{messages.editScheduleAction}</span>
                      <PencilSimple size={16} aria-hidden="true" className="shrink-0" />
                    </div>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onEditSchedule(course)}
                    aria-label={messages.editScheduleAria(displayCourseName)}
                    className="w-full text-left rounded-[20px] bg-surface-card border border-dashed border-control overflow-hidden interactive-surface cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-3 min-h-[56px] px-4 text-ios-footnote font-medium text-ink-secondary">
                      <span>{messages.courseNoSessionsHint}</span>
                      <PencilSimple size={16} aria-hidden="true" className="shrink-0" />
                    </div>
                  </button>
                )}
              </article>
            );
          })}
        </section>
      )}

      {pendingCourses.length > 0 && (
        <section
          aria-label={messages.pendingSectionTitle}
          className="mt-7"
        >
          <div className="flex items-baseline justify-between gap-2 px-1 mb-1">
            <h2 className="text-ios-title-2 font-extrabold tracking-tight text-ink-primary">
              {messages.pendingSectionTitle}
            </h2>
            <span className="text-ios-subhead text-ink-secondary tabular-nums">
              {pendingCourses.length}
            </span>
          </div>
          <p className="px-1 mb-2.5 text-ios-footnote text-ink-secondary leading-snug">
            {messages.pendingSectionDescription}
          </p>
          <div className="rounded-[20px] bg-surface-card border border-subtle overflow-hidden">
            <div className="divide-y divide-subtle">
              {visiblePendingCourses.map((pending) => (
                <div
                  key={pending.id}
                  className="flex items-center gap-3 min-h-[60px] px-4 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-ios-callout font-bold text-ink-primary truncate">
                      {pending.name}
                    </p>
                    <p className="text-ios-caption-1 font-semibold text-ink-secondary">
                      {pending.origin === "moodle" ? "Moodle" : "Classroom"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenPendingLinker(pending)}
                    aria-label={messages.linkCourseAria(pending.name)}
                    className="min-h-[44px] inline-flex items-center gap-0.5 pl-2.5 pr-1 rounded-xl text-ios-subhead font-bold text-brand-action interactive-surface shrink-0 cursor-pointer"
                  >
                    <span>{messages.linkCourseButton}</span>
                    <CaretRight size={16} weight="bold" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
            {hiddenPendingCount > 0 && (
              <button
                type="button"
                onClick={() => setShowAllPending((prev) => !prev)}
                className="w-full min-h-[48px] flex items-center justify-center border-t border-subtle text-ios-subhead font-semibold text-brand-action interactive-surface cursor-pointer"
              >
                {showAllPending
                  ? messages.pendingShowLess
                  : messages.pendingShowMore(hiddenPendingCount)}
              </button>
            )}
          </div>
        </section>
      )}
    </>
  );
}
