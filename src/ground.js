// ground.js — dynamic tile ground that follows the drone for higher detail.
// Tiles are drawn in the browser from bundled data (proceduralTile.js) unless
// the user supplies their own XYZ service (basemap.js, ADR-0003).
import * as THREE from "three";
import {
  geoToWorld, worldToGeo,
  lonToTileX, latToTileY, tileXToLon, tileYToLat,
} from "./coords.js";
import { elevationAt } from "./terrain.js";
import { getBasemapSettings, onBasemapChange, tileUrl } from "./basemap.js";
import { drawTile, queueTile } from "./proceduralTile.js";

const GROUND_TILE_PX = 256;
const MINIMAP_TILE_PX = 128;

// The minimap underlay draws an 11×11 (=121) tile grid each frame
// (tileRadius 5 in _drawMapUnderlay). The cache MUST hold more than that
// working set, or every tile load evicts a still-visible tile (FIFO),
// the visible subset rotates frame-to-frame, and the radar flickers.
// 256 covers the 121-tile window plus panning headroom (~16 MB at 128 px).
const MINIMAP_TILE_CACHE_MAX = 256;

// B10.T2 terrain relief — tile grid segmentation for CPU displacement at
// build time. The visual mesh samples the same elevationAt() bilinear grid
// that crawlers / shadow blobs / AGL use, so entities and ground agree
// exactly. z11 detail tile ≈ 19.6 km → ~815 m/quad at 24 segs (matches the
// 30″ ≈ 925 m bake); z9 base tile ≈ 78 km → ~3.2 km/quad background relief.
// Shared tile edges sample identical world coordinates → bilinear
// continuity → no cracks between same-zoom neighbours.
const SEGS_DETAIL = 24;
const SEGS_BASE = 24;

// B11.T13 hillshade — central-difference sample delta in DEGREES, matched to
// data/terrain.json's DEM cell size (dLat = dLon = 0.008333333333333333, a
// 30 arc-sec grid — see terrain.json "dLat"/"dLon"). Sampling at exactly one
// DEM cell means each central-difference pair straddles real, independent
// grid samples rather than interpolating within the same bilinear cell
// (which would flatten the gradient toward zero at sub-cell deltas).
const SHADE_DELTA_DEG = 1 / 120; // 0.008333... deg ≈ 30 arc-sec, matches terrain.json

// Sun direction for the hillshade normal dot-product — NW-from-above, so
// NW-facing slopes (uphill toward the sun) read brighter than SE-facing
// slopes. Normalized once at module load (not per-vertex).
const SUN_NW = new THREE.Vector3(-0.5, 0.8, -0.5).normalize();

// Scratch vectors reused across every vertex of every tile build — no
// per-vertex allocation (matches the daynight.js module-scratch idiom).
const _shadeN = new THREE.Vector3();

// B10.T6 water shimmer — ONE uniforms object shared by every tile material
// (uTime ticked once per frame from the main loop via tickWater; uWaterOn is
// the runtime gate — toggling never recompiles, the uGlowOn precedent).
const WATER_UNIFORMS = {
  uTime:    { value: 0 },
  uWaterOn: { value: 1 },
};

// Fragment chunk: on sea fragments (aSea=1 from the T2 displacement loop) mix
// the texel toward deep Gulf blue and add two crossing sine-band brightness
// modulations (combined amplitude ≤ 0.05, periods ~80 m and ~210 m, scrolled
// by uTime). Land fragments (vSea=0) and uWaterOn=0 take the early-out —
// output mathematically identical to pre-B10.
const WATER_FRAG_CODE = `
{
  float sea = vSea * uWaterOn;
  if (sea > 0.001) {
    vec3 deep = vec3(0.012, 0.10, 0.26);
    diffuseColor.rgb = mix(diffuseColor.rgb, deep, 0.45 * sea);
    float b1 = sin(dot(vWaterWorld.xz, vec2(0.55, 0.83)) * 0.0785 + uTime * 0.9);
    float b2 = sin(dot(vWaterWorld.xz, vec2(0.91, -0.41)) * 0.0299 - uTime * 0.45);
    diffuseColor.rgb *= 1.0 + (b1 * 0.03 + b2 * 0.02) * sea;
  }
}`;

