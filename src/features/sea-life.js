/**
 * Life in the open sea: humpback whales and dolphins in deep water, away from the islands
 * (./sealife/). This file is only the door: it comes with features/later.js, after the menu, and
 * fetches the rest the first time a flight or a boat trip is under way. Nothing is said about
 * them anywhere in the game.
 */
import { registerExtension } from '../game/extensions.js';

let run = null;
let asking = null;
let live = false;

function want(sim) {
  if (run || asking) return;
  asking = import('./sealife/run.js').then(
    (m) => {
      run = m;
      sim.seaLife = m;
      if (live) m.begin(sim);
    },
    (e) => {
      console.warn('The sea life could not be loaded.', e);
    },
  );
}

registerExtension({
  id: 'sea-life',
  buildWorld() {
    if (run) run.rebuilt();
  },
  startMode(sim) {
    live = true;
    if (run) run.begin(sim);
    else want(sim);
  },
  stop() {
    live = false;
    if (run) run.end();
  },
  update(sim, dt) {
    if (!live || !run || sim.state !== 'flying') return;
    run.update(sim, dt);
  },
});
