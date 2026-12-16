/**
 * HD textures (the owner, 2026-12-15: "make graphics better including
 * textures" ... "PLEASE BETTER TEXTURES").
 *
 * Every surface in the game is drawn by render/textures.js at load: canvas
 * noise, no photograph in it. That stays — it is the first load, the offline
 * game, Low quality and the fallback. On Medium, High and Ultra this module
 * lays PHOTOGRAPHS over it: detail maps made from CC0 PBR sets by ambientCG
 * (tools/textures-hd/make-textures.py; assets/textures/hd/), fetched after the
 * menu, never in the first load, and never on Low.
 *
 *   WHAT      the runway and the roads (asphalt: its aggregate, a normal and
 *             a roughness map, so the sun glints off the grain and a wet
 *             runway shines unevenly), the apron and the taxiways (concrete),
 *             stains and slab lines over both; the island (grass, sand, rock
 *             on the cliffs' own faces, the snow); the buildings' walls, the
 *             hangars' cladding and the roofs (concrete, weather streaks, the
 *             windows left clean and given a pane's sheen); the aircraft's
 *             paint (a blotch, scratches and an uneven sheen under the livery,
 *             which is not touched).
 *   HOW       a DETAIL map is a photograph over its own average, halved: the
 *             shader doubles it and multiplies the colour the surface already
 *             has. The paint on the runway, the island's greens, the season's
 *             snow and an airliner's livery are all still the game's own; they
 *             gain the photograph's grain. Laid in WORLD metres (2 m a tile
 *             under your feet, cross-faded to a 16 m tile further off, a 64 m
 *             sheet of stains over that), so slabs join and nothing repeats
 *             the way a tile does.
 *   STEADY    a detail map's average is exactly one half, so its far mipmaps
 *             are flat: from 1,000 m the picture is the one it was, and there
 *             is nothing fine left to shimmer (Reduce flashing, WCAG 2.3.1).
 *             The normal detail fades out by 80 m. Arriving is one slow fade,
 *             once.
 *   FALLBACK  a material is only touched once its textures have LOADED. A
 *             file that does not come (offline, a 404) leaves that group of
 *             surfaces exactly as the first load drew them: never black.
 *   COST      zero bytes in the first load. Medium fetches the 1K set, High
 *             and Ultra the 2K one (manifest.js has the budgets). One or two
 *             texture units a material.
 *
 * Nothing here knows the world's builders: a material is recognised by the
 * procedural texture it wears (the runway's, the grass's, a facade's).
 */
import * as THREE from '../vendor/three.module.js';
import { registerExtension } from '../game/extensions.js';
import { RENDER_ORIGIN } from '../render/render-origin.js';
import { grassTexture, asphaltTexture, runwayTexture, buildingTexture, hangarTexture, roofTexture, airframeNormal } from '../render/textures.js';
import { HD_FILES, HD_DIR, hdTier, hdPath } from './textures-hd/manifest.js';

/** The one switch (the tests turn it off to compare), and another folder to fetch from (the tests: one that is not there). */
export const HD = { on: true, dir: null };

/** Seconds a group takes to fade in once its files are here. */
export const FADE_S = 1.2;

const GROUPS = ['ground', 'terrain', 'built', 'skin'];
/** Which group a kind of surface belongs to, and which channel of its first texture is its detail. */
const KINDS = Object.freeze({
  asphalt: { group: 'ground', ch: 'r' },
  concrete: { group: 'ground', ch: 'g' },
  terrain: { group: 'terrain' },
  wall: { group: 'built', ch: 'r', glass: true },
  clad: { group: 'built', ch: 'r' },
  roof: { group: 'built', ch: 'g' },
  skin: { group: 'skin' },
});
/** A group's textures, as the shader's uHdA and uHdB. */
const GROUP_FILES = Object.freeze({ ground: ['groundA', 'groundN'], terrain: ['grass', 'mix'], built: ['built'], skin: ['skin'] });

