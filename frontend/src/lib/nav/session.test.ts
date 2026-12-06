import { describe, expect, it } from "vitest";
import {
  createInitialNavigationState,
  navigationReducer,
  resolveSpeechCue,
  type NavigationDestination,
} from "./session";
import type { Route } from "./graph";

const destination: NavigationDestination = {
  schoolId: "systems",
  schoolName: "Ingeniería de Sistemas",
  point: [-16.405, -71.524],
  isApproximate: false,
};

const sampleRoute: Route = {
  origin: [-16.406, -71.525],
  destination: [-16.405, -71.524],
  coordinates: [
    [-16.406, -71.525],
    [-16.405, -71.525],
    [-16.405, -71.524],
  ],
  segments: [
    {
      from: [-16.406, -71.525],
      to: [-16.405, -71.525],
      lengthMeters: 111.2,
      streetName: "Av. Independencia",
      wayType: "footway",
    },
    {
      from: [-16.405, -71.525],
      to: [-16.405, -71.524],
      lengthMeters: 106.7,
      streetName: "Av. Venezuela",
      wayType: "footway",
    },
  ],
  totalDistanceMeters: 217.9,
  estimatedDurationSeconds: 168,
  osmDate: "2026-12-06",
  steps: [
    {
      index: 0,
      maneuver: "depart",
      instruction: "Camina hacia el norte por Av. Independencia",
      distanceMeters: 111.2,
      coordinate: [-16.406, -71.525],
      coordinateIndex: 0,
    },
    {
      index: 1,
      maneuver: "right",
      instruction: "Gira a la derecha en Av. Venezuela",
      distanceMeters: 106.7,
      coordinate: [-16.405, -71.525],
      coordinateIndex: 1,
    },
    {
      index: 2,
      maneuver: "arrive",
      instruction: "Llegaste a Ingeniería de Sistemas",
      distanceMeters: 0,
      coordinate: [-16.405, -71.524],
      coordinateIndex: 2,
    },
  ],
};

