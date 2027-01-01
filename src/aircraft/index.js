// aircraft/index.js — the aircraft of the simulator, built from code.
// createAircraft(id) gives a THREE.Group in real metres, nose toward -z.
import * as THREE from "three";
import { cessna172 } from "./cessna172.js";
import { b777, narrowbody } from "./airliner.js";

export { makeEnvironment, setNight } from "./materials.js";
export { animateAircraft, disposeAircraft } from "./animate.js";

import { learjet35 } from "./learjet35.js";
import { mavic3 } from "./mavic3.js";
import { ufo } from "./ufo.js";

const BUILD = { cessna172, learjet35, b777, narrowbody, mavic3, ufo };
const cache = new Map();

/** Fresh groups that share geometry and materials with earlier ones. */
export function createAircraft(id) {
  if (!cache.has(id)) { const a = BUILD[id](); cache.set(id, { ...a, group: a.kit.build(id) }); }
  const a = cache.get(id), g = a.group.clone(true);
  g.traverse((o) => { if (o.userData.axis) { o.userData.axis = new THREE.Vector3().copy(o.userData.axis); } });
  g.userData = { ...a.group.userData, size: a.size, chase: a.chase, lift: a.lift, gearY: a.gearY, park: a.park ?? 0, parkY: a.parkY ?? a.gearY };
  return g;
}

const still = new Map();
/**
 * The same aircraft with nothing movable, wheels up, joined to one mesh per
 * paint: for other traffic, where a hundred draw calls each would be too many.
 */
export function createAircraftStill(id, gear = false) {
  const key = id + gear;
  if (!still.has(key)) {
    const by = new Map(); if (!cache.has(id)) createAircraft(id);
    for (const o of cache.get(id).group.children) { if (!gear && (o.userData.role === "gear" || o.userData.role === "well")) continue; for (const m of o.children) { if (!by.has(m.material)) by.set(m.material, []); by.get(m.material).push([m.geometry, o.position]); } }
    const g = new THREE.Group(); g.name = id;
    for (const [mat, list] of by) {
      const nv = list.reduce((a, [q]) => a + q.attributes.position.count, 0), out = new THREE.BufferGeometry(), ix = []; let at = 0;
      const A = Object.fromEntries(Object.entries(list[0][0].attributes).map(([k, a]) => [k, new THREE.BufferAttribute(new a.array.constructor(nv * a.itemSize), a.itemSize, a.normalized)]));
      for (const [q, c] of list) { const p = q.attributes.position; for (const k in A) { const a = q.attributes[k]; if (k !== "position") A[k].array.set(a.array, at * a.itemSize); else for (let i = 0; i < p.count; i++) A[k].setXYZ(at + i, p.getX(i) + c.x, p.getY(i) + c.y, p.getZ(i) + c.z); } for (const i of q.index.array) ix.push(i + at); at += p.count; }
      for (const k in A) out.setAttribute(k, A[k]); out.setIndex(ix); out.userData.shared = true; const m = new THREE.Mesh(out, mat); if (mat.transparent) m.renderOrder = 2; g.add(m);
    }
    g.userData.size = cache.get(id).size; still.set(key, g);
  }
  const g = still.get(key).clone(true); g.userData = { size: still.get(key).userData.size }; return g;
}
export const AIRCRAFT = Object.keys(BUILD);