let FLAT = null;
/** One grey texel: a detail of exactly one (what a group wears when its files are let go). */
function flat() {
  if (!FLAT) {
    FLAT = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
    FLAT.needsUpdate = true;
  }
  return FLAT;
}

const S = {
  sim: null,
  tier: null,
  gen: 0,
  /** Shared by every dressed material: one write reaches them all. */
  mix: Object.fromEntries(GROUPS.map((g) => [g, { value: 0 }])),
  tex: Object.fromEntries(Object.keys(HD_FILES).map((k) => [k, { value: null }])),
  ready: Object.fromEntries(GROUPS.map((g) => [g, false])),
  dressed: new WeakMap(),
  none: new WeakSet(),
  counts: {},
  fetched: [],
  fetchedAt: [],
  failed: [],
  misses: [],
  dirty: true,
  lastSweep: 0,
  loader: null,
};

/* ------------------------------------------------------------------ *
 * The shaders
 * ------------------------------------------------------------------ */

const VERT_COMMON = `
varying vec3 vHdW;
varying vec3 vHdN;
uniform vec2 uHdO;`;
/*
 * World metres, with the floating origin's shift put back (render-origin.js)
 * — but only its remainder over 1024 m: every tile here divides 1024, so the
 * pattern is where it would be, and the number stays small enough for a
 * millimetre texel.
 */
const VERT_WORLD = `
vec4 hdW = vec4(transformed, 1.0);
vec3 hdN = objectNormal;
#ifdef USE_INSTANCING
hdW = instanceMatrix * hdW;
hdN = mat3(instanceMatrix) * hdN;
#endif
hdW = modelMatrix * hdW;
vHdW = vec3(hdW.x + mod(uHdO.x, 1024.0), hdW.y, hdW.z + mod(uHdO.y, 1024.0));
vHdN = mat3(modelMatrix) * hdN;`;
/** The aircraft's own space: the detail rides with the aeroplane. */
const VERT_LOCAL = `
vHdW = transformed;
vHdN = objectNormal;`;

const FRAG_COMMON = `
varying vec3 vHdW;
varying vec3 vHdN;
uniform sampler2D uHdA;
uniform sampler2D uHdB;
uniform float uHdMix;`;

/*
 * Near, only the 2 m tile is read; far, only the 16 m one; both in the band
 * between (so a frame full of ground at your feet costs three lookups, not
 * five). The lookups are inside branches, so each is given its gradients,
 * worked out before the branch: the mip level is exact on every pixel.
 */
/** The runway, the roads (ch r) and the apron (ch g): grain near, a bigger grain far, stains over both. */
const groundColour = (ch) => `
float hdDist = length(vViewPosition);
vec2 hdUv = vHdW.xz * 0.5;
vec2 hdDx = dFdx(hdUv);
vec2 hdDy = dFdy(hdUv);
float hdNear = 1.0 - smoothstep(14.0, 80.0, hdDist);
float hdFine = 0.5;
vec3 hdNR = vec3(0.5);
if (hdNear > 0.0) {
  hdFine = textureGrad(uHdA, hdUv, hdDx, hdDy).${ch};
  hdNR = textureGrad(uHdB, hdUv, hdDx, hdDy).rgb;
}
if (hdNear < 1.0) hdFine = mix(textureGrad(uHdA, hdUv * 0.125 + vec2(0.37, 0.11), hdDx * 0.125, hdDy * 0.125).${ch}, hdFine, hdNear);
float hdStain = texture2D(uHdA, vHdW.xz * 0.015625 + vec2(0.21, 0.53)).b;
diffuseColor.rgb *= mix(1.0, hdFine * 2.0 * (hdStain * 2.5 - 0.25), uHdMix);`;
const GROUND_ROUGH = `
roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.5 + hdNR.b, uHdMix * hdNear), 0.04, 1.0);`;
/** The asphalt's own relief, in the world's axes (the ground is flat): gone by 80 m, where it would only glitter. */
const GROUND_NORMAL = `
vec2 hdNxy = (hdNR.rg * 2.0 - 1.0) * (1.6 * uHdMix * hdNear);
normal = normalize(normal + (viewMatrix * vec4(hdNxy.x, 0.0, hdNxy.y, 0.0)).xyz);`;

