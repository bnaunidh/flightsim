/**
 * Marks on the water: the sums. Where, when, how bright, how long. No three.js; ./run.js draws.
 * (tests/features/stir.mjs)
 */

export const STIR = {
  /** Which water (a key, see keyOf), and the middle of it. */
  key: 1795259425,
  x: 1300,
  z: -4750,
  /** All of it within r0 metres of the middle, none past r1. */
  r0: 300,
  r1: 430,
  /** The sun this far under (degrees): begins, and is complete. */
  sun: [-9, -13],
  /** The moon: all of it below `moon[0]` lit, none above `moon[1]`; or the sky this covered. */
  moon: [0.3, 0.4],
  deck: [0.8, 0.92],
  /** A mark lasts 2 to 4 s, and takes this long to come up. */
  life: [2, 4],
  rise: 0.28,
  /** Speeds (m/s) at which a hull begins to leave any, and leaves its most. */
  speed: [0.4, 7],
  /** How many marks there can be at once. */
  pool: 420,
  /** The colour, linear: about 475 nm, as near as a screen comes. */
  colour: [0.02, 0.36, 1.0],
  /** The newest of it: lighter, a little towards green. */
  fresh: [0.1, 0.78, 1.0],
  /** Worked out at all only this near the middle (m). */
  reach: 1600,
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A map's key (FNV-1a of its id). */
export function keyOf(id) {
  let v = 2166136261;
  for (let i = 0; i < String(id).length; i++) {
    v ^= String(id).charCodeAt(i);
    v = Math.imul(v, 16777619);
  }
  return v >>> 0;
}

export function here(id) {
  return keyOf(id) === STIR.key;
}

/**
 * How much of it there is, 0..1: the sun well down, and the moon thin or behind cloud.
 *   sunElevDeg  the sun's height   moonLit  0..1 of the moon's face lit   deck  0..1 of the sky covered
 */
export function dark(sunElevDeg, moonLit, deck = 0) {
  const night = smooth(STIR.sun[0], STIR.sun[1], sunElevDeg);
  const thin = 1 - smooth(STIR.moon[0], STIR.moon[1], moonLit);
  const hidden = smooth(STIR.deck[0], STIR.deck[1], deck);
  return night * Math.max(thin, hidden);
}

/** How much of it at (x, z), 0..1. */
export function inZone(x, z) {
  return 1 - smooth(STIR.r0, STIR.r1, Math.hypot(x - STIR.x, z - STIR.z));
}

/**
 * A mark's brightness `age` seconds after it was made, 0..1: up over `rise`, then dying away,
 * gone by `life`. Smooth all the way: nothing snaps on or off.
 */
export function envelope(age, life) {
  if (age <= 0 || age >= life) return 0;
  const up = smooth(0, STIR.rise, age);
  const k = 3.2 / life;
  const down = Math.exp(-Math.max(0, age - STIR.rise * 0.5) * k);
  const out = 1 - smooth(life * 0.8, life, age);
  return up * down * out;
}

/** How much a hull moving at `v` m/s stirs, 0..1. */
export function bySpeed(v) {
  return smooth(STIR.speed[0], STIR.speed[1], Math.abs(v));
}

/** How much a rotor `agl` metres up stirs the water under it, 0..1, and how wide the ring is (m) for a rotor of radius `r`. */
export function byRotor(agl, r, out = {}) {
  out.k = Math.pow(1 - clamp(agl / 28, 0, 1), 1.3);
  out.ring = r * (1.5 + 1.1 * clamp(agl / 28, 0, 1));
  return out;
}

export const _test = { smooth, clamp };
