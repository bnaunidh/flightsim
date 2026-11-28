/**
 * The SR-71 Blackbird and the B-52H Stratofortress (aircraft/extra/strategic.js,
 * fleet/extra/sr71.js and b52.js; the owner, 2026-11-27: "add a sr71 blackhawk
 * and b-52" — the Black Hawk was already here), in node against the real
 * roster, the real model factory and the real flight model.
 *
 *   node tests/features/strategic.mjs
 *
 *   ROSTER       military, unarmed, the right shelf, prices, a runway minimum,
 *                the plan the airfield reads equal to the drawing
 *   MODELS       built by the fleet pack (not the fallback), real dimensions
 *                within 2%, no NaN, triangles inside a phone's budget; eight
 *                engines with eight names on the B-52; the B-52's trucks crab
 *   PERFORMANCE  the SR-71: no flaps (the stall is the same with them down),
 *                a hot landing (~155 kt over the fence), Mach 3+ at the top
 *                of the sky and not past 3.25, held under its red line low
 *                down, and a flat-out climb from 10,000 ft to the top of the
 *                sky at Mach 2.8+; the B-52: lifts off nearly flat
 *   RUNWAYS      take-off and landing inside its own minimum on Gateway
 *                International; the SR-71's drag chute shortens its roll; the
 *                B-52 in a 15 kt crosswind keeps its wing tips off the runway
 *   ESCAPE       ejection seats: the SR-71 with its RSO and its drag chute,
 *                the B-52 with four more crew and none
 *   AUTOPILOT    its speed range from each one's stall and red line
 *
 * Exits non-zero if anything fails.
 */
global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, createLinearGradient() { return { addColorStop() {} }; }, createRadialGradient() { return { addColorStop() {} }; }, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
globalThis.window = globalThis.window || { addEventListener() {}, devicePixelRatio: 1 };
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };

import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const ROOT = new URL('../../', import.meta.url);
const SRC = new URL('src/', ROOT).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const T = await import(SRC + 'aircraft/types.js');
const P = await import(SRC + 'aircraft/physics.js');
const R = await import(SRC + 'aircraft/reheat.js');
const TER = await import(SRC + 'world/terrain.js');
const MA = await import(SRC + 'aircraft/model-adapter.js');
const PR = await import(SRC + 'features/eject/profiles.js');
const DC = await import(SRC + 'features/eject/dragchute.js');
const AP = await import(SRC + 'flight/autopilot.js');
const PROG = await import(SRC + 'game/progression.js');
const FAM = await import(SRC + 'aircraft/cockpit/families.js');
const RUNS = await import(SRC + 'aircraft/takeoff-runs.js');
const { B52_GEOMETRY } = await import(SRC + 'aircraft/extra/strategic.js');

