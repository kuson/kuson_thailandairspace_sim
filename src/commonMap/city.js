// commonMap/city.js — a city of the common map under the aircraft.
//
// The map's own Stage draws it, in its own scene and its own metres, just
// before the simulator's scene and into the same picture and depth, so hills,
// airspace and aircraft stand in front of or behind buildings as they should.
// Stage normally makes a renderer of its own; here it is given ours.
import * as THREE from "three";
import { elevationAt, setLevelArea } from "../terrain.js";
import { geoToWorld, worldToGeo } from "../coords.js";

const OPEN = 26000, CLOSE = 34000, CEILING = 16000; // metres from the city's rectangle, and above the ground
const M4 = new THREE.Matrix4(), V = new THREE.Vector3();

export class CityLayer {
  constructor(map, renderer) { this.map = map; this.r = renderer; this.open = null; this.list = map.cities.map((c) => { const [lon, lat, mx, my] = c.o, o = geoToWorld(lat, lon), sx = (geoToWorld(lat, lon + 1).x - o.x) / mx, sz = (o.z - geoToWorld(lat + 1, lon).z) / my, [x0, y0, x1, y1] = c.rect; return { ...c, base: c.base, at: o, sx, sz, box: { x0: o.x + x0 * sx, x1: o.x + x1 * sx, z0: o.z - y1 * sz, z1: o.z - y0 * sz } }; }); }

