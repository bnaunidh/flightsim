/**
 * REALISTIC MODE, FLOWN: hard but fair. Run with plain node:
 *
 *   node tests/features/realism-flight.mjs
 *
 * 1. A CORRECTLY FLOWN CIRCUIT LANDS. The scripted pilot the aircraft checks
 *    use (./circuit-pilot.js: take-off, a left-hand pattern, a three-degree
 *    final, a landing to a stop) flies a light aeroplane and an airliner on
 *    Realistic with every mechanic on — a standard day, a hot day, and a wet
 *    runway — and lands each without breaking anything.
 * 2. EACH MECHANIC BITES WHEN IT SHOULD: a hot day lengthens the take-off run;
 *    ice raises the stall and anti-ice clears it; flaps and gear left out past
 *    their limits jam and tear; too much g bends the wing, twice breaks it;
 *    hard braking heats the brakes until they fade; a wet or snowy runway
 *    lengthens the stop; the wing drops in a yawed stall and recovers with the
 *    stick forward; fuel goes with the power and the height; the altimeter
 *    reads wrong until it is set.
 * 3. THE TAKE-OFF SPEEDS: the roll is called in order at the right speeds;
 *    rejected below V1 it stops on the runway, above V1 it runs off the end;
 *    a wet runway and a hot day bring V1 down; REF on the approach.
 */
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
const T = await import(SRC + 'aircraft/types.js');
const TER = await import(SRC + 'world/terrain.js');
const RX = await import(SRC + 'features/realism/core.js');
const R = await import(SRC + 'features/realism/rules.js');
const { circuitPilot } = await import(new URL('./circuit-pilot.js', import.meta.url).href);

const KT = 1.94384;
let passed = 0;
let failed = 0;
const ok = (n, p, d = '') => {
  if (p) passed++;
  else failed++;
  console.log(`${p ? 'PASS' : 'FAIL'} ${n}${d !== '' ? ` -- ${d}` : ''}`);
};

function sky(rain = 0) {
  return {
    windVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0),
    gustVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0),
    turbulenceLevel: () => 0,
    cond: { rain, cloud: 0 },
    time_s: 0, downdraft: 0, vortex: null, hour: 14,
  };
}
function runway() {
  TER.applyMap('kestrel');
  const r = TER.AIRPORT.runway;
  return { len: r.length, x0: r.cx - r.length / 2, start: r.cx - r.length / 2 + 80, end: r.cx + r.length / 2, elev: TER.heightAt(r.cx, r.cz), z: r.cz, half: r.halfWidth };
}
/** A flight: the aeroplane, a sim the feature can read, and a step that runs the feature then the flight model. */
function flight(id, { difficulty = 'realistic', env = {}, rain = 0, air = null } = {}) {
  const rw = runway();
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  ac.difficulty = difficulty;
  ac.mode = difficulty === 'realistic' ? 'realistic' : 'simplified';
  const weather = sky(rain);
  if (air) {
    ac.reset({ pos: new THREE.Vector3(9000, air.altM, 9000), headingDeg: 90, speed: air.speed, altAGL: null, gearDown: false, engineOn: true });
    ac.pos.y = air.altM;
    ac.onGround = false;
    ac.gearDown = false;
    ac.gearPos = 0;
  } else {
    ac.reset({ pos: new THREE.Vector3(rw.start, rw.elev, rw.z), headingDeg: 90, engineOn: true });
  }
  const sim = { aircraft: ac, weather, settings: { difficulty }, state: 'flying', mode: 'free', aircraftType: T.getAircraft(id), rxEnv: { surfaceC: 15, inCloud: 0, snow: 0, qnh: 1013, antiIce: false, humidity: 0.2, ...env } };
  const step = (ctrl, frames = 1, each = null) => {
    for (let f = 0; f < frames && !ac.crashed; f++) {
      RX.stepRealism(sim, 1 / 60);
      for (let k = 0; k < 2; k++) {
        if (ctrl) Object.assign(ac.controls, typeof ctrl === 'function' ? ctrl() : ctrl);
        ac.update(1 / 120, weather);
      }
      if (each) each();
    }
  };
  return { ac, sim, rw, weather, step };
}

