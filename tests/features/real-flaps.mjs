/**
 * REAL MODELS' OWN FLAPS (src/aircraft/real-flaps.js), checked in node against the shipped files.
 *
 *   node tests/features/real-flaps.mjs [id ...]
 *
 * The owner, 2026-12: "flaps dont change on model, but they work" -- a downloaded wing is whole, and
 * the game's own flaps stay under it. Now each real wing's flap panels are cut out of it and moved.
 * Per type:
 *   - every real aeroplane has flaps cut (REAL_FLAPS), or is one whose built-in flaps lie on its
 *     real wing and are drawn (OWN_FLAPS: checked, both ways);
 *   - the cut gives every panel on both sides, alike left and right, with the wing's own
 *     attributes (the paint's and the detail maps' coordinates);
 *   - seen from above, the cut wing with its panels up covers exactly what the whole wing did
 *     (nothing lost, nothing sticking out), and every cut is closed along its whole hinge;
 *   - and nothing that closes a cut (the wing's cove, the panel's nose) stands out of the wing;
 *   - the panels go down and (airliners) aft, step by step, and nothing of one rises;
 *   - worn: flaps up, the WHOLE wing is drawn and nothing of the cut one; a notch of flap and the
 *     cut wing and its panels are drawn instead, moving with the game's own flap; a jam holds
 *     them; damage puts the skin away with them.
 * Fails on v83.14 (no real-flaps.js; nothing in a real skin moves).
 */
import { readFileSync } from 'node:fs';

global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
globalThis.window = globalThis.window || { addEventListener() {}, devicePixelRatio: 1 };

const ROOT = new URL('../../', import.meta.url);
const SRC = new URL('src/', ROOT).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const T = await import(SRC + 'aircraft/types.js');
const A = await import(SRC + 'aircraft/model-adapter.js');
const R = await import(SRC + 'aircraft/real-models.js');
const L = await import(SRC + 'aircraft/liveries.js');

let failed = 0;
let passed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  — ${detail}` : ''}`);
}

let F = null;
try {
  F = await import(SRC + 'aircraft/real-flaps.js');
} catch (e) {
  ok('real-flaps.js is there', false, String(e && e.message).slice(0, 120));
}
if (!F) {
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(1);
}

R.setRealModelLoader((url) => {
  const b = readFileSync(new URL(url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
});

/** Real aeroplanes whose built-in flaps lie on the real wing and are drawn over it (real-fit.js deviceFit). */
const OWN_FLAPS = new Set(['a10', 'f22']);

const only = process.argv.slice(2);
const fixedWing = R.realModelIds().filter((id) => !R.REAL_MODELS[id].heli && !R.REAL_MODELS[id].light && !R.REAL_MODELS[id].off);
ok('every real aeroplane has its flaps cut from its own wing, or draws its built-in ones on it',
  fixedWing.every((id) => F.REAL_FLAPS[id] || OWN_FLAPS.has(id)), fixedWing.filter((id) => !F.REAL_FLAPS[id] && !OWN_FLAPS.has(id)).join(' '));
ok('no flaps are listed for a type with no real model', Object.keys(F.REAL_FLAPS).every((id) => fixedWing.includes(id)));

const tri = (g) => g.index.count / 3;
const v = new THREE.Vector3();

/** A top view of some meshes: the cells (of `cell` metres) any triangle covers. */
function footprint(meshes, cell, box) {
  const nx = Math.ceil((box.max.x - box.min.x) / cell) + 2;
  const nz = Math.ceil((box.max.z - box.min.z) / cell) + 2;
  const grid = new Uint8Array(nx * nz);
  for (const m of meshes) {
    m.updateWorldMatrix(true, false);
    const p = m.geometry.attributes.position;
    const ix = m.geometry.index;
    const P = [];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
      P.push(v.x, v.z);
    }
    for (let t = 0; t < ix.count; t += 3) {
      const [a, b, c] = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
      const [ax, az, bx, bz, cx, cz] = [P[a * 2], P[a * 2 + 1], P[b * 2], P[b * 2 + 1], P[c * 2], P[c * 2 + 1]];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-10) continue;
      const i0 = Math.floor((Math.min(ax, bx, cx) - box.min.x) / cell);
      const i1 = Math.floor((Math.max(ax, bx, cx) - box.min.x) / cell);
      const k0 = Math.floor((Math.min(az, bz, cz) - box.min.z) / cell);
      const k1 = Math.floor((Math.max(az, bz, cz) - box.min.z) / cell);
      for (let i = i0; i <= i1; i++) {
        const x = box.min.x + (i + 0.5) * cell;
        for (let k = k0; k <= k1; k++) {
          const z = box.min.z + (k + 0.5) * cell;
          const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
          const w = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
          if (u >= -1e-9 && w >= -1e-9 && u + w <= 1 + 1e-9 && i >= 0 && k >= 0 && i < nx && k < nz) grid[k * nx + i] = 1;
        }
      }
    }
  }
  return grid;
}

