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

const KMH_TO_MS = 1 / 3.6;
const BOOST_FACTOR = 3;
const PITCH_LIMIT = (85 * Math.PI) / 180;
const MOUSE_SENSITIVITY = 0.0022;
const DOWN_PITCH = -Math.PI / 2 + 0.002;

// 3rd-person camera offset (in body-local space: +X right, +Y up, +Z back).
// Distance scales by current model so a Mavic 3 chase is tight and a 777 is
// wide enough to see the wings.
const THIRD_PERSON_BASE = { back: 20, up: 6 };

// ---------------- Aircraft model factory ----------------
// Each function returns a THREE.Group oriented so +Z is "forward" (matches the
// engine convention used elsewhere in this file). Origin is the centre of mass.
//
// Materials use MeshLambertMaterial so the scene's directional + hemisphere
// lights produce real volume shading on the primitive shapes.

function _mat(hex, opts = {}) {
  return new THREE.MeshLambertMaterial({ color: hex, ...opts });
}
function _glassMat(hex, opacity = 0.5) {
  return new THREE.MeshPhongMaterial({
    color: hex, transparent: true, opacity,
    shininess: 90, specular: 0xffffff,
  });
}

/**
 * Build a proper 3-D wing from a custom BufferGeometry. Two wing halves
 * (mirrored about the fuselage centreline) extending along world X with
 * leading edge at -Z (forward). Tapered, swept, dihedral'd.
 *
 *  rootChord   chord at the fuselage attachment
 *  tipChord    chord at the wingtip
 *  span        total wingspan (tip-to-tip)
 *  sweepBack   how far the leading edge slides toward +Z at the tip
 *  thickness   vertical thickness of the wing
 *  dihedral    radians; the tip is raised in +Y by tan(dihedral)·halfSpan
 *  color       Lambert material color
 */
function _wingHalf(side, { rootChord, tipChord, span, sweepBack, thickness, dihedral, color }) {
  const halfSpan = span / 2;
  const xRoot = 0;
  const xTip  = side * halfSpan;
  const zRootLE = -rootChord / 2;
  const zRootTE =  rootChord / 2;
  const zTipLE  = -rootChord / 2 + sweepBack;
  const zTipTE  = zTipLE + tipChord;
  const yTop = thickness / 2;
  const yBot = -thickness / 2;
  const tipDy = Math.tan(dihedral) * halfSpan;   // dihedral lift at tip

  // 8 vertices: 4 corners × top+bottom layers
  // 0: root LE top    4: root LE bot
  // 1: root TE top    5: root TE bot
  // 2: tip  TE top    6: tip  TE bot
  // 3: tip  LE top    7: tip  LE bot
  const v = new Float32Array([
    xRoot, yTop,         zRootLE,
    xRoot, yTop,         zRootTE,
    xTip,  yTop + tipDy, zTipTE,
    xTip,  yTop + tipDy, zTipLE,
    xRoot, yBot,         zRootLE,
    xRoot, yBot,         zRootTE,
    xTip,  yBot + tipDy, zTipTE,
    xTip,  yBot + tipDy, zTipLE,
  ]);
  const idx = [
    // top  (CCW from +Y)
    0, 1, 2,   0, 2, 3,
    // bottom (CCW from -Y → reverse top)
    4, 6, 5,   4, 7, 6,
    // leading edge (vertices 0, 3 top / 4, 7 bot)
    0, 3, 7,   0, 7, 4,
    // trailing edge (vertices 1, 2 top / 5, 6 bot)
    1, 5, 6,   1, 6, 2,
    // tip cap
    2, 6, 7,   2, 7, 3,
  ];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(v, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // Render both faces so the mirrored left-wing winding doesn't go dark.
  const mat = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
  return new THREE.Mesh(geo, mat);
}

function _wing(opts) {
  const g = new THREE.Group();
  const right = _wingHalf( 1, opts);
  const left  = _wingHalf(-1, opts);
  // P2.T3: tag wing halves so _animateModel can deflect them as ailerons.
  // The wing-half geometry has its root at x=0 and tip at side*halfSpan, so
  // mesh.rotation.z pivots about the root for a visible wingtip tilt.
  right.userData.surface = "aileron-R";
  left.userData.surface  = "aileron-L";
  g.add(right); g.add(left);

  // P2.T3 nav lights at wingtips: red port (left), green starboard (right).
  // Sized as a fraction of the wing's thickness so it's visible at all scales.
  const halfSpan = opts.span / 2;
  const tipDy = Math.tan(opts.dihedral) * halfSpan;
  const tipZ  = -opts.rootChord / 2 + opts.sweepBack + opts.tipChord / 2;
  const lightSize = Math.max(0.12, opts.thickness * 1.2);
  const mkLight = (color, role) => {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(lightSize, lightSize, lightSize),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, fog: false }),
    );
    m.userData.navLight = role;
    return m;
  };
  const portLight = mkLight(0xff2233, "port");
  portLight.position.set(-halfSpan, tipDy, tipZ);
  const stbdLight = mkLight(0x33ff44, "starboard");
  stbdLight.position.set( halfSpan, tipDy, tipZ);
  g.add(portLight); g.add(stbdLight);

  return g;
}