/** The island: grass in colour, sand, rock (on a cliff, laid on the cliff's own face) and snow. */
const terrainColour = (cliffs) => `
float hdDist = length(vViewPosition);
vec2 hdUv = vHdW.xz * 0.5;
vec2 hdDx = dFdx(hdUv);
vec2 hdDy = dFdy(hdUv);
float hdNear = 1.0 - smoothstep(10.0, 70.0, hdDist);
vec3 hdG = vec3(0.5);
vec3 hdM = vec3(0.5);
if (hdNear > 0.0) {
  hdG = textureGrad(uHdA, hdUv, hdDx, hdDy).rgb;
  hdM = textureGrad(uHdB, hdUv, hdDx, hdDy).rgb;
}
if (hdNear < 1.0) {
  vec2 hdUvFar = hdUv * 0.125 + vec2(0.37, 0.11);
  hdG = mix(textureGrad(uHdA, hdUvFar, hdDx * 0.125, hdDy * 0.125).rgb, hdG, hdNear);
  hdM = mix(textureGrad(uHdB, hdUvFar, hdDx * 0.125, hdDy * 0.125).rgb, hdM, hdNear);
}
hdG *= 2.0;
hdM *= 2.0;
float hdRock = hdM.g;${cliffs ? `
float hdSteep = smoothstep(0.86, 0.55, vCliffN.y);
if (hdSteep > 0.0) {
  vec2 hdAw = abs(vCliffN.xz) + 1e-3;
  hdAw /= (hdAw.x + hdAw.y);
  vec2 hdSz = vec2(vHdW.z, vHdW.y) * 0.125;
  vec2 hdSx = vec2(vHdW.x, vHdW.y) * 0.125;
  float hdSide = (textureGrad(uHdB, hdSz, dFdx(hdSz), dFdy(hdSz)).g * hdAw.x + textureGrad(uHdB, hdSx, dFdx(hdSx), dFdy(hdSx)).g * hdAw.y) * 2.0;
  hdRock = mix(hdRock, hdSide, hdSteep);
}` : 'float hdSteep = 0.0;'}
vec3 hdLay = (hdG * vBlend.y + vec3(hdM.r) * vBlend.x + vec3(hdRock) * vBlend.z) / max(vBlend.x + vBlend.y + vBlend.z, 0.001);
// After the season has read the greens (it asks how green a pixel is: a photograph's own yellows would turn the island to autumn).
// A steep face is bare, whatever the map calls it: the rock's detail on the face's own plane.
blended.rgb *= mix(vec3(1.0), mix(hdLay, vec3(hdRock), hdSteep), uHdMix);
`;

