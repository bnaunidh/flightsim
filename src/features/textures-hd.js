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
 *   DRAWN     round 2, in the shaders, fetching nothing: the aircraft's
 *             panel seams, rivets and sheet-to-sheet sheen (every painted
 *             type, the modelled airliners by their materials' names); the
 *             rubber at both ends of every runway; oil on every stand; the
 *             terminal's curtain wall as panes in aluminium frames; and the
 *             land's slow shades from the air (dry grass, scrub, darker
 *             slopes).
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
import { airportLayout } from '../world/airport-layout.js';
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
  runway: { group: 'ground', ch: 'r', rubber: true },
  concrete: { group: 'ground', ch: 'g', oil: true },
  terrain: { group: 'terrain' },
  wall: { group: 'built', ch: 'r', glass: true },
  clad: { group: 'built', ch: 'r' },
  roof: { group: 'built', ch: 'g' },
  glass: { group: 'built', panes: true },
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

let FLAT0 = null;
/** One black texel: no oil. */
function flat0() {
  if (!FLAT0) {
    FLAT0 = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    FLAT0.needsUpdate = true;
  }
  return FLAT0;
}

const S = {
  sim: null,
  tier: null,
  gen: 0,
  /** Shared by every dressed material: one write reaches them all. */
  mix: Object.fromEntries(GROUPS.map((g) => [g, { value: 0 }])),
  tex: Object.fromEntries(Object.keys(HD_FILES).map((k) => [k, { value: null }])),
  ready: Object.fromEntries(GROUPS.map((g) => [g, false])),
  /** The stands' oil: a small map of the aprons and where it lies (x0, z0, 1/width, 1/depth). */
  oil: { tex: { value: null }, rect: { value: new THREE.Vector4(0, 0, 0, 0) }, stands: 0 },
  dressed: new WeakMap(),
  none: new WeakSet(),
  counts: {},
  fetched: [],
  fetchedAt: [],
  failed: [],
  misses: [],
  /** Shaders that already wore the detail when a second dressing reached them (left as they were). */
  twice: 0,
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
// In metres whatever the part's own scale is (a real model's nodes are scaled): the panels are the same size on every type.
vHdW = transformed * vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));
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
/*
 * RUBBER, at each end of every runway. The drawn runway has its tyre marks;
 * these are the deposits over them: where the main wheels meet the ground,
 * a few metres either side of the centreline from the aiming point on, laid
 * down in long streaks (the photograph's stains, pulled out sixty to one
 * along the runway), blackest in the first third and worn thin by the middle.
 * In the runway's own texture space, so every runway of every map has them
 * at both ends, whichever way it lies. Rubber is smoother than the asphalt.
 */
const RUNWAY_RUBBER = `
float hdRub = 0.0;
#ifdef USE_MAP
{
  float hdEnd = min(vMapUv.y, 1.0 - vMapUv.y);
  float hdZone = smoothstep(0.035, 0.1, hdEnd) * (1.0 - smoothstep(0.17, 0.36, hdEnd));
  float hdOff = abs(vMapUv.x - 0.5) * 2.0;
  float hdTrack = exp(-pow((hdOff - 0.2) / 0.13, 2.0)) + 0.45 * exp(-pow(hdOff / 0.07, 2.0));
  vec2 hdRu = vec2(vMapUv.x * 13.0, vMapUv.y * 37.0);
  float hdStreak = texture2D(uHdA, hdRu).b * 0.6 + texture2D(uHdA, hdRu * vec2(2.7, 0.31) + vec2(0.4, 0.7)).b * 0.4;
  hdRub = hdZone * min(hdTrack, 1.0) * smoothstep(0.4, 0.62, hdStreak + hdTrack * 0.1);
  diffuseColor.rgb *= 1.0 - 0.5 * hdRub * uHdMix;
}
#endif`;
const RUBBER_ROUGH = `
roughnessFactor *= 1.0 - 0.22 * hdRub * uHdMix;`;
/*
 * OIL AND HYDRAULIC FLUID, on every stand. Where an aeroplane parks day after
 * day the concrete is marked: under each engine, under the nose gear and the
 * main gear, under the APU at the tail, and a trail of drips up the lead-in
 * line. standStains() draws them once a world into a small map of the aprons
 * (a metre or so a texel: soft blots, nothing fine), from the layout's own
 * stands; here it is read once, broken up by the photograph's stains, and
 * darkens and smooths the concrete.
 */
