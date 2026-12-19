/**
 * EASY AND NORMAL FLY EXACTLY AS THEY DID before Realistic mode grew its own
 * mechanics (features/realism.js): the rule of that work. Run with plain node:
 *
 *   node tests/features/realism-pin.mjs            check against the pinned numbers
 *   node tests/features/realism-pin.mjs --write    (re)write them: ONLY from a commit without the change
 *
 * A scripted flight (take-off roll, rotation, climb, a turn, flaps and gear,
 * a descent, the brakes on the ground) is flown in the flight model for a
 * light aeroplane, an airliner and a fighter, on Easy and on Normal, with the
 * realism feature loaded and stepped every frame as the game does. The state
 * (where it is, how fast, which way up, fuel, engine) every five seconds must
 * equal realism-pin.json to the last digit printed: those were written from
 * integrate/v832 8fdee4eb, before any of this existed.
 *
 * The same flight on Realistic, with the feature, must NOT equal Normal's
 * (the mechanics are on), and with the feature never attached (ac.rx unset)
 * Realistic too is what it was: the hooks cost nothing until they are fed.
 *
 * THE TAKE-OFF SPEEDS (V1, rotate, V2: the marks, the calls) are words and
 * marks only. So Realistic WITH the feature is pinned too (`<id>/realistic`,
 * written from integrate/v832 5ac89aa4, before they existed): they move
 * nothing in the flight model. And on Easy and Normal there is none of it —
 * no numbers, no marks, not one call.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

globalThis.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
};
const SRC = new URL('../../src/', import.meta.url).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const P = await import(SRC + 'aircraft/physics.js');
const TER = await import(SRC + 'world/terrain.js');
const T = await import(SRC + 'aircraft/types.js');
const PIN = new URL('./realism-pin.json', import.meta.url);
const WRITE = process.argv.includes('--write');

let RX = null;
try {
  RX = await import(SRC + 'features/realism/core.js');
} catch (e) {
  if (!WRITE) throw e;
}

let passed = 0;
let failed = 0;
const ok = (n, p, d = '') => {
  if (p) passed++;
  else failed++;
  console.log(`${p ? 'PASS' : 'FAIL'} ${n}${d ? ` -- ${d}` : ''}`);
};

const weather = {
  windVector: (o) => (o || new THREE.Vector3()).set(3.1, 0, -2.2),
  gustVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0),
  turbulenceLevel: () => 0.3,
  windSpeedKts: 8,
  cond: { rain: 0.4, cloud: 0.3, turb: 0.3 },
  time_s: 0,
  downdraft: 0,
  vortex: null,
  hour: 14,
};

/** The script: the same hands every run (they read only the clock, the speed and the height). */
function hands(t, ac, S) {
  const c = { throttle: 1, pitch: 0, roll: 0, yaw: 0, brakes: 0 };
  if (!S.up && ac.ias > S.vr) S.up = t;
  if (S.up && !S.gear && ac.agl > 25) { S.gear = t; ac.gearDown = false; }
  if (!S.up) return c;
  const u = t - S.up;
  if (u < 4) c.pitch = 0.35;
  else if (u < 22) c.pitch = 0.08;
  else if (u < 32) { c.roll = 0.4; c.pitch = 0.15; c.yaw = 0.1; }
  else if (u < 39) { c.roll = -0.4; c.pitch = 0.05; }
  else if (u < 50) { c.throttle = 0.4; c.pitch = -0.05; }
  else { c.throttle = 0.25; c.pitch = 0.1; c.yaw = -0.15; }
  if (u > 41 && !S.down) { S.down = t; ac.gearDown = true; ac.setFlaps(2); }
  return c;
}

/** The ground: a run to speed, the power off and the brakes hard on, to a stop. */
function groundHands(t) {
  return t < 9 ? { throttle: 1, pitch: 0, roll: 0, yaw: 0, brakes: 0 } : { throttle: 0, pitch: 0, roll: 0, yaw: t < 12 ? 0.2 : 0, brakes: 1 };
}

