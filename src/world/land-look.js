/**
 * What covers the ground on the regular maps: fields, woods, heath, dry grass.
 *
 * Kestrel was one bright lawn from coast to coast. The World Map has land
 * cover (worldmap/landcover.js); this is the same idea at the size of an
 * island: decided per vertex from height, slope and slow noise (landCover),
 * painted by terrain.js's own shader (landGlsl), and read again by woods.js,
 * which stands trees where the forest is. Nothing here moves the ground, and
 * aBlend (sand, grass, rock: what the tyres, the fire and the jobs read) is
 * left as it was.
 *
 * Temperate, tropical and boreal maps. The desert and the snow keep their own ground.
 */
import { fbm, clamp, smoothstep } from '../core/noise.js';

/** 0 boreal .. 1 temperate .. 2 tropical; null where the map has no such cover. */
export function landClimate(map) {
  if (!map || map.landcover) return null;
  const c = { boreal: 0, temperate: 1, tropical: 2 }[(map.scenery && map.scenery.flora) || 'tropical'];
  return c === undefined ? null : c;
}

const N2 = { octaves: 2, gain: 0.5, seed: 0 };
const noise = (x, z, size, seed) => {
  N2.seed = seed;
  return fbm(x / size + 900, z / size + 900, N2);
};

/** Into `out` (3): farmland, forest, heath, each 0..1. `open` 0..1: how much of this is kept clear (airfield, approach). */
export function landCover(x, z, h, slope, climate, open, out) {
  out[0] = out[1] = out[2] = 0;
  if (h < 4) return out;
  const land = smoothstep(4, 10, h);
  const wood = noise(x, z, 900, 311) + 0.12 * smoothstep(40, 130, h) + 0.1 * smoothstep(0.12, 0.35, slope) - 0.06 * (climate === 1);
  const forest = smoothstep(0.53, 0.59, wood) * (1 - smoothstep(0.55, 0.85, slope)) * (1 - smoothstep(330, 420, h)) * land * (1 - open);
  const farm = smoothstep(0.4, 0.46, noise(x, z, 1500, 823)) * (1 - smoothstep(0.07, 0.13, slope)) * smoothstep(7, 12, h) * (1 - smoothstep(110, 170, h)) * (1 - forest) * (climate ? 1 : 0.5);
  const heath = Math.max(smoothstep(70, 170, h) * 0.8, smoothstep(0.54, 0.66, noise(x, z, 700, 457)) * 0.7) * (1 - forest) * (1 - farm) * land;
  out[0] = farm;
  out[1] = forest;
  out[2] = clamp(heath, 0, 1) * (1 - 0.6 * open);
  return out;
}

// Colours are written in sRGB and set down linear, the space the shader works in.
const C = (r, g, b) => `vec3(${[r, g, b].map((v) => Math.pow(v, 2.2).toFixed(4)).join(', ')})`;
const CROPS = [
  // boreal: pasture, hay, moor, rough
  [[0.40, 0.47, 0.27], [0.55, 0.53, 0.34], [0.38, 0.37, 0.25], [0.45, 0.46, 0.30], [0.34, 0.42, 0.24]],
  // temperate: wheat, pasture, dark pasture, plough, hay
  [[0.63, 0.56, 0.36], [0.41, 0.48, 0.26], [0.33, 0.41, 0.22], [0.43, 0.36, 0.28], [0.54, 0.52, 0.34]],
  // tropical: cane, plantation, red earth, young green, straw
  [[0.42, 0.49, 0.26], [0.28, 0.37, 0.20], [0.45, 0.38, 0.28], [0.48, 0.51, 0.30], [0.59, 0.54, 0.37]],
];
/** From the air (Medium and up): the grass in three tones over its own grey, by the terrain's own slow tint, 430 m and 100 m noise, ridge and low ground. */
export const TURF = Object.freeze({
  keep: 0.7,
  dry: Object.freeze([1.2, 1.02, 0.68]),
  mid: Object.freeze([0.9, 0.9, 0.68]),
  lush: Object.freeze([0.56, 0.7, 0.52]),
  gain: Object.freeze([2.6, 2.8, 1.2]),
  ridge: 0.3,
  low: 0.1,
});
/** Scrub in front of a wood: boreal, temperate, tropical (sRGB). */
export const SCRUB = Object.freeze([[0.27, 0.31, 0.2], [0.29, 0.35, 0.18], [0.27, 0.36, 0.17]]);
/** How far a field is taken toward its own grey. */
export const FIELD_GREY = 0.2;
const V = (v) => `vec3(${v.map((x) => x.toFixed(3)).join(', ')})`;
/** The land's colours (sRGB), for the checks. */
export function landPalette() {
  return { crops: CROPS, wood: WOOD, scrub: SCRUB };
}
const WOOD = [[[0.10, 0.16, 0.11], [0.20, 0.27, 0.18]], [[0.13, 0.20, 0.09], [0.26, 0.34, 0.15]], [[0.11, 0.21, 0.09], [0.25, 0.37, 0.15]]];

