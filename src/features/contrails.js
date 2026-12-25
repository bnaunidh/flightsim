/**
 * Contrails that age.
 *
 * High enough for the air to be colder than about -40 C (roughly above
 * 8,000 m; the weather's own thermometer decides), every engine draws a
 * white line that starts a little behind it. Within seconds each wing's
 * vortex winds its side's lines into one; the pair sinks, widens, drifts
 * with the wind, breaks into puffs and fades: in dry air in a few seconds
 * (a short stub), in moist air over minutes (a line across the sky). Which
 * kind of day it is, is fixed for the flight (./contrails/rules.js upperAir).
 *
 * Your own trail stays where you left it: turn back and the old one is still
 * there, wider. The high traffic of the day (two or three airliners crossing
 * at 9,600 m and up, ./contrails/rules.js crossings) leaves them too, seen
 * from the ground as thin lines, and so does any other aircraft in the sky's
 * list (features/sky.js) that climbs into the cold.
 *
 *   HOW    a trail is up to POINTS places along the flight path held in a
 *          small float texture (a ring: one texel written a new point, never
 *          a buffer rebuilt); one shared ribbon geometry reads it in the
 *          vertex shader and lays up to four engine lines on it, facing the
 *          eye. Its newest end is three uniforms (the aircraft now), so a
 *          frame with no new point uploads nothing. ONE draw call a trail.
 *   THIN   a line narrower than a pixel is drawn a pixel wide and that much
 *          fainter, so a far trail is a steady thin line and does not crawl.
 *   COST   TRAILS[tier] trails at most; no per-frame allocation; raw shaders
 *          compiled with the world (nothing links when the first one forms).
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { daylight as daylightOf } from '../world/atmos.js';
import { frameFor } from '../game/breakup.js';
import { bodies } from './sky.js';
import { castLiner, linerNear, linerGone, clearLinerModels } from './contrails/liner.js';
import { heightAt } from '../world/terrain.js';
import { forms, isaC, upperAir, spacing, crossings, GAP_M, MERGE_S, SINK_M, SINK_S, CORE_M, STIR_M, STIR_S } from './contrails/rules.js';

/** The switch (the tests compare with it off). */
export const CONTRAILS = { on: true };

/** Places along one trail, and the most engine lines on it. */
const POINTS = 192;
const LINES = 4;
/** A new place at every TURN_M or more once the way it flies has swung by this much (8 degrees): a loop is round. */
const TURN_M = 45;
const TURN_COS = Math.cos((8 * Math.PI) / 180);
/** No cloud in the game tops this (m); no trail forms under it (rules.js FLOOR_M). */
const CLOUDS_UNDER_M = 6000;
/** Trails at once, and high crossings a day, by tier. */
export const TRAILS = Object.freeze({ low: 3, medium: 5, high: 6, ultra: 6 });
export const LINERS = Object.freeze({ low: 1, medium: 2, high: 3, ultra: 3 });

