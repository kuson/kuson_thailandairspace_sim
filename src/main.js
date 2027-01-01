// main.js — entry point: scene, ground tiles, drone, airspaces, UI loop.
import * as THREE from "three";
import { Drone } from "./drone.js";
import { AirspaceLayer, setVolumeGlow } from "./airspace.js";
import { UI } from "./ui.js";
import { loadTerrain, elevationAt } from "./terrain.js";
import { DynamicGround } from "./ground.js";
import { mountBasemapField } from "./basemapField.js";
import { enableOffline } from "./offline.js";
import { FlyToController } from "./flyto.js";
import { FlightHistory, HISTORY_EVENT_TYPES } from "./flightHistory.js";
import { EasyMode, FlightMode } from "./modes.js";
import { pickAirspacesAlongRay } from "./identify.js";
import { getStartLocation } from "./geolocation.js";
import { geoToWorld, worldToGeo, ORIGIN } from "./coords.js";
import { TourGuide } from "./tourGuide.js";
import { installSky, updateSky } from "./sky.js";
import { installCityBeacons } from "./cities.js";
import { installProvinceLines } from "./provinces.js";
import { installAirportBeacons } from "./airports.js";
import { installRangeRings } from "./rangeRings.js";
import * as declutter from "./declutter.js";
import { getGroundDetailSettings, setGroundDetailSettings } from "./groundSettings.js";
import { LiveFlightsLayer } from "./liveFlights.js";
import { getLiveFlightsSettings, setLiveFlightsSettings, enrichmentAllowed } from "./flightSources.js";
import { setEnrichmentEnabled } from "./flightEnrich.js";
import { createPathHeatmapModule, getPathHeatmapSettings, setPathHeatmapSettings } from "./pathHeatmap/index.js";
import { FollowController } from "./followController.js";
import { RigidBody, QuadrotorModel, FixedWingModel } from "./physics.js";
import { SimMode, SimModeMachine } from "./simMode.js";
import { simState } from "./simState.js";
import * as ceilings from "./ceilings.js";
import { installDebugOverlay } from "./debugOverlay.js";
import { GameMode } from "./game/gameMode.js";
import { AtcRadio } from "./game/atc.js";
import { UfoLayer } from "./game/ufo.js";
import { CrawlerLayer } from "./game/crawlers.js";
import { TypingChallenge } from "./game/typing.js";
import { Tutorial } from "./game/tutorial.js";
import { AimMode } from "./game/aim.js";
import { Weapons } from "./game/weapons.js";
import { alerts, AlertTier } from "./alerts.js";
import { installStartScreen } from "./startScreen.js";
import { installAudio } from "./audio.js";
import { makeShadowBlob } from "./game/shadows.js";
import { installCityLights } from "./cityLights.js";
import { installNightSky } from "./nightSky.js";
import { installDayNight, getDayNightSettings, setDayNightSettings } from "./daynight.js";
import * as uiPrefs from "./uiPrefs.js";
import { installDock, mountMapField } from "./dock.js";
import { installTurntable, saveAircraft, savedAircraft } from "./hangar.js";
import { makeEnvironment, setNight } from "./aircraft/index.js";
import { installCommonMap } from "./commonMap/index.js";
import { installGfx, getGfxSettings } from "./gfx.js";
import * as appMode from "./appMode.js";
import * as uiProfiles from "./uiProfiles.js";
import * as inputGuard from "./inputGuard.js";
import { tier, GATED } from "./tier.js";
import { openUnlockCard, UNLOCK_COPY, statusFor } from "./unlockCard.js";

// B7.T9: build the start-screen overlay immediately (before bootstrap runs).
// Failure-safe: if construction throws, stub methods are returned and dismissed
// is true so nothing blocks the sim.
const startScreen = installStartScreen();

const scene = new THREE.Scene();
// Shared sun direction — the Sky shader, the sun-disc sprite, and the
// DirectionalLight all read from this so lighting matches the sky.
const SUN_DIR = new THREE.Vector3(0.5, 1.0, 0.4).normalize();
const skyRig = installSky(scene, undefined, SUN_DIR);
// Horizon haze hard-coded to match Sky shader output at ~10° above horizon.
// fog.far is lerped per-frame in the render loop based on altitude (P2.T2).
const FOG_NEAR_BASE = 30_000;
const FOG_FAR_BASE  = 250_000;
// Bluer horizon haze (was 0xc8d4dc grey-blue) so distant terrain melts into a
// sky-blue band instead of a flat grey one. Matches the richer Sky dome.
scene.fog = new THREE.Fog(0xa6cdee, FOG_NEAR_BASE, FOG_FAR_BASE);

const camera = new THREE.PerspectiveCamera(
  70,
  window.innerWidth / window.innerHeight,
  0.15,            // the small drone flies a metre ahead; the depth is logarithmic
  600_000
);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  logarithmicDepthBuffer: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// Neutral (not ACES) tonemapping. ACESFilmic desaturates the bright Preetham
// sky to cream-white and mutes the airspace colours; NeutralToneMapping
// preserves hue + saturation, so the sky reads blue and the volumes pop.
// Exposure 0.7 keeps the Voyager basemap bright without blowing out the sky.
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.7;
renderer.sortObjects = true;
document.getElementById("app").appendChild(renderer.domElement);
// Explicitly drop the initial inline style.width/height so the canvas relies
// on the parent #app's full-viewport box. Three.js's setSize() writes pixel
// strings that can drift out of sync with the viewport on later resize.
renderer.domElement.style.width = "100%";
renderer.domElement.style.height = "100%";
const debugOverlay = installDebugOverlay(renderer);
// B11.T11: gated postprocessing (RenderPass → UnrealBloom → OutputPass).
// gfx.render() IS the frame's final draw — legacy direct render when the
// gate is off or construction failed (see src/gfx.js).
const gfx = installGfx({ renderer, scene, camera });

// Renderer / camera sizing. In map-primary mode the 3D scene shrinks to a
// fixed inset (matched to the CSS box for #app in index.html); otherwise it
// fills the viewport.
let mapPrimary = false;
function applyRendererSize() {
  let w, h;
  if (mapPrimary) {
    w = 320; h = 240;             // keep in sync with body.map-primary #app
  } else {
    w = window.innerWidth; h = window.innerHeight;
  }
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  gfx.resize(w, h);
  // Make the canvas styled-size follow regardless of devicePixelRatio scaling.
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
}
window.addEventListener("resize", () => {
  if (mapPrimary && ui) {
    // Minimap canvas fills the viewport in primary mode — keep it in sync.
    ui.minimap.width = window.innerWidth;
    ui.minimap.height = window.innerHeight;
  }
  applyRendererSize();
});

// Lights — let aircraft models shade with volume instead of flat color. The
// airspace + ground meshes use MeshBasicMaterial and ignore lighting, so this
// only affects the aircraft (src/aircraft/) and a few game pieces.
const hemi = new THREE.HemisphereLight(0xc6d8f0, 0x394a3a, 1.5);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2d8, 3.0);
makeEnvironment(renderer);   // what the aircraft's paint and glass reflect
sun.position.copy(SUN_DIR);   // shared with sky.js Sky shader + sun sprite
scene.add(sun);

const ground = new DynamicGround({ baseZoom: 9, detailZoom: 11, baseRange: 3, detailRange: 2 });
scene.add(ground.group);

