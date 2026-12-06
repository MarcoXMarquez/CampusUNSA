"use client";

import React, { useMemo, useState } from "react";
import type { AcademicCourse } from "@/hooks/useAcademicBoard";
import {
  buildWeeklySchedule,
  formatBlockLocation,
  getLimaClock,
} from "@/lib/schedule-calculator";
import { formatAcademicTitle } from "@/lib/text-format";
import { horarioMessages as messages, taskBoardMessages } from "@/lib/messages/task-board-messages";

const WEEKDAY_GRID_CLASSES: Record<number, string> = {
  5: "grid-cols-5",
  6: "grid-cols-6",
  7: "grid-cols-7",
};

export interface WeeklyScheduleCardProps {
  linkedCourses: AcademicCourse[];
  currentTime: Date;
}

/**
 * Interactive weekly strip (Mon-Fri, expanding Sat/Sun only when scheduled) with a read-only daily agenda list.
 */
export function WeeklyScheduleCard({
  linkedCourses,
  currentTime,
}: WeeklyScheduleCardProps): React.JSX.Element {
  const [manualDay, setManualDay] = useState<number | null>(null);

  const weeklyDays = useMemo(
    () => buildWeeklySchedule(linkedCourses),
    [linkedCourses]
  );

  const sessionsByDay = useMemo(() => {
    const map = new Map<number, (typeof weeklyDays)[number]["sessions"]>();
    for (const entry of weeklyDays) {
      map.set(entry.dayOfWeek, entry.sessions);
    }
    return map;
  }, [weeklyDays]);

  const visibleDays = useMemo(() => {
    const days = [1, 2, 3, 4, 5];
    if ((sessionsByDay.get(6)?.length ?? 0) > 0) {
      days.push(6);
    }
    if ((sessionsByDay.get(7)?.length ?? 0) > 0) {
      days.push(7);
    }
    return days;
  }, [sessionsByDay]);

  const todayDayOfWeek = useMemo(
    () => getLimaClock(currentTime).dayOfWeek,
    [currentTime]
  );

  const defaultDay = visibleDays.includes(todayDayOfWeek)
    ? todayDayOfWeek
    : visibleDays[0];
  const selectedDay =
    manualDay !== null && visibleDays.includes(manualDay)
      ? manualDay
      : defaultDay;

  const selectedSessions = sessionsByDay.get(selectedDay) ?? [];
  const gridColsClass = WEEKDAY_GRID_CLASSES[visibleDays.length] ?? "grid-cols-5";

  return (
    <section aria-label={messages.weekSectionTitle} className="mb-6">
      <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
        <h2 className="text-ios-title-2 font-extrabold tracking-tight text-ink-primary">
          {messages.weekSectionTitle}
        </h2>
        <span className="text-ios-subhead text-ink-secondary">
          {messages.dayFullNames[selectedDay]}
        </span>
      </div>

      <div className="rounded-[20px] bg-surface-card border border-subtle overflow-hidden">
        <div
          role="tablist"
          aria-label={messages.weekSectionTitle}
          className={`grid ${gridColsClass} gap-1 p-2.5`}
        >
          {visibleDays.map((day) => {
            const isSelected = day === selectedDay;
            const isToday = day === todayDayOfWeek;
            const daySessions = sessionsByDay.get(day) ?? [];
            const seenCourses = new Set<string>();
            const dotColors: string[] = [];
            for (const session of daySessions) {
              if (!seenCourses.has(session.course.id)) {
                seenCourses.add(session.course.id);
                dotColors.push(session.color);
              }
            }

            return (
              <button
                key={day}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={messages.dayFullNames[day]}
                onClick={() => setManualDay(day)}
                className={`min-h-[60px] rounded-[14px] flex flex-col items-center justify-center gap-1.5 text-ios-subhead font-bold text-center transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-brand-cta text-white"
                    : isToday
                      ? "bg-brand-action/10 dark:bg-brand-action/15 text-brand-action"
                      : "text-ink-secondary interactive-surface"
                }`}
              >
                <span>{messages.dayInitials[day]}</span>
                <span className="flex items-center justify-center gap-1 h-1.5">
                  {dotColors.map((color, idx) => (
                    <span
                      key={`${day}-${idx}`}
                      aria-hidden="true"
                      className={`w-1.5 h-1.5 rounded-full block ${
                        isSelected ? "ring-1 ring-white/90" : ""
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        <div
          data-testid="weekly-agenda-list"
          aria-live="polite"
          className="border-t border-subtle py-1.5"
        >
          {selectedSessions.length > 0 ? (
            selectedSessions.map((session) => {
              const displayCourseName =
                formatAcademicTitle(session.course.name) || session.course.name;
              const componentLabel =
                session.block.component_type === "LABORATORIO"
                  ? taskBoardMessages.components.lab
                  : taskBoardMessages.components.theory;
              const location = formatBlockLocation(session.block);
              const details = [
                componentLabel,
                session.block.group_code ? `Grupo ${session.block.group_code}` : null,
                location,
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <div
                  key={`${session.course.id}-${session.block.id}`}
                  className="flex items-stretch gap-3 px-4 py-2.5"
                >
                  <div className="w-12 shrink-0 tabular-nums">
                    <p className="text-ios-subhead font-bold text-ink-primary leading-tight">
                      {session.block.start_time}
                    </p>
                    <p className="text-ios-footnote font-medium text-ink-secondary leading-tight mt-0.5">
                      {session.block.end_time}
                    </p>
                  </div>
                  <span
                    aria-hidden="true"
                    className="w-1 rounded-full shrink-0"
                    style={{ backgroundColor: session.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-ios-callout font-bold text-ink-primary leading-snug line-clamp-2">
                      {displayCourseName}
                    </p>
                    <p className="text-ios-footnote text-ink-secondary truncate mt-0.5">
                      {details}
                    </p>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="px-4 py-4 text-ios-subhead text-ink-secondary">
              {messages.weekNoClassesDay}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
