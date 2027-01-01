// commonMap/country.js — all Thailand from the common map, in the simulator's
// own metres: satellite colours and roads from the map, heights from the same
// grid the simulator flies over (terrain.js), so what you see is what you hit.
//
// Field patterns, tree texture and waves are invented: the picture has one
// point every 330 m, and below a few km it needs something to show speed.
import * as THREE from "three";
import { ORIGIN, geoToWorld, worldToGeo } from "../coords.js";
import { LEVEL_BLEND, levelArea, terrainGrid } from "../terrain.js";

const MZ = (Math.PI / 180) * 6378137, MX = MZ * Math.cos((ORIGIN.lat * Math.PI) / 180), N = 48, LEVELS = 9, CELL = 50;
const mercX = (lon) => (lon + 180) / 360, lonOf = (u) => u * 360 - 180, latOf = (v) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * v))) * 180) / Math.PI;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

const HEIGHT = /* glsl */ `
  uniform highp sampler2D uH; uniform vec4 uGrid; uniform vec3 uCam; uniform vec4 uLevel; uniform vec2 uLevelY;
  float cellH(ivec2 c, ivec2 s) { return c.x < 0 || c.y < 0 || c.x >= s.x || c.y >= s.y ? 0.0 : texelFetch(uH, c, 0).r; }
  float raw(vec2 w) { vec2 c = (w - uGrid.xy) * uGrid.zw, f = fract(c); ivec2 i = ivec2(floor(c)), s = textureSize(uH, 0); return mix(mix(cellH(i, s), cellH(i + ivec2(1, 0), s), f.x), mix(cellH(i + ivec2(0, 1), s), cellH(i + ivec2(1, 1), s), f.x), f.y); }
  float outside(vec2 w) { vec2 d = max(uLevel.xy - w, w - uLevel.zw); return max(max(d.x, d.y), 0.0); }
  float height(vec2 w) { float h = raw(w); return uLevelY.y < 0.5 ? h : mix(uLevelY.x, h, smoothstep(0.0, ${LEVEL_BLEND.toFixed(1)}, outside(w))); }`;

export class CountryLayer {
  constructor(map, { sunDir, fog }) {
    this.map = map; this.group = new THREE.Group(); this.group.name = "common-map-country"; this.tiles = new Map(); this.busy = 0;
    this.u = { uH: { value: null }, uGrid: { value: new THREE.Vector4() }, uCam: { value: new THREE.Vector3() }, uLevel: { value: new THREE.Vector4() }, uLevelY: { value: new THREE.Vector2() }, uSun: { value: sunDir }, uSunCol: { value: new THREE.Color() }, uSky: { value: new THREE.Color() }, uFog: { value: fog.color }, uNight: { value: 0 }, uHaze: { value: 1e-5 }, uTime: { value: 0 }, uHalf: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uAlt: { value: 1000 }, uHole: { value: 0 } };
  }

  async load() {
    const { grid, meta } = terrainGrid(), M = this.map, D = `${M.base}data/thailand/`;
    const h = new THREE.DataTexture(Float32Array.from(grid), meta.cols, meta.rows, THREE.RedFormat, THREE.FloatType); h.minFilter = h.magFilter = THREE.NearestFilter; h.needsUpdate = true; this.u.uH.value = h;
    const o = geoToWorld(meta.lat0, meta.lon0); this.u.uGrid.value.set(o.x, o.z, 1 / (meta.dLon * MX), -1 / (meta.dLat * MZ));
    const [ix, pic] = await Promise.all([M.json("data/thailand/index.json"), new Promise((ok, no) => new THREE.TextureLoader().setCrossOrigin("anonymous").load(`${D}ground.jpg`, ok, undefined, no))]);
    pic.colorSpace = THREE.SRGBColorSpace; pic.anisotropy = 8; this.ix = ix; this.land = this.ground(pic, ix.frame); this.group.add(this.land, this.border(ix));
    M.roads("main").then((d) => { this.main = this.ribbons(d, ix.frame, 0); this.group.add(this.main); }, (e) => console.warn("[common map] roads", e));
  }

