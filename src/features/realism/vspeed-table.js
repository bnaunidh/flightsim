/**
 * How each aeroplane gets going and stops, MEASURED in the game's own flight
 * model on Realistic (tools/vspeed-runs.mjs: full power from a standstill to
 * the card's rotate speed, then the throttle shut and full brakes, on a dry
 * runway and a wet one; a standard day, no wind, full tanks). ./rules.js
 * takeoffData() turns a row into V1 for the runway, the weight and the day.
 *
 *   id: [ rotate speed over the ground (m/s), mass measured at (kg),
 *         a0 (m/s²), beta, B (m/s²), res (m/s²) ]      (rules.js roughRun has the meaning)
 *
 * tests/features/realism-rules.mjs measures a few again and fails when a row
 * has drifted from the flight model (then: node tools/vspeed-runs.mjs --write).
 */

/* TABLE */
export const VSPEED_RUNS = Object.freeze({
  skylark: [26.8, 1150, 2.69, 0.14, 1.64, 0.53],
  courier: [32.1, 1640, 3.02, 0.13, 1.64, 0.43],
  meridian: [50.5, 18130, 3.12, 0.23, 1.94, 0.49],
  vanguard: [45.7, 8110, 7.72, -0.03, 1.51, -0.17],
  osprey: [46.4, 9930, 5.18, 0.15, 1.73, 0.22],
  tempest: [44.7, 14570, 2.69, 0.22, 2.02, 0.44],
  nightjar: [39.8, 11070, 3.56, 0.17, 2.42, 0.36],
  f22: [46.5, 7210, 8.61, -0.03, 2.26, -0.2],
  f35b: [47.2, 7320, 8.29, -0.02, 2.44, -0.18],
  fa18: [42.9, 7660, 8.07, -0.04, 2.32, -0.21],
  massimo: [42.1, 5860, 10.07, -0.08, 1.97, -0.47],
  a320: [47.2, 19780, 3.03, 0.23, 2.79, 0.48],
  b747: [51.5, 27580, 3.03, 0.27, 3.13, 0.5],
  a380: [50.1, 31030, 3.01, 0.28, 3.15, 0.53],
  tpose: [42.2, 5860, 10.06, -0.08, 1.74, -0.52],
  b737: [47.2, 19230, 3.05, 0.23, 3.02, 0.42],
  a321: [49.5, 22530, 2.97, 0.25, 3, 0.45],
  b787: [49.8, 25290, 3.12, 0.25, 3.32, 0.42],
  a350: [50.5, 26430, 3.09, 0.26, 3.36, 0.43],
  b777: [52, 29310, 3.09, 0.27, 3.37, 0.46],
  q400: [47, 14030, 3.22, 0.22, 3.17, 0.38],
  concorde: [50.8, 21950, 3.91, 0.02, 2.29, 0.25],
  belugaxl: [57.7, 29860, 2.13, 0.41, 3.27, 0.71],
  dreamlifter: [57.5, 32160, 2.16, 0.42, 3.17, 0.72],
  an225: [58, 32160, 2.23, 0.45, 2.9, 0.65],
  c5: [57.6, 31010, 2.14, 0.43, 2.99, 0.65],
  b1b: [52, 27090, 3.43, 0.23, 3.34, 0.4],
  c17: [56.5, 29880, 3.37, 0.3, 2.66, 0.66],
  a10: [45.5, 5870, 5.4, 0.16, 2.66, 0.11],
  petrel: [27.7, 1360, 1.5, 0.14, 0.98, 1.56],
  sr71: [69.9, 17970, 5.27, 0, 3.68, 0.5],
  b52: [57.9, 34470, 3.03, 0.35, 1.92, 0.7],
  sleigh: [22.9, 1410, 7.89, -0.06, 0.45, 0.94],
  speedster: [25.5, 1010, 4.2, 0.09, 1.54, 0.27],
  stormpetrel: [32.1, 1640, 3.02, 0.13, 1.64, 0.43],
  x1: [46, 8120, 8.13, 0.11, 1.48, -0.32],
  seaghost: [46.4, 9930, 5.18, 0.15, 1.73, 0.22],
  af1: [51.5, 27580, 3.03, 0.27, 3.13, 0.5],
});

/** The row for a roster type (a variant flies its parent's), or null when it was never measured. */
export function runFor(type) {
  if (!type) return null;
  return VSPEED_RUNS[type.id] || VSPEED_RUNS[type.variantOf] || null;
}