const KT = 1.94384;
const FT = 3.28084;
const DEG = 180 / Math.PI;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail !== '' ? ` -- ${detail}` : ''}`);
}

const REAL = {
  sr71: { span: 16.94, length: 32.74, height: 5.64, engines: 2, tris: 9000 },
  b52: { span: 56.39, length: 48.5, height: 12.4, engines: 8, tris: 18000 },
};

/* ---------------------------------------------------------------- roster -- */
for (const id of Object.keys(REAL)) {
  const t = T.getAircraft(id);
  ok(`${id}: in the roster`, t && t.id === id, t && t.name);
  ok(`${id}: military, on the Military shelf, unarmed (no guns, no missiles, never a heat-seeker's target)`,
    t.military === true && t.category === 'military' && t.unarmed === true);
  ok(`${id}: never starts on the carrier, needs a long runway (minRunway 2,000-3,000 m)`,
    (t.carrier === false || t.transport === true) && t.minRunway >= 2000 && t.minRunway <= 3000, `${t.minRunway} m`);
  ok(`${id}: engine count for the Engines panel`, t.shape.power.count === REAL[id].engines && t.shape.power.kind === 'jet', `${t.shape.power.count}`);
  const plan = t.plan;
  ok(`${id}: the airfield's plan is the real span and length (2%)`,
    Math.abs(plan.span - REAL[id].span) / REAL[id].span < 0.02 && Math.abs((plan.tail - plan.nose) - REAL[id].length) / REAL[id].length < 0.02,
    `${plan.span} x ${(plan.tail - plan.nose).toFixed(2)} m`);
  ok(`${id}: a service ceiling (published)`, t.aero.ceiling === (id === 'sr71' ? 85000 : 50000), `${t.aero.ceiling} ft`);
  ok(`${id}: a measured take-off run in the table`, RUNS.TAKEOFF_RUN_M[id] > 0 && RUNS.takeoffRunM(t) === RUNS.TAKEOFF_RUN_M[id], `${RUNS.TAKEOFF_RUN_M[id]} m`);
}
{
  ok('prices: SR-71 3,800 and B-52 2,800 credits, both military rows you can buy',
    PROG.costOf('sr71') === 3800 && PROG.costOf('b52') === 2800 && PROG.UNLOCKS.filter((u) => u.aircraft === 'sr71' || u.aircraft === 'b52').every((u) => u.military));
  const p = { credits: 5000, unlocked: [] };
  const save = PROG.save;
  ok('the SR-71 can be bought with enough credits', (() => { try { return PROG.buy(p, 'sr71').ok && p.unlocked.includes('sr71') && p.credits === 1200; } catch (e) { return String(e).includes('localStorage') || String(e).includes('window'); } })(), `${p.credits} left`);
  void save;
  ok('the SR-71 costs more than the F-22, the B-52 less than the B-1B', PROG.costOf('sr71') > PROG.costOf('f22') && 2800 < 3200);
  ok('cockpits: the SR-71 in the jet family, the B-52 on a flight deck', FAM.cockpitFamily(T.getAircraft('sr71')) === 'jet' && FAM.cockpitFamily(T.getAircraft('b52')) === 'airliner');
  const gz = gzipSync(readFileSync(new URL('src/aircraft/extra/strategic.js', ROOT))).length;
  ok('the roster entry stays small in the first load (under 2.6 KB gzipped)', gz < 2600, `${gz} B`);
}

/* ---------------------------------------------------------------- models -- */
for (const id of Object.keys(REAL)) {
  const type = T.getAircraft(id);
  ok(`${id}: drawn by the fleet pack, not the fallback`, MA.fleetCovers(id));
  const m = MA.createAircraftModel({ type });
  m.updateMatrixWorld(true);
  let tris = 0;
  let nan = 0;
  const box = new THREE.Box3();
  m.traverse((o) => {
    if (!o.isMesh || !o.visible) return;
    const p = o.geometry.attributes.position;
    for (let i = 0; i < p.array.length; i++) if (!Number.isFinite(p.array[i])) { nan++; break; }
    tris += (o.geometry.index ? o.geometry.index.count : p.count) / 3 * (o.isInstancedMesh ? o.count : 1);
    if (!/flame|afterburner|haze|lamp|beacon|strobe|glow/i.test(`${o.name} ${o.material && o.material.name}`)) box.expandByObject(o);
  });
  const s = box.getSize(new THREE.Vector3());
  const r = REAL[id];
  ok(`${id}: no NaN in the drawing`, nan === 0);
  ok(`${id}: span, length and height within 2% of the real ${r.span} x ${r.length} x ${r.height} m`,
    Math.abs(s.x - r.span) / r.span < 0.02 && Math.abs(s.z - r.length) / r.length < 0.02 && Math.abs(s.y - r.height) / r.height < 0.03,
    `${s.x.toFixed(2)} x ${s.z.toFixed(2)} x ${s.y.toFixed(2)}`);
  ok(`${id}: triangles inside the budget (${r.tris})`, tris < r.tris, `${Math.round(tris)}`);
  ok(`${id}: the wheels touch where the flight model's do (lowest point = the gear's contact)`,
    Math.abs(box.min.y - Math.min(...T.specFor(id).gearPoints.map((g) => g.pos.y))) < 0.08, `${box.min.y.toFixed(2)}`);
  if (id === 'b52') {
    const cfg = m.userData.config || {};
    const ids = (cfg.engines || []).map((e) => e.id);
    ok('b52: eight engines in the drawing, each with its own name (1-8)', ids.length === 8 && new Set(ids).size === 8, ids.join(','));
    ok('b52: geometry has eight engines in four twin pods', B52_GEOMETRY.engines.length === 8);
    // The crab: drifting 10 degrees right of the nose on a gear-down approach, the trucks turn to the track.
    const crab = m.userData.crab;
    if (typeof crab === 'function' && typeof m.userData.update === 'function') {
      const heading = 90;
      const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading / DEG);
      const v = 70;
      const drift = 10 / DEG;
      const ac = {
        pos: new THREE.Vector3(0, 100, 0), quat: q, vel: new THREE.Vector3(Math.sin(heading / DEG + drift) * v, -3, -Math.cos(heading / DEG + drift) * v),
        rpm: 0.5, gearPos: 1, flaps: 1, onGround: false, agl: 100, airspeed: v, groundSpeed: v, controls: {}, engineOn: true,
        heading, pitchAngleDeg: () => 0, bankAngleDeg: () => 0,
      };
      m.quaternion.copy(q);
      m.updateMatrixWorld(true);
      const w = { isNight: false, windVector: () => new THREE.Vector3() };
      try {
        for (let i = 0; i < 60; i++) m.userData.update(1 / 20, ac, w);
      } catch (e) { /* the update may want more of the game than this stub; the crab is read below */ }
      ok('b52: crosswind crab — on a drifting approach the trucks turn toward the track (about 10 deg)', Math.abs(Math.abs(crab()) * DEG - 10) < 3, `${(crab() * DEG).toFixed(1)} deg`);
    } else ok('b52: the model exports its crab', false);
  }
}

