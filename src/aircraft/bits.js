// aircraft/bits.js — pieces several aircraft share: propellers, lamps, wheels, jet engines.
import * as THREE from "three";
import { Hull } from "./geom.js";
import { common } from "./materials.js";

let blur = null;
/** A spinning propeller or fan seen as a soft disc. */
export function blurDisc(tip = "#e9b93a") {
  if (typeof document === "undefined") return new THREE.MeshBasicMaterial();
  const c = document.createElement("canvas"); c.width = c.height = 256; const g = c.getContext("2d");
  const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); r.addColorStop(0, "rgba(30,32,36,.5)"); r.addColorStop(0.25, "rgba(40,43,48,.22)"); r.addColorStop(0.9, "rgba(60,64,70,.13)"); r.addColorStop(0.925, "rgba(60,64,70,.13)"); r.addColorStop(0.93, tip); r.addColorStop(0.985, tip); r.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = r; g.globalAlpha = 1; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.55 }); m.userData.shared = true; return m;
}

/** Twisted blades on a spinner, turning about z. Needs materials spinner, blade; adds disc. */
export function propeller(k, { x = 0, y = 0, z, d, blades = 2, spinner = 0.15, len = 0.3, spin = 40, chord = 0.14, name = "prop", mx = 1, tip = true }) {
  k.mats.disc ??= (blur ??= blurDisc("rgba(233,185,58,.3)"));
  const c = [x * mx, y, z], p = k.part(name, { role: "spin", rate: spin }).hinge(c, [0, 0, 1]);
  p.mesh("spinner").turn([[0, -len * 0.55], [spinner * 0.3, -len * 0.5], [spinner * 0.62, -len * 0.3], [spinner * 0.9, 0], [spinner, len * 0.35], [spinner, len * 0.42]], c, { seg: 24 });
  const R = d / 2, m = p.mesh("blade"), N = 12;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * 2 * Math.PI + 0.35, ca = Math.cos(a), sa = Math.sin(a);
    const ring = (i) => { const q = i / N, r = spinner * 0.7 + (R - spinner * 0.7) * q, w = chord * (0.62 + 1.1 * q - 1.15 * q * q) * (q > 0.94 ? 0.72 : 1), tw = (1.15 - 0.85 * Math.sqrt(q)), th = 0.022 * (1.3 - q); return Array.from({ length: 13 }, (_, j) => { const t = (j / 12) * 2 * Math.PI, u = Math.cos(t) * w * 0.5, v = Math.sin(t) * th, X = u * Math.cos(tw) - v * Math.sin(tw), Z = u * Math.sin(tw) + v * Math.cos(tw); return [c[0] + ca * r - sa * X, c[1] + sa * r + ca * X, c[2] + Z]; }); };
    const P = Array.from({ length: N + 1 }, (_, i) => ring(i)); m.sheet(P, { wrap: true }); m.cap(P[N].slice(1), [ca, sa, 0]);
  }
  k.part(name + "-disc", { role: "blur" }).mesh("disc").turn([[0, 0], [R, 0]], c, { seg: 48, uv: discUV(48) });
}
propeller.disc = () => (blur ??= blurDisc("rgba(233,185,58,.3)"));
export const discUV = (seg) => (i, j) => { const a = (j / seg) * 2 * Math.PI; return [0.5 + 0.5 * i * Math.cos(a), 0.5 + 0.5 * i * Math.sin(a)]; };

/** A position lamp, strobe or beacon. Its glow is added in index.js. */
export function lamp(k, mat, c, r, mx = 1, kind = "nav") {
  const at = [c[0] * mx, c[1], c[2]], p = k.part(`${kind}-${mat}-${at.map((v) => v.toFixed(2)).join()}`, { role: "lamp", kind, color: mat }).hinge(at, [0, 1, 0]);
  p.mesh(mat).ball(at, [r, r * 0.8, r * 1.6], { seg: 10 });
}

/** A tyre on a hub, its axle along x. */
export function wheel(m, hub, c, r, w, { mx = 1, seg = 24 } = {}) {
  const turn = (q, prof) => q.sheet(prof.map(([R, x]) => Array.from({ length: seg + 1 }, (_, j) => { const a = (j / seg) * 2 * Math.PI; return [c[0] + x, c[1] + Math.cos(a) * R, c[2] + Math.sin(a) * R]; })), { wrap: true, mx });
  const a = [[r * 0.55, -w * 0.46]]; for (let i = 0; i <= 8; i++) { const q = -Math.PI / 2 + (Math.PI * i) / 8; a.push([r - w * 0.3 + w * 0.3 * Math.cos(q), w * 0.5 * Math.sin(q)]); } a.push([r * 0.55, w * 0.46]);
  turn(m, a); const H = [[0.57, 0.44], [0.53, 0.42], [0.505, 0.17], [0.38, 0.1], [0.35, 0.22], [0.23, 0.26], [0.2, 0.37], [0, 0.39]].map(([q, x]) => [r * q, w * x]); turn(hub, H); turn(hub, H.map(([q, x]) => [q, -x]).reverse());
}

