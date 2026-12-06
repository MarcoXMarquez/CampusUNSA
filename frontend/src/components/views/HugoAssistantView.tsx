"use client";

import { CaretLeft } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import { HugoChat } from "@/components/views/HugoChat";
import { LostFoundView } from "@/components/views/LostFoundView";
import { ProcedureGuide } from "@/components/views/ProcedureGuide";
import { RegulationsView } from "@/components/views/RegulationsView";
import { SecretarialTickets } from "@/components/views/SecretarialTickets";
import { useVisualViewport } from "@/hooks/useVisualViewport";
import { hugoMessages } from "@/lib/messages/hugo-messages";
import { secretarialTicketMessages as ticketMessages } from "@/lib/messages/secretarial-ticket-messages";
import { taskSyncMessages as sync } from "@/lib/messages/task-board-messages";

interface SecretarialViewerProp {
  token: string;
  userId: string;
  staff: boolean;
  isOnline: boolean;
}

interface HugoAssistantViewProps {
  token: string | null;
  isOnline: boolean;
  staff: boolean;
  isKeyboardOpen?: boolean;
  secretarialViewer?: SecretarialViewerProp | null;
  onSignIn: () => void;
}

type Subview =
  | { kind: "guide"; procedureId?: string }
  | { kind: "lost-found" | "sources" }
  | { kind: "secretarial"; initialQuestion?: string };

export function HugoAssistantView({
  token,
  isOnline,
  staff,
  isKeyboardOpen = false,
  secretarialViewer = null,
  onSignIn,
}: HugoAssistantViewProps) {
  const [subview, setSubview] = useState<Subview | null>(null);
  const [hasReturned, setHasReturned] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const previousControl = useRef<HTMLElement | null>(null);
  const restoreFocus = useRef(false);
  const { viewportHeight, viewportTop } = useVisualViewport(
    isKeyboardOpen && !subview
  );
  const pinnedToViewport = !subview && isKeyboardOpen && viewportHeight !== null;

  useEffect(() => {
    if (pinnedToViewport && typeof window !== "undefined") {
      window.scrollTo?.(0, 0);
    }
  }, [pinnedToViewport, viewportTop]);

  function openSubview(next: Subview): void {
    const previous = document.activeElement;
    previousControl.current = previous instanceof HTMLElement && previous !== document.body ? previous : null;
    setSubview(next);
  }

  function closeSubview(): void {
    restoreFocus.current = true;
    setHasReturned(true);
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
      <section
        hidden={Boolean(subview)}
        data-motion-enter={!subview && hasReturned ? "pop" : undefined}
        style={
          pinnedToViewport
            ? { top: `${viewportTop}px`, height: `${viewportHeight}px` }
            : undefined
        }
        className={
          subview
            ? "hidden"
            : pinnedToViewport
            ? "fixed inset-x-0 z-30 flex flex-col bg-canvas text-ink-primary"
            : "flex h-dvh w-full flex-col bg-canvas text-ink-primary"
        }
      >
        <header
          className={`mx-auto w-full max-w-md shrink-0 px-5 ${
            isKeyboardOpen
              ? "pt-[calc(env(safe-area-inset-top,0px)+0.5rem)] pb-1"
              : "pt-[calc(env(safe-area-inset-top,0px)+1.5rem)] pb-2"
          }`}
        >
          <h1 ref={heading} tabIndex={-1} className="text-ios-large-title font-extrabold tracking-tight">
            {sync.hugoTitle}
          </h1>
        </header>
        <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col px-5">
          <HugoChat
            token={token}
            isOnline={isOnline}
            isKeyboardOpen={isKeyboardOpen}
            onSignIn={onSignIn}
            onOpenGuide={(procedureId) => openSubview({ kind: "guide", procedureId })}
            onOpenLostFound={() => openSubview({ kind: "lost-found" })}
            onOpenSecretarial={(initialQuestion) => openSubview({ kind: "secretarial", initialQuestion })}
            onOpenSources={staff && token ? () => openSubview({ kind: "sources" }) : undefined}
          />
        </div>
      </section>

      {subview && (
        <div key={subview.kind} data-motion-enter="push">
          {subview?.kind === "guide" && (
            <ProcedureGuide isOnline={isOnline} onBack={closeSubview} initialProcedureId={subview.procedureId} />
          )}
          {subview?.kind === "lost-found" && (
            <LostFoundView token={token} isOnline={isOnline} onBack={closeSubview} onSignIn={onSignIn} />
          )}
          {subview?.kind === "sources" && staff && token && (
            <RegulationsView token={token} isOnline={isOnline} onBack={closeSubview} onSignIn={onSignIn} />
          )}
          {subview?.kind === "secretarial" &&
            (secretarialViewer ? (
              <SecretarialTickets
                key={secretarialViewer.userId}
                {...secretarialViewer}
                backLabel={ticketMessages.backToHugo}
                initialDescription={subview.initialQuestion}
                onExit={closeSubview}
                onReconnect={onSignIn}
              />
            ) : (
              <section className="min-h-dvh w-full bg-canvas px-5 pt-6 pb-dock-content text-ink-primary">
                <div className="mx-auto w-full max-w-md space-y-4">
                  <button
                    type="button"
                    onClick={closeSubview}
                    className="interactive-surface -ml-2 inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-ios-subhead font-semibold text-brand-action"
                  >
                    <CaretLeft size={18} weight="bold" aria-hidden="true" />
                    <span>{ticketMessages.backToHugo}</span>
                  </button>
                  <h1 className="text-ios-large-title font-extrabold tracking-tight">
                    {ticketMessages.studentTitle}
                  </h1>
                  <div className="space-y-4 rounded-2xl border border-subtle bg-surface-card p-4">
                    <p className="text-ios-subhead text-ink-secondary">
                      {hugoMessages.secretarialSignInPrompt}
                    </p>
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="interactive-cta inline-flex min-h-11 w-full items-center justify-center rounded-full bg-brand-cta px-4 py-2 text-ios-subhead font-semibold text-white"
                    >
                      {hugoMessages.signIn}
                    </button>
                  </div>
                </div>
              </section>
            ))}
        </div>
      )}
    </>
  );
}
