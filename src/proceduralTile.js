// proceduralTile.js — draws one XYZ ground tile from bundled data only
// (province outlines + terrain grid), for the default basemap (ADR-0003).
// Everything is anchored in lat/lon so neighbouring tiles meet seamlessly.
import { tileXToLon, tileYToLat } from "./coords.js";
import { elevationAt, loadTerrain } from "./terrain.js";
import { loadProvinceData, provincePolygons } from "./provinceLookup.js";

const SEA = "#1b5c8f";
const THAI_LAND = "#557f4e";
const OTHER_LAND = [86, 100, 82];
const OUTLINE = "rgba(18, 34, 22, 0.7)";
const GRID_LINE = "rgba(255, 255, 255, 0.10)";
const SAMPLES = 48;          // elevation samples per tile edge
const FIELD_DEG = 0.004;     // ~440 m field patches: ground motion cue at low level

// metres, r, g, b, alpha
const TINT_STOPS = [
  [20, 112, 130, 68, 0],
  [200, 124, 130, 66, 150],
  [600, 138, 114, 64, 205],
  [1200, 142, 106, 74, 230],
  [2200, 180, 162, 134, 245],
];

/** Hill colour for an elevation in metres as [r, g, b, a]; a = 0 on lowland. */
export function elevationTint(m) {
  let lo = TINT_STOPS[0];
  if (m <= lo[0]) return lo.slice(1);
  for (const hi of TINT_STOPS.slice(1)) {
    if (m <= hi[0]) {
      const t = (m - lo[0]) / (hi[0] - lo[0]);
      return [1, 2, 3, 4].map((i) => Math.round(lo[i] + (hi[i] - lo[i]) * t));
    }
    lo = hi;
  }
  return lo.slice(1);
}

/** Web-Mercator lon/lat → pixel inside tile (x, y, z) of the given size. */
export function tileProjector(x, y, z, size) {
  const n = 2 ** z;
  return {
    toPixel(lon, lat) {
      const fx = ((lon + 180) / 360) * n - x;
      const r = (lat * Math.PI) / 180;
      const fy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n - y;
      return [fx * size, fy * size];
    },
  };
}

function makeCanvas(size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return c;
}

// Two small layers sampled from the elevation grid: hill tint for Thai land,
// and a muted land colour so neighbouring countries don't read as sea.
function elevationLayers(x, y, z) {
  const hills = makeCanvas(SAMPLES), other = makeCanvas(SAMPLES);
  const hg = hills.getContext("2d"), og = other.getContext("2d");
  const hi = hg.createImageData(SAMPLES, SAMPLES), oi = og.createImageData(SAMPLES, SAMPLES);
  for (let j = 0; j < SAMPLES; j++) {
    const lat = tileYToLat(y + (j + 0.5) / SAMPLES, z);
    for (let i = 0; i < SAMPLES; i++) {
      const m = elevationAt(lat, tileXToLon(x + (i + 0.5) / SAMPLES, z));
      const [r, g, b, a] = elevationTint(m);
      const k = (j * SAMPLES + i) * 4;
      hi.data.set([r, g, b, a], k);
      if (m > 0.5) {
        const t = a / 255;
        oi.data.set([
          OTHER_LAND[0] + (r - OTHER_LAND[0]) * t,
          OTHER_LAND[1] + (g - OTHER_LAND[1]) * t,
          OTHER_LAND[2] + (b - OTHER_LAND[2]) * t,
          255,
        ], k);
      }
    }
  }
  hg.putImageData(hi, 0, 0);
  og.putImageData(oi, 0, 0);
  return { hills, other };
}

function hash(i, j) {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function drawFields(ctx, proj, box) {
  for (let i = Math.floor(box.lonW / FIELD_DEG); i * FIELD_DEG < box.lonE; i++) {
    for (let j = Math.floor(box.latS / FIELD_DEG); j * FIELD_DEG < box.latN; j++) {
      const h = hash(i, j);
      ctx.fillStyle = h < 0.5
        ? `rgba(0, 0, 0, ${(0.5 - h) * 0.28})`
        : `rgba(255, 250, 205, ${(h - 0.5) * 0.2})`;
      const [x0, y0] = proj.toPixel(i * FIELD_DEG, (j + 1) * FIELD_DEG);
      const [x1, y1] = proj.toPixel((i + 1) * FIELD_DEG, j * FIELD_DEG);
      ctx.fillRect(x0, y0, x1 - x0 + 0.5, y1 - y0 + 0.5);
    }
  }
}

function drawGraticule(ctx, proj, box, step, size) {
  ctx.beginPath();
  for (let i = Math.ceil(box.lonW / step); i * step <= box.lonE; i++) {
    const [px] = proj.toPixel(i * step, box.latN);
    ctx.moveTo(px, 0);
    ctx.lineTo(px, size);
  }
  for (let j = Math.ceil(box.latS / step); j * step <= box.latN; j++) {
    const [, py] = proj.toPixel(box.lonW, j * step);
    ctx.moveTo(0, py);
    ctx.lineTo(size, py);
  }
  ctx.strokeStyle = GRID_LINE;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** @returns {HTMLCanvasElement} the tile drawn at size × size pixels. */
export function drawTile(x, y, z, size) {
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext("2d");
  const proj = tileProjector(x, y, z, size);
  const box = {
    lonW: tileXToLon(x, z), lonE: tileXToLon(x + 1, z),
    latN: tileYToLat(y, z), latS: tileYToLat(y + 1, z),
  };

  const paths = [];
  for (const p of provincePolygons()) {
    if (p.maxLon < box.lonW || p.minLon > box.lonE ||
        p.maxLat < box.latS || p.minLat > box.latN) continue;
    const path = new Path2D();
    for (const ring of p.rings) {
      ring.forEach(([lon, lat], i) => {
        const [px, py] = proj.toPixel(lon, lat);
        if (i) path.lineTo(px, py);
        else path.moveTo(px, py);
      });
      path.closePath();
    }
    paths.push(path);
  }

  ctx.fillStyle = THAI_LAND;
  for (const path of paths) ctx.fill(path, "evenodd");

  const { hills, other } = elevationLayers(x, y, z);
  ctx.globalCompositeOperation = "source-atop";      // Thai land only
  if (z >= 11) drawFields(ctx, proj, box);
  ctx.drawImage(hills, 0, 0, size, size);
  ctx.globalCompositeOperation = "destination-over"; // beneath what is drawn
  ctx.drawImage(other, 0, 0, size, size);
  ctx.fillStyle = SEA;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = "source-over";

  drawGraticule(ctx, proj, box, z >= 12 ? 0.01 : z >= 9 ? 0.1 : 1, size);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = Math.max(1, size / 220);
  for (const path of paths) ctx.stroke(path);
  return canvas;
}

// Tiles arrive in bursts (~200 at start-up), so draw them in short slices.
const queue = [];
let pumping = false;

export function queueTile(job) {
  queue.push(job);
  if (pumping) return;
  pumping = true;
  const data = Promise.all([
    loadProvinceData().catch((err) => console.warn("[basemap] outlines", err)),
    loadTerrain().catch((err) => console.warn("[basemap] terrain", err)),
  ]);
  data.then(function run() {
    const start = performance.now();
    while (queue.length && performance.now() - start < 8) {
      try {
        queue.shift()();
      } catch (err) {
        console.warn("[basemap] tile", err);
      }
    }
    if (queue.length) setTimeout(run, 0);
    else pumping = false;
  });
}
