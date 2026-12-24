/**
 * (The overview of aircraft/real-models.js, kept here so it is not in the first load.)
 *
 * REAL MODELS: downloaded airframes (CC BY 4.0, credited in the Credits and
 * assets/models/LICENSES.md) worn over the game's own aeroplanes.
 *
 * The game's procedural model of each type is still built, in full, every
 * time: it is what flies (gear points, strike points, the camera frame, the
 * cockpit cut-outs, the breakup pieces, the doors, the lamps all read it).
 * What this file does is put a better-looking SKIN over it once the file for
 * that type has arrived, and hide the procedural outside surfaces under it —
 * moved to an unused render layer, not made invisible, so nothing the
 * procedural model does to its own parts is disturbed. Its landing gear, its
 * doors and its lamps stay in view: they move, and the downloaded models'
 * own gear (static, at its own lengths) was left out of the files.
 *
 * The skin steps aside, and the procedural model is drawn whole again:
 *   - from inside (the cockpit view, a seat in the cabin): the flight deck,
 *     its window frames and its cut-outs are the procedural model's;
 *   - the moment the airframe takes any damage, and for the rest of that
 *     flight: the breakup pieces are the procedural model's sections, so the
 *     wreck is drawn in them from the first frame of the crash;
 *   - if the file cannot be had (offline before it was ever seen, a server
 *     error, a phone short of memory, ?realmodels=off): then it simply never
 *     arrives, and nobody can tell anything was meant to.
 *
 * PAINT. No source colour map ships (real liveries included); detail maps
 * (tools/real-models/detail.py) go under the paint via real-packed.js, not on Low. The fuselage wears the SAME
 * livery canvas as the procedural model, mapped by the same (z, y) -> (u, v),
 * with the windows, panes, number and name drawn into a copy: the left side's
 * half and the right side's, so words read the right way round from both. The
 * coordinates are fleet/extra/real-paint.js's.
 *
 * LOADING is lazy: a type's file is fetched the first time that type is
 * picked, spawned for the player or shown in the hangar (createAircraftModel
 * with { realModel: true }). Anything else built of a type whose file is
 * already in memory wears it too — except on Low, where only the player's
 * own aeroplane and the hangar's do. Never in the service worker's install
 * list; sw.js keeps a copy of each once fetched (runtime cache), so a type
 * seen once flies in its real skin offline.
 *
 * EVERY 747 (REAL_MODELS.b747 `all`; the owner: "make sure different 747 models don't collide, just
 * use the GOOD one" -- the real 747-8i, not the procedural 747-400 under it): every 747 built wears
 * the file -- the traffic's, an NPC's (Air Force One), the parked ones, on every tier -- fetched a
 * moment after the first one is built (loadSoon), unless real models are off or the device is short
 * of memory, when every 747 is the procedural one. One built before the file came dresses when it
 * arrives (or, not yet in a scene, when it is first driven); a BAKE of one (world/airport-kit.js
 * bakeModel: the apron, a secret hangar, the aeroplane left on foot) is the skin's parts, and the
 * apron and the hangar bake theirs again when the file comes (whenRealModel).
 *
 * THE GEAR under a skin: ./real-gear.js.
 *
 * REAL_MODELS, the notes on its entries (in the table's order):
 *   slats: false -- the procedural slats, out for take-off, hung as a plank ahead of and below this
 *   download's wing (its leading edge is not where the game's wing puts them): under it they stay hidden.
 *   cowlBothSides -- the download's intake walls are wound inside out: drawn one-sided, the nacelle
 *   was see-through from ahead and the fan's blades seemed to stick out of it.
 *   ownDeckGlass -- its windscreen is its own glass (tools/real-models: the 'eyes' panes kept as
 *   glass): the procedural flight deck's panes, painted on as well, sat as a dark brow above it.
 *   The A320: the same download, its cabin shortened ahead of and behind the wing (tools/real-models/models.py a320).
 *   all -- EVERY 747 wears it, on every tier (real-fit.js).
 *   skinBothSides -- parts of its skin face in; its cabin windows are holes, lined (fleet/extra/jets.js `holes`).
 *   skinBothSides -- stretches (the tail cone above all) face in: one-sided, an open shell from behind.
 *   Fighters (batch 3): no images; one scale from the real span ('uniform'). `keep` -- procedural
 *   flames stay; `shiftNodes` -- their engine groups move to the real tail. The F-22's mirrored half is inside out.
 *   The C-5 Galaxy: painted with the game's livery like the airliners (process.py fits it to the
 *   fleet model's own fuselage, as theirs). deckAt -- its nose is shorter and lower than the game's:
 *   the flight deck's panes go that far aft, onto the slope of the nose (they lay above it, a slit).
 *   Helicopters (tools/real-models/helis.py): over models/helis.js, whose rotors spin on the file's
 *   extras.hubs; painted in the file (no insignia survives). Marine One wears the AW101.
 *   The Skylark 172 (tools/real-models/lightplanes.py): over models/skylark.js, the civil builder's.
 *   No paint in the file: it wears the built-in Skylark's own materials (real-light.js), and the
 *   game's propeller, undercarriage and lamps stay.
 *   Not Concorde: its download is plainer than the game's own (tools/real-models/README.md).
 */

