// airspace.js — load airspaces.json, build 3D meshes, labels, highlight, queries.
import * as THREE from "three";
import { geoToWorld, worldToGeo, FT_TO_M, NM_TO_M } from "./coords.js";
import { elevationAt } from "./terrain.js";

const CIRCLE_SEGMENTS = 64;

const COLOR_FOR = {
  CTR: 0xff3344,
  TMA: 0xff9933,
  "Class D": 0xffe14a,
  Prohibited: 0xff0000,
  Restricted: 0xa050ff,
  Danger: 0xff6a1f,
};

const OPACITY_FOR = {
  Prohibited: 0.38,
  Restricted: 0.28,
  default: 0.22,
};

// Identify-mode fill opacity. Kept low so multiple stacked identify hits
// are individually readable (the previous 0.52 made nested CTR/TMA hits
// merge into a single opaque mass).
const HIGHLIGHT_OPACITY = 0.18;

// P2.T7 — Shared wall materials. The wall geometry carries per-vertex
// colours (darker at floor → brighter at ceiling), so the material itself
// is white + vertexColors:true and gets shared across every airspace.
const WALL_OPACITY_NORMAL = 0.18;
const WALL_OPACITY_HIGHLIGHT = 0.42;

// B11.T8 — interior-fill fade (spec §0.5.5). The wall mesh (buildVolumeMesh)
// is a single ExtrudeGeometry that bakes floor + ceiling caps AND the side
// walls into one BufferGeometry with one material (buildLidFaces() runs
// unconditionally in three's ExtrudeGeometry, before buildSideFaces(); no
// separate floor mesh exists) — fading wallMesh.material's opacity fades
// walls AND floors together, by construction. Outline (topLine/botLine) and
// the fresnel rim (baked into the wall shader itself) are never touched.
const FILL_FADE_TARGET = 0.15;      // multiplier applied to the base opacity
const FILL_FADE_MIN_OPACITY = 0.03; // floor after the factor multiply
const FILL_FADE_IN_S = 1.5;         // entering the containing set
const FILL_FADE_OUT_S = 2.5;        // leaving the containing set

// B11.T10 — focus mode (design §0.5.6). While active, every volume NOT in
// the kept set (containing set ∪ current fly-to/tour/game target ∪
// highlighted) drops to these ABSOLUTE opacities — snap, not eased (focus is
// a deliberate user action; instant response reads better here, and it
// avoids running a second easing system alongside the T8 fade). Restores are
// exact (pooled material references, not an approximation).
const FOCUS_WALL_OPACITY = 0.05;
const FOCUS_OUTLINE_OPACITY = 0.3;

// B8.T9 — Fresnel edge-glow: one shared uniform object referenced by every
// wall material's compiled shader. Toggling .value requires no recompile.
const SHARED_GLOW_UNIFORM = { value: 1.0 };   // 1.0 = on, 0.0 = off

/** Turn the fresnel rim-glow on or off for all airspace volume walls. */
export function setVolumeGlow(on) {
  SHARED_GLOW_UNIFORM.value = on ? 1.0 : 0.0;
}

// How a volume is drawn. A wall is a curtain: nearly clear, with a crisp line
// and a soft glow along its floor and its ceiling, and a fine line at every
// 5,000 ft so its height can be read. Lids are almost invisible. Everything
// gets lighter with distance, and right next to the eye, so that stacked
// volumes stay readable and the map shows through.
// material.opacity still means what it did (normal, highlight, interior fade,
// focus): the picture is scaled by opacity / WALL_OPACITY_NORMAL.
const VERT_DEFS = "attribute vec2 aEdge; varying vec2 vEdge; varying vec3 vWallWorld; varying float vLid; varying float vFar;\n";
const VERT_CODE = `
  vEdge = aEdge; vWallWorld = (modelMatrix * vec4(position, 1.0)).xyz; vLid = abs(normal.y);
  vFar = length((modelViewMatrix * vec4(position, 1.0)).xyz);`;
const FRAG_DEFS = "varying vec2 vEdge; varying vec3 vWallWorld; varying float vLid; varying float vFar; uniform float uGlowOn; uniform float uPatKind;\n";
const FRAG_CODE = `
  {
    float far_ = vFar, k = opacity / ${WALL_OPACITY_NORMAL.toFixed(3)}, a;
    vec3 c = diffuseColor.rgb;
    if (vLid > 0.5) {
      a = 0.035;
    } else {
      float px = max(fwidth(vWallWorld.y), 0.001), h = vEdge.x + vEdge.y;
      float top = 1.0 - smoothstep(px * 1.1, px * 2.3, vEdge.y), floor_ = 1.0 - smoothstep(px * 1.1, px * 2.3, vEdge.x);
      float soft = clamp(h * 0.10, 60.0, 700.0);
      float glow = exp(-vEdge.y / soft) * 0.26 + exp(-vEdge.x / soft) * 0.34;
      float rung = 1524.0, r = abs(fract(vWallWorld.y / rung + 0.5) - 0.5) * rung;
      float line = (1.0 - smoothstep(px * 0.5, px * 1.5, r)) * smoothstep(px * 30.0, px * 90.0, rung) * step(px * 6.0, min(vEdge.x, vEdge.y));
      a = 0.045 + glow * mix(0.35, 1.0, uGlowOn) + line * 0.20 + max(top, floor_) * 0.80;
      c = mix(c, vec3(1.0), max(top, floor_) * 0.28);
    }
    // not by colour alone: a tape along the floor and ceiling lines, slanted
    // bars for prohibited or live firing, upright ticks for restricted
    if (uPatKind > 0.5 && vLid < 0.5) {
      float band = clamp((vEdge.x + vEdge.y) * 0.07, 90.0, 420.0), e = min(vEdge.x, vEdge.y), p = band * 1.5, x = vWallWorld.x + vWallWorld.z;
      float fine = max(length(vec2(fwidth(x), fwidth(vWallWorld.y))), 0.01) / p, f = uPatKind > 1.5 ? abs(fract(x / (p * 0.8)) - 0.5) * 2.0 : abs(fract((x + vWallWorld.y) / p) - 0.5) * 2.0;
      float m = 1.0 - smoothstep(0.42 - fine, 0.42 + fine, f); if (uPatKind > 1.5) m = (1.0 - smoothstep(0.2 - fine, 0.2 + fine, f)) * step(e, band * 0.55);
      a += m * step(e, band) * 0.34 * (1.0 - smoothstep(0.15, 0.45, fine));
    }
    a *= mix(1.0, 0.30, smoothstep(30000.0, 220000.0, far_)) * smoothstep(30.0, 900.0, far_);
    diffuseColor = vec4(c, clamp(a * k, 0.0, 0.96));
  }`;

/** Puts the curtain into a wall material. pattern: 0 none, 1 stripes, 2 dots. */
function applyWallShader(mat, { pattern = 0 } = {}) {
  mat.toneMapped = false;   // the same colours as in the legend
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGlowOn = SHARED_GLOW_UNIFORM;
    shader.uniforms.uPatKind = { value: pattern };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\n" + VERT_DEFS)
      .replace("#include <begin_vertex>", "#include <begin_vertex>" + VERT_CODE);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + FRAG_DEFS)
      .replace("#include <color_fragment>", "#include <color_fragment>" + FRAG_CODE);
  };
  // three's program key ignores onBeforeCompile; uPatKind is set at compile
  // time per program, so each pattern needs its own.
  mat.customProgramCacheKey = () => `airspace-wall-${pattern}`;
  return mat;
}

const WALL_MAT_NORMAL = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  vertexColors: true,
  transparent: true,
  opacity: WALL_OPACITY_NORMAL,
  side: THREE.DoubleSide,
  depthWrite: false,
  depthTest: true,
});
applyWallShader(WALL_MAT_NORMAL, { pattern: 0 });

