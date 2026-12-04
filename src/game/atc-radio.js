/**
 * THE RADIO'S CHANNELS AND THE ATIS (the owner, 2026-12-01: "make it so you
 * can change radio channels", and ATIS). Pure: no DOM, no three.js, so the
 * node checks (tests/features/atc-radio.mjs) run it as it is. The feature
 * that puts it on the ATC card is features/atc-radio-ui.js, loaded with the
 * extra radio (features/atc-plus.js) the first time you sit in a cockpit.
 *
 *   channels   every field has its ATIS, Delivery, Ground, Tower, Approach,
 *              Departure (game/atc-controller.js freqsFor), the Island
 *              Centre, a common traffic frequency where the field is small
 *              (no tower worth the name: 122.80), and the emergency
 *              frequency, 121.5, which every controller listens to.
 *   routing    a call reaches the controller only on the frequency they are
 *              on (`unit`); a MAYDAY or PAN-PAN reaches somebody anywhere.
 *              The wrong channel is silence (or someone else's chatter),
 *              never a broken flow: what you asked for can be asked again.
 *   the ATIS   one broadcast per field with a letter (Alpha, Bravo, ...) that
 *              moves on when the weather changes and stays changed for
 *              ATIS_HOLD_S: the wind, the visibility, the cloud, the
 *              temperature and pressure, the runway in use (both of a
 *              parallel pair), the approach to expect and the remarks.
 */
import { freqsFor } from './atc-controller.js';

export const PHONETIC = Object.freeze(['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel', 'India', 'Juliett', 'Kilo', 'Lima', 'Mike',
  'November', 'Oscar', 'Papa', 'Quebec', 'Romeo', 'Sierra', 'Tango', 'Uniform', 'Victor', 'Whiskey', 'X-ray', 'Yankee', 'Zulu']);
const DIG = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
/** A new letter only once the changed weather has held this long (seconds): a gust does not make a new ATIS. */
export const ATIS_HOLD_S = 20;
/** The ATIS is heard on the ground and this close to its field (metres). */
export const ATIS_RANGE_M = 40000;
export const GUARD = '121.50';
export const CTAF = '122.80';

const figures = (s) => [...String(s)].map((d) => (d === '.' ? 'decimal' : DIG[+d] ?? d)).join(' ');

/** "118.30" → "one one eight decimal three"; "121.75" → "one two one decimal seven five". */
export function freqWords(f) {
  const s = String(f || '');
  const [a, b = ''] = s.split('.');
  const dec = b.replace(/0+$/, '') || '0';
  return `${figures(a)} decimal ${figures(dec)}`;
}

