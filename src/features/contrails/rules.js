/**
 * Contrails: when one forms, how long it lasts, and how it ages. Pure sums,
 * no three.js (tests/features/contrails.mjs runs them in plain node; the
 * shader in ../contrails.js is built from the same numbers).
 *
 * WHEN. A contrail is the engine's water freezing in air too cold to hold
 * it: in practice colder than about -40 C (the Schmidt-Appleman line for a
 * jet at cruise levels), which the standard atmosphere reaches at 8,460 m.
 * So: nothing low down, a ragged start between -37 and -42 C, full above.
 * A warm day pushes the level up, a cold one brings it down (the weather's
 * own outside air temperature is what is asked).
 *
 * HOW LONG. In dry air the ice sublimes in seconds: a short white stub a few
 * aircraft lengths long. In air already moist enough for ice (the days with
 * cirrus and layered cloud about) it persists for minutes and spreads.
 * Which kind of day it is, is fixed for the flight from the weather and its
 * seed, so every trail in the same sky behaves alike.
 *
 * HOW IT AGES. One trail an engine, starting a little behind it (the
 * exhaust has to cool and mix first). Within seconds the wing's two vortices
 * wind each side's trails into one; the two then sink together some tens of
 * metres, widen, drift with the wind, break into puffs and fade.
 */

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** The air temperature (C) at which a trail starts to form, and at which it forms fully. */
export const FORM_C = Object.freeze([-37, -42]);
/** Never below this height, whatever the thermometer says (m). */
export const FLOOR_M = 6000;
/** And, up in the thin dry stratosphere, never above this: at 50 hPa the exhaust has to meet air colder than -59 C, and the standard air there is -56.5. */
export const ROOF_M = Object.freeze([16000, 19500]);
/** The standard atmosphere, for when the weather has no thermometer of its own (C). */
export const isaC = (altM) => Math.max(-56.5, 15 - 0.0065 * Math.max(0, altM));

/** 0..1: how fully a contrail forms at this height in air this cold. */
export function forms(altM, oatC = isaC(altM)) {
  if (!(altM > FLOOR_M)) return 0;
  return sstep(FORM_C[0], FORM_C[1], oatC) * sstep(FLOOR_M, FLOOR_M + 800, altM) * (1 - sstep(ROOF_M[0], ROOF_M[1], altM));
}

/** The gap behind the engine before the trail shows, in metres (about a wingspan and a half for an airliner). */
export const GAP_M = 30;
/** Seconds over which each side's trails are wound into that wing's vortex. */
export const MERGE_S = Object.freeze([1.5, 9]);
/** How far the pair sinks (m) and how fast it gets there (s). */
export const SINK_M = 90;
export const SINK_S = 70;
/** A young trail's half-width: the exhaust's own, then what the vortex stirs it to (m), over these seconds. */
export const CORE_M = 0.9;
export const STIR_M = 5.5;
export const STIR_S = 5;

/** Half-width of one trail at an age (m): the stirring, then the slow spread of the day (`spread`, m per s^0.85). */
export function halfWidth(ageS, spread) {
  const a = Math.max(0, ageS);
  return CORE_M + STIR_M * (1 - Math.exp(-a / STIR_S)) + spread * Math.pow(a, 0.85);
}

/** How far down the trail has sunk at an age (m). */
export function sink(ageS) {
  return SINK_M * (1 - Math.exp(-Math.max(0, ageS) / SINK_S));
}

/** An engine's distance off the centreline at an age (m): from its own place to its wing's vortex. */
export function lateral(engineX, vortexX, ageS) {
  if (Math.abs(engineX) < 0.5) return engineX;
  const m = sstep(MERGE_S[0], MERGE_S[1], ageS);
  return engineX + (Math.sign(engineX) * vortexX - engineX) * m;
}

/**
 * How much of the trail is left at an age, 0..1: nothing in the gap behind
 * the engine, then all of it, thinning as it widens (the same ice over more
 * sky), gone at the end of its life.
 */
export function opacity(ageS, { life, spread, speed = 230 }) {
  const gap = GAP_M / Math.max(40, speed);
  const start = sstep(gap, gap * 2.2, ageS);
  const end = 1 - sstep(0.55 * life, life, ageS);
  // The same ice over more width: twice as wide, half as thick to look through.
  const thin = Math.min(1, 6.4 / halfWidth(ageS, spread));
  return 0.85 * start * end * thin;
}

/** A steady 0..1 from a seed and a salt (mulberry32, one draw). */
function draw(seed, salt) {
  let a = ((seed >>> 0) ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  a = (a + 0x6d2b79f5) >>> 0;
  let t = a;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * The day's upper air, fixed for the flight: { humid 0..1, life s, spread }.
 * `cond` is the weather's own condition (cloud, deck, haze, mist, rain, each
 * 0..1 where it has them); more cloud about means moister air aloft, and the
 * seed moves it a third of the way either side, so a clear day is usually a
 * day of short trails and now and then one of long ones.
 *   humid < 0.45   dry: 5 to 16 s (a stub one to four kilometres long)
 *   above          persistent: 40 s rising to 7 minutes, and spreading
 */
export function upperAir(cond = {}, seed = 0) {
  const n = (v) => (Number.isFinite(v) ? clamp(v, 0, 1) : 0);
  const wet = Math.max(n(cond.cloud), n(cond.deck) * 0.9, n(cond.rain), n(cond.mist) * 0.5);
  const humid = clamp(0.18 + 0.55 * wet + 0.1 * n(cond.haze) + (draw(seed, 7) - 0.5) * 0.66, 0, 1);
  if (humid < 0.45) {
    const k = humid / 0.45;
    return { humid, persistent: false, life: 5 + 11 * k, spread: 0.05 };
  }
  const k = (humid - 0.45) / 0.55;
  return { humid, persistent: true, life: 40 * Math.pow(10.5, k), spread: 0.12 + 0.3 * k };
}

/** The spacing of a trail's points (m), so `points` of them cover its whole life at this speed. */
export function spacing(speed, life, points) {
  return clamp((speed * life) / Math.max(8, points - 6), 45, 1500);
}

/** High traffic for the day: `n` straight crossings of the sky, from the seed. Each { x, z, dx, dz, alt, speed, t0 }. */
export function crossings(seed, n, { centreX = 0, centreZ = 0, reach = 60000 } = {}) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const brg = draw(seed, 20 + i * 5) * Math.PI * 2;
    const off = (2500 + draw(seed, 21 + i * 5) * 11000) * (draw(seed, 22 + i * 5) < 0.5 ? -1 : 1);
    const dx = Math.sin(brg);
    const dz = -Math.cos(brg);
    // Abeam the middle at `off` metres to the right of track; started `reach` back.
    const ax = centreX + dz * -off;
    const az = centreZ + dx * off;
    out.push({
      x: ax - dx * reach,
      z: az - dz * reach,
      dx,
      dz,
      alt: 9600 + Math.round(draw(seed, 23 + i * 5) * 6) * 300,
      speed: 225 + draw(seed, 24 + i * 5) * 25,
      // Where along its way it is as the flight starts (the first is always well on its way in).
      t0: (i === 0 ? 0.3 + draw(seed, 25) * 0.25 : draw(seed, 25 + i * 5) * 0.8) * ((2 * reach) / 235),
      reach,
    });
  }
  return out;
}

export { sstep, clamp, draw };