const WALL_MAT_HIGHLIGHT = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  vertexColors: true,
  transparent: true,
  opacity: WALL_OPACITY_HIGHLIGHT,
  side: THREE.DoubleSide,
  depthWrite: false,
  depthTest: true,
});
applyWallShader(WALL_MAT_HIGHLIGHT, { pattern: 0 });

// P6.T2 (3-D walls): colorblind-safe patterns on the two "restricted-ish"
// categories — diagonal hatch on Prohibited, a dot grid on Restricted —
// so the volume is distinguishable without relying on hue. The pattern is
// PROCEDURAL from world position (triplanar-ish), injected via
// onBeforeCompile. World-space rather than UV avoids the ExtrudeGeometry
// world-scale-UV noise that made a tiled diffuse map unusable; combining
// x+z for the horizontal coord avoids per-orientation streaking on the
// vertical walls (degenerate only for exact NW–SE walls, which circles
// average out). Non-patterned categories keep the shared WALL_MAT
// singletons, so this only adds 4 materials total (2 kinds × 2 states).
// "DangerMil" is a synthetic key for military danger areas: they take a
// cool branch fill (below) but keep the diagonal hatch so the live-fire /
// danger cue survives the recolour. Civil danger areas stay plain orange.
const WALL_PATTERN_KIND = { Prohibited: 1, Restricted: 2, DangerMil: 1 };   // 1 hatch, 2 dots
const WALL_MAT_POOL = new Map();

function wallMatFor(categoryKey, highlight) {
  const kind = WALL_PATTERN_KIND[categoryKey];
  if (!kind) return highlight ? WALL_MAT_HIGHLIGHT : WALL_MAT_NORMAL;
  const key = `${categoryKey}|${highlight ? 1 : 0}`;
  const existing = WALL_MAT_POOL.get(key);
  if (existing) return existing;
  const m = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    vertexColors: true,
    transparent: true,
    opacity: highlight ? WALL_OPACITY_HIGHLIGHT : WALL_OPACITY_NORMAL,
    side: THREE.DoubleSide,
    depthWrite: false,
    depthTest: true,
  });
  applyWallShader(m, { pattern: kind });
  WALL_MAT_POOL.set(key, m);
  return m;
}

// P2.T7b — Outline material pool. Keyed by (color, baseOpacity, highlight),
// so e.g. every Class-D ring shares one normal + one highlight material.
const OUTLINE_MAT_POOL = new Map();
function outlineMatFor(color, baseOpacity, highlight) {
  const key = `${color}|${baseOpacity.toFixed(3)}|${highlight ? 1 : 0}`;
  const existing = OUTLINE_MAT_POOL.get(key);
  if (existing) return existing;
  const m = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: highlight ? 0.95 : Math.min(baseOpacity * 2.6, 0.8),
    toneMapped: false,
    depthTest: true,
    depthWrite: false,
  });
  // thinner with distance, so far volumes do not pile up into a wall of lines
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vFar;").replace("#include <project_vertex>", "#include <project_vertex>\nvFar = length(mvPosition.xyz);");
    shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vFar;").replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.a *= mix(1.0, 0.12, smoothstep(40000.0, 260000.0, vFar));");
  };
  m.customProgramCacheKey = () => "airspace-line";
  OUTLINE_MAT_POOL.set(key, m);
  return m;
}

export const MILITARY_CTR_IDS = new Set([
  "KPS-CTR", "VTPI-CTR", "VTBC-CTR", "VTUR-KKZ", "VTBU-CTR",
]);

const MILITARY_KEYWORDS = [
  "RTAF", "RTN ", "ROYAL THAI NAVY", "ROYAL THAI NAVAL", "MILITARY",
  "JETTISON", "BOMBING", "AIR FIRING", "WEAPON TRAINING", "WING ",
  "NAVAL BASE", "SURFACE SHIP", "RTN AREA",
];

export function isMilitaryAirspace(a) {
  if (MILITARY_CTR_IDS.has(a.id)) return true;
  const text = `${a.name} ${a.description}`.toUpperCase();
  return MILITARY_KEYWORDS.some((k) => text.includes(k));
}

// Visual design language (spec §11): warm = civil, cool = military. An
// airspace whose AIP description names an RTAF / RTN / RTA operator gets a
// "cool" branch fill that overrides the warm category colour; everything
// else keeps COLOR_FOR. Hexes are tuned brighter than their real-world
// connotation so the translucent extruded walls still read against the
// blue sky/sea (floor verts render at 0.35× base × 0.18 opacity).
export const BRANCH_COLOR = {
  RTAF: 0x19c9c1,   // Royal Thai Air Force — turquoise
  RTN:  0x2b4cd8,   // Royal Thai Navy — navy/royal blue (brightened)
  RTA:  0x33a83a,   // Royal Thai Army — green
};
export const BRANCH_LABEL = { RTAF: "RTAF", RTN: "RTN", RTA: "RTA" };

// Named military CTRs whose AIP description omits the explicit branch token
// are pinned here. U-Tapao (VTBU) is a joint RTN/RTAF base — tagged RTN, the
// Royal Thai Navy air station that owns the field.
const BRANCH_BY_ID = {
  "KPS-CTR": "RTAF", "VTUR-KKZ": "RTAF", "VTPI-CTR": "RTAF", "VTBC-CTR": "RTAF",
  "VTBU-CTR": "RTN",
};

export function branchOf(a) {
  if (BRANCH_BY_ID[a.id]) return BRANCH_BY_ID[a.id];
  const t = `${a.name} ${a.description}`.toUpperCase();
  if (/\bRTAF\b|AIR FORCE|\bWING\s*\d/.test(t)) return "RTAF";
  if (/\bRTN\b|ROYAL THAI NAV|\bNAVY\b|NAVAL|SURFACE SHIP/.test(t)) return "RTN";
  if (/\bRTA\b|ROYAL THAI ARMY|\bARMY\b/.test(t)) return "RTA";
  return null;
}

function categoryKeyFor(a) {
  if (a.category === "CTR" && a.class === "D") return "Class D";
  return a.category;
}

// Functional grouping for the de-clutter toggles (spec §13). The map is keyed
// by categoryKeyFor() output and is disjoint + exhaustive over the catalog —
// the five group counts sum to 144 (Airports 34 · Terminal 13 · Danger 71 ·
// Restricted 21 · Prohibited 5). Military ownership (branchOf) is orthogonal:
// the Military toggle filters across every group.
const GROUP_FOR_CATEGORY = {
  CTR: "airports", "Class D": "airports",
  TMA: "terminal",
  Danger: "danger",
  Restricted: "restricted",
  Prohibited: "prohibited",
};

export function groupKeyFor(a) {
  return GROUP_FOR_CATEGORY[categoryKeyFor(a)] ?? "other";
}

export const AIRSPACE_GROUPS = [
  { key: "airports",   label: "Airports",       categories: ["CTR", "Class D"] },
  { key: "terminal",   label: "Terminal areas", categories: ["TMA"] },
  { key: "danger",     label: "Danger areas",   categories: ["Danger"] },
  { key: "restricted", label: "Restricted",     categories: ["Restricted"] },
  { key: "prohibited", label: "Prohibited",     categories: ["Prohibited"] },
];

// Persisted group-filter settings (spec §13.4). Mirrors get/setLiveFlightsSettings;
// defaults derive from AIRSPACE_GROUPS so the key set stays in sync (all on).
const AIRSPACE_GROUPS_LS_KEY = "kuson.airspacegroups.v1";
const DEFAULT_GROUP_SETTINGS = Object.fromEntries(AIRSPACE_GROUPS.map((g) => [g.key, true]));

export function getAirspaceGroupSettings() {
  try {
    const raw = globalThis.localStorage?.getItem(AIRSPACE_GROUPS_LS_KEY);
    if (!raw) return { ...DEFAULT_GROUP_SETTINGS };
    return { ...DEFAULT_GROUP_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_GROUP_SETTINGS };
  }
}

