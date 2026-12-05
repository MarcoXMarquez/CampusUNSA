"use client";

import { useEffect } from "react";

export interface ModalOverlayLockOptions {
  tintStatusBar?: boolean;
}

interface SavedStyle {
  overflow: string;
  overscrollBehavior: string;
}

let activeLockCount = 0;
let activeTintCount = 0;

const savedElementStyles = new Map<HTMLElement, SavedStyle>();
const detachedThemeMetas: HTMLMetaElement[] = [];
let savedRootBackground = "";
let savedBodyBackground = "";
let hasSavedBackground = false;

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

function applyBackdropTheme(): void {
  const backdropColor = getBackdropThemeColor();
  if (!backdropColor) {
    return;
  }

  document.documentElement.dataset.modalTinted = "true";

  if (!hasSavedBackground) {
    savedRootBackground = document.documentElement.style.backgroundColor;
    savedBodyBackground = document.body?.style.backgroundColor ?? "";
    hasSavedBackground = true;
  }

  document.documentElement.style.backgroundColor = backdropColor;
  if (document.body) {
    document.body.style.backgroundColor = backdropColor;
  }

  document
    .querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]:not([data-modal-theme-color="true"])'
    )
    .forEach((meta) => {
      detachedThemeMetas.push(meta);
      meta.remove();
    });

  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"][data-modal-theme-color="true"]')
    .forEach((meta) => meta.remove());

  const freshMeta = document.createElement("meta");
  freshMeta.name = "theme-color";
  freshMeta.content = backdropColor;
  freshMeta.dataset.modalThemeColor = "true";
  document.head.appendChild(freshMeta);
}

function restoreBackdropTheme(): void {
  delete document.documentElement.dataset.modalTinted;

  if (hasSavedBackground) {
    document.documentElement.style.backgroundColor = savedRootBackground;
    if (document.body) {
      document.body.style.backgroundColor = savedBodyBackground;
    }
    hasSavedBackground = false;
  }

  document
    .querySelectorAll<HTMLMetaElement>('meta[name="theme-color"][data-modal-theme-color="true"]')
    .forEach((meta) => meta.remove());

  for (const meta of detachedThemeMetas) {
    document.head.appendChild(meta);
  }
  detachedThemeMetas.length = 0;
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
}

function unlockBackground(): void {
  delete document.documentElement.dataset.modalOpen;
  savedElementStyles.forEach((prev, el) => {
    el.style.overflow = prev.overflow;
    el.style.overscrollBehavior = prev.overscrollBehavior;
  });
  savedElementStyles.clear();
}

/**
 * Ref-counted background scroll lock and status-bar theme-color synchronization
 * for sheets and modals across iOS Safari/PWA and Android browsers.
 */
export function useModalOverlayLock(
  opened: boolean,
  options?: ModalOverlayLockOptions
): void {
  const tintStatusBar = options?.tintStatusBar ?? true;

  useEffect(() => {
    if (!opened) {
      return;
    }

    activeLockCount += 1;
    if (activeLockCount === 1) {
      lockBackground();
    }

    if (tintStatusBar) {
      activeTintCount += 1;
      if (activeTintCount === 1) {
        applyBackdropTheme();
      }
    }

    const mq =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-color-scheme: dark)")
        : null;
    const handleSchemeChange = () => {
      if (activeTintCount > 0) {
        applyBackdropTheme();
      }
    };
    mq?.addEventListener?.("change", handleSchemeChange);

    return () => {
      mq?.removeEventListener?.("change", handleSchemeChange);
      activeLockCount = Math.max(0, activeLockCount - 1);
      if (activeLockCount === 0) {
        unlockBackground();
      }
      if (tintStatusBar) {
        activeTintCount = Math.max(0, activeTintCount - 1);
        if (activeTintCount === 0) {
          restoreBackdropTheme();
        }
      }
    };
  }, [opened, tintStatusBar]);
}
