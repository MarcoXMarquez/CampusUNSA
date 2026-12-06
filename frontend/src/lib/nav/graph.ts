/**
 * Client-side pedestrian walk graph loader, edge snapping, and A* routing behind a clean Router interface.
 * Zero DOM dependencies and zero external routing calls.
 */

import {
  distanceToBboxMeters,
  haversineMeters,
  projectPointOnSegment,
  type LatLng,
} from "./geo";
import { generateInstructions, type RouteStep } from "./instructions";

export const WALKING_SPEED_MPS = 1.3;
export const COVERAGE_MARGIN_METERS = 1500;
export const DEFAULT_MAX_SNAP_METERS = 350;

export interface WalkGraphData {
  version: 1;
  osmDate: string;
  bbox: readonly [minLon: number, minLat: number, maxLon: number, maxLat: number];
  nodes: readonly (readonly [latitude: number, longitude: number])[];
  names: readonly string[];
  wayTypes: readonly string[];
  edges: readonly (readonly [
    fromIndex: number,
    toIndex: number,
    lengthMeters: number,
    nameIndex: number,
    wayTypeIndex: number,
  ])[];
}

export interface RouteSegment {
  from: LatLng;
  to: LatLng;
  lengthMeters: number;
  streetName: string;
  wayType: string;
}

export interface Route {
  origin: LatLng;
  destination: LatLng;
  coordinates: readonly LatLng[];
  segments: readonly RouteSegment[];
  totalDistanceMeters: number;
  estimatedDurationSeconds: number;
  steps: readonly RouteStep[];
  osmDate: string;
}

export type RouteFailureReason = "OUT_OF_COVERAGE" | "NO_PATH" | "SNAP_TOO_FAR";

export type RouteResult =
  | { ok: true; route: Route }
  | { ok: false; reason: RouteFailureReason; message: string };

export interface Router {
  route(from: LatLng, to: LatLng, destinationName: string): Promise<RouteResult>;
}

interface AdjacencyEdge {
  to: number;
  lengthMeters: number;
  nameIndex: number;
  wayTypeIndex: number;
}

interface SnapResult {
  edgeIndex: number;
  u: number;
  v: number;
  point: LatLng;
  distanceMeters: number;
  fraction: number;
  edgeLengthMeters: number;
  nameIndex: number;
  wayTypeIndex: number;
}

class MinHeap {
  private readonly nodes: number[] = [];
  private readonly priorities: number[] = [];

  get size(): number {
    return this.nodes.length;
  }

  push(node: number, priority: number): void {
    this.nodes.push(node);
    this.priorities.push(priority);
    this.siftUp(this.nodes.length - 1);
  }

  pop(): number | undefined {
    const count = this.nodes.length;
    if (count === 0) return undefined;
    const top = this.nodes[0];
    const lastNode = this.nodes.pop()!;
    const lastPrio = this.priorities.pop()!;
    if (count > 1) {
      this.nodes[0] = lastNode;
      this.priorities[0] = lastPrio;
      this.siftDown(0);
    }
    return top;
  }

  private siftUp(index: number): void {
    let i = index;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.priorities[i] >= this.priorities[parent]) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  private siftDown(index: number): void {
    let i = index;
    const len = this.nodes.length;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < len && this.priorities[left] < this.priorities[smallest]) {
        smallest = left;
      }
      if (right < len && this.priorities[right] < this.priorities[smallest]) {
        smallest = right;
      }
      if (smallest === i) break;
      this.swap(i, smallest);
      i = smallest;
    }
  }

  private swap(a: number, b: number): void {
    const tmpNode = this.nodes[a];
    this.nodes[a] = this.nodes[b];
    this.nodes[b] = tmpNode;

    const tmpPrio = this.priorities[a];
    this.priorities[a] = this.priorities[b];
    this.priorities[b] = tmpPrio;
  }
}

export class PedestrianGraphRouter implements Router {
  private readonly graph: WalkGraphData;
  private readonly adjacency: AdjacencyEdge[][];
  private readonly maxSnapMeters: number;

  constructor(graph: WalkGraphData, options?: { maxSnapMeters?: number }) {
    this.graph = graph;
    this.maxSnapMeters = options?.maxSnapMeters ?? DEFAULT_MAX_SNAP_METERS;
    this.adjacency = Array.from({ length: graph.nodes.length }, () => []);

    for (const [u, v, lengthMeters, nameIndex, wayTypeIndex] of graph.edges) {
      this.adjacency[u].push({ to: v, lengthMeters, nameIndex, wayTypeIndex });
      this.adjacency[v].push({ to: u, lengthMeters, nameIndex, wayTypeIndex });
    }
  }