export function setAirspaceGroupSettings(patch) {
  const next = { ...getAirspaceGroupSettings(), ...patch };
  try {
    globalThis.localStorage?.setItem(AIRSPACE_GROUPS_LS_KEY, JSON.stringify(next));
  } catch {
    /* localStorage missing / quota / private mode — in-memory only */
  }
  return next;
}

function colorFor(a) {
  const branch = branchOf(a);
  if (branch) return BRANCH_COLOR[branch];
  return COLOR_FOR[categoryKeyFor(a)] ?? COLOR_FOR[a.category] ?? 0xffffff;
}

function opacityFor(a) {
  return OPACITY_FOR[a.category] ?? OPACITY_FOR.default;
}

function ringForAirspace(a) {
  if (a.shape === "circle") {
    const c = geoToWorld(a.center[0], a.center[1]);
    const r = a.radiusNM * NM_TO_M;
    const pts = [];
    for (let i = 0; i < CIRCLE_SEGMENTS; i++) {
      const t = (i / CIRCLE_SEGMENTS) * Math.PI * 2;
      pts.push({ x: c.x + Math.cos(t) * r, z: c.z + Math.sin(t) * r });
    }
    return pts;
  }
  if (a.shape === "polygon") {
    return a.points.map(([lat, lon]) => geoToWorld(lat, lon));
  }
  return [];
}

function ftToY(ft) {
  return ft * FT_TO_M;
}

function ringCentroid(ring) {
  let cx = 0, cz = 0;
  for (const p of ring) { cx += p.x; cz += p.z; }
  return { x: cx / ring.length, z: cz / ring.length };
}

function ringAabb(ring, lower, upper) {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of ring) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  return { minX, maxX, minZ, maxZ, lower, upper };
}

function ringMaxRadius(ring, cx, cz) {
  let rmax = 0;
  for (const p of ring) {
    const d = Math.hypot(p.x - cx, p.z - cz);
    if (d > rmax) rmax = d;
  }
  return rmax;
}

const LABEL_FONT = "'Anuphan', 'IBM Plex Sans Thai', 'Noto Sans Thai', system-ui, sans-serif";

/** A name plate: first line bold, further lines quiet, a bar in the volume's colour. */
export function makeTextSprite(text, { fontSize = 28, maxWidth = 512, depthTest = false, color = null } = {}) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d");
  const lines = text.split("\n");
  const lineH = fontSize * 1.3, font = (i) => `${i ? 500 : 700} ${Math.round(fontSize * (i ? 0.82 : 1))}px ${LABEL_FONT}`;
  const wide = Math.max(...lines.map((l, i) => { ctx.font = font(i); return ctx.measureText(l).width; }));
  const w = Math.ceil(Math.min(maxWidth, wide + fontSize * 1.7));
  const h = Math.ceil(lineH * lines.length + fontSize * 0.5);
  c.width = w;
  c.height = h;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.beginPath(); ctx.roundRect(0, 0, w, h, fontSize * 0.38); ctx.clip();
  ctx.fillStyle = "rgba(9, 20, 28, 0.82)";
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = color == null ? "#ffd43b" : "#" + color.toString(16).padStart(6, "0");
  ctx.fillRect(0, 0, fontSize * 0.28, h);
  lines.forEach((l, i) => {
    ctx.font = font(i);
    ctx.fillStyle = i ? "rgba(255,255,255,0.78)" : "#ffffff";
    ctx.fillText(l, fontSize * 0.85, fontSize * 0.25 + lineH * (i + 0.5), w - fontSize * 1.2);
  });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(mat);
  const baseScale = 10;
  sprite.userData.canvasW = w;
  sprite.userData.canvasH = h;
  sprite.userData.baseScale = baseScale;
  sprite.scale.set(w * baseScale, h * baseScale, 1);
  sprite.renderOrder = 9999;
  return sprite;
}

const WALL_STEP_M = 1500;   // longest piece of wall, so its foot can follow the land
const GROUND_FT = 1;       // a floor at or below this stands on the ground

/** The ring with long edges cut into short ones (the picture only, never the rules). */
function fineRing(ring) {
  const out = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.min(64, Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / WALL_STEP_M)));
    for (let k = 0; k < n; k++) out.push({ x: a.x + ((b.x - a.x) * k) / n, z: a.z + ((b.z - a.z) * k) / n });
  }
  return out;
}

function buildVolumeMesh(ring, lower, upper, color, opacity, categoryKey) {
  const depth = Math.max(upper - lower, 1), top = lower + depth;

  // P2.T7b — outline materials come from the shared pool (one per
  // category × highlight-state). Mutating opacity is no longer safe;
  // setHighlighted swaps material references instead.
  const outlineMatNormal = outlineMatFor(color, opacity, false);
  const outlineMatHi = outlineMatFor(color, opacity, true);

  const fine = fineRing(ring), closed = [...fine, fine[0]];
  const line = (y) => new THREE.Line(new THREE.BufferGeometry().setFromPoints(closed.map((p) => new THREE.Vector3(p.x, y, p.z))), outlineMatNormal);
  const topLine = line(top), botLine = line(lower);

  // Walls first (two corners per ring point, foot then head), then the two lids.
  // aEdge = metres to the floor and to the ceiling.
  const n = closed.length, lid = new THREE.ShapeGeometry(new THREE.Shape(ring.map((p) => new THREE.Vector2(p.x, -p.z))));
  const lp = lid.attributes.position, li = lid.index.array, count = 2 * n + 2 * lp.count;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), edge = new Float32Array(count * 2), col = new Float32Array(count * 3), idx = [];
  closed.forEach((p, i) => {
    const a = closed[Math.max(0, i - 1)], b = closed[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    for (const [q, y] of [[2 * i, lower], [2 * i + 1, top]]) { pos.set([p.x, y, p.z], 3 * q); nor.set([(b.z - a.z) / l, 0, (a.x - b.x) / l], 3 * q); }
    edge.set([0, depth, depth, 0], 4 * i);
    if (i) idx.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
  });
  [top, lower].forEach((y, s) => {
    const o = 2 * n + s * lp.count;
    for (let i = 0; i < lp.count; i++) { pos.set([lp.getX(i), y, -lp.getY(i)], 3 * (o + i)); nor[3 * (o + i) + 1] = s ? -1 : 1; }
    if (s && lower <= GROUND_FT) return;   // no lid on the ground
    for (const i of li) idx.push(o + i);
  });
  lid.dispose();
  const base = new THREE.Color(color);
  for (let i = 0; i < count; i++) base.toArray(col, 3 * i);
  const wallGeo = new THREE.BufferGeometry();
  for (const [name, arr, size] of [["position", pos, 3], ["normal", nor, 3], ["aEdge", edge, 2], ["color", col, 3]]) wallGeo.setAttribute(name, new THREE.BufferAttribute(arr, size));
  wallGeo.setIndex(idx);

  // P6.T2: per-category wall materials (patterned for Prohibited/Restricted,
  // shared singletons otherwise). setHighlighted swaps between the two.
  const wallMatNormal = wallMatFor(categoryKey, false);
  const wallMatHi = wallMatFor(categoryKey, true);
  const wallMesh = new THREE.Mesh(wallGeo, wallMatNormal);

  const group = new THREE.Group();
  group.add(wallMesh, topLine, botLine);
  group.userData.wallMesh = wallMesh;
  group.userData.wallPoints = n;
  group.userData.onGround = lower <= GROUND_FT;
  group.userData.wallMatNormal = wallMatNormal;
  group.userData.wallMatHi = wallMatHi;
  group.userData.topLine = topLine;
  group.userData.botLine = botLine;
  group.userData.outlineMatNormal = outlineMatNormal;
  group.userData.outlineMatHi = outlineMatHi;
  // Back-compat with anything that read .fillMesh / .outlineMat directly.
  group.userData.fillMesh = wallMesh;
  group.userData.outlineMat = outlineMatNormal;
  return group;
}

