/**
 * The sea's surface shader, and the depth field it reads.
 *
 * One plane, one material, lit by hand rather than through
 * MeshStandardMaterial — because a sea is not a lit solid. What the eye reads
 * on real water, in rough order of importance:
 *
 *   1. Fresnel: the sea is a mirror at a grazing angle and nearly clear when
 *      you look straight down into it. So the horizon is the SKY's colour
 *      exactly (no horizon line: the two meet), and the water under the
 *      aeroplane is the colour of the water itself.
 *   2. Depth: turquoise over a sandy shelf, the bottom showing through in a
 *      metre of water, deep blue past the drop-off. The height field is
 *      sampled into a small texture of the map once per build (buildDepthField)
 *      so the shader knows how deep every pixel is.
 *   3. The sun: one bright glitter path, sharp near the aeroplane and broad
 *      and soft toward the horizon (a GGX lobe whose roughness grows with
 *      distance, which is also what stops it shimmering out there).
 *   4. Waves that do not tile: three octaves of one procedural normal map, in
 *      WORLD metres (23, 97 and 410 m), each moving its own way with the
 *      wind. Nothing repeats at a visible period, the plane can follow the
 *      camera by any amount without the pattern sliding, and the fine octave
 *      fades out with distance so the far sea is calm shading, not noise.
 *   5. Foam: a wash at the beach that rolls in with the waves, and whitecaps
 *      on a rough day.
 *
 * Everything is in the same display space as the sky dome (which encodes to
 * sRGB and is not tone mapped), so the reflection and the sky are the same
 * colour where they meet, and the scene fog is applied the way three applies
 * it to everything else.
 *
 * Cost. Low: two normal taps and the depth texture — less than the two
 * stacked MeshStandardMaterial planes with an environment map that this
 * replaces. High adds the fine octave and two foam taps.
 */

import * as THREE from '../vendor/three.module.js';
import { waterNormal, foamTexture } from './textures.js';
import { heightAt, MAP } from '../world/terrain.js';
import { SEA_DEPTH } from './depth-layers.js';
import { RENDER_ORIGIN } from './render-origin.js';
import { cloudShadow, CLOUD_SHADE_GLSL } from '../world/clouds.js';

/**
 * The depth texture: the height field, sampled over the map's chunks (which
 * is where every island is; outside them the sea floor is flat) at
 * `texel` metres a sample. Metres of water are stored as bytes over 0..40 m
 * (land is 0), which covers the sea floor (-34). Bilinear filtering between
 * a land texel and a water texel shallows smoothly to the beach, near
 * enough for a foam band.
 *
 * Cost: heightAt is about 6 µs a call, so a 13 km map at 60 m is ~47 k
 * samples, a quarter of a second once per world build. Low samples coarser.
 */
export const DEPTH_MAX = 40;

export function depthTexelFor(quality) {
  return quality === 'low' ? 110 : quality === 'medium' ? 80 : quality === 'ultra' ? 45 : 60;
}

