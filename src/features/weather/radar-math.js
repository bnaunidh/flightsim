/**
 * The weather radar — the arithmetic, pure (no three.js, no DOM):
 * tests/features/weather-live.mjs puts storm cells where it wants them and
 * reads the returns back.
 *
 * A real airborne radar paints precipitation by how hard it is falling:
 * green light, yellow moderate, red heavy (and magenta extreme, which this
 * one leaves out). The returns come from the weather the game actually has:
 *
 *   - the storm cells clouds.js draws (sim.clouds.cells: x, z, size, vis):
 *     a red core under each, yellow round it, green at the edge
 *   - the rain the sky has where the player is (wx cond.rain/snow), broken
 *     into bands and patches by a slow noise, so a rainy day shows as rain
 *     on the screen and not as one flat colour
 *   - on the World Map, each region's own rain (wx.at), so a front far off
 *     shows at 80 NM
 *   - a disaster's storm (a tornado's parent cell, a typhoon) when one runs
 *
 * The sweep is polar: a 120° arc ahead, NR range bins by NA bearing bins,
 * one level per bin (0 nothing, 1 green, 2 yellow, 3 red).
 */

export const RANGES_NM = Object.freeze([10, 20, 40, 80]);
export const NM = 1852;
export const ARC_DEG = 120;
export const LEVELS = Object.freeze({ green: 0.18, yellow: 0.45, red: 0.72 });
export const COLOURS = Object.freeze(['rgba(0,0,0,0)', '#2fbf4a', '#e8d23a', '#e2382c']);

/** A precipitation intensity 0..1 as a radar level 0..3. */
export function levelOf(v) {
  return v >= LEVELS.red ? 3 : v >= LEVELS.yellow ? 2 : v >= LEVELS.green ? 1 : 0;
}

/** A cheap smooth noise 0..1 (value noise on a hashed lattice) — the rain's bands and patches. */
export function patchNoise(x, z, seed = 0) {
  const s = 1 / 5200;
  const X = x * s;
  const Z = z * s;
  const xi = Math.floor(X);
  const zi = Math.floor(Z);
  const fx = X - xi;
  const fz = Z - zi;
  const h = (i, j) => {
    let n = Math.imul(i + seed * 131, 374761393) ^ Math.imul(j - seed * 71, 668265263);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = h(xi, zi) + (h(xi + 1, zi) - h(xi, zi)) * u;
  const b = h(xi, zi + 1) + (h(xi + 1, zi + 1) - h(xi, zi + 1)) * u;
  return a + (b - a) * v;
}

/** The radius of a cell's red core, metres, by its size (clouds.js 0.85..1.2). */
export function coreRadius(cell) {
  return 2600 * (cell.size || 1);
}

/**
 * The precipitation intensity at (x, z), 0..1.
 *   cells   [{ x, z, size, vis }] — vis 0..1, how much of the cell is there
 *   rainAt  (x, z) → 0..1, the sky's own rain and snow there
 *   seed    for the patches
 *   extra   [{ x, z, r, v }] — anything else that rains hard (a disaster's cell)
 */
export function intensityAt(x, z, { cells = [], rainAt = null, seed = 0, extra = [] } = {}) {
  let v = 0;
  for (const c of cells) {
    if (!c || !(c.vis > 0.05)) continue;
    const r = coreRadius(c);
    const d = Math.hypot(x - c.x, z - c.z) / r;
    // 1 at the core, yellow out to ~1.4 r, green to ~2.3 r.
    const k = Math.exp(-d * d * 0.42) * c.vis;
    if (k > v) v = k;
  }
  for (const e of extra) {
    const d = Math.hypot(x - e.x, z - e.z) / Math.max(500, e.r);
    const k = Math.exp(-d * d * 0.42) * (e.v ?? 1);
    if (k > v) v = k;
  }
  if (rainAt) {
    const rain = rainAt(x, z) || 0;
    if (rain > 0.02) {
      // Bands and patches: some of a rainy sky is heavier, some is a gap.
      const n = patchNoise(x, z, seed) * 0.7 + patchNoise(x * 2.7 + 900, z * 2.7 - 400, seed + 3) * 0.3;
      const k = Math.min(0.85, rain * (0.25 + 1.15 * n));
      if (k > v) v = k;
    }
  }
  return v;
}

/**
 * Sweep the arc ahead into `out` (Uint8Array NR*NA, row-major by range):
 * own = { x, z, hdgDeg } (0 north, 90 east; north is -z), rangeM the scale.
 * Bin (i, j): range (i + 0.5) / NR of rangeM, bearing hdg - ARC/2 + (j + 0.5) / NA of ARC.
 */
export function sweep(own, rangeM, NR, NA, field, out = new Uint8Array(NR * NA)) {
  return sweepColumns(own, rangeM, NR, NA, field, out, 0, NA);
}

/** The same for the bearing columns j0 ≤ j < j1 only: a sweep spread over several frames, as a real antenna turns. */
export function sweepColumns(own, rangeM, NR, NA, field, out, j0, j1) {
  const h0 = own.hdgDeg - ARC_DEG / 2;
  for (let j = j0; j < j1; j++) {
    const b = ((h0 + ((j + 0.5) / NA) * ARC_DEG) * Math.PI) / 180;
    const sx = Math.sin(b);
    const sz = -Math.cos(b);
    for (let i = 0; i < NR; i++) {
      const r = ((i + 0.5) / NR) * rangeM;
      out[i * NA + j] = levelOf(intensityAt(own.x + sx * r, own.z + sz * r, field));
    }
  }
  return out;
}

/** Which bin (i, j) a world point falls in, or null when it is off the arc or out of range. */
export function binOf(own, rangeM, NR, NA, x, z) {
  const dx = x - own.x;
  const dz = z - own.z;
  const r = Math.hypot(dx, dz);
  if (r >= rangeM) return null;
  const brg = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  const rel = ((brg - own.hdgDeg + 540) % 360) - 180;
  if (Math.abs(rel) > ARC_DEG / 2) return null;
  const i = Math.min(NR - 1, Math.floor((r / rangeM) * NR));
  const j = Math.min(NA - 1, Math.floor(((rel + ARC_DEG / 2) / ARC_DEG) * NA));
  return { i, j };
}

/** The next range on the button: 10 → 20 → 40 → 80 → 10. */
export function nextRange(nm) {
  const i = RANGES_NM.indexOf(nm);
  return RANGES_NM[(i + 1) % RANGES_NM.length];
}