function pointInRing(px, pz, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i].x, zi = ring[i].z;
    const xj = ring[j].x, zj = ring[j].z;
    const intersect = ((zi > pz) !== (zj > pz)) &&
      (px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointToSegmentDistSq(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    const ex = px - ax, ez = pz - az;
    return ex * ex + ez * ez;
  }
  let t = ((px - ax) * dx + (pz - az) * dz) / lenSq;
  if (t < 0) t = 0; else if (t > 1) t = 1;
  const cx = ax + t * dx, cz = az + t * dz;
  const ex = px - cx, ez = pz - cz;
  return ex * ex + ez * ez;
}

/**
 * 3-D distance from world point (px, py, pz) to the nearest point of the
 * given compiled airspace volume. Returns 0 if the point is inside the
 * volume. Combines horizontal (ring) distance with vertical (lower/upper)
 * clearance using a 3-D Pythagorean.
 */
export function nearestDistanceTo(px, py, pz, c) {
  const horizInside = pointInRing(px, pz, c.ring);
  let dH = 0;
  if (!horizInside) {
    let dSq = Infinity;
    const ring = c.ring;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j], b = ring[i];
      const s = pointToSegmentDistSq(px, pz, a.x, a.z, b.x, b.z);
      if (s < dSq) dSq = s;
    }
    dH = Math.sqrt(dSq);
  }
  let dV = 0;
  if (py < c.lower) dV = c.lower - py;
  else if (py > c.upper) dV = py - c.upper;
  return Math.hypot(dH, dV);
}

export class AirspaceLayer {
  constructor() {
    this.group = new THREE.Group();
    this.labelsGroup = new THREE.Group();
    this.identifyLabelsGroup = new THREE.Group();
    this.labelsGroup.visible = false;
    this.showHeights = true;
    this.showMilitary = true;
    // Per functional-group visibility (spec §13). Default all-on → identical
    // to the pre-Betterment-5 render. Military stays a separate cross-cut.
    this.groupVisible = {
      airports: true, terminal: true, danger: true, restricted: true, prohibited: true,
    };
    this.airspaces = [];
    this.compiled = [];
    this._labelSprites = [];
    this._highlighted = new Set();
    this._identifySprites = new Map();
    // P2.T8 — id → compiled, for O(1) owner lookup during label declutter.
    this._compiledById = new Map();

    // B11.T8 — interior-fill fade (spec §0.5.5). Per-volume eased scalar,
    // 1.0 (opaque, steady state) → FILL_FADE_TARGET while the drone is
    // inside. Outline + fresnel rim are never touched — they carry the
    // "cage" read regardless of fade state. See updateInteriorFade().
    this._interiorFadeEnabled = true;
    this._fadeFactor = new Map();   // volumeId -> current eased factor (1.0 = baseline)
    this._fadeMat = new Map();      // volumeId -> cloned wall material, only while factor < 1.0

    // B11.T10 — focus mode (design §0.5.6). null = off. When set, holds the
    // Set of airspace ids that stay at normal opacity; everything else dims.
    // Session-only — never read from or written to localStorage, never
    // populated from any persisted source.
    this._focusKept = null;
    this._focusWallMat = new Map();     // volumeId -> cloned dimmed wall material
    this._focusOutlineMat = new Map();  // volumeId -> cloned dimmed outline material (shared by topLine+botLine)
  }

  async load(url) {
    const res = await fetch(url);
    const data = await res.json();
    this.meta = data.meta;
    for (const a of data.airspaces) {
      const ring = ringForAirspace(a);
      const lower = ftToY(a.lowerFt);
      const upper = ftToY(a.upperFt);
      const color = colorFor(a);
      const opacity = opacityFor(a);
      // Military danger areas keep the hatch (danger cue) over their cool fill.
      const patKey = (a.category === "Danger" && isMilitaryAirspace(a))
        ? "DangerMil" : categoryKeyFor(a);
      const mesh = buildVolumeMesh(ring, lower, upper, color, opacity, patKey);
      mesh.userData.airspace = a;
      this.group.add(mesh);

      const cen = ringCentroid(ring);
      const midY = (lower + upper) / 2;
      // P2.T8 — regular labels are depth-tested so foreground terrain /
      // closer volumes properly occlude them. Identify-mode sprites
      // intentionally stay depthTest:false (see _ensureIdentifyLabel).
      const label = makeTextSprite(a.shortName, { fontSize: 26, depthTest: true, color });
      label.position.set(cen.x, midY, cen.z);
      label.userData.airspaceId = a.id;
      label.userData.baseLabel = a.shortName;
      label.userData.lowerFt = a.lowerFt;
      label.userData.upperFt = a.upperFt;
      this.labelsGroup.add(label);
      this._labelSprites.push(label);

      const c = {
        airspace: a, ring, lower, upper, color, opacity, mesh, label,
        centroid: cen, midY, military: isMilitaryAirspace(a), branch: branchOf(a),
      };
      c.cssColor = "#" + c.color.toString(16).padStart(6, "0");
      // P5.T1: precompute the axis-aligned bounding box once, so the hot
      // point-in-volume paths can reject far airspaces with 4 comparisons
      // before the O(n) ring winding test.
      c.aabb = ringAabb(ring, lower, upper);
      this.compiled.push(c);
      this._compiledById.set(a.id, c);
      this.airspaces.push(a);
    }
    this._applyVisibility();
    return data;
  }

  /** Stands the surface-based volumes on the land. Call again when the land changes. */
  reliftToTerrain() {
    for (const c of this.compiled) {
      const ud = c.mesh.userData;
      if (!ud.onGround) continue;
      const g = ud.wallMesh.geometry, p = g.attributes.position, e = g.attributes.aEdge, l = ud.botLine.geometry.attributes.position;
      for (let i = 0; i < ud.wallPoints; i++) {
        const { lat, lon } = worldToGeo(p.getX(2 * i), p.getZ(2 * i)), y = Math.min(c.upper, Math.max(0, elevationAt(lat, lon)));
        p.setY(2 * i, y); l.setY(i, y + 6);
        e.setY(2 * i, c.upper - y); e.setX(2 * i + 1, c.upper - y);
      }
      p.needsUpdate = e.needsUpdate = l.needsUpdate = true;
    }
  }

  setMilitaryVisible(show) {
    this.showMilitary = show;
    this._applyVisibility();
  }

  // Show/hide a functional group (spec §13). Composes with the military
  // cross-cut and the labels-group master switch.
  setGroupVisible(key, show) {
    if (key in this.groupVisible) this.groupVisible[key] = !!show;
    this._applyVisibility();
  }

  // Unified per-volume visibility: a volume shows iff its group is on AND
  // (it's civil OR military is on). Replaces the old military-only pass.
  _applyVisibility() {
    const labelsOn = this.labelsGroup.visible;
    for (const c of this.compiled) {
      const show = this.groupVisible[groupKeyFor(c.airspace)] !== false
        && (!c.military || this.showMilitary);
      c.mesh.visible = show;
      c.label.visible = show && labelsOn;
    }
  }

  _isActive(c) {
    return this.groupVisible[groupKeyFor(c.airspace)] !== false
      && (!c.military || this.showMilitary);
  }

  get labelRoot() {
    return this.labelsGroup;
  }

  labelTextFor(a) {
    return `${a.shortName}\n${a.lowerFt.toLocaleString()}–${a.upperFt.toLocaleString()} ft`;
  }

  setLabelsVisible(visible) {
    this.labelsGroup.visible = visible;
    // Recompute every label from group + military + labels-master state.
    this._applyVisibility();
  }

  setShowHeights(show) {
    this.showHeights = show;
    this._refreshLabelText();
  }

