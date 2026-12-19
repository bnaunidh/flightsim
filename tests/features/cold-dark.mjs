/**
 * Node checks for the COLD AND DARK start (owner 2026-12-18: "do the cold and
 * dark start next"): features/realism/cold-dark.js (the flows, pure) and
 * features/aircraft-power.js (the game side), with the real flight model.
 *
 *   node tests/features/cold-dark.mjs
 *
 *   1. THE FLOWS: each class has its own (light, airliner, fighter, heli),
 *      in the real order; the sleigh and the T-Pose skip; an airliner starts
 *      its highest-numbered engine first.
 *   2. WHEN: only Realistic, only parked (engine-off on the ground, off the
 *      runway; or a Free Flight stand / hangar / apron / flight line / pad),
 *      only with the setting on. Never Easy or Normal, the runway, the air.
 *   3. THE GAME SIDE, a real aeroplane: a parked A320 on Realistic is off,
 *      dark and braked, the power lever moves nothing (and the card says
 *      why); I walks it through the list in order, with the real spool; at
 *      the end it runs, the lamps are on AUTO, the brake is off and it
 *      taxis. The same for a Skylark, an F-22 and an H145 (the rotor winds
 *      up). QUICK START does an A320 and a B-52 in about five seconds.
 *   4. UNCHANGED: Normal parked (warm, APU on, I starts it), the setting off,
 *      a runway start and an airborne start on Realistic, the sleigh.
 */
const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
globalThis.document = {
  createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }),
  body: { appendChild() {} },
  head: { appendChild() {} },
  querySelector: () => null,
  getElementById: () => null,
};
globalThis.window = globalThis.window || { addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1 };
const realWarn = console.warn;
console.warn = (...a) => { if (!/checklist card/.test(String(a[0]))) realWarn(...a); };

const root = new URL('../../', import.meta.url);
const imp = (p) => import(new URL(p, root).href);

let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  — ${detail}` : ''}`);
}

const THREE = await imp('src/vendor/three.module.js');
const PH = await imp('src/aircraft/physics.js');
const TER = await imp('src/world/terrain.js');
const TY = await imp('src/aircraft/types.js');
const PW = await imp('src/aircraft/power.js');
const CD = await imp('src/features/realism/cold-dark.js');
const AP = await imp('src/features/aircraft-power.js');
const EXT = await imp('src/game/extensions.js');
const ext = EXT.extensions().find((e) => e.id === 'aircraft-power');

/* ---- 1. the flows ---- */
const flowOf = (id) => {
  const t = TY.getAircraft(id);
  PH.applyAircraft(id);
  return CD.flowClass(t, PH.SPEC, PW.startKind(t));
};
const want = { skylark: 'light', courier: 'light', a320: 'airliner', b747: 'airliner', b52: 'airliner', f22: 'fighter', fa18: 'fighter', h145: 'heli', r44: 'heli', sleigh: 'skip', tpose: 'skip' };
const got = Object.fromEntries(Object.keys(want).map((id) => [id, flowOf(id)]));
ok('each type has its class\'s flow (light, airliner, fighter, heli) and the sleigh and the T-Pose skip', Object.keys(want).every((id) => got[id] === want[id]), Object.entries(got).map(([k, v]) => `${k} ${v}`).join(', '));
const ids = (f, n) => CD.flowFor(f, n).map((s) => s.id).join(' > ');
ok('light: master > beacon > fuel (pump, mixture, prime) > mags and starter > running > avionics', ids('light', 1) === 'master > beacon > fuel > start > run > avionics', ids('light', 1));
ok('airliner (twin): battery > APU > bleed and gen > beacon > engine 2 > engine 1 > generators, APU off > brake', ids('airliner', 2) === 'battery > apu > bleed > beacon > eng1 > eng0 > gens > brake', ids('airliner', 2));
ok('airliner (four): engines 4-3-2-1', ids('airliner', 4).includes('eng3 > eng2 > eng1 > eng0'), ids('airliner', 4));
ok('fighter: battery > JFS > engine crank > canopy > brake (short)', ids('fighter', 1) === 'battery > apu > eng0 > canopy > brake' && /JFS/.test(CD.flowFor('fighter', 1)[1].label), ids('fighter', 1));
ok('heli: battery > engine start > rotor engage', ids('heli', 1) === 'battery > engine > rotor', ids('heli', 1));
ok('a real spool: about half a minute an airliner engine, 20 s a fighter\'s, the APU 24 s', CD.spoolFor('airliner', 2) >= 30 && CD.spoolFor('airliner', 2) <= 50 && CD.spoolFor('airliner', 4) >= 30 && CD.spoolFor('fighter', 1) >= 15 && CD.APU_S.airliner >= 20, `${CD.spoolFor('airliner', 2)} / ${CD.spoolFor('airliner', 4)} / ${CD.spoolFor('fighter', 1)} / APU ${CD.APU_S.airliner}`);

