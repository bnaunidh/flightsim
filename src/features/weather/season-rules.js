/**
 * Seasons — the rules, pure (no three.js, no DOM): tests/features/weather-live.mjs.
 *
 * The owner: "seasons yes sir". Spring, summer, autumn and winter, by the
 * real date (Settings → Season: Auto) or chosen. What a season changes:
 *
 *   the ground    autumn turns the green gold and russet, winter leaves it
 *                 dormant and puts snow on the high ground (a snow line by
 *                 season), spring is lush (terrain.js SEASON_LOOK)
 *   the trees     broadleaves and birches gold in autumn, bare and brown in
 *                 winter; conifers and palms keep their green
 *   the sun       the day of the year (world/atmos.js): a low winter sun and
 *                 a short day, a high summer one and a long day
 *   the weather   what the sky tends to do (world/wx.js phases): winter fog
 *                 and fronts, spring showers, summer storm cells, autumn fog
 *   the air       a surface temperature, so a cloud can be below freezing
 *                 (the icing emergency) and the freezing level moves
 *
 * By climate (world/wx.js climateFor): the tropics have a wet and a dry
 * season and never snow, the desert barely changes, the cold maps snow down
 * to the shore in winter. The World Map (many climates at once) keeps its
 * ground as it is and takes only the sun.
 */

