// drone.js — 6DoF drone movement with WASD + Q/E + mouse-look, plus pointer-lock.
import * as THREE from "three";
import { FlightMode, EasyMode, resolveMode } from "./modes.js";
import { tier, GATED } from "./tier.js";
import { QuadrotorModel, FixedWingModel } from "./physics.js";
import { getInputSettings, pollGamepad, gamepadActive } from "./input.js";
import { currentWind, DEFAULT_WIND } from "./wind.js";
import { BatterySystem, ReturnToHome, RadioLink, Geofence } from "./failures.js";
import { isMilitaryAirspace } from "./airspace.js";
import { AGL as terrainAGL, elevationAt } from "./terrain.js";
import { worldToGeo } from "./coords.js";
import { simState } from "./simState.js";
import { inputAllowed } from "./inputGuard.js";
import { animateAircraft, createAircraft, createAircraftStill, disposeAircraft } from "./aircraft/index.js";

const KMH_TO_MS = 1 / 3.6;
const BOOST_FACTOR = 3;
const PITCH_LIMIT = (85 * Math.PI) / 180;
const MOUSE_SENSITIVITY = 0.0022;
const DOWN_PITCH = -Math.PI / 2 + 0.002;

// Which aircraft each speed button flies, and which one stands in for live
// traffic. The models are in src/aircraft/, in real metres, nose toward -z.
const PRESET_AIRCRAFT = { "1x": "mavic3", cessna172: "cessna172", learjet: "learjet35", b777: "b777", "100x": "ufo" };
const TRAFFIC_AIRCRAFT = { light: "cessna172", bizjet: "learjet35", narrowbody: "narrowbody", heavy: "b777", ufo: "ufo" };

/** One aircraft of other traffic by bucket (see bucketForFlight in flightSources.js). */
export function buildLiveAircraftModel(bucket) {
  const id = TRAFFIC_AIRCRAFT[bucket] ?? "narrowbody";
  return id === "ufo" ? createAircraft(id) : createAircraftStill(id);
}

/**
 * Absolute cruise speeds (km/h) per preset button.
 *  - `kmh`     : cruise / hover-max
 *  - `minKmh`  : minimum forward speed for fixed-wing — at or below stall+10%
 *                airplanes cannot stop or reverse; drone/UFO use 0 (can hover).
 *  - `model`   : flight model ("free" = 6-DoF strafing; "airplane" = always-
 *                forward + ailerons).
 *  - `display` : friendly label for HUD/captions.
 */
export const SPEED_PRESETS = [
  { id: "1x",        label: "1×",         kmh: 50,     minKmh: 0,   model: "free",     display: "Mavic 3 drone", boostCap: 4   },
  { id: "cessna172", label: "Cessna 172", kmh: 226,    minKmh: 130, model: "airplane", display: "Cessna 172",    boostCap: 1.5 },
  { id: "learjet",   label: "Learjet",    kmh: 850,    minKmh: 240, model: "airplane", display: "Learjet",       boostCap: 1.1 },
  { id: "b777",      label: "Boeing 777", kmh: 920,    minKmh: 370, model: "airplane", display: "Boeing 777",    boostCap: 1.0 },
  { id: "100x",      label: "100×",       kmh: 10_000, minKmh: 0,   model: "free",     display: "UFO",           boostCap: 5   },
];

export function presetById(id) {
  return SPEED_PRESETS.find((p) => p.id === id) ?? SPEED_PRESETS[0];
}

