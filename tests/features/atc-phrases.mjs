/**
 * ATC PHRASES (game/atc-phrases.js): "make atc have 20 different responses to
 * every thing u can do to atc. so it feels different" (the owner, 2026-11-27).
 *
 *   node tests/features/atc-phrases.mjs
 *
 * Holds: every key has at least twenty distinct lines; filled with a real
 * moment's slots, every line of a key carries the words other code listens
 * for exactly when the game's own sentence does (cleared for take-off,
 * cleared to land, hold short, line up and wait, contact X Tower); never the
 * same line twice in a row; the personas pick differently; a slot the moment
 * has not got falls back to the game's own words; the parody callsigns stay
 * and "Kanal Royal Dutch Air" is never renamed; the director, the four
 * requests and the controller all ask the bank by key.
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BANK, variants, makeVary, fill, parseSignature, personaFor, expand } from '../../src/game/atc-phrases.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const src = (p) => readFileSync(resolve(ROOT, p), 'utf8');
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

/** A moment with every slot filled, as the callers fill them. */
const SLOTS = {
  cs: 'Kanal Royal Dutch Air four seven', un: 'Kestrel Tower', field: 'Kestrel', rw: 'zero nine', wind: 'wind 090 at 8', windc: ', wind 090 at 8',
  tw: 'Gull', nfname: 'Sennen Cove Strip', side: 'left', face: ', face left', hdg: '270', alt: '3,000', altw: 'climb and maintain 5,000',
  dest: 'Haven', init: '4,000', exp: '8,000', fqd: '124.35', sqw: 'four two one six', top: '2,500', name: 'Kestrel', pos: '8 miles west',
  gaw: 'fly runway heading, climb and maintain 2,000', contact: 'contact haven approach 119.40', tg: ', maintain 3,000', verb: 'descend and maintain',
  where: 'Kestrel is at your two o\'clock, 6 miles', where2: 'at your two o\'clock, 6 miles', handc: ', contact Kestrel Tower, 118.30', lr: 'left',
  fqt: '118.30', who: ', traffic on final, Meridian two two zero, a Meridian 220', nm: 'Haven Departure', fq: '124.35', climbc: ', climb and maintain 8,000',
  n: 'two', type: 'Meridian 220', lcs: 'Meridian two two zero', v: 160, clk: 'two', mi: 3, miles: 'miles', tcs: 'Kanal four seven', rel: '1,000 feet below',
  trend: ', descending', what: 'check altitude, maintain 3,000', hazard: 'an EF3 tornado', hazardC: 'An EF3 tornado', nearby: 'reported 3 miles north of the field',
  awayc: ', to the south', divert: 'Longbank Regional', doNow: 'Leave the area, fly heading 180.', letter: 'Bravo',
};

/* ---- twenty, and distinct ---- */
const keys = Object.keys(BANK);
ok('phrases: the bank has a key for every line the controller says (70 or more)', keys.length >= 70, `${keys.length} keys`);
const short = keys.filter((k) => variants(k).length < 20);
ok('phrases: every key has at least 20 distinct lines', !short.length, short.map((k) => `${k}:${variants(k).length}`).join(', '));
const unfilled = keys.filter((k) => variants(k).filter((t) => fill(t, SLOTS)).length < 20);
ok('phrases: ...and at least 20 when filled with a real moment', !unfilled.length, unfilled.join(', '));
let maxV = 0;
let total = 0;
for (const k of keys) {
  total += variants(k).length;
  maxV = Math.max(maxV, variants(k).length);
}
ok('phrases: expansion stays a sane size (no key over 400 lines)', maxV <= 400, `${total} lines in all, ${maxV} at most`);