export function buildDepthField(quality = 'high', { pad = 600, maxN = quality === 'low' ? 160 : 320, foamWeight = null } = {}) {
  const chunks = (MAP && MAP.chunks) || [];
  if (!chunks.length) return null;
  let x0 = Infinity;
  let x1 = -Infinity;
  let z0 = Infinity;
  let z1 = -Infinity;
  for (const c of chunks) {
    x0 = Math.min(x0, c.cx - c.size / 2);
    x1 = Math.max(x1, c.cx + c.size / 2);
    z0 = Math.min(z0, c.cz - c.size / 2);
    z1 = Math.max(z1, c.cz + c.size / 2);
  }
  x0 -= pad;
  z0 -= pad;
  x1 += pad;
  z1 += pad;
  // Square, so one texel size serves both axes.
  const size = Math.max(x1 - x0, z1 - z0);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  let texel = depthTexelFor(quality);
  let n = Math.ceil(size / texel);
  if (n > maxN) {
    n = maxN;
    texel = size / n;
  }
  n = Math.max(16, n);
  // Two channels: metres of water, and how much surf belongs here (none in
  // a harbour: foamWeight, see Ocean.bandWeight).
  const data = new Uint8Array(n * n * 2);
  const half = size / 2;
  for (let j = 0; j < n; j++) {
    const z = cz - half + (j + 0.5) * (size / n);
    for (let i = 0; i < n; i++) {
      const x = cx - half + (i + 0.5) * (size / n);
      // Depth, not height: land is 0, so the filter between a land texel and a
      // water texel shallows smoothly to the beach instead of jumping across
      // a cliff's height in one texel (which drew the shelf as a staircase).
      const d = Math.max(0, -heightAt(x, z));
      const k = (j * n + i) * 2;
      data[k] = Math.round(THREE.MathUtils.clamp(d / DEPTH_MAX, 0, 1) * 255);
      data[k + 1] = foamWeight ? Math.round(THREE.MathUtils.clamp(foamWeight(x, z), 0, 1) * 255) : 255;
    }
  }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGFormat, THREE.UnsignedByteType);
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.generateMipmaps = false;
  texture.name = 'sea-depth';
  texture.needsUpdate = true;
  // (origin x, origin z, 1 / size, has field) for uv = (xz - origin) / size + 0.5.
  const xform = new THREE.Vector4(cx, cz, 1 / size, 1);
  const field = { texture, xform, n, texel, size, cx, cz, data };
  // Medium and up: where the land is near (shoreMask).
  if (quality !== 'low') {
    field.shoreData = shoreMask(data, n);
    const st = new THREE.DataTexture(field.shoreData, n, n, THREE.RedFormat, THREE.UnsignedByteType);
    st.minFilter = st.magFilter = THREE.LinearFilter;
    st.wrapS = st.wrapT = THREE.ClampToEdgeWrapping;
    st.generateMipmaps = false;
    st.name = 'sea-shore';
    st.needsUpdate = true;
    field.shore = st;
  }
  return field;
}

/** Land near here, from the depth field's own bytes (depth 0 is land): spread one texel, softened over the next. */
export function shoreMask(data, n) {
  const land = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++) land[k] = data[k * 2] === 0 ? 1 : 0;
  const wide = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let dj = -1; dj <= 1 && !m; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= n) continue;
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          if (ii >= 0 && ii < n && land[jj * n + ii]) {
            m = 1;
            break;
          }
        }
      }
      wide[j * n + i] = m;
    }
  }
  const out = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let cnt = 0;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj;
        if (jj < 0 || jj >= n) continue;
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          if (ii < 0 || ii >= n) continue;
          sum += wide[jj * n + ii];
          cnt++;
        }
      }
      out[j * n + i] = Math.round((sum / cnt) * 255);
    }
  }
  return out;
}

/** Read the depth field the way the shader does (nearest texel), for tests: metres of water, 0 on land. */
export function depthAtField(field, x, z) {
  if (!field) return 34;
  const u = (x - field.cx) * field.xform.z + 0.5;
  const v = (z - field.cz) * field.xform.z + 0.5;
  if (u < 0 || u > 1 || v < 0 || v > 1) return 34;
  const i = Math.min(field.n - 1, Math.floor(u * field.n));
  const j = Math.min(field.n - 1, Math.floor(v * field.n));
  return (field.data[(j * field.n + i) * 2] / 255) * DEPTH_MAX;
}

/*
 * MEDIUM AND UP: the sea from the air (2026-12-16), all behind WATER_DETAIL (Low compiles the shader it always had).
 * The why of each number is in tests/ocean-look.js, which the checks read and the game does not load.
 */
