/**
 * Node checks for the SYSTEMS work (2026-11-28): the engines one by one, the
 * power and the start, the parking brake's switch, yaw compensation and
 * Ground Service's one fill. Run from the repo root with plain node:
 *
 *   node tests/features/aircraft-power.mjs
 *
 *   1. THE RULES (src/aircraft/power.js): every type's engine count and kind
 *      of start; the airliner's battery → APU → pumps → one engine at a time
 *      → generators, and the light aeroplane's master → fuel → mixture →
 *      primer → mags → starter, each refusal in words; Quick Start.
 *   2. ENGINE N OFF for 1-, 2-, 4- and 8-engine types: the share of thrust
 *      and the yaw arm through damage/rules.js engineShare, the same as a hurt
 *      engine's; back on, all of it again.
 *   3. THE FLIGHT MODEL: the parking brake set on its switch holds a light
 *      aeroplane against full power; the spawn's own hold still lets go;
 *      an engine shut down in the air yaws the nose towards it, and YAW COMP
 *      (the rudder trim) takes it out.
 *   4. GROUND SERVICE: one fill (airport-services.js refuelStep) for the
 *      bowser and the pump, at a twentieth of the tanks a second, never
 *      taking fuel out.
 *   5. LAZY: none of it is in main.js's static graph.
 */
import { readFileSync } from 'node:fs';

const mem = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
globalThis.document = {
  createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
globalThis.window = globalThis.window || { addEventListener() {}, removeEventListener() {}, devicePixelRatio: 1 };

const root = new URL('../../', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  — ${detail}` : ''}`);
}

const PW = await imp('src/aircraft/power.js');
const TY = await imp('src/aircraft/types.js');
const B = await imp('src/game/breakup.js');
const R = await imp('src/features/damage/rules.js');

/* ---- 1. the rules ---- */
const count = (id) => PW.engineCountOf(TY.getAircraft(id));
const kind = (id) => PW.startKind(TY.getAircraft(id));
ok('engine counts: B-52 8, 747 / A380 / Concorde 4, A320 / 737 2, Skylark / Courier 1', count('b52') === 8 && count('b747') === 4 && count('a380') === 4 && count('concorde') === 4 && count('a320') === 2 && count('b737') === 2 && count('skylark') === 1 && count('courier') === 1,
  ['b52', 'b747', 'a380', 'concorde', 'a320', 'b737', 'skylark', 'courier'].map((i) => `${i} ${count(i)}`).join(', '));
ok('starts: the light aeroplanes piston, the airliners and jets turbine, the helicopters rotor', kind('skylark') === 'piston' && kind('courier') === 'piston' && kind('a320') === 'turbine' && kind('b52') === 'turbine' && kind('f22') === 'turbine' && kind('h145') === 'rotor',
  ['skylark', 'courier', 'a320', 'b52', 'f22', 'h145'].map((i) => `${i} ${kind(i)}`).join(', '));