// onBeforeCompile injector for tile materials. customProgramCacheKey is a
// CONSTANT string for all tiles (B8.T9 lesson) → exactly one extra shader
// program per map-state instead of one per material.
function applyWaterShader(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = WATER_UNIFORMS.uTime;
    shader.uniforms.uWaterOn = WATER_UNIFORMS.uWaterOn;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>",
        "#include <common>\nattribute float aSea;\nvarying float vSea;\nvarying vec3 vWaterWorld;")
      .replace("#include <begin_vertex>",
        "#include <begin_vertex>\n\tvSea = aSea;\n\tvWaterWorld = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>",
        "#include <common>\nvarying float vSea;\nvarying vec3 vWaterWorld;\nuniform float uTime;\nuniform float uWaterOn;")
      .replace("#include <map_fragment>",
        "#include <map_fragment>\n" + WATER_FRAG_CODE);
  };
  mat.customProgramCacheKey = () => "groundtile-water1";
  return mat;
}

// B11.T13 hillshade — pure function of (lat, lon) only, via the shared
// elevationAt() grid. Deliberately takes NO tile-local state (no mesh
// center, no tile x/y/z) so two neighbouring tiles sampling the same
// boundary lat/lon always compute the identical normal and shade — this is
// what makes shading seam-continuous across tile edges by construction,
// not by post-hoc blending.
//
// Central differences at ±SHADE_DELTA_DEG (one DEM cell) in lat and lon;
// geo deltas are converted to METRES via geoToWorld — the same projection
// every other distance in this module already goes through — so the
// gradient (dz/dx, dz/dz) is in metres-of-rise per metre-of-run, matching
// the rest of the codebase's unit convention.
function computeShade(lat, lon) {
  const eE = elevationAt(lat, lon + SHADE_DELTA_DEG);
  const eW = elevationAt(lat, lon - SHADE_DELTA_DEG);
  const eN = elevationAt(lat + SHADE_DELTA_DEG, lon);
  const eS = elevationAt(lat - SHADE_DELTA_DEG, lon);

  // Metres-per-degree at this latitude, via the same equirectangular
  // projection geoToWorld uses (dLon scaled by cos(lat_ref); dLat constant).
  // Two geoToWorld() calls straddling the center give exact run distances.
  const wE = geoToWorld(lat, lon + SHADE_DELTA_DEG);
  const wW = geoToWorld(lat, lon - SHADE_DELTA_DEG);
  const wN = geoToWorld(lat + SHADE_DELTA_DEG, lon);
  const wS = geoToWorld(lat - SHADE_DELTA_DEG, lon);
  const runX = wE.x - wW.x;   // metres spanned by the lon± pair (east-west)
  const runZ = wS.z - wN.z;   // metres spanned by the lat± pair (north-south)

  // Central-difference slope. World Z is south-positive (coords.js), so
  // "dz/dz" here is elevation-change per metre of world-Z run: (S - N)/runZ
  // matches the (east - west)/runX convention (later sample minus earlier
  // sample, divided by the run in the same direction the world axis grows).
  const dzdx = (eE - eW) / runX;
  const dzdz = (eS - eN) / runZ;

  // Heightfield normal: negative gradient components, unit-length. THREE's
  // Vector3.normalize() no-ops safely on the eC==flat, dzdx=dzdz=0 case
  // (returns (0,1,0) exactly since x=0,z=0 already normalized).
  _shadeN.set(-dzdx, 1, -dzdz).normalize();

  const raw = 0.75 + 0.4 * _shadeN.dot(SUN_NW);
  return raw < 0.75 ? 0.75 : raw > 1.15 ? 1.15 : raw;
}