function hash(str) {
  let h = 2166136261;
  for (const ch of String(str)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** The facilities on the card, in the order of a flight. `unit` is the controller's (atc-controller.js VOICE_OF). */
const ORDER = [
  { id: 'atis', short: 'ATIS', word: 'Information' },
  { id: 'delivery', short: 'DEL', word: 'Delivery' },
  { id: 'ground', short: 'GND', word: 'Ground' },
  { id: 'tower', short: 'TWR', word: 'Tower' },
  { id: 'departure', short: 'DEP', word: 'Departure' },
  { id: 'approach', short: 'APP', word: 'Approach' },
  { id: 'centre', short: 'CTR', word: 'Centre' },
  { id: 'ctaf', short: 'CTAF', word: 'Traffic' },
  { id: 'guard', short: 'GUARD', word: 'Emergency' },
];

/** The ATIS frequency of a field: its own, not one of its controllers'. */
export function atisFreq(field) {
  return (126.6 + ((hash(field || 'Kestrel') >>> 15) % 8) * 0.05).toFixed(2);
}

/**
 * The channels of a field: [{ id, short, name, freq }].
 *   field     its radio name ("Kestrel")
 *   zoneFreq  the approach of its control zone, when it has one
 *   zoneWord  that zone's name ("Haven" Approach), else the field's
 *   small     a strip: a common traffic frequency as well
 */
export function channelsFor(field, { zoneFreq = null, zoneWord = null, small = false } = {}) {
  const f = field || 'Kestrel';
  const fq = freqsFor(f, zoneFreq);
  const zw = zoneWord || f;
  const out = [];
  for (const o of ORDER) {
    if (o.id === 'ctaf' && !small) continue;
    let freq = fq[o.id];
    let name = `${f} ${o.word}`;
    if (o.id === 'atis') freq = atisFreq(f);
    else if (o.id === 'ctaf') freq = CTAF;
    else if (o.id === 'guard') {
      freq = GUARD;
      name = 'Emergency (Guard)';
    } else if (o.id === 'centre') name = 'Island Centre';
    else if (o.id === 'approach' || o.id === 'departure') name = `${zw} ${o.word}`;
    out.push({ id: o.id, short: o.short, name, freq });
  }
  return out;
}

/** The channel tuned to a frequency, or null. */
export const channelOn = (chs, freq) => chs.find((c) => c.freq === freq) || null;

/**
 * Does a call on `tuned` reach the controller who is working you (`unit`)?
 * A MAYDAY / PAN-PAN always does: everyone listens out on the emergency
 * frequency, and a controller who hears one on theirs answers it.
 */
export function reaches(chs, tuned, unit, kind = '') {
  if (kind === 'mayday' || kind === 'panpan') return true;
  const c = channelOn(chs, tuned);
  if (!c) return false;
  if (c.id === unit) return true;
  // Clearance delivery is ground's job at a field that keeps it on one frequency.
  if (unit === 'delivery' && c.id === 'ground') return true;
  if (unit === 'ground' && c.id === 'delivery' && kind === 'clearance') return true;
  return false;
}

/**
 * Do you hear a controller's line? On the frequency of the controller
 * working you, or of the one speaking (`voice`: tower, ground, approach ...).
 */
export function hears(chs, tuned, unit, voice) {
  const c = channelOn(chs, tuned);
  if (!c) return false;
  return c.id === unit || c.id === voice || (voice === 'delivery' && c.id === 'ground');
}

/* ------------------------------------------------------------------ *
 * The ATIS
 * ------------------------------------------------------------------ */

/** Cloud cover by the sky's 0..1 cloud: '' (nothing significant), few, scattered, broken, overcast. */
export function coverOf(cloud) {
  const c = Number(cloud) || 0;
  if (c < 0.12) return '';
  if (c < 0.3) return 'few';
  if (c < 0.55) return 'scattered';
  if (c < 0.85) return 'broken';
  return 'overcast';
}
const COVER_CODE = { few: 'FEW', scattered: 'SCT', broken: 'BKN', overcast: 'OVC' };

/** The pressure the field reports (hPa): the sky's own, lower as the weather worsens. */
export function qnhOf(field, wx = {}) {
  const base = 1013 + ((hash(field || 'Kestrel') >>> 4) % 9) - 2;
  return Math.round(base - (wx.storm || 0) * 14 - (wx.rain || 0) * 6 - (wx.cloud || 0) * 3);
}

/** What the letter depends on: the weather, as an ATIS rounds it, and the runway and anything closing the field. */
export function atisSignature(w) {
  const kts = Math.round(w.windKts || 0);
  const wind = kts < 3 ? 'calm' : `${Math.round((w.windDir || 0) / 30) % 12}:${Math.round(kts / 5)}:${(w.gustKts || 0) - kts >= 7 ? 'g' : ''}`;
  const v = w.visM >= 10000 ? 4 : w.visM >= 5000 ? 3 : w.visM >= 1500 ? 2 : 1;
  const cov = coverOf(w.cloud);
  const base = cov ? Math.round((w.baseFt || 0) / 1000) : '';
  return [wind, v, cov, base, w.runway || '', w.disaster || ''].join('|');
}

/**
 * The letters of every field's ATIS. letter(fieldId, sig, t) gives the
 * letter now: the first one a field ever gives depends on the field (not
 * every field opens with Alpha), and it moves on, A → B → ... → Z → A, once a
 * changed signature has held for ATIS_HOLD_S seconds.
 */
export class AtisBook {
  constructor(seed = 0) {
    this.seed = seed >>> 0;
    this.fields = new Map();
  }

  letter(id, sig, t) {
    let f = this.fields.get(id);
    if (!f) {
      f = { i: (hash(`${id}:${this.seed}`) % 6), sig, pend: null, since: t, changedAt: -1e9 };
      this.fields.set(id, f);
    } else if (sig !== f.sig) {
      if (f.pend !== sig) {
        f.pend = sig;
        f.since = t;
      } else if (t - f.since >= ATIS_HOLD_S) {
        f.i = (f.i + 1) % PHONETIC.length;
        f.sig = sig;
        f.pend = null;
        f.changedAt = t;
      }
    } else f.pend = null;
    return { letter: PHONETIC[f.i], index: f.i, changedAt: f.changedAt };
  }
}

const altFt = (ft) => {
  const r = Math.max(100, Math.round(ft / 100) * 100);
  const th = Math.floor(r / 1000);
  const hu = Math.round((r % 1000) / 100);
  return [th ? `${figures(th)} thousand` : '', hu ? `${DIG[hu]} hundred` : ''].filter(Boolean).join(' ');
};
const tempWords = (c) => (c < 0 ? `minus ${figures(Math.abs(c))}` : figures(c));
const visWord = (visM) => {
  if (visM >= 10000) return 'one zero kilometres or more';
  if (visM >= 5000) return `${figures(Math.round(visM / 1000))} kilometres`;
  return `${figures(Math.max(100, Math.round(visM / 100) * 100))} metres`;
};
const visCode = (visM) => (visM >= 10000 ? '10KM+' : visM >= 5000 ? `${Math.round(visM / 1000)}KM` : `${Math.max(100, Math.round(visM / 100) * 100)}M`);

/**
 * The broadcast, from a field's weather. `o`:
 *   field, letter, hour (0..24, the game's clock), runways: ['zero nine'] or
 *   both of a parallel pair, rwyCode ('09' | '09L/09R'), approach ('ILS' | 'visual'),
 *   windDir, windKts, gustKts, visM, why ('in mist' ...), cloud (0..1), baseFt
 *   (above the field), tempC (or null), qnh, remarks: [words]
 * Returns { spoken, lines (the card's), short (one line) }.
 */
export function atisReport(o) {
  const L = o.letter || 'Alpha';
  const hh = Math.floor(((o.hour ?? 12) % 24 + 24) % 24);
  const mm = Math.floor((((o.hour ?? 12) % 1) * 60) / 10) * 10;
  const time = `${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}`;
  const kts = Math.round(o.windKts || 0);
  const g = Math.round(o.gustKts || 0);
  const gust = g - kts >= 7;
  const d3 = String((Math.round((o.windDir || 0) / 10) * 10) % 360 || 360).padStart(3, '0');
  const windSay = kts < 3 ? 'wind calm' : `wind ${figures(d3)} degrees, ${figures(kts)} knots${gust ? `, gusting ${figures(g)}` : ''}`;
  const windCode = kts < 3 ? 'CALM' : `${d3}/${String(kts).padStart(2, '0')}${gust ? `G${g}` : ''}KT`;
  const cov = coverOf(o.cloud);
  const cloudSay = cov ? `${cov} ${cov === 'overcast' ? '' : 'clouds '}${altFt(o.baseFt || 0)} feet`.replace('  ', ' ') : 'no significant cloud';
  const cloudCode = cov ? `${COVER_CODE[cov]}${String(Math.round((o.baseFt || 0) / 100)).padStart(3, '0')}` : 'NSC';
  const rws = o.runways && o.runways.length ? o.runways : ['zero nine'];
  const rwSay = rws.length > 1 ? `Runways in use ${rws.slice(0, -1).join(', ')} and ${rws[rws.length - 1]}` : `Runway in use ${rws[0]}`;
  const app = o.approach === 'ILS' ? 'ILS' : 'visual';
  const parts = [
    `${o.field} information ${L}, time ${figures(time)}.`,
    `${rwSay}. Expect ${app} approach.`,
    `${windSay.charAt(0).toUpperCase()}${windSay.slice(1)}.`,
    `Visibility ${visWord(o.visM ?? 10000)}${o.why && (o.visM ?? 10000) < 10000 ? ` ${o.why}` : ''}.`,
    `${cloudSay.charAt(0).toUpperCase()}${cloudSay.slice(1)}.`,
  ];
  if (Number.isFinite(o.tempC)) parts.push(`Temperature ${tempWords(Math.round(o.tempC))}.`);
  if (Number.isFinite(o.qnh)) parts.push(`QNH ${figures(o.qnh)}.`);
  for (const r of o.remarks || []) parts.push(`${r.charAt(0).toUpperCase()}${r.slice(1)}.`);
  parts.push(`Advise on first contact you have information ${L}.`);
  const lines = [
    `${String(o.field).toUpperCase()} INFO ${L.toUpperCase()} ${time}`,
    `RWY ${o.rwyCode || '09'} · ${app.toUpperCase()} APP`,
    `${windCode} · VIS ${visCode(o.visM ?? 10000)}`,
    `${cloudCode}${Number.isFinite(o.tempC) ? ` · T${Math.round(o.tempC)}` : ''}${Number.isFinite(o.qnh) ? ` · Q${o.qnh}` : ''}`,
  ];
  if (o.remarks && o.remarks.length) lines.push(`RMK ${o.remarks.join('; ').toUpperCase()}`);
  return { spoken: parts.join(' '), lines, short: `INFO ${L.toUpperCase()} · ${windCode} · RWY ${o.rwyCode || '09'}` };
}

/** The remarks a field adds today: works and birds (by the field and the letter), wet runway, shear, a disaster. */
export function atisRemarks({ field, letter, rain = 0, storm = 0, disaster = null }) {
  const out = [];
  if (disaster) out.push(`${String(disaster).toLowerCase()} reported, departures suspended, expect delays`);
  if (storm > 0.5) out.push('wind shear reported on final');
  if (rain > 0.15) out.push('runway surface wet');
  const h = hash(`${field}:${letter}`);
  if (h % 3 === 0) out.push('bird activity in the vicinity of the airfield');
  if ((h >>> 5) % 4 === 1) out.push('works in progress beside the taxiway, use caution');
  return out;
}

/* ------------------------------------------------------------------ *
 * The words
 * ------------------------------------------------------------------ */

/** "contact Kestrel Tower, one one eight decimal three". */
export const contactWords = (ch) => `contact ${ch.name}, ${freqWords(ch.freq)}`;

/** Somebody else's call on a frequency you have tuned by mistake: a line of the traffic's. */
export function chatterLine(ch, cs, rand = Math.random) {
  const n = 2 + Math.floor(rand() * 7);
  const lines = {
    tower: [`${cs}, ${ch.name}, runway zero nine, cleared to land.`, `${cs}, ${ch.name}, line up and wait.`, `${cs}, ${ch.name}, number ${DIG[n]}, continue approach.`],
    ground: [`${cs}, ${ch.name}, taxi to stand ${figures(n + 3)}.`, `${cs}, ${ch.name}, hold position, give way to the company aircraft.`],
    approach: [`${cs}, ${ch.name}, descend and maintain ${altFt(n * 1000)} feet.`, `${cs}, ${ch.name}, turn left heading two seven zero.`],
    departure: [`${cs}, ${ch.name}, radar contact, climb and maintain flight level one ${DIG[n]} zero.`],
    centre: [`${cs}, ${ch.name}, proceed direct, climb flight level two ${DIG[n]} zero.`],
    delivery: [`${cs}, ${ch.name}, cleared as filed, squawk four ${DIG[n]} two one.`],
    ctaf: [`${ch.name.split(' ')[0]} traffic, ${cs}, joining downwind runway zero nine.`, `${ch.name.split(' ')[0]} traffic, ${cs}, clear of the runway.`],
  };
  const pool = lines[ch.id];
  return pool ? pool[Math.floor(rand() * pool.length)] : '';
}
