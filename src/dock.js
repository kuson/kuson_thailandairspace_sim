// dock.js — the strip along the bottom while flying: the view from the side,
// the aircraft, and the cities of the common 3D map.
import { aircraftCards, saveAircraft } from "./hangar.js";
import { installProfile } from "./profile.js";
import { elevationAt } from "./terrain.js";
import { worldToGeo } from "./coords.js";

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const button = (id, text, title) => { const b = el("button", "", text); b.type = "button"; b.id = id; b.title = title; return b; };

export function installDock({ drone, layer, commonMap, setPreset, fly }) {
  const dock = el("div"), side = el("section"), head = el("header"), next = el("strong"), range = button("profileRange", "20 km", "How far ahead to look"), canvas = el("canvas"); dock.id = "dock"; side.id = "profile"; side.setAttribute("aria-label", "Airspace ahead, seen from the side"); next.id = "profileNext"; next.setAttribute("aria-live", "off"); canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Terrain and airspace along the nose, by distance and height");
  const name = el("span", "", "Ahead"), th = el("span", "th", "ข้างหน้า"); th.lang = "th"; head.append(name, th, next, range); side.append(head, canvas);
  const row = el("div", "dock-row"), cards = aircraftCards((id) => { setPreset(id); saveAircraft(id); cards.mark(id); }, { keys: true }), places = button("placesBtn", "3D cities", "Fly to a city of the 3D map"), list = el("div"); list.id = "placesList"; list.hidden = true; places.setAttribute("aria-expanded", "false"); places.hidden = true;
  row.append(cards.el, places, list); dock.append(side, row); document.body.append(dock);
  const close = () => { list.hidden = true; places.setAttribute("aria-expanded", "false"); };
  places.addEventListener("click", () => { list.hidden = !list.hidden; places.setAttribute("aria-expanded", String(!list.hidden)); places.blur(); });
  const fill = () => { const on = commonMap.on && commonMap.cities.length > 0; places.hidden = !on; if (!on) { close(); return; }
    list.replaceChildren(...commonMap.cities.map((c) => { const b = el("button", "", ""), t = el("span", "", c.th); t.lang = "th"; b.type = "button"; b.dataset.city = c.id; b.append(t, el("small", "", c.en)); b.addEventListener("click", () => { close(); goTo(c); }); return b; })); };
  const goTo = (c) => { // arrive at the south edge looking north over the middle, at a height that suits the aircraft
    const high = { "1x": 160, cessna172: 600, learjet: 1400, b777: 1600, "100x": 900 }[drone.speedPresetId] ?? 600, x = (c.box.x0 + c.box.x1) / 2, mid = (c.box.z0 + c.box.z1) / 2, z = mid + Math.min(high * 3, (c.box.z1 - c.box.z0) * 0.45), g = worldToGeo(x, z);
    fly({ x, y: Math.max(0, elevationAt(g.lat, g.lon)) + high, z, yaw: 0, pitch: 0 }, c.en); };
  commonMap.onState = fill; fill();
  const profile = installProfile({ canvas, next, rangeBtn: range, drone, layer }); let was = null;
  return { el: dock, goTo, update(dt) { if (was !== drone.speedPresetId) { was = drone.speedPresetId; cards.mark(was); } profile.update(dt); } };
}

/** The common 3D map's own choices, in the panel's display options. */
export function mountMapField({ box, commonMap }) {
  const f = el("fieldset", "map-field"), L = (id, text, on, set) => { const l = el("label", "opt"), i = el("input"); i.type = "checkbox"; i.id = id; i.checked = on; i.addEventListener("change", () => { set(i.checked); i.blur(); }); l.append(i, ` ${text}`); return l; }, s = commonMap.settings(), say = el("div", "opt map-say"); f.append(el("legend", "", "3D map of Thailand"));
  f.append(L("optCommonMap", "Use the common 3D map", s.mode === "map", (v) => commonMap.enable(v)), L("optMapCities", "Detailed cities", s.cities, (v) => commonMap.set({ cities: v })), L("optMapRoads", "Roads", s.roads, (v) => commonMap.set({ roads: v })), say); box.prepend(f);
  const words = { off: "Off: the simulator's own ground is shown.", waiting: "Waiting for the height data.", loading: "Loading the map.", on: "On. Fields, trees and waves close to the ground are invented; land, heights, roads and buildings come from the map's data.", missing: "No map at this address, so the simulator's own ground is shown. See README, \"The common 3D map\"." };
  const show = () => { say.textContent = words[commonMap.state] ?? ""; }; const old = commonMap.onState; commonMap.onState = (q) => { old?.(q); show(); }; show();
}
