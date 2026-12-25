/**
 * The real night sky.
 *
 * The dome's stars were a random field. These are the ones that are there:
 * the Yale Bright Star Catalogue's 9,096 naked-eye stars at their own places,
 * brightnesses and colours; the Milky Way from NASA/Goddard's Deep Star Maps
 * 2020 (the layer with no catalogue stars in it, so nothing is drawn twice);
 * and the moon's own face (NASA SVS, the CGI Moon Kit) on the phase the dome
 * already draws. The sky turns with the hour, the map's latitude and the day
 * of the year, on the same clock as the weather's sun: Polaris stands as
 * high as the latitude, Orion is up on a winter night, the Southern Cross
 * only from the tropics.
 *
 *   KEPT      what the dome did for its drawn stars: a full moon washes the
 *             faint ones out (and now the faint ones first), cloud, haze and
 *             fog hide them, the air near the horizon dims and takes them.
 *   STEADY    a star is a soft round point two to three pixels across,
 *             placed to the fraction of a pixel, so it slides and never
 *             jumps or sparkles when the view turns. No twinkle.
 *   FALLBACK  nothing in the first load. Until the catalogue has come, and
 *             if it never does, the dome draws its old field; the two
 *             cross-fade once (sky.js realStars).
 *   TIERS     Low: the stars. Medium and up: the Milky Way too.
 *   COST      two draw calls at night (one on Low), none by day; both
 *             programs are compiled on the menu (the world group's warm).
 *
 * Files: assets/textures/sky/ (tools/sky/make-sky.py). The sums: ./night-sky/astro.js.
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { siderealTime, skyMatrix, decodeStars, starColour, visibility } from './night-sky/astro.js';

/** Where the files are, from the site's root; `on` false leaves the dome's own field (the tests compare). */
export const NIGHT_SKY = { dir: 'assets/textures/sky/', on: true };

/** Seconds the real stars take to come in over the drawn ones. */
const FADE_S = 2.5;

const S = {
  stars: null, // decodeStars()'s arrays, once fetched
  starGeo: null,
  starMat: null,
  points: null,
  milkyTex: null,
  milkyMat: null,
  milky: null,
  moonTex: null,
  asked: false,
  failed: [],
  fade: 0,
  rot: new THREE.Matrix3(),
  m: new Array(9),
  size: new THREE.Vector2(),
  vis: { limit: 0, gain: 0, milky: 0 },
  moonDir: new THREE.Vector3(0, -1, 0),
};

/*
 * Raw shaders, both: a ShaderMaterial's program is keyed on the scene's lights, so the first night (the
 * airfield's lamps come on) would link these again, in the air. A raw one is the same program day and night.
 */
const STAR_VERT = /* glsl */ `
  precision highp float;
  attribute vec3 position;   // the catalogue's unit vector
  attribute vec4 aStar;      // colour, magnitude
  uniform mat4 projectionMatrix;
  uniform mat4 viewMatrix;
  uniform mat3 uSky;         // catalogue frame to world
  uniform float uLimit;      // the faintest magnitude the sky shows now
  uniform float uGain;
  uniform float uPx;         // a star's width in pixels at magnitude 2 and fainter
  uniform vec3 uMoonDir;     // the moon: nothing shows through its disc, lit or not
  varying vec4 vCol;
  void main() {
    vec3 d = uSky * position;
    float h = d.y;
    // The air: about a quarter of a magnitude for each air mass more than the one overhead.
    float hh = max(h, 0.0);
    float air = 1.0 / (hh + 0.025 * exp(-11.0 * hh));
    float m = aStar.w + 0.25 * (air - 1.0);
    float seen = smoothstep(uLimit + 0.3, uLimit - 0.9, m) * smoothstep(-0.012, 0.01, h);
    // Brightness, pressed together as the eye does: five magnitudes are a factor of twelve here, not a hundred.
    float b = 1.4 * pow(10.0, -0.25 * (m - 2.0)) * uGain * seen;
    if (dot(d, uMoonDir) > 0.99933) b = 0.0;
    // What will not fit in a pixel's brightness goes into the star's width.
    float wide = min(2.4, sqrt(max(1.0, b)));
    vCol = vec4(aStar.rgb * min(b, 1.0), 1.0);
    vec3 v = mat3(viewMatrix[0].xyz, viewMatrix[1].xyz, viewMatrix[2].xyz) * d;
    vec4 p = projectionMatrix * vec4(v * 1000.0, 1.0);
    if (b < 0.004) p = vec4(2.0, 2.0, 2.0, 1.0); // off the screen: nothing to draw
    gl_Position = p;
    gl_PointSize = uPx * wide;
  }
`;