/** Metres of water for each colour's light to fall to 1/e (red, green, blue), and what the open sea keeps of the shelf. */
export const SHELF_M = Object.freeze([6.0, 9.5, 11.5]);
export const OPEN_SEA = 0.03;
/** The sea bed: its reef's tile (m), how deep the sand and the reef show (m, 1/e) and how much, and the sand's lift. */
export const REEF_TILE = 560;
export const BED = Object.freeze({ sandM: 2.8, sand: 0.64, reefM: 6.5, reef: 0.3, lift: 1.45, over: 1.02 });
/** The wave octaves: tile (m), the grid's turn and its course off the wind (degrees), speed (tiles/s), share of the slope. */
export const WAVES = Object.freeze([
  Object.freeze({ tile: 1130, turn: 0, drift: 0, speed: 0.005, amp: 0.5 }),
  Object.freeze({ tile: 410, turn: 54, drift: 21, speed: 0.012, amp: 0.55 }),
  Object.freeze({ tile: 163, turn: 108, drift: -33, speed: 0.03, amp: 0.5 }),
  Object.freeze({ tile: 61, turn: 162, drift: 45, speed: 0.06, amp: 0.55 }),
  Object.freeze({ tile: 23, turn: 216, drift: -68, speed: 0.11, amp: 0.6 }),
]);
/** The normal map's slopes are a pond's (sd 0.05 an axis, measured): times this, a sea's. SLOPE_RMS: the octaves' sum before it. */
export const SLOPE_GAIN = 2.6;
export const SLOPE_RMS = 0.0585;
/** The share of the slope the sky's reflection is worked from; how much the slopes shade the water's own colour, and its limits. */
export const MIRROR_SLOPE = 0.5;
export const SLOPE_SHADE = Object.freeze([1.2, -0.28, 0.36]);
/** Waves across a tile; an octave is whole while a pixel covers under KEEP[0] of a wave and gone by KEEP[1]. */
export const WAVES_PER_TILE = 7;
export const KEEP = Object.freeze([0.35, 1.3]);
/** THE SLIDE: a pixel covers at least what the eye travels in this many seconds, so no wave passes a pixel in a flash. */
export const SLIDE_S = 0.33;
/** The far sea is the horizon's haze from here to here (m along the ground), by this much. */
export const FAR_FADE = Object.freeze([9000, 27000, 0.94]);
/** The sun's glitter is drawn on the first so many (long) octaves; the short ones are always in its width. */
export const GLINT_OCTAVES = 3;

const f1 = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const rotGlsl = (deg) => {
  const a = (deg * Math.PI) / 180;
  return `mat2(${Math.cos(a).toFixed(4)}, ${(-Math.sin(a)).toFixed(4)}, ${Math.sin(a).toFixed(4)}, ${Math.cos(a).toFixed(4)})`;
};
const driftGlsl = (deg) => {
  const a = (deg * Math.PI) / 180;
  return `(w * ${Math.cos(a).toFixed(4)} + wp * ${Math.sin(a).toFixed(4)})`;
};
const keepGlsl = (i) => {
  const wave = WAVES[i].tile / WAVES_PER_TILE;
  return `(1.0 - smoothstep(${(KEEP[0] * wave).toFixed(2)}, ${(KEEP[1] * wave).toFixed(2)}, foot))`;
};
const AMP2 = WAVES.reduce((s, o) => s + o.amp * o.amp, 0);
/** Octaves from this one on are read only where they are still drawn (never at a cruise: the slide has taken them). */
export const BRANCH_FROM = 3;
const RICH_WAVES = `
      // Metres of sea under this pixel…
      vec2 dpx = dFdx(p);
      vec2 dpy = dFdy(p);
      float foot = 0.5 * (length(dpx) + length(dpy));
      // …or what the eye travels in SLIDE_S.
      foot = max(foot, uSlide * ${SLIDE_S});
      // Wind lanes: ruffled and slick water.
      vec2 lane = nrm(p / 3300.0 + w * t * 0.0011) * 1.5;
      float ruffle = mix(0.62, 1.2, smoothstep(-0.13, 0.13, lane.x + lane.y * 0.6));
${WAVES.map((o, i) => `      float k${i} = ${keepGlsl(i)};`).join('\n')}
      vec2 n = nrm(p / ${f1(WAVES[0].tile)} + w * t * ${WAVES[0].speed}) * (${WAVES[0].amp} * k0);
${WAVES.slice(1).map((o, j) => {
    const i = j + 1;
    const M = rotGlsl(o.turn);
    const uv = `(${M} * p) / ${f1(o.tile)} + ${driftGlsl(o.drift)} * t * ${o.speed}`;
    const glint = i === GLINT_OCTAVES ? '      // The long waves so far: the sun\'s glitter is drawn on these alone.\n      vec2 nLong = n;\n' : '';
    if (i < BRANCH_FROM) return `${glint}      n += (nrm(${uv}) * ${M}) * (${o.amp} * k${i});`;
    // Its own derivatives, so the read can sit in a branch.
    return `${glint}      if (k${i} > 0.0) n += ((textureGrad(uNormalMap, ${uv}, (${M} * dpx) / ${f1(o.tile)}, (${M} * dpy) / ${f1(o.tile)}).xy * 2.0 - 1.0) * ${M}) * (${o.amp} * k${i});`;
  }).join('\n')}
      // What no pixel can show here is roughness.
      float lost = (${WAVES.map((o, i) => `${(o.amp * o.amp / AMP2).toFixed(4)} * (1.0 - k${i})`).join(' + ')});
      float sig = (0.05 + 0.1 * uChop * ruffle) * sqrt(lost);
      // For the glitter, the short waves too.
      float sigG = (0.05 + 0.1 * uChop * ruffle) * sqrt(${WAVES.map((o, i) => `${(o.amp * o.amp / AMP2).toFixed(4)}${i < GLINT_OCTAVES ? ` * (1.0 - k${i})` : ''}`).join(' + ')});
      vec2 nShort = (n - nLong) * uChop * ruffle * ${f1(SLOPE_GAIN)};
      float steep = length(n) / ${SLOPE_RMS};
      n *= uChop * ruffle * ${f1(SLOPE_GAIN)};`;

