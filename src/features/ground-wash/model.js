/**
 * The ground under the aircraft, and how hard the air off it is blowing —
 * the arithmetic half of ./fx.js, kept free of the GPU so node can check it.
 *
 * The owner: "for helicopter and planes remember the dust thing". Three kinds
 * of air reach the ground, and each is a number here:
 *
 *   ROTOR DOWNWASH  The disc pushes its own weight of air down every second.
 *                   Momentum theory gives the speed through the disc,
 *                   vi = sqrt(T / (2 rho A)): a light helicopter at the hover
 *                   about 10-13 m/s, a Chinook 15+. Near the ground that
 *                   column turns outwards as a wall jet, and it is the wall
 *                   jet that lifts the dust. Full under about 0.6 rotor
 *                   diameters, nothing left past 1.5 (rotorwash field data
 *                   and every pilot's brownout notes agree on about that).
 *   PROP / JET WASH The slipstream behind a propeller or an engine at high
 *                   power on the ground — the take-off roll, the run-up —
 *                   fading as the aeroplane climbs away from it.
 *   WHEELS          Tyres rolling fast on dry dirt, sand or grass throw a
 *                   trail of dust that hangs behind them.
 *
 * And the ground decides what that air picks up (classifySurface): dust off
 * dirt, a tan cloud off sand, mostly flattened grass and a few bits off a
 * lawn, spray and a ripple ring off water, powder off snow, a faint haze off
 * a dry runway (spray off a wet one), nothing at all off wet earth.
 *
 * Every function is pure and allocation-free (the `out` objects are the
 * caller's), so they can run every frame on a school iPad.
 */
import { heightAt, isPaved, iceAt, flatSurfaceAt, AIRPORT, MAP, PALETTE } from '../../world/terrain.js';
import { SNOW_COVER } from '../../render/surfaces.js';
import { coverAt, climateAt } from '../../world/worldmap/landcover.js';

const G = 9.81;
const RHO = 1.225;

const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The surface kinds, by number (no strings compared per frame). */
export const K = Object.freeze({ GRASS: 0, SAND: 1, DIRT: 2, ROCK: 3, SNOW: 4, PAVED: 5, WATER: 6 });
export const KIND_NAMES = ['grass', 'sand', 'dirt', 'rock', 'snow', 'paved', 'water'];

/*
 * What each ground gives up, per unit of air. `dust` the billowing cloud,
 * `debris` the small bits thrown out low (grass clippings, grit) — none off
 * water: white droplets streaming over dark sea sparkled (2-3% of the screen
 * flickering by the probe's eye, the spray mist alone none),
 * `disc` the pattern on the ground itself under a rotor (flattened grass
 * catching the light, the ripple ring on water, sand streaming), `col` the
 * cloud's colour (sRGB, before the map's own tint), `bits` the debris colour,
 * `life` how long a cloud puff hangs (s), `grow` how big it gets (x its
 * start), `fall` 1 for droplets that fall back, 0 for dust that drifts,
 * `roll` the dust off tyres and out of a slipstream along the surface (a
 * lawn's grass stands up to a rotor's wall jet better than its bare patches
 * stand up to a tyre).
 */
export const SURF = [
  /* grass */ { dust: 0.24, debris: 0.55, disc: 1.0, col: [0.78, 0.74, 0.60], bits: [0.36, 0.42, 0.22], life: 2.2, grow: 3.2, fall: 0, roll: 0.55 },
  /* sand  */ { dust: 1.0, debris: 0.25, disc: 0.55, col: [0.86, 0.77, 0.60], bits: [0.66, 0.56, 0.40], life: 3.4, grow: 3.4, fall: 0, roll: 1.0 },
  /* dirt  */ { dust: 0.85, debris: 0.3, disc: 0.45, col: [0.72, 0.62, 0.48], bits: [0.40, 0.33, 0.25], life: 3.0, grow: 3.3, fall: 0, roll: 1.0 },
  /* rock  */ { dust: 0.3, debris: 0.25, disc: 0.2, col: [0.60, 0.58, 0.55], bits: [0.42, 0.41, 0.39], life: 2.2, grow: 3.2, fall: 0, roll: 0.4 },
  /* snow  */ { dust: 1.0, debris: 0.2, disc: 0.5, col: [0.92, 0.94, 0.97], bits: [0.95, 0.96, 0.99], life: 3.6, grow: 3.6, fall: 0, roll: 0.9 },
  /* paved */ { dust: 0.1, debris: 0, disc: 0, col: [0.74, 0.74, 0.72], bits: [0.5, 0.5, 0.5], life: 1.8, grow: 3.0, fall: 0, roll: 0 },
  /* water */ { dust: 0.7, debris: 0, disc: 1.0, col: [0.88, 0.91, 0.94], bits: [0.92, 0.95, 0.98], life: 2.0, grow: 3.4, fall: 1, roll: 0 },
];

