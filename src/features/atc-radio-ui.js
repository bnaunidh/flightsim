/**
 * RADIO CHANNELS AND THE ATIS on the ATC card (the owner, 2026-12-01). The
 * rules are game/atc-radio.js (pure, tests/features/atc-radio.mjs); this is
 * the flight's side of them, loaded with the extra radio (features/atc-plus.js)
 * the first time you sit in a cockpit, so the first load carries none of it.
 *
 *   the frequency  the card's head shows the frequency you are on; tap it
 *                  for the channel picker (ATIS, Delivery, Ground, Tower,
 *                  Departure, Approach, Centre, the common traffic frequency
 *                  at a small field, 121.5) and AUTO-TUNE.
 *   auto-tune      on by default (Settings remembers it): the radio follows
 *                  every hand-off by itself, so the radio works as it always
 *                  did. Off: a hand-off ("contact Tower, one one eight decimal
 *                  three") brings up a TUNE button, one tap.
 *   routing        a call reaches the controller only on their frequency; the
 *                  wrong one is silence (and a word on what to try), or
 *                  somebody else's chatter. MAYDAY / PAN-PAN always get
 *                  through. A controller's line you were not tuned for is
 *                  not heard: it waits a while for you, then it is missed.
 *   the ATIS       a line on the card (tap it for the whole report) and
 *                  LISTEN, which plays it on the radio voice; tuned to the
 *                  ATIS frequency it plays round. On the ground or within
 *                  40 km. The first call to a field is asked "do you have
 *                  information Bravo?" unless you listened first.
 *
 * Touch: every control is a 44 px button on the card; no new keys.
 */
import { channelsFor, channelOn, reaches, hears, AtisBook, atisSignature, atisReport, atisRemarks, qnhOf, chatterLine, ATIS_RANGE_M, freqWords } from '../game/atc-radio.js';
import { VOICES } from '../audio/atc.js';
import { navField, runwayWords } from '../world/navfield.js';
import { runwayName } from '../world/airport.js';
import { saveSettings } from '../core/storage.js';
import { surfaceC } from './weather/seasons.js';
import { icon } from '../ui/icons.js';

/** The voice each channel is spoken in (audio/atc.js VOICES). */
const VOICE_FOR = { atis: 'atis', delivery: 'delivery', ground: 'ground', tower: 'tower', departure: 'departure', approach: 'approach', centre: 'centre', ctaf: 'traffic', guard: 'tower' };
/** Seconds between someone else's calls on a channel you tuned by mistake, and between ATIS rounds. */
const CHATTER_S = [22, 40];
const ATIS_GAP_S = 6;

const R = {
  sim: null, api: null, chs: [], chKey: '', tuned: null, unit: null, book: new AtisBook((Date.now() & 0xffff) || 1),
  atis: null, atisKey: '', heard: '', inRange: false, tune: null, handT: -1, chatterT: 30, atisT: 0, noReplyT: 0,
  open: false, wide: false, ui: null, t: 0, rand: Math.random, field: 'Kestrel',
};

/** Auto-tune: on unless the player turned it off (sim.settings.atcAutoTune). */
export const autoTune = (sim) => !(sim && sim.settings && sim.settings.atcAutoTune === false);

function setAuto(sim, on) {
  if (!sim.settings) sim.settings = {};
  sim.settings.atcAutoTune = !!on;
  try {
    saveSettings(sim.settings);
  } catch (e) {
    void e;
  }
  if (on && R.unit) tuneUnit(R.unit);
}

/** The ATIS voice: a steady recorded-sounding reader, named for the field. */
function atisVoice(field) {
  if (!VOICES.atis) VOICES.atis = { f0: 112, spread: 4, radio: 1.12, rate: 1.04, label: 'ATIS', tts: { pitch: 0.9, rate: 1.05 } };
  VOICES.atis.label = `${field} Information`;
}

export function attach(sim, api) {
  R.sim = sim;
  R.api = api;
}

/** A new flight: the radio back on the controller's frequency, nothing waiting. */
export function reset() {
  R.tuned = null;
  R.unit = null;
  R.tune = null;
  R.heard = '';
  R.atisT = 0;
  R.chatterT = 30;
  R.noReplyT = 0;
  R.open = false;
  R.wide = false;
  R.handT = -1;
}

const chOf = (id) => R.chs.find((c) => c.id === id) || null;
function tuneUnit(unit) {
  const c = chOf(unit);
  if (c) R.tuned = c.freq;
}

