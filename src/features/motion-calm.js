/**
 * Motion calm: small things go quiet when they cross the picture fast (the owner, 2026-12-18: "remove the blur btw
 * it sucks" — the frame-averaging speed blur is gone; this is part of what keeps low, fast flight flash-safe
 * without it). Reduce flashing on (the default) only. No frame history, nothing smeared: every frame is a still,
 * sharp picture of its own, the aeroplane and the HUD exactly as drawn.
 *
 * WHAT FLASHED WITHOUT THE BLUR. Measured with tests/flicker-probe.js low over Kestrel in the snow (layer by layer,
 * each hidden in turn): the apron's clutter (tugs, carts, cones, belt loaders, the car park, parked aeroplanes,
 * jet bridges), the holiday lights' strings, the beacons, and the woods a kilometre off, dark crowns on white.
 *
 * WHAT A CAMERA DOES. An object s pixels across that moves m pixels while the shutter is open is spread over s + m
 * pixels: its contrast with what is behind it falls to s / (s + m). A car abeam at 300 m/s is a grey smudge to a
 * real eye, and a tiny bright bulb a kilometre off is not a hard dot blinking pixel to pixel but a soft, steady
 * glow. So, for each small instanced object (per instance, in the vertex shader: its size and how fast the eye's
 * own velocity carries it across the picture) and for every point light, the picture keeps s / (s + m) of it,
 * blended with what is behind by the multisampling (alpha to coverage, Medium and up); on Low (no multisampling)
 * a thing under CUT of itself is not drawn. Under a pixel or two, where it would only sparkle, it fades too.
 *
 * WHERE IT ENDS. Big things (the terminal, the hangars, the town) are left as drawn: a building does not vanish
 * because you fly past it. Holiday-light strings that crowd into one another far off are drawn at the share of
 * their bulbs' own size, so they read as a steady glowing line instead of dots fighting for the same pixels.
 * The woods fade out nearer when the eye is low and fast (world/woods.js WOOD.reach).
 *
 * Fetched after the menu (features/index.js): nothing in the first load. tests/features/motion-calm.mjs holds the
 * law and the shader; tests/features/flicker.browser.js flies the places.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { FLASH } from '../render/flash-safety.js';
import { EYE } from './ground-calm.js';
import { WOOD } from '../world/woods.js';
import { heightAt } from '../world/terrain.js';

/** Seconds of the eye's travel an object's image is spread over (a long exposure: four frames at 30). */
export const EXPOSURE = 0.13;
/** Pixels across where a still object begins to fade, and where it is whole (sparkle under that). */
export const SUB = [0.6, 2.2];
/** Low (no multisampling): an object kept less than this is not drawn. */
export const CUT = 0.45;
/** The largest object (bounding radius, m) this treats as clutter: an airliner parked is, a hangar is not. */
export const MAX_R = 30;
/**
 * Holiday strings: bulbs this many of their own sizes apart (festive.js BULB_GAP / BULB.size), and the least share.
 * Crowded, their colours run together to the string's own mean (CROWD_TINT: mostly warm white, festive.js
 * BULB_COLOURS) — a far string is a steady warm line, not red, green and blue dots fighting for each pixel.
 */
export const CROWD = [4, 0.15];
export const CROWD_TINT = ['0.86', '0.80', '0.62'];
/**
 * The woods' reach when the eye is low and fast: the ground's own speed over the eye's height (with a kilometre
 * added, as tests/flicker-probe.js found under 3,000 ft it is very nearly the speed), from FLOW[0] (as drawn) to
 * FLOW[1] (REACH_MIN of the tier's reach).
 */
export const FLOW = [0.03, 0.045];
export const H0 = 1000;
export const REACH_MIN = 0.5;

const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The share of a thing `size` px across kept when it moves `move` px in the exposure (both >= 0). */
export function keptShare(size, move) {
  if (!(size > 0)) return 0;
  return (size / (size + Math.max(0, move))) * smooth(SUB[0], SUB[1], size);
}

