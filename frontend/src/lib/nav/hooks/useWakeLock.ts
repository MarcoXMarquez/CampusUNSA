"use client";

import { useCallback, useEffect, useRef, useState } from "react";

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: "screen") => Promise<WakeLockSentinelLike>;
  };
}

/**
 * Manages the Screen Wake Lock API while foreground navigation is active.
 * Releases immediately on exit, unmount, or visibility hidden.
 */
export function useWakeLock(active: boolean) {
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const [unavailableHint, setUnavailableHint] = useState(false);

  const release = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release errors when browser already released the lock.
      }
    }
  }, []);

  const acquire = useCallback(async () => {
    if (typeof navigator === "undefined") {
      setUnavailableHint(true);
      return;
    }
    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock || typeof nav.wakeLock.request !== "function") {
      setUnavailableHint(true);
      return;
    }
    try {
      await release();
      sentinelRef.current = await nav.wakeLock.request("screen");
      setUnavailableHint(false);
    } catch {
      setUnavailableHint(true);
    }
  }, [release]);

  useEffect(() => {
    if (!active) {
      void release();
      setUnavailableHint(false);
      return;
    }
    void acquire();
    return () => {
      void release();
    };
  }, [active, acquire, release]);

  return { unavailableHint, releaseWakeLock: release };
}