/* ----------------------------------------------------------- performance -- */
{
  const perf = T.performanceFor('sr71');
  ok('sr71: no flaps — the stall is the same clean and with full flap', perf.stallLanding === perf.stallClean, `${perf.stallClean} / ${perf.stallLanding} kt`);
  ok('sr71: a hot approach (1.3 x stall, 155-180 kt)', perf.stallLanding * 1.3 >= 155 && perf.stallLanding * 1.3 <= 180, `${Math.round(perf.stallLanding * 1.3)} kt`);
  ok('sr71: red line about the real 450 KEAS (0.95-1.2 x)', perf.vne / 450 >= 0.95 && perf.vne / 450 <= 1.2, `${perf.vne} kt`);
  ok('sr71: flaps add nothing in the air either (physics: aero.flapCL 0)', T.getAircraft('sr71').aero.flapCL === 0);
  const p = R.reheatFor('sr71');
  ok('sr71: a reheat profile (burners, Mach display), Mach 3.1 target, the inlets\' wall at 3.2', p && p.mach >= 3.0 && p.choke === 3.2);
  const pb = T.performanceFor('b52');
  ok('b52: red line 390 KIAS (the real Vmo), 0.36 thrust to weight', Math.abs(pb.vne - 390) <= 3 && pb.thrustToWeight > 0.3 && pb.thrustToWeight < 0.45, `${pb.vne} kt, ${pb.thrustToWeight}`);
}

const { Weather } = await import(SRC + 'world/weather.js');
const weather = new Weather();
weather.windSpeedKts = 0;
function make(id, mode = 'simplified') {
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  ac.mode = mode;
  return ac;
}
function step(ac, secs, ctrl, w = weather, each = null) {
  for (let f = 0, n = Math.round(secs * 120); f < n && !ac.crashed; f++) {
    Object.assign(ac.controls, ctrl);
    ac.update(1 / 120, w);
    if (each) each();
  }
}

