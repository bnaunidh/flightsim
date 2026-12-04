/**
 * ATC IN A DISASTER, and the dials for the disasters (the owner, 2026-11-27):
 *
 *   "make atc have 20 different responses to every thing u can do to atc"
 *     sim.atcVary: the phrase bank (game/atc-phrases.js) with each field's
 *     controller's manner — terse at the air bases, chatty at the strips.
 *     The director, the four requests and the RADIO card's controller all ask
 *     it for their words; without it they say what they always said.
 *
 *   "if something shitty happens like a disaster make it so atc makes every
 *    aircraft evacuate if in the air or stay on the ground"
 *     Any disaster — the tornado, the tsunami, the eruption and the ash, the
 *     wildfire, a typhoon or a storm cell (a gust front), the lightning storm,
 *     the microburst, a meteor shower, the Site's breach: the tower calls
 *     ALL STATIONS (airborne traffic leave the area, ground traffic hold
 *     position, departures suspended), then tells you what to do: a heading
 *     away from it if you are flying, hold position if you are not. While it
 *     lasts sim.atcDisaster = { id, name, x, z, r, zones } is up, and the AI
 *     traffic obeys it (features/traffic.js: no departures, taxiing aeroplanes
 *     stop, airborne ones turn away and divert; features/ambient.js: the
 *     flyers keep out of it; features/world-traffic.js: the fields in it are
 *     closed). When it is over: "operations resume".
 *
 *   "in disasters if you select smth it should maybe have a slider"
 *     Dials under the pause card's Disasters buttons (tornado EF0-5, storm /
 *     gust front strength, tsunami size, wildfire starting size, meteor
 *     count) and under Break something (how long the fuel lasts with a leak,
 *     how fast an engine fire spreads; Engine fire is a button there now).
 *     Remembered in settings.disasterDials; null = as the game always did.
 *
 *   "what happened to the tornado affecting everything"
 *     world/tornado-damage.js, loaded the first time a tornado is down.
 *
 * Loaded after the menu with the rest of the features: none of this is in the
 * first load.
 */
import { registerExtension } from '../game/extensions.js';
import { registerNaturalEvent } from '../game/disasters.js';
import { makeVary, personaFor } from '../game/atc-phrases.js';
import { MAP, AIRPORT } from '../world/terrain.js';
import { saveSettings } from '../core/storage.js';
import { navField } from '../world/navfield.js';
import { AIRPORTS } from '../world/worldmap/preview.js';
import { escapeState } from './scp-escape.js';
import { wildfireDebug } from './wildfire.js';
import { icon } from '../ui/icons.js';

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const NM = 1852;
/** Seconds of nothing dangerous before "operations resume". */
const CLEAR_S = 6;
/** Seconds between reminders, and how many a disaster gets. */
const REMIND_GAP = 40;
const REMIND_MAX = 2;

/* ------------------------------------------------------------------ */
/* The dials                                                           */
/* ------------------------------------------------------------------ */

/** What each dial reads, for the label beside it. `null` (never touched) is the game's own. */
export const DIALS = Object.freeze({
  tornado: { min: -1, max: 5, def: -1, label: 'Tornado strength', words: (v) => (v < 0 ? 'whatever comes' : `EF${v}`) },
  storm: { min: 1, max: 5, def: 3, label: 'Storm and gust front', words: (v) => ['gusty', 'strong', 'severe', 'violent', 'extreme'][v - 1] },
  tsunami: { min: 1, max: 5, def: 3, label: 'Tsunami size', words: (v) => ['small', 'moderate', 'large', 'huge', 'enormous'][v - 1] },
  wildfire: { min: 1, max: 5, def: 3, label: 'Wildfire starts', words: (v) => ['as a spark', 'small', 'medium', 'large', 'huge'][v - 1] },
  meteors: { min: 1, max: 5, def: 3, label: 'Meteors', words: (v) => ['a few', 'some', 'plenty', 'a storm of them', 'a barrage'][v - 1] },
  fuelLeak: { min: 2, max: 30, def: 4, label: 'Fuel leak: the fuel lasts', words: (v) => `${v} min` },
  fire: { min: 1, max: 5, def: 3, label: 'Engine fire spreads', words: (v) => ['slowly', 'steadily', 'as usual', 'fast', 'very fast'][v - 1] },
});
const NATURAL_DIALS = ['tornado', 'storm', 'tsunami', 'wildfire', 'meteors'];
const BREAK_DIALS = ['fuelLeak', 'fire'];

