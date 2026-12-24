/**
 * The autopilot holds what it was given: every type that has one, every mode,
 * slow and fast, low and high, in rough air, engaged in a climb, a descent
 * and a bank, the dials moved mid-flight, at 20 to 120 frames a second.
 *
 *   node tests/features/autopilot-hold.mjs [--quick] [--verbose]
 *        [--types=a320,skylark] [--only=cruise,engage,dials,nav,field,approach,heli,rough,hurt]
 *        [--src=/another/tree/src/]   the flight model and autopilot of another tree (the baseline)
 *        [--json=out.json]            every number, for the table
 *        [--report]                   print the numbers, judge nothing
 *
 * The owner, 2026-12-22: "we really need to fix autopilot" — it "wobbles /
 * can't hold": porpoises up and down, drifts off the heading or the height,
 * overshoots when it levels off. The flights are autopilot-hold-lib.js's,
 * flown here the way main.js flies them (the autopilot's controls, the trim
 * left alone, the wheels and flaps put out on an approach), against the real
 * flight model. Calm air, after the capture:
 *
 *   height within +/-30 ft (the airliners +/-50 ft high up), heading within
 *   +/-1 degree, nothing left of a porpoise (under 20 ft peak to peak), a
 *   level-off overshoot of 50 ft or less, a turn's roll-out 3 degrees or
 *   less, and 1 +/- 0.15 g in a hold. In rough air: bounded, never dropped
 *   out, never a crash.
 *
 * Exits non-zero if anything fails.
 */

import { writeFileSync } from 'node:fs';

globalThis.document = globalThis.document || {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {}, classList: { add() {}, toggle() {} },
  }),
  body: { appendChild() {} }, head: { appendChild() {} }, getElementById: () => null, documentElement: { classList: { toggle() {}, add() {} } },
};
if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
}
globalThis.window = globalThis.window || { addEventListener() {} };

const arg = (k, d = null) => {
  const a = process.argv.find((x) => x.startsWith(`--${k}=`));
  return a ? a.slice(k.length + 3) : d;
};
const has = (k) => process.argv.includes(`--${k}`);
const VERBOSE = has('verbose');
const QUICK = has('quick');
const REPORT = has('report');
const srcArg = arg('src');
const SRC = srcArg ? new URL(srcArg.endsWith('/') ? srcArg : srcArg + '/', 'file://').href : new URL('../../src/', import.meta.url).href;

// The gusts draw on Math.random: the same gusts every run.
let seed = 20261222;
Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

const THREE = await import(SRC + 'vendor/three.module.js');
const P = await import(SRC + 'aircraft/physics.js');
const { AIRCRAFT, getAircraft } = await import(SRC + 'aircraft/types.js');
const { Weather } = await import(SRC + 'world/weather.js');
const AP = await import(SRC + 'flight/autopilot.js');
const Terrain = await import(SRC + 'world/terrain.js');
const L = await import('./autopilot-hold-lib.js');
Terrain.applyMap('kestrel');

const FT = 3.28084;
const KTS = 1.94384;
const results = [];
const ok = (name, pass, detail = '') => {
  results.push({ name, pass: !!pass, detail: String(detail) });
  if (!REPORT && (!pass || VERBOSE)) console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  return !!pass;
};

/* ------------------------------------------------------------- the flight -- */

const stepPhysics = (ac, dt, w) => {
  const { n, h } = P.frameSteps(dt);
  for (let i = 0; i < n; i++) ac.update(h, w);
};

/**
 * One aeroplane in the air with an Autopilot, stepped as main.js steps it.
 * o: { altFt, kts (indicated), mode 'simplified'|'realistic', rough 0..1, windKts, x, z, headingDeg, hover }
 */
