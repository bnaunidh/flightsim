/**
 * Speed blur: the ground streams instead of flashing under something very fast and low.
 *
 * WHY. The world's detail is fixed to the world. From an eye doing Mach 5 at 1,300 ft every texel, tree
 * and roof is somewhere else on every frame, so a pixel's brightness is a new random draw thirty or sixty
 * times a second: measured with tests/flicker-probe.js over Kestrel in the snow, Santa's sleigh
 * (aircraft/extra/sleigh.js) low over the island put WCAG's flashing in 21-65% of a 10-degree field at
 * Mach 1 to 17, where the line is 25% and this game's own is 2%. The sea already answers this for itself
 * (render/ocean-material.js: the slide); the land, the woods and the town cannot each be taught to.
 *
 * WHAT. What a camera's shutter does: each finished frame is laid over what the screen already shows, and
 * only a share of it is new (a running average of the last few frames, in the frame buffer itself: one
 * full-screen copy and one full-screen blend, no render target, any graphics tier). Whatever holds still
 * on the screen stays sharp: the sleigh in the follow view, the horizon, the sky, the sun. Whatever
 * crosses a pixel in a frame is averaged to its own mean, which cannot flash. The HUD is HTML and is not
 * in it.
 *
 * WHEN, FOR THE SLEIGH (model.userData.speedBlur). While flying, by its speed and height: nothing below
 * FROM m/s (it is any other aeroplane there), all of it from FULL, none of it high up where the ground is
 * far and slow. It eases in and out with the speed, never switches. Reduce flashing on or off: Mach 17
 * cannot be flown without it.
 *
 * WHEN, FOR EVERY OTHER AIRCRAFT (the owner, 2026-12-17: "turn the blur on for all fast planes"). The
 * same thing was measured for ordinary types low over the snowy island, where every tree is a dark dot on
 * white: an F-22 at 300 m/s and 400 ft, WCAG flashing in 43% of a 10-degree field; an airliner at 120 m/s,
 * 12%; a Skylark at 70 m/s, 7% (this game's line is 2%). So, with Reduce flashing on (the default), by how
 * fast the ground streams across the picture and never by type: the EYE's own speed over its height above
 * the ground under it and a kilometre (flowOf). Nothing under
 * FLOW[0], all of it from FLOW[2]; what it is at each speed and height is in tests/features/speed-blur.mjs.
 * A lens that stands still (the Tower and Fly-by views), a slow or a high aeroplane, a car, a boat, the
 * menu, a paused game: none, the picture exactly as it was. With Reduce flashing off, the sleigh alone.
 *
 * THE AEROPLANE STAYS SHARP. An average of the last few frames smears whatever moves ON THE SCREEN, and
 * in a hard roll or with the player looking round, that is the aeroplane itself (or its cockpit). So the
 * share kept is also held to what leaves no more than GHOST_DEG of trail on the machine: four points on
 * it are followed in the lens's own frame, and the faster they move there the less is kept (stillLimit),
 * down to none. Steady in the Follow view or the Cockpit they do not move at all and the ground gets all
 * of it. A cut of the camera (a new view, a teleport, a restart) starts it again from the new picture.
 *
 * tests/features/sleigh.browser.js measures the picture with it, low over land and sea at Mach 5, 10 and 17;
 * tests/features/speed-blur.browser.js the ordinary types, and flicker.browser.js flies their old failures.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { FLASH } from '../render/flash-safety.js';
import { heightAt } from '../world/terrain.js';

/** True airspeed (m/s) where the blur begins and where it is whole. */
export const FROM = 60;
export const FULL = 240;
/** Height above the ground (m) where it begins to let go, and where it is gone. */
export const HIGH = [4000, 12000];
/** The most of the old picture kept in a frame at 60 frames a second (the share is per time, not per frame). */
export const KEEP_MAX = 0.94;
/** A camera that moved more than this many times what its speed explains has cut: start again. So has a change of view. */
const CUT = 4;