// B10.T4: day/dusk/night cycle controller — created immediately (right after
// the ground it tints) so the initial persisted mode applies on frame one.
const daynight = installDayNight({ scene, skyRig, hemi, sun, groundTiles: ground });
// B11.T14 fix (bug b, part 2): scene.fog / hemi / sun above are constructed
// with hardcoded DAY colours (0xa6cdee / 0xc6d8f0,0x394a3a / 0xfff2d8 — byte-
// for-byte daynight.js's own FOG_DAY/HEMI_*_DAY/SUN_COL_DAY), and update()
// was previously only ever invoked from inside loop() (below), which starts
// on the FIRST requestAnimationFrame AFTER bootstrap()'s async chain (load
// airspaces → terrain → tour data → build UI → locate start position) —
// several seconds on a slow load. The persisted mode reaches the DOM select
// synchronously (ui.js reads it while building the panel), so during that
// gap the dropdown could already read "Night" while the scene still shows
// its construction-time DAY defaults. Calling update() once, synchronously,
// right here makes the comment above literally true instead of aspirational.
daynight.update();

// The common 3D map of Thailand (repo kuson_bangkok) in place of the drawn
// tiles, when there is one at the address. See src/commonMap/.
const commonMap = installCommonMap({ scene, renderer, ground, skyRig, daynight });
gfx.setUnderlay((dt) => commonMap.renderCity(camera, dt));

// Thai city beacons (Phase 2 P2.T5). Top 18 by prominence × proximity so a
// satellite-style view doesn't read as a wall of labels.
const cityBeacons = installCityBeacons(scene, { y: 200, topN: 24 });
// B10.T5: night city + airport lights — built immediately; daynight exists above.
const cityLights = installCityLights({ scene, daynight, camera, renderer });
cityLights.setEnabled(getGroundDetailSettings().cityLights);
// B11.T12: star field + moon — gated by nightFactor alone, no new WORLD
// toggle (the "City lights" checkbox above keeps governing cityLights only;
// stars+moon are part of the night sky itself, same as the sky dome's own
// colour already responding to nightFactor with no separate toggle).
const nightSky = installNightSky({ scene, daynight, camera, skyRig });

// Betterment-6: ground orientation layers (airports / range rings / province
// names), each independently toggleable + persisted (kuson.grounddetail.v1).
// Defaults: airports + provinces on, range rings off (opt-in).
const groundDetail = getGroundDetailSettings();
// B10.T2: restore terrain-relief state before any tile builds (bootstrap
// triggers the first updateAround, so a plain property write is safe here).
ground.terrainEnabled = groundDetail.terrain;
// B11.T13: restore hillshade state before any tile builds — same plain
// property write as terrainEnabled above (no tiles exist yet, so no rebuild
// is needed or triggered).
ground.terrainShadeEnabled = groundDetail.terrainShade;
// B10.T6: restore water-shimmer gate (shared uniform — instant, no rebuild).
ground.setWaterEnabled(groundDetail.water);
const rangeRings = installRangeRings(scene);
rangeRings.group.visible = groundDetail.rangeRings;
let airportBeacons = null;
installAirportBeacons(scene, { y: 200, topN: 14 })
  .then((r) => { airportBeacons = r; r.group.visible = groundDetail.airports; })
  .catch((err) => console.warn("[airports]", err));
// Province boundary overlay (Phase 2 P2.T6) + names (Betterment-6 §14.3). Async.
let provinceLines = null;
installProvinceLines(scene)
  .then((r) => { provinceLines = r; r.group.visible = groundDetail.provinces; })
  .catch((err) => console.warn("[provinces]", err));

// Betterment-4: live ADS-B traffic overlay. Off by default; allocates nothing
// and hits no network until the operator toggles "Show air traffic".
const liveFlights = new LiveFlightsLayer(scene, { camera, renderer });

// Wide base plane beneath the tiles — reads as the open ocean/atmosphere
// beyond the loaded basemap. Deep vivid blue (was a dark slate 0x1a2a3a) so
// the world surrounds the flyer in blue water rather than a void.
{
  const planeGeo = new THREE.PlaneGeometry(800_000, 800_000);
  const planeMat = new THREE.MeshBasicMaterial({
    color: 0x125a96,
    depthWrite: true,
    polygonOffset: true,
    polygonOffsetFactor: 4,
    polygonOffsetUnits: 4,
  });
  const plane = new THREE.Mesh(planeGeo, planeMat);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = -8;
  plane.renderOrder = -2;
  ground.group.add(plane);
  ground.setFallbackPlane(plane);
}

function makeLabel(text, color = "#ffffff") {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const ctx = c.getContext("2d");
  ctx.font = "bold 192px ui-monospace, monospace";
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex, depthTest: false, transparent: true,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(12_000, 6_000, 1);
  sprite.renderOrder = 9000;
  return sprite;
}

/** @type {{ sprites: THREE.Sprite[], poles: THREE.Mesh[], offsets: {x:number,z:number}[] }} */
const horizonCompass = (function () {
  const D = 200_000;
  const entries = [
    ["N", 0, -D],
    ["S", 0, D],
    ["E", D, 0],
    ["W", -D, 0],
  ];
  const out = { sprites: [], poles: [], offsets: entries.map(([, x, z]) => ({ x, z })) };
  for (const [label, x, z] of entries) {
    const s = makeLabel(label, "#ffffff");
    s.position.set(x, 10_000, z);
    scene.add(s);
    out.sprites.push(s);
    const poleGeo = new THREE.CylinderGeometry(400, 400, 10_000, 8);
    const poleMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false,
    });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(x, 5000, z);
    pole.renderOrder = 50;
    scene.add(pole);
    out.poles.push(pole);
  }
  return out;
})();

function updateHorizonCompass(pos) {
  for (let i = 0; i < 4; i++) {
    const o = horizonCompass.offsets[i];
    const wx = pos.x + o.x;
    const wz = pos.z + o.z;
    horizonCompass.sprites[i].position.set(wx, 10_000, wz);
    horizonCompass.poles[i].position.set(wx, 5000, wz);
  }
}

const drone = new Drone(camera, renderer.domElement);
scene.add(drone.mesh);

const turntable = installTurntable({ drone, camera });
let dock = null;
const flyTo = new FlyToController(drone);
// Betterment-4.1: spectator follow-cam for "view this plane".
const follow = new FollowController(drone, camera);
window.addEventListener("keydown", (e) => {
  if (!follow.active) return;
  if (e.key === "Escape" || (e.key.length === 1 && "wasdqeWASDQE".includes(e.key)) || e.key.startsWith("Arrow")) follow.release();
});
renderer.domElement.addEventListener("pointerdown", () => { if (follow.active) follow.release(); });
const flightHistory = new FlightHistory(drone);
const layer = new AirspaceLayer();

let ui;
let tourGuide;
// B11.T9 fix: hoisted like ui/tourGuide above — declutter.install() runs
// deep inside async bootstrap(), but loop() starts on the first rAF after
// startSim() and referenced this name from frame one. As a bootstrap-scoped
// const it was invisible to loop() (ReferenceError every frame, declutter
// pass never ran); as a module `let` the loop's ?. guard no-ops until
// install lands, matching the airportBeacons/provinceLines idiom.
let declutterLayers = null;
let catalogHighlightId = null;
let _applyingHistory = false;

// B8.T1: audio core — created before bootstrap so startScreen buttons can unlock it.
const audio = installAudio({ alerts });

// P5.T7: authoritative top-level mode, derived each frame from the live
// controller signals (see loop). Replaces the flyTo/tour/paused/replay
// flag-AND tangle the loop used to juggle.
const simMode = new SimModeMachine();

const atc    = new AtcRadio({ layer, getDronePos: () => drone.position, alerts, AlertTier, audio });
const ufos     = new UfoLayer(scene, { layer, audio });
const crawlers = new CrawlerLayer(scene, { audio });
const typing = new TypingChallenge({ drone, audio });
const tutorial = new Tutorial({ scene, camera, drone, layer, typing, audio });
const aim    = new AimMode({ camera, drone });
// B9.T6: Weapons singleton — provider starts as stub; InterceptWave swaps it.
const weapons  = new Weapons({ scene, camera, audio, getTargets: () => [] });
const game   = new GameMode({
  layer, startFlyTo, drone, getDronePos: () => drone.position,
  atc, ufos, crawlers, typing, alerts, AlertTier, audio, tutorial,
  weapons, aim,
  getUi: () => window.__sim.ui,
});
// B11.T5: appMode.js source-of-truth wiring — every game-FSM state change
// feeds notifyGameState (the tutorial no longer leaves BRIEFING — P0-B2).
game.onState((st) => appMode.notifyGameState(st));