export const SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);
export const SEASON_CHOICES = Object.freeze(['auto', ...SEASONS]);
export const SEASON_WORDS = Object.freeze({ spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' });

/** Meteorological seasons, northern hemisphere: Mar-May spring, Jun-Aug summer, Sep-Nov autumn, Dec-Feb winter (flipped south of the equator). */
export function seasonOfDate(date = new Date(), latitude = 46) {
  const m = (date instanceof Date ? date : new Date(date)).getMonth();
  let i = m >= 2 && m <= 4 ? 0 : m >= 5 && m <= 7 ? 1 : m >= 8 && m <= 10 ? 2 : 3;
  if (latitude < 0) i = (i + 2) % 4;
  return SEASONS[i];
}

/** The season in force for a setting ('auto' or a season). */
export function resolveSeason(setting, date = new Date(), latitude = 46) {
  return SEASONS.includes(setting) ? setting : seasonOfDate(date, latitude);
}

/** The middle of each season, as a day of the year (northern hemisphere): 15 Apr, 15 Jul, 15 Oct, 15 Jan. */
const MID_DAY = { spring: 105, summer: 196, autumn: 288, winter: 15 };
export function seasonDay(season, latitude = 46) {
  const d = MID_DAY[season] || MID_DAY.summer;
  return latitude < 0 ? ((d + 182 - 1) % 365) + 1 : d;
}

/*
 * What the ground and the trees look like. `autumn`, `winter`, `lush` are
 * 0..1 strengths for terrain.js; `snowLineM` the height the season's snow
 * starts at (0: none). `trees` multiplies each species' colour (scenery.js
 * names: palm, broadleaf, conifer, scrub, birch, thorn) — white is as built.
 */
const W = [1, 1, 1];
const GOLD = [1.32, 0.86, 0.42];
const BARE = [0.78, 0.66, 0.55];
const DRY = [1.08, 0.98, 0.78];
const LUSH = [0.94, 1.06, 0.92];
const FROST = [0.95, 0.98, 1.04];

const LOOKS = {
  temperate: {
    spring: { autumn: 0, winter: 0, lush: 0.55, snowLineM: 0, trees: { broadleaf: LUSH, birch: LUSH } },
    summer: { autumn: 0, winter: 0, lush: 0.15, snowLineM: 0, trees: {} },
    autumn: { autumn: 0.72, winter: 0, lush: 0, snowLineM: 0, trees: { broadleaf: GOLD, birch: GOLD, scrub: [1.15, 0.92, 0.6] } },
    winter: { autumn: 0.1, winter: 0.62, lush: 0, snowLineM: 420, trees: { broadleaf: BARE, birch: BARE, scrub: BARE, conifer: FROST } },
  },
  cold: {
    spring: { autumn: 0, winter: 0.2, lush: 0.2, snowLineM: 380, trees: {} },
    summer: { autumn: 0, winter: 0, lush: 0.3, snowLineM: 0, trees: { birch: LUSH } },
    autumn: { autumn: 0.5, winter: 0.1, lush: 0, snowLineM: 520, trees: { birch: GOLD, broadleaf: GOLD } },
    winter: { autumn: 0, winter: 0.7, lush: 0, snowLineM: 90, trees: { birch: BARE, broadleaf: BARE, conifer: FROST } },
  },
  tropical: {
    // A wet season and a dry one: greener July to October, straw-coloured by the end of the dry.
    spring: { autumn: 0, winter: 0.2, lush: 0, snowLineM: 0, trees: {} },
    summer: { autumn: 0, winter: 0, lush: 0.5, snowLineM: 0, trees: {} },
    autumn: { autumn: 0, winter: 0, lush: 0.3, snowLineM: 0, trees: {} },
    winter: { autumn: 0, winter: 0.45, lush: 0, snowLineM: 0, trees: { scrub: DRY } },
  },
  arid: {
    spring: { autumn: 0, winter: 0, lush: 0.12, snowLineM: 0, trees: {} },
    summer: { autumn: 0, winter: 0, lush: 0, snowLineM: 0, trees: {} },
    autumn: { autumn: 0, winter: 0, lush: 0, snowLineM: 0, trees: {} },
    winter: { autumn: 0, winter: 0, lush: 0, snowLineM: 1500, trees: {} },
  },
};
export const NEUTRAL_LOOK = Object.freeze({ autumn: 0, winter: 0, lush: 0, snowLineM: 0, trees: Object.freeze({}) });

/** The season's look for a climate ('temperate' | 'cold' | 'tropical' | 'arid'); `worldMap` true gives the neutral look. */
export function seasonLook(season, climate = 'temperate', { worldMap = false } = {}) {
  if (worldMap) return NEUTRAL_LOOK;
  const c = LOOKS[climate] || LOOKS.temperate;
  return c[season] || NEUTRAL_LOOK;
}

/** One tree species' colour multiplier for a look (white when the season leaves it alone). */
export function treeTint(look, species) {
  return (look && look.trees && look.trees[species]) || W;
}

/*
 * What the sky tends to do: multipliers on world/wx.js nextWeights (the
 * phases that may follow). 1 leaves a phase as likely as it was.
 */
const BIAS = {
  spring: { showers: 1.6, scattered: 1.2, storm: 0.8, cells: 1.1, fog: 0.8, mist: 1.0, haze: 0.8, snowShowers: 1.3 },
  summer: { cells: 1.8, storm: 1.5, showers: 1.2, haze: 1.5, clear: 1.2, fog: 0.4, mist: 0.6, overcast: 0.7, snow: 0.3 },
  autumn: { fog: 1.7, mist: 1.6, rain: 1.4, overcast: 1.3, cells: 0.7, storm: 0.8, haze: 0.8 },
  winter: { fog: 1.8, mist: 1.4, overcast: 1.5, rain: 1.3, snow: 1.8, snowShowers: 1.4, cells: 0.3, storm: 0.3, haze: 0.5, clear: 0.9 },
};
export function seasonBias(season) {
  return BIAS[season] || null;
}

/** Apply a season's bias to a { phase: weight } table, in place; returns it. */
export function biasWeights(weights, season) {
  const b = BIAS[season];
  if (!b) return weights;
  for (const k in weights) if (b[k] != null) weights[k] *= b[k];
  return weights;
}

/* ---------------------------------------------------------------- the air */

/** A season's mean surface temperature by climate, °C at the warmest part of the day. */
const SURFACE_C = {
  temperate: { spring: 14, summer: 24, autumn: 13, winter: 5 },
  cold: { spring: 4, summer: 15, autumn: 4, winter: -6 },
  tropical: { spring: 29, summer: 30, autumn: 29, winter: 27 },
  arid: { spring: 27, summer: 38, autumn: 27, winter: 16 },
};

/** The surface temperature, °C: the season's, cooler by night (a 9 °C day-night swing, lowest at dawn). */
export function surfaceTempC(climate = 'temperate', season = 'summer', hour = 14) {
  const base = (SURFACE_C[climate] || SURFACE_C.temperate)[season] ?? 15;
  const h = ((hour % 24) + 24) % 24;
  // Warmest about 15:00, coolest about 05:00.
  const swing = climate === 'arid' ? 14 : climate === 'tropical' ? 6 : 9;
  const k = 0.5 + 0.5 * Math.cos(((h - 15) / 24) * Math.PI * 2);
  return base - swing * (1 - k);
}

/** The standard lapse: 6.5 °C colder for every kilometre up. */
export const LAPSE_C_PER_M = 0.0065;

/** The outside air temperature at `altM` metres, from the surface's. */
export function oatC(surfaceC, altM) {
  return surfaceC - LAPSE_C_PER_M * Math.max(0, altM);
}

/** The height the air freezes at, metres (0 when the surface is already below freezing). */
export function freezingLevelM(surfaceC) {
  return Math.max(0, surfaceC / LAPSE_C_PER_M);
}
