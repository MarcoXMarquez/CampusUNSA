"use client";

import { useEffect } from "react";

let activeLockCount = 0;

interface SavedStyle {
  overflow: string;
  overscrollBehavior: string;
}

const savedElementStyles = new Map<HTMLElement, SavedStyle>();
const savedMetaContents = new Map<HTMLMetaElement, string>();

function getBackdropThemeColor(): string {
  const styles = getComputedStyle(document.documentElement);
  return styles.getPropertyValue("--theme-color-backdrop").trim();
}

function getLockTargets(): HTMLElement[] {
  const targets = new Set<HTMLElement>();
  targets.add(document.documentElement);
  if (document.body) {
    targets.add(document.body);
  }
  document
    .querySelectorAll<HTMLElement>(".k-page, [data-app-page='true']")
    .forEach((node) => targets.add(node));
  return Array.from(targets);
}

function applyThemeColor(): void {
  const backdropColor = getBackdropThemeColor();
  if (!backdropColor) {
    return;
  }
  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')
    .forEach((meta) => {
      if (!savedMetaContents.has(meta)) {
        savedMetaContents.set(meta, meta.getAttribute("content") ?? "");
      }
      meta.setAttribute("content", backdropColor);
    });
}

function lockBackground(): void {
  document.documentElement.dataset.modalOpen = "true";
  for (const el of getLockTargets()) {
    if (!savedElementStyles.has(el)) {
      savedElementStyles.set(el, {
        overflow: el.style.overflow,
        overscrollBehavior: el.style.overscrollBehavior,
      });
    }
    el.style.overflow = "hidden";
    el.style.overscrollBehavior = "none";
  }
  applyThemeColor();
}

function unlockBackground(): void {
  delete document.documentElement.dataset.modalOpen;
  savedElementStyles.forEach((prev, el) => {
    el.style.overflow = prev.overflow;
    el.style.overscrollBehavior = prev.overscrollBehavior;
  });
  savedElementStyles.clear();

  savedMetaContents.forEach((prevContent, meta) => {
    meta.setAttribute("content", prevContent);
  });
  savedMetaContents.clear();
}

/**
 * Ref-counted background scroll lock and status-bar theme-color synchronization
 * for sheets and modals across iOS Safari/PWA and Android browsers.
 */
export function useModalOverlayLock(opened: boolean): void {
  useEffect(() => {
    if (!opened) {
      return;
    }

    activeLockCount += 1;
    if (activeLockCount === 1) {
      lockBackground();
    }

    const mq =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    const handleSchemeChange = () => {
      if (activeLockCount > 0) {
        applyThemeColor();
      }
    };
    mq?.addEventListener?.("change", handleSchemeChange);

    return () => {
      mq?.removeEventListener?.("change", handleSchemeChange);
      activeLockCount = Math.max(0, activeLockCount - 1);
      if (activeLockCount === 0) {
        unlockBackground();
      }
    };
  }, [opened]);
}