  /** Nested squares round the camera, each twice as coarse as the one inside it. */
  ground(pic, [u0, v0, u1, v1]) {
    const p = [], ix = [];
    for (let l = 0; l < LEVELS; l++) {
      const b = p.length / 3, W = 2 * N + 1, inner = l ? N / 2 - 2 : -1;
      for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) p.push(i, l, j);
      for (let j = 0; j < 2 * N; j++) for (let i = 0; i < 2 * N; i++) { if (Math.max(Math.abs(i + 0.5 - N), Math.abs(j + 0.5 - N)) < inner) continue; const a = b + j * W + i; ix.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix);
    const m = new THREE.ShaderMaterial({ transparent: true, uniforms: { ...this.u, uPic: { value: pic }, uFrame: { value: new THREE.Vector4(u0, v0, u1 - u0, v1 - v0) }, uRel: { value: Array.from({ length: LEVELS }, () => new THREE.Vector3()) } },
      vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\n${HEIGHT} uniform vec3 uRel[${LEVELS}]; varying vec2 vW; varying vec3 vRel; varying float vH;
        void main() { vec3 r = uRel[int(position.y + 0.5)]; vec2 rel = r.xy + position.xz * r.z; vW = uCam.xz + rel; vH = height(vW); float d = length(rel); vRel = vec3(rel.x, vH - uCam.y, rel.y);
          vec4 mvPosition = vec4(mat3(viewMatrix) * vRel, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <logdepthbuf_vertex>\n}`,
      fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${HEIGHT} uniform sampler2D uPic; uniform vec4 uFrame; uniform vec3 uSun, uSunCol, uSky, uFog; uniform float uNight, uHaze, uTime, uAlt, uHole; varying vec2 vW; varying vec3 vRel; varying float vH;
        float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        vec2 picUv(vec2 w) { float lat = radians(${ORIGIN.lat.toFixed(4)} - w.y / ${MZ.toFixed(3)}), u = (${(ORIGIN.lon + 180).toFixed(4)} + w.x / ${MX.toFixed(3)}) / 360.0, v = 0.5 - asinh(tan(lat)) / 6.28318530718; return vec2((u - uFrame.x) / uFrame.z, 1.0 - (v - uFrame.y) / uFrame.w); }
        void main() {\n#include <logdepthbuf_fragment>\n
          float away = outside(vW); if (uHole > 0.5 && away <= 0.0) discard;
          vec2 uv = picUv(vW); vec3 c = texture2D(uPic, uv).rgb; float dist = length(vRel), foot = max(length(fwidth(vW)), 0.01), g = dot(c, vec3(0.33));
          vec2 e = smoothstep(vec2(-0.01), vec2(0.03), uv) * smoothstep(vec2(-0.01), vec2(0.03), 1.0 - uv); 
          float E = 950.0, hx = raw(vW + vec2(E, 0.0)) - raw(vW - vec2(E, 0.0)), hz = raw(vW + vec2(0.0, E)) - raw(vW - vec2(0.0, E)), flat_ = uLevelY.y < 0.5 ? 1.0 : smoothstep(0.0, ${LEVEL_BLEND.toFixed(1)}, away);
          vec3 n = normalize(vec3(-hx * flat_, 2.0 * E * 0.62, -hz * flat_)); float steep = 1.0 - n.y;
          float sea = (1.0 - smoothstep(0.0, 1.0, vH)) * smoothstep(-0.01, 0.03, c.b - c.r); sea = max(sea, 1.0 - e.x * e.y);
          c = pow(c, vec3(1.12)) * 1.02; c = max(mix(vec3(dot(c, vec3(0.33))), c, 1.5), 0.0);
          // invented near detail, each part fading before it is finer than a pixel
          float green = smoothstep(-0.012, 0.035, c.g - max(c.r, c.b * 1.02)), wild = max(green * smoothstep(0.16, 0.05, g), smoothstep(0.02, 0.09, steep));
          float soft = noise(vW / 620.0) * 0.5 + noise(vW / 170.0) * 0.5, grain = noise(vW / 62.0) * 0.5 + noise(vW / 27.0) * 0.5; c *= 0.80 + 0.22 * soft; c *= 1.0 + (grain - 0.5) * 0.75 * smoothstep(34.0, 9.0, foot) * (1.0 - sea);
          float k0 = smoothstep(150.0, 45.0, foot) * (1.0 - sea) * smoothstep(0.07, 0.02, steep); if (k0 > 0.0) { // plots and woods, a few hundred metres wide
            vec2 blk = floor(vW / 5200.0 + 0.5 * vec2(noise(vW / 900.0), noise(vW / 900.0 + 9.0))); float a = h21(blk + 4.0) * 1.5708; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * vW / vec2(520.0, 230.0); q.x += h21(vec2(floor(q.y), 8.0)); vec2 id = floor(q); float r = h21(id + 1.3), r2 = h21(id + 5.1); vec2 w = foot / vec2(520.0, 230.0), f = abs(fract(q) - 0.5);
            vec3 t = r < 0.4 ? vec3(0.84, 1.06, 0.68) : r < 0.66 ? vec3(1.2, 1.12, 0.84) : r < 0.86 ? vec3(0.95, 1.0, 0.8) : vec3(1.16, 0.96, 0.76); c = mix(c, c * t * (0.82 + 0.34 * r2), 0.62 * k0 * (1.0 - wild));
            c *= 1.0 - 0.28 * k0 * (1.0 - wild) * max(smoothstep(0.49 - w.x, 0.5, f.x), smoothstep(0.48 - w.y, 0.5, f.y));
            float wood = smoothstep(0.60, 0.66, noise(vW / 430.0 + 3.0) * 0.6 + noise(vW / 140.0) * 0.4); c = mix(c, vec3(0.055, 0.1, 0.035) * (0.8 + 0.5 * grain), wood * 0.72 * k0); }
          if (uHole > 0.5) { float town = smoothstep(3200.0, 0.0, away) * smoothstep(0.34, 0.62, noise(vW / 240.0) * 0.6 + noise(vW / 75.0) * 0.4 + 0.25 * smoothstep(900.0, 0.0, away)); c = mix(c, vec3(0.30, 0.26, 0.215) * (0.62 + 0.8 * h21(floor(vW / max(18.0, foot * 1.5)))), town * 0.8 * (1.0 - sea) * (1.0 - wild)); }
          float k1 = smoothstep(26.0, 7.0, foot) * (1.0 - wild) * (1.0 - sea); if (k1 > 0.0) {
            vec2 blk = floor(vW / 1900.0); float a = (h21(blk) - 0.5) * 1.3; vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * vW / vec2(118.0, 46.0); q.x += h21(vec2(floor(q.y), 3.0)) * 0.9; vec2 id = floor(q), f = abs(fract(q) - 0.5); float r = h21(id), r2 = h21(id + 7.7);
            vec3 crop = r < 0.38 ? vec3(0.86, 1.1, 0.7) : r < 0.62 ? vec3(1.16, 1.1, 0.82) : r < 0.78 ? vec3(0.74, 0.96, 0.62) : r < 0.9 ? vec3(1.14, 0.98, 0.8) : vec3(0.72, 0.9, 1.0);
            c = mix(c, c * crop * (0.84 + 0.32 * r2), 0.72 * k1); vec2 w = foot / vec2(118.0, 46.0); float bund = max(smoothstep(0.5 - 0.012 - w.x, 0.5, f.x), smoothstep(0.5 - 0.03 - w.y, 0.5, f.y)); c = mix(c, c * vec3(0.62, 0.72, 0.5), bund * 0.55 * k1 * smoothstep(20.0, 5.0, foot)); }
          float k2 = smoothstep(16.0, 4.0, foot) * (1.0 - sea); if (k2 > 0.0) { float t = noise(vW / 15.0) * 0.55 + noise(vW / 6.5) * 0.45, clump = noise(vW / 95.0 + 31.0); float trees = max(wild, smoothstep(0.58, 0.68, clump) * 0.9); c = mix(c, mix(c, vec3(0.035, 0.075, 0.024), 0.55) * (0.45 + 1.15 * t), trees * k2); }
          // light
          float sun = max(dot(n, uSun), 0.0); vec3 lit = c * (uSunCol * sun * 1.28 + uSky * (0.42 + 0.2 * n.y));
          if (sea > 0.001) { vec2 p = vW; float wv = smoothstep(60.0, 6.0, foot); vec2 s = (vec2(noise(p / 23.0 + uTime * 0.16), noise(p / 19.0 - uTime * 0.13)) - 0.5) * 0.10 * wv + (vec2(noise(p / 210.0 + uTime * 0.03), noise(p / 260.0)) - 0.5) * 0.035; vec3 wn = normalize(vec3(s.x, 1.0, s.y)), v = normalize(-vRel), rf = reflect(-v, wn); float fr = 0.02 + 0.98 * pow(1.0 - max(dot(v, wn), 0.0), 5.0);
            vec3 deep = mix(vec3(0.012, 0.075, 0.115), texture2D(uPic, uv).rgb * vec3(0.55, 0.9, 1.05), e.x * e.y * 0.75); vec3 water = deep * (uSunCol * max(uSun.y, 0.0) * 0.95 + uSky * 0.55); water = mix(water, mix(uFog, uSky, clamp(rf.y * 1.6, 0.0, 1.0)) * 0.85, clamp(fr, 0.0, 0.75)); water += uSunCol * pow(max(dot(rf, uSun), 0.0), 340.0) * 1.6 + uSunCol * pow(max(dot(rf, uSun), 0.0), 28.0) * 0.06; lit = mix(lit, water, sea); }
          lit *= mix(vec3(1.0), vec3(0.5, 0.62, 1.0), uNight);
          // haze gathers low down and with distance
          float top = max(uCam.y, 1.0), bot = max(vH, 0.0), th = abs(top - bot) < 1.0 ? exp(-top / 2600.0) : abs(exp(-bot / 2600.0) - exp(-top / 2600.0)) * 2600.0 / abs(top - bot); float fogK = 1.0 - exp(-uHaze * dist * th - pow(dist / 480000.0, 3.0));
          lit = mix(lit, uFog * 1.04, fogK);
          gl_FragColor = vec4(lit, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = -1000; o.name = "common-map-ground"; return o;
  }

  /** Lines of road: a real width close by, never thinner than about a pixel far off. */
  ribbons(d, [u0, v0, u1, v1], level) {
    const o = geoToWorld(latOf(v0), lonOf(u0)), n = d.kind.length, ends = new Float32Array(n * 4);
    // mercator rows to metres: one table instead of two arctangents for every point
    const rows = Float64Array.from({ length: 1025 }, (_, i) => geoToWorld(latOf(v0 + ((v1 - v0) * i) / 1024), 0).z - o.z), zOf = (q) => { const f = q / 64, i = Math.min(1023, Math.floor(f)); return rows[i] + (rows[i + 1] - rows[i]) * (f - i); }, sx = ((u1 - u0) * 360 * MX) / 65535;
    for (let i = 0; i < n; i++) { ends[4 * i] = d.seg[4 * i] * sx; ends[4 * i + 1] = zOf(d.seg[4 * i + 1]); ends[4 * i + 2] = d.seg[4 * i + 2] * sx; ends[4 * i + 3] = zOf(d.seg[4 * i + 3]); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute("seg", new THREE.InstancedBufferAttribute(ends, 4)); g.setAttribute("kind", new THREE.InstancedBufferAttribute(d.kind, 1)); g.instanceCount = n;
    const show = { value: 1 }, rel = { value: new THREE.Vector2() };
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...this.u, uShow: show, uOrg: rel }, vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\n${HEIGHT} attribute vec4 seg; attribute float kind; uniform vec2 uOrg, uHalf; uniform float uShow, uDpr, uAlt; varying float vK, vV, vHalf, vA, vD, vPx; varying vec2 vAt;
        vec4 put(vec2 s) { vec2 r = uOrg + s; return vec4(mat3(viewMatrix) * vec3(r.x, height(uCam.xz + r) + 1.2 - uCam.y, r.y), 1.0); }
        void main() { vec4 A = put(seg.xy), B = put(seg.zw); float nearZ = -1.0; if (A.z > nearZ && B.z > nearZ) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } if (A.z > nearZ) A = mix(A, B, (A.z - nearZ) / (A.z - B.z)); if (B.z > nearZ) B = mix(B, A, (B.z - nearZ) / (B.z - A.z));
          float real = kind < 0.5 ? 30.0 : kind < 1.5 ? 24.0 : kind < 2.5 ? 17.0 : kind < 3.5 ? 12.0 : kind < 4.5 ? 9.0 : kind < 6.5 ? 6.0 : 4.5, far_ = clamp(1.0 - log2(max(uAlt, 400.0) / 2500.0) / 6.0, 0.0, 1.0);
          float thin = (kind < 0.5 ? 1.7 : kind < 1.5 ? 1.5 : kind < 2.5 ? 1.1 : kind < 3.5 ? 0.85 : kind < 4.5 ? 0.55 : 0.3) * mix(0.55, 1.0, far_) * uDpr;
          vec4 a = projectionMatrix * A, b = projectionMatrix * B, me = position.x < 0.5 ? a : b; vec2 pa = a.xy / a.w * uHalf, pb = b.xy / b.w * uHalf, d = pb - pa; float l = length(d); d = l > 1e-3 ? d / l : vec2(1.0, 0.0);
          float px = real * projectionMatrix[1][1] * uHalf.y / me.w, w = max(px, thin); vPx = px; vA = uShow * min(1.0, w / uDpr); w = max(w, 1.0); vHalf = w * 0.5 + 0.7; vK = kind; vV = position.y * vHalf; vD = me.w; vAt = uCam.xz + uOrg + (position.x < 0.5 ? seg.xy : seg.zw);
          me.xy += (vec2(-d.y, d.x) * vV + d * (position.x < 0.5 ? -1.0 : 1.0) * min(w * 0.3, 1.5)) / uHalf * me.w; gl_Position = me; vFragDepth = 1.0 + me.w * 0.985; vIsPerspective = 1.0; }`,
      fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n${HEIGHT} uniform float uNight, uHaze, uHole; uniform vec3 uFog, uSunCol, uSky; varying float vK, vV, vHalf, vA, vD, vPx; varying vec2 vAt;
        void main() {\n#include <logdepthbuf_fragment>\n float away = outside(vAt); if (uHole > 0.5 && away <= 0.0) discard; float e = clamp(vHalf - abs(vV), 0.0, 1.0), near = smoothstep(2.0, 7.0, vPx);
          vec3 dayC = mix(vK < 1.5 ? vec3(0.62, 0.58, 0.46) : vK < 4.5 ? vec3(0.42, 0.4, 0.34) : vec3(0.33, 0.3, 0.24), vK < 6.5 ? vec3(0.13, 0.135, 0.14) : vec3(0.36, 0.3, 0.22), near);
          float mid = smoothstep(0.12, 0.05, abs(abs(vV) / vHalf - (vK < 1.5 ? 0.0 : 2.0))) * near, rim = smoothstep(0.82, 0.9, abs(vV) / vHalf) * near * step(vK, 4.5); dayC = mix(dayC, vK < 1.5 ? vec3(0.12, 0.2, 0.08) : dayC, mid); dayC = mix(dayC, vec3(0.5), rim * 0.6);
          vec3 c = dayC * (uSunCol * 0.95 + uSky * 0.5); float lamp = vK < 1.5 ? 1.0 : vK < 2.5 ? 0.8 : vK < 4.5 ? 0.42 : 0.14; c = c * (1.0 - uNight) + vec3(1.0, 0.62, 0.26) * uNight * lamp * 1.25; float f = 1.0 - exp(-uHaze * vD * 0.7 - pow(vD / 480000.0, 3.0)); c = mix(c, uFog, f);
          gl_FragColor = vec4(c, e * vA * mix(0.72, 0.96, near) * (1.0 - 0.6 * f));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = -990 + level; q.userData = { o, rel, show, level }; return q;
  }

  /** The country's edge as a fine line, seen from high up. */
  border(ix) {
    const [u0, v0, u1, v1] = ix.frame, p = [], P = (r, i) => { const w = geoToWorld(latOf(v0 + ((v1 - v0) * r[i + 1]) / 65535), lonOf(u0 + ((u1 - u0) * r[i]) / 65535)); return [w.x, w.z]; };
    for (const r of ix.border) for (let i = 0, n = r.length; i < n; i += 2) { const a = P(r, i), b = P(r, (i + 2) % n); p.push(a[0], 0, a[1], b[0], 0, b[1]); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: this.u, vertexShader: `#include <common>\n#include <logdepthbuf_pars_vertex>\n${HEIGHT} void main() { vec2 r = position.xz - uCam.xz; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * vec3(r.x, height(position.xz) + 60.0 - uCam.y, r.y), 1.0); vFragDepth = 1.0 + gl_Position.w * 0.97; vIsPerspective = 1.0; }`, fragmentShader: `#include <common>\n#include <logdepthbuf_pars_fragment>\n uniform float uAlt; void main() {\n#include <logdepthbuf_fragment>\n gl_FragColor = vec4(1.0, 1.0, 1.0, 0.75 * smoothstep(4000.0, 30000.0, uAlt)); }` });
    const o = new THREE.LineSegments(g, m); o.frustumCulled = false; o.renderOrder = -980; return o;
  }

  stream(x, z, alt) {
    const { lat, lon } = worldToGeo(x, z), u = mercX(lon), v = (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2, KM = 360 * MX, want = [], now = performance.now();
    for (const [level, zoom, list, pre, reach, high] of [[1, 8, this.ix.r, "r", 90e3 + alt * 4, 26000], [2, 10, this.ix.t, "t", 20e3 + alt * 1.5, 7000]]) {
      if (alt > high) continue; const n = 2 ** zoom, r = reach / KM;
      for (let i = Math.floor((u - r) * n); i <= Math.floor((u + r) * n); i++) for (let j = Math.floor((v - r) * n); j <= Math.floor((v + r) * n); j++) if (list[`${i}_${j}`]) want.push({ k: `${pre}_${i}_${j}`, level, d: Math.hypot((i + 0.5) / n - u, (j + 0.5) / n - v), box: [i / n, j / n, (i + 1) / n, (j + 1) / n] });
    }
    want.sort((a, b) => a.level - b.level || a.d - b.d); let wide = want.length > 0;
    for (const w of want) { const t = this.tiles.get(w.k); if (w.level === 1 && !t?.mesh) wide = false; if (t) { t.used = now; continue; } if (this.busy >= 3) continue; const e = { used: now }; this.tiles.set(w.k, e); this.busy++; this.map.roads(w.k).then((d) => { e.mesh = this.ribbons(d, w.box, w.level); this.group.add(e.mesh); }, () => setTimeout(() => this.tiles.delete(w.k), 8000)).finally(() => this.busy--); }
    if (this.tiles.size > 50) for (const [k, t] of this.tiles) if (t.mesh && now - t.used > 15000) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); this.tiles.delete(k); }
    for (const t of this.tiles.values()) if (t.mesh) { const on = now - t.used < 400 ? 1 : 0, s = t.mesh.userData.show; s.value = clamp(s.value + (on ? 0.06 : -0.06), 0, 1); t.mesh.visible = s.value > 0; }
    this.covered = wide; this.waiting = want.some((w) => !this.tiles.get(w.k)?.mesh);
  }

  update(camera, renderer, { night, dt, sunColor, sky, roads }) {
    const U = this.u, c = camera.position, alt = Math.max(1, c.y); U.uCam.value.copy(c); U.uAlt.value = alt; U.uTime.value += dt; U.uNight.value = night; U.uSunCol.value.copy(sunColor); U.uSky.value.copy(sky);
    renderer.getDrawingBufferSize(U.uHalf.value).multiplyScalar(0.5); U.uDpr.value = renderer.getPixelRatio(); U.uHaze.value = 1.1e-5;
    const L = levelArea(); U.uLevelY.value.set(L?.y ?? 0, L ? 1 : 0); if (L) U.uLevel.value.set(L.x0, L.z0, L.x1, L.z1);
    if (!this.land) return; const base = CELL * 2 ** clamp(Math.floor(Math.log2(alt / 1500)), 0, 4);
    this.land.material.uniforms.uRel.value.forEach((r, l) => { const s = base * 2 ** l, q = 2 * s; r.set(Math.floor(c.x / q) * q - c.x, Math.floor(c.z / q) * q - c.z, s); });
    if (roads) this.stream(c.x, c.z, alt); const list = [this.main, ...[...this.tiles.values()].map((t) => t.mesh)];
    for (const m of list) if (m) { m.userData.rel.value.set(m.userData.o.x - c.x, m.userData.o.z - c.z); if (!roads) m.visible = false; }
    if (this.main) { const s = this.main.userData.show; s.value = clamp(s.value + (this.covered && alt < 9000 ? -0.05 : 0.05), 0, 1); this.main.visible = roads && s.value > 0; }
  }
}
