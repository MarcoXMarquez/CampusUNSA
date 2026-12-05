"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import { CaretRight } from "@phosphor-icons/react";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { useOverlayMotion } from "@/hooks/useOverlayMotion";
import { useSheetSwipeDismiss } from "@/hooks/useSheetSwipeDismiss";
import type { AcademicCourse } from "@/hooks/useAcademicBoard";
import type { CreateManualAssignmentPayload } from "@/lib/api-client";
import { newTaskMessages } from "@/lib/messages/task-board-messages";
import {
  formatCourseDisplayName,
  formatLimaDueDisplay,
  getCourseColor,
  getLimaQuickDueDate,
  resolveNextCourseSessionIso,
} from "@/lib/schedule-calculator";
import { CoursePickerSheet } from "./CoursePickerSheet";
import { DueDatePickerSheet } from "./DueDatePickerSheet";
import { ModalPortal } from "./ModalPortal";

interface NewTaskSheetProps {
  opened: boolean;
  courses: AcademicCourse[];
  initialCourse?: AcademicCourse | null;
  allSourcesSynced: boolean;
  isOnline: boolean;
  submitting?: boolean;
  onClose: () => void;
  onSubmit: (payload: CreateManualAssignmentPayload) => Promise<unknown>;
}

type ComponentChoice = "TEORIA" | "LABORATORIO";

