/**
 * SIGNAL ZERO — credits for the story (the owner, 2026-11-28: "u should get
 * credits for storymode btw").
 *
 * The same credits the missions pay (game/progression.js award()): a chapter
 * is six or seven minutes over two or three beats, about what a Hard rescue
 * or fire mission is (330 × 1.5 = up to 500, a Medium job up to 300), so:
 *
 *   bronze 300 · silver 450 · gold 600       on Pilot
 *   × 0.8 on Story, × 1.25 on Ace            (rounded to 5)
 *   + 50 for each Kittiwake File, once
 *
 * Nobody can farm it. The first finish pays the medal in full and the save
 * remembers what was paid (chapters[id].paid). A replay that earns a better
 * medal (or the same medal on a harder setting) pays only the difference; a
 * replay that does not pays a tenth (30-75), well under any mission, so a
 * chapter is never the quick way to a plane. A save from before this paid
 * nothing for its chapters, so its next finish of each pays in full, once.
 */

export const STORY_PAY = { bronze: 300, silver: 450, gold: 600 };
export const DIFFICULTY_PAY = { story: 0.8, pilot: 1, ace: 1.25 };
export const REPLAY_SHARE = 0.1;
export const FILE_PAY = 50;

const round5 = (n) => Math.round(n / 5) * 5;

/** The full pay for a medal on a difficulty. */
export function medalPay(medal, difficulty = 'pilot') {
  const base = STORY_PAY[medal] || STORY_PAY.bronze;
  return round5(base * (DIFFICULTY_PAY[difficulty] || 1));
}

/**
 * What finishing a chapter pays now.
 *   prevPaid  what the save says this chapter has paid so far (0 for none)
 * Returns { credits, paid, why, full }: `paid` is the new figure to remember;
 * why is 'first' | 'better' | 'replay'.
 */
export function chapterPayout(prevPaid, medal, difficulty = 'pilot') {
  const full = medalPay(medal, difficulty);
  const had = Math.max(0, Number(prevPaid) || 0);
  if (had <= 0) return { credits: full, paid: full, why: 'first', full };
  if (full > had) return { credits: full - had, paid: full, why: 'better', full };
  return { credits: round5(full * REPLAY_SHARE), paid: had, why: 'replay', full };
}

/** The Files of this chapter found and not yet paid for: [ids], and what they pay. */
export function filesPayout(chapterFileIds, found, alreadyPaid) {
  const ids = (chapterFileIds || []).filter((id) => (found || []).includes(id) && !(alreadyPaid || []).includes(id));
  return { ids, credits: ids.length * FILE_PAY };
}

/** The debrief's small print under the figure. */
export function payNote(p, medal) {
  const m = String(medal || 'bronze');
  const files = p.files ? ` · File${p.files > 1 ? 's' : ''} +${p.files * FILE_PAY}` : '';
  if (p.why === 'first') return `${m}, first finish${files}`;
  if (p.why === 'better') return `better medal: the difference${files}`;
  return `replay (a tenth; a better medal pays the difference)${files}`;
}