  _refreshLabelText() {
    for (const sp of [...this._labelSprites]) {
      const a = this._compiledById.get(sp.userData.airspaceId)?.airspace;
      if (!a) continue;
      const text = this.showHeights ? this.labelTextFor(a) : a.shortName;
      const parent = sp.parent;
      const pos = sp.position.clone();
      const ud = { ...sp.userData };
      parent.remove(sp);
      sp.material.map?.dispose();
      sp.material.dispose();
      // Regular labels keep depthTest:true — see load() comment.
      const next = makeTextSprite(text, {
        fontSize: this.showHeights ? 24 : 26,
        depthTest: true,
        color: this._compiledById.get(sp.userData.airspaceId)?.color,
      });
      next.position.copy(pos);
      next.userData = ud;
      parent.add(next);
      const idx = this._labelSprites.indexOf(sp);
      if (idx >= 0) this._labelSprites[idx] = next;
      const c = this._compiledById.get(ud.airspaceId);
      if (c) c.label = next;
    }
  }

  setHighlighted(ids) {
    const next = new Set(ids);
    for (const c of this.compiled) {
      const on = this._isActive(c) && next.has(c.airspace.id);
      const ud = c.mesh.userData;
      const id = c.airspace.id;
      // P2.T7 — walls are always visible; highlight swaps to the brighter
      // shared material instead of toggling visibility. Outline material
      // swaps for the same reason (pool entries are mutation-shared).
      //
      // B11.T8: this runs every frame (clearHighlights() → setHighlighted([])
      // fires whenever nothing is highlighted — the common case). A blind
      // `wallMesh.material = ...` here would stomp the interior-fade clone
      // every frame and make the fade invisible outside identify/tour mode.
      // So: while a fade clone is live AND the volume is not (becoming)
      // highlighted, leave wallMesh.material pointing at the clone —
      // updateInteriorFade() re-derives its opacity from `this._highlighted`
      // fresh every call, so the base-opacity swap still takes effect next
      // pass. If the volume IS (becoming) highlighted, the exemption means
      // the clone must go away immediately — restore the pooled highlight
      // material now rather than show a stale faded look.
      if (ud.wallMesh) {
        const fadeMat = this._fadeMat.get(id);
        if (on && fadeMat) {
          // Exemption takes effect immediately: drop the clone (don't wait
          // for this._highlighted to reflect `next` — it's stale mid-loop)
          // and fall through to the normal pooled-material assignment below.
          fadeMat.dispose();
          this._fadeMat.delete(id);
          this._fadeFactor.delete(id);
        }
        // B11.T10: same exemption for a live focus-dim clone — a volume
        // that just became highlighted must never stay pinned at
        // FOCUS_WALL_OPACITY. setFocus() itself already treats highlighted
        // volumes as kept, but it runs later this frame (main.js calls
        // updateInteriorFade → the kept-set helper → setFocus after
        // identify/setHighlighted) — without this, there'd be a one-frame
        // window where the stale dim clone stays live.
        const focusMat = this._focusWallMat.get(id);
        if (on && focusMat) {
          focusMat.dispose();
          this._focusWallMat.delete(id);
        }
        if ((!fadeMat && !focusMat) || on) {
          // P6.T2: swap per-category wall material (patterned for Prohibited/
          // Restricted, shared singletons otherwise — identical to the old
          // behaviour for non-patterned categories).
          ud.wallMesh.material = on ? ud.wallMatHi : ud.wallMatNormal;
        }
      }
      const focusLineMat = this._focusOutlineMat.get(id);
      if (on && focusLineMat) {
        // Same exemption as the wall clone above, mirrored for the shared
        // topLine/botLine outline material.
        focusLineMat.dispose();
        this._focusOutlineMat.delete(id);
      }
      if (!focusLineMat || on) {
        const lineMat = on ? ud.outlineMatHi : ud.outlineMatNormal;
        if (ud.topLine) ud.topLine.material = lineMat;
        if (ud.botLine) ud.botLine.material = lineMat;
      }
      // P6.T1: spawn the floating identify sprite for each highlighted
      // volume. Previously setHighlighted only ever *removed* sprites, so
      // identifyLabelsGroup stayed empty and the labels never appeared.
      // _ensureIdentifyLabel self-guards against duplicates.
      if (on) this._ensureIdentifyLabel(c.airspace.id);
    }
    for (const id of this._highlighted) {
      if (!next.has(id)) this._removeIdentifyLabel(id);
    }
    this._highlighted = next;
  }

  /**
   * Metadata for the bottom identify panel cards.
   * @param {Iterable<string>} ids        — airspace ids that the ray hit
   * @param {?{x:number,y:number,z:number}} fromPos — drone position; when
   *   provided, each entry gets `distanceM` (3-D distance to nearest point of
   *   the volume; 0 if inside) and the result is sorted nearest-first.
   */
  identifyInfoForIds(ids, fromPos = null) {
    const out = [];
    for (const id of ids) {
      const c = this.compiled.find((x) => x.airspace.id === id);
      if (!c || !this._isActive(c)) continue;
      const a = c.airspace;
      const rmaxM = ringMaxRadius(c.ring, c.centroid.x, c.centroid.z);
      const radiusLabel = a.shape === "circle" && a.radiusNM != null
        ? `${a.radiusNM} NM`
        : `~${(rmaxM / NM_TO_M).toFixed(1)} NM`;
      const distanceM = fromPos
        ? nearestDistanceTo(fromPos.x, fromPos.y, fromPos.z, c)
        : null;
      out.push({
        id: a.id,
        name: a.shortName,
        category: a.category,
        categoryKey: categoryKeyFor(a),
        branch: c.branch,
        radiusLabel,
        lowerFt: a.lowerFt,
        upperFt: a.upperFt,
        distanceM,
      });
    }
    return out.sort((a, b) => {
      if (a.distanceM == null && b.distanceM == null) return a.name.localeCompare(b.name);
      if (a.distanceM == null) return 1;
      if (b.distanceM == null) return -1;
      return a.distanceM - b.distanceM;
    });
  }

  _ensureIdentifyLabel(id) {
    const c = this.compiled.find((x) => x.airspace.id === id);
    if (!c || this._identifySprites.has(id)) return;
    const sp = makeTextSprite(this.labelTextFor(c.airspace), { fontSize: 26 });
    const base = new THREE.Vector3(c.centroid.x, c.upper + 200, c.centroid.z);
    sp.position.copy(base);
    sp.userData._basePos = base.clone();
    sp.userData.airspaceId = id;
    this.identifyLabelsGroup.add(sp);
    this._identifySprites.set(id, sp);
  }

  _removeIdentifyLabel(id) {
    const sp = this._identifySprites.get(id);
    if (!sp) return;
    this.identifyLabelsGroup.remove(sp);
    sp.material.map?.dispose();
    sp.material.dispose();
    this._identifySprites.delete(id);
  }

  clearHighlights() {
    this.setHighlighted([]);
  }

  get highlightedIds() {
    return this._highlighted;
  }

  get identifySprites() {
    return [...this._identifySprites.values()];
  }

  /**
   * B11.T8 — display-option gate for interior-fill fade. Mirrors
   * setVolumeGlow's shape (persistence lives in main.js via
   * groundSettings.js; this only flips the runtime behaviour). Turning OFF
   * immediately restores every active clone to its pooled material and
   * clears both fade maps — the next updateInteriorFade() call is then a
   * true no-op, matching legacy (pre-B11.T8) behaviour byte-for-byte: no
   * material is read or written while disabled.
   */
  setInteriorFadeEnabled(on) {
    this._interiorFadeEnabled = !!on;
    if (!this._interiorFadeEnabled) {
      for (const id of [...this._fadeMat.keys()]) this._restoreFadeMaterial(id);
      this._fadeFactor.clear();
    }
  }

  get interiorFadeEnabled() {
    return this._interiorFadeEnabled;
  }

  /** Inspection hook for the C3 material/program-count check (B11.T8). */
  get activeFadeMaterialCount() {
    return this._fadeMat.size;
  }

