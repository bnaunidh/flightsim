/**
 * The glory's and the shadow's arithmetic, with nothing of three.js in it
 * (tests/features/glory.mjs checks it; the shader in ../glory.js is the same
 * sums, built from these numbers).
 *
 * A GLORY is sunlight sent straight back by a cloud's droplets: rings round
 * the point exactly opposite the sun as the EYE sees it (the antisolar
 * point), a few degrees across, each ring blue on the inside and red on the
 * outside because a ring's radius goes with the wavelength. For droplets
 * about 7 microns in radius the first red ring is 3.1° out, the first green
 * 2.6°, the first blue 2.15°; the second order is at twice that and barely
 * there, and past it the colours have run into one another. The middle is
 * the cloud's own white. It is faint: a thing seen on the second look, and
 * the aircraft's shadow is the only dark thing in it (the rings take colour
 * out of the cloud's light, never all three colours at once).
 */

export const DEG = Math.PI / 180;

/** The first ring's radius in degrees for red, green and blue light (the others are its multiples). */
export const RING_DEG = Object.freeze([3.1, 2.6, 2.15]);
/** How fast the orders fade (a bell this many degrees wide), where the last of it ends, and how deep the tint goes at full strength. */
export const FADE_DEG = 3.4;
export const END_DEG = Object.freeze([6.5, 9.0]);
export const DEPTH = 0.16;
/** The sun's width, radians (0.533°): a shadow's edge blurs by this times the distance it has fallen. */
export const SUN_WIDTH = 0.533 * DEG;
/** How dark the aircraft's shadow is on a cloud top at its sharpest (a cloud lights itself from inside: never black). */
export const SHADOW_DARK = 0.5;

const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The envelope: 1 at the middle, falling with the angle, nothing past END_DEG[1]. */
export function envelope(thetaDeg) {
  return Math.exp(-(thetaDeg * thetaDeg) / (FADE_DEG * FADE_DEG)) * (1 - sstep(END_DEG[0], END_DEG[1], thetaDeg));
}

/**
 * What the glory does to the cloud's own light at an angle from the antisolar
 * point: a factor for each of red, green and blue, never over 1 (it is drawn
 * by multiplying, so it shows on a white cloud, which adding light could
 * not). 1, 1, 1 at the middle and outside it.
 */
export function ringTint(thetaDeg, strength = 1, out = [1, 1, 1]) {
  const env = envelope(thetaDeg) * strength * DEPTH;
  let least = 1;
  for (let i = 0; i < 3; i++) {
    out[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * thetaDeg) / RING_DEG[i]);
    least = Math.min(least, out[i]);
  }
  // Only the colour: what all three would lose together (a grey ring) is not taken.
  for (let i = 0; i < 3; i++) out[i] = 1 - env * (out[i] - least);
  return out;
}

/**
 * Where the eye's antisolar ray meets a cloud top at height `topY`:
 *   sun   unit vector TO the sun [x, y, z]
 *   eye   [x, y, z]
 * Returns { x, z, dist, height } or null when the sun is not above the
 * horizon or the eye is not above the top.
 */
export function antisolarHit(sun, eye, topY, out = {}) {
  const h = eye[1] - topY;
  if (!(sun[1] > 1e-3) || !(h > 0)) return null;
  const d = h / sun[1];
  out.x = eye[0] - sun[0] * d;
  out.z = eye[2] - sun[2] * d;
  out.dist = d;
  out.height = h;
  return out;
}

/**
 * The shadow of something `size` metres across after falling `fall` metres
 * along the sun's ray: its edge is SUN_WIDTH × fall wide, so
 *   blur   that width, metres
 *   grow   how much bigger than the thing the whole soft shadow is (1 + blur/size)
 *   dark   how dark its middle is, 1 at the thing itself, falling as 1/grow²
 *          (the same shade spread over more cloud): nothing left a few
 *          hundred lengths away.
 */
export function penumbra(fall, size, out = {}) {
  const blur = SUN_WIDTH * Math.max(0, fall);
  const grow = 1 + blur / Math.max(0.5, size);
  out.blur = blur;
  out.grow = grow;
  out.dark = 1 / (grow * grow);
  return out;
}

/**
 * How strongly the glory shows, 0..1:
 *   sunElevDeg  the sun's height; under 4° there is none (and the ray would meet the cloud tens of kilometres off)
 *   dist        metres from the eye to the cloud along the antisolar ray: gone by 14 km
 *   height      metres the eye is above the top: fades in over the first 40 (in the top's own wisps there is no surface)
 *   haze        the weather's haze, 0..1
 *   fogDensity  the air's (exp²), so it goes as the cloud itself goes into the distance
 *   immersion   how far in cloud the eye is
 */
export function gloryStrength({ sunElevDeg, dist, height, haze = 0, fogDensity = 0, immersion = 0, daylight = 1 }) {
  const f = fogDensity * dist;
  return (
    sstep(4, 12, sunElevDeg) *
    daylight *
    (1 - sstep(3000, 14000, dist)) *
    sstep(3, 40, height) *
    (1 - 0.7 * Math.min(1, Math.max(0, haze))) *
    Math.exp(-f * f) *
    (1 - Math.min(1, immersion * 4))
  );
}