/* ---------------------------------------------------------------- 1. circuits */
function circuit(id, opts = {}) {
  const F = flight(id, opts);
  const { ac, rw, sim } = F;
  const t = T.getAircraft(id);
  const preset = opts.flaps ?? 1;
  ac.setFlaps(preset);
  // Flown properly: by the reference card's speeds for the weight it is at (not the brochure's), with the
  // feet awake (rudder against the slip, as the ball asks) and never slower than 1.2 times the stall.
  RX.stepRealism(sim, 1 / 30);
  const card = RX.speedsNow(sim);
  const perf = { ...T.performanceFor(id), stallClean: card.vs1, stallLanding: card.vs0 };
  const pilot = circuitPilot({ ac, runway: { x0: rw.x0, z0: rw.z, headingDeg: 90, length: rw.len, elev: rw.elev }, perf, giant: !!t.minRunway, heightAt: TER.heightAt, gear: (d) => { ac.gearDown = d; },
    // The flap lever only below that setting's limit on the card (the pilot asks again every frame until it is).
    flaps: (s) => { if (s <= ac.flapStep() || ac.ias * KT < card.vfe[Math.max(0, s - 1)] - 3) ac.setFlaps(s); } });
  const proper = (c) => {
    if (ac.onGround) return c;
    const out = { ...c, yaw: clamp((ac.beta || 0) * 4.5, -1, 1) };
    const floor = (ac.flaps > 0.5 ? card.vs0 : card.vs1) * 1.2 / KT;
    if (pilot.phase !== 'flare') {
      // The stick comes forward as the speed comes back to the floor (and the power on): no steeper than it can climb.
      out.pitch = Math.min(out.pitch, clamp(0.1 + (ac.ias - floor) * 0.04, -0.25, 0.75));
      if (ac.ias < floor) out.throttle = 1;
    }
    return out;
  };
  let secs = 0;
  const notes = [];
  let maxBrake = 0;
  while (!pilot.done && secs < 900) {
    const c = proper(pilot.step(1 / 30));
    RX.stepRealism(sim, 1 / 30);
    for (let k = 0; k < 4; k++) {
      Object.assign(ac.controls, c);
      ac.update(1 / 120, F.weather);
    }
    secs += 1 / 30;
    if (ac.rx) {
      while (ac.rx.notes.length) notes.push(ac.rx.notes.shift().id);
      maxBrake = Math.max(maxBrake, ac.rx.brakeC);
    }
    if (ac.crashed) pilot.fail(`crashed: ${ac.crashReason} (${pilot.phase})`);
  }
  if (!pilot.done) pilot.fail(`timed out (${pilot.phase})`);
  const S = pilot.state;
  const rx = ac.rx;
  const broke = rx ? (rx.flapsJam != null || rx.gearHurt || rx.tyreBurst || rx.gStage > 0) : false;
  return { ok: pilot.ok && S.stopAlong < rw.len - 20 && Math.abs(S.stopCross) < rw.half - 2, secs, log: pilot.log.slice(-3).join('; '), notes, broke, maxBrake, attached: !!rx, stop: S.stopAlong };
}
for (const [id, name] of [['skylark', 'a light aeroplane (the Skylark)'], ['a320', 'an airliner (the A320)']]) {
  for (const [what, opts] of [['a standard day', {}], ['a hot day (35 C)', { env: { surfaceC: 35 } }], ['a wet runway', { rain: 0.8 }], ['a cold damp day, carb heat and anti-ice as needed', { env: { surfaceC: 3, humidity: 0.9, antiIce: true } }]]) {
    const c = circuit(id, opts);
    ok(`${name}, ${what}: a correctly flown circuit on Realistic takes off, flies the pattern, lands and stops on the runway`, c.ok && c.attached, `${Math.round(c.secs)} s, stopped ${Math.round(c.stop)} m along; ${c.log}`);
    ok(`${name}, ${what}: nothing broke (no jammed flaps, torn gear, burst tyre or bent wing) and the brakes stayed under their fade`, !c.broke && c.maxBrake < R.BRAKE.fadeFrom, `brakes peaked ${Math.round(c.maxBrake)} C; said: ${c.notes.join(', ') || 'nothing'}`);
  }
}

/* ---------------------------------------------------------------- 2. each mechanic */
/** The take-off roll to lift-off, full power, rotating at the type's speed. */
function takeoffRoll(id, opts) {
  const F = flight(id, opts);
  const { ac, rw } = F;
  ac.setFlaps(1);
  const vr = (T.performanceFor(id).stallLanding * 1.25) / KT;
  let lift = null;
  for (let f = 0; f < 60 * 90 && lift === null && !ac.crashed; f++) {
    F.step({ throttle: 1, pitch: ac.ias > vr ? 0.35 : 0, roll: 0, yaw: 0, brakes: 0 });
    if (!ac.onGround && ac.agl > 1) lift = ac.pos.x - rw.start;
  }
  return lift;
}
for (const id of ['skylark', 'a320']) {
  const cool = takeoffRoll(id, { env: { surfaceC: 15 } });
  const hot = takeoffRoll(id, { env: { surfaceC: 40 } });
  const cold = takeoffRoll(id, { env: { surfaceC: -10 } });
  ok(`${id}: a hot day (40 C) needs more runway than a standard one, a cold one (-10 C) less`, hot > cool * 1.06 && cold < cool * 0.99, `${Math.round(cold)} / ${Math.round(cool)} / ${Math.round(hot)} m`);
}
{
  const F = flight('skylark', { env: { surfaceC: 40 } });
  F.step(null, 2);
  ok('the card\'s density altitude on a 40 C day at the field is about 3,000 ft above it', Math.abs(F.ac.rx.daFt - F.ac.pos.y * 3.28084 - 2970) < 150, `${Math.round(F.ac.rx.daFt)} ft`);
}

