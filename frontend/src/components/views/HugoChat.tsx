"use client";

import { useOverlayMotion } from "@/hooks/useOverlayMotion";
import {
  ArrowSquareOut,
  ArrowUp,
  ArrowUpLeft,
  BookOpen,
  Books,
  EnvelopeSimple,
  FileText,
  Package,
  Plus,
} from "@phosphor-icons/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ApiRequestError,
  queryRegulations,
  type RegulationAnswer,
  type RegulationHistoryTurn,
} from "@/lib/api-client";
import { findHugoEvidence, type HugoEvidence } from "@/lib/hugo-evidence";
import { getMotionScale } from "@/lib/motion-helpers";
import { hugoMessages as m } from "@/lib/messages/hugo-messages";
import { lostFoundMessages as lostFound } from "@/lib/messages/lost-found-messages";
import { procedureGuideMessages as guide } from "@/lib/messages/procedure-guide-messages";
import { regulationsMessages as regulations } from "@/lib/messages/regulations-messages";
import { HugoPenguinIcon } from "./hugo/HugoPenguinIcon";

type Turn = {
  id: number;
  question: string;
  reply?: HugoEvidence;
  status:
    | "pending"
    | "answered"
    | "not-found"
    | "offline"
    | "sign-in"
    | "expired"
    | "error";
};

interface HugoChatProps {
  token: string | null;
  isOnline: boolean;
  isKeyboardOpen?: boolean;
  onSignIn: () => void;
  onOpenGuide?: (procedureId?: string) => void;
  onOpenLostFound?: () => void;
  onOpenSecretarial?: (question?: string) => void;
  onOpenSources?: () => void;
}

const EASE_IOS = "cubic-bezier(0.32, 0.72, 0, 1)";
const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";

const outline =
  "interactive-surface inline-flex min-h-11 items-center rounded-xl border border-control px-3 py-2 text-ios-footnote font-semibold text-brand-action";
const menuItemClass =
  "interactive-surface flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left text-ios-subhead font-medium text-ink-primary";

function indexedReply(response: RegulationAnswer): HugoEvidence | undefined {
  const { citation, answer, status, source_path } = response;
  if (status !== "answered" || !answer?.trim()) return undefined;
  if (!citation) {
    if (source_path === "fast_path") {
      return { paragraphs: [answer], links: [] };
    }
    return undefined;
  }
  const url = new URL(citation.source_url);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.hostname !== "unsa.edu.pe" && !url.hostname.endsWith(".unsa.edu.pe"))
  ) {
    return undefined;
  }
  url.hash = "page=" + citation.page;
  return {
    heading: citation.title,
    paragraphs: [answer],
    links: [
      {
        label: regulations.citation(
          citation.article,
          citation.resolution,
          citation.page
        ),
        url: url.href,
      },
    ],
  };
}