/** Tune a frequency (the picker, the TUNE button, a check). */
export function tune(sim, freq) {
  const c = channelOn(R.chs, freq);
  if (!c) return false;
  R.tuned = c.freq;
  if (R.tune && R.tune.freq === c.freq) R.tune = null;
  R.atisT = 0;
  R.chatterT = 6 + R.rand() * 8;
  if (R.api) R.api.notify(sim, `Radio: ${c.name} ${c.freq}`, 'info', 1.8);
  sync(sim, true);
  return true;
}

/* ------------------------------------------------------------------ *
 * The ATIS from the weather
 * ------------------------------------------------------------------ */

function weatherNow(sim, s) {
  const w = sim.weather;
  if (!w) return null;
  let c = null;
  try {
    c = w.cond;
  } catch (e) {
    c = null;
  }
  const elevFt = (s.field.elev || 0) * 3.28084;
  let visM = 10000;
  try {
    visM = w.visibilityM ? w.visibilityM(s.field.elev || 0) : (c && c.visM) || 10000;
  } catch (e) {
    visM = 10000;
  }
  let why = '';
  try {
    why = w.describe ? (w.describe().vis || '').replace(/^visibility [^ ]+ ?[a-z]* ?/, '').trim() : '';
  } catch (e) {
    why = '';
  }
  const base = c ? (c.cloudBase || c.base || 1000) * 3.28084 - elevFt : 3000;
  return {
    windDir: w.windDirDeg || 0, windKts: w.windSpeedKts || 0, gustKts: w.gustKts ?? w.windSpeedKts ?? 0, visM, why: /^in /.test(why) ? why : '',
    cloud: c ? Math.max(c.cloud || 0, (c.deck || 0) * 0.8) : 0, baseFt: Math.max(200, base), rain: c ? c.rain || 0 : 0, storm: c ? c.storm || (c.cb > 0.6 ? 1 : 0) : 0,
  };
}

/** The runways in use: both of a parallel pair. */
function runwaysNow(sim) {
  const nf = navField();
  if (nf) {
    const dir = nf.dir > 0 ? 1 : -1;
    const n = dir > 0 ? '09' : '27';
    if (nf.sfx && Number.isFinite(nf.pz)) {
      const a = runwayWords(dir, nf, nf.cz);
      const b = runwayWords(dir, nf, nf.pz);
      const code = (w) => n + (/left$/.test(w) ? 'L' : /right$/.test(w) ? 'R' : '');
      return { spoken: [a, b], code: `${code(a)}/${code(b)}`, small: false, big: true };
    }
    return { spoken: [runwayWords(dir, nf, nf.cz)], code: n, small: (nf.length || 2000) < 1500, big: (nf.length || 0) >= 2500 };
  }
  let lanes = [];
  try {
    lanes = sim.atc && typeof sim.atc.lanes === 'function' ? sim.atc.lanes() : [];
  } catch (e) {
    lanes = [];
  }
  if (lanes.length > 1) {
    return { spoken: lanes.map((l) => runwayName(1, true, l.cz)), code: lanes.map((l) => runwayName(1, false, l.cz)).join('/'), small: false, big: true };
  }
  const len = lanes[0] ? lanes[0].length : 2000;
  return { spoken: [runwayName(1, true)], code: runwayName(1, false), small: len < 1500, big: len >= 2500 };
}

/** The ATIS now, for the field the controller speaks for: { letter, report, ... } (also every check's view of it). */
function atisNow(sim, s) {
  const wx = weatherNow(sim, s);
  if (!wx) return null;
  const rw = runwaysNow(sim);
  const dis = sim.atcDisaster && sim.atcDisaster.name ? sim.atcDisaster.name : null;
  const sig = atisSignature({ ...wx, runway: rw.code, disaster: dis });
  const id = (navField() && navField().id) || s.field.name;
  const { letter } = R.book.letter(id, sig, R.t);
  let tempC = null;
  try {
    tempC = surfaceC(sim);
  } catch (e) {
    tempC = null;
  }
  const ils = wx.visM < 5000 || (wx.cloud >= 0.55 && wx.baseFt < 1500) || rw.big;
  const report = atisReport({
    field: s.field.name, letter, hour: sim.weather ? sim.weather.hour : 12, runways: rw.spoken, rwyCode: rw.code, approach: ils ? 'ILS' : 'visual',
    ...wx, tempC: Number.isFinite(tempC) ? tempC : null, qnh: qnhOf(s.field.name, wx),
    remarks: atisRemarks({ field: s.field.name, letter, rain: wx.rain, storm: wx.storm, disaster: dis }),
  });
  return { letter, report, sig, small: rw.small };
}

/** What the controller's snapshot carries: the letter now, and the one you listened to. */
export function atisSnap() {
  return R.atis && R.inRange ? { letter: R.atis.letter, have: R.heard } : null;
}

