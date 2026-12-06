/**
 * Dev-only pedestrian GPS track simulator for deterministic QA and E2E testing.
 * Replays any coordinate polyline as realistic LocationFix events.
 */

import { haversineMeters, initialBearing, type LatLng } from "./geo";
import { WALKING_SPEED_MPS } from "./graph";
import type { LocationFix } from "./session";

export interface SimulatorOptions {
  stepMeters?: number;
  speedMps?: number;
  accuracyMeters?: number;
  startTimestampMs?: number;
}

export function sampleTrackFixes(
  coordinates: readonly LatLng[],
  options?: SimulatorOptions,
): LocationFix[] {
  if (coordinates.length === 0) {
    return [];
  }

  const stepMeters = Math.max(1, options?.stepMeters ?? 8);
  const speedMps = Math.max(0.2, options?.speedMps ?? WALKING_SPEED_MPS);
  const accuracyMeters = options?.accuracyMeters ?? 6;
  let timestampMs = options?.startTimestampMs ?? Date.now();

  if (coordinates.length === 1) {
    return [
      {
        point: coordinates[0],
        accuracyMeters,
        speedMps: 0,
        headingDeg: 0,
        timestampMs,
      },
    ];
  }

  const fixes: LocationFix[] = [];
  let lastHeading = initialBearing(coordinates[0], coordinates[1]);

  for (let i = 0; i < coordinates.length - 1; i += 1) {
    const start = coordinates[i];
    const end = coordinates[i + 1];
    const segLen = haversineMeters(start, end);
    if (segLen < 0.1) continue;

    const heading = initialBearing(start, end);
    lastHeading = heading;
    const steps = Math.max(1, Math.ceil(segLen / stepMeters));

    for (let s = 0; s < steps; s += 1) {
      const frac = s / steps;
      const point: LatLng = [
        start[0] + (end[0] - start[0]) * frac,
        start[1] + (end[1] - start[1]) * frac,
      ];
      fixes.push({
        point,
        accuracyMeters,
        speedMps,
        headingDeg: heading,
        timestampMs: Math.round(timestampMs),
      });
      timestampMs += (segLen / steps / speedMps) * 1000;
    }
  }

  const finalPoint = coordinates[coordinates.length - 1];
  fixes.push({
    point: finalPoint,
    accuracyMeters,
    speedMps: 0,
    headingDeg: lastHeading,
    timestampMs: Math.round(timestampMs),
  });

  return fixes;
}
