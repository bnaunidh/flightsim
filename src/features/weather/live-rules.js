/**
 * Live weather events — the rules, pure (no three.js, no DOM): what happens
 * to the sky DURING a flight, on top of the random sky's phases (world/wx.js).
 * tests/features/weather-live.mjs flies made-up hours through it.
 *
 * The owner accepted "live weather events": fronts move through, showers
 * pass, fog forms at dawn over the water and lifts, the wind shifts and the
 * gusts build, storm cells drift by with the wind. Smooth transitions only,
 * never a snap — every event is an envelope that rises and falls over
 * minutes (smoothstep), and every change it makes is blended towards, with
 * the visibility in log space, so no frame differs from the last by more
 * than a hair (the browser check holds each step under a threshold).
 *
 *   front      a band of cloud and rain sweeps through; as it passes the
 *              wind veers 35-70° and freshens, gusts build, and behind it
 *              the air clears
 *   shower     a shower passes over: rain, the cloud down, the visibility
 *              down to 4-6 km for a few minutes
 *   dawnFog    only round dawn: a low fog forms over the water (a height
 *              fog a hundred metres deep, so the hills stand out of it) and
 *              lifts as the sun climbs
 *   windShift  the wind swings 20-45° and stays there
 *   gusts      the gusts build for several minutes, then ease
 *   cell       a storm cell drifts through nearby: towering cloud, a
 *              cumulonimbus the clouds draw (clouds.js), rain under it,
 *              never a thunderstorm overhead (that is the storm phase's)
 *
 * The setting (Settings → Flying → Live weather): 'on' (the default),
 * 'slow' (the same events half as often, their changes half as fast, the
 * sky's own phases at half speed) or 'off' (the random sky exactly as it
 * was). Only the Random sky has them: a fixed sky ("Clear always") is fixed.
 */
import { makeRandom } from '../../core/noise.js';

export const LIVE_SETTINGS = Object.freeze(['on', 'slow', 'off']);

/** Per setting: the mean gap between events (s), how much longer each lasts, the sky's own phase clock. */
export const LIVE_PACE = Object.freeze({
  on: { gap: [300, 600], stretch: 1, phaseRate: 1 },
  slow: { gap: [600, 1200], stretch: 1.8, phaseRate: 0.5 },
  off: { gap: [Infinity, Infinity], stretch: 1, phaseRate: 1 },
});

/** What each event is: how long it lasts (s) and how long it takes to rise and to fall. */
export const KINDS = Object.freeze({
  front: { dur: [480, 780], rise: 0.35, fall: 0.35, word: 'a front' },
  shower: { dur: [200, 380], rise: 0.4, fall: 0.4, word: 'a shower' },
  dawnFog: { dur: [1100, 1900], rise: 0.3, fall: 0.3, word: 'fog over the water' },
  windShift: { dur: [150, 300], rise: 0.5, fall: 0.5, word: 'a wind shift' },
  gusts: { dur: [300, 600], rise: 0.35, fall: 0.4, word: 'gusts building' },
  cell: { dur: [500, 900], rise: 0.35, fall: 0.35, word: 'a storm cell' },
});
export const KIND_IDS = Object.freeze(Object.keys(KINDS));

