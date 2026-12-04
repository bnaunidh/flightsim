/**
 * THE WEATHER TEAM, in node: live weather events, weather emergencies, the
 * weather radar's returns and the seasons — all pure rules, no browser.
 *
 *   node tests/features/weather-live.mjs
 *
 *   - live events: the scheduler is seeded (the same seed, the same day),
 *     honours its setting (slow is half as often, off never), never runs two
 *     of a kind, has dawn fog only round dawn; every event's envelope is
 *     smooth (no step over a frame), a front veers the wind and keeps it
 *     veered, the visibility only ever comes down, every line has words
 *   - emergencies: nothing in the weather that cannot make it (icing only in
 *     cloud below freezing …), the per-minute chance by setting (off none,
 *     sometimes more than rare), the grace at the start, one at a time and
 *     the cooldown after, windshear once per approach; the ice builds and
 *     melts; the shear is smooth at both ends
 *   - the radar: a cell's core is red, its edge green, nothing far from it;
 *     a sweep puts the returns in the bin where the cell is; range steps
 *   - seasons: by date (and flipped south), a mid-season day, autumn gold on
 *     temperate ground and no autumn in the tropics, a winter snow line, the
 *     World Map neutral, the season's bias on the phases, the air's
 *     temperature and the freezing level
 *   - wiring: the feature is in features/index.js, not in the first load,
 *     the keys have touch rows, the files are precached
 */
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const load = (p) => import(new URL(p, root).href);

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

const LR = await load('src/features/weather/live-rules.js');
const ER = await load('src/features/weather/emergency-rules.js');
const RM = await load('src/features/weather/radar-math.js');
const SR = await load('src/features/weather/season-rules.js');
const WX = await load('src/world/wx.js');
const { makeRandom } = await load('src/core/noise.js');

