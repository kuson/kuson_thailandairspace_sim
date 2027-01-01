// aircraft/geom.js — smooth solids for the aircraft models: lofted fuselages,
// aerofoil wings with separate control surfaces, turned nacelles, patches that
// lie on a fuselage (windows, doors).
//
// Body axes, metres: x right, y up, -z forward (the nose).
import * as THREE from "three";

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a) => { const l = Math.hypot(a[0], a[1], a[2]); return l < 1e-12 ? null : [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, t) => a + (b - a) * t;
export const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

/** Triangles of one material on one part. `uv(p, n, mx)` gives the picture position. */
export class Mesher {
  constructor(uv) { this.p = []; this.n = []; this.t = []; this.i = []; this.uv = uv ?? (() => [0.5, 0.5]); }

  vertex(p, n, mx, uv) {
    this.p.push(p[0] * mx, p[1], p[2]);
    this.n.push(n[0] * mx, n[1], n[2]);
    const t = uv ?? this.uv(p, n, mx);
    this.t.push(t[0], t[1]);
    return this.p.length / 3 - 1;
  }

  /**
   * A curved sheet: P[i][j] are points; the outside is the side from which i
   * runs up and j runs left to right clockwise (flip turns it over). `mx` -1
   * builds the mirror image. Normals come from the neighbouring points, or `N`.
   */
  sheet(P, { flip = false, mx = 1, wrap = false, N = null, uv = null } = {}) {
    const R = P.length, C = P[0].length, id = [];
    for (let i = 0; i < R; i++) {
      id.push([]);
      for (let j = 0; j < C; j++) {
        let n = N?.[i]?.[j];
        if (!n) {
          const jl = wrap ? (j + C - 2) % (C - 1) : Math.max(0, j - 1), jr = wrap ? (j + 1) % (C - 1) : Math.min(C - 1, j + 1);
          const a = sub(P[i][jr], P[i][jl]), b = sub(P[Math.min(R - 1, i + 1)][j], P[Math.max(0, i - 1)][j]);
          n = unit(cross(a, b));
          if (!n) { // a pole: take it from the next ring
            const k = i === 0 ? 1 : i - 1, c = sub(P[k][jr], P[k][jl]), d = sub(P[Math.min(R - 1, k + 1)][j], P[Math.max(0, k - 1)][j]);
            n = unit(cross(c, d)) ?? [0, 1, 0];
          }
          if (flip) n = [-n[0], -n[1], -n[2]];
        }
        id[i].push(this.vertex(P[i][j], n, mx, uv?.(i, j)));
      }
    }
    const rev = flip !== (mx < 0);
    for (let i = 0; i + 1 < R; i++) for (let j = 0; j + 1 < C; j++) {
      const a = id[i][j], b = id[i][j + 1], c = id[i + 1][j + 1], d = id[i + 1][j];
      if (rev) this.i.push(a, c, b, a, d, c); else this.i.push(a, b, c, a, c, d);
    }
    return this;
  }

  /** A flat fan closing a ring of points, facing n. */
  cap(ring, n, mx = 1) {
    const c = [0, 1, 2].map((k) => ring.reduce((s, p) => s + p[k], 0) / ring.length);
    const o = this.vertex(c, n, mx), id = ring.map((p) => this.vertex(p, n, mx));
    for (let j = 0; j < ring.length; j++) {
      const a = ring[j], b = ring[(j + 1) % ring.length], f = cross(sub(a, c), sub(b, c));
      const up = f[0] * n[0] + f[1] * n[1] + f[2] * n[2] > 0;
      if (up !== (mx < 0)) this.i.push(o, id[j], id[(j + 1) % ring.length]); else this.i.push(o, id[(j + 1) % ring.length], id[j]);
    }
    return this;
  }

  /** A turned shape about an axis parallel to z through c. prof: [radius, z]; each entry with `null` between makes a sharp edge. */
  turn(prof, c = [0, 0, 0], { seg = 32, mx = 1, flip = false, sx = 1, sy = 1, from = 0, to = 2 * Math.PI, uv = null } = {}) {
    let run = [];
    const go = () => {
      if (run.length > 1) this.sheet(run.map(([r, z]) => Array.from({ length: seg + 1 }, (_, j) => {
        const a = from + ((to - from) * j) / seg;
        return [c[0] + Math.cos(a) * r * sx, c[1] + Math.sin(a) * r * sy, c[2] + z];
      })), { wrap: to - from > 6.28, mx, flip, uv });
      run = [];
    };
    for (const q of prof) if (q) run.push(q); else go();
    go();
    return this;
  }

  /** A round rod from a to b, radii ra and rb, `flat` squashes it across `wide` (a streamlined strut). */
  rod(a, b, ra, rb = ra, { seg = 10, mx = 1, flat = 1, wide = [0, 0, 1], caps = true } = {}) {
    const d = unit(sub(b, a)), w0 = Math.abs(d[0] * wide[0] + d[1] * wide[1] + d[2] * wide[2]) > 0.95 ? [1, 0, 0] : wide;
    const v = unit(cross(d, w0)), w = cross(v, d);
    const ring = (o, r) => Array.from({ length: seg + 1 }, (_, j) => { const t = (-2 * Math.PI * j) / seg, x = Math.cos(t) * r, y = Math.sin(t) * r * flat; return [0, 1, 2].map((k) => o[k] + w[k] * x + v[k] * y); });
    const A = ring(a, ra), B = ring(b, rb);
    this.sheet([A, B], { wrap: true, mx, flip: true });
    if (caps) { this.cap(A.slice(1), d.map((q) => -q), mx); this.cap(B.slice(1), d, mx); }
    return this;
  }

  /** A bent tube through points, in one smooth piece. */
  tube(pts, r, { seg = 8, mx = 1, n = 6 } = {}) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), P = c.getPoints(n * (pts.length - 1)).map((p) => [p.x, p.y, p.z]), M = P.length - 1, R = (i) => (typeof r === "function" ? r(i / M) : r);
    const dir = (i) => unit(sub(P[Math.min(M, i + 1)], P[Math.max(0, i - 1)])); let w = Math.abs(dir(0)[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const rings = P.map((o, i) => { const d = dir(i), k = w[0] * d[0] + w[1] * d[1] + w[2] * d[2]; w = unit([w[0] - d[0] * k, w[1] - d[1] * k, w[2] - d[2] * k]); const v = cross(d, w); return Array.from({ length: seg + 1 }, (_, j) => { const t = (2 * Math.PI * j) / seg; return [0, 1, 2].map((q) => o[q] + (w[q] * Math.cos(t) + v[q] * Math.sin(t)) * R(i)); }); });
    this.sheet(rings, { wrap: true, mx }); this.cap(rings[0].slice(1), dir(0).map((q) => -q), mx); this.cap(rings[M].slice(1), dir(M), mx);
    return this;
  }

  /** `e` squares it off (2 a ball, 5 a cushion). */
  ball(c, r, { seg = 16, mx = 1, top = Math.PI / 2, low = -Math.PI / 2, e = 2, tilt = 0 } = {}) {
    const R = Array.isArray(r) ? r : [r, r, r], k = Math.max(4, seg >> 1), w = (v) => Math.sign(v) * Math.abs(v) ** (2 / e), ct = Math.cos(tilt), st = Math.sin(tilt);
    this.sheet(Array.from({ length: k + 1 }, (_, i) => { const b = low + ((top - low) * i) / k; return Array.from({ length: seg + 1 }, (_, j) => { const a = (-2 * Math.PI * j) / seg; const x = R[0] * w(Math.cos(b)) * w(Math.cos(a)), y = R[1] * w(Math.sin(b)), z = R[2] * w(Math.cos(b)) * w(Math.sin(a)); return [c[0] + x, c[1] + y * ct - z * st, c[2] + z * ct + y * st]; }); }), { wrap: true, mx });
    return this;
  }

  /** A box with slightly rounded look: centre, half sizes, optional turn (THREE.Euler args). */
  box(c, h, { mx = 1, rot = null } = {}) {
    const q = rot ? new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)) : null, v = new THREE.Vector3();
    const T = (p, o) => { v.set(...p); if (q) v.applyQuaternion(q); return [v.x + o[0], v.y + o[1], v.z + o[2]]; };
    for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
      const b = (a + 1) % 3, d = (a + 2) % 3, n = [0, 0, 0]; n[a] = s;
      const at = (i, j) => { const p = [0, 0, 0]; p[a] = s * h[a]; p[b] = i * h[b]; p[d] = j * h[d]; return T(p, c); };
      const nn = T(n, [0, 0, 0]);
      this.sheet([[at(-1, -1), at(1, -1)], [at(-1, 1), at(1, 1)]], { mx, flip: s < 0, N: [[nn, nn], [nn, nn]] });
    }
    return this;
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.t, 2));
    g.setIndex(this.i);
    return g;
  }
}

