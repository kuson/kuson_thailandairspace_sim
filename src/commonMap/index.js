// commonMap/index.js — the simulator's switch between its own drawn ground
// and the common 3D map of Thailand. Everything is optional: without a map at
// the address the simulator looks and behaves as before.
import * as THREE from "three";
import { getSettings, openMap, setSettings } from "./source.js";
import { CountryLayer } from "./country.js";
import { CityLayer } from "./city.js";
import { elevationAt, isLoaded } from "../terrain.js";
import { worldToGeo } from "../coords.js";

const DAY = { sun: new THREE.Color(1.0, 0.95, 0.86), sky: new THREE.Color(0.5, 0.66, 0.86) }, DUSK = { sun: new THREE.Color(1.0, 0.56, 0.3), sky: new THREE.Color(0.5, 0.42, 0.5) }, NIGHT = { sun: new THREE.Color(0.05, 0.07, 0.12), sky: new THREE.Color(0.05, 0.08, 0.16) };
const MINUTES = { day: 14 * 60 + 40, dusk: 18 * 60 + 2, night: 21 * 60 };

export function installCommonMap({ scene, renderer, ground, skyRig, daynight }) {
  const api = { state: "off", cities: [], country: null, city: null, get on() { return api.state === "on"; }, get openCity() { return api.city?.open ?? null; }, onState: null };
  let opening = null, clock = 0, choose = 0; const sun = new THREE.Color(), sky = new THREE.Color();
  const set = (s) => { if (api.state === s) return; api.state = s; ground.group.visible = s !== "on"; if (api.country) api.country.group.visible = s === "on"; skyRig.sunSprite.material.depthTest = s === "on"; api.onState?.(s); };
  api.settings = getSettings;
  api.enable = async (on) => {
    const mode = on ? "map" : "drawn"; if (getSettings().mode !== mode) setSettings({ mode });   // a first visit stores nothing: ui.js reads any stored key as an old user
    if (!on) { api.city?.drop(); set("off"); return true; }
    if (!isLoaded()) { set("waiting"); return false; }
    set("loading");
    opening ??= (async () => { const map = await openMap(); if (!map) return false; const c = new CountryLayer(map, { sunDir: skyRig.sunDir, fog: scene.fog }); await c.load(); scene.add(c.group); api.country = c; api.city = new CityLayer(map, renderer); api.city.onOpen = (q) => api.onCity?.(q); api.cities = api.city.list; return true; })();
    const ok = await opening.catch((e) => { console.warn("[common map]", e); return false; }); if (!ok) opening = null;
    if (getSettings().mode === "map") set(ok ? "on" : "missing"); return ok;
  };
  api.set = (patch) => { setSettings(patch); if (patch.cities === false) api.city?.drop(); };
  /** Once the height grid is there. */
  api.start = () => { const q = new URLSearchParams(location.search).get("map"); if (q === "off") return; if (q || getSettings().mode === "map") return api.enable(true); };
  api.time = () => { const m = daynight.getMode(); if (m !== "auto") return MINUTES[m] ?? MINUTES.day; const d = new Date(Date.now() + 7 * 3600e3); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  api.update = (dt, camera) => {
    if (!api.on) return; clock += dt; const n = daynight.getNightFactor(), cfg = getSettings();
    const k = Math.min(1, n / 0.6), j = Math.max(0, (n - 0.6) / 0.4); sun.copy(DAY.sun).lerp(DUSK.sun, k).lerp(NIGHT.sun, j); sky.copy(DAY.sky).lerp(DUSK.sky, k).lerp(NIGHT.sky, j);
    api.country.u.uHole.value = api.openCity ? 1 : 0; api.country.update(camera, renderer, { night: j, dt, sunColor: sun, sky, roads: cfg.roads });
    if ((choose -= dt) <= 0) { choose = 0.4; const p = camera.position, g = worldToGeo(p.x, p.z); api.city.choose(p.x, p.z, p.y - elevationAt(g.lat, g.lon), cfg.cities); }
  };
  /** Before the simulator's own scene. Returns true when the picture is already started. */
  api.renderCity = (camera, dt) => { if (!api.on || !api.openCity) return false; const d = new Date(Date.now() + 7 * 3600e3), day = Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5); return api.city.render(camera, { day, min: api.time(), dt, t: clock }); };
  return api;
}