/** Play the ATIS on the radio (the ATIS voice; the game's sound setting decides whether it is heard or subtitled). */
export function listen(sim) {
  if (!R.atis || !R.inRange) {
    if (R.api) R.api.notify(sim, 'No ATIS in range: within 40 km of a field, or on the ground', 'info', 3);
    return false;
  }
  atisVoice(R.field);
  sim.speak(R.atis.report.spoken, 'atis', 0);
  R.heard = R.atis.letter;
  R.atisT = R.atis.report.spoken.length * 0.075 + ATIS_GAP_S;
  sync(sim, true);
  return true;
}

/* ------------------------------------------------------------------ *
 * The frame (atc-plus.js update, four times a second)
 * ------------------------------------------------------------------ */

/**
 * `s` the snapshot, `ctl` the controller, `live` whether it speaks unasked.
 * Returns events for atc-plus to say (a hand-off the frequency change did
 * not come with, when you tune by hand).
 */
export function tick(sim, s, ctl, dt, live) {
  R.t += dt;
  R.field = s.field.name;
  const zoneWord = s.zone ? String(s.zone.name || '').split(' ')[0].replace(/^(.)(.*)$/, (m, a, b) => a + b.toLowerCase()) : null;
  const atis = atisNow(sim, s);
  R.atis = atis;
  const key = `${s.field.name}|${s.zone ? s.zone.freq : ''}|${zoneWord}|${atis ? atis.small : ''}`;
  if (key !== R.chKey) {
    R.chKey = key;
    R.chs = channelsFor(s.field.name, { zoneFreq: s.zone && s.zone.freq, zoneWord, small: !!(atis && atis.small) });
    if (R.tuned && !channelOn(R.chs, R.tuned)) R.tuned = null;
  }
  R.inRange = s.onGround || Math.hypot(s.x - s.field.x, s.z - s.field.z) < ATIS_RANGE_M;
  const ev = [];
  const unit = ctl.st.unit || ctl.unitFor(s);
  const auto = autoTune(sim);
  if (!R.tuned) tuneUnit(unit);
  if (unit !== R.unit) {
    const was = R.unit;
    R.unit = unit;
    const to = chOf(unit);
    if (was && to) {
      // A change of controller with no hand-off said (the controller moves you on the ground, or out of a zone): say one, by hand.
      const li = ctl.instr[ctl.instr.length - 1];
      const said = li && li.kind === 'contact' && ctl.st.t - li.t < 3;
      if (auto) tuneUnit(unit);
      else if (live && !said && R.tuned === (chOf(was) || {}).freq) ev.push(ctl.handoffLine(s, was, unit));
      R.handT = R.t;
    }
  }
  const exp = chOf(unit);
  R.tune = exp && R.tuned !== exp.freq ? exp : null;
  // Tuned to the ATIS: it plays round. Tuned to someone else's frequency: their traffic, now and then.
  const on = channelOn(R.chs, R.tuned);
  if (on && on.id === 'atis' && live) {
    R.atisT -= dt;
    // Out of its range the frequency is quiet (no "out of range" note every frame).
    if (R.atisT <= 0) {
      if (R.inRange) listen(sim);
      else R.atisT = 10;
    }
  } else if (on && live && exp && on.id !== exp.id && on.id !== 'guard' && on.id !== 'atis') {
    R.chatterT -= dt;
    if (R.chatterT <= 0) {
      R.chatterT = CHATTER_S[0] + R.rand() * (CHATTER_S[1] - CHATTER_S[0]);
      const t = s.traffic && s.traffic.length ? s.traffic[Math.floor(R.rand() * s.traffic.length)] : null;
      const line = chatterLine(on, (t && t.cs) || ['Kanal 47', 'Meridian 220', 'Island 9'][Math.floor(R.rand() * 3)], R.rand);
      if (line) sim.speak(line, VOICE_FOR[on.id] || 'tower', 0);
    }
  }
  if (R.noReplyT > 0) {
    R.noReplyT -= dt;
    if (R.noReplyT <= 0 && R.api) {
      const c = channelOn(R.chs, R.tuned);
      R.api.notify(sim, `No reply on ${c ? `${c.short} ` : ''}${R.tuned}. Check the frequency: on the ground call Ground, on the runway Tower, in the air Approach or Tower${R.tune && !autoTune(sim) ? '' : ' (or turn AUTO-TUNE on)'}`, 'warn', 5);
    }
  }
  return ev;
}