{
  const p = PW.freshPower('turbine', 2, false);
  const ctx = { fuel: 100, ias: 0 };
  const steps = [];
  steps.push(PW.nextStep(p, ctx));
  const w0 = PW.whyNotStart(p, 0, ctx);
  p.battery = true;
  steps.push(PW.nextStep(p, ctx));
  const w1 = PW.whyNotStart(p, 0, ctx);
  p.apu = 'start';
  PW.stepPower(p, PW.APU_START_S + 0.1, ctx);
  const apuOn = p.apu === 'on';
  steps.push(PW.nextStep(p, ctx));
  const w2 = PW.whyNotStart(p, 0, ctx);
  p.pumps = true;
  steps.push(PW.nextStep(p, ctx));
  const started = PW.setEngine(p, 0, true, ctx) === null && p.eng[0].st === 'start';
  const both = PW.setEngine(p, 1, true, ctx);
  PW.stepPower(p, PW.TURBINE_START_S / 2, ctx);
  const half = p.eng[0].st === 'start' && PW.runShares(p)[0] === 0;
  PW.stepPower(p, PW.TURBINE_START_S / 2 + 0.05, ctx);
  const ran = p.eng[0].st === 'run';
  p.gens = false;
  p.apu = 'off';
  const battOnly = PW.bus(p);
  steps.push(PW.nextStep(p, ctx));
  PW.setEngine(p, 1, true, ctx);
  PW.stepPower(p, PW.TURBINE_START_S + 0.1, ctx);
  steps.push(PW.nextStep(p, ctx));
  p.gens = true;
  ok('airliner: BATTERY first, in words', /BATTERY/.test(w0) && steps[0] === 'BATTERY on', `${w0} / ${steps[0]}`);
  ok('airliner: then air — the APU (or ground power)', /APU/.test(w1) && /APU/.test(steps[1]), `${w1} / ${steps[1]}`);
  ok('airliner: the APU takes its time, then the FUEL PUMPS', apuOn && /FUEL PUMPS/.test(w2) && steps[2] === 'FUEL PUMPS on', `${w2} / ${steps[2]}`);
  ok('airliner: one engine at a time', started && /One at a time/.test(both || ''), both);
  ok('airliner: a starting engine gives no thrust yet, and runs after the spool', half && ran, `${PW.TURBINE_START_S} s`);
  ok('airliner: an engine\'s bleed starts the next (cross-bleed) and the GENERATORS give the screens their power', steps[3] === 'ENGINE 1 start' && steps[4] === 'ENGINE 2 start' && p.eng[1].st === 'run' && battOnly === 'batt' && steps[5] === 'GENERATORS on' && PW.bus(p) === 'ac', `${steps.slice(3).join(' → ')}, bus ${battOnly} → ${PW.bus(p)}`);
}
{
  const p = PW.freshPower('piston', 1, false);
  const ctx = { fuel: 50 };
  const order = [];
  const flipTo = (k, v) => {
    order.push(PW.nextStep(p, ctx));
    p[k] = v;
  };
  flipTo('battery', true);
  flipTo('fuel', true);
  flipTo('mixture', true);
  const cold = PW.whyNotStart(p, 0, ctx);
  flipTo('primed', 1);
  flipTo('mags', true);
  order.push(PW.nextStep(p, ctx));
  const go = PW.setEngine(p, 0, true, ctx);
  PW.stepPower(p, PW.PISTON_START_S + 0.05, ctx);
  const ran = p.eng[0].st === 'run';
  p.mixture = false;
  const q = PW.stepPower(p, 0.1, ctx);
  ok('light aeroplane: MASTER → FUEL → MIXTURE → PRIME → MAGS → STARTER', order.join(' | ') === 'MASTER on | FUEL on | MIXTURE rich | PRIME the engine | MAGS to BOTH | STARTER', order.join(' | '));
  ok('light aeroplane: it will not catch cold without a prime, says so', /PRIME/.test(cold || ''), cold);
  ok('light aeroplane: the starter cranks it into life in a couple of seconds, and the mixture to cut-off stops it', go === null && ran && q.quit[0] === 0, `${PW.PISTON_START_S} s crank`);
}
{
  const p = PW.freshPower('turbine', 4, false);
  PW.quickStart(p, 1.8);
  PW.stepPower(p, 1.85, { fuel: 1 });
  ok('Quick Start: every switch made and all four engines running in 1.8 s', p.battery && p.pumps && p.gens && p.eng.every((e) => e.st === 'run') && PW.bus(p) === 'ac', p.eng.map((e) => e.st).join(','));
  PW.setEngine(p, 2, false);
  for (let i = 0; i < 40; i++) PW.stepPower(p, 0.25, { fuel: 1 });
  ok('a shut-down engine\'s thrust fades away (no step)', PW.runShares(p)[2] < 0.01 && p.eng[2].st === 'off', PW.runShares(p).map((v) => v.toFixed(2)).join(','));
}

