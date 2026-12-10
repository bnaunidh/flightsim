/**
 * REAL MODELS' UNDERCARRIAGE: the game's own moving gear under a downloaded skin.
 *
 * The game draws its own legs, wheels and doors under a real model (they move; aircraft/
 * real-models.js). Two things made them read as detached (the owner, 2026-11: "the nose gear looks
 * detached", "gear doors hang as flat slabs at wrong angles, floating free of the gear"):
 *
 *   1. LEFTOVERS. Several downloads still carried pieces of their OWN static gear -- the cutter
 *      (tools/real-models/process.py) took what lay round the game's gear points, and theirs is
 *      elsewhere: the A380's twenty wheels and their legs, the 747's body-gear struts and beams and
 *      its open nose doors, the 737's nose doors hanging ahead of the game's leg, the C-5's wheels,
 *      the Beluga's nose strut. Drawn in the skin's paint beside the game's gear, gear up or down.
 *      tidyReal() drops them once per file: every loose piece (a connected part of a mesh) that
 *      lies wholly inside one of that type's LEFTOVER boxes.
 *   2. REACH. The game's legs are hung from the procedural airframe's numbers; a real wing or
 *      belly can be higher, and the leg then stopped in mid air under it. seatGear() looks up from
 *      each leg's trunnion and, where the real skin is above it, draws the trunnion housing up
 *      into the skin (shown while the leg is, gone with the skin).
 *
 * Loaded with a real model's file (real-fit.js), never at start.
 */
import * as THREE from '../vendor/three.module.js';
import { gearPods } from './models/airliner-parts.js';

/**
 * Per type: boxes [|x| from, to, y from, to, z from, to] in the model's metres. A loose piece of
 * the skin or the wing wholly inside one is the download's own gear (tests/features/models-360.mjs
 * holds each file to these: nothing of the skin hangs in them afterwards, and nothing else goes).
 */
export const LEFTOVER = {
  b737: [[0.3, 0.5, -2.3, -1.6, -16.9, -14.9]],
  a320: [[0, 0.15, -2.15, -2.0, -11.5, -11.3], [1.9, 3.0, -2.2, -1.15, 1.85, 2.2]],
  a321: [[0, 0.15, -2.15, -2.0, -15.5, -15.25], [2.0, 3.1, -2.2, -1.15, 2.15, 2.45]],
  a380: [[0, 0.85, -4.4, -2.95, -29.9, -27.5], [0.7, 6.7, -6.1, -2.0, -6.2, 3.5]],
  b747: [[0, 0.6, -3.9, -2.5, -24.6, -23.6], [0.65, 2.45, -5.1, -3.0, 3.4, 6.1], [3.4, 5.4, -3.9, -1.5, 1.1, 2.3]],
  c5: [[0, 0.25, -4.5, -2.4, -19.8, -19.0], [2.6, 5.3, -4.2, -2.1, 0, 7.0]],
  belugaxl: [[0, 0.55, -4.1, -2.25, -18.2, -17.1], [5.4, 7.5, -4.2, -3.55, 3.3, 6.45], [4.0, 7.6, -4.4, -0.4, 3.0, 5.1]],
};

/**
 * Main and body legs that stand outside the real hull, and how far inboard (m) they are drawn under
 * it: the C-5's real gear pods are narrower than the game's fuselage, and its legs stood in the open
 * beside them. (The flight model's contact points stay where they are.)
 */
export const INBOARD = { c5: 2 };

/**
 * Gear pods the download lacks, drawn in its own paint: [x, y, half-width, half-depth, z from, to]
 * (the blister's middle, each side). The C-5's four bogies live in long pods on the hull's lower
 * corners, the tyres showing below them; this file's hull is smooth there, and the game's wheels hung
 * a metre under it on bare struts (the owner, on foot under it: "weird wheels").
 */
export const PODS = { c5: [3.75, -2.8, 1.3, 0.85, -7.5, 10.5] };

const ENGINE = /^(cowl|lip|duct|core|prop|glass|window)$/;

