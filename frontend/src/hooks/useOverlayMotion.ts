"use client";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

const EXIT_DURATION = 220;

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" &&
    Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/** Retains dismissed markup only while the exit is visible, without retaining interaction. */
const focusableSelector = [
  "button:not([disabled])", "a[href]", "input:not([disabled])",
  "textarea:not([disabled])", "select:not([disabled])",
  "[tabindex]:not([tabindex='-1'])",
].join(", ");

function getControls(overlay: HTMLElement) {
  return Array.from(overlay.querySelectorAll<HTMLElement>(focusableSelector))
    .filter((element) => element.getClientRects().length > 0);
}

export function useOverlayMotion(open: boolean, { blocked = false, focus = false } = {}) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const [wasOpen, setWasOpen] = useState(open);
  const isPresent = open || wasOpen;

  useLayoutEffect(() => {
    const overlay = overlayRef.current;
    if (overlay) overlay.inert = !open || blocked;
  }, [open, isPresent, blocked]);

  useEffect(() => {
    if (open) {
      setWasOpen(true);
      return;
    }
    if (!wasOpen) return;
    const timer = window.setTimeout(() => setWasOpen(false), prefersReducedMotion() ? 100 : EXIT_DURATION);
    return () => window.clearTimeout(timer);
  }, [open, wasOpen]);

  useEffect(() => {
    const overlay = overlayRef.current;
    if (!open || !focus || !overlay) return;
    const trigger = document.activeElement;
    getControls(overlay)[0]?.focus({ preventScroll: true });
    return () => {
      if (trigger instanceof HTMLElement) {
        queueMicrotask(() => {
          if (trigger.isConnected) trigger.focus({ preventScroll: true });
        });
      }
    };
  }, [open, focus]);

  function trapTab(event: KeyboardEvent<HTMLDivElement>) {
    if (!focus || !open || blocked || event.key !== "Tab") return;
    const controls = getControls(event.currentTarget);
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  return {
    isPresent,
    trapTab,
    overlayRef,
    motion: open ? "enter" : "exit",
  } as const;
}