/** The multipliers the dials stand for (1 at the middle, which is what the game always did). */
export const SCALE = Object.freeze({ storm: [0.55, 0.78, 1, 1.25, 1.5], tsunami: [0.55, 0.78, 1, 1.25, 1.5], wildfire: [0.45, 0.7, 1, 1.5, 2.2], meteors: [0.4, 0.7, 1, 1.4, 1.8] });

function dials(sim) {
  const s = sim.settings || {};
  const d = s.disasterDials && typeof s.disasterDials === 'object' ? s.disasterDials : {};
  return d;
}

/** Copy the remembered dials on to the sim, where the disasters read them (sim.disasterDials). */
function applyDials(sim) {
  const d = dials(sim);
  sim.disasterDials = { ...d };
  // The tornado's own number: what the Free Flight screen chose wins; the pause dial when that said "whatever comes".
  if (sim.tornadoEF == null && Number.isFinite(d.tornado) && d.tornado >= 0) sim.tornadoEF = d.tornado;
  const ac = sim.aircraft;
  if (ac && Number.isFinite(d.fuelLeak)) ac.fuelLeakSeconds = d.fuelLeak * 60;
}

function setDial(sim, id, v) {
  const s = sim.settings;
  if (!s) return;
  s.disasterDials = { ...(s.disasterDials || {}), [id]: v };
  if (id === 'tornado') sim.tornadoEF = v < 0 ? null : v;
  if (id === 'fuelLeak' && sim.aircraft) sim.aircraft.fuelLeakSeconds = v * 60;
  sim.disasterDials = { ...s.disasterDials };
  try {
    saveSettings(s);
  } catch (e) {
    void e;
  }
}

const dialHtml = (id, v) => {
  const D = DIALS[id];
  return `<label class="field" data-dial-row="${id}"><span>${D.label} <b data-dial-val="${id}">${D.words(v)}</b></span>
        <input type="range" min="${D.min}" max="${D.max}" step="1" value="${v}" data-dial="${id}" aria-label="${D.label}"></label>`;
};

