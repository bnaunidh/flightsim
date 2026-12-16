/**
 * The aeroplane's power, its engines one by one, the parking brake's switch
 * and the SYSTEMS button — in the game. The rules are aircraft/power.js
 * (pure, node-tested); the panel is features/systems-panel.js, fetched the
 * first time it opens (never at first load).
 *
 *   SYSTEMS     the owner: "we also need a systems button on desktop". A
 *               button in the HUD dock (the dock's own .hud-btn, before ⋯)
 *               and a key (1, the registry's `systemsPanel`, so Settings can
 *               move it) open the desktop panel: everything the touch SYSTEMS
 *               sheet has, plus the engines, the power and the start, the
 *               parking brake and Ground Service. On a touch screen the
 *               SYSTEMS sheet gets the engine switches, OVERHEAD and GROUND
 *               SERVICE (each its own sheet, the sheets' own look).
 *   ENGINES     one switch each (the type's count). Off is a real shutdown:
 *               ac.engRun feeds features/damage-model.js's per-engine thrust
 *               and yaw arm (engineShare), the same handling a hurt engine
 *               has. On again is a restart, spooling up. YAW COMP (on by
 *               default, like a 777's thrust asymmetry compensation) trims
 *               the rudder against it in the air; the panel's RUDDER TRIM
 *               does it by hand (physics.js rudderTrim).
 *   PARK BRAKE  the switch (2, or the GROUND sheet) is a real one: it holds
 *               against any power until released (physics.js parkSet); the
 *               pill says PARK BRAKE, steady. The spawn's own hold still lets
 *               go with power, so a new pilot just goes.
 *   THE START   QUICK START is the default and one tap (and I, as ever).
 *               "Realistic start" (the panel's switch, remembered) spawns a
 *               parked aeroplane cold and dark, and I then starts the next
 *               engine only once its switches are made — else it says which
 *               switch is next and opens the panel.
 */
import { registerExtension } from '../game/extensions.js';
import { registerActions, isKey } from '../flight/input.js';
import { SPEC } from '../aircraft/physics.js';
import * as PW from '../aircraft/power.js';
import { radioCard } from './pilot-systems.js';

registerActions({
  systemsPanel: { label: 'SYSTEMS panel: engines, power and start, parking brake, Ground Service', group: 'Flying', ctx: ['plane', 'heli'], default: ['Digit1'] },
  parkingBrake: { label: 'Parking brake: set / release (stopped on the ground)', group: 'Flying', ctx: ['plane'], default: ['Digit2'] },
});

const REALISTIC_KEY = 'islandsim.realisticStart';
/** Rudder trim per press of the panel's ◀ / ▶ (of full rudder), and its stops. */
export const TRIM_STEP = 0.04;
export const TRIM_MAX = 0.6;

const P = {
  sim: null, ac: null, typeId: null, p: null, realistic: false, tac: 0, trim: 0,
  ui: null, panel: null, loading: null, open: false, parkSaid: false, parkT: 0, orig: null,
};

function loadRealistic() {
  try { return localStorage.getItem(REALISTIC_KEY) === '1'; } catch (e) { return false; }
}
function notify(sim, text, kind = 'info', secs = 3) {
  try { sim && sim.hud && sim.hud.notify(text, kind, secs); } catch (e) { void e; }
}
const inCockpit = (sim) => !!(sim && sim.aircraft && sim.state === 'flying' && sim.mode !== 'drive' && !sim.riding
  && !(sim.onFoot && (sim.onFoot === true || sim.onFoot.active === true)));
const touchy = (sim) => !!(sim && sim.touch) || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
const ctxOf = (ac) => ({ fuel: ac ? ac.fuel : 0, ias: ac ? ac.ias || 0 : 0 });