/** A landing gear leg: painted cylinder, bright sliding tube, scissor links. */
export function leg(m, shine, a, b, r, { mx = 1, back = 1, house = m } = {}) {
  const at = (t, dz = 0) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t + dz];
  m.rod(a, at(0.62), r, r * 0.96, { mx, seg: 16 }); m.rod(at(0.56), at(0.64), r * 1.22, r * 1.22, { mx, seg: 16 }); shine.rod(at(0.6), b, r * 0.66, r * 0.66, { mx, seg: 14 });
  house.rod(at(0.9), b, r * 0.95, r * 1.05, { mx, seg: 14 });
  const k = at(0.77, back * r * 3.4); // torque links: two flat arms that meet in one knee, with a pin at each of the three pivots
  const top = at(0.61, back * r * 1.15), low = at(0.94, back * r * 1.15), ax = (q, y) => [q[0] + y * r, q[1], q[2]];
  m.rod(top, k, r * 0.66, r * 0.4, { mx, seg: 12, flat: 0.45 }); m.rod(low, k, r * 0.66, r * 0.4, { mx, seg: 12, flat: 0.45 });
  for (const [q, w, R] of [[top, 1.0, 0.42], [low, 1.0, 0.42], [k, 0.72, 0.46]]) { m.rod(ax(q, -w), ax(q, w), r * R, r * R, { mx, seg: 14 }); shine.rod(ax(q, -w - 0.14), ax(q, w + 0.14), r * R * 0.5, r * R * 0.5, { mx, seg: 10 }); }
}

/**
 * A turbofan in its nacelle. c is the centre of the inlet lip; R the largest
 * radius, L the length of the cowl, `fan` the blade count.
 * Materials: cowl, lip, fan, hub, black, hot, chrome.
 */
export function turbofan(k, { c, R, L, mx = 1, blades = 22, name, core = 0.55, flat = 0.97, plug = 0.55, spiral = true, curve = 0.5, joints = false }) {
  const C = [c[0], c[1], 0], z = c[2], ri = R * 0.80, seg = 44, o = { seg, mx, sy: flat }, m = (q) => k.mesh(q);
  const outer = [[R * 0.868, 0.05 * L], [R * 0.93, 0.11 * L], [R * 0.985, 0.24 * L], [R, 0.4 * L], [R * 0.985, 0.6 * L], [R * 0.92, 0.82 * L], [R * 0.84, L]].map(([r, q]) => [r, z + q]);
  m("cowl").turn(outer, C, o);
  const lip = []; for (let i = 0; i <= 10; i++) { const a = (Math.PI * i) / 10, t = (R * 0.868 - ri) / 2; lip.push([ri + t - Math.cos(a) * t, z + 0.05 * L - Math.sin(a) * 0.05 * L]); } m("lip").turn(lip, C, o);
  m("inner").turn([[ri * 0.968, z + 0.15 * L], [ri * 0.985, z + 0.1 * L], [ri, z + 0.05 * L]], C, o); m("duct").turn([[ri * 0.985, z + 0.3 * L], [ri * 0.972, z + 0.22 * L], [ri * 0.968, z + 0.15 * L]], C, o); m("black").turn([[ri * 0.985, z + 0.245 * L], [ri * 0.945, z + 0.262 * L]].reverse(), C, { ...o, flip: true });
  if (joints) { for (const [q, r] of [[0.43, 1.0], [0.63, 0.9805]]) m("seal").turn([[r * R + 0.006, z + q * L], [r * R + 0.006, z + (q + 0.008) * L]], C, o); for (const a of [-Math.PI / 2, Math.PI / 2]) m("seal").turn([[R * 0.99, z + 0.25 * L], [R + 0.006, z + 0.4 * L], [R * 0.985 + 0.006, z + 0.6 * L], [R * 0.925 + 0.006, z + 0.81 * L]], C, { ...o, from: a - 0.006, to: a + 0.006, seg: 1 }); }
  m("lip").turn([[R * 0.84, z + L * 0.992], [R * 0.848, z + L * 1.002], [R * 0.836, z + L * 1.009], [R * 0.812, z + L * 1.006], [R * 0.806, z + L * 0.99]], C, o);
  m("black").turn([[R * 0.808, z + L * 0.995], [R * 0.8, z + 0.97 * L], [R * 0.76, z + 0.6 * L]], C, o);          // fan duct, from behind
  m("black").turn([[0, z + 0.335 * L], [ri * 0.985, z + 0.335 * L]], C, o);                                // dark behind the blades
  m("black").turn([[R * 0.78, z + 0.7 * L], [R * core * 0.9, z + 0.7 * L]], C, o);
  const rc = R * core; m("chrome2").turn([[rc, z + 0.68 * L], [rc * 1.02, z + 0.86 * L], [rc * 0.9, z + 1.08 * L], [rc * 0.74, z + 1.24 * L]], C, o); m("hot").turn([[rc * 0.74, z + 1.24 * L], [rc * 0.7, z + 1.235 * L]], C, o); m("black").turn([[rc * 0.7, z + 1.235 * L], [rc * 0.68, z + 1.0 * L], [rc * 0.2, z + 0.98 * L]], C, o);
  m("hot").turn([[rc * 0.4, z + 1.0 * L], [rc * 0.4, z + 1.2 * L], [rc * 0.28, z + (1.24 + plug * 0.14) * L], [0.0, z + (1.24 + plug * 0.3) * L]], C, o);
  // fan
  const at = [c[0] * mx, c[1], z + 0.27 * L], p = k.part(name, { role: "spin", rate: 26, jet: true }).hinge(at, [0, 0, 1]), f = p.mesh("fan"), hub = ri * 0.3, N = 7, Rf = ri * 0.965;
  for (let b = 0; b < blades; b++) {
    const P = []; for (let i = 0; i <= N; i++) {
      const q = i / N, r = hub * 0.9 + (Rf - hub * 0.9) * q, tw = 0.35 + 0.72 * q, w = (Math.PI * 2 * hub / blades) * 0.62 * (1 + 2.0 * q - 0.9 * q * q) * 1.6, a = (b / blades) * 2 * Math.PI + curve * 0.3 * Math.sin(q * 3.1) - 0.25 * curve * q * q, row = [];
      for (let j = 0; j <= 4; j++) { const s = j / 4 - 0.5, u = s * w, aa = a + (u * Math.sin(tw)) / r, zz = u * Math.cos(tw) + 0.05 * w * (1 - 4 * s * s); row.push([at[0] + Math.cos(aa) * r, at[1] + Math.sin(aa) * r * flat, at[2] + zz]); }
      P.push(row);
    }
    f.sheet(P); f.sheet(P.map((r) => r.map((v) => [v[0], v[1], v[2] + 0.004])), { flip: true });
  }
  const sp = [[0, -0.9], [0.22, -0.8], [0.5, -0.55], [0.78, -0.2], [0.96, 0.15], [1, 0.4]].map(([r, q]) => [r * hub, q * hub * 1.1]); p.mesh("hub").turn(sp, at, { seg: 28, uv: (i, j) => [j / 28, i / 5] });
  return { ri, at };
}