/*
 * The pool's size by graphics tier. Low is the school iPad: a couple of dozen
 * puffs, each bigger, no ground pattern except on water (the one place a
 * cloud alone does not read). The caps hold whatever is asked for: when the
 * pool is full a new puff is simply not made, and nothing alive is cut short.
 * What a dense cloud costs is fill (big soft quads over each other near the
 * camera), so fewer and larger is the cheaper way to the same look: measured
 * on High over sand, 113 puffs added 2.5-5.3 ms of GPU a frame, and as
 * much again with 80 a tenth larger: it is the size, so the sand, dirt and
 * snow clouds grow to 3.3-3.6 times their first size, not 4-4.4; see NOTES.
 */
export const TIER = Object.freeze({
  low: { cap: 24, debris: false, disc: 'water', size: 1.35 },
  medium: { cap: 56, debris: true, disc: 'all', size: 1.2 },
  high: { cap: 96, debris: true, disc: 'all', size: 1.0 },
  ultra: { cap: 150, debris: true, disc: 'all', size: 1.0 },
});
export const tierOf = (q) => TIER[q] || TIER.high;

/**
 * What the ground is at (x, z), into `out` = { kind, col: [3], bits: [3],
 * y, wet }. `y` the surface height (0 on the sea), `wet` how wet (0..1, the
 * rain's field wetness, render/surfaces.js). `slope` rise over run where the
 * caller has it (the rock test), else 0.
 */
export function classifySurface(x, z, wet, out, slope = 0) {
  const h = heightAt(x, z);
  out.wet = wet || 0;
  let kind;
  if (isPaved(x, z)) {
    kind = iceAt(x, z) ? K.SNOW : K.PAVED;
  } else if (h < 0) {
    kind = K.WATER;
  } else {
    const flat = flatSurfaceAt(x, z);
    if (flat === 'gravel') kind = K.DIRT;
    else if (flat === 'tarmac') kind = K.PAVED;
    else if (flat === 'ice') kind = K.SNOW;
    else if (flat === 'grass') kind = K.GRASS;
    else kind = MAP && MAP.landcover ? worldKind(x, z, h, slope) : islandKind(x, z, h, slope);
    // Snow lying from the weather covers whatever it is (terrain.js uSnowCover, above the tide line).
    if (kind !== K.PAVED && SNOW_COVER.value > 0.5 && h > 3) kind = K.SNOW;
  }
  out.kind = kind;
  out.y = kind === K.WATER ? 0 : h;
  tintFor(kind, out);
  return out;
}

/** The regular maps: the terrain shader's own weights (terrain.js buildChunk), worked out at one point. */
function islandKind(x, z, h, slope) {
  const pal = PALETTE || {};
  if (pal.snow && smoothstep(pal.snow[0], pal.snow[1], h) > 0.5) return K.SNOW;
  // The airfield plateau is mown grass, never sand or rock.
  const field = AIRPORT && Math.abs(x) < 900 && z > -420 && z < 360 && Math.abs(h - (AIRPORT.elev || 0)) < 3;
  const sand = field ? 0 : 1 - smoothstep(2, 30, h);
  const rock = field ? 0 : clamp01(smoothstep(0.3, 0.95, slope) * 0.9 + smoothstep(150, 300, h) * 0.5);
  if (rock > 0.55) return K.ROCK;
  // Mostly sand in the shader's own blend (under about 11 m): a mix of the two reads as grass from the cockpit.
  if (sand > 0.65) return K.SAND;
  // A dry map paints its grass gold-brown (Ironhead's red multiplier is 2.45): that ground is dirt.
  const g = pal.grass;
  if (g && g[0] > 1.3 && g[0] > g[1] * 1.4) return K.DIRT;
  return K.GRASS;
}

const COVER = new Float32Array(15);
/** The World Map: its land cover and biomes (worldmap/landcover.js, worldmap/biomes.js once loaded). */
function worldKind(x, z, h, slope) {
  COVER.fill(0);
  coverAt(x, z, h, slope, false, COVER);
  const cold = climateAt(z).cold;
  if (h > 1150 || (cold > 0.5 && h > 6)) return K.SNOW;
  if (COVER[0] > 0.5 || COVER[11] > 0.5) return K.SAND;
  if (COVER[2] > 0.6) return K.ROCK;
  if (COVER[12] > 0.5) return K.DIRT;
  return K.GRASS;
}

