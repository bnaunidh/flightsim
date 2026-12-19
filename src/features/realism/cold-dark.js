/**
 * COLD AND DARK — the start-up flows, pure (no DOM, no three.js). The owner,
 * 2026-12-18: "do the cold and dark start next".
 *
 * On Realistic, an aeroplane that starts PARKED (a stand, a hangar, the open
 * apron, the flight line, a helipad, a gate at the end of a ride or a jet
 * bridge) starts the way a real one sits overnight: engines off, no
 * electrics (screens dark, no lamps), no APU, the parking brake set. A short
 * checklist card (./cold-dark-card.js) walks the pilot through the real
 * start-up for the class, one big button at a time, and ticks each item as
 * it is made — however it is made: the card, the I key or the START pad,
 * the SYSTEMS panel's own switches.
 *
 *   light      MASTER → BEACON → FUEL PUMP, MIXTURE RICH, PRIME → MAGS BOTH, STARTER → engine running → AVIONICS
 *   airliner   BATTERY → APU START (wait for AVAIL) → APU BLEED + GEN, FUEL PUMPS → BEACON → each ENGINE in
 *              turn, the highest number first (a real spool: about half a minute each) → GENERATORS, APU OFF →
 *              PARKING BRAKE OFF
 *   fighter    BATTERY → JFS (the jet fuel starter) → ENGINE CRANK → CANOPY → PARKING BRAKE OFF
 *   heli       BATTERY → ENGINE START → ROTOR ENGAGE (the rotor winds up) → ready
 *   skip       Santa's sleigh and the T-Pose Harrison have no battery to switch on: they start as on Normal.
 *
 * QUICK START on the card does the whole flow by itself in about five
 * seconds (the switches one after another, then every engine together on a
 * short spool), for anybody who just wants to fly.
 *
 * A step is DONE from the aeroplane's own state (aircraft/power.js `p`, the
 * lamps, the parking brake), never from a button having been pressed, so the
 * card can never disagree with the switches.
 */

import { classOf } from './rules.js';

/** The real-ish times of a cold start (s). A turbine's spool from the start switch to stable idle. */
export const SPOOL = Object.freeze({ airliner: 36, quad: 30, many: 22, fighter: 20, heli: 22, light: 2.4 });
/** The APU (an airliner's) and the JFS (a fighter's): from START to AVAIL. */
export const APU_S = Object.freeze({ airliner: 24, fighter: 9 });
/** Quick Start: the gap between one switch and the next, and the engines' (and the APU's) short spool (s). */
export const QUICK = Object.freeze({ gap: 0.35, spool: 2.2, apu: 0.7 });
/** A rotor counts as engaged and up to speed at this share of its governed speed. */
export const ROTOR_UP = 0.95;
/** The types with no start-up at all (no battery on a sleigh). */
export const SKIP_IDS = Object.freeze(['sleigh', 'tpose']);

/** Spawn kinds that are a parking place (features/spawns.js `r.kind`). The runway, the strip, the water and the air are not. */
export const PARKED_KINDS = Object.freeze(['stand', 'hangar', 'apron', 'base', 'pad']);

/**
 * Which flow this aeroplane has. `type` is the roster entry (aircraft/types.js), `spec` the flight spec,
 * `kind` aircraft/power.js startKind().
 */
export function flowClass(type, spec = {}, kind = 'piston') {
  const id = type && type.id;
  if (id && SKIP_IDS.includes(id)) return 'skip';
  const cls = classOf(spec || {}, type || {});
  if (cls === 'sleigh') return 'skip';
  if (kind === 'rotor' || cls === 'rotor') return 'heli';
  if (kind === 'piston') return 'light';
  return cls === 'fighter' ? 'fighter' : 'airliner';
}

/** The spool for this class and engine count. */
export function spoolFor(flow, n = 1) {
  if (flow === 'airliner') return n >= 6 ? SPOOL.many : n >= 3 ? SPOOL.quad : SPOOL.airliner;
  return SPOOL[flow] || SPOOL.light;
}