// B9.T7: Player shadow blob — always on, no toggle, no game-state gate.
// Terrain is sampled at ≤2 Hz (same ELEV_INTERVAL pattern as crawlers).
const playerShadow = makeShadowBlob(scene, 8);
let _playerShadowGroundY = 0;
let _playerShadowElevTimer = 0.5;  // trigger first sample immediately
const _PLAYER_SHADOW_ELEV_INTERVAL = 0.5;

function _updatePlayerShadow(dt) {
  _playerShadowElevTimer += dt;
  if (_playerShadowElevTimer >= _PLAYER_SHADOW_ELEV_INTERVAL) {
    _playerShadowElevTimer = 0;
    const { lat, lon } = worldToGeo(drone.position.x, drone.position.z);
    _playerShadowGroundY = elevationAt(lat, lon);
  }
  const agl = drone.position.y - _playerShadowGroundY;
  playerShadow.update(drone.position.x, drone.position.z, _playerShadowGroundY, agl);
}

// Betterment-2 P3: build the per-frame context the flight-history event log
// diffs against. Cheap — airspacesAt is AABB-accelerated.
function historyContext(free) {
  const inside = layer?.airspacesAt?.(drone.position.x, drone.position.y, drone.position.z) ?? [];
  return {
    snapshot: drone.snapshot(),
    free,
    presetId: drone.speedPresetId,
    presetDisplay: drone.activePreset?.()?.display,
    easy: EasyMode.enabled,
    paused: !!drone.paused,
    rthActive: !!drone.rth?.active,
    insideId: inside[0]?.id ?? null,
  };
}

function applySnapshot(s) {
  if (!s) return;
  _applyingHistory = true;
  drone.restore(s);
  ui?.syncSpeedButtons?.();
  ui?.setCameraMode?.(drone.cameraMode);
  // P3: re-seed the event-log baseline so the restore teleport isn't logged
  // as a spurious course/position/preset change on the next frame.
  flightHistory.resetBaseline(historyContext(false));
  _applyingHistory = false;
}

// P0-B4 (audit §5 "Explore → Play (any time)"): the one Play entry, shared
// by the start screen and the panel's #playBtn, so the game is reachable
// without a reload. game.start() refuses (with a chip) while a tour runs
// and is a no-op outside IDLE.
function playGame() {
  audio.unlock();
  game.start();
}

function resetDrone() {
  const c = geoToWorld(ORIGIN.lat, ORIGIN.lon);
  drone.teleport(c.x, 200, c.z, 0, -0.05);
  layer?.clearHighlights();
  catalogHighlightId = null;
  ui?.clearFlyToTarget();
  flightHistory.clear();
  flightHistory.record(HISTORY_EVENT_TYPES.RESET, drone.snapshot(), { label: "Reset to Bangkok" });
}

// Betterment-2 P1.T2: startFlyTo now returns {ok, reason?} so the UI can
// surface lockout reasons as a toast instead of silently no-op'ing. The
// canonical fly-to state machine is documented in doc/flyto_state_machine.md.
function startFlyTo(id, { duration = 0.45, onComplete, pushHistory = true, direction = "S" } = {}) {
  const v = layer.overviewVantage(id, camera.fov, direction);
  if (!v) return { ok: false, reason: `No vantage available for ${id}.` };
  const a = layer.airspaces.find((x) => x.id === id);
  ui.markFlyToTarget(id);
  const yaw = Math.atan2(-(v.lookX - v.x), -(v.lookZ - v.z));
  flyTo.start(
    { x: v.x, y: v.y, z: v.z, yaw, pitch: v.pitch ?? -0.15 },
    {
      duration,
      onComplete: () => {
        drone.hover = Boolean(tourGuide?.isRunning());
        catalogHighlightId = id;
        layer.setHighlighted(new Set([id]));
        if (pushHistory && !_applyingHistory) {
          flightHistory.push(drone.snapshot(), {
            label: `${a?.shortName ?? id} (from ${direction})`,
            airspaceId: id,
          });
        }
        onComplete?.();
      },
    },
  );
  return { ok: true };
}

function undoFlight() {
  const s = flightHistory.undo();
  if (s) {
    applySnapshot(s);
    catalogHighlightId = s.airspaceId ?? null;
    if (catalogHighlightId) layer.setHighlighted(new Set([catalogHighlightId]));
    else layer.clearHighlights();
    ui?.clearFlyToTarget();
    if (catalogHighlightId) ui?.markFlyToTarget(catalogHighlightId);
  }
}

function redoFlight() {
  const s = flightHistory.redo();
  if (s) {
    applySnapshot(s);
    catalogHighlightId = s.airspaceId ?? null;
    if (catalogHighlightId) layer.setHighlighted(new Set([catalogHighlightId]));
    else layer.clearHighlights();
    ui?.clearFlyToTarget();
    if (catalogHighlightId) ui?.markFlyToTarget(catalogHighlightId);
  }
}

drone.onIdentifyToggle = (on) => {
  ui?.setIdentifyActive(on);
  if (!on && !catalogHighlightId) layer.clearHighlights();
};

flightHistory.onChange = (state) => ui?.updateHistoryButtons?.(state);

