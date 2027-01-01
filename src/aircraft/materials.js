// aircraft/materials.js — surfaces shared by every aircraft, and the small sky
// they reflect. Shared, so a model swap must not dispose of them.
import * as THREE from "three";

let env = null, level = 1;
const ALL = new Set();

function keep(m, k = 1) { m.userData.shared = true; m.userData.env = k; m.envMap = env; m.envMapIntensity = k * level; ALL.add(m); return m; }

/** Gloss paint; `map` a livery. */
export const paint = (o = {}) => keep(new THREE.MeshPhysicalMaterial({ roughness: 0.38, metalness: 0, clearcoat: 0.7, clearcoatRoughness: 0.12, ...o }), 0.9);
export const plain = (o = {}) => keep(new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0, ...o }), 0.8);
export const metal = (o = {}) => keep(new THREE.MeshStandardMaterial({ color: 0xcfd3d8, roughness: 0.22, metalness: 1, ...o }), 1.15);
export const glass = (o = {}) => keep(new THREE.MeshPhysicalMaterial({ color: 0x0b1116, roughness: 0.06, metalness: 0, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0.03, ...o }), 1.5);
export const light = (color, o = {}) => { const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 1, fog: false, toneMapped: false, ...o }); m.userData.shared = true; return m; };

/** Glass seen edge-on: clear in the middle, bright at the rim. */
export const rim = (color, k = 0.9) => { const m = new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false, toneMapped: false }); m.userData.shared = true; m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vN, vE;").replace("#include <project_vertex>", "#include <project_vertex>\nvN = normalMatrix * normal; vE = -mvPosition.xyz;"); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vN, vE;").replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.a = pow(1.0 - abs(dot(normalize(vN), normalize(vE))), 3.0) * ${k.toFixed(2)};`); }; m.customProgramCacheKey = () => `rim${k}`; return m; };

export const common = {
  get tyre() { return once("tyre", () => plain({ color: 0x17181a, roughness: 0.92 })); },
  get strut() { return once("strut", () => metal({ color: 0xaeb4ba, roughness: 0.4 })); },
  get dark() { return once("dark", () => plain({ color: 0x1b1e22, roughness: 0.7 })); },
  get black() { return once("black", () => plain({ color: 0x08090a, roughness: 0.9 })); },
  get chrome() { return once("chrome", () => metal()); },
  get hot() { return once("hot", () => metal({ color: 0x857a70, roughness: 0.42 })); },
  get glass() { return once("glass", () => glass()); },
  get duct() { return once("duct", () => plain({ color: 0x2c3036, roughness: 0.75 })); },
  get seal() { return once("seal", () => plain({ color: 0x2b3036 })); },
  get red() { return once("red", () => light(0xff2a36)); },
  get green() { return once("green", () => light(0x2cff6a)); },
  get white() { return once("white", () => light(0xffffff)); },
};
const made = {};
function once(k, f) { return (made[k] ??= f()); }

/** The sky, sun and land that glossy parts mirror. Call once with the renderer. */
export function makeEnvironment(renderer) {
  const s = new THREE.Scene(), g = new THREE.SphereGeometry(50, 48, 32);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }",
    fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); float h = n.y;
      vec3 sky = mix(vec3(1.05,1.12,1.18), vec3(.2,.42,.85), pow(clamp(h,0.,1.), .5));
      float c = smoothstep(.1,.75, sin(n.x*7.+n.z*3.)*sin(n.z*6.-n.x*2.)*.5+.5) * smoothstep(.02,.2,h) * smoothstep(.75,.3,h); sky = mix(sky, vec3(1.3), c*.5);
      vec3 land = mix(vec3(.42,.46,.42), vec3(.16,.19,.12), smoothstep(0.,-.35,h));
      vec3 v = mix(land, sky, smoothstep(-.015,.015,h)); float q = dot(n, normalize(vec3(.5,1.,.4))); v += vec3(14.,13.,11.) * smoothstep(.985,.996,q) + vec3(.5,.45,.35)*pow(max(q,0.),24.);
      gl_FragColor = vec4(v,1.); }` });
  s.add(new THREE.Mesh(g, m));
  const p = new THREE.PMREMGenerator(renderer); env = p.fromScene(s, 0, 0.1, 100).texture; p.dispose(); g.dispose(); m.dispose();
  for (const q of ALL) { q.envMap = env; q.needsUpdate = true; }
  return env;
}

/** 0 day .. 1 night: reflections fade with the sky. */
export function setNight(k) { const v = 1 - 0.93 * k; if (Math.abs(v - level) < 0.005) return; level = v; for (const m of ALL) m.envMapIntensity = m.userData.env * v; }