// Ice.
{
  const F = flight('skylark', { env: { surfaceC: 2, inCloud: 1 }, air: { altM: 1500, speed: 50 } });
  const hold = () => ({ throttle: 0.8, pitch: clamp((1500 - F.ac.pos.y) * 0.004 - F.ac.vs * 0.03, -0.4, 0.4), roll: -F.ac.bankAngleRad() * 1.2, yaw: 0 });
  F.step(hold, 60 * 150);
  const iced = F.ac.rx.ice;
  const vs0 = RX.speedsNow(F.sim).vs1;
  ok('in cloud below freezing with the anti-ice off, ice builds on the wing', iced > 0.5, `ice ${iced.toFixed(2)} after 150 s at ${F.ac.rx.oatC.toFixed(1)} C`);
  ok('the ice lifts less, drags more and stalls earlier (the rules the flight model reads)', F.ac.rx.liftK < 0.92 && F.ac.rx.cdAdd > 0.012 && F.ac.rx.aStallCut > 0.03);
  ok('the ice said so once', F.ac.rx.notes.some((n) => n.id === 'ice'));
  F.sim.rxEnv.antiIce = true;
  F.step(hold, 60 * 25);
  ok('anti-ice clears it in under half a minute', F.ac.rx.ice < 0.02 && F.ac.rx.liftK > 0.99, `ice ${F.ac.rx.ice.toFixed(3)}`);
  ok('the aeroplane was still flying through all of it', !F.ac.crashed, F.ac.crashReason || `${vs0} kt clean stall on the card`);
}
{
  const F = flight('skylark', { env: { surfaceC: 20, inCloud: 1 }, air: { altM: 600, speed: 50 } });
  F.step({ throttle: 0.7, pitch: 0, roll: 0, yaw: 0 }, 60 * 60);
  ok('cloud ABOVE freezing does not ice the wing', F.ac.rx.ice === 0);
}
// Carb ice.
{
  const F = flight('skylark', { env: { surfaceC: 8, humidity: 0.95 }, air: { altM: 600, speed: 45 } });
  const glide = () => ({ throttle: 0.2, pitch: clamp((42 - F.ac.ias) * -0.02, -0.3, 0.3), roll: -F.ac.bankAngleRad() * 1.2, yaw: 0 });
  F.step(glide, 60 * 80);
  const c = F.ac.rx.carbIce;
  ok('a piston single at low power in cool damp air picks up carburettor ice, and loses power', c > 0.5 && F.ac.rx.thrustK < 0.75, `carb ice ${c.toFixed(2)}, power x${F.ac.rx.thrustK.toFixed(2)}`);
  F.sim.rxEnv.antiIce = true;
  F.step(glide, 60 * 12);
  ok('carb heat clears it (and costs a tenth of the power while it is on)', F.ac.rx.carbIce < 0.02 && Math.abs(F.ac.rx.thrustK - 0.9) < 0.01);
  const J = flight('a320', { env: { surfaceC: 8, humidity: 0.95 }, air: { altM: 600, speed: 90 } });
  J.step({ throttle: 0.2, pitch: 0, roll: 0, yaw: 0 }, 60 * 30);
  ok('a jet has no carburettor to ice', J.ac.rx.carbIce === 0 && J.ac.rx.thrustK === 1);
}

// Flaps and gear past their limits.
{
  const F = flight('skylark', { air: { altM: 1200, speed: 62 } });
  F.ac.flaps = 1;
  F.ac.flapsTarget = 1;
  const V = (F.step(null, 1), F.ac.rx.speeds);
  F.step({ throttle: 1, pitch: -0.12, roll: 0, yaw: 0 }, 60 * 14);
  ok('full flap held far past its limit jams the flaps', F.ac.rx.flapsJam != null, `Vfe ${V.vfe[2]} kt, flew ${Math.round(F.ac.ias * KT)} kt`);
  F.ac.setFlaps(0);
  F.step({ throttle: 0.5, pitch: 0.1, roll: 0, yaw: 0 }, 60 * 6);
  ok('jammed flaps stay where they jammed, whatever the lever says', F.ac.flaps > 0.8);
  const N = flight('skylark', { difficulty: 'normal', air: { altM: 1200, speed: 62 } });
  N.ac.flaps = 1;
  N.ac.flapsTarget = 1;
  N.step({ throttle: 1, pitch: -0.12, roll: 0, yaw: 0 }, 60 * 14);
  N.ac.setFlaps(0);
  N.step({ throttle: 0.5, pitch: 0.1, roll: 0, yaw: 0 }, 60 * 6);
  ok('on Normal the same dive jams nothing', !N.ac.rx && N.ac.flaps < 0.2);
}
{
  const F = flight('a320', { air: { altM: 2000, speed: 120 } });
  F.ac.gearDown = true;
  F.ac.gearPos = 1;
  F.step({ throttle: 1, pitch: -0.1, roll: 0, yaw: 0 }, 60 * 30);
  ok('the gear left down far past its limit is torn: stuck, and dragging', F.ac.rx.gearHurt && F.ac.failures.gear === true && F.ac.rx.cdAdd >= 0.012, `Vle ${F.ac.rx.speeds.vle} kt, flew ${Math.round(F.ac.ias * KT)} kt`);
  RX.detach(F.ac);
  ok('leaving Realistic takes the feature\'s own failure off again', F.ac.failures.gear === false && F.ac.rx === null);
}
{
  const F = flight('a320', { air: { altM: 1500, speed: 78 } });
  F.ac.gearDown = true;
  F.ac.gearPos = 1;
  F.ac.flaps = 1;
  F.ac.flapsTarget = 1;
  F.step({ throttle: 0.55, pitch: 0.02, roll: 0, yaw: 0 }, 60 * 40);
  ok('an approach flown at approach speed with gear and full flap strains nothing', F.ac.rx.strain.flaps === 0 && F.ac.rx.strain.gear === 0 && !F.ac.rx.gearHurt && F.ac.rx.flapsJam == null, `${Math.round(F.ac.ias * KT)} kt against Vfe ${F.ac.rx.speeds.vfe[2]} / Vle ${F.ac.rx.speeds.vle}`);
}

