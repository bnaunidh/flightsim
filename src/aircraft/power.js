/**
 * The aeroplane's power and its engines, one by one — pure rules (no DOM,
 * no three.js). features/aircraft-power.js carries the state on the
 * aeroplane and applies it; features/systems-panel.js draws the switches;
 * tests/features/aircraft-power.mjs holds these in node.
 *
 * THREE KINDS OF START (startKind):
 *   piston   the light aeroplanes (a propeller and no reversers):
 *            MASTER → FUEL → MIXTURE rich → PRIMER → MAGS both → STARTER
 *   turbine  the airliners, the heavies, the jets:
 *            BATTERY → APU (or ground power) → FUEL PUMPS → each ENGINE in
 *            turn, spooling up → GENERATORS → the screens come on
 *   rotor    the helicopters: one ENGINE switch, as the I key has always been
 *
 * QUICK START is the default and stays one tap (and the I key): everything
 * on, the engines running. The flow above is optional — the "Realistic
 * start" setting, or simply working the switches.
 *
 * ENGINES. One switch per engine (the type's own count: the B-52's eight,
 * the 747's four, most airliners two, a light aeroplane one). Off is a real
 * shutdown: that engine's thrust spools away and the others push alone,
 * through the flight model's per-engine handling (features/damage-model.js
 * engineShare: the thrust share and the yaw arm). On again is a restart:
 * it needs fuel and, on a turbine, air to turn it (the APU, ground air, a
 * running engine's bleed, or the wind in the air), then spools up.
 */

/** Seconds a turbine takes from the start switch to idle; a piston's crank. */
export const TURBINE_START_S = 9;
export const PISTON_START_S = 1.8;
/** The APU's own start. */
export const APU_START_S = 7;
/** A shut-down engine's thrust fades with this time constant (s). */
export const SPOOL_DOWN_TAU = 1.6;
/** Airspeed that windmills a turbine fast enough to relight without the starter's air (m/s). */
export const WINDMILL_MS = 110;

/** Which start this type has. `type` is the types.js entry (shape.power) or a flight spec. */
export function startKind(type) {
  if (!type) return 'piston';
  const sh = type.shape || type;
  const pw = sh.power || type.power || {};
  if ((type.shape && type.shape.power && type.shape.power.rotor) || type.rotor || pw.rotor) return 'rotor';
  const rev = !!(type.reversers || (type.aero && type.aero.reversers) || type.hasReversers);
  return pw.kind === 'prop' && !rev ? 'piston' : 'turbine';
}

/** How many engines (1..8). */
export function engineCountOf(type) {
  const sh = type && (type.shape || type);
  const n = Math.round(+(sh && sh.power && sh.power.count) || 1);
  return Math.max(1, Math.min(8, n));
}

/** A fresh state: everything running (`running`), or cold and dark. */
export function freshPower(kind, n, running = true) {
  const r = !!running;
  return {
    kind, n,
    battery: r, ext: false, apu: 'off', apuT: 0, pumps: r, gens: r,
    fuel: r, mixture: r, mags: r, primed: r ? 3 : 0,
    yawComp: true,
    eng: Array.from({ length: n }, () => ({ on: r, st: r ? 'run' : 'off', t: 0, n: r ? 1 : 0 })),
  };
}

export const running = (p) => !!p && p.eng.some((e) => e.st === 'run');
export const startingIndex = (p) => (p ? p.eng.findIndex((e) => e.st === 'start') : -1);

/**
 * The electrical bus: 'ac' (a generator, the APU or ground power: the
 * screens work), 'batt' (the battery alone: lamps, no screens) or 'off'.
 * A piston's master switch is its whole bus; its alternator runs with it.
 */
