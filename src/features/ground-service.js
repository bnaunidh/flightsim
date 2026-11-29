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
import { __airportServices, refuelStep } from './airport-services.js';
import { chuteToRepack, repackChute, eject } from './eject.js';
import { refillSmoke, smokeTank } from './fun.js';
import { restockFlares, heatseek, carriesMissiles } from './heatseek.js';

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
};

function notify(sim, text, kind = 'info', secs = 3) {
  try { sim && sim.hud && sim.hud.notify(text, kind, secs); } catch (e) { void e; }
}
const SVC = () => __airportServices && __airportServices.S;

/** airfield-use.js tells us where its pump stands (it is loaded later). */
export function setPump(getter) {
  G.pump = typeof getter === 'function' ? getter : null;
}

function onApron(ac) {
  const a = airportLayout().apron;
  const r = a && a.rect;
  return !!r && ac.pos.x > r.x0 - 10 && ac.pos.x < r.x1 + 10 && ac.pos.z > r.z0 - 10 && ac.pos.z < r.z1 + 10;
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
  if (!where) return { where: null, why: 'Taxi to a stand, the apron or the fuel pump' };
  if (needBrake && !ac.parkingBrake) return { where, why: 'Set the PARKING BRAKE first' };
  return { where, why: null };
}

/** Each item and whether it makes sense for this aeroplane now: [{ id, label, can, why }]. */
export function serviceItems(sim) {
  const ac = sim && sim.aircraft;
  const cap = SPEC.fuelCapacity || 0;
  const fuel = ac && cap ? ac.fuel / cap : 1;
  const prof = eject && eject.profile;
  const hurt = !!(ac && ((ac.hurt && ((ac.hurt.engines && ac.hurt.engines.some((e) => e.d > 0)) || ac.hurt.leak || ac.hurt.flapsJam || ac.hurt.rudderJam != null || ac.hurt.gearGone))
    || (ac.damage && Object.values(ac.damage).some((v) => v > 0.001))));
  const fl = heatseek && heatseek.flares;
  const military = carriesMissiles(sim) || !!(fl && fl.max > 0);
  const list = [
    { id: 'fuel', label: `Refuel to ${Math.round(G.fuelTo * 100)}%`, can: fuel < G.fuelTo - 0.005, why: fuel >= G.fuelTo - 0.005 ? `Already ${Math.round(fuel * 100)}%` : '' },
    { id: 'chute', label: ITEM_WORDS.chute, can: chuteToRepack(), why: !(prof && prof.dragChute) ? 'No drag chute on this type' : 'Packed and ready' },
    { id: 'smoke', label: ITEM_WORDS.smoke, can: smokeTank() < 0.99, why: 'The tank is full' },
    { id: 'flares', label: ITEM_WORDS.flares, can: military && !!fl && fl.left < Math.max(fl.max, 1), why: military ? 'A full load aboard' : 'Military jets only' },
    { id: 'repair', label: ITEM_WORDS.repair, can: hurt, why: 'Nothing to repair' },
    { id: 'power', label: ITEM_WORDS.power, can: !!(ac && ac.power && ac.power.kind === 'turbine' && !ac.power.ext), why: ac && ac.power && ac.power.ext ? 'Connected' : 'Not for this type' },
  ];
  for (const it of list) if (it.can) it.why = '';
  return list;
}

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
    } else if (j.t >= (JOB_SECS[id] || 4)) {
      fin = true;
      if (id === 'chute') repackChute();
      else if (id === 'smoke') refillSmoke();
      else if (id === 'flares') restockFlares(sim);
      else if (id === 'repair' && sim.damageModel && sim.damageModel.repair) sim.damageModel.repair();
      else if (id === 'power' && ac.power) ac.power.ext = true;
    }
    if (fin) {
      j.done = true;
      notify(sim, id === 'fuel' ? `Fuel: ${Math.round((ac.fuel / Math.max(1, cap)) * 100)}%` : `${ITEM_WORDS[id]}: done`, 'good', 2);
    } else left++;
  }
  if (!left) {
    G.done++;
    G.jobs = null;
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
      p: id === 'fuel' ? (ac ? Math.min(1, ac.fuel / cap / Math.max(0.01, G.fuelTo)) : 0) : Math.min(1, j.t / (JOB_SECS[id] || 4)),
    }))
    : [];
  return { active: !!G.jobs, where: G.where, waiting: !!G.jobs && !crewHere(), jobs, fuelTo: G.fuelTo, done: G.done };
}

registerExtension({
  id: 'ground-service',
  install(sim) {
    G.sim = sim;
    sim.groundService = { request: (ids, o) => requestService(sim, ids, o), status: () => serviceStatus(sim), spot: (o) => serviceSpot(sim, o), items: () => serviceItems(sim) };
  },
  startMode() {
    G.jobs = null;
    G.where = null;
  },
  stop() {
    G.jobs = null;
  },
  update(sim, dt) {
    tick(sim, dt);
  },
});