export const LAND_FRAG_COMMON = `
varying vec3 vLand;
varying vec2 vLandXZ;
float landH(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }`;

/**
 * Painted over terrain.js's blended ground, before its wet sand and its snow.
 * Every noise is the splat texture's, so it is mip-mapped: nothing finer than
 * a pixel is ever drawn. \`rich\`: plough rows and grain close in.
 */
export function landGlsl(climate, rich) {
  const crop = CROPS[climate].map((c) => C(...c));
  const mean = [0, 1, 2].map((k) => CROPS[climate].reduce((s, c) => s + c[k], 0) / 5);
  return `
        {
          vec2 wp = vLandXZ;
          float dist = length(vViewPosition);
          float n1 = texture2D(uSplat, wp / 2600.0).r;
          float n2 = texture2D(uSplat, wp.yx / 620.0).r;
          float n3 = texture2D(uSplat, wp / 150.0).r;
          float k = mix(0.82, 1.1, clamp(dot(blended.rgb, vec3(0.9, 1.8, 0.3)), 0.0, 1.0));
          vec3 base = blended.rgb;
          // The turf: less neon, drier here and lusher there.
          vec3 turf = mix(vec3(dot(base, vec3(0.3, 0.6, 0.1))), base, ${rich ? TURF.keep.toFixed(2) : '0.74'});
          ${rich ? `// From the air: dry, ordinary and lush grass in patches a few hundred metres across.
          float wet = clamp(0.5 + (n1 - 0.54) * ${TURF.gain[1].toFixed(1)} + (tint - 0.54) * ${TURF.gain[0].toFixed(1)} + (n2 - 0.54) * ${TURF.gain[2].toFixed(1)} - ${TURF.ridge.toFixed(2)} * smoothstep(45.0, 190.0, vGroundY) + ${TURF.low.toFixed(2)} * (1.0 - smoothstep(8.0, 40.0, vGroundY)), 0.0, 1.0);
          turf *= mix(mix(${V(TURF.dry)}, ${V(TURF.mid)}, smoothstep(0.12, 0.5, wet)), ${V(TURF.lush)}, smoothstep(0.5, 0.88, wet));` : 'turf *= mix(vec3(1.02, 0.93, 0.72), vec3(0.68, 0.76, 0.62), smoothstep(0.35, 0.65, n2 * 0.5 + n1 * 0.3 + n3 * 0.2));'}
          base = mix(base, turf, vBlend.y);
          // Low ground behind the beach: the sand's share of it is dry grass, not more beach.
          base = mix(base, mix(${C(0.60, 0.57, 0.36)}, ${C(0.47, 0.49, 0.27)}, n3) * k * uTintGrass, vBlend.x * ${rich ? 'smoothstep(3.0, 9.5, vGroundY + (n3 - 0.54) * 22.0 + (n2 - 0.54) * 18.0)' : 'smoothstep(4.5, 10.0, vGroundY)'});
          if (vLand.x > 0.01) {
            // Fields: one grid, turned, its edges a little wandering.
            vec2 q = mat2(0.92, -0.39, 0.39, 0.92) * wp + (vec2(n2, n1) - 0.5) * 56.0;
            vec2 size = vec2(170.0, 118.0);
            vec2 cell = floor(q / size);
            vec2 f = fract(q / size);
            float r = landH(cell);
            vec3 field = r < 0.22 ? ${crop[0]} : r < 0.5 ? ${crop[1]} : r < 0.66 ? ${crop[2]} : r < 0.84 ? ${crop[3]} : ${crop[4]};
            field *= (0.86 + 0.28 * landH(cell + 9.1)) * (0.86 + 0.28 * n3);
            vec2 e = min(f, 1.0 - f) * size;
            float edge = min(e.x, e.y);
            float px = max(length(dFdx(q)), length(dFdy(q)));
            ${rich ? 'field *= 1.0 - 0.1 * (1.0 - smoothstep(120.0, 320.0, dist)) * (0.5 + 0.5 * sin(f.x * size.x * 1.3));' : ''}
            // Two fields meet in a hedge, and far off in their mean, never in a bare edge.
            field = mix(${C(...mean)}, field, smoothstep(0.0, 2.0 + px * 1.5, edge));
            field = mix(field, ${C(0.19, 0.26, 0.12)}, (1.0 - smoothstep(0.8, 1.8 + min(px, 2.5), edge)) * 0.8 * step(0.25, landH(cell + 3.7)) * (1.0 - smoothstep(900.0, 2200.0, dist)) / (1.0 + px * 0.6));
            ${rich ? `// One country: each field a little toward its own grey.
            field = mix(field, vec3(dot(field, vec3(0.3, 0.6, 0.1))) * vec3(1.04, 1.0, 0.86), ${FIELD_GREY.toFixed(2)}) * (0.9 + 0.2 * wet);` : ''}
            base = mix(base, field * k * uTintGrass, vLand.x);
          }
          if (vLand.y > 0.01) {
            float m = ${rich ? 'texture2D(uSplat, mat2(0.8, 0.6, -0.6, 0.8) * wp / 71.0).r * 0.3 + texture2D(uSplat, wp / 113.0).r * 0.3 + n2 * 0.4' : 'n3 * 0.6 + n2 * 0.4'};
            ${rich ? `// A ragged edge to the wood, scrub in front of it.
            float fw = smoothstep(0.3, 0.7, vLand.y + (n3 - 0.54) * 1.6 + (n2 - 0.54) * 1.3);
            base = mix(base, ${C(...SCRUB[climate])} * (0.85 + 0.3 * n3) * k * uTintGrass, smoothstep(0.03, 0.45, vLand.y) * (1.0 - fw) * 0.62);
            base = mix(base, mix(${C(...WOOD[climate][0])}, ${C(...WOOD[climate][1])}, smoothstep(0.3, 0.7, m)) * (0.84 + 0.3 * n1) * k * uTintGrass, fw * 0.94);` : `base = mix(base, mix(${C(...WOOD[climate][0])}, ${C(...WOOD[climate][1])}, smoothstep(0.3, 0.7, m)) * k * uTintGrass, vLand.y * 0.92);`}
          }
          if (vLand.z > 0.01) {
            float m = ${rich ? 'texture2D(uSplat, wp / 80.0).r * 0.6 + n2 * 0.4' : 'n3 * 0.5 + n2 * 0.5'};
            base = mix(base, mix(${C(0.52, 0.49, 0.31)}, ${C(0.34, 0.36, 0.20)}, smoothstep(0.3, 0.7, m)) * k * uTintGrass, vLand.z * (1.0 - vBlend.z) * 0.8);
          }
          if (vBlend.z > 0.05) {
            // Rock: in beds, some darker, some stained with earth, so a cliff is not one tile over and over.
            float bed = texture2D(uSplat, vec2((wp.x + wp.y) / 900.0, vGroundY / 70.0 + n2 * 0.6)).r;
            base = mix(base, base * mix(vec3(0.66, 0.66, 0.68), vec3(1.3, 1.2, 1.04), smoothstep(0.3, 0.7, bed)), vBlend.z);
          }
          ${rich ? 'base *= mix(1.0, 0.84 + 0.32 * texture2D(uSplat, wp / 24.0).r, 1.0 - smoothstep(250.0, 1300.0, dist));' : ''}
          blended.rgb = base;
        }`;
}