/** Legacy name — kept so older callsites still resolve. Delegates to _wing. */
function _wingExtrusion(opts) {
  return _wing(opts);
}

/** Cabin window strip — row of small dark rectangles glued to fuselage side. */
function _windowStrip({ count = 8, spacing = 0.8, w = 0.25, h = 0.18 }) {
  const g = new THREE.Group();
  const mat = _mat(0x14202a);
  for (let i = 0; i < count; i++) {
    const wm = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.04), mat);
    wm.position.z = -((count - 1) / 2 - i) * spacing;
    g.add(wm);
  }
  return g;
}

/** Spinning propeller disc (visual blur). Returns a Group with two thin blades. */
function _prop({ diameter = 2.0, color = 0x202020, spinRate = 40 }) {
  const g = new THREE.Group();
  const blade1 = new THREE.Mesh(
    new THREE.BoxGeometry(diameter, 0.04, 0.18),
    _mat(color, { transparent: true, opacity: 0.55 }),
  );
  g.add(blade1);
  const blade2 = blade1.clone();
  blade2.rotation.y = Math.PI / 2;
  g.add(blade2);
  // Hub
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), _mat(0x111111));
  g.add(hub);
  // P2.T3 tag: Drone._animateModel spins this group around its local Y axis
  // every frame, scaled by spinRate and (for airplanes) throttle fraction.
  g.userData.isProp = true;
  g.userData.spinRate = spinRate;
  return g;
}

/** Tricycle landing gear: nose strut + 2 mains. */
function _tricycleGear({ noseZ, mainZ, mainSpread, dropY, wheelR = 0.18, tire = 0x111 }) {
  const g = new THREE.Group();
  const strutMat = _mat(0x555);
  const tireMat = _mat(tire);
  function strut(x, z) {
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, dropY, 8), strutMat);
    s.position.set(x, -dropY / 2, z);
    g.add(s);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(wheelR, wheelR, 0.12, 12), tireMat);
    w.rotation.z = Math.PI / 2;
    w.position.set(x, -dropY, z);
    g.add(w);
  }
  strut(0, noseZ);
  strut(-mainSpread, mainZ);
  strut( mainSpread, mainZ);
  return g;
}