export function NewTaskSheet({
  opened,
  courses,
  initialCourse = null,
  allSourcesSynced,
  isOnline,
  submitting = false,
  onClose,
  onSubmit,
}: NewTaskSheetProps): React.ReactElement | null {
  const titleId = useId();
  const titleInputId = useId();
  const [title, setTitle] = useState("");
  const [selectedCourseCode, setSelectedCourseCode] = useState<string>("");
  const [componentType, setComponentType] = useState<ComponentChoice>("TEORIA");
  const [dueDateIso, setDueDateIso] = useState<string | null>(() =>
    getLimaQuickDueDate("today")
  );
  const [isHighPriority, setIsHighPriority] = useState(false);
  const [notes, setNotes] = useState("");
  const [localSubmitting, setLocalSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [coursePickerOpened, setCoursePickerOpened] = useState(false);
  const [dueDatePickerOpened, setDueDatePickerOpened] = useState(false);

  useModalOverlayLock(opened);
  const pickerOpen = coursePickerOpened || dueDatePickerOpened;
  const overlay = useOverlayMotion(opened, { blocked: pickerOpen, focus: true });
  const swipe = useSheetSwipeDismiss({
    open: opened,
    disabled: submitting || localSubmitting || pickerOpen,
    onClose,
  });

  useEffect(() => {
    if (!opened) {
      setCoursePickerOpened(false);
      setDueDatePickerOpened(false);
      return;
    }
    setTitle("");
    setSelectedCourseCode(initialCourse?.course_code ?? "");
    setComponentType("TEORIA");
    setDueDateIso(getLimaQuickDueDate("today"));
    setIsHighPriority(false);
    setNotes("");
    setSubmitError(null);
    setCoursePickerOpened(false);
    setDueDatePickerOpened(false);
  }, [opened, initialCourse]);

  useEffect(() => {
    if (!opened) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !submitting &&
        !localSubmitting &&
        !coursePickerOpened &&
        !dueDatePickerOpened
      ) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [opened, submitting, localSubmitting, coursePickerOpened, dueDatePickerOpened, onClose]);

  const selectedCourse = useMemo(
    () =>
      selectedCourseCode
        ? courses.find((course) => course.course_code === selectedCourseCode) ?? null
        : null,
    [courses, selectedCourseCode]
  );

  const selectedCourseLabel = useMemo(
    () => (selectedCourse ? formatCourseDisplayName(selectedCourse) : newTaskMessages.noCourseLabel),
    [selectedCourse]
  );

  const todayQuickIso = useMemo(
    () => (opened ? getLimaQuickDueDate("today") : ""),
    [opened]
  );
  const tomorrowQuickIso = useMemo(
    () => (opened ? getLimaQuickDueDate("tomorrow") : ""),
    [opened]
  );
  const nextClassIso = useMemo(
    () => (opened ? resolveNextCourseSessionIso(selectedCourse, componentType) : null),
    [opened, selectedCourse, componentType]
  );

  if (!overlay.isPresent) {
    return null;
  }

  const isBusy = submitting || localSubmitting;
  const hasNoCourses = courses.length === 0;
  const canSubmit = Boolean(title.trim()) && isOnline && !isBusy;
  const dotColor = getCourseColor(selectedCourseCode || "personal");
  const dueDateDisplay = formatLimaDueDisplay(dueDateIso, newTaskMessages.noDueDateLabel);

  const handleFormSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) {
      return;
    }

    const trimmedNotes = notes.trim();
    const payload: CreateManualAssignmentPayload = {
      title: title.trim(),
      course_code: selectedCourseCode || null,
      component_type: componentType,
      due_date: dueDateIso,
      priority: isHighPriority ? "ALTA" : null,
      notes: trimmedNotes ? trimmedNotes : null,
    };

    setLocalSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit(payload);
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof Error && error.message.trim()
          ? error.message
          : newTaskMessages.submitErrorFallback
      );
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <>
      <ModalPortal>
        <div
          ref={overlay.overlayRef}
          data-overlay-motion={overlay.motion}
          onKeyDown={overlay.trapTab}
          aria-hidden={!opened || pickerOpen || undefined}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px] touch-none sm:items-center sm:p-4"
          onClick={() => {
            if (!isBusy) {
              onClose();
            }
          }}
        >
        <div
          ref={swipe.sheetRef}
          style={swipe.style}
          data-sheet-dragging={swipe.isDragging ? "true" : undefined}
          role="dialog"
          aria-modal={(opened && !pickerOpen) || undefined}
          data-modal-motion="sheet"
          aria-labelledby={titleId}
          onClick={(event) => event.stopPropagation()}
          className="w-full max-w-md max-h-[90dvh] overflow-y-auto overscroll-contain touch-pan-y rounded-t-[28px] sm:rounded-[28px] bg-canvas dark:bg-surface-sheet text-ink-primary shadow-layer-overlay pb-[calc(env(safe-area-inset-bottom)+1.5rem)]"
        >
        <div
          data-sheet-handle="true"
          className="pt-2.5 pb-1 cursor-grab active:cursor-grabbing"
        >
          <div
            aria-hidden="true"
            className="w-9 h-1 bg-control rounded-full mx-auto"
          />
        </div>

        <form onSubmit={handleFormSubmit} className="px-4 pt-1 space-y-4">
          <div data-sheet-handle="true" className="flex items-center justify-between px-1">
            <button
              type="button"
              disabled={isBusy}
              onClick={onClose}
              className="min-h-[44px] px-1 text-ios-headline font-normal text-brand-action disabled:opacity-40 cursor-pointer"
            >
              {newTaskMessages.cancelAction}
            </button>
            <h2 id={titleId} className="text-ios-headline font-semibold text-ink-primary">
              {newTaskMessages.sheetTitle}
            </h2>
            <button
              type="submit"
              disabled={!canSubmit}
              className="min-h-[44px] px-1 text-ios-headline font-semibold text-brand-action disabled:opacity-40 cursor-pointer"
            >
              {isBusy ? newTaskMessages.submittingAction : newTaskMessages.submitAction}
            </button>
          </div>

          {!isOnline && (
            <p
              role="status"
              className="rounded-2xl bg-surface-inset px-4 py-2.5 text-ios-footnote text-status-soon"
            >
              {newTaskMessages.offlineNotice}
            </p>
          )}

          {(hasNoCourses || !allSourcesSynced) && (
            <p
              role="alert"
              className="rounded-2xl bg-surface-card px-4 py-2.5 text-ios-footnote text-ink-secondary"
            >
              {hasNoCourses ? newTaskMessages.noCoursesNotice : newTaskMessages.syncRequiredNotice}
            </p>
          )}

          {submitError && (
            <p
              role="alert"
              className="rounded-2xl bg-surface-urgent border border-urgent-edge px-4 py-2.5 text-ios-footnote text-status-urgent"
            >
              {submitError}
            </p>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor={titleInputId}
              className="block px-3 text-ios-footnote font-normal text-ink-secondary"
            >
              {newTaskMessages.titlePlaceholder}
            </label>
            <input
              id={titleInputId}
              type="text"
              aria-label={newTaskMessages.titleLabel}
              placeholder={newTaskMessages.titlePlaceholder}
              value={title}
              maxLength={300}
              onChange={(event) => setTitle(event.target.value)}
              className="w-full min-h-[52px] bg-surface-card rounded-2xl px-4 py-3.5 text-ios-body text-ink-primary placeholder:text-ink-disabled outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
            />
          </div>

          <div className="bg-surface-card rounded-2xl px-4 py-1">
            <button
              type="button"
              aria-label={newTaskMessages.courseSelectAria}
              onClick={() => setCoursePickerOpened(true)}
              className="w-full flex items-center justify-between gap-3 min-h-[52px] text-left cursor-pointer"
            >
              <span className="text-ios-body font-normal text-ink-primary shrink-0">
                {newTaskMessages.courseLabel}
              </span>
              <span className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    selectedCourseCode ? "" : "bg-brand-cta"
                  }`}
                  style={selectedCourseCode ? { backgroundColor: dotColor } : undefined}
                />
                <span
                  data-testid="selected-course-display"
                  className="max-w-[200px] truncate text-right text-ios-body text-ink-secondary"
                >
                  {selectedCourseLabel}
                </span>
                <CaretRight
                  size={16}
                  weight="regular"
                  aria-hidden="true"
                  className="text-ink-secondary shrink-0"
                />
              </span>
            </button>

            <div className="h-px bg-subtle" />

            <div className="flex items-center justify-between gap-3 min-h-[56px] py-1.5">
              <span className="text-ios-body font-normal text-ink-primary">
                {newTaskMessages.typeLabel}
              </span>
              <div className="bg-surface-inset p-[3px] rounded-xl flex items-center gap-0.5">
                <button
                  type="button"
                  aria-pressed={componentType === "TEORIA"}
                  onClick={() => setComponentType("TEORIA")}
                  className={`min-h-[44px] px-4 rounded-[9px] text-ios-subhead transition-colors cursor-pointer ${
                    componentType === "TEORIA"
                      ? "bg-surface-card text-ink-primary font-semibold"
                      : "text-ink-secondary font-normal"
                  }`}
                >
                  {newTaskMessages.typeTheory}
                </button>
                <button
                  type="button"
                  aria-pressed={componentType === "LABORATORIO"}
                  onClick={() => setComponentType("LABORATORIO")}
                  className={`min-h-[44px] px-4 rounded-[9px] text-ios-subhead transition-colors cursor-pointer ${
                    componentType === "LABORATORIO"
                      ? "bg-surface-card text-ink-primary font-semibold"
                      : "text-ink-secondary font-normal"
                  }`}
                >
                  {newTaskMessages.typeLab}
                </button>
              </div>
            </div>
          </div>

          <div className="bg-surface-card rounded-2xl px-4 py-1">
            <button
              type="button"
              aria-label={newTaskMessages.dueDateInputAria}
              onClick={() => setDueDatePickerOpened(true)}
              className="w-full flex items-center justify-between gap-2 min-h-[52px] text-left cursor-pointer"
            >
              <span className="text-ios-body font-normal text-ink-primary shrink-0">
                {newTaskMessages.dueLabel}
              </span>
              <span className="flex items-center gap-1.5">
                <span
                  data-testid="due-date-display"
                  className="text-ios-body text-ink-secondary"
                >
                  {dueDateDisplay}
                </span>
                <CaretRight
                  size={16}
                  weight="regular"
                  aria-hidden="true"
                  className="text-ink-secondary shrink-0"
                />
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-2 pt-0.5 pb-3.5">
              <button
                type="button"
                aria-pressed={dueDateIso === todayQuickIso}
                onClick={() => setDueDateIso(getLimaQuickDueDate("today"))}
                className={`min-h-[44px] rounded-full text-ios-subhead px-5 transition-colors cursor-pointer ${
                  dueDateIso === todayQuickIso
                    ? "bg-brand-cta text-white font-medium"
                    : "bg-surface-inset text-ink-primary font-normal"
                }`}
              >
                {newTaskMessages.quickToday}
              </button>
              <button
                type="button"
                aria-pressed={dueDateIso === tomorrowQuickIso}
                onClick={() => setDueDateIso(getLimaQuickDueDate("tomorrow"))}
                className={`min-h-[44px] rounded-full text-ios-subhead px-5 transition-colors cursor-pointer ${
                  dueDateIso === tomorrowQuickIso
                    ? "bg-brand-cta text-white font-medium"
                    : "bg-surface-inset text-ink-primary font-normal"
                }`}
              >
                {newTaskMessages.quickTomorrow}
              </button>
              <button
                type="button"
                aria-pressed={Boolean(nextClassIso && dueDateIso === nextClassIso)}
                disabled={!nextClassIso}
                onClick={() => {
                  if (nextClassIso) {
                    setDueDateIso(nextClassIso);
                  }
                }}
                className={`min-h-[44px] rounded-full text-ios-subhead px-5 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  nextClassIso && dueDateIso === nextClassIso
                    ? "bg-brand-cta text-white font-medium"
                    : "bg-surface-inset text-ink-primary font-normal"
                }`}
              >
                {newTaskMessages.quickNextClass}
              </button>
            </div>

            <div className="h-px bg-subtle" />

            <div className="flex items-center justify-between min-h-[54px]">
              <span className="text-ios-body font-normal text-ink-primary">
                {newTaskMessages.highPriorityLabel}
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={isHighPriority}
                aria-label={newTaskMessages.highPriorityLabel}
                onClick={() => setIsHighPriority((prev) => !prev)}
                className={`relative inline-flex h-8 w-[52px] shrink-0 items-center rounded-full transition-colors p-0.5 cursor-pointer ${
                  isHighPriority ? "bg-brand-cta" : "bg-control"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`inline-block h-7 w-7 rounded-full bg-white transition-transform ${
                    isHighPriority ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              </button>
            </div>
          </div>

          <textarea
            aria-label={newTaskMessages.notesLabel}
            placeholder={newTaskMessages.notesPlaceholder}
            value={notes}
            maxLength={2000}
            onChange={(event) => setNotes(event.target.value)}
            className="w-full bg-surface-card rounded-2xl p-4 min-h-[96px] text-ios-body text-ink-primary placeholder:text-ink-disabled outline-none resize-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
          />
        </form>
      </div>
    </div>
      </ModalPortal>

      <CoursePickerSheet
        opened={coursePickerOpened}
        courses={courses}
        selectedCourseCode={selectedCourseCode}
        onSelect={(code) => setSelectedCourseCode(code)}
        onClose={() => setCoursePickerOpened(false)}
      />

      <DueDatePickerSheet
        opened={dueDatePickerOpened}
        value={dueDateIso}
        selectedCourse={selectedCourse}
        courses={courses}
        componentType={componentType}
        onConfirm={(nextIso) => setDueDateIso(nextIso)}
        onClose={() => setDueDatePickerOpened(false)}
      />
    </>
  );
}