/** Drop the download's own gear from a parsed file (once: it edits the template's geometry). Returns the triangles dropped. */
export function tidyReal(id, root) {
  const boxes = LEFTOVER[id];
  if (!boxes || !root) return 0;
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let dropped = 0;
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const role = o.parent && o.parent !== root ? o.parent.name : o.name;
    if (ENGINE.test(role)) return;
    const g = o.geometry;
    const pos = g.attributes.position;
    const idx = g.index ? g.index.array : null;
    const n = idx ? idx.length : pos.count;
    const at = (t) => (idx ? idx[t] : t);
    // Weld by place (half a centimetre), then join the corners of every triangle.
    const seen = new Map();
    const par = new Int32Array(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const k = `${Math.round(pos.getX(i) * 200)},${Math.round(pos.getY(i) * 200)},${Math.round(pos.getZ(i) * 200)}`;
      const r = seen.get(k);
      if (r === undefined) seen.set(k, (par[i] = i));
      else par[i] = r;
    }
    const find = (a) => {
      while (par[a] !== a) a = par[a] = par[par[a]];
      return a;
    };
    for (let t = 0; t + 2 < n; t += 3) {
      const a = find(at(t));
      par[find(at(t + 1))] = a;
      par[find(at(t + 2))] = a;
    }
    // Each piece's box, in the model's frame.
    const pieces = new Map();
    for (let t = 0; t < n; t++) {
      const r = find(at(t));
      let b = pieces.get(r);
      if (!b) pieces.set(r, (b = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity]));
      v.fromBufferAttribute(pos, at(t)).applyMatrix4(o.matrixWorld);
      if (v.x < b[0]) b[0] = v.x;
      if (v.x > b[1]) b[1] = v.x;
      if (v.y < b[2]) b[2] = v.y;
      if (v.y > b[3]) b[3] = v.y;
      if (v.z < b[4]) b[4] = v.z;
      if (v.z > b[5]) b[5] = v.z;
    }
    const gone = new Set();
    for (const [r, b] of pieces) {
      const far = Math.max(Math.abs(b[0]), Math.abs(b[1]));
      const near = b[0] <= 0 && b[1] >= 0 ? 0 : Math.min(Math.abs(b[0]), Math.abs(b[1]));
      if (boxes.some((k) => near >= k[0] && far <= k[1] && b[2] >= k[2] && b[3] <= k[3] && b[4] >= k[4] && b[5] <= k[5])) gone.add(r);
    }
    if (!gone.size) return;
    const keep = [];
    for (let t = 0; t + 2 < n; t += 3) {
      if (gone.has(find(at(t)))) dropped++;
      else keep.push(at(t), at(t + 1), at(t + 2));
    }
    g.setIndex(keep);
  });
  return dropped;
}

/* ------------------------------------------------------------- seating -- */

const CELL = 0.1;
const BIG = 4; // m2: a hole bigger than this is a cut-out, not a well

/**
 * The real model's underside round its gear, once per file: a grid over (x, z) of the lowest
 * downward-facing skin at each cell centre, and the HOLES in it -- cells with no underside that
 * the cells round them close in (a wheel well the download left open: from below, the sky showed
 * through the wing). Engines are not underside.
 */
