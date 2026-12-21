/**
 * Node checks for the recorded sounds (assets/sounds): what the manifest
 * lists is there, inside the limits an iPad can afford, credited, never on
 * first load; and the maths that plays the engine beds in tune with the synth.
 * The audio itself (decoding, seams, levels): sound-slots.browser.js.
 *
 *   node tests/features/sound-assets.mjs
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { load, ok, report, root } from './tomm1z-common.mjs';

const src = (p) => readFileSync(new URL(p, root), 'utf8');
const dir = new URL('assets/sounds/', root);
const { MAX_FILE, MAX_TOTAL, MAX_SECONDS } = await load('src/features/sound-samples.js');
const { bedWeight, bedRate, RATE } = await load('src/features/flight-sound.js');
const man = JSON.parse(src('assets/sounds/manifest.json')).slots;
const slots = Object.keys(man);

/** An .m4a's length in seconds, from its movie header (mvhd): no decoder needed. */
function m4aSeconds(buf) {
  const i = buf.indexOf('mvhd');
  if (i < 0) return null;
  const v = buf[i + 4];
  const scale = v === 1 ? buf.readUInt32BE(i + 24) : buf.readUInt32BE(i + 16);
  const dur = v === 1 ? Number(buf.readBigUInt64BE(i + 28)) : buf.readUInt32BE(i + 20);
  return dur / scale;
}
/** Channels, from the AAC config in the esds box (the sample entry's own field says 2 for mono). */
function m4aChannels(buf) {
  let i = buf.indexOf('esds');
  if (i < 0) return null;
  for (i += 8; i < buf.length - 4; i++) {
    if (buf[i] !== 0x05) continue;
    let j = i + 1;
    while (buf[j] & 0x80) j++;
    const len = buf[j];
    if (len < 2 || len > 8) continue;
    const asc = (buf[j + 1] << 8) | buf[j + 2];
    return (asc >> 3) & 0x0f;
  }
  return null;
}

/* ---- the files ---- */
const files = [...new Set(slots.flatMap((s) => [].concat(man[s].file)))];
const onDisk = readdirSync(dir).filter((f) => /\.(m4a|mp3|ogg|wav|flac)$/i.test(f));
ok('every file the manifest names is there', files.every((f) => existsSync(new URL(f, dir))), files.filter((f) => !existsSync(new URL(f, dir))).join(', '));
ok('no stray sound files the manifest does not use', onDisk.every((f) => files.includes(f)), onDisk.filter((f) => !files.includes(f)).join(', '));
ok('.m4a or .mp3 only (an iPad\'s Safari may not decode .ogg)', files.every((f) => /\.(m4a|mp3)$/.test(f)), files.join(', '));
const sizes = Object.fromEntries(files.map((f) => [f, statSync(new URL(f, dir)).size]));
ok(`each file under ${MAX_FILE / 1024} KB`, files.every((f) => sizes[f] <= MAX_FILE), JSON.stringify(sizes));
const total = Object.values(sizes).reduce((a, b) => a + b, 0);
ok(`all of them under ${MAX_TOTAL / 1024} KB`, total <= MAX_TOTAL, `${total} B`);
const secs = Object.fromEntries(files.map((f) => [f, /\.m4a$/.test(f) ? m4aSeconds(readFileSync(new URL(f, dir))) : null]));
ok('every file has a readable length', files.every((f) => secs[f] > 0), JSON.stringify(secs));
ok('every file is mono', files.filter((f) => /\.m4a$/.test(f)).every((f) => m4aChannels(readFileSync(new URL(f, dir))) === 1));

/* ---- loops ---- */
for (const s of slots.filter((k) => man[k].loop)) {
  const d = man[s];
  const len = secs[d.file];
  ok(`${s}: its loop points lie inside the file, with room either side for a decoder's padding`, d.start >= 0.2 && d.end > d.start + 2 && d.end <= len - 0.2, `${d.start}-${d.end} of ${len && len.toFixed(3)} s`);
  ok(`${s}: a loop is fetched only when wanted (lazy)`, d.lazy === true);
}

/* ---- memory: what an iPad on Low holds ---- */
const once = (list) => [...new Set(list.flatMap((s) => [].concat(man[s].file)))].reduce((a, f) => a + secs[f], 0);
const eager = slots.filter((s) => !man[s].lazy);
const eagerS = once(eager);
ok(`the eager set (one-shots) fits half the decode budget, so Low has room for an engine bed (${MAX_SECONDS / 2} s)`, eagerS <= MAX_SECONDS / 4, `${eagerS.toFixed(2)} s: ${eager.join(', ')}`);
const engines = ['piston', 'turboprop', 'regional', 'narrow', 'wide', 'fighter', 'highbypass', 'rotor'];
const forFam = (fam) => slots.filter((s) => s === `loop.${fam}` || s === `loop.${fam}.idle` || (man[s].families || []).includes(fam));
const worst = Math.max(...engines.map((f) => once([...eager, ...forFam(f), 'loop.cabin', 'loop.rain'].filter((s) => man[s]))));
ok(`any one aeroplane's whole set (one-shots, its engines, cabin, rain) fits ${MAX_SECONDS} s decoded`, worst <= MAX_SECONDS, `${worst.toFixed(2)} s at worst`);