const smooth = (e0, e1, x) => {
  if (e1 <= e0) return x >= e1 ? 1 : 0;
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** An event's strength at time t (0..1): a smooth rise over `rise` of it, a hold, a smooth fall. */
export function envelope(ev, t = ev.t) {
  const r = ev.dur * ev.rise;
  const f = ev.dur * ev.fall;
  return smooth(0, r, t) * (1 - smooth(ev.dur - f, ev.dur, t));
}

/** How far through a progressive change (a wind shift, a front's veer) — smooth, and 1 from then on. */
export function progress(ev, t = ev.t, from = 0, to = 1) {
  return smooth(ev.dur * from, ev.dur * to, t);
}

/** Is it round dawn: from an hour before sunrise until the sun is ~8° up (by the hour and the sun's elevation). */
export function dawnish(hour, sunElevDeg = null) {
  const h = ((hour % 24) + 24) % 24;
  if (sunElevDeg != null && Number.isFinite(sunElevDeg)) return sunElevDeg > -9 && sunElevDeg < 8 && h < 12;
  return h >= 4.5 && h <= 8;
}

/**
 * How likely each kind is to be the next, for a place and a moment:
 * { climate, season, hour, sunElevDeg, phase (wx.js phase id) }.
 */
export function eventWeights({ climate = 'temperate', season = 'summer', hour = 12, sunElevDeg = null, phase = 'fair' } = {}) {
  const w = { front: 2, shower: 3, dawnFog: 0, windShift: 2.5, gusts: 2.5, cell: 1.2 };
  if (dawnish(hour, sunElevDeg)) w.dawnFog = 5;
  const pm = hour >= 12 && hour <= 19;
  if (pm) w.cell *= 1.8; // afternoon convection
  if (climate === 'tropical') { w.shower *= 2; w.cell *= 1.8; w.front *= 0.3; w.dawnFog *= 0.4; }
  if (climate === 'arid') { w.shower *= 0.25; w.cell *= 0.5; w.dawnFog = 0; w.front *= 0.6; w.gusts *= 1.5; }
  if (climate === 'cold') { w.cell *= 0.15; w.front *= 1.5; w.dawnFog *= 0.7; }
  if (season === 'winter') { w.front *= 1.6; w.cell *= 0.3; w.dawnFog *= 1.5; }
  if (season === 'autumn') { w.front *= 1.4; w.dawnFog *= 1.6; }
  if (season === 'spring') { w.shower *= 1.5; w.gusts *= 1.3; }
  if (season === 'summer') { w.cell *= 1.6; w.front *= 0.7; }
  // Not on top of a storm or a downpour that is already there; no showers in fog.
  if (phase === 'storm' || phase === 'heavyRain') { w.shower = 0; w.cell = 0; w.front = 0; }
  if (phase === 'fog' || phase === 'mist') { w.shower *= 0.3; w.cell = 0; }
  if (phase === 'rain' || phase === 'snow') w.shower *= 0.3;
  return w;
}

function pickWeighted(w, u) {
  let total = 0;
  for (const k in w) total += Math.max(0, w[k]);
  if (total <= 0) return null;
  let x = u * total;
  for (const k in w) {
    const v = Math.max(0, w[k]);
    if (x < v) return k;
    x -= v;
  }
  return null;
}

/** Make one event of `kind` with its own numbers. */
export function makeEvent(kind, rng = Math.random, { stretch = 1, dur = null, cold = false } = {}) {
  const K = KINDS[kind];
  if (!K) return null;
  const d = dur != null ? dur : (K.dur[0] + rng() * (K.dur[1] - K.dur[0])) * stretch;
  const sign = rng() < 0.75 ? 1 : -1; // fronts and shifts veer (clockwise) more often than they back
  const ev = { kind, t: 0, dur: d, rise: K.rise, fall: K.fall, done: false, said: {} };
  if (kind === 'front') Object.assign(ev, { veer: 35 + rng() * 35, fresh: 0.25 + rng() * 0.3, rain: cold ? 0 : 0.5 + rng() * 0.25, snow: cold ? 0.45 : 0, visM: 3000 + rng() * 2500 });
  if (kind === 'shower') Object.assign(ev, { rain: cold ? 0 : 0.45 + rng() * 0.25, snow: cold ? 0.4 : 0, visM: 4000 + rng() * 2500 });
  if (kind === 'dawnFog') Object.assign(ev, { visM: 700 + rng() * 900, mistH: 70 + rng() * 50 });
  if (kind === 'windShift') Object.assign(ev, { veer: sign * (20 + rng() * 25), fresh: (rng() - 0.4) * 0.3 });
  if (kind === 'gusts') Object.assign(ev, { gustKts: 8 + rng() * 9 });
  if (kind === 'cell') Object.assign(ev, { cb: 0.65 + rng() * 0.25, rain: cold ? 0 : 0.25 + rng() * 0.2 });
  return ev;
}

/**
 * One flight's live weather. `update(dt, ctx)` with dt in sim seconds and
 * ctx { climate, season, hour, sunElevDeg, phase }; returns news or null:
 * { kind: 'start' | 'peak' | 'end', ev }. `apply(cond, wind)` lays the
 * events over the sky the phases have blended this frame (in place).
 */
export class LiveWx {
  constructor(seed = 1, { setting = 'on', cold = false } = {}) {
    this.rng = makeRandom((seed >>> 0) ^ 0x51ed270b);
    this.setting = LIVE_SETTINGS.includes(setting) ? setting : 'on';
    this.cold = !!cold;
    this.events = [];
    /** The wind's lasting swing from every shift and front so far, degrees. */
    this.dirOffset = 0;
    this.t = 0;
    this.next = this._gap() * (0.35 + this.rng() * 0.4);
    this.history = [];
  }

  get pace() {
    return LIVE_PACE[this.setting] || LIVE_PACE.on;
  }

  setSetting(s) {
    if (!LIVE_SETTINGS.includes(s) || s === this.setting) return;
    this.setting = s;
    this.next = Math.min(this.next, this._gap());
  }

  _gap() {
    const g = this.pace.gap;
    return g[0] + this.rng() * (g[1] - g[0]);
  }

  /** Start one now (the test hooks, the Dev panel): { dur } to make it quicker. */
  force(kind, opts = {}) {
    const ev = makeEvent(kind, this.rng, { stretch: this.pace.stretch, dur: opts.dur ?? null, cold: this.cold });
    if (!ev) return null;
    this.events.push(ev);
    this.history.push(kind);
    return ev;
  }

  active(kind) {
    return this.events.find((e) => e.kind === kind && !e.done) || null;
  }

  update(dt, ctx = {}) {
    this.t += dt;
    let news = null;
    for (const ev of this.events) {
      const was = ev.t;
      ev.t = Math.min(ev.dur, ev.t + dt);
      if (!ev.said.start) { ev.said.start = true; news = news || { kind: 'start', ev }; }
      const mid = ev.dur * 0.5;
      if (was < mid && ev.t >= mid && !ev.said.peak) { ev.said.peak = true; news = news || { kind: 'peak', ev }; }
      if (ev.t >= ev.dur && !ev.done) {
        ev.done = true;
        // What lasts: the wind's new direction.
        if (ev.kind === 'windShift' || ev.kind === 'front') this.dirOffset = (this.dirOffset + ev.veer) % 360;
        news = news || { kind: 'end', ev };
      }
    }
    // Only when one has ended: no new array every frame.
    if (this.events.some((e) => e.done)) this.events = this.events.filter((e) => !e.done);
    if (this.setting === 'off') return news;
    this.next -= dt;
    if (this.next <= 0 && this.events.length < 2) {
      this.next = this._gap();
      const w = eventWeights(ctx);
      for (const e of this.events) w[e.kind] = 0; // never two of a kind at once
      if (this.events.some((e) => e.kind === 'front')) { w.shower = 0; w.cell = 0; }
      const kind = pickWeighted(w, this.rng());
      if (kind) {
        const ev = makeEvent(kind, this.rng, { stretch: this.pace.stretch, cold: this.cold || ctx.climate === 'cold' });
        this.events.push(ev);
        this.history.push(kind);
      }
    }
    return news;
  }

  /**
   * Lay the events over this frame's sky (`c`, a wx.js cond, and `wind`,
   * { dirDeg, kts, gustKts }), in place. Every change blends towards a
   * target by the event's strength, so nothing ever jumps.
   */
  apply(c, wind, { gustMax = 45, windMax = 34, sunElevDeg = null, scale = 1 } = {}) {
    // `scale` 0..1: the whole layer faded (the setting switched off, a disaster's sky taking over) — never dropped at once.
    let dir = this.dirOffset * scale;
    let fresh = 0;
    let gustAdd = 0;
    for (const ev of this.events) {
      let e = envelope(ev) * scale;
      if (ev.kind === 'front') {
        // The band peaks as the front passes (the middle); the veer happens across the passage.
        dir += ev.veer * progress(ev, ev.t, 0.4, 0.65) * scale;
        fresh += ev.fresh * e;
        gustAdd += 9 * e;
        towards(c, 'cloud', 0.95, e); towards(c, 'stratus', 0.9, e); towards(c, 'deck', 0.94, e);
        towards(c, 'scud', 0.6, e); towards(c, 'base', 620, e); towards(c, 'cu', 0.3, e);
        towards(c, 'rain', Math.max(c.rain, ev.rain), e); towards(c, 'snow', Math.max(c.snow, ev.snow), e);
        visTowards(c, ev.visM, e);
        towards(c, 'turb', Math.max(c.turb, 0.5), e); towards(c, 'gust', Math.max(c.gust, 0.45), e);
      } else if (ev.kind === 'shower') {
        towards(c, 'cloud', Math.max(c.cloud, 0.8), e); towards(c, 'cu', Math.max(c.cu, 0.75), e); towards(c, 'tcu', Math.max(c.tcu, 0.5), e);
        towards(c, 'scud', Math.max(c.scud, 0.35), e); towards(c, 'base', Math.min(c.base, 800), e);
        towards(c, 'rain', Math.max(c.rain, ev.rain), e); towards(c, 'snow', Math.max(c.snow, ev.snow), e);
        visTowards(c, ev.visM, e);
        towards(c, 'gust', Math.max(c.gust, 0.35), e);
        gustAdd += 4 * e;
      } else if (ev.kind === 'dawnFog') {
        // It lifts as the sun climbs (when the clock runs), and with the event's own fall either way.
        if (Number.isFinite(sunElevDeg)) e *= 1 - smooth(6, 16, sunElevDeg);
        visTowards(c, ev.visM, e);
        towards(c, 'mist', 0.95, e); towards(c, 'mistH', ev.mistH, e);
        towards(c, 'turb', Math.min(c.turb, 0.06), e); towards(c, 'gust', Math.min(c.gust, 0.05), e);
        fresh -= 0.45 * e; // fog lies in still air
      } else if (ev.kind === 'windShift') {
        dir += ev.veer * progress(ev, ev.t, 0.15, 0.85) * scale;
        fresh += ev.fresh * e;
      } else if (ev.kind === 'gusts') {
        gustAdd += ev.gustKts * e;
        fresh += 0.15 * e;
        towards(c, 'gust', Math.max(c.gust, 0.6), e); towards(c, 'turb', Math.max(c.turb, 0.4), e);
      } else if (ev.kind === 'cell') {
        towards(c, 'cb', Math.max(c.cb, ev.cb), e); towards(c, 'tcu', Math.max(c.tcu, 0.6), e);
        towards(c, 'cloud', Math.max(c.cloud, 0.6), e); towards(c, 'rain', Math.max(c.rain, ev.rain), e);
        visTowards(c, 9000, e * 0.7);
        towards(c, 'turb', Math.max(c.turb, 0.45), e); towards(c, 'gust', Math.max(c.gust, 0.4), e);
        gustAdd += 6 * e;
      }
    }
    if (wind) {
      wind.kts = Math.max(0, Math.min(windMax, wind.kts * (1 + fresh)));
      wind.gustKts = Math.min(gustMax, Math.max(wind.kts, wind.gustKts * (1 + fresh) + gustAdd));
      wind.dirDeg = (((wind.dirDeg + dir) % 360) + 360) % 360;
    }
    return c;
  }
}

/** c[key] blended towards `to` by k. */
function towards(c, key, to, k) {
  const v = c[key] ?? 0;
  c[key] = v + (to - v) * k;
}

/** The visibility blended towards `to` in log space by k — only ever down (an event never clears murk away). */
function visTowards(c, to, k) {
  if (!(to < c.visM)) return;
  c.visM = Math.exp(Math.log(c.visM) + (Math.log(to) - Math.log(c.visM)) * k);
}

/* ------------------------------------------------------------- the words */

/** The radio's line for an event's news, from the words it is given ({ wind, vis, field }). Null when there is nothing to say. */
export function liveLine(news, { wind = '', vis = '', field = 'Kestrel', fromWord = '' } = {}) {
  if (!news || !news.ev) return null;
  const k = news.ev.kind;
  const all = `All aircraft, ${field} Tower.`;
  if (news.kind === 'start') {
    if (k === 'front') return `${all} A front is approaching${fromWord ? ` from the ${fromWord}` : ''}. Expect the wind to veer and freshen, ${news.ev.snow ? 'snow' : 'rain'} and lowering cloud as it passes.`;
    if (k === 'shower') return `${all} ${news.ev.snow ? 'Snow shower' : 'Shower'} approaching${fromWord ? ` from the ${fromWord}` : ''}, visibility reducing in ${news.ev.snow ? 'snow' : 'rain'}.`;
    if (k === 'dawnFog') return `${all} Fog forming over the water, visibility reducing. If you are landing, now is a good time.`;
    if (k === 'cell') return `${all} Storm cell developing${fromWord ? ` to the ${fromWord}` : ''}, moving with the wind. Avoid it by at least ten miles.`;
    if (k === 'gusts') return `${all} Gusts building, ${wind}.`;
    return null;
  }
  if (news.kind === 'peak') {
    if (k === 'front') return `${all} Front passing the field, ${wind}${vis ? `, ${vis}` : ''}.`;
    if (k === 'shower') return vis ? `${all} ${vis[0].toUpperCase() + vis.slice(1)}, ${wind}.` : null;
    if (k === 'dawnFog') return vis ? `${all} ${vis[0].toUpperCase() + vis.slice(1)}.` : null;
    if (k === 'gusts') return `${all} ${wind[0].toUpperCase() + wind.slice(1)}.`;
    return null;
  }
  // The end.
  if (k === 'windShift' || k === 'front') return `${all} ${wind[0].toUpperCase() + wind.slice(1)}${k === 'front' ? ', the front has passed and it is clearing behind it' : ''}.`;
  if (k === 'shower') return `${all} The shower has passed${vis ? `, ${vis}` : ', visibility improving'}.`;
  if (k === 'dawnFog') return `${all} The fog is lifting${vis ? `, ${vis}` : ', visibility good'}.`;
  if (k === 'cell') return `${all} The storm cell has moved away.`;
  if (k === 'gusts') return `${all} Gusts easing, ${wind}.`;
  return null;
}

/** "west", "north-west" … for a compass direction the weather comes from. */
export function compassWord(deg) {
  const W8 = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
  return W8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}