/** The cloud and debris colours for a kind, with the map's own ground tint (PALETTE), into out.col / out.bits. */
function tintFor(kind, out) {
  const s = SURF[kind];
  const pal = PALETTE || {};
  const t = kind === K.SAND || kind === K.DIRT ? pal.sand : kind === K.GRASS ? pal.grass : kind === K.ROCK ? pal.rock : null;
  // Tints are multipliers on a texture (up to 2.45 on a dry map): only their balance is taken, gently.
  let m0 = 1, m1 = 1, m2 = 1;
  if (t && kind !== K.GRASS) {
    const mx = Math.max(t[0], t[1], t[2], 1e-3);
    const lum = (t[0] + t[1] + t[2]) / 3;
    const k = Math.min(1.15, Math.max(0.55, lum));
    m0 = 0.5 + 0.5 * (t[0] / mx) * k;
    m1 = 0.5 + 0.5 * (t[1] / mx) * k;
    // A neutral tint (1, 1, 1) leaves the colour exactly as it is; a dark one (Ember's ash) darkens it.
    m2 = 0.5 + 0.5 * (t[2] / mx) * k;
  }
  out.col[0] = Math.min(1, s.col[0] * m0);
  out.col[1] = Math.min(1, s.col[1] * m1);
  out.col[2] = Math.min(1, s.col[2] * m2);
  out.bits[0] = Math.min(1, s.bits[0] * m0);
  out.bits[1] = Math.min(1, s.bits[1] * m1);
  out.bits[2] = Math.min(1, s.bits[2] * m2);
  return out;
}

/**
 * How much the surface gives up once the rain is on it: wet earth does not
 * dust; a wet runway, wet grass and the sea throw spray instead (`spray`
 * 0..1, drawn as water). { dust, spray } into `out`.
 */
export function wetShare(kind, wet, out) {
  const w = clamp01(wet);
  if (kind === K.WATER) {
    out.dust = 1;
    out.spray = 0;
  } else if (kind === K.SNOW) {
    out.dust = 1 - w * 0.5;
    out.spray = 0;
  } else {
    out.dust = 1 - smoothstep(0.15, 0.55, w);
    out.spray = smoothstep(0.35, 0.8, w) * (kind === K.PAVED ? 1 : 0.5);
  }
  return out;
}

/**
 * Rotor downwash at the ground, into `out` = { level, vi, hubH, ringR }:
 * `level` 0..~1.8 (1 = a light helicopter at the hover just off the ground),
 * `vi` the induced speed through the disc (m/s), `ringR` the radius the
 * outwash ring starts at (m).
 *
 * `lift` the rotor thrust as a share of the empty weight (physics.js
 * _rotorLift; about 1 at the hover), `massKg`, `R` the rotor radius,
 * `tandem` two discs, `hubH` the hub's height over the surface (m), `gs`
 * the ground speed (m/s), `engineOn`.
 */
export function downwash(lift, massKg, R, tandem, hubH, gs, engineOn, out) {
  out.hubH = hubH;
  out.vi = 0;
  out.level = 0;
  out.ringR = R;
  if (!engineOn || !(R > 0) || !(massKg > 0)) return out;
  // At flat pitch (the lever down, sitting on the pad) the blades move next to no air: thrust from
  // the lever's share above that, so an idling rotor on the ground stirs nothing and a hover blows in full.
  const l = Math.max(0, lift);
  const T = l * smoothstep(0.4, 0.9, l) * massKg * G;
  const A = Math.PI * R * R * (tandem ? 2 : 1);
  const vi = Math.sqrt(T / (2 * RHO * A));
  out.vi = vi;
  const D = 2 * R;
  // Full under 0.6 D, gone at 1.5 D: the wall jet is what lifts the dust, and above that it never forms.
  const near = 1 - smoothstep(0.6 * D, 1.5 * D, hubH);
  // Translational lift: flying out of its own wake, the column is swept behind and spread thin.
  const sweep = 1 - 0.75 * smoothstep(12, 38, gs);
  out.level = Math.min(1.8, vi / 11) * near * sweep;
  // The wall jet leaves the column a little outside the tips, further the higher the disc.
  out.ringR = R * (0.85 + 0.35 * Math.min(1, hubH / D));
  return out;
}

/**
 * Prop wash or jet blast on the ground behind an aeroplane, 0..1: `thrust`
 * the engine's share of full power (0..1), `agl` the height (m), `span` the
 * wingspan (m). Full on the ground at full power, gone by about 0.4 span
 * plus a few metres up; below a third of power next to nothing.
 */
export function engineWash(thrust, agl, span, engineOn) {
  if (!engineOn) return 0;
  const p = smoothstep(0.3, 0.95, thrust);
  const reach = 0.4 * Math.max(8, span) + 3;
  return p * (1 - smoothstep(0.2 * reach, reach, Math.max(0, agl)));
}

/** Dust off the tyres, 0..1 per wheel, by ground speed (m/s): from a fast walk to full by take-off speed. */
export function wheelDust(gs, onGround) {
  if (!onGround) return 0;
  return smoothstep(6, 32, gs);
}

/**
 * How many puffs a second for a level, given the pool: at level 1 on the
 * most dusty ground the emitter would fill `share` of the pool over a puff's
 * life, so a full-strength hover leaves room for the wheels and the debris.
 */
export function rateFor(level, cap, life, share = 0.7) {
  return (Math.max(0, level) * cap * share) / Math.max(0.5, life);
}
