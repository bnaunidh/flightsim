/**
 * The sea's look in plain JavaScript: the same sums as the Medium-and-up shader
 * (src/render/ocean-material.js), from the same numbers, for the checks
 * (tests/features/ocean-air.mjs). The game does not load this, so the reasons
 * for each number are written here and not in the first load.
 *
 * DEPTH, per colour (SHELF_M, OPEN_SEA, BED). Water takes the red out of the
 * light first, then the green, then the blue: sunlit sand under a hand of
 * water is the palest thing in the sea, the shelf is turquoise, the drop-off
 * teal, the deep sea navy. One e-folding depth a channel instead of one for
 * all three; the open sea keeps what the old one-number shelf left at 34 m, so
 * it is the colour it was. The bed is sand with darker beds of weed and reef.
 *
 * WAVES A PIXEL CAN HOLD (WAVES, KEEP). Five octaves, each grid turned 54
 * degrees from the last (the normal map's grain runs along its axes, so no two
 * share one and nothing lines up into stripes), each fading out as the metres
 * of sea under one pixel pass the size of its waves. What is faded is not
 * thrown away: it is the sea's roughness INSIDE the pixel (hiddenSlope), which
 * takes the mirror off the far sea and widens the sun's glitter.
 *
 * A SEA'S SLOPES (SLOPE_GAIN). The normal map is a gentle one: its slopes'
 * standard deviation is 0.05 an axis (measured), which summed over the octaves
 * is an rms slope under 0.05 — a pond. A real sea in a moderate wind is 0.12
 * to 0.2 (Cox and Munk).
 *
 * THE SLIDE (SLIDE_S). The pattern is fixed to the world, so from a moving eye
 * every wave passes under every pixel at the eye's own speed: a 9 m wave from
 * an aeroplane at 70 m/s goes by eight times a second, and with any contrast
 * that pixel flashes eight times a second. Measured before this: 17% of the
 * screen flickering at 400 ft and 6% of a 10-degree field over WCAG 2.3.1's
 * limit. So the eye's speed blurs the sea exactly as its footprint does: a
 * pixel covers at least the distance travelled in SLIDE_S seconds, and an
 * octave is gone before its waves pass four times a second. On a beach,
 * hovering or afloat, every wave is there; at a cruise the sea is its long
 * swell, its wind lanes and its glitter. (The speed: world/water.js trackEye.)
 *
 * THE GLITTER (GLINT_OCTAVES). Drawn on the long waves only; the short ones
 * are always part of its width, resolved or not. A sharp lobe on a short wave
 * is a sparkle one pixel wide that jumps every frame, and at any distance a
 * real glitter path is millions of those averaged: a broad lobe.
 *
 * THE MIRROR (MIRROR_SLOPE). The sky's reflection is worked from half the
 * slope: at full slope every steep crest was a white fleck of horizon and a
 * calm day's sea read as whitecaps.
 */
import { AERIAL_FOG, AERIAL_K } from '../src/render/height-fog.js';
import { WAVES, WAVES_PER_TILE, KEEP, SLIDE_S, GLINT_OCTAVES, SHELF_M, OPEN_SEA, BED } from '../src/render/ocean-material.js';

/** The footprint the shader fades by: the pixel's own, or the slide's if that is longer. */
export function footprint(foot, speed = 0) {
  return Math.max(foot, speed * SLIDE_S);
}

const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How much of octave `i` is drawn when one pixel covers `foot` metres of sea: 1 whole .. 0 none. */
export function octaveKeep(i, foot) {
  const wave = WAVES[i].tile / WAVES_PER_TILE;
  return 1 - sstep(KEEP[0] * wave, KEEP[1] * wave, foot);
}

/** The share (0..1) of the waves' slope variance that is inside a pixel `foot` metres across. */
export function hiddenShare(foot) {
  let lost = 0;
  let all = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const v = WAVES[i].amp * WAVES[i].amp;
    all += v;
    lost += v * (1 - octaveKeep(i, foot));
  }
  return lost / all;
}

/** The rms slope hidden inside the pixel, for a chop (uChop, 0.35 calm .. 1.35 storm). */
export function hiddenSlope(foot, chop = 0.8) {
  return (0.05 + 0.1 * chop) * Math.sqrt(hiddenShare(foot));
}


/** The share of the slope variance the glitter treats as roughness at a footprint: all the short waves, and the long ones the pixel hides. */
export function glintShare(foot) {
  let rough = 0;
  let all = 0;
  for (let i = 0; i < WAVES.length; i++) {
    const v = WAVES[i].amp * WAVES[i].amp;
    all += v;
    rough += v * (i < GLINT_OCTAVES ? 1 - octaveKeep(i, foot) : 1);
  }
  return rough / all;
}

/** The glitter lobe's roughness (GGX alpha): the weather's own, widened by the short waves and by what the pixel hides. */
export function glintWidth(foot, chop = 0.8, base = 0.07) {
  const s = (0.05 + 0.1 * chop) * Math.sqrt(glintShare(foot));
  return Math.sqrt(base * base + 1.7 * s * s);
}

/**
 * The water's own colour at a depth, as the shader mixes it (linear RGB in,
 * linear RGB out; no reef): `deep`, `shallow` and `sandy` are the map's.
 */
export function depthColour(depth, deep, shallow, sandy) {
  const out = [0, 0, 0];
  const s = Math.exp(-depth / BED.sandM) * BED.sand;
  for (let k = 0; k < 3; k++) {
    const open = deep[k] + (shallow[k] - deep[k]) * OPEN_SEA;
    const w = open + (shallow[k] - open) * Math.exp(-depth / SHELF_M[k]);
    out[k] = w + (Math.max(sandy[k] * BED.lift, shallow[k] * BED.over) - w) * s;
  }
  return out;
}


/** The aerial haze's share at a distance, as the shader works it out (for the checks). */
export function aerialAt(distM, k = AERIAL_K, cap = AERIAL_FOG.y) {
  return Math.min(cap, 1 - Math.exp(-k * Math.max(0, distM)));
}