function underOf(tpl, gear, bothSides) {
  if (tpl.under) return tpl.under;
  // A skin with parts wound inside out (drawn both-sided: the Q400's belly): low on the airframe, either winding is underside.
  const lowLine = bothSides ? Math.min((gear.noseAttach || gear.nose)[1], (gear.mainAttach || gear.main)[1]) + 0.8 : -Infinity;
  const mx = Math.abs(gear.main[0]) + 3;
  const z0 = gear.nose[2] - 9; // (5 m: the Beluga's cut-away chin reached the grid's edge and was never closed)
  const z1 = gear.main[2] + 9;
  const nx = Math.ceil((2 * mx) / CELL);
  const nz = Math.ceil((z1 - z0) / CELL);
  const low = new Float32Array(nx * nz).fill(Infinity);
  // ...and the lowest skin of either winding (both-sided skins): an inside-out chin a hand above the rim is not an open well.
  const lowAny = bothSides ? new Float32Array(nx * nz).fill(Infinity) : null;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  tpl.root.updateMatrixWorld(true);
  tpl.root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const role = o.parent && o.parent !== tpl.root ? o.parent.name : o.name;
    if (ENGINE.test(role)) return;
    const pos = o.geometry.attributes.position;
    const idx = o.geometry.index ? o.geometry.index.array : null;
    const n = idx ? idx.length : pos.count;
    for (let t = 0; t + 2 < n; t += 3) {
      a.fromBufferAttribute(pos, idx ? idx[t] : t).applyMatrix4(o.matrixWorld);
      b.fromBufferAttribute(pos, idx ? idx[t + 1] : t + 1).applyMatrix4(o.matrixWorld);
      c.fromBufferAttribute(pos, idx ? idx[t + 2] : t + 2).applyMatrix4(o.matrixWorld);
      // Facing down: (b - a) x (c - a) has a negative y.
      let ny = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z);
      if (ny > 0 && Math.max(a.y, b.y, c.y) < lowLine) ny = -ny;
      if (!(ny < 0) && !lowAny) continue;
      const any = !(ny < 0);
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      const i0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) + mx) / CELL));
      const i1 = Math.min(nx - 1, Math.floor((Math.max(a.x, b.x, c.x) + mx) / CELL));
      const k0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) - z0) / CELL));
      const k1 = Math.min(nz - 1, Math.floor((Math.max(a.z, b.z, c.z) - z0) / CELL));
      for (let k = k0; k <= k1; k++) {
        for (let i = i0; i <= i1; i++) {
          const x = -mx + (i + 0.5) * CELL;
          const z = z0 + (k + 0.5) * CELL;
          // Barycentric in (x, z).
          const w0 = ((b.x - x) * (c.z - z) - (c.x - x) * (b.z - z)) / area;
          const w1 = ((c.x - x) * (a.z - z) - (a.x - x) * (c.z - z)) / area;
          const w2 = 1 - w0 - w1;
          if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue;
          const y = w0 * a.y + w1 * b.y + w2 * c.y;
          if (lowAny && y < lowAny[k * nx + i]) lowAny[k * nx + i] = y;
          if (!any && y < low[k * nx + i]) low[k * nx + i] = y;
        }
      }
    }
  });
  /*
   * A cut-out shows the inside of the skin: no underside at all, or one far up (the floor above the Beluga's
   * cut-away chin). A cell is in one when the underside drops away 40 cm either side of it, across or along.
   */
  const R = Math.round(3 / CELL);
  const dips = (q, i, k, di, dk) => {
    const y = low[q] - 0.4;
    let n = 0;
    for (const s of [-1, 1]) {
      for (let r = 1; r <= R; r++) {
        const [ii, kk] = [i + s * di * r, k + s * dk * r];
        if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) break;
        if (low[kk * nx + ii] < y) {
          n++;
          break;
        }
      }
    }
    return n === 2;
  };
  const cave = new Uint8Array(nx * nz);
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const q = k * nx + i;
    if (low[q] !== Infinity && (dips(q, i, k, 1, 0) || dips(q, i, k, 0, 1))) cave[q] = 1;
  }
  // Empty cells the outside cannot reach are holes.
  const findHoles = (L) => {
  const open = new Uint8Array(nx * nz);
  const stack = [];
  const seed = (i, k) => {
    const q = k * nx + i;
    if (!open[q] && L[q] === Infinity) {
      open[q] = 1;
      stack.push(q);
    }
  };
  for (let i = 0; i < nx; i++) {
    seed(i, 0);
    seed(i, nz - 1);
  }
  for (let k = 0; k < nz; k++) {
    seed(0, k);
    seed(nx - 1, k);
  }
  while (stack.length) {
    const q = stack.pop();
    const i = q % nx;
    const k = (q / nx) | 0;
    if (i > 0) seed(i - 1, k);
    if (i < nx - 1) seed(i + 1, k);
    if (k > 0) seed(i, k - 1);
    if (k < nz - 1) seed(i, k + 1);
  }
  const holes = [];
  const done = new Uint8Array(nx * nz);
  for (let q0 = 0; q0 < nx * nz; q0++) {
    if (done[q0] || open[q0] || L[q0] !== Infinity) continue;
    const cells = [];
    const rims = [];
    done[q0] = 1;
    stack.push(q0);
    while (stack.length) {
      const q = stack.pop();
      cells.push(q);
      const i = q % nx;
      const k = (q / nx) | 0;
      for (const [di, dk] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const p = (k + dk) * nx + i + di;
        if (i + di < 0 || i + di >= nx || k + dk < 0 || k + dk >= nz) continue;
        if (L[p] !== Infinity) rims.push(L[p]);
        else if (!done[p] && !open[p]) {
          done[p] = 1;
          stack.push(p);
        }
      }
    }
    // A crack between two parts is not a well, nor is a gap high on the airframe (a high wing's root).
    // The rim's height: its highest cell, but for a stray inside-out face far above the rest.
    rims.sort((u, v) => u - v);
    const mid = rims[rims.length >> 1];
    const rim = rims.length ? rims.filter((u) => u < mid + 1).pop() : Infinity;
    const top = Math.max((gear.noseAttach || gear.nose)[1], (gear.mainAttach || gear.main)[1]) + 1;
    // (The Q400's radome: its upturned chin was a "well", and the flat roof stuck out ahead of the nose as black blades.)
    const deep = lowAny ? cells.filter((q) => lowAny[q] > rim + 0.25) : cells;
    if (deep.length * CELL * CELL >= 0.12 && rim < top) holes.push({ cells: deep, y: rim + 0.1, big: deep.length * CELL * CELL > BIG });
  }
  return holes;
  };
  const holes = findHoles(low);
  // ...and a cut-out: the same with the caves counted as empty, kept only if big and mostly cave (its own wells inside it go).
  if (cave.some((c) => c)) {
    const L = low.map((y, q) => (cave[q] ? Infinity : y));
    for (const h of findHoles(L)) {
      if (!h.big || h.cells.filter((q) => cave[q]).length < h.cells.length / 2) continue;
      const mine = new Set(h.cells);
      for (let j = holes.length - 1; j >= 0; j--) if (holes[j].cells.some((q) => mine.has(q))) holes.splice(j, 1);
      holes.push(h);
    }
  }
  const roofOf = new Map();
  for (const h of holes) for (const q of h.cells) roofOf.set(q, h.y);
  // A leg's own well in a big cut-out: its wheel's width either side, a leg's length fore and aft.
  const legsAt = [gear.nose, gear.main, [-gear.main[0], gear.main[1], gear.main[2]]].map((g) => [g[0], g[2], (gear.noseRadius || 0.4) * 1.6 + 0.2]);
  const wellNear = (q) => {
    const x = -mx + ((q % nx) + 0.5) * CELL;
    const z = z0 + (((q / nx) | 0) + 0.5) * CELL;
    return legsAt.some(([lx, lz, w]) => Math.abs(x - lx) < w && Math.abs(z - lz) < 1.3);
  };
  /** The roof over (x, z) if it is in an open well. */
  const roofAt = (x, z) => roofOf.get(Math.floor((z - z0) / CELL) * nx + Math.floor((x + mx) / CELL));
  const at = (x, z) => {
    const i = Math.floor((x + mx) / CELL);
    const k = Math.floor((z - z0) / CELL);
    return i < 0 || k < 0 || i >= nx || k >= nz ? Infinity : low[k * nx + i];
  };
  /**
   * A cut-out far bigger than a wheel well (the Beluga's chin, 9 m2: the cutter took its nose bay
   * and the skin round it, and in flight the chin was a jagged mouth with the sky through it) is
   * closed with the skin itself: a patch in its paint where the belly would be, read from the skin
   * round it, ahead, behind and to each side (seatGear paints it). Only round a leg standing in it
   * is it a well.
   */
  const fill = (h) => {
    const set = new Set(h.cells);
    const out = new Map();
    for (const q of h.cells) {
      const i = q % nx;
      const k = (q / nx) | 0;
      let [sum, wt] = [0, 0];
      for (const [di, dk] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        for (let r = 1; r < 80; r++) {
          const [ii, kk] = [i + di * r, k + dk * r];
          if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) break;
          const p = kk * nx + ii;
          if (set.has(p)) continue;
          if (low[p] !== Infinity) {
            sum += low[p] / r;
            wt += 1 / r;
          }
          break;
        }
      }
      out.set(q, wt ? sum / wt + 0.03 : h.y);
    }
    return out;
  };
  for (const h of holes) if (h.big) h.fill = fill(h);
  /** One dark sheet over every hole, a little inside the skin: the roof of the well. */
  let roof = null;
  if (holes.length) {
    const p = [];
    for (const h of holes) {
      for (const q of h.cells) {
        if (h.big && !wellNear(q)) continue;
        const x = -mx + (q % nx) * CELL;
        const z = z0 + ((q / nx) | 0) * CELL;
        const e = CELL * 1.5; // over the rim's own cells too
        p.push(x - e, h.y, z - e, x + CELL + e, h.y, z - e, x + CELL + e, h.y, z + CELL + e, x - e, h.y, z - e, x + CELL + e, h.y, z + CELL + e, x - e, h.y, z + CELL + e);
      }
    }
    roof = new THREE.BufferGeometry();
    roof.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    roof.computeVertexNormals();
  }
  return (tpl.under = { at, roofAt, holes, roof, cellAt: (q) => [-mx + (q % nx) * CELL, z0 + ((q / nx) | 0) * CELL] });
}