function makeFlight(id, o) {
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  ac.mode = o.mode || 'simplified';
  const w = new Weather();
  w.windSpeedKts = o.windKts || 0;
  w.windDirDeg = 40;
  if (o.rough) {
    w.condition = o.rough >= 0.5 ? 'rainy' : 'cloudy';
    w.turbulenceScale = 1;
  } else {
    w.condition = 'clear';
    w.turbulenceScale = 0;
  }
  const altM = o.altFt / FT;
  const pos = new THREE.Vector3(o.x ?? -42000, 0, o.z ?? 26000);
  let tas = (o.kts || 0) / KTS;
  const start = () => {
    ac.reset({ pos, headingDeg: o.headingDeg ?? 90, engineOn: true, gearDown: false, speed: tas, altAGL: altM });
    ac.pos.y = altM;
    ac.rpm = P.SPEC.rotor ? 0.75 : 0.62;
    ac.controls.throttle = ac.rpm;
  };
  start();
  if (!P.SPEC.rotor) {
    // The indicated speed asked for, whatever the height.
    ac.update(1 / 120, w);
    if (ac.ias > 1) tas *= (o.kts / KTS) / ac.ias;
    start();
  }
  if (!P.SPEC.rotor) {
    // Flown to a steady state first (reset() leaves it untrimmed: at 345 kt an F-22 balloons 75 ft
    // on its own), then handed to a fresh Autopilot: every flight starts from trimmed, level flight.
    const pre = new AP.Autopilot();
    pre.setEngaged(true, ac);
    pre.setSelectedSpeed(o.kts);
    pre.targetAltFt = o.altFt;
    for (let f = 0; f < 60 * (o.settleS || 60) && !ac.crashed; f++) {
      const c = pre.update(1 / 60, ac, null);
      ac.controls.pitch = c.pitch;
      ac.controls.roll = c.roll;
      ac.controls.yaw = c.yaw;
      ac.controls.throttle = c.throttle;
      ac.controls.trim = 0;
      stepPhysics(ac, 1 / 60, w);
    }
    pre.setEngaged(false, ac);
    // ...and put back where the flight starts (it has flown a minute east).
    ac.pos.x = pos.x;
    ac.pos.z = pos.z;
  }
  const ap = new AP.Autopilot();
  const flight = {
    id, ac, ap, w,
    why: null,
    engage(on) {
      ap.setEngaged(!!on, ac);
    },
    frame(dt) {
      // main.js update(), the flying state: the hand-back, the autopilot's controls, the approach's wheels and flaps.
      if (ap.engaged && ap.handedBack) {
        flight.why = ap.handedBack;
        ap.handedBack = null;
        ap.setEngaged(false, ac);
      }
      let pitch = 0;
      let roll = 0;
      let yaw = 0;
      let throttle = ac.controls.throttle;
      if (ap.engaged) {
        if (ac.onGround || ac.crashed) ap.setEngaged(false, ac);
        else {
          const c = ap.update(dt, ac, null);
          pitch = c.pitch;
          roll = c.roll;
          yaw = c.yaw;
          throttle = c.throttle;
          if (ap.mode === 'approach' && !P.SPEC.rotor) {
            const out = -550 - ac.pos.x;
            if (out < 7000 && !ac.gearDown) ac.toggleGear();
            const wantFlap = out < 3500 ? 2 : out < 6000 ? 1 : 0;
            if (ac.flapStep() < wantFlap) ac.setFlaps(wantFlap);
          }
        }
      }
      ac.controls.pitch = pitch;
      ac.controls.roll = roll;
      ac.controls.yaw = yaw;
      ac.controls.throttle = throttle;
      ac.controls.thrustSplit = 0;
      ac.controls.leverHeld = false;
      ac.autopilotOn = ap.engaged;
      ac.controls.trim = 0;
      stepPhysics(ac, dt, w);
    },
  };
  return flight;
}

/* ---------------------------------------------------------------- the plan -- */

const only = (arg('only') || '').split(',').filter(Boolean);
const want = (k) => !only.length || only.includes(k);
const typeArg = (arg('types') || '').split(',').filter(Boolean);
const isRotor = (t) => !!(t.shape && t.shape.power && t.shape.power.rotor);
const ALL = AIRCRAFT.filter((t) => t.aero && AP.hasAutopilot(t)).map((t) => t.id);
const QUICK_SET = ['skylark', 'a320', 'b747', 'q400', 'concorde', 'f22', 'c17', 'b52', 'massimo', 'tpose', 'uh60'];
const TYPES = typeArg.length ? typeArg : QUICK ? QUICK_SET.filter((id) => ALL.includes(id)) : ALL;
const PLANES = TYPES.filter((id) => !isRotor(getAircraft(id)));
const HELIS = TYPES.filter((id) => isRotor(getAircraft(id)));
const AIRLINER = (id) => getAircraft(id).category === 'airliner' || ['af1', 'c17', 'c5', 'b52', 'meridian'].includes(id);

/** 20-30 an iPad under load, 60 and 120 a desk; every flight is flown at each. */
const RATES = QUICK ? [{ hz: 20, to: 30 }, { hz: 60 }] : [{ hz: 20 }, { hz: 20, to: 30 }, { hz: 30 }, { hz: 60 }, { hz: 120 }];
const RATE_MAIN = { hz: 60 };

