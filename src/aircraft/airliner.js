// aircraft/airliner.js — the two airliners, from one set of rules and two sets
// of measurements: a Boeing 777-300ER (73.9 m long, 64.8 m span) and a
// single-aisle jet of the A320 kind (37.6 m, 35.8 m with sharklets).
import { Hull, Kit, Wing } from "./geom.js";
import { fill, flower, kranok, lattice, line, planSheet, sideSheet, words } from "./paint.js";
import { common as C, glass, metal, paint, plain } from "./materials.js";
import { lamp, leg, pod, spiralMap, turbofan, wheel } from "./bits.js";

// [metres from the nose, top, bottom, half width]
const B777 = {
  name: "HS-X77", nose: -35, R: 3.1, title: "ประเทศไทย", sub: "THAILAND",
  body: [[0, -0.82, -0.86, 0.02], [0.35, -0.2, -1.38, 0.62], [1.0, 0.32, -1.86, 1.08], [2.0, 0.86, -2.24, 1.56], [3.0, 1.5, -2.5, 1.95], [4.0, 2.06, -2.69, 2.26], [5.4, 2.58, -2.87, 2.62], [7.6, 2.95, -3.02, 2.93], [10.5, 3.1, -3.1, 3.1], [30, 3.1, -3.1, 3.1], [49, 3.1, -3.1, 3.1], [54, 3.1, -2.82, 3.04], [59, 3.06, -1.98, 2.74], [64, 2.9, -0.82, 2.1], [69, 2.58, 0.52, 1.14], [71.2, 2.5, 0.96, 0.5], [72.6, 2.42, 1.16, 0.2], [73.2, 2.38, 1.24, 0.1]],
  screen: [[[2.2, 88.6], [2.62, 45], [3.42, 55], [3.1, 88.6]], [[2.7, 43], [3.7, 28], [4.25, 42.5], [3.5, 53]], [[3.8, 27.2], [4.72, 22], [4.92, 36.5], [4.35, 41]]],
  window: { y: 0.62, w: 0.27, h: 0.39, pitch: 0.533, from: 9.1, to: 61.5 }, doors: [[7.9, 1.07, 1.88], [18.2, 1.07, 1.88], [30.6, 1.07, 1.88], [45.2, 1.07, 1.88], [60.0, 1.07, 1.88]], sill: -0.62,
  wing: { cam: 0.018, st: [{ p: [0, -1.95, -10.6], c: 17.2, t: 0.125, tw: 2 }, { p: [3.0, -1.86, -8.6], c: 14.9, t: 0.13, tw: 2 }, { p: [10.0, -1.15, -3.75], c: 10.1, t: 0.11, tw: 1 }, { p: [16.0, -0.42, 0.4], c: 7.7, t: 0.1, tw: 0.2 }, { p: [22.5, 0.52, 4.9], c: 5.2, t: 0.097, tw: -0.8 }, { p: [28.4, 1.55, 9.0], c: 2.95, t: 0.095, tw: -1.8 }, { p: [30.2, 1.95, 10.75], c: 2.15, t: 0.09, tw: -2 }, { p: [31.5, 2.3, 12.45], c: 1.35, t: 0.085, tw: -2 }, { p: [32.4, 2.6, 14.0], c: 0.6, t: 0.08, tw: -2 }] },
  flaps: [["flap", 1.06, 1.86, 0.79], ["aileron", 1.9, 2.1, 0.8], ["flap", 2.14, 4.0, 0.79], ["aileron", 4.04, 4.92, 0.77]], tracks: [[6.9, 3.9, 0.3], [13.2, 3.9, 0.27], [17.4, 3.5, 0.24], [21.8, 3.0, 0.2]],
  fin: [{ p: [0, 2.6, 19.8], c: 14.6, t: 0.03 }, { p: [0, 3.5, 24.4], c: 9.6, t: 0.075 }, { p: [0, 12.7, 33.3], c: 3.5, t: 0.09 }], finCut: [1.03, 1.96, 0.67],
  tail: [{ p: [0, 1.25, 26.6], c: 8.2, t: 0.1 }, { p: [1.5, 1.45, 27.8], c: 7.2, t: 0.1 }, { p: [10.77, 2.55, 34.7], c: 2.4, t: 0.09 }], tailCut: [1.04, 1.96, 0.7],
  engine: { x: 9.75, y: -3.02, z: -9.1, R: 1.95, L: 5.7, blades: 22 }, fairing: [-12.5, 9.5, 3.28, -1.9, 1.62, 1.55],
  gear: { main: [5.5, 2.6, 0.67, 0.5, 3, 1.46], nose: [-29.1, 0.54, 0.36], ground: -5.85 }, chase: 66, lift: 15,
  blade: 1, emblem: [0.658, 0.47, 0.18], sheet: [-35.2, 38.3, -3.35, 3.35, 8192, 1536], finSheet: [22, 37.2, 2.4, 13.2],
};
const A320 = {
  name: "HS-X32", nose: -16.6, R: 2.0, title: "สวัสดี", sub: "SAWASDEE", narrow: true,
  body: [[0, -0.56, -0.6, 0.02], [0.2, -0.16, -1.0, 0.47], [0.6, 0.14, -1.32, 0.8], [1.2, 0.47, -1.56, 1.12], [1.9, 0.9, -1.7, 1.34], [2.6, 1.36, -1.83, 1.56], [3.5, 1.72, -1.95, 1.77], [5.0, 1.98, -2.05, 1.94], [6.5, 2.07, -2.07, 1.975], [16, 2.07, -2.07, 1.975], [24.5, 2.07, -2.07, 1.975], [27.5, 2.06, -1.8, 1.92], [30.5, 2.0, -1.12, 1.66], [33.5, 1.86, -0.24, 1.16], [36.0, 1.6, 0.56, 0.58], [37.3, 1.36, 0.94, 0.2], [37.57, 1.26, 1.06, 0.08]],
  screen: [[[1.42, 88.3], [1.72, 47], [2.32, 57], [2.1, 88.3]], [[1.78, 45], [2.42, 29], [2.86, 43], [2.38, 55]], [[2.49, 28], [3.1, 23], [3.24, 36.5], [2.94, 41.5]]],
  window: { y: 0.44, w: 0.235, h: 0.34, pitch: 0.533, from: 6.3, to: 30.6 }, doors: [[5.0, 0.81, 1.85], [30.95, 0.81, 1.85]], exits: [[14.6, 0.51, 1.02], [15.5, 0.51, 1.02]], sill: -0.58,
  wing: { cam: 0.018, st: [{ p: [0, -1.25, -5.0], c: 7.5, t: 0.14, tw: 2 }, { p: [1.95, -1.15, -3.98], c: 6.3, t: 0.14, tw: 2 }, { p: [6.3, -0.72, -1.72], c: 3.95, t: 0.115, tw: 1 }, { p: [11.5, -0.18, 1.0], c: 2.75, t: 0.108, tw: 0 }, { p: [16.2, 0.36, 3.45], c: 1.66, t: 0.105, tw: -1 }, { p: [16.9, 0.47, 3.9], c: 1.5, t: 0.1, tw: -1 }, { p: [17.4, 0.72, 4.3], c: 1.36, t: 0.095 }, { p: [17.66, 1.14, 4.68], c: 1.2, t: 0.09 }, { p: [17.8, 1.7, 5.1], c: 0.98, t: 0.085 }, { p: [17.9, 2.66, 5.75], c: 0.5, t: 0.08 }] },
  flaps: [["flap", 1.06, 1.98, 0.77], ["flap", 2.02, 3.35, 0.77], ["aileron", 3.4, 3.94, 0.75]], tracks: [[6.3, 2.3, 0.17], [9.4, 2.1, 0.15], [12.7, 1.9, 0.13]],
  fin: [{ p: [0, 1.75, 10.6], c: 8.0, t: 0.03 }, { p: [0, 2.35, 13.2], c: 5.6, t: 0.085 }, { p: [0, 7.75, 17.6], c: 1.95, t: 0.095 }], finCut: [1.03, 1.96, 0.69],
  tail: [{ p: [0, 0.95, 15.3], c: 4.1, t: 0.1 }, { p: [0.9, 1.04, 15.85], c: 3.65, t: 0.1 }, { p: [6.22, 1.6, 18.9], c: 1.3, t: 0.09 }], tailCut: [1.04, 1.96, 0.7],
  engine: { x: 5.75, y: -1.93, z: -5.5, R: 1.16, L: 3.25, blades: 24 }, fairing: [-6.3, 5.2, 2.05, -1.2, 1.1, 1.14],
  gear: { main: [3.795, 1.9, 0.57, 0.39, 1, 0], nose: [-11.4, 0.38, 0.22], ground: -3.72 }, chase: 35, lift: 8,
  emblem: [0.633, 0.446, 0.17], pair: 0.4635, clip: 0.55, sheet: [-16.8, 21.2, -2.25, 2.25, 6144, 1536], finSheet: [11.5, 19.8, 1.6, 8.1],
};

