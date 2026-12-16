/**
 * Snow for the holidays (the owner, 2026-12-14: "add snow and stuff") and the
 * aeroplanes' holiday dress made visible from behind ("planes should have
 * decorations"): the rules, in node. What a player SEES is
 * tests/features/festive-snow.browser.js and festive-planes.browser.js.
 */
import { readFileSync } from 'node:fs';
const SRC = new URL('../../src/', import.meta.url).href;
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
let n = 0;
let fails = 0;
const ok = (name, pass, detail = '') => { n++; if (!pass) fails++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };

const fest = read('src/features/festive.js');
const snow = read('src/features/festive/snow.js');
const planes = read('src/features/festive/planes.js');
const surf = read('src/render/surfaces.js');
const precip = read('src/world/precip.js');
const terrain = read('src/world/terrain.js');
const wterrain = read('src/world/worldmap/world-terrain.js');
const store = read('src/core/storage.js');
const menus = read('src/ui/menus.js');
const sw = read('sw.js');

if (typeof globalThis.window === 'undefined') globalThis.window = { addEventListener() {}, devicePixelRatio: 1 };
const FS = await import(SRC + 'features/festive.js');
const SN = await import(SRC + 'features/festive/snow.js');
const SU = await import(SRC + 'render/surfaces.js');
const PR = await import(SRC + 'world/precip.js');

/* ---- the setting ---- */
ok("Snow: 'auto' follows the decorations, On and Off are the player's", FS.snowOn('auto', true) && !FS.snowOn('auto', false) && FS.snowOn('on', false) && !FS.snowOn('off', true));
ok("the setting defaults to 'auto'", /festiveSnow: 'auto'/.test(store));
ok('Settings → Graphics has the Snow picker under Holiday decorations (works by touch: a select)', /<select data-set="festive">[\s\S]{0,700}<select data-set="festiveSnow">\s*<option value="auto">[\s\S]{0,200}<option value="on">On<\/option>\s*<option value="off">Off<\/option>/.test(menus));
ok('fetched only while the snow is wanted (a dynamic import, not a static one), and in the offline cache', /import\('\.\/festive\/snow\.js'\)/.test(fest) && !/^import .*festive\/snow/m.test(fest) && /src\/features\/festive\/snow\.js/.test(sw));
ok('nothing of the first load imports the snow module', ![surf, precip, terrain, wterrain, menus, store].some((s) => /import[^;\n]*festive\/snow/.test(s)));

/* ---- off is today's game ---- */
ok('at rest the season adds nothing: no floor, no fall', SU.SNOW_SEASON.floor === 0 && SU.SNOW_SEASON.fall === 0 && SU.SNOW_BEACH.value === 0);
{
  const w = { cond: { snow: 0, rain: 0, cloud: 0.2 } };
  SU.SNOW_COVER.value = 0;
  SU.updateSurfaces(w, 1);
  ok('...and the ground stays bare under a clear sky', SU.SNOW_COVER.value === 0 && PR.snowIntensity(w, { precip: null }) === 0);
  SU.SNOW_SEASON.floor = SN.COVER;
  SU.SNOW_COVER.value = SN.COVER;
  SU.updateSurfaces(w, 600);
  ok('with the floor up the lying snow does not melt, and it is the season\'s (the beaches keep clear)', SU.SNOW_COVER.value === SN.COVER && SU.SNOW_BEACH.value === 1, `${SU.SNOW_COVER.value}`);
  SU.updateSurfaces({ cond: { snow: 0.8, rain: 0, cloud: 1 } }, 600);
  ok('...the weather\'s own snow still lies deeper, and then it is the weather\'s', SU.SNOW_COVER.value === 1 && SU.SNOW_BEACH.value === 0);
  SU.SNOW_SEASON.fall = 0.3;
  ok('the season\'s fall is the gentle one, and gives way to rain and to the weather\'s own snow', PR.snowIntensity(w, { precip: null }) === 0.3 && PR.snowIntensity({ cond: { rain: 0.5, snow: 0 } }, { precip: null }) === 0 && PR.snowIntensity({ cond: { rain: 0, snow: 0.7 } }, { precip: null }) === 0.7);
  SU.SNOW_SEASON.floor = 0;
  SU.SNOW_SEASON.fall = 0;
  SU.SNOW_COVER.value = 0;
  SU.updateSurfaces(w, 1);
}

