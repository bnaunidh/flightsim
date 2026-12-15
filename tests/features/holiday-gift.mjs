/**
 * THE HOLIDAY GIFT and FLIGHT SIM WRAPPED, the rules (the owner, 2026-12-14:
 * "give everyone 1000 credits as a gift, and make a flight sim wrapped thing").
 *
 *   node tests/features/holiday-gift.mjs
 *
 * The gift (src/features/holiday/gift.js): once, 1,000 into credits and not
 * into `earned` (no rank is skipped), kept in the save across a reload, and a
 * clock wound back and forth cannot open it twice; this season only.
 * Wrapped (src/features/holiday/wrapped-stats.js): the log's arithmetic, the
 * cards' numbers are the save's numbers, and a card with no data is not made.
 * In a real page: tests/features/holiday-notes.browser.js.
 */
import { readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: (k) => { mem.delete(k); },
};

const SRC = new URL('../../src/', import.meta.url);
const read = (p) => readFileSync(new URL(p, SRC), 'utf8');
const Prog = await import(new URL('game/progression.js', SRC).href);
const G = await import(new URL('features/holiday/gift.js', SRC).href);
const W = await import(new URL('features/holiday/wrapped-stats.js', SRC).href);

let n = 0;
let fails = 0;
const ok = (name, pass, detail = '') => { n++; if (!pass) fails++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };
const d = (y, m, day, h = 12) => new Date(y, m - 1, day, h);

/* ---------------- the gift ---------------- */
{
  const fest = read('features/festive.js');
  const m = /export const SEASON = \{ from: \[(\d+), (\d+)\], to: \[(\d+), (\d+)\] \}/.exec(fest);
  ok('the gift\'s season is the decorations\' season (festive.js SEASON)', !!m && Number(m[1]) === G.GIFT.from[0] && Number(m[2]) === G.GIFT.from[1] && Number(m[3]) === G.GIFT.to[0] && Number(m[4]) === G.GIFT.to[1], m ? m[0] : 'SEASON not found');
  ok('it is 1,000 credits, keyed to 2026', G.GIFT.credits === 1000 && G.GIFT.year === 2026 && G.GIFT.id === 'xmas-2026');

  ok('on offer Dec 1 2026, Christmas Day, New Year\'s Eve, and to Jan 6 2027', [d(2026, 12, 1, 0), d(2026, 12, 25), d(2026, 12, 31, 23), d(2027, 1, 1), d(2027, 1, 6, 23)].every((x) => G.giftSeason(x)));
  ok('not before (Nov 30 2026), not after (Jan 7 2027)', !G.giftSeason(d(2026, 11, 30, 23)) && !G.giftSeason(d(2027, 1, 7, 0)));
  ok('not last winter (Jan 3 2026) and not next (Dec 25 2027, Jan 2 2028)', !G.giftSeason(d(2026, 1, 3)) && !G.giftSeason(d(2027, 12, 25)) && !G.giftSeason(d(2028, 1, 2)));
  ok('the season\'s year: Jan 3 2027 is still 2026\'s', G.seasonYear(d(2027, 1, 3)) === 2026 && G.seasonYear(d(2026, 12, 14)) === 2026 && G.seasonYear(d(2027, 2, 1)) === 2027);
  ok('?festive=1 puts it up for a test', G.giftSeason(d(2026, 7, 1), true) && G.giftState(Prog.load(), d(2026, 7, 1), true) === 'offer');

  mem.clear();
  const p = Prog.load();
  p.credits = 250;
  p.earned = 380; // twenty short of Pilot (400)
  const rankBefore = Prog.rankFor(p).id;
  ok('a fresh save is offered it in season, and not out of it', G.giftState(p, d(2026, 12, 14)) === 'offer' && G.giftState(p, d(2026, 11, 20)) === 'none');
  const out = G.claimGift(p, { date: d(2026, 11, 20), save: Prog.save });
  ok('out of season it cannot be claimed', !out.ok && p.credits === 250 && !G.giftClaimed(p));

  const res = G.claimGift(p, { date: d(2026, 12, 14), save: Prog.save });
  ok('claiming pays 1,000 into credits', res.ok && res.credits === 1000 && p.credits === 1250 && res.total === 1250, JSON.stringify(res));
  ok('…and nothing into `earned`: the rank is where it was', p.earned === 380 && Prog.rankFor(p).id === rankBefore && rankBefore === 'cadet', `earned ${p.earned}, rank ${Prog.rankFor(p).id}`);
  ok('the card turns into the thank-you', G.giftState(p, d(2026, 12, 14)) === 'thanks');
  const twice = G.claimGift(p, { date: d(2026, 12, 14), save: Prog.save });
  ok('a second OPEN pays nothing', !twice.ok && p.credits === 1250, twice.why);

  const reloaded = Prog.load();
  ok('it is in the save: a reload finds it opened and the credits kept', G.giftClaimed(reloaded) && reloaded.credits === 1250 && reloaded.earned === 380 && reloaded.gifts['xmas-2026'].credits === 1000);
  let total = reloaded.credits;
  for (const when of [d(2026, 12, 1), d(2026, 11, 15), d(2026, 12, 20), d(2027, 1, 5), d(2026, 12, 2), d(2027, 1, 8), d(2026, 12, 31)]) {
    const again = G.claimGift(Prog.load(), { date: when, save: Prog.save });
    if (again.ok) total = -1;
  }
  ok('the clock wound back and forth in the season cannot open it again', total === 1250 && Prog.load().credits === 1250);
  const forcedAgain = G.claimGift(Prog.load(), { date: d(2026, 7, 1), forced: true, save: Prog.save });
  ok('nor can ?festive=1', !forcedAgain.ok && Prog.load().credits === 1250);

  // The rest of the save is as it was (the hangar's own fields survive the new one).
  const bought = Prog.buy(reloaded, 'meridian');
  ok('the credits spend like any others (the 600-credit Meridian)', bought.ok && reloaded.credits === 650 && Prog.load().unlocked.includes('meridian') && G.giftClaimed(Prog.load()));

  const p2 = { credits: 10, earned: 0 };
  const refused = G.claimGift(p2, { date: d(2026, 12, 14), save: () => false });
  ok('a browser that will not save still pays for the visit, and says so', refused.ok && p2.credits === 1010 && /would not save/.test(refused.warn || ''));
  ok('a broken `gifts` field is repaired, not thrown on', (() => { const q = { credits: 0, earned: 0, gifts: 'x' }; const r = G.claimGift(q, { date: d(2026, 12, 14) }); return r.ok && q.credits === 1000 && G.giftClaimed(q); })());
  ok('no save, no gift, no throw', !G.claimGift(null, { date: d(2026, 12, 14) }).ok && G.giftState(null, d(2026, 12, 14)) === 'offer');
}

