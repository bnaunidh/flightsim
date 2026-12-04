/**
 * THE HELICOPTER ASSIST IN NODE (features/heli-easy.js, v83.1): the easy way
 * to fly the Skyhook, against the real flight model and stability assist.
 *
 *   node tests/features/heli-easy.mjs
 *
 * The owner: "it is WAY TO HARD TO FLY A HELICOPTER". The pilot here is the
 * input layer's keys exactly as tests/features/heli.mjs drives them (a lever
 * that ramps at 0.62/s, a stick at 3.1/s that springs back at 4.4/s, the
 * assist's lever follow-up applied as main.js applies it). Checked:
 *   - a scripted NOVICE (Shift three seconds, hover, W held towards a spot a
 *     kilometre away, S to stop, taps to settle, Ctrl to land) lands on the
 *     spot, calm and in 15 kt — with the stability assist alone it never
 *     lands in five minutes (measured; printed for the A/B);
 *   - hands off for 30 s it holds its hover, calm and in wind;
 *   - W is a speed: the nose stays inside 20 degrees, the speed near 30 m/s,
 *     and let go it slows to a hover by itself;
 *   - Shift and Ctrl are a climb rate: never past 10 m/s up, and Ctrl held to
 *     the ground is a soft, level landing;
 *   - E turns on the spot and stops; W with D is a banked turn that keeps its
 *     height;
 *   - half a touch stick is half the speed;
 *   - and with the assist OFF, or the helicopter assist off, every step is
 *     bit-for-bit what it was without this file (the expert handling is
 *     untouched).
 */
global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};

const SRC = new URL('../../src/', import.meta.url).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const P = await import(SRC + 'aircraft/physics.js');
const TER = await import(SRC + 'world/terrain.js');
const RA = await import(SRC + 'aircraft/rotor-assist.js');
const { RUNWAY_START } = await import(SRC + 'game/missions.js');
TER.applyMap(TER.MAP.id);

