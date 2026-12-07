// Invariants for the generated airspace catalog.
//
// The 2026-08-28 (k) accuracy pass established these by hand and recorded the
// numbers in the journal; nothing enforced them afterwards, so a parser change
// could move any of them silently. Every hard-coded count below is a value the
// AIP fixes — if one of them moves, the AIP source or the parser changed and
// the diff needs reading, not the constant needs bumping.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CATALOG = resolve(ROOT, "data/airspaces.json");
const BUILDER = resolve(ROOT, "scripts/build_airspaces.py");

const raw = readFileSync(CATALOG, "utf8");
const doc = JSON.parse(raw);
const volumes = doc.airspaces;

// AIP Thailand ENR 5.1 numbers its P/R/D areas VTP#/VTR#/VTD#; the rest of the
// catalog is the ENR 2.1 airport CTR/TMA table, which is hand-maintained.
const isEnr51 = (v) => /^VT[PRD]\d/.test(v.id);

// Thailand's bounding box, matching thailand_ok() in the builder.
const BOUNDS = { latMin: 5, latMax: 21, lonMin: 97, lonMax: 106 };
const UNLIMITED_FT = 60000;

test("volumeCount matches the array it describes", () => {
  assert.equal(doc.meta.volumeCount, volumes.length);
  assert.equal(volumes.length, 144);
  assert.equal(new Set(volumes.map((v) => v.id)).size, volumes.length, "ids are unique");
});

test("category split is unchanged", () => {
  const split = {};
  for (const v of volumes) split[v.category] = (split[v.category] ?? 0) + 1;
  assert.deepEqual(split, {
    CTR: 33,
    "Class D": 1,
    Danger: 71,
    Prohibited: 5,
    Restricted: 21,
    TMA: 13,
  });
});

test("every shape is well-formed and inside Thailand", () => {
  for (const v of volumes) {
    if (v.shape === "polygon") {
      assert.ok(v.points.length >= 3, `${v.id}: ${v.points.length} points`);
      for (const [lat, lon] of v.points) {
        assert.ok(
          lat >= BOUNDS.latMin && lat <= BOUNDS.latMax && lon >= BOUNDS.lonMin && lon <= BOUNDS.lonMax,
          `${v.id}: vertex ${lat},${lon} outside Thailand bounds`,
        );
      }
    } else {
      assert.equal(v.shape, "circle", `${v.id}: unknown shape ${v.shape}`);
      const [lat, lon] = v.center;
      assert.ok(
        lat >= BOUNDS.latMin && lat <= BOUNDS.latMax && lon >= BOUNDS.lonMin && lon <= BOUNDS.lonMax,
        `${v.id}: centre ${lat},${lon} outside Thailand bounds`,
      );
      assert.ok(v.radiusNM > 0, `${v.id}: radius ${v.radiusNM}`);
    }
  }
});

test("no NaN anywhere in the catalog", () => {
  // Checked against the raw bytes, not the parsed object: Python's json.dumps
  // writes bare NaN / Infinity, which is not valid JSON, so by the time
  // JSON.parse has succeeded every number is already finite. The failure this
  // guards is a division by zero in the arc or border maths reaching the file
  // and breaking every consumer at parse time.
  const outsideStrings = raw.replace(/"(?:[^"\\]|\\.)*"/g, '""');
  const bad = outsideStrings.match(/\b(?:NaN|-?Infinity)\b/g);
  assert.equal(bad, null, `non-finite literals in the catalog: ${bad?.join(", ")}`);
});

test("vertical limits are ordered and within the catalog ceiling", () => {
  for (const v of volumes) {
    assert.ok(Number.isInteger(v.lowerFt) && v.lowerFt >= 0, `${v.id}: lowerFt ${v.lowerFt}`);
    assert.ok(v.upperFt > v.lowerFt, `${v.id}: ${v.lowerFt}/${v.upperFt} not ordered`);
    assert.ok(v.upperFt <= UNLIMITED_FT, `${v.id}: upperFt ${v.upperFt} above UNL`);
  }
});