/* ---- 2. when ---- */
const base = { realistic: true, setting: true, flow: 'airliner', onGround: true, speed: 0, onRunway: false, engineOn: false, spawnKind: null };
const sc = (o) => CD.shouldStartCold({ ...base, ...o });
ok('Realistic, parked, engine off: cold and dark', sc({}) === true);
ok('Easy or Normal (Realistic off): never', sc({ realistic: false }) === false);
ok('the setting off: never', sc({ setting: false }) === false);
ok('on a runway (the tutorial\'s engine-off start too): never', sc({ onRunway: true }) === false);
ok('in the air, rolling, crashed: never', sc({ onGround: false }) === false && sc({ speed: 5 }) === false && sc({ crashed: true }) === false);
ok('a Free Flight stand, hangar, apron, flight line or pad: cold (even where Normal leaves the engine running)', ['stand', 'hangar', 'apron', 'base', 'pad'].every((k) => sc({ spawnKind: k, engineOn: k !== 'stand' && k !== 'hangar' })));
ok('the runway, the strip, the water, a hover start: never', ['runway', 'strip', 'water', 'hover'].every((k) => sc({ spawnKind: k }) === false));
ok('the sleigh and the T-Pose (no start-up at all): never', sc({ flow: 'skip' }) === false);

/* ---- 3. the game side ---- */
const weather = {
  windVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0), gustVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0),
  turbulenceLevel: () => 0, windSpeedKts: 0, cond: { rain: 0, cloud: 0, turb: 0 }, time_s: 0, downdraft: 0, vortex: null, hour: 12,
};
TER.applyMap('kestrel');
const rw = TER.AIRPORT.runway;
// A parking place: beside the runway, off it, on land.
let spot = null;
for (const dz of [140, -140, 200, -200, 260, -260]) {
  const x = rw.cx - 200;
  const z = rw.cz + dz;
  if (!TER.isOnAnyRunway(x, z, 2) && TER.heightAt(x, z) > 1) { spot = { x, z }; break; }
}
ok('a parking place off the runway for the checks', !!spot, spot ? `${Math.round(spot.x)}, ${Math.round(spot.z)}` : 'none');

let sim = null;
function newSim() {
  const s = {
    aircraft: null, aircraftType: null, settings: { difficulty: 'normal' }, state: 'flying', mode: 'free', riding: false,
    hud: { notify: (t) => s.notes.push(t), wrap: null }, input: { throttleTarget: 0, out: {} }, notes: [],
    pressStarter() { this.aircraft.startEngine(); return true; },
    hudAction(a) {
      if (a === 'parkingBrake') {
        const ac = this.aircraft;
        ac.parkingBrake = ac.parkSet = !ac.parkingBrake;
        return;
      }
      ext.hudAction(this, a);
    },
  };
  ext.install(s);
  return s;
}
sim = newSim();

/** A new flight: the type, where, how. */
function fly(id, { difficulty = 'realistic', where = 'stand', engineOn = false, airborne = false } = {}) {
  PH.applyAircraft(id);
  const ac = new PH.Aircraft();
  ac.difficulty = difficulty;
  ac.mode = difficulty === 'realistic' ? 'realistic' : 'simplified';
  sim.aircraft = ac;
  sim.aircraftType = TY.getAircraft(id);
  sim.settings.difficulty = difficulty;
  sim.notes.length = 0;
  sim.input.throttleTarget = 0;
  if (airborne) ac.reset({ pos: new THREE.Vector3(rw.cx - 3000, 0, rw.cz), headingDeg: 90, speed: 60, altAGL: 600, engineOn: true });
  else if (where === 'runway') ac.reset({ pos: new THREE.Vector3(rw.cx - rw.length / 2 + 80, 0, rw.cz), headingDeg: 90, speed: 0, altAGL: null, engineOn: true });
  else ac.reset({ pos: new THREE.Vector3(spot.x, 0, spot.z), headingDeg: 90, speed: 0, altAGL: null, engineOn });
  ac.update(1 / 120, weather);
  ext.startMode(sim, 'free', {});
  return ac;
}
let T = 0;
function run(secs, hands = null) {
  const dt = 1 / 30;
  for (let i = 0; i < Math.round(secs / dt); i++) {
    if (hands) hands(sim.aircraft);
    ext.update(sim, dt);
    const ac = sim.aircraft;
    ac.controls.throttle = sim.input.throttleTarget;
    ac.update(dt / 2, weather);
    ac.update(dt / 2, weather);
    T += dt;
  }
}

