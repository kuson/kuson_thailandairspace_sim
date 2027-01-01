// aircraft/learjet35.js — Learjet 35A: 14.83 m long, 12.04 m over the tip tanks, 3.73 m high.
import { Hull, Kit, Wing } from "./geom.js";
import { fill, flower, kranok, lattice, line, planSheet, sideSheet, words } from "./paint.js";
import { common as C, glass, metal, paint, plain } from "./materials.js";
import { lamp, pod, spiralMap, turbofan, wheel } from "./bits.js";

const NOSE = -7.3, Z = (d) => NOSE + d, IVORY = "#f5f0e4", WINE = "#5a1530", DEEP = "#3a0c20", GOLD = "#d2a03a";
const BODY = [[0, -0.3, -0.32, 0.01], [0.22, -0.18, -0.43, 0.12], [0.8, -0.02, -0.58, 0.31], [1.7, 0.14, -0.71, 0.52], [2.45, 0.26, -0.78, 0.66], [2.95, 0.48, -0.805, 0.74], [3.45, 0.72, -0.815, 0.79], [4.2, 0.84, -0.82, 0.81], [6, 0.85, -0.82, 0.815], [9, 0.85, -0.82, 0.81], [10.2, 0.82, -0.7, 0.76], [11.6, 0.68, -0.42, 0.57], [13, 0.48, -0.06, 0.32], [13.9, 0.34, 0.12, 0.14], [14.1, 0.27, 0.17, 0.06]];
const SCREEN = [[[2.5, 88.5], [2.85, 34], [3.42, 47], [3.42, 88.5]], [[2.92, 32], [3.62, 20], [3.78, 42], [3.47, 46]]], WIN = [4.75, 5.45, 6.15, 6.85, 7.55];

function livery(g, side) {
  g.fillStyle = IVORY; g.fillRect(-8, -2, 16, 4);
  const band = (a, b, col) => { const P = [], Q = []; for (let i = 0; i <= 50; i++) { const q = i / 50, z = Z(0.1 + 14 * q), y = -0.36 + 0.06 * Math.sin(q * 5) + Math.max(0, q - 0.55) ** 1.6 * 2.9; P.push([z, y + a * (0.35 + q)]); Q.push([z, y + b * (0.35 + q)]); } fill(g, col, [...P, ...Q.reverse()]); };
  band(-3, 0, WINE); g.save(); g.beginPath(); g.moveTo(Z(8.6), -1); g.bezierCurveTo(Z(9.6), -0.6, Z(9.8), 0.2, Z(10.9), 1); g.lineTo(8, 1); g.lineTo(8, -1); g.fillStyle = WINE; g.fill(); g.clip(); g.globalAlpha = 0.45; lattice(g, [Z(8.5), -1, 7, 1], 0.4, GOLD, IVORY, 0.05); g.restore();
  band(0.02, 0.055, GOLD); band(0.075, 0.09, WINE);
  words(g, side, "HS-X35", Z(8.9), -0.16, 0.24, WINE, { weight: 800, align: "center" });
  const grey = "rgba(60,45,45,.3)"; for (const d of [0.85, 2.3, 3.9, 8.4, 9.6, 10.9, 12.3]) line(g, grey, 0.01, [[Z(d), -1], [Z(d), 1]]);
  line(g, grey, 0.01, [[Z(0.9), -0.28], [Z(2.3), -0.2]]);
  if (side < 0) { g.strokeStyle = "rgba(40,28,30,.75)"; g.lineWidth = 0.016; g.beginPath(); g.roundRect(Z(3.95), -0.62, 0.6, 1.22, 0.1); g.stroke(); line(g, "#8a8f95", 0.03, [[Z(4.15), -0.05], [Z(4.35), -0.05]]); flower(g, Z(4.25), 0.3, 0.13, GOLD, WINE); } else flower(g, Z(4.25), 0.2, 0.17, GOLD, WINE);
}
function fin(g) { g.fillStyle = WINE; g.fillRect(-2, -3, 16, 8); const q = g.createLinearGradient(0, 0.5, 0, 2.6); q.addColorStop(0, WINE); q.addColorStop(1, DEEP); g.fillStyle = q; g.fillRect(-2, -3, 16, 8); g.globalAlpha = 0.35; lattice(g, [3, 0.4, 7.6, 2.8], 0.4, GOLD, IVORY, 0.05); g.globalAlpha = 1; for (const [x, s, l] of [[0, 1, 1], [0, 1, -1], [0.2, 0.68, 1], [-0.2, 0.68, -1]]) kranok(g, 5.85 + x, 1.15, 0.85 * s, l > 0 ? GOLD : "#efd89a", l * 0.8); flower(g, 5.85, 1.3, 0.16, IVORY, WINE); }
function wing(g, up) { g.fillStyle = up > 0 ? "#e9e5da" : "#d9d5cb"; g.fillRect(0, -4, 8, 9); const ln = (a, b, w = 0.012, c = "rgba(60,50,50,.4)") => line(g, c, w, [a, b]); fill(g, "#cfd3d6", [[0, -4], [8, -4], [8, -0.3], [0.6, -1.16]]); for (let x = 1.1; x < 5.6; x += 0.56) ln([x, -2], [x, 3]); ln([0, 0.55], [6, 0.55]); ln([0, -0.5], [6, 0.05]); if (up > 0) { fill(g, "#dcd7ca", [[1.1, 0.56], [2.7, 0.56], [2.7, 0.86], [1.1, 0.9]]); line(g, "rgba(60,50,50,.6)", 0.014, [[1.1, 0.56], [2.7, 0.56], [2.7, 0.86], [1.1, 0.9]], true); } }

