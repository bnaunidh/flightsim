/**
 * Node checks for the airline names: parody, never a real company.
 *
 *   node tests/features/parody-names.mjs
 *
 * The legal pass (briefs/next-week.md, "SAFE PARODY COMPANIES"): a scheme may
 * use a real airline's colours, but never its name, a retired name it still
 * owns, or its radio callsign. So every livery name — and the brand the
 * ambient traffic reads off it for the radio (traffic.js strips a trailing
 * "Air"/"States") — is checked, as whole words, against the real names the
 * schemes were styled after and the other big ones a kid would know.
 *
 * "Continental States" was the first that failed this: Continental was a real
 * airline whose marks United owns. Then "Ununited", "Riverdelta" and "Spit
 * Air" (2026-11-27): a real name INSIDE a longer word passes a whole-word
 * check and still reads as the real name on a hull, so the names, the hull
 * letters (fleet/extra/wordmarks.js), every type's callsign and the mission
 * text are checked for a real name as a SUBSTRING and for sound-alikes too.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const L = await import(new URL('../../src/aircraft/liveries.js', import.meta.url).href);

let fails = 0;
let n = 0;
const ok = (name, pass, detail) => {
  n++;
  if (!pass) fails++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

/** Real airline names, their callsigns and the shorthand people use. Whole-word matches only. */
const REAL = [
  'KLM', 'Delta', 'Emirates', 'Etihad', 'DHL', 'FedEx', 'UPS', 'Air India', 'Singapore Airlines', 'Singapore',
  'Air France', 'Spirit', 'United', 'Continental', 'British Airways', 'Speedbird', 'Turkish', 'Turkish Airlines',
  'Qatar', 'Qatar Airways', 'Japan Airlines', 'JAL', 'Ethiopian', 'Ethiopian Airlines', 'American', 'American Airlines',
  'Lufthansa', 'Ryanair', 'Southwest', 'easyJet', 'Air Canada', 'Qantas', 'Virgin', 'Alaska', 'JetBlue', 'Frontier',
  'Cathay', 'Cathay Pacific', 'ANA', 'Korean Air', 'Iberia', 'Aeroflot', 'Finnair', 'Swiss', 'Austrian', 'TAP',
  'Air New Zealand', 'Hawaiian', 'Allegiant', 'WestJet', 'Pan Am', 'TWA', 'Northwest', 'US Airways', 'Eastern',
];
const word = (name, real) => new RegExp(`(^|[^A-Za-z])${real.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^A-Za-z])`, 'i').test(name);
const brandOf = (name) => String(name).replace(/\s+(Air|States)$/i, '');

const W = await import(new URL('../../src/fleet/extra/wordmarks.js', import.meta.url).href);
const T = await import(new URL('../../src/aircraft/types.js', import.meta.url).href);
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

const schemes = L.LIVERIES.filter((l) => !l.house);
ok('there are airline schemes to check', schemes.length >= 5, `${schemes.length} schemes`);

const hits = [];
for (const l of schemes) {
  for (const text of [l.name, brandOf(l.name), l.callsign, L.radioBrand ? L.radioBrand(l) : null].filter(Boolean)) {
    for (const real of REAL) if (word(text, real)) hits.push(`${l.id}: "${text}" matches ${real}`);
  }
}
ok('no livery name, radio callsign or radio brand read off it is a real airline\'s name or callsign', hits.length === 0, hits.join('; '));

/*
 * COMPOUNDS AND SOUND-ALIKES. A real carrier's name inside a longer word
 * ("Ununited", "Riverdelta"), or one letter off it ("Spit" for Spirit), with
 * spaces and case ignored. The two-word real names are caught squeezed too
 * ("AirFrance"). Words a parody may honestly contain are not on this list:
 * "air", "royal", "pacific", "gulf", "express" belong to nobody.
 */
