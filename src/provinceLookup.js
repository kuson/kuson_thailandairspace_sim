// provinceLookup.js — offline lat/lon → Province by ray casting against the
// bundled data/provinces.geojson. Replaces the periodic Nominatim call, whose
// usage policy does not fit a paid app (docs/LaunchAuditReport §4.5).

const PROVINCES_URL = "data/provinces.geojson";
// The upstream file's spelling differs from what the HUD should read.
const DISPLAY_NAMES = { "Bangkok Metropolis": "Bangkok" };
// Degrees (~1 cm): a point this close to an edge counts as on it.
const EDGE_EPS = 1e-7;

let _polygons = null;     // [{ name, rings, minLon, maxLon, minLat, maxLat }]
let _loadPromise = null;
let _geojson = null;

export function setProvinceData(geojson) {
  _geojson = geojson;
  _polygons = [];
  for (const f of geojson?.features ?? []) {
    const g = f.geometry;
    if (!g) continue;
    const raw = f.properties?.name;
    if (!raw) continue;
    const name = DISPLAY_NAMES[raw] ?? raw;
    const parts = g.type === "Polygon" ? [g.coordinates]
      : g.type === "MultiPolygon" ? g.coordinates : [];
    for (const rings of parts) {
      let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
      for (const [lon, lat] of rings[0]) {
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
      _polygons.push({ name, rings, minLon, maxLon, minLat, maxLat });
    }
  }
}

/** Fetch and index the bundled provinces once. Resolves to the GeoJSON. */
export function loadProvinceData(url = PROVINCES_URL) {
  if (_geojson) return Promise.resolve(_geojson);
  if (!_loadPromise) {
    _loadPromise = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((geojson) => { setProvinceData(geojson); return geojson; })
      .catch((err) => { _loadPromise = null; throw err; });
  }
  return _loadPromise;
}

export function isProvinceDataReady() {
  return _polygons !== null;
}

/** Province polygons with their bounding boxes ([] until loaded). */
export function provincePolygons() {
  return _polygons ?? [];
}

// Even-odd rule over outer ring + holes; points on an edge count as inside.
function contains(rings, lon, lat) {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      const dx = xj - xi, dy = yj - yi;
      const len = Math.hypot(dx, dy);
      if (len > 0 &&
          Math.abs(dx * (lat - yi) - dy * (lon - xi)) / len <= EDGE_EPS &&
          lon >= Math.min(xi, xj) - EDGE_EPS && lon <= Math.max(xi, xj) + EDGE_EPS &&
          lat >= Math.min(yi, yj) - EDGE_EPS && lat <= Math.max(yi, yj) + EDGE_EPS) {
        return true;
      }
      if ((yi > lat) !== (yj > lat) && lon < xi + (dx * (lat - yi)) / dy) inside = !inside;
    }
  }
  return inside;
}

/** @returns {string|null} Province name, or null at sea / abroad / not loaded. */
export function provinceAt(lat, lon) {
  if (!_polygons || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  for (const p of _polygons) {
    if (lon < p.minLon - EDGE_EPS || lon > p.maxLon + EDGE_EPS ||
        lat < p.minLat - EDGE_EPS || lat > p.maxLat + EDGE_EPS) continue;
    if (contains(p.rings, lon, lat)) return p.name;
  }
  return null;
}