describe("nav/session pure state machine", () => {
  it("transitions through permission -> routing -> navigating -> arrived and computes ETA at 1.3 m/s", () => {
    let state = createInitialNavigationState();
    state = navigationReducer(state, { type: "START_REQUEST", destination });
    expect(state.phase).toBe("permission");

    state = navigationReducer(state, { type: "PERMISSION_GRANTED" });
    expect(state.phase).toBe("routing");

    state = navigationReducer(state, { type: "ROUTE_READY", route: sampleRoute });
    expect(state.phase).toBe("navigating");
    expect(state.currentStepIndex).toBe(0);
    expect(state.etaSeconds).toBe(Math.round(sampleRoute.totalDistanceMeters / 1.3));

    // Approach maneuver within 15 m -> advances to step 1 ("Gira a la derecha...")
    const nearTurn = navigationReducer(state, {
      type: "LOCATION_FIX",
      fix: {
        point: [-16.40508, -71.525],
        accuracyMeters: 8,
        speedMps: 1.3,
        headingDeg: 0,
        timestampMs: 1000,
      },
    });
    expect(nearTurn.currentStepIndex).toBe(1);
    expect(nearTurn.lowAccuracy).toBe(false);

    // Arrive within 15 m of destination entrance
    const arrived = navigationReducer(nearTurn, {
      type: "LOCATION_FIX",
      fix: {
        point: [-16.405, -71.52408],
        accuracyMeters: 6,
        speedMps: 1.1,
        headingDeg: 90,
        timestampMs: 90_000,
      },
    });
    expect(arrived.phase).toBe("arrived");
    expect(arrived.remainingDistanceMeters).toBe(0);
    expect(arrived.etaSeconds).toBe(0);
    expect(resolveSpeechCue(nearTurn, arrived)).toBe("Llegaste a Ingeniería de Sistemas");
  });

  it("ignores degraded fixes (> 50 m accuracy) for step advance, off-route, and arrival", () => {
    let state = createInitialNavigationState();
    state = navigationReducer(state, { type: "START_REQUEST", destination });
    state = navigationReducer(state, { type: "PERMISSION_GRANTED" });
    state = navigationReducer(state, { type: "ROUTE_READY", route: sampleRoute });

    const degraded = navigationReducer(state, {
      type: "LOCATION_FIX",
      fix: {
        point: [-16.405, -71.524], // exact destination, but poor accuracy
        accuracyMeters: 75,
        speedMps: 0,
        headingDeg: null,
        timestampMs: 2000,
      },
    });
    expect(degraded.phase).toBe("navigating");
    expect(degraded.lowAccuracy).toBe(true);
    expect(degraded.currentStepIndex).toBe(0);
    expect(degraded.offRouteCount).toBe(0);
  });

  it("triggers rerouting after 3 consecutive off-route fixes (> 25 m) and throttles reroutes by 10s", () => {
    let state = createInitialNavigationState();
    state = navigationReducer(state, { type: "START_REQUEST", destination });
    state = navigationReducer(state, { type: "PERMISSION_GRANTED" });
    state = navigationReducer(state, { type: "ROUTE_READY", route: sampleRoute });

    // ~60 m west of polyline
    const offPoint = [-16.4055, -71.5256] as const;

    state = navigationReducer(state, {
      type: "LOCATION_FIX",
      fix: { point: offPoint, accuracyMeters: 10, speedMps: 1.2, headingDeg: 270, timestampMs: 11_000 },
    });
    expect(state.phase).toBe("navigating");
    expect(state.offRouteCount).toBe(1);

    state = navigationReducer(state, {
      type: "LOCATION_FIX",
      fix: { point: offPoint, accuracyMeters: 10, speedMps: 1.2, headingDeg: 270, timestampMs: 12_000 },
    });
    expect(state.phase).toBe("navigating");
    expect(state.offRouteCount).toBe(2);

    state = navigationReducer(state, {
      type: "LOCATION_FIX",
      fix: { point: offPoint, accuracyMeters: 10, speedMps: 1.2, headingDeg: 270, timestampMs: 13_000 },
    });
    expect(state.phase).toBe("rerouting");
    expect(state.lastRerouteAtMs).toBe(13_000);

    // Complete reroute, then immediately send 3 more off-route fixes within 5s -> throttled!
    state = navigationReducer(state, { type: "REROUTE_SUCCESS", route: sampleRoute });
    expect(state.phase).toBe("navigating");
    for (const ts of [14_000, 15_000, 16_000]) {
      state = navigationReducer(state, {
        type: "LOCATION_FIX",
        fix: { point: offPoint, accuracyMeters: 10, speedMps: 1.2, headingDeg: 270, timestampMs: ts },
      });
    }
    expect(state.phase).toBe("navigating");

    // Once > 10s have elapsed since lastRerouteAtMs (13_000 -> 24_000), reroute fires again
    state = navigationReducer(state, {
      type: "LOCATION_FIX",
      fix: { point: offPoint, accuracyMeters: 10, speedMps: 1.2, headingDeg: 270, timestampMs: 24_000 },
    });
    expect(state.phase).toBe("rerouting");
  });

  it("pauses on visibility hidden and resumes only upon explicit RESUME_REQUEST", () => {
    let state = createInitialNavigationState();
    state = navigationReducer(state, { type: "START_REQUEST", destination });
    state = navigationReducer(state, { type: "PERMISSION_GRANTED" });
    state = navigationReducer(state, { type: "ROUTE_READY", route: sampleRoute });

    state = navigationReducer(state, { type: "VISIBILITY_HIDDEN" });
    expect(state.phase).toBe("paused");
    expect(state.destination?.schoolId).toBe("systems");

    state = navigationReducer(state, { type: "RESUME_REQUEST" });
    expect(state.phase).toBe("routing");

    state = navigationReducer(state, { type: "EXIT" });
    expect(state.phase).toBe("idle");
    expect(state.route).toBeNull();
  });

  it("emits pre-maneuver speech cue within 40 m before next turn", () => {
    let state = createInitialNavigationState();
    state = navigationReducer(state, { type: "START_REQUEST", destination });
    state = navigationReducer(state, { type: "PERMISSION_GRANTED" });
    state = navigationReducer(state, { type: "ROUTE_READY", route: sampleRoute });

    // ~30 m south of turn [-16.405, -71.525]
    const approaching = navigationReducer(state, {
      type: "LOCATION_FIX",
      fix: {
        point: [-16.40527, -71.525],
        accuracyMeters: 8,
        speedMps: 1.3,
        headingDeg: 0,
        timestampMs: 5000,
      },
    });
    const cue = resolveSpeechCue(state, approaching);
    expect(cue).toContain("Gira a la derecha en Av. Venezuela");
  });
});
