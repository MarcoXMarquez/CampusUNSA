import { describe, expect, it } from "vitest";
import { classifyTurn, formatDistanceEs, generateInstructions } from "./instructions";
import type { RouteSegment } from "./graph";

describe("nav/instructions es-PE maneuver generator", () => {
  it.each([
    [0, "straight"],
    [15, "straight"],
    [-19, "straight"],
    [25, "slight-right"],
    [55, "slight-right"],
    [-30, "slight-left"],
    [90, "right"],
    [130, "right"],
    [-90, "left"],
    [-130, "left"],
    [145, "sharp-right"],
    [-145, "sharp-left"],
    [175, "uturn"],
    [-170, "uturn"],
  ] as const)("classifies bearing delta %d deg as %s", (delta, expected) => {
    expect(classifyTurn(delta)).toBe(expected);
  });

  it("merges consecutive straight segments and generates Spanish named turn phrases", () => {
    const segments: RouteSegment[] = [
      {
        from: [-16.406, -71.525],
        to: [-16.4055, -71.525],
        lengthMeters: 55,
        streetName: "Av. Independencia",
        wayType: "footway",
      },
      {
        from: [-16.4055, -71.525],
        to: [-16.405, -71.525],
        lengthMeters: 56,
        streetName: "Av. Independencia",
        wayType: "footway",
      },
      {
        from: [-16.405, -71.525],
        to: [-16.405, -71.524],
        lengthMeters: 106,
        streetName: "Av. Venezuela",
        wayType: "residential",
      },
    ];

    const steps = generateInstructions(segments, "Ingeniería de Sistemas");
    expect(steps).toHaveLength(3);
    expect(steps[0].maneuver).toBe("depart");
    expect(steps[0].instruction).toBe("Camina hacia el norte por Av. Independencia");
    expect(steps[0].distanceMeters).toBeCloseTo(111, 0);

    expect(steps[1].maneuver).toBe("right");
    expect(steps[1].instruction).toBe("Gira a la derecha en Av. Venezuela");
    expect(steps[1].distanceMeters).toBeCloseTo(106, 0);

    expect(steps[2].maneuver).toBe("arrive");
    expect(steps[2].instruction).toBe("Llegaste a Ingeniería de Sistemas");
    expect(steps[2].distanceMeters).toBe(0);
  });

  it("emits stairs maneuver for steps ways without silently merging them", () => {
    const segments: RouteSegment[] = [
      {
        from: [-16.406, -71.525],
        to: [-16.4055, -71.525],
        lengthMeters: 55,
        streetName: "",
        wayType: "footway",
      },
      {
        from: [-16.4055, -71.525],
        to: [-16.4052, -71.525],
        lengthMeters: 20,
        streetName: "",
        wayType: "steps",
      },
    ];

    const steps = generateInstructions(segments, "Biblioteca");
    expect(steps.map((s) => s.maneuver)).toEqual(["depart", "stairs", "arrive"]);
    expect(steps[1].instruction).toBe("Sube las escaleras");
  });

  it("formats distances cleanly in es-PE", () => {
    expect(formatDistanceEs(12)).toBe("10 m");
    expect(formatDistanceEs(48)).toBe("50 m");
    expect(formatDistanceEs(950)).toBe("950 m");
    expect(formatDistanceEs(1250)).toBe("1,3 km");
  });
});