const STAND_OIL = `
vec2 hdOuv = (vHdW.xz + (uHdO - mod(uHdO, 1024.0)) - uHdSR.xy) * uHdSR.zw;
float hdOil = texture2D(uHdS, hdOuv).r * step(0.0, hdOuv.x) * step(hdOuv.x, 1.0) * step(0.0, hdOuv.y) * step(hdOuv.y, 1.0);
hdOil = clamp(hdOil * (0.35 + 1.3 * hdStain) * (0.6 + 0.8 * hdFine), 0.0, 1.0);
diffuseColor.rgb *= 1.0 - 0.68 * hdOil * uHdMix;`;
const OIL_ROUGH = `
roughnessFactor *= 1.0 - 0.35 * hdOil * uHdMix;`;
const GROUND_ROUGH = `
roughnessFactor = clamp(roughnessFactor * mix(1.0, 0.5 + hdNR.b, uHdMix * hdNear), 0.04, 1.0);`;
/** The asphalt's own relief, in the world's axes (the ground is flat): gone by 80 m, where it would only glitter. */
const GROUND_NORMAL = `
vec2 hdNxy = (hdNR.rg * 2.0 - 1.0) * (1.6 * uHdMix * hdNear);
normal = normalize(normal + (viewMatrix * vec4(hdNxy.x, 0.0, hdNxy.y, 0.0)).xyz);`;

/*
 * FROM THE AIR (300-1,500 m) the island was a few flat greens. Three slow
 * layers of the terrain's own noise, in world metres, none finer than tens of
 * metres (nothing here can shimmer):
 *   light     the whole island a little lighter and darker over kilometres;
 *   dry       where the grass has gone straw-coloured, patches 300-800 m across;
 *   scrub     darker, olive thickets with a soft edge, 60-200 m across, and
 *             thicker in the hollows than on the open ground;
 *   slopes    a hillside is darker than the flat beside it (the hollow's
 *             shade, the heather): the relief reads before the sun does it.
 * Only the green is touched by dry and scrub (sand and rock keep theirs).
 */
const MACRO = `
float hdMa = texture2D(uSplat, vHdW.xz / 3100.0 + vec2(0.31, 0.07)).r;
float hdMb = texture2D(uSplat, vHdW.xz / 870.0 + vec2(0.63, 0.17)).r;
float hdMc = texture2D(uSplat, vHdW.xz / 230.0 + vec2(0.11, 0.83)).r;
float hdGreen = vBlend.y / max(vBlend.x + vBlend.y + vBlend.z, 0.001);
float hdDry = smoothstep(0.5, 0.8, hdMb) * hdGreen;
float hdScrub = smoothstep(0.52, 0.66, hdMc * 0.62 + (1.0 - hdMb) * 0.38) * hdGreen;
vec3 hdMac = vec3(mix(0.8, 1.2, hdMa));
hdMac *= mix(vec3(1.0), vec3(1.22, 1.08, 0.72), hdDry * 0.65);
hdMac *= mix(vec3(1.0), vec3(0.62, 0.74, 0.58), hdScrub * 0.85);
#ifdef HD_CLIFFS
hdMac *= mix(1.0, 0.76, smoothstep(0.015, 0.22, 1.0 - vCliffN.y));
#endif
blended.rgb *= mix(vec3(1.0), hdMac, uHdMix);`;

