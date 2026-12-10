/**
 * The World Map: which of the sea's airports the airport traffic lives at.
 *
 * On an island map there is one airport and the traffic (features/traffic.js)
 * lives at it. The World Map has sixteen. The one you start from is the loaded
 * airport — terminal, stands, tower — and the traffic runs there exactly as on
 * an island. But a trip ends somewhere else: fly (or be flown, as a passenger
 * or a co-pilot) to another field and its apron was a row of painted-on
 * airliners that never move. So the traffic MOVES HOUSE: when you are well on
 * your way to another field it packs up at the one behind you and sets up at
 * the one ahead, on that field's own pavement — its runway, its parallel
 * taxiway, its connectors (the layout in the data, the same one the crew
 * taxis on: copilot/captain.js groundField) — and on the stands nobody is
 * painted on (worldmap/field-look.js standsOf), plus, at a regional field
 * with a big empty apron, a few remote stands past the last one.
 *
 * ONE field at a time, so the cost is one island airport's whatever you do.
 *
 * NOBODY POPS. The move happens only when
 *   - the field ahead is within MOVE_IN_M and nearer than the one the traffic
 *     is at by HYSTERESIS_M (so it does not flip back and forth half-way),
 *   - you are more than CLEAR_M from the new field's runway (its parked
 *     aeroplanes appear further off than anyone can see them; the airborne
 *     ones keep traffic.js's own NO_POP_M), and
 *   - none of the traffic that is about to go is within CLEAR_M of you.
 * Otherwise it waits and looks again. The one exception is a CUT: when the
 * game has just put you somewhere else (a new flight, "Return to the
 * airfield", a skip along the route — more than CUT_M between two looks),
 * everything on screen has changed at once anyway, so the traffic is where
 * you are from the first frame you see. The sky's own aircraft
 * (features/world-traffic.js) already keep their take-offs and landings away
 * from any field within 8 km of you, so the two never share a runway you can see.
 *
 * Fetched only on the World Map (traffic.js imports it then). Pure but for
 * `watch`, which is handed the function that does the move.
 */

import { AIRPORTS, departure, WORLD_PREVIEW_ID } from '../../world/worldmap/preview.js';
import { standsOf } from '../../world/worldmap/field-look.js';

/** Metres: the traffic moves to a field once you are this near it... */
export const MOVE_IN_M = 12000;
/** ...and this much nearer it than the field the traffic is at now. */
export const HYSTERESIS_M = 3000;
/** Metres: nothing appears or goes nearer you than this (the owner: 3 km). */
export const CLEAR_M = 3500;
/** Metres between two looks (a second apart) that no aeroplane flies: the game put you there. */
export const CUT_M = 3000;
/** Seconds between looks. */
const LOOK_EVERY = 1;
/** The most remote stands added on an empty apron. */
const REMOTE_MAX = 4;

const finite = (p) => p && [p.x0, p.x1, p.z0, p.z1].every(Number.isFinite);

/**
 * The stands the traffic may park on at a field you did not start from: the
 * ones with nothing painted on them, sized by the stand's pitch (as the home
 * airport's are), and remote stands on the open apron past the last one.
 */
export function slotsOf(a) {
  const st = standsOf(a);
  const out = [];
  const span = (s) => (s.light ? 16 : s.heavy ? 76 : s.turbo ? 30 : 38);
  const len = (s) => (s.light ? 14 : s.L + 6);
  for (const s of st) {
    if (s.on) continue;
    out.push({ id: `${a.id}-${s.n}`, kind: 'stand', x: a.x + s.x, z: a.z + s.z, headingDeg: 0, maxSpan: span(s), maxLength: len(s) });
  }
  const ap = ((a.layout || {}).pavement || []).find((p) => p.kind === 'apron');
  const last = st[st.length - 1];
  if (ap && last && !last.light) {
    // Past the ground equipment's park (field-look.js apronDressing: 8 m off the last stand, 30 m wide).
    const sp = span(last);
    const pitch = sp + 8;
    let x = last.x + last.S / 2 + 46 + sp / 2;
    for (let i = 0; i < REMOTE_MAX && x + sp / 2 < ap.x1 - 6; i++, x += pitch) {
      out.push({ id: `${a.id}-r${i + 1}`, kind: 'stand', x: a.x + x, z: a.z + last.z, headingDeg: 0, maxSpan: sp, maxLength: len(last) });
    }
  }
  return out;
}

/**
 * Field `a` as traffic/field.js setHome() wants it, or null where the traffic
 * cannot live (no taxiway, apron on the far side, nowhere to park).
 */