/* ------------------------------------------------------------ live events */
{
  const run = (seed, setting, hours = 6, ctx = {}) => {
    const L = new LR.LiveWx(seed, { setting });
    for (let t = 0; t < hours * 3600; t += 1) L.update(1, { hour: 12, ...ctx });
    return L.history;
  };
  const a = run(7, 'on');
  const b = run(7, 'on');
  ok('live: the same seed, the same day of events', a.join() === b.join() && a.length > 0, a.slice(0, 8).join(', '));
  const on = run(11, 'on', 10).length;
  const slow = run(11, 'slow', 10).length;
  const off = run(11, 'off', 10).length;
  ok('live: "changes slowly" has about half as many events as on, off has none', off === 0 && slow > 0 && slow < on * 0.75, `on ${on}, slow ${slow}, off ${off} in 10 h`);
  // Never two of a kind at once.
  const L = new LR.LiveWx(3, { setting: 'on' });
  let twins = 0;
  for (let t = 0; t < 8 * 3600; t++) {
    L.update(1, { hour: 6 });
    const kinds = L.events.map((e) => e.kind);
    if (new Set(kinds).size !== kinds.length) twins++;
    if (L.events.length > 2) twins++;
  }
  ok('live: never two events of a kind at once, never more than two', twins === 0, `${L.history.length} events`);
  const w = LR.eventWeights({ hour: 14 });
  const wd = LR.eventWeights({ hour: 6, sunElevDeg: 2 });
  ok('live: dawn fog only round dawn (none at 14:00, likely at sunrise)', w.dawnFog === 0 && wd.dawnFog > 0, `14:00 ${w.dawnFog}, dawn ${wd.dawnFog}`);
  const arid = LR.eventWeights({ hour: 6, climate: 'arid' });
  ok('live: no fog in the desert, fewer showers', arid.dawnFog === 0 && arid.shower < w.shower, JSON.stringify(arid));
  const storm = LR.eventWeights({ phase: 'storm' });
  ok('live: nothing piled onto a thunderstorm (no shower, cell or front)', storm.shower === 0 && storm.cell === 0 && storm.front === 0);

  // Smooth: the envelope never steps more than a hair over a 60 Hz frame, at any length.
  let worst = 0;
  for (const kind of LR.KIND_IDS) {
    const ev = LR.makeEvent(kind, makeRandom(5));
    let prev = LR.envelope(ev, 0);
    for (let t = 1 / 60; t <= ev.dur; t += 1 / 60) {
      const e = LR.envelope(ev, t);
      worst = Math.max(worst, Math.abs(e - prev));
      prev = e;
    }
    ok(`live: ${kind} starts and ends at nothing (no snap in or out)`, LR.envelope(ev, 0) === 0 && LR.envelope(ev, ev.dur) < 1e-9);
  }
  ok('live: every envelope changes by under 0.2% a frame', worst < 0.002, worst.toFixed(5));

  // A front: the band rises and falls, the wind veers and stays veered; the visibility only falls.
  const F = new LR.LiveWx(9, { setting: 'off' });
  const ev = F.force('front', { dur: 600 });
  const base = () => WX.blendInto({}, WX.PHASES.fair, WX.PHASES.fair, 0);
  const sample = () => {
    const c = base();
    const wind = { dirDeg: 250, kts: 12, gustKts: 16 };
    F.apply(c, wind);
    return { c, wind };
  };
  let maxJump = { vis: 0, rain: 0, dir: 0, kts: 0 };
  let p = sample();
  let minVis = p.c.visM;
  let peakRain = 0;
  for (let t = 0; t < 620; t += 1 / 30) {
    F.update(1 / 30, {});
    const s = sample();
    maxJump.vis = Math.max(maxJump.vis, Math.abs(Math.log(s.c.visM / p.c.visM)));
    maxJump.rain = Math.max(maxJump.rain, Math.abs(s.c.rain - p.c.rain));
    maxJump.dir = Math.max(maxJump.dir, Math.abs(((s.wind.dirDeg - p.wind.dirDeg + 540) % 360) - 180));
    maxJump.kts = Math.max(maxJump.kts, Math.abs(s.wind.kts - p.wind.kts));
    minVis = Math.min(minVis, s.c.visM);
    peakRain = Math.max(peakRain, s.c.rain);
    p = s;
  }
  const after = sample();
  ok('live: a front brings rain and murk as it passes, then goes', peakRain > 0.4 && minVis < 7000 && after.c.rain < 0.01 && F.events.length === 0, `peak rain ${peakRain.toFixed(2)}, lowest vis ${Math.round(minVis)} m`);
  ok('live: behind the front the wind has veered and stays there', Math.abs(((after.wind.dirDeg - 250 + 540) % 360) - 180 - ev.veer) < 0.5, `veer ${ev.veer.toFixed(1)}°, now ${after.wind.dirDeg.toFixed(1)}°`);
  ok('live: no frame-to-frame jump through a whole front (30 Hz)', maxJump.vis < 0.01 && maxJump.rain < 0.01 && maxJump.dir < 0.3 && maxJump.kts < 0.1, JSON.stringify(Object.fromEntries(Object.entries(maxJump).map(([k, v]) => [k, +v.toFixed(4)]))));
  // Faded out (the setting switched off mid-event): scale 0 leaves the sky as it was.
  const G = new LR.LiveWx(9, { setting: 'on' });
  G.force('shower', { dur: 200 });
  for (let i = 0; i < 100 * 30; i++) G.update(1 / 30, {});
  const c0 = base();
  const c1 = base();
  G.apply(c1, { dirDeg: 0, kts: 5, gustKts: 5 }, { scale: 0 });
  ok('live: faded to nothing, the layer leaves the sky exactly as it was', c0.rain === c1.rain && c0.visM === c1.visM && c0.cloud === c1.cloud);
  const visDown = base();
  const fog = new LR.LiveWx(1, {}); fog.force('dawnFog', { dur: 100 });
  for (let i = 0; i < 50 * 30; i++) fog.update(1 / 30, {});
  fog.apply(visDown, null);
  ok('live: dawn fog lies low (a mist layer) and brings the visibility down', visDown.mist > 0.8 && visDown.visM < 3000, `mist ${visDown.mist.toFixed(2)}, vis ${Math.round(visDown.visM)} m`);
  const lifted = base();
  fog.apply(lifted, null, { sunElevDeg: 20 });
  ok('live: with the sun 20° up the dawn fog has lifted', lifted.visM > 20000, `${Math.round(lifted.visM)} m`);
  // The words.
  const lines = [];
  for (const kind of LR.KIND_IDS) for (const k of ['start', 'peak', 'end']) {
    const l = LR.liveLine({ kind: k, ev: { kind, said: {} } }, { wind: 'wind 2 7 0 at 18 gusting 28', vis: 'visibility 4 km in rain', field: 'Kestrel', fromWord: 'west' });
    if (l) lines.push(l);
  }
  ok('live: the tower has words for the changes ("wind now …", "visibility reducing in rain")', lines.some((l) => /wind 2 7 0 at 18 gusting 28/.test(l)) && lines.some((l) => /visibility reducing in rain/.test(l)) && lines.every((l) => /^All aircraft, Kestrel Tower\./.test(l)), `${lines.length} lines`);
  ok('live: compass words', LR.compassWord(270) === 'west' && LR.compassWord(315) === 'north-west' && LR.compassWord(0) === 'north');
}

