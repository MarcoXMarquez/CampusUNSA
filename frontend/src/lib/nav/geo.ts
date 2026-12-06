/**
 * Pure geographic and geometric utilities for client-side campus pedestrian navigation.
 * Zero DOM dependencies.
 */

export type LatLng = readonly [latitude: number, longitude: number];

export interface SegmentProjection {
  point: LatLng;
  distanceMeters: number;
  fraction: number;
}

export interface PolylineProjection {
  point: LatLng;
  distanceFromPolylineM: number;
  distanceAlongM: number;
  distanceRemainingM: number;
  totalLengthM: number;
  segmentIndex: number;
  segmentFraction: number;
}

const EARTH_RADIUS_M = 6_371_000;
const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const METERS_PER_DEG_LAT = 111_320;

export function haversineMeters(a: LatLng, b: LatLng): number {
  if (a[0] === b[0] && a[1] === b[1]) {
    return 0;
  }
  const dLat = (b[0] - a[0]) * DEG_TO_RAD;
  const dLon = (b[1] - a[1]) * DEG_TO_RAD;
  const lat1 = a[0] * DEG_TO_RAD;
  const lat2 = b[0] * DEG_TO_RAD;
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLon * sinLon;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
}

export function normalizeAngle(deg: number): number {
  const mod = deg % 360;
  return mod < 0 ? mod + 360 : mod;
}

export function initialBearing(from: LatLng, to: LatLng): number {
  const lat1 = from[0] * DEG_TO_RAD;
  const lat2 = to[0] * DEG_TO_RAD;
  const dLon = (to[1] - from[1]) * DEG_TO_RAD;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return normalizeAngle(Math.atan2(y, x) * RAD_TO_DEG);
}

/**
 * Computes signed turn angle in [-180, 180]. Positive = right turn, negative = left turn.
 */
export function signedTurnAngle(bearingIn: number, bearingOut: number): number {
  let diff = normalizeAngle(bearingOut) - normalizeAngle(bearingIn);
  if (diff > 180) {
    diff -= 360;
  } else if (diff < -180) {
    diff += 360;
  }
  return diff;
}

/**
 * Circular low-pass filter for compass/course headings, handling 359 -> 1 wraparound.
 */
export function smoothHeading(
  previous: number | null,
  next: number,
  alpha = 0.25,
): number {
  const normalizedNext = normalizeAngle(next);
  if (previous === null || !Number.isFinite(previous)) {
    return normalizedNext;
  }
  const delta = signedTurnAngle(previous, normalizedNext);
  return normalizeAngle(previous + delta * alpha);
}

export function projectPointOnSegment(
  point: LatLng,
  start: LatLng,
  end: LatLng,
): SegmentProjection {
  const cosLat = Math.cos(((start[0] + end[0]) * 0.5) * DEG_TO_RAD);
  const mPerDegLon = METERS_PER_DEG_LAT * cosLat;

  const ax = 0;
  const ay = 0;
  const bx = (end[1] - start[1]) * mPerDegLon;
  const by = (end[0] - start[0]) * METERS_PER_DEG_LAT;
  const px = (point[1] - start[1]) * mPerDegLon;
  const py = (point[0] - start[0]) * METERS_PER_DEG_LAT;

  const abLenSq = bx * bx + by * by;
  const fraction =
    abLenSq > 1e-9
      ? Math.max(0, Math.min(1, ((px - ax) * bx + (py - ay) * by) / abLenSq))
      : 0;

  const projLat = start[0] + (end[0] - start[0]) * fraction;
  const projLon = start[1] + (end[1] - start[1]) * fraction;
  const projected: LatLng = [projLat, projLon];

  return {
    point: projected,
    distanceMeters: haversineMeters(point, projected),
    fraction,
  };
}

export function polylineLengthMeters(polyline: readonly LatLng[]): number {
  let total = 0;
  for (let i = 0; i < polyline.length - 1; i += 1) {
    total += haversineMeters(polyline[i], polyline[i + 1]);
  }
  return total;
}

export function projectPointOnPolyline(
  point: LatLng,
  polyline: readonly LatLng[],
): PolylineProjection {
  if (polyline.length === 0) {
    return {
      point,
      distanceFromPolylineM: 0,
      distanceAlongM: 0,
      distanceRemainingM: 0,
      totalLengthM: 0,
      segmentIndex: 0,
      segmentFraction: 0,
    };
  }
  if (polyline.length === 1) {
    const dist = haversineMeters(point, polyline[0]);
    return {
      point: polyline[0],
      distanceFromPolylineM: dist,
      distanceAlongM: 0,
      distanceRemainingM: 0,
      totalLengthM: 0,
      segmentIndex: 0,
      segmentFraction: 0,
    };
  }

  let cumulative = 0;
  let totalLengthM = 0;
  const segLengths: number[] = [];
  for (let i = 0; i < polyline.length - 1; i += 1) {
    const len = haversineMeters(polyline[i], polyline[i + 1]);
    segLengths.push(len);
    totalLengthM += len;
  }

  let bestDistance = Number.POSITIVE_INFINITY;
  let bestPoint: LatLng = polyline[0];
  let bestAlong = 0;
  let bestIndex = 0;
  let bestFraction = 0;

  for (let i = 0; i < polyline.length - 1; i += 1) {
    const proj = projectPointOnSegment(point, polyline[i], polyline[i + 1]);
    if (proj.distanceMeters < bestDistance) {
      bestDistance = proj.distanceMeters;
      bestPoint = proj.point;
      bestAlong = cumulative + segLengths[i] * proj.fraction;
      bestIndex = i;
      bestFraction = proj.fraction;
    }
    cumulative += segLengths[i];
  }

  return {
    point: bestPoint,
    distanceFromPolylineM: bestDistance,
    distanceAlongM: bestAlong,
    distanceRemainingM: Math.max(0, totalLengthM - bestAlong),
    totalLengthM,
    segmentIndex: bestIndex,
    segmentFraction: bestFraction,
  };
}

export function distanceToBboxMeters(
  point: LatLng,
  bbox: readonly [minLon: number, minLat: number, maxLon: number, maxLat: number],
): number {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const clampedLat = Math.max(minLat, Math.min(maxLat, point[0]));
  const clampedLon = Math.max(minLon, Math.min(maxLon, point[1]));
  if (clampedLat === point[0] && clampedLon === point[1]) {
    return 0;
  }
  return haversineMeters(point, [clampedLat, clampedLon]);
}

const CARDINAL_LABELS_ES = [
  "norte",
  "noreste",
  "este",
  "sureste",
  "sur",
  "suroeste",
  "oeste",
  "noroeste",
] as const;

export function cardinalDirectionEs(bearing: number): string {
  const idx = Math.round(normalizeAngle(bearing) / 45) % 8;
  return CARDINAL_LABELS_ES[idx];
}
