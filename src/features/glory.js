/**
 * The glory, and the aeroplane's shadow on the cloud.
 *
 * Fly over the cloud layer with the sun behind you and look down-sun: the
 * aircraft's shadow lies on the cloud top inside small rainbow rings. The
 * rings are centred on the point opposite the sun AS THE EYE SEES IT, so from
 * the seat they sit round the place you are sitting in the shadow; from
 * outside, round the camera's own point, the shadow a little off-centre. The
 * rings are a few degrees across, blue inside and red outside, two or three
 * orders, soft (./glory/optics.js has the sums and where they come from).
 *
 * The shadow is the aircraft's real planform (drawn once from above into a
 * small texture), projected down the sun's ray onto the cloud top. The sun
 * is half a degree wide, so its edge is 0.93% of the fall wide: the shadow is
 * crisp a few metres over the cloud, a soft cross at 300 m, and gone a
 * kilometre or two up, as real ones are.
 *
 *   WHERE    only on the cloud layer's tops (world/cloud-deck.js: the same
 *            field decides where there is cloud, so a hole in the layer is a
 *            hole in the glory and in the shadow), with the eye above them
 *            and the sun up. It fades with the distance to the cloud, haze,
 *            a low sun and the eye entering cloud.
 *   HOW      one quad on the cloud top, drawn after the layer, MULTIPLYING
 *            what is there (a tint and a shade on the cloud's own light:
 *            added light cannot show on white). One draw call, three
 *            texture reads a pixel over a few degrees of the picture.
 *   TIERS    Medium and up (Low's one cloud sheet has no top to speak of).
 *   COST     nothing unless the eye is over the layer in daylight. A raw
 *            shader, compiled with the world: nothing links when it first shows.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { DECK_TOP_M, FIELD_SIZE, DETAIL_SIZE, deckShape } from '../world/cloud-deck.js';
import { daylight as daylightOf } from '../world/atmos.js';
import { RING_DEG, FADE_DEG, END_DEG, DEPTH, SHADOW_DARK, antisolarHit, penumbra, gloryStrength } from './glory/optics.js';

/** The switch (the tests compare with it off). */
export const GLORY = { on: true };

/** The silhouette's texture, pixels a side, and the margin left round the aircraft in it. */
const SIL = 128;
const MARGIN = 0.14;
/** The billows' push on the field (cloud-deck.js DETAIL_AMP) and the width of the cloud's edge here. */
const DETAIL_AMP = 0.2;
const EDGE = 0.08;