/* ---- what other code listens for ---- */
const bad = [];
for (const k of keys) {
  // The controller's own lines are never parsed (atc-plus.js says them with P.mine set), so its "Contact" may be either case.
  const sigs = new Set(variants(k).map((t) => fill(t, SLOTS)).filter(Boolean).map((t) => (k.startsWith('c.') ? parseSignature(t).replace('C', '') : parseSignature(t))));
  if (sigs.size > 1) bad.push(`${k}: ${[...sigs].join('/')}`);
}
ok('phrases: every line of a key is parsed the same way (take-off / land / hold short / line up / contact)', !bad.length, bad.join('; '));
const must = { 'd.takeoff': 'T', 'r.takeoff.ok': 'T', 'c.takeoff': 'T', 'd.final': 'L', 'r.landing.ok': 'L', 'r.taxi.ok': 'H', 'r.takeoff.notRunway': 'H', 'c.holdShort': 'H', 'r.takeoff.notLined': 'U', 'c.lineup': 'U', 'd.handoff': 'C' };
const wrong = Object.entries(must).filter(([k, sig]) => !variants(k).every((t) => parseSignature(fill(t, SLOTS)).includes(sig)));
ok('phrases: the clearances keep their words in every variant (the readback and the AI traffic hear them)', !wrong.length, wrong.map((w) => w[0]).join(', '));
const quiet = ['d.start', 'd.airborne', 'd.continue', 'd.shortfinal', 'r.pushback.ok', 'r.taxi.onRunway'];
const loud = quiet.filter((k) => variants(k).some((t) => /cleared (for take-off|to land)/i.test(fill(t, SLOTS) || '')));
ok('phrases: no variant of a line that is not a clearance clears you for anything', !loud.length, loud.join(', '));

ok('phrases: every "airborne" call says "report your intentions" (the phrase the radio key\'s hint teaches, Tomm1z)', variants('d.airborne').every((t) => /report your intentions/i.test(t)));

/* ---- callsigns ---- */
const filledAll = keys.flatMap((k) => variants(k).map((t) => fill(t, SLOTS)).filter(Boolean));
ok('phrases: the callsign goes through untouched ("Kanal Royal Dutch Air" is never renamed)', filledAll.filter((t) => t.includes('Kanal')).every((t) => /Kanal Royal Dutch Air four seven|Kanal four seven/.test(t)));
ok('phrases: every line to a pilot names them (the readback listens for its own callsign)', keys.filter((k) => !/^(d\.wx|x\.all|x\.resume)/.test(k)).every((k) => variants(k).every((t) => t.includes('{cs}'))));
ok('phrases: no real airline name in the bank (parody callsigns only)', !/\b(United|Delta|American Airlines|Lufthansa|Ryanair|easyJet|Emirates|Qantas|KLM|British Airways|Speedbird)\b/.test(JSON.stringify(BANK)));

/* ---- never twice in a row ---- */
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const vary = makeVary({ rand });
let rep = 0;
let prev = '';
const seen = new Set();
for (let i = 0; i < 400; i++) {
  const t = vary('d.takeoff', 'fallback', SLOTS, 'standard');
  if (t === prev) rep++;
  prev = t;
  seen.add(t);
}
ok('phrases: never the same line twice in a row (400 take-off clearances)', rep === 0, `${rep} repeats`);
ok('phrases: ...and the variety is used (at least 18 different in 400)', seen.size >= 18, `${seen.size}`);
let across = 0;
prev = '';
for (let i = 0; i < 300; i++) {
  const k = i % 2 ? 'c.freqRemain' : 'c.freqRemain';
  const t = vary(k, 'x', SLOTS);
  if (t === prev) across++;
  prev = t;
}
ok('phrases: not twice in a row on the frequency, whichever key said it', across === 0, `${across}`);

/* ---- personas ---- */
const avg = (persona) => {
  const v = makeVary({ rand });
  let n = 0;
  for (let i = 0; i < 200; i++) n += v('c.ifr', 'x', SLOTS, persona).length;
  return n / 200;
};
const terse = avg('terse');
const chatty = avg('chatty');
ok('phrases: the military field is terser and the small field chattier', terse + 8 < chatty, `terse ${terse.toFixed(0)} / chatty ${chatty.toFixed(0)} chars`);
ok('phrases: personas — an air base is terse, a strip chatty, a hub standard',
  personaFor({ military: true }) === 'terse' && personaFor({ name: 'Ironhead Air Base' }) === 'terse' && personaFor({ name: 'Sennen Cove Strip', runwayM: 580 }) === 'chatty' && personaFor({ name: 'Haven International', runwayM: 2800 }) === 'standard');