/* ------------------------------------------------------------ emergencies */
{
  const air = { airborne: true, agl: 600, alt: 2500, inCloud: 0, oatC: 8, cb: 0, tcu: 0, storm: 0, rain: 0, gust: 0.1, windKts: 8, gustKts: 10, nearCellM: Infinity, approach: false };
  ok('emergency: icing only in cloud below freezing', !ER.eligible('icing', air) && !ER.eligible('icing', { ...air, inCloud: 0.9 }) && ER.eligible('icing', { ...air, inCloud: 0.9, oatC: -4 }) && !ER.eligible('icing', { ...air, inCloud: 0.9, oatC: -40 }));
  ok('emergency: a lightning strike only near a storm', !ER.eligible('lightning', air) && ER.eligible('lightning', { ...air, storm: 1 }) && ER.eligible('lightning', { ...air, cb: 0.8, nearCellM: 4000 }) && !ER.eligible('lightning', { ...air, cb: 0.8, nearCellM: 30000 }));
  ok('emergency: windshear only on an approach in convective or gusty air', !ER.eligible('windshear', { ...air, cb: 0.6 }) && ER.eligible('windshear', { ...air, approach: true, cb: 0.6 }) && !ER.eligible('windshear', { ...air, approach: true }));
  ok('emergency: hail only under a storm cell, never on a snow map', ER.eligible('hail', { ...air, cb: 0.8, nearCellM: 2000 }) && !ER.eligible('hail', { ...air, cb: 0.8, nearCellM: 2000, snow: true }) && !ER.eligible('hail', air));
  ok('emergency: severe turbulence in towering cloud or a storm', ER.eligible('turbulence', { ...air, tcu: 0.6, inCloud: 0.8 }) && !ER.eligible('turbulence', air));
  ok('emergency: strong gusts only low on a windy day', ER.eligible('gusts', { ...air, windKts: 18 }) && !ER.eligible('gusts', { ...air, windKts: 18, agl: 3000 }) && !ER.eligible('gusts', air));
  ok('emergency: nothing on the ground', ER.EMERGENCY_KINDS.every((k) => !ER.eligible(k, { ...air, airborne: false, storm: 1, cb: 1, inCloud: 1, oatC: -5, approach: true, windKts: 30, nearCellM: 0 })));

  const stormy = { ...air, storm: 1, cb: 1, tcu: 0.8, inCloud: 0.9, oatC: -5, rain: 1, nearCellM: 1500, windKts: 22, gustKts: 34, agl: 500 };
  const minutesUntil = (setting, seed) => {
    const clock = new ER.EmergencyClock(setting, makeRandom(seed));
    for (let t = 0; t < 3 * 3600; t++) {
      const k = clock.update(1, stormy);
      if (k) return { t: clock.t, k };
    }
    return null;
  };
  let none = 0;
  const tRare = [];
  const tSome = [];
  for (let s = 1; s <= 60; s++) {
    if (minutesUntil('off', s)) none++;
    const r = minutesUntil('rare', s);
    const m = minutesUntil('sometimes', s);
    if (r) tRare.push(r.t);
    if (m) tSome.push(m.t);
  }
  const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  ok('emergency: off is never', none === 0);
  ok('emergency: sometimes comes sooner than rare (the same storm)', mean(tSome) < mean(tRare), `mean wait rare ${Math.round(mean(tRare))} s, sometimes ${Math.round(mean(tSome))} s`);
  ok('emergency: never in the first ninety seconds', Math.min(...tRare, ...tSome) >= ER.GRACE_S, `earliest ${Math.min(...tRare, ...tSome)} s`);
  ok('emergency: the per-minute chances by setting (rare < sometimes, every kind)', ER.EMERGENCY_KINDS.every((k) => ER.RATES.rare[k] > 0 && ER.RATES.sometimes[k] > ER.RATES.rare[k] && ER.RATES.off[k] === 0));
  const pr = ER.chancePerSecond('icing', 'rare', { ...air, inCloud: 0.9, oatC: -4 });
  ok('emergency: a per-minute chance spread over its seconds adds back up to it', Math.abs(1 - Math.pow(1 - pr, 60) - ER.RATES.rare.icing) < 1e-9, pr.toExponential(3));

  // One at a time, and the cooldown.
  const clock = new ER.EmergencyClock('sometimes', makeRandom(4));
  let started = 0;
  let overlap = 0;
  let lastEnd = -Infinity;
  let gapOk = true;
  for (let t = 0; t < 6 * 3600; t++) {
    const k = clock.update(1, stormy);
    if (k) {
      if (clock.t - lastEnd < ER.COOLDOWN_S.sometimes - 1) gapOk = false;
      started++;
    }
    if (clock.active) {
      if (k && started > 1 && clock.started.length !== started) overlap++;
      // Each one runs 40 s here.
      if (clock.t % 40 === 0) { clock.end(); lastEnd = clock.t; }
    }
  }
  ok('emergency: one at a time, and the cooldown between them', started > 2 && overlap === 0 && gapOk, `${started} in 6 h of storm on sometimes`);
  const busy = new ER.EmergencyClock('sometimes', () => 0);
  let any = null;
  for (let t = 0; t < 600; t++) any = any || busy.update(1, { ...stormy, busy: true });
  ok('emergency: nothing starts while something else is going on (a disaster, a failure, a blackout)', any === null);
  // Windshear is rolled once per approach.
  const ws = new ER.EmergencyClock('sometimes', () => 0.99);
  ws.t = 200;
  let rolls = 0;
  const orig = ws.rng;
  ws.rng = () => { rolls++; return orig(); };
  for (let t = 0; t < 120; t++) ws.update(1, { ...air, approach: true, cb: 0.5 });
  ok('emergency: windshear is rolled once per approach, not every second', rolls === 1, `${rolls} rolls`);
  // Ice.
  let ice = 0;
  for (let t = 0; t < 60; t++) ice = ER.iceStep(ice, 1, { icingCloud: true });
  const built = ice;
  for (let t = 0; t < 30; t++) ice = ER.iceStep(ice, 1, { antiIce: true });
  ok('emergency: ice builds in icing cloud (past the failure line in a minute or two) and anti-ice melts it', built > 0.5 && built > ER.ICE.failAt && ice === 0, `after 60 s ${built.toFixed(2)}, 30 s of anti-ice ${ice}`);
  const s0 = ER.shearShape(0);
  const s1 = ER.shearShape(1);
  let shearJump = 0;
  let prev = s0;
  let minHead = 0;
  let maxHead = 0;
  for (let k = 0.001; k <= 1; k += 0.001) {
    const s = ER.shearShape(k);
    shearJump = Math.max(shearJump, Math.abs(s.head - prev.head), Math.abs(s.down - prev.down));
    minHead = Math.min(minHead, s.head);
    maxHead = Math.max(maxHead, s.head);
    prev = s;
  }
  ok('emergency: the windshear is a headwind gain, then a loss, and sink — and nothing at either end', Math.abs(s0.head) < 1e-9 && Math.abs(s0.down) < 1e-9 && Math.abs(s1.head) < 1e-6 && Math.abs(s1.down) < 1e-6 && maxHead > 3 && minHead < -3 && ER.shearShape(0.5).down > 5, `gain ${maxHead.toFixed(1)}, loss ${minHead.toFixed(1)} m/s`);
  ok('emergency: the windshear changes smoothly (no step over a 25 s encounter at 60 Hz)', shearJump < 0.08, shearJump.toFixed(4));
  ok('emergency: every one has a cue and radio words for its start and end', ER.EMERGENCY_KINDS.every((k) => ER.CUES[k] && ER.CUES[k].title && ER.emergencyLine(k, 'start') && ER.emergencyLine(k, 'end')));
}

