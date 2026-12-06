"use client";

import React, { useEffect, useRef, useState } from "react";
import { Minus, Plus } from "@phosphor-icons/react";
import type * as maplibregl from "maplibre-gl";
import { prefersReducedMotion } from "@/hooks/useOverlayMotion";
import { CAMPUSES, UNSA_NAV_BBOX, type CampusId, type MapSelection } from "@/lib/campus-directory";
import { campusMessages as messages } from "@/lib/messages/campus-messages";
import {
  ensurePmtilesProtocol,
  isDarkColorScheme,
  resolveMapStyleUrl,
  warmOfflineMapAssets,
} from "@/lib/nav/maplibre-setup";
import "maplibre-gl/dist/maplibre-gl.css";
import "./campus-map.css";

const campusIds: readonly CampusId[] = ["engineering", "biomedical", "social"];

function createCampusMarkerElement(id: CampusId, label: string, onClick: () => void): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "campus-marker-campus shadow-layer-raised";
  button.setAttribute("aria-label", label);

  const dot = document.createElement("span");
  dot.className = `campus-marker-dot campus-marker-dot--${id}`;
  dot.setAttribute("aria-hidden", "true");

  const text = document.createElement("span");
  text.textContent = label;

  button.append(dot, text);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    onClick();
  });
  return button;
}

function createSchoolMarkerElement(label: string): HTMLDivElement {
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

export function CampusMap({
  selected,
  onSelectCampus,
}: {
  selected: MapSelection | null;
  onSelectCampus: (id: CampusId) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onSelectRef = useRef(onSelectCampus);
  onSelectRef.current = onSelectCampus;

  const [ready, setReady] = useState<{
    map: maplibregl.Map;
    lib: typeof maplibregl;
  } | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    warmOfflineMapAssets();
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    let disposed = false;
    let mapInstance: maplibregl.Map | null = null;
    let mediaQuery: MediaQueryList | null = null;
    const markers: maplibregl.Marker[] = [];

    const handleSchemeChange = (event: MediaQueryListEvent) => {
      mapInstance?.setStyle(resolveMapStyleUrl(event.matches));
    };

    void import("maplibre-gl")
      .then((mod) => {
        if (disposed) return;
        const lib = mod;
        ensurePmtilesProtocol(lib);

        const dark = isDarkColorScheme();
        mapInstance = new lib.Map({
          container: element,
          style: resolveMapStyleUrl(dark),
          center: [CAMPUSES.engineering.point[1], CAMPUSES.engineering.point[0]],
          zoom: 15,
          minZoom: 12,
          maxZoom: 19,
          maxBounds: [
            [UNSA_NAV_BBOX[0] - 0.01, UNSA_NAV_BBOX[1] - 0.01],
            [UNSA_NAV_BBOX[2] + 0.01, UNSA_NAV_BBOX[3] + 0.01],
          ],
          attributionControl: false,
        });

        mapInstance.addControl(
          new lib.AttributionControl({ compact: true }),
          "bottom-left",
        );

        mapInstance.on("load", () => {
          if (disposed || !mapInstance) return;
          for (const id of campusIds) {
            const campus = CAMPUSES[id];
            const el = createCampusMarkerElement(id, campus.name, () => onSelectRef.current(id));
            const marker = new lib.Marker({ element: el, anchor: "center" })
              .setLngLat([campus.point[1], campus.point[0]])
              .addTo(mapInstance);
            markers.push(marker);
          }
          setReady({ map: mapInstance, lib });
          setStatus("ready");
        });

        mapInstance.on("error", () => {
          if (!disposed && !mapInstance?.loaded()) {
            setStatus("error");
          }
        });

        if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
          mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
          mediaQuery.addEventListener?.("change", handleSchemeChange);
        }
      })
      .catch(() => {
        if (!disposed) setStatus("error");
      });

    return () => {
      disposed = true;
      mediaQuery?.removeEventListener?.("change", handleSchemeChange);
      for (const marker of markers) {
        marker.remove();
      }
      mapInstance?.remove();
      setReady(null);
    };
  }, [attempt]);

  useEffect(() => {
    if (!ready) return;
    const { map, lib } = ready;
    const duration = prefersReducedMotion() ? 0 : 380;

    if (!selected) {
      const bounds = new lib.LngLatBounds();
      for (const id of campusIds) {
        const [lat, lon] = CAMPUSES[id].point;
        bounds.extend([lon, lat]);
      }
      map.fitBounds(bounds, {
        padding: { top: 72, right: 56, bottom: 56, left: 52 },
        duration,
      });
      return;
    }

    const [lat, lon] = selected.point;
    map.easeTo({
      center: [lon, lat],
      zoom: 17,
      bearing: 0,
      pitch: 0,
      duration,
    });

    if (selected.campus && selected.point === CAMPUSES[selected.campus].point) {
      return;
    }

    const el = createSchoolMarkerElement(selected.label);
    const schoolMarker = new lib.Marker({ element: el, anchor: "bottom" })
      .setLngLat([lon, lat])
      .addTo(map);

    return () => {
      schoolMarker.remove();
    };
  }, [ready, selected]);

  return (
    <div className="campus-map relative isolate h-full w-full overflow-hidden bg-surface-inset">
      <div
        ref={containerRef}
        role="region"
        aria-label={messages.communityMap}
        className="h-full w-full"
      />
      {ready && status === "ready" && (
        <div className="campus-glass shadow-layer-raised absolute bottom-2.5 right-2.5 z-[500] grid divide-y divide-subtle overflow-hidden rounded-[14px] border border-subtle text-brand-action">
          <button
            type="button"
            aria-label={messages.zoomIn}
            onClick={() => ready.map.zoomIn({ duration: prefersReducedMotion() ? 0 : 200 })}
            className="interactive-surface grid h-11 w-11 place-items-center cursor-pointer"
          >
            <Plus size={20} weight="bold" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={messages.zoomOut}
            onClick={() => ready.map.zoomOut({ duration: prefersReducedMotion() ? 0 : 200 })}
            className="interactive-surface grid h-11 w-11 place-items-center cursor-pointer"
          >
            <Minus size={20} weight="bold" aria-hidden="true" />
          </button>
        </div>
      )}
      {status !== "ready" && (
        <div className="absolute inset-0 z-[500] grid place-content-center gap-2 bg-surface-inset p-6 pt-16 text-center">
          {status === "loading" ? (
            <div role="status" aria-label={messages.loading} className="w-40 animate-pulse space-y-3">
              <div className="h-4 w-full rounded bg-surface-elevated" />
              <div className="h-4 w-2/3 rounded bg-surface-elevated" />
            </div>
          ) : (
            <>
              <p role="alert" className="text-ios-subhead text-ink-secondary">
                {messages.mapError}
              </p>
              <button
                type="button"
                onClick={() => {
                  setReady(null);
                  setStatus("loading");
                  setAttempt((value) => value + 1);
                }}
                className="interactive-surface mx-auto min-h-11 rounded-lg px-3 font-semibold text-ios-subhead text-brand-action cursor-pointer"
              >
                {messages.retry}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