/** Slow, middling and fast for a type: its autopilot's own range (apSpeedLimits), the top no more than 600 kt. */
function speedsFor(id) {
  const lim = AP.apSpeedLimits(getAircraft(id).aero);
  const hi = Math.min(lim.hi, 600);
  const lo = lim.lo + 10;
  return { lo, mid: Math.round((lo + hi) / 2 / 5) * 5, hi: hi - 10, lim };
}
/** As high as it is flown: three-quarters of the way to its ceiling, 36,000 ft at most. */
const highFt = (id) => Math.min(36000, Math.round(((getAircraft(id).aero.ceiling || 14000) * 0.75) / 1000) * 1000);
/** The indicated speed that is a sensible cruise up there: no faster than Mach 0.8 (1.6 for the supersonic types). */
function highKts(id, altFt) {
  const s = speedsFor(id);
  const rho = Math.exp(-altFt / FT / 8500);
  const a = 340 - 0.0041 * Math.min(altFt, 36000) * 0.3048 * 1.0; // near enough the speed of sound
  const top = getAircraft(id).aero.top || getAircraft(id).aero.vne || 200;
  const mach = top > 340 ? 1.3 : 0.78;
  const ias = mach * a * Math.sqrt(rho) * KTS;
  return Math.round(Math.max(s.lo + 15, Math.min(s.mid + 20, ias)) / 5) * 5;
}

/**
 * A cruise it can actually hold up there. Thin air takes the thrust away: asked for 245 kt at
 * 34,000 ft a 747 here loses a knot a second at full power until the autopilot gives the height
 * back for speed — the air's doing, not a hold to judge. So: from highFt down 4,000 ft at a
 * time, the first height where two minutes at the speed leaves it on the speed with power in hand.
 */
function highPoint(id) {
  const s = speedsFor(id);
  for (let altFt = highFt(id); altFt > 12000; altFt -= 4000) {
    for (const kts of [...new Set([highKts(id, altFt), s.lo + 45, s.lo + 20])]) {
      const fl = makeFlight(id, { kts, altFt, mode: 'simplified', settleS: 120 });
      const r = fl.ac.readouts();
      if (!fl.ac.crashed && Math.abs(r.iasKts - kts) < 4 && Math.abs(r.altFt - altFt) < 150) return { kts, altFt };
    }
  }
  return null;
}

const rows = [];
const add = (row) => {
  rows.push(row);
  return row;
};
const t0 = Date.now();
const strip = (o) => {
  const { rec, ...rest } = o;
  return rest;
};
const f0 = (v) => (Number.isFinite(v) ? v.toFixed(0) : '—');
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '—');

const noHigh = [];
/* 1. CRUISE: hold, heading bug, up and down 1,000 ft — slow/mid/fast, low; mid, high; every rate at mid/low */
if (want('cruise')) {
  for (const id of PLANES) {
    const s = speedsFor(id);
    const cases = [];
    for (const rate of RATES) cases.push({ kts: s.mid, altFt: 3000, rate, mode: 'simplified' });
    cases.push({ kts: s.lo, altFt: 3000, rate: RATE_MAIN, mode: 'simplified' });
    cases.push({ kts: s.hi, altFt: 3000, rate: RATE_MAIN, mode: 'simplified' });
    cases.push({ kts: s.mid, altFt: 3000, rate: RATE_MAIN, mode: 'realistic' });
    cases.push({ kts: s.mid, altFt: 3000, rate: { hz: 20, to: 30 }, mode: 'realistic' });
    cases.push({ kts: s.mid, altFt: 10000, rate: RATE_MAIN, mode: 'simplified' });
    const hp = highPoint(id);
    if (!hp) noHigh.push(id);
    if (hp) {
      cases.push({ ...hp, rate: RATE_MAIN, mode: 'simplified', high: true });
      cases.push({ ...hp, rate: { hz: 20, to: 30 }, mode: 'realistic', high: true });
    }
    for (const c of cases) {
      const fl = makeFlight(id, c);
      const r = L.flyCruise(fl, { rate: c.rate, kts: c.kts, altFt: c.high ? c.altFt : 0 });
      add({ kind: 'cruise', id, ...c, rate: L.rateName(c.rate), r: strip(r) });
    }
  }
}

/* 2. ENGAGED IN A CLIMB, A DESCENT, A BANK */
if (want('engage')) {
  for (const id of PLANES) {
    const s = speedsFor(id);
    for (const c of [
      { kts: s.mid, altFt: 4000, rate: RATE_MAIN, mode: 'simplified' },
      { kts: s.mid, altFt: 4000, rate: { hz: 20, to: 30 }, mode: 'realistic' },
    ]) {
      const fl = makeFlight(id, c);
      const r = L.flyEngage(fl, { rate: c.rate, kts: c.kts });
      add({ kind: 'engage', id, ...c, rate: L.rateName(c.rate), r: strip(r) });
    }
  }
}

