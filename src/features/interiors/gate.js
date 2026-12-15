/**
 * THE DROP (the owner, 2026-11-30: "on Dec 25 release the 747 and A380 with
 * GOOD, actual INTERIORS" — a Christmas surprise). The real two-deck cabins
 * of the 747 and the A380 (./plan.js, ./build.js) are hidden until it:
 *
 *   interiorsOpen(now, search)   true from December 14th 2026, local time
 *                                (moved up from the 24th: "push christmas"),
 *                                onward (and for good: the interiors are
 *                                year-round, only their decorations are
 *                                seasonal), or with ?xmasinteriors=1 in the
 *                                address (the tests). ?xmasinteriors=0 keeps
 *                                them shut whatever the date.
 *   hasInterior(typeId, ...)     ... and this type has one.
 *
 * Before the drop the 747 and the A380 use the generic wide cabin exactly as
 * they did. Numbers only: the node test reads it with a made-up date.
 */

/** The first local day the interiors are in the game: December 14th, 2026 (the owner, 2026-12-14: "push christmas" — out ten days early). */
export const DROP = Object.freeze({ year: 2026, month: 11, day: 14 });

/** The aeroplanes with a real interior. */
export const INTERIOR_TYPES = Object.freeze(['b747', 'a380']);

function pageSearch() {
  try {
    return typeof location !== 'undefined' && location ? String(location.search || '') : '';
  } catch {
    return '';
  }
}

/** Are the interiors out? The one date check: `now` a Date (the device's clock), `search` the address's query. */
export function interiorsOpen(now = new Date(), search = pageSearch()) {
  const flag = /[?&]xmasinteriors=([01])\b/.exec(String(search || ''));
  if (flag) return flag[1] === '1';
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return false;
  return now.getTime() >= new Date(DROP.year, DROP.month, DROP.day, 0, 0, 0, 0).getTime();
}

/** Has this type a real interior, and is it out? */
export function hasInterior(typeId, now, search) {
  return INTERIOR_TYPES.includes(typeId) && interiorsOpen(now, search);
}