const VERT = /* glsl */ `
  varying vec3 vWorld;
  #include <fog_pars_vertex>
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorld = wp.xyz;
    vec4 mvPosition = viewMatrix * wp;
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;

const FRAG = /* glsl */ `
  precision highp float;
  #include <common>
  #include <fog_pars_fragment>
  varying vec3 vWorld;

  uniform float uTime;
  uniform sampler2D uNormalMap;
  uniform sampler2D uFoamMap;
  uniform sampler2D uDepthMap;
  uniform vec4 uDepthXform;   // origin x, origin z, 1/size, has field
  uniform vec2 uRenderOrigin;
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform vec3 uSandy;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uLightDir;     // the sun by day, the moon by night
  uniform vec3 uLightColor;
  uniform float uGlint;       // strength of the glitter path
  uniform float uGlintRough;  // its base roughness
  uniform float uBodyLight;   // how lit the water itself is (day 1, night ~0.1)
  uniform float uChop;        // wave steepness
  uniform vec2 uWindDir;      // which way the waves travel (unit)
  uniform vec3 uFoamColor;
  uniform float uCaps;        // whitecaps, 0 calm .. 1 storm
  #if WATER_DETAIL > 0
  uniform sampler2D uShoreMap; // land near here, 0..1 (Medium and up)
  uniform float uSlide;        // the eye's speed, m/s
  #endif
  // Cloud shadows on the sea (G12; clouds.js): Medium and up — Low's shade stays 1 and the taps are compiled out.
  #if WATER_DETAIL > 0
  ${CLOUD_SHADE_GLSL}
  #endif

  vec2 nrm(vec2 uv) {
    return texture2D(uNormalMap, uv).xy * 2.0 - 1.0;
  }

  void main() {
    vec3 toCam = cameraPosition - vWorld;
    float dist = length(toCam);
    vec3 V = toCam / max(dist, 1e-3);
    // The pattern is in world metres: the draw's floating origin added back
    // (render/render-origin.js; zero except far out on the World Map).
    vec2 p = vWorld.xz + uRenderOrigin;
    float t = uTime;
    vec2 w = uWindDir;
    vec2 wp = vec2(-w.y, w.x);

    // Waves: three octaves in world metres, each on its own course.
    float fine = exp(-dist / 900.0);
    float mid = exp(-dist / 6000.0);
    #if WATER_DETAIL > 0
      mat2 rot = mat2(0.86, -0.5, 0.5, 0.86);${RICH_WAVES}
    #else
      vec2 n = nrm(p / 410.0 + w * t * 0.012) * 0.55;
      mat2 rot = mat2(0.86, -0.5, 0.5, 0.86);
      n += nrm((rot * p) / 97.0 + (w * 0.7 + wp * 0.4) * t * 0.045) * 0.6 * (0.3 + 0.7 * mid);
      n *= uChop;
      // A normal that still tilts at fifteen kilometres is aliasing, not waves.
      n *= mix(1.0, 0.1, smoothstep(2000.0, 15000.0, dist));
    #endif
    vec3 N = normalize(vec3(n.x, 1.0, n.y));

    // How deep the water is here.
    vec2 duv = (p - uDepthXform.xy) * uDepthXform.z + 0.5;
    vec2 field = texture2D(uDepthMap, duv).rg;
    float depth = mix(34.0, field.r * 40.0, uDepthXform.w);

    // The water's own colour: the shelf, the sand showing through close in.
    // The maps' sea floors are steep (7 m down 20 m off the beach, 34 m by
    // 200 m), so the depth is read generously or the shelf would be a strip.
    #if WATER_DETAIL > 0
      // Red goes first, then green, then blue.
      vec3 shelf = exp(-depth / vec3(${SHELF_M.map(f1).join(', ')}));
      float sandy = exp(-depth / ${f1(BED.sandM)});
      vec3 body = mix(mix(uDeep, uShallow, ${OPEN_SEA}), uShallow, shelf);
      // The bed: pale sand, darker weed and reef.
      // (Read on the shelf only: nine pixels in ten of open sea never ask.)
      vec2 bedN = vec2(0.0);
      float reef = 0.0;
      float shore = 0.0;
      if (depth < 16.0 && uDepthXform.w > 0.5) {
        bedN = textureGrad(uNormalMap, p / ${f1(REEF_TILE)}, dpx / ${f1(REEF_TILE)}, dpy / ${f1(REEF_TILE)}).xy * 2.0 - 1.0;
        reef = smoothstep(0.0, 0.07, bedN.x * 0.7 - bedN.y * 0.6 + lane.y * 0.25) * (1.0 - smoothstep(${(KEEP[0] * REEF_TILE / WAVES_PER_TILE).toFixed(1)}, ${(KEEP[1] * REEF_TILE / WAVES_PER_TILE).toFixed(1)}, foot));
        // A shore near: surf belongs there, not on a sandbank.
        shore = textureLod(uShoreMap, duv, 0.0).r;
      }
      body = mix(body, max(uSandy * ${BED.lift}, uShallow * ${BED.over}) * mix(vec3(1.0), vec3(0.42, 0.6, 0.5), reef * 0.8), sandy * ${f1(BED.sand)});
      body *= 1.0 - ${f1(BED.reef)} * reef * exp(-depth / ${f1(BED.reefM)}) * (1.0 - sandy);
      body *= 0.92 + 0.16 * smoothstep(-0.13, 0.13, lane.y - lane.x * 0.5);
      // The waves shade the water itself.
      body *= 1.0 + clamp(${f1(SLOPE_SHADE[0])} * dot(n, normalize(uLightDir.xz + V.xz + vec2(1e-4))), ${f1(SLOPE_SHADE[1])}, ${f1(SLOPE_SHADE[2])});
    #else
      float shelf = exp(-depth / 12.0);
      float sandy = exp(-depth / 2.0);
      vec3 body = mix(uDeep, uShallow, shelf);
      body = mix(body, uSandy, sandy * 0.6);
    #endif
    float NdL = max(dot(N, uLightDir), 0.0);
    body *= uBodyLight * (0.7 + 0.3 * NdL);

    // Fresnel: a mirror at a grazing angle, clear from above.
    #if WATER_DETAIL > 0
      // The mirror sees part of the slope (MIRROR_SLOPE), or every crest is a white fleck of horizon.
      float NdV = max(dot(normalize(vec3(N.x, N.y * ${f1(1 / MIRROR_SLOPE)}, N.z)), V), 0.0);
    #else
      float NdV = max(dot(N, V), 0.0);
    #endif
    #if WATER_DETAIL > 0
      // A rough sea is less of a mirror at the horizon.
      float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0 * exp(-2.69 * sig)) / (1.0 + 22.7 * sig * sqrt(sig));
    #else
      float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
    #endif

    // The sky this pixel reflects, in the dome's own gradient.
    #if WATER_DETAIL > 0
      vec3 R = reflect(-V, normalize(vec3(N.x, N.y * ${f1(1 / MIRROR_SLOPE)}, N.z)));
    #else
      vec3 R = reflect(-V, N);
    #endif
    #if WATER_DETAIL > 0
      float ry = clamp(R.y + sig * 0.7, 0.0, 1.0);
    #else
      float ry = clamp(R.y, 0.0, 1.0);
    #endif
    // Bluer than the dome's own gradient at the horizon: wave slopes reflect
    // the sky overhead more than a flat mirror would, and a sea that only
    // mirrored the pale horizon haze read as grey from a boat (measured:
    // boat-playtest P20, mean saturation 0.24 against the 0.33 it asks for).
    vec3 sky = mix(uSkyHorizon, uSkyTop, pow(ry, 0.5));
    sky = mix(sky, uSkyTop, 0.3);
    sky = mix(sky, uSkyHorizon * 1.12, exp(-ry * 9.0) * 0.35);
    vec3 col = mix(body, sky, min(F * 0.85, 0.88));

    // The glitter path: a GGX lobe, sharper close by, broad toward the horizon.
    vec3 H = normalize(uLightDir + V);
    #if WATER_DETAIL > 0
      float NdH = max(dot(normalize(N / max(N.y, 1e-3) - vec3(nShort.x, 0.0, nShort.y)), H), 0.0);
    #else
      float NdH = max(dot(N, H), 0.0);
    #endif
    #if WATER_DETAIL > 0
      float a = sqrt(uGlintRough * uGlintRough + 1.7 * sigG * sigG);
    #else
      float a = uGlintRough + smoothstep(400.0, 12000.0, dist) * 0.09;
    #endif
    float a2 = a * a;
    float dd = NdH * NdH * (a2 - 1.0) + 1.0;
    float D = a2 / (PI * dd * dd);
    float Fh = 0.02 + 0.98 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
    float spec = D * Fh * 0.3 * uGlint;
    spec = spec / (1.0 + spec);
    // Under a cloud the glitter goes and the water darkens a little; the sky still lights it.
    #if WATER_DETAIL > 0
      float cloudShade = cloudShadeAt(p);
      spec *= cloudShade;
      col *= 0.8 + 0.2 * cloudShade;
    #endif
    col += uLightColor * spec;

    // Foam: the wash at the beach, and whitecaps on a rough day.
    #if WATER_DETAIL > 0
      float foamA = texture2D(uFoamMap, p / 14.0 + w * t * 0.02).a;
      float foamB = texture2D(uFoamMap, (rot * p) / 31.0 - wp * t * 0.015).a;
    #else
      float foamA = 0.5;
      float foamB = 0.5;
    #endif
    // Surf: only where the shelf meets the beach, and never in a harbour (field.g).
    float shoreK = smoothstep(7.0, 0.8, depth) * smoothstep(0.0, 0.5, depth) * field.g * uDepthXform.w;
    // The surf's bands belong to the last metres before a beach (over a sandbank they were rings).
    float surfEdge = smoothstep(3.5, 1.2, depth);
    float wash = 0.55 + 0.45 * surfEdge * sin(depth * 1.1 - t * 1.4 + foamA * 3.0);
    float foam = shoreK * mix(0.35, 1.0, surfEdge) * wash * (0.5 + foamA * 1.2);
    #if WATER_DETAIL > 0
      // A soft, broken line of surf, at a real shore.
      foam *= mix(0.3, 1.0, smoothstep(-0.07, 0.07, bedN.y + lane.x * 0.5)) * smoothstep(5.0, 1.5, depth) * 0.85 * smoothstep(0.03, 0.45, shore);
    #endif
    // Whitecaps: on the steepest crests, mostly near, where the fine octave
    // still shapes them (further out they read as a pale patch, not caps).
    #if WATER_DETAIL > 0
      // Whitecaps: a strong wind only, few and soft.
      float windy = smoothstep(0.75, 1.1, ruffle);
      float cap = smoothstep(1.7, 2.4, steep) * uCaps * smoothstep(0.2, 0.55, foamB) * windy * 0.85 * k3;
      // Too far off to see one: a shade paler.
      cap += uCaps * windy * (1.0 - k3) * 0.07;
    #else
      float cap = smoothstep(1.1, 1.5, length(n)) * uCaps * foamB * (0.35 + 0.65 * fine);
    #endif
    foam = clamp(foam + cap, 0.0, 1.0);
    col = mix(col, uFoamColor, foam * 0.9);

    // Lightning is NOT added here: the sea is half the screen, and the
    // flash-safety contract (tests/features/flicker.browser.js) caps how
    // much of the screen a strike may flash. The sky and the sun do it.
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
    #include <fog_fragment>
    #if WATER_DETAIL > 0 && defined(USE_FOG)
      // The far sea is the horizon's haze.
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(${f1(FAR_FADE[0])}, ${f1(FAR_FADE[1])}, length(toCam.xz)) * ${FAR_FADE[2]});
    #endif
  }
