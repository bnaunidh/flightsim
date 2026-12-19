/**
 * Ground Service repairs (src/features/ground-service.js,
 * ground-service/repair-jobs.js, damage-model.js repairPart), in node, on the
 * real flight model and the real extensions:
 *
 *   1. THE LIST. Each damage kind is its own line with its own time on
 *      Realistic (flap actuator 40 s, gear leg 90 s, rudder 30 s, leak 25 s,
 *      marks 15 s); Quick service does the lot in about 6 s.
 *   2. EACH KIND IS REPAIRED: jammed flaps, jammed rudder, a folded leg, a
 *      torn-off leg, a fuel leak, a hydraulic leak, skin damage; the flaps and
 *      the rudder move again, the gear is back on its wheels.
 *   3. NORMAL = ONE ITEM that fixes all of it.
 *   4. REFUSALS: moving, engines above idle, parking brake off.
 *   5. COLD AND DARK: a parked plane with its engines off stays off.
 *   6. RECOVERY: a leg gone away from an airfield needs a recovery; the tow
 *      sets her down on the apron and the repair can start there.
 *
 * Run: node tests/features/ground-service-repair.mjs
 */

globalThis.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {}, appendChild() {}, setAttribute() {}, classList: { add() {}, remove() {}, contains: () => false },
  }),
  body: { appendChild() {} },
  documentElement: { classList: { contains: () => false } },
};

