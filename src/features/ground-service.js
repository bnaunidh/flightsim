/**
 * GROUND SERVICE — the turnaround the owner asked for ("a flight system
 * refill… choose a better name"): stopped on a stand, the apron or by the
 * fuel pump with the PARKING BRAKE set, ask for it from the SYSTEMS panel
 * (Ground Service section), the RADIO card or the touch SYSTEMS sheet:
 *
 *   REFUEL         to a chosen share of the tanks (25 / 50 / 75 / 100%)
 *   REPACK CHUTE   a drag chute that has been used (the SR-71, the chute types)
 *   REFILL SMOKE   the smoke tank (features/fun.js)
 *   RELOAD FLARES  a military jet's own load (features/heatseek.js)
 *   REPAIR         every part the damage model hurt (features/damage-model.js)
 *   GROUND POWER   a power cart: the screens and the air to start the engines
 *                  without the APU (features/aircraft-power.js)
 *
 * ONE SERVICE, NOT THREE. On a stand it is the ground crew of
 * features/airport-services.js — the trucks drive out (the bowser, the power
 * cart, the stairs) and the bowser fills the tanks to what was asked, through
 * that file's refuelStep(), the same fill the fuel pump of
 * features/airfield-use.js now uses (it asks here). On the apron or at the
 * pump the line crew does it where you stand. Moving off, or letting the
 * parking brake go, stands everybody down.
 */
import { registerExtension } from '../game/extensions.js';
import { SPEC } from '../aircraft/physics.js';
import { airportLayout } from '../world/airport-layout.js';
import { heightAt as heightAtGround } from '../world/terrain.js';
import { __airportServices, refuelStep } from './airport-services.js';
import { chuteToRepack, repackChute, eject } from './eject.js';
import { refillSmoke, smokeTank } from './fun.js';
import { restockFlares, heatseek, carriesMissiles } from './heatseek.js';
import { repairList, workWhy, FAIL_PARTS, RECOVERY_SECS, RECOVERY_WORDS, QUICK_SECS } from './ground-service/repair-jobs.js';

export { RECOVERY_WORDS, QUICK_SECS };

/** The fuel the REFUEL item cycles through, as a share of the tanks. */
export const FUEL_STEPS = Object.freeze([0.25, 0.5, 0.75, 1]);
/** How long each job takes once the crew is at the aeroplane, seconds. */
export const JOB_SECS = Object.freeze({ chute: 6, smoke: 4, flares: 6, repair: 12, power: 3 });
export const ITEMS = Object.freeze(['fuel', 'chute', 'smoke', 'flares', 'repair', 'power']);
export const ITEM_WORDS = Object.freeze({
  fuel: 'Refuel', chute: 'Repack drag chute', smoke: 'Refill smoke', flares: 'Reload flares', repair: 'Repair damage', power: 'Ground power',
});
/** Within this of the fuel pump is "at the pump" (metres): airfield-use.js's own reach. */
export const PUMP_REACH = 45;

const G = {
  sim: null, jobs: null, where: null, fuelTo: 1, pick: new Set(['fuel']), pump: null, done: 0, words: '',
  quick: false, group: null, crew: null, crewLoading: null, recovery: null, log: [],
};

/** Realistic difficulty: each repair is its own line with its own time. */
export const realistic = (sim) => !!(sim && sim.settings && sim.settings.difficulty === 'realistic');
/** Quick service (Realistic): the whole repair list in about QUICK_SECS. */
export function toggleQuick() {
  G.quick = !G.quick;
  return G.quick;
}
export const quickOn = () => G.quick;

/** Any leg folded or torn off? */
const legsGone = (ac) => !!(ac && ac.hurt && ac.hurt.gearGone && Object.keys(ac.hurt.gearGone).some((k) => ac.hurt.gearGone[k]));

