"use client";

import { BookOpen, CaretRight, Package } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { HugoChat } from "@/components/views/HugoChat";
import { LostFoundView } from "@/components/views/LostFoundView";
import { ProcedureGuide } from "@/components/views/ProcedureGuide";
import { RegulationsView } from "@/components/views/RegulationsView";
import { lostFoundMessages as lostFound } from "@/lib/messages/lost-found-messages";
import { procedureGuideMessages as guide } from "@/lib/messages/procedure-guide-messages";
import { regulationsMessages as regulations } from "@/lib/messages/regulations-messages";
import { taskSyncMessages as sync } from "@/lib/messages/task-board-messages";

interface HugoAssistantViewProps {
  token: string | null;
  isOnline: boolean;
  staff: boolean;
  onSignIn: () => void;
}

type Subview = { kind: "guide"; procedureId?: string } | { kind: "lost-found" | "sources" };

const row = "interactive-surface flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left";

export function HugoAssistantView({ token, isOnline, staff, onSignIn }: HugoAssistantViewProps) {
  const [subview, setSubview] = useState<Subview | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousControl = useRef<HTMLElement | null>(null);
  const restoreFocus = useRef(false);

  function openSubview(next: Subview): void {
    const previous = document.activeElement;
    previousControl.current = previous instanceof HTMLElement && previous !== document.body ? previous : null;
    setSubview(next);
  }

  function closeSubview(): void {
    restoreFocus.current = true;
    setSubview(null);
  }

  useEffect(() => {
    if (!subview && restoreFocus.current) {
      restoreFocus.current = false;
      (previousControl.current ?? heading.current)?.focus();
    }
  }, [subview]);

  return (
    <>
      <section hidden={Boolean(subview)} className="min-h-dvh w-full bg-canvas px-5 pt-6 pb-dock-content text-ink-primary">
        <div className="mx-auto w-full max-w-md space-y-4">
          <h1 ref={heading} tabIndex={-1} className="text-ios-large-title font-extrabold tracking-tight">
            {sync.hugoTitle}
          </h1>
          <HugoChat token={token} isOnline={isOnline} onSignIn={onSignIn}
            onOpenGuide={(procedureId) => openSubview({ kind: "guide", procedureId })} />
          <div className="divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface-card">
            <button type="button" className={row} aria-label={guide.launcher}
              onClick={() => openSubview({ kind: "guide" })}>
              <BookOpen aria-hidden="true" className="shrink-0 text-brand-action" size={22} />
              <span className="min-w-0 flex-1">
                <span className="block text-ios-subhead font-semibold">{guide.title}</span>
                <span className="line-clamp-2 text-ios-footnote text-ink-secondary">{guide.description}</span>
              </span>
              <CaretRight aria-hidden="true" className="shrink-0 text-ink-muted" size={16} />
            </button>
            <button type="button" className={row} onClick={() => openSubview({ kind: "lost-found" })}>
              <Package aria-hidden="true" className="shrink-0 text-brand-action" size={22} />
              <span className="min-w-0 flex-1">
                <span className="block text-ios-subhead font-semibold">{lostFound.title}</span>
                <span className="line-clamp-2 text-ios-footnote text-ink-secondary">{lostFound.launcherDescription}</span>
              </span>
              <CaretRight aria-hidden="true" className="shrink-0 text-ink-muted" size={16} />
            </button>
            {staff && token && (
              <button type="button" className={row} onClick={() => openSubview({ kind: "sources" })}>
                <BookOpen aria-hidden="true" className="shrink-0 text-brand-action" size={22} />
                <span className="min-w-0 flex-1 text-ios-subhead font-semibold">{regulations.library}</span>
                <CaretRight aria-hidden="true" className="shrink-0 text-ink-muted" size={16} />
              </button>
            )}
          </div>
        </div>
      </section>
      {subview?.kind === "guide" &&
        <ProcedureGuide isOnline={isOnline} onBack={closeSubview} initialProcedureId={subview.procedureId} />}
      {subview?.kind === "lost-found" &&
        <LostFoundView token={token} isOnline={isOnline} onBack={closeSubview} onSignIn={onSignIn} />}
      {subview?.kind === "sources" && staff && token &&
        <RegulationsView token={token} isOnline={isOnline} onBack={closeSubview} onSignIn={onSignIn} />}
    </>
  );
}