/** The woods' reach (share of the tier's) for an eye at `speed` m/s, `height` m over the ground. */
export function woodsReach(speed, height) {
  const f = speed > 0 ? speed / (Math.max(0, Number.isFinite(height) ? height : 0) + H0) : 0;
  return 1 - (1 - REACH_MIN) * smooth(FLOW[0], FLOW[1], f);
}

/** Shared by every dressed material. */
const U = {
  // The eye's velocity is ground-calm's own uniform: always this frame's, whichever of the two wraps the frame first.
  uMcEye: EYE,
  uMcOn: { value: 1 },
  uMcH: { value: 720 },
  uMcT: { value: EXPOSURE },
  uMcSub: { value: new THREE.Vector2(SUB[0], SUB[1]) },
};

const S = {
  sim: null,
  dressed: new WeakSet(),
  wraps: new WeakMap(),
  meshes: 0,
  points: 0,
  lastSweep: 0,
  dirty: true,
  a2c: false,
  reach: 1,
  force: null,
};

/* ------------------------------------------------------------------ *
 * The shaders
 * ------------------------------------------------------------------ */

const PARS = `
uniform vec3 uMcEye;
uniform float uMcOn;
uniform float uMcH;
uniform float uMcT;
uniform vec2 uMcSub;
varying float vMc;
float mcMove(vec3 mv) {
  vec3 e = mat3(viewMatrix) * uMcEye;
  vec3 n = normalize(mv);
  return length(e - dot(e, n) * n) * uMcT;
}
float mcPx(float depth) { return projectionMatrix[1][1] * 0.5 * uMcH / max(depth, 0.5); }
float mcKeep(float size, float move) { return size / (size + max(move, 0.0)) * smoothstep(uMcSub.x, uMcSub.y, size); }`;

/**
 * An instanced mesh's vertex shader: each instance's share from its own radius (attribute mcR, m; 0 = leave it).
 * An instance kept under `cull` is moved out of the picture whole, here, so no fragment of it is shaded and no
 * fragment shader needs a discard (which would cost every draw of the material its early depth test).
 */
export function patchMeshVertex(v, cull = 0.02) {
  if (v.includes('varying float vMc;')) return v;
  return v
    .replace('#include <common>', '#include <common>\nattribute float mcR;' + PARS)
    .replace('#include <project_vertex>', `#include <project_vertex>
  {
    vMc = 1.0;
    if (mcR > 0.0 && uMcOn > 0.5) {
      vec4 mcC = vec4(0.0, 0.0, 0.0, 1.0);
      float mcS = 1.0;
      #ifdef USE_INSTANCING
        mcC = instanceMatrix * mcC;
        mcS = max(length(instanceMatrix[0].xyz), max(length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz)));
      #endif
      mcC = modelViewMatrix * mcC;
      mcS *= max(length(modelMatrix[0].xyz), max(length(modelMatrix[1].xyz), length(modelMatrix[2].xyz)));
      float mcP = mcPx(-mcC.z);
      vMc = -mcC.z > 0.0 ? mcKeep(2.0 * mcR * mcS * mcP, mcMove(mcC.xyz) * mcP) : 1.0;
      if (vMc < ${cull.toFixed(2)}) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }
  }`);
}

/** Its fragment shader: alpha to coverage where there are samples; without them the cut is the vertex shader's. */
export function patchMeshFragment(f, a2c) {
  if (!a2c || f.includes('varying float vMc;')) return f;
  return f
    .replace('#include <common>', '#include <common>\nvarying float vMc;')
    .replace('#include <alphatest_fragment>', '#include <alphatest_fragment>\n  diffuseColor.a *= vMc;');
}

