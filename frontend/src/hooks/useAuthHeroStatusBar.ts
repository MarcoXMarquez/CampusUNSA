"use client";

import { useEffect, useLayoutEffect } from "react";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

let activeAuthHeroCount = 0;
const detachedThemeMetas: HTMLMetaElement[] = [];
let savedRootBackground = "";
let savedBodyBackground = "";
let hasSavedBackground = false;

function getAuthHeroThemeColor(): string {
  const styles = getComputedStyle(document.documentElement);
  return styles.getPropertyValue("--theme-color-auth-hero").trim();
}

function applyAuthHeroTheme(): void {
  const heroColor = getAuthHeroThemeColor();
  if (!heroColor) {
    return;
  }

  document.documentElement.dataset.authHeroTinted = "true";

  if (!hasSavedBackground) {
    savedRootBackground = document.documentElement.style.backgroundColor;
    savedBodyBackground = document.body?.style.backgroundColor ?? "";
    hasSavedBackground = true;
  }

  document.documentElement.style.backgroundColor = heroColor;
  if (document.body) {
    document.body.style.backgroundColor = heroColor;
  }

  document
    .querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"]:not([data-auth-theme-color="true"])'
    )
    .forEach((meta) => {
      detachedThemeMetas.push(meta);
      meta.remove();
    });

  document
    .querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"][data-auth-theme-color="true"]'
    )
    .forEach((meta) => meta.remove());

  const freshMeta = document.createElement("meta");
  freshMeta.name = "theme-color";
  freshMeta.content = heroColor;
  freshMeta.dataset.authThemeColor = "true";
  document.head.appendChild(freshMeta);
}

function restoreAuthHeroTheme(): void {
  delete document.documentElement.dataset.authHeroTinted;

  if (hasSavedBackground) {
    document.documentElement.style.backgroundColor = savedRootBackground;
    if (document.body) {
      document.body.style.backgroundColor = savedBodyBackground;
    }
    hasSavedBackground = false;
  }

  document
    .querySelectorAll<HTMLMetaElement>(
      'meta[name="theme-color"][data-auth-theme-color="true"]'
    )
    .forEach((meta) => meta.remove());

  for (const meta of detachedThemeMetas) {
    document.head.appendChild(meta);
  }
  detachedThemeMetas.length = 0;
}

/**
 * Ref-counted status-bar theme-color synchronization for authentication and onboarding
 * screens with the crimson penguin hero. Restores adaptive light/dark theme-color on unmount.
 */
export function useAuthHeroStatusBar(): void {
  useIsomorphicLayoutEffect(() => {
    activeAuthHeroCount += 1;
    if (activeAuthHeroCount === 1) {
      applyAuthHeroTheme();
    }

    return () => {
      activeAuthHeroCount = Math.max(0, activeAuthHeroCount - 1);
      if (activeAuthHeroCount === 0) {
        restoreAuthHeroTheme();
      }
    };
  }, []);
}
