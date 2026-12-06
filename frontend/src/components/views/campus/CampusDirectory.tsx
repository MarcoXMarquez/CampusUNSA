"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CaretLeft,
  CaretRight,
  Copy,
  MagnifyingGlass,
  MapPin,
  NavigationArrow,
  X,
} from "@phosphor-icons/react";
import { CAMPUSES, SCHOOLS, type CampusId, type MapSelection, type School } from "@/lib/campus-directory";
import { campusMessages as messages } from "@/lib/messages/campus-messages";
import { useModalOverlayLock } from "@/hooks/useModalOverlayLock";
import { ModalPortal } from "@/components/sheets/ModalPortal";
import { CampusMap } from "./CampusMap";

const campuses: readonly CampusId[] = ["engineering", "biomedical", "social"];

const CAMPUS_ACCENT_VAR: Record<CampusId, string> = {
  engineering: "var(--course-accent-1)",
  biomedical: "var(--course-accent-4)",
  social: "var(--course-accent-3)",
};

function searchable(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-PE");
}

const schoolIndex = SCHOOLS.map((school) => ({
  school,
  text: searchable([school.name, school.faculty, school.address, school.aliases].join(" ")),
}));

const CAMPUS_COUNTS: Record<CampusId, number> = {
  engineering: SCHOOLS.filter((s) => s.campus === "engineering").length,
  biomedical: SCHOOLS.filter((s) => s.campus === "biomedical").length,
  social: SCHOOLS.filter((s) => s.campus === "social").length,
};

