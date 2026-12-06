"use client";

import type * as maplibregl from "maplibre-gl";
import { Protocol } from "pmtiles";
import { loadWalkGraph } from "./graph";

let protocolRegistered = false;
let assetsWarmed = false;

export function ensurePmtilesProtocol(lib: typeof maplibregl): void {
  if (protocolRegistered) return;
  lib.setWorkerUrl("/data/maplibre-gl-worker.js");
  const protocol = new Protocol();
  lib.addProtocol("pmtiles", protocol.tile);
  protocolRegistered = true;
}

export function isDarkColorScheme(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

export function resolveMapStyleUrl(dark: boolean): string {
  return dark ? "/data/map-style-dark.json" : "/data/map-style-light.json";
}

/**
 * Reads an RGB triplet token (e.g. "--brand-action") from globals.css as a CSS rgb() string.
 * Keeps MapLibre layer paint colors synchronized with semantic tokens without raw hex literals.
 */
export function readRgbToken(cssVarName: string, fallbackRgb: string): string {
  if (typeof window === "undefined") {
    return `rgb(${fallbackRgb})`;
  }
  const value = window
    .getComputedStyle(document.documentElement)
    .getPropertyValue(cssVarName)
    .trim();
  return value ? `rgb(${value})` : `rgb(${fallbackRgb})`;
}

/**
 * Lazily warms offline static assets in the Service Worker cache once the user opens the map.
 * Never transmits location data.
 */
export function warmOfflineMapAssets(): void {
  if (assetsWarmed || typeof window === "undefined") return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  assetsWarmed = true;

  void loadWalkGraph().catch(() => {
    // Retry on next navigation attempt.
  });
  void fetch("/data/unsa-arequipa.pmtiles").catch(() => {
    // Non-blocking background warm-up.
  });
  void fetch("/data/map-style-light.json").catch(() => undefined);
  void fetch("/data/map-style-dark.json").catch(() => undefined);
}