/** A Points material's vertex shader: the share for its drawn size, a crowded holiday string at its bulbs' own. */
export function patchPointsVertex(v) {
  if (v.includes('varying float vMc;')) return v;
  let out = v.replace('#include <common>', '#include <common>' + PARS);
  let crowd = '1.0';
  // festive.js draws a bulb never under its minimum: a string far off is dots overlapping. Their own size's share.
  const clampRe = /gl_PointSize\s*=\s*clamp\(\s*gl_PointSize\s*,\s*festiveMinPx\s*,\s*40\.0\s*\);/;
  if (clampRe.test(out)) {
    out = out.replace(clampRe, (m) => `float mcTrue = gl_PointSize;\n\t${m}\n\tfloat mcCrowd = clamp(${CROWD[0].toFixed(1)} * mcTrue / max(gl_PointSize, 1.0), ${CROWD[1].toFixed(2)}, 1.0);
\t#ifdef USE_COLOR
\tif (uMcOn > 0.5) vColor.rgb = mix(vec3(${CROWD_TINT.join(', ')}), vColor.rgb, smoothstep(${CROWD[1].toFixed(2)}, 1.0, mcCrowd));
\t#endif`);
    crowd = 'mcCrowd';
  }
  return out.replace('#include <logdepthbuf_vertex>', `{
    vMc = 1.0;
    if (uMcOn > 0.5) {
      float mcSz = max(gl_PointSize, 1.0);
      vMc = mcSz / (mcSz + mcMove(mvPosition.xyz) * mcPx(-mvPosition.z)) * ${crowd};
    }
  }
  #include <logdepthbuf_vertex>`);
}

export function patchPointsFragment(f) {
  if (f.includes('varying float vMc;')) return f;
  return f
    .replace('#include <common>', '#include <common>\nvarying float vMc;')
    .replace('#include <alphatest_fragment>', 'diffuseColor.a *= vMc;\n  #include <alphatest_fragment>');
}

/* ------------------------------------------------------------------ *
 * Which object
 * ------------------------------------------------------------------ */

const KINDS = /^(MeshStandardMaterial|MeshPhysicalMaterial|MeshLambertMaterial|MeshPhongMaterial|MeshBasicMaterial)$/;

/** Inside the player's own aeroplane, or a piece broken off one (dressing those recompiled the wreck's metal just after the hit), or anything that flies itself about (the traffic)? */
function own(sim, o) {
  for (let p = o; p; p = p.parent) {
    if (p === sim.model) return true;
    if (p.name && /^ext:traffic$|^traffic:|^contrail-liner:|^breakup:/.test(p.name)) return true;
  }
  return false;
}

/** A small instanced thing: not a tree (the woods have their own law), not too big, opaque, a lit or plain material. */
export function isClutter(o) {
  if (!o || !o.isInstancedMesh || /^trees:/.test(o.name || '')) return false;
  const m = Array.isArray(o.material) ? null : o.material;
  if (!m || m.transparent || !KINDS.test(m.type)) return false;
  if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
  const r = o.geometry.boundingSphere && o.geometry.boundingSphere.radius;
  return r > 0 && r <= MAX_R;
}

export function isLights(o) {
  return !!o && o.isPoints && !!o.material && o.material.type === 'PointsMaterial';
}

function keyOf(mat, prev, prevKey) {
  return prevKey === THREE.Material.prototype.customProgramCacheKey ? prev.toString() : prevKey.call(mat);
}

function dress(mat, points) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  const a2c = !points && S.a2c;
  const wrap = function (shader, renderer) {
    prev.call(this, shader, renderer);
    Object.assign(shader.uniforms, U);
    if (points) {
      shader.vertexShader = patchPointsVertex(shader.vertexShader);
      shader.fragmentShader = patchPointsFragment(shader.fragmentShader);
    } else {
      shader.vertexShader = patchMeshVertex(shader.vertexShader, a2c ? 0.02 : CUT);
      shader.fragmentShader = patchMeshFragment(shader.fragmentShader, a2c);
    }
  };
  mat.onBeforeCompile = wrap;
  mat.customProgramCacheKey = function () {
    return keyOf(this, prev, prevKey) + (points ? '|mcp' : a2c ? '|mca' : '|mcc');
  };
  if (a2c) mat.alphaToCoverage = true;
  mat.needsUpdate = true;
  S.wraps.set(mat, wrap);
  S.dressed.add(mat);
}

/**
 * Is ours still on under somebody else's (every dresser hands the key on: keyOf)? Then it is left there. ground-calm.js
 * wants to be the last hand on a shader; this took the top back at every sweep, and so did that: what both dress (the
 * hangars' cladding, walls and doors in one material) was compiled again every two seconds of a flight, 50-130 ms a time.
 */