function modelMavic3() {
  // DJI Mavic 3 — elongated, aerodynamic body (longer front-to-back than
  // wide), big Hasselblad dual-camera gimbal slung beneath the nose,
  // forward-swept X-arms extending well past the body, two trailing
  // antennas on the rear shoulders.
  const g = new THREE.Group();
  const carbon = new THREE.MeshPhongMaterial({ color: 0x1b1e24, shininess: 25, specular: 0x202428 });
  const lightGrey = _mat(0x3a3d44);
  const armMat = _mat(0x141618);
  const accent = _mat(0xc0c4cc);

  // Main fuselage — long, narrow capsule made from a stretched sphere +
  // belly box. Length 4.2, width 1.6, height 0.7.
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.8, 22, 14), carbon);
  body.scale.set(1.0, 0.45, 2.6);
  body.position.y = 0.15;
  g.add(body);
  // Belly fairing (where the gimbal mounts)
  const belly = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.35, 1.8), carbon);
  belly.position.set(0, -0.18, -0.3);
  g.add(belly);
  // Top deck cosmetic seam
  const seam = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 3.6), lightGrey);
  seam.position.y = 0.55;
  g.add(seam);

  // Hasselblad-style gimbal: a flat-edged housing with two big visible
  // lenses (main + tele) facing forward.
  const gimYoke = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.32), lightGrey);
  gimYoke.position.set(0, -0.25, -1.5);
  g.add(gimYoke);
  const gimBox = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.55, 0.65), carbon);
  gimBox.position.set(0, -0.5, -1.65);
  g.add(gimBox);
  // Two camera barrels poking out the front of the gimbal
  for (const lens of [
    { x: -0.25, r: 0.18, len: 0.45 },     // Hasselblad main (larger)
    { x:  0.25, r: 0.13, len: 0.35 },     // Tele
  ]) {
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(lens.r, lens.r, lens.len, 16),
      _mat(0x0a0a0a),
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(lens.x, -0.5, -2.0);
    g.add(barrel);
    // Lens glass element (front)
    const glass = new THREE.Mesh(
      new THREE.CircleGeometry(lens.r * 0.85, 14),
      _glassMat(0x2a4a66, 0.92),
    );
    glass.position.set(lens.x, -0.5, -2.0 - lens.len / 2 - 0.01);
    glass.rotation.y = Math.PI;
    g.add(glass);
    // Lens ring
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(lens.r + 0.02, 0.025, 6, 18),
      accent.clone(),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.set(lens.x, -0.5, -2.0 - lens.len / 2);
    g.add(ring);
  }
  // "Hasselblad" stripe (orange) on the gimbal cube
  const hbStripe = new THREE.Mesh(new THREE.BoxGeometry(0.97, 0.08, 0.05), _mat(0xff7a00));
  hbStripe.position.set(0, -0.45, -1.98);
  g.add(hbStripe);

  // Front obstacle sensors (twin red dots) on the very nose
  for (const sx of [-0.45, 0.45]) {
    const eye = new THREE.Mesh(
      new THREE.SphereGeometry(0.07, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2828 }),
    );
    eye.position.set(sx, 0.05, -1.65);
    g.add(eye);
  }

  // X-arms: front arms swept FORWARD-out, rear arms swept BACKWARD-out.
  // Mavic 3 has a distinctive forward-tilted X.
  // Coordinates picked so arms extend ~1.8 m past the body.
  const armSpec = [
    { x:  2.0, z: -1.6 },   // FR
    { x: -2.0, z: -1.6 },   // FL
    { x:  2.0, z:  1.5 },   // RR
    { x: -2.0, z:  1.5 },   // RL
  ];
  for (const a of armSpec) {
    // Arm rod from body shoulder to motor pod
    const shoulderX = a.x * 0.18;
    const shoulderZ = a.z * 0.4;
    const len = Math.hypot(a.x - shoulderX, a.z - shoulderZ);
    const ang = Math.atan2(a.z - shoulderZ, a.x - shoulderX);
    const arm = new THREE.Mesh(
      new THREE.CylinderGeometry(0.075, 0.075, len, 10),
      armMat,
    );
    arm.rotation.z = Math.PI / 2;
    arm.rotation.y = ang;
    arm.position.set((shoulderX + a.x) / 2, 0.05, (shoulderZ + a.z) / 2);
    g.add(arm);
    // Motor pod at the end of each arm
    const motor = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.28, 16),
      lightGrey,
    );
    motor.position.set(a.x, 0.18, a.z);
    g.add(motor);
    // Motor top cap (golden hub)
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.08, 12),
      _mat(0xc89232),
    );
    hub.position.set(a.x, 0.36, a.z);
    g.add(hub);
    // Translucent prop disc (motion blur)
    const prop = _prop({ diameter: 1.7, color: 0x4a4d52 });
    prop.position.set(a.x, 0.45, a.z);
    g.add(prop);
  }

  // Two rear antennas (whips sticking back+up from the rear shoulders)
  for (const sx of [-0.45, 0.45]) {
    const ant = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.7, 6),
      armMat,
    );
    ant.rotation.x = -0.5;     // angled back
    ant.position.set(sx, 0.55, 1.4);
    g.add(ant);
    const tipBulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.04, 8, 6),
      _mat(0xff2828),
    );
    tipBulb.position.set(sx, 0.85, 1.7);
    g.add(tipBulb);
  }

  // Bottom landing legs (two small skids)
  for (const sx of [-0.45, 0.45]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.42, 6),
      lightGrey,
    );
    leg.position.set(sx, -0.45, 0.7);
    g.add(leg);
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.06, 0.18),
      armMat,
    );
    pad.position.set(sx, -0.66, 0.7);
    g.add(pad);
  }
  return g;
}

