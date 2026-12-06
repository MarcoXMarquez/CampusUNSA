"use client";

import React, { useEffect, useRef, useState } from "react";
import type * as maplibregl from "maplibre-gl";
import { prefersReducedMotion } from "@/hooks/useOverlayMotion";
import { UNSA_NAV_BBOX } from "@/lib/campus-directory";
import { projectPointOnPolyline, type LatLng } from "@/lib/nav/geo";
import type { Route } from "@/lib/nav/graph";
import type { LocationFix, NavigationDestination } from "@/lib/nav/session";
import {
  ensurePmtilesProtocol,
  isDarkColorScheme,
  readRgbToken,
  resolveMapStyleUrl,
} from "@/lib/nav/maplibre-setup";
import "maplibre-gl/dist/maplibre-gl.css";
import "@/components/views/campus/campus-map.css";

const WALKED_SOURCE_ID = "nav-route-walked";
const REMAINING_SOURCE_ID = "nav-route-remaining";

function toGeoJsonCoords(coords: readonly LatLng[]): [number, number][] {
  return coords.map(([lat, lon]) => [lon, lat]);
}

function emptyLineFeature() {
  return {
    type: "Feature" as const,
    properties: {},
    geometry: {
      type: "LineString" as const,
      coordinates: [] as [number, number][],
    },
  };
}

function createUserPuckElement(): HTMLDivElement {
  const root = document.createElement("div");
  root.className = "nav-user-puck";
  const cone = document.createElement("span");
  cone.className = "nav-user-puck__cone";
  const dot = document.createElement("span");
  dot.className = "nav-user-puck__dot";
  root.append(cone, dot);
  return root;
}

function createDestinationMarkerElement(label: string): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.className = "campus-marker-school";
  const pill = document.createElement("span");
  pill.className = "campus-marker-school__pill shadow-layer-raised";
  pill.textContent = label;
  const dot = document.createElement("span");
  dot.className = "campus-marker-school__dot";
  wrapper.append(pill, dot);
  return wrapper;
}

function ensureRouteLayers(map: maplibregl.Map): void {
  const accentColor = readRgbToken("--brand-action", "186 19 26");
  const mutedColor = readRgbToken("--ink-muted", "102 102 108");
  const casingColor = readRgbToken("--surface-card", "255 255 255");

  if (!map.getSource(WALKED_SOURCE_ID)) {
    map.addSource(WALKED_SOURCE_ID, { type: "geojson", data: emptyLineFeature() });
  }
  if (!map.getSource(REMAINING_SOURCE_ID)) {
    map.addSource(REMAINING_SOURCE_ID, { type: "geojson", data: emptyLineFeature() });
  }

  if (!map.getLayer("nav-route-walked-line")) {
    map.addLayer({
      id: "nav-route-walked-line",
      type: "line",
      source: WALKED_SOURCE_ID,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": mutedColor,
        "line-opacity": 0.45,
        "line-width": 7,
      },
    });
  }

  if (!map.getLayer("nav-route-remaining-casing")) {
    map.addLayer({
      id: "nav-route-remaining-casing",
      type: "line",
      source: REMAINING_SOURCE_ID,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": casingColor,
        "line-opacity": 0.9,
        "line-width": 11,
      },
    });
  }

  if (!map.getLayer("nav-route-remaining-line")) {
    map.addLayer({
      id: "nav-route-remaining-line",
      type: "line",
      source: REMAINING_SOURCE_ID,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": accentColor,
        "line-width": 7,
      },
    });
  }
}

export interface NavigationMapProps {
  destination: NavigationDestination;
  route: Route | null;
  lastFix: LocationFix | null;
  heading: number;
  followMode: boolean;
  overviewMode: boolean;
  previewOnly: boolean;
  onUserPan: () => void;
}

/**
 * Full-screen heading-up MapLibre GL JS navigation canvas backed by self-hosted PMTiles.
 */