/** This flight's power state, made fresh for a new aeroplane (cold and dark only on a realistic, parked, engine-off start). */
export function powerOf(sim) {
  const ac = sim && sim.aircraft;
  if (!ac) return null;
  const type = sim.aircraftType || null;
  const id = type ? type.id : null;
  if (ac === P.ac && id === P.typeId && P.p) return P.p;
  P.ac = ac;
  P.typeId = id;
  P.tac = 0;
  P.trim = 0;
  P.parkSaid = false;
  const kind = PW.startKind(type || SPEC);
  const n = kind === 'rotor' ? 1 : PW.engineCountOf(type);
  const on = !!(ac.engineOn || ac.starting > 0);
  const cold = !on && realStart(sim) && ac.onGround && (ac.groundSpeed || 0) < 1 && kind !== 'rotor';
  const p = PW.freshPower(kind, n, !cold);
  // Engines off on a quick (warm) start: the APU is running, as at any gate, so the screens are on.
  if (!on) {
    PW.allOff(p);
    if (!cold && kind === 'turbine') p.apu = 'on';
  }
  P.p = p;
  ac.power = p;
  ac.engRun = null;
  ac.engRunKey = undefined;
  ac.rudderTrim = 0;
  return p;
}

/* ------------------------------------------------------------------ *
 * The switches (the panel, the sheets and the keys all come here)
 * ------------------------------------------------------------------ */

/** Quick Start: every switch made and every engine running, as the I key has always done. */
const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
/** "both engines", "all four engines" — the count in words, never "all 2 engines". */
export function allEngines(n) {
  if (n === 2) return 'both engines';
  return `all ${COUNT_WORDS[n] || n} engines`;
}

export function quickStart(sim) {
  const ac = sim && sim.aircraft;
  const p = powerOf(sim);
  if (!ac || !p) return false;
  if (ac.engineOn && p.eng.every((e) => e.st === 'run')) {
    notify(sim, 'Everything is already running', 'info', 2);
    return false;
  }
  PW.quickStart(p, PW.PISTON_START_S);
  if (!ac.engineOn && !(ac.starting > 0)) {
    const go = P.orig ? P.orig.call(sim, true) : (ac.startEngine(), true);
    if (!go || !(ac.starting > 0 || ac.engineOn)) {
      PW.allOff(p);
      notify(sim, ac.fuel <= 0 ? 'No fuel — call Ground Service to refuel' : 'The engine will not start', 'warn', 3);
      return false;
    }
  }
  notify(sim, p.n > 1 ? `Quick start — ${allEngines(p.n)} coming up` : 'Quick start — engine coming up', 'good', 2);
  return true;
}

/** Engine i's switch. Returns null or why it would not start. */
export function setEngine(sim, i, on) {
  const ac = sim && sim.aircraft;
  const p = powerOf(sim);
  if (!ac || !p || !p.eng[i]) return 'There is no such engine';
  const label = p.n > 1 ? `Engine ${i + 1}` : 'Engine';
  if (!on) {
    if (p.eng[i].st === 'off') return null;
    // A rotor has no glide to fall back on (main.js pressStarter says the same).
    if (p.kind === 'rotor' && !ac.onGround) {
      notify(sim, 'In the air the engine stays on — land to shut it down', 'info', 2.6);
      return 'airborne';
    }
    PW.setEngine(p, i, false);
    if (!p.eng.some((e) => e.st !== 'off')) ac.stopEngine('shutdown');
    notify(sim, `${label} shut down${p.n > 1 && !ac.onGround ? ' — hold the yaw with the rudder (YAW COMP trims it)' : ''}`, 'warn', 3);
    return null;
  }
  if (p.eng[i].st !== 'off') return null;
  const why = PW.setEngine(p, i, true, ctxOf(ac));
  if (why) {
    notify(sim, `${label}: ${why}`, 'warn', 3.2);
    return why;
  }
  // The first engine of a cold aeroplane: the flight model's own start (its sound, its spool), timed to ours.
  if (!ac.engineOn && !(ac.starting > 0)) {
    ac.startEngine();
    if (!(ac.starting > 0)) {
      PW.setEngine(p, i, false);
      notify(sim, `${label} will not start`, 'warn', 3);
      return 'will not start';
    }
    if (p.n === 1) p.eng[i].t = Math.max(0, (p.kind === 'turbine' ? PW.TURBINE_START_S : PW.PISTON_START_S) - ac.starting);
  }
  notify(sim, `${label} starting`, 'info', 2);
  return null;
}

