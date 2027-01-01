// The aircraft models: real sizes, no inside-out or broken triangles, moving parts present.
import test from "node:test"; import assert from "node:assert/strict"; import { registerHooks } from "node:module";
registerHooks({ resolve(s, c, next) { return s === "three" ? { url: new URL("../../vendor/three/build/three.module.js", import.meta.url).href, shortCircuit: true } : next(s, c); } });
const THREE = await import("three"), { createAircraft, AIRCRAFT } = await import("../../src/aircraft/index.js");

// length and span in metres, from the makers' data sheets (the drone with its propellers folded out)
const REAL = { cessna172: [8.28, 11], learjet35: [14.83, 12.04], b777: [73.9, 64.8], narrowbody: [37.57, 35.8], mavic3: null, ufo: null };
for (const id of AIRCRAFT) test(id, () => {
  const g = createAircraft(id); g.updateMatrixWorld(true); let bad = 0, all = 0, nan = 0;
  g.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position, n = o.geometry.attributes.normal, x = o.geometry.index, v = [0, 1, 2].map(() => new THREE.Vector3()), m = new THREE.Vector3(), f = new THREE.Vector3(), q = new THREE.Vector3();
    for (const a of p.array) if (!Number.isFinite(a)) nan++; for (const a of n.array) if (!Number.isFinite(a)) nan++;
    for (let i = 0; i < x.count; i += 3) { m.set(0, 0, 0); for (let k = 0; k < 3; k++) { v[k].fromBufferAttribute(p, x.getX(i + k)); m.add(q.fromBufferAttribute(n, x.getX(i + k))); } f.copy(v[1]).sub(v[0]).cross(q.copy(v[2]).sub(v[0])); const A = f.length(); if (A < 1e-9) continue; all++; if (f.dot(m) / (A * m.length() || 1) < -0.2) bad++; } });
  assert.equal(nan, 0); assert.ok(bad / all < 0.004, `${bad} of ${all} triangles face the wrong way`); assert.ok(all < 90000, `${all} triangles`);
  if (REAL[id]) { const b = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()); assert.ok(Math.abs(b.z - REAL[id][0]) < REAL[id][0] * 0.05, `length ${b.z}`); assert.ok(Math.abs(b.x - REAL[id][1]) < REAL[id][1] * 0.03, `span ${b.x}`); }
  const roles = new Set(); g.traverse((o) => o.userData.role && roles.add(o.userData.role)); assert.ok(roles.has("lamp") && roles.has("spin"));
  if (REAL[id]) for (const r of ["aileron", "elevator", "rudder", "flap"]) assert.ok(roles.has(r), r);
});
