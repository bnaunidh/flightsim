/**
 * The apron's equipment and jet bridges in their proper shapes
 * (world/apron-detail.js): the owner, "use models in the airport". The world
 * is built with the first load's simple shapes; once it stands, that file is
 * fetched (never before the menu) and each part's InstancedMesh is given its
 * detailed geometry, in the same frame, so nothing that poses the parts
 * notices. The tug, the tractor, the carts and the fuel bowser wear real
 * models already (aircraft/real-models.js) and are skipped.
 */
import { registerExtension } from '../game/extensions.js';

/** The one switch. */
export const APRON_MODELS = true;

const S = { mod: null, cache: new Map(), done: 0, apron: null };

function shape(name, make) {
  let g = S.cache.get(name);
  if (!g) {
    g = make();
    S.cache.set(name, g);
  }
  return g;
}

function dress(ap) {
  const M = S.mod;
  if (!M || !ap || ap.detailed) return 0;
  let n = 0;
  const swap = (mesh, name, make) => {
    if (!mesh || !mesh.isInstancedMesh || mesh.userData.realVehicle || mesh.userData.detailed) return;
    const g = shape(name, make);
    if (!g) return;
    const old = mesh.geometry;
    // A copy: the world disposes its own meshes' geometry when it goes.
    mesh.geometry = g.clone();
    mesh.userData.detailed = name;
    if (old && old !== mesh.geometry) old.dispose();
    n++;
  };
  for (const [kind, make] of Object.entries(M.VEHICLES)) swap(ap.meshes && ap.meshes[kind], kind, make);
  for (const [part, make] of Object.entries(M.BRIDGE)) swap(ap[part], part, make);
  ap.detailed = true;
  S.done += n;
  return n;
}

registerExtension({
  id: 'apron-models',

  buildWorld(sim) {
    const ap = sim.apron;
    S.apron = ap;
    if (!APRON_MODELS || !ap || (!ap.meshes && !ap.bridgeTunnel)) return;
    if (S.mod) {
      dress(ap);
      return;
    }
    import('../world/apron-detail.js').then(
      (m) => {
        S.mod = m;
        // Still that world: dressed now. Another one since: its own buildWorld does it.
        if (sim.apron === ap) dress(ap);
      },
      (e) => console.warn('[apron-models] the detailed shapes did not load; the simple ones stay', e)
    );
  },
});

/** For the tests and the console. */
export function apronModelsState() {
  return { loaded: !!S.mod, swapped: S.done, dressed: !!(S.apron && S.apron.detailed) };
}