function modelCessna172() {
  // Classic high-wing single-engine GA, white over blue trim.
  const g = new THREE.Group();
  const livWhite = 0xeef0f3, livBlue = 0x2a6fb5, accent = 0xc0c4cc;

  // Tapered fuselage (CylinderGeometry with different top/bottom radii gives a
  // narrowing tail-cone). Two stacked sections.
  const nose = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.85, 3.2, 16),
    _mat(livWhite),
  );
  nose.rotation.x = Math.PI / 2;
  nose.position.z = -2.6;
  g.add(nose);
  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 1.45, 2.6),
    _mat(livWhite),
  );
  cabin.position.set(0, 0.05, -0.6);
  g.add(cabin);
  const tailCone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.7, 0.18, 5.0, 16),
    _mat(livWhite),
  );
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.z = 3.1;
  g.add(tailCone);
  // Blue trim stripe along the fuselage side
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.18, 7.5), _mat(livBlue));
  stripe.position.set(0.78, -0.15, 0.3);
  g.add(stripe);
  const stripeL = stripe.clone(); stripeL.position.x = -0.78; g.add(stripeL);

  // Engine cowling + spinner cone + spinning prop disc
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.65, 0.8, 14), _mat(livBlue));
  cowl.rotation.x = Math.PI / 2;
  cowl.position.z = -4.4;
  g.add(cowl);
  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 14), _mat(0xffffff));
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -5.05;
  g.add(spinner);
  const prop = _prop({ diameter: 2.0, color: 0x222 });
  prop.rotation.x = Math.PI / 2;
  prop.position.z = -5.3;
  g.add(prop);

  // Window strip — black sides + windshield wedge
  const winL = _windowStrip({ count: 2, spacing: 0.9, w: 0.06, h: 0.6 });
  winL.position.set(0.73, 0.25, -0.6);
  g.add(winL);
  const winR = _windowStrip({ count: 2, spacing: 0.9, w: 0.06, h: 0.6 });
  winR.position.set(-0.73, 0.25, -0.6);
  g.add(winR);
  // Windshield (slanted front glass)
  const wsh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.65, 0.05), _glassMat(0x223344, 0.72));
  wsh.position.set(0, 0.32, -1.85);
  wsh.rotation.x = 0.45;
  g.add(wsh);

  // High wing with proper span + slight dihedral + flaps split
  const wing = _wingExtrusion({
    rootChord: 1.6, tipChord: 1.2, span: 11, sweepBack: 0.05, thickness: 0.18,
    dihedral: 0.025, color: livWhite,
  });
  wing.position.set(0, 0.85, -0.5);
  g.add(wing);
  // Wing strut on each side (diagonal from fuselage belly to mid-wing under)
  const strutMat = _mat(accent);
  for (const sx of [-1, 1]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 2.6), strutMat);
    strut.position.set(sx * 1.3, 0.35, -0.4);
    strut.rotation.z = sx * 0.28;
    strut.rotation.y = sx * 0.1;
    g.add(strut);
  }

  // Horizontal stab + vertical stab (classic, not T-tail)
  const hstab = _wingExtrusion({
    rootChord: 0.9, tipChord: 0.55, span: 3.4, sweepBack: 0.08, thickness: 0.12,
    dihedral: 0.02, color: livWhite,
  });
  hstab.position.set(0, 0.5, 3.5);
  g.add(hstab);
  const vstab = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 1.6), _mat(livWhite));
  vstab.position.set(0, 1.1, 3.4);
  vstab.geometry.translate(0, 0, -0.6); // anchor at leading edge
  g.add(vstab);
  // Tail blue trim
  const vstabAccent = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.5, 0.9), _mat(livBlue));
  vstabAccent.position.set(0, 1.4, 3.7);
  g.add(vstabAccent);

  // Tricycle landing gear — nosewheel near cowling, mains under wing root
  g.add(_tricycleGear({ noseZ: -3.6, mainZ: -0.2, mainSpread: 1.3, dropY: 0.85 }));
  return g;
}