const STAR_FRAG = /* glsl */ `
  precision highp float;
  varying vec4 vCol;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float g = exp(-dot(p, p) * 4.2) - 0.015;
    gl_FragColor = vec4(vCol.rgb * max(g, 0.0), 1.0);
  }
`;

const MILKY_VERT = /* glsl */ `
  precision highp float;
  attribute vec3 position;
  attribute vec2 uv;
  uniform mat4 projectionMatrix;
  uniform mat4 viewMatrix;
  uniform mat3 uSky;
  varying vec2 vUv;
  varying float vH;
  varying vec3 vD;
  void main() {
    vec3 d = uSky * position;
    vUv = uv;
    vH = d.y;
    vD = d;
    vec3 v = mat3(viewMatrix[0].xyz, viewMatrix[1].xyz, viewMatrix[2].xyz) * d;
    gl_Position = projectionMatrix * vec4(v * 1000.0, 1.0);
  }
`;

const MILKY_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMap;
  uniform float uGain;
  uniform vec3 uMoonDir;
  varying vec2 vUv;
  varying float vH;
  varying vec3 vD;
  void main() {
    vec3 t = texture2D(uMap, vUv).rgb;
    // The dark between the star clouds is dark: the picture's faintest levels are its compression's grain, not sky.
    t *= smoothstep(0.03, 0.16, max(t.r, max(t.g, t.b)));
    // Not through the moon's disc (sky.js: 0.036 across the unit sphere, so its edge is at a cosine of 0.99935).
    t *= 1.0 - smoothstep(0.99931, 0.99934, dot(normalize(vD), uMoonDir));
    // The horizon's air takes it well before it takes a bright star.
    gl_FragColor = vec4(t * (uGain * smoothstep(0.0, 0.3, vH)), 1.0);
  }
