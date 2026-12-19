/**
 * GROUND SERVICE REPAIRS — what "Repair damage" is made of (owner 2026-12-18:
 * "do ground service next"). Pure: no THREE, no DOM, so the node test reads it.
 *
 *   Normal      ONE item, "Repair damage" (JOB_SECS.repair in ../ground-service.js),
 *               and it fixes everything below at once.
 *   Realistic   each hurt part is its own line with its own time, done one after
 *               another by the crew (a flap actuator ~40 s, a gear leg ~90 s …).
 *               QUICK SERVICE does the whole list in about QUICK_SECS.
 *
 * The parts come from two places:
 *   damage    features/damage-model.js partsLeft(): 'leak' | 'flaps' | 'rudder' |
 *             'engines' | 'skin' | 'leg:nose' | 'leg:left' | 'leg:right'
 *   failures  the aircraft's own switches (physics.js `failures`) that are a broken
 *             PART — a hydraulic leak, a fuel leak, a burst tyre … Icing is
 *             weather, not a part: a repair leaves it alone.
 */

/** Seconds each part takes on Realistic. */
export const PART_SECS = Object.freeze({
  leak: 25, hyd: 25, fuelLeak: 25, flaps: 40, rudder: 30, engines: 60, skin: 15, lost: 30, leg: 90,
  tyre: 30, brakes: 30, elevator: 30, gear: 40, engine: 60, roughEngine: 45,
});
/** The whole list on Quick service, seconds (for kids). */
export const QUICK_SECS = 6;
/** The failures a repair fixes, and the failure switch each is. */
export const FAIL_PARTS = Object.freeze(['fuelLeak', 'hydraulics', 'tyre', 'brakes', 'elevator', 'gear', 'engine', 'roughEngine']);

const LEG = { nose: 'Nose gear', left: 'Left main gear', right: 'Right main gear' };

/** What each line says while it waits / works, and once it is done. */
export function partWords(id, { torn = false, lost = false } = {}) {
  if (id.startsWith('leg:')) {
    const L = LEG[id.slice(4)] || 'Gear leg';
    return { label: `${L} — ${torn ? 'new leg' : 'rebuild'}`, done: `${L} ${torn ? 'replaced' : 'rebuilt'} — down and locked` };
  }
  switch (id) {
    case 'leak': return { label: 'Fuel tank leak', done: 'Tank holes patched — the leak has stopped' };
    case 'fail:fuelLeak': return { label: 'Fuel line leak', done: 'Fuel line replaced — the leak has stopped' };
    case 'fail:hydraulics': return { label: 'Hydraulic leak', done: 'Hydraulic line replaced and refilled — pressure normal' };
    case 'flaps': return { label: 'Flap actuator', done: 'Flap actuator replaced — flaps free' };
    case 'rudder': return { label: 'Rudder linkage', done: 'Rudder linkage replaced — rudder free' };
    case 'engines': return { label: 'Engine repair', done: 'Engine repaired — it starts and runs normally' };
    case 'skin': return lost
      ? { label: 'Missing panels, dents and lights', done: 'Panels refitted, dents dressed, lights replaced' }
      : { label: 'Skin marks and dents', done: 'Dents dressed and marks cleaned off' };
    case 'fail:tyre': return { label: 'Burst tyre', done: 'Wheel and tyre changed' };
    case 'fail:brakes': return { label: 'Brakes', done: 'Brake units replaced — brakes work' };
    case 'fail:elevator': return { label: 'Elevator linkage', done: 'Elevator linkage freed — pitch control normal' };
    case 'fail:gear': return { label: 'Gear actuator', done: 'Gear actuator replaced — the gear moves again' };
    case 'fail:engine': return { label: 'Failed engine', done: 'Engine fixed — it will start again' };
    case 'fail:roughEngine': return { label: 'Rough-running engine', done: 'Engine tuned — running smooth' };
    default: return { label: id, done: `${id}: done` };
  }
}

/** Seconds for one line on Realistic. */
export function partSecs(id, { lost = false } = {}) {
  if (id.startsWith('leg:')) return PART_SECS.leg;
  if (id.startsWith('fail:')) {
    const k = id.slice(5);
    return k === 'hydraulics' ? PART_SECS.hyd : PART_SECS[k] || 30;
  }
  if (id === 'skin') return PART_SECS.skin + (lost ? PART_SECS.lost : 0);
  return PART_SECS[id] || 20;
}

/**
 * The repair list for this aeroplane now: [{ id, label, done, secs }].
 * `parts` = damage-model partsLeft(); `failures` = physics failures;
 * `torn` = { left, right, nose } torn off; `lost` = pieces off (ac.lost).
 * The legs stay last (the drawn aeroplane goes back as built then).
 */
export function repairList({ parts = [], failures = null, torn = null, lost = false, quick = false } = {}) {
  const ids = [];
  for (const k of FAIL_PARTS) if (failures && failures[k]) ids.push(`fail:${k}`);
  const legs = [];
  for (const p of parts) (p.startsWith('leg:') ? legs : ids).push(p);
  const all = [...ids, ...legs];
  const each = all.length ? QUICK_SECS / all.length : 0;
  return all.map((id) => {
    const w = partWords(id, { torn: !!(torn && torn[id.slice(4)]), lost });
    return { id, label: w.label, done: w.done, secs: quick ? +each.toFixed(3) : partSecs(id, { lost }) };
  });
}

/** Seconds for the whole list. */
export const listSecs = (list) => list.reduce((s, it) => s + it.secs, 0);

/**
 * Can the crew work on her now? Stopped, engines at idle or off, the parking
 * brake set. Returns null when fine, or the reason in plain words.
 * `throttle` 0..1; `engineOn`; `groundSpeed` m/s.
 */
export function workWhy({ groundSpeed = 0, engineOn = false, throttle = 0, parkingBrake = false, needBrake = true } = {}) {
  if (groundSpeed > 0.6) return 'Stop first — the crew will not come near a moving aeroplane';
  if (engineOn && throttle > IDLE) return 'Bring the engines back to idle (or shut them down) — nobody works beside an engine at power';
  if (needBrake && !parkingBrake) return 'Set the PARKING BRAKE first — the crew needs her held still';
  return null;
}
/** At or below this throttle the engines count as at idle. */
export const IDLE = 0.12;

/**
 * Off an airfield with a leg gone she cannot taxi: a RECOVERY. 'tow' — the
 * recovery crew lifts her on a crane, onto a low-loader, and tows her to the
 * apron (RECOVERY_SECS, quick: QUICK_SECS); 'respawn' — start again at the
 * nearest airfield, whole except for the damage still to repair.
 */
export const RECOVERY_SECS = 20;
export const RECOVERY_WORDS = Object.freeze({
  need: 'She cannot taxi on a missing leg — she needs a recovery',
  tow: 'Recovery crew: crane and low-loader to the apron',
  respawn: 'Restart at the nearest airfield apron',
  towing: 'The recovery crew is lifting her onto the low-loader…',
  arrived: 'On the apron — the repair crew can start',
});