/* ---- the fall: near the ground, slow ---- */
ok('the fall is whole on the ground at a walk, a taxi and a drive', SN.fallFade(2, 0) === 1 && SN.fallFade(30, 15) === 1 && SN.fallFade(100, 20) === 1);
ok('...thins with height and is gone by 450 m', SN.fallFade(250, 0) < 0.8 && SN.fallFade(250, 0) > 0.2 && SN.fallFade(450, 0) === 0 && SN.fallFade(3000, 0) === 0);
ok('...thins with speed and is gone by 70 m/s (an airliner at approach speed has none in its windscreen)', SN.fallFade(10, 45) < 0.8 && SN.fallFade(10, 45) > 0.2 && SN.fallFade(10, 70) === 0 && SN.fallFade(10, 250) === 0);
{
  let mono = true;
  for (let v = 0; v < 100; v++) if (SN.fallFade(10, v + 1) > SN.fallFade(10, v) + 1e-9) mono = false;
  for (let h = 0; h < 600; h += 5) if (SN.fallFade(h + 5, 0) > SN.fallFade(h, 0) + 1e-9) mono = false;
  ok('...and only ever one way: never back up with more height or more speed (nothing to pulse)', mono);
}
ok('Low graphics has no flakes; Medium fewer than High', SN.FALL.share.low === 0 && SN.FALL.share.medium < SN.FALL.share.high && SN.FALL.share.high <= 0.5);
ok('the flakes only ever lighten what is behind them (no dark specks over sunlit snow)', /blendEquation = seasonal \? THREE\.MaxEquation/.test(precip) && /uLighten/.test(precip));
ok('no flakes indoors or on the menu', /cabinWalk && sim\.cabinWalk\.active/.test(snow) && /sim\.state === 'menu'/.test(snow));
ok('no flakes round a seated passenger either (the cabin windows draw their own)', /sim\.paxTrip && sim\.paxTrip\.active && sim\.paxTrip\.inside/.test(snow) && /get inside\(\) \{ return S\.active && S\.view !== 'outside' && !!S\.cabin && !onFoot\.active; \}/.test(read('src/features/passenger/index.js')));
ok('flash-safe: nothing in the snow is driven by a clock', !/requestAnimationFrame|Math\.sin\([^)]*(time|clock|now)|performance\.now|Date\.now|emissiveIntensity\s*=/.test(snow));