/** Press I (the START pad) for each item, waiting out the busy ones; the order the items were done in, and the time. */
function walk(limit = 600) {
  const order = [];
  let t = 0;
  let st = AP.coldState(sim);
  let last = -1;
  const spools = {};
  while (st && !st.done && t < limit) {
    if (st.cur !== last) {
      if (last >= 0) order.push(st.rows[last].id);
      last = st.cur;
    }
    const row = st.rows[st.cur];
    if (row.state === 'now') {
      sim.pressStarter(true);
      spools[row.id] = t;
    }
    run(0.25);
    t += 0.25;
    const nx = AP.coldState(sim);
    if (nx && nx.cur !== st.cur && spools[row.id] != null) spools[row.id] = t - spools[row.id];
    st = nx;
  }
  if (last >= 0) order.push((AP.coldState(sim) || { rows: [{ id: 'gone' }] }).rows.slice(-1)[0].id);
  return { order, t, done: !!(st && st.done), spools };
}

{
  const ac = fly('a320');
  const p = AP.powerOf(sim);
  const st = AP.coldState(sim);
  ok('A320 parked on Realistic: cold and dark (engines off, no battery, no APU, parking brake SET, lamps off, screens dark)',
    !!st && p.cold && !ac.engineOn && !p.battery && p.apu === 'off' && ac.parkingBrake && ac.parkSet && ac.lights.beacon === 'off' && ac.lights.nav === 'off' && ac.screensOff === true && ac.screenPow === 0,
    `cold ${!!p.cold}, engine ${ac.engineOn}, batt ${p.battery}, apu ${p.apu}, park ${ac.parkingBrake}/${ac.parkSet}, screens ${ac.screensOff}`);
  const x0 = ac.pos.clone();
  sim.input.throttleTarget = 1;
  run(4);
  const why = AP.coldState(sim).why;
  ok('full power with no engine: nothing moves, no rpm — and the card says why, with the next item', ac.pos.distanceTo(x0) < 0.05 && ac.rpm === 0 && /No power yet/.test(why) && /BATTERY ON/.test(why), `${ac.pos.distanceTo(x0).toFixed(3)} m, rpm ${ac.rpm}, "${why}"`);
  sim.input.throttleTarget = 0;
  run(0.5);
  ok('the lever back: the line goes', AP.coldState(sim).why === '');
  const w = walk();
  ok('I walks the A320 through every item, in order', w.done && w.order.join(' > ') === 'battery > apu > bleed > beacon > eng1 > eng0 > gens > brake', `${w.order.join(' > ')} (${Math.round(w.t)} s)`);
  ok('the real spool: each engine about half a minute, the APU over 20 s', w.spools.eng1 >= 30 && w.spools.eng0 >= 30 && w.spools.apu >= 20, `APU ${w.spools.apu} s, eng 2 ${w.spools.eng1} s, eng 1 ${w.spools.eng0} s`);
  ok('at the end: both engines running in the flight model, generators on, APU off, brake off', ac.engineOn && p.eng.every((e) => e.st === 'run') && p.gens && p.apu === 'off' && !ac.parkingBrake, `${ac.engineOn} ${p.eng.map((e) => e.st)}`);
  run(0.1);
  ok("the screens fade up (screenPow eased to 1, never a snap) and the lamps are back on AUTO", ac.screensOff === false && ac.screenPow === 1 && ac.lights.nav === "auto" && ac.lights.beacon === "auto", `${ac.screensOff} ${ac.screenPow} ${JSON.stringify(ac.lights)}`);
  const pows = [];
  for (let i = 0; i < 30; i++) {
    run(1 / 30);
    pows.push(ac.screenPow);
  }
  ok('and they stay up, steady (no frame-to-frame wobble at full power)', pows.every((v) => v === 1), [...new Set(pows)].join(', '));
  run(4);
  ok('the card goes a few seconds after the last item', AP.coldState(sim) === null);
  const x1 = ac.pos.clone();
  sim.input.throttleTarget = 0.6;
  run(8);
  sim.input.throttleTarget = 0;
  ok('and it taxis on its own power', ac.pos.distanceTo(x1) > 3, `${ac.pos.distanceTo(x1).toFixed(1)} m`);
}

{
  const ac = fly('a320');
  const p = AP.powerOf(sim);
  // Out of order: an engine before the APU's air.
  const why = AP.setEngine(sim, 1, true);
  ok('an engine before the APU: refused, in words (no air to turn it)', !!why && /APU|air|BATTERY/.test(why) && p.eng[1].st === 'off', why);
  sim.pressStarter(true); // battery
  sim.pressStarter(true); // APU start
  run(30);
  ok('the APU running but its BLEED off: an engine start is refused (the card has APU BLEED next)', /BLEED/.test(AP.setEngine(sim, 1, true) || '') && AP.coldState(sim).rows[AP.coldState(sim).cur].id === 'bleed');
  void ac;
}

