import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { PedestrianGraphRouter, type WalkGraphData } from "./graph";
import { CAMPUSES } from "@/lib/campus-directory";

const syntheticGraph: WalkGraphData = {
  version: 1,
  osmDate: "2026-12-06",
  bbox: [-71.53, -16.41, -71.52, -16.40],
  nodes: [
    [-16.406, -71.526], // 0: SW corner
    [-16.405, -71.526], // 1: NW corner
    [-16.405, -71.524], // 2: NE corner
    [-16.406, -71.524], // 3: SE corner
    [-16.408, -71.528], // 4: disconnected island A
    [-16.408, -71.527], // 5: disconnected island B
  ],
  names: ["", "Av. Independencia", "Av. Venezuela", "Pasaje Sur"],
  wayTypes: ["footway", "residential", "steps"],
  edges: [
    [0, 1, 111.2, 1, 1],
    [1, 2, 213.4, 2, 1],
    [2, 3, 111.2, 0, 2],
    [0, 3, 213.4, 3, 0],
    [4, 5, 106.7, 0, 0],
  ],
};

describe("nav/graph PedestrianGraphRouter", () => {
  it("routes via shortest path with virtual snapping onto edges", async () => {
    const router = new PedestrianGraphRouter(syntheticGraph);

    // Snap mid-edge along Av. Independencia (0->1) to mid-edge along Av. Venezuela (1->2)
    const result = await router.route([-16.4055, -71.526], [-16.405, -71.525], "Ingeniería de Sistemas");
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.route.osmDate).toBe("2026-12-06");
    expect(result.route.totalDistanceMeters).toBeGreaterThan(150);
    expect(result.route.totalDistanceMeters).toBeLessThan(180);
    expect(result.route.steps.some((step) => step.maneuver === "right")).toBe(true);
    expect(result.route.steps[result.route.steps.length - 1]?.instruction).toBe(
      "Llegaste a Ingeniería de Sistemas"
    );
  });

  it("handles origin and destination snapped onto the same edge", async () => {
    const router = new PedestrianGraphRouter(syntheticGraph);
    const result = await router.route([-16.4058, -71.526], [-16.4052, -71.526], "Física");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.route.totalDistanceMeters).toBeGreaterThan(55);
    expect(result.route.totalDistanceMeters).toBeLessThan(75);
  });

  it("returns OUT_OF_COVERAGE when origin is far outside graph bbox", async () => {
    const router = new PedestrianGraphRouter(syntheticGraph);
    const farLima = [-12.0464, -77.0428] as const;
    const result = await router.route(farLima, [-16.405, -71.525], "Arquitectura");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("OUT_OF_COVERAGE");
  });

  it("returns NO_PATH when destination is on a disconnected graph component", async () => {
    const router = new PedestrianGraphRouter(syntheticGraph);
    const result = await router.route([-16.4055, -71.526], [-16.408, -71.5275], "Pabellón Aislado");
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.reason).toBe("NO_PATH");
  });

  it("routes accurately on the real generated UNSA walk graph between campuses", async () => {
    const realGraphPath = path.resolve(process.cwd(), "public", "data", "unsa-walk-graph.json");
    const raw = fs.readFileSync(realGraphPath, "utf-8");
    const realGraph = JSON.parse(raw) as WalkGraphData;
    const router = new PedestrianGraphRouter(realGraph);

    const t0 = performance.now();
    const res = await router.route(
      CAMPUSES.engineering.point,
      CAMPUSES.social.point,
      "Psicología"
    );
    const elapsedMs = performance.now() - t0;

    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(elapsedMs).toBeLessThan(500);
    expect(res.route.totalDistanceMeters).toBeGreaterThan(250);
    expect(res.route.totalDistanceMeters).toBeLessThan(1500);
    expect(res.route.steps.length).toBeGreaterThanOrEqual(2);
    expect(res.route.steps[res.route.steps.length - 1]?.maneuver).toBe("arrive");
  });
});
