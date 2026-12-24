/**
 * THE RUNWAY IS NOT LEFT BLOCKED, and the captain does not go round for one that is clearing (node, no page).
 *
 *   node tests/features/runway-clear.mjs            (--src=<other tree>/src/ runs another tree's code)
 *
 * What was wrong (v83.14, measured over passenger flights; .claude/devtools/autopilot-law.md has the numbers):
 *   - A DISASTER's "hold position" stopped the AI traffic where it stood, on the runway too: at Ember an
 *     aeroplane on the centreline for the four minutes the ash lasted, and the arrival went round for it.
 *   - The captain decided about a runway that was not clear 2,500 m out, 36 s before touching down: 21 arrivals
 *     in 22 went round for a departure the tower had sent off and that was seconds from clear.
 *   - A departure told to vacate for traffic on final did it at taxi speed, 7 m/s along the runway.
 *   - An aeroplane holding short counted as on the runway out to 22 m from its edge.
 *   - The captain lined up whoever was on the runway: nose to nose with one backtracking, both waited for good.
 *
 * 1. With the real traffic hooks (traffic.harness.mjs) at Ember: a disaster starts with a departure
 *    backtracking on the runway, and with an arrival rolling out. Each is off the runway (by the captain's own
 *    measure) inside 90 s, and then holds position, off it, for as long as the disaster lasts.
 * 2. A departure lined up when an arrival joins a 3.9 km final: sent off, it is clear of the runway inside 50 s.
 * 3. The captain's own code, on a stand-in: an aeroplane rolling off 2 km ahead does not send her round; one on
 *    the runway at the gate (RUNWAY_GATE_M) does, however slowly it is leaving; one holding short beside it
 *    does not. She holds short for one on the runway, and not for ever (HOLD_SHORT_MAX_S).
 *
 * 4. Somebody stuck on the runway for good: cleared by the tower after LINED_UP_MAX_S lined up, or ROUNDS_MAX times
 *    round; and at a World Map field she looks at the runway she lands on.
 * 5. 20 kt right across the runway: she lands, on the centreline, the first time.
 *
 * Checks marked [base] fail on v83.14, [330e2749] on this branch before its checker. Exits non-zero if anything fails.
 */