/** Monotone cubic interpolation: no overshoot between measured stations. */
function pchip(xs, ys) {
  const n = xs.length, h = [], d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) { h.push(xs[i + 1] - xs[i]); d.push((ys[i + 1] - ys[i]) / h[i]); }
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) if (d[i - 1] * d[i] > 0) { const a = 2 * h[i] + h[i - 1], b = h[i] + 2 * h[i - 1]; m[i] = (a + b) / (a / d[i - 1] + b / d[i]); }
  return (x) => {
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++;
    const t = Math.min(1, Math.max(0, (x - xs[i]) / h[i])), u = 1 - t;
    return ys[i] * (1 + 2 * t) * u * u + m[i] * h[i] * t * u * u + ys[i + 1] * t * t * (3 - 2 * t) - m[i + 1] * h[i] * t * t * u;
  };
}

/**
 * A fuselage from measured stations {z, y, w, t, b, e}: centre height, half
 * width, height above and below the centre, and squareness e (2 is an ellipse).
 * Interpolated over sqrt(z) at the nose, so the nose is round and not a cone.
 */
export class Hull {
  constructor(st) {
    this.z0 = st[0].z; this.z1 = st.at(-1).z; this.st = st;
    const s = st.map((q) => Math.sqrt(q.z - this.z0));
    for (const k of ["y", "w", "t", "b"]) this["_" + k] = pchip(s, st.map((q) => q[k] ?? 0));
    this._e = pchip(s, st.map((q) => q.e ?? 2));
  }

