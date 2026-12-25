/**
 * Geese at dawn and dusk, run and drawn: every bird of every skein in sight is one card in one
 * draw call, wearing a real photograph of a Canada goose at the right moment of its wingbeat
 * (assets/models/real/geese/geese.webp: eight moments, cut from one public-domain picture).
 * Fetched by ../geese.js; the picture itself only when the sun is near the horizon.
 *
 * They cannot be hit and they decide nothing: a bird strike is features/bird-strike.js's alone.
 */
import * as THREE from '../../vendor/three.module.js';
import { groundHeightAt, AIRPORT, otherRunwayList } from '../../world/terrain.js';
import { warmShadersAsync } from '../../render/shader-warm.js';
import { GEESE, season, strength, coastRoute, routeAt, skeinCount, skeinAlong, newSkein, makeSkein, advance, birdAt, giveWay } from './plan.js';

export const GEESE_FILE = 'assets/models/real/geese/geese.webp';
/** Cards in the one draw call: three skeins' worth. */
export const CARDS = 120;
/** A card's side, metres: the picture's cell holds a 0.95 m goose in 112 of its 128 pixels. */
const CARD = (0.95 * 128) / 112;

const VERT = /* glsl */ `
attribute vec4 aP; // x, y, z (from the mesh's own place), beat (0..1)
attribute vec4 aD; // the way it flies (x, z), shown (0..1), size
uniform float uPx;
varying vec2 vUvA;
varying vec2 vUvB;
varying float vMix;
varying float vA;
#include <common>
#include <fog_pars_vertex>
void main() {
  // (modelViewMatrix: the mesh stands near the eye, and on the World Map the draw's floating origin moves the scene)
  vec4 mvPosition = modelViewMatrix * vec4(aP.xyz, 1.0);
  // the card lies along the way the bird flies as the eye sees it, its back towards the sky
  vec2 f = (viewMatrix * vec4(aD.x, 0.0, aD.y, 0.0)).xy;
  float fl = length(f);
  f = fl > 0.05 ? f / fl : vec2(1.0, 0.0);
  vec2 skyUp = (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xy;
  vec2 u = vec2(-f.y, f.x);
  if (dot(u, skyUp) < 0.0) u = -u;
  float size = aD.w;
  // never under five pixels: a bird a pixel long comes and goes as it flies; fainter instead
  float px = size * uPx / max(1.0, -mvPosition.z);
  float shown = max(px, 5.0);
  vA = aD.z * clamp((px * px) / (shown * shown) * 3.0, 0.5, 1.0);
  size *= shown / px;
  mvPosition.xy += (f * position.x + u * position.y) * size;
  gl_Position = projectionMatrix * mvPosition;
  float fr = aP.w * 8.0;
  float a = floor(fr);
  float b = mod(a + 1.0, 8.0);
  vMix = fr - a;
  vec2 cell = vec2(0.25, 0.5);
  vUvA = (vec2(mod(a, 4.0), 1.0 - floor(a / 4.0)) + uv) * cell;
  vUvB = (vec2(mod(b, 4.0), 1.0 - floor(b / 4.0)) + uv) * cell;
  #include <fog_vertex>
}
`;
const FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform vec3 uLight;
varying vec2 vUvA;
varying vec2 vUvB;
varying float vMix;
varying float vA;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec4 a = texture2D(uMap, vUvA);
  vec4 b = texture2D(uMap, vUvB);
  // one moment of the beat into the next, by how much of each there is
  float al = mix(a.a, b.a, vMix);
  if (al * vA < 0.02) discard;
  vec3 col = (a.rgb * a.a * (1.0 - vMix) + b.rgb * b.a * vMix) / max(al, 0.001);
  gl_FragColor = vec4(col * uLight, al * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

const S = {
  sim: null,
  seed: 1,
  t: 0,
  dir: -1,
  route: null,
  routeAt: { x: 0, z: 0 },
  skeins: [],
  mesh: null,
  asked: false,
  ready: false,
  warmed: false,
  strength: 0,
  drawn: 0,
  inSight: 0,
  nearest: Infinity,
  fade: 0, // 0..1 since the line was plotted (and the picture came): they come by degrees
  month: null,
  stats: { routes: 0, gaveWay: 0 },
};
export const _S = S;
const _a = {};
const _r = {};
const _b = {};
const _c = { x: 0, y: 0, z: 0, vx: 0, vz: 0 };
const _ac = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };

function runways() {
  const out = [];
  const A = AIRPORT || {};
  for (const r of [A.runway, A.runway2, ...(A.runways || [])]) if (r && !out.includes(r)) out.push(r);
  // The other fields' strips are stored along x (terrain.js otherRunwayAt).
  for (const r of otherRunwayList() || []) out.push({ cx: r.cx, cz: r.cz, length: r.length, headingDeg: 90 });
  return out;
}

