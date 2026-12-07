// basemap.js — which ground imagery to use (ADR-0003). By default nothing is
// fetched from a map service: tiles are drawn in the browser
// (proceduralTile.js). A user may point the app at their own XYZ service.

const LS_KEY = "kuson.basemap.v1";
const LOCAL_ATTRIBUTION =
  "Basemap drawn from SRTM/GMTED2010 terrain (courtesy of USGS), ETOPO1 (NOAA) " +
  "and apisit/thailand.json outlines";

const listeners = new Set();
let _unsaved = null;   // holds the settings when storage refuses the write

/** @returns {string|null} the template if it is an http(s) XYZ URL. */
export function parseTileTemplate(value) {
  const s = typeof value === "string" ? value.trim() : "";
  if (!/^https?:\/\//i.test(s)) return null;
  if (!["{z}", "{x}", "{y}"].every((p) => s.includes(p))) return null;
  try { new URL(s.replace(/\{[a-z]\}/g, "a")); } catch { return null; }
  return s;
}

export function tileUrl(template, x, y, z) {
  const sub = "abcd"[(((x + y) % 4) + 4) % 4];
  return template
    .replaceAll("{s}", sub).replaceAll("{r}", "")
    .replaceAll("{z}", z).replaceAll("{x}", x).replaceAll("{y}", y);
}

// Still drawn over (or, on failure, instead of) the user's tiles.
const BUNDLED_CREDIT = "Terrain and outlines: USGS, NOAA, apisit/thailand.json";

/** Footer attribution for the active source. Plain text. */
export function attributionText({ tileUrl: template, attribution } = {}) {
  if (!template) return LOCAL_ATTRIBUTION;
  const credit = attribution?.trim()
    || `${new URL(template.replace(/\{[a-z]\}/g, "a")).host} (your provider's terms apply)`;
  return `Map tiles: ${credit} · ${BUNDLED_CREDIT}`;
}

function clean(raw) {
  return {
    tileUrl: parseTileTemplate(raw?.tileUrl) ?? "",
    attribution: String(raw?.attribution ?? ""),
  };
}

export function getBasemapSettings() {
  if (_unsaved) return { ..._unsaved };
  try {
    const raw = globalThis.localStorage?.getItem(LS_KEY);
    return clean(raw ? JSON.parse(raw) : null);
  } catch {
    return clean(null);
  }
}

export function setBasemapSettings(patch) {
  const next = clean({ ...getBasemapSettings(), ...patch });
  try {
    globalThis.localStorage.setItem(LS_KEY, JSON.stringify(next));
    _unsaved = null;
  } catch {
    _unsaved = next;
  }
  for (const listener of listeners) listener(next);
  return next;
}

/** @returns {() => void} unsubscribe */
export function onBasemapChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