export function toggleEngine(sim, i) {
  const p = powerOf(sim);
  if (!p || !p.eng[i]) return null;
  return setEngine(sim, i, p.eng[i].st === 'off');
}

/** A power switch by name: battery, apu, pumps, gens, fuel, mixture, mags, prime, yawComp. */
export function flip(sim, name) {
  const ac = sim && sim.aircraft;
  const p = powerOf(sim);
  if (!p) return null;
  const say = (t, k = 'info') => notify(sim, t, k, 2);
  switch (name) {
    case 'apu':
      if (p.apu === 'off') {
        if (!p.battery) {
          say('APU: switch the BATTERY on first', 'warn');
          return false;
        }
        p.apu = 'start';
        p.apuT = 0;
        say('APU starting…');
      } else {
        p.apu = 'off';
        say('APU off');
      }
      return p.apu;
    case 'prime':
      p.primed = Math.min(3, p.primed + 1);
      say(`Primed (${p.primed})`);
      return p.primed;
    case 'battery': case 'pumps': case 'gens': case 'fuel': case 'mixture': case 'mags': case 'yawComp': {
      p[name] = !p[name];
      const W = { battery: p.kind === 'piston' ? 'Master' : 'Battery', pumps: 'Fuel pumps', gens: 'Generators', fuel: 'Fuel', mixture: 'Mixture', mags: 'Magnetos', yawComp: 'Yaw compensation' };
      const on = name === 'mixture' ? (p[name] ? 'RICH' : 'CUT-OFF') : name === 'mags' ? (p[name] ? 'BOTH' : 'OFF') : p[name] ? 'ON' : 'OFF';
      say(`${W[name]}: ${on}`);
      if (name === 'yawComp' && !p.yawComp) P.tac = 0;
      if (name === 'battery' && !p.battery && p.apu === 'start') p.apu = 'off';
      void ac;
      return p[name];
    }
    default:
      return null;
  }
}

/** The rudder trim by hand: -1 left, +1 right, 0 centre. */
export function trimRudder(sim, dir) {
  const ac = sim && sim.aircraft;
  if (!ac) return 0;
  P.trim = dir === 0 ? 0 : Math.max(-TRIM_MAX, Math.min(TRIM_MAX, P.trim + dir * TRIM_STEP));
  if (dir === 0) P.tac = 0;
  notify(sim, `Rudder trim ${P.trim === 0 ? 'centred' : `${Math.round(Math.abs(P.trim) * 100)}% ${P.trim < 0 ? 'left' : 'right'}`}`, 'info', 1.4);
  return P.trim;
}

export function setRealistic(sim, on) {
  P.realistic = !!on;
  try { localStorage.setItem(REALISTIC_KEY, P.realistic ? '1' : '0'); } catch (e) { void e; }
  notify(sim, P.realistic
    ? 'Realistic start ON — a parked aeroplane starts cold and dark: work the switches, or tap QUICK START'
    : 'Realistic start OFF — I (or QUICK START) does it all', 'info', 3.5);
  return P.realistic;
}
export const realistic = () => P.realistic;
/**
 * Is this flight's start the realistic one? The panel's own switch — or the DIFFICULTY is Realistic (the owner,
 * 2026-12-15: "in realistic mode use every real life mechanic"): a parked, engine-off aeroplane is then cold and
 * dark whatever the switch says, and QUICK START is still one tap. Easy and Normal: the switch alone, as before.
 */
const realStart = (sim) => P.realistic || !!(sim && sim.settings && sim.settings.difficulty === 'realistic');

/** The parking brake switch (the 2 key): main.js answers it, as the GROUND sheet's button. */
function pressPark(sim) {
  if (typeof sim.hudAction === 'function') sim.hudAction('parkingBrake');
}

/** I, or the START pad, in a realistic start: start the next engine its switches allow, or say which switch is next. */
function realisticStarter(sim, fromPad) {
  const ac = sim.aircraft;
  const p = powerOf(sim);
  const i = p.eng.findIndex((e) => e.st === 'off');
  const why = i >= 0 ? PW.whyNotStart(p, i, ctxOf(ac)) : null;
  if (i >= 0 && !why) return setEngine(sim, i, true) === null;
  notify(sim, `Realistic start — next: ${PW.nextStep(p, ctxOf(ac)) || why}. ${fromPad ? 'Tap' : 'Or press'} QUICK START in SYSTEMS to do it all.`, 'info', 4);
  openPanel(sim, 'start');
  return false;
}

