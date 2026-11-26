/**
 * WINDOW LIGHT, baked: the room is lit from its windows.
 *
 * Every surface inside used to take the same sky: a wall beside the window, the
 * footwell under the panel and the back of the cabin were one flat tone, which
 * is what made a cockpit read as a box of grey card. Daylight comes in through
 * the glass and falls off: bright on the sill and the pillar beside a pane,
 * dim on the wall behind the seat, dark under the panel where no pane is seen.
 *
 * Worked out once, when the player first sits down, and written into each
 * mesh's vertex colours: for every vertex, what it sees of the panes (sample
 * points on the room's own glass; a dome over the seat under a canopy), by
 * distance and by how squarely it faces them, and a footwell term under the
 * glareshield. No light object, no texture, no cost a frame: the same draws,
 * with a colour attribute. At night night.js turns the materials' own colour
 * down, which multiplies with this.
 */
import * as THREE from '../../vendor/three.module.js';

export const BAKE = Object.freeze({
  /** A surface that sees no pane keeps this much of its colour; one beside the glass, `hi`. */
  lo: 0.66,
  hi: 1.32,
  /**
   * An airliner's liner was authored in its light greys (flightdeck.js C.wall) and then drawn
   * through the dark panel map with no gain (the trim beside it has x2.4): a pale-grey flight
   * deck came out charcoal. The bake gives the liner the gain it never had.
   * The fittings are small things in the room's shade, read against that liner: half as much again.
   */
  gain: { 'flight deck skin': 3.4, 'cockpit fittings': 1.5, 'cockpit fittings (moving)': 1.5 },
  /** Metres: how quickly a pane's light falls off. */
  reach: 0.85,
  /** The footwell: under the panel and ahead of the knees, down to this much. */
  well: 0.62,
  /** Triangles: a mesh this coarse or coarser is lit evenly; from `fine` up, vertex by vertex. */
  coarse: 120,
  fine: 420,
});

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _nm = new THREE.Matrix3();

/** Sample points on the room's glass, in the cockpit's frame; a dome over the seat if it has none. */
export function paneSamples(cp, E, perMesh = 14) {
  const out = [];
  cp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
  cp.traverse((o) => {
    if (!o.isMesh || !/window glass|canopy glass|windscreen glass/i.test(o.name) || !o.geometry || !o.geometry.attributes.position) return;
    const p = o.geometry.attributes.position;
    _m.multiplyMatrices(inv, o.matrixWorld);
    // A whole glazing in one mesh (a light aeroplane's) gets more points than one pane of six.
    const want = p.count > 600 ? perMesh * 5 : perMesh;
    const step = Math.max(1, Math.floor(p.count / want));
    for (let i = 0; i < p.count; i += step) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(_m));
  });
  if (out.length >= 6) return { points: out, source: 'glass' };
  // A bubble canopy: the sky from the sill up, all round.
  const pts = [];
  for (const el of [0.12, 0.5, 0.95, 1.35]) {
    const n = el > 1.2 ? 4 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + el;
      pts.push(new THREE.Vector3(E.x + Math.cos(a) * Math.cos(el) * 0.55, E.y - 0.12 + Math.sin(el) * 0.55, E.z + Math.sin(a) * Math.cos(el) * 0.75));
    }
  }
  return { points: pts, source: 'dome' };
}

/** Which meshes take the bake, by material: every user of a material must be able to carry a colour. */
export function bakeTargets(cp) {
  const byMat = new Map();
  const bad = new Set();
  cp.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (!m || Array.isArray(m)) return;
    // The originals of batched movers are drawn by no camera (kit.js BATCHED_LAYER).
    if (!(o.layers.mask & 1)) return;
    const ok =
      m.isMeshStandardMaterial &&
      !m.transparent &&
      !o.isInstancedMesh &&
      !o.userData.display &&
      m.name !== 'pilot' &&
      m.userData.night !== false &&
      !(m.emissiveMap && !m.userData.printed) &&
      o.geometry &&
      o.geometry.attributes.position &&
      o.geometry.attributes.normal;
    if (!ok) {
      bad.add(m);
      return;
    }
    if (!byMat.has(m)) byMat.set(m, []);
    byMat.get(m).push(o);
  });
  for (const m of bad) byMat.delete(m);
  return byMat;
}

/**
 * Bake the window light into the room. Returns { meshes, verts, source, range, restore() }.
 * Safe to call again on the same cockpit (it starts from the colours it first found).
 */