const VERT = /* glsl */ `
  precision highp float;
  precision highp sampler2D;
  in vec3 position;        // x: place along the trail (0 the aircraft now), y: which engine line, z: which edge (-1, 1)
  uniform mat4 modelMatrix;  // not one: on the World Map the whole scene is moved for the draw (render/render-origin.js)
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  uniform vec3 cameraPosition;
  uniform sampler2D uPts;  // row 0: place, born; row 1: right, strength; row 2: along the path, distance flown
  uniform float uHead;     // the ring's newest texel
  uniform float uCount;    // how many are in it
  uniform vec4 uNow;       // the aircraft now: place, and when (the clock, or when the trail was let go)
  uniform vec4 uNowRight;  // its right, and the strength now
  uniform vec4 uNowTan;    // the way it flies, and the distance flown
  uniform vec4 uEng;       // the engines' places off the centreline (m)
  uniform vec4 uAir;       // lines, the wing vortex's place (m), the day's life (s), its spread
  uniform vec3 uWind;
  uniform vec3 uClock;     // now (s), the gap behind the engine (s), a pixel (radians)
  out float vU;
  out vec4 vInfo;          // strength left, age, half-width, distance flown
  out float vDist;
  void main() {
    float k = position.x;
    float line = position.y;
    vec4 p; vec4 r; vec4 t;
    float dead = 0.0;
    float tail = 1.0;        // a full ring loses its oldest place with every new one: its last few are already fading
    if (k < 0.5) { p = uNow; r = uNowRight; t = uNowTan; }
    else {
      float j = k - 1.0;
      if (j > uCount - 0.5) { j = max(0.0, uCount - 1.0); dead = 1.0; }
      if (uCount > ${POINTS}.0 - 0.5) tail = clamp((uCount - 1.0 - j) / 14.0, 0.0, 1.0);
      if (uCount < 0.5) { p = uNow; r = uNowRight; t = uNowTan; dead = 1.0; }
      else {
        int i = int(mod(uHead - j + ${POINTS}.0, ${POINTS}.0) + 0.5);
        p = texelFetch(uPts, ivec2(i, 0), 0);
        r = texelFetch(uPts, ivec2(i, 1), 0);
        t = texelFetch(uPts, ivec2(i, 2), 0);
      }
    }
    if (line > uAir.x - 0.5) dead = 1.0;
    float age = max(0.0, uClock.x - p.w);
    float x = line < 0.5 ? uEng.x : line < 1.5 ? uEng.y : line < 2.5 ? uEng.z : uEng.w;
    float m = smoothstep(${MERGE_S[0].toFixed(1)}, ${MERGE_S[1].toFixed(1)}, age);
    float lat = abs(x) < 0.5 ? x : mix(x, sign(x) * uAir.y, m);
    float halfW = ${CORE_M.toFixed(2)} + ${STIR_M.toFixed(2)} * (1.0 - exp(-age / ${STIR_S.toFixed(1)})) + uAir.w * pow(age, 0.85);
    vec3 c = p.xyz + r.xyz * lat + uWind * age - vec3(0.0, ${SINK_M.toFixed(1)} * (1.0 - exp(-age / ${SINK_S.toFixed(1)})), 0.0);
    c = (modelMatrix * vec4(c, 1.0)).xyz;
    vec3 toEye = c - cameraPosition;
    float dist = length(toEye);
    vec3 side = cross(t.xyz, toEye);
    float sl = length(side);
    side = sl > 1e-4 ? side / sl : vec3(0.0, 1.0, 0.0);
    // Never thinner than most of a pixel: drawn that wide, and that much fainter.
    float least = dist * uClock.z * 0.8;
    float w = max(halfW, least);
    float a = 0.85 * smoothstep(uClock.y, uClock.y * 2.2, age) * (1.0 - smoothstep(0.55 * uAir.z, uAir.z, age));
    a *= min(1.0, 6.4 / halfW) * r.w * (halfW / w);
    a *= smoothstep(12.0, 70.0, dist);
    // Lines wound into one vortex lie on each other: together they are one trail's worth.
    float per = max(1.0, floor(uAir.x * 0.5));
    a = 1.0 - pow(1.0 - min(a, 0.98), mix(1.0, 1.0 / per, m));
    a *= tail;
    if (dead > 0.5) a = 0.0;
    vU = position.z;
    vInfo = vec4(a, age, halfW, t.w);
    vDist = dist;
    gl_Position = projectionMatrix * viewMatrix * vec4(c + side * w * position.z, 1.0);
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  in float vU;
  in vec4 vInfo;
  in float vDist;
  uniform vec3 uColor;
  uniform vec4 uFog;       // the haze's colour and density
  out vec4 outColor;
  float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
  float lumps(float x) {
    float i = floor(x);
    float f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(hash(i), hash(i + 1.0), f);
  }
  void main() {
    float across = 1.0 - vU * vU;
    float a = vInfo.x * across * across;
    // An old trail breaks into puffs (its two vortices touching and pinching off).
    float old = smoothstep(8.0, 50.0, vInfo.y);
    float n = lumps(vInfo.w / (26.0 + vInfo.z * 2.4)) * 0.65 + lumps(vInfo.w / (9.0 + vInfo.z * 0.7)) * 0.35;
    a *= mix(1.0, 0.42 + 0.9 * n, old);
    float f = 1.0 - exp(-uFog.w * uFog.w * vDist * vDist);
    a *= 1.0 - 0.92 * f;
    if (a < 0.003) discard;
    // Thick in the middle, so a touch greyer there when young and near.
    vec3 col = uColor * (1.0 - 0.1 * across * (1.0 - old));
    outColor = vec4(mix(col, uFog.rgb, f * 0.6), a);
  }
`;

/** The airliner itself, far off: a few boxes, lit by the sun, never smaller than a couple of pixels, gone in the haze with everything else. Near, it is a real one (./contrails/liner.js). */
const LINER_VERT = /* glsl */ `
  precision highp float;
  in vec3 position;
  in vec3 normal;
  uniform mat4 modelMatrix;
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  out vec3 vN;
  out float vDist;
  void main() {
    vN = mat3(modelMatrix[0].xyz, modelMatrix[1].xyz, modelMatrix[2].xyz) * normal;
    vec4 p = viewMatrix * modelMatrix * vec4(position, 1.0);
    vDist = length(p.xyz);
    gl_Position = projectionMatrix * p;
  }
`;
const LINER_FRAG = /* glsl */ `
  precision highp float;
  in vec3 vN;
  in float vDist;
  uniform vec3 uSun;
  uniform vec3 uColor;
  uniform vec4 uFog;
  out vec4 outColor;
  void main() {
    float d = max(0.0, dot(normalize(vN), uSun));
    float f = 1.0 - exp(-uFog.w * uFog.w * vDist * vDist);
    outColor = vec4(mix(uColor * (0.5 + 0.5 * d), uFog.rgb, f), 1.0);
  }
`;