/* ---------------------------------------------------------------- radar */
{
  const cell = { x: 10000, z: -20000, size: 1, vis: 1 };
  const f = { cells: [cell] };
  ok('radar: a storm cell\'s core is red, its flank yellow, its edge green, beyond it nothing', RM.levelOf(RM.intensityAt(cell.x, cell.z, f)) === 3 && RM.levelOf(RM.intensityAt(cell.x + 3000, cell.z, f)) === 2 && RM.levelOf(RM.intensityAt(cell.x + 4600, cell.z, f)) === 1 && RM.levelOf(RM.intensityAt(cell.x + 9000, cell.z, f)) === 0);
  ok('radar: a cell fading out returns less', RM.intensityAt(cell.x, cell.z, { cells: [{ ...cell, vis: 0.3 }] }) < 0.5);
  const own = { x: 0, z: 0, hdgDeg: 0 };
  const range = 40 * RM.NM;
  const NR = 36;
  const NA = 44;
  const lv = RM.sweep(own, range, NR, NA, { cells: [cell] });
  const bin = RM.binOf(own, range, NR, NA, cell.x, cell.z);
  ok('radar: the sweep paints the cell in the bin where it is (red)', bin && lv[bin.i * NA + bin.j] === 3, bin ? `bin ${bin.i},${bin.j}` : 'off the arc');
  let far = 0;
  for (let i = 0; i < NR; i++) for (let j = 0; j < NA; j++) {
    const r = ((i + 0.5) / NR) * range;
    const b = ((-60 + ((j + 0.5) / NA) * 120) * Math.PI) / 180;
    if (Math.hypot(Math.sin(b) * r - cell.x, -Math.cos(b) * r - cell.z) > 12000 && lv[i * NA + j]) far++;
  }
  ok('radar: nothing painted far from the only cell', far === 0, `${far} stray bins`);
  ok('radar: a cell behind you is off the arc', RM.binOf({ x: 0, z: 0, hdgDeg: 180 }, range, NR, NA, cell.x, cell.z) === null);
  const rainy = RM.sweep(own, range, NR, NA, { rainAt: () => 0.6, seed: 3 });
  const counts = [0, 0, 0, 0];
  for (const v of rainy) counts[v]++;
  ok('radar: a rainy sky shows as rain in patches (green and yellow, some gaps), not one flat colour', counts[1] > 0 && counts[2] > 0 && counts[1] + counts[2] < rainy.length, counts.join('/'));
  const dry = RM.sweep(own, range, NR, NA, { rainAt: () => 0 });
  ok('radar: a dry sky shows nothing', dry.every((v) => v === 0));
  ok('radar: range steps 10 → 20 → 40 → 80 → 10 NM', RM.nextRange(10) === 20 && RM.nextRange(40) === 80 && RM.nextRange(80) === 10);
}