let wellMat = null;

/**
 * Called by real-models.js dress(), once per dressed aeroplane. Adds to the SKIN (so it comes and
 * goes with it): the wells' dark roofs, and each leg's trunnion housing where the real skin is
 * above the game's trunnion. Returns what it added, for the tests.
 */
export function seatGear(model, tpl, skin, bothSides, paint = {}) {
  const ud = model.userData;
  const gear = ud.config && ud.config.gear;
  const legs = ud.parts && ud.parts.gear;
  if (!gear || !gear.nose || !gear.main || !Array.isArray(legs)) return null;
  const under = underOf(tpl, gear, bothSides);
  const out = { wells: under.holes.length, mounts: [], moves: [] };
  if (under.roof) {
    wellMat = wellMat || new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    wellMat.name = 'Real_wheel_well';
    const m = new THREE.Mesh(under.roof, wellMat);
    m.name = 'wheel wells';
    m.castShadow = false;
    skin.add(m);
  }
  // A big cut-out's patch, in the skin's own paint (once per type: the coordinates are the type's, not the scheme's).
  if (paint.mat && paint.uvAt && under.holes.some((h) => h.big)) {
    if (!under.patch) {
      const [p, uv] = [[], []];
      for (const h of under.holes) {
        if (!h.big) continue;
        for (const q of h.cells) {
          const [x, z] = under.cellAt(q);
          const y = h.fill.get(q);
          const e = CELL * 0.75; // a little over its neighbours (theirs are at their own heights)
          const quad = [[x - e, z - e], [x + CELL + e, z - e], [x + CELL + e, z + CELL + e], [x - e, z - e], [x + CELL + e, z + CELL + e], [x - e, z + CELL + e]];
          for (const [qx, qz] of quad) {
            p.push(qx, y, qz);
            const t = paint.uvAt(qz, y, qx < 0);
            uv.push(t[0], t[1]);
          }
        }
      }
      under.patch = new THREE.BufferGeometry();
      under.patch.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      under.patch.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      under.patch.computeVertexNormals();
    }
    const m = new THREE.Mesh(under.patch, paint.mat);
    m.name = 'belly patch';
    m.castShadow = false;
    skin.add(m);
    out.patch = m;
  }
  // The gear pods a download lacks (once per type, as the patch is).
  const podAt = PODS[ud.aircraftId || (ud.config && ud.config.id)];
  if (podAt && paint.mat && paint.uvAt) {
    under.pods = under.pods || gearPods(podAt, paint.uvAt);
    const m = new THREE.Mesh(under.pods, paint.mat);
    m.name = 'gear pods';
    m.castShadow = true;
    m.receiveShadow = true;
    skin.add(m);
    out.pods = m;
  }
  // Every leg: the core's three, and the body legs an airliner adds (fleet/extra/airliners.js bodyLeg).
  const nodes = legs.map((w) => ({ node: w.node, r: w.radius }));
  for (const k of ['leftBodyGear', 'rightBodyGear']) if (ud.parts[k]) nodes.push({ node: ud.parts[k], r: gear.mainRadius });
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const p = new THREE.Vector3();
  const inboard = INBOARD[ud.aircraftId || (ud.config && ud.config.id)] || 0;
  const back = [];
  for (const { node, r } of nodes) {
    if (inboard && Math.abs(node.position.x) > inboard + 1) {
      const from = node.position.clone();
      node.position.x -= Math.sign(node.position.x) * inboard;
      out.moves.push([node, from, node.position.clone()]);
      back.push([node, from]);
    }
    let metal = ud.materials && ud.materials.metal;
    node.traverse((o) => {
      if (o.isMesh && o.material && /gear_metal/.test(o.material.name || '')) metal = o.material;
    });
    // The trunnion, in the model's frame, as the leg stands when it is down.
    const rz = node.rotation.z;
    const rx = node.rotation.x;
    node.rotation.z = 0;
    node.rotation.x = 0;
    node.updateMatrixWorld(true);
    p.setFromMatrixPosition(node.matrixWorld).applyMatrix4(inv);
    node.rotation.z = rz;
    node.rotation.x = rx;
    node.updateMatrixWorld(true);
    // The skin over it: an open well's roof, or the lowest underside within a hand's width (a leg wider than one cell).
    let y = under.roofAt(p.x, p.z);
    if (y === undefined) {
      y = Infinity;
      for (const [dx, dz] of [[0, 0], [0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]]) y = Math.min(y, under.at(p.x + dx, p.z + dz));
    }
    // The nose doors hang from the real belly, not the procedural one (the A380's is 0.8 m higher).
    const doors = node.children.find((q) => q.name === 'Nose gear doors');
    if (doors) {
      let top = -Infinity;
      for (const dz of [0, 0.3, 0.6, 0.9]) {
        for (const dx of [-0.3, 0.3]) {
          const b = under.at(p.x + dx, p.z + dz);
          if (b !== Infinity && b > top) top = b;
        }
      }
      if (top === -Infinity && y !== Infinity) top = y;
      // (an open nose, the Beluga's: no belly there to hang from)
      if (Math.abs(top - p.y - doors.position.y) < 1.2) out.moves.push([doors, doors.position.clone(), doors.position.clone().setY(top - p.y)]);
    }
    const gap = y - p.y;
    if (!(gap > 0.03) || gap > 3) continue;
    const R = Math.max(0.05, r * 0.3);
    const geo = new THREE.CylinderGeometry(R * 1.15, R, gap + 0.12, 10, 1, true);
    geo.translate(p.x, p.y + (gap + 0.12) / 2, p.z);
    const m = new THREE.Mesh(geo, metal || wellMat);
    m.name = 'Trunnion housing';
    m.castShadow = true;
    skin.add(m);
    out.mounts.push({ mesh: m, leg: node, gap });
  }
  for (const [node, from] of back) node.position.copy(from); // setSkin puts them over
  // The bay doors (fleet/aircraft-realism.js: shut and hidden but while the legs travel) were seated on
  // the procedural skin; under this one they lie on the real belly or wing.
  for (const d of (ud.realism && ud.realism.bayDoors) || []) {
    const g = d.node;
    const mesh = g.children.find((q) => q.isMesh);
    if (!mesh) continue;
    g.updateMatrixWorld(true);
    mesh.geometry.computeBoundingBox();
    const bb = mesh.geometry.boundingBox;
    const free = Math.abs(bb.min.x) > Math.abs(bb.max.x) ? bb.min.x : bb.max.x;
    let low = Infinity;
    for (const f of [0, 0.5, 0.95]) {
      for (const z of [bb.min.z * 0.8, 0, bb.max.z * 0.8]) {
        p.set(free * f, 0, z).applyMatrix4(g.matrixWorld).applyMatrix4(inv);
        low = Math.min(low, under.at(p.x, p.z));
      }
    }
    if (low === Infinity) continue;
    p.setFromMatrixPosition(g.matrixWorld).applyMatrix4(inv);
    out.moves.push([g, g.position.clone(), g.position.clone().setY(g.position.y + low - 0.025 - p.y)]);
  }
  if (out.mounts.length) {
    // Shown while its leg is (the leg hides itself once it is up).
    const inner = ud.update;
    ud.update = function (...args) {
      const r = inner.apply(this, args);
      for (const q of out.mounts) q.mesh.visible = q.leg.visible;
      return r;
    };
  }
  return out;
}