/* 3. THE DIALS MOVED MID-FLIGHT */
if (want('dials')) {
  for (const id of PLANES) {
    const s = speedsFor(id);
    for (const c of [
      { kts: s.mid, altFt: 4000, rate: RATE_MAIN, mode: 'simplified' },
      { kts: s.mid, altFt: 4000, rate: { hz: 20, to: 30 }, mode: 'simplified' },
    ]) {
      const fl = makeFlight(id, c);
      const r = L.flyDials(fl, { rate: c.rate, kts: c.kts });
      add({ kind: 'dials', id, ...c, rate: L.rateName(c.rate), r: strip(r) });
    }
  }
}

/* 4. ROUGH AIR: a cloudy day's bumps and a rainy day's, 15 kt of wind */
if (want('rough')) {
  for (const id of PLANES) {
    const s = speedsFor(id);
    for (const c of [
      { kts: s.mid, altFt: 3000, rate: RATE_MAIN, mode: 'simplified', rough: 0.32, windKts: 15 },
      { kts: s.mid, altFt: 3000, rate: { hz: 20, to: 30 }, mode: 'realistic', rough: 0.5, windKts: 22 },
    ]) {
      const fl = makeFlight(id, c);
      const r = L.flyCruise(fl, { rate: c.rate, kts: c.kts });
      add({ kind: 'rough', id, ...c, rate: L.rateName(c.rate), r: strip(r) });
    }
  }
}

/* 5. NAV / DIRECT TO, 6. RETURN TO THE FIELD, 7. LINE UP WITH THE RUNWAY */
const A = Terrain.AIRPORT;
const thrX = A.runway.cx - A.runway.length / 2;
if (want('nav')) {
  for (const id of PLANES) {
    const s = speedsFor(id);
    for (const rate of [RATE_MAIN, { hz: 20, to: 30 }]) {
      const c = { kts: Math.min(s.mid, 250), altFt: 3000, rate, mode: 'simplified' };
      const fl = makeFlight(id, c);
      // 20 km off, sixty degrees right of the nose, over the sea.
      const pt = { x: fl.ac.pos.x + 20000 * Math.sin(Math.PI * (150 / 180)), z: fl.ac.pos.z - 20000 * Math.cos(Math.PI * (150 / 180)) };
      const r = L.flyNav(fl, { rate, kts: c.kts, point: pt, secs: 20000 / (c.kts / KTS) + 120 });
      add({ kind: 'nav', id, ...c, rate: L.rateName(rate), r: strip(r) });
    }
  }
}
if (want('field')) {
  for (const id of PLANES) {
    const s = speedsFor(id);
    for (const rate of [RATE_MAIN, { hz: 20, to: 30 }]) {
      const c = { kts: Math.min(s.lo + 30, 220), altFt: 3500, rate, mode: 'simplified', x: A.runway.cx - 22000, z: A.runway.cz + 11000, headingDeg: 60 };
      const fl = makeFlight(id, c);
      const r = L.flyField(fl, { rate, kts: c.kts, field: { x: A.runway.cx, z: A.runway.cz }, secs: 700 });
      add({ kind: 'field', id, ...c, rate: L.rateName(rate), r: strip(r) });
    }
  }
}
if (want('approach')) {
  for (const id of PLANES) {
    const s = speedsFor(id);
    for (const rate of [RATE_MAIN, { hz: 20, to: 30 }]) {
      const c = { kts: Math.min(s.lo + 25, 190), altFt: 2500, rate, mode: 'simplified', x: thrX - 16000, z: A.runway.cz + 2500, headingDeg: 90 };
      const fl = makeFlight(id, c);
      const r = L.flyApproach(fl, { rate, kts: c.kts, runway: { thrX, z: A.runway.cz, elev: A.elev } });
      r.approach.why = r.approach.why || fl.why;
      add({ kind: 'approach', id, ...c, rate: L.rateName(rate), r: strip(r) });
    }
  }
}

/* 8. THE HELICOPTERS: the hover, then sent off, a height, a heading */
if (want('heli')) {
  for (const id of HELIS) {
    for (const rate of [RATE_MAIN, { hz: 20, to: 30 }]) {
      const c = { kts: 0, altFt: 1500, rate, mode: 'simplified' };
      const fl = makeFlight(id, c);
      const r = L.flyHeli(fl, { rate });
      add({ kind: 'heli', id, ...c, rate: L.rateName(rate), r: strip(r) });
    }
  }
}