const WHITE = "#f6f5f1", GOLD = "#d8a63c";
const LOOK = {
  777: { main: "#1b2f7a", deep: "#101c4e", line: "#c0262f", gold: GOLD, cowl: 0x1b2f7a },
  320: { main: "#00796d", deep: "#014a45", line: "#f2a900", gold: "#ffd25a", cowl: 0x00796d },
};
const doorBox = (g, z, w, y, h, r) => { g.beginPath(); g.roundRect(z - w / 2, y, w, h, r); };

function skin(S, K) {
  return (g, side) => {
    const [z0, z1, y0, y1] = S.sheet, r = S.R, Z = (d) => S.nose + d, len = S.body.at(-1)[0];
    g.fillStyle = WHITE; g.fillRect(z0, y0, z1 - z0, y1 - y0);
    // grey belly, a ribbon that runs under the windows and climbs into the tail
    fill(g, "#c9ced4", [[z0, y0], [z1, y0], [z1, -r * 0.55], [z0, -r * 0.55]]);
    const wave = (off, t0, t1, col) => { const up = [], lo = [], N = 60; for (let i = 0; i <= N; i++) { const q = i / N, z = Z(len * (0.02 + 0.98 * q)), lift = r * (-0.36 + (S.narrow ? 9.6 : 8.3) * Math.max(0, q - (S.narrow ? 0.705 : 0.68)) ** 1.7 - 0.16 * Math.sin(q * 5.2)), t = t0 + (t1 - t0) * q ** 2; up.push([z, lift + off * r * (0.35 + 0.65 * q) + t * r]); lo.push([z, lift + off * r * (0.35 + 0.65 * q) - t * r]); } fill(g, col, [...up, ...lo.reverse()]); };
    const tail = [[Z(len * 0.66), -r * 1.1], [Z(len * 0.74), -r * 0.6], [Z(len * 0.795), r * 0.1], [Z(len * 0.82), r * 1.1], [z1, r * 1.1], [z1, -r * 1.1]];
    g.save(); g.beginPath(); g.moveTo(Z(len * 0.63), -r * 1.1); g.bezierCurveTo(Z(len * 0.74), -r * 0.9, Z(len * 0.74), r * 0.2, Z(len * 0.8), r * 1.1); g.lineTo(z1, r * 1.1); g.lineTo(z1, -r * 1.1); g.closePath(); g.fillStyle = K.main; g.fill(); g.clip(); g.globalAlpha = 0.5; lattice(g, [Z(len * 0.62), -r, z1, r], r * 0.5, K.gold, K.line, 0.045); g.restore(); void tail;
    wave(-0.02, 0.05, 0.2, K.main); wave(0.11, 0.018, 0.05, K.gold); wave(-0.15, 0.02, 0.085, K.line);
    // titles
    const t = S.narrow ? 0.96 : 1.14, tz = Z(len * (S.narrow ? 0.205 : 0.152)), ty = S.window.y + S.window.h * 0.5 + (S.narrow ? 0.27 : 0.38), w = S.narrow ? 3.8 : 6.4;
    words(g, side, S.title, side > 0 ? tz + w : tz, ty, t, K.main, { weight: 700 }); words(g, side, S.sub, side > 0 ? tz : tz + w + 0.5, ty + 0.03, t * 0.58, S.narrow ? "#b97a00" : K.line, { weight: 600, track: 12, align: "left" }); // the second word sits behind the first on both sides
    words(g, side, S.name, Z(len * 0.615), -r * 0.53, r * 0.2, K.main, { weight: 800, align: "center" });
    flower(g, tz - t * 0.62, ty + t * 0.36, t * 0.5, K.gold, K.line);
    // skin joints and doors
    const grey = S.narrow ? "rgba(50,58,70,.28)" : "rgba(50,58,70,.25)", lw = 0.022; for (let d = 4.2; d < len - 1; d += S.narrow ? 2.67 : 4.2) line(g, grey, lw, [[Z(d), y0], [Z(d), y1]]);
    for (const y of [-0.62, -0.25, 0.72]) line(g, grey, lw, [[Z(3), y * r], [Z(len * 0.8), y * r]]);
    g.strokeStyle = "rgba(35,42,55,.75)"; g.lineWidth = 0.035;
    for (const [d, w1, h] of S.doors) { doorBox(g, Z(d), w1, S.sill, h, 0.14); g.stroke(); line(g, "#8d949c", 0.05, [[Z(d) - w1 * 0.25, S.sill + h * 0.45], [Z(d) + w1 * 0.25, S.sill + h * 0.45]]); line(g, "#9aa1a9", 0.06, [[Z(d) - w1 / 2, S.sill - 0.05], [Z(d) + w1 / 2, S.sill - 0.05]]); }
    for (const [d, w1, h] of S.exits ?? []) { doorBox(g, Z(d), w1, S.window.y - 0.74, h, 0.1); g.stroke(); }
    if (side > 0) for (const [a, b] of S.narrow ? [[9.5, 1.82], [25.5, 1.82]] : [[13, 2.7], [50, 1.8]]) { doorBox(g, Z(a), b, -r * 0.93, r * 0.5, 0.1); g.stroke(); }
    // small service marks, static ports, a pale radome joint
    line(g, "rgba(60,66,78,.5)", 0.03, [[Z(S.narrow ? 1.05 : 1.7), y0], [Z(S.narrow ? 1.05 : 1.7), y1]]);
    g.fillStyle = "rgba(60,66,78,.6)"; for (const d of [5.9, 6.3, 24.2, 26.4]) g.fillRect(Z(d), -r * 0.42, 0.16, 0.1);
  };
}
function finPaint(S, K) {
  return (g) => {
    const [z0, z1, y0, y1] = S.finSheet, h = y1 - y0; g.fillStyle = K.main; g.fillRect(z0 - 12, y0 - 2, z1 - z0 + 20, h + 4);
    const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, K.main); gr.addColorStop(1, K.deep); g.fillStyle = gr; g.fillRect(z0 - 12, y0 - 2, z1 - z0 + 20, h + 4);
    g.globalAlpha = 0.42; lattice(g, [z0 - 4, y0, z1, y1], h * 0.15, K.gold, K.line, 0.045); g.globalAlpha = 1;
    // a great lotus flame in a ring
    const [ex, ey, er] = S.emblem, cx = z0 + (z1 - z0) * ex, cy = y0 + h * ey, R = h * er; g.fillStyle = K.deep; g.beginPath(); g.arc(cx, cy, R * 1.12, 0, 7); g.fill(); g.strokeStyle = K.gold; g.lineWidth = R * 0.09; g.beginPath(); g.arc(cx, cy, R * 1.02, 0, 7); g.stroke();
    for (const [x, s, l] of [[-0.02, 1.25, 1], [-0.02, 1.25, -1], [0.3, 0.85, 1], [-0.3, 0.85, -1]]) kranok(g, cx + x * R, cy - R * 0.66, R * s, l > 0 ? K.gold : "#f6e2a4", l * 0.8);
    flower(g, cx, cy - R * 0.36, R * 0.3, WHITE, K.line);
    line(g, K.line, h * 0.018, [[z0 - 5, y0 + h * 0.075], [z1 + 2, y0 + h * 0.13]]); line(g, K.gold, h * 0.01, [[z0 - 5, y0 + h * 0.105], [z1 + 2, y0 + h * 0.16]]);
    // the rudder's hinge, along its edge
    { const q = S.finCut[2], e = (u) => { const i = Math.min(S.fin.length - 2, Math.floor(u)), f = u - i, A = S.fin[i], B = S.fin[i + 1]; return [A.p[2] + A.c * q + (B.p[2] + B.c * q - A.p[2] - A.c * q) * f, A.p[1] + (B.p[1] - A.p[1]) * f]; }; line(g, "rgba(4,8,20,.85)", h * 0.011, [e(S.finCut[0]), e(S.finCut[1])]); }
    for (let i = 1; i < 7; i++) line(g, "rgba(0,0,0,.16)", 0.02, [[z0, y0 + (h * i) / 7], [z1, y0 + (h * i) / 7]]);
  };
}
function wingPaint(S, K) {
  return (g, up) => {
    const st = S.wing.st, x1 = st.at(-1).p[0]; g.fillStyle = up > 0 ? "#aeb4bb" : "#b9bfc5"; g.fillRect(0, -20, x1 + 2, 50);
    const at = (x, f) => { let i = 0; while (i < st.length - 2 && x > st[i + 1].p[0]) i++; const a = st[i], b = st[i + 1], t = (x - a.p[0]) / (b.p[0] - a.p[0]); return [x, a.p[2] + (b.p[2] - a.p[2]) * t + f * (a.c + (b.c - a.c) * t)]; };
    const X = []; for (let x = 0; x <= x1; x += x1 / 60) X.push(x); const band = (f0, f1, col) => fill(g, col, [...X.map((x) => at(x, f0)), ...X.map((x) => at(x, f1)).reverse()]);
    if (up > 0) band(0.15, 0.68, "#c3c8cd"); band(-0.02, 0.075, "#dfe3e6");
    const ln = (f, a, b, w = 0.03, col = "rgba(45,52,62,.55)") => line(g, col, w, X.filter((x) => x >= a && x <= b).map((x) => at(x, f)));
    ln(0.078, 2, x1); ln(0.15, 2, x1, 0.02); ln(0.66, 2, x1, 0.02); const sp = S.R * 0.62; for (let x = sp; x < x1; x += sp) line(g, "rgba(45,52,62,.22)", 0.02, [at(x, 0.0), at(x, 0.78)]);
    if (up > 0) { // spoilers
      const n = S.narrow ? 5 : 7, a = S.R * 1.35, b = x1 * 0.7; for (let i = 0; i < n; i++) { const p = a + ((b - a) * i) / n, q = a + ((b - a) * (i + 0.94)) / n; fill(g, "#babfc5", [at(p, 0.665), at(q, 0.665), at(q, 0.775), at(p, 0.775)]); line(g, "rgba(40,46,56,.34)", 0.028, [at(p, 0.665), at(q, 0.665), at(q, 0.775), at(p, 0.775)], true); }
      ln(0.17, S.R, x1 * 0.52, 0.06, "#4a5058"); ln(0.64, S.R, x1 * 0.52, 0.06, "#4a5058");
    } else { g.fillStyle = "rgba(60,66,76,.35)"; for (let x = S.R * 2; x < x1 * 0.85; x += S.R * 0.62) { const [a, b] = at(x, 0.38); g.beginPath(); g.ellipse(a, b, 0.24, 0.14, 0, 0, 7); g.fill(); } }
    if (S.narrow) fill(g, K.main, [[17.45, -20], [20, -20], [20, 30], [17.45, 30]]); else { fill(g, K.main, [[30.2, -20], [34, -20], [34, 30], [30.2, 30]]); fill(g, K.gold, [[29.95, -20], [30.2, -20], [30.2, 30], [29.95, 30]]); }
  };
}

