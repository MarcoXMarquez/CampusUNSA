/**
 * Pure reducer state machine for foreground campus pedestrian navigation.
 * Deterministic and fully unit-testable with recorded or synthetic GPS traces.
 */

import { haversineMeters, projectPointOnPolyline, type LatLng } from "./geo";
import { WALKING_SPEED_MPS, type Route, type RouteFailureReason } from "./graph";
import { formatDistanceEs } from "./instructions";

export const MAX_GOOD_ACCURACY_M = 50;
export const STEP_ADVANCE_RADIUS_M = 15;
export const OFF_ROUTE_THRESHOLD_M = 25;
export const OFF_ROUTE_CONSECUTIVE_FIXES = 3;
export const REROUTE_THROTTLE_MS = 10_000;
export const ARRIVAL_RADIUS_M = 15;
export const PRE_MANEUVER_SPEECH_RADIUS_M = 40;

export type NavigationPhase =
  | "idle"
  | "permission"
  | "routing"
  | "navigating"
  | "rerouting"
  | "arrived"
  | "paused"
  | "error";

export type NavigationErrorCode =
  | "PERMISSION_DENIED"
  | "LOCATION_UNAVAILABLE"
  | "LOAD_FAILED"
  | RouteFailureReason;

export interface NavigationDestination {
  schoolId: string;
  schoolName: string;
  point: LatLng;
  isApproximate: boolean;
}

export interface LocationFix {
  point: LatLng;
  accuracyMeters: number;
  speedMps: number | null;
  headingDeg: number | null;
  timestampMs: number;
}

export interface NavigationState {
  phase: NavigationPhase;
  destination: NavigationDestination | null;
  route: Route | null;
  previewOnly: boolean;
  currentStepIndex: number;
  distanceToNextManeuverM: number;
  remainingDistanceMeters: number;
  distanceWalkedMeters: number;
  etaSeconds: number;
  lowAccuracy: boolean;
  offRouteCount: number;
  lastRerouteAtMs: number;
  lastFix: LocationFix | null;
  errorCode: NavigationErrorCode | null;
  errorMessage: string | null;
  spokenPreManeuverStepIndex: number | null;
}

export type NavigationAction =
  | { type: "START_REQUEST"; destination: NavigationDestination }
  | { type: "PERMISSION_GRANTED" }
  | { type: "PERMISSION_DENIED"; message?: string }
  | { type: "START_PREVIEW_ROUTE" }
  | { type: "ROUTE_READY"; route: Route }
  | { type: "ROUTE_FAILED"; code: NavigationErrorCode; message: string }
  | { type: "LOCATION_FIX"; fix: LocationFix }
  | { type: "REROUTE_SUCCESS"; route: Route }
  | { type: "REROUTE_FAILED"; code?: NavigationErrorCode; message?: string }
  | { type: "VISIBILITY_HIDDEN" }
  | { type: "RESUME_REQUEST" }
  | { type: "EXIT" };

export function createInitialNavigationState(): NavigationState {
  return {
    phase: "idle",
    destination: null,
    route: null,
    previewOnly: false,
    currentStepIndex: 0,
    distanceToNextManeuverM: 0,
    remainingDistanceMeters: 0,
    distanceWalkedMeters: 0,
    etaSeconds: 0,
    lowAccuracy: false,
    offRouteCount: 0,
    lastRerouteAtMs: -REROUTE_THROTTLE_MS,
    lastFix: null,
    errorCode: null,
    errorMessage: null,
    spokenPreManeuverStepIndex: null,
  };
}

function computeDistanceToNextManeuver(
  route: Route,
  currentStepIndex: number,
  point: LatLng,
): number {
  const nextStep = route.steps[currentStepIndex + 1];
  if (!nextStep) {
    return haversineMeters(point, route.destination);
  }
  return haversineMeters(point, nextStep.coordinate);
}