export class Drone {
  constructor(camera, domElement) {
    this.camera = camera;
    this.dom = domElement;

    this.position = new THREE.Vector3(0, 200, 0);
    this.bodyYaw = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.yaw = 0;
    this.pitch = 0;

    // Aircraft body — switches model by speed preset (Mavic 3 / Cessna /
    // Learjet / 777 / UFO). Container is always added to the scene;
    // inner model is swapped on setSpeedPreset(). Hidden in 1st-person view.
    this.mesh = new THREE.Group();
    this._currentModel = null;
    this._buildModelForPreset("1x");

    this.keys = new Set();
    this.hover = false;
    this.locked = false;
    this.speedPresetId = "1x";   // P0-B1: Mavic by default (was the 100× UFO)
    this.cruiseSpeedMs = presetById("1x").kmh * KMH_TO_MS;
    this.currentSpeed = 0;
    this.flightLocked = false;

    /**
     * Effective flight mode (FlightMode enum from ./modes.js). Honours Easy
     * Mode, so this is HOVERCRAFT by default until the user presses M.
     * Dispatch lives in update() below.
     */
    this.flightMode = resolveMode("1x");
    /** Smoothed forward airspeed (m/s) for airplane mode. */
    this.airspeedMs = presetById("1x").kmh * KMH_TO_MS;
    /** Target roll (rad) commanded by A/D in airplane mode. */
    this._targetRoll = 0;
    /** Global pause flag — `P` key / Pause button. Freezes everything except UI. */
    this.paused = false;
    this.identifyMode = false;
    /** @type {null | 'down' | 'left' | 'right'} */
    this.cameraMode = null;
    /** 'first' (in-cockpit) or 'third' (chase cam). */
    this.viewPerson = "third";
    this._currentModel.visible = true;
    /** How far the chase camera stands off: 1 = the model's own distance. */
    this.chaseZoom = 1;
    this._chaseLag = 0;                // rad the chase camera trails a turn by
    this._lastYaw = 0;
    this.nightFactor = 0;              // set by main.js, for the lamps
    this.onIdentifyToggle = null;
    this.onCameraModeChange = null;
    this.onViewPersonChange = null;
    this.onPauseChange = null;
    this.onPresetKeySwitch = null;     // notify UI to sync speed buttons
    this.onFlightModeChange = null;    // notify UI when flightMode resolves to a different value
    this.onGated = null;               // A4: Realistic (K) refused while free — main.js shows toast + unlock card
    this.onGamepadGated = null;        // A4: a gamepad seen while free — once per session

    // Hoisted scratch vectors — avoid per-frame allocation in hot paths.
    this._fwdVec = new THREE.Vector3();
    this._rightVec = new THREE.Vector3();
    this._moveVec = new THREE.Vector3();

    // P3.T3: second-order quadrotor controller. Active when flightMode ===
    // DRONE (Mavic 3 with Easy Mode off). State persists across frames so
    // commanded tilt has somewhere to live between physicsStep calls.
    this._quadrotor = new QuadrotorModel();

    // P3.T5: second-order fixed-wing model. Active when flightMode ===
    // AIRPLANE (Cessna / Learjet / 777 with Easy Mode off). Owns airspeed,
    // throttle, bank, pitch (γ); host owns yaw + world position.
    this._fixedwing = new FixedWingModel();

    // B8.T2: buffet timer (s). Non-zero only when in airplane pre-stall band.
    // Used in _syncCamera to add a camera-only pitch jitter.
    this._buffetT = 0;

    // B10.T8: total load factor n. Written by the fixed-wing step each
    // physics substep; 1.0 in every other mode (easy/hover/UFO/quadrotor).
    this._loadFactor = 1.0;

    // P3.T6: gamepad / input pipeline. Settings are loaded once from
    // localStorage and re-read by reloadInputSettings() when the UI panel
    // writes through. _padState is refreshed each physicsStep so the
    // controllers (DRONE / AIRPLANE) can blend pad sticks with keyboard.
    this._inputSettings = getInputSettings();
    this._padState = null;

    // P3.T9: wind field. Only applies in realistic modes (AIRPLANE / DRONE);
    // Hovercraft (Easy Mode) and UFO stay drift-free. _windSettings is a
    // mutable copy of DEFAULT_WIND so the UI can dial direction / speed
    // or pin variability to 0 for reproducible tests.
    this._windSettings = { ...DEFAULT_WIND };
    this._lastWind = { vec3: { x: 0, z: 0 }, speedMs: 0, dirDeg: 0 };
    this._simTime = 0;

    // P4.T1: battery model. Active only when flightMode resolves to DRONE
    // (Mavic 3 in realistic mode). Other presets / modes leave it idle at
    // 100% so the chip stays visible but doesn't drift.
    this.battery = new BatterySystem();

    // P4.T2: Return-to-Home state machine. Mavic-only; the override sticks
    // ride the QuadrotorModel pipeline via _updateDrone. Home defaults to
    // (0, 0, 0) — set on first DRONE-mode takeoff (y >= 1.5 m heuristic).
    this.rth = new ReturnToHome();
    this._homeArmed = false;

    // P4.T3: radio link. Quality + dropout state driven by straight-line
    // distance from rth.home. While inDropout, pilot input is suppressed
    // (zero sticks → quadrotor lerps to hover) and lostS accumulates;
    // > 3 s of contiguous loss triggers signal-RTH via the host wiring.
    this.radio = new RadioLink();

    // P4.T5: tiered geofence. Pure evaluator — host owns the AirspaceLayer
    // and feeds membership queries each substep. Set via setAirspaceLayer()
    // from main.js after the layer JSON has finished loading.
    this.geofence = new Geofence();
    this._airspaceLayer = null;
    this._lastSafePos = null;

    // B10.T3: terrain floor cache. Sampled ≤2 Hz in physicsStep; clamped on
    // teleport() immediately so warps never spawn underground.
    this._terrainFloor  = 1.5;   // elev + 1.5; initialised to sea-level safe value
    this._terrainElevTimer = 0.5; // force immediate sample on first physicsStep

    this._bindEvents();
  }

  // ---------------- Aircraft models ----------------
  /** Put the preset's aircraft on the body. */
  _buildModelForPreset(presetId) {
    if (this._currentModel) {
      this.mesh.remove(this._currentModel);
      disposeAircraft(this._currentModel);
    }
    const model = createAircraft(PRESET_AIRCRAFT[presetId] ?? "ufo");
    // viewPerson may still be undefined when called from the constructor
    // (constructor calls this BEFORE setting viewPerson). Treat undefined as
    // first-person → invisible chase mesh.
    model.visible = (this.viewPerson === "third");
    this.mesh.add(model);
    this._currentModel = model;
  }

  _applyCameraMode() {
    if (this.cameraMode === "down") {
      this.yaw = this.bodyYaw;
      this.pitch = DOWN_PITCH;
    } else if (this.cameraMode === "left") {
      this.yaw = this.bodyYaw - Math.PI / 2;
      this.pitch = -0.06;
    } else if (this.cameraMode === "right") {
      this.yaw = this.bodyYaw + Math.PI / 2;
      this.pitch = -0.06;
    } else {
      this.yaw = this.bodyYaw;
      this.pitch = this.bodyPitch;
    }
  }

  _viewModeFromKey(key) {
    if (key === "arrowdown") return "down";
    if (key === "arrowleft") return "left";
    if (key === "arrowright") return "right";
    return null;
  }

  _setCameraMode(mode) {
    const next = this.cameraMode === mode ? null : mode;
    this.cameraMode = next;
    this._applyCameraMode();
    this._syncCamera();
    this.onCameraModeChange?.(this.cameraMode);
  }