  away(c, x, z) { const b = c.box; return Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1)); }
  near(x, z) { let best = null; for (const c of this.list) { const d = this.away(c, x, z); if (!best || d < best.d) best = { c, d }; } return best; }

  async modules() {
    return (this.mods ??= (async () => {
      const b = `${this.map.base}src/world/`, [stage, mats, furniture, solids, rain, physics, net] = await Promise.all(["stage", "materials", "furniture", "solids", "rain", "physics", "network"].map((f) => import(`${b}${f}.js`)));
      return { stage, mats, furniture, solids, rain, physics, net };
    })());
  }

  /** What Stage's constructor does, without a second renderer and canvas. */
  async makeStage() {
    const { stage, mats, furniture, solids, rain, physics, net } = await this.modules(), s = Object.create(stage.Stage.prototype);
    s.renderer = this.r; s.scene = new THREE.Scene(); s.scene.fog = new THREE.FogExp2("#bcd", 0.00005); s.camera = new THREE.PerspectiveCamera(); s.camera.matrixAutoUpdate = false; s.camera.matrixWorldAutoUpdate = false;
    s.sky = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 20), mats.skyMaterial()); s.sun = new THREE.DirectionalLight("#fff", 3); s.hemi = new THREE.HemisphereLight("#bcd", "#776", 0.6); s.scene.add(s.sun, s.sun.target, s.hemi);
    s.sun.castShadow = true; s.sun.shadow.mapSize.set(2048, 2048);
    s.pmrem = new THREE.PMREMGenerator(this.r); s.tier = 1; s.close = false; s.focus = new THREE.Vector3(); s.chunks = new Map(); s.cells = new Map(); s.net = new net.Net(); s.jobs = new Map(); s.jobId = 0; s.busy = 0; s.far = new THREE.Group(); s.near = new THREE.Group(); s.scene.add(s.far, s.near);
    s.furniture = new furniture.Furniture(s.scene); s.things = new solids.Solids(); s.rain = new rain.Rain(s.scene); s.wx = physics.WEATHER.clear; s.time = { day: 1, min: 720 }; s.shadowKey = ""; s.onCell = null; s.U = mats.U;
    // level ground that only marks the depth: the map paints its ground without one
    s.floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ colorWrite: false })); s.floor.renderOrder = -50; s.floor.frustumCulled = false; s.scene.add(s.floor);
    return s;
  }

  async load(c) {
    this.wanted = c.id; this.busy = true; const ok = () => this.wanted === c.id;
    try {
      const s = (this.stage ??= await this.makeStage()); if (!ok()) return;
      // one worker file per page address: for a map on another site the browser wants a local starter
      const base = this.map.base + c.base; const y = Math.max(1, elevationAt(worldToGeo(c.at.x, c.at.z).lat, worldToGeo(c.at.x, c.at.z).lon)); this.ground = y;
      const p = worldToGeo(this.x, this.z); void p; s.start = this.local(c, this.x, this.z);
      const done = s.load({ id: c.id, base }); c.failed = false; await until(() => s.rect && s.mask, done); if (!ok()) return;
      const [x0, y0, x1, y1] = s.rect; s.floor.scale.set(x1 - x0, 1, y1 - y0); s.floor.position.set((x0 + x1) / 2, -0.06, -(y0 + y1) / 2); s.chunkAt(0, 0);
      await done; if (!ok()) return; this.open = c; setLevelArea({ ...c.box, y }); this.clock = null; this.onOpen?.(c);
    } catch (e) { c.failed = true; console.warn(`[common map] ${c.id}`, e); } finally { this.busy = false; }
  }
  drop() { this.wanted = null; if (this.open) { this.open = null; setLevelArea(null); this.onOpen?.(null); } this.stage?.clear(); }
  local(c, x, z) { return [(x - c.at.x) / c.sx, -(z - c.at.z) / c.sz]; }

  /** Chooses the city; call a few times a second. */
  choose(x, z, alt, on) {
    this.x = x; this.z = z; if (this.busy) return; const n = this.near(x, z); const cur = this.open;
    if (cur && (!on || this.away(cur, x, z) > CLOSE || alt > CEILING * 1.25 || (n.c !== cur && n.d < 1000))) { this.drop(); return; }
    if (!cur && on && n && n.d < OPEN && alt < CEILING && !n.c.failed) this.load(n.c);
  }

  /** Draws the city first; the simulator's scene follows on top without clearing. */
  render(camera, { day, min, dt, t }) {
    const c = this.open, s = this.stage, r = this.r; if (!c) return false;
    const cam = s.camera; M4.makeScale(1 / c.sx, 1, 1 / c.sz).setPosition(-c.at.x / c.sx, -this.ground, -c.at.z / c.sz);
    camera.updateMatrixWorld(); cam.matrixWorld.multiplyMatrices(M4, camera.matrixWorld); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); cam.projectionMatrix.copy(camera.projectionMatrix); cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse); cam.near = camera.near; cam.far = camera.far; cam.fov = camera.fov; cam.aspect = camera.aspect; cam.position.setFromMatrixPosition(cam.matrixWorld); cam.updateMatrixWorld = () => {}; cam.updateWorldMatrix = () => {};
    const alt = Math.max(0.5, cam.position.y), low = alt < 420; cam.getWorldDirection = (v) => v.setFromMatrixColumn(cam.matrixWorld, 2).normalize().negate();
    s.focus.copy(cam.position).addScaledVector(cam.getWorldDirection(V), Math.min(1800, alt * 0.9)).setY(0);
    const clock = `${day}|${Math.round(min / 4)}`; if (clock !== this.clock) { this.clock = clock; s.setTime(day, min); }
    s.U.uTime.value = t; s.scene.fog.density = THREE.MathUtils.lerp(0.00007, 0.000026, Math.min(1, alt / 2500));
    for (const q of s.chunks.values()) if (q.mesh) { const d = Math.hypot(Math.max(q.rect[0] - cam.position.x, 0, cam.position.x - q.rect[2]), Math.max(q.rect[1] + cam.position.z, 0, -cam.position.z - q.rect[3])), D = Math.hypot(d, alt * 0.6); q.mesh.geometry.setDrawRange(0, q.marks[D > 7500 ? 0 : D > 3800 ? 1 : 2]); q.mesh.castShadow = d < (low ? 900 : 3000); }
    for (const o of s.groves ?? []) { const d = Math.hypot(o.userData.cx - cam.position.x, o.userData.cy + cam.position.z, alt * 0.8); o.geometry.instanceCount = Math.round(o.userData.n * Math.min(1, Math.max(0.05, 2600 / d))); o.visible = d < 12000; }
    if (alt < 320) s.detail(cam.position.x, -cam.position.z, 230); else if (s.cells.size) s.detail(0, 0, 0);
    s.shadows(alt); s.furniture.frame(cam, dt, t, min, s.U.uNight.value); s.lamps();
    const tm = r.toneMapping, ex = r.toneMappingExposure; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = THREE.MathUtils.lerp(0.95, 1.15, s.U.uNight.value); r.shadowMap.enabled = true;
    try { r.render(s.scene, cam); } finally { r.toneMapping = tm; r.toneMappingExposure = ex; r.shadowMap.enabled = false; }
    return true;
  }
}
async function until(ok, stop) { let over = false; stop.then(() => (over = true), () => (over = true)); while (!ok() && !over) await new Promise((r) => setTimeout(r, 30)); if (!ok()) await stop; }