/** The dials (and the Engine fire and Meteor shower buttons), in the pause card's own boxes and its own markup. */
export function paintDials(sim) {
  const host = sim && sim.menus && sim.menus.screens && sim.menus.screens.pause;
  if (!host || typeof host.querySelector !== 'function') return false;
  const nat = host.querySelector('[data-natural-fold]');
  const brk = host.querySelector('[data-triggers]');
  if (!nat || !brk) return false;
  const d = dials(sim);
  const val = (id) => (Number.isFinite(d[id]) ? d[id] : id === 'tornado' && sim.tornadoEF != null ? sim.tornadoEF : DIALS[id].def);
  if (!nat.querySelector('[data-dial]')) {
    const grid = nat.querySelector('.trigger-grid');
    if (grid && !grid.querySelector('[data-natural="meteors"]')) {
      grid.insertAdjacentHTML('beforeend', `
        <button class="trigger-btn" data-natural="meteors">
          ${icon('cloud', 18)}
          <span>Meteor shower<small>Rocks streak across the sky for a minute and a half</small></span>
        </button>`);
    }
    nat.insertAdjacentHTML('beforeend', NATURAL_DIALS.map((id) => dialHtml(id, val(id))).join(''));
  }
  if (!brk.querySelector('[data-dial]')) {
    const grid = brk.querySelector('.trigger-grid');
    if (grid && !grid.querySelector('[data-dfire]')) {
      grid.insertAdjacentHTML('beforeend', `
        <button class="trigger-btn" data-dfire>
          ${icon('warning', 18)}
          <span>Engine fire<small>Bell, red light, smoke — pull the handle (R)</small></span>
        </button>`);
    }
    brk.insertAdjacentHTML('beforeend', BREAK_DIALS.map((id) => dialHtml(id, val(id))).join(''));
  }
  if (!host.__dialsWired) {
    host.__dialsWired = true;
    host.addEventListener('input', (e) => {
      const el = e.target && e.target.closest && e.target.closest('[data-dial]');
      if (!el) return;
      const id = el.dataset.dial;
      const v = Number(el.value);
      const b = host.querySelector(`[data-dial-val="${id}"]`);
      if (b && DIALS[id]) b.textContent = DIALS[id].words(v);
      setDial(sim, id, v);
    });
    host.addEventListener('click', (e) => {
      if (!(e.target && e.target.closest && e.target.closest('[data-dfire]'))) return;
      if (sim.mode !== 'free' || !sim.warnings || typeof sim.warnings.startFire !== 'function') return;
      sim.warnings.startFire();
      if (sim.hud && sim.hud.notify) sim.hud.notify('ENGINE FIRE — pull the fire handle (R), then land', 'warn', 5);
    });
  }
  return true;
}

/** Show the remembered values when the pause card opens (the Free Flight screen may have set the tornado). */
function syncDials(sim) {
  const host = sim && sim.menus && sim.menus.screens && sim.menus.screens.pause;
  if (!host) return;
  const d = dials(sim);
  host.querySelectorAll('[data-dial]').forEach((el) => {
    const id = el.dataset.dial;
    let v = Number.isFinite(d[id]) ? d[id] : DIALS[id].def;
    if (id === 'tornado') v = sim.tornadoEF == null ? -1 : sim.tornadoEF;
    el.value = String(v);
    const b = host.querySelector(`[data-dial-val="${id}"]`);
    if (b) b.textContent = DIALS[id].words(v);
  });
}

/* ------------------------------------------------------------------ */
/* The meteor shower as a disaster you can pick                       */
/* ------------------------------------------------------------------ */

export const METEOR_EVENT = {
  id: 'meteors',
  name: 'Meteor shower',
  hint: 'Rocks streak across the sky for a minute and a half',
  warn: 'METEOR SHOWER — point your nose at one and zap it (Z, or ZAP)',
  kind: 'warn',
  duration: 90,
  // The panel and the pause button only, never the dice; and not in the armed list (it is painted here).
  hidden: true,
  random: false,
  apply(sim) {
    const m = sim && sim.meteors;
    if (!m || sim.mode !== 'free' || m.active) return false;
    const k = Number.isFinite(dials(sim).meteors) ? SCALE.meteors[dials(sim).meteors - 1] : 1;
    m.begin({ mode: 'shower', rate: k });
    // Ninety seconds of the GAME's time (update below), not the wall clock's: a setTimeout ended the
    // shower while the game sat paused, and outlived it under a 2x/4x sim rate or a check's sim.step.
    X.meteorLeft = 90;
    return true;
  },
};
registerNaturalEvent(METEOR_EVENT);

/* ------------------------------------------------------------------ */
/* What is dangerous right now                                         */
/* ------------------------------------------------------------------ */