/**
 * REAL MODELS' FLAPS, SLATS AND SPOILERS: which of the procedural model's lie
 * on the real wing (aircraft/real-models.js dress). Only those are drawn over
 * a real skin; the rest stay under it and the real wing keeps its own shape
 * (v81.2: the 747's flaps hung off the real wing's trailing edge as a pale
 * slab whenever they were out -- "the wing line glitched").
 *
 * Loaded with a real model's file (loadRealModel), never at start.
 */
import * as THREE from '../vendor/three.module.js';
export * from './real-gear.js';
export * from './real-flaps.js';

/** How far (m) a retracted device may sit off the real model's surface, and the share of its points that must. */
export const FIT_TOL = 0.2;
export const FIT_SHARE = 0.9;

/**
 * The real model's surface seen from above, once per type: a grid in the model's (x, z), each cell
 * the lowest and highest y of the skin over it (every triangle rasterised at the cell centres it
 * covers, and at its corners and edge midpoints, so thin ones count too).
 */
export function planOf(tpl) {
  if (tpl.plan) return tpl.plan;
  const root = tpl.root;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const span = Math.max(box.max.x - box.min.x, box.max.z - box.min.z, 1);
  const cell = Math.max(0.12, span / 400);
  const nx = Math.ceil((box.max.x - box.min.x) / cell) + 1;
  const nz = Math.ceil((box.max.z - box.min.z) / cell) + 1;
  const lo = new Float32Array(nx * nz).fill(Infinity);
  const hi = new Float32Array(nx * nz).fill(-Infinity);
  const put = (x, z, y) => {
    const i = Math.floor((x - box.min.x) / cell);
    const k = Math.floor((z - box.min.z) / cell);
    if (i < 0 || k < 0 || i >= nx || k >= nz) return;
    const c = k * nx + i;
    if (y < lo[c]) lo[c] = y;
    if (y > hi[c]) hi[c] = y;
  };
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const n = idx ? idx.count : pos.count;
    const mw = o.matrixWorld;
    for (let t = 0; t + 2 < n; t += 3) {
      a.fromBufferAttribute(pos, idx ? idx.getX(t) : t).applyMatrix4(mw);
      b.fromBufferAttribute(pos, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(mw);
      c.fromBufferAttribute(pos, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(mw);
      put(a.x, a.z, a.y);
      put(b.x, b.z, b.y);
      put(c.x, c.z, c.y);
      put((a.x + b.x) / 2, (a.z + b.z) / 2, (a.y + b.y) / 2);
      put((b.x + c.x) / 2, (b.z + c.z) / 2, (b.y + c.y) / 2);
      put((a.x + c.x) / 2, (a.z + c.z) / 2, (a.y + c.y) / 2);
      const x0 = Math.min(a.x, b.x, c.x);
      const x1 = Math.max(a.x, b.x, c.x);
      const z0 = Math.min(a.z, b.z, c.z);
      const z1 = Math.max(a.z, b.z, c.z);
      if (x1 - x0 < cell && z1 - z0 < cell) continue;
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(d) < 1e-9) continue;
      for (let i = Math.floor((x0 - box.min.x) / cell); i * cell + box.min.x <= x1; i++) {
        const x = box.min.x + (i + 0.5) * cell;
        for (let k = Math.floor((z0 - box.min.z) / cell); k * cell + box.min.z <= z1; k++) {
          const z = box.min.z + (k + 0.5) * cell;
          const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d;
          const v = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d;
          const w = 1 - u - v;
          if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
          put(x, z, u * a.y + v * b.y + w * c.y);
        }
      }
    }
  });
  tpl.plan = { box, cell, nx, nz, lo, hi };
  return tpl.plan;
}

