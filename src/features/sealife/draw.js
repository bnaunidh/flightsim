/**
 * The sea animals, drawn: every animal an instance, its body bent and turned in the vertex
 * shader from four numbers (pitch, arch, roll, heading). Each kind is drawn twice. Once as it
 * is: the sea itself hides what is under it, so the waterline is the sea's own, wave by wave.
 * And once for what is under the water, laid on the surface and seen through it: taken by the
 * depth of water over it (red first, the sea's own scattered light added), by how low the eye
 * is (low across the water the surface is a mirror of the sky and shows nothing below), and
 * by how rough the sea is. Thin enough that the waves' own shading stays on top of it. That is
 * how a humpback shows from an aeroplane: a pale long shape and two turquoise flippers.
 *
 * The spray (a blow, a breach's splash, a dolphin's re-entry) is one small pool of points for all
 * of them.
 */
import * as THREE from '../../vendor/three.module.js';

/** Instances a kind can have at once. */
export const CAP = { whale: 6, dolphin: 24 };
/** How far the laid-on shape stands over the water it lies on (it must clear the swell the sea draws). */
const LIFT = 0.3;
export const SPRAY_MAX = 1100;
/** Numbers kept for each drop. */
export const DROP = 13;

const VERT_PARS = /* glsl */ `
attribute vec4 aA; // x, y, z (from the mesh's own place), heading
attribute vec4 aB; // pitch, arch, roll, the sea's height there
attribute vec4 aC; // size, how much of it is drawn (0..1), -, -
varying float vDepth;
varying float vUp;
varying float vShow;
varying vec2 vLifeXZ;
vec3 lifeTurn(vec3 v, float a) {
  // arch: bent to a circle, nose and tail down
  float ca = cos(a), sa = sin(a);
  v = vec3(v.x * ca + v.y * sa, -v.x * sa + v.y * ca, v.z);
  // roll about its length
  float cr = cos(aB.z), sr = sin(aB.z);
  v = vec3(v.x, v.y * cr - v.z * sr, v.y * sr + v.z * cr);
  // pitch, nose up
  float cp = cos(aB.x), sp = sin(aB.x);
  v = vec3(v.x * cp - v.y * sp, v.x * sp + v.y * cp, v.z);
  // heading
  float ch = cos(aA.w), sh = sin(aA.w);
  return vec3(v.x * ch - v.z * sh, v.y, v.x * sh + v.z * ch);
}
`;
const VERT_NORMAL = /* glsl */ `
float lifeArc = aB.y * position.x * aC.x;
vec3 objectNormal = lifeTurn(vec3(normal), lifeArc);
`;
const VERT_BEGIN = /* glsl */ `
vec3 lifeP = position * aC.x;
float lifeK = aB.y;
vec2 lifeMid = abs(lifeK) > 1e-4 ? vec2(sin(lifeArc) / lifeK, -(1.0 - cos(lifeArc)) / lifeK) : vec2(lifeP.x, 0.0);
// the section through this point, stood on the bent middle line: lifeTurn's first step, less the arc already taken
vec3 lifeQ = vec3(lifeMid.x + lifeP.y * sin(lifeArc), lifeMid.y + lifeP.y * cos(lifeArc), lifeP.z);
float lifeCr = cos(aB.z), lifeSr = sin(aB.z);
lifeQ = vec3(lifeQ.x, lifeQ.y * lifeCr - lifeQ.z * lifeSr, lifeQ.y * lifeSr + lifeQ.z * lifeCr);
float lifeCp = cos(aB.x), lifeSp = sin(aB.x);
lifeQ = vec3(lifeQ.x * lifeCp - lifeQ.y * lifeSp, lifeQ.x * lifeSp + lifeQ.y * lifeCp, lifeQ.z);
float lifeCh = cos(aA.w), lifeSh = sin(aA.w);
vec3 transformed = vec3(lifeQ.x * lifeCh - lifeQ.z * lifeSh, lifeQ.y, lifeQ.x * lifeSh + lifeQ.z * lifeCh) + aA.xyz;
vDepth = aB.w - transformed.y;
vUp = objectNormal.y;
vShow = aC.y;
vLifeXZ = transformed.xz;
#ifdef LIFE_UNDER
transformed.y = aB.w + ${LIFT.toFixed(2)} - max(vDepth, 0.0) * 0.012;
#endif
`;
const FRAG_PARS = /* glsl */ `
varying float vDepth;
varying float vUp;
varying float vShow;
uniform vec3 uLifeScatter;
uniform float uLifeRough;
uniform float uLifeTime;
uniform vec3 uLifeFoam;
varying vec2 vLifeXZ;
float lifeHash(vec2 p) {
  p = fract(p * vec2(0.1031, 0.1137));
  p += dot(p, p.yx + 33.33);
  return fract((p.x + p.y) * p.x);
}
float lifeNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(lifeHash(i), lifeHash(i + vec2(1.0, 0.0)), f.x), mix(lifeHash(i + vec2(0.0, 1.0)), lifeHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;
const FRAG_OUT = /* glsl */ `
if (vShow <= 0.003) discard;
#ifdef LIFE_UNDER
  // under the water: only what is under it, and only what faces up (one layer, no two skins fighting)
  if (vDepth <= 0.0 || vUp < -0.05) discard;
  vec3 lifeT = exp(-vDepth * vec3(0.42, 0.11, 0.085));
  gl_FragColor.rgb = gl_FragColor.rgb * lifeT * 0.85 + uLifeScatter * (1.0 - exp(-vDepth * 0.22));
  // the sine of the eye's height over the surface: all of it from 58 degrees up, none below 27
  float lifeDown = clamp(dot(normalize(vViewPosition), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), 0.0, 1.0);
  float lifeSeen = smoothstep(0.45, 0.85, lifeDown);
  // never all of it: the waves' own light and shade stay on top
  gl_FragColor.a *= 0.62 * exp(-vDepth * 0.2) * lifeSeen * (1.0 - 0.85 * uLifeRough) * smoothstep(0.0, 0.25, vDepth);
  if (gl_FragColor.a < 0.004) discard;