/** The island: grass in colour, sand, rock (on a cliff, laid on the cliff's own face) and snow. */
const terrainColour = (cliffs) => `${cliffs ? '\n#define HD_CLIFFS' : ''}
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
${MACRO}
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
/*
 * THE TERMINAL'S CURTAIN WALL. One flat sheet reflects the sky as one flat
 * colour, which is what it looked like. A real one is hundreds of panes, no
 * two set quite true: each reflects a slightly different piece of sky, and
 * that patchwork is what says "glass" from across the apron. So: panes of
 * PANE_M in the world's metres along the wall and up it, each with its own
 * small tilt (a constant per pane: nothing moves), a shade of its own, and a
 * light aluminium frame between them, drawn as the aircraft's seams are (never thinner
 * than a pixel and a half, faded out before the grid is finer than a few
 * pixels, where the wall goes back to one sheet).
 */
export const PANE_M = 2;
const GLASS_COLOUR = `
vec3 hdWn = normalize(vHdN);
float hdWall = step(abs(hdWn.y), 0.5);
vec2 hdPp = vec2((abs(hdWn.x) > abs(hdWn.z) ? vHdW.z : vHdW.x), vHdW.y) / ${PANE_M.toFixed(1)};
vec2 hdPf = fwidth(hdPp);
float hdPfar = (1.0 - smoothstep(0.12, 0.35, max(hdPf.x, hdPf.y))) * hdWall;
vec2 hdPid = floor(hdPp);
vec2 hdPh = fract(sin(vec2(dot(hdPid, vec2(12.9898, 78.233)), dot(hdPid, vec2(39.346, 11.135)))) * 43758.5453) - 0.5;
vec2 hdPg = 0.5 - abs(fract(hdPp) - 0.5);
vec2 hdPw = max(vec2(0.012), hdPf * 0.75);
vec2 hdPl = (1.0 - smoothstep(hdPw * 0.5, hdPw * 1.5, hdPg)) * clamp(vec2(0.012) / max(hdPf * 0.75, vec2(1e-5)), 0.5, 1.0);
float hdGasket = max(hdPl.x, hdPl.y) * hdPfar;
diffuseColor.rgb *= mix(1.0, 1.0 + hdPh.x * 0.5 * hdPfar, uHdMix);
// The frame between panes: aluminium, lighter than the glass it holds.
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.45, 0.47), 0.75 * hdGasket * uHdMix);`;
const GLASS_ROUGH = `
roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.6), hdGasket * uHdMix);`;
const GLASS_NORMAL = `
vec3 hdTilt = (normalize(vec3(-hdWn.z, 0.0, hdWn.x) + 1e-5) * hdPh.x + vec3(0.0, 1.0, 0.0) * hdPh.y) * (0.1 * hdPfar * uHdMix);
normal = normalize(normal + (viewMatrix * vec4(hdTilt, 0.0)).xyz);`;
/** A pane is smoother than the wall round it. */
const BUILT_ROUGH = `
roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.3), hdGlass * uHdMix);`;

/*
 * The aircraft's skin.
 *
 * THE PHOTOGRAPH: a paint blotch, scratches and an uneven sheen, three
 * projections blended by the skin's own normal so nothing smears round the
 * fuselage.
 *
 * THE PANELS, drawn here and not fetched: an aeroplane is sheets riveted to
 * frames, and from the chase camera that is what reads — a seam round the
 * fuselage every PANEL_M, seams along it, and each sheet catching the light a
 * little differently from its neighbour. The seams are the planes of a grid in
 * the part's own space (so they are rings round a fuselage and chords across a
 * wing whichever way the model was drawn), each left out where the skin faces
 * along it (a plane cutting a nose cap is a band, not a line).
 *
 * STEADY: a seam is never drawn thinner than a pixel and a half; further off
 * it fades instead (to SEAM_FAR of its ink by a chase camera's distance), and
 * it is gone before the grid is finer than a few pixels: nothing to crawl.
 * The groove's normal and the rivets are only there close up, where they are
 * several pixels wide.
 */
export const PANEL_M = 1.25;
export const SEAM_FAR = 0.6;
const SKIN_COLOUR = `
vec3 hdN1 = normalize(vHdN);
vec3 hdAn = hdN1 * hdN1;
vec3 hdTri = hdAn * hdAn;
hdTri /= (hdTri.x + hdTri.y + hdTri.z);
vec3 hdS = (texture2D(uHdA, vHdW.zy * 0.4).rgb * hdTri.x + texture2D(uHdA, vHdW.xz * 0.4).rgb * hdTri.y + texture2D(uHdA, vHdW.xy * 0.4).rgb * hdTri.z) * 2.0;
// The panel grid, in panels.
vec3 hdP = vHdW / ${PANEL_M.toFixed(2)} + vec3(0.13, 0.37, 0.71);
vec3 hdFw = fwidth(hdP);
vec3 hdGap = 0.5 - abs(fract(hdP) - 0.5);
vec3 hdHalf = max(vec3(0.005), hdFw * 0.75);
vec3 hdLine = 1.0 - smoothstep(hdHalf * 0.5, hdHalf * 1.5, hdGap);
vec3 hdInk = clamp(vec3(0.005) / max(hdFw * 0.75, vec3(1e-5)), ${SEAM_FAR.toFixed(2)}, 1.0) * (1.0 - smoothstep(0.12, 0.3, hdFw));
vec3 hdSee = smoothstep(0.2, 0.65, 1.0 - hdAn);
vec3 hdL3 = hdLine * hdInk * hdSee;
float hdSeam = max(hdL3.x, max(hdL3.y, hdL3.z));
// Rivets: a row each side of a seam, a few centimetres apart; only where one is more than a pixel across.
vec3 hdRow = (1.0 - smoothstep(0.004, 0.008, abs(hdGap - 0.032))) * hdSee * (1.0 - smoothstep(0.0015, 0.004, hdFw));
vec3 hdDot = 1.0 - smoothstep(0.1, 0.22, abs(fract(hdP * 31.0) - 0.5));
float hdRivet = max(hdRow.x * max(hdDot.y * hdSee.y, hdDot.z * hdSee.z), max(hdRow.y * max(hdDot.x * hdSee.x, hdDot.z * hdSee.z), hdRow.z * max(hdDot.x * hdSee.x, hdDot.y * hdSee.y)));
// Each sheet its own: one number a panel, from the two axes the skin does not face.
vec3 hdId = floor(hdP);
vec3 hdH3 = fract(sin(vec3(dot(hdId.yz, vec2(12.9898, 78.233)), dot(hdId.xz, vec2(39.346, 11.135)), dot(hdId.xy, vec2(73.156, 52.235)))) * 43758.5453);
float hdSheet = (dot(hdH3, hdTri) - 0.5) * (1.0 - smoothstep(0.1, 0.28, max(hdFw.x, max(hdFw.y, hdFw.z))));
diffuseColor.rgb *= mix(1.0, hdS.r * (1.0 + hdSheet * 0.07) * (1.0 - 0.42 * hdSeam) * (1.0 - 0.3 * hdRivet), uHdMix);`;
const SKIN_ROUGH = `
roughnessFactor = clamp(roughnessFactor * mix(1.0, (hdS.g * 0.5 + hdS.b * 0.5) * (1.0 + hdSheet * 0.5) + 0.5 * hdSeam, uHdMix), 0.04, 1.0);`;
/** The groove and the rivet heads, as a bump from the picture's own slope: close up only (a seam three pixels wide or more). */
const SKIN_NORMAL = `
float hdNearSkin = (1.0 - smoothstep(0.004, 0.012, max(hdFw.x, max(hdFw.y, hdFw.z)))) * uHdMix;
if (hdNearSkin > 0.0) {
  float hdH = (hdRivet * 0.5 - hdSeam) * hdNearSkin;
  vec3 hdSx = dFdx(-vViewPosition);
  vec3 hdSy = dFdy(-vViewPosition);
  vec3 hdR1 = cross(hdSy, normal);
  vec3 hdR2 = cross(normal, hdSx);
  float hdDet = dot(hdSx, hdR1);
  vec3 hdGr = sign(hdDet) * (dFdx(hdH) * hdR1 + dFdy(hdH) * hdR2);
  normal = normalize(abs(hdDet) * normal - 0.004 * hdGr);
}`;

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
  // Once a shader: a material cloned from a dressed one (aircraft/real-detail.js's "+detail" maps)
  // carries the first patch in its own onBeforeCompile, and is then found and dressed again.
  if (shader.vertexShader.includes('varying vec3 vHdW;')) {
    S.twice++;
    return;
  }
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
    f = splice(f, A_MAP, groundColour(K.ch) + (K.rubber ? RUNWAY_RUBBER : '') + (K.oil ? STAND_OIL : ''), kind);
    f = splice(f, A_ROUGH, GROUND_ROUGH + (K.rubber ? RUBBER_ROUGH : '') + (K.oil ? OIL_ROUGH : ''), kind, true);
    if (K.oil) {
      if (!S.oil.tex.value) S.oil.tex.value = flat0();
      shader.uniforms.uHdS = S.oil.tex;
      shader.uniforms.uHdSR = S.oil.rect;
      f = f.replace('uniform float uHdMix;', 'uniform float uHdMix;\nuniform sampler2D uHdS;\nuniform vec4 uHdSR;\nuniform vec2 uHdO;');
    }
    f = splice(f, A_NORMAL, GROUND_NORMAL, kind);
  } else if (kind === 'terrain') {
    f = splice(f, A_TERRAIN, terrainColour(f.includes('vCliffN')), kind, true);
    if (f.includes(A_SNOW)) f = f.replace(A_SNOW, 'blended.rgb = mix(blended.rgb, snowCol * mix(1.0, hdM.b, uHdMix), snow);');
    else S.misses.push('terrain: snow');
  } else if (K.panes) {
    f = splice(f, A_MAP, GLASS_COLOUR, kind);
    f = splice(f, A_ROUGH, GLASS_ROUGH, kind, true);
    f = splice(f, A_NORMAL, GLASS_NORMAL, kind);
  } else if (K.group === 'built') {
    f = splice(f, A_MAP, builtColour(K.ch, !!K.glass), kind);
    if (K.glass) f = splice(f, A_ROUGH, BUILT_ROUGH, kind, true);
  } else {
    f = splice(f, A_MAP, SKIN_COLOUR, kind);
    f = splice(f, A_ROUGH, SKIN_ROUGH, kind, true);
    f = splice(f, A_NORMAL, SKIN_NORMAL, kind);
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

const SKIN_NAMES = /^(Real_livery|Airliner_livery|Airliner_cowl|Aircraft_(skin|wing|tail|livery_tail))(\+detail)?$/;
/** What a material is, by the texture it wears; null if it is none of ours. */
export function kindOf(mat, src) {
  if (!mat || !mat.isMeshStandardMaterial) return null;
  const m = mat.map && mat.map.source;
  if (m) {
    if (m === src.grass && mat.normalMap) return 'terrain';
    if (m === src.runway) return 'runway';
    if (m === src.asphalt) return mat.userData && mat.userData.surface && mat.userData.surface.kind === 'wet' ? 'concrete' : 'asphalt';
    if (src.walls.has(m)) return 'wall';
    if (m === src.hangar) return 'clad';
    if (m === src.roof) return 'roof';
  }
  // The terminal's curtain wall: glass (render/surfaces.js) that wears a picture and is not see-through.
  if (m && !mat.transparent && mat.userData && mat.userData.surface && mat.userData.surface.kind === 'glass') return 'glass';
  const n = mat.normalMap;
  if (n && (n.source === src.skin || n.name === 'airframe relief (detail)')) return 'skin';
  // The modelled aircraft's painted parts, by the names their materials carry (aircraft/real-models.js and the Blender fleet).
  if (mat.map && SKIN_NAMES.test(mat.name || '')) return 'skin';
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
  if (!sim || !sim.scene || !S.tier) return 0;
  const src = sources();
  let n = 0;
  const one = (mat) => {
    if (!mat || S.dressed.has(mat) || S.none.has(mat)) return;
    const kind = kindOf(mat, src);
    if (!kind) {
      // An aeroplane's skin gets its relief a moment after it is built (aircraft/plane-depth.js): only what has no texture to tell by is final.
      if (!mat.isMeshStandardMaterial) S.none.add(mat);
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
 * The stands' oil
 * ------------------------------------------------------------------ */

/** A repeatable 0..1 from a number. */
function rnd(n) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Where the oil lies on one stand: blots as { x, z, r (m), a (0..1) }, from
 * the nose (noseX, noseZ) back to the stand's middle and on to the tail.
 */
export function standBlots(st, seed = 1) {
  const dx = st.x - st.noseX;
  const dz = st.z - st.noseZ;
  const half = Math.hypot(dx, dz) || 1;
  const ax = dx / half;
  const az = dz / half;
  // Across the stand (to the aeroplane's right).
  const rx = -az;
  const rz = ax;
  const heavy = st.size === 'heavy';
  const light = st.size === 'light' || st.size === 'ga';
  const len = half * 2;
  const eng = heavy ? 9.5 : light ? 0 : 5.7;
  const gear = heavy ? 5.5 : light ? 1.4 : 3.8;
  const out = [];
  const at = (along, across, r, a) => out.push({ x: st.noseX + ax * along + rx * across, z: st.noseZ + az * along + rz * across, r, a });
  const k = (i) => rnd(seed * 17.3 + i);
  // Nose gear, main gear, engines (a light aeroplane has one, on the nose), APU.
  at(len * 0.1, 0, heavy ? 1.6 : 1.1, 0.55 + 0.3 * k(1));
  at(len * 0.46, -gear, heavy ? 2.4 : 1.5, 0.5 + 0.3 * k(2));
  at(len * 0.46, gear, heavy ? 2.4 : 1.5, 0.5 + 0.3 * k(3));
  if (eng) {
    at(len * 0.36, -eng, heavy ? 3.2 : 2.3, 0.7 + 0.3 * k(4));
    at(len * 0.36, eng, heavy ? 3.2 : 2.3, 0.7 + 0.3 * k(5));
    if (heavy) {
      at(len * 0.44, -eng * 1.9, 2.6, 0.5 + 0.3 * k(6));
      at(len * 0.44, eng * 1.9, 2.6, 0.5 + 0.3 * k(7));
    }
    at(len * 0.9, 0, 1.8, 0.4 + 0.3 * k(8));
  } else {
    at(len * 0.05, 0, 1.3, 0.75);
  }
  // Drips: small, round the engines and along the way in.
  for (let i = 0; i < (heavy ? 16 : light ? 5 : 11); i++) {
    const along = len * (0.05 + 0.8 * k(20 + i));
    const across = (k(40 + i) - 0.5) * 2 * (eng || 1.5) * 1.25;
    at(along, across, 0.5 + 1.1 * k(60 + i), 0.25 + 0.4 * k(80 + i));
  }
  return out;
}

/** Every stand of this world's airfield (the terminal's and the other aprons'), or [] where there is none. */
function standsOf() {
  try {
    const lay = airportLayout();
    const list = [...((lay && lay.stands) || [])];
    for (const a of (lay && lay.aprons) || []) list.push(...(a.stands || []));
    return list.filter((s) => s && Number.isFinite(s.x) && Number.isFinite(s.z) && Number.isFinite(s.noseX) && Number.isFinite(s.noseZ));
  } catch (e) {
    return [];
  }
}

/** Draw this world's stands' oil into its map. No stands (or no canvas): one empty texel. */
function standStains() {
  const old = S.oil.tex.value;
  const stands = canLoad() ? standsOf() : [];
  S.oil.stands = stands.length;
  if (!stands.length) {
    S.oil.tex.value = flat0();
    S.oil.rect.value.set(0, 0, 0, 0);
    if (old && old !== FLAT0) old.dispose();
    return;
  }
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  const blots = [];
  stands.forEach((st, i) => {
    for (const b of standBlots(st, i + 1)) {
      blots.push(b);
      x0 = Math.min(x0, b.x - b.r * 2);
      x1 = Math.max(x1, b.x + b.r * 2);
      z0 = Math.min(z0, b.z - b.r * 2);
      z1 = Math.max(z1, b.z + b.r * 2);
    }
  });
  x0 -= 4;
  z0 -= 4;
  x1 += 4;
  z1 += 4;
  // Two texels a metre where the aprons are small enough; never more than 1024 across.
  const k = Math.min(2, 1024 / Math.max(x1 - x0, z1 - z0));
  const w = Math.max(8, Math.ceil((x1 - x0) * k));
  const h = Math.max(8, Math.ceil((z1 - z0) * k));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'lighter';
  for (const b of blots) {
    const px = (b.x - x0) * k;
    const pz = (b.z - z0) * k;
    const pr = Math.max(1.5, b.r * 2.1 * k);
    const g = ctx.createRadialGradient(px, pz, 0, px, pz, pr);
    const v = Math.round(255 * b.a);
    g.addColorStop(0, `rgb(${v},${v},${v})`);
    g.addColorStop(0.45, `rgb(${Math.round(v * 0.6)},${Math.round(v * 0.6)},${Math.round(v * 0.6)})`);
    g.addColorStop(1, 'rgb(0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(px - pr, pz - pr, pr * 2, pr * 2);
  }
  const tex = new THREE.CanvasTexture(c);
  // v runs with z: no flip, and nothing beyond the edge.
  tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  S.oil.tex.value = tex;
  S.oil.rect.value.set(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0));
  if (old && old !== FLAT0) old.dispose();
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
  const had = S.tier;
  S.tier = tier;
  for (const g of GROUPS) release(g);
  if (tier && (!had || !S.oil.tex.value)) standStains();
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
    if (S.tier) standStains();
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
    oilStands: S.oil.stands,
    oil: S.oil.tex.value && S.oil.tex.value.image ? { w: S.oil.tex.value.image.width, h: S.oil.tex.value.image.height, rect: S.oil.rect.value.toArray().map((v) => +v.toFixed(5)) } : null,
    fetched: [...S.fetched],
    firstFetchAt: S.fetchedAt.length ? S.fetchedAt[0] : null,
    arrived: { ...ARRIVED },
    failed: [...S.failed],
    misses: [...S.misses],
    twice: S.twice,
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