/* ---------------- Wrapped: the log ---------------- */
{
  const rec = W.blankRec();
  const flight = { airS: 0 };
  const day = d(2026, 12, 14);
  W.noteFlight(rec, day, flight);
  // Ten minutes at 100 m/s in the Skylark over Kestrel, 30 frames a second.
  for (let i = 0; i < 600 * 30; i++) W.tick(rec, day, { dt: 1 / 30, airborne: true, speedMs: 100, altM: 900, plane: 'skylark', map: 'kestrel' }, flight);
  // Parked: nothing counts.
  for (let i = 0; i < 300; i++) W.tick(rec, day, { dt: 1 / 30, airborne: false, speedMs: 20, altM: 0, plane: 'skylark', map: 'kestrel' }, flight);
  const y = rec.years['2026'];
  ok('the log: ten minutes in the air is 600 s and 60 km', Math.abs(y.airS - 600) < 0.01 && Math.abs(y.distM - 60000) < 1, `${y.airS.toFixed(2)} s, ${y.distM.toFixed(1)} m`);
  ok('the log: the aircraft and the map get the same time, the ground gets none', Math.abs(y.planes.skylark - 600) < 0.01 && Math.abs(y.maps.kestrel - 600) < 0.01);
  ok('the log: top speed in knots, top height in metres, the longest flight, the day', Math.abs(y.topKts - 194.38) < 0.1 && y.topAltM === 900 && Math.abs(y.longestS - 600) < 0.01 && y.days.join() === '12-14' && y.flights === 1 && rec.since === '2026-12-14');

  W.noteFlight(rec, day, flight);
  for (let i = 0; i < 120 * 30; i++) W.tick(rec, day, { dt: 1 / 30, airborne: true, speedMs: 250, altM: 4000, plane: 'b747', map: 'gateway' }, flight);
  ok('the log: a second, shorter flight adds up and does not shorten the longest', Math.abs(y.airS - 720) < 0.01 && Math.abs(y.distM - 90000) < 1 && Math.abs(y.longestS - 600) < 0.01 && y.flights === 2 && y.days.length === 1);
  const before = y.distM;
  W.tick(rec, day, { dt: 1 / 30, airborne: true, speedMs: 90000, altM: 100, plane: 'b747', map: 'gateway' }, flight);
  W.tick(rec, day, { dt: 1 / 30, airborne: true, speedMs: NaN, altM: 100, plane: 'b747', map: 'gateway' }, flight);
  const air = y.airS;
  W.tick(rec, day, { dt: 30, airborne: true, speedMs: 100, altM: 100, plane: 'b747', map: 'gateway' }, flight);
  ok('the log: a teleport is not distance, and a stalled tab is half a second at most', y.distM - before < 60 && y.airS - air <= 0.5 + 1e-9, `${(y.distM - before).toFixed(1)} m, ${(y.airS - air).toFixed(2)} s`);
  W.noteFlight(rec, d(2027, 1, 2), flight);
  ok('the log: a new year is a new row', rec.years['2027'].flights === 1 && rec.years['2026'].flights === 2 && rec.since === '2026-12-14');

  mem.clear();
  ok('the log: saved and read back the same', W.saveRec(rec) && JSON.stringify(W.loadRec()) === JSON.stringify(W.cleanRec(rec)));
  mem.set(W.REC_KEY, '{"years":{"2026":{"airS":"lots","planes":[1,2],"days":["x","12-14","12-14"]},"nope":{}},"since":14}');
  const bad = W.loadRec();
  ok('the log: a mangled save reads as empty numbers, never a throw', bad.since === null && bad.years['2026'].airS === 0 && Object.keys(bad.years['2026'].planes).length === 0 && bad.years['2026'].days.join() === '12-14' && !bad.years.nope);
  mem.set(W.REC_KEY, 'not json');
  ok('the log: an unreadable one is a blank one', JSON.stringify(W.loadRec()) === JSON.stringify(W.blankRec()));
  ok('durations read like a person wrote them', W.duration(40) === '40 s' && W.duration(840) === '14 min' && W.duration(7512) === '2 h 5 min' && W.duration(7200) === '2 h');
  ok('dates too', W.dayWords('2026-12-14', 2026) === '14 December' && W.dayWords('2025-03-02', 2026) === '2 March 2025' && W.dayWords('junk') === '');
}