#else
  // the waterline: where the sea stands against the body just now, lapping up it and back,
  float lifeLap = 0.025 * (1.0 + sin(vLifeXZ.x * 0.83 + uLifeTime * 1.9) * sin(vLifeXZ.y * 1.07 - uLifeTime * 1.3))
    + 0.03 * lifeNoise(vLifeXZ * 2.3 + vec2(uLifeTime * 0.7, -uLifeTime * 0.5));
  float lifeOut = -vDepth - 0.04 - lifeLap;
  if (lifeOut < 0.0) discard;
  // and the white water along it: here and there, thin, never a line drawn round the animal
  float lifeBreak = lifeNoise(vLifeXZ * 1.1 + vec2(uLifeTime * 0.35, 0.0)) * 0.6 + lifeNoise(vLifeXZ * 4.7 - vec2(0.0, uLifeTime * 0.9)) * 0.4;
  lifeBreak = smoothstep(0.42, 0.78, lifeBreak);
  float lifeWhite = (1.0 - smoothstep(0.0, 0.04 + 0.12 * lifeBreak, lifeOut)) * lifeBreak;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uLifeFoam, lifeWhite * 0.35);
#endif
gl_FragColor.a *= vShow;
`;

function bodyMaterial(map, shared, under) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.3, metalness: 0, transparent: true, depthWrite: !under, name: under ? 'sea-life-under' : 'sea-life' });
  if (under) {
    m.defines = { LIFE_UNDER: 1 };
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
  }
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLifeScatter = shared.scatter;
    sh.uniforms.uLifeRough = shared.rough;
    sh.uniforms.uLifeTime = shared.time;
    sh.uniforms.uLifeFoam = shared.foam;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\n${VERT_PARS}`)
      .replace('#include <beginnormal_vertex>', VERT_NORMAL)
      .replace('#include <begin_vertex>', VERT_BEGIN);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${FRAG_PARS}`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${FRAG_OUT}`);
  };
  m.customProgramCacheKey = () => (under ? 'sea-life-under' : 'sea-life-body');
  return m;
}

