/**
 * Pure Spanish (es-PE) pedestrian turn-by-turn instruction generator.
 * Zero DOM dependencies.
 */

import { cardinalDirectionEs, initialBearing, signedTurnAngle, type LatLng } from "./geo";
import type { RouteSegment } from "./graph";

export type ManeuverType =
  | "depart"
  | "straight"
  | "slight-left"
  | "left"
  | "sharp-left"
  | "slight-right"
  | "right"
  | "sharp-right"
  | "uturn"
  | "stairs"
  | "arrive";

export interface RouteStep {
  index: number;
  maneuver: ManeuverType;
  instruction: string;
  distanceMeters: number;
  coordinate: LatLng;
  coordinateIndex: number;
}

export function classifyTurn(deltaDeg: number): Exclude<ManeuverType, "depart" | "stairs" | "arrive"> {
  const abs = Math.abs(deltaDeg);
  if (abs < 20) {
    return "straight";
  }
  if (abs < 60) {
    return deltaDeg > 0 ? "slight-right" : "slight-left";
  }
  if (abs <= 135) {
    return deltaDeg > 0 ? "right" : "left";
  }
  if (abs < 155) {
    return deltaDeg > 0 ? "sharp-right" : "sharp-left";
  }
  return "uturn";
}

function buildManeuverInstruction(
  maneuver: ManeuverType,
  streetName: string,
  bearing?: number,
): string {
  const cleanName = streetName.trim();

  if (maneuver === "depart") {
    const dir = cardinalDirectionEs(bearing ?? 0);
    return cleanName ? `Camina hacia el ${dir} por ${cleanName}` : `Camina hacia el ${dir}`;
  }
  if (maneuver === "stairs") {
    return cleanName ? `Sube las escaleras en ${cleanName}` : "Sube las escaleras";
  }
  if (maneuver === "straight") {
    return cleanName ? `Sigue recto por ${cleanName}` : "Sigue recto";
  }
  if (maneuver === "slight-right") {
    return cleanName
      ? `Gira ligeramente a la derecha en ${cleanName}`
      : "Gira ligeramente a la derecha";
  }
  if (maneuver === "slight-left") {
    return cleanName
      ? `Gira ligeramente a la izquierda en ${cleanName}`
      : "Gira ligeramente a la izquierda";
  }
  if (maneuver === "right") {
    return cleanName ? `Gira a la derecha en ${cleanName}` : "Gira a la derecha";
  }
  if (maneuver === "left") {
    return cleanName ? `Gira a la izquierda en ${cleanName}` : "Gira a la izquierda";
  }
  if (maneuver === "sharp-right") {
    return cleanName
      ? `Gira pronunciadamente a la derecha en ${cleanName}`
      : "Gira pronunciadamente a la derecha";
  }
  if (maneuver === "sharp-left") {
    return cleanName
      ? `Gira pronunciadamente a la izquierda en ${cleanName}`
      : "Gira pronunciadamente a la izquierda";
  }
  if (maneuver === "uturn") {
    return cleanName ? `Da la vuelta en ${cleanName}` : "Da la vuelta";
  }
  return "Sigue recto";
}

export function generateInstructions(
  segments: readonly RouteSegment[],
  destinationName: string,
): RouteStep[] {
  if (segments.length === 0) {
    return [];
  }

  interface DraftStep {
    maneuver: ManeuverType;
    streetName: string;
    distanceMeters: number;
    coordinate: LatLng;
    coordinateIndex: number;
    bearing: number;
  }

  const first = segments[0];
  const firstBearing = initialBearing(first.from, first.to);
  const drafts: DraftStep[] = [
    {
      maneuver: first.wayType === "steps" ? "stairs" : "depart",
      streetName: first.streetName,
      distanceMeters: first.lengthMeters,
      coordinate: first.from,
      coordinateIndex: 0,
      bearing: firstBearing,
    },
  ];

  let prevBearing = firstBearing;
  let prevWayType = first.wayType;

  for (let i = 1; i < segments.length; i += 1) {
    const seg = segments[i];
    const segBearing = initialBearing(seg.from, seg.to);
    const delta = signedTurnAngle(prevBearing, segBearing);
    const turn = classifyTurn(delta);
    const current = drafts[drafts.length - 1];

    if (seg.wayType === "steps") {
      if (prevWayType === "steps" && turn === "straight") {
        current.distanceMeters += seg.lengthMeters;
      } else {
        drafts.push({
          maneuver: "stairs",
          streetName: seg.streetName,
          distanceMeters: seg.lengthMeters,
          coordinate: seg.from,
          coordinateIndex: i,
          bearing: segBearing,
        });
      }
    } else if (turn === "straight" && prevWayType !== "steps") {
      current.distanceMeters += seg.lengthMeters;
      if (!current.streetName && seg.streetName) {
        current.streetName = seg.streetName;
      }
    } else {
      drafts.push({
        maneuver: turn,
        streetName: seg.streetName,
        distanceMeters: seg.lengthMeters,
        coordinate: seg.from,
        coordinateIndex: i,
        bearing: segBearing,
      });
    }

    prevBearing = segBearing;
    prevWayType = seg.wayType;
  }

  const steps: RouteStep[] = drafts.map((draft, index) => ({
    index,
    maneuver: draft.maneuver,
    instruction: buildManeuverInstruction(draft.maneuver, draft.streetName, draft.bearing),
    distanceMeters: Math.round(draft.distanceMeters),
    coordinate: draft.coordinate,
    coordinateIndex: draft.coordinateIndex,
  }));

  const lastSeg = segments[segments.length - 1];
  steps.push({
    index: steps.length,
    maneuver: "arrive",
    instruction: `Llegaste a ${destinationName}`,
    distanceMeters: 0,
    coordinate: lastSeg.to,
    coordinateIndex: segments.length,
  });

  return steps;
}

export function formatDistanceEs(meters: number): string {
  const safe = Math.max(0, meters);
  if (safe >= 1000) {
    const km = (safe / 1000).toFixed(1).replace(".", ",");
    return `${km} km`;
  }
  if (safe < 15) {
    return `${Math.max(5, Math.round(safe / 5) * 5)} m`;
  }
  return `${Math.round(safe / 5) * 5} m`;
}
