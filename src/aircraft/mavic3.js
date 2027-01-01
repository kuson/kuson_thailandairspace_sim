// aircraft/mavic3.js — camera drone with the measurements of a DJI Mavic 3
// (347 x 283 x 108 mm unfolded, 380 mm between opposite motors). No maker's marks.
import { Hull, Kit } from "./geom.js";
import { flower, line, planSheet } from "./paint.js";
import { common as C, glass, metal, paint, plain, light } from "./materials.js";
import { lamp, propeller } from "./bits.js";

const MM = 0.001, v = (x, y, z) => [x * MM, y * MM, z * MM];
function top(g, up) {
  g.fillStyle = "#54585e"; g.fillRect(0, -1, 1, 2); if (up < 0) { g.fillStyle = "#3b3e43"; g.fillRect(0, -1, 1, 2); g.fillStyle = "#1e2023"; for (let z = -0.03; z < 0.04; z += 0.006) g.fillRect(0, z, 0.018, 0.003); return; }
  for (const z of [-0.088, 0.016]) line(g, "#24272b", 0.0007, [[0, z], [0.05, z]]); g.fillStyle = "#1d1f22"; g.beginPath(); g.roundRect(-0.014, -0.08, 0.028, 0.012, 0.004); g.fill();
  flower(g, 0, -0.02, 0.0135, "#d8a63c", "#54585e");
}
export function mavic3() {
  const T = planSheet({ x1: 0.05, z0: -0.12, z1: 0.125, w: 512, h: 2048 }, top);
  const k = new Kit({ shell: paint({ map: T.map, roughness: 0.55, clearcoat: 0.1 }), grey: paint({ color: 0x55595f, roughness: 0.55, clearcoat: 0.1 }), deep: plain({ color: 0x2b2e32, roughness: 0.6 }), arm: paint({ color: 0x4c5056, roughness: 0.5, clearcoat: 0.15 }), motor: metal({ color: 0x8b9097, roughness: 0.34 }), spinner: metal({ color: 0x3a3d42, roughness: 0.4 }), blade: plain({ color: 0x1f2124, roughness: 0.42 }), bat: paint({ color: 0x64696f, roughness: 0.5, clearcoat: 0.12 }), led: light(0x9dffb4), gold: metal({ color: 0xd9a441, roughness: 0.3 }), eye: glass({ color: 0x1d3550, roughness: 0.03 }), lens: glass({ color: 0x1a1030, roughness: 0.02 }), ring: metal({ color: 0x15171a, roughness: 0.25 }), glass: C.glass, black: C.black, chrome: C.chrome, red: C.red, green: C.green, lamp: C.white, orange: light(0xffb347) }, { shell: T.uv });
  const m = (q) => k.mesh(q);
  const B = new Hull([{ z: -113, y: 5, w: 24, t: 9, b: 12, e: 4 }, { z: -108, y: 5, w: 34, t: 15, b: 17, e: 5 }, { z: -92, y: 5, w: 41, t: 22, b: 23, e: 6 }, { z: -66, y: 5, w: 45, t: 28, b: 28, e: 6.5 }, { z: -20, y: 5, w: 46, t: 31, b: 31, e: 7 }, { z: 40, y: 5, w: 45, t: 31, b: 31, e: 7 }, { z: 92, y: 5, w: 41, t: 29, b: 28, e: 7 }, { z: 108, y: 5, w: 37, t: 25, b: 24, e: 6 }, { z: 113, y: 5, w: 32, t: 20, b: 19, e: 5 }].map((q) => ({ z: q.z * MM, y: q.y * MM, w: q.w * MM, t: q.t * MM, b: q.b * MM, e: q.e })));
  B.skin(m("shell"), { n: 64, seg: 48 }); const cap = (z) => Array.from({ length: 40 }, (_, i) => B.point(z, i * 9)); m("grey").cap(cap(B.z0), [0, 0, -1]); m("deep").cap(cap(B.z1), [0, 0, 1]);
  const strip = (q, z0, z1, a0, a1, mx, out = 0.35) => B.patch(m(q), [[z0 * MM, a0], [z1 * MM, a0], [z1 * MM, a1], [z0 * MM, a1]], { out: out * MM, nu: 40, nv: 2, mx });
  for (const mx of [1, -1]) { strip("deep", -111, 112, -46, -8, mx); strip("black", -111, 112, -8, -5.4, mx, 0.45); strip("gold", 24, 108, 24, 35, mx, 0.5); strip("gold", -58, -12, 24, 35, mx, 0.5); }
  // battery: a slab let into the back of the upper shell, with its two release tabs, plus a port cover
  m("black").ball(v(0, 31.5, 65), v(30.5, 5, 46.5), { e: 9, seg: 40 }); m("bat").ball(v(0, 33, 65), v(29.5, 5.4, 45.6), { e: 9, seg: 40 }); m("black").box(v(0, 38.45, 40), v(20, 0.15, 0.35)); m("deep").ball(v(0, 38.1, 30), v(7, 0.9, 4.4), { e: 4 }); for (let i = 0; i < 4; i++) m(i < 3 ? "led" : "deep").ball(v(-4.5 + i * 3, 39, 30), v(0.8, 0.5, 0.8), { seg: 10 });
  for (const mx of [1, -1]) { m("black").ball(v(39, 15, 100), v(3.2, 6.4, 9.4), { mx, e: 6 }); m("bat").ball(v(39.8, 15, 100), v(3.2, 5.2, 8.2), { mx, e: 6 }); for (let i = -1; i < 2; i++) m("black").box(v(43, 15, 100 + i * 3.4), v(0.35, 3.6, 0.6), { mx }); m("black").ball(v(43.6, -6, 72), v(1.8, 5, 12), { mx, e: 6 }); m("grey").ball(v(44.1, -6, 72), v(1.7, 4.3, 11.2), { mx, e: 6 }); }
  m("black").ball(v(0, 8, 113), v(20, 8.6, 1), { e: 6 }); for (let i = -4; i < 5; i++) m("grey").box(v(i * 4, 8, 114), v(0.7, 7, 0.5)); m("gold").ball(v(0, 22.4, 111.2), v(9, 0.7, 1), { e: 4 });
  // brow over the camera
  m("grey").ball(v(0, 19, -101), v(25, 5.5, 13), { e: 4, tilt: -0.22 });
  // gimbal: a turning ring under the nose, the yoke, its side pivot, and the camera, with dark gaps between
  const post = (q, r, y0, y1, z) => m(q).rod(v(0, y0, z), v(0, y1, z), r * MM, r * MM, { seg: 24 });
  post("black", 16, -11, -14, -94); post("motor", 14.5, -14, -18, -94); post("black", 12.5, -18, -19.4, -94); m("grey").ball(v(0, -22, -95), v(13, 3.4, 9), { e: 5 });
  m("grey").tube([v(6, -22, -95), v(27, -21.5, -96), v(33.5, -22, -104), v(33.5, -26, -117)], (t) => (4.4 - 0.5 * t) * MM, { seg: 14, n: 8 });
  m("grey").ball(v(0, -0.2, -117), v(36, 2.5, 7.5), { e: 7, seg: 36 }); m("grey").ball(v(33.8, -13, -117.5), v(2.5, 14.5, 7), { e: 7, seg: 24 }); m("motor").rod(v(0, -2.4, -117), v(0, -4, -117), 7.5 * MM, 7 * MM, { seg: 24 }); m("black").rod(v(24, -25, -118), v(31.4, -25, -118), 9 * MM, 9 * MM, { seg: 28 }); m("motor").rod(v(31.4, -25, -118), v(37, -25, -118), 9.6 * MM, 9 * MM, { seg: 28 }); m("gold").rod(v(37, -25, -118), v(37.5, -25, -118), 6.2 * MM, 5.8 * MM, { seg: 28 }); m("deep").rod(v(37.5, -25, -118), v(38, -25, -118), 5 * MM, 4.6 * MM, { seg: 28 });
  m("deep").ball(v(0, -26.5, -118), v(24.5, 20.4, 18.5), { e: 6, seg: 44 }); m("grey").ball(v(0, -26.5, -117), v(25.1, 20.9, 10), { e: 6, seg: 44 }); m("black").box(v(0, -24, -106.2), v(18, 15, 0.5)); for (let i = -4; i < 5; i++) m("deep").box(v(i * 3.8, -24, -105.6), v(0.9, 13, 0.6));
  const lens = (x, y, r, z) => { const c = v(x, y, 0), P = (a) => a.map(([q, w]) => [q * r * MM, (z + w) * MM]); m("ring").turn(P([[0.82, -3.2], [0.94, -4], [1, -3], [1.02, 6]]), c, { seg: 36 }); m("gold").turn(P([[0.97, -3.9], [1.03, -3.6], [1.045, -2.4]]), c, { seg: 36 }); m("black").turn(P([[0.5, 1.2], [0.64, 0.4], [0.82, -3.2]]).reverse(), c, { seg: 36, flip: true }); m("lens").turn(P([[0, -1.6], [0.25, -1.4], [0.5, -0.6], [0.66, 0.6]]), c, { seg: 32 }); };
  lens(0, -32.2, 11.8, -139); lens(-6, -14.4, 5.6, -138.6); m("orange").ball(v(13, -13, -137.6), v(1.1, 1.1, 0.6));
  // eyes: front, back, below
  for (const mx of [1, -1]) {
    // fisheye eyes at the four corners: a low housing, a metal ring and a lens set back in it
    for (const [z, a, s] of [[-103, 47, -1], [102, 36, 1]]) {
      const p = B.point(z * MM, a), n0 = B.normal(z * MM, a), n1 = [n0[0], n0[1], n0[2] + s * 0.75], L = Math.hypot(...n1), n = n1.map((q) => q / L), u0 = [n[2], 0, -n[0]], U = Math.hypot(...u0), u = u0.map((q) => q / U), w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
      const disc = (q, prof) => m(q).sheet(prof.map(([r, h]) => Array.from({ length: 29 }, (_, j) => { const t = (j / 28) * 2 * Math.PI, c = Math.cos(t) * r, d = Math.sin(t) * r; return p.map((v0, i) => v0 + (n[i] * h + u[i] * c + w[i] * d) * MM); })), { wrap: true, mx });
      disc("deep", [[9.6, -5], [9.2, 0.6], [8.5, 1.9], [7, 2.3], [5.6, 2.3]]); disc("chrome", [[5.6, 2.3], [5.5, 2.8], [4.9, 2.8], [4.7, 2.2]]); disc("black", [[4.7, 2.2], [4.3, 0.9]]); disc("eye", [[4.3, 0.9], [3.2, 1.45], [1.7, 1.8], [0, 1.9]]);
    }
    for (const z of [-30, 45]) { m("glass").ball(v(20, -25.5, z), v(6, 2.4, 6), { mx }); }
    m("deep").box(v(47.5, 4, 0), v(0.6, 6, 18), { mx }); for (let i = -4; i < 5; i++) m("black").box(v(48, 4, i * 3.6), v(0.5, 5, 0.9), { mx });
  }
  // arms, motors, feet, lamps, propellers
  for (const mx of [1, -1]) for (const [front, root, knee, mot] of [[1, [40, 14, -72], [70, 16, -92], [146, 20, -121]], [0, [38, -8, 74], [66, -4, 90], [128, 8, 116]]]) {
    // the folding joint: a flat knuckle between two caps
    const cyl = (q, r, y0, y1) => m(q).rod(v(root[0] + 3, root[1] + y0, root[2]), v(root[0] + 3, root[1] + y1, root[2]), r * MM, r * MM, { mx, seg: 26 }); cyl("grey", 13.5, -14, -9.6); cyl("black", 12.4, -9.6, -8.8); cyl("arm", 13, -8.8, 8.8); cyl("black", 12.4, 8.8, 9.6); cyl("grey", 13.5, 9.6, 14); cyl("motor", 7, 14, 14.8); cyl("gold", 7.6, 14, 14.3); cyl("deep", 3, 14.8, 15.1); 
    { // the arm: a rounded trapezium with a flat top, half as wide again at the root
      const N = 22, path = (t) => [0, 1, 2].map((i) => (1 - t) ** 2 * root[i] + 2 * t * (1 - t) * (knee[i] * 1.0) + t * t * mot[i]), P = [];
      for (let i = 0; i <= N; i++) { const t = i / N, c = path(t), a = path(Math.max(0, t - 0.02)), b = path(Math.min(1, t + 0.02)), d = [b[0] - a[0], b[2] - a[2]], l = Math.hypot(...d), sx = -d[1] / l, sz = d[0] / l, W = 12.4 - 4.2 * t ** 0.8, H = 8.6 - 2.2 * t;
        P.push(Array.from({ length: 33 }, (_, j) => { const q = (j / 32) * 2 * Math.PI, e = (f) => Math.sign(f) * Math.abs(f) ** 0.46, y = e(Math.sin(q)), x = e(Math.cos(q)) * W * (1 + 0.2 * y); return v(c[0] + sx * x, c[1] + y * H, c[2] + sz * x); })); }
      m("arm").sheet(P, { wrap: true, mx }); m("gold").tube(Array.from({ length: 9 }, (_, i) => { const t = 0.3 + i * 0.055, c = path(t); return v(c[0], c[1] + 8.6 - 2.2 * t + 0.1, c[2]); }), 0.5 * MM, { mx, seg: 6, n: 3 });
    }
    const c = (y) => v(mot[0], mot[1] + y, mot[2]), ring = (q, prof) => q.sheet(prof.map(([r, y]) => Array.from({ length: 29 }, (_, j) => { const a = (-j / 28) * 2 * Math.PI; return [(mot[0] + Math.cos(a) * r) * MM, (mot[1] + y) * MM, (mot[2] + Math.sin(a) * r) * MM]; })), { wrap: true, mx });
    ring(m("arm"), [[0, -13], [9, -13], [13.5, -9], [14, 3]]); ring(m("motor"), [[14, 3], [15, 4], [15, 15], [13, 17.5], [6, 18]]); ring(m("black"), [[14.9, 5.5], [15.15, 6], [15.15, 7], [14.9, 7.5]]); ring(m("gold"), [[15, 12.6], [15.2, 13], [15.2, 13.8], [15, 14.2]]);
    // feet: flattened, tapering, on rubber pads. The drone stands nose up by `park`.
    const A = front ? [mot[0] + 1, mot[1] - 8, mot[2] - 1] : [mot[0], mot[1] - 8, mot[2]], F = front ? [mot[0] + 3, -62, mot[2] - 4] : [mot[0], -25, mot[2] + 2], M = A.map((q, i) => q + (F[i] - q) * 0.5);
    m("arm").rod(v(...A), v(...M), 7 * MM, 5.6 * MM, { mx, flat: 0.64, seg: 16, caps: false }); m("arm").rod(v(...M), v(...F), 5.6 * MM, 4.2 * MM, { mx, flat: 0.7, seg: 16 });
    m("black").ball(v(F[0], F[1] - 1, F[2]), v(5.4, 3.4, 7), { mx, e: 3 });
    lamp(k, front ? "red" : "green", v(mot[0], mot[1] - 14, mot[2] + (front ? -6 : 6)), 3.4 * MM, mx);
    flatProp(k, [(mot[0]) * MM * mx, (mot[1] + 21) * MM, mot[2] * MM], 0.12, `prop-${front}${mx}`, mx * (front ? 1 : -1));
  }
  m("black").ball(v(0, 38.1, 60), v(6.2, 1.0, 7.2), { e: 2.6, seg: 28 }); lamp(k, "lamp", v(0, 37.2, 60), 2.6 * MM, 1, "strobe");
  return { kit: k, size: { length: 0.44, span: 0.5, cz: 0, mid: 0 }, gearY: -0.071, park: 0.155, parkY: -0.0465, chase: 1.05, lift: 0.3 };
}
/** Two folding blades on a hub, turning about y. */
function flatProp(k, c, R, name, dir) {
  const p = k.part(name, { role: "spin", rate: 60 * dir }).hinge(c, [0, 1, 0]), b = p.mesh("blade"), h = p.mesh("spinner");
  const ring = (prof) => h.sheet(prof.map(([r, y]) => Array.from({ length: 21 }, (_, j) => { const a = (-j / 20) * 2 * Math.PI; return [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r]; })), { wrap: true }); ring([[0.0095, -0.003], [0.0095, 0.002], [0.007, 0.0042], [0, 0.0048]]);
  // the two folding roots: a boss under each blade and its pivot pin
  for (const s of [0, 1]) { const a = s * Math.PI + 0.6 * dir, q = (r, y) => [c[0] + Math.cos(a) * r, c[1] + y, c[2] + Math.sin(a) * r]; h.rod(q(0.0112, -0.0026), q(0.0112, 0.0034), 0.0046, 0.0043, { seg: 20 }); p.mesh("motor").rod(q(0.0112, 0.0034), q(0.0112, 0.0044), 0.0021, 0.0019, { seg: 16 }); p.mesh("gold").rod(q(0.0112, 0.0044), q(0.0112, 0.0047), 0.001, 0.0008, { seg: 10 }); }
  for (const s of [0, 1]) { const a = s * Math.PI + 0.6 * dir, ca = Math.cos(a), sa = Math.sin(a), N = 14, P = []; for (let i = 0; i <= N; i++) { const q = i / N, r = 0.006 + (R - 0.006) * q, w = 0.0235 * (0.42 + 1.9 * q * (1 - q) * 1.3) * (1 - 0.55 * q ** 6), tw = (0.42 - 0.3 * q) * dir, sw = -0.006 * q * q * dir; P.push(Array.from({ length: 13 }, (_, j) => { const t = (j / 12) * 2 * Math.PI, u = Math.cos(t) * w * 0.5 + sw, y = Math.sin(t) * 0.0011 * (1.5 - q) + u * Math.sin(tw) + 0.004 * q * q; return [c[0] + ca * r - sa * u, c[1] + y, c[2] + sa * r + ca * u]; })); } b.sheet(P, { wrap: true, flip: true }); }
  k.mats.disc ??= propeller.disc(); k.part(name + "-disc", { role: "blur" }).mesh("disc").sheet([0, 1].map((i) => Array.from({ length: 41 }, (_, j) => { const a = (j / 40) * 2 * Math.PI; return [c[0] + Math.cos(a) * R * i, c[1], c[2] + Math.sin(a) * R * i]; })), { wrap: true, uv: (i, j) => { const a = (j / 40) * 2 * Math.PI; return [0.5 + 0.5 * i * Math.cos(a), 0.5 + 0.5 * i * Math.sin(a)]; } });
}
