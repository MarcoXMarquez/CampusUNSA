"use client";

import React, { useEffect, useRef } from "react";
import { BookOpen, CaretDown, Flask, MagnifyingGlass } from "@phosphor-icons/react";
import { taskBoardMessages as messages } from "@/lib/messages/task-board-messages";
import { ComponentFilter } from "./hoy-helpers";

export interface TaskFilterBarProps {
  componentFilter: ComponentFilter;
  selectedCourseLabel: string;
  coursePickerOpen: boolean;
  searchOpen: boolean;
  searchQuery: string;
  onComponentFilterChange: (filter: ComponentFilter) => void;
  onOpenCoursePicker: () => void;
  onOpenSearch: () => void;
  onCancelSearch: () => void;
  onSearchQueryChange: (query: string) => void;
}

/**
 * Header filter bar containing flat segmented component pills, course picker trigger,
 * and an inline search bar that temporarily replaces the filter row when active.
 */
export function TaskFilterBar({
  componentFilter,
  selectedCourseLabel,
  coursePickerOpen,
  searchOpen,
  searchQuery,
  onComponentFilterChange,
  onOpenCoursePicker,
  onOpenSearch,
  onCancelSearch,
  onSearchQueryChange,
}: TaskFilterBarProps): React.JSX.Element {
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  return (
    <header className="flex flex-col pb-2.5">
      <h1 className="text-ios-large-title font-bold tracking-tight text-ink-primary mb-3.5">
        {messages.title}
      </h1>

      {/* Flat Segmented Control: Todas | Teoria | Lab */}
      <div
        role="group"
        aria-label="Filtrar por tipo"
        className="w-full bg-surface-inset p-[3px] rounded-xl flex items-center gap-0.5"
      >
        <button
          type="button"
          aria-pressed={componentFilter === "all"}
          onClick={() => onComponentFilterChange("all")}
          className={`flex-1 min-w-0 min-h-[44px] rounded-[9px] text-ios-subhead flex items-center justify-center transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 ${
            componentFilter === "all"
              ? "bg-surface-card text-brand-action font-semibold"
              : "text-ink-secondary font-normal hover:text-ink-primary"
          }`}
        >
          {messages.filters.all}
        </button>

        <button
          type="button"
          aria-pressed={componentFilter === "theory"}
          onClick={() => onComponentFilterChange("theory")}
          className={`flex-1 min-w-0 min-h-[44px] rounded-[9px] text-ios-subhead flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 ${
            componentFilter === "theory"
              ? "bg-surface-card text-brand-action font-semibold"
              : "text-ink-secondary font-normal hover:text-ink-primary"
          }`}
        >
          <BookOpen aria-hidden="true" className="w-4 h-4 shrink-0" weight="regular" />
          <span>{messages.filters.theory}</span>
        </button>

        <button
          type="button"
          aria-pressed={componentFilter === "lab"}
          onClick={() => onComponentFilterChange("lab")}
          className={`flex-1 min-w-0 min-h-[44px] rounded-[9px] text-ios-subhead flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 ${
            componentFilter === "lab"
              ? "bg-surface-card text-brand-action font-semibold"
              : "text-ink-secondary font-normal hover:text-ink-primary"
          }`}
        >
          <Flask aria-hidden="true" className="w-4 h-4 shrink-0" weight="regular" />
          <span>{messages.filters.lab}</span>
        </button>
      </div>

      {/* Filter Row: Course Picker Trigger + Search Square (or Inline Search Bar + Cancel) */}
      <div className="flex items-center gap-2 mt-3">
        {searchOpen ? (
          <>
            <div className="relative flex-1 min-w-0">
              <MagnifyingGlass
                aria-hidden="true"
                className="w-4 h-4 text-ink-secondary pointer-events-none absolute left-3 top-1/2 -translate-y-1/2"
                weight="regular"
              />
              <input
                ref={searchInputRef}
                type="search"
                aria-label={messages.filters.searchAria}
                value={searchQuery}
                onChange={(event) => onSearchQueryChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    onCancelSearch();
                  }
                }}
                placeholder={messages.filters.searchPlaceholder}
                className="w-full min-h-[44px] rounded-[11px] bg-surface-inset pl-9 pr-3 text-ios-subhead text-ink-primary placeholder:text-ink-secondary outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
              />
            </div>

            <button
              type="button"
              onClick={onCancelSearch}
              className="min-h-[44px] px-2 shrink-0 text-ios-subhead font-normal text-brand-action hover:opacity-80 transition-opacity cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 rounded-lg"
            >
              {messages.filters.cancelSearch}
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              aria-label={messages.filters.courseFilterAria}
              aria-haspopup="dialog"
              aria-expanded={coursePickerOpen}
              onClick={onOpenCoursePicker}
              className="flex-1 min-w-0 min-h-[44px] rounded-[11px] bg-surface-inset px-3 flex items-center justify-between gap-2 text-ios-subhead text-ink-primary cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
            >
              <span className="truncate">{selectedCourseLabel}</span>
              <CaretDown
                aria-hidden="true"
                className="w-4 h-4 text-ink-primary shrink-0"
                weight="regular"
              />
            </button>

            <button
              type="button"
              aria-label={messages.filters.searchAria}
              aria-expanded={searchOpen}
              onClick={onOpenSearch}
              className="w-[44px] h-[44px] shrink-0 rounded-[11px] bg-surface-inset flex items-center justify-center text-ink-primary cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
            >
              <MagnifyingGlass aria-hidden="true" className="w-5 h-5" weight="regular" />
            </button>
          </>
        )}
      </div>
    </header>
  );
}