function modelLearjet() {
  // Learjet 35: pointed nose, swept low wings with wingtip tip-tanks, twin
  // fuselage-mounted engines, T-tail. White over deep red trim.
  const g = new THREE.Group();
  const white = 0xfafafa, accent = 0xb01818, dark = 0x303440;

  // Pointed nose cone
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.0, 18), _mat(white));
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -6.6;
  g.add(nose);
  // Main fuselage tube (cabin)
  const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.55, 10.5, 18), _mat(white));
  fuse.rotation.x = Math.PI / 2;
  fuse.position.z = -0.4;
  g.add(fuse);
  // Tail boom taper
  const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 3.0, 16), _mat(white));
  boom.rotation.x = Math.PI / 2;
  boom.position.z = 5.7;
  g.add(boom);
  // Red trim stripe
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.14, 12), _mat(accent));
  stripe.position.set(0.6, -0.15, -0.5);
  g.add(stripe);
  const stripeL = stripe.clone(); stripeL.position.x = -0.6; g.add(stripeL);

  // Windshield + cabin window strip
  const wsh = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.4, 0.05), _glassMat(0x223344, 0.7));
  wsh.position.set(0, 0.35, -5.4);
  wsh.rotation.x = 0.55;
  g.add(wsh);
  for (const sx of [-0.55, 0.55]) {
    const ws = _windowStrip({ count: 6, spacing: 0.6, w: 0.06, h: 0.18 });
    ws.position.set(sx, 0.05, -0.6);
    g.add(ws);
  }

  // Swept low wing with Learjet's signature wingtip TANKS
  const wing = _wingExtrusion({
    rootChord: 2.3, tipChord: 1.3, span: 11, sweepBack: 1.4, thickness: 0.16,
    dihedral: 0.04, color: white,
  });
  wing.position.set(0, -0.55, 0.4);
  g.add(wing);
  // Wingtip tip-tanks (small horizontal cylinders at the wing ends)
  for (const sx of [-1, 1]) {
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.6, 12), _mat(white));
    tank.rotation.x = Math.PI / 2;
    tank.position.set(sx * 5.5, -0.45, 1.6);
    g.add(tank);
    // Tank nose & tail caps
    const tankNose = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), _mat(white));
    tankNose.position.set(sx * 5.5, -0.45, 0.85);
    g.add(tankNose);
    const tankTail = tankNose.clone();
    tankTail.position.z = 2.35;
    g.add(tankTail);
    // Accent ring
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.1, 12), _mat(accent));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(sx * 5.5, -0.45, 1.0);
    g.add(ring);
  }

  // Twin rear-mounted engines (fuselage flanks)
  for (const sx of [-1, 1]) {
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.9, 16), _mat(dark));
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(sx * 1.05, 0.18, 4.2);
    g.add(nacelle);
    // Intake "fan" disc (dark with light rim)
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.36, 14), _mat(0x111));
    fan.position.set(sx * 1.05, 0.18, 3.25);
    fan.rotation.y = Math.PI;
    g.add(fan);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.04, 6, 18), _mat(0xc0c0c8));
    rim.rotation.x = Math.PI / 2;
    rim.position.set(sx * 1.05, 0.18, 3.27);
    g.add(rim);
    // Exhaust cone
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.4, 12), _mat(0x202028));
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(sx * 1.05, 0.18, 5.3);
    g.add(exhaust);
    // Pylon attaching engine to fuselage
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.55, 1.6), _mat(white));
    pylon.position.set(sx * 0.7, 0.18, 4.2);
    g.add(pylon);
  }

  // T-tail
  const vstab = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.2, 1.4), _mat(white));
  vstab.position.set(0, 1.2, 5.6);
  g.add(vstab);
  const vstabAcc = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.6, 0.6), _mat(accent));
  vstabAcc.position.set(0, 2.05, 5.7);
  g.add(vstabAcc);
  const hstab = _wingExtrusion({
    rootChord: 0.8, tipChord: 0.45, span: 3.0, sweepBack: 0.25, thickness: 0.08,
    dihedral: 0.03, color: white,
  });
  hstab.position.set(0, 2.3, 5.5);
  g.add(hstab);

  // Retracted-look gear hints (small fairings under fuselage)
  return g;
}