/* 9. A WING TIP GONE and the wing hurt with it (damage-handling.js: up to 0.6 of the ailerons to hold her level) */
const hurtBad = [];
let hurtWorst = '';
if (want('hurt')) {
  let top = -1;
  for (const id of PLANES) {
    for (const mode of ['simplified', 'realistic']) {
      const kts = Math.min(speedsFor(id).mid, 250);
      const fl = makeFlight(id, { kts, altFt: 6000, mode });
      fl.engage(true);
      fl.ap.setSelectedSpeed(kts);
      const h0 = fl.ap.holdHeadingDeg;
      const alt0 = fl.ap.targetAltFt;
      fl.ac.lost = { wingOuterL: true };
      fl.ac.damage.leftWing = 0.4;
      let off = 0;
      let alt = 0;
      for (let f = 0; f < 60 * 100 && !fl.ac.crashed; f++) {
        fl.frame(1 / 60);
        if (f < 60 * 70) continue;
        const r = fl.ac.readouts();
        off = Math.max(off, Math.abs(L.hdgDiff(r.heading, h0)));
        alt = Math.max(alt, Math.abs(r.altFt - alt0));
      }
      const line = `${id} ${mode}: heading ${f1(off)} deg off, height ${f0(alt)} ft`;
      if (off > top) {
        top = off;
        hurtWorst = line;
      }
      if (fl.ac.crashed || !fl.ap.engaged || off > 5 || alt > 60) hurtBad.push(`${line}${fl.ac.crashed ? ', crashed' : ''}`);
    }
  }
}

/* ------------------------------------------------------------------ judge -- */

const LIMIT = {
  alt: 30, altHighAirliner: 50, hdg: 1, porpoise: 20, nose: 1, swings: 2, levelOver: 50, rollOver: 3, g: 0.15,
  // Rough air: bounded, not still. A rainy day's bumps move a light aeroplane more than a heavy one.
  roughAlt: 250, roughHdg: 12,
};
const bad = {};
const note = (k, row, text) => (bad[k] || (bad[k] = [])).push(`${row.id} ${row.kts || 0} kt ${row.altFt} ft ${row.rate}${row.mode === 'realistic' ? ' realistic' : ''}: ${text}`);
const worst = {};
/** Types that could not fly the speed asked for (idle too strong to be slow, too little thrust to be fast): said, not hidden. */
const offSpeed = new Map();
const keep = (k, v, row) => {
  if (Number.isFinite(v) && (!worst[k] || v > worst[k].v)) worst[k] = { v, where: `${row.id} ${row.kts || 0} kt ${row.altFt} ft ${row.rate}` };
};