/** The repair list for this aeroplane now (repair-jobs.js): Realistic's lines, each its own time. */
export function repairPlan(sim) {
  const ac = sim && sim.aircraft;
  const dm = sim && sim.damageModel;
  const parts = dm && dm.partsLeft ? dm.partsLeft() : [];
  return repairList({ parts, failures: ac && ac.failures, torn: ac && ac.hurt && ac.hurt.gearTorn, lost: !!(ac && ac.lost), quick: G.quick });
}

function notify(sim, text, kind = 'info', secs = 3) {
  try { sim && sim.hud && sim.hud.notify(text, kind, secs); } catch (e) { void e; }
}
const SVC = () => __airportServices && __airportServices.S;

/** airfield-use.js tells us where its pump stands (it is loaded later). */
export function setPump(getter) {
  G.pump = typeof getter === 'function' ? getter : null;
}

/** On the main apron, or one of the others (the GA apron, the cargo apron). */
function onApron(ac) {
  const L = airportLayout();
  for (const a of [L.apron, ...(L.aprons || [])]) {
    const r = a && a.rect;
    if (r && ac.pos.x > r.x0 - 10 && ac.pos.x < r.x1 + 10 && ac.pos.z > r.z0 - 10 && ac.pos.z < r.z1 + 10) return true;
  }
  return false;
}
function nearPump(ac) {
  const p = G.pump && G.pump();
  return !!p && Math.hypot(ac.pos.x - p.x, ac.pos.z - p.z) < PUMP_REACH;
}
function onStand(sim) {
  const S = SVC();
  if (!S) return false;
  if (S.state === 'onStand' || S.state === 'calling' || S.state === 'serviced') return true;
  try { return !!__airportServices.standUnder(sim); } catch (e) { return false; }
}

/**
 * Where Ground Service can come to you right now: { where: 'stand' | 'pump' | 'apron', why: null },
 * or { where: null, why: '…' } with what to do about it.
 */
export function serviceSpot(sim, { needBrake = true } = {}) {
  const ac = sim && sim.aircraft;
  if (!ac || ac.crashed || sim.state !== 'flying') return { where: null, why: 'Only in a flight' };
  if (SPEC.rotor) return { where: null, why: 'Helicopters refuel at the pads (not yet)' };
  if (!ac.onGround || ac.onWater) return { where: null, why: 'Land and stop on a stand, the apron or by the fuel pump' };
  if ((ac.groundSpeed || 0) > 0.6) return { where: null, why: 'Stop first' };
  const where = onStand(sim) ? 'stand' : nearPump(ac) ? 'pump' : onApron(ac) ? 'apron' : null;
  // A leg gone off an airfield: she cannot taxi there — a recovery (tow, or restart at the airfield).
  if (!where && legsGone(ac)) return { where: null, why: RECOVERY_WORDS.need, recovery: true };
  if (!where) return { where: null, why: 'Taxi to a stand, the apron or the fuel pump' };
  const engineOn = !!ac.engineOn;
  const why = workWhy({ groundSpeed: ac.groundSpeed || 0, engineOn, throttle: (ac.controls && ac.controls.throttle) || 0, needBrake: false });
  if (why) return { where, why: realistic(sim) || !/^Bring/.test(why) ? why : 'Throttle to idle first' };
  // Realistic says why; Normal keeps it short.
  if (needBrake && !ac.parkingBrake) return { where, why: realistic(sim) ? 'Set the PARKING BRAKE first — the crew needs her held still' : 'Set the PARKING BRAKE first' };
  return { where, why: null };
}