const S = {
  sim: null,
  t: 0,
  trails: [],
  liners: [],
  air: null,
  geo: null,
  mat: null,
  linerMat: null,
  wind: new THREE.Vector3(),
  color: new THREE.Color(1, 1, 1),
  own: null,
  ownStr: 0,
  scanT: 0,
  quality: 'low',
  state: { trails: 0, own: 0, forming: 0, liners: 0, points: 0 },
};

const _p = new THREE.Vector3();
const _r = new THREE.Vector3();
const _t = new THREE.Vector3();
const _v = new THREE.Vector3();
const _sun = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

function qualityOf(sim) {
  if (!sim || !sim.settings || sim.settings.performanceMode) return 'low';
  // settings.quality is the tier being BUILT: main.js sets qualityBuilt only after the world is up (features/ambient.js).
  return sim.settings.quality || sim.qualityBuilt || 'low';
}

/** The one ribbon every trail draws: (POINTS + 1) places by LINES lines by two edges. */
function ribbon() {
  const n = POINTS + 1;
  const pos = new Float32Array(n * LINES * 2 * 3);
  const idx = new Uint16Array((n - 1) * LINES * 6);
  let v = 0;
  let q = 0;
  for (let l = 0; l < LINES; l++) {
    for (let k = 0; k < n; k++) {
      const base = (l * n + k) * 2;
      pos[v++] = k; pos[v++] = l; pos[v++] = -1;
      pos[v++] = k; pos[v++] = l; pos[v++] = 1;
      if (k < n - 1) {
        idx[q++] = base; idx[q++] = base + 1; idx[q++] = base + 2;
        idx[q++] = base + 1; idx[q++] = base + 3; idx[q++] = base + 2;
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  return g;
}

/** A far airliner in a few boxes: nose to -Z, 38 m long, 34 m across. */
function linerGeometry() {
  const parts = [];
  const add = (g, x, y, z, ry = 0, rx = 0) => {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, 0)).setPosition(x, y, z);
    const n = g.toNonIndexed().applyMatrix4(m);
    parts.push(n);
    g.dispose();
  };
  add(new THREE.CylinderGeometry(1.9, 1.9, 38, 8), 0, 0, 0, 0, Math.PI / 2);
  add(new THREE.BoxGeometry(17, 0.35, 4.2), 8.6, -0.6, 2.6, -0.45);
  add(new THREE.BoxGeometry(17, 0.35, 4.2), -8.6, -0.6, 2.6, 0.45);
  add(new THREE.BoxGeometry(6.5, 0.25, 2.4), 3.4, 0.6, 17, -0.45);
  add(new THREE.BoxGeometry(6.5, 0.25, 2.4), -3.4, 0.6, 17, 0.45);
  add(new THREE.BoxGeometry(0.35, 6, 3.6), 0, 3.6, 16.6);
  add(new THREE.CylinderGeometry(1.1, 1.1, 4.4, 8), 6, -1.9, -0.6, 0, Math.PI / 2);
  add(new THREE.CylinderGeometry(1.1, 1.1, 4.4, 8), -6, -1.9, -0.6, 0, Math.PI / 2);
  let count = 0;
  for (const p of parts) count += p.attributes.position.count;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  let o = 0;
  for (const p of parts) {
    pos.set(p.attributes.position.array, o);
    nor.set(p.attributes.normal.array, o);
    o += p.attributes.position.count * 3;
    p.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.computeBoundingSphere();
  return g;
}

function makeTrail(group) {
  const data = new Float32Array(POINTS * 3 * 4);
  const tex = new THREE.DataTexture(data, POINTS, 3, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  const mat = S.mat.clone();
  mat.uniforms.uPts.value = tex;
  // The day's uniforms are one object each for every trail.
  mat.uniforms.uWind = S.mat.uniforms.uWind;
  mat.uniforms.uClock = S.mat.uniforms.uClock;
  mat.uniforms.uColor = S.mat.uniforms.uColor;
  mat.uniforms.uFog = S.mat.uniforms.uFog;
  const mesh = new THREE.Mesh(S.geo, mat);
  mesh.name = 'contrail';
  mesh.frustumCulled = false;
  mesh.renderOrder = 5.1;
  mesh.visible = false;
  mesh.userData.keepTransparent = true;
  group.add(mesh);
  return { mesh, mat, tex, data, head: -1, count: 0, src: null, last: new THREE.Vector3(), lastTan: new THREE.Vector3(), along: 0, lastStr: 0, lastT: -1e9, live: false, life: 10, speed: 230 };
}

/** A new place on a trail: one texel in each of the three rows. */
function push(tr, pos, right, tan, strength, when) {
  tr.head = (tr.head + 1) % POINTS;
  if (tr.count < POINTS) tr.count++;
  const d = tr.data;
  const a = tr.head * 4;
  const b = (POINTS + tr.head) * 4;
  const c = (2 * POINTS + tr.head) * 4;
  d[a] = pos.x; d[a + 1] = pos.y; d[a + 2] = pos.z; d[a + 3] = when;
  d[b] = right.x; d[b + 1] = right.y; d[b + 2] = right.z; d[b + 3] = strength;
  d[c] = tan.x; d[c + 1] = tan.y; d[c + 2] = tan.z; d[c + 3] = tr.along;
  tr.tex.needsUpdate = true;
  tr.last.copy(pos);
  tr.lastTan.copy(tan);
  tr.lastStr = strength;
  tr.lastT = when;
  const u = tr.mat.uniforms;
  u.uHead.value = tr.head;
  u.uCount.value = tr.count;
}

/** Give a trail to a source: { pos, tan, right, str, eng[4], lines, vortex, speed }. */
function attach(tr, src) {
  src.fed.copy(src.pos);
  tr.src = src;
  tr.live = true;
  tr.count = 0;
  tr.head = -1;
  tr.along = 0;
  tr.lastStr = 0;
  tr.life = S.air.life * (src.lifeK || 1);
  tr.speed = src.speed || 230;
  const u = tr.mat.uniforms;
  u.uCount.value = 0;
  u.uEng.value.set(src.eng[0], src.eng[1], src.eng[2], src.eng[3]);
  u.uAir.value.set(src.lines, src.vortex, tr.life, S.air.spread);
  tr.mesh.visible = true;
  src.trail = tr;
}

/** The aircraft has gone (or come down out of the cold): the trail is left to age where it is. */
function letGo(tr) {
  if (!tr.live) return;
  const s = tr.src;
  // (At the place it was last drawn from: an aircraft that has just been put somewhere else draws no line there.)
  if (s && tr.count > 0) {
    tr.along += tr.last.distanceTo(s.fed);
    push(tr, s.fed, s.right, s.tan, 0, S.t);
  }
  const u = tr.mat.uniforms;
  u.uNow.value.set(tr.last.x, tr.last.y, tr.last.z, tr.lastT);
  u.uNowRight.value.w = 0;
  tr.live = false;
  if (s) s.trail = null;
  tr.src = null;
}

/** Did it get here by flying? No: a restart, the owner's teleport, a story that placed it, a friend's respawn. */
function jumped(s, dt) {
  return s.fed.distanceTo(s.pos) > Math.max(150, 4 * s.speed * dt);
}

/** One trail's frame: its newest end, and a new place when it has flown far enough or turned. */
function feed(tr, dt) {
  const s = tr.src;
  if (tr.count && jumped(s, dt)) {
    letGo(tr);
    return;
  }
  s.fed.copy(s.pos);
  const gapM = spacing(s.speed || tr.speed, tr.life, POINTS);
  const d = tr.count ? tr.last.distanceTo(s.pos) : 1e9;
  if (d >= gapM || Math.abs(s.str - tr.lastStr) > 0.25 || (d > TURN_M && s.tan.dot(tr.lastTan) < TURN_COS)) {
    tr.along += tr.count ? d : 0;
    push(tr, s.pos, s.right, s.tan, s.str, S.t);
  }
  const u = tr.mat.uniforms;
  u.uNow.value.set(s.pos.x, s.pos.y, s.pos.z, S.t);
  u.uNowRight.value.set(s.right.x, s.right.y, s.right.z, s.str);
  u.uNowTan.value.set(s.tan.x, s.tan.y, s.tan.z, tr.along + (tr.count ? tr.last.distanceTo(s.pos) : 0));
}

/** A trail nobody is using. `mine`: the aeroplane you fly always gets one, if it has to be the oldest one left in the sky, or another aircraft's. */
function freeTrail(mine = false) {
  for (const tr of S.trails) if (!tr.live && (tr.count === 0 || S.t - tr.lastT > tr.life + 1)) return tr;
  if (!mine) return null;
  let old = null;
  for (const tr of S.trails) if (!tr.live && (!old || tr.lastT < old.lastT)) old = tr;
  if (!old && S.others.length) {
    old = S.others[S.others.length - 1].trail;
    if (old) letGo(old);
  }
  return old;
}

const newSource = () => ({ pos: new THREE.Vector3(), fed: new THREE.Vector3(), tan: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0), str: 0, eng: [0, 0, 0, 0], lines: 1, vortex: 0, speed: 230, lifeK: 1, trail: null, body: null });

/** Things that fly with no engine to make one (the rest of those have none in their frame: a glider would not). */
const NO_EXHAUST = new Set(['sleigh', 'tpose']);

/** An aeroplane's engines: up to four lines, and where they leave it. A helicopter's or an engineless one's: none. */
function enginesOf(type, src) {
  let f = null;
  try {
    f = type && !NO_EXHAUST.has(type.id) ? frameFor(type) : null;
  } catch (e) {
    f = null;
  }
  let xs = f && Array.isArray(f.engines) ? f.engines.filter((e) => Number.isFinite(e.x)).map((e) => ({ x: e.x, z: (e.z || 0) + (e.len || 0) * 0.5 })) : [];
  xs.sort((a, b) => a.x - b.x);
  // Eight engines in four pods (and the like): the pairs nearest each other count as one.
  while (xs.length > LINES) {
    let at = 0;
    let least = Infinity;
    for (let i = 0; i < xs.length - 1; i++) if (xs[i + 1].x - xs[i].x < least) { least = xs[i + 1].x - xs[i].x; at = i; }
    xs.splice(at, 2, { x: (xs[at].x + xs[at + 1].x) / 2, z: Math.max(xs[at].z, xs[at + 1].z) });
  }
  src.lines = xs.length;
  for (let i = 0; i < LINES; i++) src.eng[i] = xs[i] ? xs[i].x : 0;
  let side = 0;
  let n = 0;
  let back = 0;
  for (const e of xs) {
    back = Math.max(back, e.z);
    if (Math.abs(e.x) >= 0.5) { side += Math.abs(e.x); n++; }
  }
  const span = type && type.aero && type.aero.wingSpan;
  // A wing's vortex sits pi/4 of the half-span out (0.39 of the span): that is where its side's trails are wound to.
  src.vortex = n ? (Number.isFinite(span) && span > 2 && span < 100 ? 0.39 * span : side / n) : 0;
  src.back = back;
}

function oatAt(sim, alt) {
  const L = sim.__wxLive;
  if (L && typeof L.oatAt === 'function') {
    const v = L.oatAt(alt);
    if (Number.isFinite(v)) return v;
  }
  return isaC(alt);
}

function build(sim, group) {
  S.sim = sim;
  S.t = 0;
  S.trails = [];
  S.liners = [];
  S.air = null;
  S.own = newSource();
  S.ownType = null;
  S.ownStr = 0;
  S.scanT = 0;
  S.quality = qualityOf(sim);
  S.geo = ribbon();
  S.mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uPts: { value: null },
      uHead: { value: 0 },
      uCount: { value: 0 },
      uNow: { value: new THREE.Vector4() },
      uNowRight: { value: new THREE.Vector4(1, 0, 0, 0) },
      uNowTan: { value: new THREE.Vector4(0, 0, -1, 0) },
      uEng: { value: new THREE.Vector4() },
      uAir: { value: new THREE.Vector4(1, 0, 10, 0.05) },
      uWind: { value: S.wind },
      uClock: { value: new THREE.Vector3(0, 0.13, 0.0017) },
      uColor: { value: S.color },
      uFog: { value: new THREE.Vector4(0.7, 0.8, 0.95, 0.00002) },
    },
  });
  const n = TRAILS[S.quality] || TRAILS.low;
  for (let i = 0; i < n; i++) S.trails.push(makeTrail(group));
  S.linerMat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: LINER_VERT,
    fragmentShader: LINER_FRAG,
    uniforms: { uSun: { value: new THREE.Vector3(0, 1, 0) }, uColor: { value: new THREE.Color(1, 1, 1) }, uFog: S.mat.uniforms.uFog },
  });
  S.linerGeo = linerGeometry();
  // The airliner's program is compiled with the world too (its meshes are made when the flight's traffic is known).
  const warm = new THREE.Mesh(S.linerGeo, S.linerMat);
  warm.name = 'contrail-liner-warm';
  warm.visible = false;
  group.add(warm);
  S.group = group;
}