/** Thrown water: torn shreds and a scatter of drops inside a soft edge, so that many of them together are spray and not a heap of balls. */
function thrownWater() {
  const S = 128;
  const a = new Float32Array(S * S);
  let seed = 7919;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // shreds: three octaves of noise, cut where they are thin
  for (let o = 0; o < 3; o++) {
    const n = 6 << o;
    const g = new Float32Array((n + 1) * (n + 1));
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = (x / S) * n;
        const v = (y / S) * n;
        const i = Math.floor(u);
        const j = Math.floor(v);
        let f = u - i;
        let h = v - j;
        f = f * f * (3 - 2 * f);
        h = h * h * (3 - 2 * h);
        const k = j * (n + 1) + i;
        a[y * S + x] += ((g[k] * (1 - f) + g[k + 1] * f) * (1 - h) + (g[k + n + 1] * (1 - f) + g[k + n + 2] * f) * h) * [0.5, 0.3, 0.2][o];
      }
    }
  }
  for (let i = 0; i < a.length; i++) {
    const t = Math.min(1, Math.max(0, (a[i] - 0.4) / 0.32));
    a[i] = 0.16 + 0.6 * t * t * (3 - 2 * t);
  }
  // drops: most of them small
  for (let n = 0; n < 260; n++) {
    const an = rnd() * Math.PI * 2;
    const rr = Math.sqrt(rnd()) * 58;
    const cx = S / 2 + Math.cos(an) * rr;
    const cy = S / 2 + Math.sin(an) * rr;
    const w = 0.9 + 2.4 * rnd() * rnd();
    const k = 0.35 + 0.65 * rnd();
    for (let y = Math.max(0, Math.floor(cy - w)); y <= Math.min(S - 1, cy + w); y++) {
      for (let x = Math.max(0, Math.floor(cx - w)); x <= Math.min(S - 1, cx + w); x++) {
        const q = 1 - Math.hypot(x - cx, y - cy) / w;
        if (q > 0) a[y * S + x] = Math.min(1, a[y * S + x] + k * q);
      }
    }
  }
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const r = Math.hypot(x + 0.5 - S / 2, y + 0.5 - S / 2) / (S / 2);
      const e = Math.min(1, Math.max(0, (1 - r) / 0.75));
      const i = (y * S + x) * 4;
      d[i] = d[i + 1] = d[i + 2] = 255;
      d[i + 3] = Math.round(255 * a[y * S + x] * e * e * (3 - 2 * e));
    }
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

const SPRAY_VERT = /* glsl */ `
attribute vec3 aS; // size (m), opacity, how it is turned (radians; under nought: foam, that lies on the water)
uniform float uPx; // pixels a metre covers at one metre
varying float vA;
varying vec3 vTurn; // cos, sin, and how high its picture is for its width
#include <common>
#include <fog_pars_vertex>
void main() {
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  float px = aS.x * uPx / max(1.0, -mvPosition.z);
  // never smaller than two pixels: a thing a pixel across comes and goes as it moves; fainter instead
  float shown = clamp(px, 2.0, 220.0);
  gl_PointSize = shown;
  vA = aS.y * min(1.0, (px * px) / (shown * shown) * 2.5);
  // foam lies flat: from low over the sea a disc of it is a thin streak
  float down = abs(dot(normalize(mvPosition.xyz), (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz));
  vTurn = vec3(cos(aS.z), sin(aS.z), aS.z < 0.0 ? clamp(down, 0.06, 1.0) : 1.0);
  #include <fog_vertex>
}
`;
const SPRAY_FRAG = /* glsl */ `
uniform sampler2D uDot;
uniform vec3 uTint;
varying float vA;
varying vec3 vTurn;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec2 q = gl_PointCoord - 0.5;
  q.y /= vTurn.z;
  if (dot(q, q) > 0.25) discard;
  float a = texture2D(uDot, vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x) + 0.5).a * vA;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uTint, a);
  #include <fog_fragment>
}
`;

