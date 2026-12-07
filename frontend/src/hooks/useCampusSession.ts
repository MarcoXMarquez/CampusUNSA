"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { onlineManager } from "@tanstack/react-query";
import { useAutoAcademicSync } from "@/hooks/useAutoAcademicSync";
import {
  clearOfflineAccountData,
  readSessionFromIndexedDb,
  readSessionSnapshotSync,
  writeSessionSnapshot,
  type OfflineSessionSnapshot,
} from "@/lib/offline-db";
import {
  clearSwApiCache,
  registerServiceWorker,
  requestBackgroundSync,
} from "@/lib/pwa-sw";
import {
  ApiRequestError,
  clearStoredAccessToken,
  fetchBackendHealth,
  fetchCurrentUser,
  fetchIntegrationStatuses,
  getGoogleClientId,
  getStoredAccessToken,
  markOnboardingSeen,
  type BackendHealthStatus,
  type UserProfile,
} from "@/lib/api-client";

export interface UseCampusSessionOptions {
  onReconnectSync?: () => void;
  onRequireLogin?: () => void;
  onLoginModalClose?: () => void;
}

/**
 * Manages authenticated student session, offline snapshot hydration,
 * integration statuses, network connectivity, and Google Identity initialization.
 */
export function useCampusSession(options: UseCampusSessionOptions = {}) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [backendHealth, setBackendHealth] = useState<BackendHealthStatus | null>(null);
  const [classroomConnected, setClassroomConnected] = useState<boolean>(false);
  const [classroomSyncStatus, setClassroomSyncStatus] = useState<string>("NOT_CONNECTED");
  const [moodleIcalConnected, setMoodleIcalConnected] = useState<boolean>(false);
  const [moodleIcalSyncStatus, setMoodleIcalSyncStatus] = useState<string>("NOT_CONNECTED");
  const [moodleLastSyncedAt, setMoodleLastSyncedAt] = useState<string | null>(null);
  const [moodleSyncError, setMoodleSyncError] = useState<string | null>(null);
  const [integrationsHydrated, setIntegrationsHydrated] = useState<boolean>(false);
  const [autoSyncing, setAutoSyncing] = useState<boolean>(false);
  const syncInFlightRef = useRef<boolean>(false);

  const clientId = getGoogleClientId();
  const tokenRef = useRef<string | null>(null);
  tokenRef.current = token;
  const reconnectSyncRef = useRef(options.onReconnectSync);
  reconnectSyncRef.current = options.onReconnectSync;

  const applySessionSnapshot = useCallback((snapshot: OfflineSessionSnapshot) => {
    if (snapshot.user) {
      setUser(snapshot.user);
    }
    setClassroomConnected(snapshot.classroomConnected);
    setClassroomSyncStatus(snapshot.classroomSyncStatus);
    setMoodleIcalConnected(snapshot.moodleIcalConnected);
    setMoodleIcalSyncStatus(snapshot.moodleIcalSyncStatus);
    if (snapshot.moodleLastSyncedAt !== undefined) {
      setMoodleLastSyncedAt(snapshot.moodleLastSyncedAt);
    }
  }, []);

  const hydrateSession = useCallback(
    async (authToken: string) => {
      const cachedSnapshot =
        readSessionSnapshotSync(authToken) ??
        (await readSessionFromIndexedDb(authToken));
      if (cachedSnapshot) {
        applySessionSnapshot(cachedSnapshot);
        setIntegrationsHydrated(true);
      }

      let authRejected = false;
      try {
        const [profile, statuses] = await Promise.all([
          fetchCurrentUser(authToken),
          fetchIntegrationStatuses(authToken),
        ]);

        const nextSnapshot: OfflineSessionSnapshot = {
          user: profile ?? cachedSnapshot?.user ?? null,
          classroomConnected: statuses.classroomReachable
            ? statuses.classroomConnected
            : cachedSnapshot?.classroomConnected ?? false,
          classroomSyncStatus: statuses.classroomReachable
            ? statuses.classroomSyncStatus
            : cachedSnapshot?.classroomSyncStatus ?? "NOT_CONNECTED",
          moodleIcalConnected: statuses.moodleReachable
            ? statuses.moodleSubscribed
            : cachedSnapshot?.moodleIcalConnected ?? false,
          moodleIcalSyncStatus: statuses.moodleReachable
            ? statuses.moodleSyncStatus
            : cachedSnapshot?.moodleIcalSyncStatus ?? "NOT_CONNECTED",
          moodleLastSyncedAt: statuses.moodleReachable
            ? statuses.moodleLastSyncedAt
            : cachedSnapshot?.moodleLastSyncedAt ?? null,
        };

        applySessionSnapshot(nextSnapshot);
        if (profile || statuses.classroomReachable || statuses.moodleReachable) {
          await writeSessionSnapshot(authToken, nextSnapshot);
        }
      } catch (err: unknown) {
        if (err instanceof ApiRequestError && (err.status === 401 || err.status === 403)) {
          authRejected = true;
          markOnboardingSeen();
          clearStoredAccessToken();
          void clearOfflineAccountData(authToken);
          void clearSwApiCache();
          setToken(null);
          setUser(null);
          setClassroomConnected(false);
          setClassroomSyncStatus("NOT_CONNECTED");
          setMoodleIcalConnected(false);
          setMoodleIcalSyncStatus("NOT_CONNECTED");
          setMoodleLastSyncedAt(null);
          setMoodleSyncError(null);
          setIntegrationsHydrated(false);
        }
      } finally {
        if (!authRejected) {
          setIntegrationsHydrated(true);
        }
      }
    },
    [applySessionSnapshot]
  );

  useEffect(() => {
    const savedToken = getStoredAccessToken();
    if (savedToken) {
      setToken(savedToken);
      const syncSnapshot = readSessionSnapshotSync(savedToken);
      if (syncSnapshot) {
        applySessionSnapshot(syncSnapshot);
        setIntegrationsHydrated(true);
      }
      void hydrateSession(savedToken);
    } else {
      setIntegrationsHydrated(false);
    }
    setSessionReady(true);
    void fetchBackendHealth().then(setBackendHealth);
  }, [applySessionSnapshot, hydrateSession]);

  useEffect(() => {
    const initialOnline =
      typeof navigator !== "undefined" ? navigator.onLine : true;
    setIsOnline(initialOnline);
    onlineManager.setOnline(initialOnline);

    const triggerReconnectSync = () => {
      const currentToken = tokenRef.current;
      if (currentToken) {
        void hydrateSession(currentToken);
        reconnectSyncRef.current?.();
      }
      void fetchBackendHealth().then(setBackendHealth);
    };

    const handleOnline = () => {
      setIsOnline(true);
      onlineManager.setOnline(true);
      triggerReconnectSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
      onlineManager.setOnline(false);
      void requestBackgroundSync();
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    let cleanupSw: () => void = () => undefined;
    let disposed = false;
    void registerServiceWorker({ onSyncRequested: triggerReconnectSync }).then(
      (cleanup) => {
        if (disposed) {
          cleanup();
        } else {
          cleanupSw = cleanup;
        }
      }
    );

    return () => {
      disposed = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      cleanupSw();
    };
  }, [hydrateSession]);

  useAutoAcademicSync({
    token,
    userId: user?.id,
    isOnline,
    classroomConnected,
    moodleIcalConnected,
    inFlightRef: syncInFlightRef,
    onSyncingChange: setAutoSyncing,
    onSynced: () => {
      reconnectSyncRef.current?.();
    },
    onPlatformSynced: (platform, syncedAt) => {
      if (platform === "moodle") {
        setMoodleSyncError(null);
        setMoodleIcalSyncStatus("SYNCED");
        if (syncedAt) {
          setMoodleLastSyncedAt(syncedAt);
        }
      }
    },
    onSyncError: (platform, message) => {
      if (platform === "moodle") {
        setMoodleSyncError(message);
      }
    },
    onAuthExpired: (platform) => {
      if (platform === "classroom") {
        setClassroomSyncStatus("NEEDS_REAUTH");
      } else {
        setMoodleIcalSyncStatus("NEEDS_REAUTH");
        setMoodleSyncError(null);
      }
      reconnectSyncRef.current?.();
    },
  });

  const handleLogout = useCallback(() => {
    const previousToken = token;
    markOnboardingSeen();
    clearStoredAccessToken();
    void clearOfflineAccountData(previousToken);
    void clearSwApiCache();
    setUser(null);
    setToken(null);
    setClassroomConnected(false);
    setClassroomSyncStatus("NOT_CONNECTED");
    setMoodleIcalConnected(false);
    setMoodleIcalSyncStatus("NOT_CONNECTED");
    setMoodleLastSyncedAt(null);
    setMoodleSyncError(null);
    setIntegrationsHydrated(false);
  }, [token]);

  return {
    user,
    setUser,
    token,
    setToken,
    sessionReady,
    clientId,
    isOnline,
    backendHealth,
    classroomConnected,
    setClassroomConnected,
    classroomSyncStatus,
    setClassroomSyncStatus,
    moodleIcalConnected,
    setMoodleIcalConnected,
    moodleIcalSyncStatus,
    setMoodleIcalSyncStatus,
    moodleLastSyncedAt,
    setMoodleLastSyncedAt,
    moodleSyncError,
    setMoodleSyncError,
    integrationsHydrated,
    setIntegrationsHydrated,
    autoSyncing,
    syncInFlightRef,
    hydrateSession,
    handleLogout,
  };
}