let failed = 0;
let passed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? ` — ${detail}` : ''}`);
}
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : String(v));
const clamp = THREE.MathUtils.clamp;

const wind = new THREE.Vector3();
const weather = {
  windVector: (o) => (o || new THREE.Vector3()).copy(wind), gustVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0),
  turbulenceLevel: () => 0, cond: { rain: 0, cloud: 0 }, time_s: 0, downdraft: 0, vortex: null, isNight: false,
};
const setWind = (kts) => wind.set(kts * 0.514444, 0, 0);

class Pilot {
  constructor() {
    this.keys = new Set();
    this.target = 0;
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
    this.leverHeld = false;
    this.analog = null; // a touch stick: { pitch, roll } held there
  }
  frame(dt) {
    const k = this.keys;
    const a = this.analog;
    const want = {
      pitch: a ? a.pitch : (k.has('W') ? -1 : 0) + (k.has('S') ? 1 : 0),
      roll: a ? a.roll : (k.has('A') ? -1 : 0) + (k.has('D') ? 1 : 0),
      yaw: (k.has('Q') ? -1 : 0) + (k.has('E') ? 1 : 0),
    };
    for (const key of ['pitch', 'roll', 'yaw']) {
      const cur = this.out[key];
      const t = want[key];
      if (Math.abs(t) > 0.01) {
        this.out[key] = clamp(cur + Math.sign(t) * 3.1 * dt * (0.4 + Math.abs(t)), -1, 1);
        if (Math.abs(this.out[key]) > Math.abs(t) && Math.abs(t) < 0.98) this.out[key] = t;
      } else this.out[key] = Math.abs(cur) < 0.02 ? 0 : cur - Math.sign(cur) * Math.min(Math.abs(cur), 4.4 * dt);
    }
    const up = k.has('Shift');
    const down = k.has('Ctrl');
    if (up) this.target = clamp(this.target + dt * 0.62, 0, 1);
    if (down) this.target = clamp(this.target - dt * 0.62, 0, 1);
    this.out.throttle = THREE.MathUtils.lerp(this.out.throttle, this.target, Math.min(1, dt * 6));
    this.leverHeld = up || down;
  }
  nudge(d) {
    if (d) this.target = clamp(this.target + d, 0, 1);
  }
}

/** `easy: null` leaves the flag off the Aircraft altogether, as before v83.1. */
function spawn({ assist = true, easy = true } = {}) {
  P.applyAircraft('harrier');
  const ac = new P.Aircraft();
  ac.mode = 'simplified';
  ac.hoverAssist = assist;
  if (easy !== null) ac.heliEasy = easy;
  ac.reset({ ...RUNWAY_START, engineOn: true });
  ac.settleOnGear();
  return ac;
}
const skidH = (ac) => (ac.rotor && Number.isFinite(ac.rotor.heightAbove) ? ac.rotor.heightAbove : ac.pos.y - TER.heightAt(ac.pos.x, ac.pos.z) - 1.69);
const tiltOf = (ac) => {
  const r = ac.readouts();
  return Math.max(Math.abs(r.pitch), Math.abs(r.bank));
};
function fly(ac, pilot, secs, each) {
  const n = Math.max(1, Math.round(secs * 60));
  for (let i = 0; i < n; i++) {
    pilot.frame(1 / 60);
    const c = pilot.out;
    ac.controls.pitch = c.pitch;
    ac.controls.roll = c.roll;
    ac.controls.yaw = c.yaw;
    ac.controls.throttle = c.throttle;
    ac.controls.brakes = 0;
    ac.controls.leverHeld = pilot.leverHeld;
    ac.autopilotOn = false;
    for (let s = 0; s < 2; s++) {
      ac.update(1 / 120, weather);
      if (ac.rotor && ac.rotor.trimRequest) pilot.nudge(ac.rotor.trimRequest / 120);
    }
    if (ac.crashed) return true;
    if (each && each((i + 1) / 60) === true) return true;
  }
  return false;
}
const hold = (ac, pilot, keys, secs, each) => {
  for (const k of keys) pilot.keys.add(k);
  const out = fly(ac, pilot, secs, each);
  for (const k of keys) pilot.keys.delete(k);
  return out;
};
function hovering(h, opts) {
  const ac = spawn(opts);
  const pilot = new Pilot();
  fly(ac, pilot, 1);
  hold(ac, pilot, ['Shift'], 20, () => skidH(ac) + Math.max(0, ac.vs) * 1.2 > h);
  fly(ac, pilot, 6);
  return { ac, pilot };
}

/**
 * The novice course: lift off on three seconds of Shift, hover 20 s hands off
 * (a 10 m box), then a spot a kilometre east down the runway — W held till it
 * looks close (150 m), S to stop, Q/E round if it overshot a long way, taps of
 * W A S D to get over it, Ctrl held to land. A quarter-second reaction time.
 */
export function noviceCourse(opts = {}) {
  const ac = spawn(opts);
  const pilot = new Pilot();
  const keys = (...k) => (pilot.keys = new Set(k));
  let T = 0;
  let worstTilt = 0;
  let maxSpeed = 0;
  let touchVs = 0;
  const run = (secs, each) => fly(ac, pilot, secs, (t) => {
    T += 1 / 60;
    if (!ac.onGround) worstTilt = Math.max(worstTilt, tiltOf(ac));
    maxSpeed = Math.max(maxSpeed, ac.groundSpeed);
    if (!ac.onGround) touchVs = ac.vs;
    return each ? each(t) : false;
  });
  run(1);
  const t0 = T;
  keys('Shift');
  run(3);
  keys();
  run(12, () => skidH(ac) > 2 && Math.abs(ac.vs) < 0.4);
  const lift = T - t0;
  const c = ac.pos.clone();
  let box = 0;
  run(20, () => {
    box = Math.max(box, Math.abs(ac.pos.x - c.x), Math.abs(ac.pos.z - c.z));
  });
  const goal = new THREE.Vector3(c.x + 1000, 0, c.z);
  const t1 = T;
  let phase = 'cruise';
  let next = 0;
  let landed = false;
  run(300, () => {
    if (T < next) return false;
    next = T + 0.25;
    const dx = goal.x - ac.pos.x;
    const dz = goal.z - ac.pos.z;
    const d = Math.hypot(dx, dz);
    const h = (ac.heading * Math.PI) / 180;
    const fwd = dx * Math.sin(h) - dz * Math.cos(h);
    const right = dx * Math.cos(h) + dz * Math.sin(h);
    const vF = ac.vel.x * Math.sin(h) - ac.vel.z * Math.cos(h);
    const vR = ac.vel.x * Math.cos(h) + ac.vel.z * Math.sin(h);
    const bearing = (Math.atan2(right, fwd) * 180) / Math.PI;
    const k = [];
    if (phase === 'turn') {
      if (ac.groundSpeed > 3) k.push(vF > 0 ? 'S' : 'W');
      else if (Math.abs(bearing) > 12) k.push(bearing > 0 ? 'E' : 'Q');
      else phase = 'cruise';
    }
    if (phase === 'cruise') {
      if (fwd > 150) k.push('W');
      else phase = 'brake';
      if (right > 12) k.push('D');
      else if (right < -12) k.push('A');
    }
    if (phase === 'brake') {
      if (vF > 4 && fwd < vF * 4) k.push('S');
      else if (fwd > 20 && vF < 5) k.push('W');
      else if (fwd < -20 && vF > -4) k.push('S');
      if (right > 8 && vR < 2) k.push('D');
      else if (right < -8 && vR > -2) k.push('A');
      if (d < 25 && ac.groundSpeed < 3) phase = 'settle';
      if (d > 80 && Math.abs(bearing) > 90 && ac.groundSpeed < 8) phase = 'turn';
    }
    if (phase === 'settle') {
      if (fwd > 3 && vF < 1.5) k.push('W');
      else if (fwd < -3 && vF > -1.5) k.push('S');
      if (right > 3 && vR < 1.5) k.push('D');
      else if (right < -3 && vR > -1.5) k.push('A');
      if (d < 6 && ac.groundSpeed < 2) k.push('Ctrl');
      if (d > 40) phase = 'brake';
    }
    keys(...k);
    if (ac.onGround && phase === 'settle') {
      landed = true;
      return true;
    }
    return false;
  });
  keys();
  fly(ac, pilot, 1);
  return {
    lift,
    box,
    trip: T - t1,
    total: T - t0,
    landed: landed && !ac.crashed,
    crashed: !!ac.crashed,
    miss: Math.hypot(goal.x - ac.pos.x, goal.z - ac.pos.z),
    worstTilt,
    maxSpeed,
    touchVs,
  };
}

/* ================================================================== */
/* The door: until features/heli-easy.js loads, nothing changes        */
/* ================================================================== */
const fingerprint = (opts, script) => {
  const ac = spawn(opts);
  const pilot = new Pilot();
  script(ac, pilot);
  const r = ac.readouts();
  return [ac.pos.x, ac.pos.y, ac.pos.z, r.pitch, r.bank, ac.heading, ac.vs].map((v) => v.toFixed(6)).join(',');
};
const SCRIPT = (ac, pilot) => {
  fly(ac, pilot, 1);
  hold(ac, pilot, ['Shift'], 3);
  fly(ac, pilot, 4);
  hold(ac, pilot, ['W'], 4);
  hold(ac, pilot, ['D', 'E'], 2);
  fly(ac, pilot, 3);
  hold(ac, pilot, ['S', 'Ctrl'], 3);
  fly(ac, pilot, 3);
};
const before = {
  assistOff: fingerprint({ assist: false, easy: true }, SCRIPT),
  stability: fingerprint({ assist: true, easy: true }, SCRIPT),
  stabilityNoFlag: fingerprint({ assist: true, easy: null }, SCRIPT),
};
const easyMod = await import(SRC + 'features/heli-easy.js');
const after = {
  assistOff: fingerprint({ assist: false, easy: true }, SCRIPT),
  assistOffNoEasy: fingerprint({ assist: false, easy: false }, SCRIPT),
  stability: fingerprint({ assist: true, easy: false }, SCRIPT),
  stabilityNoFlag: fingerprint({ assist: true, easy: null }, SCRIPT),
  easy: fingerprint({ assist: true, easy: true }, SCRIPT),
};
ok('assist off: every step is the same with the helicopter assist loaded and switched on (it never touches the raw machine)',
  after.assistOff === before.assistOff && after.assistOffNoEasy === before.assistOff, `${after.assistOff === before.assistOff ? 'identical' : `${before.assistOff} vs ${after.assistOff}`}`);
ok('helicopter assist off: the stability assist flies exactly as it did before this file (expert handling unchanged)',
  after.stability === before.stabilityNoFlag && after.stabilityNoFlag === before.stabilityNoFlag && before.stability === before.stabilityNoFlag, after.stability === before.stabilityNoFlag ? 'identical' : `${before.stabilityNoFlag} vs ${after.stability}`);
ok('...and switched on it does change the flying', after.easy !== after.stability, 'different trajectory');
ok('the tuning is exported for the tests and the notes', easyMod.EASY && easyMod.EASY.FWD === 30 && easyMod.LOOK && easyMod.LOOK.REST > 0, `FWD ${easyMod.EASY && easyMod.EASY.FWD} m/s`);

/* ================================================================== */
/* The novice course, base handling vs the helicopter assist           */
/* ================================================================== */
{
  const base = noviceCourse({ assist: true, easy: false });
  const mine = noviceCourse({ assist: true, easy: true });
  setWind(15);
  const mineW = noviceCourse({ assist: true, easy: true });
  setWind(0);
  const fmt = (c) => `lift-off ${f1(c.lift)} s, hover box ±${f1(c.box)} m, trip ${f1(c.trip)} s, ${c.landed ? `landed ${f1(c.miss)} m from the spot` : c.crashed ? 'CRASHED' : `not down (${f1(c.miss)} m off)`}, total ${f1(c.total)} s, worst tilt ${f1(c.worstTilt)} deg, top speed ${f1(c.maxSpeed)} m/s`;
  console.log(`     stability assist alone: ${fmt(base)}`);
  console.log(`     helicopter assist:      ${fmt(mine)}`);
  console.log(`     ...in 15 kt:            ${fmt(mineW)}`);
  ok('the novice lifts off, hovers 20 s inside a 10 m box, flies 1 km and lands within 8 m of the spot, in under 2.5 minutes',
    mine.landed && mine.box <= 5 && mine.miss < 8 && mine.total < 150, fmt(mine));
  ok('...and in 15 kt of wind', mineW.landed && mineW.box <= 5 && mineW.miss < 8 && mineW.total < 170, fmt(mineW));
  ok('the novice never tilts past 21 degrees or goes faster than 33 m/s', mine.worstTilt < 21 && mine.maxSpeed < 33, `${f1(mine.worstTilt)} deg, ${f1(mine.maxSpeed)} m/s`);
  ok('the touchdown is soft (under 1.2 m/s)', mine.touchVs > -1.2, `${f1(mine.touchVs)} m/s`);
  ok('faster than the stability assist alone (which never got down in 5 minutes when measured)', !base.landed || mine.total < base.total * 0.6, `${f1(mine.total)} s vs ${base.landed ? f1(base.total) + ' s' : 'not down'}`);
}

/* ================================================================== */
/* Hands off                                                           */
/* ================================================================== */
for (const kts of [0, 15]) {
  setWind(kts);
  const { ac, pilot } = hovering(20);
  const from = ac.pos.clone();
  let worst = 0;
  let dh = 0;
  let tilt = 0;
  fly(ac, pilot, 30, () => {
    worst = Math.max(worst, Math.hypot(ac.pos.x - from.x, ac.pos.z - from.z));
    dh = Math.max(dh, Math.abs(ac.pos.y - from.y));
    tilt = Math.max(tilt, tiltOf(ac));
  });
  const lim = kts ? 3 : 2;
  ok(`hands off for 30 s${kts ? ` in ${kts} kt` : ''} it holds the hover: drift under ${lim} m, height within 1 m`, !ac.crashed && worst < lim && dh < 1, `${f1(worst)} m off at worst, ${dh.toFixed(2)} m of height, ${f1(tilt)} deg`);
}
setWind(0);

/* ================================================================== */
/* W is a speed                                                        */
/* ================================================================== */
{
  const { ac, pilot } = hovering(25);
  const y0 = ac.pos.y;
  let pitch = 0;
  let v = 0;
  hold(ac, pilot, ['W'], 20, () => {
    pitch = Math.min(pitch, ac.readouts().pitch);
    v = Math.max(v, ac.groundSpeed);
  });
  const vAt = ac.groundSpeed;
  ok('W held 20 s: the nose stays inside 20 degrees and it settles near 30 m/s, at its height', !ac.crashed && pitch > -20 && vAt > 26 && v < 33 && Math.abs(ac.pos.y - y0) < 4, `nose ${f1(pitch)} deg at worst, ${f1(vAt)} m/s (top ${f1(v)}), ${f1(ac.pos.y - y0)} m of height`);
  const from = ac.pos.clone();
  let stopT = null;
  fly(ac, pilot, 25, (t) => {
    if (stopT === null && ac.groundSpeed < 0.5) stopT = t;
  });
  ok('let go of W and she slows to a hover by herself in under 20 s and 250 m', stopT !== null && stopT < 20 && Math.hypot(ac.pos.x - from.x, ac.pos.z - from.z) < 250 && ac.groundSpeed < 0.5, `stopped in ${f1(stopT)} s, ${f1(Math.hypot(ac.pos.x - from.x, ac.pos.z - from.z))} m on`);
  const p0 = ac.pos.clone();
  hold(ac, pilot, ['S'], 4);
  fly(ac, pilot, 10);
  const back = (ac.pos.x - p0.x) * -Math.sin((ac.heading * Math.PI) / 180) + (ac.pos.z - p0.z) * Math.cos((ac.heading * Math.PI) / 180);
  ok('S from a hover backs her up a little and stops', back > 3 && back < 40 && ac.groundSpeed < 0.6, `${f1(back)} m back, ${f1(ac.groundSpeed)} m/s after`);
}
{
  const { ac, pilot } = hovering(25);
  pilot.analog = { pitch: -0.5, roll: 0 };
  fly(ac, pilot, 20);
  pilot.analog = null;
  ok('half a touch stick forward is about half the speed', ac.groundSpeed > 12 && ac.groundSpeed < 18, `${f1(ac.groundSpeed)} m/s`);
}

/* ================================================================== */
/* Shift and Ctrl are a climb rate                                     */
/* ================================================================== */
{
  const ac = spawn();
  const pilot = new Pilot();
  fly(ac, pilot, 1);
  let vsMax = 0;
  let tiltLift = 0;
  hold(ac, pilot, ['Shift'], 10, () => {
    vsMax = Math.max(vsMax, ac.vs);
    // In the air under 3 m (on the skids she sits at her parked 3 degrees nose down).
    if (!ac.onGround && skidH(ac) < 3) tiltLift = Math.max(tiltLift, tiltOf(ac));
  });
  const let0 = ac.pos.y;
  let top = ac.pos.y;
  fly(ac, pilot, 10, () => {
    top = Math.max(top, ac.pos.y);
  });
  ok('Shift held 10 s from the pad: a level lift-off and never more than 10 m/s up', !ac.crashed && vsMax < 10.3 && tiltLift < 3.5, `${f1(vsMax)} m/s at most, ${f1(tiltLift)} deg leaving the pad`);
  ok('let go of Shift and she stops within 12 m and holds the height', top - let0 < 12 && Math.abs(ac.vs) < 0.3, `${f1(top - let0)} m on, vs ${ac.vs.toFixed(2)} m/s`);
  let vsLow = 0;
  let worst = 0;
  let tilt = 0;
  let lastAirVs = 0;
  const h0 = skidH(ac);
  hold(ac, pilot, ['Ctrl'], 40, () => {
    vsLow = Math.min(vsLow, ac.vs);
    if (!ac.onGround) {
      lastAirVs = ac.vs;
      tilt = Math.max(tilt, tiltOf(ac));
    }
    if (skidH(ac) < 3) worst = Math.min(worst, ac.vs);
    return ac.onGround && ac.groundTime > 1;
  });
  ok(`Ctrl held from ${f1(h0)} m: a steady descent no faster than 8 m/s, onto the skids softly and level`, !ac.crashed && ac.onGround && vsLow > -8.2 && lastAirVs > -1.0 && tilt < 3, `${f1(vsLow)} m/s at most, ${f1(worst)} m/s in the last 3 m, ${f1(lastAirVs)} m/s at touchdown, ${f1(tilt)} deg`);
}

/* ================================================================== */
/* Turning                                                             */
/* ================================================================== */
{
  const { ac, pilot } = hovering(20);
  const h0 = ac.heading;
  let rate = 0;
  let last = ac.heading;
  hold(ac, pilot, ['E'], 3, () => {
    const d = ((ac.heading - last + 540) % 360) - 180;
    last = ac.heading;
    rate = Math.max(rate, d * 60);
  });
  const let0 = ac.heading;
  fly(ac, pilot, 4);
  const ranOn = Math.abs(((ac.heading - let0 + 540) % 360) - 180);
  ok('E turns her on the spot at no more than 50 deg/s and she stops within 12 degrees of letting go', rate < 50 && ranOn < 12 && Math.abs(((let0 - h0 + 540) % 360) - 180) > 60, `${f1(rate)} deg/s, ran on ${f1(ranOn)} deg`);
}
{
  const { ac, pilot } = hovering(30);
  hold(ac, pilot, ['W'], 12);
  const y0 = ac.pos.y;
  const h0 = ac.heading;
  let bank = 0;
  hold(ac, pilot, ['W', 'D'], 8, () => {
    bank = Math.max(bank, Math.abs(ac.readouts().bank));
  });
  const turned = ((ac.heading - h0 + 540) % 360) - 180;
  ok('W with D at speed is a banked turn: it banks no more than 24 degrees, turns right, and keeps its height', !ac.crashed && bank < 24 && turned > 45 && Math.abs(ac.pos.y - y0) < 4, `${f1(bank)} deg of bank, ${f1(turned)} deg turned, ${f1(ac.pos.y - y0)} m of height`);
  fly(ac, pilot, 5);
  ok('let go of D and the wings come level', Math.abs(ac.readouts().bank) < 4, `${f1(ac.readouts().bank)} deg`);
}

/* ================================================================== */
/* Assist off is the old machine: W is a rate                          */
/* ================================================================== */
{
  const { ac, pilot } = hovering(30, { assist: true, easy: false });
  let pitch = 0;
  hold(ac, pilot, ['W'], 3, () => {
    pitch = Math.min(pitch, ac.readouts().pitch);
  });
  ok('with the helicopter assist off, W held 3 s tilts her past 20 degrees as before (the stick is a rate again)', pitch < -20 && ac.rotor.easy === false, `${f1(pitch)} deg`);
}

/* ================================================================== */
/* After a cruise downwind, taps still walk her onto a pad             */
/* ================================================================== */
{
  // The missions' pilot on Ironhead Alpha (missions-fun-heli, v83.1): the
  // cruise's learned lean, carried into the hover, held the nose up and its
  // taps of W never got the last 9 m. The pilot's own shuffle, at 1/60 s.
  setWind(16);
  const { ac, pilot } = hovering(30);
  hold(ac, pilot, ['W'], 100);
  fly(ac, pilot, 25);
  const eIC = ac._rotorAssist.eIC || 0;
  const eIF0 = ac._rotorAssist.eIF || 0;
  const goal = { x: ac.pos.x + 7, z: ac.pos.z + 6 };
  let legs = 0;
  let got = false;
  for (; legs < 40 && !got; legs++) {
    const dx = goal.x - ac.pos.x;
    const dz = goal.z - ac.pos.z;
    if (Math.hypot(dx, dz) < 4 && ac.groundSpeed < 1.2) {
      got = true;
      break;
    }
    const h = (ac.heading * Math.PI) / 180;
    const fwd = dx * Math.sin(h) - dz * Math.cos(h);
    const right = dx * Math.cos(h) + dz * Math.sin(h);
    if (Math.abs(fwd) > 2) hold(ac, pilot, [fwd > 0 ? 'W' : 'S'], clamp(Math.abs(fwd) / 25, 0.15, 0.6));
    if (Math.abs(right) > 2) hold(ac, pilot, [right > 0 ? 'D' : 'A'], clamp(Math.abs(right) / 25, 0.15, 0.6));
    fly(ac, pilot, 2);
  }
  setWind(0);
  ok('after 100 s of cruise downwind in 16 kt, taps of W A S D walk her onto a spot 9 m away', got, `${legs} taps-and-waits, ${f1(Math.hypot(goal.x - ac.pos.x, goal.z - ac.pos.z))} m off at the end (learned lean: cruise ${(eIC * 57.3).toFixed(1)} deg, hover ${(eIF0 * 57.3).toFixed(1)} deg)`);
}

/* ================================================================== */
/* A timed helicopter mission gives the helicopter assist more time    */
/* ================================================================== */
{
  const { MissionRunner } = await import(SRC + 'game/runner.js');
  const { ASSIST_TIME } = easyMod;
  const clockAfter = (opts, timed, secs = 100) => {
    const { ac, pilot } = hovering(10, opts);
    const sim = { aircraft: ac, camera: { position: new THREE.Vector3() }, hud: null, weather, audio: null };
    const r = new MissionRunner(sim);
    r.bindAircraft = () => {};
    let failed = null;
    r.onFail = (e) => (failed = e.reason);
    r.start({ id: 't', name: 't', timeLimit: timed ? 120 : 0, steps: [{ id: 's', check: () => false }] });
    let real = 0;
    for (let i = 0; i < secs * 10 && !failed; i++) {
      fly(ac, pilot, 0.1);
      r.update(0.1);
      real += 0.1;
    }
    return { mission: r.elapsed, real, failed, rate: r.clockRate };
  };
  const easy = clockAfter({ assist: true, easy: true }, true);
  const stab = clockAfter({ assist: true, easy: false }, true);
  const free = clockAfter({ assist: true, easy: true }, false);
  ok(`a timed helicopter mission's clock runs ${ASSIST_TIME}x slower with the helicopter assist: 120 s of limit is ${Math.round(120 * ASSIST_TIME)} s flown`,
    Math.abs(easy.mission - 100 / ASSIST_TIME) < 0.5 && !easy.failed && Math.abs(easy.real - 100) < 0.5,
    `${f1(easy.mission)} mission s after ${f1(easy.real)} s flown, ${easy.failed || 'still running'}`);
  ok('...the real clock with the helicopter assist off, and for a mission with no limit', Math.abs(stab.mission - 100) < 0.5 && Math.abs(free.mission - 100) < 0.5,
    `assist off ${f1(stab.mission)} s; no limit ${f1(free.mission)} s`);
  const late = clockAfter({ assist: true, easy: true }, true, 175);
  ok('...and it still runs out: past 168 s flown, the 120 s mission has failed', /time/i.test(late.failed || ''), `${f1(late.real)} s flown: ${late.failed}`);
}

