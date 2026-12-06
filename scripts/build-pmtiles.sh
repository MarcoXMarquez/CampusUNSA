#!/usr/bin/env bash
# ==============================================================================
# CampusUNSA — Extract Protomaps Vector PMTiles for UNSA Campus + Surroundings
# Uses the official `pmtiles extract` CLI against https://build.protomaps.com/.
# No API keys, no paid accounts, ODbL OpenStreetMap + Protomaps basemap.
# ==============================================================================

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_FILE="${1:-$ROOT_DIR/frontend/public/data/unsa-arequipa.pmtiles}"
BBOX="-71.550,-16.428,-71.504,-16.389"
MAX_ZOOM="${PMTILES_MAX_ZOOM:-15}"
BUILD_DATE="${PMTILES_BUILD_DATE:-}"
PMTILES_VERSION="${PMTILES_CLI_VERSION:-1.27.2}"

TMP_DIR=""
cleanup() {
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT

mkdir -p "$(dirname "$OUT_FILE")"

if command -v pmtiles >/dev/null 2>&1; then
  PMTILES_BIN="$(command -v pmtiles)"
else
  OS_NAME="$(uname -s)"
  ARCH_NAME="$(uname -m)"

  case "$OS_NAME" in
    Linux) OS_TAG="Linux" ;;
    Darwin) OS_TAG="Darwin" ;;
    *)
      echo "[FAIL] Unsupported OS for auto-download: $OS_NAME. Install pmtiles CLI manually." >&2
      exit 1
      ;;
  esac

  case "$ARCH_NAME" in
    x86_64|amd64) ARCH_TAG="x86_64" ;;
    arm64|aarch64) ARCH_TAG="arm64" ;;
    *)
      echo "[FAIL] Unsupported architecture for auto-download: $ARCH_NAME." >&2
      exit 1
      ;;
  esac

  TMP_DIR="$(mktemp -d)"
  ARCHIVE="go-pmtiles_${PMTILES_VERSION}_${OS_TAG}_${ARCH_TAG}.tar.gz"
  URL="https://github.com/protomaps/go-pmtiles/releases/download/v${PMTILES_VERSION}/${ARCHIVE}"
  echo "==> Downloading pmtiles CLI v${PMTILES_VERSION} (${OS_TAG}/${ARCH_TAG})..."
  curl -fsSL "$URL" -o "$TMP_DIR/$ARCHIVE"
  tar -xzf "$TMP_DIR/$ARCHIVE" -C "$TMP_DIR"
  chmod +x "$TMP_DIR/pmtiles"
  PMTILES_BIN="$TMP_DIR/pmtiles"
fi

SOURCE_URL=""
if [ -n "$BUILD_DATE" ]; then
  SOURCE_URL="https://build.protomaps.com/${BUILD_DATE}.pmtiles"
else
  for offset in 0 1 2 3 4 5 6 7 8 9 10; do
    CANDIDATE_DATE="$(date -u -d "-${offset} days" +%Y%m%d 2>/dev/null || date -u -v-"${offset}"d +%Y%m%d)"
    CANDIDATE_URL="https://build.protomaps.com/${CANDIDATE_DATE}.pmtiles"
    if curl -fsI "$CANDIDATE_URL" >/dev/null 2>&1; then
      SOURCE_URL="$CANDIDATE_URL"
      break
    fi
  done
fi

if [ -z "$SOURCE_URL" ]; then
  echo "[FAIL] Could not find a recent Protomaps daily build on https://build.protomaps.com/." >&2
  exit 1
fi

echo "==> Extracting Protomaps vector tiles"
echo "    Source  : $SOURCE_URL"
echo "    BBox    : $BBOX"
echo "    MaxZoom : $MAX_ZOOM"
echo "    Output  : $OUT_FILE"

"$PMTILES_BIN" extract "$SOURCE_URL" "$OUT_FILE" --bbox="$BBOX" --maxzoom="$MAX_ZOOM"

SIZE_BYTES="$(wc -c < "$OUT_FILE")"
SIZE_MB="$(awk "BEGIN { printf \"%.2f\", $SIZE_BYTES / 1048576 }")"
echo "==> Done: $OUT_FILE (${SIZE_MB} MB)"
