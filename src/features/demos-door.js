/**
 * The Demos door: nothing for a player. The owner's /devmode page (devmode/index.html)
 * sets `ifs-demos=1`; only then is devmode/demos/ fetched (outside src/, so not precached either).
 */
import { registerExtension } from '../game/extensions.js';

export const DEMOS_FLAG = 'ifs-demos';

export function demosOn() {
  try { return localStorage.getItem(DEMOS_FLAG) === '1'; } catch (e) { return false; }
}

/** Fetch the demos and plug them in (the door, and the checks). */
export function openDemos(sim) {
  if (!sim.demosLoading) {
    sim.demosLoading = import('../../devmode/demos/index.js')
      .then((m) => m.install(sim))
      .catch((err) => console.error('[demos] could not load', err));
  }
  return sim.demosLoading;
}

registerExtension({
  id: 'demos-door',
  install(sim) {
    if (sim && sim.menus && sim.menus.screens && demosOn()) openDemos(sim);
  },
});