export function bus(p) {
  if (!p) return 'ac';
  // A cold-and-dark helicopter (features/realism/cold-dark.js sets p.cold) has a battery like anything else.
  if (p.kind === 'rotor') return !p.cold || p.battery ? 'ac' : 'off';
  if (p.kind === 'piston') return p.battery ? 'ac' : 'off';
  if (p.ext || apuUp(p) || (p.gens && running(p))) return 'ac';
  return p.battery ? 'batt' : 'off';
}

/**
 * The APU is giving its air and power: running, and (a cold-and-dark airliner's flow) its BLEED and GEN switched
 * on. `apuGen` is only ever false on a cold start; everywhere else it is unset and the running APU is enough.
 */
export const apuUp = (p) => !!p && p.apu === 'on' && p.apuGen !== false;

/** This state's own times: a cold-and-dark start has real ones (p.spoolS, p.apuS); the rest the quick defaults. */
export const spoolOf = (p) => (p && p.spoolS) || (p && p.kind === 'turbine' ? TURBINE_START_S : PISTON_START_S);
export const apuTimeOf = (p) => (p && p.apuS) || APU_START_S;

/** Bleed air to turn a turbine: the APU, ground air, a running engine, or the wind. */
export function hasAir(p, ias = 0) {
  return !!p && (apuUp(p) || p.ext || running(p) || ias >= WINDMILL_MS);
}

/**
 * Why engine `i` will not start now, or null. `ctx`: { fuel, ias }.
 * Words a child can act on: which switch, and what to do with it.
 */
export function whyNotStart(p, i, ctx = {}) {
  if (!p || !p.eng[i]) return 'There is no such engine';
  if (!(ctx.fuel > 0)) return 'No fuel — call Ground Service to refuel';
  if (p.kind === 'piston') {
    if (!p.battery) return 'MASTER is off — switch it on first';
    if (!p.fuel) return 'FUEL is off — open the fuel valve';
    if (!p.mixture) return 'MIXTURE is at cut-off — set it RICH';
    if (!p.primed) return 'It will not catch cold — give it a PRIME first';
    if (!p.mags) return 'MAGS are off — set them to BOTH';
    return null;
  }
  if (p.kind === 'rotor') return p.cold && !p.battery ? 'No power — switch the BATTERY on first' : null;
  if (bus(p) === 'off') return 'No power — switch the BATTERY on first';
  if (!hasAir(p, ctx.ias)) {
    return p.apu === 'on' ? 'The APU is running but its BLEED is off — switch APU BLEED on' : 'No air to turn it — start the APU (or ask Ground Service for ground power)';
  }
  if (!p.pumps) return 'FUEL PUMPS are off — switch them on';
  const s = startingIndex(p);
  if (s >= 0 && s !== i) return `One at a time — engine ${s + 1} is still starting`;
  return null;
}

/** The next thing to do for a realistic start (the panel's "Next:" line), or null when all is running. */
export function nextStep(p, ctx = {}) {
  if (!p) return null;
  const all = p.eng.every((e) => e.st === 'run');
  if (p.kind === 'piston') {
    if (!p.battery) return 'MASTER on';
    if (!p.fuel) return 'FUEL on';
    if (!p.mixture) return 'MIXTURE rich';
    if (!p.primed) return 'PRIME the engine';
    if (!p.mags) return 'MAGS to BOTH';
    if (!all) return 'STARTER';
    return null;
  }
  if (p.kind === 'rotor') return all ? null : 'ENGINE start';
  if (!p.battery && bus(p) === 'off') return 'BATTERY on';
  if (!hasAir(p, ctx.ias) && !p.ext) return p.apu === 'start' ? 'APU starting…' : p.apu === 'on' ? 'APU BLEED on' : 'APU start (or ground power)';
  if (!p.pumps) return 'FUEL PUMPS on';
  const s = startingIndex(p);
  if (s >= 0) return `Engine ${s + 1} starting…`;
  const off = p.eng.findIndex((e) => e.st !== 'run');
  if (off >= 0) return `ENGINE ${off + 1} start`;
  if (!p.gens) return 'GENERATORS on';
  return null;
}

