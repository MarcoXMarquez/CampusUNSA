"use client";

import React, { useEffect, useRef, useState } from "react";
import { CalendarDots, CheckSquare, Plus, Robot, UserCircle } from "@phosphor-icons/react";
import { taskSyncMessages as syncMessages } from "@/lib/messages/task-board-messages";
import {
  applyLiquidGlassIntensity,
  DEFAULT_LIQUID_GLASS_INTENSITY,
  loadLiquidGlassIntensity,
} from "@/lib/liquid-glass-tuning";
import { LiquidGlassDockFilter } from "./LiquidGlassDockFilter";

export type AppTab = "tareas" | "horario" | "hugo" | "ajustes";

const leftTabs = [
  { id: "tareas", Icon: CheckSquare },
  { id: "horario", Icon: CalendarDots },
] as const;
const rightTabs = [
  { id: "hugo", Icon: Robot },
  { id: "ajustes", Icon: UserCircle },
] as const;
const dockSlots = ["tareas", "horario", null, "hugo", "ajustes"] as const;

interface DockGesture {
  pointerId: number;
  x: number;
  y: number;
  dragging: boolean;
  preview: AppTab;
}

export interface BottomTabBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenNewTask: () => void;
  hiddenByKeyboard?: boolean;
  userAvatarUrl?: string | null;
}

/**
 * Floating iOS liquid-glass capsule bottom dock with elevated UNSA crimson task CTA.
 */