/** Each item and whether it makes sense for this aeroplane now: [{ id, label, can, why }]. */
export function serviceItems(sim) {
  const ac = sim && sim.aircraft;
  const cap = SPEC.fuelCapacity || 0;
  const fuel = ac && cap ? ac.fuel / cap : 1;
  const prof = eject && eject.profile;
  const plan = repairPlan(sim);
  const hurt = plan.length > 0;
  // Something to mend and the panel is looking: fetch the crew now, so they are ready to drive out on the request.
  if (hurt && !G.crew) loadCrew();
  const fl = heatseek && heatseek.flares;
  const military = carriesMissiles(sim) || !!(fl && fl.max > 0);
  const list = [
    { id: 'fuel', label: `Refuel to ${Math.round(G.fuelTo * 100)}%`, can: fuel < G.fuelTo - 0.005, why: fuel >= G.fuelTo - 0.005 ? `Already ${Math.round(fuel * 100)}%` : '' },
    { id: 'chute', label: ITEM_WORDS.chute, can: chuteToRepack(), why: !(prof && prof.dragChute) ? 'No drag chute on this type' : 'Packed and ready' },
    { id: 'smoke', label: ITEM_WORDS.smoke, can: smokeTank() < 0.99, why: 'The tank is full' },
    { id: 'flares', label: ITEM_WORDS.flares, can: military && !!fl && fl.left < Math.max(fl.max, 1), why: military ? 'A full load aboard' : 'Military jets only' },
    { id: 'repair', label: realistic(sim) && hurt ? `${ITEM_WORDS.repair} (${plan.length} ${plan.length === 1 ? 'job' : 'jobs'}, ${mmss(plan.reduce((t, it) => t + it.secs, 0))})` : ITEM_WORDS.repair, can: hurt, why: 'Nothing to repair', plan },
    { id: 'power', label: ITEM_WORDS.power, can: !!(ac && ac.power && ac.power.kind === 'turbine' && !ac.power.ext), why: ac && ac.power && ac.power.ext ? 'Connected' : 'Not for this type' },
  ];
  for (const it of list) if (it.can) it.why = '';
  return list;
}