function modelBoeing777() {
  // Boeing 777-300ER (-ish): long wide-body fuselage, swept wings with raked
  // tips, two enormous under-wing GE90 nacelles, conventional tail (not T).
  // Full-size — intentionally larger than the other models to reflect the
  // real-world size difference between a widebody jet and a GA / bizjet.
  const g = new THREE.Group();
  const white = 0xfafbfc, lower = 0xdfe2ea, navy = 0x0c2353, accent = 0xd02020;

  // Nose cone (tapered cylinder fronted by half-sphere)
  const noseCone = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.3, 4.5, 18), _mat(white));
  noseCone.rotation.x = Math.PI / 2;
  noseCone.position.z = -12.5;
  g.add(noseCone);
  const noseTip = new THREE.Mesh(new THREE.SphereGeometry(1.0, 16, 12, 0, Math.PI*2, 0, Math.PI/2), _mat(0x202428));
  noseTip.rotation.x = -Math.PI / 2;
  noseTip.position.z = -14.6;
  g.add(noseTip);

  // Main barrel
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 18, 20), _mat(white));
  barrel.rotation.x = Math.PI / 2;
  barrel.position.z = -1.0;
  g.add(barrel);
  // Belly tone (slightly darker grey)
  const belly = new THREE.Mesh(
    new THREE.CylinderGeometry(1.41, 1.41, 18, 20, 1, false, -Math.PI/2 - 0.6, 1.2),
    _mat(lower),
  );
  belly.rotation.x = Math.PI / 2;
  belly.position.z = -1.0;
  g.add(belly);

  // Tapered tail cone
  const tailCone = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.45, 6, 18), _mat(white));
  tailCone.rotation.x = Math.PI / 2;
  tailCone.position.z = 11;
  g.add(tailCone);

  // Cockpit windshield (5-panel-ish wedge approximated as 2 boxes)
  const wsh = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.6, 0.06), _glassMat(0x14202e, 0.78));
  wsh.position.set(0, 0.55, -13.4);
  wsh.rotation.x = 0.55;
  g.add(wsh);

  // Cabin windows (10-window strip per side)
  const ws = _windowStrip({ count: 22, spacing: 0.7, w: 0.07, h: 0.18 });
  ws.position.set(1.42, 0.25, -1);
  g.add(ws);
  const ws2 = _windowStrip({ count: 22, spacing: 0.7, w: 0.07, h: 0.18 });
  ws2.position.set(-1.42, 0.25, -1);
  g.add(ws2);

  // Navy livery cheatline
  for (const sx of [-1, 1]) {
    const cheat = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.16, 26), _mat(navy));
    cheat.position.set(sx * 1.43, 0.55, -1);
    g.add(cheat);
  }

  // Main wing — large swept planform with dihedral
  const wing = _wingExtrusion({
    rootChord: 5.4, tipChord: 1.8, span: 28, sweepBack: 4.0, thickness: 0.6,
    dihedral: 0.07, color: white,
  });
  wing.position.set(0, -0.7, 1.2);
  g.add(wing);
  // Raked wingtips (small swept extension)
  for (const sx of [-1, 1]) {
    const tip = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.18, 1.0), _mat(white));
    tip.position.set(sx * 14.2, -0.4, 3.6);
    tip.rotation.z = sx * 0.18;
    tip.rotation.y = sx * 0.55;
    g.add(tip);
  }

  // Two huge under-wing engines (GE90-style — very wide nacelles)
  for (const sx of [-1, 1]) {
    const px = sx * 6.5;
    const nacelle = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.9, 4.0, 18), _mat(white));
    nacelle.rotation.x = Math.PI / 2;
    nacelle.position.set(px, -1.6, -0.5);
    g.add(nacelle);
    // Intake fan
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.95, 16), _mat(0x0d0d0d));
    fan.rotation.y = Math.PI;
    fan.position.set(px, -1.6, -2.45);
    g.add(fan);
    const fanRim = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.08, 8, 22), _mat(0x9095a0));
    fanRim.rotation.x = Math.PI / 2;
    fanRim.position.set(px, -1.6, -2.46);
    g.add(fanRim);
    // Engine pylon to wing
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.9, 1.4), _mat(white));
    pylon.position.set(px, -0.95, -0.6);
    g.add(pylon);
    // Exhaust nozzle
    const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.6, 14), _mat(0x2a2e35));
    exh.rotation.x = Math.PI / 2;
    exh.position.set(px, -1.6, 1.7);
    g.add(exh);
  }

  // Conventional tail — large vstab + low hstab (NOT T-tail)
  const vstab = new THREE.Mesh(new THREE.BoxGeometry(0.35, 4.5, 3.0), _mat(white));
  vstab.position.set(0, 1.7, 10.5);
  g.add(vstab);
  // Navy accent on tail fin
  const vstabAcc = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.0, 1.4), _mat(navy));
  vstabAcc.position.set(0, 3.0, 10.9);
  g.add(vstabAcc);
  // Red flash
  const vstabFlash = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.4, 1.0), _mat(accent));
  vstabFlash.position.set(0, 3.7, 10.7);
  g.add(vstabFlash);
  // Horizontal stab (just below tail fin, slight sweep + dihedral)
  const hstab = _wingExtrusion({
    rootChord: 2.4, tipChord: 0.85, span: 10.5, sweepBack: 1.8, thickness: 0.28,
    dihedral: 0.07, color: white,
  });
  hstab.position.set(0, 0.6, 11.2);
  g.add(hstab);

  return g;
}

function modelUFO() {
  // Classic flying saucer with brushed-metal hull, glowing cabin dome, two
  // rings of porthole lights, antenna sphere on top, tractor-beam projector.
  const g = new THREE.Group();
  const hullMat = new THREE.MeshPhongMaterial({
    color: 0xbfc8d6, shininess: 80, specular: 0xffffff,
  });

  // Lower saucer hull (flattened sphere)
  const hull = new THREE.Mesh(new THREE.SphereGeometry(3.2, 32, 14), hullMat);
  hull.scale.set(1, 0.28, 1);
  g.add(hull);
  // Equator ring (thicker, brass)
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(3.2, 0.22, 10, 36),
    _mat(0x6b5a30),
  );
  ring.rotation.x = Math.PI / 2;
  g.add(ring);
  // Inner brushed ring
  const ring2 = new THREE.Mesh(
    new THREE.TorusGeometry(2.4, 0.08, 8, 28),
    _mat(0x4a5a6a),
  );
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = -0.35;
  g.add(ring2);

  // Upper dome (cabin) — half-sphere with glass tint
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(1.7, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2),
    _glassMat(0x66ffcc, 0.55),
  );
  dome.position.y = 0.4;
  g.add(dome);
  // Dome base ring
  const domeRing = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.08, 8, 24), _mat(0x303a44));
  domeRing.rotation.x = Math.PI / 2;
  domeRing.position.y = 0.42;
  g.add(domeRing);

  // Two pilot silhouettes inside the dome (small dark blobs)
  for (const sx of [-0.55, 0.55]) {
    const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), _mat(0x1a1f26));
    pilot.position.set(sx, 0.7, 0);
    g.add(pilot);
  }

  // Two rings of porthole lights — outer (8) + inner (8 offset)
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffd24a });   // emissive look
  const lightMat2 = new THREE.MeshBasicMaterial({ color: 0x66e0ff });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), lightMat);
    light.position.set(Math.cos(a) * 3.05, -0.15, Math.sin(a) * 3.05);
    g.add(light);
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const light = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), lightMat2);
    light.position.set(Math.cos(a) * 2.0, -0.55, Math.sin(a) * 2.0);
    g.add(light);
  }

  // Antenna on top with a glowing sphere
  const antennaRod = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.9, 6), _mat(0x303a44));
  antennaRod.position.y = 2.0;
  g.add(antennaRod);
  const antennaTip = new THREE.Mesh(
    new THREE.SphereGeometry(0.16, 12, 10),
    new THREE.MeshBasicMaterial({ color: 0xff5050 }),
  );
  antennaTip.position.y = 2.55;
  g.add(antennaTip);

  // Underbelly tractor-beam emitter (cone) + halo ring
  const beamHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.45, 0.5, 16), _mat(0x303a44));
  beamHousing.position.y = -0.75;
  g.add(beamHousing);
  const beamGlow = new THREE.Mesh(
    new THREE.ConeGeometry(0.55, 1.4, 18, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffe14a, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
  );
  beamGlow.position.y = -1.6;
  g.add(beamGlow);

  return g;
}