  async route(from: LatLng, to: LatLng, destinationName: string): Promise<RouteResult> {
    if (
      distanceToBboxMeters(from, this.graph.bbox) > COVERAGE_MARGIN_METERS ||
      distanceToBboxMeters(to, this.graph.bbox) > COVERAGE_MARGIN_METERS
    ) {
      return {
        ok: false,
        reason: "OUT_OF_COVERAGE",
        message: "Tu ubicación está fuera de la zona peatonal de la UNSA.",
      };
    }

    const startSnap = this.snapToNearestEdge(from);
    const endSnap = this.snapToNearestEdge(to);

    if (!startSnap || !endSnap) {
      return {
        ok: false,
        reason: "NO_PATH",
        message: "No encontramos un camino peatonal disponible.",
      };
    }

    if (
      startSnap.distanceMeters > this.maxSnapMeters ||
      endSnap.distanceMeters > this.maxSnapMeters
    ) {
      const outside =
        distanceToBboxMeters(from, this.graph.bbox) > 0 ||
        distanceToBboxMeters(to, this.graph.bbox) > 0;
      return {
        ok: false,
        reason: outside ? "OUT_OF_COVERAGE" : "SNAP_TOO_FAR",
        message: outside
          ? "Tu ubicación está fuera de la zona peatonal de la UNSA."
          : "No hay vías peatonales cercanas para calcular la ruta.",
      };
    }

    const baseCount = this.graph.nodes.length;
    const startNode = baseCount;
    const endNode = baseCount + 1;
    const totalNodes = baseCount + 2;

    const getCoord = (idx: number): LatLng => {
      if (idx === startNode) return startSnap.point;
      if (idx === endNode) return endSnap.point;
      return this.graph.nodes[idx];
    };

    const virtualNeighbors = new Map<number, AdjacencyEdge[]>();
    const addVirtualEdge = (
      a: number,
      b: number,
      lengthMeters: number,
      nameIndex: number,
      wayTypeIndex: number,
    ) => {
      const safeLen = Math.max(0.1, lengthMeters);
      const listA = virtualNeighbors.get(a) ?? [];
      listA.push({ to: b, lengthMeters: safeLen, nameIndex, wayTypeIndex });
      virtualNeighbors.set(a, listA);
      const listB = virtualNeighbors.get(b) ?? [];
      listB.push({ to: a, lengthMeters: safeLen, nameIndex, wayTypeIndex });
      virtualNeighbors.set(b, listB);
    };

    // Connect virtual start node to snapped edge endpoints
    addVirtualEdge(
      startNode,
      startSnap.u,
      startSnap.edgeLengthMeters * startSnap.fraction,
      startSnap.nameIndex,
      startSnap.wayTypeIndex,
    );
    addVirtualEdge(
      startNode,
      startSnap.v,
      startSnap.edgeLengthMeters * (1 - startSnap.fraction),
      startSnap.nameIndex,
      startSnap.wayTypeIndex,
    );

    // Connect virtual end node to snapped edge endpoints
    addVirtualEdge(
      endNode,
      endSnap.u,
      endSnap.edgeLengthMeters * endSnap.fraction,
      endSnap.nameIndex,
      endSnap.wayTypeIndex,
    );
    addVirtualEdge(
      endNode,
      endSnap.v,
      endSnap.edgeLengthMeters * (1 - endSnap.fraction),
      endSnap.nameIndex,
      endSnap.wayTypeIndex,
    );

    // Direct connection if origin and destination snapped onto the same edge
    if (startSnap.edgeIndex === endSnap.edgeIndex) {
      addVirtualEdge(
        startNode,
        endNode,
        Math.abs(endSnap.fraction - startSnap.fraction) * startSnap.edgeLengthMeters,
        startSnap.nameIndex,
        startSnap.wayTypeIndex,
      );
    }

    // A* search using typed arrays for minimal allocations
    const gScore = new Float64Array(totalNodes);
    gScore.fill(Number.POSITIVE_INFINITY);
    const parent = new Int32Array(totalNodes);
    parent.fill(-1);
    const parentName = new Int32Array(totalNodes);
    const parentWayType = new Int32Array(totalNodes);
    const parentLength = new Float64Array(totalNodes);
    const closed = new Uint8Array(totalNodes);

    const heap = new MinHeap();
    gScore[startNode] = 0;
    heap.push(startNode, haversineMeters(startSnap.point, endSnap.point));

    let found = false;
    while (heap.size > 0) {
      const current = heap.pop()!;
      if (closed[current]) continue;
      if (current === endNode) {
        found = true;
        break;
      }
      closed[current] = 1;

      const baseEdges = current < baseCount ? this.adjacency[current] : [];
      const extraEdges = virtualNeighbors.get(current) ?? [];

      const relax = (edge: AdjacencyEdge) => {
        if (closed[edge.to]) return;
        const tentative = gScore[current] + edge.lengthMeters;
        if (tentative < gScore[edge.to]) {
          gScore[edge.to] = tentative;
          parent[edge.to] = current;
          parentName[edge.to] = edge.nameIndex;
          parentWayType[edge.to] = edge.wayTypeIndex;
          parentLength[edge.to] = edge.lengthMeters;
          const h = haversineMeters(getCoord(edge.to), endSnap.point);
          heap.push(edge.to, tentative + h);
        }
      };

      for (let i = 0; i < baseEdges.length; i += 1) {
        relax(baseEdges[i]);
      }
      for (let i = 0; i < extraEdges.length; i += 1) {
        relax(extraEdges[i]);
      }
    }

    if (!found) {
      return {
        ok: false,
        reason: "NO_PATH",
        message: "No se encontró una ruta peatonal hasta este destino.",
      };
    }

    // Reconstruct path segments from endNode back to startNode
    const reversedNodes: number[] = [];
    let cursor = endNode;
    while (cursor !== -1) {
      reversedNodes.push(cursor);
      cursor = parent[cursor];
    }
    reversedNodes.reverse();

    const segments: RouteSegment[] = [];
    const coordinates: LatLng[] = [];
    let totalDistanceMeters = 0;

    for (let i = 0; i < reversedNodes.length - 1; i += 1) {
      const a = reversedNodes[i];
      const b = reversedNodes[i + 1];
      const coordA = getCoord(a);
      const coordB = getCoord(b);
      const lengthMeters = parentLength[b];

      if (coordA[0] === coordB[0] && coordA[1] === coordB[1]) {
        continue;
      }
      if (coordinates.length === 0) {
        coordinates.push(coordA);
      }
      coordinates.push(coordB);
      totalDistanceMeters += lengthMeters;
      segments.push({
        from: coordA,
        to: coordB,
        lengthMeters,
        streetName: this.graph.names[parentName[b]] ?? "",
        wayType: this.graph.wayTypes[parentWayType[b]] ?? "footway",
      });
    }

    if (segments.length === 0) {
      const directLen = Math.max(0.1, haversineMeters(startSnap.point, endSnap.point));
      segments.push({
        from: startSnap.point,
        to: endSnap.point,
        lengthMeters: directLen,
        streetName: this.graph.names[startSnap.nameIndex] ?? "",
        wayType: this.graph.wayTypes[startSnap.wayTypeIndex] ?? "footway",
      });
      coordinates.push(startSnap.point, endSnap.point);
      totalDistanceMeters = directLen;
    }

    const steps = generateInstructions(segments, destinationName);

    return {
      ok: true,
      route: {
        origin: startSnap.point,
        destination: endSnap.point,
        coordinates,
        segments,
        totalDistanceMeters,
        estimatedDurationSeconds: Math.round(totalDistanceMeters / WALKING_SPEED_MPS),
        steps,
        osmDate: this.graph.osmDate,
      },
    };
  }