export function HugoChat({
  token,
  isOnline,
  isKeyboardOpen = false,
  onSignIn,
  onOpenGuide,
  onOpenLostFound,
  onOpenSecretarial,
  onOpenSources,
}: HugoChatProps) {
  const [draft, setDraft] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [ghostIndex, setGhostIndex] = useState(0);
  const [inputFocused, setInputFocused] = useState(false);

  const menuMotion = useOverlayMotion(menuOpen);
  const nextId = useRef(1);
  const procedureContext = useRef<string>();
  const request = useRef<AbortController>();
  const log = useRef<HTMLDivElement>(null);
  const latestMessage = useRef<HTMLDivElement>(null);
  const menuContainer = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const ghostTextRef = useRef<HTMLSpanElement>(null);

  const lastTurn = turns.at(-1);
  const pending = lastTurn?.status === "pending";
  const hasTools = Boolean(
    onOpenGuide || onOpenLostFound || onOpenSecretarial || onOpenSources
  );

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (log.current && latestMessage.current) {
      log.current.scrollTop = latestMessage.current.offsetTop;
    }
  }, [turns]);

  useEffect(() => {
    if (isKeyboardOpen && log.current) {
      log.current.scrollTop = log.current.scrollHeight;
    }
  }, [isKeyboardOpen]);

  useEffect(() => {
    if (draft) return;
    const interval = window.setInterval(() => {
      const nextIndex = (ghostIndex + 1) % m.ghostSuggestions.length;
      const scale = getMotionScale();
      const ghostEl = ghostTextRef.current;

      if (scale === 0 || !ghostEl || typeof ghostEl.animate !== "function") {
        setGhostIndex(nextIndex);
        return;
      }

      const outAnim = ghostEl.animate(
        [
          { opacity: 1, transform: "translateY(0)" },
          { opacity: 0, transform: "translateY(-6px)" },
        ],
        { duration: 140 * scale, easing: EASE_IN, fill: "forwards" }
      );
      outAnim.onfinish = () => {
        ghostEl.getAnimations?.().forEach((anim) => anim.cancel());
        setGhostIndex(nextIndex);
        requestAnimationFrame(() => {
          ghostTextRef.current?.animate?.(
            [
              { opacity: 0, transform: "translateY(6px)" },
              { opacity: 1, transform: "translateY(0)" },
            ],
            { duration: 200 * scale, easing: EASE_IOS }
          );
        });
      };
    }, 3600);

    return () => window.clearInterval(interval);
  }, [draft, ghostIndex]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        menuContainer.current &&
        event.target instanceof Node &&
        !menuContainer.current.contains(event.target)
      ) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  function replaceTurn(id: number, patch: Pick<Turn, "status" | "reply">): void {
    setTurns((previous) =>
      previous.map((turn) => (turn.id === id ? { ...turn, ...patch } : turn))
    );
  }

  async function getReply(turn: Turn): Promise<void> {
    const local = findHugoEvidence(turn.question, procedureContext.current);
    if (
      local &&
      (local.procedureId || local.links.length === 0 || !isOnline || !token)
    ) {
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
    const recentHistory: RegulationHistoryTurn[] = turns
      .filter(
        (item) =>
          item.id !== turn.id &&
          item.status === "answered" &&
          item.reply?.paragraphs.length
      )
      .slice(-2)
      .flatMap((item) => [
        { role: "student" as const, text: item.question.slice(0, 300) },
        {
          role: "assistant" as const,
          text: (item.reply?.paragraphs[0] ?? "").slice(0, 300),
        },
      ])
      .filter((entry) => entry.text.length > 0);

    try {
      const official =
        recentHistory.length > 0
          ? await queryRegulations(
              token,
              turn.question,
              controller.signal,
              recentHistory
            )
          : await queryRegulations(token, turn.question, controller.signal);
      const reply = indexedReply(official) ?? local;
      if (!controller.signal.aborted) {
        replaceTurn(
          turn.id,
          reply ? { status: "answered", reply } : { status: "not-found" }
        );
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        const expired =
          error instanceof ApiRequestError && error.status === 401;
        replaceTurn(turn.id, {
          status: expired ? "expired" : local ? "answered" : "error",
          reply: local ?? undefined,
        });
      }
    } finally {
      if (request.current === controller) request.current = undefined;
    }
  }

  function send(value: string): void {
    const question = value.trim();
    if (
      question.length < 5 ||
      question.length > 500 ||
      pending ||
      request.current
    )
      return;
    const turn: Turn = { id: nextId.current++, question, status: "pending" };
    setDraft("");
    setMenuOpen(false);
    setTurns((previous) => [...previous.slice(-19), turn]);
    void getReply(turn);
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    send(draft);
  }

  function runMenuAction(action?: () => void): void {
    setMenuOpen(false);
    action?.();
  }

  function applyGhostSuggestion(): void {
    const nextSuggestion = m.ghostSuggestions[ghostIndex];
    if (!nextSuggestion) return;
    setDraft(nextSuggestion);
    inputRef.current?.focus({ preventScroll: true });
  }

  const currentGhost = m.ghostSuggestions[ghostIndex] ?? m.placeholder;

  return (
    <section
      aria-labelledby="hugo-chat-heading"
      className="flex min-h-0 flex-1 flex-col"
    >
      {!isOnline && (
        <p
          role="status"
          className="mb-2 rounded-xl border border-subtle bg-surface-card px-3 py-2 text-ios-footnote text-ink-secondary"
        >
          {m.offline}
        </p>
      )}

      <div
        ref={log}
        role="log"
        aria-label={m.transcript}
        aria-relevant="additions text"
        tabIndex={turns.length ? 0 : undefined}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain focus-visible:outline-offset-2"
      >
        {turns.length === 0 ? (
          <div
            className={`flex min-h-full flex-col items-center justify-center px-5 text-center ${
              isKeyboardOpen ? "pb-2" : "pb-7"
            }`}
          >
            <HugoPenguinIcon
              size={isKeyboardOpen ? 48 : 72}
              className="text-brand-action"
            />
            <h2
              id="hugo-chat-heading"
              className={`${
                isKeyboardOpen ? "mt-2 text-ios-title-2" : "mt-3.5 text-ios-title-1"
              } font-extrabold tracking-tight text-ink-primary`}
            >
              {m.emptyTitle}
            </h2>
            <p className="mt-1 max-w-[26ch] text-ios-callout text-ink-secondary">
              {m.emptySubtitle}
            </p>
          </div>
        ) : (
          <div className="space-y-3.5 py-2">
            <h2 id="hugo-chat-heading" className="sr-only">
              {m.chatTitle}
            </h2>
            {turns.map((turn) => (
              <div
                className="space-y-3.5"
                key={turn.id}
                ref={turn.id === lastTurn?.id ? latestMessage : undefined}
              >
                <p className="hugo-msg-in ml-auto w-fit max-w-[82%] break-words rounded-[20px] rounded-br-[6px] bg-brand-cta px-4 py-2.5 text-ios-callout text-white">
                  <span className="sr-only">{m.student}</span>
                  <span>{turn.question}</span>
                </p>

                <div
                  key={turn.status}
                  className="hugo-msg-in flex max-w-[92%] items-end gap-2.5"
                >
                  <span
                    aria-hidden="true"
                    className="tu-icon-tile flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full text-brand-action"
                  >
                    <HugoPenguinIcon
                      size={24}
                      thinking={turn.status === "pending"}
                    />
                  </span>

                  <div className="min-w-0 w-fit space-y-2.5 rounded-[20px] rounded-bl-[6px] border border-subtle bg-surface-card px-3.5 py-3 text-ios-callout text-ink-primary">
                    <span className="sr-only">{m.assistant}</span>
                    {turn.status === "pending" && (
                      <div
                        role="status"
                        aria-label={m.thinking}
                        className="flex items-center text-ios-subhead text-ink-secondary"
                      >
                        <span>{m.thinkingLabel}</span>
                        <span className="hugo-dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                      </div>
                    )}

                    {turn.reply && (
                      <>
                        {turn.reply.heading && (
                          <h3 className="line-clamp-2 break-words font-semibold">
                            {turn.reply.heading}
                          </h3>
                        )}
                        {turn.reply.paragraphs.map((paragraph, index) => (
                          <p
                            className="whitespace-pre-line break-words leading-snug"
                            key={index}
                          >
                            {paragraph}
                          </p>
                        ))}
                        {turn.reply.links.length > 0 && (
                          <ul
                            aria-label={m.sources}
                            className="flex flex-wrap gap-1.5 pt-0.5"
                          >
                            {turn.reply.links.map(({ label, url }) => (
                              <li key={url}>
                                <a
                                  className="interactive-surface tu-icon-tile inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-[10px] px-3 py-1.5 text-ios-footnote font-semibold text-brand-action"
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <FileText
                                    aria-hidden="true"
                                    className="shrink-0"
                                    size={14}
                                  />
                                  <span className="line-clamp-2 break-words">
                                    {label}
                                  </span>
                                  <ArrowSquareOut
                                    aria-hidden="true"
                                    className="shrink-0 opacity-75"
                                    size={14}
                                  />
                                </a>
                              </li>
                            ))}
                          </ul>
                        )}
                        {turn.reply.procedureId && onOpenGuide && (
                          <button
                            type="button"
                            className={outline}
                            onClick={() =>
                              onOpenGuide(turn.reply?.procedureId)
                            }
                          >
                            {m.guidance}
                          </button>
                        )}
                      </>
                    )}

                    {turn.status === "not-found" && (
                      <>
                        <p>{m.noEvidence}</p>
                        {onOpenSecretarial && (
                          <button
                            type="button"
                            className="interactive-cta inline-flex min-h-11 items-center justify-center rounded-full bg-brand-cta px-4 py-2 text-ios-footnote font-semibold text-white"
                            onClick={() => onOpenSecretarial(turn.question)}
                          >
                            {m.askSecretarial}
                          </button>
                        )}
                      </>
                    )}
                    {turn.status === "offline" && <p>{m.noOfflineEvidence}</p>}
                    {turn.status === "sign-in" && <p>{m.signInForMore}</p>}
                    {turn.status === "expired" && (
                      <p role="alert">{m.expired}</p>
                    )}
                    {turn.status === "error" && (
                      <p role="alert">{m.unavailable}</p>
                    )}

                    {(turn.status === "sign-in" ||
                      turn.status === "expired") &&
                      isOnline && (
                        <button
                          type="button"
                          className={outline}
                          onClick={onSignIn}
                        >
                          {m.signIn}
                        </button>
                      )}
                    {turn.status === "error" &&
                      turn.id === lastTurn?.id &&
                      isOnline && (
                        <button
                          type="button"
                          className={outline}
                          onClick={() => {
                            if (request.current) return;
                            replaceTurn(turn.id, { status: "pending" });
                            void getReply(turn);
                          }}
                        >
                          {m.retry}
                        </button>
                      )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        ref={menuContainer}
        className={`relative shrink-0 pt-2 ${
          isKeyboardOpen
            ? "pb-2.5"
            : "pb-[calc(env(safe-area-inset-bottom)+5.75rem)]"
        }`}
      >
        {hasTools && menuMotion.isPresent && (
          <div
            role="menu"
            ref={menuMotion.overlayRef}
            data-motion-menu={menuMotion.motion}
            aria-hidden={!menuOpen || undefined}
            aria-label={m.toolsMenu}
            className="absolute bottom-full left-0 z-30 mb-2 w-64 divide-y divide-subtle overflow-hidden rounded-2xl border border-subtle bg-surface-sheet shadow-layer-overlay"
          >
            {onOpenGuide && (
              <button
                type="button"
                role="menuitem"
                className={menuItemClass}
                onClick={() => runMenuAction(() => onOpenGuide())}
              >
                <BookOpen
                  aria-hidden="true"
                  className="shrink-0 text-ink-secondary"
                  size={18}
                />
                <span>{guide.title}</span>
              </button>
            )}
            {onOpenLostFound && (
              <button
                type="button"
                role="menuitem"
                className={menuItemClass}
                onClick={() => runMenuAction(onOpenLostFound)}
              >
                <Package
                  aria-hidden="true"
                  className="shrink-0 text-ink-secondary"
                  size={18}
                />
                <span>{lostFound.title}</span>
              </button>
            )}
            {onOpenSecretarial && (
              <button
                type="button"
                role="menuitem"
                className={menuItemClass}
                onClick={() => runMenuAction(() => onOpenSecretarial())}
              >
                <EnvelopeSimple
                  aria-hidden="true"
                  className="shrink-0 text-ink-secondary"
                  size={18}
                />
                <span>{m.secretarialAction}</span>
              </button>
            )}
            {onOpenSources && (
              <button
                type="button"
                role="menuitem"
                className={menuItemClass}
                onClick={() => runMenuAction(onOpenSources)}
              >
                <Books
                  aria-hidden="true"
                  className="shrink-0 text-ink-secondary"
                  size={18}
                />
                <span>{regulations.library}</span>
              </button>
            )}
          </div>
        )}

        <form className="flex min-w-0 items-center gap-2" onSubmit={submit}>
          {hasTools && (
            <button
              type="button"
              aria-label={m.toolsMenuToggle}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((prev) => !prev)}
              className={`flex size-11 shrink-0 items-center justify-center rounded-full transition-colors ${
                menuOpen
                  ? "tu-icon-tile text-brand-action"
                  : "interactive-surface tu-pill-neutral text-ink-secondary"
              }`}
            >
              <Plus size={22} weight="bold" aria-hidden="true" />
            </button>
          )}

          <div className="relative h-12 min-w-0 flex-1 rounded-full border border-subtle bg-surface-card focus-within:ring-2 focus-within:ring-brand-action">
            <label htmlFor="hugo-question" className="sr-only">
              {m.question}
            </label>
            <input
              ref={inputRef}
              id="hugo-question"
              type="text"
              enterKeyHint="send"
              maxLength={500}
              value={draft}
              placeholder={m.placeholder}
              aria-label={m.question}
              className="h-full w-full rounded-full bg-transparent pl-4 pr-[52px] text-ios-body text-ink-primary placeholder:text-transparent outline-none"
              onFocus={() => setInputFocused(true)}
              onBlur={() => setInputFocused(false)}
              onChange={(event) => setDraft(event.currentTarget.value)}
            />
            {!draft && (
              <>
                <div
                  aria-hidden="true"
                  className={`pointer-events-none absolute inset-y-0 left-4 right-[52px] flex items-center overflow-hidden text-ios-body text-ink-secondary transition-opacity ${
                    inputFocused ? "opacity-50" : "opacity-100"
                  }`}
                >
                  <span ref={ghostTextRef} className="truncate">
                    {currentGhost}
                  </span>
                </div>
                <button
                  type="button"
                  aria-label={m.useSuggestionAria}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={applyGhostSuggestion}
                  className="absolute top-0.5 right-1 flex size-11 items-center justify-center rounded-full text-brand-action"
                >
                  <span className="tu-icon-tile flex size-[30px] items-center justify-center rounded-full">
                    <ArrowUpLeft size={17} weight="bold" aria-hidden="true" />
                  </span>
                </button>
              </>
            )}
          </div>

          <button
            type="submit"
            aria-label={m.send}
            data-keep-keyboard="true"
            disabled={pending || draft.trim().length < 5}
            className="interactive-cta flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-cta text-white transition-opacity disabled:opacity-35"
          >
            <ArrowUp size={21} weight="bold" aria-hidden="true" />
          </button>
        </form>
      </div>
    </section>
  );
}
