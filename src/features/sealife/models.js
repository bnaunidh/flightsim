/**
 * The sea animals' models (assets/models/real/sealife/<kind>.glb, tools/sealife/build.sh): fetched
 * once, the first time an animal is near enough to matter, unpacked (meshopt) and their colour
 * maps decoded (KTX2) through the same reader and worker the textured vehicles use. Never rejects:
 * a kind that cannot be had is simply not drawn (there is no code-built stand-in for an animal).
 */
import * as THREE from '../../vendor/three.module.js';
import { fetchRetry } from '../../core/load-retry.js';

export const SEALIFE_FILES = ['whale', 'dolphin'];
export const sealifeUrl = (kind) => new URL(`../../../assets/models/real/sealife/${kind}.glb`, import.meta.url).href;

const done = new Map(); // kind -> { lods: [geometry, geometry], map, extras } | null
const pending = new Map();
let fetcher = null; // tests: (url, kind) => ArrayBuffer

export function setSealifeFetcher(fn) {
  fetcher = fn;
}
export const sealifeReady = (kind) => done.get(kind) || null;
const within = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);

export function loadSealife(kind, renderer) {
  if (done.has(kind)) return Promise.resolve(done.get(kind));
  if (pending.has(kind)) return pending.get(kind);
  const job = (async () => {
    try {
      const url = sealifeUrl(kind);
      const buf = fetcher ? await fetcher(url, kind) : await fetchRetry(url).then((r) => {
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
        return r.arrayBuffer();
      });
      const { parsePacked } = await import('../../aircraft/real-packed.js');
      const parsed = await parsePacked(buf, `${kind}.glb`, null, 'low');
      const J = parsed.json;
      const lods = [];
      parsed.scene.traverse((o) => {
        if (!o.isMesh || !o.geometry.attributes.uv) return;
        const name = o.parent && /^(whale|dolphin)(_lod\d)?$/.test(o.parent.name) ? o.parent.name : o.name;
        const m = /_lod(\d)$/.exec(name);
        o.geometry.deleteAttribute('color');
        lods[m ? Number(m[1]) : 0] = o.geometry;
      });
      if (!lods[0] || !lods[1]) throw new Error('a level of detail is missing');
      let map = null;
      if (renderer && typeof Worker !== 'undefined') {
        const api = await import('../../aircraft/real-detail.js');
        api.setDetailRenderer(renderer);
        const ready = await within(api.ktx2Ready().then(() => true, () => false), 120000);
        const def = (J.materials || [])[0] || {};
        const ref = def.pbrMetallicRoughness && def.pbrMetallicRoughness.baseColorTexture;
        const tx = ref ? J.textures[ref.index] || {} : {};
        const im = ref ? parsed.image(((tx.extensions || {}).KHR_texture_basisu || tx).source) : null;
        if (ready && im) map = await within(api.ktx2Texture(im.bytes), 15000);
        if (map) {
          map.colorSpace = THREE.SRGBColorSpace;
          map.minFilter = THREE.LinearMipmapLinearFilter;
          map.magFilter = THREE.LinearFilter;
          map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
          map.needsUpdate = true;
        }
      }
      // No picture, no animal: a blank shape in the sea would be worse than an empty sea.
      if (!map && renderer) throw new Error('its colour map could not be read');
      const root = (J.nodes || []).find((n) => n.name === `sealife-${kind}`) || {};
      const out = { lods, map, extras: root.extras || {} };
      done.set(kind, out);
      return out;
    } catch (e) {
      console.warn(`The ${kind}'s model could not be loaded; none will be seen this session.`, e);
      done.set(kind, null);
      return null;
    } finally {
      pending.delete(kind);
    }
  })();
  pending.set(kind, job);
  return job;
}

export function forgetSealife() {
  for (const v of done.values()) {
    if (!v) continue;
    for (const g of v.lods) g.dispose();
    if (v.map) v.map.dispose();
  }
  done.clear();
}
