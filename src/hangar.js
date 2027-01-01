// hangar.js — choosing an aircraft: the cards on the start screen and in the
// dock, and the slow turn of the camera around the aircraft behind the start screen.
import * as THREE from "three";
import { SPEED_PRESETS } from "./drone.js";

const KEY = "kuson.aircraft.v1";
export const CARDS = [
  { preset: "1x", pic: "mavic3", name: "Mavic 3", th: "โดรนกล้อง", say: "Camera drone. 50 km/h, hovers, stays under 90 m." },
  { preset: "cessna172", pic: "cessna172", name: "Cessna 172", th: "เครื่องบินเล็ก", say: "Four seats, one propeller. 226 km/h." },
  { preset: "learjet", pic: "learjet35", name: "Learjet 35", th: "เจ็ตส่วนตัว", say: "Business jet. 850 km/h." },
  { preset: "b777", pic: "b777", name: "Boeing 777", th: "เครื่องบินโดยสาร", say: "64.8 m from tip to tip. 920 km/h." },
  { preset: "100x", pic: "ufo", name: "Lotus saucer", th: "จานบินดอกบัว", say: "Flown by an elephant. 10,000 km/h." },
];
export const saveAircraft = (id) => { try { localStorage.setItem(KEY, id); } catch { /* private mode */ } };
export function savedAircraft() { try { const id = localStorage.getItem(KEY); return SPEED_PRESETS.some((p) => p.id === id) ? id : null; } catch { return null; } }

/** A row of aircraft cards. `onPick(preset)`; returns { el, mark(preset) }. */
export function aircraftCards(onPick, { keys = false } = {}) {
  const el = document.createElement("div"); el.className = "ac-cards"; el.setAttribute("role", "group"); el.setAttribute("aria-label", "Aircraft");
  const all = CARDS.map((c, i) => {
    const b = document.createElement("button"), p = document.createElement("img"), n = document.createElement("span"), t = document.createElement("span"); b.type = "button"; b.className = "ac-card"; b.dataset.aircraft = c.preset; b.title = c.say;
    p.src = `./assets/aircraft/${c.pic}.webp`; p.alt = ""; p.width = 240; p.height = 120; n.className = "ac-name"; n.textContent = c.name; t.className = "ac-th"; t.lang = "th"; t.textContent = c.th; b.append(p, n, t);
    if (keys) { const k = document.createElement("kbd"); k.textContent = i + 1; b.append(k); }
    b.addEventListener("click", () => { onPick(c.preset); b.blur(); }); el.append(b); return b;
  });
  return { el, mark(id) { for (const b of all) { const on = b.dataset.aircraft === id; b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); } } };
}

/** While the start screen is up the camera walks around the chosen aircraft. */
export function installTurntable({ drone, camera, calm = matchMedia("(prefers-reduced-motion: reduce)").matches }) {
  let a = -0.75, d = 0; const at = new THREE.Vector3(), side = new THREE.Vector3();
  return { update(dt, on) {
    if (!on) return; const m = drone._currentModel; if (!m) return; m.visible = true; if (!calm) a += dt * 0.11;
    const { size } = m.userData, L = Math.max(size.length, size.span), wide = camera.aspect > 1.15; d += (L * (wide ? 0.98 : 1.25) - d) * (d ? Math.min(1, dt * 5) : 1);
    const yaw = drone.bodyYaw + a; camera.position.set(drone.position.x - Math.sin(yaw) * d, drone.position.y + d * 0.3, drone.position.z - Math.cos(yaw) * d);
    at.copy(drone.position); camera.up.set(0, 1, 0); camera.lookAt(at); side.setFromMatrixColumn(camera.matrixWorld, 0); side.set(1, 0, 0).applyQuaternion(camera.quaternion); if (wide) at.addScaledVector(side, -0.36 * d); at.y += (wide ? -0.02 : -0.28) * d; camera.lookAt(at); camera.rotation.reorder("YXZ");
  } };
}