async function bootstrap() {
  await layer.load("./data/airspaces.json");
  startScreen.tick("Loading airspaces…");
  scene.add(layer.group);
  scene.add(layer.labelRoot);
  scene.add(layer.identifyLabelsGroup);

  // P4.T5: hand the airspace layer to the drone so its tiered geofence
  // can run unfiltered membership queries each substep.
  drone.setAirspaceLayer(layer);

  // P4.T4: kick off the SRTM-baked terrain grid load in parallel with the
  // rest of bootstrap. Until it resolves, AGL() falls back to AMSL and the
  // geofence ceiling reads as if ground were at MSL — same behaviour the
  // sim had before T4 landed, just with one degraded frame at startup.
  loadTerrain("./data/terrain.bin", "./data/terrain.json")
    .then(() => {
      startScreen.tick("Loading terrain…");
      // B10.T2: tiles built before the grid resolved are flat — rebuild the
      // live set once now that elevationAt() returns real heights.
      ground.onTerrainReady();
      // B10.T3: beacons installed before the grid resolved sit at elev 0 —
      // re-apply their terrain lift once. Airport beacons may still be
      // loading (async); if so their install-time elevationAt is already
      // correct because the grid is now resolved.
      cityBeacons.reliftToTerrain();
      airportBeacons?.reliftToTerrain();
      cityLights.reliftToTerrain();
      // B10 fixup: lift province boundary lines + names onto the relief too
      // (async-loaded; null-guarded like airportBeacons).
      provinceLines?.reliftToTerrain();
      layer.reliftToTerrain();
      commonMap.start();
    })
    .catch((err) => console.warn("[terrain] load failed:", err));

  tourGuide = new TourGuide({
    drone,
    flyTo,
    layer,
    camera,
    onFlyTo: startFlyTo,
    // Betterment-2 P1.T2: onStop ALWAYS runs the UI/state teardown so
    // _tourRunning can never get stuck true (the E4 root cause). `silent`
    // now scopes only the "Tour complete" history entry — the silent path
    // (reset-during-tour) suppresses the entry but still clears the flags.
    onStop: ({ silent = false } = {}) => {
      catalogHighlightId = null;
      drone.hover = false;
      drone.flightLocked = false;
      ui?.setTourRunning(false);
      ui?.clearFlyToTarget();
      layer.clearHighlights();
      if (!silent) {
        flightHistory.record(HISTORY_EVENT_TYPES.TOUR, drone.snapshot(), { label: "Tour complete · explore" });
      }
      // B11.T5: onStop already fires unconditionally on every stop path
      // (End-tour button, skipToNext's end-of-tour branch, natural finale
      // completion, reset-during-tour's silent call) — single choke point
      // for the appMode notification, no extra wiring needed per-path.
      appMode.notifyTourStop();
    },
  });
  // B11.T5: transition guards — refuse a tour start mid-mission and a
  // mission start mid-tour. Each guard publishes an auto-retracting
  // ADVISORY chip (mirrors the gLimit ADVISORY pattern in gLimitWatch()
  // above) and returns false so the caller's start() short-circuits before
  // any state change.
  tourGuide.startGuard = () => {
    if (game.state !== "IDLE") {
      _publishModeGuardChip("guard-tour", "End the mission first");
      return false;
    }
    return true;
  };
  game.startGuard = () => {
    if (tourGuide.running) {
      _publishModeGuardChip("guard-game", "End the tour first");
      return false;
    }
    return true;
  };
  await tourGuide.load();
  // Re-publish tourGuide on __sim now that it exists — the top-level
  // assignment captured undefined because bootstrap() is async.
  window.__sim.tourGuide = tourGuide;
  startScreen.tick("Loading tour data…");

  // A3: resolve the tier (stored key, ?licence=) before the UI is built so
  // gated controls render locked or unlocked from the first paint.
  await tier.load();
  startScreen.tick("Checking licence…");

  ui = new UI({
    drone,
    camera,
    airspaceLayer: layer,
    liveFlights,
    tourGuide,
    onFlyTo: startFlyTo,
    onUndo: undoFlight,
    onRedo: redoFlight,
    onReset: resetDrone,
  });
  // Re-publish ui on __sim now that it exists — the top-level assignment
  // captured it as undefined because bootstrap() is async.
  window.__sim.ui = ui;
  window.__sim.tier = tier;   // A3: debug / e2e surface
  ui.onPlay = playGame;   // P0-B4
  // A4: Realistic flight model and gamepad are Full; drone.js reports the blocked attempt.
  drone.onGated = () => { ui.showToast("Realistic mode is in Full"); openUnlockCard(GATED.realistic); };
  drone.onGamepadGated = () => { ui.showToast("Gamepad control is in Full"); openUnlockCard(GATED.realistic); };
  startScreen.tick("Building UI…");
  mountBasemapField({
    anchor: document.getElementById("optEnhancedGfx")?.closest("label"),
    attribution: document.getElementById("basemapAttribution"),
  });

  // B7.T5: wire ATC radio log → UI panel.
  atc.onMessage((e) => ui?.appendRadioLog(e));

  // UI's 'M' key toggles map-primary; we own the renderer, so resize it here.
  ui.onGroundQualityChange = (mode) => {
    ground.setQuality(mode);
    // Re-prime tiles at new zoom around current position.
    ground.updateAround(drone.position.x, drone.position.z);
  };

  // B10.T4: time-of-day mode selector.
  const _dnInit = getDayNightSettings();
  ui.setTimeOfDay?.(_dnInit.mode);
  ui.onTimeOfDayChange = (m) => {
    daynight.setMode(m);
  };
  // B11.T14 fix (bug b, part 1): mirror engine mode → dropdown for EVERY
  // setMode() caller, not just the dropdown's own change handler. Safe from
  // feedback loops — ui.setTimeOfDay() does a plain `select.value = m`
  // assignment, which never fires a native "change" event, so this can't
  // re-trigger onTimeOfDayChange → setMode → onModeChange in a loop.
  daynight.onModeChange = (m) => { ui.setTimeOfDay?.(m); };

  ui.onMapPrimaryChange = (on) => {
    mapPrimary = on;
    applyRendererSize();
  };

  // Betterment-4: live-flights wiring. Each UI control persists then drives the
  // layer; restore the persisted source/interval/enabled on load.
  const lfSettings = getLiveFlightsSettings();
  const applyExtras = () => setEnrichmentEnabled(enrichmentAllowed(lfSettings));
  const chooseTraffic = (patch) => { setLiveFlightsSettings(patch); Object.assign(lfSettings, patch); applyExtras(); };
  // A4: a stored receiver feed does not survive a locked boot (ui.js shows Simulated too).
  if (lfSettings.source === "custom" && tier.gated(GATED.liveCustom)) chooseTraffic({ source: "mock" });
  applyExtras();
  liveFlights.setCustomUrl(lfSettings.customUrl);
  liveFlights.setSource(lfSettings.source);
  liveFlights.setIntervalMs(lfSettings.intervalMs);
  if (lfSettings.proxyBase) liveFlights.setProxyBase(lfSettings.proxyBase);
  liveFlights.onStatusChange = (s) => ui.setLiveFlightsStatus(s);
  ui.onFlightSourceChange = (id) => {
    if (id === "custom" && tier.gated(GATED.liveCustom)) return;   // A4: ui.js reverts the select and opens the card
    chooseTraffic({ source: id }); liveFlights.setSource(id);
  };
  ui.onFlightUrlChange = (url) => { chooseTraffic({ customUrl: url }); liveFlights.setCustomUrl(url); };
  ui.onFlightExtrasChange = (on) => chooseTraffic({ enrich: on });
  ui.onFlightIntervalChange = (ms) => { setLiveFlightsSettings({ intervalMs: ms }); liveFlights.setIntervalMs(ms); };
  ui.onSelectFlight = (icao) => { liveFlights.selectedId = icao || null; };
  ui.onFollowFlight = (icao) => {
    const fl = icao && liveFlights.flights.get(icao);
    if (fl) { liveFlights.selectedId = icao; follow.setTarget(fl); }
  };
  follow.onChange = (fl) => ui.setFollowing?.(fl ? fl.id : null);

  // A4: the traffic-heat recorder is Full; a stored recordingOn must not record while locked.
  if (tier.gated(GATED.trafficHeat)) setPathHeatmapSettings({ recordingOn: false });
  const pathHeatmap = await createPathHeatmapModule({
    scene,
    liveFlights,
    ui,
    getLiveEnabled: () => liveFlights.isEnabled(),
  });
  ui.onLiveFlightsToggle = (on) => {
    setLiveFlightsSettings({ enabled: on });
    liveFlights.setEnabled(on);
    void pathHeatmap.onLiveFlightsChange();
  };
  ui.onHeatRecordToggle = (on) => {
    if (on && tier.gated(GATED.trafficHeat)) return;   // A4: ui.js reverts the box and opens the card
    setPathHeatmapSettings({ recordingOn: on });
    void pathHeatmap.applySettings();
  };
  ui.onHeatWriterChange = (writer) => {
    setPathHeatmapSettings({ writer });
    void pathHeatmap.applySettings();
  };
  ui.onHeatWindowChange = (preset) => {
    setPathHeatmapSettings({ viewPreset: preset });
    void pathHeatmap.applySettings();
  };
  ui.onHeatCustomRangeChange = (from, to) => {
    setPathHeatmapSettings({ viewPreset: "custom", customFrom: from, customTo: to });
    void pathHeatmap.applySettings();
  };
  ui.onHeat2dToggle = (on) => {
    setPathHeatmapSettings({ show2d: on });
    pathHeatmap.applyDisplayOnly();
  };
  ui.onHeat3dToggle = (on) => {
    setPathHeatmapSettings({ show3d: on });
    pathHeatmap.applyDisplayOnly();
  };
  ui.onHeatOpacityChange = (opacity) => {
    setPathHeatmapSettings({ opacity });
    pathHeatmap.applyDisplayOnly();
  };
  ui.onHeatClear = () => {
    if (!window.confirm("Clear all recorded traffic heat data? This cannot be undone.")) return;
    void pathHeatmap.clearData();
  };
  ui.onHeatImportFiles = async (files) => {
    try {
      const texts = await Promise.all([...files].map((f) => f.text()));
      const { imported, skipped } = await pathHeatmap.importShardTexts(texts);
      const st = pathHeatmap.getStatus();
      ui.setHeatStatus?.({
        collector: st.collector,
        cellsInView: st.cellsInView,
        settings: getPathHeatmapSettings(),
        importNote: `imported ${imported} records, skipped ${skipped} lines`,
      });
    } catch (err) {
      const st = pathHeatmap.getStatus();
      ui.setHeatStatus?.({
        collector: st.collector,
        cellsInView: st.cellsInView,
        settings: getPathHeatmapSettings(),
        importNote: `import failed — ${String(err?.message ?? err)}`,
      });
    }
  };
  if (lfSettings.enabled) liveFlights.setEnabled(true);

  // Betterment-6: ground-detail layer toggles — persist + flip the scene group.
  // B8.T9: volumeGlow routes through here too; calls setVolumeGlow (no scene
  // group — the shared uniform in airspace.js handles all wall materials).
  // B11.T11: enhanced-graphics gate — persists its own key (kuson.gfx.v1)
  // inside gfx.setEnabled; OFF switches the very next frame to the legacy
  // direct render call. Bloom is night-gated (see gfx.js BLOOM note).
  ui.onGfxToggle = (on) => gfx.setEnabled(on);
  gfx.setNightSource(() => daynight.getNightFactor());
  ui.onGroundLayerToggle = (key, on) => {
    setGroundDetailSettings({ [key]: on });
    if (key === "airports") { if (airportBeacons) airportBeacons.group.visible = on; }
    else if (key === "rangeRings") { rangeRings.group.visible = on; }
    else if (key === "provinces") { if (provinceLines) provinceLines.group.visible = on; }
    else if (key === "volumeGlow") { setVolumeGlow(on); }
    else if (key === "terrain") { ground.setTerrainEnabled(on); }
    else if (key === "terrainShade") { ground.setTerrainShadeEnabled(on); }
    else if (key === "cityLights") { cityLights.setEnabled(on); }
    else if (key === "water") { ground.setWaterEnabled(on); }
    // B11.T8: interior-fill fade — same shape as volumeGlow (no scene group;
    // the layer owns the per-volume clone lifecycle). Toggling off restores
    // any active clones immediately (see setInteriorFadeEnabled).
    else if (key === "interiorFade") { layer.setInteriorFadeEnabled(on); }
  };
  // Restore glow state from persistence on load.
  setVolumeGlow(groundDetail.volumeGlow);
  // B11.T8: restore interior-fade state from persistence on load (default ON).
  layer.setInteriorFadeEnabled(groundDetail.interiorFade);
  // B11.T9: altitude/distance declutter laws — see src/declutter.js. No
  // scene-group flip (like volumeGlow/interiorFade, this is a behavioural
  // toggle the module itself reads live via getSetting each frame); the
  // "declutter" key in onGroundLayerToggle above needs no extra branch.
  // provinces/airports resolve asynchronously (see installProvinceLines/
  // installAirportBeacons .then() above) — pass live-ref getters, same
  // shape as window.__sim.groundLayers' get airports()/get provinces().
  declutterLayers = declutter.install({
    layer,
    provinces: { ref: () => provinceLines },
    airports: { ref: () => airportBeacons },
    rangeRings,
    ui,
    liveFlights,
    uiPrefs,
    getSetting: () => getGroundDetailSettings().declutter,
  });
  window.__sim.groundLayers = {
    rangeRings,
    get airports() { return airportBeacons; },
    get provinces() { return provinceLines; },
  };
  window.__sim.declutter = declutterLayers;   // harness API (checkpoint staging)
  window.__sim.gfx = gfx;                      // harness API (B11.T11)

  const start = await getStartLocation();
  startScreen.tick("Locating start position…");
  const w = geoToWorld(start.lat, start.lon);
  drone.teleport(w.x, start.altM ?? 200, w.z, start.yaw ?? 0, -0.05);
  drone.setSpeedPreset("1x");   // P0-B1: Explore starts as the 1× Mavic, not the 100× UFO
  ui.syncSpeedButtons();
  ui.setRadarMapDefault(true);
  ui.setRadarCenterDefault(true);

  drone.onCameraModeChange = (mode) => ui.setCameraMode(mode);

  if (start.source === "gps") {
    ui._radarCenter.x = w.x;
    ui._radarCenter.z = w.z;
  }

  ground.updateAround(w.x, w.z);
  flightHistory.record(HISTORY_EVENT_TYPES.START, drone.snapshot(), {
    label: start.source === "gps" ? "GPS start" : "Bangkok start",
  });
  startScreen.tick("Ready!");

  // B8.T1: bind audio to UI (Sound settings block).
  ui.bindAudio(audio);

  // B11.T1: unified visibility registry — wire deps + apply persisted/
  // default hides now that every registry element exists in the DOM.
  uiPrefs.init({ ui, debugOverlay });

  // B11.T6: per-mode UI profiles — layersApi binds the 3D airspace-labels
  // layer through ui.setLabelsVisible() (applies + syncs the #optLabels
  // checkbox; see src/ui.js), the same reusable setter the checkbox's own
  // change handler calls. install() subscribes to appMode.onChange and
  // drives uiPrefs' session layer for every learning/game transition.
  uiProfiles.install({
    appMode,
    uiPrefs,
    layersApi: {
      getLabels: () => layer.labelsGroup.visible,
      setLabels: (v) => ui.setLabelsVisible(v),
    },
  });

  // B11.T7: per-mode action guards + unified Escape ladder. Wired last, once
  // appMode/game/drone/tourGuide all exist — mirrors uiProfiles.install's
  // call-once-after-construction pattern just above.
  inputGuard.install({ appMode, game, drone, tourGuide });

  // B11.T10: focus mode — two-way wiring with the View-panel checkbox + F
  // key (both live in ui.js, which cannot import from this entry-point
  // module — see the closure block above `_safe`). ui.onFocusToggle is the
  // ui.js → main.js direction (checkbox click or F key asks to flip state);
  // focusOnChange is the main.js → ui.js direction (push the resolved state,
  // including the appMode auto-exit path, back to the checkbox).
  ui.onFocusToggle = () => toggleFocus();
  focusOnChange((on) => ui.setFocusState(on));
  ui.setFocusState(focusIsOn());   // initial paint: always OFF (session-only)
  // HUD chip pulse (§0.5.6): ui.js's updateHUD builds the "inside" chips
  // every frame already — hand it the live target id so it can flag the
  // matching chip with the focus-pulse CSS class. Only meaningful while
  // focus is ON; ui.js gates on that via getFocusOn below.
  ui.getFocusOn = focusIsOn;
  ui.getFocusTargetId = _currentTargetId;

  // B7.T9: hand off to the start-screen for mode selection.
  // P0-B7: every hand-off starts the help-card collapse timer; Explore also
  // offers the first-run coach (tour/game entries get it on their first
  // return to freestyle — see the appMode.onChange hook below).
  // A5: a ?licence= key seen at boot is reported once the start screen is gone
  // (the unlock card sits below the start screen's z-index). Before the coach,
  // so a bad key's card suppresses the coach for this visit rather than stacking.
  const announceLicence = () => {
    const r = tier.lastUrlResult;
    if (!r) return;
    tier.lastUrlResult = null;
    if (r.ok) ui.showToast(UNLOCK_COPY.accepted);
    else openUnlockCard(null, { status: statusFor(r) });   // "not valid", or the unsupported-browser line
  };
  const setPreset = (id) => { drone.setSpeedPreset(id); ui.syncSpeedButtons(); ui._hudCache.speedLine = null; ui._updateModeChip(); };
  const mine = savedAircraft(); if (mine && !startScreen.dismissed) setPreset(mine);
  dock = installDock({
    drone, layer, commonMap, setPreset,
    fly: (to, label) => flyTo.start(to, { duration: 1.2, onComplete: () => { drone.hover = drone.speedPreset?.hover ?? drone.hover; if (!_applyingHistory) flightHistory.push(drone.snapshot(), { label }); } }),
  });
  // An open city stands on level ground, so what was lifted onto the relief is lifted again.
  commonMap.onCity = () => { layer.reliftToTerrain(); cityBeacons.reliftToTerrain(); };
  mountMapField({ box: document.getElementById("displayOptions"), commonMap });
  startScreen.ready({
    aircraft: drone.speedPresetId,
    onAircraft: (id) => { setPreset(id); saveAircraft(id); },
    onExplore: () => { audio.unlock(); ui.startScreenDismissed(); announceLicence(); ui.maybeShowCoach(); },
    onTour:    () => { audio.unlock(); ui.startScreenDismissed(); ui.startTour("short"); announceLicence(); },   // P0-B5: via ui so the panel enters its tour state
    onPlay:    () => { ui.startScreenDismissed(); playGame(); announceLicence(); },
  });
  if (startScreen.dismissed) { ui.startScreenDismissed(); announceLicence(); }   // no overlay (construction failed): don't leave the card open forever
}