export function navigationReducer(
  state: NavigationState,
  action: NavigationAction,
): NavigationState {
  switch (action.type) {
    case "START_REQUEST":
      return {
        ...createInitialNavigationState(),
        phase: "permission",
        destination: action.destination,
      };

    case "PERMISSION_GRANTED":
      if (!state.destination) return state;
      return {
        ...state,
        phase: "routing",
        previewOnly: false,
        errorCode: null,
        errorMessage: null,
      };

    case "PERMISSION_DENIED":
      return {
        ...state,
        phase: "error",
        previewOnly: false,
        errorCode: "PERMISSION_DENIED",
        errorMessage:
          action.message ??
          "No tenemos acceso a tu ubicación. Elige un punto de inicio en el campus para ver la ruta.",
      };

    case "START_PREVIEW_ROUTE":
      if (!state.destination) return state;
      return {
        ...state,
        phase: "routing",
        previewOnly: true,
        errorCode: null,
        errorMessage: null,
      };

    case "ROUTE_READY": {
      const firstStepDist = action.route.steps[0]?.distanceMeters ?? action.route.totalDistanceMeters;
      return {
        ...state,
        phase: "navigating",
        route: action.route,
        currentStepIndex: 0,
        distanceToNextManeuverM: firstStepDist,
        remainingDistanceMeters: action.route.totalDistanceMeters,
        distanceWalkedMeters: 0,
        etaSeconds: Math.round(action.route.totalDistanceMeters / WALKING_SPEED_MPS),
        offRouteCount: 0,
        errorCode: null,
        errorMessage: null,
        spokenPreManeuverStepIndex: null,
      };
    }

    case "ROUTE_FAILED":
      return {
        ...state,
        phase: "error",
        errorCode: action.code,
        errorMessage: action.message,
      };

    case "LOCATION_FIX": {
      if (state.phase !== "navigating" || !state.route || state.previewOnly) {
        return { ...state, lastFix: action.fix };
      }

      // Guard: degraded accuracy fixes (> 50 m) must not advance steps, reroute, or trigger arrival.
      if (action.fix.accuracyMeters > MAX_GOOD_ACCURACY_M) {
        return {
          ...state,
          lowAccuracy: true,
          lastFix: action.fix,
        };
      }

      const route = state.route;
      const distToDest = haversineMeters(action.fix.point, route.destination);
      if (distToDest <= ARRIVAL_RADIUS_M) {
        return {
          ...state,
          phase: "arrived",
          lowAccuracy: false,
          lastFix: action.fix,
          currentStepIndex: Math.max(0, route.steps.length - 1),
          distanceToNextManeuverM: 0,
          remainingDistanceMeters: 0,
          distanceWalkedMeters: route.totalDistanceMeters,
          etaSeconds: 0,
          offRouteCount: 0,
        };
      }

      const projection = projectPointOnPolyline(action.fix.point, route.coordinates);

      if (projection.distanceFromPolylineM > OFF_ROUTE_THRESHOLD_M) {
        const nextOffRouteCount = state.offRouteCount + 1;
        const canReroute =
          nextOffRouteCount >= OFF_ROUTE_CONSECUTIVE_FIXES &&
          action.fix.timestampMs - state.lastRerouteAtMs >= REROUTE_THROTTLE_MS;

        if (canReroute) {
          return {
            ...state,
            phase: "rerouting",
            lowAccuracy: false,
            lastFix: action.fix,
            offRouteCount: 0,
            lastRerouteAtMs: action.fix.timestampMs,
          };
        }

        return {
          ...state,
          lowAccuracy: false,
          lastFix: action.fix,
          offRouteCount: nextOffRouteCount,
          remainingDistanceMeters: projection.distanceRemainingM,
          distanceWalkedMeters: projection.distanceAlongM,
          etaSeconds: Math.round(projection.distanceRemainingM / WALKING_SPEED_MPS),
        };
      }

      // On-route fix: advance step when within 15 m of next maneuver coordinate or passed along polyline
      let nextStepIndex = state.currentStepIndex;
      while (nextStepIndex < route.steps.length - 2) {
        const upcoming = route.steps[nextStepIndex + 1];
        const distToUpcoming = haversineMeters(action.fix.point, upcoming.coordinate);
        const passedCoordinateIndex = projection.segmentIndex >= upcoming.coordinateIndex;
        if (distToUpcoming <= STEP_ADVANCE_RADIUS_M || passedCoordinateIndex) {
          nextStepIndex += 1;
        } else {
          break;
        }
      }

      const distanceToNextManeuverM = computeDistanceToNextManeuver(
        route,
        nextStepIndex,
        action.fix.point,
      );

      let spokenPreManeuverStepIndex = state.spokenPreManeuverStepIndex;
      if (
        nextStepIndex < route.steps.length - 1 &&
        distanceToNextManeuverM <= PRE_MANEUVER_SPEECH_RADIUS_M &&
        spokenPreManeuverStepIndex !== nextStepIndex + 1
      ) {
        spokenPreManeuverStepIndex = nextStepIndex + 1;
      }

      return {
        ...state,
        lowAccuracy: false,
        lastFix: action.fix,
        offRouteCount: 0,
        currentStepIndex: nextStepIndex,
        distanceToNextManeuverM,
        remainingDistanceMeters: projection.distanceRemainingM,
        distanceWalkedMeters: projection.distanceAlongM,
        etaSeconds: Math.round(projection.distanceRemainingM / WALKING_SPEED_MPS),
        spokenPreManeuverStepIndex,
      };
    }

    case "REROUTE_SUCCESS": {
      const firstStepDist = action.route.steps[0]?.distanceMeters ?? action.route.totalDistanceMeters;
      return {
        ...state,
        phase: "navigating",
        route: action.route,
        currentStepIndex: 0,
        distanceToNextManeuverM: firstStepDist,
        remainingDistanceMeters: action.route.totalDistanceMeters,
        distanceWalkedMeters: 0,
        etaSeconds: Math.round(action.route.totalDistanceMeters / WALKING_SPEED_MPS),
        offRouteCount: 0,
        errorCode: null,
        errorMessage: null,
        spokenPreManeuverStepIndex: null,
      };
    }

    case "REROUTE_FAILED":
      if (action.code === "OUT_OF_COVERAGE") {
        return {
          ...state,
          phase: "error",
          errorCode: action.code,
          errorMessage: action.message ?? "Tu ubicación está fuera de la zona peatonal de la UNSA.",
        };
      }
      return {
        ...state,
        phase: "navigating",
        offRouteCount: 0,
      };

    case "VISIBILITY_HIDDEN":
      if (
        state.phase === "navigating" ||
        state.phase === "rerouting" ||
        state.phase === "routing"
      ) {
        return {
          ...state,
          phase: "paused",
        };
      }
      return state;

    case "RESUME_REQUEST":
      if (state.phase !== "paused" || !state.destination) {
        return state;
      }
      return {
        ...state,
        phase: "routing",
        offRouteCount: 0,
      };

    case "EXIT":
      return createInitialNavigationState();

    default:
      return state;
  }
}