/** The box of the corners some meshes' triangles use (a mesh may share its corners with others: real-paint.js partOf). */
function boxOf(meshes) {
  const box = new THREE.Box3();
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    const ix = m.geometry.index;
    for (let t = 0; t < ix.count; t++) box.expandByPoint(v.fromBufferAttribute(p, ix.getX(t)));
  }
  return box;
}

/** The heights at which a vertical line through (x, z) meets some meshes' triangles, by a grid. */
function columns(meshes, cell = 0.25) {
  const bins = new Map();
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    const ix = m.geometry.index;
    for (let t = 0; t < ix.count; t += 3) {
      const q = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, ix.getX(t + k)));
      const [xs, zs] = [q.map((c) => c.x / cell), q.map((c) => c.z / cell)];
      for (let i = Math.floor(Math.min(...xs)); i <= Math.floor(Math.max(...xs)); i++) {
        for (let k = Math.floor(Math.min(...zs)); k <= Math.floor(Math.max(...zs)); k++) {
          const key = i * 1e5 + k;
          if (!bins.has(key)) bins.set(key, []);
          bins.get(key).push(q);
        }
      }
    }
  }
  return (x, z) => {
    const out = [];
    for (const [a, b, c] of bins.get(Math.floor(x / cell) * 1e5 + Math.floor(z / cell)) || []) {
      const d = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z);
      if (Math.abs(d) < 1e-10) continue;
      const u = ((b.z - c.z) * (x - c.x) + (c.x - b.x) * (z - c.z)) / d;
      const w = ((c.z - a.z) * (x - c.x) + (a.x - c.x) * (z - c.z)) / d;
      if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) out.push(u * a.y + w * b.y + (1 - u - w) * c.y);
    }
    return out;
  };
}

/** Square metres of some meshes (between two spans) that lie more than `by` above or below everything of `ys`. */
function outside(meshes, ys, by, x0, x1) {
  let area = 0;
  for (const m of meshes) {
    const p = m.geometry.attributes.position;
    const ix = m.geometry.index;
    for (let t = 0; t < ix.count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, ix.getX(t + k)));
      const mid = a.clone().add(b).add(c).divideScalar(3);
      if (Math.abs(mid.x) < x0 || Math.abs(mid.x) > x1) continue;
      const y = [-0.04, 0, 0.04].flatMap((dx) => ys(mid.x + dx, mid.z));
      if (y.length >= 2 && (mid.y > Math.max(...y) + by || mid.y < Math.min(...y) - by)) area += b.sub(a).cross(c.sub(a)).length() / 2;
    }
  }
  return area;
}