export function wornUnder(mat) {
  return S.dressed.has(mat) && /\|mc[pac](\||$)/.test(mat.customProgramCacheKey());
}

/**
 * The size of what this geometry draws, one number for however many instances. (It was a number an instance, as many as
 * the mesh being swept had. But a loaded model's geometry is shared: Kestrel's second lot of country houses drew nine
 * with the first lot's eight until the next sweep, which is a GL error and no houses.)
 */
export function radiusAttr(o) {
  const g = o.geometry;
  const r = g.boundingSphere.radius;
  const a = g.getAttribute('mcR');
  if (a && a.array[0] === r) return;
  g.setAttribute('mcR', new THREE.InstancedBufferAttribute(new Float32Array([r]), 1, false, EVERY));
}
/** Instances to one entry of it: more than any mesh has. */
const EVERY = 1 << 24;

function sweep(sim) {
  S.dirty = false;
  S.lastSweep = now();
  if (!sim || !sim.scene || !sim.renderer) return 0;
  const r = sim.renderer;
  // Samples to blend with: the canvas's own (Medium and up) or the bloom's multisampled target (High and up).
  const ctx = r.getContext();
  S.a2c = !!((ctx.getContextAttributes && ctx.getContextAttributes().antialias) || (sim.post && sim.post.enabled));
  let n = 0;
  sim.scene.traverse((o) => {
    const lights = isLights(o);
    if (!lights && !isClutter(o)) return;
    if (own(sim, o)) return;
    const mat = o.material;
    if (!lights) radiusAttr(o);
    if (S.wraps.get(mat) === mat.onBeforeCompile || wornUnder(mat)) return;
    dress(mat, lights);
    if (lights) S.points++;
    else S.meshes++;
    n++;
  });
  return n;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);
const _size = new THREE.Vector2();

/** Before each frame: the eye's velocity, the switch, the picture's height, the woods' reach. */
function before(sim) {
  const on = FLASH.reduce && (sim.state === 'flying' || sim.state === 'paused');
  U.uMcOn.value = on ? 1 : 0;
  if (sim.renderer) U.uMcH.value = sim.renderer.getDrawingBufferSize(_size).y || 720;
  let reach = 1;
  if (on) {
    const cam = sim.camera.position;
    const g = heightAt(cam.x, cam.z);
    reach = woodsReach(EYE.value.length(), cam.y - (g > 0 ? g : 0));
  }
  if (S.force != null) reach = S.force;
  S.reach = reach;
  WOOD.reach.value = reach;
}

function wrap(sim) {
  if (!sim || sim._motionCalmWrapped || typeof sim.renderFrame !== 'function') return;
  const draw = sim.renderFrame;
  sim.renderFrame = function motionCalmed(live) {
    try {
      before(this);
    } catch (e) {
      // Never between the game and its picture: off for the session.
      console.warn('[motion-calm] switched off:', e);
      U.uMcOn.value = 0;
      WOOD.reach.value = 1;
      this.renderFrame = draw;
    }
    return draw.call(this, live);
  };
  sim._motionCalmWrapped = true;
}

function tick(sim) {
  S.sim = sim;
  wrap(sim);
  if (S.dirty || now() - S.lastSweep > 2000) sweep(sim);
}

registerExtension({
  id: 'motion-calm',
  install(sim) {
    S.sim = sim;
    wrap(sim);
  },
  buildWorld() {
    S.dirty = true;
  },
  startMode() {
    S.dirty = true;
  },
  update: tick,
  backdrop: tick,
});

/** The shared uniforms (the console, the tests' sweeps). */
export const MOTION_CALM = U;

/** For the tests and the console. */
export function motionCalmState() {
  return { on: U.uMcOn.value === 1, meshes: S.meshes, points: S.points, a2c: S.a2c, reach: S.reach, eye: U.uMcEye.value.length(), wrapped: !!(S.sim && S.sim._motionCalmWrapped) };
}
/** Sweep now (a test that has just built something). */
export function motionCalmSweep(sim = S.sim) {
  return sweep(sim);
}
/** For the tests: hold the woods' reach at `r` (null: the law again). */
export function motionCalmForceReach(r) {
  S.force = r == null ? null : +r;
}