/** The disasters that close the airspace, by the id triggerNatural keeps them under (sim.activeEvents). */
export const HAZARDS = Object.freeze({
  tornado: { name: 'tornado', r: 3500 },
  typhoon: { name: 'typhoon', r: 14000, wide: true },
  tsunami: { name: 'tsunami', r: 6000 },
  stormCell: { name: 'severe thunderstorm', r: 9000, wide: true },
  lightning: { name: 'lightning storm', r: 9000, wide: true },
  ashCloud: { name: 'volcanic ash cloud', r: 9000, wide: true },
  eruption: { name: 'volcanic eruption', r: 10000, wide: true },
  wildfire: { name: 'wildfire', r: 3500 },
  microburst: { name: 'microburst', r: 5000, wide: true },
  heatSeeker: { name: 'missile threat', r: 9000, wide: true },
  meteors: { name: 'meteor shower', r: 12000, wide: true },
  breach: { name: 'containment breach', r: 9000 },
});

/** 'an EF3 tornado' (said ee-eff), 'a wildfire'. */
const article = (w) => (/^[aeiou]/i.test(w) ? 'an' : 'a');

function fieldCentre() {
  const nf = navField();
  if (nf) return { x: nf.cx, z: nf.cz, name: nf.radio || nf.name, len: nf.length, nf };
  const r = (AIRPORT && AIRPORT.runway) || {};
  return { x: r.cx || 0, z: r.cz || 0, name: null, len: r.length || 2000, nf: null };
}

/** The worst thing going on: { id, name, x, z, r, wide } or null. */
export function currentHazard(sim) {
  return activeHazards(sim)[0] || null;
}

/**
 * Everything dangerous going on, worst first (the owner, 2026-11-28: "if a
 * disaster passes it should be like all normal operations may resume or:
 * tornado has diverted/ended. yet a tsunami etc remains").
 */