test("only genuinely-UNL areas sit at the 0/60000 default", () => {
  // parse_upper_lower() falls back to GND/UNL when a block declares no vertical
  // limits. Before 2026-08-29 the token-mangled cells all missed and 78 of the
  // 97 ENR 5.1 volumes landed here; the AIP actually publishes UNL for 23. A
  // rise means the cell regex stopped matching and the fallback is masking it.
  const enr = volumes.filter(isEnr51);
  assert.equal(enr.length, 97);
  const defaulted = enr.filter((v) => v.lowerFt === 0 && v.upperFt === UNLIMITED_FT);
  assert.equal(defaulted.length, 23, `defaulted: ${defaulted.map((v) => v.id).join(", ")}`);
});

// --- self-intersection ------------------------------------------------------

const orient = (a, b, c) => {
  const v = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]);
  return Math.abs(v) < 1e-12 ? 0 : Math.sign(v);
};
const crosses = (p, q, r, s) =>
  orient(p, q, r) !== orient(p, q, s) && orient(r, s, p) !== orient(r, s, q);

const selfIntersects = (pts) => {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if ((j + 1) % n === i || (i + 1) % n === j) continue; // adjacent edges share a vertex
      if (crosses(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
};

test("no new self-intersecting polygons", () => {
  // VTD20 (hand-curated in curated_prd.json) and VTR68 (parsed) both pre-date
  // the (k) pass and are not yet re-spec'd — state_TODO.md §4. They are asserted
  // as still-broken so that fixing one is a deliberate, visible change.
  const found = volumes.filter((v) => v.shape === "polygon" && selfIntersects(v.points)).map((v) => v.id);
  assert.deepEqual(found.sort(), ["VTD20", "VTR68"]);
});

// --- sampled arcs -----------------------------------------------------------

const KM_PER_DEG_LAT = 110.574;
const NM_TO_KM = 1.852;
const toKm = (origin, p) => [
  (p[1] - origin[1]) * 111.32 * Math.cos((((origin[0] + p[0]) / 2) * Math.PI) / 180),
  (p[0] - origin[0]) * KM_PER_DEG_LAT,
];

/** Radius in NM of the circle through three points, or null if collinear. */
const circumradiusNM = (a, b, c, origin) => {
  const [ax, ay] = toKm(origin, a);
  const [bx, by] = toKm(origin, b);
  const [cx, cy] = toKm(origin, c);
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-12) return null;
  const a2 = ax * ax + ay * ay;
  const b2 = bx * bx + by * by;
  const c2 = cx * cx + cy * cy;
  const ux = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
  const uy = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
  return Math.hypot(ax - ux, ay - uy) / NM_TO_KM;
};

test("sampled arc legs match the radius the AIP states", () => {
  // Arc legs are walked at 5° per sample against a radius interpolated between
  // the two published endpoints, so the drawn curve is never exactly nominal.
  // The builder's own gate (ARC_ENDPOINT_TOLERANCE) is 20%; recovering the
  // radius back out of the finished polygon proves sample_arc() actually put
  // the points on that circle, and catches a leg that silently became a chord.
  const arced = volumes.filter((v) => / NM arc segment sampled/.test(v.description ?? ""));
  assert.equal(arced.length, 18, "18 volumes carry at least one sampled arc leg");

  for (const v of arced) {
    const stated = [...v.description.matchAll(/(\d+(?:\.\d+)?) NM arc segment sampled/g)].map((m) =>
      Number(m[1]),
    );
    const pts = v.points;
    const origin = pts[0];
    for (const radius of stated) {
      let best = Infinity;
      for (let i = 0; i < pts.length; i++) {
        const r = circumradiusNM(pts[i], pts[(i + 1) % pts.length], pts[(i + 2) % pts.length], origin);
        if (r !== null) best = Math.min(best, Math.abs(r - radius) / radius);
      }
      assert.ok(best <= 0.2, `${v.id}: no arc run within 20% of ${radius} NM (best ${best.toFixed(3)})`);
    }
  }
});

// --- determinism ------------------------------------------------------------

test("rebuilding the catalog is byte-identical", () => {
  // The builder reads a frozen AIP dump and provinces.geojson, so a rerun that
  // moves a single byte means non-determinism has crept in (set iteration,
  // float formatting, dict ordering) and the diff would be unreviewable.
  try {
    execFileSync("python3", [BUILDER], { cwd: ROOT, stdio: "pipe" });
    assert.equal(readFileSync(CATALOG, "utf8"), raw);
  } finally {
    writeFileSync(CATALOG, raw); // never leave a failed rebuild in the tree
  }
});