/**
 * Every other aircraft (Reduce flashing on). The eye's speed over its height (flowOf, 1/s), and the share
 * kept at 60 frames a second: none under FLOW[0], KEEP_LOW by FLOW[1], KEEP by FLOW[2]. H0 (m) is added to
 * the height: what flashes is the woods and roofs a kilometre or two ahead, which pass no slower for the
 * last thousand feet, so under about 3,000 ft it is very nearly the speed alone. Measured over Kestrel,
 * snow and no snow (tests/flicker-probe.js, 30 frames a second; this game's lines are 0.5% of the screen
 * flickering and 2% of a 10-degree field by WCAG's measure), with none of it / the least kept (at 60) that
 * passes:
 *   a Skylark, 45 m/s at 400 ft      (flow 0.041)   3.5% of the field   (left: it is an approach's speed)
 *   a Skylark, 70 m/s at 2,000 ft    (flow 0.044)   4.5%
 *   a Skylark, 70 m/s at 400 ft      (flow 0.064)   7.0%    0.77
 *   an A320, 120 m/s at 1,500 ft     (flow 0.082)   12.9%   0.85
 *   an A320, 120 m/s at 400 ft       (flow 0.107)   11.6%   0.81
 *   an F-22, 300 m/s at 2,000 ft     (flow 0.187)   20.7%   over 0.87
 *   an F-22, 300 m/s at 400 ft       (flow 0.269)   43.0%   0.94 (0.82 still left 1.1% of the screen shimmering)
 *   an F-22, 600 m/s at 20,000 ft    (flow 0.084)   0.09%   (nothing to do: CEILING)
 * so two steps, each a little over what was measured.
 */
export const FLOW = [0.03, 0.055, 0.14];
export const H0 = 1000;
/** The eye's height (m) where it begins to let go, and where it is gone: nothing measured flashes from up there. */
export const CEILING = [2500, 4500];
export const KEEP_LOW = 0.82;
export const KEEP = 0.95;
/**
 * The longest trail (degrees of the view) the blur may leave on the aeroplane itself: under a degree, the
 * soft edge a shutter gives a wing in a roll.
 */
export const GHOST_DEG = 0.8;
const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of the old picture a frame of `dt` seconds keeps, for a speed (m/s) and a height above the ground (m). */
export function keepFor(speed, agl, dt = 1 / 60) {
  const s = smooth(FROM, FULL, speed) * (1 - smooth(HIGH[0], HIGH[1], agl));
  if (!(s > 0)) return 0;
  // KEEP_MAX at 60 Hz; the same time constant at any other frame rate.
  return Math.pow(KEEP_MAX * s, Math.max(0.25, Math.min(4, dt * 60)));
}

/** How fast the ground streams for an eye at `speed` m/s, `height` m over the ground under it (1/s). */
export function flowOf(speed, height) {
  if (!(speed > 0)) return 0;
  return speed / (Math.max(0, Number.isFinite(height) ? height : 0) + H0);
}

/** Any aircraft, Reduce flashing on: how much of the old picture a frame of `dt` seconds keeps. */
export function keepForFlow(speed, height, dt = 1 / 60) {
  const h = Number.isFinite(height) ? Math.max(0, height) : 0;
  const f = flowOf(speed, h);
  const k = (KEEP_LOW * smooth(FLOW[0], FLOW[1], f) + (KEEP - KEEP_LOW) * smooth(FLOW[1], FLOW[2], f)) * (1 - smooth(CEILING[0], CEILING[1], h));
  if (!(k > 0)) return 0;
  return Math.pow(k, Math.max(0.25, Math.min(4, dt * 60)));
}

/** The most a frame may keep when the aeroplane's image moved `deg` degrees across the view since the last one. */
export function stillLimit(deg) {
  if (!(deg > 0)) return 1;
  return Math.max(0, 1 - deg / GHOST_DEG);
}

/**
 * The whole law: `o` = { state, mode, reduce, sleigh, crashed, acSpeed, agl, eyeSpeed, eyeHeight, movedDeg, dt }.
 * The sleigh's own (keepFor, as it always was) or everybody's (keepForFlow, with Reduce flashing, held to
 * stillLimit), whichever is more.
 */