/* ------------------------------------------------------------------ *
 * Every frame
 * ------------------------------------------------------------------ */

function step(sim, dt) {
  const ac = sim.aircraft;
  const p = powerOf(sim);
  if (!ac || !p) return;
  // Somebody else started or stopped the engine (I, a mission, the throttle quadrant's masters, the fuel, a crash).
  const theirs = !!(ac.engineOn || ac.starting > 0);
  const ours = p.eng.some((e) => e.st !== 'off');
  if (theirs && !ours) PW.quickStart(p, ac.starting > 0 ? ac.starting : 0);
  else if (!theirs && ours && !ac.crashed && p.eng.some((e) => e.st === 'run')) PW.allOff(p);
  else if (ac.crashed && ours) PW.allOff(p);
  const ev = PW.stepPower(p, dt, ctxOf(ac));
  if (ev.apu) notify(sim, 'APU running — air and power for the engine start', 'good', 2.4);
  for (const i of ev.ran) if (p.n > 1) notify(sim, `Engine ${i + 1} running`, 'good', 1.8);
  if (ev.quit.length && !p.eng.some((e) => e.st !== 'off') && ac.engineOn) ac.stopEngine(p.fuel === false ? 'fuel' : 'shutdown');

  // The engines one by one into the damage model's per-engine thrust (twins and more, with the airframe's engines).
  const xs = sim.damageModel && sim.damageModel.engineXs ? sim.damageModel.engineXs() : null;
  if (p.n > 1 && xs && xs.length === p.n) {
    const shares = PW.runShares(p);
    const key = shares.map((s) => Math.round(s * 40)).join();
    if (key !== ac.engRunKey) {
      ac.engRun = shares;
      ac.engRunKey = key;
    }
  }

  // Yaw compensation: an engine out, in the air, the rudder trim follows the sideslip and the yaw rate off.
  const asym = !!(ac.hurt && ac.hurt.yawArm) && ac.engineOn;
  if (p.yawComp && asym && !ac.onGround && (ac.ias || 0) > 25 && !SPEC.rotor) {
    P.tac = PW.yawCompStep(P.tac, ac.beta, ac.omega ? ac.omega.y : 0, dt);
  } else {
    P.tac *= Math.exp(-dt / 2.5);
    if (Math.abs(P.tac) < 1e-3) P.tac = 0;
  }
  ac.rudderTrim = Math.max(-1, Math.min(1, P.trim + P.tac));
  // No AC power (the battery alone, or nothing): the cockpit's screens are dark (cockpit/common.js).
  // Quick (warm) flights keep the screens on the battery as they always had; a realistic one needs AC.
  const b = PW.bus(p);
  ac.screensOff = b === 'off' || (realStart(sim) && b !== 'ac');

  // The parking brake set and full power against it: say it once, steadily, so nobody sits there wondering.
  if (ac.parkingBrake && ac.parkSet && ac.engineOn && ac.onGround && (ac.controls.throttle || 0) > 0.5) {
    P.parkT += dt;
    if (P.parkT > 1.5 && !P.parkSaid) {
      P.parkSaid = true;
      notify(sim, touchy(sim) ? 'PARK BRAKE is set — tap the PARK BRAKE pill (or GROUND → PARKING BRAKE) to release it' : 'PARK BRAKE is set — press 2 (or click the PARK BRAKE pill) to release it', 'warn', 4);
    }
  } else {
    P.parkT = 0;
    if (!ac.parkingBrake) P.parkSaid = false;
  }
}

/* ------------------------------------------------------------------ *
 * The SYSTEMS button and the panel (fetched on first open)
 * ------------------------------------------------------------------ */

const SYS_ICON = '<svg class="icon" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M8 8v4M12 8v4M16 8v4"/><circle cx="8" cy="15.5" r="1"/><circle cx="12" cy="15.5" r="1"/><circle cx="16" cy="15.5" r="1"/></svg>';