  private snapToNearestEdge(point: LatLng): SnapResult | null {
    const edges = this.graph.edges;
    const nodes = this.graph.nodes;
    let best: SnapResult | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    for (let i = 0; i < edges.length; i += 1) {
      const [u, v, lengthMeters, nameIndex, wayTypeIndex] = edges[i];
      const proj = projectPointOnSegment(point, nodes[u], nodes[v]);
      if (proj.distanceMeters < bestDist) {
        bestDist = proj.distanceMeters;
        best = {
          edgeIndex: i,
          u,
          v,
          point: proj.point,
          distanceMeters: proj.distanceMeters,
          fraction: proj.fraction,
          edgeLengthMeters: lengthMeters,
          nameIndex,
          wayTypeIndex,
        };
      }
    }

    return best;
  }
}

let cachedGraphPromise: Promise<WalkGraphData> | null = null;

/**
 * Lazily fetches and caches the offline pedestrian graph JSON from same-origin /data/.
 */
export function loadWalkGraph(url = "/data/unsa-walk-graph.json"): Promise<WalkGraphData> {
  if (!cachedGraphPromise) {
    cachedGraphPromise = fetch(url)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Failed to load walk graph (${response.status})`);
        }
        return response.json() as Promise<WalkGraphData>;
      })
      .catch((error) => {
        cachedGraphPromise = null;
        throw error;
      });
  }
  return cachedGraphPromise;
}

export function resetWalkGraphCache(): void {
  cachedGraphPromise = null;
}