export class DynamicGround {
  /**
   * @param {object} opts
   * @param {number} opts.baseZoom — wide underlay (lower detail)
   * @param {number} opts.detailZoom — tiles centred on drone (higher detail)
   * @param {number} opts.baseRange — ±N base tiles around drone
   * @param {number} opts.detailRange — ±N detail tiles around drone
   */
  constructor({ baseZoom = 9, detailZoom = 11, baseRange = 3, detailRange = 2 } = {}) {
    this.baseZoom = baseZoom;
    this.detailZoom = detailZoom;
    this.baseRange = baseRange;
    this.detailRange = detailRange;
    this.group = new THREE.Group();
    this._tiles = new Map(); // key "z/x/y" → mesh
    this._loader = new THREE.TextureLoader();
    this._loader.setCrossOrigin("anonymous");
    this._lastDetail = { tx: NaN, ty: NaN };
    this._lastBase = { tx: NaN, ty: NaN };
    this._fallbackPlane = null;
    this.qualityMode = "med";   // matches the default args
    this._autoApplied = null;
    // B10.T2: kuson.grounddetail.v1.terrain — main.js sets this from
    // persistence before any tiles build. OFF ⇒ 1×1 flat tiles,
    // byte-identical to pre-B10 geometry.
    this.terrainEnabled = true;
    // B11.T13: kuson.grounddetail.v1.terrainShade — main.js sets this from
    // persistence before any tiles build. OFF ⇒ HARD PARITY with pre-T13:
    // no vertex-color attribute allocated, no extra elevationAt() calls, no
    // vertexColors flag on the material (see _buildMesh's segs>1 branch).
    this.terrainShadeEnabled = true;
    this._lastWorld = null;     // last updateAround() position, for rebuilds
    this._template = getBasemapSettings().tileUrl;
    onBasemapChange(({ tileUrl: next }) => {
      if (next === this._template) return;   // attribution-only edit
      this._template = next;
      this._rebuildTiles();
    });
  }

  /** Available presets — exposed for the Settings UI. */
  static qualityPresets() {
    return {
      // Betterment-2 P4.T2 (E3 "ground doesn't look detailed"): bump the
      // default Medium detail tiles z11→z12 for crisper streets/coastline.
      low:   { baseZoom: 8,  detailZoom: 10, baseRange: 2, detailRange: 2 },
      med:   { baseZoom: 9,  detailZoom: 12, baseRange: 3, detailRange: 2 },
      high:  { baseZoom: 10, detailZoom: 12, baseRange: 3, detailRange: 3 },
      ultra: { baseZoom: 10, detailZoom: 13, baseRange: 4, detailRange: 4 },
    };
  }

  _dropTile(k, entry) {
    this.group.remove(entry.mesh);
    entry.mesh.geometry.dispose();
    entry.mesh.material.userData.disposed = true;   // cancels a pending texture
    if (entry.mesh.material.map) entry.mesh.material.map.dispose();
    entry.mesh.material.dispose();
    this._tiles.delete(k);
  }

  _applyTexture(mat, x, y, z) {
    const apply = (t) => {
      if (mat.userData.disposed) { t.dispose(); return; }
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      mat.map = t;
      mat.color.setHex(0xffffff);
      mat.needsUpdate = true;
    };
    const drawLocally = () => queueTile(() => {
      if (!mat.userData.disposed) {
        apply(new THREE.CanvasTexture(drawTile(x, y, z, GROUND_TILE_PX)));
      }
    });
    if (!this._template) { drawLocally(); return; }
    this._loader.load(tileUrl(this._template, x, y, z), apply, undefined, drawLocally);
  }

  _clearTiles() {
    for (const [k, entry] of this._tiles) this._dropTile(k, entry);
    this._lastBase = { tx: NaN, ty: NaN };
    this._lastDetail = { tx: NaN, ty: NaN };
  }