{
  const ac = fly('skylark');
  const p = AP.powerOf(sim);
  ok('Skylark parked on Realistic: cold (master off, mixture cut-off, mags off, brake set)', p.cold && !p.battery && !p.mixture && !p.mags && ac.parkingBrake && ac.parkSet && !ac.engineOn);
  const w = walk();
  ok('I walks the Skylark: master > beacon > fuel > starter > running > avionics', w.done && w.order.join(' > ') === 'master > beacon > fuel > start > run > avionics', `${w.order.join(' > ')} (${w.t.toFixed(1)} s)`);
  ok('the Skylark\'s engine runs and its screens are on (avionics)', ac.engineOn && p.avionics === true && ac.screensOff === false);
}

{
  const ac = fly('f22');
  const p = AP.powerOf(sim);
  ok('F-22 parked on Realistic: cold', p.cold && p.flow === 'fighter' && !ac.engineOn && p.canopy === false);
  const w = walk();
  ok('I walks the F-22: battery > JFS > engine crank > canopy > brake', w.done && w.order.join(' > ') === 'battery > apu > eng0 > canopy > brake', `${w.order.join(' > ')} (${Math.round(w.t)} s)`);
  ok('the F-22 runs, generators online, JFS off', ac.engineOn && p.gens && p.apu === 'off');
}

{
  const ac = fly('h145');
  const p = AP.powerOf(sim);
  ok('H145 parked on Realistic: cold (no battery, engine off, rotor stopped)', p.cold && p.flow === 'heli' && !p.battery && !ac.engineOn && p.rotorOn === false);
  sim.pressStarter(true); // battery
  sim.pressStarter(true); // engine start
  run(CD.SPOOL.heli + 1);
  ok('the engine runs with the rotor braked: the flight model\'s engine (the rotor drive) is still off', p.eng[0].st === 'run' && !ac.engineOn, `${p.eng[0].st}, ${ac.engineOn}`);
  sim.pressStarter(true); // rotor engage
  run(2.5);
  const mid = ac.rotorNr;
  run(6);
  const st = AP.coldState(sim);
  ok('ROTOR ENGAGE: the rotor winds up gradually, and the list is done', mid > 0.05 && mid < CD.ROTOR_UP && (st === null || st.done) && ac.engineOn && ac.rotorNr >= CD.ROTOR_UP, `NR ${mid && mid.toFixed(2)} → ${ac.rotorNr && ac.rotorNr.toFixed(2)} engine ${ac.engineOn} rotorOn ${p.rotorOn} st ${JSON.stringify(st && st.rows.map((r) => r.state))} fuel ${ac.fuel}`);
}

for (const id of ['a320', 'b52']) {
  const ac = fly(id);
  const p = AP.powerOf(sim);
  AP.quickCold(sim);
  let t = 0;
  while (AP.coldState(sim) && !AP.coldState(sim).done && t < 20) {
    run(0.1);
    t += 0.1;
  }
  ok(`QUICK START (${id}, ${p.n} engines): the whole checklist by itself in about five seconds`, t <= 7 && ac.engineOn && p.eng.every((e) => e.st === 'run') && !ac.parkingBrake, `${t.toFixed(1)} s`);
}

/* ---- 4. unchanged ---- */
{
  const ac = fly('a320', { difficulty: 'normal' });
  const p = AP.powerOf(sim);
  ok('Normal, parked, engine off: NOT cold — warm as ever (battery on, APU running, screens on, no card)', !p.cold && p.battery && p.apu === 'on' && AP.coldState(sim) === null && !ac.screensOff && ac.screenPow === undefined && !ac.parkSet);
  sim.pressStarter(true);
  run(3);
  ok('Normal: I starts it as ever', ac.engineOn);
}
{
  mem.set('islandsim.coldDark', '0');
  const ac = fly('a320');
  const p = AP.powerOf(sim);
  ok('the setting off: a parked A320 on Realistic starts as on Normal (warm, no card)', !p.cold && p.battery && p.apu === 'on' && AP.coldState(sim) === null && ac.screenPow === undefined);
  mem.delete('islandsim.coldDark');
  ok('the setting is on by default', AP.coldSetting() === true);
}
{
  const ac = fly('a320', { where: 'runway', engineOn: true });
  ok('Realistic, a runway start: unchanged (running, no card)', ac.engineOn && !AP.powerOf(sim).cold && AP.coldState(sim) === null);
  const a2 = fly('a320', { airborne: true });
  ok('Realistic, an airborne start: unchanged', a2.engineOn && !AP.powerOf(sim).cold && AP.coldState(sim) === null);
  const a3 = fly('sleigh');
  ok('Santa\'s sleigh parked on Realistic: no checklist (it starts as on Normal)', !AP.powerOf(sim).cold && AP.coldState(sim) === null && !a3.parkSet);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
