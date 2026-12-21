/**
 * The numbers behind the sea's sound (./sea.js), pure so the node test can
 * hold each one without a sound card: how far the waterline is, what is left
 * of the surf at that distance and height, what a cockpit does to it, how the
 * swell comes in sets.
 */

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const frac = (x) => x - Math.floor(x);
const TAU = Math.PI * 2;

/** Metres. Full surf inside NEAR of the waterline, none past FAR; none above GONE metres over the ground. */
export const SURF_NEAR = 40;
export const SURF_FAR = 900;
export const AGL_GONE = 150;

/** The rings the probe looks along (m), eight bearings each, every other ring turned half a step. */
export const RINGS = [20, 45, 90, 160, 280, 450, 700, 950];
const BEARINGS = 8;

/**
 * Where the waterline is from (x, z). `h(x, z)` is the ground's height, under
 * 0 in the sea. Rings outward until one finds the other side (water from the
 * land, land from the water), then four halvings along that bearing. At most
 * 64 + 4 x 8 heights, and it stops at the first ring that finds anything.
 * Writes { sea, dist, dx, dz } into `out`: `sea` the ear is over water, `dist`
 * metres to the waterline (Infinity: none within reach), (dx, dz) the unit
 * bearing to it.
 */
export function shoreProbe(h, x, z, out = {}) {
  const sea = h(x, z) < 0;
  out.sea = sea;
  out.dist = Infinity;
  out.dx = 0;
  out.dz = 0;
  out.calls = 1;
  let inner = 0;
  for (let i = 0; i < RINGS.length; i++) {
    const r = RINGS[i];
    for (let k = 0; k < BEARINGS; k++) {
      const a = ((k + (i & 1) * 0.5) / BEARINGS) * TAU;
      const cx = Math.sin(a);
      const cz = -Math.cos(a);
      out.calls++;
      if (h(x + cx * r, z + cz * r) < 0 === sea) continue;
      let lo = inner;
      let hi = r;
      for (let j = 0; j < 4; j++) {
        const mid = (lo + hi) / 2;
        out.calls++;
        if (h(x + cx * mid, z + cz * mid) < 0 === sea) lo = mid;
        else hi = mid;
      }
      const d = (lo + hi) / 2;
      if (d < out.dist) {
        out.dist = d;
        out.dx = cx;
        out.dz = cz;
      }
    }
    if (out.dist < Infinity) break;
    inner = r;
  }
  return out;
}

/** What is left of the surf `d` metres from the waterline (slant distance), heard from the land or from the water. */
export function byShore(d, overSea = false) {
  if (!(d < SURF_FAR)) return 0;
  const r = Math.max(0, d - SURF_NEAR);
  const k = 1 / (1 + (r / 160) ** 1.7);
  return k * (1 - smooth(SURF_FAR * 0.6, SURF_FAR, d)) * (overSea ? 0.6 : 1);
}

/** ...and `agl` metres above the ground or the water: all of it on the ground, none by AGL_GONE. */
export function byHeight(agl) {
  const k = 1 - smooth(4, AGL_GONE, agl);
  return k * k;
}

/** How rough the sea is, 0..1, from the wind (kt) and the storm (weather.cond.storm). */
export function roughness(windKts = 0, storm = 0) {
  return clamp(0.75 * clamp(windKts / 35, 0, 1) + 0.35 * clamp(storm, 0, 1), 0, 1);
}

/** One breaker, `p` 0..1 through it: up fast as it breaks, a long wash back down the sand. */
export function breaker(p) {
  return p < 0.16 ? smooth(0, 0.16, p) : Math.exp(-(p - 0.16) * 3.4);
}

/**
 * The synthesised surf's level, 0.2..1, at `t` seconds: two wave trains whose
 * periods wander (about 10 s and 13 s, each a few per cent either way over a
 * minute) and never line up the same way twice, under a slow rise and fall of
 * sets. A rough sea comes in faster and fills the gaps between waves.
 */
export function swell(t, rough = 0) {
  const speed = 1 + rough * 0.35;
  const p1 = frac((t * speed) / 9.7 + 0.21 * Math.sin(t / 37));
  const p2 = frac((t * speed) / 13.3 + 0.37 + 0.27 * Math.sin(t / 53 + 1.3));
  const w = Math.max(breaker(p1), 0.72 * breaker(p2));
  const floor = 0.2 + 0.25 * rough;
  return floor + (1 - floor) * w * sets(t);
}

