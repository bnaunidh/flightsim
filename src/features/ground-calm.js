/**
 * Calm ground: the tarmac streams under you instead of sparkling (the owner, 2026-12-17: "fix the trees and
 * ground flashing too").
 *
 * WHAT FLASHED. Measured layer by layer with tests/flicker-probe.js (the speed blur held off, each layer hidden
 * in turn): low over Kestrel's airfield it was not the woods and not the island. The island alone measures
 * 0.01% of the screen at a Skylark's speeds. It was the MADE GROUND: the apron and taxiways' concrete (a 20 m
 * tile of 5 m slabs, joints, stains), the runway's asphalt and its paint (a dash every 27 m), the roads. A
 * pattern that repeats every P metres, passed at v metres a second, turns a pixel light and dark v / P times a
 * second whatever the lens does: 70 m/s over 20 m tiles is 3.5 times a second, over 5 m slabs 14 times, and
 * WCAG 2.3.1 counts from three. Finer filtering does not help: the detail is real, resolved, and moving.
 *
 * THE FIX, IN THE SURFACE ITSELF. What a camera's shutter does to the ground going by, done where the texture
 * is read: each of these surfaces looks its texture up over the stretch of ground that passes the pixel in
 * SHUTTER seconds (the eye's own velocity, projected onto the surface, added to the pixel's footprint as
 * one ellipse and handed to the sampler as its gradients). One lookup, as before; the graphics card's own
 * mip-maps and anisotropic filter do the averaging. Standing still or taxiing it is the picture it was. At
 * speed the grain along the track runs together into the streaks you would see from a real aeroplane, while
 * across the track the lanes, the edge lines and the centreline stay where they are and stay sharp.
 * Nothing here averages frames (features/speed-blur.js does, lightly, and only very fast and low): this leaves the
 * aeroplane, the horizon and the HUD exactly as drawn, every frame a still picture of its own. Since then the airfield's and
 * the town's built faces (glazing, cladding, roofs, signs) read their textures this way too, Medium and up, and
 * features/motion-calm.js quietens the small things and the lights.
 *
 * Fetched after the menu (features/index.js): nothing in the first load. Every tier, Low too: it is
 * arithmetic on a lookup that was already there. tests/features/ground-alias.mjs holds the law and the
 * shader; tests/features/flicker.browser.js flies the scenes.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { asphaltTexture, runwayTexture } from '../render/textures.js';
import { qualityRank } from '../aircraft/model-quality.js';

/**
 * Seconds of ground a pixel's lookup covers at speed. A third of a second (three passes a second, WCAG's line) was
 * the first guess; swept with the speed blur at its own law (2026-12-18) every scene was as calm from 0.15 s as at
 * 0.5, so a fifth: 14 m of streak at 70 m/s, not 23.
 */
export const SHUTTER = 0.2;
/**
 * The eye's speed (m/s) where it begins and where it is whole: a taxi, a take-off roll and a Skylark's approach
 * (33 m/s, 64 knots) are left exactly as drawn, the runway's numbers and bars sharp to the flare.
 */
export const SPEED = [33, 45];
/** A camera that moved more than this many times what its speed explains has cut: start again. */
const CUT = 4;
/** The filter the made ground is read with at a glancing angle (the card's own most, if less). */
export const ANISO = 16;
/** ...and on Low. */
export const ANISO_LOW = 4;

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How many seconds of ground a lookup covers at `speed` m/s. */
export function shutterFor(speed) {
  return SHUTTER * smooth(SPEED[0], SPEED[1], speed);
}

/** Shared by every dressed material: the eye's velocity times the shutter (world metres). */
const STREAM = { value: new THREE.Vector3() };
/** The eye's own velocity (m/s, eased; nought off the flight): shared with features/motion-calm.js. */
export const EYE = { value: new THREE.Vector3() };