/** The day's upper air and its high traffic, worked out once the flight's weather is set. */
function startDay(sim) {
  const w = sim.weather;
  const seed = (w && Number.isFinite(w.wxSeed) ? w.wxSeed : 1) >>> 0;
  S.air = upperAir((w && w.cond) || {}, seed);
  if (S.force) Object.assign(S.air, S.force, { persistent: S.force.life > 30 });
  // The wind up there: the chosen wind's own way, a good deal stronger.
  if (w && typeof w.windVector === 'function') {
    w.windVector(S.wind, 3000);
    S.wind.multiplyScalar(1.6);
    if (S.wind.length() > 45) S.wind.setLength(45);
  } else S.wind.set(0, 0, 0);
  const ac = sim.aircraft;
  const cx = ac && ac.pos ? ac.pos.x : 0;
  const cz = ac && ac.pos ? ac.pos.z : 0;
  S.seed = seed;
  const list = crossings(seed, LINERS[S.quality] || 1, { centreX: cx, centreZ: cz });
  // Airliners cruise where it is cold enough: on a warm day that is higher (the day's own level, to 12 km).
  let level = 8000;
  while (level < 12000 && forms(level, oatAt(sim, level)) < 0.98) level += 100;
  S.level = level;
  list.forEach((c, i) => {
    const mesh = new THREE.Mesh(S.linerGeo, S.linerMat);
    mesh.name = 'contrail-liner';
    mesh.frustumCulled = false;
    S.group.add(mesh);
    const src = newSource();
    const who = castLiner(seed, i);
    enginesOf(who.type, src);
    const span = who.type.aero.wingSpan;
    const L = { c, i, mesh, src, who, size: span / 34, vel: new THREE.Vector3(), t: c.t0, lap: 0, span: 0, body: null, slot: null, down: false, gone: false, roll: 0 };
    route(L, c);
    L.t = c.t0;
    S.liners.push(L);
  });
  for (const L of S.liners) placeLiner(sim, L, true);
}