function ensureUi(sim) {
  if (P.ui || typeof document === 'undefined') return P.ui;
  const hud = sim && sim.hud;
  if (!hud || !hud.btnMore || !hud.btnMore.parentNode) return null;
  const b = document.createElement('button');
  b.className = 'hud-btn hud-btn-systems';
  b.type = 'button';
  b.innerHTML = SYS_ICON;
  b.title = 'Systems: engines, power, parking brake, Ground Service (1)';
  b.setAttribute('aria-label', 'Systems');
  b.setAttribute('aria-expanded', 'false');
  b.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    b.blur();
    togglePanel(sim);
  });
  hud.btnMore.parentNode.insertBefore(b, hud.btnMore);
  P.ui = { btn: b, touch: !!sim.touch, sheetBtns: null, tc: null };
  // A touch screen has its own SYSTEMS pad: the dock keeps its three buttons there (update() hides it).
  b.hidden = true;
  return P.ui;
}

/** The panel's module, fetched once. */
export function panelModule() {
  if (!P.loading) {
    P.loading = import('./systems-panel.js').then((m) => {
      P.panel = m;
      return m;
    }, (e) => {
      P.loading = null;
      console.warn('[systems] the panel did not load', e);
      return null;
    });
  }
  return P.loading;
}

export function openPanel(sim, section = null) {
  if (!inCockpit(sim)) return null;
  return panelModule().then((m) => {
    if (!m || !inCockpit(sim)) return false;
    if (sim.hud && sim.hud.setTrayOpen) sim.hud.setTrayOpen(false);
    m.open(sim, API, section);
    return true;
  });
}
export function closePanel() {
  if (P.panel) P.panel.close();
}
export function togglePanel(sim) {
  if (P.panel && P.panel.isOpen()) {
    closePanel();
    return Promise.resolve(false);
  }
  return openPanel(sim);
}

/**
 * Each engine's trouble, left to right: 'FIRE', 'FAILED', 'NO FUEL', or null (the owner: "if a engine is broken
 * btw it should say broken or smth" — a failed engine read OFF, or 0%, like one that was only switched off).
 * Fire from the warnings (sim.warnings.fireSide); FAILED from a lost engine (damage, the break-up, a story's
 * scripted loss such as Chapter 6's), the failure trigger, or an engine that stopped by failure; NO FUEL from an
 * empty tank or an engine that stopped for fuel.
 */
export function engineConditions(sim) {
  const ac = sim && sim.aircraft;
  const p = ac ? powerOf(sim) : null;
  const n = Math.max(1, (p && p.n) || 1);
  const out = new Array(n).fill(null);
  if (!ac || ac.crashed) return out;
  const W = sim.warnings || null;
  const at = (x) => (n === 1 ? 0 : (+x || 0) < 0 ? 0 : n - 1);
  const hurt = ac.hurt && Array.isArray(ac.hurt.engines) && ac.hurt.engines.length === n ? ac.hurt.engines : null;
  if (hurt) hurt.forEach((e, i) => { if (e && e.d >= 1) out[i] = 'FAILED'; });
  else if (ac.lost && Array.isArray(ac.lost.engines)) for (const l of ac.lost.engines) out[at(l && l.x)] = 'FAILED';
  const stop = W ? W.engineStop : null;
  const off = !ac.engineOn && !(ac.starting > 0);
  if (off && ((ac.failures && ac.failures.engine) || stop === 'failure')) out.fill('FAILED');
  const dry = typeof ac.fuelFraction === 'function' && ac.fuelFraction() <= 0.0005;
  if ((off && stop === 'fuel') || dry) for (let i = 0; i < n; i++) out[i] = out[i] || 'NO FUEL';
  const side = W ? W.fireSide : 0;
  if (side) out[n === 1 ? 0 : side < 0 ? 0 : n - 1] = 'FIRE';
  return out;
}

/** One word for the whole aeroplane when no engine is giving power ('FIRE' first), else null: the Power readouts. */
export function powerWord(sim) {
  const c = engineConditions(sim);
  if (!c.every(Boolean)) return null;
  return c.includes('FIRE') ? 'FIRE' : c.includes('FAILED') ? 'FAILED' : 'NO FUEL';
}

