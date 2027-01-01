// aircraft/cessna172.js — Cessna 172S: 8.28 m long, 11.0 m span, 2.72 m high.
import { Hull, Kit, Wing } from "./geom.js";
import { fill, flower, kranok, line, planSheet, sideSheet, words } from "./paint.js";
import { common as C, glass, paint, plain, metal } from "./materials.js";
import { lamp, propeller } from "./bits.js";

const HULL = new Hull([
  { z: -2.27, y: -0.04, w: 0.3, t: 0.2, b: 0.24, e: 3 }, { z: -2.22, y: -0.05, w: 0.39, t: 0.24, b: 0.31, e: 3 }, { z: -2.05, y: -0.07, w: 0.44, t: 0.29, b: 0.38, e: 3 }, { z: -1.6, y: -0.09, w: 0.49, t: 0.34, b: 0.43, e: 3.1 },
  { z: -1.14, y: -0.1, w: 0.53, t: 0.39, b: 0.47, e: 3.2 }, { z: -0.9, y: -0.09, w: 0.55, t: 0.53, b: 0.5, e: 3.2 }, { z: -0.48, y: -0.06, w: 0.565, t: 0.79, b: 0.55, e: 3.4 }, { z: 0.2, y: -0.05, w: 0.57, t: 0.84, b: 0.56, e: 3.6 }, { z: 0.95, y: -0.04, w: 0.53, t: 0.82, b: 0.53, e: 3.4 },
  { z: 1.35, y: 0.0, w: 0.47, t: 0.66, b: 0.5, e: 3 }, { z: 1.85, y: 0.06, w: 0.38, t: 0.39, b: 0.43, e: 2.7 }, { z: 2.6, y: 0.11, w: 0.29, t: 0.27, b: 0.34, e: 2.5 }, { z: 4.0, y: 0.17, w: 0.17, t: 0.2, b: 0.21, e: 2.4 }, { z: 5.1, y: 0.22, w: 0.07, t: 0.14, b: 0.13, e: 2.2 }, { z: 5.42, y: 0.23, w: 0.03, t: 0.09, b: 0.08, e: 2 },
]);
// openings in the skin, [z, y]; the glass lies just inside
const GLASS = {
  screen: [[-1.06, 0.31], [-0.47, 0.37], [-0.36, 0.9], [-0.72, 0.9]],
  door: [[-0.36, 0.2], [0.3, 0.2], [0.3, 0.62], [-0.3, 0.64]],
  side: [[0.4, 0.2], [1.0, 0.24], [0.86, 0.6], [0.4, 0.62]],
  rear: [[1.1, 0.3], [1.5, 0.34], [1.62, 0.7], [1.02, 0.7]],
};
const round = (g, pts, r) => { g.beginPath(); const n = pts.length; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (!i) g.moveTo(...m); const c = pts[(i + 2) % n]; g.arcTo(...b, ...c, r); } g.closePath(); };

