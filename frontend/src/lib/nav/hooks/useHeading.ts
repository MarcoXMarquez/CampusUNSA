"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { haversineMeters, initialBearing, normalizeAngle, smoothHeading, type LatLng } from "../geo";
import type { LocationFix } from "../session";

const GPS_HEADING_MIN_SPEED_MPS = 1.0;
const COURSE_FALLBACK_MIN_DISTANCE_M = 3.0;

interface WebkitDeviceOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface DeviceOrientationPermissionConstructor {
  requestPermission?: () => Promise<"granted" | "denied">;
}

/**
 * Resolves smooth user heading (0-360 deg clockwise from north) from:
 * 1) GPS heading when speed > 1 m/s
 * 2) Device compass (webkitCompassHeading on iOS, deviceorientationabsolute on Android)
 * 3) Consecutive GPS fix course fallback
 */
export function useHeading(active: boolean, lastFix: LocationFix | null) {
  const [heading, setHeading] = useState<number>(0);
  const smoothedRef = useRef<number | null>(null);
  const prevFixPointRef = useRef<LatLng | null>(null);
  const hasCompassRef = useRef<boolean>(false);

  const pushRawHeading = useCallback((rawDeg: number) => {
    const next = smoothHeading(smoothedRef.current, rawDeg, 0.25);
    smoothedRef.current = next;
    setHeading(next);
  }, []);

  const requestCompassPermission = useCallback(async (): Promise<void> => {
    if (typeof window === "undefined") return;
    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationPermissionConstructor | undefined;
    if (ctor && typeof ctor.requestPermission === "function") {
      try {
        await ctor.requestPermission();
      } catch {
        // Fallback to GPS course if compass permission is declined or unsupported.
      }
    }
  }, []);

  // Update from GPS heading or consecutive fix course
  useEffect(() => {
    if (!active || !lastFix) return;

    const movingFast =
      lastFix.speedMps !== null &&
      lastFix.speedMps > GPS_HEADING_MIN_SPEED_MPS &&
      lastFix.headingDeg !== null;

    if (movingFast && lastFix.headingDeg !== null) {
      pushRawHeading(lastFix.headingDeg);
      prevFixPointRef.current = lastFix.point;
      return;
    }

    if (!hasCompassRef.current && prevFixPointRef.current) {
      const moved = haversineMeters(prevFixPointRef.current, lastFix.point);
      if (moved >= COURSE_FALLBACK_MIN_DISTANCE_M) {
        pushRawHeading(initialBearing(prevFixPointRef.current, lastFix.point));
        prevFixPointRef.current = lastFix.point;
      }
      return;
    }

    prevFixPointRef.current = lastFix.point;
  }, [active, lastFix, pushRawHeading]);

  // Listen to device orientation compass only while active in foreground
  useEffect(() => {
    if (!active || typeof window === "undefined") {
      hasCompassRef.current = false;
      return;
    }

    const handleOrientation = (event: Event) => {
      const orient = event as WebkitDeviceOrientationEvent;
      if (typeof orient.webkitCompassHeading === "number" && Number.isFinite(orient.webkitCompassHeading)) {
        hasCompassRef.current = true;
        pushRawHeading(orient.webkitCompassHeading);
        return;
      }
      if (event.type === "deviceorientationabsolute" && typeof orient.alpha === "number" && Number.isFinite(orient.alpha)) {
        hasCompassRef.current = true;
        pushRawHeading(normalizeAngle(360 - orient.alpha));
      }
    };

    window.addEventListener("deviceorientationabsolute", handleOrientation);
    window.addEventListener("deviceorientation", handleOrientation);

    return () => {
      window.removeEventListener("deviceorientationabsolute", handleOrientation);
      window.removeEventListener("deviceorientation", handleOrientation);
      hasCompassRef.current = false;
    };
  }, [active, pushRawHeading]);

  return { heading, requestCompassPermission };
}
