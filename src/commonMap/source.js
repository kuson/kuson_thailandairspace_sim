// commonMap/source.js — where the common 3D map (repo kuson_bangkok, "Kuson
// Travel Thailand 3D") is found, and whether the simulator uses it.
//
// The map is not copied into this repo. common-map.json says in which folder it
// lies ({"base": null} = none; the dev server answers with the real place when
// it has one). ?map=PATH or a saved address names another.
// Nothing is fetched from other hosts unless the user types one.
const KEY = "kuson.commonmap.v1";
export const DEFAULT = { mode: "map", base: "", cities: true, roads: true };

export function getSettings() { try { return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) ?? "{}") }; } catch { return { ...DEFAULT }; } }
export function setSettings(patch) { const next = { ...getSettings(), ...patch }; try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ } return next; }

/** The folder of the map as a full address ending in "/", or null. */
export async function baseUrl() {
  const q = new URLSearchParams(location.search).get("map"); let b = q && q !== "off" && q !== "on" ? q : getSettings().base;
  if (!b) b = await fetch("./common-map.json", { cache: "no-cache" }).then((r) => r.ok && r.json(), () => null).then((j) => j?.base);
  if (!b) return null; const u = new URL(b.endsWith("/") ? b : `${b}/`, location.href); if (!/^https?:$/.test(u.protocol)) throw new Error("bad map address"); return u.href;
}

/** Opens the map's own file reader and lists, or null when there is no map at that address. */
export async function openMap() {
  const base = await baseUrl(); if (!base) return null;
  const r = await fetch(`${base}data/cities.json`, { cache: "no-cache" }); if (!r.ok) throw new Error(`no map at ${base}`);
  ownPictures(base);
  const cities = (await r.json()).filter((c) => c.ready), [files, roads] = await Promise.all([import(`${base}src/world/source.js`), import(`${base}src/world/road-file.js`)]);
  const unzip = (b) => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return { base, cities, json: (p) => files.json(base + p), roads: async (f) => roads.readRoads(await unzip(await files.bin(`${base}data/thailand/${f}.bin`))) };
}

/**
 * The map names its surface pictures from its own page ("city-art/…"), which
 * is not this page. Only those names are sent to the map's folder.
 */
let picturesAt = null;
function ownPictures(base) {
  const first = picturesAt === null; picturesAt = base; if (!first) return;
  const P = HTMLImageElement.prototype, d = Object.getOwnPropertyDescriptor(P, "src");
  Object.defineProperty(P, "src", { ...d, set(v) { d.set.call(this, typeof v === "string" && v.startsWith("city-art/") ? picturesAt + v : v); } });
}