const S = {
  sim: null,
  on: true,
  vel: new THREE.Vector3(),
  lastCam: new THREE.Vector3(),
  lastT: 0,
  lastWall: 0,
  have: false,
  view: '',
  dressed: new WeakSet(),
  wraps: new WeakMap(),
  count: 0,
  lastSweep: 0,
  dirty: true,
  cuts: 0,
  aniso: 0,
  force: null,
};

/* ------------------------------------------------------------------ *
 * The shader
 * ------------------------------------------------------------------ */

/**
 * gcM: how many pixels (x, y) this point of the surface crosses in the shutter: the stream vector, least
 * squares onto the surface's own two screen directions. gcWiden: the pixel's footprint in a texture (its two
 * gradients) with that crossing added, as the principal axes of the summed ellipse — at rest the same
 * footprint the card would have worked out, turned to its own long axis. gcTex: a lookup with it.
 */
export const FRAG_COMMON = `
uniform vec3 uGcE;
vec2 gcM = vec2(0.0);
void gcInit() {
  vec3 gx = dFdx(vViewPosition);
  vec3 gy = dFdy(vViewPosition);
  vec3 ge = mat3(viewMatrix) * uGcE;
  float ga = dot(gx, gx);
  float gb = dot(gx, gy);
  float gc = dot(gy, gy);
  float gd = ga * gc - gb * gb;
  float g1 = dot(gx, ge);
  float g2 = dot(gy, ge);
  gcM = gd > 1e-7 * ga * gc ? vec2(gc * g1 - gb * g2, ga * g2 - gb * g1) / gd : vec2(0.0);
}
void gcWiden(inout vec2 dx, inout vec2 dy) {
  vec2 e = gcM.x * dx + gcM.y * dy;
  float a = dx.x * dx.x + dy.x * dy.x + e.x * e.x;
  float b = dx.x * dx.y + dy.x * dy.y + e.x * e.y;
  float c = dx.y * dx.y + dy.y * dy.y + e.y * e.y;
  float h = 0.5 * (a - c);
  float d = sqrt(h * h + b * b);
  float m = 0.5 * (a + c);
  vec2 v = h >= 0.0 ? vec2(h + d, b) : vec2(b, d - h);
  float n = dot(v, v);
  v = n > 0.0 ? v * inversesqrt(n) : vec2(1.0, 0.0);
  dx = v * sqrt(m + d);
  dy = vec2(-v.y, v.x) * sqrt(max(m - d, 0.0));
}
vec4 gcTex(sampler2D t, vec2 uv) {
  vec2 dx = dFdx(uv);
  vec2 dy = dFdy(uv);
  gcWiden(dx, dy);
  return textureGrad(t, uv, dx, dy);
}`;