const srcArg = process.argv.find((a) => a.startsWith('--src='));
const H = await import('./traffic.harness.mjs');
const { TF, TR, F } = H;
const SRC = srcArg ? new URL(srcArg.slice(6), `file://${process.cwd()}/`).href : new URL('../../src/', import.meta.url).href;
if (srcArg) console.log(`(the harness is this tree's; --src only swaps the captain: run the file from the other tree for the traffic)`);
const CAP = await import(SRC + 'features/copilot/captain.js');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} runway-clear: ${name}${detail ? ` -- ${detail}` : ''}`);
};

/* ---- 1 and 2: the traffic ---- */
function field(parkX) {
  H.loadMap('ember');
  const sim = H.makeSim({ typeId: 'a320', wind: [90, 0] });
  const f = F.buildField();
  if (parkX == null) H.placePlayer(sim, f.cx, f.cz - 20000, { headingDeg: 270, agl: 600, speed: 70 });
  else H.placePlayer(sim, parkX, f.cz + f.side * 70, { headingDeg: 90 });
  H.startFlight(sim, { trafficSeed: 5 });
  TF.clearTraffic(sim);
  return { sim, f, hw: TR.AIRPORT.runway.halfWidth, W: H.makeWatch(sim) };
}
const away = (sim, f) => H.placePlayer(sim, f.cx, f.cz - 20000, { headingDeg: 270, agl: 600, speed: 70 });
const craft = (id) => TF.trafficState().craft.find((x) => x.id === id);
/** By the captain's measure: on the ground within 22 m of the runway's edge, between its ends. */
const onRunway = (c, f, hw) => !!c && c.onGround && Math.abs(c.pos[2] - f.cz) < hw + 22 && Math.abs(c.pos[0] - f.cx) < f.length / 2 + 60;

function disaster(how) {
  const { sim, f, hw, W } = field(how === 'depart' ? -430 : null);
  const d = TF.spawnTraffic(sim, how, 'tempest');
  let on = false;
  while (!on && W.t < 600 && !W.threw) {
    H.run(sim, W, 1, 0.1, () => {
      const c = craft(d.id);
      if (!c || on) return;
      if (how === 'depart') on = c.leg === 'lineup' && c.onGround && TR.isOnRunway(c.pos[0], c.pos[2], 2) && c.s > 150;
      else on = c.leg === 'approach' && c.onGround && c.v < 30;
    });
  }
  away(sim, f);
  const at = on ? { x: Math.round(craft(d.id).pos[0]), leg: craft(d.id).leg } : null;
  sim.atcDisaster = { id: 'ash', name: 'the ash', x: f.cx, z: f.cz, r: 8000, zones: [] };
  let offAt = null;
  let backOn = 0;
  let rolled = false;
  let moved = 0;
  const t0 = W.t;
  H.run(sim, W, 240, 0.1, (t, dt) => {
    away(sim, f);
    const c = craft(d.id);
    if (!c) return;
    const o = onRunway(c, f, hw);
    if (!o && offAt == null) offAt = t - t0;
    if (offAt != null && o) backOn += dt;
    if (offAt != null && t - t0 > offAt + 15 && c.v > 0.3) moved += dt;
    if (c.leg === 'takeoff' && c.v > 2) rolled = true;
  });
  const c = craft(d.id);
  return { on, at, offAt, backOn, rolled, moved, end: c ? `${c.state}/${c.phase} x ${Math.round(c.pos[0])} dz ${Math.round(c.pos[2] - f.cz)} v ${c.v.toFixed(1)}` : 'gone', threw: W.threw };
}
for (const how of ['depart', 'arrive']) {
  const R = disaster(how);
  const who = how === 'depart' ? 'a departure backtracking on the runway' : 'an arrival rolling out';
  ok(`disaster: ${who} when it starts (set-up)`, R.on && !R.threw, R.on ? `${R.at.leg} at x ${R.at.x}` : `never there; ${R.threw || ''}`);
  if (!R.on) continue;
  ok(`[base] disaster: ...it is off the runway inside 90 s, not stopped on it`, R.offAt != null && R.offAt <= 90 && R.backOn < 0.5, R.offAt != null ? `off after ${R.offAt.toFixed(0)} s; back on it ${R.backOn.toFixed(1)} s; ends ${R.end}` : `still on it after 240 s: ${R.end}`);
  ok(`disaster: ...and then it holds position (no take-off roll, stopped while it lasts)`, !R.rolled && R.moved < 40, `rolled ${R.rolled}; moving ${R.moved.toFixed(0)} s after it was off; ends ${R.end}`);
}

{
  // 2. Lined up, and an arrival 3.9 km out (58 s): too late to roll (ROLL_NEED), so off by the exit ahead.
  const { sim, f, hw, W } = field(-430);
  const d = TF.spawnTraffic(sim, 'depart', 'tempest');
  let up = false;
  let d2 = null;
  while (!up && W.t < 600 && !W.threw) {
    H.run(sim, W, 0.5, 0.1, () => {
      const c = craft(d.id);
      if (!c) return;
      // The threshold connector stays taken (as it was by the player): the way off is the next one, 500 m on.
      if (!d2 && c.leg === 'lineup') {
        away(sim, f);
        d2 = TF.spawnTraffic(sim, 'depart', 'courier');
      }
      if (c.leg === 'lineup' && c.legLength - c.s < 12) up = true;
    });
  }
  let x = f.west - 3600;
  let cancelAt = null;
  let clearAt = null;
  let vMax = 0;
  const t0 = W.t;
  H.run(sim, W, 110, 0.1, (t, dt) => {
    x += 62 * dt;
    const agl = Math.max(0, (f.west + 250 - x) * 0.0524);
    if (agl > 0) {
      H.placePlayer(sim, x, f.cz, { headingDeg: 90, agl, speed: 62 });
      sim.aircraft.vel.y = -62 * 0.0524;
    } else away(sim, f);
    const c = craft(d.id);
    if (!c) return;
    if (c.leg === 'vacate' && cancelAt == null) cancelAt = t - t0;
    if (cancelAt != null && clearAt == null) {
      vMax = Math.max(vMax, c.v);
      if (!onRunway(c, f, hw)) clearAt = t - t0;
    }
  });
  ok('vacate: a departure lined up when an arrival joins a 3.9 km final is sent off the runway (set-up)', up && cancelAt != null, up ? `sent off ${cancelAt == null ? 'never' : `${cancelAt.toFixed(0)} s after the arrival joined`}` : 'never lined up');
  if (cancelAt != null) ok('[base] vacate: ...briskly: clear of the runway inside 50 s of being told', clearAt != null && clearAt - cancelAt <= 50, clearAt != null ? `${(clearAt - cancelAt).toFixed(0)} s, ${vMax.toFixed(1)} m/s at most` : `still on it 110 s on (${vMax.toFixed(1)} m/s at most)`);
}

/* ---- 3: the captain ---- */
{
  H.loadMap('ember');
  const A = TR.AIRPORT;
  const Fd = { cx: A.runway.cx, cz: A.runway.cz, elev: A.elev, length: A.runway.length, halfWidth: A.runway.halfWidth, dir: 1 };
  const thrX = Fd.cx - Fd.length / 2;
  const STOP = { stop: true };
  const plane = (x, dz, extra = {}) => ({ pos: { x, y: A.elev, z: Fd.cz + dz }, onGround: true, phase: 'vacate', speed: 5, ...extra });
  /** Her _final, as far as the decision about the runway: 'go-around', or 'on' if she carries on. */
  const finalAt = (toGo, traffic) => {
    const went = [];
    const cap = Object.create(CAP.Captain.prototype);
    const tdX = thrX + 200;
    const ac = {
      pos: { x: tdX - toGo, y: A.elev + toGo * 0.0524, z: Fd.cz }, onGround: false, gearDown: true, gearPos: 1, agl: toGo * 0.0524, groundSpeed: 65,
      flapStep: () => 3, setFlaps() {}, toggleGear() {},
    };
    Object.assign(cap, { sim: { traffic, aircraft: ac }, out: { pitch: 0, throttle: 0.4 }, trip: { F: Fd, dest: null }, tperf: { length: 38 }, flags: {}, fin: { I: 0, Is: 0, Ix: 0, flare: false, td: false }, C: { say() {} }, goArounds: 0 });
    cap.departureF = () => Fd;
    cap.go = (p) => {
      went.push(p);
      throw STOP;
    };
    // The control law starts by reading her approach speed: the decisions are all before it.
    Object.defineProperty(cap, 'vApp', { get() { throw STOP; } });
    try {
      cap._final(0.05, ac);
    } catch (e) {
      if (e !== STOP) throw e;
    }
    return went[0] || 'on';
  };
  const gate = CAP.RUNWAY_GATE_M;
  ok('[base] captain: the gate for a runway that is not clear is late — 600 to 1,200 m short of the touchdown point', gate >= 600 && gate <= 1200, `RUNWAY_GATE_M ${gate}`);
  ok('[base] captain: 2 km out, one rolling off the far end of the runway: she continues', finalAt(2000, [plane(thrX + 900, -8)]) === 'on', finalAt(2000, [plane(thrX + 900, -8)]));
  ok('captain: at the gate, one still on the runway: round again (never a landing through it)', finalAt(900, [plane(thrX + 900, -8)]) === 'go-around' && finalAt(400, [plane(thrX + 900, 0, { speed: 0 })]) === 'go-around', `${finalAt(900, [plane(thrX + 900, -8)])} / ${finalAt(400, [plane(thrX + 900, 0, { speed: 0 })])}`);
  ok('captain: at the gate, one leaving but with a wing still over the edge: round again', finalAt(900, [plane(thrX + 900, -(Fd.halfWidth + 10))]) === 'go-around', finalAt(900, [plane(thrX + 900, -(Fd.halfWidth + 10))]));
  ok('[base] captain: at the gate, one HOLDING SHORT 10 m off the edge is beside the runway, not on it: she lands', finalAt(900, [plane(thrX + 300, -(Fd.halfWidth + 10), { phase: 'holding', speed: 0 })]) === 'on', finalAt(900, [plane(thrX + 300, -(Fd.halfWidth + 10), { phase: 'holding', speed: 0 })]));
  ok('captain: ...but "holding" on the pavement itself still counts', finalAt(900, [plane(thrX + 300, -(Fd.halfWidth - 2), { phase: 'holding', speed: 0 })]) === 'go-around', finalAt(900, [plane(thrX + 300, -(Fd.halfWidth - 2), { phase: 'holding', speed: 0 })]));
  ok('captain: an empty runway: she lands', finalAt(900, []) === 'on' && finalAt(900, [plane(thrX + 300, -(Fd.halfWidth + 60))]) === 'on');

  /** Her hold-short: does she go on to the runway? */
  const holdShort = (pt, traffic) => {
    const went = [];
    const cap = Object.create(CAP.Captain.prototype);
    const ac = { pos: { x: thrX + 120, y: A.elev, z: Fd.cz - (Fd.halfWidth + 27) }, onGround: true };
    Object.assign(cap, { sim: { traffic, aircraft: ac }, out: {}, pt, flags: {}, C: { say() {}, radio() {}, isClosed: () => true } });
    cap.departureF = () => Fd;
    cap.hold = () => {};
    cap.go = (p) => went.push(p);
    cap._holdShort(0.05, ac);
    return went[0] || 'holds';
  };
  const backtracker = [plane(thrX + 500, 0, { phase: 'lineup', speed: 10 })];
  ok('captain: holding short with the runway empty: lines up', holdShort(10, []) === 'lineup', holdShort(10, []));
  ok('[base] captain: holding short with one backtracking on the runway: she holds, off it', holdShort(10, backtracker) === 'holds' && holdShort(60, [plane(thrX + 20, 0, { phase: 'takeoff', speed: 0 })]) === 'holds', `${holdShort(10, backtracker)} / ${holdShort(60, [plane(thrX + 20, 0, { phase: 'takeoff', speed: 0 })])}`);
  ok('[base] captain: ...but not for ever: past HOLD_SHORT_MAX_S she lines up', CAP.HOLD_SHORT_MAX_S >= 60 && CAP.HOLD_SHORT_MAX_S <= 300 && holdShort(CAP.HOLD_SHORT_MAX_S + 1, backtracker) === 'lineup', `HOLD_SHORT_MAX_S ${CAP.HOLD_SHORT_MAX_S}; ${holdShort((CAP.HOLD_SHORT_MAX_S || 0) + 1, backtracker)}`);
}

/* ---- 4: nothing goes on for ever, and a World Map field's runway is looked at too (a second checker, 2026-12-23) ---- */
{
  // The real traffic, one of them on the runway and never moving again (it is not updated from here on, but for the one
  // frame that publishes where it was put).
  const stuck = () => {
    const { sim, f, hw, W } = field(-430);
    const d = TF.spawnTraffic(sim, 'depart', 'tempest');
    const on = () => {
      const c = craft(d.id);
      return !!c && c.onGround && Math.abs(c.pos[2] - f.cz) < hw;
    };
    while (!on() && W.t < 600 && !W.threw) H.run(sim, W, 0.5);
    const cap = Object.create(CAP.Captain.prototype);
    Object.assign(cap, { sim, flags: {}, log: [], C: { say() {} }, note() {} });
    const r = TR.AIRPORT.runway;
    const Fd = { cx: r.cx, cz: r.cz, elev: TR.AIRPORT.elev, length: r.length, halfWidth: r.halfWidth, dir: 1 };
    cap.trip = { F: Fd, dir: 1, dest: null };
    return { sim, cap, Fd, set: on(), frame: () => H.run(sim, W, 0.1) };
  };
  {
    const { cap, set, Fd, sim, frame } = stuck();
    sim.aircraft.pos.set(Fd.cx - Fd.length / 2 + 80, Fd.elev, Fd.cz);
    const max = CAP.LINED_UP_MAX_S || 240;
    const before = cap.runwayBusy(Infinity, true, true);
    let kept = true;
    let after = true;
    if (cap.waitOnRunway) {
      for (let t = 0; t < max - 5; t += 0.5) cap.waitOnRunway(0.5);
      kept = cap.runwayBusy(Infinity, true, true);
      for (let t = 0; t < 10; t += 0.5) cap.waitOnRunway(0.5);
      frame();
      after = cap.runwayBusy(Infinity, true, true);
    }
    ok(`[330e2749] captain: lined up with somebody stuck on the runway: left alone at first, cleared by the tower after ${max} s (she waited for good)`, set && before && kept && !after, `on it ${before}, before the limit ${kept}, after ${after}`);
  }
  const round = (goArounds, dest = null) => {
    const { cap, Fd, sim, frame } = stuck();
    const went = [];
    const STOP = { stop: true };
    let toGo = 2900;
    const ac = sim.aircraft;
    const fly = { pos: ac.pos, onGround: false, gearDown: true, gearPos: 1, get agl() { return toGo * 0.0524; }, groundSpeed: 65, flapStep: () => 3, setFlaps() {}, toggleGear() {} };
    cap.sim = { ...sim, aircraft: fly, traffic: sim.traffic };
    Object.assign(cap, { out: { pitch: 0, throttle: 0.4 }, tperf: { length: 38 }, goArounds, fin: { I: 0, Is: 0, Ix: 0, flare: false, td: false } });
    cap.trip.dest = dest;
    if (dest) cap.departureF = () => ({ ...Fd, cx: Fd.cx + 40000 });
    cap.go = (p) => {
      went.push(p);
      throw STOP;
    };
    Object.defineProperty(cap, 'vApp', { get() { throw STOP; } });
    for (; toGo > 200 && !went.length; toGo -= 50) {
      ac.pos.set(Fd.cx - Fd.length / 2 + 200 - toGo, Fd.elev + toGo * 0.0524, Fd.cz);
      if (toGo === 2000) frame();
      cap.sim.traffic = sim.traffic;
      try {
        cap._final(0.05, fly);
      } catch (e) {
        if (e !== STOP) throw e;
      }
    }
    return went[0] || 'lands';
  };
  const n = CAP.ROUNDS_MAX || 2;
  const r = [round(0), round(n - 1), round(n)];
  ok(`[330e2749] captain: somebody stuck on the runway: round again ${n} times, then the tower has it cleared and she lands (she went round for good)`, r[0] === 'go-around' && r[1] === 'go-around' && r[2] === 'lands', r.join(', '));
  const w = round(0, { id: 'x' });
  ok('[330e2749] captain: at a World Map field she looks at the runway she lands on (she never looked)', w === 'go-around', w);
}

/* ---- 5: her landing with the wind across ---- */
{
  const PH = await import(SRC + 'aircraft/physics.js');
  const { Weather } = await import(SRC + 'world/weather.js');
  const TY = await import(SRC + 'aircraft/types.js');
  const THREE = await import(SRC + 'vendor/three.module.js');
  const KT = 0.514444;
  H.loadMap('ember');
  const r = TR.AIRPORT.runway;
  const Fd = { cx: r.cx, cz: r.cz, elev: TR.AIRPORT.elev, length: r.length, halfWidth: r.halfWidth, dir: 1 };
  const thrX = Fd.cx - Fd.length / 2;
  const land = (id, wind, from) => {
    PH.applyAircraft(id);
    const w = new Weather();
    Object.assign(w, { windSpeedKts: wind, windDirDeg: from, condition: 'clear', turbulenceScale: 0.3 });
    const sim = H.makeSim({ typeId: id, wind: [from, wind] });
    const ac = new PH.Aircraft();
    ac.mode = 'simplified';
    Object.assign(sim, { weather: w, aircraft: ac, traffic: [] });
    const v = Math.max(30, TY.performanceFor(id).stallLanding * KT * 1.3);
    ac.reset({ pos: new THREE.Vector3(thrX - 4000, 0, Fd.cz), headingDeg: 90, speed: v + 5, altAGL: 220, engineOn: true, gearDown: true, fuel: 0.6 });
    ac.pos.y = Fd.elev + 4200 * 0.0524;
    ac.setFlaps(3);
    const C = { say() {}, ask() {}, isClosed: () => true, isDone: () => true, radio() {}, slots: () => ({}) };
    const cap = new CAP.Captain(sim, C, { dir: 1, F: Fd, depF: Fd, field: null, destField: null, route: [], dest: null, cruiseFt: 2000 });
    cap.departed = true;
    cap.out.throttle = 0.5;
    cap.go('final');
    for (let t = 0; t < 200; t += 1 / 30) {
      cap.update(1 / 30);
      const c = cap.out;
      Object.assign(ac.controls, { pitch: c.pitch, roll: c.roll, yaw: c.yaw, throttle: c.throttle, brakes: c.brakes || 0, trim: 0 });
      ac.autopilotOn = true;
      w.update(1 / 30);
      const { n, h } = PH.frameSteps(1 / 30);
      for (let k = 0; k < n; k++) ac.update(h, w);
      if (ac.crashed) return `crashed (${ac.crashReason})`;
      if (cap.phase === 'go-around') return 'round again';
      if (cap.phase === 'rollout') return Math.abs(ac.pos.z - Fd.cz);
    }
    return 'never down';
  };
  const got = [];
  for (const id of ['a320', 'q400', 'meridian', 'b747']) for (const from of [0, 180]) got.push([id, from, land(id, 20, from)]);
  ok('[330e2749] captain: 20 kt right across: down within 10 m of the centreline the first time, no go-around (she steered the nose: round for ever, or a wing on the ground)', got.every((g) => typeof g[2] === 'number' && g[2] < 10), got.map((g) => `${g[0]} from ${g[1]}: ${typeof g[2] === 'number' ? `${g[2].toFixed(1)} m` : g[2]}`).join(', '));
}

console.log(`\nrunway-clear: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
