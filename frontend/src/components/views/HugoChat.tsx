"use client";

import { ArrowSquareOut, PaperPlaneTilt } from "@phosphor-icons/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ApiRequestError, queryRegulations, type RegulationAnswer } from "@/lib/api-client";
import { findHugoEvidence, type HugoEvidence } from "@/lib/hugo-evidence";
import { hugoMessages as m } from "@/lib/messages/hugo-messages";
import { regulationsMessages as regulations } from "@/lib/messages/regulations-messages";

type Turn = {
  id: number;
  question: string;
  reply?: HugoEvidence;
  status: "pending" | "answered" | "not-found" | "offline" | "sign-in" | "expired" | "error";
};

interface HugoChatProps {
  token: string | null;
  isOnline: boolean;
  onSignIn: () => void;
  onOpenGuide?: (procedureId: string) => void;
}

const outline = "interactive-surface inline-flex min-h-11 items-center rounded-xl border border-control px-3 py-2 text-ios-footnote font-semibold text-brand-action";

function indexedReply(response: RegulationAnswer): HugoEvidence | undefined {
  const { citation, answer, status } = response;
  if (status !== "answered" || !citation || !answer?.trim()) return undefined;
  const url = new URL(citation.source_url);
  if (url.protocol !== "https:" || url.username || url.password ||
      (url.hostname !== "unsa.edu.pe" && !url.hostname.endsWith(".unsa.edu.pe"))) {
    return undefined;
  }
  url.hash = "page=" + citation.page;
  return {
    heading: citation.title,
    paragraphs: [answer],
    links: [{ label: regulations.citation(citation.article, citation.resolution, citation.page), url: url.href }],
  };
}