/**
 * Generic narrowbody airliner (A320 / 737 family) — the bulk of real Thai
 * traffic. Single-aisle tube, low swept wings, two underwing nacelles, a
 * conventional swept tail. Live-flights only (not a flyable SPEED_PRESET).
 * +Z forward, authored ~38 m long; scale-normalised at spawn.
 */
function modelNarrowbody() {
  const g = new THREE.Group();
  const skin = _mat(0xe9edf2);
  const engineDark = _mat(0x3a3f46);
  const metal = new THREE.MeshPhongMaterial({ color: 0x9aa3ad, shininess: 60, specular: 0xcfd6dd });
  const tailAccent = _mat(0x2b4cd8);   // subtle blue fin — reads as a livery
  const winLine = _mat(0x14202a);

  const R = 1.9;     // fuselage radius
  const LEN = 34;    // fuselage tube length (excl. cones)

  // Fuselage tube (axis along Z) + nose/tail cones.
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, LEN, 24), skin);
  tube.rotation.x = Math.PI / 2;
  g.add(tube);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(R, 4.5, 24), skin);
  nose.rotation.x = Math.PI / 2;        // apex toward +Z (forward)
  nose.position.z = LEN / 2 + 2.25;
  g.add(nose);
  const tailCone = new THREE.Mesh(new THREE.ConeGeometry(R, 6, 24), skin);
  tailCone.rotation.x = -Math.PI / 2;   // apex toward -Z (aft)
  tailCone.position.set(0, 0.55, -LEN / 2 - 3);
  g.add(tailCone);

  // Window cheatlines (a dark band per side — individual windows are invisible
  // at live-traffic viewing distance).
  const cheatL = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, LEN * 0.82), winLine);
  cheatL.position.set(-R * 0.98, R * 0.28, 0);
  g.add(cheatL);
  const cheatR = cheatL.clone(); cheatR.position.x = R * 0.98; g.add(cheatR);

  // Low-mounted swept wings (slightly aft of centre).
  const wings = _wing({ rootChord: 6.5, tipChord: 1.8, span: 34, sweepBack: 5, thickness: 0.55, dihedral: 0.09, color: 0xdfe5ec });
  wings.position.set(0, -R * 0.35, -1.5);
  g.add(wings);

  // Two underwing nacelles (cowl + bright intake ring), inboard on each wing.
  function nacelle(x) {
    const grp = new THREE.Group();
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.0, 4.2, 18), engineDark);
    cowl.rotation.x = Math.PI / 2;
    grp.add(cowl);
    const intake = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.16, 10, 20), metal);
    intake.position.z = 2.1;
    grp.add(intake);
    grp.position.set(x, -R * 0.95, -1);
    return grp;
  }
  g.add(nacelle(-7)); g.add(nacelle(7));

  // Swept vertical fin + horizontal stabiliser.
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.32, 6.2, 4.0), tailAccent);
  fin.position.set(0, R + 2.5, -LEN / 2 - 0.5);
  fin.rotation.x = -0.32;               // sweep the top aft
  g.add(fin);
  const stab = _wing({ rootChord: 3, tipChord: 1, span: 13, sweepBack: 2.5, thickness: 0.3, dihedral: 0.05, color: 0xdfe5ec });
  stab.position.set(0, R * 0.5, -LEN / 2 - 1.5);
  g.add(stab);

  // Tricycle gear (nose strut forward at +Z).
  const gear = _tricycleGear({ noseZ: LEN / 2 - 3, mainZ: -3, mainSpread: 3.2, dropY: 2.6, wheelR: 0.55, tire: 0x15181c });
  g.add(gear);

  return g;
}

