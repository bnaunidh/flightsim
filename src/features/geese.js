/**
 * Geese at dawn and dusk (./skein/). This file is only the door: it comes with
 * features/later.js, after the menu, and fetches the rest the first time a flight is under way
 * with the sun near the horizon. Nothing is said about them anywhere in the game.
 */
import { registerExtension } from '../game/extensions.js';

let run = null;
let asking = null;
let live = false;

function want(sim) {
  if (run || asking) return;
  asking = import('./skein/run.js').then(
    (m) => {
      run = m;
      sim.geese = m;
      if (live) m.begin(sim);
    },
    (e) => {
      console.warn('The geese could not be loaded.', e);
    },
  );
}

registerExtension({
  id: 'geese',
  buildWorld() {
    if (run) run.rebuilt();
  },
  startMode(sim) {
    live = true;
    if (run) run.begin(sim);
  },
  stop() {
    live = false;
    if (run) run.end();
  },
  update(sim, dt) {
    if (!live || sim.state !== 'flying') return;
    if (run) run.update(sim, dt);
    else if (sim.weather && sim.weather.timeInfo && Math.abs(sim.weather.timeInfo.sunElev) < 11) want(sim);
  },
});
