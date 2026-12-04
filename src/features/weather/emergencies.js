/**
 * Weather emergencies in the game: icing, a lightning strike, windshear on
 * an approach, hail, severe turbulence, strong gusts. The rules (when, how
 * likely, never stacked) are ./emergency-rules.js; this is what each one
 * does to the aeroplane, the weather, the HUD and the radio.
 *
 *   icing       ice builds in the cloud below freezing; past a third of the
 *               way the flight model's own icing failure comes on (physics.js
 *               failures.icing: less lift, more drag, the stall earlier — the
 *               HUD's stall speed rises and the cockpit's ICE lamp lights).
 *               ANTI-ICE (carb heat in a piston single) melts it off.
 *   lightning   one soft swell of light — through flash-safety.js's caps
 *               and the weather's one shared gap between flashes, so never a
 *               strobe — the thunder, some avionics out for a few seconds
 *               (the HUD's blackout: one fade out, one fade back) and,
 *               sometimes, a compass that reads wrong or a radio full of
 *               static for a minute.
 *   windshear   on an approach: a gain of headwind, then the swing to a
 *               tailwind and the sink (emergency-rules.js shearShape),
 *               smooth at both ends; the warnings' own F-factor detector
 *               calls WINDSHEAR (features/warnings.js), and the event is
 *               told to anyone listening (onWxEmergency) — the sound team's
 *               voice hangs off that.
 *   hail        a sound hook (sim.weather.hailForced, which the soundscape
 *               reads) and a few light dents through the damage model
 *               (ac.damage, the diagram) — never enough to bring you down.
 *   turbulence  the air's roughness up for half a minute and a jolt every
 *               few seconds (the camera's knock, slowed by Reduce flashing);
 *               the passengers' comfort reads the weather's roughness, so
 *               they feel it and do not blame you (passengers/comfort.js).
 *   gusts       sharp gusts of 12-20 kt every few seconds for a minute.
 *
 * Each has a short cue on the screen (no blinking) and its radio call.
 */
import { LIGHTNING_PEAK } from '../../world/weather.js';
import { RUNWAY } from '../../world/airport.js';
import { navField } from '../../world/navfield.js';
import {
  EmergencyClock, EMERGENCY_KINDS, EMERGENCY_SETTINGS, CUES, ICE, iceStep, shearShape, emergencyLine,
} from './emergency-rules.js';