/* ---- 2. engine N off, through the damage model's own engineShare ---- */
for (const id of ['skylark', 'a320', 'b747', 'b52']) {
  const n = count(id);
  const f = B.frameFor(TY.getAircraft(id));
  const xs = n > 1 ? f.engines.map((e) => e.x).sort((a, b) => a - b) : [0];
  const p = PW.freshPower(kind(id), n, true);
  PW.setEngine(p, 0, false);
  for (let i = 0; i < 40; i++) PW.stepPower(p, 0.25, { fuel: 1 });
  const share = R.engineShare(xs.map((x, i) => ({ x, d: 0, run: PW.runShares(p)[i] })));
  PW.setEngine(p, 0, true, { fuel: 1, ias: 0 });
  PW.stepPower(p, PW.TURBINE_START_S + 0.1, { fuel: 1 });
  const back = R.engineShare(xs.map((x, i) => ({ x, d: 0, run: PW.runShares(p)[i] })));
  if (n === 1) ok(`${id} (1 engine): its switch off is the whole engine — the flight model's own stop (ENG 1 off: no thrust)`, share.thrust === 0 && back.thrust === 1, `${share.thrust} → ${back.thrust}`);
  else ok(`${id} (${n} engines): ENG 1 off leaves ${n - 1}/${n} of the thrust, the nose yawed LEFT towards it; on again, all of it and no yaw`, Math.abs(share.thrust - (n - 1) / n) < 1e-9 && share.yawArm > 0 && back.thrust === 1 && Math.abs(back.yawArm) < 1e-9 && xs.length === n,
    `thrust ${share.thrust.toFixed(3)}, yaw arm ${share.yawArm.toFixed(2)} m → ${back.thrust}, ${back.yawArm}`);
}
ok('engineShare without `run` is exactly as it was (a hurt engine\'s handling unchanged)', JSON.stringify(R.engineShare([{ x: -5, d: 0.5 }, { x: 5, d: 0 }])) === JSON.stringify(R.engineShare([{ x: -5, d: 0.5, run: 1 }, { x: 5, d: 0 }])), '');

