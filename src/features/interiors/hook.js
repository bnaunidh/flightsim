/**
 * WALK THE CABIN — the small part (the SYSTEMS panel's button asks it; the
 * panel itself is fetched the first time it opens, so nothing of this is in
 * the first load). In a 747 or an A380 whose interior is out (./gate.js),
 * stopped on the ground, the pilot can leave the left seat and walk the whole
 * aeroplane: out of the flight deck, through the cabins, up and down the
 * stairs (./walk.js, fetched on the first walk with ./build.js).
 *
 * No key of its own: the way in is the SYSTEMS panel's button (a button on a
 * touch screen and on a desktop alike), the walking is the on-foot keys and
 * thumb controls, and the way back is the on-foot Get out / get in key or the
 * "Back to your seat" button.
 */
import { hasInterior } from './gate.js';

/** Does this flight's aeroplane have an interior to walk (and is it out)? The button is not drawn at all otherwise. */
export function cabinWalkOffered(sim) {
  return !!(sim && sim.aircraftType && hasInterior(sim.aircraftType.id));
}

/** Is the pilot out of the seat, walking the cabin? (Cheap: no fetch.) */
export function cabinWalkOn(sim) {
  return !!(sim && sim.cabinWalk && sim.cabinWalk.active);
}

/** Why the cabin cannot be walked now ('' when it can). */
export function cabinWalkWhy(sim) {
  if (!cabinWalkOffered(sim)) return 'no interior';
  // Free Flight only (as the passenger seat is): a mission's own steps are flown from the seat, and the President's
  // 747 (game/roles/afo-president.js, sim.riding) has its own cabin.
  if (sim.mode && sim.mode !== 'free') return 'Free Flight only';
  if (sim.riding && !cabinWalkOn(sim)) return 'not now';
  if (sim.paxTrip && sim.paxTrip.active) return 'you are a passenger';
  if (sim.copilot && sim.copilot.active) return 'you are the co-pilot';
  const ac = sim.aircraft;
  if (!ac || sim.state !== 'flying') return 'not now';
  if (ac.crashed) return 'not after that';
  if (!ac.onGround) return 'on the ground only';
  if ((ac.groundSpeed || 0) > 1) return 'stop first';
  return '';
}

let MOD = null;
/** The walk itself, fetched once. */
export function cabinWalkModule() {
  if (!MOD) {
    MOD = import('./walk.js').catch((e) => {
      console.warn('[interiors] the cabin walk did not load', e);
      MOD = null;
      return null;
    });
  }
  return MOD;
}

/** Out of the seat and onto the flight deck's floor. Resolves true once you are walking. */
export function walkCabin(sim) {
  return cabinWalkModule().then((m) => (m ? m.start(sim) : false));
}