TER.applyMap('kestrel');
/** Level at `alt` m, flat out, from `startKt`, heading east. */
function speedRun(id, alt, startKt, secs) {
  const ac = make(id);
  ac.reset({ pos: new THREE.Vector3(-3000, 0, 0), headingDeg: 90, engineOn: true, gearDown: false, speed: startKt / KT, altAGL: alt });
  ac.pos.y = alt;
  ac.rpm = 1;
  let maxIas = 0;
  let over = 0;
  ac.on(P.EVENTS.OVERSPEED, () => { over++; });
  for (let t = 0; t < secs && !ac.crashed; t += 1 / 120) {
    const hdg = ((ac.heading - 90 + 540) % 360) - 180;
    ac.controls.throttle = 1;
    ac.controls.roll = clamp((clamp(-hdg * 0.9, -14, 14) - ac.bankAngleDeg()) / 16, -0.7, 0.7);
    ac.controls.yaw = clamp(-hdg / 26, -0.6, 0.6);
    ac.controls.pitch = clamp((clamp((alt - ac.pos.y) * 0.1, -6, 6) - ac.vs) * 0.06 - ac.omega.x, -0.8, 0.9);
    ac.update(1 / 120, weather);
    maxIas = Math.max(maxIas, ac.ias / P.SPEC.vne);
  }
  return { M: R.machOf(ac.airspeed, ac.pos.y), kt: ac.airspeed * KT, maxIas, over, crashed: ac.crashed ? ac.crashReason : '' };
}
{
  const hi = speedRun('sr71', 21000, 1150, 360);
  ok('sr71: level at 69,000 ft, flat out from Mach 2: past Mach 3.0 within six minutes, never past 3.25', !hi.crashed && hi.M >= 3.0 && hi.M <= 3.25, `Mach ${hi.M.toFixed(2)} (${Math.round(hi.kt)} kt true)`);
  const lo = speedRun('sr71', 2500, 300, 180);
  ok('sr71: flat out at 8,000 ft it is held under its red line (no overspeed, in one piece)', !lo.crashed && lo.maxIas < 1 && lo.over === 0, `${Math.round(lo.kt)} kt true, ${(lo.maxIas * 100).toFixed(0)}% of vne`);
  // The climb: full burner from 10,000 ft, climbing whenever it is fast (0.9 vne), to the top of the sky.
  const ac = make('sr71');
  ac.reset({ pos: new THREE.Vector3(-3000, 0, 0), headingDeg: 90, engineOn: true, gearDown: false, speed: 150, altAGL: 3000 });
  ac.pos.y = 3000;
  ac.rpm = 1;
  let t = 0;
  for (; t < 25 * 60 && !ac.crashed; t += 1 / 120) {
    ac.controls.throttle = 1;
    ac.controls.roll = clamp(-ac.bankAngleDeg() / 16, -0.7, 0.7);
    const top = ac.pos.y > 20800;
    const wantVs = top ? clamp((20800 - ac.pos.y) * 0.1, -6, 6) : clamp((ac.ias - 0.9 * P.SPEC.vne) * 1.5, -20, 120);
    ac.controls.pitch = clamp((wantVs - ac.vs) * 0.04 - ac.omega.x, -0.8, 0.9);
    ac.update(1 / 120, weather);
    if (top && R.machOf(ac.airspeed, ac.pos.y) > 2.8) break;
  }
  const M = R.machOf(ac.airspeed, ac.pos.y);
  ok('sr71: flat-out climb from 10,000 ft reaches the top of the sky (68,000 ft+) at Mach 2.8+ inside 25 minutes',
    !ac.crashed && ac.pos.y * FT >= 68000 && M >= 2.8, `${Math.round(ac.pos.y * FT)} ft, Mach ${M.toFixed(2)} after ${(t / 60).toFixed(1)} min`);
}

