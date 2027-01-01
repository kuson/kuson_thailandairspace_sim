// aircraft/index.js — the aircraft of the simulator, built from code.
// createAircraft(id) gives a THREE.Group in real metres, nose toward -z.
import * as THREE from "three";
import { cessna172 } from "./cessna172.js";
import { b777, narrowbody } from "./airliner.js";

export { makeEnvironment, setNight } from "./materials.js";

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
export const AIRCRAFT = Object.keys(BUILD);
