/**
 * The ground reacting to the aircraft (the owner: "for helicopter and planes
 * remember the dust thing"): rotor downwash blowing a ring of dust, grass or
 * spray out from under a helicopter flying low, prop wash and jet blast
 * kicking up dirt behind an aeroplane at full power on unpaved ground, and a
 * dust trail off the wheels rolling fast on grass, dirt or sand. The tyre
 * puff at touchdown (aircraft/tyre-smoke.js) and the floatplane's spray
 * (./floatplane.js) stay as they were.
 *
 * Only the door is here. The pool, the shaders and the rules
 * (./ground-wash/run.js, ./fx.js, ./model.js) are fetched when a flight
 * starts — on the loading screen, compiled there — or the first time the
 * aircraft is near the ground with its engine running, whichever is first;
 * never in the first load. Tied to the graphics tier (model.js TIER): Low,
 * the school iPads, gets a couple of dozen puffs and the ripple ring on
 * water only. No setting of its own.
 */
import { registerExtension } from '../game/extensions.js';

const D = { mod: null, loading: null, failed: false };

function load(sim) {
  if (D.mod || D.loading || D.failed) return D.loading;
  D.loading = import('./ground-wash/run.js')
    .then((m) => {
      D.mod = m;
      m.prepare(sim);
      return m;
    })
    .catch((e) => {
      D.failed = true;
      console.warn('[ground-wash] flying without the dust', e);
      return null;
    });
  return D.loading;
}

registerExtension({
  id: 'ground-wash',
  startMode(sim, mode) {
    if (D.mod) D.mod.reset(sim);
    if (mode !== 'drive') load(sim);
  },
  stop(sim) {
    if (D.mod) D.mod.reset(sim);
  },
  placed(sim) {
    if (D.mod) D.mod.reset(sim);
  },
  update(sim, dt) {
    if (D.mod) {
      D.mod.update(sim, dt);
      return;
    }
    const ac = sim.aircraft;
    if (ac && ac.engineOn && (ac.onGround || ac.agl < 60)) load(sim);
  },
});

/** The module's state for the tests and the console (null before it has arrived). */
export function groundWash() {
  return D.mod ? D.mod.washState() : null;
}

/** Resolves with the module once it has arrived (null if it could not be fetched). */
export function groundWashReady(sim) {
  return D.mod ? Promise.resolve(D.mod) : load(sim) || Promise.resolve(null);
}