/**
 * Should this start be cold and dark? Pure: every input is a plain value.
 *   realistic   the Realistic difficulty (or the SYSTEMS panel's own REALISTIC START, on any difficulty)
 *   setting     Settings → "Realistic: start parked cold and dark" (default ON)
 *   flow        flowClass()
 *   onGround, speed (m/s), onRunway, crashed, airborneStart
 *   engineOn    how the spawn left the engine
 *   spawnKind   the Free Flight spawn's kind this flight (features/spawns.js), or null
 * A parked start is an engine-off one on the ground, stopped, off any runway; or a Free Flight spawn on
 * one of PARKED_KINDS (the apron, the flight line and the pads start with the engine running on Normal).
 */
export function shouldStartCold({ realistic = false, setting = true, flow = 'light', onGround = true, speed = 0, onRunway = false, crashed = false, airborneStart = false, engineOn = false, spawnKind = null } = {}) {
  if (!realistic || !setting || flow === 'skip') return false;
  if (!onGround || airborneStart || crashed || speed >= 1) return false;
  if (spawnKind && PARKED_KINDS.includes(spawnKind)) return true;
  if (spawnKind) return false; // the runway, the strip, the water, the air: unchanged
  return !engineOn && !onRunway;
}

/**
 * The fresh power state's cold extras for this flow: the real times, the APU's BLEED/GEN switch, the avionics
 * master, the canopy and the rotor brake. Mutates and returns `p` (aircraft/power.js freshPower(kind, n, false)).
 */
export function makeCold(p, flow) {
  p.cold = true;
  p.flow = flow;
  p.spoolS = spoolFor(flow, p.n);
  p.apu = 'off';
  p.apuT = 0;
  if (flow === 'airliner') {
    p.apuS = APU_S.airliner;
    p.apuGen = false;
  } else if (flow === 'fighter') {
    p.apuS = APU_S.fighter;
    p.canopy = false;
  } else if (flow === 'light') {
    p.avionics = false;
  } else if (flow === 'heli') {
    p.rotorOn = false;
  }
  return p;
}

/** The engines' start order: the highest number first (engine 2 then 1 on a twin, 4-3-2-1 on a four). */
export function engineOrder(n) {
  return Array.from({ length: n }, (_, i) => n - 1 - i);
}

const engName = (n, i) => (n > 1 ? `ENGINE ${i + 1}` : 'ENGINE');

/**
 * The checklist for a flow: [{ id, label, sub, act, wait }]. `act` is what the step's button does (the
 * game's side, features/aircraft-power.js doStep), `wait` a step that finishes by itself once begun.
 */
export function flowFor(flow, n = 1) {
  const S = [];
  const add = (id, label, sub, act, extra = {}) => S.push({ id, label, sub, act, ...extra });
  if (flow === 'light') {
    add('master', 'MASTER ON', 'the battery and the alternator', 'master');
    add('beacon', 'BEACON ON', 'the red light: an engine is about to start', 'beacon');
    add('fuel', 'FUEL PUMP ON · MIXTURE RICH · PRIME', 'fuel to the engine', 'fuel');
    add('start', 'MAGS BOTH · STARTER', 'clear prop! — crank it', 'starter');
    add('run', 'ENGINE RUNNING', 'oil pressure up, idle steady', null, { wait: true });
    add('avionics', 'AVIONICS ON', 'radios and screens', 'avionics');
  } else if (flow === 'airliner' || flow === 'fighter') {
    const jet = flow === 'fighter';
    add('battery', 'BATTERY ON', 'the first power on board', 'battery');
    add('apu', jet ? 'JFS START' : 'APU START', jet ? 'the jet fuel starter — wait for it to run' : 'the small engine in the tail — wait for AVAIL', 'apu', { wait: true });
    if (!jet) {
      add('bleed', 'APU BLEED · APU GEN · FUEL PUMPS', 'air to turn the engines, power for the screens', 'bleed');
      add('beacon', 'BEACON ON', 'the red light: engines about to start', 'beacon');
    }
    for (const i of engineOrder(n)) add(`eng${i}`, jet ? `${engName(n, i)} CRANK` : `${engName(n, i)} START`, 'spools up to idle — wait for it', `eng${i}`, { wait: true, engine: i });
    if (jet) add('canopy', 'CANOPY CLOSED · LOCKED', 'generators online, JFS off', 'canopy');
    else add('gens', 'GENERATORS ON · APU OFF', 'the engines carry the power now', 'gens');
    add('brake', 'PARKING BRAKE OFF', 'ready to taxi', 'brake');
  } else if (flow === 'heli') {
    add('battery', 'BATTERY ON', 'the first power on board', 'battery');
    add('engine', 'ENGINE START', 'the engine spools up, the rotor still braked', 'engine', { wait: true });
    add('rotor', 'ROTOR ENGAGE', 'the rotor winds up to flying speed', 'rotor', { wait: true });
  }
  return S;
}