const r6 = (v) => +v.toPrecision(9);
function fly(id, difficulty, { feature = true, ground = false } = {}) {
  TER.applyMap('kestrel');
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  ac.difficulty = difficulty;
  ac.mode = difficulty === 'realistic' ? 'realistic' : 'simplified';
  const r = TER.AIRPORT.runway;
  ac.reset({ pos: new THREE.Vector3(r.cx - r.length / 2 + 80, TER.heightAt(r.cx, r.cz), r.cz), headingDeg: 90, engineOn: true });
  ac.setFlaps(1);
  const S = { vr: T.performanceFor(id).stallLanding * 1.25 / P.UNITS.KTS };
  const sim = { aircraft: ac, weather, settings: { difficulty }, state: 'flying', mode: 'free', aircraftType: T.getAircraft(id) };
  const marks = [];
  // The take-off speeds, if anything made any: the numbers, the tape's marks, the calls.
  const vs = { to: 0, bugs: 0, calls: [] };
  let t = 0;
  const secs = ground ? 30 : 70;
  for (let f = 0; f < secs * 60 && !ac.crashed; f++) {
    const c = ground ? groundHands(t) : hands(t, ac, S);
    if (feature && RX) RX.stepRealism(sim, 1 / 60);
    if (ac.rx) {
      if (ac.rx.to) vs.to++;
      if (ac.rx.bugs) vs.bugs++;
      while (ac.rx.calls && ac.rx.calls.length) vs.calls.push(ac.rx.calls.shift().id);
    }
    for (let k = 0; k < 2; k++) {
      Object.assign(ac.controls, c);
      ac.update(1 / 120, weather);
    }
    t += 1 / 60;
    weather.time_s = t;
    if (f % (5 * 60) === 5 * 60 - 1) {
      marks.push([ac.pos.x, ac.pos.y, ac.pos.z, ac.vel.x, ac.vel.y, ac.vel.z, ac.quat.x, ac.quat.y, ac.quat.z, ac.quat.w, ac.fuel, ac.rpm, ac.ias, ac.gLoad, ac.brakeHeat].map(r6));
    }
  }
  if (RX && RX.detach) RX.detach(ac);
  const out = { marks, crashed: ac.crashed ? ac.crashReason : '', rx: !!sim.hadRx };
  // Not written to the pin (not enumerable): what the take-off speeds did on this flight.
  Object.defineProperty(out, 'vs', { value: vs, enumerable: false });
  return out;
}

const CASES = [];
for (const id of ['skylark', 'a320', 'vanguard']) for (const d of ['easy', 'normal']) CASES.push([id, d]);

const IDS = ['skylark', 'a320', 'vanguard'];
if (WRITE) {
  const out = {};
  for (const [id, d] of CASES) {
    out[`${id}/${d}`] = fly(id, d, { feature: false });
    out[`${id}/${d}/ground`] = fly(id, d, { feature: false, ground: true });
  }
  for (const id of IDS) {
    out[`${id}/realistic-bare`] = fly(id, 'realistic', { feature: false });
    out[`${id}/realistic-bare/ground`] = fly(id, 'realistic', { feature: false, ground: true });
    out[`${id}/realistic`] = fly(id, 'realistic');
    out[`${id}/realistic/ground`] = fly(id, 'realistic', { ground: true });
  }
  writeFileSync(PIN, JSON.stringify(out) + '\n');
  console.log(`wrote ${Object.keys(out).length} flights to realism-pin.json`);
  process.exit(0);
}