  // Swap a compiled volume's wall mesh onto a cloned material, cached so
  // repeated fade frames reuse the same instance. clone() copies every
  // Material.copy()-enumerated property (opacity, color, vertexColors,
  // transparent, side, depthWrite/Test, …) faithfully, but three's base
  // Material.copy() does NOT copy onBeforeCompile / customProgramCacheKey
  // (verified against three@0.186.0 src/materials/Material.js — copy() is a
  // fixed property list that never references either). Both are plain own-
  // instance properties on the pooled source material (set once by
  // applyWallShader at module load), so we copy them across explicitly —
  // this is what keeps the fresnel rim shader alive on the clone and keeps
  // customProgramCacheKey() returning the SAME string as the source, so
  // WebGLPrograms.acquireProgram() resolves to the already-compiled program
  // (verified against three@0.186.0 src/renderers/webgl/WebGLPrograms.js —
  // the cache key array includes material.customProgramCacheKey() plus a
  // fixed set of copied fields; nothing here diverges from the source).
  // Net effect: cloning changes material INSTANCE count, never SHADER
  // PROGRAM count.
  _ensureFadeMaterial(c) {
    const id = c.airspace.id;
    let mat = this._fadeMat.get(id);
    if (mat) return mat;
    const ud = c.mesh.userData;
    const src = ud.wallMesh.material; // whichever pooled material is live right now (normal or highlight)
    mat = src.clone();
    mat.onBeforeCompile = src.onBeforeCompile;
    mat.customProgramCacheKey = src.customProgramCacheKey;
    mat.needsUpdate = true;
    this._fadeMat.set(id, mat);
    ud.wallMesh.material = mat;
    return mat;
  }

  // Restore the pooled material and drop the clone (steady-state material
  // count returns to baseline — no leaked instances once every volume is
  // back at factor 1.0 or fade is toggled off).
  _restoreFadeMaterial(id) {
    const mat = this._fadeMat.get(id);
    if (!mat) return;
    const c = this._compiledById.get(id);
    if (c) {
      const ud = c.mesh.userData;
      const wasHighlighted = this._highlighted.has(id);
      ud.wallMesh.material = wasHighlighted ? ud.wallMatHi : ud.wallMatNormal;
    }
    mat.dispose();
    this._fadeMat.delete(id);
  }

  /**
   * B11.T8 — per-frame interior-fill fade pass (spec §0.5.5). Reuses
   * airspacesAt() — the EXACT source the HUD "inside" chips already call
   * (src/ui.js updateHUD, `this.layer.airspacesAt(p.x, p.y, p.z)`) — so the
   * fade's containing set never diverges from what the HUD reports.
   *
   * Highlighted volumes (identify / tour) are exempt while highlighted:
   * their target stays 1.0 even if they contain the drone, so the
   * brighter highlight material is never displaced by a fade clone. Once
   * unhighlighted, if still inside, the next call eases them toward
   * FILL_FADE_TARGET normally.
   */
  updateInteriorFade(dt, pos) {
    if (!this._interiorFadeEnabled) return;

    const insideIds = new Set(this.airspacesAt(pos.x, pos.y, pos.z).map((a) => a.id));

    for (const c of this.compiled) {
      const id = c.airspace.id;
      const wantFaded = insideIds.has(id) && !this._highlighted.has(id);
      const target = wantFaded ? FILL_FADE_TARGET : 1.0;
      const cur = this._fadeFactor.has(id) ? this._fadeFactor.get(id) : 1.0;

      if (cur === target) {
        if (target === 1.0 && this._fadeMat.has(id)) this._restoreFadeMaterial(id);
        if (target === 1.0) this._fadeFactor.delete(id);
        continue;
      }

      // Rate is scaled by the full logical range (1.0 - FILL_FADE_TARGET) so
      // an uninterrupted 1.0->target traversal takes exactly FILL_FADE_IN_S
      // seconds (and target->1.0 takes exactly FILL_FADE_OUT_S), matching
      // spec §0.5.5 literally rather than approximately. A fade interrupted
      // partway through (e.g. re-enter before the leave-ease finishes) covers
      // the remaining distance proportionally faster — standard tween
      // semantics, not a special case.
      const rateS = target < cur ? FILL_FADE_IN_S : FILL_FADE_OUT_S;
      const fullRange = 1.0 - FILL_FADE_TARGET;
      const step = (fullRange * dt) / Math.max(rateS, 1e-6);
      let next;
      if (target < cur) {
        next = Math.max(target, cur - step);
      } else {
        next = Math.min(target, cur + step);
      }
      this._fadeFactor.set(id, next);

      if (next >= 1.0) {
        if (this._fadeMat.has(id)) this._restoreFadeMaterial(id);
        this._fadeFactor.delete(id);
        continue;
      }

      const mat = this._ensureFadeMaterial(c);
      const baseOpacity = this._highlighted.has(id) ? WALL_OPACITY_HIGHLIGHT : WALL_OPACITY_NORMAL;
      // Patterned categories (Prohibited/Restricted/DangerMil) share the
      // same normal/highlight opacity constants as the singleton materials
      // (wallMatFor sets opacity: highlight ? WALL_OPACITY_HIGHLIGHT :
      // WALL_OPACITY_NORMAL) — baseOpacity is correct for every category.
      mat.opacity = Math.max(baseOpacity * next, FILL_FADE_MIN_OPACITY);
    }
  }

  /**
   * B11.T10 — focus mode (design §0.5.6). `keptIdSet` = the Set of airspace
   * ids that stay at normal opacity; every other volume's wall drops to
   * FOCUS_WALL_OPACITY and its outline to FOCUS_OUTLINE_OPACITY (both
   * absolute, snapped instantly — not eased). Pass null to turn focus off,
   * which restores every dimmed volume exactly (pooled material refs back,
   * clones disposed).
   *
   * Called every frame from main.js while focus is ON (fresh kept set each
   * call). Cheap even though it walks every compiled volume each time: the
   * per-volume ensure/restore helpers below are idempotent (a volume already
   * in the right state — already dimmed, or already at its normal material —
   * is a Map.has() check and nothing else, no clone/dispose churn).
   * Highlighted volumes are always treated as kept, even if the caller's set
   * omits them (mirrors the T8 fade exemption for the same reason: the
   * brighter highlight material must never be displaced by a dimmed clone).
   *
   * Composition with T8 interior-fade: containing volumes are members of the
   * caller-supplied kept set BY DEFINITION (main.js's kept-set helper unions
   * in the containing set), so a volume can never be simultaneously "kept by
   * focus" == false AND "faded by T8" == true. The two clone systems
   * (_fadeMat vs _focusWallMat) therefore never target the same volume at
   * the same time — no last-writer-wins race between them.
   */
  setFocus(keptIdSet) {
    const next = keptIdSet instanceof Set ? keptIdSet : (keptIdSet ? new Set(keptIdSet) : null);
    this._focusKept = next;

    if (!next) {
      // Off — restore every dimmed volume exactly.
      for (const id of [...this._focusWallMat.keys()]) this._restoreFocusWall(id);
      for (const id of [...this._focusOutlineMat.keys()]) this._restoreFocusOutline(id);
      return;
    }

    for (const c of this.compiled) {
      const id = c.airspace.id;
      const keep = next.has(id) || this._highlighted.has(id);
      if (keep) {
        if (this._focusWallMat.has(id)) this._restoreFocusWall(id);
        if (this._focusOutlineMat.has(id)) this._restoreFocusOutline(id);
      } else {
        this._ensureFocusWall(c);
        this._ensureFocusOutline(c);
      }
    }
  }

  get focusActive() {
    return this._focusKept != null;
  }