export function learjet35() {
  const H = new Hull(BODY.map(([d, t, b, w]) => ({ z: Z(d), y: (t + b) / 2, w, t: (t - b) / 2, b: (t - b) / 2, e: d > 3.2 && d < 11 ? 2.15 : 2 })));
  const hull = sideSheet({ z0: -7.35, z1: 6.85, y0: -0.9, y1: 0.92, w: 4096, h: 1024 }, livery), finS = sideSheet({ z0: 2.6, z1: 7.3, y0: 0.3, y1: 2.7, w: 1024, h: 1024 }, fin), wingS = planSheet({ x1: 6, z0: -1.8, z1: 1.8 }, wing);
  const k = new Kit({ hull: paint({ map: hull.map }), fin: paint({ map: finS.map }), wing: paint({ map: wingS.map, roughness: 0.42, clearcoat: 0.35 }), ivory: paint({ color: 0xf1ecdf }), wine: paint({ color: 0x5a1530 }), cowl: paint({ color: 0xf1ecdf }), lip: metal({ color: 0xe8eaec, roughness: 0.13 }), inner: plain({ color: 0xa6abb1 }), fan: metal({ color: 0x8d939a, roughness: 0.3, side: 2 }), hub: plain({ map: spiralMap(), roughness: 0.4 }), chrome2: metal({ color: 0x9a8f84, roughness: 0.36 }), frame: metal({ color: 0xd8dadc, roughness: 0.25 }), pane: glass({ color: 0x0f151a, roughness: 0.08 }), seal: plain({ color: 0x26282c }), tyre: C.tyre, strut: C.strut, dark: C.dark, black: C.black, chrome: C.chrome, hot: C.hot, glass: C.glass, red: C.red, green: C.green, lamp: C.white },
    { hull: hull.uv, fin: finS.uv, wing: wingS.uv });
  const m = (q) => k.mesh(q);
  H.skin(m("hull"), { n: 90, seg: 30 }); m("hull").cap(Array.from({ length: 20 }, (_, i) => H.point(H.z1, i * 18)), [0, 0, 1]);
  const W = new Wing([{ p: [0, -0.62, -1.3], c: 2.95, t: 0.12, tw: 1 }, { p: [0.72, -0.6, -1.15], c: 2.72, t: 0.12, tw: 1 }, { p: [5.66, -0.37, -0.12], c: 1.5, t: 0.1, tw: -1 }], { cam: 0.012 });
  for (const mx of [1, -1]) {
    const D = mx > 0 ? "R" : "L";
    for (const q of SCREEN) { const at = q.map(([d, a]) => [Z(d), a]), c = at.reduce((t, v) => [t[0] + v[0] / 4, t[1] + v[1] / 4], [0, 0]); H.patch(m("seal"), at.map((v) => [v[0] + Math.sign(v[0] - c[0]) * 0.022, Math.min(90, v[1] + Math.sign(v[1] - c[1]) * 1.6)]), { out: 0.004, nu: 10, nv: 10, mx }); H.patch(m("glass"), at, { out: 0.009, nu: 10, nv: 10, mx }); }
    for (const d of WIN) { const z = Z(d), e = (y) => H.angle(z, y); H.patch(m("frame"), [[z - 0.2, e(0.03)], [z + 0.2, e(0.03)], [z + 0.2, e(0.55)], [z - 0.2, e(0.55)]], { out: 0.004, nu: 8, nv: 8, round: 0.55, mx }); H.patch(m("pane"), [[z - 0.17, e(0.065)], [z + 0.17, e(0.065)], [z + 0.17, e(0.515)], [z - 0.17, e(0.515)]], { out: 0.008, nu: 8, nv: 8, round: 0.55, mx }); }
    W.build(m("wing"), { mx, per: 4, n: 16, tip: false, cuts: [{ a: 1.02, b: 1.55, f: 0.74, mat: "wing", part: k.part("flap-" + D, { role: "flap", side: mx }) }, { a: 1.57, b: 1.95, f: 0.76, mat: "wing", part: k.part("aileron-" + D, { role: "aileron", side: mx }) }] });
    // tip tank with its little fin
    pod(m("ivory"), [5.72, -0.35, -2.05], [0.29, 0.29, 5.0], { mx, n: 30, seg: 18, nose: 0.32 }); new Wing([{ p: [5.76, -0.4, 1.7], c: 0.95, t: 0.07 }, { p: [5.92, -0.82, 2.25], c: 0.5, t: 0.07 }], { cam: 0, up: [1, 0, 0] }).build(m("wine"), { mx, n: 8 });
    const T = new Hull([{ z: 0, y: 0, w: 0.292, t: 0.292, b: 0.292 }, { z: 0.09, y: 0, w: 0.293, t: 0.293, b: 0.293 }]); for (const [z, mat] of [[-0.95, "wine"], [-0.8, "wine"]]) for (const s of [1, -1]) m(mat).sheet([0, 1].map((i) => Array.from({ length: 19 }, (_, j) => { const p = T.point(i * 0.09, -90 + j * 10); return [5.72 + p[0] * s * 1.004, -0.35 + p[1] * 1.004, z + i * 0.09]; })), { mx, flip: s < 0 });
    lamp(k, mx > 0 ? "green" : "red", [6.01, -0.35, -0.9], 0.045, mx); lamp(k, "lamp", [5.72, -0.35, 2.95], 0.035, mx, "strobe");
    // engine on its stub
    turbofan(k, { c: [1.3, 0.4, 2.15], R: 0.45, L: 1.62, mx, blades: 26, name: "fan-" + D, core: 0.5, plug: 0.3, curve: 0.15, flat: 1 });
    new Wing([{ p: [0.55, 0.33, 2.55], c: 1.6, t: 0.14 }, { p: [1.0, 0.36, 2.6], c: 1.45, t: 0.14 }], { cam: 0 }).build(m("ivory"), { mx, n: 10, tip: false }); m("dark").box([1.3, 0.855, 2.95], [0.05, 0.02, 0.14], { mx });
    // tailplane on top of the fin
    new Wing([{ p: [0, 2.48, 5.75], c: 1.42, t: 0.1 }, { p: [2.24, 2.46, 6.78], c: 0.66, t: 0.09 }], { cam: -0.004 }).build(m("ivory"), { mx, per: 4, n: 12, cuts: [{ a: 0.08, b: 0.97, f: 0.7, mat: "ivory", part: k.part("elevator-" + D, { role: "elevator", side: mx }) }] });
    const g = k.part("gear-" + D, { role: "gear", side: mx, turn: 1.45 }).hinge([1.25 * mx, -0.56, 0.75], [0, 0, 1]); g.mesh("strut").rod([1.25, -0.55, 0.75], [1.25, -1.0, 0.75], 0.055, 0.045, { mx }); g.mesh("strut").rod([1.1, -1.0, 0.75], [1.4, -1.0, 0.75], 0.025, 0.025, { mx }); for (const q of [-1, 1]) wheel(g.mesh("tyre"), g.mesh("strut"), [1.25 + q * 0.13, -1.01, 0.75], 0.215, 0.13, { mx }); g.mesh("ivory").box([1.44, -0.8, 0.75], [0.01, 0.2, 0.2], { mx });
  }
  const F = new Wing([{ p: [0, 0.55, 3.1], c: 3.45, t: 0.035 }, { p: [0, 0.78, 4.05], c: 2.55, t: 0.09 }, { p: [0, 2.5, 5.75], c: 1.35, t: 0.1 }], { cam: 0, up: [1, 0, 0] }); F.build(m("fin"), { per: 4, n: 14, tip: false, cuts: [{ a: 1.05, b: 1.88, f: 0.72, mat: "fin", part: k.part("rudder", { role: "rudder", side: 1 }) }] });
  pod(m("ivory"), [0, 2.47, 5.35], [0.1, 0.1, 2.05], { seg: 12 }); new Wing([{ p: [0, -0.25, 4.3], c: 1.5, t: 0.04 }, { p: [0, -0.62, 5.1], c: 0.75, t: 0.05 }], { cam: 0, up: [1, 0, 0] }).build(m("wine"), { n: 8 });
  const n = k.part("gear-N", { role: "gear", side: 0, turn: 1.6 }).hinge([0, -0.66, -5.05], [1, 0, 0]); n.mesh("strut").rod([0, -0.62, -5.05], [0, -1.02, -5.05], 0.05, 0.04); wheel(n.mesh("tyre"), n.mesh("strut"), [0, -1.02, -5.05], 0.205, 0.13); n.mesh("lamp").ball([0, -0.78, -5.11], [0.055, 0.055, 0.03]);
  lamp(k, "red", [0, 2.6, 6.2], 0.05, 1, "beacon"); lamp(k, "lamp", [0, 2.47, 7.42], 0.035, 1); lamp(k, "red", [0, -0.85, 0], 0.045, 1, "beacon");
  for (const [x, y, z, h] of [[0, 0.83, -2.1, 0.24], [0, 0.84, -0.6, 0.2]]) new Wing([{ p: [x, y, z], c: 0.3, t: 0.1 }, { p: [x, y + h, z + 0.14], c: 0.14, t: 0.1 }], { cam: 0, up: [1, 0, 0] }).build(m("ivory"), { n: 6 });
  for (const mx of [1, -1]) { m("chrome").rod([0.3, -0.2, Z(0.85)], [0.42, -0.2, Z(0.85)], 0.014, 0.012, { mx }); m("chrome").rod([0.42, -0.2, Z(0.86)], [0.42, -0.2, Z(0.68)], 0.011, 0.007, { mx }); }
  return { kit: k, size: { length: 14.83, span: 12.04, cz: 0, mid: 0.5 }, gearY: -1.225, chase: 15, lift: 3.4 };
}
