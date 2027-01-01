// aircraft/mavic3.js — camera drone with the measurements of a DJI Mavic 3
// (347 x 283 x 108 mm unfolded, 380 mm between opposite motors). No maker's marks.
import { Hull, Kit } from "./geom.js";
import { flower, line, planSheet } from "./paint.js";
import { common as C, glass, metal, paint, plain, light } from "./materials.js";
import { lamp, propeller } from "./bits.js";

const MM = 0.001, v = (x, y, z) => [x * MM, y * MM, z * MM];
function top(g, up) {
  g.fillStyle = "#54585e"; g.fillRect(0, -1, 1, 2); if (up < 0) { g.fillStyle = "#3b3e43"; g.fillRect(0, -1, 1, 2); g.fillStyle = "#1e2023"; for (let z = -0.03; z < 0.04; z += 0.006) g.fillRect(0, z, 0.018, 0.003); return; }
  g.fillStyle = "#4a4e54"; g.beginPath(); g.roundRect(-0.03, 0.012, 0.0585, 0.1, 0.008); g.fill(); line(g, "#24272b", 0.0008, [[0.0285, 0.016], [0.0285, 0.11]]); line(g, "#24272b", 0.0008, [[0, 0.012], [0.024, 0.012]]);
  g.fillStyle = "#1d1f22"; g.fillRect(0, -0.066, 0.016, 0.014); for (let i = 0; i < 4; i++) { g.fillStyle = i < 3 ? "#9dffb4" : "#40584a"; g.beginPath(); g.arc(0.004 + i * 0.0045, 0.03, 0.0011, 0, 7); g.fill(); }
  flower(g, 0, -0.02, 0.0135, "#d8a63c", "#54585e");
}
export function mavic3() {
  const T = planSheet({ x1: 0.05, z0: -0.12, z1: 0.125, w: 512, h: 2048 }, top);
  const k = new Kit({ shell: paint({ map: T.map, roughness: 0.55, clearcoat: 0.1 }), grey: paint({ color: 0x55595f, roughness: 0.55, clearcoat: 0.1 }), deep: plain({ color: 0x2b2e32, roughness: 0.6 }), arm: paint({ color: 0x4c5056, roughness: 0.5, clearcoat: 0.15 }), motor: metal({ color: 0x8b9097, roughness: 0.34 }), spinner: metal({ color: 0x3a3d42, roughness: 0.4 }), blade: plain({ color: 0x1f2124, roughness: 0.42 }), gold: metal({ color: 0xd9a441, roughness: 0.3 }), lens: glass({ color: 0x1a1030, roughness: 0.02 }), ring: metal({ color: 0x15171a, roughness: 0.25 }), glass: C.glass, black: C.black, chrome: C.chrome, red: C.red, green: C.green, lamp: C.white, orange: light(0xffb347) }, { shell: T.uv });
  const m = (q) => k.mesh(q);
  const B = new Hull([{ z: -112, y: 6, w: 20, t: 9, b: 12, e: 3 }, { z: -106, y: 6, w: 33, t: 17, b: 18, e: 3.4 }, { z: -88, y: 6, w: 43, t: 25, b: 24, e: 3.6 }, { z: -50, y: 6, w: 47, t: 31, b: 29, e: 3.6 }, { z: 10, y: 6, w: 46, t: 34, b: 32, e: 3.6 }, { z: 70, y: 6, w: 42, t: 33, b: 31, e: 3.6 }, { z: 104, y: 6, w: 36, t: 28, b: 26, e: 3.6 }, { z: 113, y: 6, w: 26, t: 20, b: 18, e: 3.2 }].map((q) => ({ z: q.z * MM, y: q.y * MM, w: q.w * MM, t: q.t * MM, b: q.b * MM, e: q.e })));
  B.skin(m("shell"), { n: 60, seg: 40 }); const cap = (z, n) => Array.from({ length: 40 }, (_, i) => B.point(z, i * 9)); m("grey").cap(cap(B.z0), [0, 0, -1]); m("deep").cap(cap(B.z1), [0, 0, 1]);
  m("black").box(v(0, 8, 113.3), v(13, 8, 0.6)); for (let i = -2; i < 3; i++) m("grey").box(v(i * 5, 8, 114), v(0.8, 7, 0.5));
  // gimbal: yoke, roll arm and the two-lens camera
  m("deep").ball(v(0, -12, -92), v(17, 11, 17), { e: 3.5 }); m("grey").tube([v(0, -18, -96), v(27, -18, -98), v(30, -24, -108), v(29.5, -30, -116)], 4.2 * MM, { seg: 10 }); m("grey").turn([[0, 0], [9, 0], [10, 2]].map(([r, z]) => [r * MM, z * MM]), v(0, -18, -106)); m("grey").ball(v(29, -28, -116), v(4, 10, 10), { e: 3 });
  m("deep").ball(v(0, -24, -119), v(25, 23, 20), { e: 5, seg: 28 });
  const lens = (x, y, r, z) => { const c = v(x, y, 0), P = (a) => a.map(([q, w]) => [q * r * MM, (z + w) * MM]); m("ring").turn(P([[0.82, -3.2], [0.94, -4], [1, -3], [1.02, 6]]), c, { seg: 36 }); m("gold").turn(P([[0.97, -3.9], [1.03, -3.6], [1.045, -2.4]]), c, { seg: 36 }); m("black").turn(P([[0.5, 1.2], [0.64, 0.4], [0.82, -3.2]]).reverse(), c, { seg: 36, flip: true }); m("lens").turn(P([[0, -1.6], [0.25, -1.4], [0.5, -0.6], [0.66, 0.6]]), c, { seg: 32 }); };
  lens(0, -31, 12.5, -139); lens(-6, -12.5, 6.2, -139); m("orange").ball(v(13, -11, -138.8), v(1.1, 1.1, 0.6));
  // eyes: front, back, below
  for (const mx of [1, -1]) {
    for (const [d, a, r] of [[-103, 48, 6.5], [99, 36, 6]]) { const p = B.point(d * MM, a), n = B.normal(d * MM, a); m("black").ball(p, v(r * 1.25, r * 1.1, r * 1.1), { mx, seg: 20 }); m("glass").ball(p.map((q, i) => q + n[i] * r * 0.55 * MM), v(r * 0.8, r * 0.8, r * 0.8), { mx, seg: 20 }); }
    for (const z of [-30, 45]) { m("glass").ball(v(20, -25.5, z), v(6, 2.4, 6), { mx }); }
    m("deep").box(v(47.5, 4, 0), v(0.6, 6, 18), { mx }); for (let i = -4; i < 5; i++) m("black").box(v(48, 4, i * 3.6), v(0.5, 5, 0.9), { mx });
  }
  // arms, motors, feet, lamps, propellers
  for (const mx of [1, -1]) for (const [front, root, knee, mot] of [[1, [40, 14, -72], [70, 16, -92], [146, 20, -121]], [0, [38, -8, 74], [66, -4, 90], [128, 8, 116]]]) {
    m("arm").ball(v(...root), v(13, 13, 15), { mx, e: 3 }); m("arm").tube([v(...root), v(...knee), v((knee[0] + mot[0]) / 2, (knee[1] + mot[1]) / 2, (knee[2] + mot[2]) / 2 - (front ? 2 : -2)), v(...mot)], (t) => (9.5 - 2.6 * t) * MM, { mx, seg: 14, n: 7 });
    const c = (y) => v(mot[0], mot[1] + y, mot[2]), ring = (q, prof) => q.sheet(prof.map(([r, y]) => Array.from({ length: 29 }, (_, j) => { const a = (-j / 28) * 2 * Math.PI; return [(mot[0] + Math.cos(a) * r) * MM, (mot[1] + y) * MM, (mot[2] + Math.sin(a) * r) * MM]; })), { wrap: true, mx });
    ring(m("arm"), [[0, -13], [9, -13], [13.5, -9], [14, 3]]); ring(m("motor"), [[14, 3], [15, 4], [15, 15], [13, 17.5], [6, 18]]); ring(m("black"), [[14.9, 5.5], [15.15, 6], [15.15, 7], [14.9, 7.5]]); ring(m("gold"), [[15, 12.6], [15.2, 13], [15.2, 13.8], [15, 14.2]]);
    if (front) m("arm").tube([c(-8), v(mot[0] + 2, mot[1] - 34, mot[2] - 2), v(mot[0] + 3, -66, mot[2] - 3)], (t) => (6.5 - 2.2 * t) * MM, { mx }); else m("arm").tube([c(-8), v(mot[0], -28, mot[2] + 2)], (t) => (6 - 1.5 * t) * MM, { mx });
    m("black").ball(front ? v(mot[0] + 3, -66, mot[2] - 3) : v(mot[0], -28, mot[2] + 2), v(5, 2.6, 5), { mx });
    lamp(k, front ? "red" : "green", v(mot[0], mot[1] - 14, mot[2] + (front ? -6 : 6)), 3.4 * MM, mx);
    flatProp(k, [(mot[0]) * MM * mx, (mot[1] + 21) * MM, mot[2] * MM], 0.12, `prop-${front}${mx}`, mx * (front ? 1 : -1));
  }
  lamp(k, "lamp", v(0, 41, 60), 3 * MM, 1, "strobe");
  return { kit: k, size: { length: 0.44, span: 0.5, cz: 0, mid: 0 }, gearY: -0.069, chase: 1.05, lift: 0.3 };
}
/** Two folding blades on a hub, turning about y. */
function flatProp(k, c, R, name, dir) {
  const p = k.part(name, { role: "spin", rate: 60 * dir }).hinge(c, [0, 1, 0]), b = p.mesh("blade"), h = p.mesh("spinner");
  const ring = (prof) => h.sheet(prof.map(([r, y]) => Array.from({ length: 21 }, (_, j) => { const a = (-j / 20) * 2 * Math.PI; return [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r]; })), { wrap: true }); ring([[0.0095, -0.003], [0.0095, 0.002], [0.007, 0.0042], [0, 0.0048]]);
  for (const s of [0, 1]) { const a = s * Math.PI + 0.6 * dir, ca = Math.cos(a), sa = Math.sin(a), N = 14, P = []; for (let i = 0; i <= N; i++) { const q = i / N, r = 0.006 + (R - 0.006) * q, w = 0.0235 * (0.42 + 1.9 * q * (1 - q) * 1.3) * (1 - 0.55 * q ** 6), tw = (0.42 - 0.3 * q) * dir, sw = -0.006 * q * q * dir; P.push(Array.from({ length: 13 }, (_, j) => { const t = (j / 12) * 2 * Math.PI, u = Math.cos(t) * w * 0.5 + sw, y = Math.sin(t) * 0.0011 * (1.5 - q) + u * Math.sin(tw) + 0.004 * q * q; return [c[0] + ca * r - sa * u, c[1] + y, c[2] + sa * r + ca * u]; })); } b.sheet(P, { wrap: true, flip: true }); }
  k.mats.disc ??= propeller.disc(); k.part(name + "-disc", { role: "blur" }).mesh("disc").sheet([0, 1].map((i) => Array.from({ length: 41 }, (_, j) => { const a = (j / 40) * 2 * Math.PI; return [c[0] + Math.cos(a) * R * i, c[1], c[2] + Math.sin(a) * R * i]; })), { wrap: true, uv: (i, j) => { const a = (j / 40) * 2 * Math.PI; return [0.5 + 0.5 * i * Math.cos(a), 0.5 + 0.5 * i * Math.sin(a)]; } });
}