  at(z) { const s = Math.sqrt(Math.max(0, Math.min(this.z1, z) - this.z0)); return { y: this._y(s), w: this._w(s), t: this._t(s), b: this._b(s), e: this._e(s) }; }

  /** a in degrees: 0 the right side, 90 the top, -90 the belly. */
  point(z, a, out = 0) {
    const q = this.at(z), r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r), k = 2 / q.e;
    const p = [q.w * Math.sign(c) * Math.abs(c) ** k, q.y + (s > 0 ? q.t : q.b) * Math.sign(s) * Math.abs(s) ** k, z];
    if (!out) return p;
    const n = this.normal(z, a); return [p[0] + n[0] * out, p[1] + n[1] * out, p[2] + n[2] * out];
  }

  normal(z, a) {
    const L = this.z1 - this.z0, h = L * 1e-4, za = Math.max(this.z0 + 1e-6, z - h), zb = Math.min(this.z1, z + h);
    const u = sub(this.point(z, a + 0.4), this.point(z, a - 0.4)), v = sub(this.point(zb, a), this.point(za, a));
    return unit(cross(u, v)) ?? [0, 0, z < (this.z0 + this.z1) / 2 ? -1 : 1];
  }

  /** The angle at which the side reaches height y. */
  angle(z, y) { const q = this.at(z), d = y - q.y, h = d > 0 ? q.t : q.b, s = Math.min(1, Math.abs(d) / Math.max(h, 1e-6)); return (Math.sign(d) * Math.asin(s ** (q.e / 2)) * 180) / Math.PI; }

  /** Both halves, left and right, meeting at the top and belly. */
  skin(m, { n = 60, seg = 20, from = this.z0, to = this.z1, a0 = -90, a1 = 90, out = 0, extra = [] } = {}) {
    const s0 = Math.sqrt(from - this.z0), s1 = Math.sqrt(to - this.z0), zs = Array.from({ length: n + 1 }, (_, i) => this.z0 + mix(s0, s1, i / n) ** 2).concat(extra).sort((a, b) => a - b);
    const P = [], N = [];
    for (const z of zs) { P.push([]); N.push([]); for (let j = 0; j <= seg; j++) { const a = mix(a0, a1, j / seg); P.at(-1).push(this.point(z, a, out)); N.at(-1).push(this.normal(z, a)); } }
    for (const mx of [1, -1]) m.sheet(P, { mx, N });
    return this;
  }

  /** A piece lying on the skin, given by four corners [z, angle] (bottom front, bottom back, top back, top front). */
  patch(m, q, { out = 0.01, nu = 8, nv = 4, mx = 1, round = 0 } = {}) {
    const P = [], N = [];
    for (let i = 0; i <= nv; i++) { P.push([]); N.push([]); for (let j = 0; j <= nu; j++) {
      let u = j / nu, v = i / nv;
      if (round) { const x = 2 * u - 1, y = 2 * v - 1; u = 0.5 + 0.5 * x * mix(1, Math.sqrt(1 - (y * y) / 2), round); v = 0.5 + 0.5 * y * mix(1, Math.sqrt(1 - (x * x) / 2), round); }
      const lo = [mix(q[0][0], q[1][0], u), mix(q[0][1], q[1][1], u)], hi = [mix(q[3][0], q[2][0], u), mix(q[3][1], q[2][1], u)], z = mix(lo[0], hi[0], v), a = mix(lo[1], hi[1], v);
      P[i].push(this.point(z, a, out)); N[i].push(this.normal(z, a));
    } }
    m.sheet(P, { mx, N, flip: true });
  }

  /**
   * A flat-looking window: straight edges between its four corners, laid on
   * the skin, with the light of a flat pane. `clip` cuts the upper rear corner.
   */
  pane(m, q, { out = 0.01, mx = 1, n = 8, flat = 0.7, clip = 0, grow = 0 } = {}) {
    let K = q.map(([z, a]) => this.point(z, a)); const mid = [0, 1, 2].map((i) => K.reduce((s, p) => s + p[i], 0) / 4);
    if (grow) K = K.map((p) => { const l = Math.hypot(...sub(p, mid)), k = 1 + (grow * 1.35) / l; return [Math.max(0, mid[0] + (p[0] - mid[0]) * k), mid[1] + (p[1] - mid[1]) * k, mid[2] + (p[2] - mid[2]) * k]; });
    const face = unit(cross(sub(K[2], K[0]), sub(K[3], K[1]))), P = [], N = []; let s = 0;
    for (let i = 0; i <= n; i++) { P.push([]); N.push([]); for (let j = 0; j <= n; j++) {
      const v = i / n, u = (j / n) * (1 - clip * Math.max(0, (v - 0.5) / 0.5)), p = mix3(mix3(K[0], K[1], u), mix3(K[3], K[2], u), v), h = this.at(p[2]), y = p[1] - h.y, a = (Math.atan2(y / (y > 0 ? h.t : h.b), p[0] / h.w) * 180) / Math.PI, k = this.normal(p[2], Math.min(90, a));
      if (!s) s = Math.sign(k[0] * face[0] + k[1] * face[1] + k[2] * face[2]) || 1;
      P[i].push(this.point(p[2], Math.min(90, a), out)); N[i].push(unit(mix3(k, face.map((t) => t * s), flat)));
    } }
    m.sheet(P, { mx, N, flip: true });
  }
}

