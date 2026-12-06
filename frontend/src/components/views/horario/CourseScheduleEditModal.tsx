"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaretUpDown, Plus, Trash } from "@phosphor-icons/react";
import { ModalPortal } from "@/components/sheets/ModalPortal";
import type { AcademicCourse } from "@/hooks/useAcademicBoard";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { useSheetSwipeDismiss } from "@/hooks/useSheetSwipeDismiss";
import type {
  CourseScheduleBlock,
  CourseScheduleBlockInput,
} from "@/lib/api-client";
import {
  computeSessionDuration,
  getMotionScale,
  resolveEditorVisibleDays,
} from "@/lib/motion-helpers";
import { getCourseColor } from "@/lib/schedule-calculator";
import { formatAcademicTitle } from "@/lib/text-format";
import {
  horarioMessages as messages,
  taskBoardMessages,
} from "@/lib/messages/task-board-messages";

const GROUP_OPTIONS = ["A", "B", "C", "D", "E", "F"] as const;
const EASE_IOS = "cubic-bezier(0.32, 0.72, 0, 1)";

interface EditableBlock {
  key: string;
  component_type: "TEORIA" | "LABORATORIO";
  day_of_week: number;
  start_time: string;
  end_time: string;
  room: string;
  pavilion: string;
}

function toEditableBlocks(
  blocks: CourseScheduleBlock[] | undefined
): EditableBlock[] {
  return (blocks ?? []).map((b, idx) => ({
    key: b.id || `block-${idx}`,
    component_type: b.component_type === "LABORATORIO" ? "LABORATORIO" : "TEORIA",
    day_of_week: b.day_of_week,
    start_time: b.start_time,
    end_time: b.end_time,
    room: b.room ?? "",
    pavilion: b.pavilion ?? "",
  }));
}

function serializeDraft(
  theoryGroup: string,
  labGroup: string,
  blocks: EditableBlock[]
): string {
  return JSON.stringify({
    theoryGroup,
    labGroup,
    blocks: blocks.map((b) => ({
      component_type: b.component_type,
      day_of_week: b.day_of_week,
      start_time: b.start_time,
      end_time: b.end_time,
      room: b.room,
      pavilion: b.pavilion,
    })),
  });
}

export interface CourseScheduleEditModalProps {
  course: AcademicCourse;
  isOnline: boolean;
  onClose: () => void;
  onSaveSchedule?: (
    courseCode: string,
    payload: {
      theory_group: string | null;
      lab_group: string | null;
      blocks: CourseScheduleBlockInput[];
    }
  ) => Promise<void>;
  onLoadGroupSchedule?: (
    courseCode: string,
    theoryGroup: string | null,
    labGroup: string | null
  ) => Promise<CourseScheduleBlock[]>;
}

/**
 * Redesigned bottom-sheet schedule editor with group lookup, sliding component segmented control,
 * conditional day chips (L-V default, S/D when present), live duration validation, and undoable delete.
 */
