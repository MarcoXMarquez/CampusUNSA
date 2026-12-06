import { describe, expect, it } from "vitest";
import { sampleTrackFixes } from "./simulator";

describe("nav/simulator dev walk track generator", () => {
  it("samples evenly spaced GPS fixes with headings and timestamps along a track", () => {
    const track = [
      [-16.406, -71.525] as const,
      [-16.405, -71.525] as const, // ~111 m north
      [-16.405, -71.524] as const, // ~106 m east
    ];

    const fixes = sampleTrackFixes(track, {
      stepMeters: 20,
      speedMps: 1.3,
      startTimestampMs: 1_000_000,
    });

    expect(fixes.length).toBeGreaterThanOrEqual(11);
    expect(fixes[0].point).toEqual(track[0]);
    expect(fixes[fixes.length - 1].point).toEqual(track[track.length - 1]);
    expect(fixes[0].headingDeg).toBeCloseTo(0, 0);
    expect(fixes[fixes.length - 1].headingDeg).toBeCloseTo(90, 0);
    expect(fixes[fixes.length - 1].timestampMs).toBeGreaterThan(fixes[0].timestampMs);
  });
});