/**
 * Is each step done, from the state `s`:
 *   { p, beacon (the beacon lamp's switch is on), parkingBrake, engineOn, rotorNr }
 */
export function stepDone(step, s) {
  const p = s.p;
  if (!p) return false;
  const eng = (i) => p.eng[i] && p.eng[i].st;
  const allRun = p.eng.every((e) => e.st === 'run');
  switch (step.id) {
    case 'master': case 'battery': return !!p.battery;
    case 'beacon': return !!s.beacon || (allRun && s.engineOn);
    case 'fuel': return (!!p.fuel && !!p.mixture && p.primed > 0) || eng(0) !== 'off';
    case 'start': return eng(0) !== 'off';
    case 'run': return eng(0) === 'run' && !!s.engineOn;
    case 'avionics': return p.avionics !== false;
    case 'apu': return p.apu === 'on' || (allRun && p.gens);
    case 'bleed': return (p.apuGen !== false && !!p.pumps) || (allRun && p.gens);
    case 'gens': return !!p.gens && p.apu === 'off' && allRun;
    case 'canopy': return p.canopy !== false;
    case 'brake': return !s.parkingBrake;
    case 'engine': return eng(0) === 'run';
    case 'rotor': return p.rotorOn !== false && !!s.engineOn && (s.rotorNr == null ? true : s.rotorNr >= ROTOR_UP);
    default: {
      const m = /^eng(\d)$/.exec(step.id);
      return m ? eng(+m[1]) === 'run' : false;
    }
  }
}

/** Has this step begun and is now only waiting (an APU or an engine spooling, a rotor winding up)? */
export function stepBusy(step, s) {
  const p = s.p;
  if (!p || !step.wait) return false;
  if (step.id === 'apu') return p.apu === 'start';
  if (step.id === 'run') return p.eng[0] && p.eng[0].st !== 'off';
  if (step.id === 'engine') return p.eng[0] && p.eng[0].st === 'start';
  if (step.id === 'rotor') return p.rotorOn === true;
  if (step.engine != null) return p.eng[step.engine] && p.eng[step.engine].st === 'start';
  return false;
}

/** How far a busy step is, 0..1 (the APU's start, an engine's spool, the rotor's speed). */
export function stepProgress(step, s) {
  const p = s.p;
  if (!p) return 0;
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  if (step.id === 'apu') return p.apu === 'on' ? 1 : clamp01(p.apuT / (p.apuS || 1));
  const i = step.engine != null ? step.engine : step.id === 'run' || step.id === 'engine' ? 0 : -1;
  if (i >= 0 && p.eng[i]) return p.eng[i].st === 'run' ? 1 : p.eng[i].st === 'start' ? clamp01(p.eng[i].t / (p.spoolS || 1)) : 0;
  if (step.id === 'rotor') return clamp01((s.rotorNr || 0) / ROTOR_UP);
  return 0;
}

/**
 * The whole card as data: each step's state ('done' | 'now' | 'busy' | 'todo'), the index of the step to do now
 * (-1 when every one is done), and the progress of a busy one. Steps are in order: the first not-done is the
 * current one, whatever comes after it.
 */
export function cardState(flow, s) {
  const steps = flowFor(flow, s.p ? s.p.n : 1);
  let cur = -1;
  const rows = steps.map((st, i) => {
    const done = stepDone(st, s);
    let state = done ? 'done' : 'todo';
    if (!done && cur < 0) {
      cur = i;
      state = stepBusy(st, s) ? 'busy' : 'now';
    }
    return { ...st, state, progress: state === 'busy' ? stepProgress(st, s) : done ? 1 : 0 };
  });
  return { flow, rows, cur, done: cur < 0 };
}

/** The steady line under the checklist when power is asked for with no engine running: why nothing happens. */
export function noThrustWords(flow, next) {
  const what = flow === 'heli' ? 'the rotor is not turning' : 'no engine is running';
  return `No power yet — ${what}.${next ? ` Next: ${next}.` : ''}`;
}

/** "36 s" — a spool's length in the card's words. */
export const secs = (v) => `${Math.round(v)} s`;