const mmss = (t) => {
  const s = Math.round(t);
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** The REFUEL item's next share (25 → 50 → 75 → 100 → 25…). */
export function cycleFuelTo() {
  const i = FUEL_STEPS.indexOf(G.fuelTo);
  G.fuelTo = FUEL_STEPS[(i + 1) % FUEL_STEPS.length];
  return G.fuelTo;
}
export function setFuelTo(v) {
  G.fuelTo = FUEL_STEPS.reduce((b, s) => (Math.abs(s - v) < Math.abs(b - v) ? s : b), 1);
  return G.fuelTo;
}
export const fuelTo = () => G.fuelTo;
/** The items ticked for the next request. */
export function togglePick(id) {
  if (!ITEMS.includes(id)) return false;
  if (G.pick.has(id)) G.pick.delete(id);
  else G.pick.add(id);
  return G.pick.has(id);
}
export const picked = () => [...G.pick];

/**
 * Ask for it. `ids` (default: the ticked items that make sense) — returns
 * { ok, why, jobs } and says what is coming. On a stand the airport's crew
 * drives out; the other jobs wait for it. Anywhere else it starts at once.
 */
export function requestService(sim, ids = null, { needBrake = true, quiet = false } = {}) {
  const spot = serviceSpot(sim, { needBrake });
  if (spot.why) {
    if (!quiet) notify(sim, `Ground Service: ${spot.why}`, 'warn', 3);
    return { ok: false, why: spot.why, jobs: [] };
  }
  const can = new Map(serviceItems(sim).map((it) => [it.id, it]));
  const want = (ids || [...G.pick]).filter((id) => can.get(id) && can.get(id).can);
  if (!want.length) {
    const why = 'Nothing to do — the tanks and everything else are already done';
    if (!quiet) notify(sim, `Ground Service: ${why}`, 'info', 3);
    return { ok: false, why, jobs: [] };
  }
  G.where = spot.where;
  G.jobs = G.jobs || {};
  for (const id of want) if (!G.jobs[id]) G.jobs[id] = { t: 0, done: false };
  if (G.jobs.repair && !G.jobs.repair.list) startRepair(sim, G.jobs.repair);
  const S = SVC();
  if (spot.where === 'stand' && S) {
    S.fuelTo = G.jobs.fuel ? G.fuelTo : S.state === 'serviced' ? S.fuelTo : 0;
    if (S.state !== 'serviced' && S.state !== 'calling') {
      try { __airportServices.callCrew(sim); } catch (e) { void e; }
    }
  }
  const words = want.map((id) => (id === 'fuel' ? `fuel to ${Math.round(G.fuelTo * 100)}%` : ITEM_WORDS[id].toLowerCase())).join(', ');
  const who = spot.where === 'stand' ? 'The ground crew is on the way' : spot.where === 'pump' ? 'At the pump' : 'The line crew walks over';
  if (!quiet) notify(sim, `Ground Service — ${who}: ${words}.`, 'good', 4);
  if (typeof sim.speak === 'function' && spot.where !== 'pump' && !quiet) {
    try { sim.speak('Ground service on the way.', 'ground', 0); } catch (e) { void e; }
  }
  return { ok: true, why: null, jobs: want };
}

/** The pump (features/airfield-use.js, on foot): fill to the top through the one fill, no brake asked. */
export function fillAtPump(sim) {
  G.fuelTo = 1;
  return requestService(sim, ['fuel'], { needBrake: false, quiet: true });
}

function standDown(sim, why) {
  if (G.jobs) notify(sim, `Ground Service stood down — ${why}.`, 'warn', 3);
  crewCall('crewLeave');
  G.jobs = null;
  G.where = null;
  const ac = sim && sim.aircraft;
  if (ac && ac.power) ac.power.ext = false;
}

/** The crew at the aeroplane: on a stand, once the airport's crew has arrived ('serviced'). */
function crewHere() {
  if (G.where !== 'stand') return true;
  const S = SVC();
  return !!S && S.state === 'serviced';
}

/* ---- the repair ---------------------------------------------------------- */

/** The crew module (./ground-service/crew.js), fetched the first time a repair starts. */
function loadCrew() {
  if (G.crew || G.crewLoading) return G.crewLoading;
  G.crewLoading = import('./ground-service/crew.js').then((m) => { G.crew = m; return m; }).catch((e) => { console.warn('[ground-service] crew', e); G.crewLoading = null; });
  return G.crewLoading;
}
function crewCall(fn, ...a) {
  if (G.crew && G.crew[fn]) {
    try { G.crew[fn](...a); } catch (e) { void e; }
  }
}

function say(sim, text) {
  G.log.push(text);
  if (G.log.length > 20) G.log.shift();
  notify(sim, text, 'good', 3);
}

/**
 * The repair job: Normal — one line, JOB_SECS.repair, everything at once.
 * Realistic — the plan (repair-jobs.js), one line after another, each its own time.
 */
function startRepair(sim, j) {
  const plan = repairPlan(sim);
  if (realistic(sim)) j.list = plan;
  else j.list = [{ id: 'all', label: ITEM_WORDS.repair, done: 'Repaired — every part fixed, flaps and rudder free, gear down and locked', secs: G.quick ? QUICK_SECS : JOB_SECS.repair }];
  j.i = 0;
  j.it = 0;
  const first = plan[0] ? plan[0].id : 'skin';
  const go = () => crewCall('crewArrive', sim, G.group, first);
  if (G.crew) go();
  else { const p = loadCrew(); if (p) p.then(() => { if (G.jobs && G.jobs.repair === j) go(); }); }
}

/** Fix one line (or, for 'all', everything). Engines stay as they were (the cold-and-dark start). */
function fixLine(sim, id) {
  const ac = sim.aircraft;
  const dm = sim.damageModel;
  if (id === 'all') {
    clearFailures(sim, FAIL_PARTS);
    if (dm && dm.repair) dm.repair();
    return;
  }
  if (id.startsWith('fail:')) { clearFailures(sim, [id.slice(5)]); return; }
  if (dm && dm.repairPart) dm.repairPart(id);
  void ac;
}

function clearFailures(sim, kinds) {
  const ac = sim.aircraft;
  const f = ac && ac.failures;
  if (!f) return;
  let any = false;
  for (const k of kinds) if (f[k]) { f[k] = false; any = true; }
  if (any && f.elevator === false) ac._jammedPitch = null;
  if (any && sim.menus && sim.menus.syncTriggers) {
    try { sim.menus.syncTriggers(sim.mode === 'free', f); } catch (e) { void e; }
  }
}

function repairShare(j) {
  const tot = j.list.reduce((t, it) => t + it.secs, 0) || 1;
  let done = 0;
  for (let i = 0; i < j.list.length; i++) done += i < j.i ? j.list[i].secs : i === j.i ? Math.min(j.it, j.list[i].secs) : 0;
  return Math.min(1, done / tot);
}

/** One frame of the repair: true when the last line is done. */
function stepRepair(sim, j, dt) {
  if (!j.list) startRepair(sim, j);
  if (!j.list.length) return true;
  const it = j.list[j.i];
  if (!it) return true;
  j.it += dt;
  if (j.it < it.secs) return false;
  fixLine(sim, it.id);
  say(sim, it.done);
  j.i++;
  j.it = 0;
  const next = j.list[j.i];
  if (next) { crewCall('crewWork', sim, next.id); return false; }
  // Anything the list missed (a knock while they worked): the whole repair, so nothing is left behind.
  if (repairPlan(sim).length) fixLine(sim, 'all');
  return true;
}

/* ---- the recovery (a leg gone, off an airfield) -------------------------- */

/** Where a recovered aeroplane is set down: the main apron's middle, nose to the runway side. */
function apronSpot() {
  const a = airportLayout().apron;
  const r = a && a.rect;
  if (!r) return null;
  return { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
}

/** 'tow' (a crane and a low-loader, RECOVERY_SECS) or 'respawn' (at once). Returns { ok, why }. */
export function requestRecovery(sim, kind = 'tow') {
  const spot = serviceSpot(sim);
  if (!spot.recovery) return { ok: false, why: spot.why || 'No recovery needed' };
  const to = apronSpot();
  if (!to) return { ok: false, why: 'No airfield apron on this map' };
  G.recovery = { kind, t: 0, secs: kind === 'respawn' ? 0 : G.quick ? QUICK_SECS : RECOVERY_SECS, to };
  notify(sim, kind === 'respawn' ? RECOVERY_WORDS.respawn : RECOVERY_WORDS.towing, 'info', 3.5);
  if (kind === 'respawn') stepRecovery(sim, 0);
  return { ok: true, why: null };
}

function stepRecovery(sim, dt) {
  const R = G.recovery;
  if (!R) return;
  const ac = sim.aircraft;
  if (!ac || ac.crashed || sim.state !== 'flying') { G.recovery = null; return; }
  R.t += dt;
  if (R.t < R.secs) return;
  G.recovery = null;
  // Set down on the apron: still, brake set, the engines as they were.
  ac.pos.x = R.to.x;
  ac.pos.z = R.to.z;
  let gy = ac.pos.y;
  try { gy = heightAtGround(R.to.x, R.to.z); } catch (e) { void e; }
  if (Number.isFinite(gy)) ac.pos.y = gy + 1.2;
  if (ac.vel) ac.vel.set(0, 0, 0);
  if (ac.angVel && ac.angVel.set) ac.angVel.set(0, 0, 0);
  ac.groundSpeed = 0;
  ac.parkingBrake = true;
  say(sim, RECOVERY_WORDS.arrived);
}

function tick(sim, dt) {
  const ac = sim.aircraft;
  // Ground power stays plugged in only while she stands still.
  if (ac && ac.power && ac.power.ext && (!ac.onGround || (ac.groundSpeed || 0) > 1 || ac.crashed)) {
    ac.power.ext = false;
    notify(sim, 'Ground power disconnected', 'info', 2);
  }
  if (!G.jobs) return;
  if (!ac || ac.crashed || sim.state !== 'flying') return standDown(sim, 'the flight ended');
  if ((ac.groundSpeed || 0) > 1 || !ac.onGround) return standDown(sim, 'you moved off');
  if (G.where !== 'pump' && !ac.parkingBrake) return standDown(sim, 'the parking brake was released');
  if (!crewHere()) return;
  const cap = SPEC.fuelCapacity || 0;
  let left = 0;
  for (const id in G.jobs) {
    const j = G.jobs[id];
    if (j.done) continue;
    j.t += dt;
    let fin = false;
    if (id === 'fuel') {
      // On a stand the bowser fills (airport-services.js, the same refuelStep): we only watch it.
      fin = G.where === 'stand' ? ac.fuel >= cap * G.fuelTo - 0.5 || (SVC() && SVC().state !== 'serviced') : refuelStep(ac, cap, G.fuelTo, dt);
    } else if (id === 'repair') {
      fin = stepRepair(sim, j, dt);
    } else if (j.t >= (JOB_SECS[id] || 4)) {
      fin = true;
      if (id === 'chute') repackChute();
      else if (id === 'smoke') refillSmoke();
      else if (id === 'flares') restockFlares(sim);
      else if (id === 'power' && ac.power) ac.power.ext = true;
    }
    if (fin) {
      j.done = true;
      if (id !== 'repair') notify(sim, id === 'fuel' ? `Fuel: ${Math.round((ac.fuel / Math.max(1, cap)) * 100)}%` : `${ITEM_WORDS[id]}: done`, 'good', 2);
    } else left++;
  }
  if (!left) {
    G.done++;
    G.jobs = null;
    crewCall('crewLeave');
    notify(sim, 'Ground Service complete — release the parking brake when you are ready.', 'good', 3.5);
  }
}

/** What the panel shows: { active, where, jobs: [{ id, done, p }], fuelTo }. */
export function serviceStatus(sim) {
  const ac = sim && sim.aircraft;
  const cap = SPEC.fuelCapacity || 1;
  const jobs = G.jobs
    ? Object.entries(G.jobs).map(([id, j]) => ({
      id, done: j.done,
      p: id === 'fuel' ? (ac ? Math.min(1, ac.fuel / cap / Math.max(0.01, G.fuelTo)) : 0) : id === 'repair' && j.list ? repairShare(j) : Math.min(1, j.t / (JOB_SECS[id] || 4)),
      lines: id === 'repair' && j.list ? j.list.map((it, i) => ({ id: it.id, label: it.label, secs: it.secs, p: i < j.i ? 1 : i === j.i ? Math.min(1, j.it / Math.max(0.01, it.secs)) : 0, done: i < j.i })) : null,
    }))
    : [];
  const rec = G.recovery ? { kind: G.recovery.kind, p: Math.min(1, G.recovery.t / G.recovery.secs) } : null;
  return { active: !!G.jobs, where: G.where, waiting: !!G.jobs && !crewHere(), jobs, fuelTo: G.fuelTo, done: G.done, quick: G.quick, recovery: rec, log: G.log.slice(-6) };
}

registerExtension({
  id: 'ground-service',
  install(sim) {
    G.sim = sim;
    sim.groundService = {
      request: (ids, o) => requestService(sim, ids, o), status: () => serviceStatus(sim), spot: (o) => serviceSpot(sim, o), items: () => serviceItems(sim),
      plan: () => repairPlan(sim), quick: (on) => { if (on != null && !!on !== G.quick) toggleQuick(); return G.quick; },
      recover: (kind) => requestRecovery(sim, kind), crew: () => (G.crew ? G.crew.crewState() : { state: 'none', van: false, men: 0, part: null, seen: 0, lamp: false }),
    };
  },
  buildWorld(sim, group) {
    if (G.crew) G.crew.crewGone();
    G.group = group;
  },
  startMode() {
    G.jobs = null;
    G.where = null;
    G.recovery = null;
    G.log = [];
    if (G.crew) G.crew.crewGone();
  },
  stop() {
    G.jobs = null;
    G.recovery = null;
    if (G.crew) G.crew.crewGone();
  },
  update(sim, dt) {
    stepRecovery(sim, dt);
    tick(sim, dt);
    if (G.crew) G.crew.crewStep(sim, dt);
  },
});