// P6.T3: on touch-only devices (no fine pointer) the sim is unusable —
// it needs a keyboard + mouse. Don't run the heavy bootstrap, geolocation
// prompt, or render loop until the user explicitly opts in via "Try
// anyway". simStarted also guards the visibilitychange restart below so a
// tab-focus can't sneak the loop alive before opt-in.
let simStarted = false;
function startSim() {
  if (simStarted) return;
  simStarted = true;
  // B7.T9: hide the old #loading div immediately — the start-screen overlay
  // replaces it.  The div stays in the DOM as a no-op fallback.
  const _loadingEl = document.getElementById("loading");
  if (_loadingEl) _loadingEl.style.display = "none";
  bootstrap().then(enableOffline).catch((err) => {
    console.error(err);
    startScreen.fail("Failed to load: " + err.message);
  });
  lastT = performance.now();
  rafId = requestAnimationFrame(loop);
}

let lastT = performance.now();
let rafId = null;
// P3.T1: fixed-step physics accumulator. Variable rAF dt feeds the outer
// loop; physics integrates at exactly 1/120 s per step so motion is
// frame-rate-independent (matches per wall-second whether at 20 or 144 fps).
const PHYS_DT = 1 / 120;
const PHYS_ACCUM_CAP = 0.25;  // avoid spiral-of-death after long pauses
let physAccum = 0;

