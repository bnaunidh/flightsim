/**
 * Walking down a jet bridge into an aeroplane, and up one out of yours
 * (the owner: "make it so you can also just climb into a airplane via jet
 * bridge"). This file is only the door, small and always there: the rest
 * (./jetway/) is fetched the first time a walker is upstairs in an open
 * terminal (./walk-in.js) or on foot by a bridge that is on their own
 * aeroplane's door. Nobody who stays in the seat loads a byte of it.
 * JETWAY_WALK = false leaves every gate door the wall it was.
 */
import { registerExtension } from '../game/extensions.js';
import { onFoot } from './onfoot.js';

export const JETWAY_WALK = true;

const D = { mod: null, fetching: false, failed: false };

function fetchIt(sim) {
  if (D.mod || D.fetching || D.failed) return;
  D.fetching = true;
  import('./jetway/walk.js').then(
    (m) => {
      D.fetching = false;
      D.mod = m;
      m.install(sim);
    },
    (e) => {
      D.fetching = false;
      D.failed = true;
      console.warn('[jetway] the bridges did not load; the gate doors stay shut', e);
    }
  );
}

registerExtension({
  id: 'jetway-walk',

  install(sim) {
    sim.jetway = {
      /** For the tests and the console. */
      state: () => (D.mod ? D.mod.state() : { fetched: false, active: -1 }),
      get mod() {
        return D.mod;
      },
    };
  },

  buildWorld() {
    if (D.mod) D.mod.forget();
  },

  startMode(sim) {
    if (D.mod) D.mod.Board.onStart(sim);
  },

  stop() {
    if (D.mod) D.mod.idle();
  },

  update(sim, dt) {
    if (!JETWAY_WALK) return;
    if (D.mod) D.mod.Board.tick(sim);
    const I = sim.walkIn && sim.walkIn.inside;
    if (!onFoot.active || !I || !I.open || !I.jets || !I.jets.length) {
      if (D.mod) D.mod.idle();
      return;
    }
    if (!D.mod) {
      // Upstairs, or out of an aeroplane on a stand: only then is a bridge anybody's business.
      const f = onFoot.from;
      if (onFoot.walker.y > I.e + 3 || (f && f.type === 'aircraft')) fetchIt(sim);
      return;
    }
    D.mod.update(sim, dt, I);
  },
});