const INSIDE = [
  'united', 'delta', 'emirates', 'etihad', 'fedex', 'spirit', 'continental', 'qatar', 'turkish', 'lufthansa', 'ryanair',
  'southwest', 'easyjet', 'qantas', 'virgin', 'jetblue', 'cathay', 'iberia', 'aeroflot', 'finnair', 'panam', 'speedbird',
  'klm', 'dhl', 'airfrance', 'airindia', 'britishairways', 'japanairlines', 'americanairlines', 'ethiopian', 'singaporeair',
  'koreanair', 'aircanada', 'westjet', 'allegiant', 'frontier', 'hawaiian', 'alaska', 'northwest', 'usairways', 'cargolux',
  'atlasair', 'unitedparcel', 'federalexpress', 'allnippon', 'airchina', 'saudia', 'thaiairways',
];
/** The real brand words a slip turns into a "parody": a letter dropped, added or changed (two, in a long word: "Spit"). */
const NEAR = ['spirit', 'delta', 'united', 'emirates', 'etihad', 'qatar', 'fedex', 'qantas', 'virgin', 'iberia', 'ryanair', 'easyjet', 'jetblue', 'lufthansa', 'cathay'];
const squeeze = (t) => String(t).toLowerCase().replace(/[^a-z]/g, '');
const lev = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};
/** Why a text is too close to a real carrier, or ''. */
const tooClose = (text) => {
  const q = squeeze(text);
  for (const real of INSIDE) if (q.includes(real)) return `contains "${real}"`;
  for (const w of String(text).toLowerCase().split(/[^a-z]+/).filter((x) => x.length >= 4)) {
    for (const real of NEAR) if (w !== real && lev(w, real) <= (real.length >= 6 ? 2 : 1)) return `"${w}" is a letter or two off "${real}"`;
  }
  return '';
};
ok('the checker itself: it catches the three names it was written for, and passes the model name',
  !!tooClose('Ununited') && !!tooClose('Riverdelta Air') && !!tooClose('Spit Air') && !!tooClose('RIVER DELTA') && !tooClose('Kanal Royal Dutch Air') && !tooClose('OverSea Airways'),
  ['Ununited', 'Riverdelta Air', 'Spit Air'].map(tooClose).join(' | '));

const close = [];
const see = (where, text) => { const why = text ? tooClose(text) : ''; if (why) close.push(`${where}: "${text}" ${why}`); };
for (const l of schemes.filter((q) => q.id !== 'potus')) {
  for (const k of ['name', 'callsign', 'titling', 'blurb']) see(`${l.id}.${k}`, l[k]);
  see(`${l.id} radio brand`, L.radioBrand(l));
}
// The hull's own letters: what is PAINTED, row by row and run by run, and all of it read as one word.
for (const [id, w] of Object.entries(W.WORDMARKS)) {
  if (id === 'potus') continue; // the title the real one wears is a country's name, not a carrier's
  see(`wordmark ${id} reads`, w.reads);
  for (const rows of [w.rows, w.stack && w.stack.rows].filter(Boolean)) {
    for (const row of rows) for (const run of row.runs) if (run.t) for (const real of INSIDE) if (squeeze(run.t) === real) close.push(`wordmark ${id}: the run "${run.t}" is a real name on its own`);
    see(`wordmark ${id} rows`, rows.map((r) => r.runs.map((u) => u.t || '').join('')).join(' '));
  }
}
ok('no name, callsign, hull titling or blurb contains a real carrier\'s name or is a letter off one', close.length === 0, close.join('; '));

// Every type's own callsign (what the tower calls the player).
const calls = T.AIRCRAFT.filter((t) => t.callsign && t.id !== 'afo').map((t) => [t.id, t.callsign]);
const REAL_CALLS = ['Speedbird', 'Springbok', 'Shamrock', 'Dynasty', 'Cactus', 'Clipper', 'Citrus', 'Brickyard', 'Kiwi', 'Redwood', 'Bluebird', 'Nitro'];
const badCalls = calls.filter(([, c]) => tooClose(c) || REAL.some((r) => word(c, r)) || REAL_CALLS.some((r) => word(c, r))).map(([id, c]) => `${id} "${c}"`);
ok('no aircraft type\'s callsign is a real airline\'s name or telephony callsign', calls.length > 20 && badCalls.length === 0, badCalls.join('; ') || `${calls.length} callsigns`);

