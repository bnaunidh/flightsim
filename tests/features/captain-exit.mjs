/**
 * Node checks for THE CAPTAIN'S WAY OFF THE RUNWAY among the airport's own traffic (features/copilot/captain.js
 * planTaxiIn + trafficCap, features/traffic.js claimExit / exitFree; 2026-12-23). Run from the repo root:
 *
 *   node tests/features/captain-exit.mjs
 *
 * She turned off at the first connector ahead whoever was on it. An aeroplane holding short there for the runway
 * waited for her to leave the runway; she waited for it to leave the connector; after a minute she taxied through
 * it (197 of 496 arrivals measured). And rolling along the runway past one holding short 44 m off the centreline
 * she stopped for it as if it were on the runway.
 *
 *   1. FLOWN, the real captain, aeroplane and traffic, from 18 km out to the stand: two arrivals that went through
 *      a holding aeroplane now touch nobody on the ground and are never stopped a minute behind anybody.
 *   2. THE RULE. exitFree() is false for a connector with somebody holding at it or heading for it; claimExit()
 *      keeps the traffic off hers (holdBusy), for a while and not for ever.
 */
import { readFileSync } from 'node:fs';

const H = await import('./traffic.harness.mjs');
const { TF, TR, P: PL, THREE } = H;
const root = new URL('../../', import.meta.url);
const load = (p) => import(new URL(p, root).href);
const src = (p) => readFileSync(new URL(p, root), 'utf8');
const PH = await load('src/aircraft/physics.js');
const TY = await load('src/aircraft/types.js');
const NF = await load('src/world/navfield.js');
const CAP = await load('src/features/copilot/captain.js');
const { Weather } = await load('src/world/weather.js');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} captain-exit: ${name}${detail ? ` -- ${detail}` : ''}`);
};
const KT = 0.514444;
const FT = 3.28084;
let sd = 1;
const rnd = () => (sd = (sd * 48271) % 2147483647) / 2147483647;
Math.random = rnd;
/** The four corners' cross of an aeroplane: nose, tail and both wing tips. */
const cross = (x, z, h, n, t, s) => {
  const S = Math.sin(h);
  const C = Math.cos(h);
  return [x + S * n, z - C * n, x - S * t, z + C * t, x + C * s, z + S * s, x - C * s, z - S * s];
};
const dims = (t) => {
  const p = PL.perfFor(t);
  return { n: p.noseLen, t: p.tailLen, s: Math.max(p.span / 2, t.plan && t.plan.span ? t.plan.span / 2 : 0) };
};

/** One arrival among the traffic, to the stand. */
function arrive(map, typeId, dir, seed = 7) {
  sd = ((seed * 7919) % 2147483646) + 1;
  for (let i = 0; i < 9; i++) rnd();
  H.loadMap(map);
  const windDir = dir > 0 ? 90 : 270;
  const sim = H.makeSim({ typeId, wind: [windDir, 5] });
  const type = TY.AIRCRAFT.find((t) => t.id === typeId);
  PH.applyAircraft(typeId);
  const w = new Weather();
  Object.assign(w, { windSpeedKts: 5, windDirDeg: windDir + 20, condition: 'clear', turbulenceScale: 0.5 });
  sim.weather = w;
  const ac = new PH.Aircraft();
  ac.mode = 'simplified';
  sim.aircraft = ac;
  const r = TR.AIRPORT.runway;
  const F = { cx: r.cx, cz: r.cz, elev: TR.AIRPORT.elev, length: r.length, halfWidth: r.halfWidth, dir };
  const thr = NF.thresholdOf(F);
  const vApp = Math.max(30, TY.performanceFor(typeId).stallLanding * KT * 1.3);
  const x = thr.x - dir * 18000;
  ac.reset({ pos: new THREE.Vector3(x, 0, F.cz), headingDeg: dir > 0 ? 90 : 270, speed: vApp + 40 * KT, altAGL: Math.max(150, F.elev + 700 - Math.max(0, TR.heightAt(x, F.cz))), engineOn: true, gearDown: false, fuel: 0.6 });
  ac.setFlaps(1);
  ac.controls.throttle = 0.6;
  const st = H.startFlight(sim, { trafficSeed: seed });
  if (!st.ok) return { end: `the traffic did not start: ${st.err}` };
  const field = CAP.groundField(null);
  const C = { say() {}, ask() {}, isClosed: () => true, isDone: () => true, radio() {}, slots: () => ({}) };
  const trip = { dir, F, depF: F, field, destField: field, route: [{ x: thr.x - dir * 9000, z: F.cz, code: 'FIX', quiet: true, fix: true }], viaName: '', standFrom: null, dest: null, cruiseFt: (F.elev + 460) * FT, minutes: 3, hop: null };
  const c = new CAP.Captain(sim, C, trip);
  c.departed = true;
  c.flags.platform = true;
  c.flags.descending = true;
  c.engage('level', (F.elev + 460) * FT, 1000);
  c.ap.targetSpeedKts = vApp / KT + 40;
  c.go('cruise');
  c.pt = 1;
  const me = dims(type);
  const R = { end: '', touch: 0, touchWith: '', stopMax: 0, exit: null, holders: '', t: 0 };
  const dt = 0.05;
  let stop = 0;
  for (let t = 0; t < 2400; t += dt) {
    R.t = t;
    const u = H.call('update', sim, dt);
    if (!u.ok) {
      R.end = `the traffic threw: ${u.err}`;
      break;
    }
    c.update(dt);
    const o = c.out;
    Object.assign(ac.controls, { pitch: o.pitch, roll: o.roll, yaw: o.yaw, throttle: o.throttle, brakes: o.brakes || 0, trim: 0 });
    ac.autopilotOn = true;
    w.update(dt);
    const { n, h } = PH.frameSteps(dt);
    for (let k = 0; k < n; k++) ac.update(h, w);
    if (ac.crashed) {
      R.end = `CRASHED ${ac.crashReason || ''}`;
      break;
    }
    if (c.phase === 'taxi-in') {
      if (c.ground && R.exit == null) {
        R.exit = c.exitX === undefined ? '?' : c.exitX;
        R.holders = TF.trafficState().craft.filter((q) => q.onGround && q.phase === 'holding' && q.depConn != null).map((q) => `${q.type} at ${q.depConn}`).join(', ');
      }
      // In somebody: the two outlines less than a metre apart, on the ground.
      const A = cross(ac.pos.x, ac.pos.z, (ac.heading * Math.PI) / 180, me.n, me.t, me.s);
      for (const e of sim.traffic || []) {
        if (!e.onGround || Math.hypot(e.pos.x - ac.pos.x, e.pos.z - ac.pos.z) > 160) continue;
        const d = dims(TY.AIRCRAFT.find((q) => q.id === e.typeId));
        if (H.crossGap(A, cross(e.pos.x, e.pos.z, (e.heading * Math.PI) / 180, d.n, d.t, d.s)) < 1) {
          R.touch += dt;
          if (!R.touchWith) R.touchWith = `${e.typeId} ${e.phase} at ${Math.round(t)} s`;
        }
      }
      if (ac.groundSpeed < 0.3) {
        stop += dt;
        R.stopMax = Math.max(R.stopMax, stop);
      } else stop = 0;
    }
    if (['park', 'shutdown', 'done'].includes(c.phase)) {
      R.end = 'parked';
      break;
    }
  }
  if (!R.end) R.end = `still ${c.phase} after 2400 s`;
  TF.clearTraffic(sim);
  return R;
}
const tell = (r) => `${r.end} at ${Math.round(r.t)} s; turned off at ${r.exit}; holding short then: ${r.holders || 'nobody'}; inside another aeroplane ${r.touch.toFixed(0)} s${r.touchWith ? ` (${r.touchWith})` : ''}; longest stop ${Math.round(r.stopMax)} s`;

/* ---- 1. flown ---- */
for (const [map, type, dir, was] of [['kestrel', 'b747', 1, '73 s inside a Skylark holding short at connector 0'], ['meadow', 'a320', -1, '47 s inside a Skylark holding short at connector 0']]) {
  const r = arrive(map, type, dir);
  ok(`${map}, ${type}, runway ${dir > 0 ? '09' : '27'}: taxis in without going through anybody (it was ${was})`, r.end === 'parked' && r.touch < 0.5, tell(r));
  ok(`${map}, ${type}: never stopped a minute behind an aeroplane that is waiting for her`, r.end === 'parked' && r.stopMax < 45, `longest stop ${Math.round(r.stopMax)} s`);
  ok(`${map}, ${type}: she did not turn off at a connector somebody was holding short on`, r.exit !== '?' && r.exit != null && !r.holders.split(', ').some((q) => q.endsWith(` at ${r.exit}`)), `exit ${r.exit}; ${r.holders || 'nobody holding'}`);
}

/* ---- 2. the rule ---- */
const AS = await load('src/features/traffic.js');
ok('traffic.js has exitFree() and claimExit() for the crew', typeof AS.exitFree === 'function' && typeof AS.claimExit === 'function');
const tf = src('src/features/traffic.js');
ok('a claimed exit is busy for the traffic (holdBusy), and the claim runs out by itself', /if \(T\.exitClaim && T\.exitClaim\.x === x && T\.time < T\.exitClaim\.until\) return true;/.test(tf) && /T\.exitClaim = x == null \? null : \{ x, until: T\.time \+ secs \}/.test(tf) && /function clearAll\(sim, dispose = true\) \{\n {2}T\.exitClaim = null;/.test(tf));
const cap = src('src/features/copilot/captain.js');
ok('the captain claims her exit while she is on it and gives it up on the taxiway', /claimExit\(this\.exitX\)/.test(cap) && /claimExit\(null\)/.test(cap));
ok('held a minute nose to nose she still creeps on (the last resort is kept)', /return f\.trafficT > 60 \? 1 : 0;/.test(cap));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