/** Choose model per preset id. Order matches SPEED_PRESETS. */
function buildAircraftModel(presetId) {
  switch (presetId) {
    case "1x":         return modelMavic3();
    case "cessna172":  return modelCessna172();
    case "learjet":    return modelLearjet();
    case "b777":       return modelBoeing777();
    case "100x":
    default:           return modelUFO();
  }
}

/**
 * Betterment-4: build a model for a LIVE flight by bucket (see bucketForFlight
 * in flightSources.js). Reuses the existing builders + the new narrowbody.
 * Returned group is scale-normalised by the caller (liveFlights.js).
 */
export function buildLiveAircraftModel(bucket) {
  switch (bucket) {
    case "light":      return modelCessna172();
    case "bizjet":     return modelLearjet();
    case "narrowbody": return modelNarrowbody();
    case "heavy":      return modelBoeing777();
    case "ufo":        return modelUFO();
    case "unknown":
    default:           return modelLearjet();
  }
}

/** Chase-cam distance multiplier per preset (Mavic 3 tight; 777 wide). */
function thirdPersonScaleForPreset(presetId) {
  switch (presetId) {
    case "1x":         return 0.4;   // Mavic 3 — close behind
    case "cessna172":  return 1.0;
    case "learjet":    return 1.3;
    case "b777":       return 3.5;   // full-size model — needs a wide pull-back
    case "100x":
    default:           return 0.9;
  }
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
    this.viewPerson = "first";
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
  /** Build a tiny, recognisable, "cute" aircraft per preset. */
  _buildModelForPreset(presetId) {
    if (this._currentModel) {
      this.mesh.remove(this._currentModel);
      this._currentModel.traverse?.((o) => {
        o.geometry?.dispose?.();
        if (o.material) {
          (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
        }
      });
    }
    const model = buildAircraftModel(presetId);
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
    if (this.viewPerson === "third") {
      const scale = thirdPersonScaleForPreset(this.speedPresetId);
      const back = THIRD_PERSON_BASE.back * scale;
      const up = THIRD_PERSON_BASE.up * scale;
      // Chase vector: behind aircraft (along +Z in body local → world via yaw/pitch),
      // raised by `up`. Camera yaw matches body yaw so the aircraft fills the frame.
      const yaw = this.bodyYaw;
      const pitch = this.bodyPitch;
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
      noFlyHits,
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

  /**
   * P2.T3: per-frame model animation.
   *   - Spin every group tagged userData.isProp around its local Y axis,
   *     scaled by spinRate and (for airplanes) by the current throttle
   *     fraction so a parked airplane's prop slows to idle.
   *   - For AIRPLANE mode, deflect aileron-tagged wing halves around their
   *     root by the current roll command (A/D keys).
   *   - Pulse nav-light opacity in a 1.5 s sine cycle (red/green wingtip
   *     lights from _wing()). Cheap, no extra geometry.
   */
  _animateModel(dt) {
    const model = this._currentModel;
    if (!model || !model.visible) return;
    const t = (this._navLightT = (this._navLightT ?? 0) + dt);

    // Throttle fraction drives prop spin for airplanes; non-airplane presets
    // (Mavic, UFO) just spin at full nominal rate.
    let throttle = 1;
    if (this.flightMode === FlightMode.AIRPLANE) {
      const preset = presetById(this.speedPresetId);
      const maxMs = preset.kmh * KMH_TO_MS;
      throttle = Math.max(0.15, Math.min(this.airspeedMs / maxMs, 1.2));
    }

    // Aileron deflection from keyboard input — only meaningful in AIRPLANE
    // mode; hovercraft uses strafing, no ailerons.
    let aileron = 0;
    if (this.flightMode === FlightMode.AIRPLANE) {
      if (this.keys.has("a")) aileron += 1;
      if (this.keys.has("d")) aileron -= 1;
    }
    const aileronAngle = aileron * 0.18;     // visible but subtle wing flex
    const navPulse = 0.4 + 0.6 * Math.abs(Math.sin(t * 3.5));

    model.traverse((child) => {
      if (child.userData?.isProp) {
        child.rotation.y += (child.userData.spinRate ?? 40) * dt * throttle;
      }
      if (child.userData?.surface === "aileron-R") {
        child.rotation.z = -aileronAngle;     // right wing tip up = roll left
      } else if (child.userData?.surface === "aileron-L") {
        child.rotation.z =  aileronAngle;     // left wing tip up = roll right
      }
      if (child.userData?.navLight && child.material) {
        child.material.opacity = navPulse;
      }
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