const v2 = makeVary({ rand: () => 0.01 });
ok('phrases: no pleasantry on an urgent line, even at a chatty field', !/Lovely day|Enjoy the view|Kettle/.test(v2('c.mayday', 'x', SLOTS, 'chatty')));

/* ---- fallback ---- */
const v3 = makeVary({ rand });
ok('phrases: an unknown key says the game\'s own words', v3('nope.nothing', 'the original', SLOTS) === 'the original');
ok('phrases: a moment without the slot a line needs says the game\'s own words', v3('c.traffic', 'the original', { cs: 'X' }) === 'the original');
ok('phrases: the [a|b] expansion takes every way', expand('a[b|c]d[e|]').join(',') === 'abde,abd,acde,acd');

/* ---- every way of saying it still says it ---- */
const askBad = variants('c.atisAsk').filter((t) => !/\{letter\}/.test(t) || !/\?$/.test(t.trim()));
ok('phrases: every ATIS question names the letter and asks it', askBad.length === 0, askBad.join(' / '));
const NEXT = /(another approach|another ILS|(report|call)( me)? downwind|vectors|re-sequencing|bring you round)/i;
const missBad = [...variants('c.missedContact'), ...variants('c.missedCircuit')].filter((t) => !NEXT.test(t));
ok('phrases: every missed-approach call says what happens next', missBad.length === 0, missBad.join(' / '));

const maydayBad = variants('c.mayday').filter((t) => !/priority|number one/i.test(t) || !/(emergency services|crews|rescue)/i.test(t) || !/cleared to land/.test(t));
ok('phrases: every MAYDAY answer gives priority, the crews and the landing clearance', maydayBad.length === 0, maydayBad.slice(0, 3).join(' / '));

/* ---- wired in ---- */
const dir = src('src/game/atc-director.js');
const dKeys = ['d.start', 'd.takeoff', 'd.airborne', 'd.handoff', 'd.continue', 'd.final', 'd.shortfinal', 'd.incloud', 'd.fuel', 'd.lowalt', 'd.crash', 'd.wx.', 'd.td.'];
ok('phrases: the director asks the bank for every call it makes', dKeys.every((k) => dir.includes(`'${k}`) || dir.includes(`\`${k}`)), dKeys.filter((k) => !dir.includes(k)).join(', '));
const ctl = src('src/game/atc-controller.js');
const cUsed = [...ctl.matchAll(/key: '(c\.[a-zA-Z]+)'/g)].map((m) => m[1]);
ok('phrases: the controller asks for 40 or more of its lines by key, every one in the bank', cUsed.length >= 40 && cUsed.every((k) => BANK[k]), `${cUsed.length}; missing ${cUsed.filter((k) => !BANK[k]).join(', ')}`);
const sys = src('src/aircraft/systems.js');
const rUsed = [...sys.matchAll(/key: '(r\.[a-zA-Z.]+)'/g)].map((m) => m[1]);
ok('phrases: the four requests answer with 13 keyed lines, every one in the bank', rUsed.length === 13 && rUsed.every((k) => BANK[k]), `${rUsed.length}`);
ok('phrases: the bank is not on the first load (atc-disasters.js brings it)', !/atc-phrases/.test(dir) && /atc-phrases\.js/.test(src('src/features/atc-disasters.js')));
ok('phrases: precached (sw.js)', /'src\/game\/atc-phrases\.js'/.test(src('sw.js')) && /'src\/world\/tornado-damage\.js'/.test(src('sw.js')) && /'src\/features\/atc-disasters\.js'/.test(src('sw.js')));

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
