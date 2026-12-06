import React from "react";
import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NavigationView } from "./NavigationView";
import type { Route, Router } from "@/lib/nav/graph";

let capturedOnPan: (() => void) | null = null;

vi.mock("./NavigationMap", () => ({
  NavigationMap: ({ onUserPan }: { onUserPan: () => void }) => {
    capturedOnPan = onUserPan;
    return <div data-testid="mock-nav-map" />;
  },
}));

const sampleRoute: Route = {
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

const destination = {
  schoolId: "systems",
  schoolName: "Ingeniería de Sistemas",
  point: [-16.405, -71.524] as const,
  isApproximate: false,
};

describe("NavigationView UI states and fallbacks", () => {
  afterEach(() => {
    cleanup();
    capturedOnPan = null;
    vi.restoreAllMocks();
    Object.defineProperty(document, "visibilityState", {
      value: "visible",
      configurable: true,
    });
  });

  it("guides user through consent -> navigating -> recenter -> visibility pause -> resume -> exit", async () => {
    let geoCb: PositionCallback | null = null;
    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition: vi.fn((cb: PositionCallback) => {
          geoCb = cb;
          return 1;
        }),
        clearWatch: vi.fn(),
      },
      configurable: true,
    });

    const router: Router = {
      route: vi.fn().mockResolvedValue({ ok: true, route: sampleRoute }),
    };
    const onExit = vi.fn();

    render(<NavigationView destination={destination} onExit={onExit} routerOverride={router} />);

    // 1. Privacy explainer sheet
    expect(screen.getByText(/Usamos tu ubicación solo mientras navegas/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Iniciar navegación" }));

    // 2. First GPS fix triggers route calculation and maneuver banner
    await act(async () => {
      geoCb?.({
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
      expect(screen.getByText("Camina hacia el norte por Av. Independencia")).toBeInTheDocument();
      expect(screen.getByText("Gira a la derecha en Av. Venezuela")).toBeInTheDocument();
    });

    // 3. Panning map shows "Recentrar" pill
    expect(screen.queryByRole("button", { name: "Recentrar" })).not.toBeInTheDocument();
    act(() => {
      capturedOnPan?.();
    });
    expect(screen.getByRole("button", { name: "Recentrar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Recentrar" }));
    expect(screen.queryByRole("button", { name: "Recentrar" })).not.toBeInTheDocument();

    // 4. Visibility hidden pauses and shows Resume sheet
    Object.defineProperty(document, "visibilityState", {
      value: "hidden",
      configurable: true,
    });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(screen.getByRole("dialog", { name: "Reanudar navegación" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Salir" }));
    expect(onExit).toHaveBeenCalledTimes(1);
  });

  it("shows fallback gate picker and Google/Apple Maps links when permission is denied or out of coverage", async () => {
    const router: Router = {
      route: vi.fn().mockResolvedValue({
        ok: false,
        reason: "OUT_OF_COVERAGE",
        message: "Tu ubicación está fuera de la zona peatonal de la UNSA.",
      }),
    };

    Object.defineProperty(navigator, "geolocation", {
      value: {
        watchPosition: vi.fn((cb: PositionCallback) => {
          cb({
            coords: {
              latitude: -12.0464,
              longitude: -77.0428,
              accuracy: 10,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: 2000,
            toJSON: () => ({}),
          });
          return 2;
        }),
        clearWatch: vi.fn(),
      },
      configurable: true,
    });

    render(<NavigationView destination={destination} onExit={vi.fn()} routerOverride={router} />);
    fireEvent.click(screen.getByRole("button", { name: "Iniciar navegación" }));

    await waitFor(() => {
      expect(screen.getByText(/fuera de la zona peatonal/i)).toBeInTheDocument();
    });

    const gmaps = screen.getByRole("link", { name: /Abrir en Google Maps/i });
    expect(gmaps).toHaveAttribute("href", expect.stringContaining("destination=-16.405,-71.524"));
    const amaps = screen.getByRole("link", { name: /Abrir en Apple Maps/i });
    expect(amaps).toHaveAttribute("href", expect.stringContaining("daddr=-16.405,-71.524"));
    expect(screen.getByRole("button", { name: /Puerta Av\. Independencia/i })).toBeInTheDocument();
  });
});