// P5.T2: throttle the identify ray-march to 10 Hz. The pick + highlight +
// panel rebuild is the heaviest per-frame work in identify mode; 100 ms
// cadence is imperceptible to the user but cuts that cost ~6× at 60 fps.
let lastIdentifyT = 0;

// P5.T8: dynamic DPR reduction under frame pressure. Two consecutive
// frames slower than 25 ms (sub-40 fps) halve the device-pixel-ratio so
// the GPU fills 4× fewer pixels; 30 consecutive frames under 15 ms
// (60 fps+) restore it one step. Hysteresis (asymmetric counters) avoids
// thrashing the resolution every few frames.
const DPR_MAX = Math.min(window.devicePixelRatio || 1, 2);
const DPR_MIN = Math.max(DPR_MAX / 2, 0.5);
let currentDPR = DPR_MAX;
let slowFrameRun = 0;
let fastFrameRun = 0;
// B11.T5: edge-detector for the tutorial-appmode poll in loop() below.
let _tutorialWasActive = false;

/**
 * B8.T2 — Snapshot drone state for the audio engine each frame.
 * Reads from the live drone object; safe to call while paused.
 */
function droneStateForAudio() {
  const fm = drone.flightMode;
  let mode;
  if (fm === FlightMode.AIRPLANE) {
    mode = "airplane";
  } else if (fm === FlightMode.DRONE) {
    mode = "drone";
  } else {
    mode = "hover"; // HOVERCRAFT / UFO
  }

  let throttle, airspeedMs, Vs, stalled;
  if (mode === "airplane" && drone._fixedwing) {
    throttle   = drone._fixedwing.throttle;
    airspeedMs = drone._fixedwing.airspeedMs;
    Vs         = drone._fixedwing.Vs;
    stalled    = drone._fixedwing.stalled;
  } else {
    // drone / hover: use currentSpeed as proxy (0–50 m/s → 0–1)
    const spd = drone.currentSpeed ?? 0;
    throttle   = Math.max(0, Math.min(1, spd / 50));
    airspeedMs = 0;
    Vs         = 0;
    stalled    = false;
  }

  return {
    mode,
    presetId:   drone.speedPresetId,
    throttle:   throttle   ?? 0,
    airspeedMs: airspeedMs ?? 0,
    Vs:         Vs         ?? 0,
    stalled:    stalled    ?? false,
    paused:     !!drone.paused,
  };
}

// B11.T5: transition-guard refusal chip. A guard refusal is a one-shot
// event (not a continuous per-frame condition), so unlike gLimitWatch below
// — which retracts by re-evaluating a condition every frame — this uses a
// setTimeout to retract + flush after ~3 s. Mirrors the same
// alerts.publish/retract/flush + ADVISORY-tier pattern as the gLimit
// ADVISORY just below.
const _guardChipTimers = new Map();
function _publishModeGuardChip(key, message) {
  alerts.publish({ key, tier: AlertTier.ADVISORY, message });
  alerts.flush();
  clearTimeout(_guardChipTimers.get(key));
  _guardChipTimers.set(key, setTimeout(() => {
    alerts.retract(key);
    alerts.flush();
    _guardChipTimers.delete(key);
  }, 3000));
}

// B10.T8: G-limit watcher — one-shot warning tone entering the 0.9-band
// (hysteresis re-arm below 0.85) and an ADVISORY after >1.5 s of cumulative
// exceedance within an episode (auto-retracts when |n| drops back inside).
// Lives here (not drone.js) because alerts + audio wiring is main's job —
// same seam as droneStateForAudio above.
const _gWatch = { warned: false, overT: 0, published: false };
function gLimitWatch(dt) {
  const fw = drone._fixedwing;
  const n = drone._loadFactor ?? 1.0;
  const inAirplane = drone.flightMode === FlightMode.AIRPLANE && fw;
  const lim = !inAirplane ? Infinity
            : n >= 0 ? (fw.gLimitPos ?? Infinity)
                     : -(fw.gLimitNeg ?? -Infinity);
  const frac = Math.abs(n) / lim;

  if (frac > 0.9 && !_gWatch.warned) {
    _gWatch.warned = true;
    audio.play("gLimit");
  } else if (frac < 0.85 && _gWatch.warned) {
    _gWatch.warned = false;
  }

  if (frac > 1.0) {
    _gWatch.overT += dt;
    if (_gWatch.overT > 1.5) {
      alerts.publish({
        key: "glimit",
        tier: AlertTier.ADVISORY,
        message: `AIRFRAME OVERSTRESS — n=${n.toFixed(1)}`,
      });
      _gWatch.published = true;
    }
  } else {
    _gWatch.overT = 0;
    if (_gWatch.published) {
      alerts.retract("glimit");
      _gWatch.published = false;
    }
  }
}