  // Swap a compiled volume's wall mesh onto a cloned, dimmed material —
  // same clone-on-need idiom as _ensureFadeMaterial (see its comment for why
  // copying onBeforeCompile/customProgramCacheKey explicitly keeps the
  // fresnel shader alive and the program cache hit). Cached so repeated
  // frames while non-kept reuse the same instance.
  _ensureFocusWall(c) {
    const id = c.airspace.id;
    let mat = this._focusWallMat.get(id);
    if (mat) return mat;
    const ud = c.mesh.userData;
    const src = ud.wallMesh.material; // whichever pooled/fade material is live right now
    mat = src.clone();
    mat.onBeforeCompile = src.onBeforeCompile;
    mat.customProgramCacheKey = src.customProgramCacheKey;
    mat.opacity = FOCUS_WALL_OPACITY;
    mat.needsUpdate = true;
    this._focusWallMat.set(id, mat);
    ud.wallMesh.material = mat;
    return mat;
  }

  // Restore the pooled (or fade) material and drop the clone.
  _restoreFocusWall(id) {
    const mat = this._focusWallMat.get(id);
    if (!mat) return;
    const c = this._compiledById.get(id);
    if (c) {
      const ud = c.mesh.userData;
      // Restore priority: an active T8 fade clone (if one started while
      // focused — e.g. the drone entered this now-kept volume) wins first;
      // otherwise fall back to the normal pooled highlight/normal material.
      const fadeMat = this._fadeMat.get(id);
      const wasHighlighted = this._highlighted.has(id);
      ud.wallMesh.material = fadeMat ?? (wasHighlighted ? ud.wallMatHi : ud.wallMatNormal);
    }
    mat.dispose();
    this._focusWallMat.delete(id);
  }

  // Outline materials are pooled per (color, baseOpacity, highlight) via
  // OUTLINE_MAT_POOL — same clone-on-need idiom, applied to whichever of
  // topLine/botLine's material is currently live. Both lines share one
  // outline material reference (see buildVolumeMesh), so one clone covers
  // both meshes.
  _ensureFocusOutline(c) {
    const id = c.airspace.id;
    let mat = this._focusOutlineMat.get(id);
    if (mat) return mat;
    const ud = c.mesh.userData;
    const src = ud.topLine.material; // topLine + botLine share the same material reference
    mat = src.clone();
    mat.onBeforeCompile = src.onBeforeCompile;
    mat.customProgramCacheKey = src.customProgramCacheKey;
    mat.opacity = FOCUS_OUTLINE_OPACITY;
    mat.needsUpdate = true;
    this._focusOutlineMat.set(id, mat);
    if (ud.topLine) ud.topLine.material = mat;
    if (ud.botLine) ud.botLine.material = mat;
    return mat;
  }

  _restoreFocusOutline(id) {
    const mat = this._focusOutlineMat.get(id);
    if (!mat) return;
    const c = this._compiledById.get(id);
    if (c) {
      const ud = c.mesh.userData;
      const wasHighlighted = this._highlighted.has(id);
      const restoreMat = wasHighlighted ? ud.outlineMatHi : ud.outlineMatNormal;
      if (ud.topLine) ud.topLine.material = restoreMat;
      if (ud.botLine) ud.botLine.material = restoreMat;
    }
    mat.dispose();
    this._focusOutlineMat.delete(id);
  }