const VERT = /* glsl */ `
  precision highp float;
  in vec3 position;
  uniform mat4 modelMatrix;
  uniform mat4 viewMatrix;
  uniform mat4 projectionMatrix;
  uniform vec3 cameraPosition;
  uniform vec2 uCentre;   // the quad's middle in the cloud field's own metres
  uniform float uHalf;    // the quad's half-width, metres
  out vec2 vF;
  out vec3 vRay;
  out vec2 vLocal;
  void main() {
    vLocal = position.xz * uHalf;
    vF = uCentre + vLocal;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vRay = wp.xyz - cameraPosition;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMacro;
  uniform sampler2D uDetail;
  uniform sampler2D uShadow;
  uniform vec3 uAnti;      // unit vector away from the sun
  uniform vec3 uGlory;     // the layer's cover, the glory's strength, the shadow's
  uniform vec3 uPlane;     // the aircraft from the quad's middle
  uniform vec3 uRight;     // the aircraft's axes
  uniform vec3 uFwd;
  uniform vec3 uUp;
  uniform vec4 uShape;     // the silhouette: 1 / (its side × grow), its middle (x, z) in the aircraft's frame, the mip level
  in vec2 vF;
  in vec3 vRay;
  in vec2 vLocal;
  out highp vec4 fragColor;
  void main() {
    // The rings' angle: between this pixel's ray and the antisolar direction (a chord: exact enough under 10 degrees, and steady).
    vec3 ray = normalize(vRay);
    float th = length(ray - uAnti) * 57.29578;
    // The shadow's place: back up the sun's ray from this point of the cloud to the aircraft's own plane.
    vec3 q = vec3(vLocal.x, 0.0, vLocal.y) - uPlane;
    float su = dot(uAnti, uUp);
    float t = dot(q, uUp) / (abs(su) < 0.12 ? (su < 0.0 ? -0.12 : 0.12) : su);
    vec3 Q = q - uAnti * t;
    vec2 uv = 0.5 + vec2(dot(Q, uRight) - uShape.y, -(dot(Q, uFwd) - uShape.z)) * uShape.x;
    bool shadowed = uGlory.z > 0.002 && uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0;
    // Most of the quad is neither: nothing read, nothing drawn.
    if (th > ${END_DEG[1].toFixed(2)} && !shadowed) discard;

    // Is there cloud here? The layer's own field at its tops (cloud-deck.js). (Fixed levels: after the branch above there are no derivatives to pick one by.)
    float m = textureLod(uMacro, vF / ${FIELD_SIZE.toFixed(1)}, 0.0).r;
    float b = textureLod(uDetail, vF / ${DETAIL_SIZE.toFixed(1)}, 1.0).r;
    float v = m + (b - 0.5) * ${DETAIL_AMP.toFixed(3)};
    float cover = smoothstep(1.0 - uGlory.x, 1.0 - uGlory.x + ${EDGE.toFixed(3)}, v);
    if (cover <= 0.0) discard;

    vec3 p = 0.5 + 0.5 * cos(6.2831853 * th / vec3(${RING_DEG.map((x) => x.toFixed(3)).join(', ')}));
    float env = exp(-th * th / ${(FADE_DEG * FADE_DEG).toFixed(3)}) * (1.0 - smoothstep(${END_DEG[0].toFixed(2)}, ${END_DEG[1].toFixed(2)}, th));
    vec3 dk = 1.0 - p;
    dk -= min(dk.r, min(dk.g, dk.b));   // only the colour: never a grey ring
    vec3 tint = 1.0 - (uGlory.y * ${DEPTH.toFixed(3)} * env * cover) * dk;

    float sh = 0.0;
    if (shadowed) {
      vec2 e = smoothstep(0.0, 0.06, uv) * smoothstep(1.0, 0.94, uv);
      sh = textureLod(uShadow, uv, uShape.w).a * e.x * e.y * uGlory.z * cover;
    }
    fragColor = vec4(tint * (1.0 - sh), 1.0);
  }
`;

const SIL_VERT = /* glsl */ `
  precision highp float;
  in vec3 position;
  uniform mat4 modelViewMatrix;
  uniform mat4 projectionMatrix;
  void main() {
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SIL_FRAG = /* glsl */ `
  precision highp float;
  out highp vec4 fragColor;
  void main() {
    fragColor = vec4(0.0, 0.0, 0.0, 1.0);
  }