// Too much g.
{
  const F = flight('skylark', { air: { altM: 2500, speed: 75 } });
  let maxG = 0;
  F.step({ throttle: 1, pitch: 1, roll: 0, yaw: 0 }, 60 * 3, () => { maxG = Math.max(maxG, F.ac.gLoad); });
  const first = F.ac.rx.gStage;
  ok('a full-back pull at high speed in a light aeroplane goes past its 3.8 g and bends the wing', first >= 1 && F.ac.damage.leftWing > 0.2, `${maxG.toFixed(1)} g`);
  ok('bent, not broken: it still flies', !F.ac.crashed && F.ac.rx.gStage === 1);
  const A = flight('a320', { air: { altM: 3000, speed: 150 } });
  A.step({ throttle: 1, pitch: 1, roll: 0, yaw: 0 }, 60 * 4);
  ok('an airliner hauled full back at 290 kt goes past its 2.5 g: bent at least', A.ac.rx.gStage >= 1, `stage ${A.ac.rx.gStage}${A.ac.crashed ? ', ' + A.ac.crashReason : ''}`);
  const G = flight('skylark', { air: { altM: 2500, speed: 45 } });
  let g2 = 0;
  G.step({ throttle: 1, pitch: 1, roll: 0, yaw: 0 }, 60 * 3, () => { g2 = Math.max(g2, G.ac.gLoad); });
  ok('the same pull below manoeuvring speed stalls first and bends nothing', G.ac.rx.gStage === 0 && G.ac.damage.leftWing === 0, `${g2.toFixed(1)} g, Va ${G.ac.rx.speeds.va} kt`);
}

// Brakes, and the runway.
function stopFrom(id, opts, kt) {
  const F = flight(id, opts);
  const { ac } = F;
  for (let f = 0; f < 60 * 80 && ac.ias * KT < kt && !ac.crashed; f++) F.step({ throttle: 1, pitch: 0, roll: 0, yaw: 0, brakes: 0 });
  const x0 = ac.pos.x;
  let peak = 0;
  for (let f = 0; f < 60 * 120 && ac.groundSpeed > 1 && !ac.crashed; f++) {
    F.step({ throttle: 0, pitch: 0, roll: 0, yaw: 0, brakes: 1 });
    if (ac.rx) peak = Math.max(peak, ac.rx.brakeC);
  }
  return { dist: ac.pos.x - x0, peak, F };
}
{
  const dry = stopFrom('a320', {}, 100);
  const wet = stopFrom('a320', { rain: 1 }, 100);
  const snow = stopFrom('a320', { env: { snow: 1 } }, 100);
  const normalWet = stopFrom('a320', { difficulty: 'normal', rain: 1 }, 100);
  const normalDry = stopFrom('a320', { difficulty: 'normal' }, 100);
  ok('a wet runway lengthens the stop on Realistic, and lying snow more', wet.dist > dry.dist * 1.15 && snow.dist > wet.dist * 1.1, `dry ${Math.round(dry.dist)} m, wet ${Math.round(wet.dist)} m, snow ${Math.round(snow.dist)} m`);
  ok('on Normal a wet runway brakes exactly as a dry one does (as it always has)', Math.abs(normalWet.dist - normalDry.dist) < 1e-6, `${normalDry.dist.toFixed(3)} / ${normalWet.dist.toFixed(3)} m`);
  ok('one hard stop from 100 kt warms an airliner\'s brakes without fading them', dry.peak > 120 && dry.peak < R.BRAKE.fadeFrom, `${Math.round(dry.peak)} C`);
  // Again and again without cooling: accelerate-stop until they fade.
  const F = dry.F;
  let stops = 1;
  while (F.ac.rx.brakeC < R.BRAKE.fadeFrom + 60 && stops < 14 && !F.ac.crashed) {
    // Back to the start of the runway, no time to cool: the brakes are what is being tried, not the runway.
    F.ac.pos.x = F.rw.start;
    for (let f = 0; f < 60 * 40 && F.ac.ias * KT < 100; f++) F.step({ throttle: 1, pitch: 0, roll: 0, yaw: 0, brakes: 0 });
    for (let f = 0; f < 60 * 60 && F.ac.groundSpeed > 1; f++) F.step({ throttle: 0, pitch: 0, roll: 0, yaw: 0, brakes: 1 });
    stops++;
  }
  ok('riding them stop after stop heats them past the fade, and the brakes say so', F.ac.rx.brakeC > R.BRAKE.fadeFrom && F.ac.rx.brakeK < 1 && F.ac.rx.notes.some((n) => n.id === 'brakesHot'), `${Math.round(F.ac.rx.brakeC)} C after ${stops} stops, x${F.ac.rx.brakeK.toFixed(2)}`);
  const hot = F.ac.rx.brakeC;
  F.step({ throttle: 0, brakes: 0, pitch: 0, roll: 0, yaw: 0 }, 60 * 240);
  ok('parked, they cool', F.ac.rx.brakeC < hot * 0.7, `${Math.round(hot)} -> ${Math.round(F.ac.rx.brakeC)} C in four minutes`);
}