/** The share of a mesh's points (model frame, as posed now) that lie on the real skin within FIT_TOL. */
export function onRealSurface(plan, mesh, toModel, maxPoints = 600) {
  const pos = mesh.geometry && mesh.geometry.attributes.position;
  if (!pos || !pos.count) return 1;
  const v = new THREE.Vector3();
  const step = Math.max(1, Math.floor(pos.count / maxPoints));
  let on = 0;
  let all = 0;
  for (let p = 0; p < pos.count; p += step) {
    v.fromBufferAttribute(pos, p).applyMatrix4(toModel);
    all++;
    const i = Math.floor((v.x - plan.box.min.x) / plan.cell);
    const k = Math.floor((v.z - plan.box.min.z) / plan.cell);
    let hit = false;
    for (let dk = -1; dk <= 1 && !hit; dk++) {
      for (let di = -1; di <= 1 && !hit; di++) {
        const ii = i + di;
        const kk = k + dk;
        if (ii < 0 || kk < 0 || ii >= plan.nx || kk >= plan.nz) continue;
        const c = kk * plan.nx + ii;
        if (v.y >= plan.lo[c] - FIT_TOL && v.y <= plan.hi[c] + FIT_TOL) hit = true;
      }
    }
    if (hit) on++;
  }
  return all ? on / all : 1;
}

/**
 * Which of the procedural flaps, slats and spoilers lie on the real wing (mesh -> bool): measured
 * retracted AND fully out (fleet/aircraft-realism.js: its rests and travels, the pack's 0.6 rad of
 * flap). A real model's wing is whole -- its flaps are not cut out of it -- so a procedural flap
 * run out aft and down below it is a second trailing edge hanging off the first: it fails here,
 * stays under the skin, and the real wing keeps its own shape. Once per type.
 */
export function deviceFit(model, airframe, tpl, meshes) {
  const out = new Map();
  if (!meshes.length) return out;
  const cache = tpl.deviceFit || (tpl.deviceFit = new Map());
  const keyOf = (o) => {
    let k = '';
    for (let n = o; n && n !== airframe; n = n.parent) k = `${n.name}#${n.parent ? n.parent.children.indexOf(n) : 0}/${k}`;
    return k;
  };
  const todo = meshes.filter((o) => {
    const k = keyOf(o);
    if (cache.has(k)) out.set(o, cache.get(k));
    return !cache.has(k);
  });
  if (!todo.length) return out;
  const re = model.userData.realism || airframe.userData.realism || {};
  const saved = [];
  for (const d of [...(re.fowler || []), ...(re.slats || []), ...(re.spoilers || [])]) saved.push([d.node, d.node.position.clone(), d.node.quaternion.clone()]);
  const X = new THREE.Vector3(1, 0, 0);
  const q = new THREE.Quaternion();
  const pose = (k) => {
    for (const f of re.fowler || []) {
      f.node.position.set(f.rest.x, f.rest.y - f.down * k, f.rest.z + f.aft * k);
      f.node.rotation.x = 0.6 * k;
    }
    for (const sl of re.slats || []) {
      sl.node.position.copy(sl.rest).addScaledVector(sl.fwd, sl.travel * k);
      sl.node.quaternion.copy(sl.restQ).multiply(q.setFromAxisAngle(X, -sl.side * sl.droop * k));
    }
    for (const sp of re.spoilers || []) sp.node.quaternion.copy(sp.restQ).multiply(q.setFromAxisAngle(X, -sp.side * 0.85 * k));
    model.updateMatrixWorld(true);
  };
  try {
    const plan = planOf(tpl);
    const inv = new THREE.Matrix4();
    const m = new THREE.Matrix4();
    const share = new Map(todo.map((o) => [o, 1]));
    for (const k of [0, 1]) {
      pose(k);
      inv.copy(model.matrixWorld).invert();
      for (const o of todo) share.set(o, Math.min(share.get(o), onRealSurface(plan, o, m.multiplyMatrices(inv, o.matrixWorld))));
    }
    for (const o of todo) {
      const ok = share.get(o) >= FIT_SHARE;
      out.set(o, ok);
      cache.set(keyOf(o), ok);
    }
  } catch (e) {
    for (const o of todo) out.set(o, false);
  } finally {
    for (const [n, p, qq] of saved) {
      n.position.copy(p);
      n.quaternion.copy(qq);
    }
    model.updateMatrixWorld(true);
  }
  return out;
}