/** A white comma on the hub, so that one sees it turn. */
export function spiralMap() {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas"); c.width = 256; c.height = 128; const g = c.getContext("2d"); g.fillStyle = "#24272b"; g.fillRect(0, 0, 256, 128); g.strokeStyle = "#f2f2f0"; g.lineWidth = 15; g.lineCap = "round"; g.beginPath(); for (let t = 0; t <= 1; t += 0.05) { const x = 30 + 170 * t, y = 122 - 92 * t; t ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.userData.shared = true; return t;
}

/** A small streamlined body (flap track fairing, pod, tip tank) along z. */
export function pod(m, c, [w, h, L], { mx = 1, n = 18, seg = 10, nose = 0.35, e = 2, end = 0.03 } = {}) {
  const H = new Hull([{ z: 0, y: 0, w: 0.02 * w, t: 0.02 * h, b: 0.02 * h, e }, { z: nose * 0.35 * L, y: 0, w: 0.72 * w, t: 0.72 * h, b: 0.72 * h, e }, { z: nose * L, y: 0, w, t: h, b: h, e }, { z: (nose + 0.2) * L, y: 0, w: 0.96 * w, t: 0.96 * h, b: 0.96 * h, e }, ...(end > 0.1 ? [{ z: 0.9 * L, y: 0.12 * h, w: end * w, t: end * h, b: end * h, e }, { z: 0.97 * L, y: 0.16 * h, w: end * 0.66 * w, t: end * 0.66 * h, b: end * 0.66 * h, e }] : []), { z: L, y: end > 0.1 ? 0.18 * h : 0, w: 0.03 * w, t: 0.03 * h, b: 0.03 * h, e }]);
  for (const s of [1, -1]) { const P = []; for (let i = 0; i <= n; i++) { const z = L * (i / n) ** 1.5; P.push(Array.from({ length: seg + 1 }, (_, j) => { const p = H.point(z, -90 + (180 * j) / seg); return [c[0] + p[0] * s, c[1] + p[1], c[2] + p[2]]; })); } m.sheet(P, { mx, flip: s < 0 }); }
}
