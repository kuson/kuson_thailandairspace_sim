// profile.js — the airspace seen from the side: what lies along the nose, by
// distance and height. Flying is mostly a question of "what is ahead, and do I
// pass over or under it?", which a wall in the 3D view answers badly and a
// cross-section answers at a glance. Terrain, volumes, the drone limit and the
// path at the present climb rate share one drawing.
import { elevationAt } from "./terrain.js";
import { worldToGeo, M_TO_FT } from "./coords.js";

const RANGES = [3000, 10000, 20000, 40000, 80000, 160000], TOPS = [300, 750, 1500, 3000, 6000, 10000, 16000, 24000];
const PRESET_RANGE = { "1x": 3000, cessna172: 20000, learjet: 80000, b777: 80000, "100x": 160000 };

/** Stretches [from, to] of the ray (x, z) + t (dx, dz), 0 ≤ t ≤ len, inside a closed ring of {x, z}. */
export function insideAlong(ring, x, z, dx, dz, len) {
  const t = []; let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j], b = ring[i], ex = b.x - a.x, ez = b.z - a.z;
    // side of the ray's line each end lies on; half-open, so a shared corner counts once
    const sa = dx * (a.z - z) - dz * (a.x - x), sb = dx * (b.z - z) - dz * (b.x - x);
    if ((sa > 0) === (sb > 0)) continue;
    const k = sa / (sa - sb), at = (a.x + ex * k - x) * dx + (a.z + ez * k - z) * dz;
    if (at < 0) inside = !inside; else if (at <= len) t.push(at);
  }
  t.sort((p, q) => p - q); const out = []; if (inside) t.unshift(0); if (t.length % 2) t.push(len);
  for (let i = 0; i < t.length; i += 2) if (t[i + 1] - t[i] > 1) out.push([t[i], t[i + 1]]);
  return out;
}

