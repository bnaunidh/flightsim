/**
 * The door to world/airport-dress.js: the airfield's dressing (the terminal's
 * roof trim and clerestories, equipment bays, the hub's multi-storey...) is
 * fetched once the world is up and somebody is flying, and built a couple of
 * milliseconds a frame. Nothing of it is in the first load.
 */
import { registerExtension } from '../game/extensions.js';
import { runwayText } from '../world/airport-layout.js';

const S = { group: null, job: null, mod: null, wait: 0, asked: 0 };

registerExtension({
  id: 'airport-real',
  /*
   * "Take off from runway 09" at a field whose runway is now 09L: the missions', the tutorial's
   * and the menus' words go through the HUD's two sinks, so they are put right there, once
   * (airport-layout.js runwayText: a no-op wherever the runway has no parallel).
   */
  install(sim) {
    const hud = sim && sim.hud;
    if (!hud || hud._rwyText) return;
    hud._rwyText = true;
    for (const k of ['setObjective', 'notify']) {
      const fn = hud[k];
      if (typeof fn === 'function') hud[k] = (...a) => fn.apply(hud, a.map((v) => (typeof v === 'string' ? runwayText(v) : v)));
    }
  },
  buildWorld(sim, group) {
    S.group = group;
    S.job = null;
    S.wait = 0.4;
  },
  update(sim, dt) {
    if (S.job) {
      if (S.job.pump(2)) {
        sim.airportDress = S.job;
        S.job = S.group = null;
      }
      return;
    }
    if (!S.group || (S.wait -= dt) > 0) return;
    if (S.mod) {
      S.job = S.mod.dressAirport(sim, S.group);
      S.job.askedAt = S.asked;
    } else if (S.mod === null) {
      S.mod = 0;
      S.asked = performance.now();
      import('../world/airport-dress.js').then((m) => (S.mod = m), () => (S.group = S.mod = null));
    }
  },
});
