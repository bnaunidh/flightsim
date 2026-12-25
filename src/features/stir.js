/**
 * Marks on the water (./stir/). Only the door: it comes with features/later.js, and fetches the
 * rest when the hour and the place are right. Nothing is said about it anywhere in the game.
 */
import { registerExtension } from '../game/extensions.js';
import { MAP } from '../world/terrain.js';

let run = null;
let asking = null;
let live = false;
let wait = 0;
// (the same key as ./stir/plan.js; kept here so that file is not fetched to ask)
const KEY = 1795259425;

function keyOf(id) {
  let v = 2166136261;
  for (let i = 0; i < String(id).length; i++) {
    v ^= String(id).charCodeAt(i);
    v = Math.imul(v, 16777619);
  }
  return v >>> 0;
}

function want(sim) {
  if (run || asking) return;
  asking = import('./stir/run.js').then(
    (m) => {
      run = m;
      sim.stir = m;
      if (live) m.begin(sim);
    },
    () => {
      asking = null;
    },
  );
}

registerExtension({
  id: 'stir',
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
    else if ((wait -= dt) <= 0) {
      wait = 2;
      const t = sim.weather && sim.weather.timeInfo;
      if (t && t.sunElev < -8 && MAP && keyOf(MAP.id) === KEY) want(sim);
    }
  },
});