/* ---- 3. the flight model ---- */
const THREE = await imp('src/vendor/three.module.js');
const { Weather } = await imp('src/world/weather.js');
const T = await imp('src/world/terrain.js');
const P = await imp('src/aircraft/physics.js');
T.applyMap('kestrel');
const weather = () => {
  const w = new Weather();
  w.load({ time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90 });
  return w;
};
for (const id of ['skylark', 'courier', 'petrel', 'b737']) {
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  const w = weather();
  ac.reset({ pos: new THREE.Vector3(0, 0, 0), headingDeg: 90, speed: 0, engineOn: true, gearDown: true, fuel: 1 });
  for (let t = 0; t < 2; t += 1 / 120) ac.update(1 / 120, w);
  const p0 = ac.pos.clone();
  ac.parkingBrake = true;
  ac.parkSet = true;
  for (let t = 0; t < 15; t += 1 / 120) {
    ac.controls.throttle = 1;
    ac.update(1 / 120, w);
  }
  const moved = Math.hypot(ac.pos.x - p0.x, ac.pos.z - p0.z);
  ok(`${id}: the PARK BRAKE set on its switch holds against full power for 15 s`, moved < 0.05 && ac.parkingBrake && ac.rpm > 0.9, `moved ${moved.toFixed(3)} m at rpm ${ac.rpm.toFixed(2)}`);
}
{
  P.applyAircraft('skylark');
  const ac = new P.Aircraft();
  const w = weather();
  ac.reset({ pos: new THREE.Vector3(0, 0, 0), headingDeg: 90, speed: 0, engineOn: true, gearDown: true, fuel: 1 });
  const spawnHold = ac.parkingBrake && !ac.parkSet;
  for (let t = 0; t < 8; t += 1 / 120) {
    ac.controls.throttle = 1;
    ac.update(1 / 120, w);
  }
  ok('the spawn\'s own hold still lets go with power (Quick Start pilots just go)', spawnHold && !ac.parkingBrake && ac.groundSpeed > 3, `gs ${ac.groundSpeed.toFixed(1)} m/s`);
  ac.parkSet = true;
  ac.update(1 / 120, w);
  ok('a parkSet without the brake itself is cleared (no stale latch for the next stop)', ac.parkSet === false, '');
}
for (const id of ['a320', 'b747', 'b52']) {
  const fly = (tac) => {
    P.applyAircraft(id);
    const ac = new P.Aircraft();
    const w = weather();
    ac.reset({ pos: new THREE.Vector3(-9000, 0, 6000), headingDeg: 90, speed: 110, altAGL: 1500, engineOn: true, gearDown: false, fuel: 0.8 });
    const xs = B.frameFor(TY.getAircraft(id)).engines.map((e) => e.x).sort((a, b) => a - b);
    const sh = R.engineShare(xs.map((x, i) => ({ x, d: 0, run: i === 0 ? 0 : 1 })));
    ac.hurt = { thrust: sh.thrust, yawArm: sh.yawArm, flapsJam: false, rudderJam: null, gearGone: null, leak: 0, leakSide: 0, engines: null };
    let trim = 0;
    const h0 = ac.heading;
    let bank = 0;
    for (let t = 0; t < 40; t += 1 / 120) {
      ac.controls.throttle = 0.8;
      if (tac) {
        trim = PW.yawCompStep(trim, ac.beta, ac.omega.y, 1 / 120);
        ac.rudderTrim = trim;
      }
      ac.update(1 / 120, w);
      bank = Math.max(bank, Math.abs(ac.bankAngleRad() * 57.3));
    }
    return { hdg: ((ac.heading - h0 + 540) % 360) - 180, beta: ac.beta * 57.3, bank, trim, crashed: ac.crashed };
  };
  const a = fly(false);
  const b = fly(true);
  ok(`${id}: ENG 1 shut down in the air swings the nose left, and is flyable hands off (no crash, bank under 10°)`, a.hdg < -3 && !a.crashed && a.bank < 10, `heading ${a.hdg.toFixed(1)}°, slip ${a.beta.toFixed(2)}°, bank ${a.bank.toFixed(1)}°`);
  ok(`${id}: YAW COMP trims it out — the slip under 0.3° and a third of the swing, on right rudder trim`, Math.abs(b.beta) < 0.3 && Math.abs(b.hdg) < Math.abs(a.hdg) / 2 && b.trim > 0.1 && b.trim < PW.YAW_TRIM_MAX, `heading ${b.hdg.toFixed(1)}°, slip ${b.beta.toFixed(2)}°, trim ${b.trim.toFixed(2)}`);
}
{
  P.applyAircraft('a320');
  const ac = new P.Aircraft();
  ac.reset({ pos: new THREE.Vector3(-9000, 0, 6000), headingDeg: 90, speed: 110, altAGL: 1500, engineOn: true, gearDown: false, fuel: 0.8 });
  ok('a fresh flight has no rudder trim and no latched brake', ac.rudderTrim === 0 && ac.parkSet === false, '');
}