const WHITE = "#f4f3ee", RED = "#b3202c", NAVY = "#1d2c5e", GOLD = "#d9a441";
function livery(g, side) {
  g.fillStyle = WHITE; g.fillRect(-3, -1, 9, 2.2);
  const sweep = (a, b, col) => fill(g, col, [[-2.4, -0.1 + a * 0.5], [-1.1, -0.06 + a], [0.6, 0.0 + a], [2.2, 0.16 + a], [3.6, 0.32 + a * 0.9], [5.6, 0.62 + a], [5.6, 0.62 + b], [3.6, 0.32 + b * 0.9], [2.2, 0.16 + b], [0.6, 0.0 + b], [-1.1, -0.06 + b], [-2.4, -0.1 + b * 0.5]]);
  fill(g, NAVY, [[-2.4, -0.8], [-2.4, -0.27], [-1.1, -0.33], [0.6, -0.36], [2.2, -0.2], [3.6, 0.04], [5.6, 0.32], [5.6, -0.8]]);
  sweep(-0.2, 0.02, RED); sweep(0.05, 0.085, GOLD); sweep(-0.27, -0.235, GOLD);
  for (let z = -1.0; z < 2.3; z += 0.3) flower(g, z, 0.02 + (z > 0.6 ? (z - 0.6) * 0.1 : z * 0.035) - 0.095, 0.085, GOLD, RED);
  words(g, side, "HS-X72", 2.95, 0.105, 0.19, WHITE, { weight: 800, align: "center", slope: 0.115 });
  // panel lines, doors, rivets
  const grey = "rgba(40,45,55,.38)";
  for (const z of [-2.02, -1.16, 1.28, 1.95, 2.7, 3.45, 4.2, 4.85]) line(g, grey, 0.008, [[z, -1], [z, 1]]);
  line(g, grey, 0.008, [[-2.02, 0.12], [-1.16, 0.16]]);
  round(g, [[-0.47, -0.42], [0.37, -0.42], [0.37, 0.69], [-0.38, 0.69]], 0.09); g.strokeStyle = "rgba(25,30,40,.6)"; g.lineWidth = 0.012; g.stroke();
  g.fillStyle = "rgba(40,45,55,.25)"; for (const z of [1.3, 1.97, 2.72, 3.47, 4.22]) for (let y = -0.6; y < 0.8; y += 0.05) g.fillRect(z, y, 0.008, 0.01);
  fill(g, "#9aa0a6", [[0.2, -0.02], [0.32, -0.02], [0.32, 0.01], [0.2, 0.01]]);
  // openings, with a thin dark seal
  for (const k of Object.keys(GLASS)) { round(g, GLASS[k], k === "screen" ? 0.07 : 0.08); g.strokeStyle = "#23272d"; g.lineWidth = 0.035; g.stroke(); g.save(); g.globalCompositeOperation = "destination-out"; g.fill(); g.restore(); }
}
function fin(g, side) {
  g.fillStyle = WHITE; g.fillRect(3, -1, 4, 4); fill(g, NAVY, [[3.6, 0], [6.4, 0], [6.4, 1.0], [4.9, 0.72]]);
  fill(g, RED, [[4.1, 0.34], [6.4, 0.86], [6.4, 1.12], [4.6, 0.68]]); fill(g, GOLD, [[4.5, 0.68], [6.4, 1.12], [6.4, 1.16], [4.55, 0.72]]);
  kranok(g, 5.38, 0.98, 0.5, GOLD, 1); flower(g, 5.3, 0.62, 0.1, GOLD, RED);
  for (const y of [0.55, 0.85, 1.15]) line(g, "rgba(40,45,55,.25)", 0.007, [[4, y], [7, y + 0.1]]);
}
function wing(g, up) {
  g.fillStyle = WHITE; g.fillRect(0, -2, 7, 5);
  if (up > 0) { fill(g, RED, [[4.3, -2], [4.75, -2], [4.55, 3], [4.1, 3]]); fill(g, NAVY, [[4.9, -2], [6, -2], [6, 3], [4.7, 3]]); fill(g, GOLD, [[4.8, -2], [4.84, -2], [4.64, 3], [4.6, 3]]); g.fillStyle = "rgba(40,44,50,.75)"; g.fillRect(0.55, -0.35, 0.28, 0.9); }
  const grey = "rgba(40,45,55,.3)"; for (let x = 0.62; x < 5.4; x += 0.46) line(g, grey, 0.007, [[x, -2], [x, 3]]); for (const z of [-0.1, 0.42]) line(g, grey, 0.007, [[0, z], [6, z]]);
  g.fillStyle = "rgba(40,45,55,.22)"; for (let x = 0.62; x < 5.4; x += 0.46) for (let z = -0.5; z < 1.2; z += 0.05) g.fillRect(x + 0.015, z, 0.01, 0.01);
}