/** Half thickness and mean line of a four-figure style aerofoil at x = 0..1. */
function foil(x, t, cam, at = 0.4) {
  const y = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const c = x < at ? (cam / (at * at)) * (2 * at * x - x * x) : (cam / ((1 - at) ** 2)) * (1 - 2 * at + 2 * at * x - x * x);
  return [y, c];
}

/**
 * A wing, tailplane or fin. Stations along the span, root first:
 * {p:[x,y,z] leading edge, c chord, t thickness/chord, tw twist in degrees}.
 * `cuts` are control surfaces {a, b (station numbers, fractions allowed), f
 * hinge as a fraction of chord, role, mesh(role) => mesher}. `up` is the
 * direction of the upper surface at the root.
 */
export class Wing {
  constructor(st, { cam = 0.015, up = [0, 1, 0] } = {}) {
    this.st = st; this.cam = cam;
    const n = st.length;
    this.T = st.map((_, i) => { const a = st[Math.max(0, i - 1)], b = st[Math.min(n - 1, i + 1)], d = sub(b.p, a.p); d[2] = 0; let v = unit(cross([0, 0, 1], unit(d))); if (v[0] * up[0] + v[1] * up[1] < 0) v = v.map((q) => -q); return v; });
  }
  at(s) {
    const i = Math.min(this.st.length - 2, Math.max(0, Math.floor(s))), t = s - i, a = this.st[i], b = this.st[i + 1];
    return { p: mix3(a.p, b.p, t), c: mix(a.c, b.c, t), t: mix(a.t, b.t, t), tw: mix(a.tw ?? 0, b.tw ?? 0, t), cam: mix(a.cam ?? this.cam, b.cam ?? this.cam, t), T: unit(mix3(this.T[i], this.T[i + 1], t)) };
  }
  /** side 1 upper, -1 lower, 0 the mean line; x along the chord. */
  point(s, x, side) {
    const q = this.at(s), [h, m] = foil(x, q.t, q.cam), y = (m + side * h) * q.c, r = (q.tw * Math.PI) / 180, X = (x - 0.25) * q.c, d = 0.25 * q.c + X * Math.cos(r) + y * Math.sin(r), e = y * Math.cos(r) - X * Math.sin(r);
    return [q.p[0] + q.T[0] * e, q.p[1] + q.T[1] * e, q.p[2] + d];
  }
  build(main, { cuts = [], n = 14, mx = 1, per = 1, tip = true, gap = 0.012, spar = main } = {}) {
    const last = this.st.length - 1, marks = new Set([0, last]);
    for (let i = 0; i <= last * per; i++) marks.add(i / per);
    for (const c of cuts) { marks.add(c.a); marks.add(c.b); }
    const S = [...marks].sort((a, b) => a - b);
    const ring = (s, f) => { const R = []; for (let k = n; k >= 0; k--) R.push(this.point(s, f * (1 - Math.cos((k / n) * Math.PI)) / 2, 1)); for (let k = 1; k <= n; k++) R.push(this.point(s, f * (1 - Math.cos((k / n) * Math.PI)) / 2, -1)); return R; };
    // runs of spans with the same cut
    let i = 0;
    while (i < S.length - 1) {
      const mid = (a) => (S[a] + S[a + 1]) / 2, cut = cuts.find((c) => mid(i) > c.a && mid(i) < c.b); let j = i + 1;
      while (j < S.length - 1 && cuts.find((c) => mid(j) > c.a && mid(j) < c.b) === cut) j++;
      const run = S.slice(i, j + 1), f = cut ? cut.f : 1;
      main.sheet(run.map((s) => ring(s, f)), { mx, flip: this.flip });
      if (cut) {
        spar.sheet(run.map((s) => [this.point(s, f, -1), this.point(s, f, 1)]), { mx, flip: this.flip });
        this._surface(cut, run, mx, gap, n);
      }
      i = j;
    }
    if (tip) { // a rounded tip: a few thinner rings
      const q = this.at(last), R = ring(last, 1), a = this.at(last - 1e-3), d = unit(sub(q.p, a.p)), w = q.t * q.c * 0.55, M = R.map((_, k) => mix3(R[k], R[2 * n - k], 0.5));
      main.sheet([0, 0.35, 0.65, 0.88, 1].map((h) => R.map((p, k) => { const v = mix3(M[k], p, Math.sqrt(1 - h * h)); return [v[0] + d[0] * w * h, v[1] + d[1] * w * h, v[2] + (d[2] > 0 ? d[2] * w * h : 0)]; })), { mx, flip: this.flip });
    }
    return this;
  }
  _surface(cut, run, mx, gap, n) {
    const a = this.point(cut.a, cut.f, 0), b = this.point(cut.b, cut.f, 0), part = cut.part, m = part.mesh(cut.mat);
    const len = Math.hypot(...sub(b, a)), e = gap / len, pts = run.map((s, k) => (k === 0 ? mix(s, run[1], e * 1) : k === run.length - 1 ? mix(s, run[k - 1], e * 1) : s));
    const ring = (s) => {
      const q = this.at(s), R = [], f = cut.f + gap / q.c, up = this.point(s, f, 1), lo = this.point(s, f, -1), c = mix3(up, lo, 0.5), r = Math.hypot(...sub(up, lo)) / 2;
      for (let k = n; k >= 1; k--) R.push(this.point(s, mix(f, 1, k / n), 1));
      for (let k = 0; k <= 6; k++) { const t = (k / 6) * Math.PI, v = mix3(up, lo, (1 - Math.cos(t)) / 2); v[2] = mix(up[2], lo[2], (1 - Math.cos(t)) / 2) - Math.sin(t) * Math.min(r, gap * 2 + r * 0.4); R.push(v); }
      for (let k = 1; k <= n; k++) R.push(this.point(s, mix(f, 1, k / n), -1));
      return R;
    };
    const P = pts.map(ring); m.sheet(P, { mx, flip: this.flip });
    const d = unit(sub(b, a)); m.cap(P[0], d.map((v) => -v), mx); m.cap(P.at(-1), d, mx);
    const A = [a[0] * mx, a[1], a[2]], B = [b[0] * mx, b[1], b[2]], ax = unit(mx > 0 ? sub(B, A) : sub(A, B));
    part.hinge(A, ax);
  }
  get flip() { // which way round the rings run, seen from outside
    if (this._flip === undefined) { const a = this.point(0, 0.3, 1), b = this.point(0, 0.5, 1), c = this.point(Math.min(0.5, this.st.length - 1), 0.3, 1), f = cross(sub(a, b), sub(c, a)); this._flip = f[0] * this.T[0][0] + f[1] * this.T[0][1] + f[2] * this.T[0][2] < 0; }
    return this._flip;
  }
}