  airspacesAt(x, y, z) {
    const hits = [];
    for (const c of this.compiled) {
      if (!this._isActive(c)) continue;
      const b = c.aabb;
      if (y < b.lower || y > b.upper ||
          x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (pointInRing(x, z, c.ring)) hits.push(c.airspace);
    }
    return hits;
  }

  // P4.T5 bug fix (pass3.md #11): geofence membership must be evaluated even
  // when military airspaces are visually hidden. Same as airspacesAt but
  // skips the showMilitary filter so Geofence sees no-fly hits regardless of
  // the user's display toggle.
  airspacesAtUnfiltered(x, y, z) {
    const hits = [];
    for (const c of this.compiled) {
      const b = c.aabb;
      if (y < b.lower || y > b.upper ||
          x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
      if (pointInRing(x, z, c.ring)) hits.push(c.airspace);
    }
    return hits;
  }

  /**
   * P4.T5: nearest 2-D ring distance for advisory-tier geofence. Considers
   * any compiled airspace whose category matches `categories` (e.g. CTR /
   * TMA). Inside the ring → distance 0 and the id is reported.
   * Vertical extent is ignored (advisory ring is a horizontal proximity).
   * Military filter is intentionally bypassed (same reason as
   * airspacesAtUnfiltered).
   */
  nearestLateralRingDistance(x, z, categories) {
    const catSet = categories instanceof Set ? categories : new Set(categories);
    let best = Infinity;
    const insideIds = [];
    for (const c of this.compiled) {
      if (!catSet.has(c.airspace.category)) continue;
      if (pointInRing(x, z, c.ring)) {
        best = 0;
        insideIds.push(c.airspace.id);
        continue;
      }
      let dSq = Infinity;
      const ring = c.ring;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[j], b = ring[i];
        const s = pointToSegmentDistSq(x, z, a.x, a.z, b.x, b.z);
        if (s < dSq) dSq = s;
      }
      const d = Math.sqrt(dSq);
      if (d < best) best = d;
    }
    return { distanceM: best, insideIds };
  }

  /**
   * P4.T6: project the drone's velocity forward and return the first
   * airspace volume it will enter within `horizonS` seconds — or null
   * when the path stays clear. Currently-inside volumes are excluded so
   * the chip surfaces the *next* boundary the pilot will cross.
   *
   * Stepping is linear: each `stepS` window we move `vel * dt` and run a
   * 3-D point-in-volume test against each compiled airspace. At default
   * 0.5 s × 30 s × ~100 airspaces = 6 k point-in-ring checks per call —
   * cheap enough for the per-frame HUD update path.
   *
   * @param {{x:number,y:number,z:number}} pos
   * @param {{x:number,y:number,z:number}} vel  metres/second world frame
   * @param {number} horizonS
   * @param {number} stepS
   * @returns {{ airspace: object, etaS: number } | null}
   */
  predictNextEntry(pos, vel, horizonS = 30, stepS = 0.5) {
    const speed = Math.hypot(vel.x, vel.y, vel.z);
    if (speed < 5) return null;       // < 18 km/h: not "cruising toward"
    const currentIds = new Set();
    for (const c of this.compiled) {
      if (!this._isActive(c)) continue;
      if (pos.y < c.lower || pos.y > c.upper) continue;
      if (pointInRing(pos.x, pos.z, c.ring)) currentIds.add(c.airspace.id);
    }
    for (let t = stepS; t <= horizonS; t += stepS) {
      const x = pos.x + vel.x * t;
      const y = pos.y + vel.y * t;
      const z = pos.z + vel.z * t;
      for (const c of this.compiled) {
        if (!this._isActive(c)) continue;
        if (currentIds.has(c.airspace.id)) continue;
        const b = c.aabb;
        if (y < b.lower || y > b.upper ||
            x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
        if (pointInRing(x, z, c.ring)) {
          return { airspace: c.airspace, etaS: t };
        }
      }
    }
    return null;
  }

  /**
   * P4.T5: pulse the outline of authorisation-tier airspaces at 1 Hz so the
   * user has an obvious 3-D cue that the ceiling clamp is active. We toggle
   * topLine/botLine.visible on a 0.5 s on / 0.5 s off cycle for the supplied
   * id set; everything else is left alone. Passing an empty set clears the
   * effect (outlines restored to visible).
   */
  setGeofenceFlash(idSet) {
    const next = idSet instanceof Set ? idSet : new Set(idSet);
    const prev = this._geofenceFlashIds;
    // Called every substep (120 Hz) by the geofence host — skip the work
    // when the set hasn't actually changed.
    if (prev && prev.size === next.size) {
      let same = true;
      for (const id of next) { if (!prev.has(id)) { same = false; break; } }
      if (same) return;
    }
    // Restore outlines for ids that are no longer flashing.
    if (prev) {
      for (const id of prev) {
        if (next.has(id)) continue;
        const c = this._compiledById.get(id);
        if (!c) continue;
        const ud = c.mesh.userData;
        if (ud.topLine) ud.topLine.visible = true;
        if (ud.botLine) ud.botLine.visible = true;
      }
    }
    this._geofenceFlashIds = next;
    if (next.size === 0) this._geofenceFlashClock = 0;
  }

  tickGeofenceFlash(dt) {
    const ids = this._geofenceFlashIds;
    if (!ids || ids.size === 0) return;
    this._geofenceFlashClock = (this._geofenceFlashClock ?? 0) + dt;
    // 1 Hz square wave: visible 0–0.5 s, hidden 0.5–1.0 s.
    const on = (this._geofenceFlashClock % 1) < 0.5;
    for (const id of ids) {
      const c = this._compiledById.get(id);
      if (!c) continue;
      const ud = c.mesh.userData;
      if (ud.topLine) ud.topLine.visible = on;
      if (ud.botLine) ud.botLine.visible = on;
    }
  }

  /** Fly-to overview at 40 000 ft AMSL, framed to fit the volume. */
  /**
   * Place the aircraft `direction` from the airspace centroid, looking back
   * toward the centroid. `direction` is one of N / NE / E / SE / S / SW / W /
   * NW. Default "S" preserves prior behaviour (vantage south of the volume,
   * looking north).
   *
   *  Coordinate system reminder: +X = east, +Z = south, so "view from north"
   *  → drone z < centroid.z.
   */
  overviewVantage(id, cameraFovDeg = 70, direction = "S") {
    const c = this.compiled.find((x) => x.airspace.id === id);
    if (!c) return null;
    const cx = c.centroid.x;
    const cz = c.centroid.z;
    const rmax = ringMaxRadius(c.ring, cx, cz);
    const alt = 40_000 * FT_TO_M;
    const halfFov = (cameraFovDeg * Math.PI) / 180 / 2;
    const dist = Math.max((rmax * 1.2) / Math.tan(halfFov), rmax + 5000, 8000);

    // Unit offset (east-x, south-z) from centroid → drone position.
    const DIR_OFFSETS = {
      N:  [  0, -1],   // drone north of volume → -Z
      NE: [  1, -1],
      E:  [  1,  0],
      SE: [  1,  1],
      S:  [  0,  1],   // drone south → +Z (default)
      SW: [ -1,  1],
      W:  [ -1,  0],
      NW: [ -1, -1],
    };
    const d = DIR_OFFSETS[direction] ?? DIR_OFFSETS.S;
    const len = Math.hypot(d[0], d[1]) || 1;
    const ox = (d[0] / len) * dist;
    const oz = (d[1] / len) * dist;

    const x = cx + ox;
    const z = cz + oz;
    const midY = (c.lower + c.upper) / 2;
    // Yaw so the camera looks back at the centroid.
    const yaw = Math.atan2(-(cx - x), -(cz - z));
    const pitch = -Math.atan2(alt - midY, dist);
    return { x, y: alt, z, yaw, pitch, lookX: cx, lookZ: cz, direction };
  }

  /**
   * Scale labels by camera distance with a minimum on-screen size.
   *
   * P2.T8 — for regular (non-identify) labels: sort nearest-first, fade
   * with distance past FADE_START × MAX_RANGE, run a screen-space AABB
   * declutter and cap at MAX_VISIBLE so the country view stops being a
   * smear of overlapping sprites over Bangkok.
   */
  updateLabelScales(camera, renderer) {
    const camPos = camera.position;
    const hPx = renderer.domElement.clientHeight || 720;
    const wPx = renderer.domElement.clientWidth || 1280;
    const vFov = (camera.fov * Math.PI) / 180;
    const tanHalf = Math.tan(vFov / 2);
    const aspect = wPx / hPx;

    const scaleSprite = (sp, distRaw) => {
      const cw = sp.userData.canvasW || 512;
      const ch = sp.userData.canvasH || 64;
      const base = sp.userData.baseScale || 10;
      const dist = Math.max(distRaw, 800);
      const worldPerPx = (2 * tanHalf * dist) / hPx;
      const minPx = 14;
      const maxPx = 28;
      let s = base * THREE.MathUtils.clamp(dist / 18_000, 0.4, 1.4);
      const minS = (minPx * worldPerPx) / ch;
      const maxS = (maxPx * worldPerPx) / ch;
      s = THREE.MathUtils.clamp(s, minS, maxS);
      sp.scale.set(cw * s, ch * s, 1);
      return s;
    };

    // Identify sprites — unchanged: always visible, no declutter, no fade.
    for (const sp of this._identifySprites.values()) {
      const dist = sp.position.distanceTo(camPos);
      scaleSprite(sp, dist);
      sp.material.opacity = 1;
    }

    if (!this.labelsGroup.visible) return;

    const MAX_RANGE = 600_000;     // beyond this: hide
    const FADE_START = 0.55;        // fade kicks in past 55% of range
    const MAX_VISIBLE = 18;         // top-N closest survive declutter

    const ndc = new THREE.Vector3();
    const entries = [];
    for (const sp of this._labelSprites) {
      // B11.T10: focus mode — labels only for the kept set (containing ∪
      // current target ∪ highlighted), checked FIRST so focus wins over
      // both the military-hide rule below and the declutter cap/multiply
      // that runs later in the placement loop.
      if (this._focusKept) {
        const id = sp.userData.airspaceId;
        if (!this._focusKept.has(id) && !this._highlighted.has(id)) {
          sp.visible = false;
          continue;
        }
      }
      const owner = this._compiledById.get(sp.userData.airspaceId);
      // Hidden military airspace → label stays off.
      if (owner && !this._isActive(owner)) {
        sp.visible = false;
        continue;
      }
      const dist = sp.position.distanceTo(camPos);
      if (dist > MAX_RANGE) {
        sp.visible = false;
        continue;
      }
      ndc.copy(sp.position).project(camera);
      // Reject behind camera or far off-screen (allow small margin).
      if (ndc.z >= 1 || ndc.z <= -1 ||
          Math.abs(ndc.x) > 1.3 || Math.abs(ndc.y) > 1.3) {
        sp.visible = false;
        continue;
      }
      entries.push({ sp, dist, ndcX: ndc.x, ndcY: ndc.y });
    }
    entries.sort((a, b) => a.dist - b.dist);

    const placedBoxes = [];
    let placed = 0;
    for (const e of entries) {
      if (placed >= MAX_VISIBLE) {
        e.sp.visible = false;
        continue;
      }
      const s = scaleSprite(e.sp, e.dist);
      const ch = e.sp.userData.canvasH || 64;
      const cw = e.sp.userData.canvasW || 512;
      // Convert world-space sprite extents → NDC half-extents.
      const worldH = ch * s;
      const worldW = cw * s;
      const halfNdcY = worldH / (2 * tanHalf * Math.max(e.dist, 800));
      const halfNdcX = worldW / (2 * tanHalf * Math.max(e.dist, 800) * aspect);
      const box = {
        minX: e.ndcX - halfNdcX, maxX: e.ndcX + halfNdcX,
        minY: e.ndcY - halfNdcY, maxY: e.ndcY + halfNdcY,
      };
      let overlap = false;
      for (const b of placedBoxes) {
        if (box.minX > b.maxX || box.maxX < b.minX) continue;
        if (box.minY > b.maxY || box.maxY < b.minY) continue;
        overlap = true;
        break;
      }
      if (overlap) {
        e.sp.visible = false;
        continue;
      }
      // Distance fade: full opacity until FADE_START, linear to 0 at MAX_RANGE.
      const fadeT = THREE.MathUtils.clamp(
        (e.dist / MAX_RANGE - FADE_START) / (1 - FADE_START),
        0,
        1,
      );
      e.sp.material.opacity = 1 - fadeT;
      e.sp.visible = true;
      placedBoxes.push(box);
      placed++;
    }
  }
}