// Mission and radio text: every string in the game's own source that a real telephony callsign or carrier sits in.
const walk = (dir) => readdirSync(dir).flatMap((f) => { const p = `${dir}/${f}`; return statSync(p).isDirectory() ? (f === 'vendor' ? [] : walk(p)) : /\.js$/.test(f) ? [p] : []; });
const SPOKEN = /\b(Speedbird|Springbok|Shamrock|Lufthansa|Emirates|Etihad|Ryanair|Qantas|FedEx|JetBlue|Aeroflot|Cathay|KLM|DHL|Delta (?:Air|[a-z]+ [a-z]+ [a-z]+,)|United (?:Air|Parcel|[0-9])|American Air|British Air|Air France|Air India|Japan Air|Turkish Air|Qatar Air|Spirit Air|Southwest Air|Ethiopian Air|Singapore Air)/;
const spoken = [];
for (const f of walk(`${ROOT}src/game`).concat(walk(`${ROOT}src/features`), walk(`${ROOT}src/fleet`), walk(`${ROOT}src/ui`).filter((p) => !/credits/.test(p)))) {
  readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const code = line.replace(/^\s*(\/\/|\*|\/\*).*$/, '').replace(/\s\/\/ .*$/, '');
    const m = SPOKEN.exec(code);
    if (m) spoken.push(`${f.slice(ROOT.length)}:${i + 1} ${m[0]}`);
  });
}
ok('no mission, radio, board or menu text names a real carrier or uses its callsign', spoken.length === 0, spoken.slice(0, 6).join('; '));

// The owner's table, as renamed 2026-11-27 ("fix airline names, make them more realistic"): every company flies, under its name.
const TABLE = ['Kanal Royal Dutch Air', 'Bayou Air Lines', 'Desert Pearl Airlines', 'Sandline Air', 'Dash Freight', 'Swiftline Express', 'Allied Parcel Express',
  'Royal Isles Airways', 'Bosphorus Air', 'Pearl Gulf Airways', 'Sakura Pacific Airlines', 'Verve Air', 'OverSea Airways', 'Abyssinia Air', 'Unison Airways',
  'Liberty National Airways', 'Bleu Ciel', 'Surya Bharat Airways', 'Night Freight'];