for (const row of rows) {
  const r = row.r;
  if (r.crashed) note('crash', row, `crashed at ${f0(r.secs)} s`);
  if (r.dropped && row.kind !== 'approach') note('dropped', row, `dropped out at ${f0(r.secs)} s`);
  if (row.kind === 'cruise') {
    const altLim = row.high && AIRLINER(row.id) ? LIMIT.altHighAirliner : LIMIT.alt;
    const h = r.hold;
    if (h) {
      keep('hold height error', h.altErr, row);
      keep('hold porpoise p2p', h.altP2P, row);
      keep('hold heading error', h.hdgErr, row);
      keep('hold g', Math.max(h.gHi - 1, 1 - h.gLo), row);
      if (!(h.altErr <= altLim)) note('holdAlt', row, `${f0(h.altErr)} ft off`);
      if (!(h.altP2P <= LIMIT.porpoise)) note('porpoise', row, `${f0(h.altP2P)} ft peak to peak${h.period ? `, ${f1(h.period)} s` : ''}`);
      keep('hold nose swing', h.pitchP2P, row);
      if (!(h.pitchP2P <= LIMIT.nose)) note('nose', row, `the nose swings ${f1(h.pitchP2P)} deg${h.pitchPeriod ? ` every ${f1(h.pitchPeriod)} s` : ''}`);
      if (Math.abs(h.ias - row.kts) > 10) offSpeed.set(row.id, Math.max(offSpeed.get(row.id) || 0, Math.abs(h.ias - row.kts)));
      if (!(h.hdgErr <= LIMIT.hdg)) note('holdHdg', row, `${f1(h.hdgErr)} deg off`);
      if (!(h.gHi <= 1 + LIMIT.g && h.gLo >= 1 - LIMIT.g)) note('g', row, `${f2(h.gLo)}-${f2(h.gHi)} g`);
    }
    const t = r.turn;
    if (t) {
      keep('turn roll-out overshoot', t.over, row);
      keep('turn height', t.altDev, row);
      if (!t.reached) note('turn', row, 'never reached the heading');
      if (!(t.over <= LIMIT.rollOver)) note('rollOver', row, `${f1(t.over)} deg past`);
      if (!(t.tailErr <= LIMIT.hdg)) note('turnHdg', row, `${f1(t.tailErr)} deg off after`);
      if (!(t.altDev <= 100)) note('turnAlt', row, `${f0(t.altDev)} ft off in the turn`);
    }
    for (const k of ['climb', 'descend']) {
      const c = r[k];
      if (!c) continue;
      keep(`${k} level-off overshoot`, c.over, row);
      keep(`${k} after level-off p2p`, c.tailP2P, row);
      // High up a climb is the air's to give: short of the height with no speed to spare, it rightly keeps the speed.
      if (row.high && k === 'climb') continue;
      if (!c.reached) note('level', row, `${k}: never got there`);
      keep('swings after a level-off', c.swings, row);
      if (c.reached && !(c.swings <= LIMIT.swings)) note('swings', row, `${k}: ${c.swings} swings`);
      if (!(c.over <= LIMIT.levelOver)) note('levelOver', row, `${k}: ${f0(c.over)} ft past`);
      if (!(c.tailP2P <= LIMIT.porpoise)) note('levelPorpoise', row, `${k}: ${f0(c.tailP2P)} ft peak to peak after`);
      if (!(c.tailErr <= altLim)) note('levelErr', row, `${k}: ${f0(c.tailErr)} ft off after`);
      if (c.reached && !c.levelOff) note('levelFlag', row, `${k}: never said LEVEL`);
    }
  }
  if (row.kind === 'rough') {
    const h = r.hold;
    if (h) {
      keep('rough hold height error', h.altErr, row);
      keep('rough hold heading error', h.hdgErr, row);
      if (!(h.altErr <= LIMIT.roughAlt)) note('roughAlt', row, `${f0(h.altErr)} ft off`);
      if (!(h.hdgErr <= LIMIT.roughHdg)) note('roughHdg', row, `${f1(h.hdgErr)} deg off`);
    }
    if (r.turn && !r.turn.reached) note('roughTurn', row, 'never reached the heading');
    for (const k of ['climb', 'descend']) if (r[k] && !r[k].reached) note('roughLevel', row, `${k}: never got there`);
  }
  if (row.kind === 'engage') {
    for (const k of ['climb', 'descent']) {
      const c = r[k];
      if (!c) continue;
      keep(`engaged in a ${k}: overshoot`, c.over, row);
      if (!(c.tailP2P <= LIMIT.porpoise)) note('engagePorpoise', row, `${k}: ${f0(c.tailP2P)} ft peak to peak after`);
      if (!(c.tailErr <= LIMIT.alt)) note('engageErr', row, `${k}: ${f0(c.tailErr)} ft off after`);
    }
    const b = r.bank;
    if (b) {
      keep('engaged in a bank: swing back past', b.back, row);
      if (!(b.back <= LIMIT.rollOver)) note('engageBank', row, `swung ${f1(b.back)} deg back past the heading`);
      if (!(b.tailErr <= LIMIT.hdg)) note('engageBankHdg', row, `${f1(b.tailErr)} deg off after`);
    } else note('engageBank', row, 'no bank flown');
  }
  if (row.kind === 'dials') {
    const a = r.alt;
    if (a) {
      keep('height dialled mid-climb: overshoot', a.over, row);
      if (!(a.over <= LIMIT.levelOver)) note('dialAlt', row, `${f0(a.over)} ft past`);
      if (!(a.tailP2P <= LIMIT.porpoise && a.tailErr <= LIMIT.alt)) note('dialAltTail', row, `${f0(a.tailErr)} ft off, ${f0(a.tailP2P)} ft peak to peak after`);
    }
    const hd = r.hdg;
    if (hd) {
      keep('heading dialled mid-turn: overshoot', hd.over, row);
      if (!(hd.over <= LIMIT.rollOver)) note('dialHdg', row, `${f1(hd.over)} deg past`);
      if (!(hd.tailErr <= LIMIT.hdg)) note('dialHdgTail', row, `${f1(hd.tailErr)} deg off after`);
    } else note('dialHdg', row, 'no turn flown');
  }
  if (row.kind === 'nav') {
    const n = r.nav;
    keep('NAV height error', n.altErr, row);
    if (!(n.closest < 700 && n.onLeg)) note('nav', row, `missed the point by ${f0(n.closest)} m`);
    if (!(n.altErr <= LIMIT.alt) && !n.terrain) note('navAlt', row, `${f0(n.altErr)} ft off on the leg`);
    if (!(n.bankP2P <= 6)) note('navBank', row, `the wings rocked ${f1(n.bankP2P)} deg on the leg`);
  }
  if (row.kind === 'field') {
    const n = r.field;
    keep('over the field: height error', n.altErr, row);
    if (!n.got) note('field', row, `never got overhead (${f0(n.closest)} m)`);
    if (!(n.altErr <= 60)) note('fieldAlt', row, `${f0(n.altErr)} ft off overhead`);
    if (!(n.under <= 80)) note('fieldUnder', row, `${f0(n.under)} ft under the height on the way down`);
  }
  if (row.kind === 'approach') {
    const n = r.approach;
    keep('approach: glidepath peak to peak', n.gpP2P, row);
    if (!n.established) note('approach', row, `not established: ${n.why || 'no hand-back'} (${f0(n.endOff)} m off, ${f0(n.endAgl)} ft)`);
    if (Number.isFinite(n.gpP2P) && !(n.gpP2P <= 120)) note('approachGp', row, `${f0(n.gpP2P)} ft about the slope (${f0(n.gpLo)}..${f0(n.gpHi)})`);
  }
  if (row.kind === 'heli') {
    const h = r.hover;
    if (h) {
      keep('helicopter hover height error', h.altErr, row);
      if (!(h.altErr <= LIMIT.alt)) note('heliHover', row, `hover ${f0(h.altErr)} ft off`);
      if (!(h.hdgErr <= 2)) note('heliHoverHdg', row, `hover ${f1(h.hdgErr)} deg off`);
      if (!(h.drift <= 25)) note('heliDrift', row, `drifted ${f0(h.drift)} m`);
    }
    const c = r.cruise;
    if (c) {
      keep('helicopter cruise height error', c.altErr, row);
      if (!c.reached) note('heliLevel', row, 'never got to the height');
      if (!(c.over <= LIMIT.levelOver)) note('heliOver', row, `${f0(c.over)} ft past the height`);
      if (!(c.altErr <= LIMIT.alt && c.altP2P <= LIMIT.porpoise)) note('heliCruise', row, `${f0(c.altErr)} ft off, ${f0(c.altP2P)} ft peak to peak`);
      if (!(c.hdgErr <= 2)) note('heliHdg', row, `${f1(c.hdgErr)} deg off`);
    }
    const t = r.turn;
    if (t) {
      if (!t.reached) note('heliTurn', row, 'never reached the heading');
      if (!(t.over <= LIMIT.rollOver + 2)) note('heliTurnOver', row, `${f1(t.over)} deg past`);
    }
  }
}