/**
 * Pure helper determining what Spanish voice prompt (if any) should be spoken on a state transition.
 */
export function resolveSpeechCue(
  prev: NavigationState,
  next: NavigationState,
): string | null {
  if (!next.route) {
    return null;
  }

  if (prev.phase !== "arrived" && next.phase === "arrived") {
    const arriveStep = next.route.steps[next.route.steps.length - 1];
    return arriveStep?.instruction ?? (next.destination ? `Llegaste a ${next.destination.schoolName}` : null);
  }

  if (next.phase !== "navigating" || next.previewOnly) {
    return null;
  }

  // Speak initial instruction when route starts or reroutes
  if (
    (prev.phase === "routing" || prev.phase === "rerouting") &&
    next.phase === "navigating"
  ) {
    return next.route.steps[0]?.instruction ?? null;
  }

  // Speak when advancing onto a new step
  if (next.currentStepIndex !== prev.currentStepIndex) {
    return next.route.steps[next.currentStepIndex]?.instruction ?? null;
  }

  // Speak pre-maneuver alert ~40 m before the upcoming step
  if (
    next.spokenPreManeuverStepIndex !== null &&
    next.spokenPreManeuverStepIndex !== prev.spokenPreManeuverStepIndex
  ) {
    const upcoming = next.route.steps[next.spokenPreManeuverStepIndex];
    if (upcoming) {
      return `En ${formatDistanceEs(next.distanceToNextManeuverM)}, ${upcoming.instruction}`;
    }
  }

  return null;
}