function build(S, K, id) {
  const Z = (d) => S.nose + d, H = new Hull(S.body.map(([d, t, b, w]) => { const y = (t + b) / 2 * 0.35 + (d > 50 * (S.R / 3.1) ? (t + b) / 2 * 0.65 : 0) + (d < 8 ? ((t + b) / 2) * 0.65 : 0); return { z: Z(d), y, w, t: t - y, b: y - b }; }));
  const [z0, z1, y0, y1, w, h] = S.sheet, hull = sideSheet({ z0, z1, y0, y1, w, h }, skin(S, K)), F = S.finSheet, fin = sideSheet({ z0: F[0], z1: F[1], y0: F[2], y1: F[3], w: 1024, h: 2048 }, finPaint(S, K));
  const st = S.wing.st, x1 = st.at(-1).p[0], wingS = planSheet({ x1: x1 + 0.1, z0: st[0].p[2] - 0.5, z1: Math.max(...st.map((q) => q.p[2] + q.c)) + 0.5, w: 2048, h: 2048 }, wingPaint(S, K));
  const k = new Kit({
    hull: paint({ map: hull.map }), fin: paint({ map: fin.map }), wing: paint({ map: wingS.map, clearcoat: 0.2, roughness: 0.48 }), white: paint({ color: 0xf1f0ec }), grey: paint({ color: 0xbfc4ca, clearcoat: 0.25, roughness: 0.45 }), tailgrey: paint({ color: 0xc6cbd0, clearcoat: 0.25, roughness: 0.45 }),
    cowl: paint({ color: K.cowl }), lip: metal({ color: 0xe4e7ea, roughness: 0.16 }), inner: plain({ color: 0xa6abb1, roughness: 0.6 }), fan: metal({ color: 0x59616b, roughness: 0.34, metalness: 0.75, side: 2 }), hub: plain({ map: spiralMap(), roughness: 0.4 }), chrome2: metal({ color: 0x8b8279, roughness: 0.4 }), frame: plain({ color: 0xd9dbdc, roughness: 0.5 }), pane: glass({ color: 0x10171d, roughness: 0.1 }), seal: plain({ color: 0x2b3036 }),
    duct: C.duct, tyre: C.tyre, strut: C.strut, dark: C.dark, black: C.black, chrome: C.chrome, hot: C.hot, glass: C.glass, red: C.red, green: C.green, lamp: C.white,
  }, { hull: hull.uv, fin: fin.uv, wing: wingS.uv });
  const m = (q) => k.mesh(q), s = S.R / 3.1;
  H.skin(m("hull"), { n: 110, seg: 32 }); if (S.blade) { // a squared-off blade, its exhaust on the left side
    m("grey").cap(Array.from({ length: 24 }, (_, i) => H.point(H.z1, i * 15)), [0, 0, 1]); const z = Z(71.9), y = 1.9, e = (q) => H.angle(z, q); H.patch(m("chrome2"), [[z - 0.42, e(y - 0.3)], [z + 0.42, e(y - 0.3)], [z + 0.42, e(y + 0.3)], [z - 0.42, e(y + 0.3)]], { out: 0.02, round: 1, nu: 12, nv: 10, mx: -1 }); H.patch(m("black"), [[z - 0.33, e(y - 0.22)], [z + 0.33, e(y - 0.22)], [z + 0.33, e(y + 0.22)], [z - 0.33, e(y + 0.22)]], { out: 0.03, round: 1, nu: 12, nv: 10, mx: -1 });
  } else m("hot").turn([[0, 0.02], [0.17 * s, 0.02]].reverse(), [0, (S.body.at(-1)[1] + S.body.at(-1)[2]) / 2, H.z1], { seg: 16 });
  // flight deck glass in its dark surround, cabin windows
  for (const mx of [1, -1]) {
    S.screen.forEach((q, i) => { const at = q.map(([d, a]) => [Z(d), a]), clip = i === 2 ? S.clip ?? 0 : 0; H.pane(m("seal"), at, { out: 0.008, mx, clip, grow: 0.075 * s ** 0.6 }); H.pane(m("glass"), at, { out: 0.022, mx, clip }); });
    const q = S.window; for (const d of [...Array.from({ length: Math.ceil((q.to - q.from) / q.pitch) }, (_, i) => q.from + i * q.pitch), ...(S.exits ?? []).map((e) => e[0])]) {
      if (S.doors.some(([e, a]) => Math.abs(e - d) < a / 2 + 0.34) || S.exits?.some(([e]) => d !== e && Math.abs(e - d) < 0.5)) continue; const z = Z(d), a0 = H.angle(z, q.y - q.h / 2), a1 = H.angle(z, q.y + q.h / 2), e0 = H.angle(z, q.y - q.h / 2 - 0.045), e1 = H.angle(z, q.y + q.h / 2 + 0.045);
      H.patch(m("frame"), [[z - q.w / 2 - 0.045, e0], [z + q.w / 2 + 0.045, e0], [z + q.w / 2 + 0.045, e1], [z - q.w / 2 - 0.045, e1]], { out: 0.008, nu: 4, nv: 4, round: 0.65, mx }); H.patch(m("pane"), [[z - q.w / 2, a0], [z + q.w / 2, a0], [z + q.w / 2, a1], [z - q.w / 2, a1]], { out: 0.014, nu: 4, nv: 4, round: 0.65, mx });
    }
    for (const [d, , hh] of S.doors) { const z = Z(d), y = S.sill + hh * 0.72; H.patch(m("pane"), [[z - 0.1, H.angle(z, y - 0.13)], [z + 0.1, H.angle(z, y - 0.13)], [z + 0.1, H.angle(z, y + 0.13)], [z - 0.1, H.angle(z, y + 0.13)]], { out: 0.014, nu: 4, nv: 4, round: 0.7, mx }); }
  }
  // belly fairing over the wing box
  const [f0, f1, fw, fy, fb, ft] = S.fairing, L = f1 - f0, B = new Hull([{ z: f0, y: fy, w: fw * 0.3, t: 0.1, b: 0.3 }, { z: f0 + L * 0.1, y: fy, w: fw * 0.78, t: ft * 0.6, b: fb * 0.82, e: 2.6 }, { z: f0 + L * 0.28, y: fy, w: fw, t: ft, b: fb, e: 3 }, { z: f0 + L * 0.7, y: fy, w: fw, t: ft, b: fb, e: 3 }, { z: f0 + L * 0.9, y: fy, w: fw * 0.8, t: ft * 0.6, b: fb * 0.84, e: 2.6 }, { z: f1, y: fy, w: fw * 0.3, t: 0.1, b: 0.4 }]); B.skin(m("grey"), { n: 40, seg: 20 });
  // wings, engines, tail, gear
  const W = new Wing(st, { cam: S.wing.cam }), G = S.gear, E = S.engine;
  for (const mx of [1, -1]) {
    const D = mx > 0 ? "R" : "L";
    W.build(m("wing"), { mx, per: 2, n: 18, gap: 0.075 * s, spar: m("seal"), cuts: S.flaps.map(([role, a, b, f], i) => ({ a, b, f, mat: "wing", part: k.part(`${role}-${i}-${D}`, { role, side: mx, big: 1 }) })) });
    new Wing(S.tail, { cam: -0.004 }).build(m("tailgrey"), { mx, per: 2, n: 12, gap: 0.075 * s, spar: m("seal"), cuts: [{ a: S.tailCut[0], b: S.tailCut[1], f: S.tailCut[2], mat: "tailgrey", part: k.part("elevator-" + D, { role: "elevator", side: mx }) }] });
    for (const [x, len, r] of S.tracks) { const i = st.findIndex((q) => q.p[0] > x) - 1, u = i + (x - st[i].p[0]) / (st[i + 1].p[0] - st[i].p[0]), p = W.point(u, 0.62, -1); pod(m("grey"), [x, p[1] - r * 0.6, p[2]], [r * 0.82, r * 1.22, len], { mx, nose: 0.32, e: 2.5, end: 0.52 }); }
    turbofan(k, { c: [E.x, E.y, E.z], R: E.R, L: E.L, mx, blades: E.blades, name: "fan-" + D, joints: true });
    const ui = st.findIndex((q) => q.p[0] > E.x) - 1, uu = ui + (E.x - st[ui].p[0]) / (st[ui + 1].p[0] - st[ui].p[0]), le = W.point(uu, 0.02, -1), top = E.y + E.R * 0.9;
    new Wing([{ p: [E.x, top - 0.5 * s, E.z + E.L * 0.3], c: le[2] - E.z + E.L * 0.45, t: 0.075 }, { p: [E.x, top + 0.14 * s, E.z + E.L * 0.4], c: le[2] - E.z + E.L * 0.5, t: 0.07 }, { p: [E.x, le[1] + 0.25 * s, le[2] - E.L * 0.14], c: E.L * 0.95, t: 0.085 }], { cam: 0, up: [1, 0, 0] }).build(m("grey"), { mx, per: 3, n: 12 });
    for (const q of [1, -1]) m("cowl").box([E.x + q * E.R * 0.78, E.y + E.R * 0.66, E.z + E.L * 0.36], [0.012, E.R * 0.1, E.L * 0.1], { mx, rot: [0, 0, -q * 0.85] });
    // main gear, folding inward
    const [gx, gz, r, tw, axles, pitch] = G.main, g = k.part("gear-" + D, { role: "gear", side: mx, turn: 1.45 }).hinge([gx * mx, -1.6 * s, gz], [0, 0, 1]), gm = (q) => g.mesh(q), ay = G.ground + r;
    // every strut ends inside the wing: `under` is the height of the lower skin
    const under = (x, z) => { const i = Math.max(0, st.findIndex((q) => q.p[0] > x) - 1), u = i + (x - st[i].p[0]) / (st[i + 1].p[0] - st[i].p[0]), q = W.at(u); return W.point(u, Math.min(0.93, Math.max(0.05, (z - q.p[2]) / q.c)), -1)[1] + 0.07 * s; };
    const head = [gx, under(gx, gz), gz], pair = S.pair ?? tw * 1.4, in_ = gx - 1.5 * s, aft = gz + 1.25 * s;
    leg(gm("white"), gm("chrome"), head, [gx, ay, gz], 0.19 * s, { mx }); gm("white").rod([gx, ay + (head[1] - ay) * 0.52, gz], [in_, under(in_, gz), gz], 0.085 * s, 0.085 * s, { mx }); gm("white").rod([gx, ay + (head[1] - ay) * 0.5, gz + 0.08], [gx, under(gx, aft), aft], 0.07 * s, 0.07 * s, { mx });
    { // the open wheel bay in the wing's underside, and a collar where each strut goes in
      const well = k.part("well-" + D, { role: "well" }), N = 8; well.mesh("dark").sheet(Array.from({ length: N + 1 }, (_, i) => Array.from({ length: N + 1 }, (_, j) => { const x = gx - 2.3 * s + (2.75 * s * i) / N, z = gz - 0.95 * s + (2.5 * s * j) / N; return [x, under(x, z) - 0.07 * s - 0.025, z]; })), { mx });
      for (const [x, z, r0] of [[gx, gz, 0.3], [in_, gz, 0.17], [gx, aft, 0.15]]) well.mesh("grey").ball([x, under(x, z) - 0.07 * s, z], [r0 * s, 0.11 * s, r0 * s], { mx, seg: 18 });
    }
    if (axles > 1) { gm("white").ball([gx, ay, gz], [0.17, 0.2, pitch + 0.16], { mx, e: 5, seg: 20 }); gm("white").ball([gx, ay + 0.16, gz], [0.24, 0.2, 0.34], { mx, e: 3.5 }); gm("strut").rod([gx, ay + 1.25, gz - 0.15], [gx, ay + 0.16, gz - pitch * 0.8], 0.06, 0.06, { mx }); }
    for (let i = 0; i < axles; i++) { const z = gz + (i - (axles - 1) / 2) * pitch; gm("strut").rod([gx - pair, ay, z], [gx + pair, ay, z], 0.09 * s, 0.09 * s, { mx }); gm("white").rod([gx - pair * 0.55, ay, z], [gx + pair * 0.55, ay, z], 0.15 * s, 0.15 * s, { mx, seg: 14 }); for (const q of [-1, 1]) wheel(gm("tyre"), gm("strut"), [gx + q * pair, ay, z], r, tw, { mx }); }
    gm("white").box([gx + 0.35 * s, (-1.3 * s + ay) / 2 + 0.5 * s, gz], [0.035, 1.05 * s, 0.62 * s], { mx, rot: [0, 0, 0.06] });
    const ng = k.part("gear-N", { role: "gear", side: 0, turn: 1.6 }).hinge([0, -2.0 * s, G.nose[0]], [1, 0, 0]); ng.mesh("white").box([0.5 * s, -3.15 * s, G.nose[0] - 0.7 * s], [0.03, 0.42 * s, 0.9 * s], { mx, rot: [0, 0, 0.12] }); wheel(ng.mesh("tyre"), ng.mesh("strut"), [G.nose[2] * 0.95, G.ground + G.nose[1], G.nose[0]], G.nose[1], G.nose[2], { mx });
    if (mx > 0) { leg(ng.mesh("white"), ng.mesh("chrome"), [0, -2.0 * s, G.nose[0]], [0, G.ground + G.nose[1], G.nose[0]], 0.13 * s); ng.mesh("strut").rod([0, G.ground + G.nose[1] + 1.3 * s, G.nose[0]], [0, -2.4 * s, G.nose[0] - 1.7 * s], 0.07 * s, 0.07 * s); ng.mesh("strut").rod([-G.nose[2], G.ground + G.nose[1], G.nose[0]], [G.nose[2], G.ground + G.nose[1], G.nose[0]], 0.06 * s, 0.06 * s); for (const q of [-1, 1]) ng.mesh("lamp").ball([q * 0.22 * s, G.ground + G.nose[1] + 1.55 * s, G.nose[0] - 0.14 * s], [0.13 * s, 0.13 * s, 0.05]); }
    const tip = st[S.narrow ? 4 : 5]; lamp(k, mx > 0 ? "green" : "red", [tip.p[0], tip.p[1] + 0.03, tip.p[2] + 0.06], 0.14 * s, mx); lamp(k, "lamp", [tip.p[0], tip.p[1], tip.p[2] + tip.c + 0.05], 0.1 * s, mx, "strobe");
  }
  new Wing(S.fin, { cam: 0, up: [1, 0, 0] }).build(m("fin"), { per: 4, n: 14, gap: 0.09 * s, spar: m("seal"), cuts: [{ a: S.finCut[0], b: S.finCut[1], f: S.finCut[2], mat: "fin", part: k.part("rudder", { role: "rudder", side: 1 }) }] });
  lamp(k, "red", [0, S.R + 0.05, 0], 0.16 * s, 1, "beacon"); lamp(k, "red", [0, fy - fb - 0.03, 0], 0.16 * s, 1, "beacon"); lamp(k, "lamp", [0, (S.body.at(-1)[1] + S.body.at(-1)[2]) / 2 + 0.2 * s, H.z1], 0.09 * s, 1);
  // aerials, probes, satellite dome
  for (const [d, hh] of [[14, 0.42], [34, 0.42]]) new Wing([{ p: [0, S.R - 0.05, Z(d * s ** 0.6)], c: 0.6 * s ** 0.5, t: 0.1 }, { p: [0, S.R + hh * s ** 0.5, Z(d * s ** 0.6) + 0.25], c: 0.3 * s ** 0.5, t: 0.1 }], { cam: 0, up: [1, 0, 0] }).build(m("white"), { n: 6 });
  new Hull([{ z: 0, y: 0, w: 0.05, t: 0.02, b: 0.3 }, { z: 0.9 * s, y: 0, w: 0.5 * s, t: 0.26 * s, b: 0.3 }, { z: 2.2 * s, y: 0, w: 0.52 * s, t: 0.3 * s, b: 0.3 }, { z: 4.2 * s, y: 0, w: 0.06, t: 0.02, b: 0.3 }].map((q) => ({ ...q, z: q.z + Z(S.body.at(-1)[0] * 0.56), y: S.R - 0.04 }))).skin(m("white"), { n: 20, seg: 12 });
  for (const mx of [1, -1]) for (const a of [-4, 4]) { const p = H.point(Z(2.9 * s ** 0.8), a - 4), n = H.normal(Z(2.9 * s ** 0.8), a - 4); m("chrome").rod(p, [p[0] + n[0] * 0.14, p[1] + n[1] * 0.14, p[2] + n[2] * 0.14], 0.02, 0.02, { mx }); m("chrome").rod([p[0] + n[0] * 0.14, p[1] + n[1] * 0.14, p[2] + n[2] * 0.14], [p[0] + n[0] * 0.14, p[1] + n[1] * 0.14, p[2] - 0.28], 0.018, 0.01, { mx }); }
  return { kit: k, size: { length: S.body.at(-1)[0], span: 2 * x1, cz: (H.z0 + H.z1) / 2, mid: S.R * 0.5, id }, gearY: G.ground, chase: S.chase, lift: S.lift };
}
export const b777 = () => build(B777, LOOK[777], "b777");
export const narrowbody = () => build(A320, LOOK[320], "narrowbody");
