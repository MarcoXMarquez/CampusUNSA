"use client";

import { useEffect, useRef } from "react";
import type { LocationFix } from "../session";

export type GeolocationFailure = "PERMISSION_DENIED" | "LOCATION_UNAVAILABLE";

export interface UseGeolocationOptions {
  active: boolean;
  onFix: (fix: LocationFix) => void;
  onError: (reason: GeolocationFailure) => void;
}

const WATCH_OPTIONS: PositionOptions = {
  enableHighAccuracy: true,
  maximumAge: 0,
  timeout: 15_000,
};

function toLocationFix(position: GeolocationPosition): LocationFix {
  const { latitude, longitude, accuracy, speed, heading } = position.coords;
  return {
    point: [latitude, longitude],
    accuracyMeters: Number.isFinite(accuracy) ? accuracy : 999,
    speedMps: typeof speed === "number" && Number.isFinite(speed) ? speed : null,
    headingDeg:
      typeof heading === "number" && Number.isFinite(heading) && heading >= 0
        ? heading
        : null,
    timestampMs: position.timestamp || Date.now(),
  };
}

/**
 * Foreground-only geolocation watcher. Never persists or transmits coordinates.
 */
export function useGeolocation({ active, onFix, onError }: UseGeolocationOptions): void {
  const onFixRef = useRef(onFix);
  const onErrorRef = useRef(onError);
  onFixRef.current = onFix;
  onErrorRef.current = onError;

  useEffect(() => {
    if (!active) {
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      onErrorRef.current("LOCATION_UNAVAILABLE");
      return;
    }

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        onFixRef.current(toLocationFix(position));
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          onErrorRef.current("PERMISSION_DENIED");
        } else {
          onErrorRef.current("LOCATION_UNAVAILABLE");
        }
      },
      WATCH_OPTIONS,
    );

    return () => {
      navigator.geolocation.clearWatch(watchId);
    };
  }, [active]);
}