  _syncCamera() {
    // Aircraft mesh always sits at the body position.
    this.mesh.position.copy(this.position);
    this.mesh.rotation.order = "YXZ";
    this.mesh.rotation.y = this.bodyYaw;
    this.mesh.rotation.x = this.bodyPitch;
    this.mesh.rotation.z = this.bodyRoll;     // airplane bank visible in 3rd-person

    // Camera position: 1st-person = at body; 3rd-person = chase from behind.
    const chasing = this.viewPerson === "third" && !this.cameraMode;   // the arrow-key views look out from the aircraft
    this._currentModel.visible = chasing;
    if (chasing) {
      const { chase, lift } = this._currentModel.userData;
      const back = chase * 1.2 * this.chaseZoom;   // clear of the dock along the bottom
      const up = lift * 0.8 * this.chaseZoom;
      // Chase vector: behind aircraft (along +Z in body local → world via yaw/pitch),
      // raised by `up`. Camera yaw matches body yaw so the aircraft fills the frame.
      const yaw = this.bodyYaw - this._chaseLag;
      const pitch = this.bodyPitch * 0.6;   // less than the aircraft, so a climb shows
      const cosP = Math.cos(pitch), sinP = Math.sin(pitch);
      // Forward unit vec (same as Drone.forward())
      const fx = -Math.sin(yaw) * cosP;
      const fy =  sinP;
      const fz = -Math.cos(yaw) * cosP;
      this.camera.position.set(
        this.position.x - fx * back,
        this.position.y - fy * back + up,
        this.position.z - fz * back,
      );
      // B8.T2: camera-only buffet jitter — zero effect above 1.1·Vs or outside airplane mode.
      const pitchJitter = this._buffetT > 0
        ? Math.sin(this._buffetT * 2 * Math.PI * 9) * 0.0026
        : 0;
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.y = yaw;
      this.camera.rotation.x = pitch - 0.05 + pitchJitter;   // slight tilt-down so aircraft sits high in frame
    } else {
      // B8.T2: camera-only buffet jitter for first-person view.
      const pitchJitter = this._buffetT > 0
        ? Math.sin(this._buffetT * 2 * Math.PI * 9) * 0.0026
        : 0;
      this.camera.position.copy(this.position);
      this.camera.rotation.order = "YXZ";
      this.camera.rotation.y = this.yaw;
      this.camera.rotation.x = this.pitch + pitchJitter;
    }
  }

  setViewPerson(person) {
    const next = (person === "third") ? "third" : "first";
    if (next === this.viewPerson) return;
    this.viewPerson = next;
    if (this._currentModel) this._currentModel.visible = (next === "third");
    this._syncCamera();
    this.onViewPersonChange?.(next);
  }

  toggleViewPerson() {
    this.setViewPerson(this.viewPerson === "first" ? "third" : "first");
  }