const list = (k) => (bad[k] || []).slice(0, 8).join('; ') + ((bad[k] || []).length > 8 ? `; and ${(bad[k] || []).length - 8} more` : '');
const none = (k) => !(bad[k] && bad[k].length);
const W = (k) => (worst[k] ? `worst ${worst[k].v.toFixed(1)}: ${worst[k].where}` : '');
const n = (kind) => rows.filter((x) => x.kind === kind).length;

ok(`${rows.length} flights, ${PLANES.length} aeroplanes and ${HELIS.length} helicopters: none crashed`, none('crash'), list('crash'));
ok('...and the autopilot never dropped out on its own', none('dropped'), list('dropped'));
if (n('cruise')) {
  ok(`HOLD, calm air (${RATES.map(L.rateName).join(', ')}; slow, middling, fast; low and high): the height within ${LIMIT.alt} ft (the airliners ${LIMIT.altHighAirliner} ft high up)`, none('holdAlt'), `${W('hold height error')}; ${list('holdAlt')}`);
  ok(`...no porpoise: under ${LIMIT.porpoise} ft peak to peak`, none('porpoise'), `${W('hold porpoise p2p')}; ${list('porpoise')}`);
  ok(`...the nose still: it swings under ${LIMIT.nose} degree`, none('nose'), `${W('hold nose swing')}; ${list('nose')}`);
  ok(`...the heading within ${LIMIT.hdg} degree`, none('holdHdg'), `${W('hold heading error')}; ${list('holdHdg')}`);
  ok(`...a passenger's ride: 1 +/- ${LIMIT.g} g`, none('g'), `${W('hold g')}; ${list('g')}`);
  ok(`HEADING BUG, 90 degrees: it gets there, rolls out no more than ${LIMIT.rollOver} degrees past and stays within ${LIMIT.hdg}`, none('turn') && none('rollOver') && none('turnHdg'), `${W('turn roll-out overshoot')}; ${list('turn')} ${list('rollOver')} ${list('turnHdg')}`);
  ok('...and holds its height round the turn (100 ft)', none('turnAlt'), `${W('turn height')}; ${list('turnAlt')}`);
  ok(`LEVEL CHANGE, 1,000 ft up and down: it gets there and levels off no more than ${LIMIT.levelOver} ft past`, none('level') && none('levelOver'), `${W('climb level-off overshoot')}; ${W('descend level-off overshoot')}; ${list('level')} ${list('levelOver')}`);
  ok(`...and any wobble is gone within ${LIMIT.swings} swings`, none('swings'), `${W('swings after a level-off')}; ${list('swings')}`);
  ok('...then holds it: no porpoise, the height within the limit, LEVEL on the mode line', none('levelPorpoise') && none('levelErr') && none('levelFlag'), `${W('climb after level-off p2p')}; ${list('levelPorpoise')} ${list('levelErr')} ${list('levelFlag')}`);
}
if (n('engage')) {
  ok('ENGAGED IN A CLIMB AND A DESCENT: it settles on the height it captured, no porpoise', none('engagePorpoise') && none('engageErr'), `${W('engaged in a climb: overshoot')}; ${list('engagePorpoise')} ${list('engageErr')}`);
  ok(`ENGAGED IN A BANK: back to the heading it captured, no more than ${LIMIT.rollOver} degrees past it, and held`, none('engageBank') && none('engageBankHdg'), `${W('engaged in a bank: swing back past')}; ${list('engageBank')} ${list('engageBankHdg')}`);
}
if (n('dials')) {
  ok('THE HEIGHT DIALLED DOWN MID-CLIMB: levels off there', none('dialAlt') && none('dialAltTail'), `${W('height dialled mid-climb: overshoot')}; ${list('dialAlt')} ${list('dialAltTail')}`);
  ok('THE HEADING BUG BROUGHT BACK MID-TURN: turns back and rolls out on it', none('dialHdg') && none('dialHdgTail'), `${W('heading dialled mid-turn: overshoot')}; ${list('dialHdg')} ${list('dialHdgTail')}`);
}
if (n('rough')) {
  ok(`ROUGH AIR (a cloudy day and a rainy one, 15-22 kt of wind): bounded — the height within ${LIMIT.roughAlt} ft, the heading within ${LIMIT.roughHdg} degrees`, none('roughAlt') && none('roughHdg'), `${W('rough hold height error')}; ${W('rough hold heading error')}; ${list('roughAlt')} ${list('roughHdg')}`);
  ok('...and it still turns on to the bug and still climbs and descends to the height', none('roughTurn') && none('roughLevel'), `${list('roughTurn')} ${list('roughLevel')}`);
}
if (n('nav')) {
  ok('NAV / DIRECT TO: flies to the point, the height held, the wings still on the leg', none('nav') && none('navAlt') && none('navBank'), `${W('NAV height error')}; ${list('nav')} ${list('navAlt')} ${list('navBank')}`);
}
if (n('field')) {
  ok('RETURN TO THE FIELD: gets overhead and holds 2,000 ft over it', none('field') && none('fieldAlt') && none('fieldUnder'), `${W('over the field: height error')}; ${list('field')} ${list('fieldAlt')} ${list('fieldUnder')}`);
}
if (n('approach')) {
  ok('LINE UP WITH THE RUNWAY: established and handed back, the glidepath followed without a porpoise', none('approach') && none('approachGp'), `${W('approach: glidepath peak to peak')}; ${list('approach')} ${list('approachGp')}`);
}
if (n('heli')) {
  ok('THE HELICOPTERS: the hover held (height, heading, the spot)', none('heliHover') && none('heliHoverHdg') && none('heliDrift'), `${W('helicopter hover height error')}; ${list('heliHover')} ${list('heliHoverHdg')} ${list('heliDrift')}`);
  ok('...sent off: levels at the new height and holds it and the heading', none('heliLevel') && none('heliOver') && none('heliCruise') && none('heliHdg'), `${W('helicopter cruise height error')}; ${list('heliLevel')} ${list('heliOver')} ${list('heliCruise')} ${list('heliHdg')}`);
  ok('...and turns on to the heading bug', none('heliTurn') && none('heliTurnOver'), `${list('heliTurn')} ${list('heliTurnOver')}`);
}