// The wing that drops.
{
  /** Power off, the nose held up until it stalls, then the stick held back for `hold` seconds with `yaw` on the pedals. */
  const stallIt = (yaw, hold = 4) => {
    const F = flight('skylark', { air: { altM: 1500, speed: 34 } });
    let maxBank = 0;
    for (let f = 0; f < 60 * 30 && !F.ac.stalled; f++) F.step({ throttle: 0.1, pitch: clamp((1500 - F.ac.pos.y) * 0.01 - F.ac.vs * 0.05 + 0.1, -0.2, 0.7), roll: clamp(-F.ac.bankAngleRad() * 1.5, -0.5, 0.5), yaw: 0 });
    const yStall = F.ac.pos.y;
    F.step({ throttle: 0.1, pitch: 0.7, roll: 0, yaw }, 60 * hold, () => { maxBank = Math.max(maxBank, Math.abs(F.ac.bankAngleDeg())); });
    return { F, maxBank, yStall };
  };
  const A = stallIt(-0.6, 3);
  ok('stalled with rudder held, a wing drops (past 40 degrees of bank) and the game says how to recover', A.maxBank > 40 && A.F.ac.rx.notes.some((n) => n.id === 'wingdrop'), `${A.maxBank.toFixed(0)} deg`);
  // Recover: power off, stick forward and opposite rudder until the turning stops; then ease out of the dive at
  // about 2 g (not a yank: that is how wings come off) and put the power back on as the nose comes to the horizon.
  const F = A.F;
  let low = F.ac.pos.y;
  const each = () => { low = Math.min(low, F.ac.pos.y); };
  for (let f = 0; f < 60 * 6 && (F.ac.stalled || Math.abs(F.ac.omega.y) > 0.15 || f < 30); f++) F.step({ throttle: 0, pitch: -0.4, roll: 0, yaw: clamp(F.ac.omega.y * 2, -1, 1) }, 1, each);
  F.step(() => {
    const diving = F.ac.vs < -1.5;
    return {
      throttle: diving ? 0 : 0.8,
      pitch: diving ? clamp((2.1 - F.ac.gLoad) * 0.25, 0, 0.3) : clamp(-F.ac.vs * 0.03 - F.ac.omega.x * 0.4, -0.2, 0.2),
      roll: clamp(-F.ac.bankAngleRad() * 1.5 - F.ac.omega.z * 0.4, -1, 1),
      yaw: clamp((F.ac.beta || 0) * 4, -1, 1),
    };
  }, 60 * 14, each);
  ok('power off, stick forward, opposite rudder, then an EASY pull out: it recovers within 1,500 ft, nothing bent', !F.ac.crashed && !F.ac.stalled && F.ac.rx.gStage === 0 && Math.abs(F.ac.bankAngleDeg()) < 20 && low > A.yStall - 457 && Math.abs(F.ac.vs) < 4,
    `lowest ${Math.round((A.yStall - low) * 3.28084)} ft under the stall, bank ${F.ac.bankAngleDeg().toFixed(0)} deg, ${Math.round(F.ac.ias * KT)} kt, ${Math.round(F.ac.vs * 196.85)} fpm${F.ac.stalled ? ', STALLED' : ''}${F.ac.crashed ? ', ' + F.ac.crashReason : ''}`);
  const L = stallIt(0);
  ok('a straight stall with the ball in the middle drops no wing', L.maxBank < 25, `${L.maxBank.toFixed(0)} deg`);
}

