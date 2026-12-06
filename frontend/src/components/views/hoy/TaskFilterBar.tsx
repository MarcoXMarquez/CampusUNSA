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

const FILTER_INDEX: Record<ComponentFilter, number> = {
  all: 0,
  theory: 1,
  lab: 2,
};

/**
 * Header filter bar containing animated sliding segmented component pills,
 * course picker trigger, and clip-path expanding inline search bar.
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
  const dropdownRef = useRef<HTMLButtonElement | null>(null);
  const lupaBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchFieldRef = useRef<HTMLDivElement | null>(null);
  const cancelBtnRef = useRef<HTMLButtonElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef<boolean>(false);

  useEffect(() => {
    if (dropdownRef.current) dropdownRef.current.inert = searchOpen;
    if (lupaBtnRef.current) lupaBtnRef.current.inert = searchOpen;
    if (searchFieldRef.current) searchFieldRef.current.inert = !searchOpen;
    if (cancelBtnRef.current) cancelBtnRef.current.inert = !searchOpen;

    if (searchOpen && !wasOpenRef.current) {
      searchInputRef.current?.focus({ preventScroll: true });
    } else if (!searchOpen && wasOpenRef.current) {
      searchInputRef.current?.blur();
    }
    wasOpenRef.current = searchOpen;
  }, [searchOpen]);

  return (
    <header className="flex flex-col pb-2.5">
      <h1 className="text-ios-large-title font-bold tracking-tight text-ink-primary mb-3.5">
        {messages.title}
      </h1>

      {/* Animated Segmented Control: Todas | Teoria | Lab */}
      <div
        role="group"
        aria-label="Filtrar por tipo"
        className="seg-track grid-cols-3 w-full"
        style={
          {
            "--seg-count": 3,
            "--i": FILTER_INDEX[componentFilter],
          } as React.CSSProperties
        }
      >
        <span aria-hidden="true" className="seg-thumb" />

        <button
          type="button"
          aria-pressed={componentFilter === "all"}
          onClick={() => onComponentFilterChange("all")}
          className={`seg-btn min-w-0 min-h-[44px] rounded-[9px] text-ios-subhead flex items-center justify-center cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 ${
            componentFilter === "all"
              ? "text-brand-action font-semibold"
              : "text-ink-secondary font-normal hover:text-ink-primary"
          }`}
        >
          {messages.filters.all}
        </button>

        <button
          type="button"
          aria-pressed={componentFilter === "theory"}
          onClick={() => onComponentFilterChange("theory")}
          className={`seg-btn min-w-0 min-h-[44px] rounded-[9px] text-ios-subhead flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 ${
            componentFilter === "theory"
              ? "text-brand-action font-semibold"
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
          className={`seg-btn min-w-0 min-h-[44px] rounded-[9px] text-ios-subhead flex items-center justify-center gap-1.5 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 ${
            componentFilter === "lab"
              ? "text-brand-action font-semibold"
              : "text-ink-secondary font-normal hover:text-ink-primary"
          }`}
        >
          <Flask aria-hidden="true" className="w-4 h-4 shrink-0" weight="regular" />
          <span>{messages.filters.lab}</span>
        </button>
      </div>

      {/* Filter Row: Course Picker Trigger + 56px Lupa (expands left via clip-path) */}
      <div className={`lupa-row mt-3 ${searchOpen ? "is-open" : ""}`}>
        <button
          ref={dropdownRef}
          type="button"
          aria-label={messages.filters.courseFilterAria}
          aria-haspopup="dialog"
          aria-expanded={coursePickerOpen}
          aria-hidden={searchOpen || undefined}
          onClick={onOpenCoursePicker}
          className="lupa-dd bg-surface-inset px-3.5 flex items-center justify-between gap-2 text-ios-subhead font-medium text-ink-primary cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
        >
          <span className="truncate">{selectedCourseLabel}</span>
          <CaretDown
            aria-hidden="true"
            className="w-4 h-4 text-ink-primary shrink-0"
            weight="regular"
          />
        </button>

        <button
          ref={lupaBtnRef}
          type="button"
          aria-label={messages.filters.searchAria}
          aria-expanded={searchOpen}
          aria-hidden={searchOpen || undefined}
          onClick={onOpenSearch}
          className="lupa-lp bg-surface-inset flex items-center justify-center text-ink-primary cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2"
        >
          <MagnifyingGlass aria-hidden="true" className="w-5 h-5" weight="regular" />
        </button>

        <div
          ref={searchFieldRef}
          aria-hidden={!searchOpen || undefined}
          className="lupa-sf"
        >
          <div className="lupa-sf-inner relative">
            <MagnifyingGlass
              aria-hidden="true"
              className="w-4 h-4 text-ink-secondary pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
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
              className="h-full w-full bg-transparent pl-10 pr-3.5 text-ios-subhead text-ink-primary placeholder:text-ink-secondary outline-none"
            />
          </div>
        </div>

        <button
          ref={cancelBtnRef}
          type="button"
          aria-hidden={!searchOpen || undefined}
          onClick={onCancelSearch}
          className="lupa-cn min-h-[44px] text-ios-subhead font-semibold text-brand-action hover:opacity-80 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-action focus-visible:outline-offset-2 rounded-lg"
        >
          {messages.filters.cancelSearch}
        </button>
      </div>
    </header>
  );
}