export function homeFor(a) {
  const L = a && a.layout;
  if (!L || !Array.isArray(L.pavement)) return null;
  const tw = L.pavement.find((p) => p.kind === 'taxiway');
  const cons = L.pavement.filter((p) => p.kind === 'connector');
  if (!finite(tw) || !cons.length) return null;
  const twZl = (tw.z0 + tw.z1) / 2;
  // The painted aeroplanes point north, at the terminal: a field laid out the other way round is left alone.
  if (!(twZl < 0)) return null;
  const width = Math.abs(tw.z1 - tw.z0);
  const twW = Math.abs(twZl);
  const slots = slotsOf(a);
  if (!slots.length) return null;
  return {
    id: a.id,
    name: a.name,
    mapId: WORLD_PREVIEW_ID,
    elev: a.elev,
    headingDeg: 90,
    runway: { cx: a.x, cz: a.z, length: a.length, halfWidth: a.halfWidth },
    runway2: null,
    geometry: {
      source: 'airport',
      side: -1,
      cx: a.x,
      cz: a.z,
      twW,
      twHalf: width / 2,
      twU0: tw.x0,
      twU1: tw.x1,
      connU: cons.filter(finite).map((c) => (c.x0 + c.x1) / 2),
      // Thirty metres back from the runway edge, as on the islands.
      holdW: Math.min(twW - width / 2 - 8, a.halfWidth + 30),
      pave: L.pavement.filter(finite).map((p) => ({ x0: a.x + p.x0, x1: a.x + p.x1, z0: a.z + p.z0, z1: a.z + p.z1 })),
      military: false,
      par: null,
    },
    slots,
  };
}

/** Metres from (x, z) to field `a`'s runway (0 on it). */
export function runwayDist(a, x, z) {
  const dx = Math.max(0, Math.abs(x - a.x) - a.length / 2);
  const dz = Math.max(0, Math.abs(z - a.z) - a.halfWidth);
  return Math.hypot(dx, dz);
}

/**
 * Where should the traffic be, with you at (x, z)? `atId` is where it is now
 * (the departure's id when it is at the loaded airport), `bad` the ids that
 * could not take it, `cut` that you were just put here (see the header).
 * Returns the airport to move to, or null to stay.
 */
export function choose(x, z, atId, bad = null, cut = false) {
  const at = AIRPORTS.find((a) => a.id === atId) || null;
  const dAt = at ? Math.hypot(at.x - x, at.z - z) : Infinity;
  let best = null;
  let bd = Infinity;
  for (const a of AIRPORTS) {
    if (a.id === atId || (bad && bad.has(a.id))) continue;
    const d = Math.hypot(a.x - x, a.z - z);
    if (d < bd) {
      bd = d;
      best = a;
    }
  }
  if (!best || bd > MOVE_IN_M || bd > dAt - HYSTERESIS_M) return null;
  if (!cut && runwayDist(best, x, z) < CLEAR_M) return null;
  return best;
}

const W = { t: 0, bad: new Set(), moves: 0, waits: 0, cuts: 0, last: null, x: NaN, z: NaN };
const HOMES = new Map();

/** A new flight: forget which fields could not take the traffic (the seed, the wind and the types change). */
export function reset() {
  W.t = 0;
  W.bad.clear();
  W.last = null;
  W.x = NaN;
  W.z = NaN;
}

export function watchState() {
  return { moves: W.moves, waits: W.waits, cuts: W.cuts, bad: [...W.bad], last: W.last };
}

/**
 * Called every frame on the World Map. `atId()` says where the traffic is
 * (null: the loaded airport), `move(home)` moves it (home null: back to the
 * loaded airport) and returns how many aeroplanes are there now, or a
 * negative number if it would not go.
 */
export function watch(sim, dt, atId, move) {
  W.t -= dt;
  if (W.t > 0) return;
  W.t = LOOK_EVERY;
  const ac = sim.aircraft;
  if (!ac || !ac.pos) return;
  const dep = departure();
  if (!dep) return;
  const x = ac.pos.x;
  const z = ac.pos.z;
  // Put here, not flown here? (The first look of a flight is one too: it starts behind its loading screen.)
  const cut = !(Math.hypot(x - W.x, z - W.z) <= CUT_M);
  W.x = x;
  W.z = z;
  const to = choose(x, z, atId() || dep.id, W.bad, cut);
  if (!to) return;
  if (cut) W.cuts++;
  // Whoever is about to go must be out of sight.
  for (const c of cut ? [] : sim.traffic || []) {
    if (c && c.pos && Math.hypot(c.pos.x - x, c.pos.z - z) < CLEAR_M) {
      W.waits++;
      return;
    }
  }
  // Measured once a field, not once a second while a move is waiting.
  if (to.id !== dep.id && !HOMES.has(to.id)) HOMES.set(to.id, homeFor(to));
  const h = to.id === dep.id ? null : HOMES.get(to.id);
  if (to.id !== dep.id && !h) {
    W.bad.add(to.id);
    return;
  }
  const n = move(h);
  if (n === -1 || n === 0) W.bad.add(to.id);
  if (n > 0) {
    W.moves++;
    W.last = to.id;
  }
}