/** Switch engine i on (a start) or off (a shutdown). Returns null, or why it did not start. */
export function setEngine(p, i, on, ctx = {}) {
  const e = p && p.eng[i];
  if (!e) return 'There is no such engine';
  if (!on) {
    e.on = false;
    e.st = 'off';
    e.t = 0;
    return null;
  }
  if (e.st !== 'off') return null;
  const why = whyNotStart(p, i, ctx);
  if (why) return why;
  e.on = true;
  e.st = 'start';
  e.t = 0;
  if (p.kind === 'piston') p.primed = Math.max(0, p.primed - 1);
  return null;
}

/** Everything on and every engine starting together, done in `secs` (Quick Start: the I key's 1.8 s). */
export function quickStart(p, secs = PISTON_START_S) {
  if (!p) return p;
  Object.assign(p, { battery: true, pumps: true, gens: true, fuel: true, mixture: true, mags: true, primed: Math.max(1, p.primed) });
  if (p.apuGen === false) p.apuGen = true;
  if (p.avionics === false) p.avionics = true;
  const full = spoolOf(p);
  for (const e of p.eng) {
    if (e.st === 'run') continue;
    e.on = true;
    e.st = 'start';
    e.t = Math.max(0, full - secs);
  }
  return p;
}

/** Every engine off (the I key's stop, the fuel running out, a crash). */
export function allOff(p) {
  if (p) for (const e of p.eng) Object.assign(e, { on: false, st: 'off', t: 0 });
  return p;
}

/**
 * Time moves on. `ctx`: { fuel, ias }. Returns the engines that reached idle
 * this step (their indexes) and whether the APU came on.
 */
export function stepPower(p, dt, ctx = {}) {
  const out = { ran: [], apu: false, quit: [] };
  if (!p) return out;
  if (p.apu === 'start') {
    p.apuT += dt;
    if (!p.battery && !p.ext) p.apu = 'off';
    else if (p.apuT >= apuTimeOf(p)) {
      p.apu = 'on';
      out.apu = true;
    }
  }
  const full = spoolOf(p);
  p.eng.forEach((e, i) => {
    if (e.st === 'start') {
      e.t += dt;
      e.n = Math.max(e.n, Math.min(1, e.t / full) * 0.6);
      if (e.t >= full) {
        e.st = 'run';
        out.ran.push(i);
      }
    } else if (e.st === 'run') {
      e.n = Math.min(1, e.n + dt * 0.8);
      // A piston with its mixture cut or its mags off stops; no fuel stops anything.
      if (!(ctx.fuel > 0) || (p.kind === 'piston' && (!p.mixture || !p.mags || !p.fuel))) {
        e.st = 'off';
        e.on = false;
        out.quit.push(i);
      }
    } else {
      e.n *= Math.exp(-dt / SPOOL_DOWN_TAU);
      if (e.n < 0.01) e.n = 0;
    }
  });
  return out;
}

/** Each engine's share of its own thrust right now, 0..1 (run is all of it; a start gives nothing yet; a shutdown fades). */
export function runShares(p) {
  if (!p) return [];
  return p.eng.map((e) => (e.st === 'run' ? 1 : e.st === 'start' ? 0 : Math.min(1, e.n)));
}

/** The rudder trim's stops (of full rudder). */
export const YAW_TRIM_MAX = 0.6;
/**
 * YAW COMP: the rudder trim follows the sideslip and the yaw rate off (a 777's thrust asymmetry
 * compensation). `beta` rad (+ the sign physics.js's coordination feeds +rudder for), `yawRate`
 * rad/s (+ nose left, which +rudder opposes). Returns the new trim.
 */
export function yawCompStep(tac, beta, yawRate, dt) {
  const t = (+tac || 0) + ((+beta || 0) * 0.9 + (+yawRate || 0) * 0.6) * dt;
  return Math.max(-YAW_TRIM_MAX, Math.min(YAW_TRIM_MAX, t));
}