const root = new URL('../../src/', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
const THREE = await imp('vendor/three.module.js');
const P = await imp('aircraft/physics.js');
const TER = await imp('world/terrain.js');
const EXT = await imp('game/extensions.js');
const RJ = await imp('features/ground-service/repair-jobs.js');
await imp('features/damage-model.js');
const GS = await imp('features/ground-service.js');
const { airportLayout } = await imp('world/airport-layout.js');
TER.applyMap(TER.MAP.id);

let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + detail : ''}`);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ext = (id) => EXT.extensions().find((e) => e.id === id);
const DMX = ext('damage-model');
const GSX = ext('ground-service');

/* ---- 1. the list (pure) ------------------------------------------------- */
{
  const L = RJ.repairList({ parts: ['leak', 'flaps', 'rudder', 'skin', 'leg:left'], failures: { hydraulics: true, icing: true } });
  const secs = Object.fromEntries(L.map((it) => [it.id, it.secs]));
  ok('list: flap actuator 40 s, rudder 30 s, fuel leak 25 s, hydraulic leak 25 s, marks 15 s, gear leg 90 s',
    secs.flaps === 40 && secs.rudder === 30 && secs.leak === 25 && secs['fail:hydraulics'] === 25 && secs.skin === 15 && secs['leg:left'] === 90, JSON.stringify(secs));
  ok('list: icing is weather, not a part — not on the list', !L.some((it) => /icing/.test(it.id)));
  ok('list: the gear legs come last', L[L.length - 1].id === 'leg:left');
  const Q = RJ.repairList({ parts: ['leak', 'flaps', 'rudder', 'skin', 'leg:left'], failures: { hydraulics: true }, quick: true });
  const qt = RJ.listSecs(Q);
  ok('list: Quick service does the whole list in about 6 s', Math.abs(qt - RJ.QUICK_SECS) < 0.05 && RJ.QUICK_SECS <= 7, `${qt.toFixed(2)} s`);
  ok('words: plain — "Flap actuator replaced — flaps free"', RJ.partWords('flaps').done === 'Flap actuator replaced — flaps free');
  ok('words: plain — "Left main gear rebuilt — down and locked"', RJ.partWords('leg:left').done === 'Left main gear rebuilt — down and locked');
  ok('words: a torn-off leg is a new one', /replaced — down and locked/.test(RJ.partWords('leg:right', { torn: true }).done));
  ok('rules: moving', /Stop first/.test(RJ.workWhy({ groundSpeed: 3, parkingBrake: true })));
  ok('rules: engines above idle', /idle/.test(RJ.workWhy({ engineOn: true, throttle: 0.5, parkingBrake: true })));
  ok('rules: engines at idle are fine', RJ.workWhy({ engineOn: true, throttle: 0.05, parkingBrake: true }) === null);
  ok('rules: brake off', /PARKING BRAKE/.test(RJ.workWhy({ parkingBrake: false })));
}

/* ---- the game round it ---------------------------------------------------- */
const said = [];
function makeSim(type, difficulty, { engineOn = false, at = 'apron' } = {}) {
  P.applyAircraft(type);
  const ac = new P.Aircraft();
  const r = airportLayout().apron.rect;
  const pos = at === 'apron' ? V((r.x0 + r.x1) / 2, 0, (r.z0 + r.z1) / 2) : V(r.x1 + 900, 0, r.z1 + 900);
  ac.reset({ pos, headingDeg: 90, speed: 0, altAGL: null, engineOn });
  const sim = {
    aircraft: ac, state: 'flying', mode: 'free', settings: { difficulty }, hud: { notify: (t) => said.push(t) }, menus: null,
  };
  DMX.install(sim);
  GSX.install(sim);
  GSX.startMode(sim);
  DMX.startMode(sim);
  settle(sim, 60);
  return sim;
}
const calm = { windVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0), gustVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0), turbulenceLevel: () => 0, cond: { rain: 0, cloud: 0 }, time_s: 0, downdraft: 0, vortex: null };
function settle(sim, frames) {
  for (let f = 0; f < frames; f++) sim.aircraft.update(1 / 60, calm);
}
function run(sim, secs, dt = 0.1) {
  for (let t = 0; t < secs; t += dt) {
    sim.aircraft.update(dt / 6, calm);
    DMX.update(sim, dt);
    GSX.update(sim, dt);
  }
}
function hurtAll(sim, { tear = false } = {}) {
  const ac = sim.aircraft;
  sim.damageModel.breakLeg('left', { tear });
  run(sim, 2);
  ac.hurt.flapsJam = true;
  ac.hurt.rudderJam = 0.12;
  ac.hurt.leak = 0.0005;
  ac.hurt.leakSide = -1;
  ac.damage.leftWing = 0.3;
  ac.failures.hydraulics = true;
  ac.failures.tyre = true;
  ac.failures.icing = true;
  ac.parkingBrake = true;
}

/* ---- 2. Realistic, each kind repaired, times per item --------------------- */
{
  const sim = makeSim('skylark', 'realistic');
  const ac = sim.aircraft;
  hurtAll(sim, { tear: true });
  const plan = sim.groundService.plan();
  const ids = plan.map((it) => it.id);
  ok('realistic: every hurt part is on the list', ['leak', 'flaps', 'rudder', 'skin', 'leg:left', 'fail:hydraulics', 'fail:tyre'].every((k) => ids.includes(k)), ids.join(', '));
  ok('realistic: the torn leg is a new one', /new leg/.test(plan.find((it) => it.id === 'leg:left').label));
  const res = sim.groundService.request(['repair']);
  ok('realistic: the repair starts on the apron, brake set, engines off', res.ok, res.why || '');
  const total = RJ.listSecs(plan);
  run(sim, 26);
  const st = sim.groundService.status();
  const rep = st.jobs.find((j) => j.id === 'repair');
  ok('realistic: one line at a time, each with its own bar', rep && rep.lines && rep.lines.length === plan.length && rep.lines.filter((l) => l.done).length === 1, rep ? JSON.stringify(rep.lines.map((l) => +l.p.toFixed(2))) : '');
  ok('realistic: the hydraulic leak was first and is fixed, the rest waits', !ac.failures.hydraulics && ac.failures.tyre && ac.hurt && ac.hurt.flapsJam);
  run(sim, total - 26 + 2);
  ok('realistic: after the whole list (' + Math.round(total) + ' s) nothing is hurt', !ac.hurt && Object.values(ac.damage).every((v) => v === 0) && !ac.failures.hydraulics && !ac.failures.tyre && !ac.failures.fuelLeak, JSON.stringify(ac.hurt));
  ok('realistic: icing is left alone', ac.failures.icing === true);
  ok('realistic: the words', ['Flap actuator replaced — flaps free', 'Left main gear replaced — down and locked', 'Rudder linkage replaced — rudder free', 'Hydraulic line replaced and refilled — pressure normal'].every((w) => said.includes(w)), said.slice(-8).join(' | '));
  ok('realistic: Ground Service is done', !sim.groundService.status().active);
  // Flaps and rudder move again.
  ac.flapsTarget = 1;
  const f0 = ac.flaps;
  run(sim, 4);
  ok('realistic: the flaps move again', ac.flaps > f0 + 0.2, `${f0.toFixed(2)} → ${ac.flaps.toFixed(2)}`);
  ok('realistic: cold and dark — the engines stayed off', !ac.engineOn);
}

/* ---- 3. Quick service ------------------------------------------------------ */
{
  const sim = makeSim('skylark', 'realistic');
  const ac = sim.aircraft;
  hurtAll(sim);
  sim.groundService.quick(true);
  sim.groundService.request(['repair']);
  run(sim, 7);
  ok('quick: the whole list in about 6 s', !ac.hurt && !ac.failures.hydraulics, JSON.stringify(ac.hurt));
  sim.groundService.quick(false);
}

/* ---- 4. Normal: one item fixes all ------------------------------------------ */
{
  const sim = makeSim('skylark', 'normal');
  const ac = sim.aircraft;
  hurtAll(sim);
  const items = sim.groundService.items();
  const repItem = items.find((i) => i.id === 'repair');
  ok('normal: one "Repair damage" item', repItem.can && repItem.label === 'Repair damage', repItem.label);
  sim.groundService.request(['repair']);
  const st = sim.groundService.status().jobs.find((j) => j.id === 'repair');
  ok('normal: a single line', st && st.lines && st.lines.length === 1);
  run(sim, GS.JOB_SECS.repair + 1);
  ok('normal: everything fixed at once — flaps, rudder, leg, leak, skin, hydraulics, tyre', !ac.hurt && Object.values(ac.damage).every((v) => v === 0) && !ac.failures.hydraulics && !ac.failures.tyre, JSON.stringify(ac.hurt));
  const gp = P.SPEC.gearPoints.find((g) => g.name === 'left');
  run(sim, 3);
  const wheelY = gp.pos.clone().applyQuaternion(ac.quat).add(ac.pos).y;
  ok('normal: back on her wheels (the left wheel at the ground, not a stump)', Math.abs(wheelY - TER.heightAt(ac.pos.x, ac.pos.z)) < 0.6 && !ac.crashed, `${(wheelY - TER.heightAt(ac.pos.x, ac.pos.z)).toFixed(2)} m`);
}

/* ---- 5. refusals ------------------------------------------------------------ */
{
  const sim = makeSim('skylark', 'realistic');
  const ac = sim.aircraft;
  hurtAll(sim);
  ac.parkingBrake = false;
  let r = sim.groundService.request(['repair'], { quiet: true });
  ok('refuse: parking brake off — says why', !r.ok && /PARKING BRAKE/.test(r.why), r.why);
  ac.parkingBrake = true;
  ac.engineOn = true;
  ac.controls.throttle = 0.6;
  r = sim.groundService.request(['repair'], { quiet: true });
  ok('refuse: engines above idle — says why (Realistic)', !r.ok && /idle/.test(r.why), r.why);
  ac.controls.throttle = 0;
  ac.engineOn = false;
  ac.groundSpeed = 4;
  r = sim.groundService.request(['repair'], { quiet: true });
  ok('refuse: moving', !r.ok && /Stop/.test(r.why), r.why);
  ac.groundSpeed = 0;
  r = sim.groundService.request(['repair'], { quiet: true });
  ok('refuse: all three put right — it starts', r.ok, r.why || '');
  ac.parkingBrake = false;
  run(sim, 0.3);
  ok('refuse: letting the brake go stands the crew down', !sim.groundService.status().active);
}

/* ---- 6. recovery off an airfield ---------------------------------------------- */
{
  const sim = makeSim('skylark', 'realistic', { at: 'field' });
  const ac = sim.aircraft;
  sim.damageModel.breakLeg('left', { tear: true });
  run(sim, 3);
  ac.groundSpeed = 0;
  ac.parkingBrake = true;
  const spot = sim.groundService.spot();
  ok('recovery: a torn-off leg in a field needs a recovery', spot.recovery === true && /recovery/.test(spot.why), spot.why);
  const r = sim.groundService.recover('tow');
  ok('recovery: the tow is on its way', r.ok, r.why || '');
  run(sim, RJ.RECOVERY_SECS + 1);
  const rect = airportLayout().apron.rect;
  const onApron = ac.pos.x > rect.x0 && ac.pos.x < rect.x1 && ac.pos.z > rect.z0 && ac.pos.z < rect.z1;
  ok('recovery: set down on the apron, brake set', onApron && ac.parkingBrake, `${ac.pos.x.toFixed(0)},${ac.pos.z.toFixed(0)}`);
  run(sim, 2);
  ac.groundSpeed = 0;
  const go = sim.groundService.request(['repair'], { quiet: true });
  ok('recovery: the repair can start there', go.ok, go.why || '');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
