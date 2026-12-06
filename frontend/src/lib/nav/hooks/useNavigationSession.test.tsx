import React from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildExternalMapsLinks, useNavigationSession } from "./useNavigationSession";
import type { Router, Route } from "../graph";

const mockRoute: Route = {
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
      lengthMeters: 111,
      streetName: "Av. Independencia",
      wayType: "footway",
    },
    {
      from: [-16.405, -71.525],
      to: [-16.405, -71.524],
      lengthMeters: 106,
      streetName: "Av. Venezuela",
      wayType: "footway",
    },
  ],
  totalDistanceMeters: 217,
  estimatedDurationSeconds: 167,
  osmDate: "2026-12-06",
  steps: [
    {
      index: 0,
      maneuver: "depart",
      instruction: "Camina hacia el norte por Av. Independencia",
      distanceMeters: 111,
      coordinate: [-16.406, -71.525],
      coordinateIndex: 0,
    },
    {
      index: 1,
      maneuver: "right",
      instruction: "Gira a la derecha en Av. Venezuela",
      distanceMeters: 106,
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

const fakeRouter: Router = {
  route: vi.fn().mockResolvedValue({ ok: true, route: mockRoute }),
};

describe("useNavigationSession lifecycle", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
  });

  it("starts geolocation watch only after permission confirm and stops tracking on visibility hidden", async () => {
    let successCallback: PositionCallback | null = null;
    const clearWatch = vi.fn();
    const watchPosition = vi.fn((cb: PositionCallback) => {
      successCallback = cb;
      return 77;
    });
    const wakeRelease = vi.fn().mockResolvedValue(undefined);
    const wakeRequest = vi.fn().mockResolvedValue({ release: wakeRelease });

    Object.defineProperty(navigator, "geolocation", {
      value: { watchPosition, clearWatch },
      configurable: true,
    });
    Object.defineProperty(navigator, "wakeLock", {
      value: { request: wakeRequest },
      configurable: true,
    });

    const { result } = renderHook(() => useNavigationSession({ routerOverride: fakeRouter }));

    act(() => {
      result.current.startNavigation({
        schoolId: "systems",
        schoolName: "Ingeniería de Sistemas",
        point: [-16.405, -71.524],
        isApproximate: false,
      });
    });
    expect(result.current.state.phase).toBe("permission");
    expect(watchPosition).not.toHaveBeenCalled();

    act(() => {
      result.current.confirmPermission();
    });
    expect(result.current.state.phase).toBe("routing");
    expect(watchPosition).toHaveBeenCalledTimes(1);

    await act(async () => {
      successCallback?.({
        coords: {
          latitude: -16.406,
          longitude: -71.525,
          accuracy: 8,
          altitude: null,
          altitudeAccuracy: null,
          heading: 0,
          speed: 1.3,
          toJSON: () => ({}),
        },
        timestamp: 1000,
        toJSON: () => ({}),
      });
    });

    await waitFor(() => {
      expect(result.current.state.phase).toBe("navigating");
    });

    // Simulate leaving the app / locking screen -> visibilitychange hidden
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(result.current.state.phase).toBe("paused");
    expect(clearWatch).toHaveBeenCalledWith(77);
    expect(wakeRelease).toHaveBeenCalled();
  });

  it("handles permission denial with manual start-point preview route and generates external map links", async () => {
    const watchPosition = vi.fn((_cb: PositionCallback, errCb?: PositionErrorCallback) => {
      errCb?.({
        code: 1,
        PERMISSION_DENIED: 1,
        POSITION_UNAVAILABLE: 2,
        TIMEOUT: 3,
        message: "Denied",
      });
      return 88;
    });
    Object.defineProperty(navigator, "geolocation", {
      value: { watchPosition, clearWatch: vi.fn() },
      configurable: true,
    });

    const { result } = renderHook(() => useNavigationSession({ routerOverride: fakeRouter }));

    act(() => {
      result.current.startNavigation({
        schoolId: "systems",
        schoolName: "Ingeniería de Sistemas",
        point: [-16.405, -71.524],
        isApproximate: false,
      });
      result.current.confirmPermission();
    });

    expect(result.current.state.phase).toBe("error");
    expect(result.current.state.errorCode).toBe("PERMISSION_DENIED");

    await act(async () => {
      result.current.selectFallbackStart([-16.406, -71.525]);
    });

    await waitFor(() => {
      expect(result.current.state.phase).toBe("navigating");
      expect(result.current.state.previewOnly).toBe(true);
    });

    const links = buildExternalMapsLinks([-16.405, -71.524]);
    expect(links.googleMapsUrl).toContain("destination=-16.405,-71.524");
    expect(links.googleMapsUrl).toContain("travelmode=walking");
    expect(links.appleMapsUrl).toContain("daddr=-16.405,-71.524");
  });
});