const listeners = new Set();
/** Anyone who wants to know (the sound team's WINDSHEAR voice, the passengers): fn({ kind, phase: 'start'|'end'|'alert', level }). */
export function onWxEmergency(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function tell(detail) {
  for (const fn of listeners) {
    try {
      fn(detail);
    } catch (e) {
      console.warn('[wx-emergency] a listener threw', e);
    }
  }
  try {
    if (typeof window !== 'undefined' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('ifs:wx-emergency', { detail }));
  } catch (e) {
    /* no window: node */
  }
}

export const E = {
  sim: null,
  clock: null,
  active: null, // { kind, t, dur, ... }
  ice: 0,
  antiIce: false,
  iceFailOurs: false,
  forcedIcing: false,
  shear: null,
  gust: null,
  turb: null,
  fault: null, // { kind: 'compass'|'radio', t, dur, err }
  log: [],
  hooked: null,
  stats: { started: {}, jolts: 0, dents: 0, flashes: 0 },
};

const rnd = (a, b) => a + Math.random() * (b - a);
const setting = (sim) => {
  const s = sim && sim.settings && sim.settings.wxEmergencies;
  return EMERGENCY_SETTINGS.includes(s) ? s : 'rare';
};

/** Where they may happen: Free Flight, or a mission/chapter whose def asks (def.wxEmergencies). Never a lesson, Flight School, the Story, a drive or multiplayer. */
export function allowedIn(sim) {
  if (!sim || sim.state !== 'flying' || !sim.aircraft || sim.mode === 'drive') return false;
  const def = sim.runner && sim.runner.def;
  if (def && def.wxEmergencies) return true;
  return sim.mode === 'free';
}

function callsign(sim) {
  const atc = sim.atc;
  return { cs: (atc && atc.callsign) || 'Skylark one seven two', field: (atc && atc.field) || 'Kestrel' };
}

function say(sim, text, voice = 'approach', urgency = 1) {
  if (!text || !sim.atc || typeof sim.atc.say !== 'function') return;
  try {
    (E.hooked && E.hooked.say ? E.hooked.say : sim.atc.say.bind(sim.atc))(text, voice, urgency);
  } catch (e) {
    /* the radio is not ours */
  }
}

/* ------------------------------------------------------------------ the cue */

let cueEl = null;
function cue(sim, kind, extra = '') {
  if (typeof document === 'undefined') return;
  const c = CUES[kind];
  if (!cueEl) {
    cueEl = document.createElement('div');
    cueEl.className = 'wxe-cue';
    cueEl.setAttribute('role', 'status');
    cueEl.innerHTML = '<b data-wxe-title></b><span data-wxe-hint></span><i class="wxe-bar" hidden><i></i></i><button type="button" data-wxe-act hidden></button>';
    cueEl.querySelector('[data-wxe-act]').addEventListener('click', (e) => {
      e.preventDefault();
      e.currentTarget.blur();
      toggleAntiIce(E.sim);
    });
    const host = sim && sim.hud && sim.hud.wrap ? document.body : document.body;
    host.appendChild(cueEl);
  }
  if (!c) {
    cueEl.classList.remove('is-on');
    return;
  }
  cueEl.dataset.kind = kind;
  cueEl.querySelector('[data-wxe-title]').textContent = c.title;
  cueEl.querySelector('[data-wxe-hint]').textContent = extra || c.hint;
  const act = cueEl.querySelector('[data-wxe-act]');
  act.hidden = kind !== 'icing';
  cueEl.querySelector('.wxe-bar').hidden = kind !== 'icing';
  cueEl.classList.add('is-on');
}
function hideCue() {
  if (cueEl) cueEl.classList.remove('is-on');
}
function paintIce(sim) {
  if (!cueEl || cueEl.dataset.kind !== 'icing') return;
  const bar = cueEl.querySelector('.wxe-bar > i');
  if (bar) bar.style.width = `${Math.round(E.ice * 100)}%`;
  const act = cueEl.querySelector('[data-wxe-act]');
  const t = `${antiIceWord(sim)}: ${E.antiIce ? 'ON' : 'OFF'}`;
  if (act.textContent !== t) act.textContent = t;
  act.classList.toggle('is-on', E.antiIce);
}

/** 'CARB HEAT' in a piston single, 'ANTI-ICE' in everything else. */
export function antiIceWord(sim) {
  const t = sim && sim.aircraftType;
  const p = t && t.shape && t.shape.power;
  return p && p.kind === 'prop' && !p.rotor && (p.count || 1) === 1 ? 'CARB HEAT' : 'ANTI-ICE';
}

export function toggleAntiIce(sim, force) {
  E.antiIce = force === undefined ? !E.antiIce : !!force;
  if (sim && sim.hud) sim.hud.notify(`${antiIceWord(sim) === 'CARB HEAT' ? 'Carb heat' : 'Anti-ice'} ${E.antiIce ? 'on' : 'off'}`, 'info', 2);
  paintIce(sim);
  return E.antiIce;
}

/* --------------------------------------------------------- the environment */

/** What the rules read, from the game as it is now. */
export function envOf(sim, approach) {
  const ac = sim.aircraft;
  const w = sim.weather;
  const c = w.cond || {};
  const cells = (sim.clouds && sim.clouds.cells) || [];
  let near = Infinity;
  for (const cell of cells) {
    if (!(cell.vis > 0.3) || !(cell.range > 0.3)) continue;
    const d = Math.hypot(cell.x - ac.pos.x, cell.z - ac.pos.z);
    if (d < near) near = d;
  }
  const L = sim.__wxLive;
  // One object, refilled every frame (nothing made per frame).
  const e = _env;
  e.airborne = !ac.onGround && !ac.crashed;
  e.agl = ac.agl || 0;
  e.alt = ac.pos.y;
  e.inCloud = sim.cloudImmersion || 0;
  e.oatC = L && L.oatAt ? L.oatAt(ac.pos.y) : 15 - 0.0065 * ac.pos.y;
  e.cb = c.cb || 0;
  e.tcu = c.tcu || 0;
  e.storm = c.storm || 0;
  e.rain = c.rain || 0;
  e.gust = c.gust || 0;
  e.windKts = w.windSpeedKts || 0;
  e.gustKts = w.gustKts || w.windSpeedKts || 0;
  e.nearCellM = near;
  e.approach = !!approach;
  e.snow = !!(sim.map && sim.map.precip === 'snow');
  e.busy = busy(sim);
  return e;
}
const _env = {};

function busy(sim) {
  const ac = sim.aircraft;
  if (sim.instrumentBlackout > 0 && !(E.active && E.active.kind === 'lightning')) return true;
  if (sim.weather._tempCond || (sim.tornado && sim.tornado.active) || sim.bracing || sim.lightningStorm) return true;
  const f = ac.failures || {};
  for (const k in f) if (f[k] && !(k === 'icing' && E.iceFailOurs)) return true;
  return false;
}

/* --------------------------------------------------------------- start/end */

export function start(sim, kind, opts = {}) {
  if (!EMERGENCY_KINDS.includes(kind) || !sim || !sim.aircraft) return null;
  if (E.active) end(sim, 'replaced');
  const a = { kind, t: 0, dur: 30, ...opts };
  E.active = a;
  E.stats.started[kind] = (E.stats.started[kind] || 0) + 1;
  E.log.push({ kind, at: Math.round((sim.weather && sim.weather.time_s) || 0) });
  if (E.clock && E.clock.active !== kind) E.clock.force(kind);
  const who = callsign(sim);
  if (kind === 'icing') {
    a.dur = 420;
    E.ice = Math.max(E.ice, 0.02);
    E.forcedIcing = !!opts.forced;
  } else if (kind === 'lightning') {
    a.dur = 8;
    strike(sim);
  } else if (kind === 'windshear') {
    a.dur = opts.dur || rnd(22, 30);
    E.shear = { t: 0, dur: a.dur, head: rnd(8, 11), down: rnd(6, 8.5), alerted: false, maxThrottle: 0 };
  } else if (kind === 'hail') {
    a.dur = opts.dur || rnd(20, 35);
    a.dents = [rnd(0.2, 0.35), rnd(0.5, 0.65), rnd(0.8, 0.9)].map((k) => k * a.dur);
  } else if (kind === 'turbulence') {
    a.dur = opts.dur || rnd(25, 45);
    E.turb = { next: 0.6, jolt: null, scale0: sim.weather.turbulenceScale || 1 };
  } else if (kind === 'gusts') {
    a.dur = opts.dur || rnd(40, 60);
    E.gust = { next: 0.5, t: 0, kts: 0, len: 0, live: 0 };
  }
  cue(sim, kind);
  if (sim.hud) sim.hud.notify(CUES[kind].title, 'warn', 3.5);
  say(sim, emergencyLine(kind, 'start', who), kind === 'windshear' || kind === 'gusts' ? 'tower' : 'approach', 1);
  tell({ kind, phase: 'start', level: 1 });
  return a;
}

export function end(sim, why = 'done') {
  const a = E.active;
  if (!a) return;
  E.active = null;
  const w = sim && sim.weather;
  if (a.kind === 'turbulence' && w && E.turb) w.turbulenceScale = E.turb.scale0;
  if (a.kind === 'hail' && w) w.hailForced = 0;
  E.shear = null;
  E.gust = null;
  E.turb = null;
  if (a.kind === 'icing') E.forcedIcing = false;
  hideCue();
  if (E.clock) E.clock.end();
  if (why !== 'stop' && why !== 'replaced' && sim) {
    say(sim, emergencyLine(a.kind, 'end', callsign(sim)), a.kind === 'windshear' || a.kind === 'gusts' ? 'tower' : 'approach', 0);
    if (a.kind === 'windshear' && sim.hud) {
      sim.hud.notify(a.recovered ? 'Out of the windshear — good recovery' : 'Out of the windshear', a.recovered ? 'good' : 'info', 3.5);
    }
  }
  tell({ kind: a.kind, phase: 'end', level: 0 });
}

/* ------------------------------------------------------------ the lightning */

function strike(sim) {
  const w = sim.weather;
  // The light: one soft swell (Reduce flashing dims it to flash-safety.js CAPS.lightning where it is drawn),
  // and only when the screen has had no flash for the weather's shared gap (weather.js _flashFree).
  if (typeof w._flashFree !== 'function' || w._flashFree()) {
    E.light = { t: 0, rise: 0.25 };
    w._lastFlashAt = w.time_s;
    E.stats.flashes++;
  }
  w.thunderSeq = (w.thunderSeq || 0) + 1;
  sim.instrumentBlackout = Math.max(sim.instrumentBlackout || 0, rnd(4, 6));
  // And sometimes a fault that lasts.
  const r = Math.random();
  if (r < 0.35) startFault(sim, 'compass');
  else if (r < 0.65) startFault(sim, 'radio');
  if (sim.audio && sim.audio.available && sim.audio.ambience && sim.audio.ambience.playThunder) {
    try { sim.audio.ambience.playThunder(); } catch (e) { void e; }
  }
}

export function startFault(sim, kind) {
  const ac = sim.aircraft;
  E.fault = { kind, t: 0, dur: rnd(60, 90), err: (Math.random() < 0.5 ? -1 : 1) * rnd(15, 30), ac };
  if (kind === 'compass' && !ac.__wxReadouts) {
    const base = ac.readouts;
    ac.__wxReadouts = base;
    ac.readouts = function readoutsWithCompassFault(...args) {
      const r = base.apply(this, args);
      const f = E.fault;
      if (f && f.kind === 'compass' && f.ac === this) {
        // Eased in and out over five seconds: a compass card swinging, not snapping.
        const k = Math.min(1, f.t / 5, Math.max(0, (f.dur - f.t) / 5));
        r.heading = ((r.heading + f.err * k) % 360 + 360) % 360;
      }
      return r;
    };
  }
  if (kind === 'radio' && sim.atc && !E.hooked) {
    const atc = sim.atc;
    const orig = atc.say;
    E.hooked = { atc, orig, say: orig.bind(atc) };
    let n = 0;
    atc.say = function sayThroughStatic(text, voice, urgency) {
      const f = E.fault;
      if (f && f.kind === 'radio') {
        // Every other call comes through broken; the rest not at all.
        // Plain words only: the radio's voice (audio/atc.js) speaks letters, and brackets or dots have no vowel to say.
        if (n++ % 2 === 0) {
          const w = callsign(sim);
          return orig.call(this, `${w.cs}, ${w.field} Approach, you are broken and unreadable, say again`, voice, 0);
        }
        return undefined;
      }
      return orig.call(this, text, voice, urgency);
    };
  }
  if (sim.hud) sim.hud.notify(kind === 'compass' ? 'Compass unreliable after the strike — cross-check the map' : 'Radio fault — static on the frequency', 'warn', 4.5);
  tell({ kind: 'lightning', phase: 'fault', fault: kind });
}

function endFault(sim) {
  const f = E.fault;
  if (!f) return;
  E.fault = null;
  if (f.ac && f.ac.__wxReadouts) {
    f.ac.readouts = f.ac.__wxReadouts;
    delete f.ac.__wxReadouts;
  }
  if (E.hooked) {
    E.hooked.atc.say = E.hooked.orig;
    E.hooked = null;
  }
  if (sim && sim.hud && sim.state === 'flying') sim.hud.notify(f.kind === 'compass' ? 'Compass reading true again' : 'Radio clear again', 'good', 3);
}

/* ------------------------------------------------------------- per frame */

/** The weather's overrides while something blows: installed once per Weather (instance getters over the prototype's). */
function hookWeather(w) {
  if (!w || w.__wxeHooked) return;
  w.__wxeHooked = true;
  const proto = Object.getPrototypeOf(w);
  const get = (name) => Object.getOwnPropertyDescriptor(proto, name).get;
  const down = get('downdraft');
  const head = get('shearHeadwind');
  const eff = get('effectiveWindKts');
  Object.defineProperty(w, 'downdraft', { configurable: true, get() { return down.call(this) + (E.shearNow ? E.shearNow.down : 0); } });
  Object.defineProperty(w, 'shearHeadwind', { configurable: true, get() { return head.call(this) + (E.shearNow ? E.shearNow.head : 0); } });
  Object.defineProperty(w, 'effectiveWindKts', { configurable: true, get() { return eff.call(this) + (E.gustNow || 0); } });
}

function approachNow(sim) {
  const ac = sim.aircraft;
  if (ac.onGround) return false;
  const agl = ac.agl || 0;
  const nf = navField();
  const fx = nf ? nf.cx : RUNWAY.cx;
  const fz = nf ? nf.cz : RUNWAY.cz;
  const near = Math.hypot(ac.pos.x - fx, ac.pos.z - fz) < 14000;
  const lowSlow = agl > 45 && agl < 450 && ac.vs < -1.2;
  return lowSlow && near && (ac.gearDown !== false || (ac.flaps || 0) > 0.2);
}

export function update(sim, dt) {
  E.sim = sim;
  if (!E.clock) E.clock = new EmergencyClock(setting(sim));
  E.clock.setSetting(setting(sim));
  const w = sim.weather;
  hookWeather(w);
  E.shearNow = null;
  E.gustNow = 0;
  if (E.light) {
    const L = E.light;
    L.t += dt;
    const k = Math.min(1, L.t / L.rise);
    if (w.lightningFlash <= LIGHTNING_PEAK * k) {
      w.lightningFlash = LIGHTNING_PEAK * k;
      w._ambientFlash = true; // fades softly (weather.js)
    }
    if (L.t >= L.rise) E.light = null;
  }
  if (E.fault) {
    E.fault.t += dt;
    if (E.fault.t >= E.fault.dur || sim.state !== 'flying') endFault(sim);
  }
  const ok = allowedIn(sim) && !sim.aircraft.crashed;
  if (!ok) {
    if (E.active) end(sim, 'stop');
    return;
  }
  const ac = sim.aircraft;
  const approach = approachNow(sim);
  const env = envOf(sim, approach);
  if (!E.active) {
    const pick = E.clock.update(dt, env);
    if (pick) start(sim, pick);
  } else E.clock.t += dt;
  // Ice is physics: it builds whenever the icing emergency's cloud has it, melts with anti-ice on.
  const icingCloud = !!(E.active && E.active.kind === 'icing') && (E.forcedIcing || (env.inCloud > 0.35 && env.oatC <= 0));
  const was = E.ice;
  E.ice = iceStep(E.ice, dt, { icingCloud, antiIce: E.antiIce, oatC: env.oatC });
  if (!ac.failures.icing && E.ice >= ICE.failAt) {
    ac.failures.icing = true;
    E.iceFailOurs = true;
    if (sim.hud) sim.hud.notify('Ice on the wings — it will stall earlier', 'warn', 4);
  } else if (E.iceFailOurs && E.ice <= ICE.clearAt) {
    ac.failures.icing = false;
    E.iceFailOurs = false;
    if (sim.hud) sim.hud.notify('Ice clearing', 'good', 3);
  }
  if (was > 0 && E.ice === 0 && E.active && E.active.kind !== 'icing' && E.iceFailOurs) {
    ac.failures.icing = false;
    E.iceFailOurs = false;
  }
  const a = E.active;
  if (!a) return;
  a.t += dt;
  if (a.kind === 'icing') {
    paintIce(sim);
    // Over once the ice is gone and the cloud is behind (or anti-ice on), or after seven minutes.
    if (E.ice <= 0.001 && (!icingCloud || E.antiIce) && a.t > 8) end(sim);
    // Out of the icing cloud with only a trace on: over, the trace gone with it (it would shed on its own).
    else if (!icingCloud && E.ice <= ICE.clearAt && !E.iceFailOurs && a.t > 30) {
      E.ice = 0;
      end(sim);
    } else if (a.t > a.dur && E.ice <= ICE.clearAt) end(sim);
  } else if (a.kind === 'lightning') {
    if (a.t >= a.dur) end(sim);
  } else if (a.kind === 'windshear') {
    const s = E.shear;
    s.t += dt;
    E.shearNow = shearShape(s.t / s.dur, s);
    s.maxThrottle = Math.max(s.maxThrottle, ac.controls ? ac.controls.throttle || 0 : 0);
    if (!s.alerted && s.t / s.dur > 0.3) {
      s.alerted = true;
      tell({ kind: 'windshear', phase: 'alert', level: 1 });
    }
    a.recovered = s.maxThrottle > 0.9;
    if (s.t >= s.dur) end(sim);
  } else if (a.kind === 'hail') {
    const k = Math.sin(Math.PI * Math.min(1, a.t / a.dur));
    w.hailForced = +(0.4 + 0.6 * k).toFixed(3);
    for (let i = 0; i < a.dents.length; i++) {
      if (a.dents[i] != null && a.t >= a.dents[i]) {
        a.dents[i] = null;
        dent(sim);
      }
    }
    if (a.t >= a.dur) end(sim);
  } else if (a.kind === 'turbulence') {
    const T = E.turb;
    w.turbulenceScale = T.scale0 * (1 + 1.6 * Math.sin(Math.PI * Math.min(1, a.t / a.dur)));
    T.next -= dt;
    if (T.next <= 0 && !ac.onGround) {
      T.next = rnd(1.8, 4.5);
      T.jolt = { t: 0, len: rnd(0.35, 0.6), dv: (Math.random() < 0.55 ? -1 : 1) * rnd(2.2, 4.2), side: rnd(-0.8, 0.8) };
      E.stats.jolts++;
      if (sim.rig && sim.rig.kick) sim.rig.kick(0.35);
      tell({ kind: 'turbulence', phase: 'jolt', level: Math.abs(T.jolt.dv) / 4.2 });
    }
    if (T.jolt) {
      const j = T.jolt;
      const step = Math.min(dt, j.len - j.t);
      if (step > 0 && ac.vel) {
        // Spread over the jolt's length, so it is a lurch and not a teleport.
        ac.vel.y += (j.dv * step) / j.len;
        ac.vel.x += (j.side * step) / j.len;
      }
      j.t += dt;
      if (j.t >= j.len) T.jolt = null;
    }
    if (a.t >= a.dur) end(sim);
  } else if (a.kind === 'gusts') {
    const G = E.gust;
    G.next -= dt;
    if (G.next <= 0 && G.live <= 0) {
      G.next = rnd(4.5, 8.5);
      G.kts = rnd(12, 20);
      G.len = rnd(4, 6);
      G.live = G.len;
      if (sim.hud) sim.hud.notify(`Gust — ${Math.round(G.kts)} knots`, 'warn', 2);
    }
    if (G.live > 0) {
      const k = 1 - G.live / G.len; // 0 → 1 through the gust
      // Fast in (a quarter of it), slow out.
      E.gustNow = G.kts * (k < 0.25 ? Math.sin((k / 0.25) * Math.PI * 0.5) : Math.cos(((k - 0.25) / 0.75) * Math.PI * 0.5));
      G.live -= dt;
    }
    if (a.t >= a.dur) end(sim);
  }
}

/** A hailstone's dent: a little on the nose or a wing, never past a fifth. */
function dent(sim) {
  const ac = sim.aircraft;
  if (!ac || !ac.damage) return;
  const parts = ['nose', 'leftWing', 'rightWing', 'nose', 'fuselage'];
  const part = parts[Math.floor(Math.random() * parts.length)];
  const before = ac.damage[part] || 0;
  ac.damage[part] = Math.min(0.2, before + rnd(0.03, 0.06));
  E.stats.dents++;
  try {
    if (sim.hud && sim.hud.setDamage) sim.hud.setDamage(ac.damage);
  } catch (e) {
    /* no diagram */
  }
  if (sim.hud) sim.hud.notify(part === 'nose' ? 'Hail on the windscreen and nose — light dents' : `Hail dents on the ${part === 'fuselage' ? 'fuselage' : part === 'leftWing' ? 'left wing' : 'right wing'}`, 'warn', 3);
  tell({ kind: 'hail', phase: 'dent', part });
}

/** Back to nothing: a new flight, the menu. */
export function reset(sim, why = 'stop') {
  if (E.active) end(sim, why);
  endFault(sim);
  if (sim && sim.aircraft && E.iceFailOurs) sim.aircraft.failures.icing = false;
  E.iceFailOurs = false;
  E.ice = 0;
  E.antiIce = false;
  E.light = null;
  if (sim && sim.weather) sim.weather.hailForced = 0;
  E.clock = new EmergencyClock(setting(sim));
  hideCue();
}

/** The test hook: start one now, past every rule (icing builds even out of cloud). */
export function force(sim, kind, opts = {}) {
  if (!E.clock) E.clock = new EmergencyClock(setting(sim));
  return start(sim, kind, { forced: true, ...opts });
}

export const CUE_CSS = `
.wxe-cue { position: fixed; left: 16px; top: 34%; z-index: 31; max-width: 270px; padding: 9px 12px 10px; border-radius: 12px;
  background: rgba(40, 18, 8, 0.82); border: 1.5px solid rgba(255, 170, 60, 0.85); color: #ffe9cc; font: 500 12.5px/1.35 "Jost", Arial, sans-serif;
  box-shadow: 0 6px 22px rgba(0,0,0,.4); opacity: 0; transform: translateY(6px); transition: opacity .45s ease, transform .45s ease; pointer-events: none; }
.wxe-cue.is-on { opacity: 1; transform: none; }
.wxe-cue b { display: block; font-weight: 720; letter-spacing: .14em; font-size: 13px; color: #ffc37a; margin-bottom: 3px; }
.wxe-cue[data-kind="windshear"], .wxe-cue[data-kind="lightning"] { border-color: rgba(255, 90, 60, .9); }
.wxe-cue .wxe-bar { display: block; height: 5px; margin: 7px 0 2px; border-radius: 3px; background: rgba(255,255,255,.15); overflow: hidden; }
.wxe-cue .wxe-bar > i { display: block; height: 100%; width: 0; background: #9fd8ff; transition: width .5s linear; }
.wxe-cue [data-wxe-act] { pointer-events: auto; margin-top: 7px; min-height: 40px; padding: 6px 12px; border-radius: 9px; border: 1px solid rgba(160, 210, 255, .6);
  background: rgba(20, 40, 64, .85); color: #dff1ff; font: 700 12px "Jost", Arial, sans-serif; letter-spacing: .1em; cursor: pointer; }
.wxe-cue [data-wxe-act].is-on { background: rgba(40, 110, 70, .9); border-color: #8fe0a8; }
@media (max-width: 700px) { .wxe-cue { top: 26%; max-width: 220px; font-size: 11.5px; } }
`;