/* --------------------------------------------------------------- seasons */
{
  ok('season: by date — Jan winter, Apr spring, Jul summer, Oct autumn, Nov 30 autumn, Dec 1 winter', SR.seasonOfDate(new Date(2026, 0, 10)) === 'winter' && SR.seasonOfDate(new Date(2026, 3, 10)) === 'spring' && SR.seasonOfDate(new Date(2026, 6, 10)) === 'summer' && SR.seasonOfDate(new Date(2026, 9, 10)) === 'autumn' && SR.seasonOfDate(new Date(2026, 10, 30)) === 'autumn' && SR.seasonOfDate(new Date(2026, 11, 1)) === 'winter');
  ok('season: south of the equator the seasons flip', SR.seasonOfDate(new Date(2026, 6, 10), -30) === 'winter');
  ok('season: a chosen season wins over the date', SR.resolveSeason('spring', new Date(2026, 10, 1)) === 'spring' && SR.resolveSeason('auto', new Date(2026, 6, 1)) === 'summer');
  const { declination } = { declination: (d) => 23.44 * Math.sin(((284 + d) / 365) * 2 * Math.PI) };
  ok('season: the sun — mid-winter low, mid-summer high (the day of the year)', declination(SR.seasonDay('winter')) < -15 && declination(SR.seasonDay('summer')) > 15, `${declination(SR.seasonDay('winter')).toFixed(1)}° / ${declination(SR.seasonDay('summer')).toFixed(1)}°`);
  const au = SR.seasonLook('autumn', 'temperate');
  const wi = SR.seasonLook('winter', 'temperate');
  const su = SR.seasonLook('summer', 'temperate');
  ok('season: autumn turns temperate ground and broadleaves gold', au.autumn > 0.5 && SR.treeTint(au, 'broadleaf')[0] > 1.1 && SR.treeTint(au, 'broadleaf')[2] < 0.7);
  ok('season: winter is dormant ground, bare broadleaves, a snow line on the high ground; summer has none', wi.winter > 0.4 && wi.snowLineM > 100 && SR.treeTint(wi, 'broadleaf')[1] < 0.8 && su.snowLineM === 0);
  ok('season: conifers and palms keep their green in autumn', SR.treeTint(au, 'conifer').every((v) => v === 1) && SR.treeTint(au, 'palm').every((v) => v === 1));
  const tw = SR.seasonLook('winter', 'tropical');
  ok('season: the tropics never snow and never go gold (a dry season instead)', SR.SEASONS.every((s) => SR.seasonLook(s, 'tropical').snowLineM === 0 && SR.seasonLook(s, 'tropical').autumn === 0) && tw.winter > 0);
  ok('season: a cold map snows down near the shore in winter', SR.seasonLook('winter', 'cold').snowLineM < 200);
  ok('season: the World Map keeps its ground (neutral look in every season)', SR.SEASONS.every((s) => { const l = SR.seasonLook(s, 'temperate', { worldMap: true }); return !l.autumn && !l.winter && !l.lush && !l.snowLineM; }));
  const w = SR.biasWeights({ fog: 1, cells: 1, showers: 1 }, 'winter');
  const s = SR.biasWeights({ fog: 1, cells: 1, showers: 1 }, 'summer');
  ok('season: the weather by season — winter fog and few storms, summer storm cells and little fog', w.fog > 1 && w.cells < 1 && s.cells > 1 && s.fog < 1);
  ok('season: the air — warm summer afternoon, cold winter dawn; 6.5 °C a km colder up', SR.surfaceTempC('temperate', 'summer', 15) > 20 && SR.surfaceTempC('temperate', 'winter', 5) < 0 && Math.abs(SR.oatC(15, 1000) - 8.5) < 1e-9);
  ok('season: the freezing level — high in a tropical summer, on the ground on a cold winter day', SR.freezingLevelM(SR.surfaceTempC('tropical', 'summer', 14)) > 4000 && SR.freezingLevelM(SR.surfaceTempC('cold', 'winter', 14)) === 0);
}