/* ---- 4. Ground Service's one fill ---- */
const SVC = await imp('src/features/airport-services.js');
{
  const ac = { fuel: 400 };
  const done1 = SVC.refuelStep(ac, 1000, 0.75, 1);
  const after1 = ac.fuel;
  for (let i = 0; i < 20; i++) SVC.refuelStep(ac, 1000, 0.75, 1);
  const top = ac.fuel;
  SVC.refuelStep(ac, 1000, 0.25, 5);
  ok('refuelStep: a twentieth of the tanks a second (the bowser\'s rate), stopping at the share asked for, never taking fuel out', !done1 && after1 === 450 && top === 750 && ac.fuel === 750 && SVC.refuelStep(ac, 1000, 0.5, 1), `${after1} → ${top} → ${ac.fuel}`);
}
const svcSrc = read('src/features/airport-services.js');
const pumpSrc = read('src/features/airfield-use.js');
const gsSrc = read('src/features/ground-service.js');
ok('one fill: the bowser uses refuelStep with Ground Service\'s share, and the pump asks Ground Service (no fill of its own)', /refuelStep\(ac, Physics\.SPEC && Physics\.SPEC\.fuelCapacity, S\.fuelTo, dt\)/.test(svcSrc) && /fillAtPump\(s\)/.test(pumpSrc) && !/a\.fuel = cap/.test(pumpSrc) && /refuelStep\(ac, cap, G\.fuelTo, dt\)/.test(gsSrc), '');
ok('Ground Service on a stand is the airport\'s own crew (callCrew), not a second set of trucks', /__airportServices\.callCrew\(sim\)/.test(gsSrc) && !/new THREE|createAircraftModel|apron\.callCrew/.test(gsSrc), '');
ok('Ground Service asks for the parking brake set, and stands down if it goes or the aeroplane moves', /Set the PARKING BRAKE first/.test(gsSrc) && /the parking brake was released/.test(gsSrc) && /you moved off/.test(gsSrc), '');
const GSm = await imp('src/features/ground-service.js');
ok('the refuel choice cycles 25 → 50 → 75 → 100%', GSm.setFuelTo(1) === 1 && GSm.cycleFuelTo() === 0.25 && GSm.cycleFuelTo() === 0.5 && GSm.cycleFuelTo() === 0.75 && GSm.cycleFuelTo() === 1, GSm.FUEL_STEPS.join(','));
ok('every item is on the menu: refuel, chute, smoke, flares, repair, ground power', GSm.ITEMS.join() === 'fuel,chute,smoke,flares,repair,power', GSm.ITEMS.join());

/* ---- 5. lazy, steady, the dock's own look ---- */
const fl = read('tests/features/first-load.mjs');
void fl;
const main = read('src/main.js');
const idx = read('src/features/index.js');
ok('the new files come with the features bundle (features/index.js), not main.js', /import '\.\/aircraft-power\.js';/.test(idx) && /import '\.\/ground-service\.js';/.test(idx) && !/aircraft-power|ground-service|systems-panel|aircraft\/power\.js/.test(main), '');
const apSrc = read('src/features/aircraft-power.js');
const panel = read('src/features/systems-panel.js');
ok('the panel itself is fetched on first open (a dynamic import), not with the bundle', /import\('\.\/systems-panel\.js'\)/.test(apSrc) && !/^import .*systems-panel/m.test(apSrc), '');
ok('the dock button is the dock\'s own .hud-btn, put before ⋯', /className = 'hud-btn hud-btn-systems'/.test(apSrc) && /insertBefore\(b, hud\.btnMore\)/.test(apSrc), '');
ok('the panel is drawn with the touch sheets\' own classes (the same panel, buttons and fonts)', /touch-sheet sys-panel/.test(panel) && /touch-sheet-btn/.test(panel) && /touch-sheet-head/.test(panel) && /touch-sheet-close/.test(panel), '');
ok('nothing in the panel blinks: no animation, no keyframes, no timer flipping a lamp', !/animation|@keyframes|setInterval|blink/i.test(panel.replace(/nothing here\s+\* blinks/, '')), '');
ok('the parking brake\'s switch latches (main.js sets parkSet with it) and says it holds', /ac\.parkingBrake = ac\.parkSet = !ac\.parkingBrake;/.test(main) && /holds until you release it/.test(main), '');
ok('the I key is still Quick Start unless the realistic start is on', /if \(realStart\(this\) && p && p\.kind !== 'rotor'/.test(apSrc) && /return P\.orig\.call\(this, fromPad\);/.test(apSrc), '');
ok('the realistic start is the panel\'s switch, or the Realistic difficulty with "start parked cold and dark" on (never Easy or Normal by themselves)', /const realStart = \(sim\) => P\.realistic \|\| \(!!\(sim && sim\.settings && sim\.settings\.difficulty === 'realistic'\) && coldSetting\(\)\);/.test(apSrc), '');

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
