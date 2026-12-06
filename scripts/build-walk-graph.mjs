#!/usr/bin/env node
// ==============================================================================
// CampusUNSA — Build Client-Side Pedestrian Routing Graph from OpenStreetMap
// Extracts walkable OSM ways around the 3 UNSA campuses (+ ~1.5 km buffer)
// and writes a compact, offline-ready graph to frontend/public/data/.
// ==============================================================================

import fs from "fs";
import path from "path";
import zlib from "zlib";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

// Bounding box covering UNSA Ingenierias, Biomedicas, Sociales + ~1.5 km buffer
// Format: [minLon, minLat, maxLon, maxLat]
export const UNSA_BBOX = [-71.55, -16.428, -71.504, -16.389];
const [MIN_LON, MIN_LAT, MAX_LON, MAX_LAT] = UNSA_BBOX;

const WALKABLE_HIGHWAYS = new Set([
  "footway",
  "path",
  "pedestrian",
  "steps",
  "service",
  "residential",
  "living_street",
  "tertiary",
  "secondary",
  "primary",
  "unclassified",
  "track",
]);

const FORBIDDEN_ACCESS = new Set(["private", "no"]);

const OVERPASS_ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://lz4.overpass-api.de/api/interpreter",
];

const EARTH_RADIUS_M = 6371000;

function haversineMeters(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function roundCoord(value) {
  return Math.round(value * 1e6) / 1e6;
}

function roundLength(meters) {
  return Math.max(0.1, Math.round(meters * 10) / 10);
}

function buildOverpassQuery() {
  const regex = Array.from(WALKABLE_HIGHWAYS).join("|");
  const bboxStr = `${MIN_LAT},${MIN_LON},${MAX_LAT},${MAX_LON}`;
  return [
    "[out:json][timeout:60];",
    "(",
    `  way["highway"~"^(${regex})$"](${bboxStr});`,
    ");",
    "(._;>;);",
    "out body;",
  ].join("\n");
}

async function fetchOverpassData() {
  const query = buildOverpassQuery();
  let lastError = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    console.log(`==> Querying Overpass API: ${endpoint}`);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "User-Agent": "CampusUNSA-WalkGraphBuilder/1.0 (https://github.com/MarcoXMarquez/CampusUNSA)",
        },
        body: `data=${encodeURIComponent(query)}`,
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
      const data = await response.json();
      if (!data || !Array.isArray(data.elements)) {
        throw new Error("Invalid Overpass JSON payload");
      }
      return data;
    } catch (error) {
      lastError = error;
      console.warn(`  [WARN] Endpoint failed (${endpoint}): ${error.message}`);
    }
  }

  throw new Error(`All Overpass endpoints failed. Last error: ${lastError?.message}`);
}

export function buildCompactGraph(overpassJson) {
  const osmNodes = new Map();
  const osmWays = [];

  for (const el of overpassJson.elements) {
    if (el.type === "node" && typeof el.lat === "number" && typeof el.lon === "number") {
      osmNodes.set(el.id, [roundCoord(el.lat), roundCoord(el.lon)]);
    } else if (el.type === "way" && Array.isArray(el.nodes) && el.nodes.length >= 2) {
      osmWays.push(el);
    }
  }

  const nodeIdToIndex = new Map();
  const nodes = [];
  const nameToIndex = new Map([["", 0]]);
  const names = [""];
  const wayTypeToIndex = new Map();
  const wayTypes = [];
  const edges = [];

  const getNodeIndex = (osmId) => {
    let idx = nodeIdToIndex.get(osmId);
    if (idx !== undefined) return idx;
    const coord = osmNodes.get(osmId);
    if (!coord) return -1;
    idx = nodes.length;
    nodes.push(coord);
    nodeIdToIndex.set(osmId, idx);
    return idx;
  };

  const getNameIndex = (rawName) => {
    const clean = typeof rawName === "string" ? rawName.trim() : "";
    let idx = nameToIndex.get(clean);
    if (idx === undefined) {
      idx = names.length;
      names.push(clean);
      nameToIndex.set(clean, idx);
    }
    return idx;
  };

  const getWayTypeIndex = (rawType) => {
    let idx = wayTypeToIndex.get(rawType);
    if (idx === undefined) {
      idx = wayTypes.length;
      wayTypes.push(rawType);
      wayTypeToIndex.set(rawType, idx);
    }
    return idx;
  };

  for (const way of osmWays) {
    const tags = way.tags || {};
    const highway = tags.highway;
    if (!WALKABLE_HIGHWAYS.has(highway)) continue;
    if (FORBIDDEN_ACCESS.has(tags.access) || FORBIDDEN_ACCESS.has(tags.foot)) continue;
    if (tags.indoor === "yes" && tags.access && tags.access !== "yes") continue;

    const nameIdx = getNameIndex(tags.name);
    const wayTypeIdx = getWayTypeIndex(highway);

    for (let i = 0; i < way.nodes.length - 1; i += 1) {
      const a = getNodeIndex(way.nodes[i]);
      const b = getNodeIndex(way.nodes[i + 1]);
      if (a < 0 || b < 0 || a === b) continue;

      const [latA, lonA] = nodes[a];
      const [latB, lonB] = nodes[b];
      const len = roundLength(haversineMeters(latA, lonA, latB, lonB));
      edges.push([a, b, len, nameIdx, wayTypeIdx]);
    }
  }

  const osmDate =
    typeof overpassJson.osm3s?.timestamp_osm_base === "string"
      ? overpassJson.osm3s.timestamp_osm_base.slice(0, 10)
      : new Date().toISOString().slice(0, 10);

  return {
    version: 1,
    osmDate,
    bbox: UNSA_BBOX,
    nodes,
    names,
    wayTypes,
    edges,
  };
}

async function main() {
  const outPath =
    process.argv[2] ||
    path.join(rootDir, "frontend", "public", "data", "unsa-walk-graph.json");

  const overpassJson = await fetchOverpassData();
  const graph = buildCompactGraph(overpassJson);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const serialized = JSON.stringify(graph);
  fs.writeFileSync(outPath, serialized, "utf-8");

  const gzipped = zlib.gzipSync(Buffer.from(serialized, "utf-8"));
  const rawKb = (Buffer.byteLength(serialized, "utf-8") / 1024).toFixed(1);
  const gzKb = (gzipped.length / 1024).toFixed(1);

  console.log(`==> Walk graph written to ${path.relative(rootDir, outPath)}`);
  console.log(`    OSM Date : ${graph.osmDate}`);
  console.log(`    BBox     : [${graph.bbox.join(", ")}]`);
  console.log(`    Nodes    : ${graph.nodes.length}`);
  console.log(`    Edges    : ${graph.edges.length}`);
  console.log(`    Names    : ${graph.names.length}`);
  console.log(`    Size     : ${rawKb} KB raw / ${gzKb} KB gzipped`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error(`[FAIL] ${err.message}`);
    process.exit(1);
  });
}