const missing = TABLE.filter((name) => !schemes.some((l) => l.name === name));
ok('every company on the owner\'s parody table flies, under its realistic name', missing.length === 0, missing.join(', ') || TABLE.length + ' companies');
const GONE = ['Ununited', 'Riverdelta', 'Spit Air', 'Parcel Brown', 'FlexShip', 'Rising Crane'];
const back = GONE.filter((old) => schemes.some((l) => [l.name, l.callsign, l.titling].some((t) => t && squeeze(t).includes(squeeze(old)))) || Object.values(W.WORDMARKS).some((w) => squeeze(w.reads).includes(squeeze(old))));
ok('the jokey and too-close names are gone from the names, the radio and the hulls', back.length === 0, back.join(', '));
const krd = L.findLivery('krd');
ok('Kanal Royal Dutch Air is exactly as the owner left it: name, callsign, titling and hull letters', krd.name === 'Kanal Royal Dutch Air' && krd.callsign === 'Kanal' && krd.titling === 'KANAL ROYAL DUTCH' && W.WORDMARKS.krd.reads === 'KANAL ROYAL DUTCH' && W.WORDMARKS.krd.rows[0].runs[0].t === 'KANAL');
ok('the radio brand is the scheme\'s callsign', L.radioBrand(L.findLivery('krd')) === 'Kanal' && L.radioBrand(L.findLivery('nightfreight')) === 'Night Freight' && L.radioBrand(L.findLivery('abyssinia')) === 'Abyssinia');
const air = schemes.filter((l) => !l.special);
ok('every airline has a callsign of its own, said out loud: no two alike', air.every((l) => typeof l.callsign === 'string' && l.callsign.trim()) && new Set(air.map((l) => l.callsign)).size === air.length, air.filter((l) => !l.callsign).map((l) => l.id).join(', '));
ok('no radio brand is longer than two words (it is read with a number after it)', air.every((l) => L.radioBrand(l).split(/\s+/).length <= 2), air.map((l) => L.radioBrand(l)).join(', '));
ok('the hull says what the scheme says: titling and wordmark agree, letter for letter and case for case', air.every((l) => W.WORDMARKS[l.id] && W.WORDMARKS[l.id].reads === l.titling), air.filter((l) => !W.WORDMARKS[l.id] || W.WORDMARKS[l.id].reads !== l.titling).map((l) => l.id).join(', '));
ok('the hull\'s first word is the name\'s first word (a board, the radio and the aeroplane name one company)', air.every((l) => squeeze(l.name).startsWith(squeeze(l.titling).slice(0, 4)) && squeeze(l.name).startsWith(squeeze(l.callsign).slice(0, 4))), air.filter((l) => !squeeze(l.name).startsWith(squeeze(l.callsign).slice(0, 4))).map((l) => l.id).join(', '));

const cont = L.findLivery('continental');
ok('the former "Continental States" keeps its id (saves, multiplayer) and its two blues under the new name', !!cont && cont.name === 'Unison Airways' && cont.id === 'continental' && cont.accent === '#1a4f8a', cont ? cont.name : 'missing');

/*
 * COLOURS: near, never the brand's own value. These are the published brand
 * hexes of the carriers the schemes are styled after; none may appear in a
 * scheme, its art or its wordmark.
 */
const BRAND_HEX = ['#351c15', '#ffb500', '#075aaa', '#eb2226', '#5c0632', '#c70a0c', '#d71920', '#d71921', '#003a70', '#4d148c', '#ff6600', '#ffcc00', '#d40511', '#00a1de', '#e3132c', '#bd8b13', '#8a1538', '#002157'];
const paintSrc = ['src/aircraft/liveries.js', 'src/fleet/extra/livery-art.js', 'src/fleet/extra/wordmarks.js'].map((f) => readFileSync(ROOT + f, 'utf8').toLowerCase()).join('\n');
const exact = BRAND_HEX.filter((h) => paintSrc.includes(h) || paintSrc.includes('0x' + h.slice(1)));
ok('no scheme wears a real carrier\'s exact brand colour', exact.length === 0, exact.join(', '));

// One aeroplane, one number.
const country = (r) => (/^([A-Z0-9]+-|N|JA)/.exec(r) || [])[1];
if (L.regFor) {
  const regs = air.map((l) => [l, L.regFor(l, 3), L.regFor(l, 41), L.regFor(l)]);
  ok('registrations: two aeroplanes of one airline wear different numbers, in the airline\'s own country format', regs.every(([l, a, b, own]) => a !== b && own === l.reg && a.length === l.reg.length && country(a) === country(l.reg) && a.replace(/[A-Z0-9]/g, '') === l.reg.replace(/[A-Z0-9]/g, '')), regs.map(([l, a, b]) => `${l.reg}>${a},${b}`).join(' '));
  ok('registrations: a US number never starts with a zero, and the story aeroplane keeps its tail code', regs.every(([, a, b]) => !/^N0/.test(a) && !/^N0/.test(b)) && L.regFor(L.findLivery('potus'), 5) === 'SAM 42');
}

const names = schemes.map((l) => l.name);
ok('every scheme has a distinct name', new Set(names).size === names.length, names.join(', '));

console.log(`\n${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