export function NavigationMap({
  destination,
  route,
  lastFix,
  heading,
  followMode,
  overviewMode,
  previewOnly,
  onUserPan,
}: NavigationMapProps): React.JSX.Element {
  const containerRef = useRef<HTMLDivElement>(null);
  const onUserPanRef = useRef(onUserPan);
  onUserPanRef.current = onUserPan;

  const userMarkerRef = useRef<maplibregl.Marker | null>(null);
  const destMarkerRef = useRef<maplibregl.Marker | null>(null);

  const [ready, setReady] = useState<{
    map: maplibregl.Map;
    lib: typeof maplibregl;
  } | null>(null);
  const [styleEpoch, setStyleEpoch] = useState(0);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    let disposed = false;
    let mapInstance: maplibregl.Map | null = null;
    let mediaQuery: MediaQueryList | null = null;

    const handleSchemeChange = (event: MediaQueryListEvent) => {
      if (!mapInstance) return;
      mapInstance.setStyle(resolveMapStyleUrl(event.matches));
      mapInstance.once("style.load", () => {
        if (!disposed && mapInstance) {
          ensureRouteLayers(mapInstance);
          setStyleEpoch((v) => v + 1);
        }
      });
    };

    void import("maplibre-gl").then((mod) => {
      if (disposed) return;
      const lib = mod;
      ensurePmtilesProtocol(lib);

      const dark = isDarkColorScheme();
      const [destLat, destLon] = destination.point;
      mapInstance = new lib.Map({
        container: element,
        style: resolveMapStyleUrl(dark),
        center: [destLon, destLat],
        zoom: 17,
        pitch: 45,
        minZoom: 12,
        maxZoom: 20,
        maxBounds: [
          [UNSA_NAV_BBOX[0] - 0.01, UNSA_NAV_BBOX[1] - 0.01],
          [UNSA_NAV_BBOX[2] + 0.01, UNSA_NAV_BBOX[3] + 0.01],
        ],
        attributionControl: false,
      });

      mapInstance.addControl(new lib.AttributionControl({ compact: true }), "bottom-left");

      mapInstance.on("dragstart", () => {
        onUserPanRef.current();
      });

      mapInstance.on("load", () => {
        if (disposed || !mapInstance) return;
        ensureRouteLayers(mapInstance);

        const destEl = createDestinationMarkerElement(destination.schoolName);
        destMarkerRef.current = new lib.Marker({ element: destEl, anchor: "bottom" })
          .setLngLat([destLon, destLat])
          .addTo(mapInstance);

        setReady({ map: mapInstance, lib });
      });

      if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
        mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
        mediaQuery.addEventListener?.("change", handleSchemeChange);
      }
    });

    return () => {
      disposed = true;
      mediaQuery?.removeEventListener?.("change", handleSchemeChange);
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      destMarkerRef.current?.remove();
      destMarkerRef.current = null;
      mapInstance?.remove();
      setReady(null);
    };
  }, [destination.point, destination.schoolName]);

  // Update walked vs remaining GeoJSON route geometry
  useEffect(() => {
    if (!ready) return;
    const { map } = ready;
    const walkedSrc = map.getSource(WALKED_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    const remainingSrc = map.getSource(REMAINING_SOURCE_ID) as maplibregl.GeoJSONSource | undefined;
    if (!walkedSrc || !remainingSrc) return;

    if (!route || route.coordinates.length < 2) {
      walkedSrc.setData(emptyLineFeature());
      remainingSrc.setData(emptyLineFeature());
      return;
    }

    if (!lastFix || previewOnly) {
      walkedSrc.setData(emptyLineFeature());
      remainingSrc.setData({
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: toGeoJsonCoords(route.coordinates) },
      });
      return;
    }

    const proj = projectPointOnPolyline(lastFix.point, route.coordinates);
    const walkedCoords: LatLng[] = [
      ...route.coordinates.slice(0, proj.segmentIndex + 1),
      proj.point,
    ];
    const remainingCoords: LatLng[] = [
      proj.point,
      ...route.coordinates.slice(proj.segmentIndex + 1),
    ];

    walkedSrc.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: toGeoJsonCoords(walkedCoords) },
    });
    remainingSrc.setData({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: toGeoJsonCoords(remainingCoords) },
    });
  }, [ready, route, lastFix, previewOnly, styleEpoch]);

  // Update user puck marker
  useEffect(() => {
    if (!ready || !lastFix) return;
    const { map, lib } = ready;
    const [lat, lon] = lastFix.point;
    if (!userMarkerRef.current) {
      const el = createUserPuckElement();
      userMarkerRef.current = new lib.Marker({
        element: el,
        anchor: "center",
        rotationAlignment: "map",
      })
        .setLngLat([lon, lat])
        .setRotation(heading)
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([lon, lat]).setRotation(heading);
    }
  }, [ready, lastFix, heading]);

  // Camera control: overview fitBounds vs heading-up follow mode
  useEffect(() => {
    if (!ready) return;
    const { map, lib } = ready;
    const duration = prefersReducedMotion() ? 0 : 420;

    if ((overviewMode || previewOnly) && route && route.coordinates.length >= 2) {
      const bounds = new lib.LngLatBounds();
      for (const [lat, lon] of route.coordinates) {
        bounds.extend([lon, lat]);
      }
      map.fitBounds(bounds, {
        padding: { top: 150, right: 56, bottom: 130, left: 56 },
        pitch: 0,
        bearing: 0,
        duration,
      });
      return;
    }

    if (followMode && lastFix) {
      const [lat, lon] = lastFix.point;
      map.easeTo({
        center: [lon, lat],
        zoom: 18,
        pitch: 48,
        bearing: heading,
        duration,
      });
    }
  }, [ready, followMode, overviewMode, previewOnly, route, lastFix, heading]);

  return (
    <div className="campus-map campus-map--nav absolute inset-0 h-full w-full bg-surface-inset">
      <div
        ref={containerRef}
        role="region"
        aria-label="Mapa de navegación peatonal"
        className="h-full w-full"
      />
    </div>
  );
}
