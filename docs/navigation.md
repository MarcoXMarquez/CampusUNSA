# Campus Navigation ("Como llegar") Architecture and Operations

CampusUNSA provides foreground, offline-first pedestrian turn-by-turn navigation across all three UNSA campuses (Ingenierias, Biomedicas, Sociales) and their surroundings in Arequipa using 100% free, open-source, zero-API-key technology.

## 1. Architecture Overview

| Layer | Technology | Location |
| :--- | :--- | :--- |
| Vector Map Renderer | MapLibre GL JS + PMTiles (BSD) | `frontend/src/components/views/campus/CampusMap.tsx`, `frontend/src/components/nav/NavigationMap.tsx` |
| Map Styles (Light/Dark) | Static MapLibre style JSON + OSM/Protomaps attribution | `frontend/public/data/map-style-light.json`, `frontend/public/data/map-style-dark.json` |
| Vector Tiles Archive | Self-hosted Protomaps extract (~1.86 MB, z0-z15) | `frontend/public/data/unsa-arequipa.pmtiles` |
| Pedestrian Walk Graph | Compact dictionary-encoded OSM graph (~245 KB gzipped) | `frontend/public/data/unsa-walk-graph.json` |
| Pure Navigation Engine | Zero-DOM geo math, A* router behind `Router`, es-PE maneuvers, pure reducer, walk simulator | `frontend/src/lib/nav/` |
| Lifecycle Hooks | Geolocation, heading, Screen Wake Lock, Web Speech, visibility pause/resume | `frontend/src/lib/nav/hooks/` |
| Navigation UI | Full-screen turn-by-turn UI hiding the global bottom dock | `frontend/src/components/nav/` |

## 2. Privacy and Foreground-Only Guarantees

- **Zero Location Telemetry:** User GPS coordinates never leave the device. No requests are sent to the CampusUNSA backend or any third-party routing/tile server (`tile.openstreetmap.org` is never queried at runtime).
- **Foreground-Only Lifecycle:** Geolocation watching (`watchPosition`), compass listeners, Screen Wake Lock, and Web Speech synthesis start only after explicit user consent and stop immediately on exit, unmount, `visibilitychange` (`hidden`), or `pagehide`. Returning to the app displays a `Reanudar navegacion` sheet instead of silently resuming.
- **External Fallbacks:** When permission is denied, location is unavailable, or the user is outside the campus bounding box, the app offers a campus-gate preview picker (`CAMPUS_GATES`) alongside zero-key deep links to Google Maps and Apple Maps.

## 3. Bounding Box and Data Regeneration

The campus coverage bounding box is `[-71.550, -16.428, -71.504, -16.389]` (`[minLon, minLat, maxLon, maxLat]`), covering all three UNSA campuses plus roughly 1.5 km of surrounding streets.

```bash
# Regenerate the compact OSM pedestrian routing graph (Overpass API, no API key)
node scripts/build-walk-graph.mjs

# Regenerate the Protomaps vector PMTiles archive (downloads official pmtiles CLI if absent)
bash scripts/build-pmtiles.sh
```

The Service Worker (`frontend/src/lib/sw-script.ts`) caches `/data/*` assets in `STATIC_CACHE` and serves HTTP `206 Partial Content` slices from cached full responses so PMTiles and the walk graph work offline after the map is opened once.

## 4. Dev Walk Simulator and Testing

- In non-production builds (`NODE_ENV !== "production"`), `NavigationView` displays a play/stop simulator button with `1x` / `2x` / `4x` speed cycling that replays sampled fixes along the active route through the exact same `LOCATION_FIX` reducer path.
- Unit tests cover geo math, A* routing on both synthetic and real UNSA graphs, Spanish (`es-PE`) maneuver phrases, reducer state transitions, and hook lifecycle (`frontend/src/lib/nav/**/*.test.*`, `frontend/src/components/nav/NavigationView.test.tsx`).
- Playwright E2E tests (`frontend/e2e/campus-navigation.spec.ts`) validate mocked geolocation routing, visibility pause/resume, permission-denied gate fallback, and zero coordinate leaks over the network.

## 5. Schools Pending Exact Pavilion Entrance Coordinates

In `frontend/src/lib/campus-directory.ts`, `resolveSchoolDestination(school)` prefers `school.entrance`, then `school.point`, and falls back to the campus reference coordinate (`isApproximate: true`, displaying an on-screen hint). Add exact pedestrian `entrance: [lat, lon]` coordinates to the 31 schools below as campus pavilion doorways are verified:

| School ID | Name | Current Reference Address |
| :--- | :--- | :--- |
| `physics` | Fisica | Pabellon de Fisica - Av. Independencia |
| `chemistry` | Quimica | Pabellon de Quimica - Av. Independencia |
| `geology` | Ingenieria Geologica | Edificio antiguo - Av. Independencia con calle Paucarpata |
| `geophysics` | Ingenieria Geofisica | Edificio antiguo - Av. Independencia con calle Paucarpata |
| `mining` | Ingenieria de Minas | Edificio antiguo - Av. Independencia con calle Paucarpata |
| `environmental` | Ingenieria Ambiental | Edificio Antonio Raimondi - Av. Independencia |
| `materials` | Ingenieria de Materiales | Pabellon de Ingenieria de Materiales - Av. Independencia |
| `metallurgy` | Ingenieria Metalurgica | Pabellon de Ingenieria Metalurgica - Av. Independencia |
| `food` | Ingenieria de Industrias Alimentarias | Av. Independencia con calle Paucarpata |
| `mechanical` | Ingenieria Mecanica | Pabellon Pedro Paulet - Av. Independencia |
| `computing` | Ciencia de la Computacion | Pabellon de Computacion - Av. Venezuela |
| `telecommunications` | Ingenieria de Telecomunicaciones | Pabellon de Telecomunicaciones - Av. Venezuela |
| `administration` | Administracion | Pabellon de Administracion - Av. Venezuela 400 |
| `banking` | Banca y Seguros | Pabellon de Administracion - Av. Venezuela |
| `marketing` | Marketing | Pabellon de Administracion - Av. Venezuela |
| `management` | Gestion | Pabellon de Administracion - Av. Venezuela 400 |
| `philosophy` | Filosofia | Pabellon de Filosofia y Humanidades - Av. Independencia |
| `literature` | Literatura y Linguistica | Pabellon de Filosofia y Humanidades - Av. Independencia |
| `arts` | Artes | Pabellon de la Escuela de Artes - ingreso por Av. Venezuela |
| `nutrition` | Ciencias de la Nutricion | Pabellon de Nutricion - Av. Alcides Carrion |
| `fisheries` | Ingenieria Pesquera | Pabellon de Ingenieria Pesquera - Av. Alcides Carrion |
| `nursing` | Enfermeria | Pabellon administrativo - Av. Alcides Carrion 501 B |
| `accounting` | Contabilidad | Pabellon de Ciencias Contables y Financieras - Av. Venezuela |
| `finance` | Finanzas | Pabellon de Ciencias Contables y Financieras - Av. Venezuela |
| `social-work` | Trabajo Social | Pabellon de Sociales - Av. Venezuela |
| `anthropology` | Antropologia | Pabellon de Sociales - Av. Venezuela |
| `tourism` | Turismo y Hosteleria | Pabellon de Sociales - Av. Venezuela |
| `sociology` | Sociologia | Pabellon de Sociales - Av. Venezuela |
| `history` | Historia | Pabellon de Sociales - Av. Venezuela |
| `economics` | Economia | Pabellon de Economia - Av. Venezuela |
| `law` | Derecho | Pabellon principal de Derecho - Av. Venezuela |