`;

/** The shader sources, for the node checks (tests/features/ocean.mjs). */
export const OCEAN_SHADERS = { VERT, FRAG };

/**
 * The sea material. `field` is from buildDepthField (null: a flat deep sea).
 * Low has no fine ripple octave and no foam texture.
 */
export function createOceanMaterial(quality = 'high', field = null) {
  const normalMap = waterNormal().clone();
  normalMap.needsUpdate = true;
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.anisotropy = quality === 'low' ? 2 : 8;
  const foamMap = foamTexture().clone();
  foamMap.needsUpdate = true;
  foamMap.wrapS = foamMap.wrapT = THREE.RepeatWrapping;
  // Not through merge(): the cloud-shadow uniforms are shared objects (clouds.js updates them for every receiver).
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      uTime: { value: 0 },
      uNormalMap: { value: null },
      uFoamMap: { value: null },
      uDepthMap: { value: null },
      uDepthXform: { value: new THREE.Vector4(0, 0, 1, 0) },
      uRenderOrigin: RENDER_ORIGIN,
      uDeep: { value: new THREE.Color(0x123a5e) },
      uShallow: { value: new THREE.Color(0.31, 0.84, 0.78) },
      uSandy: { value: new THREE.Color(0xb9a77c) },
      uSkyTop: { value: new THREE.Color(0x2f6fd0) },
      uSkyHorizon: { value: new THREE.Color(0xbcd7f2) },
      uLightDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
      uLightColor: { value: new THREE.Color(0xfff4e0) },
      uGlint: { value: 1 },
      uGlintRough: { value: 0.07 },
      uBodyLight: { value: 1 },
      uChop: { value: 0.8 },
      uWindDir: { value: new THREE.Vector2(1, 0) },
      uFoamColor: { value: new THREE.Color(0xffffff) },
      uCaps: { value: 0 },
    },
  ]);
  // merge() clones values; textures are set after so they are shared, not cloned.
  uniforms.uNormalMap.value = normalMap;
  uniforms.uFoamMap.value = foamMap;
  if (quality !== 'low') Object.assign(uniforms, cloudShadow.uniforms);
  let shoreTex = null;
  if (quality !== 'low') {
    shoreTex = field && field.shore;
    if (!shoreTex) {
      shoreTex = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
      shoreTex.needsUpdate = true;
    }
    uniforms.uShoreMap = { value: shoreTex };
    uniforms.uSlide = { value: 0 };
  }
  if (field) {
    uniforms.uDepthMap.value = field.texture;
    uniforms.uDepthXform.value.copy(field.xform);
  } else {
    // A one-texel "deep everywhere" so the sampler is never unbound.
    const data = new Uint8Array([255, 255]);
    const tex = new THREE.DataTexture(data, 1, 1, THREE.RGFormat, THREE.UnsignedByteType);
    tex.needsUpdate = true;
    uniforms.uDepthMap.value = tex;
    uniforms.uDepthXform.value.set(0, 0, 1, 0);
  }
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: VERT,
    fragmentShader: FRAG,
    defines: { WATER_DETAIL: quality === 'low' ? 0 : 1 },
    fog: true,
    // Behind everything at sea level (render/depth-layers.js).
    ...SEA_DEPTH.deep,
  });
  mat.name = 'ocean';
  mat.userData.textures = [normalMap, foamMap, uniforms.uDepthMap.value];
  if (shoreTex) mat.userData.textures.push(shoreTex);
  return mat;
}
