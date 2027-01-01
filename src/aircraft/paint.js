// aircraft/paint.js — liveries, drawn in the browser in real metres.
// The liveries, names and registrations are invented ("HS-X.." is not a
// possible Thai registration); the patterns are Thai (prajam yam flowers,
// lotus-bud lattice, kranok flames). No airline's marks are used.
import * as THREE from "three";

export const FONT = '"Anuphan","Sarabun","Noto Sans Thai","Leelawadee UI","Thonburi",system-ui,sans-serif';

/** A picture for both sides of a body: z runs along, y up. Returns {map, uv}. */
export function sideSheet({ z0, z1, y0, y1, w = 2048, h = 512, srgb = true }, draw) {
  const uv = (p, n, mx) => [(p[2] - z0) / (z1 - z0), 1 - ((mx > 0 ? 0 : 0.5) + 0.5 * Math.min(0.998, Math.max(0.002, (y1 - p[1]) / (y1 - y0))))];
  if (typeof document === "undefined") return { map: null, uv };
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), sx = w / (z1 - z0), sy = h / 2 / (y1 - y0);
  for (const side of [1, -1]) {
    const top = side > 0 ? 0 : h / 2;
    g.save(); g.beginPath(); g.rect(0, top, w, h / 2); g.clip();
    g.setTransform(sx, 0, 0, -sy, -z0 * sx, top + y1 * sy);
    draw(g, side); g.restore();
  }
  return { map: texture(c, srgb), uv };
}

/** A picture for wings: x along the span (both wings share it), z along the chord, upper side above the lower. */
export function planSheet({ x1, z0, z1, w = 2048, h = 1024 }, draw) {
  const uv = (p, n) => [Math.min(0.999, Math.abs(p[0]) / x1), 1 - ((n[1] >= 0 ? 0 : 0.5) + 0.5 * Math.min(0.998, Math.max(0.002, (p[2] - z0) / (z1 - z0))))];
  if (typeof document === "undefined") return { map: null, uv };
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d"), sx = w / x1, sz = h / 2 / (z1 - z0);
  for (const up of [1, -1]) { const top = up > 0 ? 0 : h / 2; g.save(); g.beginPath(); g.rect(0, top, w, h / 2); g.clip(); g.setTransform(sx, 0, 0, sz, 0, top - z0 * sz); draw(g, up); g.restore(); }
  return { map: texture(c), uv };
}

export function texture(c, srgb = true) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.userData.shared = true; return t;
}

export function fill(g, col, pts) { g.fillStyle = col; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); g.closePath(); g.fill(); }
export function line(g, col, w, pts, close = false) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p))); if (close) g.closePath(); g.stroke(); }

/** Words that read the right way on both sides. */
export function words(g, side, str, z, y, h, col, { align = "left", weight = 600, font = FONT, track = 0, skew = 0, slope = 0 } = {}) {
  g.save(); g.translate(z, y); g.transform(1, slope, 0, 1, 0, 0); g.transform(side > 0 ? -1 : 1, 0, skew, -1, 0, 0); g.scale(h / 100, h / 100);
  g.font = `${weight} 100px ${font}`; g.fillStyle = col; g.textBaseline = "alphabetic"; g.textAlign = align; if ("letterSpacing" in g) g.letterSpacing = `${track}px`;
  g.fillText(str, 0, 0); g.restore();
}

/** Four-petal prajam yam flower. */
export function flower(g, x, y, r, col, core = null) {
  g.save(); g.translate(x, y); g.fillStyle = col;
  for (let k = 0; k < 4; k++) {
    g.rotate(Math.PI / 2); g.beginPath(); g.moveTo(0, r * 0.12);
    g.bezierCurveTo(r * 0.42, r * 0.3, r * 0.34, r * 0.72, 0, r); g.bezierCurveTo(-r * 0.34, r * 0.72, -r * 0.42, r * 0.3, 0, r * 0.12); g.fill();
    g.save(); g.rotate(Math.PI / 4); g.beginPath(); g.moveTo(0, r * 0.2); g.quadraticCurveTo(r * 0.12, r * 0.42, 0, r * 0.62); g.quadraticCurveTo(-r * 0.12, r * 0.42, 0, r * 0.2); g.fill(); g.restore();
  }
  if (core) { g.fillStyle = core; g.beginPath(); g.arc(0, 0, r * 0.16, 0, 7); g.fill(); }
  g.restore();
}

/** A lattice of lotus buds (phum khao bin) over a clip already set. */
export function lattice(g, [x0, y0, x1, y1], s, col, col2, lw = 0.05) {
  let odd = 0;
  for (let y = y0; y < y1 + s; y += s * 0.75) { odd ^= 1; for (let x = x0 + (odd ? s / 2 : 0); x < x1 + s; x += s) {
    g.strokeStyle = col; g.lineWidth = lw * s; g.beginPath(); g.moveTo(x, y + s * 0.72);
    g.bezierCurveTo(x + s * 0.14, y + s * 0.4, x + s * 0.5, y + s * 0.28, x + s * 0.44, y); g.bezierCurveTo(x + s * 0.4, y - s * 0.3, x + s * 0.14, y - s * 0.42, x, y - s * 0.5);
    g.bezierCurveTo(x - s * 0.14, y - s * 0.42, x - s * 0.4, y - s * 0.3, x - s * 0.44, y); g.bezierCurveTo(x - s * 0.5, y + s * 0.28, x - s * 0.14, y + s * 0.4, x, y + s * 0.72); g.stroke();
    flower(g, x, y, s * 0.24, col, col2);
  } }
}

/** One kranok flame, its foot at 0,0, growing up and leaning to +x. */
export function kranok(g, x, y, h, col, lean = 1) {
  g.save(); g.translate(x, y); g.scale(h * lean, h); g.fillStyle = col;
  g.beginPath(); g.moveTo(-0.1, 0); g.bezierCurveTo(-0.34, 0.26, -0.2, 0.52, 0.02, 0.62); g.bezierCurveTo(0.16, 0.7, 0.28, 0.84, 0.46, 1); g.bezierCurveTo(0.44, 0.78, 0.38, 0.62, 0.26, 0.52); g.bezierCurveTo(0.4, 0.56, 0.48, 0.6, 0.58, 0.7); g.bezierCurveTo(0.56, 0.46, 0.42, 0.34, 0.24, 0.3);
  g.bezierCurveTo(0.34, 0.24, 0.42, 0.24, 0.54, 0.28); g.bezierCurveTo(0.44, 0.08, 0.2, 0, -0.1, 0); g.fill(); g.restore();
}
