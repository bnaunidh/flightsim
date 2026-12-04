/**
 * A HELICOPTER ON THE SEA IS A DITCHING (features/ditching.js, v83.1).
 *
 *   node tests/features/heli-ditch.mjs
 *
 * Bug Test Team C: with the stability assist on, a helicopter let down onto
 * the sea hovered with its skids in the water for ever — never ditched, never
 * landed — on all nine types, because the assist treated the water as ground
 * and the ditching skipped rotorcraft. Now, against the real flight model,
 * the real assist and the ditching extension on a stand-in sim:
 *   - Ctrl held over the sea: the assist eases her down onto the water (no
 *     hover with the skids in it) and the card warns under 3 m;
 *   - a type with floats pops them (from nothing to full in under two
 *     seconds), sits upright and bobs gently; one without rolls over slowly;
 *   - then the rescue's radio, and the card — on every one of the nine types;
 *   - with the assist off, a gentle let-down ditches the same way;
 *   - too fast or too steep is still the sea's crash;
 *   - hands off low over the sea, the assist hovers a metre up and does not ditch;
 *   - and nothing moves fast enough to flash (Reduce flashing).
 */
global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
const realWarn = console.warn;
console.warn = (...a) => { if (!/rafts did not load/.test(String(a[0]))) realWarn(...a); };

const SRC = new URL('../../src/', import.meta.url).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const P = await import(SRC + 'aircraft/physics.js');
const TER = await import(SRC + 'world/terrain.js');
const { getAircraft } = await import(SRC + 'aircraft/types.js');
const { extensions } = await import(SRC + 'game/extensions.js');
const D = await import(SRC + 'features/ditching.js');
const HE = await import(SRC + 'features/heli-easy.js');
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
const weather = {
  windVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0), gustVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0),
  turbulenceLevel: () => 0, cond: { rain: 0, cloud: 0 }, time_s: 0, downdraft: 0, vortex: null, isNight: false, windSpeedKts: 0,
};

// Open sea: deep water well away from the island.
let SEA = null;
for (let r = 1500; r < 9000 && !SEA; r += 250) {
  for (let a = 0; a < 16 && !SEA; a++) {
    const x = Math.cos((a / 16) * Math.PI * 2) * r;
    const z = Math.sin((a / 16) * Math.PI * 2) * r;
    let deep = true;
    for (const [dx, dz] of [[0, 0], [40, 0], [-40, 0], [0, 40], [0, -40]]) if (TER.heightAt(x + dx, z + dz) > -6 || TER.platformAt(x + dx, z + dz)) deep = false;
    if (deep) SEA = { x, z };
  }
}
ok('there is open sea to ditch in', !!SEA, SEA ? `${Math.round(SEA.x)}, ${Math.round(SEA.z)}` : 'none');

const EXT = extensions().find((e) => e.id === 'ditching');
function standInSim(ac, typeId) {
  const said = [];
  const sim = {
    state: 'flying', mode: 'free', aircraft: ac, aircraftType: getAircraft(typeId), weather, settings: { quality: 'low' },
    model: new THREE.Group(), scene: new THREE.Group(), atc: null, runner: { status: 'idle', def: null, data: {} }, said, card: null,
    hud: { showBanner: (t, s) => said.push(`[${t}] ${s}`), setObjective() {}, setAutopilot() {}, setEmergencyChoice() {}, notify() {}, setVisible() {} },
    autopilot: { setEngaged() {} },
    clearCheckpoint() {}, clearRescue() {}, clearChute() {},
    speak: (t) => said.push(t),
    audio: { available: false },
    rig: { kick() {} },
    menus: { showDebrief(d) { sim.card = d; } },
    restart() {}, quitToMenu() {},
  };
  EXT.install(sim);
  EXT.startMode(sim);
  return sim;
}

