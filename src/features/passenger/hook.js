/**
 * FLY AS PASSENGER — the small part that is always there (features/index.js,
 * after the menu, never in the first load). The rest — the boarding pass, the
 * cabin, the crew flying you — is ./index.js, fetched the first time somebody
 * chooses a passenger seat (the jet bridge's door menu, the terminal's
 * departures board, a walk-up to a parked airliner, the SYSTEMS panel).
 *
 * Here: the keys (every one is also a button on the passenger card,
 * passenger/ui.js — tests/features/touch-coverage.mjs), which aeroplanes have
 * seats to sit in, and the one way in.
 */
import { registerActions } from '../../flight/input.js';

registerActions({
  paxView: { label: 'Passenger: your seat / the outside view', group: 'Flying', ctx: ['plane'], default: ['KeyC'] },
  paxStand: { label: 'Passenger: stand up / sit down', group: 'Flying', ctx: ['plane'], default: ['KeyE'] },
  paxForward: { label: 'Passenger: walk up the aisle', group: 'Flying', ctx: ['plane'], default: ['KeyW', 'ArrowUp'] },
  paxBack: { label: 'Passenger: walk back down the aisle', group: 'Flying', ctx: ['plane'], default: ['KeyS', 'ArrowDown'] },
  paxLookLeft: { label: 'Passenger: look left', group: 'Flying', ctx: ['plane'], default: ['KeyA', 'ArrowLeft'] },
  paxLookRight: { label: 'Passenger: look right', group: 'Flying', ctx: ['plane'], default: ['KeyD', 'ArrowRight'] },
  paxSkip: { label: 'Passenger: skip boarding / skip to descent', group: 'Flying', ctx: ['plane'], default: ['Digit4'] },
});

/** Freighters and military types have no cabin of seats to sit in. */
export const NO_SEATS = Object.freeze(['belugaxl', 'dreamlifter', 'an225', 'c5', 'c17', 'b52', 'af1']);

/** Has this type a cabin of seats: the airliners, not the freighters, the airlifters or Air Force One. */
export function hasSeats(type) {
  return !!type && String(type.class || '').toLowerCase() === 'airliner' && !NO_SEATS.includes(type.id);
}

/** The words on a greyed Passenger button for a type with no seats. */
export const NO_CABIN = 'no passenger cabin';

/** Why a passenger seat cannot be taken in this type now ('' when it can). */
export function paxWhy(sim, type) {
  if (!hasSeats(type)) return NO_CABIN;
  if (sim && sim.mode && sim.mode !== 'free') return 'Free Flight only';
  return '';
}

let MOD = null;
/** The passenger module, fetched once. */
export function passengerModule() {
  if (!MOD) {
    MOD = import('./index.js').catch((e) => {
      console.warn('[passenger] the passenger seat did not load', e);
      MOD = null;
      return null;
    });
  }
  return MOD;
}

/**
 * The boarding pass, then (on BOARD) the seat. `ctx`:
 *   from      'door' | 'board' | 'ride' | 'systems' | 'next'
 *   typeId    the aeroplane
 *   airline   a livery id (the paint at the gate) or null
 *   flight    a departures board's flight ("Kanal 412") or null
 *   to        a departures board's destination name, or null
 *   gate      the gate number, or null
 *   go()      starts the flight (a new Free Flight in that aeroplane at that
 *             stand); resolves true when it has. Omitted: this aeroplane.
 */
export function offerPass(sim, ctx = {}) {
  return passengerModule().then((m) => (m ? m.offer(sim, ctx) : false));
}

/** Straight into a seat on the flight that is on now (the SYSTEMS panel; the tests). */
export function flyAsPassenger(sim, opts = {}) {
  return passengerModule().then((m) => (m ? m.start(sim, opts) : false));
}

/** Is a passenger flight on? (Cheap: no fetch.) */
export function passengerOn(sim) {
  return !!(sim && sim.paxTrip && sim.paxTrip.active);
}