/** The line for where the player is: the side of the land the seed picks, unless the other is much the straighter. */
function plot(x, z) {
  const env = { heightAt: groundHeightAt, runways: runways() };
  const at = { x, z };
  const first = S.seed % 2 ? 1 : -1;
  let r = coastRoute(env, at, first);
  if (!r.clear || r.push > 2000) {
    const o = coastRoute(env, at, -first);
    if (o.clear && (!r.clear || o.push < r.push - 1000)) r = o;
  }
  S.route = r;
  S.fade = 0;
  S.routeAt.x = x;
  S.routeAt.z = z;
  S.stats.routes++;
  const K = skeinCount(r);
  while (S.skeins.length < K) S.skeins.push(newSkein());
  for (const sk of S.skeins) sk.key = '';
}

function build(sim) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const P = new THREE.InstancedBufferAttribute(new Float32Array(CARDS * 4), 4);
  const D = new THREE.InstancedBufferAttribute(new Float32Array(CARDS * 4), 4);
  P.setUsage(THREE.DynamicDrawUsage);
  D.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aP', P);
  g.setAttribute('aD', D);
  g.instanceCount = 0;
  const m = new THREE.ShaderMaterial({
    name: 'geese',
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uMap: { value: null }, uLight: { value: new THREE.Color(1, 1, 1) }, uPx: { value: 800 } }]),
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    fog: true,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'geese';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.visible = false;
  mesh.userData.P = P;
  mesh.userData.D = D;
  return mesh;
}

function ask(sim) {
  if (S.asked) return;
  S.asked = true;
  new THREE.TextureLoader().load(
    GEESE_FILE,
    (tex) => {
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
      if (!S.sim) {
        tex.dispose();
        S.asked = false;
        return;
      }
      S.mesh = build(sim);
      S.mesh.material.uniforms.uMap.value = tex;
      sim.scene.add(S.mesh);
      S.ready = true;
      // its program is made now, in the background, before a bird is in sight
      S.mesh.geometry.instanceCount = 1;
      warmShadersAsync(sim.renderer, S.mesh, sim.camera, sim.scene, { show: [S.mesh] }).then(() => {
        S.warmed = true;
      });
      S.mesh.geometry.instanceCount = 0;
    },
    undefined,
    () => {
      console.warn('The geese could not be loaded.');
    },
  );
}

export function begin(sim) {
  S.sim = sim;
  S.seed = Number.isFinite(window.__gooseSeed) ? window.__gooseSeed : (Math.random() * 0x7fffffff) | 0;
  S.t = 0;
  S.route = null;
  S.inSight = 0;
  const month = Number.isFinite(S.month) ? S.month : new Date().getMonth();
  S.dir = season(month);
  if (S.mesh && S.mesh.parent !== sim.scene) sim.scene.add(S.mesh);
  if (S.mesh) S.mesh.visible = false;
}

export function end() {
  if (S.mesh) S.mesh.visible = false;
  S.drawn = 0;
}

export function rebuilt() {
  S.route = null;
}

/** For the tests: the month they fly by (0..11), or null for today's. */
export function setMonth(m) {
  S.month = m;
  S.dir = season(Number.isFinite(m) ? m : new Date().getMonth());
}