export function bakeWindowLight(cp, E) {
  const { points, source } = paneSamples(cp, E);
  const targets = bakeTargets(cp);
  cp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
  const r2 = BAKE.reach * BAKE.reach;
  const jobs = [];
  const seenGeo = new Set();
  let verts = 0;
  for (const [mat, meshes] of targets) {
    for (const o of meshes) {
      // A geometry two meshes share (four pedals) is baked where each one stands.
      if (seenGeo.has(o.geometry) || o.userData.shared) {
        o.geometry = o.geometry.clone();
        o.userData.shared = false;
      }
      seenGeo.add(o.geometry);
      const g = o.geometry;
      const P = g.attributes.position;
      const N = g.attributes.normal;
      _m.multiplyMatrices(inv, o.matrixWorld);
      _nm.getNormalMatrix(_m);
      const wellOf = o.userData.bakeWell != null ? o.userData.bakeWell : 1;
      const raw = new Float32Array(P.count);
      const well = new Float32Array(P.count);
      for (let i = 0; i < P.count; i++) {
        _v.fromBufferAttribute(P, i).applyMatrix4(_m);
        _n.fromBufferAttribute(N, i).applyMatrix3(_nm).normalize();
        let sum = 0;
        for (const s of points) {
          const dx = s.x - _v.x;
          const dy = s.y - _v.y;
          const dz = s.z - _v.z;
          const d2 = dx * dx + dy * dy + dz * dz;
          const inv1 = 1 / Math.sqrt(d2 + 1e-6);
          // Walls are drawn from both sides (their winding is not to be trusted), so facing is |n.d|.
          const cos = Math.abs(_n.x * dx + _n.y * dy + _n.z * dz) * inv1;
          sum += (0.5 + 0.5 * cos) / (1 + d2 / r2);
        }
        raw[i] = sum / points.length;
        // Under the glareshield and ahead of the seat: the panel's own shadow.
        const down = THREE.MathUtils.smoothstep(E.y - 0.3 - _v.y, 0, 0.45);
        const fwd = THREE.MathUtils.smoothstep(E.z - 0.1 - _v.z, 0, 0.5);
        // (A mesh may say how much of the footwell's shade it takes: a side wall is lit by its own window.)
        well[i] = 1 - (1 - BAKE.well) * down * fwd * wellOf;
      }
      jobs.push({ o, g, raw, well, mat });
      verts += P.count;
    }
  }
  // The room's own range: the dimmest tenth and the brightest tenth of what its surfaces see.
  const all = [];
  for (const j of jobs) for (let i = 0; i < j.raw.length; i += 3) all.push(j.raw[i]);
  all.sort((a, b) => a - b);
  const p10 = all.length ? all[Math.floor(all.length * 0.08)] : 0;
  const p90 = all.length ? all[Math.floor(all.length * 0.94)] : 1;
  const span = Math.max(1e-5, p90 - p10);
  const undo = [];
  for (const { o, g, raw, well, mat } of jobs) {
    const gain = BAKE.gain[o.name] || 1;
    /*
     * A surface of a few big triangles (a coaming's top, a console's side)
     * cannot carry a falloff: one bright corner is a bright wedge across it.
     * Such a mesh takes the light its vertices see on average, all over;
     * from `coarse` triangles down wholly, up to `fine` not at all.
     */
    const tris = (g.index ? g.index.count : raw.length) / 3;
    const flat = THREE.MathUtils.clamp((BAKE.fine - tris) / (BAKE.fine - BAKE.coarse), 0, 1);
    let mean = 0;
    for (let i = 0; i < raw.length; i++) mean += raw[i];
    mean /= Math.max(1, raw.length);
    let wellMean = 0;
    for (let i = 0; i < well.length; i++) wellMean += well[i];
    wellMean /= Math.max(1, well.length);
    const had = g.attributes.color;
    const base = g.userData.deepBase || (had ? had.array.slice() : null);
    g.userData.deepBase = base;
    const size = had ? had.itemSize : 3;
    const col = new Float32Array(raw.length * size);
    for (let i = 0; i < raw.length; i++) {
      const t = THREE.MathUtils.clamp((raw[i] + (mean - raw[i]) * flat - p10) / span, 0, 1);
      // Eased up from the dark end: most of a room is in the light that bounces round it.
      const k = (BAKE.lo + (BAKE.hi - BAKE.lo) * Math.pow(t, 0.7)) * (well[i] + (wellMean - well[i]) * flat) * gain;
      for (let c = 0; c < size; c++) col[i * size + c] = c === 3 ? (base ? base[i * size + c] : 1) : (base ? base[i * size + c] : 1) * k;
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, size));
    undo.push({ g, base, size, o });
    if (!mat.vertexColors) {
      mat.vertexColors = true;
      mat.needsUpdate = true;
      mat.userData.deepColours = true;
    }
  }
  return {
    meshes: jobs.length,
    materials: targets.size,
    verts,
    source,
    range: [p10, p90],
    restore() {
      for (const { g, base, size } of undo) {
        if (base) g.setAttribute('color', new THREE.Float32BufferAttribute(base.slice(), size));
        else g.deleteAttribute('color');
        delete g.userData.deepBase;
      }
      for (const m of targets.keys()) {
        if (m.userData.deepColours) {
          m.vertexColors = false;
          m.needsUpdate = true;
          delete m.userData.deepColours;
        }
      }
    },
  };
}