  /** Apply a quality preset by name (low/med/high/ultra/auto). */
  setQuality(modeName) {
    this.qualityMode = modeName;
    if (modeName === "auto") return;     // auto picks per-altitude inside setAltitude
    const presets = DynamicGround.qualityPresets();
    const next = presets[modeName] ?? presets.med;
    Object.assign(this, next);
    this._clearTiles();
  }

  /** AUTO mode hook: switch detail by altitude. */
  setAltitude(meters) {
    if (this.qualityMode !== "auto") return;
    const target = meters < 500 ? "high"
                 : meters < 3000 ? "med"
                 : "low";
    if (this._autoApplied === target) return;
    this._autoApplied = target;
    const presets = DynamicGround.qualityPresets();
    Object.assign(this, presets[target]);
    this._clearTiles();
  }

  _key(z, x, y) {
    return `${z}/${x}/${y}`;
  }

  _buildMesh(x, y, z) {
    const lonW = tileXToLon(x, z);
    const lonE = tileXToLon(x + 1, z);
    const latN = tileYToLat(y, z);
    const latS = tileYToLat(y + 1, z);
    const nw = geoToWorld(latN, lonW);
    const se = geoToWorld(latS, lonE);
    const width = se.x - nw.x;
    const height = se.z - nw.z;
    const cx = (nw.x + se.x) / 2;
    const cz = (nw.z + se.z) / 2;

    const isDetail = z === this.detailZoom;
    const segs = this.terrainEnabled ? (isDetail ? SEGS_DETAIL : SEGS_BASE) : 1;
    const geo = segs > 1
      ? new THREE.PlaneGeometry(width, height, segs, segs)
      : new THREE.PlaneGeometry(width, height);
    geo.rotateX(-Math.PI / 2);

    // B11.T13: HARD PARITY — this flag is read once per tile build; when
    // false, the shade branch below never runs (no attribute allocation, no
    // extra elevationAt() calls beyond the existing displacement sample).
    const shadeOn = segs > 1 && this.terrainShadeEnabled;
    if (segs > 1) {
      // CPU displacement: vertex local + mesh centre → geo → elevation.
      // Before loadTerrain resolves elevationAt returns 0 (flat tiles);
      // onTerrainReady() rebuilds the live set once when the grid arrives.
      const pos = geo.attributes.position;
      const n = pos.count;
      const sea = new Float32Array(n);
      // B11.T13: r=g=b=shade per vertex, gated by shadeOn (see computeShade —
      // pure fn of lat/lon via the shared elevation grid, so seam-continuous
      // across tile boundaries by construction).
      const shade = shadeOn ? new Float32Array(n * 3) : null;
      for (let i = 0; i < n; i++) {
        const g = worldToGeo(pos.getX(i) + cx, pos.getZ(i) + cz);
        const elev = elevationAt(g.lat, g.lon);
        pos.setY(i, elev);
        sea[i] = elev <= 0.5 ? 1.0 : 0.0;   // consumed by the water shader (B10.T6)
        if (shadeOn) {
          const s = computeShade(g.lat, g.lon);
          const j = i * 3;
          shade[j] = s; shade[j + 1] = s; shade[j + 2] = s;
        }
      }
      geo.setAttribute("aSea", new THREE.BufferAttribute(sea, 1));
      if (shadeOn) geo.setAttribute("color", new THREE.BufferAttribute(shade, 3));
      geo.computeVertexNormals();
    }
    const mat = new THREE.MeshBasicMaterial({
      // Deep-ocean placeholder while the tile texture streams in (was a dark
      // green that flashed over water); replaced by the texture on load.
      color: 0x10416e,
      depthWrite: true,
      depthTest: true,
      polygonOffset: isDetail,
      polygonOffsetFactor: isDetail ? -2 : 0,
      polygonOffsetUnits: isDetail ? -2 : 0,
      // B11.T13: only tiles that actually carry a "color" vertex attribute
      // opt into vertexColors — off-tiles (shadeOn false) get no flag, so
      // their material is bit-for-bit the pre-T13 MeshBasicMaterial config.
      // No material pool exists in this file (each tile already owns a
      // dedicated material instance — see _buildMesh), so shaded/unshaded
      // tiles trivially never share a material; this flag is the only
      // material-side change the toggle makes.
      ...(shadeOn ? { vertexColors: true } : {}),
    });
    // B10.T6: sea-shimmer inject (gated by uWaterOn + the aSea attribute;
    // tiles without aSea — terrain OFF — read attribute default 0 = land).
    applyWaterShader(mat);
    const mesh = new THREE.Mesh(geo, mat);
    const meshY = isDetail ? 0.4 : 0;
    mesh.position.set(cx, meshY, cz);
    mesh.renderOrder = isDetail ? 2 : 0;

    this._applyTexture(mat, x, y, z);

    return mesh;
  }