`;

const S = {
  mesh: null,
  mat: null,
  target: null,
  silMat: null,
  silScene: null,
  silCam: null,
  captured: null,
  capturedInside: false,
  recaptureAt: 0,
  captures: 0,
  t: 0,
  side: 12,
  cx: 0,
  cz: 0,
  /** Where the eye was when the rings were last placed, and the scene they are in (seenFrom). */
  eye: new THREE.Vector3(),
  sim: null,
  watched: null,
  state: { on: false, strength: 0, shadow: 0, dist: 0, height: 0, theta: 0, at: [0, 0, 0], shadowAt: [0, 0, 0] },
};
const _sun = new THREE.Vector3();
const _box = new THREE.Box3();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _clear = new THREE.Color();
const _hit = {};
const _hit2 = {};
const _pen = {};
const _shape = { top: 1, body: 0 };
const _eye = [0, 0, 0];
const _s = [0, 0, 0];

function qualityOf(sim) {
  if (!sim || !sim.settings || sim.settings.performanceMode) return 'low';
  // settings.quality is the tier being BUILT: main.js sets qualityBuilt only after the world is up (features/ambient.js).
  return sim.settings.quality || sim.qualityBuilt || 'low';
}

/**
 * Drawn from somewhere else than they were placed for? The features' clock runs only while you fly, and a replay
 * (or the camera going round a wreck) moves the eye all the same: the rings and the shadow of a moment that has
 * passed fade out over the first metres instead of staying behind on the cloud.
 */
function seenFrom(renderer, scene, camera) {
  const flying = !S.sim || S.sim.state === 'flying';
  const away = flying ? 0 : Math.hypot(camera.position.x - scene.position.x - S.eye.x, camera.position.y - scene.position.y - S.eye.y, camera.position.z - scene.position.z - S.eye.z);
  const k = Math.max(0, Math.min(1, 1 - (away - 3) / 40));
  const g = S.mat.uniforms.uGlory.value;
  g.y = S.state.strength * k;
  g.z = S.state.shadow * k;
}

function build(sim, group) {
  S.mesh = null;
  S.sim = sim;
  // A lost and restored WebGL context brings back every texture that has a picture, but not one that was drawn: the silhouette is drawn again.
  const el = sim.renderer && sim.renderer.domElement;
  if (el && S.watched !== el && el.addEventListener) {
    S.watched = el;
    el.addEventListener('webglcontextrestored', () => {
      S.captured = null;
      S.captures = 0;
    });
  }
  S.state.on = false;
  if (qualityOf(sim) === 'low' || !sim.clouds || !sim.clouds.layer) return;
  const deck = sim.clouds.layer;
  if (!S.target) {
    S.target = new THREE.WebGLRenderTarget(SIL, SIL, {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: true,
      depthBuffer: false,
      stencilBuffer: false,
    });
    S.target.texture.name = 'glory-silhouette';
    S.silMat = new THREE.RawShaderMaterial({ vertexShader: SIL_VERT, fragmentShader: SIL_FRAG, glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
    S.silScene = new THREE.Scene();
    S.silScene.overrideMaterial = S.silMat;
    S.silCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  }
  S.captured = null;
  S.mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: {
      uMacro: { value: deck.field.macroTex },
      uDetail: { value: deck.field.detailTex },
      uShadow: { value: S.target.texture },
      uAnti: { value: new THREE.Vector3(0, -1, 0) },
      uGlory: { value: new THREE.Vector3(0, 0, 0) },
      uPlane: { value: new THREE.Vector3() },
      uRight: { value: new THREE.Vector3(1, 0, 0) },
      uFwd: { value: new THREE.Vector3(0, 0, -1) },
      uUp: { value: new THREE.Vector3(0, 1, 0) },
      uShape: { value: new THREE.Vector4(0.1, 0, 0, 0) },
      uCentre: { value: new THREE.Vector2() },
      uHalf: { value: 1 },
    },
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    // What is there, times this: a tint and a shade.
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
  });
  // The field's and the silhouette's textures are not this material's to dispose with the world (main.js disposeWorld reads uniforms).
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1], 3));
  geo.setIndex([0, 2, 1, 0, 3, 2]);
  S.mesh = new THREE.Mesh(geo, S.mat);
  S.mesh.name = 'glory';
  S.mesh.onBeforeRender = seenFrom;
  S.mesh.frustumCulled = false;
  // Straight after the cloud layer's sheets (4.5), so it is the cloud it tints.
  S.mesh.renderOrder = 4.6;
  S.mesh.visible = false;
  group.add(S.mesh);
  // The silhouette's own program, compiled with the world too: one triangle nobody sees.
  const warm = new THREE.Mesh(geo, S.silMat);
  warm.name = 'glory-silhouette-warm';
  warm.visible = false;
  warm.frustumCulled = false;
  group.add(warm);
}

/** The aircraft's planform, from straight above, into the silhouette texture (its alpha). */
function capture(sim, model) {
  const r = sim.renderer;
  const parent = model.parent;
  const at = parent ? parent.children.indexOf(model) : -1;
  _pos.copy(model.position);
  _quat.copy(model.quaternion);
  _scale.copy(model.scale);
  model.position.set(0, 0, 0);
  model.quaternion.identity();
  S.silScene.add(model);
  model.updateMatrixWorld(true);
  _box.setFromObject(model, true);
  if (Number.isFinite(_box.min.x) && Number.isFinite(_box.max.x) && !_box.isEmpty()) {
    const span = Math.max(0.5, _box.max.x - _box.min.x);
    const length = Math.max(0.5, _box.max.z - _box.min.z);
    const side = Math.max(span, length) * (1 + 2 * MARGIN);
    S.side = side;
    S.cx = (_box.min.x + _box.max.x) / 2;
    S.cz = (_box.min.z + _box.max.z) / 2;
    const cam = S.silCam;
    cam.left = -side / 2;
    cam.right = side / 2;
    cam.top = side / 2;
    cam.bottom = -side / 2;
    cam.far = _box.max.y - _box.min.y + 40;
    cam.position.set(S.cx, _box.max.y + 20, S.cz);
    cam.up.set(0, 0, -1);
    cam.lookAt(S.cx, _box.min.y, S.cz);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    const prevTarget = r.getRenderTarget();
    const prevAuto = r.autoClear;
    r.getClearColor(_clear);
    const prevAlpha = r.getClearAlpha();
    const prevShadow = r.shadowMap.enabled;
    try {
      r.shadowMap.enabled = false;
      r.setRenderTarget(S.target);
      r.setClearColor(0x000000, 0);
      r.autoClear = true;
      r.clear(true, false, false);
      r.render(S.silScene, cam);
    } catch (e) {
      console.warn('[glory] could not draw the silhouette', e);
    } finally {
      r.setRenderTarget(prevTarget);
      r.setClearColor(_clear, prevAlpha);
      r.autoClear = prevAuto;
      r.shadowMap.enabled = prevShadow;
    }
  }
  S.silScene.remove(model);
  // Back where it was among its parent's children, not at the end: the draw order is the scene's.
  if (parent) {
    parent.add(model);
    if (at >= 0 && at < parent.children.length - 1) {
      parent.children.pop();
      parent.children.splice(at, 0, model);
    }
  }
  model.position.copy(_pos);
  model.quaternion.copy(_quat);
  model.scale.copy(_scale);
  model.updateMatrixWorld(true);
  S.captured = model;
  S.capturedInside = !!(sim.rig && sim.rig.mode === 'cockpit');
  // A model still arriving (the real skins) is drawn again at 3 s and 10 s, then never.
  S.recaptureAt = S.captures === 0 ? S.t + 3 : S.captures === 1 ? S.t + 7 : 0;
  S.captures++;
}

/** 0 at the cloud's top, 1 from `m` metres over it: nothing here comes or goes in one frame. */
function clear(h, m) {
  const t = Math.min(1, Math.max(0, h / m));
  return t * t * (3 - 2 * t);
}

function tick(sim, dt) {
  const mesh = S.mesh;
  if (!mesh || !mesh.parent) return;
  S.t += dt;
  const st = S.state;
  st.on = false;
  mesh.visible = false;
  const deck = sim.clouds && sim.clouds.layer;
  const w = sim.weather;
  const cam = sim.camera;
  const ac = sim.aircraft;
  if (!GLORY.on || !deck || !w || !cam || deck.deck < 0.02) return;
  w.sunDirection(_sun);
  if (_sun.y < 0.05) return;
  // Above the layer at all? (Its highest tops are DECK_TOP_M.)
  if (cam.position.y < deck.base + (DECK_TOP_M - deck.base) * 0.7) return;

  // The top under the eye's antisolar point: from the top under the eye itself (so it all begins at nothing as the
  // eye comes up out of the cloud, not at full strength where it passes the layer's highest), then the field's own there.
  _eye[0] = cam.position.x;
  _eye[1] = cam.position.y;
  _eye[2] = cam.position.z;
  _s[0] = _sun.x;
  _s[1] = _sun.y;
  _s[2] = _sun.z;
  const span = DECK_TOP_M - deck.base;
  let topY = DECK_TOP_M;
  let tx = _eye[0];
  let tz = _eye[2];
  for (let i = 0; i < 3; i++) {
    deckShape(deck.macroAt(tx, tz), deck.billowAt(tx, tz), 0.9, deck.deck, deck.foot, _shape);
    topY = deck.base + span * Math.min(1, _shape.top);
    const h0 = i < 2 ? antisolarHit(_s, _eye, topY, _hit) : null;
    if (!h0) break;
    tx = h0.x;
    tz = h0.z;
  }
  const hit = antisolarHit(_s, _eye, topY, _hit);
  if (!hit) return;

  const el = Math.asin(Math.min(1, _sun.y)) / (Math.PI / 180);
  const c = w.cond || {};
  const fog = sim.sky && sim.sky.viewFog ? sim.sky.viewFog.density : 0;
  const strength = gloryStrength({
    sunElevDeg: el,
    dist: hit.dist,
    height: hit.height,
    haze: w.wx ? (c.haze || 0) + (c.mist || 0) * 0.5 : 0,
    fogDensity: fog,
    immersion: deck.immersion || 0,
    daylight: daylightOf(el),
  });

  // The aircraft's shadow: where its own antisolar ray meets the same top.
  let shadow = 0;
  let px = 0;
  let pz = 0;
  let py = 0;
  const model = sim.model;
  // (Riding: a passenger in, or a walk through the cabin of, this very aeroplane sees its shadow from the window. Aboard another, not.)
  if (ac && model && (!sim.riding || sim.riding === ac) && ac.pos.y > topY + 1) {
    const inside = !!(sim.rig && sim.rig.mode === 'cockpit');
    if (model !== S.captured) {
      S.captures = 0;
      capture(sim, model);
    } else if ((S.recaptureAt && S.t >= S.recaptureAt) || (S.capturedInside && !inside)) {
      S.recaptureAt = 0;
      capture(sim, model);
    }
    _eye[0] = ac.pos.x;
    _eye[1] = ac.pos.y;
    _eye[2] = ac.pos.z;
    const ph = antisolarHit(_s, _eye, topY, _hit2);
    if (ph) {
      penumbra(ph.dist, S.side, _pen);
      const u = S.mat.uniforms;
      shadow = SHADOW_DARK * _pen.dark * Math.min(1, Math.max(0, el - 3) / 6) * (1 - Math.min(1, (deck.immersion || 0) * 4)) * clear(hit.height, 25) * clear(ph.height, 8);
      if (shadow > 0.004) {
        px = ac.pos.x - hit.x;
        py = ac.pos.y - topY;
        pz = ac.pos.z - hit.z;
        u.uRight.value.set(1, 0, 0).applyQuaternion(ac.quat);
        u.uUp.value.set(0, 1, 0).applyQuaternion(ac.quat);
        u.uFwd.value.set(0, 0, 1).applyQuaternion(ac.quat);
        // The soft shadow is `grow` times the planform's size; the mip level is the blur in the silhouette's own pixels.
        u.uShape.value.set(1 / (S.side * _pen.grow), S.cx, S.cz, Math.log2(Math.max(1, (_pen.blur / _pen.grow / S.side) * SIL)));
        st.shadowAt[0] = ph.x;
        st.shadowAt[1] = topY;
        st.shadowAt[2] = ph.z;
      } else shadow = 0;
    }
  }
  st.strength = strength;
  st.shadow = shadow;
  st.dist = hit.dist;
  st.height = hit.height;
  st.at[0] = hit.x;
  st.at[1] = topY;
  st.at[2] = hit.z;
  S.eye.copy(cam.position);
  if (strength < 0.01 && shadow <= 0) return;

  // The quad: wide enough for the last ring's footprint on the cloud (stretched down-sun by 1/sin of the sun's height) and for the shadow.
  const rings = hit.dist * Math.tan(END_DEG[1] * (Math.PI / 180)) * 1.08;
  let half = strength >= 0.01 ? rings / Math.max(0.08, _sun.y) : 0;
  if (shadow > 0) {
    const sx = st.shadowAt[0] - hit.x;
    const sz = st.shadowAt[2] - hit.z;
    half = Math.max(half, Math.hypot(sx, sz) + S.side * _pen.grow * 1.5 / Math.max(0.12, _sun.y));
  }
  half = Math.min(half, 40000);
  const u = S.mat.uniforms;
  mesh.position.set(hit.x, topY, hit.z);
  mesh.scale.set(half, 1, half);
  u.uHalf.value = half;
  u.uCentre.value.set((((hit.x - deck.ox) % FIELD_SIZE) + FIELD_SIZE) % FIELD_SIZE, (((hit.z - deck.oz) % FIELD_SIZE) + FIELD_SIZE) % FIELD_SIZE);
  u.uAnti.value.set(-_sun.x, -_sun.y, -_sun.z);
  u.uGlory.value.set(deck.deck, strength, shadow);
  u.uPlane.value.set(px, py, pz);
  mesh.visible = true;
  st.on = true;
  st.half = half;
}

registerExtension({
  id: 'glory',
  buildWorld: build,
  update: tick,
});

/** For the tests: the silhouette's render target. */
export function glorySilhouette() {
  return S.target;
}
/** For the tests and the console. */
export function gloryState() {
  return { ...S.state, at: S.state.at.slice(), shadowAt: S.state.shadowAt.slice(), side: S.side, captures: S.captures, capturedInside: S.capturedInside };
}
export function gloryMaterials() {
  return [S.mat, S.silMat].filter(Boolean);
}
if (typeof window !== 'undefined') window.__glory = gloryState;