export function keepNow(o) {
  if (!o || o.mode === 'drive') return 0;
  const dt = o.dt || 1 / 60;
  let own = 0;
  if (o.sleigh && o.state === 'flying' && !o.crashed) own = keepFor(o.acSpeed || 0, Number.isFinite(o.agl) ? o.agl : 0, dt);
  let all = 0;
  // 'paused' is a replay playing (the flight recorder, the instant replay): the lens moves, the game's clock does not.
  if (o.reduce !== false && (o.state === 'flying' || o.state === 'paused') && !o.crashed) {
    all = Math.min(keepForFlow(o.eyeSpeed || 0, o.eyeHeight, dt), stillLimit(o.movedDeg || 0));
  }
  return Math.max(own, all);
}

const S = {
  sim: null,
  tex: null,
  size: new THREE.Vector2(),
  quad: null,
  scene: null,
  cam: null,
  have: false,
  keep: 0,
  lastCam: new THREE.Vector3(),
  lastT: 0,
  lastWall: 0,
  frames: 0,
  eyeSpeed: 0,
  eyeHeight: 0,
  flow: 0,
  movedDeg: 0,
  ref: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
  refHave: false,
  force: null,
  cuts: 0,
  view: '',
};

function build() {
  if (S.quad) return;
  const mat = new THREE.ShaderMaterial({
    uniforms: { tPrev: { value: null }, uKeep: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // The last picture as it was on the screen (display values in, display values out: no tone map, no colour space).
    fragmentShader: 'uniform sampler2D tPrev; uniform float uKeep; varying vec2 vUv; void main() { gl_FragColor = vec4(texture2D(tPrev, vUv).rgb, uKeep); }',
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.SrcAlphaFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    // The canvas's own alpha is left as the frame drew it.
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    toneMapped: false,
  });
  S.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  S.quad.frustumCulled = false;
  S.scene = new THREE.Scene();
  S.scene.add(S.quad);
  S.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
}

function texture(renderer) {
  renderer.getDrawingBufferSize(S.size);
  const w = Math.floor(S.size.x);
  const h = Math.floor(S.size.y);
  if (!S.tex || S.tex.image.width !== w || S.tex.image.height !== h) {
    if (S.tex) S.tex.dispose();
    S.tex = new THREE.FramebufferTexture(w, h);
    S.tex.minFilter = S.tex.magFilter = THREE.NearestFilter;
    S.have = false;
  }
  return S.tex;
}

const _q = new THREE.Quaternion();
const _v = new THREE.Vector3();
const AXES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]];

/**
 * How far (degrees of the view) the aeroplane's image moved since the last frame: its wingtips, nose and
 * tail (near enough: four points half a span out) in the lens's own frame, the most any of them turned.
 */
function machineMoved(sim) {
  const m = sim.model;
  const cam = sim.camera;
  if (!m || !cam) {
    S.refHave = false;
    return 0;
  }
  const spec = sim.aircraft && sim.aircraft.spec;
  const R = Math.max(3, Math.min(40, ((spec && spec.wingSpan) || 11) / 2));
  _q.copy(cam.quaternion).invert();
  let most = 0;
  for (let i = 0; i < 4; i++) {
    _v.set(AXES[i][0] * R, 0, AXES[i][2] * R).applyQuaternion(m.quaternion).add(m.position).sub(cam.position).applyQuaternion(_q);
    const len = _v.length();
    if (len > 1e-6) _v.multiplyScalar(1 / len);
    if (S.refHave) most = Math.max(most, Math.acos(Math.max(-1, Math.min(1, _v.dot(S.ref[i])))));
    S.ref[i].copy(_v);
  }
  const had = S.refHave;
  S.refHave = true;
  return had ? (most * 180) / Math.PI : 0;
}