export function activeHazards(sim) {
  const out = [];
  const ev = sim.activeEvents || {};
  const f = fieldCentre();
  const T = sim.tornado;
  if (T && T.active && T.strength > 0.05) {
    out.push({ id: 'tornado', name: `${T.label || 'EF1'} tornado`, x: T.pos.x, z: T.pos.z, r: Math.max(HAZARDS.tornado.r, (T.reach || 1400) * 2.4), moving: true });
  }
  let breach = null;
  try {
    const es = escapeState();
    if (es && es.phase && es.phase !== 'gone' && es.result == null && (es.lost > 0 || es.stripLost)) breach = es;
  } catch (e) {
    breach = null;
  }
  if (breach) out.push({ id: 'breach', name: HAZARDS.breach.name, x: f.x, z: f.z, r: HAZARDS.breach.r, scripted: true });
  if (sim.erupting > 0) out.push({ id: 'eruption', name: HAZARDS.eruption.name, x: f.x, z: f.z, r: HAZARDS.eruption.r, wide: true });
  const m = sim.meteors;
  if (m && m.active && m.mode === 'shower' && !(sim.runner && sim.runner.def && sim.runner.def.category === 'meteor' && sim.runner.status !== 'idle')) {
    out.push({ id: 'meteors', name: HAZARDS.meteors.name, x: f.x, z: f.z, r: HAZARDS.meteors.r, wide: true });
  }
  // The tsunami is the wave itself (features/tsunami.js), not the event's clock: a wave that could not
  // start (no sea) is no warning, and one still coming in after 240 s is still one.
  const ts = typeof window !== 'undefined' ? window.__tsunami : null;
  for (const id of ['tsunami', 'wildfire', 'typhoon', 'eruption', 'ashCloud', 'stormCell', 'lightning', 'heatSeeker', 'microburst']) {
    if (out.some((h) => h.id === id)) continue;
    if (id === 'tsunami' && ts && typeof ts.state === 'function' ? !ts.state().on : !(ev[id] > 0)) continue;
    const H = HAZARDS[id];
    let x = f.x;
    let z = f.z;
    if (id === 'tsunami' && ts && typeof ts.state === 'function') {
      // Where the wave comes from (2 km out from the shore it is making for), so "leave the area" points inland,
      // away from it: from the field's middle it told a pilot west of the field to fly west, into the wave.
      const p = ts.state().plan;
      if (p) {
        x = p.fx - p.dx * 2000;
        z = p.fz - p.dz * 2000;
      }
    }
    if (id === 'wildfire') {
      const W = wildfireDebug();
      const g = W && W.grid;
      if (!(g && g.burning && W.live)) continue;
      const c = g.centroid ? g.centroid({ x: 0, z: 0 }) : null;
      if (c) {
        x = c.x;
        z = c.z;
      }
    }
    out.push({ id, name: H.name, x, z, r: H.r, wide: !!H.wide });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* The words                                                           */
/* ------------------------------------------------------------------ */

const X = {
  vary: makeVary(),
  sim: null,
  hz: null,
  /** Every disaster on the frequency now: id → { hz, goneT } (goneT: seconds it has been quiet). */
  active: new Map(),
  clearT: 0,
  acc: 0,
  q: [],
  told: null,
  remind: 0,
  remindT: 0,
  /** Seconds of game time left on a shower summoned from the pause card (METEOR_EVENT). */
  meteorLeft: 0,
  damage: null,
  damageLoading: false,
  stats: { broadcasts: 0, resumes: 0, told: 0, reminders: 0 },
};

/** Who is on the frequency here (game/atc-phrases.js personaFor). */
export function personaNow() {
  const nf = navField();
  return personaFor({
    military: !!(MAP && MAP.military) || (nf && /air base|air station/i.test(nf.name || '')),
    name: nf ? nf.name : (MAP && MAP.name) || '',
    runwayM: nf ? nf.length : (AIRPORT && AIRPORT.runway && AIRPORT.runway.length) || 2000,
  });
}

function bearing(x1, z1, x2, z2) {
  return ((Math.atan2(x2 - x1, -(z2 - z1)) * 180) / Math.PI + 360) % 360;
}

const hdgWords = (h) => String(((Math.round(h / 10) * 10) % 360 + 360) % 360 || 360).padStart(3, '0');

/** Where it is, in a controller's words: "reported 3 miles north-west of the field" / "over the field". */
function nearbyWords(hz, f) {
  if (hz.id === 'tsunami') return 'expected on the coast';
  if (hz.id === 'breach') return 'at the Site';
  const d = Math.hypot(hz.x - f.x, hz.z - f.z);
  if (hz.wide || d < 1500) return hz.id === 'wildfire' ? 'near the field' : 'over the field';
  const b = bearing(f.x, f.z, hz.x, hz.z);
  const mi = Math.max(1, Math.round(d / NM));
  return `reported ${mi} ${mi === 1 ? 'mile' : 'miles'} ${COMPASS[Math.round(b / 45) % 8]} of the field`;
}

/** The nearest other World Map field, clear of it, to divert to. */
function divertTo(hz, pos) {
  const nf = navField();
  if (!nf || !Array.isArray(AIRPORTS)) return 'your alternate';
  let best = null;
  let bd = Infinity;
  for (const a of AIRPORTS) {
    if (a.id === nf.id || !(a.length >= 1200) || !Number.isFinite(a.x)) continue;
    if (Math.hypot(a.x - hz.x, a.z - hz.z) < hz.r * 1.3) continue;
    const d = Math.hypot(a.x - pos.x, a.z - pos.z);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  return best ? best.name : 'your alternate';
}

function slotsFor(sim, hz) {
  const d = sim.atc;
  const f = fieldCentre();
  const field = (d && d.field) || f.name || 'Kestrel';
  const ac = sim.aircraft;
  const pos = ac ? ac.pos : { x: f.x, z: f.z };
  const a = article(hz.name);
  const away = hz.wide || Math.hypot(pos.x - hz.x, pos.z - hz.z) < 50 ? bearing(f.x, f.z, pos.x, pos.z) : bearing(hz.x, hz.z, pos.x, pos.z);
  const hdgNow = ac ? ((ac.heading % 360) + 360) % 360 : 0;
  const turn = ((away - hdgNow + 540) % 360) - 180;
  return {
    cs: d ? d.callsign : 'Skylark one seven two',
    un: `${field} Tower`,
    field,
    rw: d ? d.runwayCall : 'zero nine',
    hazard: `${a} ${hz.name}`,
    hazardC: `${a.charAt(0).toUpperCase()}${a.slice(1)} ${hz.name}`,
    nearby: nearbyWords(hz, f),
    awayc: `, to the ${COMPASS[Math.round(away / 45) % 8]}`,
    hdg: hdgWords(away),
    lr: turn >= 0 ? 'right' : 'left',
    divert: divertTo(hz, pos),
  };
}

/** Say it now, over anything the director had queued (it waits for us: its cooldown). */
function transmit(sim, text, urgency = 1) {
  if (!text) return;
  try {
    sim.speak(text, 'tower', urgency);
  } catch (e) {
    return;
  }
  if (sim.atc) sim.atc.cool = Math.max(sim.atc.cool || 0, 3.2 + text.length * 0.035);
}

/** In a mission the script has the frequency: the disasters that are its story are not ours to call. */
function radioOurs(sim, hz) {
  if (hz.scripted) return true;
  return sim.mode === 'free';
}

function playerAir(sim) {
  const ac = sim.aircraft;
  return !!(ac && !ac.onGround && !ac.crashed && !ac.ditched);
}

/** The instruction for you, once the ALL STATIONS call has gone out. */
function tellPlayer(sim, hz) {
  const sl = slotsFor(sim, hz);
  const ac = sim.aircraft;
  if (!ac || ac.crashed || sim.walking) return;
  let key;
  let fb;
  if (hz.id === 'breach' && !playerAir(sim)) {
    // The Site's breach: you are the last flight out, so you are the one that goes.
    key = 'x.youGo';
    fb = `${sl.cs}, ${sl.un}, ${sl.hazard} ${sl.nearby}. You are the only departure, runway ${sl.rw}, cleared for immediate take-off. Leave the area${sl.awayc}.`;
  } else if (playerAir(sim)) {
    key = 'x.youAir';
    fb = `${sl.cs}, ${sl.un}, ${sl.hazard} ${sl.nearby}. Turn ${sl.lr} heading ${sl.hdg}, leave the area${sl.awayc}. Divert to ${sl.divert} or hold clear.`;
  } else {
    key = 'x.youGround';
    fb = `${sl.cs}, ${sl.un}, ${sl.hazard} ${sl.nearby}. Hold position. Departures are suspended.`;
  }
  X.told = { air: playerAir(sim), t: 0, key };
  X.stats.told++;
  X.q.push({ text: X.vary(key, fb, sl, personaNow()), at: 0 });
}

function broadcastStart(sim, hz) {
  const sl = slotsFor(sim, hz);
  const fb = `All stations, ${sl.un}, ${sl.hazard} ${sl.nearby}. All airborne traffic leave the area${sl.awayc}. All ground traffic hold position, departures are suspended.`;
  transmit(sim, X.vary('x.all', fb, sl, personaNow()), 1);
  X.stats.broadcasts++;
  X.told = null;
  X.remind = 0;
  X.remindT = REMIND_GAP;
  // The instruction for you after it, as a controller would: a breath later.
  X.q.push({ fn: () => tellPlayer(sim, hz), at: 4 + fb.length * 0.03 });
}

/** How each one is over, in a controller's words. */
const ENDED = {
  tornado: (n) => `the ${n} has moved off and dissipated`,
  tsunami: () => 'the tsunami warning is cancelled, the water has drained back',
  wildfire: () => 'the wildfire is out',
  typhoon: () => 'the typhoon has moved off',
  eruption: () => 'the eruption has died down',
  ashCloud: () => 'the ash cloud has cleared',
  stormCell: () => 'the thunderstorm has moved through',
  lightning: () => 'the lightning storm has passed',
  microburst: () => 'the microburst has passed',
  heatSeeker: () => 'the missile threat is over',
  meteors: () => 'the meteor shower is over',
  breach: () => 'the containment breach is over',
};
const endedWords = (hz) => (ENDED[hz.id] || ((n) => `the ${n} has passed`))(hz.name);

/**
 * One or more over. With others still going, say so and keep their order
 * (hold, or stay clear); only when nothing is left is it "all normal
 * operations may resume" — and then the hold is lifted (publishZone(null)).
 */
export function endWords(sim, ended, remaining) {
  const sl = slotsFor(sim, remaining[0] || ended[0]);
  const over = ended.map(endedWords).join(', and ');
  const Over = over.charAt(0).toUpperCase() + over.slice(1);
  if (!remaining.length) return `All stations, ${sl.un}, ${over}. All normal operations may resume. Departures may resume, expect delays.`;
  const left = remaining.map((h) => `${article(h.name)} ${h.name}`).join(' and ');
  const Left = left.charAt(0).toUpperCase() + left.slice(1);
  const order = playerAir(sim) ? 'Airborne traffic remain clear of the area' : 'Ground traffic hold position, departures remain suspended';
  return `All stations, ${sl.un}. ${Over}. ${Left} warning remains in effect. ${order}.`;
}

function broadcastEnded(sim, ended, remaining) {
  transmit(sim, endWords(sim, ended, remaining), remaining.length ? 1 : 0);
  if (!remaining.length) X.stats.resumes++;
  else X.stats.partial = (X.stats.partial || 0) + 1;
}

/** Still in it, or rolling when told to hold: once more, at most twice. */
function maybeRemind(sim, hz, dt) {
  if (!X.told || X.remind >= REMIND_MAX) return;
  X.remindT -= dt;
  if (X.remindT > 0) return;
  const ac = sim.aircraft;
  if (!ac || ac.crashed) return;
  const air = playerAir(sim);
  let doNow = null;
  if (air && hz.id !== 'breach') {
    const inside = Math.hypot(ac.pos.x - hz.x, ac.pos.z - hz.z) < hz.r * 0.8;
    if (inside) doNow = `Leave the area, fly heading ${slotsFor(sim, hz).hdg}.`;
  } else if (!air && hz.id !== 'breach') {
    const gs = Math.abs(ac.groundSpeed != null ? ac.groundSpeed : ac.ias || 0);
    if (gs > 3) doNow = 'Hold position, do not taxi, no departures.';
  }
  if (!doNow) return;
  X.remindT = REMIND_GAP;
  X.remind++;
  X.stats.reminders++;
  const sl = { ...slotsFor(sim, hz), doNow };
  transmit(sim, X.vary('x.remind', `${sl.cs}, ${sl.un}, I say again, ${sl.hazard} ${sl.nearby}. ${doNow}`, sl, personaNow()), 1);
}

function publishZone(sim, hz) {
  if (!hz) {
    sim.atcDisaster = null;
    return;
  }
  const z = sim.atcDisaster && sim.atcDisaster.id === hz.id ? sim.atcDisaster : { id: hz.id, name: hz.name, since: performance.now() / 1000, zones: [{ x: 0, z: 0, r: 0 }] };
  z.x = hz.x;
  z.z = hz.z;
  z.r = hz.r;
  z.zones[0].x = hz.x;
  z.zones[0].z = hz.z;
  z.zones[0].r = hz.r;
  sim.atcDisaster = z;
}

/* ------------------------------------------------------------------ */
/* The tornado hitting things (lazy)                                   */
/* ------------------------------------------------------------------ */

function tornadoDamage(sim, dt) {
  const T = sim.tornado;
  // (tests/features/tornado-flicker.browser.js measures the funnel with and without what it does.)
  if (!T || sim.__noTornadoDamage) return;
  if (!X.damage) {
    if (!T.active || X.damageLoading) return;
    X.damageLoading = true;
    import('../world/tornado-damage.js')
      .then((m) => {
        X.damage = new m.TornadoDamage(sim);
      })
      .catch((e) => console.warn('[atc-disasters] tornado damage did not load', e));
    return;
  }
  X.damage.update(dt);
}

/* ------------------------------------------------------------------ */
/* The extension                                                       */
/* ------------------------------------------------------------------ */

export function atcDisasterState() {
  return {
    hazard: X.hz ? { ...X.hz } : null, active: [...X.active.keys()], zone: X.sim && X.sim.atcDisaster, told: X.told, reminders: X.remind, queued: X.q.length,
    stats: { ...X.stats }, persona: personaNow(), damage: X.damage ? X.damage.state() : null,
  };
}

registerExtension({
  id: 'atc-disasters',

  install(sim) {
    X.sim = sim;
    const vary = X.vary;
    sim.atcVary = (key, text, slots) => vary(key, text, slots, personaNow());
    paintDials(sim);
  },

  startMode(sim) {
    X.sim = sim;
    X.hz = null;
    X.active.clear();
    X.q.length = 0;
    X.told = null;
    X.clearT = 0;
    sim.atcDisaster = null;
    applyDials(sim);
    paintDials(sim);
    syncDials(sim);
    if (X.damage) X.damage.reset();
  },

  stop(sim) {
    X.hz = null;
    X.active.clear();
    X.q.length = 0;
    sim.atcDisaster = null;
    if (X.damage) X.damage.reset();
  },

  update(sim, dt) {
    tornadoDamage(sim, dt);
    if (X.meteorLeft > 0) {
      X.meteorLeft -= dt;
      const m = sim.meteors;
      if (X.meteorLeft <= 0 && m && m.active && m.mode === 'shower' && !(sim.runner && sim.runner.def && sim.runner.def.category === 'meteor')) m.end();
    }
    // The queue: the instruction after the broadcast.
    for (let i = X.q.length - 1; i >= 0; i--) {
      const e = X.q[i];
      e.at -= dt;
      if (e.at > 0) continue;
      X.q.splice(i, 1);
      if (e.fn) e.fn();
      else transmit(sim, e.text, 1);
    }
    X.acc += dt;
    if (X.acc < 0.25) return;
    const step = X.acc;
    X.acc = 0;
    if (sim.state !== 'flying' && sim.state !== 'paused') return;
    const list = activeHazards(sim);
    // New ones: each gets its ALL STATIONS call (a tsunami after a tornado is news too).
    for (const hz of list) {
      const k = X.active.get(hz.id);
      if (k) {
        k.hz = hz;
        k.goneT = 0;
        continue;
      }
      X.active.set(hz.id, { hz, goneT: 0 });
      if (radioOurs(sim, hz)) broadcastStart(sim, hz);
    }
    // Quiet for CLEAR_S: over.
    const ended = [];
    for (const [id, k] of X.active) {
      if (list.some((h) => h.id === id)) continue;
      k.goneT += step;
      if (k.goneT >= CLEAR_S) {
        ended.push(k.hz);
        X.active.delete(id);
      }
    }
    const worst = list[0] || (X.active.size ? [...X.active.values()][0].hz : null);
    if (ended.length) {
      const remaining = [...X.active.values()].map((k) => k.hz);
      const ours = ended.filter((h) => radioOurs(sim, h));
      if (ours.length && !(sim.aircraft && sim.aircraft.crashed)) broadcastEnded(sim, ours, remaining);
      if (!remaining.length) {
        X.hz = null;
        X.told = null;
        X.clearT = 0;
        publishZone(sim, null);
        return;
      }
    }
    if (!worst) return;
    X.hz = worst;
    publishZone(sim, worst);
    if (list.length && radioOurs(sim, worst)) maybeRemind(sim, worst, step);
  },
});