/* ---- the cover ---- */
ok('the ground\'s cover is the terrain\'s own snow term, kept off the sand', /uniform float uSnowBeach;/.test(terrain) && /1\.0 - uSnowBeach \* smoothstep\(0\.25, 0\.6, vBlend\.x\)/.test(terrain) && /uSnowBeach \* clamp\(bio\.x/.test(wterrain));
ok('roofs and trees are dusted by name; pavement, paint, roads and streets are not on the list', (() => {
  const names = snow.slice(snow.indexOf('const DUST_NAMES'), snow.indexOf('];', snow.indexOf('const DUST_NAMES')));
  return /roofs\?/.test(names) && /trees:/.test(names) && !/pavement|runway|paint|road|street|apron|shoulder|taxi/i.test(names);
})());
ok('Low graphics leaves the roofs and trees alone (the ground alone is white)', /N\.dust\.value = tier === 'low' \? 0 : 1/.test(snow) && /if \(tier !== 'low'\) dustScene/.test(snow));
ok('no snowmen', !/snowm[ae]n/i.test(snow.replace(/No snowmen\./, '')) && !/carrot|scarf|top hat/i.test(snow));
{
  const lay = { apron: { rect: { x0: -260, x1: 100, z0: -190, z1: -106 } }, terminal: { rect: { x0: -255, x1: 22, z0: -231, z1: -193 } } };
  const paved = (x, z) => x > -262 && x < 102 && z > -192 && z < -100;
  const spots = SN.pileSpots(lay, paved);
  ok('the plough\'s piles stand off the apron\'s ends, on ground that is not paved, a handful at most', spots.length >= 2 && spots.length <= SN.PILES.max && spots.every(([x, z]) => !paved(x, z) && (x < -262 || x > 102)), JSON.stringify(spots));
  ok('...and none where the ground beside the apron is all pavement', SN.pileSpots(lay, () => true).length === 0 && SN.pileSpots({}, paved).length === 0);
}

ok('a wreck slides on what is under the dusting, as on any other day (the season\'s snow does not change the crash)', /SLIDE_PROBE\.snowCover = SNOW_BEACH\.value \? 0 : SNOW_COVER\.value/.test(read('src/features/breakup.js')));

/* ---- the minimap under the snow (the owner, 2026-12-15: "fix the minimap") ---- */
{
  const CP = await import(SRC + 'ui/chart-palette.js');
  const mm = read('src/ui/minimap.js');
  const pal = {};
  const bare = CP.chartColours(pal);
  const snowy = CP.chartColours(pal, 0.92);
  const at = (C, h, slope = 0) => CP.landColour(h, slope, C, [0, 0, 0]);
  const white = (c) => c[0] > 200 && c[1] > 200 && c[2] > 205;
  const green = (c) => c[1] > c[0] + 10 && c[1] > c[2] + 10;
  ok('minimap: no snow, the hills are green as before (season 0 is today\'s chart)', green(at(bare, 40)) && JSON.stringify(at(bare, 40)) === JSON.stringify(at(CP.chartColours(pal, 0), 40)), JSON.stringify(at(bare, 40)));
  ok('minimap: the holiday snow lies white on the hills', white(at(snowy, 40)) && white(at(snowy, 90)), JSON.stringify([at(snowy, 40), at(snowy, 90)].map((c) => c.map(Math.round))));
  ok('minimap: ...but not on the beach or at the waterline (the terrain keeps the sand clear)', !white(at(snowy, 1.5)) && !white(at(snowy, 0.4)), JSON.stringify(at(snowy, 1.5).map(Math.round)));
  ok('minimap: the boat chart\'s land is white under the snow too', snowy.LAND.every((v, i) => v === CP.SNOW_RGB[i]) && !bare.LAND.every((v, i) => v === CP.SNOW_RGB[i]));
  ok('minimap: a chart is of the map AND the snow, so the snow coming or going builds a fresh one', /const chartMapId = \(\) => `\$\{MAP && MAP\.id\}\|\$\{SNOW_SEASON\.floor > 0/.test(mm) && (mm.match(/const id = chartMapId\(\);/g) || []).length === 2 && /chartColours\(pal, season\)/.test(mm));
}

/* ---- the decals after dark (the owner, 2026-12-15: "fix the night decals") ---- */
{
  const PLm = await import(SRC + 'features/festive/planes.js');
  ok('night decals: by day nothing changes, at dusk a little, at night the decals hold a share of their own colour', PLm.nightLift({ isNight: false, time: 'day' }) === 0 && PLm.nightLift(null) === 0 && PLm.nightLift({ isNight: false, time: 'sunset' }) > 0 && PLm.nightLift({ isNight: true, time: 'night' }) > PLm.nightLift({ isNight: false, time: 'sunset' }) && PLm.NIGHT_LIFT.night <= 0.35);
  ok('night decals: the share is the decal\'s own colour (red stays red), in the shader, steady (set by the time of day, never by a clock)', /totalEmissiveRadiance \+= diffuseColor\.rgb \* uFestNight/.test(planes) && /P\.nightLift\.value = nightLift\(/.test(planes) && /customProgramCacheKey = \(\) => 'festive-livery-night'/.test(planes));
}

/* ---- the aeroplanes ---- */
ok('the aeroplanes: a crown dress the chase camera can see (snowflakes down the spine, a band over the top, a line along each shoulder)', /fitTop\(E, 'crown'/.test(planes) && /fitWrap\(E, 'band'/.test(planes) && /fitLine\(E, 'band'/.test(planes));
ok('the aeroplanes: the band is red, gold and green', /#b5121b/.test(planes) && /#1e6b3a/.test(planes) && /#d9a520/.test(planes));
ok('the aeroplanes: every new decal is still laid by casting at the skin, and never on glass or a part that moves', /function usable\(E, hit\)/.test(planes) && /glass\|glaz\|window/.test(planes) && (planes.match(/!usable\(E, hit\)/g) || []).length >= 4);
ok('the aeroplanes: the parked ones\' door has a garland by day and steady bulbs after dark', /export const SILL = /.test(planes) && /rec\.garland/.test(planes) && /P\.parked\.lights\.visible = night\(sim\)/.test(planes));
ok('the aeroplanes: still no clock in it', !/requestAnimationFrame|Math\.sin\([^)]*(time|clock|now)|\.opacity\s*=|emissiveIntensity\s*=|\.size\s*=/.test(planes));

console.log(`\n${n - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
