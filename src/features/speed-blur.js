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
 * WHEN. Only for a model that asks for it (model.userData.speedBlur: the sleigh; nothing else in the
 * game changes), only while flying, and by its speed and height: nothing below FROM m/s (it is any other
 * aeroplane there), all of it from FULL, none of it high up where the ground is far and slow. It eases
 * in and out with the speed, never switches; a cut of the camera starts it again from the new picture.
 *
 * tests/features/sleigh.browser.js measures the picture with it, low over land and sea at Mach 5, 10 and 17.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';

/** True airspeed (m/s) where the blur begins and where it is whole. */
export const FROM = 60;
export const FULL = 240;
/** Height above the ground (m) where it begins to let go, and where it is gone. */
export const HIGH = [4000, 12000];
/** The most of the old picture kept in a frame at 60 frames a second (the share is per time, not per frame). */
export const KEEP_MAX = 0.94;
/** A camera that moved more than this many times what its speed explains has cut: start again. */
const CUT = 4;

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
  frames: 0,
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

/** Does this flight ask for it, and how much now? */
function wanted(sim, dt) {
  if (!sim || sim.state !== 'flying' || sim.mode === 'drive') return 0;
  const ud = sim.model && sim.model.userData;
  const ac = sim.aircraft;
  if (!ud || !ud.speedBlur || !ac || ac.crashed) return 0;
  return keepFor(ac.vel ? ac.vel.length() : 0, Number.isFinite(ac.agl) ? ac.agl : 0, dt);
}

/** After the frame is on the screen: lay the last picture over it, then keep the result for the next. */
function after(sim) {
  const renderer = sim.renderer;
  if (!renderer || renderer.getRenderTarget()) return;
  const now = (sim.weather && sim.weather.time_s) || 0;
  const dt = Math.max(1 / 240, Math.min(0.1, now - S.lastT || 1 / 60));
  const keep = wanted(sim, dt);
  // A cut (a new view, a teleport, a restart): nothing of the old picture belongs in the new one.
  const cam = sim.camera.position;
  const ac = sim.aircraft;
  const moved = cam.distanceTo(S.lastCam);
  const explained = ((ac && ac.vel ? ac.vel.length() : 0) + 30) * dt;
  if (moved > explained * CUT || now < S.lastT) S.have = false;
  S.lastCam.copy(cam);
  S.lastT = now;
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
  },
  stop() {
    S.have = false;
  },
});

/** For the tests and the console. */
export function speedBlurState() {
  return { keep: S.keep, have: S.have, frames: S.frames, wrapped: !!(S.sim && S.sim._speedBlurWrapped) };
}
