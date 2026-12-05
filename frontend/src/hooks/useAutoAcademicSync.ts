"use client";

import { useCallback, useEffect, useRef } from "react";
import {
  ApiRequestError,
  syncClassroomCoursesAndTasks,
  syncMoodleIcalFeed,
} from "@/lib/api-client";

export const AUTO_SYNC_INTERVAL_MS = 15 * 60 * 1000;
const AUTO_SYNC_STORAGE_PREFIX = "campusunsa_auto_sync_at:";

export type AcademicSyncPlatform = "classroom" | "moodle";

export interface UseAutoAcademicSyncOptions {
  token: string | null;
  userId: string | null | undefined;
  isOnline: boolean;
  classroomConnected: boolean;
  moodleIcalConnected: boolean;
  onSynced?: () => void;
  onAuthExpired?: (platform: AcademicSyncPlatform) => void;
  onSyncError?: (platform: AcademicSyncPlatform, message: string) => void;
}

function readLastSyncTimestamp(storageKey: string): number {
  if (typeof window === "undefined") {
    return 0;
  }
  const raw = window.localStorage.getItem(storageKey);
  const parsed = raw ? Number(raw) : 0;
  return Number.isFinite(parsed) ? parsed : 0;
}

function writeLastSyncTimestamp(storageKey: string, value: number): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(storageKey, String(value));
  } catch {
    // Ignore storage quota errors in restricted browsing modes.
  }
}

/**
 * Periodically refreshes connected Classroom and DUTIC Moodle iCal feeds when the PWA opens
 * or resumes foreground visibility, throttled to once every 15 minutes per student.
 */
export function useAutoAcademicSync({
  token,
  userId,
  isOnline,
  classroomConnected,
  moodleIcalConnected,
  onSynced,
  onAuthExpired,
  onSyncError,
}: UseAutoAcademicSyncOptions): void {
  const inflightRef = useRef<boolean>(false);
  const onSyncedRef = useRef(onSynced);
  onSyncedRef.current = onSynced;
  const onAuthExpiredRef = useRef(onAuthExpired);
  onAuthExpiredRef.current = onAuthExpired;
  const onSyncErrorRef = useRef(onSyncError);
  onSyncErrorRef.current = onSyncError;

  const runIfStale = useCallback(async () => {
    if (!token || !isOnline || (!classroomConnected && !moodleIcalConnected)) {
      return;
    }
    if (inflightRef.current) {
      return;
    }
    const storageKey = `${AUTO_SYNC_STORAGE_PREFIX}${userId || "session"}`;
    const now = Date.now();
    if (now - readLastSyncTimestamp(storageKey) < AUTO_SYNC_INTERVAL_MS) {
      return;
    }

    inflightRef.current = true;
    let completedAny = false;
    try {
      const jobs: Array<Promise<void>> = [];

      if (classroomConnected) {
        jobs.push(
          syncClassroomCoursesAndTasks(token)
            .then(() => {
              completedAny = true;
            })
            .catch((err: unknown) => {
              if (err instanceof ApiRequestError && err.status === 401) {
                onAuthExpiredRef.current?.("classroom");
              } else {
                const msg = err instanceof Error ? err.message : "No se pudo sincronizar Google Classroom";
                onSyncErrorRef.current?.("classroom", msg);
              }
            })
        );
      }

      if (moodleIcalConnected) {
        jobs.push(
          syncMoodleIcalFeed(token)
            .then(() => {
              completedAny = true;
            })
            .catch((err: unknown) => {
              if (err instanceof ApiRequestError && err.status === 401) {
                onAuthExpiredRef.current?.("moodle");
              } else {
                const msg = err instanceof Error ? err.message : "No se pudo sincronizar Moodle iCal";
                onSyncErrorRef.current?.("moodle", msg);
              }
            })
        );
      }

      await Promise.all(jobs);
      writeLastSyncTimestamp(storageKey, Date.now());
      if (completedAny) {
        onSyncedRef.current?.();
      }
    } finally {
      inflightRef.current = false;
    }
  }, [token, userId, isOnline, classroomConnected, moodleIcalConnected]);

  useEffect(() => {
    void runIfStale();
  }, [runIfStale]);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void runIfStale();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [runIfStale]);
}