export function update(sim, dt) {
  const w = sim.weather;
  const cam = sim.camera && sim.camera.position;
  if (!w || !cam) return;
  const info = w.timeInfo;
  const k = info ? strength(info.sunElev) : 0;
  S.strength = k;
  if (k <= 0) {
    if (S.mesh && S.mesh.visible) S.mesh.visible = false;
    S.drawn = 0;
    return;
  }
  dt = Math.min(dt, 0.1);
  S.t += dt;
  const t = S.t;
  ask(sim);
  const driving = sim.mode === 'drive';
  const me = driving ? sim.vehicle : sim.aircraft;
  const at = me && me.pos ? me.pos : cam;
  // (a new line only while none of them is in sight: the skeins of the old one would be gone at a stroke)
  if (!S.route || (S.inSight === 0 && (Math.abs(at.z - S.routeAt.z) > GEESE.span - 5000 || Math.abs(at.x - S.routeAt.x) > 9000))) plot(at.x, at.z);
  const route = S.route;
  const K = skeinCount(route);
  const ac = driving || !sim.aircraft ? null : sim.aircraft;
  if (ac) {
    _ac.x = ac.pos.x;
    _ac.y = ac.pos.y;
    _ac.z = ac.pos.z;
    _ac.vx = ac.vel.x;
    _ac.vy = ac.vel.y;
    _ac.vz = ac.vel.z;
  }
  const mesh = S.mesh;
  const P = mesh && mesh.userData.P.array;
  const D = mesh && mesh.userData.D.array;
  let n = 0;
  let inSight = 0;
  let nearest = Infinity;
  if (mesh) S.fade = Math.min(1, S.fade + dt / 6);
  const px = Math.round(cam.x / 256) * 256;
  const pz = Math.round(cam.z / 256) * 256;
  if (mesh) mesh.position.set(px, 0, pz);
  for (let i = 0; i < K; i++) {
    skeinAlong(route, S.seed, i, t, _a);
    const sk = S.skeins[i];
    const key = `${i}:${_a.lap}`;
    if (sk.key !== key) makeSkein(sk, S.seed, i, _a.lap, t);
    // south: in at the north end; north: in at the south end
    const s = S.dir < 0 ? _a.s : route.length - _a.s;
    routeAt(route, s, _r);
    const fx = _r.fx * -S.dir;
    const fz = _r.fz * -S.dir;
    // (routeAt's way is south; -dir turns it for the season) and their right hand
    const rx = -fz;
    const rz = fx;
    const cx = _r.x + rx * sk.lateral;
    const cz = _r.z + rz * sk.lateral;
    const d = Math.hypot(cx - cam.x, cz - cam.z);
    if (d > GEESE.see + 300) {
      // out of sight: no need to work each bird out; let them settle back on their line
      sk.off.x *= 0.98;
      sk.off.y *= 0.98;
      sk.off.z *= 0.98;
      continue;
    }
    advance(sk, t);
    const ground = Math.max(0, groundHeightAt(cx, cz));
    _c.x = cx;
    _c.y = Math.max(sk.alt, ground + 120);
    _c.z = cz;
    _c.vx = fx * GEESE.speed;
    _c.vz = fz * GEESE.speed;
    const before = sk.calm;
    giveWay(sk, _c, ac ? _ac : null, dt, ground + GEESE.floor);
    if (sk.calm > before && before <= 0) S.stats.gaveWay++;
    const show = k * S.fade * _a.edge * (1 - Math.min(1, Math.max(0, (d - GEESE.see * 0.8) / (GEESE.see * 0.2))));
    if (show <= 0.01 || !P) continue;
    inSight++;
    if (d < nearest) nearest = d;
    const ox = cx + sk.off.x;
    const oy = _c.y + sk.off.y;
    const oz = cz + sk.off.z;
    for (let b = 0; b < sk.n && n < CARDS; b++) {
      birdAt(sk, b, t, _b);
      const j = n * 4;
      P[j] = ox - px - fx * _b.back + rx * _b.side;
      P[j + 1] = oy + _b.up;
      P[j + 2] = oz - pz - fz * _b.back + rz * _b.side;
      P[j + 3] = _b.beat;
      D[j] = fx;
      D[j + 1] = fz;
      D[j + 2] = show;
      D[j + 3] = CARD;
      n++;
    }
  }
  S.drawn = n;
  S.inSight = inSight;
  S.nearest = nearest;
  if (!mesh) return;
  mesh.geometry.instanceCount = n;
  mesh.visible = n > 0;
  if (n > 0) {
    mesh.userData.P.needsUpdate = true;
    mesh.userData.D.needsUpdate = true;
    // their own colours in the light there is: at this hour, little, and they stand dark on the sky
    const day = info && Number.isFinite(info.daylight) ? info.daylight : 1;
    // (the sun low behind the sky they are seen against: mostly shapes)
    const low = Math.min(1, Math.max(0, info.sunElev / 12));
    const l = (0.16 + 0.84 * day) * (0.38 + 0.62 * low * low * (3 - 2 * low));
    mesh.material.uniforms.uLight.value.setRGB(l, l * 0.97, l * 0.93);
    const el = sim.renderer && sim.renderer.domElement;
    if (sim.camera.isPerspectiveCamera) mesh.material.uniforms.uPx.value = (el ? el.height : 800) / (2 * Math.tan((sim.camera.fov * Math.PI) / 360));
  }
}

/** Where skein `i` is now: { x, y, z, fx, fz, n, shape } (for the tests and the pictures). */
export function skeinNow(i, out = {}) {
  if (!S.route) return null;
  skeinAlong(S.route, S.seed, i, S.t, _a);
  const s = S.dir < 0 ? _a.s : S.route.length - _a.s;
  routeAt(S.route, s, _r);
  const sk = S.skeins[i];
  const fx = _r.fx * -S.dir;
  const fz = _r.fz * -S.dir;
  out.x = _r.x - fz * sk.lateral + sk.off.x;
  out.z = _r.z + fx * sk.lateral + sk.off.z;
  out.y = Math.max(sk.alt, Math.max(0, groundHeightAt(out.x, out.z)) + 120) + sk.off.y;
  out.fx = fx;
  out.fz = fz;
  out.n = sk.n;
  out.shape = sk.shape;
  out.edge = _a.edge;
  out.key = sk.key;
  return out;
}

export function gooseState() {
  return { seed: S.seed, t: S.t, dir: S.dir, strength: S.strength, ready: S.ready, warmed: S.warmed, drawn: S.drawn, inSight: S.inSight, nearest: S.nearest, skeins: S.route ? skeinCount(S.route) : 0, route: S.route ? { length: S.route.length, side: S.route.side, clear: S.route.clear, push: S.route.push } : null, stats: S.stats };
}