/** Walls, cladding (ch r) and roofs (ch g), laid on whichever of the world's planes the face is nearest. */
const builtColour = (ch, glass) => `
vec3 hdAn = abs(normalize(vHdN));
vec2 hdUv = hdAn.y > 0.6 ? vHdW.xz : (hdAn.x > hdAn.z ? vHdW.zy : vHdW.xy);
float hdD = texture2D(uHdA, hdUv * 0.25).${ch} * 2.0 * (0.1 + texture2D(uHdA, hdUv * 0.03125 + vec2(0.37, 0.61)).b * 1.8);
float hdGlass = 0.0;${glass ? `
#ifdef USE_MAP
// The facade's windows are the dark of its own texture: the concrete is not laid over the glass.
hdGlass = (1.0 - smoothstep(0.07, 0.2, dot(sampledDiffuseColor.rgb, vec3(0.3, 0.59, 0.11)))) * step(hdAn.y, 0.6);
#endif` : ''}
diffuseColor.rgb *= mix(1.0, hdD, uHdMix * (1.0 - hdGlass));`;
/** A pane is smoother than the wall round it. */
const BUILT_ROUGH = `
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.3), hdGlass * uHdMix);`;

/** The aircraft's paint: three projections blended by the skin's own normal, so nothing smears round the fuselage. */
const SKIN_COLOUR = `
vec3 hdAn = abs(normalize(vHdN));
hdAn = hdAn * hdAn * hdAn * hdAn;
hdAn /= (hdAn.x + hdAn.y + hdAn.z);
vec3 hdS = (texture2D(uHdA, vHdW.zy * 0.4).rgb * hdAn.x + texture2D(uHdA, vHdW.xz * 0.4).rgb * hdAn.y + texture2D(uHdA, vHdW.xy * 0.4).rgb * hdAn.z) * 2.0;
diffuseColor.rgb *= mix(1.0, hdS.r, uHdMix);`;
const SKIN_ROUGH = `
roughnessFactor = clamp(roughnessFactor * mix(1.0, hdS.g * 0.5 + hdS.b * 0.5, uHdMix), 0.04, 1.0);`;

const A_MAP = '#include <map_fragment>';
const A_ROUGH = '#include <metalnessmap_fragment>';
const A_NORMAL = '#include <normal_fragment_maps>';
const A_TERRAIN = 'float wet = 1.0 - smoothstep(-0.6, 3.2,';
const A_SNOW = 'blended.rgb = mix(blended.rgb, snowCol, snow);';

/** Put `add` after (or before) `anchor`; a miss is remembered (the tests read it) and changes nothing. */
function splice(src, anchor, add, kind, before = false) {
  const i = src.indexOf(anchor);
  if (i < 0) {
    S.misses.push(`${kind}: ${anchor}`);
    return src;
  }
  return before ? src.slice(0, i) + add + '\n' + src.slice(i) : src.slice(0, i + anchor.length) + add + src.slice(i + anchor.length);
}

function patch(shader, kind) {
  const K = KINDS[kind];
  const files = GROUP_FILES[K.group];
  shader.uniforms.uHdA = S.tex[files[0]];
  shader.uniforms.uHdB = S.tex[files[1] || files[0]];
  shader.uniforms.uHdMix = S.mix[K.group];
  shader.uniforms.uHdO = RENDER_ORIGIN;
  let v = shader.vertexShader;
  let f = shader.fragmentShader;
  v = splice(v, '#include <common>', VERT_COMMON, kind);
  v = splice(v, '#include <project_vertex>', kind === 'skin' ? VERT_LOCAL : VERT_WORLD, kind);
  f = splice(f, '#include <common>', FRAG_COMMON, kind);
  if (K.group === 'ground') {
    f = splice(f, A_MAP, groundColour(K.ch), kind);
    f = splice(f, A_ROUGH, GROUND_ROUGH, kind, true);
    f = splice(f, A_NORMAL, GROUND_NORMAL, kind);
  } else if (kind === 'terrain') {
    f = splice(f, A_TERRAIN, terrainColour(f.includes('vCliffN')), kind, true);
    if (f.includes(A_SNOW)) f = f.replace(A_SNOW, 'blended.rgb = mix(blended.rgb, snowCol * mix(1.0, hdM.b, uHdMix), snow);');
    else S.misses.push('terrain: snow');
  } else if (K.group === 'built') {
    f = splice(f, A_MAP, builtColour(K.ch, !!K.glass), kind);
    if (K.glass) f = splice(f, A_ROUGH, BUILT_ROUGH, kind, true);
  } else {
    f = splice(f, A_MAP, SKIN_COLOUR, kind);
    f = splice(f, A_ROUGH, SKIN_ROUGH, kind, true);
  }
  shader.vertexShader = v;
  shader.fragmentShader = f;
}

/* ------------------------------------------------------------------ *
 * Which material is what
 * ------------------------------------------------------------------ */

/** The procedural textures the world's builders hand out (cached there: these calls draw nothing new but one spare facade). */
function sources() {
  const src = (t) => (t && t.source) || null;
  return {
    grass: src(grassTexture()),
    asphalt: src(asphaltTexture()),
    runway: src(runwayTexture()),
    walls: new Set([0, 1, 2, 3].map((v) => src(buildingTexture(v)))),
    hangar: src(hangarTexture()),
    roof: src(roofTexture()),
    skin: src(airframeNormal()),
  };
}

/** What a material is, by the texture it wears; null if it is none of ours. */
export function kindOf(mat, src) {
  if (!mat || !mat.isMeshStandardMaterial) return null;
  const m = mat.map && mat.map.source;
  if (m) {
    if (m === src.grass && mat.normalMap) return 'terrain';
    if (m === src.runway) return 'asphalt';
    if (m === src.asphalt) return mat.userData && mat.userData.surface && mat.userData.surface.kind === 'wet' ? 'concrete' : 'asphalt';
    if (src.walls.has(m)) return 'wall';
    if (m === src.hangar) return 'clad';
    if (m === src.roof) return 'roof';
  }
  const n = mat.normalMap;
  if (n && (n.source === src.skin || n.name === 'airframe relief (detail)')) return 'skin';
  return null;
}

function dress(mat, kind) {
  const prev = mat.onBeforeCompile;
  const prevKey = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (shader, renderer) {
    prev.call(this, shader, renderer);
    patch(shader, kind);
  };
  mat.customProgramCacheKey = function () {
    return prevKey.call(this) + '|hd:' + kind;
  };
  mat.needsUpdate = true;
  S.dressed.set(mat, kind);
  S.counts[kind] = (S.counts[kind] || 0) + 1;
}

/** Find the surfaces of this world (and the aircraft in it) whose textures are here, and dress them. */
function sweep(sim) {
  S.dirty = false;
  S.lastSweep = now();
  if (!sim || !sim.scene || !S.tier || !GROUPS.some((g) => S.ready[g])) return 0;
  const src = sources();
  let n = 0;
  const one = (mat) => {
    if (!mat || S.dressed.has(mat) || S.none.has(mat)) return;
    const kind = kindOf(mat, src);
    if (!kind) {
      // An aeroplane's skin gets its relief a moment after it is built (aircraft/plane-depth.js): only what has no texture to tell by is final.
      if (mat.map || !mat.isMeshStandardMaterial) S.none.add(mat);
      return;
    }
    if (!S.ready[KINDS[kind].group]) return;
    dress(mat, kind);
    n++;
  };
  sim.scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (Array.isArray(m)) m.forEach(one);
    else one(m);
  });
  return n;
}

/* ------------------------------------------------------------------ *
 * Fetching
 * ------------------------------------------------------------------ */

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
/** When this module arrived, and what the game was showing then (the tests: the menu, on the player's path). */
const ARRIVED = { at: now(), state: typeof window !== 'undefined' && window.__sim ? window.__sim.state : null };

function canLoad() {
  return typeof document !== 'undefined' && typeof Image !== 'undefined';
}

/** The quality the world was built at (performance mode counts as Low: it is for the slow machines). */
function qualityOf(sim) {
  if (!sim || !sim.settings) return 'low';
  if (sim.settings.performanceMode) return 'low';
  return sim.qualityBuilt || sim.settings.quality || 'low';
}

function prepare(tex, sim) {
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  // Sharper at a glancing angle (a runway is nothing else); half as far on Medium, where the lookups are the cost.
  const cap = S.tier === '2k' ? 8 : 4;
  let aniso = cap;
  try {
    aniso = Math.min(cap, sim.renderer.capabilities.getMaxAnisotropy());
  } catch (e) {
    aniso = 4;
  }
  tex.anisotropy = Math.max(1, aniso);
  tex.needsUpdate = true;
  return tex;
}

/** Let a group's photographs go: the shader reads one grey texel (a detail of exactly one) with the mix at nought. */
function release(group) {
  S.ready[group] = false;
  S.mix[group].value = 0;
  for (const key of GROUP_FILES[group]) {
    const t = S.tex[key].value;
    S.tex[key].value = flat();
    if (t && t !== FLAT) t.dispose();
  }
}

/** Fetch the tier's files; each group is switched on when all of ITS files have come. */
function fetchTier(sim, tier) {
  const gen = ++S.gen;
  S.tier = tier;
  for (const g of GROUPS) release(g);
  if (!tier || !canLoad()) return;
  if (!S.loader) S.loader = new THREE.TextureLoader();
  for (const group of GROUPS) {
    const keys = GROUP_FILES[group];
    const got = {};
    let left = keys.length;
    let bad = false;
    for (const key of keys) {
      const url = HD.dir ? hdPath(key, tier).replace(HD_DIR, HD.dir) : hdPath(key, tier);
      S.fetched.push(url);
      S.fetchedAt.push(now());
      S.loader.load(
        url,
        (tex) => {
          if (gen !== S.gen || bad) {
            tex.dispose();
            return;
          }
          got[key] = prepare(tex, sim);
          if (--left > 0) return;
          for (const k of keys) S.tex[k].value = got[k];
          S.ready[group] = true;
          S.dirty = true;
        },
        undefined,
        () => {
          // Not there: this group stays as the first load drew it.
          bad = true;
          S.failed.push(url);
          for (const k of Object.keys(got)) got[k].dispose();
          if (gen === S.gen) console.warn(`[textures-hd] ${url} did not load; the ${group} keeps its drawn textures`);
        }
      );
    }
  }
}

/** Follow the quality: called every frame, does something only when it changed. */
function follow(sim) {
  const tier = HD.on ? hdTier(qualityOf(sim)) : null;
  if (tier !== S.tier) fetchTier(sim, tier);
}

function tick(sim, dt) {
  S.sim = sim;
  follow(sim);
  if (!S.tier) return;
  if (S.dirty || now() - S.lastSweep > 2000) sweep(sim);
  const step = (Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.1) : 1 / 60) / FADE_S;
  for (const g of GROUPS) {
    const m = S.mix[g];
    if (S.ready[g] && m.value < 1) m.value = Math.min(1, m.value + step);
  }
}

registerExtension({
  id: 'textures-hd',
  buildWorld(sim) {
    S.sim = sim;
    S.dirty = true;
    follow(sim);
  },
  startMode() {
    S.dirty = true;
  },
  update: tick,
  backdrop: tick,
});

/* ------------------------------------------------------------------ *
 * For the tests and the console
 * ------------------------------------------------------------------ */

export function hdState() {
  return {
    on: HD.on,
    tier: S.tier,
    ready: { ...S.ready },
    mix: Object.fromEntries(GROUPS.map((g) => [g, S.mix[g].value])),
    dressed: { ...S.counts },
    fetched: [...S.fetched],
    firstFetchAt: S.fetchedAt.length ? S.fetchedAt[0] : null,
    arrived: { ...ARRIVED },
    failed: [...S.failed],
    misses: [...S.misses],
  };
}

/** Sweep now (a test that has just built something). Returns how many materials were dressed. */
export function hdSweep(sim = S.sim) {
  return sweep(sim);
}

/** Jump the fade to its end, or to `to` (a test that compares pictures: 0 is the drawn textures alone). */
export function hdSettle(to = 1) {
  for (const g of GROUPS) if (S.ready[g]) S.mix[g].value = to;
}

/** Fetch again from nothing (a test that has changed HD.on or the files' folder). */
export function hdReload(sim = S.sim) {
  S.tier = undefined;
  follow(sim);
}

/** Is this material dressed, and as what? */
export function hdKind(mat) {
  return S.dressed.get(mat) || null;
}

/** For the node test: the shader patch itself and what it looks for. */
export const HD_INTERNALS = Object.freeze({ patch, KINDS, GROUP_FILES, anchors: Object.freeze({ A_MAP, A_ROUGH, A_NORMAL, A_TERRAIN, A_SNOW }) });