/** Put a liner at the start of a crossing. */
function route(L, c) {
  const { src } = L;
  c.alt = Math.min(12600, Math.max(c.alt, S.level + 300 + (c.alt - 9600) / 3));
  L.c = c;
  L.t = 0;
  L.span = (2 * c.reach) / c.speed;
  L.down = L.gone = false;
  L.roll = 0;
  L.vel.set(c.dx * c.speed, 0, c.dz * c.speed);
  L.mesh.rotation.y = Math.atan2(-c.dx, -c.dz);
  src.tan.set(c.dx, 0, c.dz);
  src.right.crossVectors(src.tan, UP).normalize();
  src.speed = c.speed;
  src.lifeK = 0.8 + 0.4 * ((c.alt - 9600) / 1800);
}

/** Its crossing is over: another day's worth of sky later, the next one, across wherever you have flown to. */
function nextCrossing(sim, L) {
  if (L.src.trail) letGo(L.src.trail);
  linerGone(L);
  const p = sim.aircraft.pos;
  L.lap++;
  route(L, crossings((S.seed + L.lap * 7919) >>> 0, L.i + 1, { centreX: p.x, centreZ: p.z })[L.i]);
}

/** Hit: it falls, turning over, into the sea or the ground. */
function fall(sim, L, dt) {
  if (L.src.trail) letGo(L.src.trail);
  L.src.str = 0;
  L.vel.y = Math.max(-140, L.vel.y - 9.8 * dt);
  L.vel.x *= 1 - 0.12 * dt;
  L.vel.z *= 1 - 0.12 * dt;
  L.roll += 0.5 * dt;
  const p = L.src.pos.addScaledVector(L.vel, dt);
  L.mesh.position.copy(p);
  if (p.y < Math.max(0, heightAt(p.x, p.z))) L.gone = true;
}

