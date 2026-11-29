/**
 * FLY AS CO-PILOT — the small part that is always there (features/index.js,
 * after the menu, never in the first load). The rest — the captain, the seat,
 * the cards — is ./index.js, fetched the first time somebody chooses the
 * right-hand seat.
 *
 * Here: the key (I have control / you have control, 3 by default, shared on
 * purpose with the multiplayer quick chat and Air Force One's escort FIRE,
 * neither of which can be on in a co-pilot flight), which aeroplanes have a
 * right-hand seat to sit in, and the one way in for the door menu
 * (jetway/board.js), the walk-up (rides.js) and the SYSTEMS panel.
 */
import { registerActions } from '../../flight/input.js';

registerActions({
  copilotControl: { label: 'Co-pilot: I have control / you have control', group: 'Flying', ctx: ['plane'], default: ['Digit3'] },
});

/** The words on a greyed Co-pilot button for an aeroplane flown by one pilot. */
export const SINGLE_PILOT = 'single pilot';

/** Has this type a right-hand seat and a captain to fly it: the airliners and the airlifters (C-17, B-52 and the rest). */
export function multiCrew(type) {
  return !!type && String(type.class || '').toLowerCase() === 'airliner';
}

/** Why the co-pilot seat cannot be taken in this type now ('' when it can). */
export function seatWhy(sim, type) {
  if (!multiCrew(type)) return SINGLE_PILOT;
  if (sim && sim.mode && sim.mode !== 'free') return 'Free Flight only';
  return '';
}

let MOD = null;
/** The co-pilot module, fetched once. */
export function copilotModule() {
  if (!MOD) {
    MOD = import('./index.js').catch((e) => {
      console.warn('[copilot] the co-pilot did not load', e);
      MOD = null;
      return null;
    });
  }
  return MOD;
}

/**
 * Into the right-hand seat. `opts.from` says where from ('door', 'ride',
 * 'systems'); `opts.wait` true when a new flight is still starting (the door
 * menu's parked airliner, a walk-up ride): the captain waits for it.
 */
export function flyAsCopilot(sim, opts = {}) {
  return copilotModule().then((m) => (m ? m.start(sim, opts) : false));
}

/** Is a co-pilot flight on? (Cheap: no fetch.) */
export function copilotOn(sim) {
  return !!(sim && sim.copilot && sim.copilot.active);
}