// Fuel.
{
  const burn = (id, altM, throttle, speed) => {
    const F = flight(id, { air: { altM, speed } });
    const f0 = F.ac.fuel;
    F.step({ throttle, pitch: 0, roll: 0, yaw: 0 }, 60 * 20);
    return (f0 - F.ac.fuel) / 20;
  };
  const low = burn('a320', 600, 1, 120);
  const high = burn('a320', 10000, 1, 200);
  const idle = burn('a320', 600, 0, 120);
  ok('a jet at full power burns far less up high than low down, and little at idle', high < low * 0.6 && idle < low * 0.3, `${low.toFixed(2)} / ${high.toFixed(2)} / ${idle.toFixed(2)} per s`);
  P.applyAircraft('a320');
  const mins = P.SPEC.fuelCapacity / low / 60;
  ok('full power on the deck empties an airliner\'s tanks in about an hour and a quarter: fuel is a thing to plan', mins > 50 && mins < 110, `${mins.toFixed(0)} min`);
}
{
  const F = flight('a320', {});
  // The load is weighed five times a second, the card's speeds every two seconds: give each its moment.
  const settle = () => { F.step(null, 15); F.ac.rx.speedsT = 0; F.step(null, 2); };
  settle();
  const full = F.ac.rx.massAdd;
  const heavy = F.ac.rx.speeds.vr;
  F.ac.fuel = P.SPEC.fuelCapacity * 0.1;
  settle();
  ok('full tanks are heavier than the aeroplane Normal flies, nearly empty ones lighter', full > 0 && F.ac.rx.massAdd < 0, `${Math.round(full)} kg / ${Math.round(F.ac.rx.massAdd)} kg`);
  ok('and the card\'s rotate speed follows the weight', heavy > F.ac.rx.speeds.vr, `${heavy} kt full, ${F.ac.rx.speeds.vr} kt light`);
  F.sim.rxEnv.payload = 1;
  settle();
  const loaded = F.ac.rx.load.cgShift;
  F.sim.rxEnv.payload = 0;
  settle();
  ok('a full cabin moves the centre of gravity aft of an empty one', loaded > F.ac.rx.load.cgShift, `${loaded.toFixed(3)} / ${F.ac.rx.load.cgShift.toFixed(3)} of the chord`);
}

// The altimeter and the needle.
{
  const F = flight('skylark', { env: { qnh: 1013 }, air: { altM: 900, speed: 50 } });
  F.step({ throttle: 0.7, pitch: 0, roll: 0, yaw: 0 }, 30);
  const r0 = F.ac.rx.inst(F.ac.readouts());
  ok('set right, the altimeter reads true', Math.abs(r0.altFt - F.ac.alt * 3.28084) < 1);
  F.sim.rxEnv.qnh = 998;
  F.step({ throttle: 0.7, pitch: 0, roll: 0, yaw: 0 }, 60 * 400);
  const err = F.ac.rx.altErrFt;
  ok('the pressure falls 15 hPa and it over-reads by about 400 ft ("high to low, look out below")', err > 330 && err < 420 && F.ac.rx.altState === 'reset', `${Math.round(err)} ft`);
  const set = RX.setAltimeter(F.sim);
  F.step(null, 1);
  ok('ALTIMETER sets the field\'s pressure and it reads true again', set.hpa === Math.round(F.ac.rx.qnh) && Math.abs(F.ac.rx.altErrFt) < 20 && F.ac.rx.altState === '');
  const H = flight('a320', { env: { qnh: 1000 }, air: { altM: 6500, speed: 200 } });
  H.step({ throttle: 0.8, pitch: 0, roll: 0, yaw: 0 }, 5);
  ok('above 18,000 ft the altimeter wants STANDARD', H.ac.rx.altState === 'std');
  ok('and ALTIMETER up there sets 1013', RX.setAltimeter(H.sim).std === true && (H.step(null, 1), H.ac.rx.altState === ''));
  const V = flight('skylark', { air: { altM: 900, speed: 50 } });
  V.step({ throttle: 1, pitch: 0, roll: 0, yaw: 0 }, 60 * 4);
  V.step({ throttle: 1, pitch: 0.5, roll: 0, yaw: 0 }, 60);
  const shown = V.ac.rx.inst(V.ac.readouts()).vsFpm;
  ok('the vertical speed needle lags a pull-up in a light aeroplane', Math.abs(shown - V.ac.vs * 196.85) > 150, `${Math.round(shown)} shown, ${Math.round(V.ac.vs * 196.85)} real`);
}

// 250 below 10.
{
  const F = flight('a320', { air: { altM: 2000, speed: 150 } });
  F.step({ throttle: 1, pitch: -0.15, roll: 0, yaw: 0 }, 60 * 12);
  ok('over 250 kt below 10,000 ft is called', F.ac.rx.fast250 && F.ac.rx.notes.some((n) => n.id === '250'), `${Math.round(F.ac.ias * KT)} kt`);
}