// B11.T10 — focus mode (design §0.5.6). Session-only toggle: always starts
// OFF, never persisted (no localStorage key anywhere in this block — see
// the report's grep proof). A tiny closure-owned state object, mirroring
// the size/shape guidance in the task contract ("main.js bootstrap closure
// or a 20-line src/focusMode.js; prefer the closure if it stays small").
const _focus = { on: false, listeners: new Set() };

function focusIsOn() {
  return _focus.on;
}

function focusOnChange(cb) {
  _focus.listeners.add(cb);
  return () => _focus.listeners.delete(cb);
}

function _focusNotify() {
  for (const cb of _focus.listeners) cb(_focus.on);
}

function setFocusOn(on) {
  const next = !!on;
  if (next === _focus.on) return;
  _focus.on = next;
  if (!next) layer.setFocus(null);   // OFF → immediate exact restore
  _focusNotify();
}

function toggleFocus() {
  setFocusOn(!_focus.on);
}

// Auto-exit on ANY appMode change (mode OR detail) — e.g. WAVE → DEBRIEF,
// freestyle → learning, tutorial start/end. appMode.onChange only fires on
// an actual change (see appMode.js _transition), so this never runs on a
// no-op tick.
appMode.onChange(() => setFocusOn(false));

// P0-B7: the first-run coach shows on the first entry to Explore and gets out
// of the way the moment a tour or game starts.
appMode.onChange((_prev, next) => {
  if (next.mode === "freestyle") ui?.maybeShowCoach?.();
  else ui?.hideCoach?.();
});

/**
 * B11.T10 — current fly-to/tour/game target airspace id, or null. Three
 * independent sources, each already tracked elsewhere in this file / the
 * modules it owns:
 *   - Game wave target: game._wave is a ScrambleWave (current contact id via
 *     its private _currentContact()) or an InterceptWave (single defended
 *     airspace, _airspace.id, picked once at wave start) — see
 *     src/game/scramble.js `_currentContact()` / src/game/intercept.js
 *     `_airspace`. Only meaningful while game.state === "WAVE".
 *   - Tour stop: tourGuide.stops[tourGuide.index]?.airspaceId while
 *     tourGuide.running (see src/tourGuide.js — stops/index/running are
 *     plain instance fields, no getter needed).
 *   - Fly-to destination: ui._flyToTargetId, set by ui.markFlyToTarget(id)
 *     the instant startFlyTo() begins (ahead of onComplete), cleared by
 *     ui.clearFlyToTarget() — see startFlyTo() above.
 * Priority doesn't matter here (design §0.5.6 just says "current target");
 * in practice at most one of the three is ever live at once (tour/game are
 * mutually exclusive via the B11.T5 transition guards, and a fly-to id is
 * usually the same id a tour/game wave just requested).
 */
function _currentTargetId() {
  if (game?.state === "WAVE" && game._wave) {
    const w = game._wave;
    // ScrambleWave: contacts array + index. InterceptWave: single _airspace.
    const contact = typeof w._currentContact === "function" ? w._currentContact() : null;
    if (contact?.id) return contact.id;
    if (w._airspace?.id) return w._airspace.id;
  }
  if (tourGuide?.running) {
    const stop = tourGuide.stops?.[tourGuide.index];
    if (stop?.airspaceId) return stop.airspaceId;
  }
  if (ui?._flyToTargetId) return ui._flyToTargetId;
  return null;
}

/**
 * B11.T10 — kept-set = containing set ∪ current target. Recomputed every
 * frame while focus is ON (same cadence as the T8 interior-fade pass, which
 * already runs airspacesAt() per frame for the HUD's "inside" chips — see
 * updateInteriorFade's doc comment). Cheap: airspacesAt is AABB-accelerated.
 */
function _computeFocusKeptSet() {
  const p = drone.position;
  const kept = new Set(layer.airspacesAt(p.x, p.y, p.z).map((a) => a.id));
  const targetId = _currentTargetId();
  if (targetId) kept.add(targetId);
  return kept;
}