/** After the frame is on the screen: lay the last picture over it, then keep the result for the next. */
function after(sim) {
  const renderer = sim.renderer;
  if (!renderer || renderer.getRenderTarget()) return;
  const now = (sim.weather && sim.weather.time_s) || 0;
  const wall = typeof performance !== 'undefined' ? performance.now() / 1000 : 0;
  // The game's own clock; while it stands (a replay plays with the game held), the wall's.
  const ticking = now > S.lastT;
  const dt = Math.max(1 / 240, Math.min(0.1, (ticking ? now - S.lastT : wall - S.lastWall) || 1 / 60));
  const cam = sim.camera.position;
  const ac = sim.aircraft;
  const acSpeed = ac && ac.vel ? ac.vel.length() : 0;
  // A cut (a new view, a teleport, a restart): nothing of the old picture belongs in the new one.
  const moved = cam.distanceTo(S.lastCam);
  const explained = (Math.max(acSpeed, S.eyeSpeed) + 30) * dt;
  const view = sim.rig ? sim.rig.mode : '';
  const cut = moved > explained * CUT || now < S.lastT || view !== S.view;
  S.view = view;
  if (cut) {
    S.cuts++;
    S.have = false;
    S.refHave = false;
  } else {
    // The eye's own speed, eased over about a sixth of a second (the follow view's spring, a shake).
    const a = Math.min(1, dt / 0.16);
    S.eyeSpeed += (moved / dt - S.eyeSpeed) * a;
  }
  S.lastCam.copy(cam);
  S.lastT = now;
  S.lastWall = wall;
  const state = sim.state;
  const live = state === 'flying' || state === 'paused';
  const movedDeg = live ? machineMoved(sim) : 0;
  if (!live) {
    S.refHave = false;
    S.eyeSpeed = 0;
  }
  S.movedDeg = movedDeg;
  let ground = 0;
  if (live && FLASH.reduce && S.eyeSpeed > FLOW[0] * H0) {
    ground = heightAt(cam.x, cam.z);
    if (!(ground > 0)) ground = 0;
  }
  S.eyeHeight = Math.max(0, cam.y - ground);
  S.flow = flowOf(S.eyeSpeed, S.eyeHeight);
  const ud = sim.model && sim.model.userData;
  let keep = keepNow({
    state,
    mode: sim.mode,
    reduce: FLASH.reduce,
    sleigh: !!(ud && ud.speedBlur),
    crashed: !!(ac && ac.crashed),
    acSpeed,
    agl: ac ? ac.agl : 0,
    eyeSpeed: cut ? 0 : S.eyeSpeed,
    eyeHeight: S.eyeHeight,
    movedDeg,
    dt,
  });
  if (S.force != null) keep = S.force;
  S.keep = keep;
  if (!(keep > 0.004)) {
    S.have = false;
    return;
  }
  build();
  const tex = texture(renderer);
  const auto = renderer.autoClear;
  if (S.have) {
    S.quad.material.uniforms.tPrev.value = tex;
    S.quad.material.uniforms.uKeep.value = keep;
    renderer.autoClear = false;
    try {
      renderer.render(S.scene, S.cam);
    } finally {
      renderer.autoClear = auto;
    }
  }
  renderer.copyFramebufferToTexture(tex);
  S.have = true;
  S.frames++;
}

function wrap(sim) {
  if (!sim || sim._speedBlurWrapped || typeof sim.renderFrame !== 'function') return;
  const draw = sim.renderFrame;
  sim.renderFrame = function speedBlurred(live) {
    const out = draw.call(this, live);
    try {
      after(this);
    } catch (e) {
      // Never between the game and its picture: off for the session.
      console.warn('[speed-blur] switched off:', e);
      this.renderFrame = draw;
    }
    return out;
  };
  sim._speedBlurWrapped = true;
}

registerExtension({
  id: 'speed-blur',
  install(sim) {
    S.sim = sim;
    wrap(sim);
  },
  startMode() {
    S.have = false;
    S.refHave = false;
    S.eyeSpeed = 0;
  },
  stop() {
    S.have = false;
    S.refHave = false;
    S.eyeSpeed = 0;
  },
});

/** For the tests and the console. */
export function speedBlurState() {
  return { keep: S.keep, have: S.have, frames: S.frames, wrapped: !!(S.sim && S.sim._speedBlurWrapped), flow: S.flow, eyeSpeed: S.eyeSpeed, eyeHeight: S.eyeHeight, movedDeg: S.movedDeg, cuts: S.cuts };
}

/** For the tests: hold the share kept at `keep` whatever the flight (null: the law again). */
export function speedBlurForce(keep) {
  S.force = keep == null ? null : Math.max(0, Math.min(0.99, +keep));
}
