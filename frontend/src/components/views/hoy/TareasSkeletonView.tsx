"use client";

import React from "react";
import { taskBoardMessages as messages } from "@/lib/messages/task-board-messages";

interface SkeletonRowSpec {
  titleWidth: string;
  priorityWidth: string;
  courseWidth: string;
  metaWidth?: string;
}

const PRIMARY_GROUP_ROWS: SkeletonRowSpec[] = [
  { titleWidth: "w-3/4", priorityWidth: "w-7", courseWidth: "w-3/5", metaWidth: "w-2/5" },
  { titleWidth: "w-2/3", priorityWidth: "w-9", courseWidth: "w-1/2", metaWidth: "w-2/5" },
  { titleWidth: "w-7/12", priorityWidth: "w-7", courseWidth: "w-3/5", metaWidth: "w-1/3" },
];

const SECONDARY_GROUP_ROWS: SkeletonRowSpec[] = [
  { titleWidth: "w-2/3", priorityWidth: "w-8", courseWidth: "w-1/2", metaWidth: "w-2/5" },
  { titleWidth: "w-7/12", priorityWidth: "w-7", courseWidth: "w-1/2" },
];

function SkeletonGroupCard({
  headingWidth,
  countWidth,
  rows,
}: {
  headingWidth: string;
  countWidth: string;
  rows: SkeletonRowSpec[];
}): React.JSX.Element {
  return (
    <div className="flex flex-col">
      <div className="mx-1 mb-2 flex items-center justify-between gap-2">
        <div className={`ios-shimmer h-4 rounded-md ${headingWidth}`} />
        <div className={`ios-shimmer h-3 rounded-md ${countWidth}`} />
      </div>
      <div className="overflow-hidden rounded-[13px] bg-surface-card divide-y divide-subtle">
        {rows.map((row, idx) => (
          <div key={idx} className="flex items-start gap-3 p-3.5">
            <span
              aria-hidden="true"
              className="mt-0.5 h-[22px] w-[22px] shrink-0 rounded-full border-2 border-control"
            />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <div className={`ios-shimmer h-3.5 rounded-md ${row.titleWidth}`} />
                <div className={`ios-shimmer h-3 shrink-0 rounded-md ${row.priorityWidth}`} />
              </div>
              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="ios-shimmer h-2 w-2 shrink-0 rounded-full" />
                <div className={`ios-shimmer h-3 rounded-md ${row.courseWidth}`} />
              </div>
              {row.metaWidth && (
                <div className={`ios-shimmer h-3 rounded-md ${row.metaWidth}`} />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Grouped iOS row-shaped task skeletons matching TaskCardRow geometry 1:1.
 */
export function TaskRowsSkeleton({
  ariaLabel = messages.loading,
}: {
  ariaLabel?: string;
}): React.JSX.Element {
  return (
    <div role="status" aria-label={ariaLabel} className="space-y-5 pt-2.5">
      <SkeletonGroupCard
        headingWidth="w-20"
        countWidth="w-14"
        rows={PRIMARY_GROUP_ROWS}
      />
      <SkeletonGroupCard
        headingWidth="w-28"
        countWidth="w-12"
        rows={SECONDARY_GROUP_ROWS}
      />
    </div>
  );
}

/**
 * Full 1:1 Tareas skeleton displayed while post-login integration status hydrates,
 * preventing a flash of TareasSyncView ("Conecta tus plataformas") for linked accounts.
 */
export function TareasSkeletonView(): React.JSX.Element {
  return (
    <div
      data-testid="tareas-hydration-skeleton"
      className="w-full min-h-dvh bg-canvas text-ink-primary safe-areas pb-dock-content overflow-x-hidden"
    >
      <div className="w-full max-w-md mx-auto px-5 pt-6">
        <header className="flex flex-col pb-2.5">
          <h1 className="text-ios-large-title font-bold tracking-tight text-ink-primary mb-3.5">
            {messages.title}
          </h1>

          {/* Ghost segmented control matching TaskFilterBar */}
          <div
            aria-hidden="true"
            className="grid h-[44px] w-full grid-cols-3 gap-1 rounded-[12px] bg-surface-inset p-[3px]"
          >
            <div className="flex items-center justify-center rounded-[9px] bg-surface-card">
              <div className="ios-shimmer h-3 w-11 rounded-md" />
            </div>
            <div className="flex items-center justify-center rounded-[9px]">
              <div className="ios-shimmer h-3 w-12 rounded-md" />
            </div>
            <div className="flex items-center justify-center rounded-[9px]">
              <div className="ios-shimmer h-3 w-9 rounded-md" />
            </div>
          </div>

          {/* Ghost course dropdown and search trigger row */}
          <div aria-hidden="true" className="mt-3 flex items-center gap-2.5">
            <div className="flex h-[44px] flex-1 items-center justify-between rounded-[14px] bg-surface-inset px-3.5">
              <div className="ios-shimmer h-3 w-28 rounded-md" />
              <div className="ios-shimmer h-2.5 w-2.5 rounded-sm" />
            </div>
            <div className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[14px] bg-surface-inset">
              <div className="ios-shimmer h-4 w-4 rounded-full" />
            </div>
          </div>
        </header>

        <TaskRowsSkeleton ariaLabel={messages.verifyingPlatforms} />

        <p className="mt-5 text-center text-ios-footnote text-ink-secondary">
          {messages.verifyingPlatforms}
        </p>
      </div>
    </div>
  );
}