for (const id of Object.keys(F.REAL_FLAPS)) {
  if (only.length && !only.includes(id)) continue;
  const spec = F.REAL_FLAPS[id];
  const type = T.getAircraft(id);
  const tpl = await R.loadRealModel(id);
  ok(`${id}: its file loads`, !!tpl);
  if (!tpl) continue;

  // Worn (the paint's coordinates are made first, then the flaps are cut: real-models.js dress).
  const m = A.createAircraftModel({ type, livery: L.schemeFor(type, 'house'), realModel: true });
  const rm = m.userData.realModel;
  if (rm) m.userData.update(1 / 30, { flaps: 0, gear: 1, gearPos: 1 }, {});
  ok(`${id}: worn, with flaps of its own`, !!rm && rm.on && !!rm.wing && !!tpl.flaps, rm ? `state ${rm.state}` : 'no skin');
  if (!rm || !rm.wing) continue;
  const root = tpl.root;
  const set = root.children.find((c) => c.userData && c.userData.flapSet);
  const wholes = [];
  root.traverse((o) => o.isMesh && o.userData.flapWhole && wholes.push(o));
  const pivots = set.children.filter((c) => c.userData && c.userData.flap);
  const rest = set.children.filter((c) => c.isMesh);
  const panelMeshes = pivots.flatMap((g) => g.children);

  ok(`${id}: every panel cut, both sides (${spec.panels.length} a side)`, pivots.length === 2 * spec.panels.length && pivots.every((g) => g.children.reduce((n, c) => n + tri(c.geometry), 0) >= 12),
    pivots.map((g) => g.children.map((c) => tri(c.geometry)).join('+')).join(' '));
  {
    // Left and right alike: the same panels, of much the same size.
    const area = (g) => {
      const f = g.userData.flap;
      return (f.x1 - f.x0) * f.chord;
    };
    const bad = [];
    for (let n = 0; n < spec.panels.length; n++) {
      const [l, r] = [-1, 1].map((s) => pivots.find((g) => g.userData.flap.side === s && g.userData.flap.n === n));
      if (!l || !r || Math.abs(area(l) / area(r) - 1) > 0.12) bad.push(n);
    }
    ok(`${id}: the two sides' panels alike (within 12% in size)`, bad.length === 0, `panels ${bad.join(',')}`);
  }
  {
    const want = Object.keys(wholes[0].geometry.attributes).sort().join();
    ok(`${id}: the panels and the cut wing keep the wing's own coordinates (${want})`, [...rest, ...panelMeshes].every((c) => Object.keys(c.geometry.attributes).sort().join() === want)
      && [...rest, ...panelMeshes].every((c) => c.geometry.detailFrom));
    const nan = [...rest, ...panelMeshes].filter((c) => Object.values(c.geometry.attributes).some((a) => a.array.some((x) => !Number.isFinite(x))));
    ok(`${id}: no broken number in them`, nan.length === 0);
  }
  {
    // Seen from above, flaps up: the cut wing and its panels cover what the whole wing did.
    const box = boxOf(wholes);
    const cell = Math.max(0.03, (box.max.x - box.min.x) / 1200);
    const a = footprint(wholes, cell, box);
    const b = footprint([...rest, ...panelMeshes], cell, box);
    let diff = 0;
    let all = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i]) all++;
      if (a[i] !== b[i]) diff++;
    }
    ok(`${id}: flaps up, the cut wing covers exactly what the whole wing did (seen from above)`, all > 1000 && diff / all < 0.0015, `${diff} of ${all} cells differ`);
    const boxCut = boxOf([...rest, ...panelMeshes]);
    const off = Math.max(...['x', 'y', 'z'].flatMap((k) => [Math.abs(box.min[k] - boxCut.min[k]), Math.abs(box.max[k] - boxCut.max[k])]));
    ok(`${id}: and reaches no further, any way`, off < 0.002, `${off.toFixed(4)} m`);
    // What closes a cut stays inside the wing: a cut through a flap-track fairing is as deep as the fairing,
    // and run straight ahead under the wing it stood out below it as a box.
    const others = [];
    root.traverse((o) => o.isMesh && !o.userData.flapPart && !o.userData.flapWhole && others.push(o));
    const span = pivots.map((g) => g.userData.flap);
    const out = outside([...rest, ...panelMeshes], columns([...wholes, ...others]), 0.03, Math.min(...span.map((f) => f.x0)) - 0.3, Math.max(...span.map((f) => f.x1)) + 0.3);
    ok(`${id}: flaps up, nothing that closes a cut stands more than 3 cm out of the wing`, out < 0.02, `${out.toFixed(3)} square metres`);
    // No hole into the wing: the cove and the nose run the whole length of every hinge.
    const open = pivots.filter((g) => !(g.userData.flap.closed > 0.95));
    ok(`${id}: every cut is closed along its whole hinge (the wing's cove, the panel's nose)`, open.length === 0, pivots.map((g) => (g.userData.flap.closed ?? 0).toFixed(3)).join(' '));
  }
  {
    // The motion, panel by panel: down at every notch, aft for a Fowler flap, nothing rising.
    const bad = [];
    for (const g of pivots) {
      const f = g.userData.flap;
      const mesh = g.children[0];
      const p = mesh.geometry.attributes.position;
      // its trailing edge: the aft-most tenth of its corners; its nose: the foremost tenth
      const zs = Array.from({ length: p.count }, (_, i) => p.getZ(i)).sort((a, b) => a - b);
      // (a plain hinged flap has few corners, most of them on its hinge: there, the last tenth of its depth)
      const zEnd = zs[zs.length - 1];
      const zCut = f.kind === 'fowler' ? zs[Math.floor(zs.length * 0.9)] : zEnd - 0.1 * (zEnd - zs[0]);
      const zNose = zs[Math.floor(zs.length * 0.1)];
      const te = (k) => {
        F.poseFlap(g, k);
        g.updateMatrix();
        let y = 0;
        let nz = 0;
        let top = -Infinity;
        let n = 0;
        let nn = 0;
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(g.matrix);
          top = Math.max(top, v.y);
          if (p.getZ(i) >= zCut) {
            y += v.y;
            n++;
          }
          if (p.getZ(i) <= zNose) {
            nz += v.z;
            nn++;
          }
        }
        return { y: y / n, z: nz / nn, top };
      };
      const at = [0, 1 / 3, 2 / 3, 1].map(te);
      F.poseFlap(g, 0);
      g.updateMatrix();
      const identity = g.matrix.equals(new THREE.Matrix4());
      const down = at.every((s, i) => i === 0 || s.y < at[i - 1].y - 0.02);
      const aft = f.kind !== 'fowler' || at.every((s, i) => i === 0 || s.z > at[i - 1].z - 1e-6);
      const noRise = at.every((s) => s.top <= at[0].top + 0.01);
      const drop = at[0].y - at[3].y;
      // (as much as a flap of that chord turned through that angle drops its trailing edge, give or take: a
      // flap-track fairing's tail reaches well aft of it)
      const want = Math.sin(f.angle) * f.chord;
      if (!identity || !down || !aft || !noRise || !(drop > 0.5 * want && drop < 3 * want)) bad.push(`${f.side < 0 ? 'L' : 'R'}${f.n + 1}: ${identity ? '' : 'not at rest at 0; '}${down ? '' : 'not down each notch; '}${aft ? '' : 'not aft; '}${noRise ? '' : 'rises; '}drop ${drop.toFixed(2)} m of ${want.toFixed(2)}`);
    }
    ok(`${id}: each panel is at rest flaps up, goes down${spec.kind === 'fowler' ? ' and aft' : ''} at every notch, by what its angle (${spec.angle} deg) makes of its chord, and nothing of it rises`, bad.length === 0, bad.join(' | '));
  }
  {
    // Worn: which wing is drawn, and that it follows the game's flap.
    const seen = (o) => {
      for (let n = o; n; n = n.parent) if (!n.visible) return false;
      return (o.layers.mask & 1) === 1;
    };
    const skin = rm.skin;
    const sWholes = [];
    const sParts = [];
    skin.traverse((o) => {
      if (!o.isMesh) return;
      if (o.userData.flapWhole) sWholes.push(o);
      if (o.userData.flapPart) sParts.push(o);
    });
    const drive = (flaps, secs = 6) => {
      const ac = { flaps, gear: 1, gearPos: 1, onGround: false };
      for (let i = 0; i < secs * 30; i++) m.userData.update(1 / 30, ac, {});
    };
    drive(0, 1);
    ok(`${id}: flaps up, the whole wing is drawn and none of the cut one (the same triangles as before)`, sWholes.length > 0 && sWholes.every(seen) && sParts.length > 0 && !sParts.some(seen));
    const pose = () => rm.wing.panels.map((g) => g.quaternion.toArray().concat(g.position.toArray()).map((x) => (Math.round(x * 1e4) / 1e4 || 0).toFixed(4)).join());
    const p0 = pose();
    drive(1 / 3);
    const p1 = pose();
    ok(`${id}: one notch of flap: the cut wing and its panels are drawn instead, and every panel has moved`, sParts.every(seen) && !sWholes.some(seen) && p1.every((s, i) => s !== p0[i]));
    drive(1);
    const p3 = pose();
    ok(`${id}: full flap: further still`, p3.every((s, i) => s !== p1[i]));
    ok(`${id}: both sides follow the game's own flap`, !!rm.wing.own[-1] && !!rm.wing.own[1] && rm.wing.k.every((k) => Math.abs(k - 1) < 0.02), rm.wing.k.map((k) => k.toFixed(3)).join(' '));
    // Smooth: one frame of the game's flap running moves a panel a little, never a jump.
    drive(0, 6);
    let worst = 0;
    const g = rm.wing.panels[0];
    let last = g.quaternion.clone();
    for (let i = 0; i < 90; i++) {
      m.userData.update(1 / 60, { flaps: Math.min(1, i / 60), gear: 1, gearPos: 1 }, {});
      worst = Math.max(worst, last.angleTo(g.quaternion));
      last = g.quaternion.clone();
    }
    ok(`${id}: it runs smoothly (never more than 2 degrees in a frame)`, worst > 0 && worst < (2 * Math.PI) / 180, `${((worst * 180) / Math.PI).toFixed(2)} deg`);
    drive(0, 6);
    ok(`${id}: flaps up again: the whole wing again`, sWholes.every(seen) && !sParts.some(seen) && pose().every((s, i) => s === p0[i]));
    // Damage: the skin, its flaps with it, gives way to the game's own model.
    drive(1);
    try {
      m.userData.damagePart('leftWing', 0.4, 'bendWing');
    } catch (e) {
      /* the hook ran first */
    }
    m.userData.update(1 / 30, { flaps: 1, gear: 1, gearPos: 1 }, {});
    ok(`${id}: damage puts the real skin away, its flaps with it`, !rm.on && !sParts.some(seen) && !sWholes.some(seen));
  }
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