  _bindEvents() {
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === "i") {
        if (!inputAllowed("identify")) { e.preventDefault(); return; }
        // Identify is suppressed while the tour is running — the tour owns the
        // highlight/narration loop and identify would race with it.
        if (this.flightLocked) {
          e.preventDefault();
          return;
        }
        this.identifyMode = !this.identifyMode;
        this.onIdentifyToggle?.(this.identifyMode);
        e.preventDefault();
        return;
      }
      const viewMode = this._viewModeFromKey(k);
      if (viewMode) {
        this._setCameraMode(viewMode);
        e.preventDefault();
        return;
      }
      // 'V' = toggle 1st ↔ 3rd person chase cam. Works in tour too — handy for
      // sightseeing the orbit, doesn't fight the tour's drone control because
      // it only swaps camera placement, not body position.
      if (k === "v") {
        if (!inputAllowed("viewToggles")) { e.preventDefault(); return; }
        this.toggleViewPerson();
        e.preventDefault();
        return;
      }
      // 'P' = pause/resume simulation (drone, tour, flyTo). UI also wires a
      // Pause button in the telemetry HUD that mirrors this.
      if (k === "p") {
        if (!inputAllowed("pause")) { e.preventDefault(); return; }
        this.paused = !this.paused;
        this.onPauseChange?.(this.paused);
        e.preventDefault();
        return;
      }
      // 'R' = toggle Return-to-Home. Only meaningful in DRONE mode; in
      // other modes we no-op (other presets don't have a Mavic battery
      // budget or quadrotor stick pipeline to override). Note: the
      // playbook P4.T2 said "H" but H was already bound to ui.toggleAttitude
      // (the horizon indicator, from P1.T-era). R = "Return" matches the
      // standard drone-sim convention and avoids the binding collision —
      // same deviation pattern as P0.T6 (M → K).
      if (k === "r") {
        if (this.flightMode === FlightMode.DRONE) {
          if (this.rth.active) this.rth.disengage();
          else this.rth.engage("manual");
        }
        e.preventDefault();
        return;
      }
      // 'K' = toggle Easy Mode (Hovercraft) ↔ Realistic. Re-resolve the
      // current preset through resolveMode() so flightMode reflects the new
      // EasyMode flag and the UI mode chip refreshes via onFlightModeChange.
      // Note: the playbook P0.T6 spec said "M", but M was already bound to
      // ui.toggleMapPrimary; K was the next unused mnemonic ("Kinematic").
      if (k === "k") {
        if (!inputAllowed("viewToggles")) { e.preventDefault(); return; }
        // A4: the Realistic flight model is Full. Turning it on while free is
        // refused (toast + unlock card via main.js); turning it off is always allowed.
        if (EasyMode.enabled && tier.gated(GATED.realistic)) { this.onGated?.(GATED.realistic); e.preventDefault(); return; }
        EasyMode.enabled = !EasyMode.enabled;
        this.setSpeedPreset(this.speedPresetId);
        e.preventDefault();
        return;
      }
      // 1..5 → select aircraft preset in the same order as SPEED_PRESETS.
      // 1 Mavic 3 · 2 Cessna · 3 Learjet · 4 B777 · 5 UFO.
      if (k >= "1" && k <= "5") {
        const idx = parseInt(k, 10) - 1;
        const preset = SPEED_PRESETS[idx];
        if (preset) {
          this.setSpeedPreset(preset.id);
          this.onPresetKeySwitch?.(preset.id);
        }
        e.preventDefault();
        return;
      }
      if (this.flightLocked) return;
      this.keys.add(k);
      if (k === " ") {
        this.hover = !this.hover;
        e.preventDefault();
      }
    });
    window.addEventListener("keyup", (e) => {
      if (this.flightLocked) return;
      const k = e.key.toLowerCase();
      if (this._viewModeFromKey(k)) return;
      this.keys.delete(k);
    });
    window.addEventListener("blur", () => { this.keys.clear(); });

    this.dom.addEventListener("click", () => {
      this.dom.requestPointerLock?.();
    });
    document.addEventListener("pointerlockchange", () => {
      this.locked = document.pointerLockElement === this.dom;
    });

    let dragging = false;
    this.dom.addEventListener("mousedown", () => { dragging = true; });
    window.addEventListener("mouseup", () => { dragging = false; });
    document.addEventListener("mousemove", (e) => {
      if (this.cameraMode) return;
      if (this.locked || dragging) {
        // P3.T6: mouse sensitivity is a user setting (settings panel slider).
        // Falls back to the module-level default if input settings weren't
        // loaded yet (e.g. in tests that bypass the constructor wiring).
        const sens = this._inputSettings?.mouseSensitivity ?? MOUSE_SENSITIVITY;
        this.bodyYaw -= e.movementX * sens;
        this.bodyPitch -= e.movementY * sens;
        this.bodyPitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, this.bodyPitch));
        this.yaw = this.bodyYaw;
        this.pitch = this.bodyPitch;
      }
    });
  }

  forward() {
    const yaw = this.bodyYaw;
    const pitch = this.cameraMode === "down" ? 0 : this.bodyPitch;
    return this._fwdVec.set(
      -Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    );
  }

  right() {
    return this._rightVec.set(Math.cos(this.bodyYaw), 0, -Math.sin(this.bodyYaw));
  }

  headingDeg() {
    let h = (-this.bodyYaw * 180) / Math.PI;
    h = ((h % 360) + 360) % 360;
    return h;
  }

  setSpeedPreset(id) {
    const p = presetById(id);
    const changed = (this.speedPresetId !== p.id);
    this.speedPresetId = p.id;
    this.cruiseSpeedMs = p.kmh * KMH_TO_MS;
    const prevMode = this.flightMode;
    this.flightMode = resolveMode(p.id);
    const modeChanged = prevMode !== this.flightMode;
    // Airplane mode: rebalance fixed-wing aero to the new preset; airspeed
    // enters at cruise, throttle at the drag-balance value, bank/pitch level.
    if (this.flightMode === FlightMode.AIRPLANE) {
      this._fixedwing.configure(p.id);
      this.airspeedMs = this._fixedwing.airspeedMs;
      this._targetRoll = 0;
      this.bodyRoll = 0;
      this.bodyPitch = 0;
      this.hover = false;  // hover meaningless for fixed-wing
    } else {
      this.bodyRoll = 0;   // hovercraft / drone / UFO stay level
      this.bodyPitch = 0;
      this._targetRoll = 0;
    }
    // P3.T3/P3.T5: actuator state must not carry over between presets or
    // modes (a Mavic lean leaking into a Cessna, or a stalled Cessna
    // resurrecting as a fresh 777, is a UX bug). Reset whenever the mode
    // resolution changes OR the preset itself changes.
    if (modeChanged || changed) { this._quadrotor.reset(); this._buffetT = 0; }
    if (changed) {
      this._buildModelForPreset(p.id);
      if (this.viewPerson === "third") this._syncCamera();
    }
    if (modeChanged) this.onFlightModeChange?.(this.flightMode);
  }

  activePreset() {
    return presetById(this.speedPresetId);
  }

  /**
   * P3.T6: pick up an updated input-settings snapshot. Called by the UI
   * panel after writing through localStorage. Cheap; safe to call on every
   * settings-panel change.
   */
  reloadInputSettings() {
    this._inputSettings = getInputSettings();
  }

  // P3.T1: physics integration runs at fixed 120 Hz from main.js. Anything
  // that advances state (mode dispatch, position clamp) lives here so frame
  // rate cannot change motion per wall-second.
  physicsStep(dt) {
    if (this.flightLocked || this.paused) return;

    // B10.T3: terrain floor — resample elevationAt at ≤2 Hz (0.5 s accumulator).
    this._terrainElevTimer += dt;
    if (this._terrainElevTimer >= 0.5) {
      this._terrainElevTimer = 0;
      const { lat, lon } = worldToGeo(this.position.x, this.position.z);
      this._terrainFloor = elevationAt(lat, lon) + 1.5;
    }

    // P3.T6: refresh gamepad snapshot once per substep. pollGamepad returns
    // null if no controller is connected, so keyboard-only paths are
    // unchanged when no pad is present.
    this._padState = pollGamepad(this._inputSettings);
    // A4: gamepad control is Full. The snapshot is dropped while free; the
    // first *use* of a pad in a session (a stick, button or trigger, not a
    // pad merely plugged in) gets one toast + the unlock card.
    if (this._padState && tier.gated(GATED.realistic)) {
      const used = gamepadActive(this._padState);
      this._padState = null;
      if (used && !this._gamepadGateShown) { this._gamepadGateShown = true; this.onGamepadGated?.(); }
    }

    let realistic = false;
    // B10.T8: default n = 1.0; the airplane branch overwrites it from the
    // fixed-wing model's published loadFactor.
    this._loadFactor = 1.0;
    switch (this.flightMode) {
      case FlightMode.AIRPLANE:
        this._updateAirplane(dt);
        realistic = true;
        break;
      case FlightMode.DRONE:
        this._updateDrone(dt);
        realistic = true;
        break;
      case FlightMode.HOVERCRAFT:
      case FlightMode.UFO:
      default:
        this._updateHovercraft(dt);
        break;
    }

    // P3.T9: ground velocity = air velocity + wind. The flight model
    // integrated position using air velocity (true-airspeed); here we
    // overlay the wind bias so the aircraft crabs over the ground while
    // its instruments still report TAS. Wind only applies in realistic
    // modes so Easy Mode / UFO remain rock-stable.
    if (realistic) {
      this._lastWind = currentWind(this.position, this._simTime, this._windSettings);
      this.position.x += this._lastWind.vec3.x * dt;
      this.position.z += this._lastWind.vec3.z * dt;
    } else {
      this._lastWind = { vec3: { x: 0, z: 0 }, speedMs: 0, dirDeg: 0 };
    }
    this._simTime += dt;

    // P4.T1: drain the Mavic's battery from the post-step telemetry. Only
    // active in DRONE mode; HOVERCRAFT / AIRPLANE / UFO leave the cell at
    // its current state-of-charge (UI dims the chip accordingly).
    const isDrone = (this.flightMode === FlightMode.DRONE);
    const qv = this._quadrotor?.velocityHoriz;
    const horizSpeed = qv ? Math.hypot(qv.x, qv.z) : 0;
    const climbMs = this._quadrotor?.currentClimb ?? 0;
    this.battery.step(dt, {
      isDroneMode: isDrone,
      climbMs,
      horizSpeedMs: horizSpeed,
      y: this.position.y,
    });

    // P4.T5: tiered geofence. Evaluated AFTER physics so the membership
    // query sees the integrated position. Applies to every flight mode —
    // the educational intent is "this airspace means something to *any*
    // pilot", not "this only matters for the Mavic". Tour mode is gated
    // out at the host (main.js skips physicsStep while tour/flyTo drive
    // the camera) so synthetic playback never triggers freezes.
    this._applyGeofence(dt);

    // B10.T3: clamp to terrain surface (elev + 1.5 m) in all flight modes.
    if (this.position.y < this._terrainFloor) this.position.y = this._terrainFloor;
  }

  // P4.T5 host wiring. main.js calls this once the AirspaceLayer JSON has
  // finished loading. Passing null disables the geofence (useful for tests
  // and headless runs).
  setAirspaceLayer(layer) {
    this._airspaceLayer = layer;
    this.geofence.reset();
    this._lastSafePos = { x: this.position.x, y: this.position.y, z: this.position.z };
  }

  _applyGeofence(dt) {
    this._capY = null;       // Strict-CAAT height cap here (m AMSL), when one applies
    this.heldAglM = null;    // ...and its height above ground while the drone sits on it
    const layer = this._airspaceLayer;
    if (!layer) return;
    const p = this.position;

    // Bug fix per pass3.md #11: use the unfiltered query so geofence still
    // fires even when the operator has hidden military airspaces visually.
    const unfiltered = layer.airspacesAtUnfiltered(p.x, p.y, p.z);
    const noFlyHits = [];
    const authHits = [];
    for (const a of unfiltered) {
      if (a.category === "Prohibited" || isMilitaryAirspace(a)) {
        noFlyHits.push({ id: a.id, shortName: a.shortName });
      } else if (a.category === "TMA" ||
                 (a.category === "CTR" && a.class === "D")) {
        authHits.push({ id: a.id, shortName: a.shortName });
      }
    }
    const advisory = layer.nearestLateralRingDistance(p.x, p.z, ["CTR", "TMA"]);

    // P4.T4: AGL pulled from the SRTM-baked terrain grid. terrainAGL()
    // falls back to p.y until loadTerrain() resolves at startup, so the
    // first few frames are AMSL-as-AGL — graceful degradation rather
    // than a transient throw.
    const agl = terrainAGL(p);

    const out = this.geofence.evaluate({
      y: p.y,
      agl,
      advisoryDistanceM: advisory.distanceM,
      advisoryInsideIds: advisory.insideIds,
      authHits,
      noFlyHits, strict: simState.isStrictCaat(),
    });

    // Betterment-2 P1.T4: the no-fly snapback is ENFORCEMENT — gate it on
    // Strict CAAT. Default OFF → advisory only (the warning toast still fires
    // from geofence.noFlyJustEntered, evaluated above), so tours and free
    // flight are never teleported out of Prohibited/military volumes.
    if (out.freeze && simState.isStrictCaat()) {
      if (this._lastSafePos) {
        this.position.x = this._lastSafePos.x;
        this.position.y = this._lastSafePos.y;
        this.position.z = this._lastSafePos.z;
      }
      // Zero the quadrotor's velocities so the controller can't immediately
      // ram the boundary again next substep. Other flight models read the
      // position back from this.position so reverting position is enough.
      if (this._quadrotor) {
        if (this._quadrotor.velocityHoriz) {
          this._quadrotor.velocityHoriz.x = 0;
          this._quadrotor.velocityHoriz.z = 0;
        }
        if ("velocityVert" in this._quadrotor) this._quadrotor.velocityVert = 0;
        if ("currentClimb" in this._quadrotor) this._quadrotor.currentClimb = 0;
      }
      this.airspeedMs = 0;
    } else {
      // Betterment-2 P1.T3: the authorisation-tier ceiling is ADVISORY by
      // default. We no longer clamp position.y here — that silently kicked
      // jets/airliners back to ~120 m AGL the instant they entered any TMA
      // (operator report E1: "fly to 1.5 km, get kicked back to 100 m").
      // Instead emit a transition-edged event for the alert queue (P2.T4) to
      // surface as a warning. Strict-CAAT mode re-applies a clamp for the
      // Mavic 3 only, below.
      this._authCeilingExceeded ??= false;
      const exceeded = out.clampY != null && p.y > out.clampY;
      // Strict CAAT holds the Mavic 3 (the drone) at 90 m above ground
      // everywhere, in or out of controlled airspace (owner ruling 2026-12-08).
      // Every other preset stays advisory; CAAT off never clamps.
      if (simState.isStrictCaat() && this.activePreset?.()?.id === "1x") {
        this._capY = p.y - agl + this.geofence.authCeilingAGLM;
        if (p.y > this._capY) {
          this.position.y = this._capY;
          if (this._quadrotor?.currentClimb > 0) this._quadrotor.currentClimb = 0;
        }
        // Read by the altitude advisor: a drone held on the limit is not in breach.
        if (p.y > this._capY - 0.5) this.heldAglM = this.geofence.authCeilingAGLM;
      }
      if (exceeded !== this._authCeilingExceeded) {
        this._authCeilingExceeded = exceeded;
        try {
          window.dispatchEvent(new CustomEvent("geofence:authCeilingExceeded", {
            detail: {
              exceeded,
              clampY: out.clampY ?? null,
              currentY: p.y,
              agl,
              authIds: [...this.geofence.authIds],
            },
          }));
        } catch { /* no window (unit tests) — state is still tracked */ }
      }
      // Update the last-safe sample only in air we could legally return to —
      // never while physically inside a no-fly volume (out.freeze). With CAAT
      // off the snapback doesn't fire, but we still keep a valid pre-incursion
      // anchor so enabling CAAT mid-flight reverts to somewhere sane.
      if (!out.freeze) {
        if (!this._lastSafePos) this._lastSafePos = { x: 0, y: 0, z: 0 };
        this._lastSafePos.x = this.position.x;
        this._lastSafePos.y = this.position.y;
        this._lastSafePos.z = this.position.z;
      }
    }

    // Drive the 1 Hz outline pulse for authorisation-tier airspaces.
    layer.setGeofenceFlash(new Set(this.geofence.authIds));
  }

  // P3.T1: per-frame, non-physics work — camera follow + model animation.
  // Called once per rAF tick with variable dt; physicsStep handles integration.
  update(dt) {
    if (this.flightLocked) {
      this.currentSpeed = 0;
      return;
    }
    if (this.paused) {
      this.currentSpeed = 0;
      this._syncCamera();
      return;
    }

    if (this.cameraMode) this._applyCameraMode();
    this._syncCamera();
    this._animateModel(dt);
  }

  /** Propellers, control surfaces, flaps, gear and lamps follow the flight. */
  _animateModel(dt) {
    const d = this.bodyYaw - this._lastYaw; this._lastYaw = this.bodyYaw;
    const turned = Math.atan2(Math.sin(d), Math.cos(d));
    this._chaseLag = Math.abs(turned) > 0.5 ? 0 : THREE.MathUtils.clamp((this._chaseLag + turned) * Math.exp(-dt / 0.28), -0.45, 0.45);
    const model = this._currentModel;
    if (!model?.visible) return;
    const plane = presetById(this.speedPresetId), air = plane.model === "airplane", keys = this.keys;
    const v = (this.flightMode === FlightMode.AIRPLANE ? this.airspeedMs : this.currentSpeed) * 3.6, rate = dt > 0 ? turned / dt : 0;
    const axis = (plus, minus) => Number(keys.has(plus)) - Number(keys.has(minus));
    const slow = air ? THREE.MathUtils.clamp(1 - (v - plane.minKmh) / (0.35 * plane.kmh), 0, 1) : 0, low = this.position.y - this._terrainFloor < 250;
    animateAircraft(model, dt, {
      power: this.flightMode === FlightMode.AIRPLANE ? Math.max(0.2, this._fixedwing.throttle ?? 1) : 1,
      roll: THREE.MathUtils.clamp(axis("a", "d") + rate * 0.5, -1, 1), pitch: THREE.MathUtils.clamp(this.bodyPitch * 1.2, -1, 1), yaw: THREE.MathUtils.clamp(rate, -1, 1),
      flaps: low ? slow : 0, gear: low && v < 420 ? 1 : 0, night: this.nightFactor, speed: v / plane.kmh,
    });
  }

  /**
   * P3.T3: Mavic 3 second-order controller (Realistic Mode, DRONE flightMode).
   *
   * W/S = pitch fore/aft (tilts the lift vector → horizontal accel).
   * A/D = roll left/right (lift vector tips → lateral accel).
   * Q/E = throttle down/up (commands a target climb rate).
   *
   * Inertia, drag, and actuator lag live in QuadrotorModel. This method just
   * collects stick inputs, runs the controller, and publishes the resulting
   * tilt as bodyPitch / bodyRoll so the third-person mesh and the attitude
   * indicator can render the lean. Yaw is unchanged — still mouse-look, so
   * the user can heading-point during a hover.
   *
   * Shift boosts the max tilt 1.5× (sport mode); Ctrl halves it (cine mode).
   * Hover flag (Space) zeros all stick input so the drone holds position.
   */
  _updateDrone(dt) {
    // P4.T2: snap launch home the first time we leave the ground in
    // DRONE mode (y >= 1.5 m). Without this, RTH would always return to
    // the world origin even if the user spawned somewhere else.
    if (!this._homeArmed && this.position.y >= 1.5) {
      this.rth.setHome(this.position);
      this._homeArmed = true;
    }

    // P4.T3: advance the radio link with the current distance-from-home
    // BEFORE the RTH step so RTH sees the updated lostS counter on the
    // same frame a dropout crosses the 3-second threshold.
    const home = this.rth.home;
    const dx = this.position.x - home.x;
    const dz = this.position.z - home.z;
    const distanceKm = Math.hypot(dx, dz) / 1000;
    this.radio.step(dt, { distanceKm });

    // RTH override — when active, the state machine drives the sticks
    // instead of the pilot. Pad / keyboard input is suppressed for the
    // duration (R key can still toggle disengage).
    //
    // batteryPct is passed unconditionally: we're already inside
    // _updateDrone (i.e. flightMode === DRONE), and the battery's .active
    // flag won't have flipped to true until *after* the host runs
    // battery.step() later in physicsStep. Gating on .active would race
    // the first auto-engage frame.
    const rthOut = this.rth.step(dt, {
      position: this.position,
      yaw: this.bodyYaw,
      batteryPct: this.battery.pct,
      signalLostS: this.radio.lostS,
      maxY: this._capY,
    });
    if (rthOut) {
      this.bodyYaw = rthOut.yaw;
      const out = this._quadrotor.step(dt, {
        pitchStick: rthOut.pitchStick,
        rollStick:  rthOut.rollStick,
        throttleStick: rthOut.throttleStick,
        yaw: this.bodyYaw,
        position: this.position,
      });
      this.bodyPitch = out.pitch;
      this.bodyRoll  = out.roll;
      this.currentSpeed = Math.hypot(out.horizSpeed, out.climb);
      return;
    }

    let pitchStick = 0, rollStick = 0, throttleStick = 0;
    // P4.T3: while the radio is in a dropout, pilot input is dropped on
    // the floor (zero sticks → quadrotor's actuator lerps to hover and
    // commandedClimb falls to 0; the aircraft drifts to a stable lean).
    // RTH already returned an override above when active, so we only get
    // here when the dropout is happening to a free-flying pilot.
    const linkDown = this.radio.inDropout;

    if (!this.hover && !linkDown) {
      // W tips nose-DOWN to fly forward, so it commands NEGATIVE pitch (our
      // convention: +pitch = nose-up). S inverts. A/D map to left/right bank.
      if (this.keys.has("w")) pitchStick -= 1;
      if (this.keys.has("s")) pitchStick += 1;
      if (this.keys.has("a")) rollStick  += 1;     // +roll = left bank
      if (this.keys.has("d")) rollStick  -= 1;
      if (this.keys.has("e")) throttleStick += 1;
      if (this.keys.has("q")) throttleStick -= 1;

      // P3.T6: gamepad sticks add to keyboard sticks; combined value is
      // clamped to ±1 by the QuadrotorModel. Pad yaw rotates bodyYaw at
      // YAW_RATE rad/s so rudder/heading works without a mouse.
      const pad = this._padState;
      if (pad) {
        pitchStick    += pad.pitch;
        rollStick     += pad.roll;
        throttleStick += pad.throttle;
        const YAW_RATE = (90 * Math.PI) / 180;     // 90°/s
        this.bodyYaw += pad.yaw * YAW_RATE * dt;
      }
    }
    // Sport / cine modifiers shape the tilt envelope, not the controller.
    const tiltScale = this.keys.has("shift") ? 1.5
                    : this.keys.has("control") ? 0.5
                    : 1;
    pitchStick *= tiltScale;
    rollStick  *= tiltScale;

    const out = this._quadrotor.step(dt, {
      pitchStick,
      rollStick,
      throttleStick,
      yaw: this.bodyYaw,
      position: this.position,
    });

    // Publish actuator state to the host so HUD + third-person mesh see it.
    this.bodyPitch = out.pitch;
    this.bodyRoll  = out.roll;
    this.currentSpeed = Math.hypot(out.horizSpeed, out.climb);
  }

  /**
   * Hovercraft (Easy Mode default): kinematic 6-DoF strafe — go in any
   * direction, no inertia. Used by HOVERCRAFT and UFO modes.
   */
  _updateHovercraft(dt) {
    const preset = presetById(this.speedPresetId);
    const cappedBoost = Math.min(BOOST_FACTOR, preset.boostCap ?? BOOST_FACTOR);
    const boostMult = this.keys.has("shift") ? cappedBoost : 1;
    const precisionMult = this.keys.has("control") ? 1 / 3 : 1;  // Ctrl = fine positioning
    const speed = this.cruiseSpeedMs * boostMult * precisionMult;
    const fwd = this.forward();
    const rt = this.right();

    const move = this._moveVec.set(0, 0, 0);
    let vy = 0;

    if (!this.hover) {
      if (this.keys.has("w")) move.add(fwd);
      if (this.keys.has("s")) move.sub(fwd);
      if (this.keys.has("a")) move.sub(rt);
      if (this.keys.has("d")) move.add(rt);

      if (this.keys.has("e")) vy += 1;
      if (this.keys.has("q")) vy -= 1;
    }

    if (move.lengthSq() > 0) move.normalize();
    move.multiplyScalar(speed * dt);
    this.position.add(move);
    this.position.y += vy * speed * dt;

    const horiz = move.length() / Math.max(dt, 1e-6);
    const vert = Math.abs(vy * speed);
    this.currentSpeed = Math.hypot(horiz, vert);
  }

  /**
   * Fixed-wing physics: delegates to FixedWingModel for stall + energy
   * trade + bank-coupled induced drag. The model owns airspeed, throttle,
   * bank, and pitch (γ); the host owns yaw (mouse-look adds to it too)
   * and the world position.
   *
   * Sticks:
   *   - W / S = throttle up / down (lerps toward target thrust)
   *   - A / D = left / right bank
   *   - E / Q = pitch up / down (positive pitch = nose-up = climb)
   * Stall (airspeed < 1.05·Vs) forces nose-down + altitude sink; only
   * thrust + nose-down attitude recovers it.
   */
  _updateAirplane(dt) {
    let pitchStick = 0, rollStick = 0, throttleStick = 0;
    if (this.keys.has("e")) pitchStick += 1;
    if (this.keys.has("q")) pitchStick -= 1;
    if (this.keys.has("a")) rollStick  += 1;   // +roll = left bank
    if (this.keys.has("d")) rollStick  -= 1;
    if (this.keys.has("w")) throttleStick += 1;
    if (this.keys.has("s")) throttleStick -= 1;

    // P3.T6: gamepad sticks add to keyboard sticks (FixedWingModel clamps
    // to ±1). Pad yaw acts as rudder — rotate bodyYaw at RUDDER_RATE.
    const pad = this._padState;
    if (pad) {
      pitchStick    += pad.pitch;
      rollStick     += pad.roll;
      throttleStick += pad.throttle;
      const RUDDER_RATE = (45 * Math.PI) / 180;   // 45°/s (gentler than drone)
      this.bodyYaw += pad.yaw * RUDDER_RATE * dt;
    }

    const out = this._fixedwing.step(dt, {
      pitchStick,
      rollStick,
      throttleStick,
      yaw: this.bodyYaw,
      position: this.position,
    });

    // Publish controller state to the host so HUD + third-person mesh see it.
    this.bodyPitch = out.pitch;
    this.bodyRoll  = out.roll;
    this.bodyYaw  += out.yawDelta;
    this.airspeedMs = out.airspeed;
    this._targetRoll = out.roll;   // keep snapshot/restore in sync
    this.currentSpeed = out.airspeed;

    // B10.T8: publish total load factor (turn + pitch-rate terms).
    this._loadFactor = out.loadFactor;

    // B8.T2: accumulate buffet timer while in pre-stall band (airspeed < 1.1·Vs).
    // B10.T8: ALSO buffet on G-limit proximity (|n| > 0.9 × per-preset limit);
    // accumulation speeds up as |n| approaches the limit so the camera jitter
    // (driven by _buffetT at ~1102) reads progressively rougher.
    const n = out.loadFactor;
    const gLim = n >= 0 ? (this._fixedwing.gLimitPos ?? Infinity)
                        : -(this._fixedwing.gLimitNeg ?? -Infinity);
    const gFrac = Math.abs(n) / gLim;   // 1.0 = at the limit
    if (out.airspeed < 1.1 * this._fixedwing.Vs) {
      this._buffetT += dt;
    } else if (gFrac > 0.9) {
      this._buffetT += dt * Math.min(3, 1 + (gFrac - 0.9) * 20);
    } else {
      this._buffetT = 0;
    }
  }

  snapshot() {
    return {
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      yaw: this.bodyYaw,
      pitch: this.bodyPitch,
      speedPresetId: this.speedPresetId,
      hover: this.hover,
      cameraMode: this.cameraMode,
      bodyRoll: this.bodyRoll,
    };
  }

  restore(s) {
    if (!s) return;
    this.bodyYaw = s.yaw;
    this.bodyPitch = s.pitch;
    this.cameraMode = s.cameraMode ?? null;
    this.teleport(s.x, s.y, s.z, s.yaw, s.pitch);
    if (s.speedPresetId) this.setSpeedPreset(s.speedPresetId);
    else if (s.speedMultiplier) {
      const map = { 1: "1x", 5: "cessna172", 20: "learjet", 50: "b777", 100: "100x" };
      this.setSpeedPreset(map[s.speedMultiplier] ?? "100x");
    }
    // bodyRoll must be applied AFTER teleport() and setSpeedPreset(): the latter
    // resets bodyRoll/_targetRoll to 0 when switching presets, so a banked
    // snapshot would otherwise level out.
    this.bodyRoll = s.bodyRoll ?? 0;
    this._targetRoll = this.bodyRoll;
    this.hover = s.hover ?? false;
    this._applyCameraMode();
  }

  // B10.T3: event-driven terrain-floor refresh for warp arrivals (teleport,
  // flyTo completion). Keeps the per-frame path at ≤2 Hz; this is one extra
  // sample per arrival. Returns the floor so callers can clamp immediately.
  resampleTerrainFloor(x = this.position.x, z = this.position.z) {
    const { lat, lon } = worldToGeo(x, z);
    this._terrainFloor = elevationAt(lat, lon) + 1.5;
    this._terrainElevTimer = 0;   // reset accumulator — next sample in 0.5 s
    return this._terrainFloor;
  }

  teleport(x, y, z, yawRad = 0, pitchRad = -0.1) {
    // B10.T3: resample terrain floor at destination so warps never spawn underground.
    const clampedY = Math.max(y, this.resampleTerrainFloor(x, z));
    this.position.set(x, clampedY, z);
    this.bodyYaw = yawRad;
    this.bodyPitch = pitchRad;
    if (this.cameraMode == null) {
      this.yaw = yawRad;
      this.pitch = pitchRad;
    } else {
      this._applyCameraMode();
    }
    this._syncCamera();
  }
}