class Pilot {
  constructor() {
    this.keys = new Set();
    this.target = 0;
    this.out = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
    this.leverHeld = false;
  }
  frame(dt) {
    const k = this.keys;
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

/** A machine hovering `h` m over the open sea, the assist as asked. */
function overSea(typeId, { assist = true, h = 15 } = {}) {
  P.applyAircraft(typeId);
  const ac = new P.Aircraft();
  ac.mode = 'simplified';
  ac.hoverAssist = assist;
  ac.heliEasy = assist;
  ac.reset({ pos: new THREE.Vector3(SEA.x, 0, SEA.z), headingDeg: 90, engineOn: true, inAir: true, speed: 0 });
  const low = Math.min(...P.SPEC.gearPoints.map((g) => g.pos.y));
  ac.pos.set(SEA.x, h - low, SEA.z);
  ac.vel.set(0, 0, 0);
  ac.onGround = false;
  const pilot = new Pilot();
  const hover = P.SPEC.rotor ? (ac.rotor && ac.rotor.hoverPoint) || 0.5 : 0.5;
  pilot.target = pilot.out.throttle = clamp((hover - 0.18) / 0.82, 0, 1);
  const sim = standInSim(ac, typeId);
  return { ac, pilot, sim };
}
function fly(o, secs, each) {
  const { ac, pilot, sim } = o;
  const n = Math.round(secs * 30);
  for (let i = 0; i < n; i++) {
    pilot.frame(1 / 30);
    Object.assign(ac.controls, { pitch: 0, roll: 0, yaw: 0, throttle: pilot.out.throttle, brakes: 0, leverHeld: pilot.leverHeld });
    ac.autopilotOn = false;
    for (let s = 0; s < 4; s++) {
      ac.update(1 / 120, weather);
      if (ac.rotor && ac.rotor.trimRequest && !ac.ditched) pilot.nudge(ac.rotor.trimRequest / 120);
    }
    EXT.update(sim, 1 / 30);
    if (each && each((i + 1) / 30) === true) return;
  }
}
const skid = (ac) => {
  const low = Math.min(...P.SPEC.gearPoints.map((g) => g.pos.y));
  return ac.pos.y + low;
};

const TYPES = ['harrier', 'bell407', 'h145', 'r44', 'aw139', 'uh60', 'ch47', 'ah64', 'vh3d'];
if (SEA) {
  /* ---- the Skyhook, assist on, Ctrl held ---- */
  {
    const o = overSea('harrier');
    fly(o, 3);
    let warned = false;
    let warnAt = null;
    let lastVs = 0;
    o.pilot.keys.add('Ctrl');
    fly(o, 60, () => {
      if (HE.overWater(o.ac) && !warned) {
        warned = true;
        warnAt = skid(o.ac);
      }
      if (!o.ac.ditched) lastVs = o.ac.vs;
      return o.ac.ditched || o.ac.crashed;
    });
    o.pilot.keys.delete('Ctrl');
    const st0 = D.ditchingState();
    ok('Skyhook, assist on, Ctrl held over the sea: she is eased down onto the water and DITCHES (no hover with the skids in it)', o.ac.ditched && !o.ac.crashed && st0.heli, `ditched ${o.ac.ditched}, crashed ${o.ac.crashed} ${o.ac.crashReason || ''}, touching at ${f1(lastVs)} m/s`);
    ok('...gently: under 1.2 m/s onto the water', lastVs > -1.2, `${f1(lastVs)} m/s`);
    ok('the card warns OVER WATER from under 3 m', warned && warnAt <= 3.05 && warnAt > 1.5, `first warned at ${f1(warnAt)} m`);
    let bagsAt = null;
    let worstTilt = 0;
    let fastest = 0;
    let lastB = o.ac.readouts().bank;
    fly(o, 12, (t) => {
      if (bagsAt === null && D.ditchingState().bags >= 0.999) bagsAt = t;
      const r = o.ac.readouts();
      if (t > 3) worstTilt = Math.max(worstTilt, Math.abs(r.bank), Math.abs(r.pitch));
      fastest = Math.max(fastest, Math.abs(r.bank - lastB) * 30);
      lastB = r.bank;
    });
    ok('the Skyhook has floats: they inflate to full in under two seconds, and she sits upright on them', D.ditchingState().floats && bagsAt !== null && bagsAt <= 2 && worstTilt < 3, `floats ${D.ditchingState().floats}, full at ${f1(bagsAt)} s, worst tilt ${f1(worstTilt)} deg after 3 s`);
    const ys = [];
    fly(o, 10, () => ys.push(o.ac.pos.y));
    const bob = Math.max(...ys) - Math.min(...ys);
    ok('she bobs gently (a few centimetres, slowly) and the rotor runs down', bob > 0.005 && bob < 0.6 && fastest < 10 && (o.ac.rotorNr || 0) < 0.5, `bob ${bob.toFixed(2)} m, fastest attitude change ${f1(fastest)} deg/s, rotor ${f1((o.ac.rotorNr || 0) * 100)}%`);
    fly(o, 30);
    const said = o.sim.said.join(' | ');
    ok('then the rescue flow: the mayday, the tower, the rescue on scene and the Ditching card', /Mayday/.test(said) && /Rescue is launching/.test(said) && /on scene/.test(said) && o.sim.card && /Ditching/.test(o.sim.card.title) && /floats/i.test(o.sim.card.body),
      `${o.sim.card ? o.sim.card.title : 'no card'}; ${said.slice(0, 160)}`);
  }

  /* ---- every type ---- */
  const per = [];
  for (const id of TYPES) {
    const o = overSea(id);
    fly(o, 3);
    o.pilot.keys.add('Ctrl');
    fly(o, 70, () => o.ac.ditched || o.ac.crashed);
    o.pilot.keys.delete('Ctrl');
    const floats = D.ditchingState().floats;
    let fastest = 0;
    let last = o.ac.readouts().bank;
    fly(o, 14, () => {
      const b = o.ac.readouts().bank;
      fastest = Math.max(fastest, Math.abs(b - last) * 30);
      last = b;
    });
    const bank = Math.abs(o.ac.readouts().bank);
    const okType = o.ac.ditched && !o.ac.crashed && (floats ? bank < 4 : bank > 120) && fastest < 40;
    per.push(`${id}: ${o.ac.crashed ? 'CRASH ' + o.ac.crashReason : o.ac.ditched ? (floats ? 'floats, upright' : 'no floats, over') : 'NOT DITCHED'} ${f1(bank)} deg`);
    ok(`${id}: Ctrl held over the sea ditches it — ${floats ? 'floats out and upright' : 'no floats, so she rolls over slowly'}`, okType, `bank ${f1(bank)} deg at 14 s, fastest roll ${f1(fastest)} deg/s`);
  }
  ok('the floats are the types that carry them (Skyhook, Bell 407, H145, R44, AW139, VH-3D; the Chinook floats on its hull), not the Black Hawk or the Apache',
    D.HELI_FLOATS.has('aw139') && D.HELI_FLOATS.has('h145') && D.HELI_FLOATS.has('vh3d') && D.HELI_FLOATS.has('bell407') && !D.HELI_FLOATS.has('uh60') && !D.HELI_FLOATS.has('ah64'), [...D.HELI_FLOATS].join(', '));

  /* ---- assist off ---- */
  {
    const o = overSea('h145', { assist: false, h: 6 });
    // The raw machine on a lever just under the hover: a slow sink.
    o.pilot.target -= 0.04;
    fly(o, 40, () => o.ac.ditched || o.ac.crashed);
    ok('assist off: a slow let-down onto the sea ditches the same way (H145, floats)', o.ac.ditched && !o.ac.crashed && D.ditchingState().heli, `ditched ${o.ac.ditched}, crashed ${o.ac.crashed} ${o.ac.crashReason || ''}`);
  }
  /* ---- too fast is still a crash ---- */
  {
    const o = overSea('bell407', { assist: false, h: 40 });
    o.pilot.target = o.pilot.out.throttle = 0;
    fly(o, 20, () => o.ac.ditched || o.ac.crashed);
    ok('dropped into the sea from 40 m on no lever it is the sea\'s crash, not a ditching', o.ac.crashed && !o.ac.ditched, `${o.ac.crashed ? o.ac.crashReason : 'no crash'}${o.ac.ditched ? ', ditched' : ''}`);
  }
  /* ---- hands off low over the sea: a hover, not a ditching ---- */
  {
    const o = overSea('harrier', { h: 4 });
    let lowest = Infinity;
    fly(o, 25, () => {
      lowest = Math.min(lowest, skid(o.ac));
    });
    ok('hands off 4 m over the sea, the assist hovers (a metre or more up) and does not ditch', !o.ac.ditched && !o.ac.crashed && lowest > 0.6, `lowest skid ${f1(lowest)} m, ditched ${o.ac.ditched}`);
  }
}

console.warn = realWarn;
console.log(`\nheli-ditch: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
