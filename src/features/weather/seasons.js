/**
 * Seasons in the game (the rules: ./season-rules.js).
 *
 *   the ground   terrain.js SEASON_LOOK, one shared uniform: no rebuild, no
 *                new shader — the season is four numbers the ground reads
 *   the trees    each world's tree instances (scenery.js 'trees:<species>',
 *                woods.js 'trees:woods'): their material colour, a multiply
 *                over the vertex colours they were built with
 *   the sun      sim.weather's day of the year (world/atmos.js): the real
 *                date on Auto, the middle of the season otherwise
 *   the sky      world/wx.js WxTimeline's next phase, re-weighted by the
 *                season (season-rules.js biasWeights)
 *
 * Settings → Flying → Season: Auto (by the real date) / Spring / Summer /
 * Autumn / Winter (sim.settings.season). The World Map keeps its ground and
 * trees as they are (it is every climate at once) and takes only the sun.
 */
import { SEASON_LOOK, MAP } from '../../world/terrain.js';
import { WxTimeline, nextWeights, localise, climateFor } from '../../world/wx.js';
import { latitudeOf } from '../../world/weather.js';
import { dayOfYearOf } from '../../world/atmos.js';
import { SEASONS, SEASON_CHOICES, resolveSeason, seasonDay, seasonLook, treeTint, biasWeights, surfaceTempC, oatC, freezingLevelM } from './season-rules.js';

export const SEASON = { setting: 'auto', pinned: null, season: 'summer', climate: 'temperate', worldMap: false, look: null, applied: 0, trees: 0 };

export function seasonSetting(sim) {
  const s = sim && sim.settings && sim.settings.season;
  return SEASON_CHOICES.includes(s) ? s : 'auto';
}

function onWorldMap(sim) {
  try {
    const wp = sim && sim.worldPreview;
    return !!(wp && wp.active && wp.active());
  } catch (e) {
    return false;
  }
}

/** The map's climate for its seasons: its flora where it says (land-look.js reads the same), else wx.js climateFor. */
export function seasonClimate(map) {
  const f = map && map.scenery && map.scenery.flora;
  if (f === 'temperate') return 'temperate';
  if (f === 'boreal' || f === 'snow') return 'cold';
  if (f === 'tropical') return 'tropical';
  if (f === 'arid') return 'arid';
  return climateFor(map);
}

/** A running mission's own season (def.season): chapter 2's wildfire burns in fire season, whatever the date. */
export function authoredSeason(sim) {
  const r = sim && sim.runner;
  const s = r && r.status === 'running' && r.def && r.def.season;
  return SEASONS.includes(s) ? s : null;
}

/** The season and its look for the map in force; sets the ground, the trees and the sun. */
export function applySeason(sim, { date = new Date() } = {}) {
  const lat = latitudeOf(MAP);
  SEASON.setting = seasonSetting(sim);
  SEASON.pinned = authoredSeason(sim);
  SEASON.season = SEASON.pinned || resolveSeason(SEASON.setting, date, lat);
  SEASON.climate = seasonClimate(MAP);
  SEASON.worldMap = onWorldMap(sim);
  const look = seasonLook(SEASON.season, SEASON.climate, { worldMap: SEASON.worldMap });
  SEASON.look = look;
  SEASON_LOOK.value.set(look.autumn, look.winter, look.lush, look.snowLineM);
  SEASON.trees = tintTrees(sim, look);
  // The sun: the real day on Auto, the middle of the chosen season otherwise.
  const w = sim && sim.weather;
  if (w && typeof w.setLocation === 'function') {
    const doy = SEASON.setting === 'auto' && !SEASON.pinned ? dayOfYearOf(date.getTime()) : seasonDay(SEASON.season, lat);
    if (w.dayOfYear !== doy) w.setLocation(MAP, doy);
  }
  SEASON.applied++;
  return SEASON;
}

const SPECIES = ['palm', 'broadleaf', 'conifer', 'scrub', 'birch', 'thorn'];
/** The woods' cards are one material for a whole forest: the map's own kind of tree. */
function woodsSpecies() {
  const f = MAP && MAP.scenery && MAP.scenery.flora;
  return f === 'boreal' ? 'conifer' : f === 'temperate' ? 'broadleaf' : 'palm';
}

function tintTrees(sim, look) {
  const scene = sim && sim.scene;
  if (!scene || typeof scene.traverse !== 'function') return 0;
  let n = 0;
  scene.traverse((o) => {
    if (!o.name || !o.name.startsWith('trees:') || !o.material) return;
    const name = o.name.slice(6);
    if (name.startsWith('snow-')) return; // already a winter tree
    const species = name === 'woods' ? woodsSpecies() : SPECIES.includes(name) ? name : null;
    if (!species) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (!m || !m.color) continue;
      const t = treeTint(look, species);
      if (m.color.r !== t[0] || m.color.g !== t[1] || m.color.b !== t[2]) m.color.setRGB(t[0], t[1], t[2]);
      n++;
    }
  });
  return n;
}

/** The air: the surface temperature now and the temperature at a height (the icing emergency). */
export function surfaceC(sim) {
  const hour = sim && sim.weather ? sim.weather.hour : 14;
  return surfaceTempC(SEASON.climate, SEASON.season, hour);
}
export function oatAt(sim, altM) {
  return oatC(surfaceC(sim), altM);
}
export function freezingLevel(sim) {
  return freezingLevelM(surfaceC(sim));
}

/*
 * The sky's next phase, weighted by the season: the phases' own table
 * (wx.js nextWeights), the season's multipliers, the climate's snow for
 * rain. Installed once; the season it reads is SEASON's.
 */
let biased = false;
export function installSeasonBias() {
  if (biased) return;
  biased = true;
  const base = WxTimeline.prototype._pickNext;
  WxTimeline.prototype._pickNext = function pickNextBySeason(id) {
    if (!SEASON.look || SEASON.worldMap) return base.call(this, id);
    const w = biasWeights(nextWeights(id, this.climate, this.time), SEASON.season);
    let total = 0;
    for (const k in w) total += Math.max(0, w[k]);
    if (!(total > 0)) return base.call(this, id);
    let x = this.rng() * total;
    for (const k in w) {
      const v = Math.max(0, w[k]);
      if (x < v) return localise(k, this.climate);
      x -= v;
    }
    return base.call(this, id);
  };
}