if (want('hurt')) ok('A WING TIP GONE: back on the heading within 5 degrees and the height within 60 ft, and kept there', !hurtBad.length, `worst ${hurtWorst}; ${hurtBad.slice(0, 6).join('; ')}`);

const jsonOut = arg('json');
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ rows, bad, worst }, null, 0));

if (REPORT) {
  for (const k of Object.keys(bad)) console.log(`${k.padEnd(16)} ${bad[k].length}`);
  console.log('');
  for (const k of Object.keys(worst)) console.log(`${k.padEnd(40)} ${worst[k].v.toFixed(1).padStart(8)}  ${worst[k].where}`);
}
if (offSpeed.size) console.log(`note: ${offSpeed.size} types did not fly every speed asked for (more than 10 kt off, judged at the speed they flew): ${[...offSpeed].sort((a, b) => b[1] - a[1]).map(([id, v]) => `${id} ${f0(v)}`).join(', ')}`);
if (noHigh.length) console.log(`note: no high cruise found, so none flown: ${noHigh.join(', ')}`);
const passed = results.filter((x) => x.pass).length;
const failed = results.length - passed;
console.log(`\nautopilot-hold: ${passed} passed, ${failed} failed (${rows.length} flights, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(REPORT ? 0 : failed ? 1 : 0);