export function CourseScheduleEditModal({
  course,
  isOnline,
  onClose,
  onSaveSchedule,
  onLoadGroupSchedule,
}: CourseScheduleEditModalProps): React.JSX.Element {
  const initialTheory = course.theory_group ?? "";
  const initialLab = course.lab_group ?? "";
  const initialBlocks = useMemo(
    () => toEditableBlocks(course.schedule_blocks),
    [course.schedule_blocks]
  );
  const initialSnapshot = useMemo(
    () => serializeDraft(initialTheory, initialLab, initialBlocks),
    [initialTheory, initialLab, initialBlocks]
  );

  const [editTheoryGroup, setEditTheoryGroup] = useState<string>(initialTheory);
  const [editLabGroup, setEditLabGroup] = useState<string>(initialLab);
  const [editBlocks, setEditBlocks] = useState<EditableBlock[]>(initialBlocks);
  const [newBlockKey, setNewBlockKey] = useState<string | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [editorSaving, setEditorSaving] = useState<boolean>(false);
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<{
    message: string;
    undo?: { block: EditableBlock; index: number };
  } | null>(null);

  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const toastTimerRef = useRef<number | null>(null);

  useModalOverlayLock(true);

  const requestClose = useCallback(() => {
    if (editorSaving) return;
    const scale = getMotionScale();
    if (scale === 0) {
      onClose();
      return;
    }
    setIsOpen(false);
    window.setTimeout(onClose, Math.round(240 * scale));
  }, [editorSaving, onClose]);

  const swipe = useSheetSwipeDismiss({
    open: isOpen,
    disabled: editorSaving,
    onClose: requestClose,
  });

  useEffect(() => {
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => setIsOpen(true));
    });
    return () => {
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        requestClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [requestClose]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (
    message: string,
    undo?: { block: EditableBlock; index: number }
  ) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, undo });
    toastTimerRef.current = window.setTimeout(
      () => {
        setToast(null);
        toastTimerRef.current = null;
      },
      undo ? 4500 : 2200
    );
  };

  const visibleDays = useMemo(
    () => resolveEditorVisibleDays(course.schedule_blocks ?? []),
    [course.schedule_blocks]
  );

  const allSessionsValid = useMemo(
    () =>
      editBlocks.every(
        (block) => computeSessionDuration(block.start_time, block.end_time).valid
      ),
    [editBlocks]
  );

  const isDirty = useMemo(
    () =>
      serializeDraft(editTheoryGroup, editLabGroup, editBlocks) !==
      initialSnapshot,
    [editTheoryGroup, editLabGroup, editBlocks, initialSnapshot]
  );

  const handleGroupSelectionChange = async (
    changedKind: "TEORIA" | "LABORATORIO",
    nextTheory: string,
    nextLab: string
  ): Promise<void> => {
    setEditTheoryGroup(nextTheory);
    setEditLabGroup(nextLab);
    const chosenGroup = changedKind === "TEORIA" ? nextTheory : nextLab;
    if (!chosenGroup || !course.course_code || !onLoadGroupSchedule || !isOnline) {
      return;
    }
    try {
      const shared = await onLoadGroupSchedule(
        course.course_code,
        nextTheory || null,
        nextLab || null
      );
      if (shared.length > 0) {
        const converted = toEditableBlocks(shared);
        setEditBlocks(converted);
        if (converted[0]) setNewBlockKey(converted[0].key);
        showToast(messages.sharedGroupLoaded(chosenGroup));
      } else {
        showToast(messages.sharedGroupEmpty(chosenGroup));
      }
    } catch {
      // Preserve existing draft blocks if shared lookup fails.
    }
  };

  const handleAddSession = (): void => {
    const defaultComp: "TEORIA" | "LABORATORIO" =
      editTheoryGroup || !editLabGroup ? "TEORIA" : "LABORATORIO";
    if (defaultComp === "TEORIA" && !editTheoryGroup) {
      setEditTheoryGroup("A");
    } else if (defaultComp === "LABORATORIO" && !editLabGroup) {
      setEditLabGroup("A");
    }
    const createdKey = `draft-${Date.now()}-${editBlocks.length}`;
    setEditBlocks((prev) => [
      ...prev,
      {
        key: createdKey,
        component_type: defaultComp,
        day_of_week: 1,
        start_time: "08:40",
        end_time: "10:20",
        room: "",
        pavilion: "",
      },
    ]);
    setNewBlockKey(createdKey);
    setEditorError(null);
    window.setTimeout(() => {
      const scrollEl = scrollAreaRef.current;
      if (scrollEl && typeof scrollEl.scrollTo === "function") {
        scrollEl.scrollTo({ top: scrollEl.scrollHeight, behavior: "smooth" });
      }
    }, 30);
  };

  const handleUpdateDraftBlock = (
    key: string,
    patch: Partial<EditableBlock>
  ): void => {
    setEditBlocks((prev) =>
      prev.map((item) => (item.key === key ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveDraftBlock = (key: string): void => {
    const index = editBlocks.findIndex((item) => item.key === key);
    if (index === -1) return;
    const removedBlock = editBlocks[index];
    const cardEl = cardRefs.current[key];
    const scale = getMotionScale();

    const finishRemoval = () => {
      setEditBlocks((prev) => prev.filter((item) => item.key !== key));
      showToast(messages.sessionDeletedToast, { block: removedBlock, index });
    };

    if (scale === 0 || !cardEl || typeof cardEl.animate !== "function") {
      finishRemoval();
      return;
    }

    const height = cardEl.offsetHeight;
    cardEl.style.overflow = "hidden";
    const anim = cardEl.animate(
      [
        { height: `${height}px`, opacity: 1, marginBottom: "12px" },
        {
          height: "0px",
          opacity: 0,
          marginBottom: "0px",
          paddingTop: "0px",
          paddingBottom: "0px",
        },
      ],
      { duration: 200 * scale, easing: EASE_IOS, fill: "forwards" }
    );
    anim.onfinish = finishRemoval;
  };

  const handleUndoDelete = () => {
    if (!toast?.undo) return;
    const { block, index } = toast.undo;
    setEditBlocks((prev) => {
      const next = [...prev];
      next.splice(Math.min(index, next.length), 0, block);
      return next;
    });
    setNewBlockKey(block.key);
    setToast(null);
  };

  const handleSubmit = async (
    e: React.FormEvent<HTMLFormElement>
  ): Promise<void> => {
    e.preventDefault();
    if (!course.course_code || !onSaveSchedule) {
      return;
    }
    if (!isOnline) {
      setEditorError(messages.offlineSaveBlocked);
      return;
    }

    const mappedBlocks: CourseScheduleBlockInput[] = [];
    for (const block of editBlocks) {
      const targetGroup =
        block.component_type === "TEORIA" ? editTheoryGroup : editLabGroup;
      if (!targetGroup) {
        setEditorError(messages.validationMissingGroup);
        return;
      }
      if (!computeSessionDuration(block.start_time, block.end_time).valid) {
        setEditorError(messages.validationInvalidTime);
        return;
      }
      mappedBlocks.push({
        component_type: block.component_type,
        group_code: targetGroup,
        day_of_week: block.day_of_week,
        start_time: block.start_time,
        end_time: block.end_time,
        room: block.room.trim() || null,
        pavilion: block.pavilion.trim() || null,
      });
    }

    setEditorSaving(true);
    setEditorError(null);
    try {
      await onSaveSchedule(course.course_code, {
        theory_group: editTheoryGroup || null,
        lab_group: editLabGroup || null,
        blocks: mappedBlocks,
      });
      onClose();
    } catch (err: unknown) {
      setEditorError(
        err instanceof Error ? err.message : taskBoardMessages.syncError
      );
    } finally {
      setEditorSaving(false);
    }
  };

  const courseColor = getCourseColor(course.course_code || course.id);
  const courseTitle = formatAcademicTitle(course.name) || course.name;

  return (
    <ModalPortal>
      <div
        className={`fixed inset-0 z-50 flex items-end justify-center pt-[calc(env(safe-area-inset-top,0px)+1rem)] touch-none sm:items-center sm:p-4 ${
          isOpen ? "schedule-open" : ""
        }`}
      >
        <div
          aria-hidden="true"
          onClick={requestClose}
          className="schedule-bd fixed inset-0 bg-black/40"
        />

        <form
          ref={swipe.sheetRef}
          style={swipe.style}
          data-sheet-dragging={swipe.isDragging ? "true" : undefined}
          data-modal-motion="sheet"
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-editor-title"
          onSubmit={(e) => void handleSubmit(e)}
          onClick={(e) => e.stopPropagation()}
          className="schedule-sh relative z-10 flex max-h-[calc(100dvh-env(safe-area-inset-top,0px)-1.5rem)] sm:max-h-[82dvh] min-h-[340px] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] bg-canvas text-ink-primary shadow-layer-overlay sm:rounded-[28px]"
        >
          <div
            data-sheet-handle="true"
            className="shrink-0 pt-2.5 pb-1 cursor-grab active:cursor-grabbing"
          >
            <div
              aria-hidden="true"
              className="mx-auto h-[5px] w-9 rounded-full tu-pill-neutral"
            />
          </div>

          <div data-sheet-handle="true" className="shrink-0 px-5 pt-2 pb-1.5">
            <h2
              id="schedule-editor-title"
              className="text-ios-title-2 font-extrabold tracking-tight text-ink-primary"
            >
              {messages.editorDialogTitle}
            </h2>
            <p className="mt-0.5 flex items-center gap-2 text-ios-subhead text-ink-secondary">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: courseColor }}
              />
              <span className="truncate">{courseTitle}</span>
            </p>
          </div>

          <div
            ref={scrollAreaRef}
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain touch-pan-y px-4 pt-1 pb-5"
          >
            <div className="mt-3 mb-2 flex items-center justify-between px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary">
              <span>{messages.groupsSectionTitle}</span>
            </div>

            <div className="rounded-[20px] border border-subtle bg-surface-card">
              <div className="grid grid-cols-2 gap-2.5 px-3.5 py-3">
                <label className="relative block min-w-0 text-ios-footnote font-semibold text-ink-secondary">
                  <span>{messages.theoryGroupLabel}</span>
                  <select
                    aria-label={messages.theoryGroupLabel}
                    value={editTheoryGroup}
                    onChange={(e) => {
                      void handleGroupSelectionChange(
                        "TEORIA",
                        e.target.value,
                        editLabGroup
                      );
                    }}
                    className="tu-pill-neutral mt-1.5 min-h-[50px] w-full appearance-none rounded-[12px] pr-8 pl-3.5 text-ios-body font-normal text-ink-primary outline-none focus:ring-2 focus:ring-brand-action"
                  >
                    <option value="">{messages.noGroupOption}</option>
                    {GROUP_OPTIONS.map((grp) => (
                      <option key={grp} value={grp}>
                        Grupo {grp}
                      </option>
                    ))}
                  </select>
                  <CaretUpDown
                    size={16}
                    weight="bold"
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 bottom-4 text-ink-secondary"
                  />
                </label>

                <label className="relative block min-w-0 text-ios-footnote font-semibold text-ink-secondary">
                  <span>{messages.labGroupLabel}</span>
                  <select
                    aria-label={messages.labGroupLabel}
                    value={editLabGroup}
                    onChange={(e) => {
                      void handleGroupSelectionChange(
                        "LABORATORIO",
                        editTheoryGroup,
                        e.target.value
                      );
                    }}
                    className="tu-pill-neutral mt-1.5 min-h-[50px] w-full appearance-none rounded-[12px] pr-8 pl-3.5 text-ios-body font-normal text-ink-primary outline-none focus:ring-2 focus:ring-brand-action"
                  >
                    <option value="">{messages.noGroupOption}</option>
                    {GROUP_OPTIONS.map((grp) => (
                      <option key={grp} value={grp}>
                        Grupo {grp}
                      </option>
                    ))}
                  </select>
                  <CaretUpDown
                    size={16}
                    weight="bold"
                    aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 bottom-4 text-ink-secondary"
                  />
                </label>
              </div>
            </div>

            <div className="mt-4 mb-2 flex items-center justify-between px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary">
              <span>{messages.sessionsSectionTitle}</span>
              <span>{messages.sessionCountLabel(editBlocks.length)}</span>
            </div>

            <div>
              {editBlocks.map((block) => {
                const duration = computeSessionDuration(
                  block.start_time,
                  block.end_time
                );
                const compIndex = block.component_type === "LABORATORIO" ? 1 : 0;

                return (
                  <div
                    key={block.key}
                    ref={(el) => {
                      cardRefs.current[block.key] = el;
                    }}
                    className={`mb-3 rounded-[20px] border border-subtle bg-surface-card p-3.5 ${
                      block.key === newBlockKey ? "schedule-session-new" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <div
                        role="group"
                        aria-label={messages.sessionTypeGroupAria}
                        className="seg-track flex-1 grid-cols-2"
                        style={
                          {
                            "--seg-count": 2,
                            "--i": compIndex,
                          } as React.CSSProperties
                        }
                      >
                        <span aria-hidden="true" className="seg-thumb" />
                        <button
                          type="button"
                          aria-pressed={block.component_type === "TEORIA"}
                          onClick={() =>
                            handleUpdateDraftBlock(block.key, {
                              component_type: "TEORIA",
                            })
                          }
                          className={`seg-btn min-h-[44px] rounded-[9px] text-ios-subhead font-semibold ${
                            block.component_type === "TEORIA"
                              ? "text-ink-primary"
                              : "text-ink-secondary"
                          }`}
                        >
                          {taskBoardMessages.components.theory}
                        </button>
                        <button
                          type="button"
                          aria-pressed={block.component_type === "LABORATORIO"}
                          onClick={() =>
                            handleUpdateDraftBlock(block.key, {
                              component_type: "LABORATORIO",
                            })
                          }
                          className={`seg-btn min-h-[44px] rounded-[9px] text-ios-subhead font-semibold ${
                            block.component_type === "LABORATORIO"
                              ? "text-ink-primary"
                              : "text-ink-secondary"
                          }`}
                        >
                          {taskBoardMessages.components.lab}
                        </button>
                      </div>

                      <button
                        type="button"
                        aria-label={messages.deleteSessionAria}
                        onClick={() => handleRemoveDraftBlock(block.key)}
                        className="tu-icon-tile-danger flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-status-urgent"
                      >
                        <Trash size={20} weight="regular" aria-hidden="true" />
                      </button>
                    </div>

                    <div
                      role="group"
                      aria-label={messages.sessionDayGroupAria}
                      className="mt-2.5 flex gap-1.5"
                    >
                      {visibleDays.map((dayNum) => {
                        const pressed = block.day_of_week === dayNum;
                        return (
                          <button
                            key={dayNum}
                            type="button"
                            aria-label={messages.dayFullNames[dayNum]}
                            aria-pressed={pressed}
                            onClick={() =>
                              handleUpdateDraftBlock(block.key, {
                                day_of_week: dayNum,
                              })
                            }
                            className={`min-h-[44px] min-w-0 flex-1 rounded-[12px] text-ios-callout font-bold transition-colors ${
                              pressed
                                ? "bg-brand-cta text-white"
                                : "tu-pill-neutral text-ink-secondary"
                            }`}
                          >
                            {messages.dayInitials[dayNum]}
                          </button>
                        );
                      })}
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                      <label className="block min-w-0 max-w-full overflow-hidden text-ios-footnote font-semibold text-ink-secondary">
                        <span>{messages.sessionStartLabel}</span>
                        <input
                          type="time"
                          aria-label={messages.sessionStartLabel}
                          value={block.start_time}
                          onChange={(e) =>
                            handleUpdateDraftBlock(block.key, {
                              start_time: e.target.value,
                            })
                          }
                          className="ios-time-input tu-pill-neutral mt-1.5 h-[48px] w-full max-w-full min-w-0 rounded-[12px] px-3 text-ios-callout font-normal text-ink-primary outline-none focus:ring-2 focus:ring-brand-action"
                        />
                      </label>
                      <label className="block min-w-0 max-w-full overflow-hidden text-ios-footnote font-semibold text-ink-secondary">
                        <span>{messages.sessionEndLabel}</span>
                        <input
                          type="time"
                          aria-label={messages.sessionEndLabel}
                          value={block.end_time}
                          onChange={(e) =>
                            handleUpdateDraftBlock(block.key, {
                              end_time: e.target.value,
                            })
                          }
                          className="ios-time-input tu-pill-neutral mt-1.5 h-[48px] w-full max-w-full min-w-0 rounded-[12px] px-3 text-ios-callout font-normal text-ink-primary outline-none focus:ring-2 focus:ring-brand-action"
                        />
                      </label>
                    </div>

                    <div
                      role="status"
                      className={`mt-2 px-0.5 text-ios-footnote ${
                        duration.valid
                          ? "text-ink-secondary"
                          : "font-semibold text-status-urgent"
                      }`}
                    >
                      {duration.text}
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                      <label className="block min-w-0 max-w-full overflow-hidden text-ios-footnote font-semibold text-ink-secondary">
                        <span>{messages.sessionRoomLabel}</span>
                        <input
                          type="text"
                          aria-label={messages.sessionRoomLabel}
                          placeholder={messages.sessionRoomPlaceholder}
                          value={block.room}
                          onChange={(e) =>
                            handleUpdateDraftBlock(block.key, {
                              room: e.target.value,
                            })
                          }
                          className="tu-pill-neutral mt-1.5 min-h-[48px] w-full min-w-0 rounded-[12px] px-3 text-ios-callout font-normal text-ink-primary placeholder:text-ink-secondary outline-none focus:ring-2 focus:ring-brand-action"
                        />
                      </label>
                      <label className="block min-w-0 max-w-full overflow-hidden text-ios-footnote font-semibold text-ink-secondary">
                        <span>
                          {messages.sessionPavilionLabel}
                          <span className="sr-only"> (opcional)</span>
                        </span>
                        <input
                          type="text"
                          placeholder={messages.sessionPavilionPlaceholder}
                          value={block.pavilion}
                          onChange={(e) =>
                            handleUpdateDraftBlock(block.key, {
                              pavilion: e.target.value,
                            })
                          }
                          className="tu-pill-neutral mt-1.5 min-h-[48px] w-full min-w-0 rounded-[12px] px-3 text-ios-callout font-normal text-ink-primary placeholder:text-ink-secondary outline-none focus:ring-2 focus:ring-brand-action"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={handleAddSession}
                className="interactive-surface flex min-h-[52px] w-full items-center justify-center gap-1.5 rounded-[18px] border border-dashed border-control text-ios-callout font-semibold text-brand-action"
              >
                <Plus size={18} weight="bold" aria-hidden="true" />
                <span>{messages.addSessionLabel}</span>
              </button>
            </div>

            {editorError && (
              <p
                role="alert"
                className="mt-3 px-1 text-ios-footnote font-semibold text-status-urgent"
              >
                {editorError}
              </p>
            )}
          </div>

          <div className="flex gap-2.5 border-t border-subtle bg-canvas px-4 pt-2.5 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)]">
            <button
              type="button"
              disabled={editorSaving}
              onClick={requestClose}
              className="interactive-surface tu-pill-neutral min-h-[48px] flex-1 rounded-[14px] text-center text-ios-body font-bold text-ink-primary disabled:opacity-50"
            >
              {messages.cancelButton}
            </button>
            <button
              type="submit"
              disabled={editorSaving || !allSessionsValid || !isDirty}
              className="interactive-cta min-h-[48px] flex-[1.5] rounded-[14px] bg-brand-cta text-center text-ios-body font-bold text-white disabled:opacity-40"
            >
              {editorSaving
                ? messages.savingScheduleButton
                : messages.saveScheduleButton}
            </button>
          </div>

          {toast && (
            <div
              role="status"
              className="hugo-msg-in fixed inset-x-4 bottom-24 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-ink-primary px-4 py-3 text-ios-subhead font-semibold text-canvas shadow-layer-overlay"
            >
              <span>{toast.message}</span>
              {toast.undo && (
                <button
                  type="button"
                  onClick={handleUndoDelete}
                  className="min-h-11 px-1.5 font-bold text-brand-action"
                >
                  {messages.undoAction}
                </button>
              )}
            </div>
          )}
        </form>
      </div>
    </ModalPortal>
  );
}
