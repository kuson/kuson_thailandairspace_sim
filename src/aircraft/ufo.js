// aircraft/ufo.js — the "100x" craft: a lotus-rimmed saucer 12 m across, flown by a small elephant.
import { Kit } from "./geom.js";
import { common as C, glass, light, metal, paint, plain } from "./materials.js";
import { lamp } from "./bits.js";

export function ufo() {
  const k = new Kit({ shell: metal({ color: 0xdfe4ea, roughness: 0.16 }), teal: paint({ color: 0x0b6f73, clearcoat: 1, metalness: 0.3, roughness: 0.25 }), gold: metal({ color: 0xe2ac45, roughness: 0.24 }), dark: C.dark, dome: glass({ color: 0xbfe9f2, transparent: true, opacity: 0.22, roughness: 0.02, depthWrite: false }), skin: plain({ color: 0x9aa3ad, roughness: 0.75 }), pink: plain({ color: 0xe0a5a0, roughness: 0.8 }), ivory: plain({ color: 0xfaf6ea, roughness: 0.4 }), cloth: paint({ color: 0xc0262f, clearcoat: 0, roughness: 0.8 }), ray: light(0x6dfff0), amber: light(0xffc14d), pinkl: light(0xff5fa8), red: C.red, green: C.green, lamp: C.white, black: C.black });
  const m = (q) => k.mesh(q);
  // turned body (axis y)
  const ring = (q, prof, seg = 96, o = {}) => { let run = []; const go = () => { if (run.length > 1) q.sheet(run.map(([r, y]) => Array.from({ length: seg + 1 }, (_, j) => { const a = (-j / seg) * 2 * Math.PI; return [Math.cos(a) * r, y, Math.sin(a) * r]; })), { wrap: true, ...o }); run = []; }; for (const p of prof) if (p) run.push(p); else go(); go(); };
  ring(m("shell"), [[1.0, -1.3], [1.9, -1.22], [3.2, -0.86], [4.6, -0.38], [5.6, -0.1], [5.95, 0.02], [6, 0.1]]); ring(m("gold"), [[6, 0.1], [6.06, 0.16], [6.06, 0.24], [6, 0.3]]); ring(m("shell"), [[6, 0.3], [5.7, 0.42], [4.6, 0.62], [3.5, 0.84], [2.7, 1.04]]); ring(m("gold"), [[2.7, 1.04], [2.62, 1.16], [2.46, 1.22], [2.3, 1.2]]); ring(m("dark"), [[2.3, 1.2], [2.2, 0.75], [0, 0.7]]); ring(m("dark"), [[0, -1.36], [0.9, -1.36], [1.0, -1.3]]); ring(m("ray"), [[0, -1.38], [0.82, -1.37]], 48);
  // two rings of lotus petals, each a curved leaf with a raised midrib
  const petal = (q, a, r0, r1, w, lift, y0) => { const P = [], ca = Math.cos(a), sa = Math.sin(a), N = 10; for (let i = 0; i <= N; i++) { const t = i / N, r = r0 + (r1 - r0) * t, ww = w * Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * t)) ** 0.8 * (t > 0.999 ? 0 : 1), y = y0(r) + lift * t * t; P.push(Array.from({ length: 9 }, (_, j) => { const s = j / 4 - 1, b = s * ww / 2; return [ca * r - sa * b, y + 0.07 * (1 - Math.abs(s)) + 0.02, sa * r + ca * b]; })); } q.sheet(P, { flip: true }); q.sheet(P.map((R) => R.map((p) => [p[0], p[1] - 0.03, p[2]]))); };
  const roof = (r) => (r > 4.6 ? 0.62 - (r - 4.6) * 0.19 : 0.84 - (r - 3.5) * 0.2);
  for (let i = 0; i < 16; i++) petal(m("teal"), ((i + 0.5) / 16) * 2 * Math.PI, 2.9, 5.75, 1.45, 0.1, roof);
  for (let i = 0; i < 16; i++) petal(m("gold"), (i / 16) * 2 * Math.PI, 2.72, 4.7, 0.92, 0.24, (r) => roof(r) + 0.05);
  // running lights under the rim
  const s = k.part("lights", { role: "spin", rate: 1.6 }).hinge([0, 0, 0], [0, 1, 0]); for (let i = 0; i < 18; i++) { const a = (i / 18) * 2 * Math.PI; s.mesh(["ray", "amber", "pinkl"][i % 3]).ball([Math.cos(a) * 5.1, -0.22, Math.sin(a) * 5.1], [0.17, 0.09, 0.17], { seg: 12 }); }
  for (let i = 0; i < 3; i++) { const a = (i / 3) * 2 * Math.PI + Math.PI / 2; m("shell").rod([Math.cos(a) * 2.6, -1.0, Math.sin(a) * 2.6], [Math.cos(a) * 3.3, -2.1, Math.sin(a) * 3.3], 0.09, 0.06); m("gold").ball([Math.cos(a) * 3.3, -2.12, Math.sin(a) * 3.3], [0.34, 0.08, 0.34]); }
  m("dome").ball([0, 1.1, 0], [2.3, 2.0, 2.3], { seg: 48, low: 0.02 });
  // the pilot
  const e = m("skin"); e.ball([0, 1.15, 0.15], [0.62, 0.62, 0.55], { seg: 24 }); e.ball([0, 1.98, 0], [0.52, 0.5, 0.48], { seg: 28 }); e.tube([[0, 1.9, -0.42], [0, 1.66, -0.66], [0, 1.4, -0.72], [0, 1.28, -0.9], [0, 1.4, -1.04]], (t) => 0.17 - 0.1 * t, { seg: 14, n: 8 });
  for (const mx of [1, -1]) { e.ball([0.66, 2.02, 0.12], [0.44, 0.5, 0.06], { mx, seg: 24 }); m("pink").ball([0.66, 2.0, 0.07], [0.32, 0.38, 0.05], { mx, seg: 24 }); m("black").ball([0.2, 2.1, -0.42], [0.065, 0.08, 0.05], { mx }); m("lamp").ball([0.18, 2.135, -0.465], [0.02, 0.022, 0.015], { mx, seg: 8 }); m("ivory").rod([0.2, 1.72, -0.38], [0.25, 1.56, -0.66], 0.055, 0.015, { mx }); e.rod([0.5, 1.35, 0], [0.42, 1.15, -0.62], 0.16, 0.13, { mx }); e.ball([0.42, 1.15, -0.64], 0.14, { mx }); }
  ring(m("cloth"), [[0.34, 1.62], [0.48, 1.56], [0.5, 1.48], [0.4, 1.42]], 32); ring(m("gold"), [[0.3, 2.42], [0.33, 2.47], [0.28, 2.52], [0.12, 2.6], [0.05, 2.72], [0, 2.84]], 24);
  m("dark").ball([0, 1.0, -1.25], [0.9, 0.22, 0.24], { e: 4 }); for (let i = -3; i < 4; i++) m(["ray", "amber", "pinkl"][(i + 3) % 3]).ball([i * 0.2, 1.2, -1.2], 0.05, { seg: 8 });
  lamp(k, "green", [6.06, 0.2, 0], 0.13); lamp(k, "red", [-6.06, 0.2, 0], 0.13);
  return { kit: k, size: { length: 12, span: 12, cz: 0, mid: 0.4 }, gearY: -2.2, chase: 15, lift: 4.5 };
}