/** Does a call of `kind` reach the controller? False: the "You:" note goes out and nobody answers. */
export function callReaches(sim, kind, ctl, s) {
  if (!R.chs.length || !R.tuned) return true;
  const unit = ctl.st.unit || ctl.unitFor(s);
  // The four basic requests are the ground's and the tower's; the tower is the one for take-off and landing.
  if (reaches(R.chs, R.tuned, unit, kind)) return true;
  if ((kind === 'takeoff' || kind === 'landing') && channelOn(R.chs, R.tuned) && channelOn(R.chs, R.tuned).id === 'tower' && s.onGround) return true;
  if ((kind === 'pushback' || kind === 'taxi') && channelOn(R.chs, R.tuned) && channelOn(R.chs, R.tuned).id === 'ground' && s.onGround) return true;
  return false;
}

/** The call went out and nobody answered: say so after a while (not at once: that is what silence is). */
export function noReply() {
  R.noReplyT = 4;
}

/** Is a line in `voice` heard on the frequency you are on? */
export function hearsLine(sim, voice, ctl, s) {
  if (!R.chs.length || !R.tuned) return true;
  const unit = ctl.st.unit || (s ? ctl.unitFor(s) : 'tower');
  return hears(R.chs, R.tuned, unit, voice);
}

/** ", with information Bravo" for the first call when you listened to the ATIS before it. */
export function youSuffix(ctl) {
  return R.atis && R.heard === R.atis.letter && !ctl.st.atisAsked ? `, with information ${R.atis.letter}` : '';
}

/** On another frequency than the controller working you (the director's calls may be put back). */
export const mistuned = () => !!(R.chs.length && R.tuned && R.unit && chOf(R.unit) && chOf(R.unit).freq !== R.tuned);

/** For the checks and the console. */
export function radioState() {
  return {
    tuned: R.tuned, unit: R.unit, auto: R.sim ? autoTune(R.sim) : true, channels: R.chs.map((c) => `${c.id} ${c.freq}`),
    tune: R.tune ? { id: R.tune.id, freq: R.tune.freq } : null, atis: R.atis ? { letter: R.atis.letter, lines: R.atis.report.lines, spoken: R.atis.report.spoken } : null,
    heard: R.heard, inRange: R.inRange, open: R.open, noReply: R.noReplyT > 0,
  };
}

/** The ATIS book, for the checks. */
export const atisBook = () => R.book;

/* ------------------------------------------------------------------ *
 * The card
 * ------------------------------------------------------------------ */

const CSS = `
.ap-now .ap-unit.ar-head { cursor: pointer; min-height: 30px; align-items: center; margin: -4px -6px 0; padding: 4px 6px; border-radius: 7px; }
.ap-now .ap-unit.ar-head:hover { background: rgba(255,255,255,.06); }
.ar-caret { margin-left: 4px; font-size: 9px; opacity: .75; }
.ar-chs { display: none; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; margin-top: 5px; }
.ar-chs.is-open { display: grid; }
.ar-chs .ps-btn, .ar-bar .ps-btn { min-height: 44px; padding: 3px 4px; font-size: 10.5px; }
.ar-chs .ps-btn.is-on { border-color: rgba(124,199,255,.85); background: rgba(40,90,140,.45); }
.ar-chs .ps-btn.is-want { border-color: rgba(126,232,178,.7); }
.ar-chs .ar-auto { grid-column: 1 / -1; }
.ar-bar { display: flex; gap: 4px; margin-top: 5px; }
.ar-bar .ps-btn { flex: 1 1 auto; }
.ar-bar .ar-tune { border-color: rgba(126,232,178,.8); background: rgba(70,170,120,.22); }
.ar-bar[hidden], .ar-bar [hidden] { display: none; }
.ar-atis { display: flex; gap: 4px; align-items: stretch; margin-top: 5px; }
.ar-atis[hidden] { display: none; }
.ar-atis-txt { flex: 1 1 auto; min-width: 0; min-height: 40px; text-align: left; font: inherit; color: inherit; font-size: 10px; letter-spacing: .03em; line-height: 1.3;
  background: rgba(255,255,255,.04); border: 1px solid rgba(140,180,230,.18); border-radius: 8px; padding: 4px 6px; cursor: pointer; font-variant-numeric: tabular-nums; }
.ar-atis-txt b { color: #bfe6ff; font-weight: 600; }
.ar-atis-txt .ar-more { display: none; color: var(--text-dim, #9fb2cc); }
.ar-atis.is-wide .ar-more { display: block; }
.ar-atis .ps-btn { flex: 0 0 auto; min-height: 44px; min-width: 64px; font-size: 10.5px; }
.ps-radio.is-mini .ar-chs, .ps-radio.is-mini .ar-atis, .ps-radio.is-mini .ar-bar { display: none; }
`;

