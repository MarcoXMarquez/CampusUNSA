"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { LatLng } from "../geo";
import { loadWalkGraph, PedestrianGraphRouter, type Router } from "../graph";
import {
  createInitialNavigationState,
  navigationReducer,
  resolveSpeechCue,
  type LocationFix,
  type NavigationDestination,
  type NavigationState,
} from "../session";
import { sampleTrackFixes } from "../simulator";
import { useGeolocation } from "./useGeolocation";
import { useHeading } from "./useHeading";
import { useSpeech } from "./useSpeech";
import { useWakeLock } from "./useWakeLock";

export interface ExternalMapsLinks {
  googleMapsUrl: string;
  appleMapsUrl: string;
}

export function buildExternalMapsLinks(point: LatLng): ExternalMapsLinks {
  const [lat, lng] = point;
  return {
    googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking&dir_action=navigate`,
    appleMapsUrl: `https://maps.apple.com/?daddr=${lat},${lng}&dirflg=w`,
  };
}

export interface UseNavigationSessionOptions {
  routerOverride?: Router;
  isDevSimulatorEnabled?: boolean;
}

export function useNavigationSession(options?: UseNavigationSessionOptions) {
  const [state, dispatch] = useReducer(navigationReducer, undefined, createInitialNavigationState);
  const prevStateRef = useRef<NavigationState>(state);
  const routerRef = useRef<Router | null>(options?.routerOverride ?? null);
  const routingLockRef = useRef<boolean>(false);

  const [simulating, setSimulating] = useState<boolean>(false);
  const [simSpeed, setSimSpeed] = useState<1 | 2 | 4>(2);
  const simTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isTrackingActive =
    !simulating &&
    !state.previewOnly &&
    (state.phase === "routing" || state.phase === "navigating" || state.phase === "rerouting");

  const isForegroundActive =
    state.phase === "routing" || state.phase === "navigating" || state.phase === "rerouting";

  const { muted, hasSpanishVoice, speak, cancel: cancelSpeech, toggleMute } = useSpeech();
  const { unavailableHint: wakeLockUnavailable, releaseWakeLock } = useWakeLock(
    isForegroundActive && !state.previewOnly,
  );
  const { heading, requestCompassPermission } = useHeading(
    isForegroundActive && !state.previewOnly,
    state.lastFix,
  );

  const stopSimulation = useCallback(() => {
    if (simTimerRef.current) {
      clearTimeout(simTimerRef.current);
      simTimerRef.current = null;
    }
    setSimulating(false);
  }, []);

  const ensureRouter = useCallback(async (): Promise<Router> => {
    if (routerRef.current) {
      return routerRef.current;
    }
    const graph = await loadWalkGraph();
    const router = new PedestrianGraphRouter(graph);
    routerRef.current = router;
    return router;
  }, []);

  const computeRouteFrom = useCallback(
    async (origin: LatLng, isReroute: boolean) => {
      if (!state.destination || routingLockRef.current) return;
      routingLockRef.current = true;
      try {
        const router = await ensureRouter();
        const result = await router.route(origin, state.destination.point, state.destination.schoolName);
        if (result.ok) {
          dispatch({
            type: isReroute ? "REROUTE_SUCCESS" : "ROUTE_READY",
            route: result.route,
          });
        } else if (isReroute) {
          dispatch({ type: "REROUTE_FAILED", code: result.reason, message: result.message });
        } else {
          dispatch({ type: "ROUTE_FAILED", code: result.reason, message: result.message });
        }
      } catch {
        if (isReroute) {
          dispatch({ type: "REROUTE_FAILED", code: "LOAD_FAILED" });
        } else {
          dispatch({
            type: "ROUTE_FAILED",
            code: "LOAD_FAILED",
            message: "No pudimos cargar el mapa peatonal offline. Intenta nuevamente.",
          });
        }
      } finally {
        routingLockRef.current = false;
      }
    },
    [ensureRouter, state.destination],
  );

  // Handle live GPS fixes
  const handleFix = useCallback(
    (fix: LocationFix) => {
      if (state.phase === "routing" && !state.previewOnly) {
        dispatch({ type: "LOCATION_FIX", fix });
        void computeRouteFrom(fix.point, false);
        return;
      }
      dispatch({ type: "LOCATION_FIX", fix });
    },
    [computeRouteFrom, state.phase, state.previewOnly],
  );

  const handleGeolocationError = useCallback(
    (reason: "PERMISSION_DENIED" | "LOCATION_UNAVAILABLE") => {
      if (reason === "PERMISSION_DENIED") {
        dispatch({ type: "PERMISSION_DENIED" });
      } else {
        dispatch({
          type: "ROUTE_FAILED",
          code: "LOCATION_UNAVAILABLE",
          message: "No pudimos obtener tu ubicación GPS. Puedes elegir un punto de inicio en el campus.",
        });
      }
    },
    [],
  );

  useGeolocation({
    active: isTrackingActive,
    onFix: handleFix,
    onError: handleGeolocationError,
  });

  // Trigger reroute calculation when reducer transitions to "rerouting"
  useEffect(() => {
    if (state.phase === "rerouting" && state.lastFix && !state.previewOnly) {
      void computeRouteFrom(state.lastFix.point, true);
    }
  }, [computeRouteFrom, state.lastFix, state.phase, state.previewOnly]);

  // Speak cues cleanly on state transitions
  useEffect(() => {
    const cue = resolveSpeechCue(prevStateRef.current, state);
    prevStateRef.current = state;
    if (cue) {
      speak(cue);
    }
    if (state.phase === "arrived" || state.phase === "paused" || state.phase === "idle") {
      stopSimulation();
    }
  }, [speak, state, stopSimulation]);

  // Strict foreground-only lifecycle: pause & release everything on visibilitychange hidden or pagehide
  useEffect(() => {
    if (typeof document === "undefined" || typeof window === "undefined") return;

    const handleHidden = () => {
      if (document.visibilityState === "hidden") {
        stopSimulation();
        cancelSpeech();
        void releaseWakeLock();
        dispatch({ type: "VISIBILITY_HIDDEN" });
      }
    };

    const handlePageHide = () => {
      stopSimulation();
      cancelSpeech();
      void releaseWakeLock();
      dispatch({ type: "VISIBILITY_HIDDEN" });
    };

    document.addEventListener("visibilitychange", handleHidden);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleHidden);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, [cancelSpeech, releaseWakeLock, stopSimulation]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopSimulation();
      cancelSpeech();
      void releaseWakeLock();
    };
  }, [cancelSpeech, releaseWakeLock, stopSimulation]);

  const startNavigation = useCallback((destination: NavigationDestination) => {
    stopSimulation();
    cancelSpeech();
    dispatch({ type: "START_REQUEST", destination });
  }, [cancelSpeech, stopSimulation]);

  const confirmPermission = useCallback(() => {
    void requestCompassPermission();
    dispatch({ type: "PERMISSION_GRANTED" });
  }, [requestCompassPermission]);

  const selectFallbackStart = useCallback(
    (startPoint: LatLng) => {
      stopSimulation();
      dispatch({ type: "START_PREVIEW_ROUTE" });
      void computeRouteFrom(startPoint, false);
    },
    [computeRouteFrom, stopSimulation],
  );

  const resumeNavigation = useCallback(() => {
    void requestCompassPermission();
    dispatch({ type: "RESUME_REQUEST" });
  }, [requestCompassPermission]);

  const exitNavigation = useCallback(() => {
    stopSimulation();
    cancelSpeech();
    void releaseWakeLock();
    dispatch({ type: "EXIT" });
  }, [cancelSpeech, releaseWakeLock, stopSimulation]);

  const startSimulation = useCallback(() => {
    if (!state.route) return;
    stopSimulation();
    const fixes = sampleTrackFixes(state.route.coordinates, {
      stepMeters: 10,
      speedMps: 1.3 * simSpeed,
      startTimestampMs: Date.now(),
    });
    if (fixes.length === 0) return;

    setSimulating(true);
    let idx = 0;
    const step = () => {
      if (idx >= fixes.length) {
        setSimulating(false);
        return;
      }
      dispatch({ type: "LOCATION_FIX", fix: fixes[idx] });
      idx += 1;
      if (idx < fixes.length) {
        simTimerRef.current = setTimeout(step, Math.max(250, Math.round(900 / simSpeed)));
      } else {
        setSimulating(false);
      }
    };
    step();
  }, [simSpeed, state.route, stopSimulation]);

  return {
    state,
    heading,
    muted,
    hasSpanishVoice,
    wakeLockUnavailable,
    simulating,
    simSpeed,
    setSimSpeed,
    startNavigation,
    confirmPermission,
    selectFallbackStart,
    resumeNavigation,
    exitNavigation,
    toggleMute,
    startSimulation,
    stopSimulation,
  };
}