/* ================================================================== */
/* W held at a mountain wall: she climbs and slows, she does not hit   */
/* ================================================================== */
{
  // Raven Crag (Last Light's map): from 40 m over the valley towards the wall the
  // missions' pilot met at 24 m/s. Before, 4 of these 6 hit it with the height hold
  // climbing as hard as it could.
  TER.applyMap('ravencrag');
  const res = [];
  for (const [tx, tz] of [[444, -4909], [365, -4984], [300, -4800]]) {
    for (const startD of [600, 900]) {
      const dir = Math.atan2(tx, -(tz + 5380));
      const sx = tx - Math.sin(dir) * startD;
      const sz = tz + Math.cos(dir) * startD;
      P.applyAircraft('h145');
      const ac = new P.Aircraft();
      ac.mode = 'simplified';
      ac.hoverAssist = true;
      ac.heliEasy = true;
      ac.reset({ pos: new THREE.Vector3(sx, 0, sz), headingDeg: (dir * 180) / Math.PI, engineOn: true, inAir: true, speed: 0 });
      const low = Math.min(...P.SPEC.gearPoints.map((g) => g.pos.y));
      ac.pos.set(sx, TER.heightAt(sx, sz) + 40 - low, sz);
      ac.vel.set(0, 0, 0);
      ac.onGround = false;
      const pilot = new Pilot();
      pilot.target = pilot.out.throttle = 0.45;
      hold(ac, pilot, ['W'], 60);
      res.push(ac.crashed ? `CRASH ${ac.crashReason}` : 'ok');
    }
  }
  TER.applyMap(TER.MAP.id);
  ok('W held for a minute at Raven Crag\'s mountain wall from six places: she climbs and slows for it, never into it', res.every((x) => x === 'ok'), res.join(', '));
}

console.log(`\nheli-easy: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