const ft = (m) => `${(Math.round((m * M_TO_FT) / 100) * 100).toLocaleString("en-US")} ft`;
const km = (m) => (m < 9950 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m / 1000)} km`);

/** Everything the drawing needs; no canvas here, so it can be tested. */
export function slice(layer, pos, yaw, range) {
  const dx = -Math.sin(yaw), dz = -Math.cos(yaw), bands = [];
  for (const c of layer.compiled) {
    if (!layer._isActive(c)) continue; const b = c.aabb, x1 = pos.x + dx * range, z1 = pos.z + dz * range;
    if (Math.max(pos.x, x1) < b.minX || Math.min(pos.x, x1) > b.maxX || Math.max(pos.z, z1) < b.minZ || Math.min(pos.z, z1) > b.maxZ) continue;
    for (const [from, to] of insideAlong(c.ring, pos.x, pos.z, dx, dz, range)) bands.push({ c, from, to });
  }
  const ground = []; for (let i = 0; i <= 120; i++) { const t = (range * i) / 120, g = worldToGeo(pos.x + dx * t, pos.z + dz * t); ground.push(Math.max(0, elevationAt(g.lat, g.lon))); }
  return { bands, ground };
}
/** The next volume the aircraft enters if it holds its path, and when. */
export function nextAhead(bands, y, climb) {
  let best = null;
  for (const b of bands) {
    // along the band the path runs from y0 to y1: where does it first lie between floor and ceiling?
    const y0 = y + climb * b.from, y1 = y + climb * b.to, lo = b.c.lower, hi = b.c.upper; if (b.from <= 0 && y >= lo && y <= hi) continue;
    let at = null; if (y0 >= lo && y0 <= hi) at = b.from; else if (climb) { const edge = y0 < lo ? lo : hi, t = (edge - y) / climb; if (t > b.from && t < b.to && Math.min(y0, y1) <= edge && Math.max(y0, y1) >= edge) at = t; }
    if (at !== null && (!best || at < best.at)) best = { c: b.c, at };
  }
  return best;
}

export function installProfile({ canvas, title, next, rangeBtn, drone, layer }) {
  let pick = null, wait = 0, top = 1500; const g = canvas.getContext("2d");
  rangeBtn.addEventListener("click", () => { const i = RANGES.indexOf(pick ?? PRESET_RANGE[drone.speedPresetId] ?? 20000); pick = RANGES[(i + 1) % RANGES.length]; wait = 0; });
  let lastY = null, climbMs = 0, preset = drone.speedPresetId;
  return { update(dt) {
    if (lastY !== null && dt > 0) { const v = (drone.position.y - lastY) / dt; climbMs += ((Math.abs(v) < 400 ? v : 0) - climbMs) * Math.min(1, dt * 2); } lastY = drone.position.y;
    if ((wait -= dt) > 0) return; wait = 0.2; if (!canvas.offsetParent) return;
    if (preset !== drone.speedPresetId) { preset = drone.speedPresetId; pick = null; }
    const range = pick ?? PRESET_RANGE[preset] ?? 20000, y = drone.position.y, s = slice(layer, drone.position, drone.bodyYaw, range), speed = Math.max(drone.currentSpeed, 1), climb = drone.currentSpeed > 3 ? Math.max(-1, Math.min(1, climbMs / speed)) : 0;
    const need = Math.max(y * 1.35, Math.max(...s.ground) * 1.25, range > 15000 ? 2600 : 250); top = TOPS.find((t) => t >= need) ?? TOPS.at(-1);
    const dpr = Math.min(2, devicePixelRatio || 1), W = canvas.clientWidth, H = canvas.clientHeight; if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const L = 58, B = 20, X = (t) => L + (t / range) * (W - L - 8), Y = (m) => 8 + (1 - m / top) * (H - B - 8), font = (px, w = 500) => { g.font = `${w} ${px}px Anuphan, system-ui, sans-serif`; };
    const sky = g.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, "#0c3f57"); sky.addColorStop(1, "#2f8296"); g.fillStyle = sky; g.fillRect(L, 8, W - L - 8, H - B - 8);
    g.save(); g.beginPath(); g.rect(L, 8, W - L - 8, H - B - 8); g.clip();
    const order = [...s.bands].sort((a, b) => (b.to - b.from) * (b.c.upper - b.c.lower) - (a.to - a.from) * (a.c.upper - a.c.lower));
    for (const { c, from, to } of order) { const x0 = X(from), x1 = X(to), y0 = Y(Math.min(top * 1.2, c.upper)), y1 = Y(c.lower); g.globalAlpha = 0.2; g.fillStyle = c.cssColor; g.fillRect(x0, y0, x1 - x0, y1 - y0); g.globalAlpha = 1; g.strokeStyle = c.cssColor; g.lineWidth = 1.5; g.strokeRect(x0, y0, x1 - x0, y1 - y0); }
    // the land, over the volumes that stand on it
    g.beginPath(); g.moveTo(L, H); s.ground.forEach((h, i) => g.lineTo(X((range * i) / 120), Y(h) - (h > 0 ? 1.5 : 0))); g.lineTo(W, H); g.closePath(); g.fillStyle = "#3f5a34"; g.fill(); g.strokeStyle = "#a9c07a"; g.lineWidth = 1.5; g.stroke();
    if (top <= 1500) { g.setLineDash([5, 4]); g.beginPath(); s.ground.forEach((h, i) => { const q = [X((range * i) / 120), Y(h + 90)]; i ? g.lineTo(...q) : g.moveTo(...q); }); g.strokeStyle = "#ff8f8f"; g.lineWidth = 1.2; g.stroke(); g.setLineDash([]); font(10.5, 600); g.fillStyle = "#ffc2c2"; g.textAlign = "right"; g.fillText("drone limit 90 m", W - 14, Y(s.ground.at(-1) + 90) - 4); g.textAlign = "left"; }
    // names, biggest first, where there is room for them
    const used = []; g.textAlign = "left";
    for (const { c, from, to } of order) { const x0 = Math.max(X(from), L) + 6, w = X(to) - x0 - 4, y0 = Math.max(Y(Math.min(top, c.upper)), 8); if (w < 46) continue; font(11.5, 600); const a = c.airspace, name = a.shortName, tall = Y(c.lower) - y0; if (tall < 15) continue; const nw = Math.min(w, Math.max(g.measureText(name).width, 96)), box = [x0 - 3, y0 + 3, nw + 6, tall > 30 ? 28 : 14]; let n = 0; while (n++ < 6 && used.some((u) => box[0] < u[0] + u[2] && u[0] < box[0] + box[2] && box[1] < u[1] + u[3] && u[1] < box[1] + box[3])) box[1] += 15; if (n > 6 || box[1] + box[3] > Y(c.lower) + 2) continue; used.push(box);
      g.save(); g.beginPath(); g.rect(x0 - 1, box[1], w, box[3]); g.clip(); g.shadowColor = "rgba(0,20,26,.9)"; g.shadowBlur = 4; g.fillStyle = "#fff"; g.fillText(name, x0, box[1] + 11); const span = `${a.lowerFt <= 0 ? "ground" : ft(c.lower)} to ${ft(c.upper)}`; font(10, 400); if (box[3] > 20 && g.measureText(span).width <= w) { g.fillStyle = "#dcefe9"; g.fillText(span, x0, box[1] + 24); } g.restore(); }
    // the path ahead at the present climb, and the aircraft
    g.setLineDash([7, 5]); g.strokeStyle = "#ffd43b"; g.lineWidth = 1.8; g.beginPath(); g.moveTo(X(0), Y(y)); g.lineTo(X(range), Y(y + climb * range)); g.stroke(); g.setLineDash([]); g.restore();
    const ay = Math.max(12, Math.min(H - B, Y(y))); g.fillStyle = "#ffd43b"; g.beginPath(); g.moveTo(L + 15, ay); g.lineTo(L - 1, ay - 7); g.lineTo(L + 4, ay); g.lineTo(L - 1, ay + 7); g.fill();
    font(10.5, 500); g.textAlign = "right"; g.fillStyle = "#bfe0d8"; for (let i = 0; i <= 2; i++) { const m = (top * i) / 2, yy = Y(m); if (Math.abs(yy - ay) > 13) g.fillText(m ? ft(m) : "0", L - 5, yy + 4); } font(11, 700); g.fillStyle = "#ffd43b"; g.fillText(ft(y), L - 5, ay + 4);
    font(10.5, 500); g.fillStyle = "#bfe0d8"; for (let i = 1; i <= 4; i++) { if (W < 330 && i % 2) continue; g.textAlign = i === 4 ? "right" : "center"; g.fillText(km((range * i) / 4), X((range * i) / 4), H - 6); }
    rangeBtn.textContent = km(range); const n = nextAhead(s.bands, y, climb), inside = layer.airspacesAt(drone.position.x, y, drone.position.z);
    next.textContent = n ? `${n.c.airspace.shortName} in ${km(n.at)}` : inside.length ? `Inside ${inside[0].shortName}${inside.length > 1 ? ` and ${inside.length - 1} more` : ""}` : "Clear on this path"; next.dataset.kind = n ? "ahead" : inside.length ? "inside" : "clear"; void title;
  } };
}