/** three's own chunks that read the maps: written out, so their lookups can be changed. */
const CHUNKS = ['map_fragment', 'normal_fragment_maps', 'roughnessmap_fragment', 'emissivemap_fragment'];
/** The samplers whose plain lookups become stream lookups (the HD photographs' too: textures-hd.js). */
const LOOKUP = /texture2D\(\s*(map|normalMap|roughnessMap|emissiveMap|uHdA|uHdB|uSand|uRock|uSplat)\s*,/g;
/** textures-hd.js works its gradients out once and hands them to textureGrad: widened where they are made. */
const HD_GRAD = 'vec2 hdDy = dFdy(hdUv);';
const MARK = '/*gc*/';

/** Patch a fragment shader. Safe to run again over its own work (whatever was patched no longer matches). */
export function patchFragment(f, chunks = THREE.ShaderChunk) {
  let out = f;
  if (!out.includes('uniform vec3 uGcE;')) {
    out = out.replace('#include <common>', '#include <common>' + FRAG_COMMON);
    out = out.replace(/void\s+main\s*\(\s*\)\s*\{/, (m) => m + '\n  gcInit();');
  }
  for (const c of CHUNKS) {
    const inc = `#include <${c}>`;
    if (out.includes(inc) && chunks[c]) out = out.split(inc).join(chunks[c]);
  }
  out = out.replace(LOOKUP, 'gcTex($1,');
  if (out.includes(HD_GRAD) && !out.includes(HD_GRAD + MARK)) out = out.split(HD_GRAD).join(HD_GRAD + MARK + '\ngcWiden(hdDx, hdDy);');
  return out;
}

/*
 * PAINT. The lines on the ground (the runways' and taxiways' paint, the apron's lead-ins, the roads' edge and centre
 * lines) are drawn as thin strips of their own, not in a texture: no lookup to widen. Narrower than a pixel's share
 * of the ground they were in or out of the multisamples by a hair as the ground slid by, a white thread on black
 * tarmac blinking along its length. A line a quarter of a pixel wide covers a quarter of it: so it is drawn, its
 * colour that far toward the tarmac under it, and it keeps the same brightness however the pixels fall. Wider than
 * PAINT_PX pixels a line is its own colour, as drawn: a runway's centreline is white from the threshold.
 */
/** Nominal widths (m) of the lines in each layer, and the pixels a line must cover to be drawn in its own colour. */
export const PAINT_W = Object.freeze({ paint: 0.6, 'apron-paint': 0.3, roads: 0.12 });
export const PAINT_PX = { value: 2 };
export const PAINT_FLOOR = { value: 0 };
/** The tarmac a sub-pixel line is mixed toward (linear): the asphalt's own mean. */
const UNDER = '0.075';
export function patchPaint(f, width) {
  if (f.includes('uniform float uGpK;')) return f;
  return f
    .replace('#include <common>', '#include <common>\nuniform float uGpK;\nuniform float uGpFloor;')
    .replace('#include <color_fragment>', `#include <color_fragment>
  {
    float gpF = sqrt(length(dFdx(vViewPosition)) * length(dFdy(vViewPosition)));
    diffuseColor.rgb = mix(vec3(${UNDER}), diffuseColor.rgb, max(uGpFloor, clamp(${width.toFixed(3)} / max(uGpK * gpF, 1e-4), 0.0, 1.0)));
  }`);
}

/** Which lines layer a material draws, or null. */
export function paintWidth(mat, mesh) {
  if (!mat || !mat.isMeshStandardMaterial || mat.map || mat.transparent || !mesh) return null;
  if (mesh.name === 'roads') return mat.userData && mat.userData.paint ? PAINT_W.roads : null;
  return PAINT_W[mesh.name] || null;
}

/** The program key the material had: three's own is the hook's source, which after us is ours for every material. */
function keyOf(mat, prev, prevKey) {
  return prevKey === THREE.Material.prototype.customProgramCacheKey ? prev.toString() : prevKey.call(mat);
}

function dressPaint(mat, width) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  const wrap = function (shader, renderer) {
    prev.call(this, shader, renderer);
    shader.uniforms.uGpK = PAINT_PX;
    shader.uniforms.uGpFloor = PAINT_FLOOR;
    shader.fragmentShader = patchPaint(shader.fragmentShader, width);
  };
  mat.onBeforeCompile = wrap;
  mat.customProgramCacheKey = function () {
    return keyOf(this, prev, prevKey) + '|gp' + width;
  };
  mat.needsUpdate = true;
  S.wraps.set(mat, wrap);
  if (!S.dressed.has(mat)) S.count++;
  S.dressed.add(mat);
}

/* ------------------------------------------------------------------ *
 * Which material
 * ------------------------------------------------------------------ */

let SRC = null;
function sources() {
  if (!SRC) {
    const src = (t) => (t && t.source) || null;
    SRC = new Set([src(asphaltTexture()), src(runwayTexture())].filter(Boolean));
  }
  return SRC;
}

/** Made ground: the tarmac that goes dark in the rain (render/surfaces.js), anything wearing the runway's or the apron's texture, the roads, the runway numbers. */
export function isMadeGround(mat, mesh) {
  if (!mat || !mat.isMeshStandardMaterial || !mat.map || mat.transparent) return false;
  const ud = mat.userData || {};
  if (ud.surface && ud.surface.kind === 'wet') return true;
  if (ud.verge) return true;
  if (mesh && (mesh.name === 'roads' || mesh.name === 'runway-numbers')) return true;
  // The island itself: its grass, sand and rock and their noise (world/terrain.js, world/land-look.js), Medium and
  // up (on Low it measured slower and the island there has no fine detail to sparkle). Read with its own filters:
  // 16x on every one of its maps cost Medium 7% of a frame for nothing the probe could see.
  if (mesh && mesh.parent && S.sim && mesh.parent === S.sim.terrain) return qualityRank() >= 1;
  if (sources().has(mat.map.source)) return true;
  // The airfield's and the town's built faces (2026-12-18, the speed blur gone): the terminal's glazing and walls,
  // the hangars' cladding and doors, the roofs, the signs. A window grid a kilometre off at a glancing angle is a
  // pattern finer than the pixels sliding past them; read over the ground a pixel passes, at the made ground's
  // filter, it is the facade's own shade. Medium and up (Low keeps its own filters: no fine grid there to crawl).
  return !!mesh && !mesh.isInstancedMesh && isBuilt(mesh) && qualityRank() >= 1;
}

/** Under the airfield's, the apron's or the scenery's own group (not an aeroplane, not a feature's). */
const BUILT = new Set(['airport', 'apron', 'scenery']);
function isBuilt(mesh) {
  let top = mesh;
  while (top.parent && top.parent.parent) top = top.parent;
  return !!top.parent && BUILT.has(top.name);
}

function dress(mat, terrain) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  const wrap = function (shader, renderer) {
    prev.call(this, shader, renderer);
    // Only as the last hand on the shader: somebody who dressed the material after us (the HD textures, arriving
    // later) looks for three's own chunks, which patchFragment writes out. sweep() puts us on top again.
    if (this.onBeforeCompile !== wrap) return;
    shader.uniforms.uGcE = STREAM;
    shader.fragmentShader = patchFragment(shader.fragmentShader);

  };
  mat.onBeforeCompile = wrap;
  mat.customProgramCacheKey = function () {
    return keyOf(this, prev, prevKey) + '|gc';
  };
  for (const k of ['map', 'normalMap', 'emissiveMap']) {
    const t = mat[k];
    if (t && t.anisotropy < S.aniso && !terrain) {
      t.anisotropy = S.aniso;
      t.needsUpdate = true;
    }
  }
  mat.needsUpdate = true;
  S.wraps.set(mat, wrap);
  if (!S.dressed.has(mat)) S.count++;
  S.dressed.add(mat);
}