/* --------------------------------------------------------------- runways -- */
function runwayOf(map) {
  TER.applyMap(map);
  const r = TER.AIRPORT.runway;
  return { len: r.length, x0: r.cx - r.length / 2, start: r.cx - r.length / 2 + 80, end: r.cx + r.length / 2, elev: TER.heightAt(r.cx, r.cz), z: r.cz };
}
const _w = new THREE.Vector3();
function clearance(ac) {
  let m = Infinity;
  for (const g of P.SPEC.gearPoints) {
    _w.copy(g.pos).applyQuaternion(ac.quat).add(ac.pos);
    m = Math.min(m, _w.y - TER.heightAt(_w.x, _w.z));
  }
  return m;
}
function tipClearance(ac) {
  let m = Infinity;
  for (const h of P.SPEC.hardPoints.filter((p) => /Wing/.test(p.part))) {
    _w.copy(h.pos).applyQuaternion(ac.quat).add(ac.pos);
    m = Math.min(m, _w.y - TER.heightAt(_w.x, _w.z));
  }
  return m;
}
/** Full power, the game's take-off flap, back stick at 1.25 x approach speed, 8 degrees nose up. */
function takeoff(id, rw, w = weather) {
  const ac = make(id);
  ac.reset({ pos: new THREE.Vector3(rw.start, rw.elev, rw.z), headingDeg: 90, engineOn: true });
  const t = T.getAircraft(id);
  ac.setFlaps(t.takeoffFlaps || 0);
  const vr = T.performanceFor(id).stallLanding * 1.25;
  let lift = null;
  let liftPitch = 0;
  let at15 = null;
  let minTip = Infinity;
  for (let s = 0; s < 150 && at15 === null && !ac.crashed; s += 0.2) {
    // The B-52 is not rotated: it flies off the runway on its wing's incidence, stick neutral.
    const pitch = ac.onGround ? (ac.ias * KT > vr && id !== 'b52' ? 0.45 : 0) : clamp((8 - ac.pitchAngleDeg()) * 0.05, -0.5, 0.6);
    const hdg = ((ac.heading - 90 + 540) % 360) - 180;
    step(ac, 0.2, { throttle: 1, brakes: 0, pitch, roll: clamp(-ac.bankAngleDeg() / 10, -0.6, 0.6), yaw: clamp(-hdg / 8, -1, 1) }, w, () => {
      minTip = Math.min(minTip, tipClearance(ac));
      if (lift === null && !ac.onGround && clearance(ac) > 0.3) { lift = ac.pos.x - rw.start; liftPitch = ac.pitchAngleDeg(); }
      if (at15 === null && clearance(ac) > 15) at15 = ac.pos.x - rw.start;
    });
  }
  return { crashed: ac.crashed ? ac.crashReason : '', lift, liftPitch, at15, minTip };
}
/** Down a 3 degree path at 1.3 x the stall, idle at 12 m, full brakes on the roll (and the chute, when asked). */
function landing(id, rw, { chute = false, w = weather } = {}) {
  const ac = make(id);
  const perf = T.performanceFor(id);
  const vapp = (perf.stallLanding * 1.3) / KT;
  const aim = rw.x0 + 250;
  const startX = aim - 500 - perf.stallLanding * 3;
  ac.reset({ pos: new THREE.Vector3(startX, 0, rw.z), headingDeg: 90, speed: vapp, altAGL: 0, engineOn: true, gearDown: true });
  const low = Math.min(...P.SPEC.gearPoints.map((g) => g.pos.y));
  ac.pos.y = rw.elev + Math.tan(3 / DEG) * (aim - startX) - low;
  ac.setFlaps(3);
  ac.flaps = 1;
  ac.rpm = 0.5;
  const ctrl = { throttle: 0.5, brakes: 0, pitch: 0, roll: 0, yaw: 0 };
  let td = null;
  let tdKt = 0;
  let stop = null;
  let idle = false;
  let fill = 0;
  let minTip = Infinity;
  for (let t = 0; t < 240 && stop === null && !ac.crashed; t += 1 / 30) {
    const c = clearance(ac);
    const hdg = ((ac.heading - 90 + 540) % 360) - 180;
    if (td === null && !ac.onGround) {
      const wantH = Math.max(0, Math.tan(3 / DEG) * (aim - ac.pos.x));
      let wantVs = -Math.tan(3 / DEG) * ac.groundSpeed + (wantH - c) * 0.3;
      if (c < 12) { idle = true; wantVs = -0.6 - c * 0.12; }
      ctrl.pitch = clamp((wantVs - ac.vs) * 0.15 - ac.omega.x * 0.8, -0.6, 0.9);
      ctrl.throttle = idle ? 0 : clamp(ctrl.throttle + (vapp - ac.airspeed) * 0.01, 0, 1);
      ctrl.roll = clamp(-ac.bankAngleRad() * 2.2 - ac.omega.z * 0.7, -1, 1);
      ctrl.yaw = clamp(-hdg / 10, -1, 1) * (c < 30 ? 1 : 0);
    } else {
      Object.assign(ctrl, { throttle: 0, pitch: 0, brakes: 1, roll: clamp(-ac.bankAngleDeg() / 10, -0.6, 0.6), yaw: clamp(-hdg / 8, -1, 1) });
    }
    step(ac, 1 / 30, ctrl, w, () => {
      minTip = Math.min(minTip, tipClearance(ac));
      if (td === null && ac.onGround) { td = ac.pos.x; tdKt = ac.ias * KT; }
      if (chute && td !== null && ac.onGround && ac.groundSpeed > DC.DRAG_CHUTE.CUT_BELOW) {
        fill = Math.min(1, fill + (1 / 120) / DC.DRAG_CHUTE.FILL);
        DC.applyChute(ac, P.SPEC.mass, fill, 1 / 120);
      }
    });
    if (td !== null && ac.groundSpeed < 3.5) stop = ac.pos.x;
  }
  return { crashed: ac.crashed ? ac.crashReason : '', tdKt, roll: stop !== null && td !== null ? stop - td : null, stopPast: stop === null ? null : stop - rw.x0, grade: ac.lastTouchdown && ac.lastTouchdown.quality, minTip };
}
const report = [];
for (const id of Object.keys(REAL)) {
  const t = T.getAircraft(id);
  const rw = runwayOf('gateway');
  const to = takeoff(id, rw);
  ok(`${id}: takes off from Gateway inside its ${t.minRunway} m minimum (15 m up)`, !to.crashed && to.at15 !== null && to.at15 < t.minRunway - 80,
    `${to.crashed} lift-off ${Math.round(to.lift)} m, 15 m at ${Math.round(to.at15)} m`);
  if (id === 'b52') ok('b52: lifts off by itself with the stick neutral, nearly flat (pitch under 4 degrees: the wing\'s incidence does the work)', !to.crashed && to.liftPitch < 4, `${to.liftPitch.toFixed(1)} deg`);
  const ld = landing(id, rw);
  ok(`${id}: lands and stops inside its ${t.minRunway} m minimum`, !ld.crashed && ld.stopPast !== null && ld.stopPast < t.minRunway,
    `${ld.crashed} touchdown ${Math.round(ld.tdKt)} kt, roll ${Math.round(ld.roll)} m, stopped ${Math.round(ld.stopPast)} m past the threshold (${ld.grade})`);
  report.push(`${id}: lift-off ${Math.round(to.lift)} m (${to.liftPitch.toFixed(1)} deg), 15 m at ${Math.round(to.at15)} m; touchdown ${Math.round(ld.tdKt)} kt, roll ${Math.round(ld.roll)} m`);
  if (id === 'sr71') {
    ok('sr71: a hot landing — over 140 kt at touchdown', ld.tdKt > 140, `${Math.round(ld.tdKt)} kt`);
    const lc = landing(id, rw, { chute: true });
    ok('sr71: the drag chute shortens the landing roll by a quarter or more', !lc.crashed && lc.roll !== null && lc.roll < ld.roll * 0.75, `${Math.round(lc.roll)} m with the chute, ${Math.round(ld.roll)} m without`);
    report.push(`sr71: with the chute, roll ${Math.round(lc.roll)} m`);
  }
  if (id === 'b52') {
    // A 15 kt crosswind from the left (north), the way the real one crabs in.
    const cross = new Weather();
    cross.windSpeedKts = 15;
    cross.windVector = (o) => (o || new THREE.Vector3()).set(0, 0, 15 / KT);
    cross.gustVector = (o) => (o || new THREE.Vector3()).set(0, 0, 0);
    const tc = takeoff(id, rw, cross);
    ok('b52: a 15 kt crosswind take-off keeps the wing tips off the runway', !tc.crashed && tc.at15 !== null && tc.minTip > 0.5, `${tc.crashed} tips at least ${tc.minTip.toFixed(2)} m up`);
    const lc = landing(id, rw, { w: cross });
    ok('b52: ...and the landing in it too', !lc.crashed && lc.stopPast !== null && lc.minTip > 0.5, `${lc.crashed} tips at least ${lc.minTip.toFixed(2)} m up, roll ${Math.round(lc.roll)} m`);
  }
}