/** Where a crossing is now; `lay` also lays the trail it has already drawn on its way in. */
function placeLiner(sim, L, lay = false) {
  const { c, src } = L;
  const d = L.t * c.speed;
  src.pos.set(c.x + c.dx * d, c.alt, c.z + c.dz * d);
  src.str = forms(c.alt, oatAt(sim, c.alt));
  L.mesh.position.copy(src.pos);
  if (!src.trail && src.str > 0.02) {
    const tr = freeTrail();
    if (!tr) return;
    attach(tr, src);
    if (lay) {
      const gap = spacing(c.speed, tr.life, POINTS);
      const back = Math.min(d, tr.life * c.speed);
      const n = Math.min(POINTS - 2, Math.floor(back / gap));
      for (let i = n; i >= 1; i--) {
        _p.set(src.pos.x - c.dx * gap * i, c.alt, src.pos.z - c.dz * gap * i);
        tr.along = (n - i) * gap;
        push(tr, _p, src.right, src.tan, src.str, S.t - (gap * i) / c.speed);
      }
      tr.along = n * gap;
    }
  }
}

function tick(sim, dt) {
  if (!S.geo || !S.trails.length) return;
  const ac = sim.aircraft;
  if (!CONTRAILS.on || !ac || sim.state === 'menu') {
    for (const tr of S.trails) tr.mesh.visible = false;
    for (const L of S.liners) {
      L.mesh.visible = false;
      if (L.slot && L.slot.model) L.slot.model.visible = false;
    }
    S.state.trails = 0;
    return;
  }
  if (!S.air) startDay(sim);
  S.t += dt;
  const cam = sim.camera;

  // The light on them, the haze between, the size of a pixel.
  const w = sim.weather;
  if (w && typeof w.sunDirection === 'function') w.sunDirection(_sun);
  else _sun.set(0, 1, 0);
  const el = Math.asin(Math.max(-1, Math.min(1, _sun.y))) * 57.29578;
  const day = daylightOf(el);
  const low = 1 - Math.min(1, Math.max(0, (el - 1) / 14));
  // High cloud still has the sun a while after the ground has lost it; white by day, warm near sunset, dim by night.
  const lit = Math.min(1, Math.max(0, (el + 5) / 6));
  S.color.setRGB(0.1 + 0.9 * lit, 0.11 + lit * (0.89 - 0.2 * low * day), 0.14 + lit * (0.86 - 0.42 * low * day));
  const fogU = S.mat.uniforms.uFog.value;
  const vf = sim.sky && sim.sky.viewFog;
  if (vf) fogU.set(vf.color.r, vf.color.g, vf.color.b, vf.density);
  const clock = S.mat.uniforms.uClock.value;
  const h = sim.renderer && sim.renderer.domElement ? sim.renderer.domElement.height || 720 : 720;
  clock.x = S.t;
  clock.z = (2 * Math.tan(((cam.fov || 60) * Math.PI) / 360)) / h;
  S.linerMat.uniforms.uSun.value.copy(_sun);
  S.linerMat.uniforms.uColor.value.setRGB(0.12 + 0.8 * lit, 0.13 + 0.78 * lit, 0.16 + 0.76 * lit);

  // The aeroplane you fly.
  const own = S.own;
  if (sim.aircraftType !== S.ownType) {
    S.ownType = sim.aircraftType;
    enginesOf(sim.aircraftType, own);
  }
  own.right.set(1, 0, 0).applyQuaternion(ac.quat);
  _v.copy(ac.vel || _v.set(0, 0, -1));
  const speed = _v.length();
  if (speed > 5) own.tan.copy(_v).multiplyScalar(1 / speed);
  else own.tan.set(0, 0, -1).applyQuaternion(ac.quat);
  own.pos.set(0, 0, own.back || 0).applyQuaternion(ac.quat).add(ac.pos);
  own.speed = Math.max(60, speed);
  const want = !own.lines || ac.crashed || ac.onGround || ac.engineOn === false || speed < 45 ? 0 : forms(ac.pos.y, oatAt(sim, ac.pos.y));
  S.ownStr += (want - S.ownStr) * Math.min(1, dt * 3);
  if (S.ownStr < 0.004) S.ownStr = 0;
  own.str = S.ownStr;
  if (own.trail) {
    if (own.str <= 0) letGo(own.trail);
    else if (jumped(own, dt)) {
      letGo(own.trail);
      S.ownStr = own.str = 0;
    }
  } else if (own.str > 0.02) {
    const tr = freeTrail(true);
    if (tr) attach(tr, own);
  }
  clock.y = GAP_M / own.speed;

  // The high traffic of the day.
  for (const L of S.liners) {
    L.t += dt;
    if (L.t > L.span || L.gone) nextCrossing(sim, L);
    if (L.down) fall(sim, L, dt);
    else placeLiner(sim, L);
    const dist = L.mesh.position.distanceTo(cam.position);
    // Near enough to see what it is: the real thing. Until then the boxes, never smaller than about three pixels across.
    const real = linerNear(sim, S.group, L, dist, dt, S.quality, L.i);
    L.mesh.scale.setScalar(Math.max(L.size, (dist * clock.z * 1.6) / 19));
    L.mesh.visible = !real;
  }

  // Anybody else up in the cold (twice a second is often enough to notice them).
  S.scanT -= dt;
  if (S.scanT <= 0) {
    S.scanT = 0.5;
    const list = bodies();
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (b.__trail || b.rotor || b.small || b.onGround || !b.vel || !(b.pos.y > 6000)) continue;
      if (forms(b.pos.y, oatAt(sim, b.pos.y)) < 0.05 || b.vel.lengthSq() < 3600) continue;
      const tr = freeTrail();
      if (!tr) break;
      const src = newSource();
      const x = Math.max(1.5, (b.radius || 8) * 0.3);
      src.eng[0] = -x; src.eng[1] = x;
      src.lines = 2;
      src.vortex = Math.max(x, (b.radius || 8) * 0.78);
      src.body = b;
      b.__trail = src;
      S.others.push(src);
      attach(tr, src);
    }
  }
  for (let i = S.others.length - 1; i >= 0; i--) {
    const src = S.others[i];
    const b = src.body;
    const sp = b.vel ? b.vel.length() : 0;
    src.str = b.gone || b.onGround || sp < 60 ? 0 : forms(b.pos.y, oatAt(sim, b.pos.y));
    if (src.str <= 0 || !src.trail) {
      if (src.trail) letGo(src.trail);
      b.__trail = null;
      S.others.splice(i, 1);
      continue;
    }
    src.pos.copy(b.pos);
    src.tan.copy(b.vel).multiplyScalar(1 / sp);
    src.right.crossVectors(src.tan, UP);
    if (src.right.lengthSq() < 1e-6) src.right.set(1, 0, 0);
    else src.right.normalize();
    src.speed = sp;
  }

  // Every cloud is below them: drawn before the clouds (world/clouds.js 3 to 5) from among or under them, after from above.
  const order = cam.position.y < CLOUDS_UNDER_M ? 2.9 : 5.1;
  let shown = 0;
  let forming = 0;
  let points = 0;
  for (const tr of S.trails) {
    if (tr.live) feed(tr, dt);
    if (tr.live) forming++;
    else if (tr.count && S.t - tr.lastT > tr.life + 1) {
      tr.count = 0;
      tr.mat.uniforms.uCount.value = 0;
    }
    const on = tr.live || tr.count > 0;
    tr.mesh.visible = on;
    tr.mesh.renderOrder = order;
    if (on) shown++;
    points += tr.count;
  }
  const st = S.state;
  st.trails = shown;
  st.forming = forming;
  st.own = own.str;
  st.liners = S.liners.length;
  st.points = points;
}

