"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { AcademicCourse } from "@/hooks/useAcademicBoard";
import {
  getMotionScale,
  getSteppedIndex,
  getTransitionDirection,
} from "@/lib/motion-helpers";
import {
  buildWeeklySchedule,
  formatBlockLocation,
  getLimaClock,
} from "@/lib/schedule-calculator";
import { formatAcademicTitle } from "@/lib/text-format";
import {
  horarioMessages as messages,
  taskBoardMessages,
} from "@/lib/messages/task-board-messages";

const WEEKDAY_GRID_CLASSES: Record<number, string> = {
  5: "grid-cols-5",
  6: "grid-cols-6",
  7: "grid-cols-7",
};

const EASE_IOS = "cubic-bezier(0.32, 0.72, 0, 1)";
const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";

export interface WeeklyScheduleCardProps {
  linkedCourses: AcademicCourse[];
  currentTime: Date;
}

/**
 * Interactive weekly strip with sliding selection pill, directional WAAPI agenda transitions,
 * and ArrowLeft/ArrowRight keyboard navigation.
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

  const [displayedDay, setDisplayedDay] = useState<number>(selectedDay);
  const effectiveDisplayedDay = visibleDays.includes(displayedDay)
    ? displayedDay
    : selectedDay;

  const selectedIndex = Math.max(0, visibleDays.indexOf(selectedDay));
  const previousIndexRef = useRef<number>(selectedIndex);
  const transitionIdRef = useRef<number>(0);

  const listContainerRef = useRef<HTMLDivElement>(null);
  const listInnerRef = useRef<HTMLDivElement>(null);
  const dayHeadingRef = useRef<HTMLSpanElement>(null);
  const tabRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    const prevIndex = previousIndexRef.current;
    previousIndexRef.current = selectedIndex;

    if (prevIndex === selectedIndex && effectiveDisplayedDay === selectedDay) {
      return;
    }

    const transitionId = ++transitionIdRef.current;
    const container = listContainerRef.current;
    const inner = listInnerRef.current;
    const heading = dayHeadingRef.current;

    const cancelAll = () => {
      container?.getAnimations?.().forEach((anim) => anim.cancel());
      inner?.getAnimations?.().forEach((anim) => anim.cancel());
      heading?.getAnimations?.().forEach((anim) => anim.cancel());
    };
    cancelAll();

    const scale = getMotionScale();
    const dir = getTransitionDirection(prevIndex, selectedIndex) || 1;

    if (
      scale === 0 ||
      !container ||
      !inner ||
      typeof inner.animate !== "function" ||
      typeof container.animate !== "function"
    ) {
      setDisplayedDay(selectedDay);
      return;
    }

    const oldHeight = container.offsetHeight;
    const exitAnim = inner.animate(
      [
        { opacity: 1, transform: "translateX(0)" },
        { opacity: 0, transform: `translateX(${-dir * 12}px)` },
      ],
      {
        duration: 100 * scale,
        easing: EASE_IN,
        fill: "forwards",
      }
    );

    exitAnim.onfinish = () => {
      if (transitionId !== transitionIdRef.current) return;
      inner.getAnimations?.().forEach((anim) => anim.cancel());
      setDisplayedDay(selectedDay);

      requestAnimationFrame(() => {
        if (transitionId !== transitionIdRef.current) return;
        const nextContainer = listContainerRef.current;
        const nextInner = listInnerRef.current;
        const nextHeading = dayHeadingRef.current;
        if (!nextContainer || !nextInner) return;

        nextContainer.style.height = "auto";
        const newHeight = nextContainer.offsetHeight;

        if (oldHeight > 0 && newHeight > 0 && oldHeight !== newHeight) {
          const heightAnim = nextContainer.animate(
            [{ height: `${oldHeight}px` }, { height: `${newHeight}px` }],
            { duration: 220 * scale, easing: EASE_IOS }
          );
          heightAnim.onfinish = () => {
            nextContainer.style.height = "";
          };
          heightAnim.oncancel = () => {
            nextContainer.style.height = "";
          };
        }

        nextInner.animate(
          [
            { opacity: 0, transform: `translateX(${dir * 12}px)` },
            { opacity: 1, transform: "translateX(0)" },
          ],
          { duration: 160 * scale, easing: EASE_IOS }
        );

        nextHeading?.animate?.([{ opacity: 0 }, { opacity: 1 }], {
          duration: 160 * scale,
          easing: "ease-out",
        });
      });
    };
  }, [selectedDay, selectedIndex, effectiveDisplayedDay]);

  const selectedSessions = sessionsByDay.get(effectiveDisplayedDay) ?? [];
  const gridColsClass = WEEKDAY_GRID_CLASSES[visibleDays.length] ?? "grid-cols-5";

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextIdx = getSteppedIndex(index, delta, visibleDays.length);
    const nextDay = visibleDays[nextIdx];
    setManualDay(nextDay);
    tabRefs.current[nextDay]?.focus();
  };

  return (
    <section aria-label={messages.weekSectionTitle} className="mb-6">
      <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
        <h2 className="text-ios-title-2 font-extrabold tracking-tight text-ink-primary">
          {messages.weekSectionTitle}
        </h2>
        <span ref={dayHeadingRef} className="text-ios-subhead text-ink-secondary">
          {messages.dayFullNames[effectiveDisplayedDay]}
        </span>
      </div>

      <div className="rounded-[20px] bg-surface-card border border-subtle overflow-hidden">
        <div
          role="tablist"
          aria-label={messages.weekSectionTitle}
          className={`day-strip ${gridColsClass}`}
          style={
            {
              "--day-count": visibleDays.length,
              "--i": selectedIndex,
            } as React.CSSProperties
          }
        >
          <span aria-hidden="true" className="day-pill" />
          {visibleDays.map((day, idx) => {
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
                ref={(el) => {
                  tabRefs.current[day] = el;
                }}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-label={messages.dayFullNames[day]}
                onClick={() => setManualDay(day)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`day-tab min-h-[60px] rounded-[14px] flex flex-col items-center justify-center gap-1.5 text-ios-subhead font-bold text-center cursor-pointer ${
                  isSelected
                    ? "text-white"
                    : isToday
                      ? "bg-brand-action/10 dark:bg-brand-action/15 text-brand-action"
                      : "text-ink-secondary interactive-surface"
                }`}
              >
                <span>{messages.dayInitials[day]}</span>
                <span className="flex items-center justify-center gap-1 h-1.5">
                  {dotColors.map((color, colorIdx) => (
                    <span
                      key={`${day}-${colorIdx}`}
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
          ref={listContainerRef}
          data-testid="weekly-agenda-list"
          aria-live="polite"
          className="border-t border-subtle overflow-hidden"
        >
          <div ref={listInnerRef} className="py-1.5">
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
                  session.block.group_code
                    ? `Grupo ${session.block.group_code}`
                    : null,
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
      </div>
    </section>
  );
}