/** Sets: a slow rise and fall, 0.6..1, that never repeats on a beat. */
export function sets(t) {
  return 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(t / 29 + 0.8 * Math.sin(t / 71)));
}

/** Water against a hull, 0.2..1: two uneven trains of slaps, a second or two apart. */
export function lap(t, rough = 0) {
  const s = 1 + rough * 0.5;
  const a = Math.max(0, Math.sin(TAU * ((t * s) / 1.37 + 0.3 * Math.sin(t / 5.1)))) ** 6;
  const b = 0.7 * Math.max(0, Math.sin(TAU * ((t * s) / 2.11 + 0.2 + 0.4 * Math.sin(t / 7.3)))) ** 8;
  return 0.2 + 0.8 * Math.max(a, b);
}

/** Levels at the loudest: the surf and the lapping as synthesised, and each recording's share. */
export const LEVEL = { surf: 0.44, lap: 0.6, recSurf: 0.85, recLap: 0.9 };
/** With a recording playing, the synth under it keeps this much (the sets, the low roar). */
export const SYNTH_UNDER = 0.22;

/**
 * Everything the sea's voice needs this frame, from where the ear is. Pure.
 *
 * ear: { shore, overSea, agl, alt, afloat, hull, speed, inside, doors, rpm,
 *        windKts, storm, night, panTo }
 *   shore    metres to the waterline on the ground (Infinity: none in reach)
 *   overSea  the ear is over water
 *   agl      the ear above the ground or the water under it; alt: above sea level
 *   afloat   the aircraft (or the boat) is on the water; hull: metres from the ear to it; speed: its speed, m/s
 *   inside   in the cockpit or the cabin; doors: a door is open
 *   rpm      the engine's lever, 0 with the engines off
 *   panTo    -1..1, the waterline left or right of where the ear faces
 *
 * Returns { surf, lap, cut, rough, pan }: two levels 0..1 (before LEVEL), the
 * low-pass (Hz) both go through, and where the surf sits left to right.
 */
export function seaMix(ear, out = {}) {
  const rough = roughness(ear.windKts, ear.storm);
  // Calmer at night (the sea breeze dies), rougher and louder in wind and storm.
  const state = (ear.night ? 0.82 : 1) * (0.85 + 0.65 * rough);
  // A cockpit or a cabin shuts most of it out; an open door lets some back in.
  const room = ear.inside ? (ear.doors ? 0.5 : 0.28) : 1;
  // A running engine covers it: the sea steps well back under the engine (most of the way by idle), and the
  // engine is never turned down. Engines off, all of it.
  const masked = 1 - 0.62 * clamp((ear.rpm || 0) / 0.15, 0, 1) - 0.1 * clamp((ear.rpm || 0), 0, 1);
  const slant = Math.hypot(ear.shore, Math.max(0, ear.alt || 0));
  const surf = byShore(slant, ear.overSea) * byHeight(ear.agl) * state * room * masked;
  // Against the hull: only afloat, only near it, and gone once she is moving (the wash is the hull's own sound).
  const hull = ear.afloat ? 1 / (1 + (Math.max(0, ear.hull || 0) / 45) ** 2) : 0;
  const lapping = hull * byHeight((ear.agl || 0) * 4) * (1 - smooth(4, 15, ear.speed || 0)) * (0.8 + 0.5 * rough) * (ear.night ? 0.9 : 1) * room * masked;
  // The air takes the top off distant surf; a room takes more.
  const air = clamp(900 + 11000 * Math.exp(-slant / 400), 900, 12000);
  out.surf = surf < 0.0015 ? 0 : surf;
  out.lap = lapping < 0.0015 ? 0 : lapping;
  out.cut = ear.inside ? Math.min(air, ear.doors ? 2200 : 850) : ear.afloat && lapping > surf ? 9000 : air;
  out.rough = rough;
  // Close to the waterline it is on one side; far off, or out on the water, it is all round.
  out.pan = ear.overSea ? 0 : clamp(ear.panTo || 0, -1, 1) * 0.65 * (1 - smooth(60, 500, ear.shore));
  return out;
}
