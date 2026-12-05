"use client";

import React from "react";
import type { AcademicAssignment } from "@/components/sheets/TaskDetailSheet";
import type { TaskGroup } from "@/lib/task-urgency";
import { taskBoardMessages as messages } from "@/lib/messages/task-board-messages";
import type { ResolvedTaskMeta } from "./hoy-helpers";
import { TaskCardRow } from "./TaskCardRow";

const GROUP_ORDER: TaskGroup[] = ["overdue", "today", "week", "upcoming", "undated"];

export interface TaskGroupsSectionProps {
  loading: boolean;
  hasActiveTasks: boolean;
  hasAnyPendingAssignments: boolean;
  groups: Record<TaskGroup, AcademicAssignment[]>;
  metadataById: Map<string, ResolvedTaskMeta>;
  now: Date;
  onToggleComplete: (task: AcademicAssignment) => void;
  onSelectTask: (task: AcademicAssignment) => void;
}

/**
 * Renders loading skeletons, empty guidance, or urgency-grouped task card sections.
 */
export function TaskGroupsSection({
  loading,
  hasActiveTasks,
  hasAnyPendingAssignments,
  groups,
  metadataById,
  now,
  onToggleComplete,
  onSelectTask,
}: TaskGroupsSectionProps): React.JSX.Element {
  if (loading && !hasActiveTasks) {
    return (
      <div role="status" aria-label={messages.loading} className="space-y-4 pt-2.5">
        {[0, 1, 2].map((idx) => (
          <div
            key={idx}
            className="animate-pulse rounded-[13px] bg-surface-card p-3.5 space-y-2.5"
          >
            <div className="h-4 w-3/5 rounded bg-surface-elevated" />
            <div className="h-3 w-2/5 rounded bg-surface-elevated" />
            <div className="h-3 w-1/3 rounded bg-surface-elevated" />
          </div>
        ))}
      </div>
    );
  }

  if (!hasActiveTasks) {
    return (
      <div className="mt-5 rounded-[13px] bg-surface-card px-5 py-10 text-center">
        <p className="text-ios-subhead text-ink-secondary">
          {hasAnyPendingAssignments ? messages.emptyFiltered : messages.empty}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col space-y-[18px] pt-2.5">
      {GROUP_ORDER.map((group) => {
        const items = groups[group];
        if (items.length === 0) return null;
        const heading = messages.groups[group];
        const isOverdue = group === "overdue";

        return (
          <section key={group} aria-label={heading} className="flex flex-col">
            <div className="flex justify-between items-baseline mx-1 mb-[7px] gap-2">
              <h2
                className={`font-semibold text-ios-headline ${
                  isOverdue ? "text-status-urgent" : "text-ink-primary"
                }`}
              >
                {heading}
              </h2>
              <span className="text-ink-secondary font-normal text-ios-footnote shrink-0">
                {messages.countLabel(items.length)}
              </span>
            </div>

            <div className="bg-surface-card rounded-[13px] overflow-hidden">
              {items.map((item, index) => {
                const meta = metadataById.get(item.id);
                if (!meta) return null;
                return (
                  <TaskCardRow
                    key={item.id}
                    item={item}
                    group={group}
                    meta={meta}
                    now={now}
                    showTopDivider={index > 0}
                    onToggleComplete={onToggleComplete}
                    onSelect={onSelectTask}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
