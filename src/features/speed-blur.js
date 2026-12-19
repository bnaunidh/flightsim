/**
 * Speed blur, low and fast only (the owner, 2026-12-18). The frame-averaging blur was taken out ("it sucks"), then
 * brought back lighter, for the super fast near the ground and nothing else: "lighter blur, low and fast only",
 * "blur for super fast". A Skylark, an airliner, an approach, anything high up: no blur at all, ever — those are
 * kept calm by features/motion-calm.js and features/ground-calm.js alone, every frame a sharp still picture.
 *
 * WHY ANY. The world's detail is fixed to the world. From an eye at 250 m/s and 500 ft every roof, tree and parked
 * aeroplane is somewhere else each frame, so a pixel's brightness is a new draw thirty or sixty times a second:
 * measured with tests/flicker-probe.js over Kestrel in the snow without it and with every spatial calm on, an F-22
 * at 300 m/s and 400 ft puts WCAG's flashing in 28% of a 10-degree field, at 250 m/s over the town 5%, and Santa's
 * sleigh (aircraft/extra/sleigh.js) at Mach 5 to 17 low over the island 7-60% (this game's line is 2%). No still
 * picture of an airfield passing that fast can be calm without making it vanish; a camera's shutter does it.
 *
 * WHAT. What a shutter does: each finished frame is laid over what the screen already shows, and only a share of
 * it is new (one full-screen copy and one blend, no render target, any tier). Whatever holds still on the screen
 * stays sharp: the aeroplane in the Follow view and the Cockpit, the horizon, the sky. The HUD is HTML and is not
 * in it. As little as the flash lines allow (the keep values below are the least that passed each place, with room).
 *
 * WHEN. With Reduce flashing on (the default) only. By the eye's own speed over the ground and its height above the
 * ground under it, never by type:
 *   - nothing under FLOOR[0] m/s, eased in to KEEP_LOW by FLOOR[1] (an F-22 low over the town at 250 m/s), rising to
 *     KEEP_MID by FAST[1] (300 m/s) and KEEP_HIGH by VERY[1] (the SR-71 flat out on the way, the sleigh at Mach 5);
 *   - none of it from CEILING[1] m (2,500 ft) above the ground, eased out from CEILING[0] (1,500 ft).
 * A lens that stands still (the Tower and Fly-by views), a car, a boat, the menu: none.
 *
 * THE AEROPLANE STAYS SHARP. An average of the last few frames smears whatever moves ON THE SCREEN, and in a hard
 * roll or with the player looking round that is the aeroplane itself. So the share kept is also held to what leaves
 * no more than GHOST_DEG of trail on the machine (stillLimit): four points on it are followed in the lens's own frame.
 * A cut of the camera (a new view, a teleport, a restart) starts it again from the new picture.
 *
 * tests/features/speed-blur.mjs holds the law; tests/features/flicker.browser.js and sleigh.browser.js fly it.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { FLASH } from '../render/flash-safety.js';
import { heightAt } from '../world/terrain.js';

/** Ground speed (m/s) where it begins and where KEEP_LOW is whole: above every airliner's low-level speed. */
export const FLOOR = [225, 245];
/** ...where it has risen to KEEP_MID (an F-22 at 300 m/s), and to KEEP_HIGH (the sleigh at Mach 5 and up). */
export const FAST = [245, 300];
export const VERY = [300, 1700];
/** Height above the ground under the eye (m) where it begins to let go (1,500 ft), and where it is gone (2,500 ft). */
export const CEILING = [457, 762];
/**
 * The share of the old picture kept in a frame at 60 frames a second (at 30 it is the square): from the floor, at
 * 300 m/s, and very fast. The least that passed each place at 30 frames a second, with room (2026-12-18, flown with
 * the blur held at each share; this game's lines are 0.5% of the screen and 2% of a 10-degree field):
 *   an F-22 at 250 m/s, 500 ft over the town    0.5 fails (0.89%), 0.6 passes (0.21%), 0.7 0.05% flown alone;
 *     but in the whole flicker suite 0.71 read 0.48% / WCAG 2.37% (the town place swings run to run)  -> 0.92^2 = 0.85
 *   an F-22 at 300 m/s, 400 ft over the island  0.8 fails (0.50%), 0.85 passes (0.13%)             -> 0.935^2 = 0.87
 *   the sleigh at Mach 10, 400 ft over the island 0.85 fails (0.91%), 0.88 passes (0.01%)          -> 0.95^2 = 0.90
 *   (Mach 5 and 17, 1,300 ft, the sea: 0.85 passes everywhere)
 */
export const KEEP_LOW = 0.92;
export const KEEP_MID = 0.935;
export const KEEP_HIGH = 0.95;
/** A camera that moved more than this many times what its speed explains has cut: start again. So has a change of view. */
const CUT = 4;
/** The longest trail (degrees of the view) the blur may leave on the aeroplane itself. */
export const GHOST_DEG = 0.8;
const smooth = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The share kept in a frame of `dt` seconds for an eye at `speed` m/s over the ground, `height` m above it. */
export function keepFor(speed, height, dt = 1 / 60) {
  const h = Number.isFinite(height) ? Math.max(0, height) : 0;
  const v = speed > 0 ? speed : 0;
  const share = KEEP_LOW + (KEEP_MID - KEEP_LOW) * smooth(FAST[0], FAST[1], v) + (KEEP_HIGH - KEEP_MID) * smooth(VERY[0], VERY[1], v);
  const k = smooth(FLOOR[0], FLOOR[1], v) * share * (1 - smooth(CEILING[0], CEILING[1], h));
  if (!(k > 0)) return 0;
  // The same time constant at any frame rate.
  return Math.pow(k, Math.max(0.25, Math.min(4, dt * 60)));
}

/** The most a frame may keep when the aeroplane's image moved `deg` degrees across the view since the last one. */
export function stillLimit(deg) {
  if (!(deg > 0)) return 1;
  return Math.max(0, 1 - deg / GHOST_DEG);
}

/** The whole law: `o` = { state, mode, reduce, crashed, eyeSpeed, eyeHeight, movedDeg, dt }. */
export function keepNow(o) {
  if (!o || o.mode === 'drive' || o.reduce === false || o.crashed) return 0;
  // 'paused' is a replay playing (the flight recorder, the instant replay): the lens moves, the game's clock does not.
  if (o.state !== 'flying' && o.state !== 'paused') return 0;
  return Math.min(keepFor(o.eyeSpeed || 0, o.eyeHeight, o.dt || 1 / 60), stillLimit(o.movedDeg || 0));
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
  if (live && FLASH.reduce && S.eyeSpeed > FLOOR[0]) {
    ground = heightAt(cam.x, cam.z);
    if (!(ground > 0)) ground = 0;
  }
  S.eyeHeight = Math.max(0, cam.y - ground);
  let keep = keepNow({
    state,
    mode: sim.mode,
    reduce: FLASH.reduce,
    crashed: !!(ac && ac.crashed),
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
  return { keep: S.keep, have: S.have, frames: S.frames, wrapped: !!(S.sim && S.sim._speedBlurWrapped), eyeSpeed: S.eyeSpeed, eyeHeight: S.eyeHeight, movedDeg: S.movedDeg, cuts: S.cuts };
}

/** For the tests: hold the share kept at `keep` whatever the flight (null: the law again). */
export function speedBlurForce(keep) {
  S.force = keep == null ? null : Math.max(0, Math.min(0.99, +keep));
}