export function BottomTabBar({
  activeTab,
  onSelectTab,
  onOpenNewTask,
  hiddenByKeyboard = false,
  userAvatarUrl = null,
}: BottomTabBarProps): React.JSX.Element {
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  useEffect(() => {
    const syncDockIntensity = () => {
      const saved = loadLiquidGlassIntensity();
      if (saved !== DEFAULT_LIQUID_GLASS_INTENSITY) {
        applyLiquidGlassIntensity(saved, false);
      }
    };

    syncDockIntensity();

    if (typeof window === "undefined" || !window.matchMedia) {
      return;
    }
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener?.("change", syncDockIntensity);
    return () => mq.removeEventListener?.("change", syncDockIntensity);
  }, []);
  const track = useRef<HTMLDivElement>(null);
  const gesture = useRef<DockGesture | null>(null);
  const ignorePointerClick = useRef(false);
  const [previewTab, setPreviewTab] = useState<AppTab | null>(null);
  const visualTab = previewTab ?? activeTab;
  const activeColumn = dockSlots.indexOf(activeTab);
  const lensStyle: React.CSSProperties & { "--dock-lens-column": number } = {
    "--dock-lens-column": activeColumn,
  };

  function clearPreview(nav: HTMLElement) {
    gesture.current = null;
    nav.style.removeProperty("--dock-lens-preview");
    delete nav.dataset.dockScrubbing;
    setPreviewTab(null);
  }

  function startScrub(event: React.PointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    ignorePointerClick.current = false;
    if (!(event.target instanceof Element) || !event.target.closest("[data-dock-tab]")) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    gesture.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      dragging: false,
      preview: activeTab,
    };
  }

  function moveScrub(event: React.PointerEvent<HTMLElement>) {
    const drag = gesture.current;
    const bounds = track.current?.getBoundingClientRect();
    if (!drag || drag.pointerId !== event.pointerId || !bounds?.width) return;

    const nav = event.currentTarget;
    if (!drag.dragging) {
      const horizontal = Math.abs(event.clientX - drag.x);
      const vertical = Math.abs(event.clientY - drag.y);
      if (vertical > 8 && vertical > horizontal) {
        clearPreview(nav);
        return;
      }
      if (horizontal < 8) return;
      drag.dragging = true;
      nav.dataset.dockScrubbing = "true";
      nav.setPointerCapture(event.pointerId);
    }

    const slotWidth = bounds.width / dockSlots.length;
    const column = Math.max(0, Math.min(dockSlots.length - 1, (event.clientX - bounds.left) / slotWidth - 0.5));
    nav.style.setProperty("--dock-lens-preview", String(column));
    const candidate = dockSlots[Math.round(column)];
    if (candidate && candidate !== drag.preview) {
      drag.preview = candidate;
      setPreviewTab(candidate);
    }
  }

  function finishScrub(event: React.PointerEvent<HTMLElement>) {
    const drag = gesture.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const nav = event.currentTarget;
    const bounds = nav.getBoundingClientRect();
    const overDock = event.clientX >= bounds.left && event.clientX <= bounds.right &&
      event.clientY >= bounds.top && event.clientY <= bounds.bottom;
    if (drag.dragging) {
      ignorePointerClick.current = true;
      if (overDock && drag.preview !== activeTab) onSelectTab(drag.preview);
    }
    clearPreview(nav);
  }

  function cancelScrub(event: React.PointerEvent<HTMLElement>) {
    if (gesture.current?.pointerId === event.pointerId) clearPreview(event.currentTarget);
  }

  function renderTab({ id, Icon }: (typeof leftTabs | typeof rightTabs)[number]) {
    const selected = visualTab === id;
    const showAvatar =
      id === "ajustes" &&
      Boolean(userAvatarUrl && userAvatarUrl.trim().length > 0) &&
      userAvatarUrl !== failedAvatarUrl;

    return (
      <button
        key={id}
        data-dock-tab={id}
        data-dock-preview={previewTab === id || undefined}
        type="button"
        aria-label={syncMessages.nav[id]}
        aria-current={activeTab === id ? "page" : undefined}
        onClick={() => onSelectTab(id)}
        className={`dock-tab relative z-10 mx-0.5 flex h-[52px] min-h-11 cursor-pointer flex-col items-center justify-center rounded-full transition-colors duration-200 ${selected ? "text-brand-action" : "text-ink-secondary"}`}
      >
        {showAvatar ? (
          <span
            className={`flex h-6 w-6 items-center justify-center overflow-hidden rounded-full ${
              selected ? "border-2 border-brand-action" : "border border-control"
            }`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={userAvatarUrl ?? ""}
              alt=""
              aria-hidden="true"
              referrerPolicy="no-referrer"
              onError={() => setFailedAvatarUrl(userAvatarUrl)}
              className="h-full w-full object-cover"
            />
          </span>
        ) : (
          <Icon aria-hidden="true" className="h-6 w-6" weight={selected ? "fill" : "regular"} />
        )}
        <span className={`text-ios-caption-2 mt-0.5 tracking-tight ${selected ? "font-semibold" : "font-medium"}`}>
          {syncMessages.nav[id]}
        </span>
      </button>
    );
  }

  return (
    <footer
      data-keyboard-hidden={hiddenByKeyboard ? "true" : "false"}
      aria-hidden={hiddenByKeyboard || undefined}
      className={`fixed bottom-0 inset-x-0 z-40 px-4 pb-[calc(env(safe-area-inset-bottom)+10px)] justify-center safe-areas ${
        hiddenByKeyboard
          ? "hidden pointer-events-none opacity-0 translate-y-full"
          : "flex pointer-events-none"
      }`}
    >
      <LiquidGlassDockFilter />

      <div className="relative pointer-events-auto w-full max-w-md h-[66px]">
        <div
          aria-hidden="true"
          className="liquid-glass-dock !absolute inset-0 rounded-full pointer-events-none"
        />

        <nav
          aria-label="Navegación principal"
          className="relative z-10 grid h-full w-full grid-cols-5 items-center px-2"
          style={lensStyle}
          onPointerDown={startScrub}
          onPointerMove={moveScrub}
          onPointerUp={finishScrub}
          onPointerCancel={cancelScrub}
          onLostPointerCapture={(event) => {
            if (event.target === event.currentTarget) cancelScrub(event);
          }}
          onPointerLeave={(event) => {
            if (!gesture.current?.dragging) cancelScrub(event);
          }}
          onClickCapture={(event) => {
            if (!ignorePointerClick.current || !event.detail) return;
            ignorePointerClick.current = false;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <div ref={track} data-dock-lens aria-hidden="true" className="dock-lens-track">
            <span className="dock-lens" />
          </div>
          {leftTabs.map(renderTab)}

          {/* Center Floating Action Button: + */}
          <div className="relative z-20 flex justify-center">
            <button
              type="button"
              aria-label={syncMessages.nav.newTaskAria}
              onClick={onOpenNewTask}
              className="-translate-y-4 flex items-center justify-center w-14 h-14 rounded-full bg-brand-cta interactive-cta text-white border border-white/25 ring-1 ring-black/10 dark:ring-white/15 shadow-layer-fab transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)] active:scale-95 cursor-pointer"
            >
              <Plus aria-hidden="true" className="w-6 h-6" weight="bold" />
            </button>
          </div>

          {rightTabs.map(renderTab)}
        </nav>
      </div>
    </footer>
  );
}