/** Under the card's head (atc-plus.js buildUi): the picker, the TUNE button and the ATIS line. */
export function build(sim, now) {
  if (R.ui || typeof document === 'undefined' || !now) return R.ui;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const head = now.querySelector('.ap-unit');
  head.classList.add('ar-head');
  head.setAttribute('role', 'button');
  head.setAttribute('aria-label', 'Change the radio frequency');
  const fq = head.querySelector('.ap-fq');
  const caret = document.createElement('span');
  caret.className = 'ar-caret';
  caret.textContent = '▼';
  fq.after(caret);
  const chs = document.createElement('div');
  chs.className = 'ar-chs';
  const bar = document.createElement('div');
  bar.className = 'ar-bar';
  bar.innerHTML = '<button class="ps-btn ar-tune" type="button" data-tune hidden></button>';
  const atis = document.createElement('div');
  atis.className = 'ar-atis';
  atis.innerHTML = `<button class="ar-atis-txt" type="button" data-atis-more aria-label="Show the whole ATIS"></button><button class="ps-btn" type="button" data-listen aria-label="Listen to the ATIS">${icon('radio', 13)} LISTEN</button>`;
  head.after(chs);
  chs.after(bar);
  bar.after(atis);
  const onClick = (e) => {
    const b = e.target.closest('button, .ar-head');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    if (b.blur) b.blur();
    if (b === head) {
      R.open = !R.open;
      sync(sim, true);
    } else if (b.dataset.ch) {
      tune(sim, b.dataset.ch);
    } else if (b.hasAttribute('data-auto')) {
      setAuto(sim, !autoTune(sim));
      sync(sim, true);
    } else if (b.hasAttribute('data-tune')) {
      if (R.tune) tune(sim, R.tune.freq);
    } else if (b.hasAttribute('data-listen')) {
      listen(sim);
    } else if (b.hasAttribute('data-atis-more')) {
      R.wide = !R.wide;
      sync(sim, true);
    }
  };
  for (const el of [head, chs, bar, atis]) el.addEventListener('click', onClick);
  R.ui = { head, chs, bar, atis, tuneBtn: bar.querySelector('[data-tune]'), txt: atis.querySelector('.ar-atis-txt'), listen: atis.querySelector('[data-listen]'), key: '' };
  return R.ui;
}

/** The tuned channel's name and frequency for the card's head, or null (then the controller's own). */
export function headLine() {
  const c = channelOn(R.chs, R.tuned);
  return c ? { name: c.name, freq: c.freq } : null;
}

/** Bring the picker, the TUNE button and the ATIS line up to date. */
export function sync(sim, force = false) {
  const ui = R.ui;
  if (!ui) return;
  const auto = autoTune(sim);
  const L = R.atis;
  const key = `${R.chKey}|${R.tuned}|${R.unit}|${auto}|${R.open}|${R.wide}|${R.tune ? R.tune.freq : ''}|${L ? L.letter + L.report.short + L.report.lines.join() : ''}|${R.inRange}|${R.heard}`;
  if (!force && key === ui.key) return;
  ui.key = key;
  ui.chs.classList.toggle('is-open', R.open);
  if (R.open) {
    const want = R.unit;
    ui.chs.innerHTML = R.chs.map((c) => `<button class="ps-btn${c.freq === R.tuned ? ' is-on' : ''}${c.id === want ? ' is-want' : ''}" type="button" data-ch="${c.freq}" aria-label="Tune ${c.name} ${freqWords(c.freq)}">${c.short}<small>${c.freq}</small></button>`).join('')
      + `<button class="ps-btn ar-auto${auto ? ' is-on' : ''}" type="button" data-auto aria-pressed="${auto}">AUTO-TUNE ${auto ? 'ON' : 'OFF'}<small>${auto ? 'follows every hand-off' : 'tune by hand'}</small></button>`;
  }
  const t = R.tune;
  ui.tuneBtn.hidden = !t;
  ui.bar.hidden = !t;
  if (t) ui.tuneBtn.innerHTML = `TUNE ${t.name.toUpperCase()}<small>${t.freq}</small>`;
  ui.atis.hidden = !L;
  if (L) {
    const r = L.report;
    ui.atis.classList.toggle('is-wide', R.wide);
    ui.txt.innerHTML = R.inRange
      ? `<b>ATIS ${r.short}</b>${R.heard === L.letter ? ' ✓' : ''}<span class="ar-more">${r.lines.slice(1).join('<br>')}</span>`
      : '<b>ATIS</b> out of range (40 km)';
    ui.listen.disabled = !R.inRange;
  }
}