/* ---- tuning ---- */
// (the engine beds: the cabin, the rain and the sea's two loops are not tuned to anything)
const AMBIENT = ['loop.cabin', 'loop.rain', 'loop.surf', 'loop.lapping'];
for (const s of slots.filter((k) => man[k].loop && !AMBIENT.includes(k))) {
  const d = man[s];
  ok(`${s}: says what it was recorded at (hz, n1, or fixed) and where it plays (rpm)`, (d.hz > 0 || d.n1 != null || d.fixed === true) && Array.isArray(d.rpm) && d.rpm[0] < d.rpm[1]);
}
{
  const d = { hz: 100, rpm: [0.5, 1], edge: 0.1 };
  ok('bed: in tune, the rate is the engine over the recording', Math.abs(bedRate(d, { hz: 110 }) - 1.1) < 1e-9);
  ok('bed: a jet slot follows the fan speed', bedRate({ n1: 0.9 }, { n1: 0.9 }) === 1 && bedRate({ n1: 0.9 }, { n1: 1 }) > 1);
  ok('bed: full weight inside its range', bedWeight(d, 0.8, 1) === 1);
  ok('bed: it fades out below its range, gone by one edge under', bedWeight(d, 0.45, 1) > 0 && bedWeight(d, 0.45, 1) < 1 && bedWeight(d, 0.39, 1) === 0);
  ok(`bed: full weight within ±15 % of the recording's pitch, gone by ${RATE[0]} and ${RATE[1]}`, bedWeight(d, 0.8, 1.15) === 1 && bedWeight(d, 0.8, 0.86) === 1 && bedWeight(d, 0.8, RATE[1]) === 0 && bedWeight(d, 0.8, RATE[0]) === 0 && bedWeight(d, 0.8, 1.21) > 0);
  const { FAMILIES } = await load('src/audio/profile.js');
  // The propeller slots, against the synth's own blade rate across their range: never pushed past the rule.
  for (const s of ['loop.piston', 'loop.turboprop', 'loop.turboprop.idle'].filter((k) => man[k])) {
    const F = FAMILIES[s.split('.')[1]];
    const def = man[s];
    let worstOff = 0;
    let covered = 0;
    for (let rpm = def.rpm[0]; rpm <= def.rpm[1] + 1e-9; rpm += 0.05) {
      const n = F.turbo ? Math.min(1, rpm / 0.45) : rpm;
      const abs = n <= 0.18 ? (n / 0.18) * F.idleRpm : F.idleRpm + (F.maxRpm - F.idleRpm) * ((n - 0.18) / 0.82);
      const r = bedRate(def, { hz: (abs / 60) * F.blades });
      if (bedWeight(def, rpm, r) > 0) worstOff = Math.max(worstOff, Math.abs(Math.log(r)));
      covered += bedWeight(def, rpm, r) > 0.99 ? 1 : 0;
    }
    ok(`${s}: wherever it is heard, within ±25 % of the pitch it was recorded at`, worstOff < Math.log(1.25), `worst ${Math.exp(worstOff).toFixed(3)}x`);
    ok(`${s}: and heard at full weight somewhere in its range`, covered > 0, `${covered} steps`);
  }
}

/* ---- where they load ---- */
const sw = src('sw.js');
const pre = sw.slice(sw.indexOf('const PRECACHE = ['), sw.indexOf('];', sw.indexOf('const PRECACHE = [')));
ok('no recording is precached (fetched only with sound on)', files.every((f) => !pre.includes(f)), files.filter((f) => pre.includes(f)).join(', '));
const optional = sw.slice(sw.indexOf('const OPTIONAL = ['), sw.indexOf('];', sw.indexOf('const OPTIONAL = [')));
ok('the manifest itself is cached with the optional files (tiny; offline the slots stay synthesised)', optional.includes("'assets/sounds/manifest.json'"));
const fs = src('src/features/flight-sound.js');
ok('recordings load only for someone who can hear them: not while muted', /if \(!S\.asked && !sim\.settings\.muted\)/.test(fs));
ok('sound still starts muted (settings default muted: true)', /muted:\s*true/.test(src('src/core/storage.js')));

/* ---- credit ---- */
const credits = src('src/ui/credits.js');
const lic = src('assets/sounds/LICENSES.md');
for (const s of slots) {
  if (s === 'gear.up') continue;
  ok(`${s}: in assets/sounds/LICENSES.md`, lic.includes('`' + s + '`'));
}
const sources = [...lic.matchAll(/\| (https:\/\/[^ |]+) \|/g)].map((m) => m[1]);
ok('every source in LICENSES.md is linked from the Credits screen', sources.length >= 10 && sources.every((u) => credits.includes(u.replace(/&/g, '&amp;')) || credits.includes(u)), sources.filter((u) => !credits.includes(u)).join(' '));
ok('only CC0, public domain or CC BY (no share-alike, no non-commercial)', !/CC BY-SA|BY-NC|CC BY-ND/.test(lic.split('## Not used')[0]));
ok('nothing in the set is a voice: no slot for speech beyond the approved warning voice', !slots.some((s) => /voice|speech|pa\b|announce/i.test(s)));

report();