/**
 * Collects the parts of one aircraft. A part is fixed, or turns about a hinge:
 * `role` names what moves it (see animateAircraft in index.js).
 */
export class Kit {
  constructor(mats, uvs = {}) { this.mats = mats; this.uvs = uvs; this.parts = new Map(); }
  part(name, info = {}) {
    if (!this.parts.has(name)) {
      const uvs = this.uvs, p = { name, info, m: new Map(), pivot: [0, 0, 0], axis: [1, 0, 0], mesh(mat) { if (!this.m.has(mat)) this.m.set(mat, new Mesher(uvs[mat])); return this.m.get(mat); }, hinge(pivot, axis) { this.pivot = pivot; this.axis = axis; return this; } };
      this.parts.set(name, p);
    }
    return this.parts.get(name);
  }
  mesh(mat) { return this.part("body").mesh(mat); }
  build(name) {
    const g = new THREE.Group(); g.name = name; let tris = 0;
    for (const p of this.parts.values()) {
      const o = new THREE.Group(); o.name = p.name; o.position.set(...p.pivot);
      Object.assign(o.userData, p.info, { axis: new THREE.Vector3(...p.axis), rest: o.position.clone() });
      for (const [mat, m] of p.m) {
        if (!m.i.length) continue;
        const geo = m.geometry(); geo.translate(-p.pivot[0], -p.pivot[1], -p.pivot[2]); geo.userData.shared = true; tris += m.i.length / 3;
        const mesh = new THREE.Mesh(geo, this.mats[mat]); if (!this.mats[mat]) throw new Error(`no material ${mat}`);
        mesh.name = `${p.name}:${mat}`; if (this.mats[mat].transparent) mesh.renderOrder = 2; o.add(mesh);
      }
      g.add(o);
    }
    g.userData.triangles = tris;
    return g;
  }
}
