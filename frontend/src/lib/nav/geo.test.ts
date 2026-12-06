import { describe, expect, it } from "vitest";
import {
  cardinalDirectionEs,
  haversineMeters,
  initialBearing,
  polylineLengthMeters,
  projectPointOnPolyline,
  signedTurnAngle,
  smoothHeading,
} from "./geo";

describe("nav/geo utilities", () => {
  it("computes haversine distance accurately between UNSA campuses", () => {
    const engineering = [-16.405455, -71.524754] as const;
    const social = [-16.406257, -71.521471] as const;
    const dist = haversineMeters(engineering, social);
    expect(dist).toBeGreaterThan(330);
    expect(dist).toBeLessThan(390);
    expect(haversineMeters(engineering, engineering)).toBe(0);
  });

  it("computes cardinal bearings and signed turn angles", () => {
    const origin = [-16.405, -71.525] as const;
    expect(initialBearing(origin, [-16.404, -71.525])).toBeCloseTo(0, 0);
    expect(initialBearing(origin, [-16.405, -71.524])).toBeCloseTo(90, 0);
    expect(initialBearing(origin, [-16.406, -71.525])).toBeCloseTo(180, 0);
    expect(initialBearing(origin, [-16.405, -71.526])).toBeCloseTo(270, 0);

    expect(signedTurnAngle(0, 90)).toBeCloseTo(90, 5);
    expect(signedTurnAngle(90, 0)).toBeCloseTo(-90, 5);
    expect(signedTurnAngle(350, 10)).toBeCloseTo(20, 5);
    expect(signedTurnAngle(10, 350)).toBeCloseTo(-20, 5);
    expect(Math.abs(signedTurnAngle(0, 180))).toBeCloseTo(180, 5);

    expect(cardinalDirectionEs(5)).toBe("norte");
    expect(cardinalDirectionEs(90)).toBe("este");
    expect(cardinalDirectionEs(180)).toBe("sur");
    expect(cardinalDirectionEs(270)).toBe("oeste");
  });

  it("smooths circular heading across the 360/0 boundary", () => {
    expect(smoothHeading(null, 120)).toBe(120);
    const wrapped = smoothHeading(355, 5, 0.5);
    expect(wrapped === 0 || wrapped === 360 || Math.abs(wrapped - 0) < 0.01).toBe(true);
    const smallStep = smoothHeading(10, 350, 0.25);
    expect(smallStep).toBeCloseTo(5, 1);
  });

  it("projects a point onto a multi-segment polyline with remaining distance", () => {
    const line = [
      [-16.406, -71.525] as const,
      [-16.405, -71.525] as const, // ~111 m north
      [-16.405, -71.524] as const, // ~106 m east
    ];
    const total = polylineLengthMeters(line);
    expect(total).toBeGreaterThan(200);
    expect(total).toBeLessThan(230);

    // Midpoint of first segment, shifted slightly east (~10 m)
    const proj = projectPointOnPolyline([-16.4055, -71.5249], line);
    expect(proj.segmentIndex).toBe(0);
    expect(proj.distanceFromPolylineM).toBeGreaterThan(8);
    expect(proj.distanceFromPolylineM).toBeLessThan(14);
    expect(proj.distanceAlongM + proj.distanceRemainingM).toBeCloseTo(total, 1);
    expect(proj.distanceAlongM).toBeGreaterThan(50);
    expect(proj.distanceAlongM).toBeLessThan(62);
  });
});
