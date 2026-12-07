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
  inFlightRef?: { current: boolean };
  onSyncingChange?: (syncing: boolean) => void;
  onSynced?: () => void;
  onPlatformSynced?: (
    platform: AcademicSyncPlatform,
    syncedAt?: string | null
  ) => void;
  onAuthExpired?: (platform: AcademicSyncPlatform) => void;
  onSyncError?: (platform: AcademicSyncPlatform, message: string) => void;
}

function readTimestamp(storageKey: string): number | null {
  if (typeof window === "undefined") {
    return null;
  }
  const raw = window.localStorage.getItem(storageKey);
  if (raw === null) {
    return null;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function readPlatformLastSyncTimestamp(
  baseKey: string,
  platform: AcademicSyncPlatform
): number {
  const platformKey = `${baseKey}:${platform}`;
  const platformTs = readTimestamp(platformKey);
  const legacyTs = readTimestamp(baseKey);
  if (platformTs !== null && legacyTs !== null) {
    return Math.min(platformTs, legacyTs);
  }
  return platformTs ?? legacyTs ?? 0;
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
 * or resumes foreground visibility, throttled independently per platform to once every 15 minutes.
 * Failed platforms are not throttled so they can retry on the next foreground resume.
 */
export function useAutoAcademicSync({
  token,
  userId,
  isOnline,
  classroomConnected,
  moodleIcalConnected,
  inFlightRef: externalInFlightRef,
  onSyncingChange,
  onSynced,
  onPlatformSynced,
  onAuthExpired,
  onSyncError,
}: UseAutoAcademicSyncOptions): void {
  const localInFlightRef = useRef<boolean>(false);
  const lockRef = externalInFlightRef ?? localInFlightRef;
  const onSyncingChangeRef = useRef(onSyncingChange);
  onSyncingChangeRef.current = onSyncingChange;
  const onSyncedRef = useRef(onSynced);
  onSyncedRef.current = onSynced;
  const onPlatformSyncedRef = useRef(onPlatformSynced);
  onPlatformSyncedRef.current = onPlatformSynced;
  const onAuthExpiredRef = useRef(onAuthExpired);
  onAuthExpiredRef.current = onAuthExpired;
  const onSyncErrorRef = useRef(onSyncError);
  onSyncErrorRef.current = onSyncError;

  const runIfStale = useCallback(async () => {
    if (!token || !isOnline || (!classroomConnected && !moodleIcalConnected)) {
      return;
    }
    if (lockRef.current) {
      return;
    }
    const baseKey = `${AUTO_SYNC_STORAGE_PREFIX}${userId || "session"}`;
    const now = Date.now();
    const shouldSyncClassroom =
      classroomConnected &&
      now - readPlatformLastSyncTimestamp(baseKey, "classroom") >=
        AUTO_SYNC_INTERVAL_MS;
    const shouldSyncMoodle =
      moodleIcalConnected &&
      now - readPlatformLastSyncTimestamp(baseKey, "moodle") >=
        AUTO_SYNC_INTERVAL_MS;

    if (!shouldSyncClassroom && !shouldSyncMoodle) {
      return;
    }

    lockRef.current = true;
    onSyncingChangeRef.current?.(true);
    let completedAny = false;
    let classroomSucceeded = !shouldSyncClassroom;
    let moodleSucceeded = !shouldSyncMoodle;
    try {
      const jobs: Array<Promise<void>> = [];

      if (shouldSyncClassroom) {
        jobs.push(
          syncClassroomCoursesAndTasks(token)
            .then(() => {
              completedAny = true;
              classroomSucceeded = true;
              writeLastSyncTimestamp(`${baseKey}:classroom`, Date.now());
              onPlatformSyncedRef.current?.("classroom", undefined);
            })
            .catch((err: unknown) => {
              if (err instanceof ApiRequestError && err.status === 401) {
                onAuthExpiredRef.current?.("classroom");
              } else {
                const msg =
                  err instanceof Error
                    ? err.message
                    : "No se pudo sincronizar Google Classroom";
                onSyncErrorRef.current?.("classroom", msg);
              }
            })
        );
      }

      if (shouldSyncMoodle) {
        jobs.push(
          syncMoodleIcalFeed(token)
            .then((result) => {
              completedAny = true;
              moodleSucceeded = true;
              writeLastSyncTimestamp(`${baseKey}:moodle`, Date.now());
              onPlatformSyncedRef.current?.("moodle", result?.synced_at);
            })
            .catch((err: unknown) => {
              if (err instanceof ApiRequestError && err.status === 401) {
                onAuthExpiredRef.current?.("moodle");
              } else {
                const msg =
                  err instanceof Error
                    ? err.message
                    : "No se pudo sincronizar Moodle iCal";
                onSyncErrorRef.current?.("moodle", msg);
              }
            })
        );
      }

      await Promise.all(jobs);
      if (classroomSucceeded && moodleSucceeded && completedAny) {
        writeLastSyncTimestamp(baseKey, Date.now());
      }
      if (completedAny) {
        onSyncedRef.current?.();
      }
    } finally {
      lockRef.current = false;
      onSyncingChangeRef.current?.(false);
    }
  }, [token, userId, isOnline, classroomConnected, moodleIcalConnected, lockRef]);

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