/* ---------------- Wrapped: the cards ---------------- */
{
  const ids = (cards) => cards.map((c) => c.id).join(',');
  const names = { skylark: 'Skylark', a380: 'A380', b747: '747' };
  const base = { year: 2026, aircraftName: (id) => names[id], mapName: (id) => ({ kestrel: 'Kestrel Island' })[id], isButter: (r) => r <= 60 };

  const empty = W.buildWrapped({ ...base, progress: { missions: {}, landings: 0, flights: 0, takeoffs: 0, crashes: 0, bestLanding: null }, prog: Prog.load(), rank: Prog.rankFor({ earned: 0 }), ach: { unlocked: {}, list: [{ id: 'a', name: 'A' }], counts: {} }, bests: {}, rec: W.blankRec() });
  ok('a new player: every card with no data is skipped (the title page and a closing page are all there is)', ids(empty) === 'intro,summary' && /Nothing in the logbook/.test(empty[1].big) && empty[1].facts.length === 0, ids(empty));
  ok('…and nothing at all handed in does not throw', ids(W.buildWrapped({ year: 2026 })) === 'intro,summary');

  const rec = W.blankRec();
  const flight = {};
  W.noteFlight(rec, d(2026, 12, 14), flight);
  for (let i = 0; i < 5400; i++) W.tick(rec, d(2026, 12, 14), { dt: 0.5, airborne: true, speedMs: 120, altM: 3048, plane: 'a380', map: 'kestrel' }, flight);
  W.noteFlight(rec, d(2026, 12, 15), flight);
  for (let i = 0; i < 1200; i++) W.tick(rec, d(2026, 12, 15), { dt: 0.5, airborne: true, speedMs: 60, altM: 500, plane: 'skylark', map: 'kestrel' }, flight);
  const prog = { credits: 1900, earned: 2700, unlocked: ['skylark', 'courier', 'harrier', 'a380', 'b747'], best: [{ label: 'Island Circuit', score: 96, credits: 230, date: '2026-12-10' }] };
  const full = {
    ...base,
    progress: { missions: { a: { complete: true, bestScore: 95 }, b: { complete: true, bestScore: 70 }, c: { complete: false, bestScore: 0 } }, landings: 41, flights: 37, takeoffs: 39, crashes: 6, bestLanding: { score: 98, vsFpm: -48, date: '2026-12-12' } },
    prog, rank: Prog.rankFor(prog), next: Prog.nextRank(prog), bought: 2, fleet: 5,
    ach: { unlocked: { first: '2026-11-02T10:00:00.000Z', butter: '2026-12-12T10:00:00.000Z', old: '2025-12-30T10:00:00.000Z' }, list: [{ id: 'first', name: 'First Solo' }, { id: 'butter', name: 'Butter' }, { id: 'old', name: 'Old One' }, { id: 'locked', name: 'Locked' }], counts: { maps: ['kestrel', 'gateway'] } },
    bests: { skylark: { rate: 120, date: '2026-12-01' }, a380: { rate: 48, date: '2026-12-12' } },
    rec,
  };
  const cards = W.buildWrapped(full);
  const by = Object.fromEntries(cards.map((c) => [c.id, c]));
  ok('a year of flying: every card, in order', ids(cards) === 'intro,hours,distance,flights,landings,plane,map,missions,achievements,rank,personality,summary', ids(cards));
  ok('hours: 2,700 s + 600 s = 55 min, on 2 days, longest 45 min, and the day the count began', by.hours.big === '55 min' && by.hours.lines.join('|') === 'On 2 days|Longest flight: 45 min' && by.hours.note === 'Counted since 14 December', `${by.hours.big} / ${by.hours.lines.join('|')} / ${by.hours.note}`);
  ok('distance: 324 km + 36 km = 360 km = 194 nm, fastest 233 kt, highest 10,000 ft', by.distance.big === '360' && by.distance.unit === 'km' && by.distance.lines.join('|') === '194 nautical miles|Fastest: 233 knots over the ground|Highest: 10,000 ft', by.distance.lines.join('|'));
  ok('flights: the save\'s own count, said to be all-time', by.flights.big === '37' && by.flights.lines.join('|') === '39 take-offs|6 aeroplanes bent along the way' && by.flights.note === 'All-time on this device');
  ok('landings: the count, the best score with its day, the softest touchdown and its aircraft', by.landings.big === '41' && by.landings.lines.join('|') === 'Best landing: 98/100, on 12 December|Softest touchdown: 48 ft/min in the A380|Landed in 2 different aircraft', by.landings.lines.join('|'));
  ok('top aircraft and map: the one with the most time', by.plane.big === 'A380' && by.plane.lines.join('|') === '45 min at the controls|and 1 other aircraft flown' && by.map.big === 'Kestrel Island' && by.map.lines[0] === '55 min in its sky', `${by.plane.lines.join('|')} / ${by.map.lines.join('|')}`);
  ok('missions: 2 done (the unfinished one is not), 1 at 90+, the credits earned, the hangar, the best flight', by.missions.big === '2' && by.missions.lines.join('|') === '1 of them at 90 or better|2,700 credits earned by flying|2 aircraft bought for the hangar|Best flight: Island Circuit, 96/100', by.missions.lines.join('|'));
  ok('achievements: the two dated 2026 (not 2025\'s), of four, the newest named', by.achievements.big === '2' && by.achievements.unit === 'unlocked in 2026' && by.achievements.lines.join('|') === '3 of 4 unlocked|Latest: Butter', by.achievements.lines.join('|'));
  ok('rank: Captain at 2,700 earned, 2,300 to Instructor', by.rank.big === 'Captain' && by.rank.lines[1] === '2,300 credits of flying to Instructor', by.rank.lines.join('|'));
  ok('personality: read off the softest touchdown, and it quotes it', by.personality.who === 'butter' && /48 ft\/min/.test(by.personality.lines[0]));
  ok('the last page: six facts at most, each one a number from above', by.summary.last && by.summary.facts.length === 6 && by.summary.facts.map((f) => `${f.label}=${f.value}`).join('|') === 'In the air=55 min|Flights=37|Landings=41|Distance=360 km|Missions=2|Achievements=3', by.summary.facts.map((f) => `${f.label}=${f.value}`).join('|'));

  // One source at a time taken away: only its card goes.
  const drop = (patch, gone) => {
    const got = ids(W.buildWrapped({ ...full, ...patch })).split(',');
    return gone.every((g) => !got.includes(g)) && got.length === cards.length - gone.length;
  };
  ok('no log: no hours, distance, top aircraft or map cards', drop({ rec: W.blankRec() }, ['hours', 'distance', 'plane', 'map']));
  ok('no achievements: no achievements card', drop({ ach: { unlocked: {}, list: full.ach.list, counts: {} } }, ['achievements']));
  ok('no missions and nothing earned: no missions card', drop({ progress: { ...full.progress, missions: {} }, prog: { ...prog, earned: 0 }, rank: Prog.rankFor({ earned: 0 }), next: Prog.nextRank({ earned: 0 }) }, ['missions']));
  ok('under a minute in the air and under a kilometre: not worth a card', drop({ rec: { v: 1, since: '2026-12-14', years: { 2026: { airS: 50, distM: 900, planes: { a380: 20 }, maps: { kestrel: 20 } } } } }, ['hours', 'distance', 'plane', 'map']));
  ok('another year\'s log is not this year\'s (and a log that ran all year with no flights in it has no flights card)', drop({ rec: { v: 1, since: '2025-06-01', years: { 2025: rec.years['2026'] } } }, ['hours', 'distance', 'flights', 'plane', 'map']));

  // Once the log has run a whole year, the flights card is that year's count and needs no caveat.
  const later = W.buildWrapped({ ...full, year: 2027, rec: { v: 1, since: '2026-12-14', years: { 2027: { ...rec.years['2026'], flights: 12 } } } });
  const lf = later.find((c) => c.id === 'flights');
  const lh = later.find((c) => c.id === 'hours');
  ok('next year: the flights card is the year\'s own count, and the hours need no "counted since"', lf.big === '12' && lf.note === '' && lh.note === '', `${lf.big} "${lf.note}" "${lh.note}"`);

  const P = W.personality;
  const z = { flights: 0, landings: 0, airS: 0, crashes: 0, missions: 0, planes: 3, topKts: 0, topAltFt: 0, maps: 0, butterRate: null, isButter: false };
  ok('personality: nobody who has not flown', P(z) === null);
  ok('personality: each row from its own number', P({ ...z, flights: 9, landings: 2, crashes: 7 }).id === 'test' && P({ ...z, flights: 30, missions: 15 }).id === 'pro' && P({ ...z, flights: 3, planes: 8 }).id === 'collector'
    && P({ ...z, flights: 3, topKts: 640 }).id === 'fast' && P({ ...z, flights: 3, topAltFt: 41000 }).id === 'high' && P({ ...z, flights: 3, maps: 4 }).id === 'explorer'
    && P({ ...z, flights: 3, landings: 20 }).id === 'circuit' && P({ ...z, flights: 5 }).id === 'steady' && P({ ...z, flights: 1 }).id === 'new');
  ok('personality: a butter needs five landings behind it', P({ ...z, flights: 2, landings: 2, butterRate: 30, isButter: true }).id === 'new' && P({ ...z, flights: 6, landings: 6, butterRate: 30, isButter: true }).id === 'butter');
}

