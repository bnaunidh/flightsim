/**
 * THE HOLIDAY GIFT (the owner, 2026-12-14: "give everyone 1000 credits as a gift").
 *
 * Every player gets 1,000 credits, once, this Christmas. The pure part: when
 * it is on offer, and what claiming it does to a save. The card on the front
 * page is ../holiday-notes.js.
 *
 *  - It is THIS season's gift: December 1st 2026 to January 6th 2027 (the
 *    decorations' own season), whatever the
 *    decorations' look setting says. Next December is another year's season
 *    and offers nothing, until somebody adds a row for it.
 *  - Once. The save itself remembers it (`gifts['xmas-2026']`, in
 *    game/progression.js's own blob), so a reload, a second tab, or a clock
 *    wound back and forth inside the season finds it already opened.
 *  - Into `credits`, NOT into `earned`: `earned` is what the rank is read from
 *    (progression.js rankFor), and a present must not skip anybody a rank.
 */
/**
 * `from` and `to` are [month (0-based), day], inclusive, and are the decorations' own season
 * (../festive.js SEASON; tests/features/holiday-gift.mjs holds the two to each other). Written
 * out here rather than imported so this file stays free of three.js and can be run alone.
 */
export const GIFT = Object.freeze({ id: 'xmas-2026', year: 2026, credits: 1000, from: [11, 1], to: [0, 6] });

function inSeason(d) {
  const m = d.getMonth();
  const day = d.getDate();
  if (m === GIFT.from[0]) return day >= GIFT.from[1];
  if (m === GIFT.to[0]) return day <= GIFT.to[1];
  return false;
}

/** The year a holiday season belongs to: January's first six days are still last December's. */
export function seasonYear(date) {
  const d = date instanceof Date && !isNaN(date) ? date : new Date();
  return d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
}

/** Is it the gift's own season (or a test's ?festive=1)? */
export function giftSeason(date, forced = false) {
  if (forced) return true;
  const d = date instanceof Date && !isNaN(date) ? date : new Date();
  return inSeason(d) && seasonYear(d) === GIFT.year;
}

/** Has this save opened it? */
export function giftClaimed(p) {
  const g = p && p.gifts;
  return !!(g && typeof g === 'object' && g[GIFT.id]);
}

/** 'offer' (the card with the button), 'thanks' (opened: the short thank-you, for the season), or 'none'. */
export function giftState(p, date, forced = false) {
  if (!giftSeason(date, forced)) return 'none';
  return giftClaimed(p) ? 'thanks' : 'offer';
}

/**
 * Open it: 1,000 into `credits`, stamped in the save. `save` is progression.js's
 * save(); a save the browser refuses (a private window, a full quota) still pays
 * for this session and says so, exactly as the hangar's codes do.
 *
 * @returns {{ok:boolean, credits?:number, total?:number, why?:string, warn?:string}}
 */
export function claimGift(p, { date = new Date(), forced = false, save = null } = {}) {
  if (!p || typeof p !== 'object') return { ok: false, why: 'No save to put it in' };
  if (!giftSeason(date, forced)) return { ok: false, why: 'The gift was for the holidays' };
  if (giftClaimed(p)) return { ok: false, why: 'You have already opened it' };
  if (!p.gifts || typeof p.gifts !== 'object' || Array.isArray(p.gifts)) p.gifts = {};
  p.gifts[GIFT.id] = { credits: GIFT.credits, at: date.toISOString() };
  p.credits = (Number(p.credits) || 0) + GIFT.credits;
  const kept = typeof save === 'function' ? save(p) : true;
  const out = { ok: true, credits: GIFT.credits, total: p.credits };
  if (kept === false) out.warn = 'Yours for now. This browser would not save it, so it may ask again.';
  return out;
}