export function cessna172() {
  const hull = sideSheet({ z0: -2.3, z1: 5.5, y0: -0.75, y1: 0.95, w: 4096, h: 1536 }, livery), finS = sideSheet({ z0: 3.4, z1: 6.3, y0: 0.1, y1: 1.7, w: 1024, h: 1024 }, fin), wingS = planSheet({ x1: 5.6, z0: -0.75, z1: 1.25, w: 2048, h: 1024 }, wing);
  const k = new Kit({
    hull: paint({ map: hull.map, alphaTest: 0.5 }), lining: plain({ color: 0x5b5751, side: 1 }), fin: paint({ map: finS.map }), wing: paint({ map: wingS.map }), white: paint({ color: 0xf1efe8 }), navy: paint({ color: 0x1d2c5e }),
    cabin: glass({ color: 0xa9c4cc, transparent: true, opacity: 0.26, roughness: 0.04, side: 2, depthWrite: false }), seat: plain({ color: 0x7a5a3c, roughness: 0.8 }), panel: plain({ color: 0x24272c }), skin: plain({ color: 0xa9745a }), shirt: paint({ color: 0xf3f4f6, clearcoat: 0, roughness: 0.9 }), hair: plain({ color: 0x15110f }),
    spinner: metal({ color: 0xe6e8ea, roughness: 0.12 }), blade: plain({ color: 0x2a2d31, roughness: 0.45 }), disc: C.disc ?? null, tyre: C.tyre, strut: C.strut, dark: C.dark, black: C.black, chrome: C.chrome, glass: C.glass, red: C.red, green: C.green, lamp: C.white, screenOn: plain({ color: 0x0a1a2a, emissive: 0x2f6f9f, emissiveIntensity: 0.7 }),
  }, { hull: hull.uv, fin: finS.uv, wing: wingS.uv });
  const m = (q) => k.mesh(q);
  HULL.skin(m("hull"), { n: 90, seg: 30 }); HULL.skin(m("lining"), { n: 40, seg: 20, from: -1.15, to: 1.9, out: -0.022 });
  for (const mx of [1, -1]) HULL.patch(m("cabin"), [[-1.08, 24], [1.66, 24], [1.66, 90], [-1.08, 90]], { out: -0.008, nu: 44, nv: 14, mx });
  m("hull").cap(Array.from({ length: 24 }, (_, i) => HULL.point(5.42, i * 15)), [0, 0, 1]);
  // windscreen post, sealing strips
  m("white").rod([0, 0.305, -1.07], [0, 0.745, -0.5], 0.014, 0.014, { seg: 6 });
  // front of the cowling: two inlets, the spinner, the landing light
  const fr = Array.from({ length: 41 }, (_, i) => HULL.point(-2.27, (i * 360) / 40 - 90)); m("white").cap(fr.slice(1), [0, 0, -1]);
  for (const s of [1, -1]) { m("black").turn([[0, -2.276], [1, -2.276]], [0.19 * s, 0.0, 0], { sx: 0.1, sy: 0.075, seg: 24 }); m("white").turn([[1.0, -2.272], [1.07, -2.29], [1.16, -2.272]], [0.19 * s, 0.0, 0], { sx: 0.1, sy: 0.075, seg: 24 }); }
  m("glass").turn([[0, -2.288], [0.055, -2.284], [0.065, -2.27]], [0, -0.2, 0], { seg: 20 }); m("chrome").turn([[0.065, -2.28], [0.075, -2.285], [0.08, -2.27]], [0, -0.2, 0], { seg: 20 });
  m("black").box([0, -0.5, -1.35], [0.16, 0.03, 0.2]); m("dark").tube([[0.2, -0.46, -1.5], [0.2, -0.6, -1.42], [0.2, -0.64, -1.3]], 0.028);
  propeller(k, { z: -2.42, y: 0, d: 1.93, blades: 2, spinner: 0.16, len: 0.34, spin: 46, chord: 0.15 });
  // wing: constant chord to 2.6 m, then tapering; 1.44 deg dihedral
  const W = new Wing([{ p: [0, 0.79, -0.47], c: 1.63, t: 0.12, tw: 1.5 }, { p: [0.55, 0.805, -0.47], c: 1.63, t: 0.12, tw: 1.5 }, { p: [2.62, 0.86, -0.47], c: 1.63, t: 0.12, tw: 1.2 }, { p: [5.3, 0.93, -0.35], c: 1.14, t: 0.11, tw: -1.5 }, { p: [5.44, 0.935, -0.3], c: 1.03, t: 0.1, tw: -1.7 }], { cam: 0.022 });
  for (const mx of [1, -1]) {
    const L = mx > 0 ? "R" : "L";
    W.build(m("wing"), { mx, per: 2, n: 16, cuts: [{ a: 1, b: 2, f: 0.72, mat: "wing", part: k.part("flap-" + L, { role: "flap", side: mx }) }, { a: 2.02, b: 2.97, f: 0.76, mat: "wing", part: k.part("aileron-" + L, { role: "aileron", side: mx }) }] });
    // strut and its cuffs
    m("white").rod([0.53, -0.42, -0.02], [2.45, 0.82, 0.02], 0.075, 0.07, { mx, flat: 0.34, seg: 14 }); m("white").ball([0.54, -0.42, -0.02], [0.07, 0.06, 0.13], { mx }); m("white").ball([2.43, 0.81, 0.02], [0.12, 0.05, 0.12], { mx });
    // tailplane
    new Wing([{ p: [0, 0.25, 4.3], c: 1.14, t: 0.09 }, { p: [1.72, 0.25, 4.52], c: 0.79, t: 0.08 }], { cam: -0.002 }).build(m("white"), { mx, per: 4, n: 10, cuts: [{ a: 0.08, b: 0.97, f: 0.6, mat: "white", part: k.part("elevator-" + L, { role: "elevator", side: mx }) }] });
    // main gear: spring leg, wheel and its spat
    m("white").rod([0.38, -0.5, 0.42], [1.24, -1.0, 0.5], 0.055, 0.04, { mx, flat: 0.45, seg: 12 }); wheel(k, [1.27, -1.04, 0.5], 0.215, 0.085, mx);
    spat(k, [1.27, -1.0, 0.56], mx); m("dark").rod([0.55, -0.56, 0.32], [0.66, -0.62, 0.34], 0.02, 0.02, { mx });
    lamp(k, mx > 0 ? "green" : "red", [5.52, 0.945, -0.06], 0.035, mx); lamp(k, "lamp", [5.5, 0.94, 0.3], 0.025, mx, "strobe");
    seatRow(k, -0.12, mx); seatRow(k, 0.78, mx);
  }
  person(k, [-0.25, 0, -0.1]);
  // dashboard, coaming, glowing displays
  m("panel").ball([0, 0.1, -0.93], [0.47, 0.17, 0.05], { e: 6 }); m("dark").ball([0, 0.255, -0.96], [0.42, 0.03, 0.1], { e: 4, tilt: 0.25 }); for (const x of [-0.25, 0.05]) m("screenOn").box([x, 0.16, -0.876], [0.12, 0.085, 0.004]);
  // nose gear
  m("strut").rod([0, -0.45, -1.62], [0, -0.98, -1.72], 0.035, 0.03); wheel(k, [0, -1.06, -1.74], 0.19, 0.075, 1); spat(k, [0, -1.02, -1.69], 1, 0.9);
  // fin with its long fillet, rudder, beacon
  const F = new Wing([{ p: [0, 0.3, 3.55], c: 2.02, t: 0.035 }, { p: [0, 0.44, 4.22], c: 1.4, t: 0.075 }, { p: [0, 1.46, 5.02], c: 0.79, t: 0.085 }], { cam: 0, up: [1, 0, 0] });
  F.build(k.mesh("fin"), { per: 4, n: 10, cuts: [{ a: 0.6, b: 1.94, f: 0.62, mat: "fin", part: k.part("rudder", { role: "rudder", side: 1 }) }] });
  lamp(k, "red", [0, 1.52, 5.5], 0.04, 1, "beacon"); lamp(k, "lamp", [0, 0.24, 5.5], 0.025, 1);
  // aerials, fuel vent, steps
  m("white").rod([0, 0.82, 0.55], [0, 1.1, 0.72], 0.012, 0.006); m("white").rod([0.28, 0.85, 0.3], [0.28, 1.12, 0.45], 0.012, 0.006); m("dark").rod([0, 0.45, 2.1], [0, 0.62, 2.2], 0.02, 0.01, { flat: 0.3 });
  return { kit: k, size: { length: 8.28, span: 11 }, gearY: -1.25, chase: 11, lift: 2.6, cg: 0 };
}