function sweep(sim) {
  S.dirty = false;
  S.lastSweep = now();
  if (!sim || !sim.scene || !sim.renderer || !sim.renderer.capabilities.isWebGL2) return 0;
  if (!S.aniso) {
    let most = 1;
    try {
      most = sim.renderer.capabilities.getMaxAnisotropy();
    } catch (e) { /* */ }
    S.aniso = Math.max(1, Math.min(ANISO, most));
  }
  // Low (the iPads): the made ground at 4x, its lookups widened all the same.
  if (qualityRank() < 1) S.aniso = Math.min(S.aniso, ANISO_LOW);
  let n = 0;
  const one = (mat, mesh) => {
    // Somebody dressed it after us (the HD textures arriving): on top again, so their lookups stream too.
    if (!mat || S.wraps.get(mat) === mat.onBeforeCompile) return;
    const w = paintWidth(mat, mesh);
    if (w) {
      dressPaint(mat, w);
      n++;
      return;
    }
    if (!isMadeGround(mat, mesh)) return;
    dress(mat, !!(mesh && S.sim && mesh.parent === S.sim.terrain));
    n++;
  };
  sim.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => one(x, o));
    else one(m, o);
  });
  return n;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);

/* ------------------------------------------------------------------ *
 * The eye's velocity
 * ------------------------------------------------------------------ */