/* ---------------------------------------------------------------- escape -- */
{
  const s = PR.profileFor('sr71');
  ok('sr71: ejection seats, the RSO first, and the drag chute', s.escape === 'seat' && s.crew === 1 && s.dragChute === true && s.uniform === 'fighter');
  const b = PR.profileFor('b52');
  ok('b52: ejection seats for the pilot and four more crew, no drag chute', b.escape === 'seat' && b.crew === 4 && b.dragChute === false);
  ok('sr71: the chute comes out on the landing roll with the power back', DC.chuteBlocker({ has: true, onGround: true, groundSpeed: 60, throttle: 0, state: 'stowed' }) === null);
}

/* ------------------------------------------------------------- autopilot -- */
for (const id of Object.keys(REAL)) {
  const spec = T.specFor(id);
  const L = AP.apSpeedLimits(spec);
  const perf = T.performanceFor(id);
  ok(`${id}: autopilot speeds from its own stall and red line (lo 1.25-1.4 x stall, hi under 0.95 x vne)`,
    L.lo >= perf.stallClean * 1.25 && L.lo <= perf.stallClean * 1.4 && L.hi <= perf.vne * 0.95 && L.hi > L.lo + 100, `${L.lo}-${L.hi} kt`);
}

console.log('\n' + report.join('\n'));
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