/* ---------------- how it is built ---------------- */
{
  const idx = read('features/index.js');
  const door = read('features/holiday-notes.js');
  const ui = read('features/holiday/wrapped-ui.js');
  const menus = read('ui/menus.js');
  ok('lazy: the shelf arrives with the features, the pages only when Wrapped is opened', /import '\.\/holiday-notes\.js';/.test(idx) && /import\('\.\/holiday\/wrapped-ui\.js'\)/.test(door) && !/from '\.\/holiday\/wrapped-ui\.js'/.test(door));
  ok('menus.js has only the mount point', (menus.match(/class="main-notes"/g) || []).length === 1 && (menus.match(/main-notes/g) || []).length === 2 && !/holiday-notes|holiday\//.test(menus.replace(/<!--[\s\S]*?-->/g, '')));
  ok('the gift goes through the one claim, and every credit readout is repainted after it', /claimGift\(p, \{ date: now\(\), forced: H\.forced, save: Prog\.save \}\)/.test(door) && /syncProgression\(p\)/.test(door));
  ok('flash-safe: nothing animates by itself (no keyframes, no timers, no animation frames)', ![door, ui].some((s) => /@keyframes|animation\s*:|setInterval|requestAnimationFrame|infinite/.test(s)));
  ok('reduce motion: the pages swap without the slide', /prefers-reduced-motion: reduce/.test(ui));
  ok('finger-sized: OPEN, the close buttons and the page buttons are 44 px or more', /\.hn-go \{[^}]*min-height: 44px/.test(door) && /\.hn-go\.is-big \{[^}]*min-height: 48px/.test(door) && /\.hn-x \{[^}]*width: 44px; height: 44px/.test(door) && /\.wr-close, \.wr-nav \{[^}]*width: 48px; height: 48px/.test(ui));
}

console.log(`\nholiday-gift: ${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