  _ensureTile(z, x, y) {
    const k = this._key(z, x, y);
    if (this._tiles.has(k)) return;
    const mesh = this._buildMesh(x, y, z);
    this._tiles.set(k, { mesh, z, x, y });
    this.group.add(mesh);
  }

  /** Wide colour fallback under tiles — follows the drone. */
  setFallbackPlane(mesh) {
    this._fallbackPlane = mesh;
  }

  /**
   * B10.T2: called by main.js once loadTerrain resolves. Tiles built before
   * the grid arrived displaced to elevation 0 (flat) — drop and rebuild the
   * live set once; tiles built after readiness displace at build time.
   */
  onTerrainReady() {
    this._rebuildTiles();
  }

  /** B10.T2: terrain relief toggle (kuson.grounddetail.v1.terrain). */
  setTerrainEnabled(on) {
    on = !!on;
    if (on === this.terrainEnabled) return;
    this.terrainEnabled = on;
    this._rebuildTiles();
  }

  /** B11.T13: hillshade toggle (kuson.grounddetail.v1.terrainShade). Same
   *  shape as setTerrainEnabled — a rebuild is required because the shade
   *  values are baked into a vertex-color BufferAttribute at build time. */
  setTerrainShadeEnabled(on) {
    on = !!on;
    if (on === this.terrainShadeEnabled) return;
    this.terrainShadeEnabled = on;
    this._rebuildTiles();
  }

  /**
   * B10.T6: advance the shared water clock — called once per frame from the
   * main loop, so the shimmer scrolls only while the tab actually renders.
   */
  tickWater(dt) {
    WATER_UNIFORMS.uTime.value += dt;
  }

  /** B10.T6: water shimmer toggle (kuson.grounddetail.v1.water). Uniform
   *  gate only — no rebuild, no recompile (uGlowOn precedent). */
  setWaterEnabled(on) {
    WATER_UNIFORMS.uWaterOn.value = on ? 1 : 0;
  }

  _rebuildTiles() {
    this._clearTiles();
    if (this._lastWorld) this.updateAround(this._lastWorld.x, this._lastWorld.z);
  }