export function HugoChat({ token, isOnline, onSignIn, onOpenGuide }: HugoChatProps) {
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const nextId = useRef(1);
  const procedureContext = useRef<string>();
  const request = useRef<AbortController>();
  const log = useRef<HTMLDivElement>(null);
  const latestMessage = useRef<HTMLDivElement>(null);
  const lastTurn = turns.at(-1);
  const pending = lastTurn?.status === "pending";

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (log.current && latestMessage.current) log.current.scrollTop = latestMessage.current.offsetTop;
  }, [turns]);

  function replaceTurn(id: number, patch: Pick<Turn, "status" | "reply">): void {
    setTurns((previous) => previous.map((turn) => turn.id === id ? { ...turn, ...patch } : turn));
  }

  async function getReply(turn: Turn): Promise<void> {
    const local = findHugoEvidence(turn.question, procedureContext.current);
    if (local && (local.procedureId || !isOnline || !token)) {
      procedureContext.current = local.procedureId;
      replaceTurn(turn.id, { status: "answered", reply: local });
      return;
    }

    procedureContext.current = undefined;
    if (!isOnline || !token) {
      replaceTurn(turn.id, { status: isOnline ? "sign-in" : "offline" });
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    try {
      const official = await queryRegulations(token, turn.question, controller.signal);
      const reply = indexedReply(official) ?? local;
      if (!controller.signal.aborted) {
        replaceTurn(turn.id, reply ? { status: "answered", reply } : { status: "not-found" });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const expired = error instanceof ApiRequestError && error.status === 401;
        replaceTurn(turn.id, { status: expired ? "expired" : local ? "answered" : "error", reply: local ?? undefined });
      }
    } finally {
      if (request.current === controller) request.current = undefined;
    }
  }

  function send(value: string): void {
    const question = value.trim();
    if (question.length < 5 || question.length > 500 || pending || request.current) return;
    const turn: Turn = { id: nextId.current++, question, status: "pending" };
    setDraft("");
    setTurns((previous) => [...previous.slice(-19), turn]);
    void getReply(turn);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    send(draft);
  }

  return (
    <section aria-labelledby="hugo-chat-heading" className="min-w-0 space-y-3 rounded-2xl border border-subtle bg-surface-card p-4">
      <h2 id="hugo-chat-heading" className="text-ios-title-3 font-bold">{m.chatTitle}</h2>
      {!isOnline && <p role="status" className="text-ios-footnote text-ink-secondary">{m.offline}</p>}
      <div ref={log} role="log" aria-label={m.transcript} aria-relevant="additions text"
        tabIndex={turns.length ? 0 : undefined}
        className="relative max-h-[min(52dvh,32rem)] space-y-3 overflow-y-auto overscroll-contain focus-visible:outline-offset-2">
        <div className="rounded-2xl bg-surface-inset px-3 py-2.5 text-ios-subhead text-ink-primary">
          <span className="sr-only">{m.assistant}</span>
          {m.introduction}
        </div>
        {turns.map((turn) => (
          <div className="space-y-2" key={turn.id} ref={turn.id === lastTurn?.id ? latestMessage : undefined}>
            <p className="ml-auto w-fit max-w-[90%] break-words rounded-2xl bg-surface-hero px-3 py-2.5 text-ios-subhead">
              <span className="sr-only">{m.student}</span>
              <span>{turn.question}</span>
            </p>
            <div className="min-w-0 space-y-2 rounded-2xl bg-surface-inset px-3 py-2.5 text-ios-subhead">
              <span className="sr-only">{m.assistant}</span>
              {turn.status === "pending" && (
                <div role="status" aria-label={m.thinking} className="space-y-2 py-2 motion-safe:animate-pulse">
                  <span className="block h-3 w-3/4 rounded-full bg-border-control" aria-hidden="true" />
                  <span className="block h-3 w-1/2 rounded-full bg-border-control" aria-hidden="true" />
                </div>
              )}
              {turn.reply && (
                <>
                  {turn.reply.heading && <h3 className="line-clamp-2 break-words font-semibold">{turn.reply.heading}</h3>}
                  {turn.reply.paragraphs.map((paragraph, index) => (
                    <p className="whitespace-pre-line break-words" key={index}>{paragraph}</p>
                  ))}
                  <ul aria-label={m.sources} className="divide-y divide-subtle">
                    {turn.reply.links.map(({ label, url }) => (
                      <li key={url}>
                        <a className="interactive-surface flex min-h-11 min-w-0 items-center gap-2 rounded-lg text-ios-footnote font-semibold text-brand-action"
                          href={url} target="_blank" rel="noopener noreferrer">
                          <ArrowSquareOut aria-hidden="true" className="shrink-0" size={16} />
                          <span className="line-clamp-2 break-words">{label}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                  {turn.reply.procedureId && onOpenGuide && (
                    <button type="button" className={outline} onClick={() => onOpenGuide(turn.reply?.procedureId ?? "")}>
                      {m.guidance}
                    </button>
                  )}
                </>
              )}
              {turn.status === "not-found" && <p>{m.noEvidence}</p>}
              {turn.status === "offline" && <p>{m.noOfflineEvidence}</p>}
              {turn.status === "sign-in" && <p>{m.signInForMore}</p>}
              {turn.status === "expired" && <p role="alert">{m.expired}</p>}
              {turn.status === "error" && <p role="alert">{m.unavailable}</p>}
              {(turn.status === "sign-in" || turn.status === "expired") && isOnline && (
                <button type="button" className={outline} onClick={onSignIn}>{m.signIn}</button>
              )}
              {turn.status === "error" && turn.id === lastTurn?.id && isOnline && (
                <button type="button" className={outline} onClick={() => {
                  if (request.current) return;
                  replaceTurn(turn.id, { status: "pending" });
                  void getReply(turn);
                }}>{m.retry}</button>
              )}
            </div>
          </div>
        ))}
      </div>
      {turns.length === 0 && (
        <ul className="flex flex-wrap gap-2">
          {m.suggestions.map((question) => (
            <li key={question}>
              <button type="button" className={outline} onClick={() => send(question)}>{question}</button>
            </li>
          ))}
        </ul>
      )}
      <form className="flex min-w-0 items-end gap-2" onSubmit={submit}>
        <label htmlFor="hugo-question" className="sr-only">{m.question}</label>
        <textarea id="hugo-question" rows={2} maxLength={500} value={draft} placeholder={m.placeholder}
          className="min-h-11 min-w-0 flex-1 resize-none rounded-xl border border-control bg-surface-inset px-3 py-2 text-ios-body text-ink-primary placeholder:text-ink-muted"
          onChange={(event) => setDraft(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              send(draft);
            }
          }} />
        <button type="submit" aria-label={m.send} data-keep-keyboard="true" disabled={pending || draft.trim().length < 5}
          className="interactive-cta flex size-11 shrink-0 items-center justify-center rounded-xl bg-brand-cta text-white disabled:opacity-50">
          <PaperPlaneTilt size={21} weight="fill" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