/* ------------------------------------------------------------------ wiring */
{
  const idx = read('src/features/index.js');
  ok('wiring: the feature is in features/index.js (after the menu)', /import '\.\/weather-live\.js';/.test(idx));
  const main = read('src/main.js');
  ok('wiring: main.js does not import it (the first load does not carry it)', !/weather-live|features\/weather\//.test(main));
  const door = read('src/features/weather-live.js');
  ok('wiring: the radar panel is fetched when first wanted (a dynamic import)', /import\('\.\/weather\/radar\.js'\)/.test(door) && !/^import .*radar\.js/m.test(door));
  const tc = read('src/ui/touch-coverage.js');
  ok('wiring: every new key has a touch row', ['wxRadar', 'wxRadarRange', 'antiIce'].every((k) => new RegExp(`\\b${k}:`).test(tc)));
  const sw = read('sw.js');
  const files = ['src/features/weather-live.js', 'src/features/weather/live-rules.js', 'src/features/weather/emergency-rules.js', 'src/features/weather/emergencies.js', 'src/features/weather/radar-math.js', 'src/features/weather/radar.js', 'src/features/weather/season-rules.js', 'src/features/weather/seasons.js'];
  ok('wiring: every new file is precached for offline play', files.every((f) => sw.includes(f)), files.filter((f) => !sw.includes(f)).join(', ') || 'all');
  const terrain = read('src/world/terrain.js');
  ok('wiring: the ground reads the season (terrain.js SEASON_LOOK, neutral until set)', /export const SEASON_LOOK = \{ value: new THREE\.Vector4\(0, 0, 0, 0\) \}/.test(terrain) && /uniform vec4 uSeason;/.test(terrain) && /shader\.uniforms\.uSeason = SEASON_LOOK/.test(terrain));
  const ss = read('src/features/soundscape/layers.js');
  ok('wiring: hail has its sound hook (the soundscape hears weather.hailForced)', /hailForced/.test(ss));
  const css = read('styles/main.css');
  ok('wiring: with Reduce flashing on, the struck instruments dim steadily instead of blinking', /html\.reduce-flashing \.hud\.is-blackout \.hud-left/.test(css));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