export class LifeDraw {
  constructor() {
    this.group = new THREE.Group();
    this.group.name = 'sea-life';
    this.shared = { scatter: { value: new THREE.Color(0.016, 0.105, 0.125) }, rough: { value: 0 }, time: { value: 0 }, foam: { value: new THREE.Color(0.93, 0.96, 0.98) } };
    this.kinds = {};
    this._c = new THREE.Color();
    // the spray
    const g = new THREE.BufferGeometry();
    this.sprayPos = new Float32Array(SPRAY_MAX * 3);
    this.sprayS = new Float32Array(SPRAY_MAX * 3);
    g.setAttribute('position', new THREE.BufferAttribute(this.sprayPos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aS', new THREE.BufferAttribute(this.sprayS, 3).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    this.sprayMat = new THREE.ShaderMaterial({
      name: 'sea-life-spray',
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uDot: { value: null }, uTint: { value: new THREE.Color(1, 1, 1) }, uPx: { value: 800 } }]),
      vertexShader: SPRAY_VERT,
      fragmentShader: SPRAY_FRAG,
      transparent: true,
      depthWrite: false,
      fog: true,
    });
    this.sprayMat.uniforms.uDot.value = thrownWater();
    this.spray = new THREE.Points(g, this.sprayMat);
    this.spray.name = 'sea-life-spray';
    this.spray.frustumCulled = false;
    this.spray.renderOrder = 5;
    this.spray.visible = false;
    this.group.add(this.spray);
    /** The live drops: x, y, z, vx, vy, vz, size, grow, age, life, opacity, drag, turn. */
    this.drops = new Float64Array(SPRAY_MAX * DROP); // (float64: 200 km out on the World Map float32 is 1.6 cm a step, and mist drifts slower than that a frame)
    this.live = 0;
  }

  /** A kind's mesh, once its model is here. */
  addKind(kind, model) {
    if (this.kinds[kind]) return this.kinds[kind];
    const cap = CAP[kind];
    const mat = bodyMaterial(model.map, this.shared, false);
    const geos = model.lods.map((src) => {
      const g = new THREE.InstancedBufferGeometry();
      g.index = src.index;
      for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, src.attributes[k]);
      return g;
    });
    const A = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const B = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    const C = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    for (const g of geos) {
      g.setAttribute('aA', A);
      g.setAttribute('aB', B);
      g.setAttribute('aC', C);
      g.instanceCount = 0;
    }
    const mesh = new THREE.Mesh(geos[1], mat);
    mesh.name = `sea-life-${kind}`;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.renderOrder = 3;
    mesh.visible = false;
    this.group.add(mesh);
    // the same animals again, what is under the water only
    const under = new THREE.Mesh(geos[1], bodyMaterial(model.map, this.shared, true));
    under.name = `sea-life-${kind}-under`;
    under.frustumCulled = false;
    under.castShadow = false;
    under.receiveShadow = false;
    under.renderOrder = 2;
    under.visible = false;
    this.group.add(under);
    const k = { kind, mesh, under, geos, A, B, C, n: 0, lod: 1, cap };
    this.kinds[kind] = k;
    return k;
  }

  /** Start a frame's instances of a kind; `ox`, `oz` is the place the mesh stands (its instances are counted from it). */
  begin(kind, ox, oz) {
    const k = this.kinds[kind];
    if (!k) return null;
    k.n = 0;
    k.mesh.position.set(ox, 0, oz);
    k.under.position.set(ox, 0, oz);
    return k;
  }

  put(k, x, y, z, psi, pitch, kappa, roll, sea, size, show) {
    if (k.n >= k.cap) return;
    const i = k.n++ * 4;
    const a = k.A.array;
    const b = k.B.array;
    const c = k.C.array;
    a[i] = x - k.mesh.position.x;
    a[i + 1] = y;
    a[i + 2] = z - k.mesh.position.z;
    a[i + 3] = psi;
    b[i] = pitch;
    b[i + 1] = kappa;
    b[i + 2] = roll;
    b[i + 3] = sea;
    c[i] = size;
    c[i + 1] = show;
  }

  end(k, lod) {
    k.lod = lod;
    const g = k.geos[lod];
    if (k.mesh.geometry !== g) k.mesh.geometry = g;
    if (k.under.geometry !== g) k.under.geometry = g;
    g.instanceCount = k.n;
    k.mesh.visible = k.n > 0;
    k.under.visible = k.n > 0;
    if (k.n > 0) {
      k.A.needsUpdate = true;
      k.B.needsUpdate = true;
      k.C.needsUpdate = true;
    }
  }

  /** One drop of spray. */
  drop(x, y, z, vx, vy, vz, size, grow, life, opacity, drag = 1.2) {
    if (this.live >= SPRAY_MAX) return;
    const d = this.drops;
    const i = this.live++ * DROP;
    d[i] = x; d[i + 1] = y; d[i + 2] = z;
    d[i + 3] = vx; d[i + 4] = vy; d[i + 5] = vz;
    d[i + 6] = size; d[i + 7] = grow; d[i + 8] = 0; d[i + 9] = life; d[i + 10] = opacity; d[i + 11] = drag;
    d[i + 12] = (Math.random() + 0.001) * (drag >= 2.5 ? -6.28 : 6.28);
  }

  /** Move the spray: `wind` (m/s, x and z) carries it, `g` pulls the heavy drops (drag under 0.5) down. */
  step(dt, windX, windZ) {
    this.shared.time.value = (this.shared.time.value + dt) % 3600;
    const d = this.drops;
    let n = this.live;
    for (let k = 0; k < n; ) {
      const i = k * DROP;
      d[i + 8] += dt;
      if (d[i + 8] >= d[i + 9] || d[i + 1] < -0.3) {
        // the last one takes its place
        n--;
        if (k !== n) d.copyWithin(i, n * DROP, n * DROP + DROP);
        continue;
      }
      const drag = d[i + 11];
      const heavy = drag < 0.5;
      const f = Math.exp(-drag * dt);
      // mist is carried off by the wind; drops fall
      // (foam, drag 2.5 and over, lies on the water and stays where it was made)
      const lies = heavy || drag >= 2.5;
      d[i + 3] = lies ? d[i + 3] * f : windX + (d[i + 3] - windX) * f;
      d[i + 5] = lies ? d[i + 5] * f : windZ + (d[i + 5] - windZ) * f;
      d[i + 4] = heavy ? d[i + 4] - 9.81 * dt : d[i + 4] * f;
      d[i] += d[i + 3] * dt;
      d[i + 1] += d[i + 4] * dt;
      d[i + 2] += d[i + 5] * dt;
      k++;
    }
    this.live = n;
    const pos = this.sprayPos;
    const s = this.sprayS;
    for (let k = 0; k < n; k++) {
      const i = k * DROP;
      const age = d[i + 8] / d[i + 9];
      pos[k * 3] = d[i];
      pos[k * 3 + 1] = d[i + 1];
      pos[k * 3 + 2] = d[i + 2];
      s[k * 3] = d[i + 6] + d[i + 7] * d[i + 8];
      // in quickly, out slowly: nothing pops
      s[k * 3 + 1] = d[i + 10] * Math.min(1, age * 8) * (1 - age) * (1 - age);
      s[k * 3 + 2] = d[i + 12];
    }
    const g = this.spray.geometry;
    g.setDrawRange(0, n);
    this.spray.visible = n > 0;
    if (n > 0) {
      g.attributes.position.needsUpdate = true;
      g.attributes.aS.needsUpdate = true;
    }
  }

  /** The light of the hour on the spray and in the water (daylight 0..1), and the lens. */
  setLight(day, camera, heightPx, rough = 0) {
    const l = 0.05 + 0.95 * day;
    this.shared.rough.value = rough;
    this.sprayMat.uniforms.uTint.value.setRGB(0.93 * l, 0.96 * l, 0.98 * l);
    this.shared.foam.value.setRGB(0.8 * l, 0.84 * l, 0.86 * l);
    this.shared.scatter.value.setRGB(0.016 * l, 0.105 * l, 0.125 * l);
    if (camera && camera.isPerspectiveCamera) this.sprayMat.uniforms.uPx.value = heightPx / (2 * Math.tan((camera.fov * Math.PI) / 360));
  }

  dispose() {
    for (const k of Object.values(this.kinds)) {
      for (const g of k.geos) g.dispose(); // the models' own buffers are theirs (./models.js)
      k.mesh.material.dispose();
      k.under.material.dispose();
    }
    this.spray.geometry.dispose();
    this.sprayMat.uniforms.uDot.value.dispose();
    this.sprayMat.dispose();
    if (this.group.parent) this.group.parent.remove(this.group);
  }
}