/** Before each frame is drawn: how fast the lens is going over the world, and so how far the ground streams. */
function before(sim) {
  const cam = sim.camera.position;
  const t = (sim.weather && sim.weather.time_s) || 0;
  const wall = now() / 1000;
  const ticking = t > S.lastT;
  const dt = Math.max(1 / 240, Math.min(0.1, (ticking ? t - S.lastT : wall - S.lastWall) || 1 / 60));
  const moved = cam.distanceTo(S.lastCam);
  const ac = sim.aircraft;
  const acSpeed = ac && ac.vel ? ac.vel.length() : 0;
  const view = sim.rig ? sim.rig.mode : '';
  const live = sim.state === 'flying' || sim.state === 'paused';
  const cut = !S.have || moved > (Math.max(acSpeed, S.vel.length()) + 30) * dt * CUT || t < S.lastT || view !== S.view;
  S.view = view;
  if (!live || !S.on) {
    S.vel.set(0, 0, 0);
  } else if (cut) {
    // A new view, a teleport, a restart: the aeroplane's own velocity is the best there is until the lens has moved twice.
    S.cuts++;
    if (ac && ac.vel && view !== 'tower' && view !== 'flyby') S.vel.copy(ac.vel);
    else S.vel.set(0, 0, 0);
  } else if (moved > 0 || ticking) {
    const a = Math.min(1, dt / 0.16);
    S.vel.x += ((cam.x - S.lastCam.x) / dt - S.vel.x) * a;
    S.vel.y += ((cam.y - S.lastCam.y) / dt - S.vel.y) * a;
    S.vel.z += ((cam.z - S.lastCam.z) / dt - S.vel.z) * a;
  }
  S.lastCam.copy(cam);
  S.lastT = t;
  S.lastWall = wall;
  S.have = true;
  STREAM.value.copy(S.vel).multiplyScalar(S.force != null ? S.force : shutterFor(S.vel.length()));
  EYE.value.copy(S.vel);
}

function wrap(sim) {
  if (!sim || sim._groundCalmWrapped || typeof sim.renderFrame !== 'function') return;
  const draw = sim.renderFrame;
  sim.renderFrame = function groundCalmed(live) {
    try {
      before(this);
    } catch (e) {
      // Never between the game and its picture: off for the session.
      console.warn('[ground-calm] switched off:', e);
      STREAM.value.set(0, 0, 0);
      EYE.value.set(0, 0, 0);
      this.renderFrame = draw;
    }
    return draw.call(this, live);
  };
  sim._groundCalmWrapped = true;
}

function tick(sim) {
  S.sim = sim;
  wrap(sim);
  if (S.dirty || now() - S.lastSweep > 2000) sweep(sim);
}

registerExtension({
  id: 'ground-calm',
  install(sim) {
    S.sim = sim;
    wrap(sim);
  },
  buildWorld() {
    S.dirty = true;
  },
  startMode() {
    S.dirty = true;
    S.have = false;
  },
  stop() {
    S.have = false;
    S.vel.set(0, 0, 0);
  },
  update: tick,
  backdrop: tick,
});

/** For the tests and the console. */
export function groundCalmState() {
  return { on: S.on, dressed: S.count, aniso: S.aniso || 0, stream: STREAM.value.toArray(), speed: S.vel.length(), shutter: S.force != null ? S.force : shutterFor(S.vel.length()), cuts: S.cuts, wrapped: !!(S.sim && S.sim._groundCalmWrapped) };
}
/** Sweep now (a test that has just built something). */
export function groundCalmSweep(sim = S.sim) {
  return sweep(sim);
}
/** For the tests: hold the shutter at `s` seconds whatever the speed (0: the picture as it was drawn; null: the law again). */
export function groundCalmForce(s) {
  S.force = s == null ? null : Math.max(0, +s);
}