`;

function qualityOf(sim) {
  if (!sim || !sim.settings || sim.settings.performanceMode) return 'low';
  // settings.quality is the tier being BUILT: main.js sets qualityBuilt only after the world is up (features/ambient.js).
  return sim.settings.quality || sim.qualityBuilt || 'low';
}

/** The stars' geometry from the catalogue (or one hidden star until it has come: the program is the same). */
function starGeometry() {
  const geo = new THREE.BufferGeometry();
  const st = S.stars;
  if (!st) {
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 1]), 3));
    geo.setAttribute('aStar', new THREE.BufferAttribute(new Float32Array([1, 1, 1, 99]), 4));
    return geo;
  }
  const a = new Float32Array(st.n * 4);
  const c = [1, 1, 1];
  for (let i = 0; i < st.n; i++) {
    starColour(st.bv[i], c);
    a[i * 4] = c[0];
    a[i * 4 + 1] = c[1];
    a[i * 4 + 2] = c[2];
    a[i * 4 + 3] = st.mag[i];
  }
  geo.setAttribute('position', new THREE.BufferAttribute(st.pos, 3));
  geo.setAttribute('aStar', new THREE.BufferAttribute(a, 4));
  return geo;
}

/** The celestial sphere as the Milky Way's picture is laid out: its centre is RA 0h, RA grows to the left, north at the top. */
function milkyGeometry() {
  const W = 48;
  const H = 24;
  const pos = new Float32Array((W + 1) * (H + 1) * 3);
  const uv = new Float32Array((W + 1) * (H + 1) * 2);
  const idx = [];
  let k = 0;
  for (let j = 0; j <= H; j++) {
    const dec = (0.5 - j / H) * Math.PI;
    for (let i = 0; i <= W; i++, k++) {
      const ra = (0.5 - i / W) * 2 * Math.PI;
      pos[k * 3] = Math.cos(dec) * Math.cos(ra);
      pos[k * 3 + 1] = Math.cos(dec) * Math.sin(ra);
      pos[k * 3 + 2] = Math.sin(dec);
      uv[k * 2] = i / W;
      uv[k * 2 + 1] = 1 - j / H;
    }
  }
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const a = j * (W + 1) + i;
      idx.push(a, a + 1, a + W + 1, a + 1, a + W + 2, a + W + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  return geo;
}

/** Part of the background: drawn straight after the dome, added to it, under everything else. */
function backdropMaterial(opts) {
  return new THREE.RawShaderMaterial({
    ...opts,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
}

function build(sim, group) {
  S.sim = sim;
  S.starMat = backdropMaterial({
    uniforms: { uSky: { value: S.rot }, uLimit: { value: 0 }, uGain: { value: 0 }, uPx: { value: 5 }, uMoonDir: { value: S.moonDir } },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
  });
  S.starGeo = starGeometry();
  S.points = new THREE.Points(S.starGeo, S.starMat);
  S.points.name = 'night-sky-stars';
  S.points.frustumCulled = false;
  S.points.renderOrder = -998;
  S.points.visible = false;
  group.add(S.points);

  S.milky = null;
  if (qualityOf(sim) !== 'low') {
    S.milkyMat = backdropMaterial({
      uniforms: { uSky: { value: S.rot }, uMap: { value: S.milkyTex || blank() }, uGain: { value: 0 }, uMoonDir: { value: S.moonDir } },
      vertexShader: MILKY_VERT,
      fragmentShader: MILKY_FRAG,
      side: THREE.DoubleSide,
    });
    S.milky = new THREE.Mesh(milkyGeometry(), S.milkyMat);
    S.milky.name = 'night-sky-milky-way';
    S.milky.frustumCulled = false;
    S.milky.renderOrder = -999;
    S.milky.visible = false;
    group.add(S.milky);
  }
  // A new world is a new dome: its moon takes the face again, and its drawn stars the place the real ones have reached.
  if (sim.sky) {
    if (S.moonTex) setMoon(sim.sky);
    sim.sky.realStars = S.stars ? S.fade : 0;
  }
  fetchAll(sim);
}

let BLANK = null;
function blank() {
  if (!BLANK) {
    BLANK = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    BLANK.needsUpdate = true;
  }
  return BLANK;
}

function setMoon(sky) {
  sky.uniforms.uMoonMap.value = S.moonTex;
  sky.uniforms.uMoonFace.value = 1;
}

function fetchAll(sim) {
  if (!NIGHT_SKY.on || typeof fetch !== 'function' || typeof document === 'undefined') return;
  if (!S.asked) {
    S.asked = true;
    fetch(NIGHT_SKY.dir + 'stars.bin')
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((buf) => {
        S.stars = decodeStars(buf);
        if (S.points && S.points.parent) {
          const old = S.points.geometry;
          S.starGeo = starGeometry();
          S.points.geometry = S.starGeo;
          old.dispose();
        }
      })
      .catch((e) => {
        S.failed.push('stars.bin');
        console.warn('[night-sky] the star catalogue did not load; the sky keeps its drawn stars', e);
      });
    const loader = new THREE.TextureLoader();
    loader.load(
      NIGHT_SKY.dir + 'moon.jpg',
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        S.moonTex = tex;
        if (S.sim && S.sim.sky) setMoon(S.sim.sky);
      },
      undefined,
      () => S.failed.push('moon.jpg')
    );
  }
  // The Milky Way only where it is drawn: asked for the first time a world above Low stands.
  if (S.milky && !S.milkyTex && !S.milkyAsked) {
    S.milkyAsked = true;
    new THREE.TextureLoader().load(
      NIGHT_SKY.dir + 'milkyway.jpg',
      (tex) => {
        tex.colorSpace = THREE.NoColorSpace;
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        S.milkyTex = tex;
        if (S.milkyMat) S.milkyMat.uniforms.uMap.value = tex;
      },
      undefined,
      () => S.failed.push('milkyway.jpg')
    );
  }
}

function tick(sim, dt) {
  const sky = sim.sky;
  const w = sim.weather;
  if (!sky || !w || !S.points || !S.points.parent) return;
  S.sim = sim;
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60;
  if (S.stars && NIGHT_SKY.on) S.fade = Math.min(1, S.fade + step / FADE_S);
  else if (!NIGHT_SKY.on) S.fade = Math.max(0, S.fade - step / FADE_S);
  sky.realStars = S.fade;
  if (S.moonTex && sky.uniforms.uMoonMap.value !== S.moonTex) setMoon(sky);

  // What the dome made of the night this frame: darkness, cloud, being in cloud (sky.js update).
  // A "clear" sky still has a sixth of cloud in it, and that is as clear as a night gets: full strength there.
  const night = Math.min(1, sky.uniforms.uMoon.value / CLEAR_NIGHT) * (1 - (sky.veil || 0));
  if (night < 0.004 || S.fade <= 0) {
    S.points.visible = false;
    if (S.milky) S.milky.visible = false;
    return;
  }
  const c = w.cond || {};
  const haze = w.wx ? Math.min(1, (c.haze || 0) + (c.mist || 0) * 0.5) : 0;
  const v = visibility(night, typeof w.moonPhase === 'number' ? w.moonPhase : 1, haze, S.vis);
  skyMatrix(w.latitude, siderealTime(w.dayOfYear, w.hour), S.m);
  const m = S.m;
  S.rot.set(m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7], m[8]);

  // Where the dome's moon is AS SEEN: the dome is a sphere about its own centre, which is not the eye's height,
  // so its moon sits a little off the true direction. The hole in the stars has to be where the disc is drawn.
  {
    const dome = sky.mesh;
    const rad = dome.geometry && dome.geometry.parameters ? (dome.geometry.parameters.radius || 1) * dome.scale.x : 1;
    S.moonDir.copy(sky.uniforms.uSunDir.value).normalize().multiplyScalar(-rad).add(dome.position).sub(sim.camera.position).normalize();
  }
  const u = S.starMat.uniforms;
  u.uLimit.value = v.limit;
  u.uGain.value = v.gain * S.fade;
  // A star's width follows the picture's height, so it is the same share of the view on every screen.
  sim.renderer.getDrawingBufferSize(S.size);
  u.uPx.value = Math.max(6, S.size.y * 0.0075);
  S.points.visible = true;
  if (S.milky) {
    const g = S.milkyTex ? v.milky * S.fade * MILKY_GAIN : 0;
    S.milkyMat.uniforms.uGain.value = g;
    S.milky.visible = g > 0.002;
  }
}

/** The Milky Way's brightest clouds, as a share of full white, on a moonless clear night. */
const MILKY_GAIN = 0.2;
/** The dome's moon/star visibility on a dark night under the clear preset (0.16 cloud: 1 - 0.16 × 0.95). */
const CLEAR_NIGHT = 0.84;

registerExtension({
  id: 'night-sky',
  buildWorld: build,
  update: tick,
  backdrop: tick,
});

/** For the tests and the console. */
export function nightSkyState() {
  return {
    stars: S.stars ? S.stars.n : 0,
    fade: S.fade,
    failed: [...S.failed],
    moon: !!S.moonTex,
    milky: !!S.milkyTex,
    milkyDrawn: !!(S.milky && S.milky.visible),
    starsDrawn: !!(S.points && S.points.visible),
    vis: { ...S.vis },
    sky: [...S.m],
  };
}
/** Its materials (the tests: were they compiled with the world?). */
export function nightSkyMaterials() {
  return [S.starMat, S.milky ? S.milkyMat : null].filter(Boolean);
}
if (typeof window !== 'undefined') window.__nightSky = nightSkyState;