ok('the pinned numbers are there', existsSync(PIN));
const pin = JSON.parse(readFileSync(PIN, 'utf8'));
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const firstDiff = (a, b) => {
  for (let i = 0; i < a.length; i++) for (let j = 0; j < a[i].length; j++) if (a[i][j] !== (b[i] || [])[j]) return `mark ${i} field ${j}: ${a[i][j]} vs ${(b[i] || [])[j]}`;
  return '';
};
for (const [id, d] of CASES) {
  for (const ground of [false, true]) {
    const got = fly(id, d, { ground });
    const want = pin[`${id}/${d}${ground ? '/ground' : ''}`];
    const what = ground ? 'the run and the stop on the brakes' : 'the whole scripted flight';
    ok(`${id} on ${d}: ${what} is the pinned one, to the digit (${want.marks.length} moments x 15 numbers)`, same(got.marks, want.marks) && got.crashed === want.crashed, firstDiff(want.marks, got.marks));
    ok(`${id} on ${d}: the realism feature never attaches (${ground ? 'ground' : 'flight'})`, got.rx === false);
    ok(`${id} on ${d}: no take-off speeds, no marks on the tape and not one call (${ground ? 'ground' : 'flight'})`, got.vs.to === 0 && got.vs.bugs === 0 && got.vs.calls.length === 0);
  }
}
for (const id of IDS) {
  for (const ground of [false, true]) {
    const key = `${id}/realistic-bare${ground ? '/ground' : ''}`;
    const bare = fly(id, 'realistic', { feature: false, ground });
    ok(`${id} on realistic, the feature not attached (${ground ? 'ground' : 'flight'}): the flight model itself is unchanged`, same(bare.marks, pin[key].marks), firstDiff(pin[key].marks, bare.marks));
    const real = fly(id, 'realistic', { ground });
    ok(`${id} on realistic with the feature (${ground ? 'ground' : 'flight'}): the mechanics are on (attached, and the numbers differ)`, real.rx === true && !same(real.marks, bare.marks));
    const was = pin[`${id}/realistic${ground ? '/ground' : ''}`];
    ok(`${id} on realistic with the feature (${ground ? 'ground' : 'flight'}): the take-off speeds are marks and words only — it flies to the digit as it did before them`, !!was && same(real.marks, was.marks) && real.crashed === was.crashed, was ? firstDiff(was.marks, real.marks) : 'not pinned');
    ok(`${id} on realistic (${ground ? 'ground' : 'flight'}): and they are there — the numbers, the marks${ground ? '' : ', the roll called ("rotate" at least)'}`, real.vs.to > 0 && real.vs.bugs > 0 && (ground || real.vs.calls.includes('rotate')), real.vs.calls.join(',') || 'no calls');
  }
}

/*
 * THE COLD AND DARK START (features/realism/cold-dark.js, 2026-12-18) is Realistic's alone and parked-only: on Easy
 * and Normal it never happens, wherever the aeroplane starts; the runway and the air are never cold on any setting;
 * and the cockpit of a flight that never went cold reads exactly as before (no screen fade, power 1).
 */
if (!WRITE) {
  const CD = await import(SRC + 'features/realism/cold-dark.js');
  const CC = await import(SRC + 'aircraft/cockpit/common.js');
  const kinds = [null, 'stand', 'hangar', 'apron', 'base', 'pad', 'runway', 'strip', 'water', 'hover'];
  const flows = ['light', 'airliner', 'fighter', 'heli', 'skip'];
  let normalCold = 0;
  let runwayCold = 0;
  for (const spawnKind of kinds) for (const flow of flows) for (const engineOn of [false, true]) {
    if (CD.shouldStartCold({ realistic: false, setting: true, flow, spawnKind, engineOn })) normalCold++;
    for (const realistic of [false, true]) {
      if (CD.shouldStartCold({ realistic, flow, engineOn, onRunway: true })) runwayCold++;
      if (CD.shouldStartCold({ realistic, flow, engineOn, onGround: false })) runwayCold++;
      if (CD.shouldStartCold({ realistic, flow, engineOn, spawnKind: 'runway' })) runwayCold++;
    }
  }
  ok('cold and dark: never on Easy or Normal, at any spawn, for any class', normalCold === 0, `${normalCold} cold`);
  ok('cold and dark: never on a runway or in the air, on any setting', runwayCold === 0, `${runwayCold} cold`);
  const envOf = (ac, blackout = 0) => CC.cockpitEnv(null, { aircraft: ac, instrumentBlackout: blackout }, {});
  const warm = [envOf({}), envOf({ screensOff: true }), envOf({}, 1), envOf({ screensOff: false })];
  ok('a cockpit that never went cold reads as before: blackout only from screensOff or a blackout, power 1',
    warm.map((e) => `${e.blackout}/${e.power}`).join(' ') === 'false/1 true/1 true/1 false/1', warm.map((e) => `${e.blackout}/${e.power}`).join(' '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
