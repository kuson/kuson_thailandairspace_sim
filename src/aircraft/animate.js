// aircraft/animate.js — everything that moves on an aircraft: propellers and
// fans, control surfaces, landing gear, lamps and the glow under the saucer.
import * as THREE from "three";

let glowTex = null, ringTex = null;
const GLOW = { red: 0xff3340, green: 0x38ff78, white: 0xffffff }, mats = new Map();
function radial(stops) { const c = document.createElement("canvas"); c.width = c.height = 128; const x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); }
const glowMat = (name) => { if (!mats.has(name)) { glowTex ??= radial([[0, 1], [0.08, 0.75], [0.22, 0.22], [0.5, 0.05], [1, 0]]); const m = new THREE.SpriteMaterial({ map: glowTex, color: GLOW[name] ?? 0xffffff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, toneMapped: false }); m.userData.shared = true; mats.set(name, m); } return mats.get(name); };

function rig(g) {
  const r = { spin: [], blur: [], aileron: [], flap: [], elevator: [], rudder: [], gear: [], well: [], lamp: [], t: Math.random() * 3, gearAt: 1, flapAt: 0, s: { roll: 0, pitch: 0, yaw: 0 } };
  for (const o of g.children) r[o.userData.role]?.push(o);
  const big = Math.max(g.userData.size.length, g.userData.size.span);
  for (const o of r.lamp) { const s = new THREE.Sprite(glowMat(o.userData.color)); s.renderOrder = 3; s.userData.size = Math.min(2.6, 0.12 * Math.sqrt(big) * 2.2) * (big < 1 ? 0.35 : 1); o.add(s); o.userData.glow = s; }
  if (g.name === "ufo") { ringTex ??= radial([[0, 0.5], [0.45, 0.32], [0.8, 0.55], [0.9, 0.3], [1, 0]]); const m = new THREE.Mesh(new THREE.CircleGeometry(7.4, 48), new THREE.MeshBasicMaterial({ map: ringTex, color: 0x35f0d8, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false, opacity: 0 })); m.rotation.x = Math.PI / 2; m.position.y = -0.55; m.renderOrder = 3; g.add(m); r.under = m; }
  return r;
}
const ease = (a, b, k) => a + (b - a) * k;

/**
 * Move the parts. All inputs are optional: `power` 0..1.2, `roll` `pitch`
 * `yaw` -1..1 (left, nose up, left), `flaps` 0..1, `gear` 1 down .. 0 up,
 * `night` 0..1, `speed` 0..1 for the saucer's glow.
 */
export function animateAircraft(g, dt, { power = 1, roll = 0, pitch = 0, yaw = 0, flaps = 0, gear = 1, night = 0, speed = 0 } = {}) {
  const r = (g.userData.rig ??= rig(g)), k = Math.min(1, dt * 7); r.t += dt;
  for (const o of r.spin) { const u = o.userData; o.rotateOnAxis(u.axis, u.rate * (u.jet ? 0.4 + 0.6 * power : power) * dt); }
  for (const o of r.blur) o.visible = power > 0.12;
  const s = r.s; s.roll = ease(s.roll, roll, k); s.pitch = ease(s.pitch, pitch, k); s.yaw = ease(s.yaw, yaw, k);
  r.flapAt += Math.max(-dt / 6, Math.min(dt / 6, flaps - r.flapAt)); r.gearAt += Math.max(-dt / 5, Math.min(dt / 5, gear - r.gearAt));
  const turn = (o, a) => o.quaternion.setFromAxisAngle(o.userData.axis, a);
  for (const o of r.aileron) turn(o, o.userData.side * s.roll * 0.34);   // plus is trailing edge down
  for (const o of r.elevator) turn(o, -s.pitch * 0.36);
  for (const o of r.rudder) turn(o, -s.yaw * 0.3);
  for (const o of r.flap) turn(o, r.flapAt * 0.55);
  const up = 1 - r.gearAt; for (const o of r.gear) { turn(o, (o.userData.side ? -o.userData.side : 1) * o.userData.turn * up); o.visible = up < 0.985; } for (const o of r.well) o.visible = up < 0.985;
  // steady position lamps, a double white flash, a slow red beacon
  const c = r.t % 1.3, flash = c < 0.06 || (c > 0.16 && c < 0.22) ? 1 : 0, beat = Math.max(0, Math.sin(r.t * 4.6)) ** 6;
  for (const o of r.lamp) { const q = o.userData.glow, on = o.userData.kind === "strobe" ? flash * 1.7 : o.userData.kind === "beacon" ? beat * 1.4 : 0.8, v = on * (0.45 + 0.75 * night); q.visible = v > 0.02; q.scale.setScalar(q.userData.size * v); }
  if (r.under) r.under.material.opacity = (0.16 + 0.5 * Math.min(1, speed)) * (0.9 + 0.1 * Math.sin(r.t * 5)) * (0.75 + 0.5 * night);
}

/** Let go of what belongs to this copy only; geometry and paint are shared. */
export function disposeAircraft(g) {
  g.traverse((o) => { if (o.geometry && !o.geometry.userData.shared && !o.isSprite) o.geometry.dispose(); for (const m of [o.material ?? []].flat()) if (!m.userData.shared) m.dispose(); });
}
