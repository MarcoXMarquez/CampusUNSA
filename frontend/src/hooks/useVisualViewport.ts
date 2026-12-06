"use client";

import { useEffect, useState } from "react";

const VIEWPORT_SHRINK_THRESHOLD_PX = 100;

export interface VisualViewportMetrics {
  viewportHeight: number | null;
  viewportTop: number;
}

/**
 * Tracks `window.visualViewport` dimensions when the virtual keyboard is open on mobile devices
 * so full-screen chat views can pin themselves to the visible area above the keyboard.
 */
export function useVisualViewport(enabled: boolean): VisualViewportMetrics {
  const [metrics, setMetrics] = useState<VisualViewportMetrics>({
    viewportHeight: null,
    viewportTop: 0,
  });

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !enabled ||
      !window.visualViewport
    ) {
      setMetrics({ viewportHeight: null, viewportTop: 0 });
      return;
    }

    const vv = window.visualViewport;

    const sync = () => {
      const baselineHeight = window.innerHeight || vv.height;
      if (baselineHeight - vv.height > VIEWPORT_SHRINK_THRESHOLD_PX) {
        setMetrics({
          viewportHeight: Math.round(vv.height),
          viewportTop: Math.max(0, Math.round(vv.offsetTop)),
        });
      } else {
        setMetrics({ viewportHeight: null, viewportTop: 0 });
      }
    };

    sync();
    vv.addEventListener("resize", sync);
    vv.addEventListener("scroll", sync);

    return () => {
      vv.removeEventListener("resize", sync);
      vv.removeEventListener("scroll", sync);
    };
  }, [enabled]);

  return metrics;
}