function _safe(label, fn) {
  try { return fn(); }
  catch (err) { console.error(`[loop:${label}]`, err); return undefined; }
}
function loop(t) {
  const dt = Math.min((t - lastT) / 1000, 0.1);
  lastT = t;

  // P5.T8: adapt DPR to frame pressure. dt is already clamped to 0.1 s, so
  // a single post-pause spike can't fool the counters; requiring 2 (down)
  // / 30 (up) consecutive frames adds hysteresis. Skip the first frame
  // (dt can be a stale-tab spike before the visibility reset kicks in).
  const frameMs = dt * 1000;
  if (frameMs > 25) { slowFrameRun++; fastFrameRun = 0; }
  else if (frameMs < 15) { fastFrameRun++; slowFrameRun = 0; }
  else { slowFrameRun = 0; fastFrameRun = 0; }
  if (slowFrameRun >= 2 && currentDPR > DPR_MIN) {
    currentDPR = Math.max(DPR_MIN, currentDPR * 0.5);
    renderer.setPixelRatio(currentDPR);
    applyRendererSize();
    slowFrameRun = 0;
  } else if (fastFrameRun >= 30 && currentDPR < DPR_MAX) {
    currentDPR = Math.min(DPR_MAX, currentDPR * 2);
    renderer.setPixelRatio(currentDPR);
    applyRendererSize();
    fastFrameRun = 0;
  }

  // Every per-frame call wrapped so one bad subsystem never freezes the
  // entire render loop — the user gets a useful console error instead of a
  // permanent black screen.
  const flyActive = _safe("flyTo", () => flyTo.update(dt)) ?? false;
  const tourActive = _safe("tour-isRunning", () => tourGuide?.isRunning()) ?? false;
  if (tourActive) _safe("tour-update", () => tourGuide.update(dt));

  // P5.T7: collapse the flyTo/tour/paused/replay flags into one validated
  // mode. The drone is "driven" externally only by a fly-to or a tour;
  // those are the cases that skip the physics integrator. FREE/PAUSED/REPLAY
  // all fall through to physicsStep + update — physicsStep self-gates on
  // drone.paused, so a paused sim still syncs its camera via drone.update.
  const mode = _safe("sim-mode", () => simMode.resolve({
    paused: drone.paused,
    replaying: _applyingHistory,
    touring: tourActive,
    flyingTo: flyActive,
  })) ?? SimMode.FREE;
  const droneDriven = (mode === SimMode.FLYING_TO || mode === SimMode.TOURING);

  if (!droneDriven) {
    physAccum = Math.min(physAccum + dt, PHYS_ACCUM_CAP);
    while (physAccum >= PHYS_DT) {
      _safe("drone-physics", () => drone.physicsStep(PHYS_DT));
      physAccum -= PHYS_DT;
    }
    _safe("drone-update", () => drone.update(dt));
    // B10.T8: G-limit warning watcher — reads the loadFactor the physics
    // step just published.
    _safe("glimit", () => gLimitWatch(dt));
  } else {
    // While flyTo / tour drive the drone directly, drop any pending physics
    // time so we don't replay it when control returns.
    physAccum = 0;
  }

  // Betterment-4.1: follow-cam owns the camera (runs after drone.update) while
  // locked onto a live flight; a no-op otherwise.
  _safe("follow", () => follow.update(dt));
  _safe("turntable", () => turntable.update(dt, !startScreen.dismissed));
  _safe("dock", () => dock?.update(dt));

  // Betterment-2 P3 (E2): log course/location + discrete state changes, not a
  // periodic "Manual flight" snapshot. Discrete events (preset/mode/pause/RTH/
  // boundary) track in any mode; course/position deltas only count in free
  // flight (tour/fly-to drive the drone and shouldn't fill the log). Skip
  // while an undo/redo restore is being applied — that frame's jump isn't a
  // user manoeuvre.
  if (!_applyingHistory) {
    _safe("history-track", () => flightHistory.track(historyContext(mode === SimMode.FREE)));
    if (mode === SimMode.FREE && drone.currentSpeed > 0.5) {
      _safe("history-sample", () => flightHistory.samplePosition(drone.position));
    }
  }

  // Altitude-driven fog falloff (P2.T2). THREE.Fog is linear so we adapt the
  // playbook's density formula by pushing fog.far outward at altitude — at
  // FL350 (~10 km) the horizon clears; at ground level the haze is dense.
  _safe("fog-altitude", () => {
    const tFog = Math.max(0, Math.min(drone.position.y / 12_000, 0.7));
    scene.fog.far = FOG_FAR_BASE / Math.max(0.3, 1 - tFog);
  });

  // P4.T1: keep the sky dome centred on the camera (no black void when flying
  // far from Bangkok) and fade it to space-black above 60 km.
  _safe("sky-follow", () => updateSky(skyRig, camera.position, drone.position.y));
  // B10.T4: day/dusk/night cycle — runs AFTER sky-follow so uniform writes win.
  _safe("daynight", () => { daynight.update(dt); setNight(drone.nightFactor = daynight.getNightFactor()); });
  // B10.T5: city lights opacity — reads nightFactor that daynight just wrote.
  _safe("citylights", () => cityLights.update());
  // B11.T12: star field + moon — reads nightFactor + the live sun direction
  // that sky-follow/daynight just updated this frame.
  _safe("nightsky", () => nightSky.update());
  // B10.T6: water clock — shimmer scrolls only while the loop renders.
  _safe("water", () => ground.tickWater(dt));

  _safe("ground-alt", () => ground.setAltitude(drone.position.y));
  _safe("ground-update", () => ground.updateAround(drone.position.x, drone.position.z));
  _safe("horizon", () => updateHorizonCompass(drone.position));

  _safe("identify", () => {
    if (drone.identifyMode && !flyTo.active) {
      // P5.T2: re-pick at 10 Hz, not every frame. The highlight + panel
      // persist between picks; 100 ms latency is imperceptible while the
      // ray-vs-prism scan is the dominant identify-mode cost.
      if (t - lastIdentifyT > 100) {
        lastIdentifyT = t;
        const ids = pickAirspacesAlongRay(camera, layer);
        layer.setHighlighted(ids);
        ui?.updateIdentifyPanel(layer.identifyInfoForIds(ids, drone.position));
      }
    } else if (catalogHighlightId && !flyTo.active) {
      layer.setHighlighted(new Set([catalogHighlightId]));
      ui?.updateIdentifyPanel([]);
    } else if (!flyTo.active && !drone.identifyMode) {
      layer.clearHighlights();
      ui?.updateIdentifyPanel([]);
    }
  });

  // P4.T5: pulse authorisation-airspace outlines at 1 Hz so the user sees
  // the volume that's currently capping their altitude.
  _safe("geofence-flash", () => layer.tickGeofenceFlash(dt));

  // B11.T8: interior-fill fade — eases wall-mesh opacity toward 0.15x for
  // volumes containing the drone (outline + fresnel rim untouched). No-op
  // when the display option is off (see groundDetail.interiorFade below).
  _safe("interior-fade", () => layer.updateInteriorFade(dt, drone.position));

  // B11.T10: focus mode — recomputed at the same per-frame cadence as the
  // fade pass just above (containing volumes are already a live query this
  // frame; the two never fight over the same volume's clone — see
  // AirspaceLayer.setFocus doc comment). Runs AFTER interior-fade (so a
  // freshly-faded containing volume's material is settled before focus
  // decides what to leave alone) and BEFORE label-scales (so
  // updateLabelScales sees the current-frame kept set, not last frame's).
  _safe("focus-mode", () => { if (focusIsOn()) layer.setFocus(_computeFocusKeptSet()); });

  _safe("label-scales", () => layer.updateLabelScales(camera, renderer));
  _safe("city-scales", () => cityBeacons.updateScales(camera, renderer));
  _safe("airport-scales", () => airportBeacons?.updateScales(camera, renderer));
  _safe("range-rings", () => rangeRings.update(drone.position, camera, renderer, ui?.unitSystem === "aero", dt));
  _safe("province-scales", () => provinceLines?.updateScales(camera, renderer));
  _safe("liveflights", () => liveFlights.update(dt, camera.position));
  _safe("liveflights-labels", () => liveFlights.updateLabelScales(camera, renderer));
  // B11.T9: altitude/distance declutter laws (src/declutter.js) — must run
  // AFTER province-scales/airport-scales/label-scales/range-rings/
  // liveflights-labels above: each of those already rewrites its own
  // material.opacity fresh every frame from its own distance/rank logic,
  // and this pass multiplies a law factor on top of whatever they just
  // wrote (see declutter.js file header for why that composition is safe
  // and requires no separate restore for those layers).
  _safe("declutter", () => declutterLayers?.update(camera, drone, dt));
  _safe("ufos", () => ufos.update(dt));
  _safe("crawlers", () => crawlers.update(dt));
  _safe("shadow", () => _updatePlayerShadow(dt));
  _safe("audio", () => audio.update(dt, droneStateForAudio()));
  _safe("game", () => game.update(dt));
  _safe("aim", () => aim.update(dt));
  _safe("weapons", () => weapons.update(dt));
  _safe("tutorial", () => tutorial.update(dt));
  // B11.T5: edge-triggered tutorial start/end notification. tutorial.js and
  // gameMode.js's update() are out of scope for this task (inert-while-IDLE
  // contract on the latter), so this polls the existing public `active`
  // getter at the call site main.js already owns — rising edge = start
  // (entered from gameMode._startTutorial, which keeps the FSM in BRIEFING
  // since P0-B2), falling edge = end (tutorial.abort() or the done-dismiss
  // handler — both fire tutorial.onEnd, which re-shows the briefing).
  _safe("tutorial-appmode", () => {
    const nowActive = !!tutorial.active;
    if (nowActive && !_tutorialWasActive) appMode.notifyTutorialStart();
    else if (!nowActive && _tutorialWasActive) appMode.notifyTutorialEnd();
    _tutorialWasActive = nowActive;
  });

  if (ui) {
    _safe("hud", () => ui.updateHUD(dt));
    _safe("minimap", () => ui.drawMinimap());
  }
  _safe("common-map", () => commonMap.update(dt, camera));
  _safe("render", () => gfx.render(dt));
  _safe("debug-overlay", () => debugOverlay.update());
  rafId = requestAnimationFrame(loop);
}

// P6.T3: gate startup on pointer capability. Touch-only → show the
// blocking notice and wait for an explicit "Try anyway"; otherwise start
// immediately.
const isTouchOnly = matchMedia("(pointer: coarse)").matches && !matchMedia("(pointer: fine)").matches;
if (isTouchOnly) {
  const mn = document.getElementById("mobileNotice");
  if (mn) mn.style.display = "flex";
  const btn = document.getElementById("mobileTryAnyway");
  if (btn) {
    btn.addEventListener("click", () => {
      if (mn) mn.style.display = "none";
      startSim();
    }, { once: true });
  } else {
    startSim();   // no opt-in button present → don't hard-block
  }
} else {
  startSim();
}

document.addEventListener("visibilitychange", () => {
  if (!simStarted) return;
  if (document.hidden) {
    if (rafId !== null) cancelAnimationFrame(rafId);
    rafId = null;
  } else if (rafId === null) {
    lastT = performance.now();
    rafId = requestAnimationFrame(loop);
  }
});

window.__sim = {
  scene, camera, drone, layer, ground, flightHistory, tourGuide, ui, simMode,
  simState, ceilings, renderer, liveFlights, follow,
  physics: { RigidBody, QuadrotorModel, FixedWingModel },
  debugOverlay, game, audio, aim, weapons,
  ufos, crawlers,
  daynight, cityLights, gLimitWatch,
  uiPrefs,
  appMode,
  uiProfiles, commonMap,
};