/** What the panel reads. */
function view(sim) {
  const ac = sim.aircraft;
  const p = powerOf(sim);
  return {
    p, ac, kind: p ? p.kind : 'piston', n: p ? p.n : 1, bus: PW.bus(p), next: p ? PW.nextStep(p, ctxOf(ac)) : null,
    realistic: P.realistic, trim: P.trim, tac: P.tac, rudderTrim: ac ? ac.rudderTrim || 0 : 0,
    parkingBrake: !!(ac && ac.parkingBrake), parkSet: !!(ac && ac.parkSet),
    running: !!(ac && ac.engineOn), touch: !!(P.ui && P.ui.touch), cond: engineConditions(sim),
  };
}

/** The panel's handle on all of the above (it imports nothing of ours, so nothing here waits for it). */
export const API = {
  view, quickStart, setEngine, toggleEngine, flip, trimRudder, setRealistic, pressPark, powerOf, inCockpit,
  close: closePanel,
};

/* ---- the touch sheet's buttons (built once a touch layer exists) ---- */

function touchButtons(sim) {
  const tc = sim.touch;
  const ui = P.ui;
  if (!tc || !ui || !tc.sheets || !tc.sheets.systems || typeof tc.sheetButton !== 'function') return;
  const p = powerOf(sim);
  const n = p ? p.n : 1;
  if (ui.sheetBtns && ui.sheetN === n && ui.tc === tc) return;
  if (ui.sheetBtns) for (const b of ui.sheetBtns.all) b.remove();
  const Y = tc.sheets.systems;
  const all = [];
  const lab = tc.sheetLabel(Y, 'Engines and power');
  all.push(lab);
  const eng = [];
  // Up to four engines straight on the sheet; the B-52's eight and the An-225's six are on OVERHEAD.
  if (n <= 4) for (let i = 0; i < n; i++) eng.push(tc.sheetButton(Y, n > 1 ? `ENG ${i + 1}` : 'ENGINE', `sysEng${i + 1}`, { wide: n === 1 }));
  all.push(...eng);
  const over = tc.sheetButton(Y, n > 4 ? `OVERHEAD — ${n} ENGINES, START, POWER` : 'OVERHEAD — START, POWER, TRIM', 'sysOverhead', { wide: true });
  const svc = tc.sheetButton(Y, 'GROUND SERVICE', 'sysService', { wide: true });
  all.push(over, svc);
  ui.sheetBtns = { all, eng, over, svc };
  ui.sheetN = n;
  ui.tc = tc;
}

function syncTouch(sim) {
  const ui = P.ui;
  if (!ui || !ui.sheetBtns || !sim.touch || sim.touch.openSheet !== 'systems') return;
  const p = powerOf(sim);
  const cond = engineConditions(sim);
  ui.sheetBtns.eng.forEach((b, i) => {
    const e = p && p.eng[i];
    if (!e) return;
    const name = p.n > 1 ? `ENG ${i + 1}` : 'ENGINE';
    const bad = cond[i];
    const t = bad ? `${name}: ${bad}` : e.st === 'run' ? `${name}: RUN` : e.st === 'start' ? `${name}: START ${Math.round(e.n * 100)}%` : `${name}: OFF`;
    if (b.textContent !== t) b.textContent = t;
    b.classList.toggle('is-on', e.st === 'run' && !bad);
    b.classList.toggle('is-failed', !!bad);
  });
}

/** GROUND SERVICE on the RADIO card too (features/pilot-systems.js), in its own .ps-btn. */
function radioButton(sim) {
  if (!P.ui || (P.ui.radioBtn && P.ui.radioBtn.isConnected)) return;
  const card = radioCard();
  const grid = card && card.querySelector('.ps-grid');
  if (!grid) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ps-btn is-wide';
  b.dataset.sys = 'groundService';
  b.innerHTML = 'GROUND SERVICE<small>fuel, repairs, chute, smoke, flares, power</small>';
  b.addEventListener('click', (e) => {
    e.preventDefault();
    b.blur();
    openPanel(sim, 'service');
  });
  grid.appendChild(b);
  P.ui.radioBtn = b;
}