  _pruneZoom(zoom, centerTx, centerTy, range) {
    const keep = new Set();
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        keep.add(this._key(zoom, centerTx + dx, centerTy + dy));
      }
    }
    for (const [k, entry] of this._tiles) {
      if (entry.z !== zoom) continue;
      if (keep.has(k)) continue;
      this._dropTile(k, entry);
    }
  }

  /** Call each frame (or when drone moves > half a tile). */
  updateAround(worldX, worldZ) {
    // Teleport-NaN root cause (state_TODO §3): a runaway/staged teleport can
    // hand this a non-finite position, or one so far north/south that
    // |lat| > 90° — outside the Web-Mercator domain, where latToTileY()'s
    // Math.log(tan+sec) goes NaN. Those NaN tile indices used to flow into
    // _buildMesh → tileYToLat(NaN) → NaN plane width/height →
    // new THREE.PlaneGeometry(NaN, …) → THREE spamming
    // "computeBoundingSphere(): Computed radius is NaN" on every rendered
    // frame (and, once the elevation grid was loaded, elevationAt(NaN, NaN)
    // baking NaN vertex heights too). Guard BEFORE any state is touched:
    // keep the current tile set and leave _lastWorld/_lastBase/_lastDetail
    // alone, so the first sane position afterwards refreshes normally. For
    // every position the tile pyramid can actually represent, the flow below
    // is unchanged.
    if (!Number.isFinite(worldX) || !Number.isFinite(worldZ)) return;
    const geo = worldToGeo(worldX, worldZ);
    const btx = lonToTileX(geo.lon, this.baseZoom);
    const bty = latToTileY(geo.lat, this.baseZoom);
    const dtx = lonToTileX(geo.lon, this.detailZoom);
    const dty = latToTileY(geo.lat, this.detailZoom);
    if (!Number.isFinite(btx) || !Number.isFinite(bty) ||
        !Number.isFinite(dtx) || !Number.isFinite(dty)) return;

    if (this._lastWorld) { this._lastWorld.x = worldX; this._lastWorld.z = worldZ; }
    else this._lastWorld = { x: worldX, z: worldZ };

    if (this._fallbackPlane) {
      this._fallbackPlane.position.set(worldX, -8, worldZ);
    }

    if (btx !== this._lastBase.tx || bty !== this._lastBase.ty) {
      this._lastBase = { tx: btx, ty: bty };
      for (let dy = -this.baseRange; dy <= this.baseRange; dy++) {
        for (let dx = -this.baseRange; dx <= this.baseRange; dx++) {
          this._ensureTile(this.baseZoom, btx + dx, bty + dy);
        }
      }
      this._pruneZoom(this.baseZoom, btx, bty, this.baseRange);
    }

    if (dtx === this._lastDetail.tx && dty === this._lastDetail.ty) return;
    this._lastDetail = { tx: dtx, ty: dty };

    for (let dy = -this.detailRange; dy <= this.detailRange; dy++) {
      for (let dx = -this.detailRange; dx <= this.detailRange; dx++) {
        this._ensureTile(this.detailZoom, dtx + dx, dty + dy);
      }
    }
    this._pruneZoom(this.detailZoom, dtx, dty, this.detailRange);
  }
}

/** Basemap tiles for 2D canvas use (minimap underlay). */
export class MinimapTileCache {
  constructor(zoom = 7) {
    this.zoom = zoom;
    this._cache = new Map();
    this._pending = new Set();
    this._generation = 0;
    let template = getBasemapSettings().tileUrl;
    onBasemapChange(({ tileUrl: next }) => {
      if (next === template) return;
      template = next;
      this._generation++;
      this._cache.clear();
      this._pending.clear();
    });
  }

  _key(x, y) {
    return `${x},${y}`;
  }

  getTile(x, y) {
    const k = this._key(x, y);
    if (this._cache.has(k)) return this._cache.get(k);
    if (this._pending.has(k)) return null;

    const z = this.zoom;
    const generation = this._generation;
    const store = (tile) => {
      if (generation !== this._generation) return;
      this._pending.delete(k);
      this._cache.set(k, tile);
      while (this._cache.size > MINIMAP_TILE_CACHE_MAX) {
        this._cache.delete(this._cache.keys().next().value);
      }
    };
    const drawLocally = () => queueTile(() => {
      if (generation === this._generation) store(drawTile(x, y, z, MINIMAP_TILE_PX));
    });

    this._pending.add(k);
    const { tileUrl: template } = getBasemapSettings();
    if (!template) {
      drawLocally();
      return null;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => store(img);
    img.onerror = drawLocally;
    img.src = tileUrl(template, x, y, z);
    return null;
  }
}
