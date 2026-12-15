/**
 * The damage model's sounds, on the game's own mixer (audio/mixer.js) and
 * nothing else: no samples, no loops left running, nothing on a timer past a
 * second. Checked as data by tests/features/damage-sound.browser.js (the
 * sound lab), never by ear.
 *
 *   treeHit(mixer, strength)  a wing going through a tree: the wood's low
 *                             thump, then a short crackle of branches —
 *                             narrow bursts a few hundredths of a second
 *                             apart, the way snapping twigs come.
 *   skim(mixer, strength)     the sea under a wing tip: a soft broad hiss with
 *                             a little low wash under it. Laid again every
 *                             SKIM_EVERY seconds while the tip is in the
 *                             water, each one overlapping the last, so it is
 *                             a steady hiss that stops when the tip comes up.
 *   leaves(mixer, strength)   a part through a tree's canopy: the leaves'
 *                             rush and two or three twigs, no trunk in it.
 *   gearCrack(mixer, strength) a gear leg giving way: a sharp metal crack,
 *                             the strut's ring dying under it, and the low
 *                             thud of her sitting down on that side.
 *   scrape(mixer, strength)   metal on the runway: a harsh mid-band grind
 *                             with a low rumble under it, laid again every
 *                             SCRAPE_EVERY seconds while she slides (the way
 *                             skim is), so it is steady and stops when she
 *                             does.
 */

export const SKIM_EVERY = 0.22;
/** Crackles after the thump. */
export const TREE_SNAPS = 5;

export function treeHit(m, strength = 0.6) {
  if (!m || !m.ctx) return false;
  const s = Math.max(0.2, Math.min(1, strength));
  const t = m.time;
  // The trunk and the wood: low, short, a body-blow and not a bang.
  m.noiseBurst({ bus: 'environment', duration: 0.28, gain: 0.42 * s, type: 'lowpass', freq: 220, q: 0.8, attack: 0.004, pink: true });
  // The leaves thrashing past: broad and brief.
  m.noiseBurst({ bus: 'environment', duration: 0.42, gain: 0.12 * s, type: 'bandpass', freq: 2600, q: 0.6, attack: 0.02 });
  // Branches snapping: short and dry, mid-band, a little uneven.
  for (let i = 0; i < TREE_SNAPS; i++) {
    const at = t + 0.03 + i * 0.055 + (i % 2) * 0.018;
    m.noiseBurst({ bus: 'environment', when: at, duration: 0.035, gain: (0.16 - i * 0.02) * s, type: 'bandpass', freq: 900 + ((i * 370) % 1100), q: 3 });
  }
  return true;
}

export function skim(m, strength = 0.5) {
  if (!m || !m.ctx) return false;
  const s = Math.max(0.15, Math.min(1, strength));
  m.noiseBurst({ bus: 'environment', duration: SKIM_EVERY * 2.2, gain: 0.16 * s, type: 'bandpass', freq: 3200, q: 0.5, attack: SKIM_EVERY * 0.6 });
  m.noiseBurst({ bus: 'environment', duration: SKIM_EVERY * 2.2, gain: 0.08 * s, type: 'lowpass', freq: 380, q: 0.6, attack: SKIM_EVERY * 0.6, pink: true });
  return true;
}

export const SCRAPE_EVERY = 0.2;
/** Twigs in the leaves. */
export const LEAF_SNAPS = 3;

export function leaves(m, strength = 0.4) {
  if (!m || !m.ctx) return false;
  const s = Math.max(0.15, Math.min(1, strength));
  const t = m.time;
  m.noiseBurst({ bus: 'environment', duration: 0.5, gain: 0.16 * s, type: 'bandpass', freq: 3000, q: 0.5, attack: 0.03 });
  m.noiseBurst({ bus: 'environment', duration: 0.3, gain: 0.08 * s, type: 'lowpass', freq: 500, q: 0.6, attack: 0.02, pink: true });
  for (let i = 0; i < LEAF_SNAPS; i++) {
    m.noiseBurst({ bus: 'environment', when: t + 0.04 + i * 0.07, duration: 0.03, gain: (0.09 - i * 0.02) * s, type: 'bandpass', freq: 1300 + i * 420, q: 3 });
  }
  return true;
}

export function gearCrack(m, strength = 0.7) {
  if (!m || !m.ctx) return false;
  const s = Math.max(0.25, Math.min(1, strength));
  const t = m.time;
  // The crack: very short, bright, dry.
  m.noiseBurst({ bus: 'environment', duration: 0.045, gain: 0.5 * s, type: 'bandpass', freq: 2400, q: 1.6, attack: 0.001 });
  // The strut ringing: a narrow band dying away.
  m.noiseBurst({ bus: 'environment', when: t + 0.01, duration: 0.3, gain: 0.14 * s, type: 'bandpass', freq: 780, q: 9, attack: 0.002 });
  // She sits down on it: low and heavy, a moment after.
  m.noiseBurst({ bus: 'environment', when: t + 0.09, duration: 0.34, gain: 0.46 * s, type: 'lowpass', freq: 150, q: 0.8, attack: 0.006, pink: true });
  return true;
}

export function scrape(m, strength = 0.5) {
  if (!m || !m.ctx) return false;
  const s = Math.max(0.1, Math.min(1, strength));
  m.noiseBurst({ bus: 'environment', duration: SCRAPE_EVERY * 2.2, gain: 0.2 * s, type: 'bandpass', freq: 1700, q: 0.9, attack: SCRAPE_EVERY * 0.6 });
  m.noiseBurst({ bus: 'environment', duration: SCRAPE_EVERY * 2.2, gain: 0.16 * s, type: 'lowpass', freq: 240, q: 0.7, attack: SCRAPE_EVERY * 0.6, pink: true });
  return true;
}