export function CampusDirectory({ isOnline, onBack }: { isOnline: boolean; onBack: () => void }) {
  const [filter, setFilter] = useState<CampusId | null>(null);
  const [query, setQuery] = useState("");
  const [school, setSchool] = useState<School | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [directionsOpen, setDirectionsOpen] = useState(false);

  const heading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useModalOverlayLock(directionsOpen);

  useEffect(() => {
    heading.current?.focus();
    return () => {
      if (copyTimer.current) {
        clearTimeout(copyTimer.current);
      }
    };
  }, []);

  const selectCampus = useCallback((campus: CampusId | null) => {
    setFilter(campus);
    setSchool(null);
  }, []);

  const toggleSchool = (entry: School) => {
    setSchool((current) => (current?.id === entry.id ? null : entry));
  };

  const handleCopyAddress = async (entry: School) => {
    try {
      await navigator.clipboard?.writeText(entry.address);
    } catch {
      // Clipboard may be unavailable in restricted contexts; still give feedback gracefully.
    }
    setCopiedId(entry.id);
    if (copyTimer.current) {
      clearTimeout(copyTimer.current);
    }
    copyTimer.current = setTimeout(() => setCopiedId(null), 1400);
  };

  const words = searchable(query).split(/\s+/).filter(Boolean);
  const results = useMemo(
    () =>
      schoolIndex
        .filter(
          ({ school: entry, text }) =>
            (!filter || entry.campus === filter) && words.every((word) => text.includes(word)),
        )
        .map(({ school: entry }) => entry),
    [filter, words],
  );

  const activeSchool = useMemo(
    () => (school && results.some((item) => item.id === school.id) ? school : null),
    [school, results],
  );

  const activeCampus = activeSchool ? activeSchool.campus : filter;
  const campusInfo = activeCampus ? CAMPUSES[activeCampus] : null;
  const target = useMemo<MapSelection | null>(() => {
    const point = activeSchool?.point ?? campusInfo?.point;
    const label = activeSchool?.name ?? campusInfo?.name;
    return point && label ? { point, label, campus: activeCampus ?? undefined } : null;
  }, [activeCampus, campusInfo, activeSchool]);

  const groupedResults = useMemo(
    () =>
      campuses
        .map((campusId) => ({
          campusId,
          items: results.filter((entry) => entry.campus === campusId),
        }))
        .filter((group) => group.items.length > 0),
    [results],
  );

  const searchBar = (
    <div
      className={`flex h-11 items-center gap-2 rounded-[14px] px-3 text-ink-secondary focus-within:ring-2 focus-within:ring-brand-action ${
        isOnline
          ? "campus-glass shadow-layer-raised"
          : "border border-subtle bg-surface-inset/70"
      }`}
    >
      <label htmlFor="school-search" className="sr-only">
        {messages.search}
      </label>
      <MagnifyingGlass aria-hidden="true" className="shrink-0" size={20} />
      <input
        ref={searchInput}
        id="school-search"
        type="search"
        value={query}
        placeholder={messages.placeholder}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
        className="h-full w-full min-w-0 appearance-none bg-transparent text-ios-callout text-ink-primary outline-none placeholder:text-ink-secondary [&::-webkit-search-cancel-button]:appearance-none"
      />
      {query && (
        <button
          type="button"
          aria-label={messages.clear}
          onClick={() => {
            setQuery("");
            searchInput.current?.focus();
          }}
          className="interactive-surface -mr-2 grid min-h-[44px] min-w-[44px] place-items-center rounded-xl text-ink-secondary cursor-pointer"
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <div className="safe-areas mx-auto flex h-dvh w-full max-w-md flex-col overflow-hidden bg-canvas text-ink-primary">
      <div className="flex items-center px-2 pt-2">
        <button
          type="button"
          onClick={onBack}
          aria-label={messages.back}
          className="interactive-surface inline-flex min-h-[44px] items-center gap-0.5 rounded-xl px-1.5 text-ios-body text-brand-action cursor-pointer"
        >
          <CaretLeft size={20} weight="bold" aria-hidden="true" />
          <span>{messages.backShort}</span>
        </button>
      </div>

      <h1
        ref={heading}
        tabIndex={-1}
        className="px-5 pb-3 text-ios-large-title font-extrabold tracking-tight text-ink-primary outline-none"
      >
        {messages.title}
      </h1>

      <section aria-label={messages.location} className="mx-4 shrink-0">
        {isOnline ? (
          <div className="relative h-[272px] overflow-hidden rounded-[24px] border border-subtle bg-surface-inset">
            <CampusMap selected={target} onSelectCampus={selectCampus} />
            <div className="absolute left-2.5 right-2.5 top-2.5 z-[600]">{searchBar}</div>
          </div>
        ) : (
          <div className="space-y-2.5 rounded-[24px] border border-subtle bg-surface-card p-3">
            {searchBar}
            <p role="status" className="px-1 text-ios-subhead text-ink-secondary">
              {messages.offline}
            </p>
          </div>
        )}
      </section>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-dock-content">
        <div
          role="group"
          aria-label={messages.filter}
          className="sticky top-0 z-10 flex gap-2 overflow-x-auto bg-canvas py-3"
        >
          <button
            type="button"
            aria-pressed={filter === null}
            onClick={() => selectCampus(null)}
            className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-ios-subhead font-semibold transition-colors cursor-pointer ${
              filter === null
                ? "border-brand-cta bg-brand-cta text-white"
                : "interactive-surface border-subtle bg-surface-card text-ink-primary"
            }`}
          >
            <span>{messages.all}</span>
            <span
              className={`text-ios-caption-1 font-semibold tabular-nums ${
                filter === null ? "text-white/80" : "text-ink-secondary"
              }`}
            >
              {SCHOOLS.length}
            </span>
          </button>

          {campuses.map((id) => {
            const pressed = filter === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={pressed}
                onClick={() => selectCampus(id)}
                className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full border px-4 text-ios-subhead font-semibold transition-colors cursor-pointer ${
                  pressed
                    ? "border-brand-cta bg-brand-cta text-white"
                    : "interactive-surface border-subtle bg-surface-card text-ink-primary"
                }`}
              >
                <span>{CAMPUSES[id].name}</span>
                <span
                  className={`text-ios-caption-1 font-semibold tabular-nums ${
                    pressed ? "text-white/80" : "text-ink-secondary"
                  }`}
                >
                  {CAMPUS_COUNTS[id]}
                </span>
              </button>
            );
          })}
        </div>

        <section aria-label={messages.results}>
          {groupedResults.length > 0 ? (
            <div className="space-y-4">
              {groupedResults.map(({ campusId, items }) => (
                <div key={campusId}>
                  <h2 className="mb-2 mt-1 flex items-center gap-2 px-1 text-ios-footnote font-bold uppercase tracking-wider text-ink-secondary">
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: CAMPUS_ACCENT_VAR[campusId] }}
                    />
                    <span>{CAMPUSES[campusId].name}</span>
                  </h2>
                  <ul className="divide-y divide-subtle overflow-hidden rounded-[20px] border border-subtle bg-surface-card">
                    {items.map((entry) => {
                      const isSelected = activeSchool?.id === entry.id;
                      return (
                        <li
                          key={entry.id}
                          className={
                            isSelected ? "bg-brand-action/10 dark:bg-brand-action/15" : undefined
                          }
                        >
                          <button
                            type="button"
                            aria-expanded={isSelected}
                            onClick={() => toggleSchool(entry)}
                            className="interactive-surface flex min-h-[64px] w-full min-w-0 items-center gap-3 px-4 py-2.5 text-left cursor-pointer"
                          >
                            <span className="min-w-0 flex-1">
                              <span className="block break-words text-ios-callout font-bold leading-snug text-ink-primary">
                                {entry.name}
                              </span>
                              {!isSelected && (
                                <span className="mt-0.5 block truncate text-ios-footnote text-ink-secondary">
                                  {entry.address}
                                </span>
                              )}
                            </span>
                            {isSelected ? (
                              <MapPin
                                size={22}
                                aria-hidden="true"
                                className="shrink-0 text-brand-action"
                              />
                            ) : (
                              <CaretRight
                                size={18}
                                weight="bold"
                                aria-hidden="true"
                                className="shrink-0 text-ink-secondary"
                              />
                            )}
                          </button>

                          {isSelected && (
                            <div className="px-4 pb-3.5 text-ios-subhead text-ink-secondary">
                              <div className="mb-3 flex items-start gap-2">
                                <MapPin
                                  size={18}
                                  aria-hidden="true"
                                  className="mt-0.5 shrink-0 text-ink-secondary"
                                />
                                <div className="min-w-0">
                                  <p className="break-words leading-snug text-ink-secondary">
                                    {entry.address}
                                  </p>
                                  <p className="mt-0.5 text-ios-caption-1 text-ink-muted">
                                    {!entry.point
                                      ? messages.campusReference
                                      : messages.addressReference}
                                  </p>
                                </div>
                              </div>
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={() => setDirectionsOpen(true)}
                                  className="interactive-cta inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-brand-cta px-2.5 text-ios-footnote font-bold text-white cursor-pointer"
                                >
                                  <NavigationArrow size={16} aria-hidden="true" className="shrink-0" />
                                  <span>{messages.directions}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleCopyAddress(entry)}
                                  className="interactive-surface inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-surface-inset/80 px-2.5 text-ios-footnote font-bold text-ink-primary cursor-pointer"
                                >
                                  <Copy size={16} aria-hidden="true" className="shrink-0" />
                                  <span>
                                    {copiedId === entry.id
                                      ? messages.copiedAddress
                                      : messages.copyAddress}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <p role="status" className="px-4 py-10 text-center text-ios-subhead text-ink-secondary">
              {messages.empty}
            </p>
          )}
        </section>
      </div>

      {directionsOpen && (
        <ModalPortal>
          <div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 backdrop-blur-sm dark:bg-black/75 sm:items-center"
            onClick={() => setDirectionsOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="campus-directions-placeholder-title"
              onClick={(event) => event.stopPropagation()}
              className="w-full max-w-md space-y-4 rounded-2xl border border-subtle bg-surface-sheet p-5 text-ink-primary shadow-layer-overlay"
            >
              <div>
                <h2
                  id="campus-directions-placeholder-title"
                  className="text-ios-headline font-bold text-ink-primary"
                >
                  {messages.directions}
                </h2>
                <p className="mt-2 text-ios-subhead leading-relaxed text-ink-secondary">
                  {messages.directionsPlaceholder}
                </p>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setDirectionsOpen(false)}
                  className="interactive-cta min-h-[44px] rounded-xl bg-brand-cta px-4 py-2 text-ios-caption-1 font-semibold text-white cursor-pointer"
                >
                  {messages.close}
                </button>
              </div>
            </div>
          </div>
        </ModalPortal>
      )}
    </div>
  );
}