function wheel(k, c, r, w, mx) {
  const a = [], t = k.mesh("tyre"); for (let i = 0; i <= 10; i++) { const q = -Math.PI / 2 + (Math.PI * i) / 10; a.push([r - w * 0.5 + w * 0.5 * Math.cos(q), w * Math.sin(q)]); }
  const turn = (m, prof) => { const P = prof.map(([R, x]) => Array.from({ length: 25 }, (_, j) => { const q = (j / 24) * 2 * Math.PI; return [c[0] + x, c[1] + Math.cos(q) * R, c[2] + Math.sin(q) * R]; })); m.sheet(P, { wrap: true, mx }); };
  turn(t, [[r * 0.52, -w * 0.7], ...a, [r * 0.52, w * 0.7]]); for (const s of [1, -1]) turn(k.mesh("strut"), s > 0 ? [[r * 0.54, w * 0.6], [r * 0.2, w * 0.5], [0, w * 0.55]] : [[0, -w * 0.55], [r * 0.2, -w * 0.5], [r * 0.54, -w * 0.6]]);
}
function spat(k, c, mx, s = 1) {
  const H = new Hull([{ z: -0.34, y: 0, w: 0.01, t: 0.01, b: 0.01 }, { z: -0.26, y: 0.01, w: 0.085, t: 0.12, b: 0.1, e: 2.3 }, { z: -0.08, y: 0.03, w: 0.12, t: 0.18, b: 0.15, e: 2.6 }, { z: 0.16, y: 0.03, w: 0.1, t: 0.15, b: 0.12, e: 2.4 }, { z: 0.55, y: 0.04, w: 0.012, t: 0.02, b: 0.02 }]);
  const m = k.mesh("white"), g = k.mesh("navy");
  for (const [q, a0, a1] of [[m, -8, 90], [g, -90, -8]]) for (const h of [1, -1]) { const P = []; for (let i = 0; i <= 20; i++) { const z = H.z0 + (H.z1 - H.z0) * (i / 20) ** 1.5; P.push(Array.from({ length: 9 }, (_, j) => { const p = H.point(z, a0 + ((a1 - a0) * j) / 8); return [c[0] + p[0] * h * s, c[1] + p[1] * s, c[2] + p[2] * s]; })); } q.sheet(P, { mx, flip: h < 0 }); }
}
function seatRow(k, z, mx) { const s = k.mesh("seat"); s.ball([0.25, -0.2, z], [0.21, 0.08, 0.24], { mx, e: 4 }); s.ball([0.25, 0.1, z + 0.25], [0.2, 0.32, 0.065], { mx, e: 4, tilt: 0.16 }); s.ball([0.25, 0.47, z + 0.31], [0.11, 0.08, 0.045], { mx, e: 3.5 }); }
function person(k, [x, , z]) {
  const s = k.mesh("shirt"), h = k.mesh("skin"); s.ball([x, 0.1, z + 0.05], [0.19, 0.3, 0.12]); s.rod([x - 0.17, 0.26, z + 0.02], [x - 0.15, 0.06, z - 0.3], 0.05, 0.04); s.rod([x + 0.17, 0.26, z + 0.02], [x + 0.13, 0.06, z - 0.3], 0.05, 0.04); h.ball([x, 0.5, z + 0.02], [0.085, 0.115, 0.1]); h.rod([x, 0.34, z + 0.03], [x, 0.44, z + 0.03], 0.05); k.mesh("hair").ball([x, 0.535, z + 0.035], [0.094, 0.1, 0.105], { low: 0.05 });
  k.mesh("dark").tube([[x - 0.1, 0.5, z + 0.02], [x - 0.07, 0.62, z + 0.02], [x + 0.07, 0.62, z + 0.02], [x + 0.1, 0.5, z + 0.02]], 0.012); for (const q of [-1, 1]) k.mesh("dark").ball([x + 0.1 * q, 0.5, z + 0.02], [0.025, 0.045, 0.04]);
}