/** The sheets' actions (main.js hudAction → extHudAction). */
export function hudAction(sim, a) {
  const m = /^sysEng(\d)$/.exec(a);
  if (m) {
    if (inCockpit(sim)) toggleEngine(sim, +m[1] - 1);
    return true;
  }
  if (a === 'sysOverhead' || a === 'sysService' || a === 'systemsPanel') {
    if (sim.touch && sim.touch.closeSheets && a !== 'systemsPanel') sim.touch.closeSheets();
    if (a === 'systemsPanel') togglePanel(sim);
    else openPanel(sim, a === 'sysService' ? 'service' : 'start');
    return true;
  }
  if (a === 'sysQuickStart') {
    quickStart(sim);
    return true;
  }
  return false;
}

function handleKey(sim, code, down, e) {
  if (!inCockpit(sim)) return false;
  const repeat = !!(e && e.repeat);
  // The pause key (Esc) puts the panel away first, as it does the ⋯ tray.
  if (P.panel && P.panel.isOpen() && !(P.ui && P.ui.touch) && isKey(sim, 'pause', code)) {
    if (down && !repeat) closePanel();
    return true;
  }
  if (isKey(sim, 'systemsPanel', code)) {
    if (down && !repeat) togglePanel(sim);
    return true;
  }
  if (!SPEC.rotor && isKey(sim, 'parkingBrake', code)) {
    if (down && !repeat) pressPark(sim);
    return true;
  }
  return false;
}

registerExtension({
  id: 'aircraft-power',
  install(sim) {
    P.sim = sim;
    P.realistic = loadRealistic();
    // I and the START pad: Quick Start as ever, unless the realistic start is on (then the switches decide).
    if (typeof sim.pressStarter === 'function' && !P.orig) {
      P.orig = sim.pressStarter;
      sim.pressStarter = function pressStarter(fromPad = false) {
        const ac = this.aircraft;
        const p = ac ? powerOf(this) : null;
        if (realStart(this) && p && p.kind !== 'rotor' && ac && !ac.engineOn && !(ac.starting > 0) && !ac.crashed) return realisticStarter(this, fromPad);
        return P.orig.call(this, fromPad);
      };
    }
    sim.systems = { api: API, state: () => ({ ...view(sim), open: !!(P.panel && P.panel.isOpen()) }), open: (s) => openPanel(sim, s), close: closePanel, panel: () => panelModule() };
  },
  startMode(sim) {
    P.ac = null;
    closePanel();
    if (sim.aircraft) powerOf(sim);
  },
  stop() {
    closePanel();
  },
  update(sim, dt) {
    ensureUi(sim);
    radioButton(sim);
    if (!sim.aircraft || sim.mode === 'drive') return;
    step(sim, dt);
    // The Power readouts (the HUD's strip, the touch throttle) say FAILED / FIRE / NO FUEL with no engine giving power.
    const word = powerWord(sim);
    if (sim.hud && sim.hud.setEngineWord) sim.hud.setEngineWord(word);
    if (sim.touch && sim.touch.setEngineWord) sim.touch.setEngineWord(word);
    if (P.ui) {
      // A touch layer is the iPad's (main.js builds it on a touch screen): its sheets, not the dock button.
      const t = !!sim.touch;
      if (t !== P.ui.touch) {
        closePanel();
        P.ui.touch = t;
      }
      if (P.ui.touch) {
        touchButtons(sim);
        syncTouch(sim);
      }
      const shown = inCockpit(sim) && !P.ui.touch;
      if (P.ui.btn.hidden === shown) P.ui.btn.hidden = !shown;
    }
    if (P.panel && P.panel.isOpen()) {
      if (!inCockpit(sim)) closePanel();
      else P.panel.sync(sim, API);
    }
  },
  // The button leaves with the flight (it stood on the menus and over the crash card otherwise).
  camera(sim) {
    if (P.ui && sim.state !== 'flying' && !P.ui.btn.hidden) {
      P.ui.btn.hidden = true;
      closePanel();
    }
    return false;
  },
  key(sim, code, down, e) {
    return handleKey(sim, code, down, e);
  },
  hudAction(sim, a) {
    return hudAction(sim, a);
  },
});

/** For the tests and the console. */
export const __power = P;
