"use client";

import React, { memo } from "react";
import { BookOpen, Flask } from "@phosphor-icons/react";
import type { AcademicAssignment } from "@/components/sheets/TaskDetailSheet";
import { formatTaskMetadataLine, TaskGroup } from "@/lib/task-urgency";
import { formatAcademicTitle } from "@/lib/text-format";
import { taskBoardMessages as messages } from "@/lib/messages/task-board-messages";
import { ResolvedTaskMeta, resolvePriorityLabel } from "./hoy-helpers";

export interface TaskCardRowProps {
  item: AcademicAssignment;
  group: TaskGroup;
  meta: ResolvedTaskMeta;
  now: Date;
  showTopDivider?: boolean;
  onToggleComplete: (task: AcademicAssignment) => void;
  onSelect: (task: AcademicAssignment) => void;
}

/**
 * Memoized row displaying an individual pending or overdue assignment card.
 */
export const TaskCardRow = memo(function TaskCardRow({
  item,
  group,
  meta,
  now,
  showTopDivider = false,
  onToggleComplete,
  onSelect,
}: TaskCardRowProps): React.JSX.Element {
  const isOverdue = group === "overdue";
  const isPersonalUndated =
    group === "undated" && !item.course_id && !item.course_code;
  const priorityText = resolvePriorityLabel(item.priority);
  const dueText = formatTaskMetadataLine(
    item.due_date,
    group,
    meta.componentLabel,
    now
  );

  const displayTitle = formatAcademicTitle(item.title) || item.title;

  return (
    <article className="relative py-2.5 pr-3 pl-1.5 flex gap-1 items-start">
      {showTopDivider && (
        <span
          aria-hidden="true"
          className="absolute top-0 left-[54px] right-0 h-px bg-subtle"
        />
      )}

      <button
        type="button"
        aria-label={`${messages.complete}: ${displayTitle}`}
        onClick={(event) => {
          event.stopPropagation();
          onToggleComplete(item);
        }}
        className="w-[44px] h-[44px] flex items-center justify-center shrink-0 cursor-pointer group interactive-surface rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
      >
        <span className="w-5 h-5 rounded-full border-[1.7px] border-ink-secondary group-hover:border-ink-primary transition-colors" />
      </button>

      <button
        type="button"
        onClick={() => onSelect(item)}
        className="flex-1 min-w-0 min-h-[44px] pt-0.5 interactive-surface rounded-lg text-left flex flex-col cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
      >
        <div className="flex justify-between items-baseline gap-2">
          <h3 className="text-ios-headline font-semibold text-ink-primary tracking-tight line-clamp-2 mb-[3px]">
            {displayTitle}
          </h3>
          {priorityText && (
            <span className="text-ios-caption-1 text-ink-secondary font-normal shrink-0">
              {priorityText}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 text-ios-footnote text-ink-secondary min-w-0 mt-0.5">
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full shrink-0"
            style={{ backgroundColor: meta.dotColor }}
          />
          <span className="font-normal truncate">{meta.courseLabel}</span>
          {(item.origin === "whatsapp" || item.origin === "telegram") && (
            <span className="shrink-0">
              <span aria-hidden="true">· </span>
              <span>
                {item.origin === "telegram"
                  ? messages.detail.telegram
                  : messages.detail.whatsapp}
              </span>
            </span>
          )}
        </div>

        {!isPersonalUndated && (
          <div className="flex items-center gap-1.5 text-ios-footnote text-ink-secondary mt-0.5">
            {meta.componentType === "LABORATORIO" ? (
              <Flask aria-hidden="true" className="w-3.5 h-3.5 shrink-0" weight="regular" />
            ) : (
              <BookOpen aria-hidden="true" className="w-3.5 h-3.5 shrink-0" weight="regular" />
            )}
            <span className="break-words">{isOverdue ? meta.componentLabel : dueText}</span>
          </div>
        )}

        {isOverdue && (
          <p className="text-ios-footnote text-ink-secondary font-normal mt-0.5 leading-snug break-words">
            {dueText}
          </p>
        )}
      </button>
    </article>
  );
});