// The take-off: V1, rotate, V2 (the owner, 2026-12-16: "can we add v1 etc stuff").
{
  /** A take-off roll from the start of Kestrel's 09 with `runwayM` of runway ahead, the feet keeping it straight. */
  const roll = (id, { runwayM = 1020, rain = 0, difficulty = 'realistic', abortAt = null, rotate = true, secs = 60, env = {} } = {}) => {
    const F = flight(id, { difficulty, rain, env: { runwayM, ...env } });
    const { ac, rw } = F;
    ac.setFlaps(1);
    const feet = () => -clamp((ac.pos.z - rw.z) * 0.05 + (ac.vel.z || 0) * 0.3, -1, 1);
    F.step({ throttle: 0, brakes: 1, pitch: 0, roll: 0, yaw: 0 }, 90);
    const to = ac.rx ? { ...ac.rx.to } : null;
    const bugs0 = ac.rx && ac.rx.bugs ? { mode: ac.rx.bugs.mode, list: ac.rx.bugs.list.map((b) => `${b.label}${b.kt}`).join(' ') } : null;
    const calls = [];
    const x0 = ac.pos.x;
    const drain = () => { if (ac.rx) while (ac.rx.calls.length) { const c = ac.rx.calls.shift(); calls.push({ ...c, air: !ac.onGround }); } };
    const cut = abortAt ? abortAt(to) : Infinity;
    let frozen = true;
    for (let f = 0; f < 60 * secs && !ac.crashed; f++) {
      if (ac.ias * KT >= cut && ac.onGround) break;
      F.step({ throttle: 1, brakes: 0, pitch: rotate && to && ac.ias * KT >= to.vr ? (ac.onGround ? 0.3 : 0.1) : 0, roll: ac.onGround ? 0 : -ac.bankAngleRad() * 1.2, yaw: ac.onGround ? feet() : 0 });
      drain();
      if (ac.rx && ac.rx.roll && ac.rx.roll.to.v1 !== to.v1) frozen = false;
      if (!ac.onGround && (ac.agl > 250 || calls.some((c) => c.id === 'v2'))) break;
    }
    const cutKt = ac.ias * KT;
    if (abortAt) {
      // Half a second to see it, then the throttle shut and the brakes full on, to a stop.
      F.step({ throttle: 1, brakes: 0, pitch: 0, roll: 0, yaw: feet() }, 30);
      for (let f = 0; f < 60 * 90 && ac.groundSpeed > 0.5 && !ac.crashed; f++) F.step({ throttle: 0, brakes: 1, pitch: 0, roll: 0, yaw: feet() });
    }
    drain();
    const notes = ac.rx ? ac.rx.notes.map((n) => n.id) : [];
    return { F, ac, to, bugs0, calls, frozen, cutKt, used: ac.pos.x - x0, notes, rto: ac.rx ? ac.rx.rto : null };
  };
  const A = roll('a320');
  const ids = A.calls.map((c) => c.id).join(',');
  ok('an A320\'s take-off on Realistic: V1 at or under VR, VR under V2, for Kestrel\'s runway', A.to && A.to.v1 <= A.to.vr && A.to.vr < A.to.v2 && A.to.runwayM === 1020 && !A.to.short, A.to ? A.to.line : 'no data');
  ok('standing at the start, the speed tape carries the marks 1, R and 2', A.bugs0 && A.bugs0.mode === 'to' && A.bugs0.list === `1${A.to.v1} R${A.to.vr} 2${A.to.v2}`, A.bugs0 ? A.bugs0.list : 'none');
  ok('the roll is called in order: eighty knots, V1, rotate, positive rate, V2', ids === 'v80kt,v1,rotate,positiveRate,v2', ids);
  const at = Object.fromEntries(A.calls.map((c) => [c.id, c]));
  ok('each call comes at its speed (within three knots), "positive rate" and "V2" only once it is climbing', !!at.v2 && at.v80kt.kt >= 80 && at.v80kt.kt <= 83 && at.v1.kt >= A.to.v1 && at.v1.kt <= A.to.v1 + 3 && at.rotate.kt >= A.to.vr && at.rotate.kt <= A.to.vr + 3 && at.positiveRate.air && at.v2.air && at.v2.kt >= A.to.v2 && !at.v1.air,
    A.calls.map((c) => `${c.id}@${c.kt}`).join(' '));
  ok('the numbers a roll began with stay its numbers to the end (V1 does not move as the runway goes by)', A.frozen);
  const S = roll('skylark');
  ok('a light single: no V1 on the card, R and 2 on the tape, and the only call is "rotate"', S.to.v1 === null && S.bugs0.list === `R${S.to.vr} 2${S.to.v2}` && S.calls.map((c) => c.id).join() === 'rotate', `${S.bugs0.list}; ${S.calls.map((c) => c.id).join()}`);
  const N = roll('a320', { difficulty: 'normal', secs: 30 });
  ok('on Normal the same roll has no V-speeds, no marks and no calls at all', N.to === null && N.bugs0 === null && N.calls.length === 0 && !N.ac.rx);
  // Rejected: 650 m of runway ahead holds an A320's V1 well under its rotate speed.
  const D = roll('a320', { runwayM: 650, abortAt: () => Infinity, secs: 0 });
  ok('650 m ahead holds the A320\'s V1 down, well under VR', D.to.limited && D.to.v1 < D.to.vr - 8, D.to.line);
  const lo = roll('a320', { runwayM: 650, abortAt: (t) => t.v1 - 2 });
  ok('rejected just BELOW V1: it stops on the runway that was ahead, and is told it will', lo.used < 650 && lo.notes.includes('rtoLow') && !lo.notes.includes('rtoHigh') && lo.ac.onGround, `cut at ${Math.round(lo.cutKt)} kt (V1 ${lo.to.v1}), stopped after ${Math.round(lo.used)} m of 650`);
  const hi = roll('a320', { runwayM: 650, abortAt: (t) => t.v1 + 10 });
  ok('rejected ten knots ABOVE V1: it runs off the end, and is told once what V1 meant', hi.used > 650 && hi.notes.includes('rtoHigh') && hi.notes.filter((n) => n === 'rtoHigh').length === 1, `cut at ${Math.round(hi.cutKt)} kt (V1 ${hi.to.v1}), stopped after ${Math.round(hi.used)} m of 650`);
  ok('a rejected roll makes no more calls (no "rotate" after the brakes went on)', !lo.calls.some((c) => c.id === 'rotate') && lo.calls.every((c) => c.id === 'v80kt' || c.id === 'v1'), lo.calls.map((c) => c.id).join() || 'none');
  const late = roll('a320', { runwayM: 3000, abortAt: (t) => t.vr + 3, rotate: false });
  ok('with room to stop from any speed (3 km ahead, V1 = VR), a late rejection is called late, not an overrun — and it stops', !late.to.limited && late.notes.includes('rtoLate') && !late.notes.includes('rtoHigh') && late.used < 3000, `stopped after ${Math.round(late.used)} m`);
  const wet = roll('a320', { runwayM: 900, rain: 0.8, abortAt: () => Infinity, secs: 0 });
  const dry = roll('a320', { runwayM: 900, abortAt: () => Infinity, secs: 0 });
  ok('a wet runway brings V1 down (the brakes give a quarter less)', wet.to.v1 < dry.to.v1 && wet.to.grip === 'wet', `dry ${dry.to.v1}, wet ${wet.to.v1}`);
  const hot = roll('a320', { runwayM: 900, abortAt: () => Infinity, secs: 0, env: { surfaceC: 40 } });
  ok('so does a hot day (thin air: slower to speed, faster over the ground)', hot.to.v1 < dry.to.v1 && hot.to.needM > dry.to.needM, `15 C ${dry.to.v1} (${dry.to.needM} m), 40 C ${hot.to.v1} (${hot.to.needM} m)`);
  const still = roll('a320', { runwayM: 480, abortAt: () => Infinity, secs: 0 });
  const short = roll('a320', { runwayM: 480, abortAt: () => 30 });
  ok('480 m ahead: "Runway too short at this weight" — on the card while it stands, and said once as the power goes on', still.to.short && still.to.needM > 480 && !still.notes.includes('short') && short.notes.filter((n) => n === 'short').length === 1, `needs ${short.to.needM} m`);
  const V = roll('vanguard', { runwayM: 700, abortAt: (t) => t.v1 - 2 });
  ok('a fighter rejected below its V1 (refusal speed) stops too, for all the push it has', V.to.v1 < V.to.vr && V.used < 700, `V1 ${V.to.v1} of VR ${V.to.vr}; stopped after ${Math.round(V.used)} m of 700`);
  // The approach: REF on the tape.
  const L = flight('a320', { air: { altM: 400, speed: 80 } });
  L.ac.gearDown = true;
  L.ac.gearPos = 1;
  L.ac.flaps = 1;
  L.ac.flapsTarget = 1;
  L.step({ throttle: 0.5, pitch: 0.02, roll: 0, yaw: 0 }, 30);
  const b = L.ac.rx.bugs;
  ok('on the approach (gear or flaps out, low) the tape carries REF at 1.3 times the stall', b && b.mode === 'app' && b.list.length === 1 && b.list[0].label === 'REF' && b.list[0].kt === L.ac.rx.speeds.vref, b ? `${b.list[0].label} ${b.list[0].kt}` : 'none');
  const U = flight('a320', { air: { altM: 3000, speed: 150 } });
  U.step({ throttle: 0.7, pitch: 0, roll: 0, yaw: 0 }, 30);
  ok('clean and high there are no marks', U.ac.rx.bugs === null);
}

function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