S.others = [];

/** A new flight: a new day's air and traffic, and yesterday's trails gone. */
function newFlight() {
  for (const src of S.others) if (src.body) src.body.__trail = null;
  S.others = [];
  for (const tr of S.trails) {
    tr.live = false;
    tr.src = null;
    tr.count = 0;
    tr.head = -1;
    tr.mat.uniforms.uCount.value = 0;
    tr.mesh.visible = false;
  }
  for (const L of S.liners) {
    linerGone(L);
    if (L.mesh.parent) L.mesh.parent.remove(L.mesh);
  }
  clearLinerModels();
  S.liners = [];
  S.air = null;
  S.force = null;
  S.t = 0;
  S.ownStr = 0;
  if (S.own) S.own.trail = null;
}

registerExtension({
  id: 'contrails',
  buildWorld(sim, group) {
    S.trails = [];
    S.liners = [];
    newFlight();
    build(sim, group);
  },
  startMode: newFlight,
  stop: newFlight,
  update: tick,
});

/** For the tests and the console. */
export function contrailState() {
  const own = S.own && S.own.trail;
  return {
    ...S.state,
    air: S.air ? { ...S.air } : null,
    level: S.level || 0,
    t: S.t,
    quality: S.quality,
    ownTrail: own ? { count: own.count, life: own.life, lines: S.own.lines, eng: S.own.eng.slice(), vortex: S.own.vortex, along: own.along } : null,
    liners: S.liners.map((L) => ({ x: L.src.pos.x, y: L.src.pos.y, z: L.src.pos.z, str: L.src.str, points: L.src.trail ? L.src.trail.count : 0, type: L.who.type.id, paint: L.who.key, name: L.who.name, model: !!(L.slot && L.slot.model && L.slot.model.visible), boxes: L.mesh.visible, body: !!L.body, down: L.down, dx: L.c.dx, dz: L.c.dz })),
  };
}
/** Set the day's upper air by hand (the tests and the pictures): { life, spread }. Trails already drawn take it too. */
export function contrailDay(air) {
  S.force = { life: air.life, spread: air.spread };
  if (!S.air) return;
  Object.assign(S.air, S.force, { persistent: air.life > 30 });
  for (const tr of S.trails) {
    tr.life = S.air.life;
    tr.mat.uniforms.uAir.value.z = tr.life;
    tr.mat.uniforms.uAir.value.w = S.air.spread;
  }
}
export function contrailMaterials() {
  return [S.trails[0] && S.trails[0].mat, S.linerMat].filter(Boolean);
}
export function contrailLiners() {
  return S.liners;
}
export function contrailTrails() {
  return S.trails;
}
if (typeof window !== 'undefined') window.__contrails = contrailState;
