/**
 * features/cockpit-rooms (the owner, 2026-11-23: cockpits improved "alot"),
 * headless, on every cockpit in the roster:
 *
 *   - every airliner, light aeroplane and fast jet gets its room moulded, as ONE
 *     mesh (one draw), inside its triangle budget on High and on Low, with no
 *     vertex that is not a number
 *   - each has what its kind of room has: a surround round its panes, a sill
 *     rail and wall panels each side; an airliner its mask boxes; a 737 the
 *     overhead's brow with its lights; a jet its canopy seal, lock
 *     hooks and sill pads
 *   - the mouldings are inside the room, nothing is in the pilot's face, none
 *     of it stands in front of a screen
 *   - the view out is the view the room had: straight ahead, the clear band
 *     over and under the eye line loses at most a degree and a half
 *   - makers differ: an Airbus's surrounds are not a Boeing's, nor an A350's
 *     an A320's
 *   - moulded panes carry their own gasket: cockpit-deep fits no seal there
 *   - families with no moulded room are left exactly as they were
 */
const ctx = () =>
  new Proxy(
    { measureText: (t) => ({ width: String(t).length * 6 }), roundRect: () => {} },
    { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) })), set: () => true }
  );
global.document = {
  createElement: () => {
    const c = ctx();
    return { getContext: () => c, width: 0, height: 0, style: {} };
  },
  body: { appendChild() {} },
};

const SRC = new URL('../../src/', import.meta.url).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const { AIRCRAFT, getAircraft } = await import(SRC + 'aircraft/types.js');
// Santa's sleigh is whole only with its feature (its drawing and its seat arrive after the menu, and every flight waits for them).
await import(SRC + 'features/sleigh.js');
const adapter = await import(SRC + 'aircraft/model-adapter.js');
const { schemeFor } = await import(SRC + 'aircraft/liveries.js');
const CP = await import(SRC + 'aircraft/cockpit.js');
const { TRAINER_EYE } = await import(SRC + 'aircraft/cockpit/common.js');
const { deep } = await import(SRC + 'features/cockpit-deep/index.js');
const { rooms, ROOMS } = await import(SRC + 'features/cockpit-rooms/index.js');
const { deckOf, DECKS } = await import(SRC + 'features/cockpit-rooms/airliner.js');
const { isHero, HERO } = await import(SRC + 'features/cockpit-hero/index.js');

const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail) });
const ONLY = process.argv[2] ? process.argv[2].split(',') : null;

function seated(id) {
  const type = getAircraft(id);
  const S = type.shape;
  const model = adapter.createAircraftModel({ type, livery: schemeFor(type, 'house') });
  const cockpit = CP.createCockpit({ type, model });
  const host = model || new THREE.Group();
  const k = host.userData.fleetBridge ? 1 : S.scale;
  const eye = adapter.eyeFor(host, [S.eye[0] * S.scale, S.eye[1] * S.scale, S.eye[2] * S.scale]);
  cockpit.scale.setScalar(1 / k);
  cockpit.position.set((eye[0] - TRAINER_EYE[0]) / k, (eye[1] - TRAINER_EYE[1]) / k, (eye[2] - TRAINER_EYE[2]) / k);
  if (!model) host.scale.setScalar(k);
  host.add(cockpit);
  host.updateMatrixWorld(true);
  return { type, cockpit };
}

const draws = (root) => {
  let n = 0;
  root.traverseVisible((o) => {
    if (o.isMesh && o.layers.mask & 1) n++;
  });
  return n;
};
const solidsOf = (cp, skip) => {
  const out = [];
  cp.traverse((o) => {
    if (o.isMesh && o !== skip && !o.isSkinnedMesh && o.layers.mask & 1 && o.visible && o.material && !o.material.transparent && !o.userData.display) out.push(o);
  });
  return out;
};

const E = new THREE.Vector3(...TRAINER_EYE);
const rc = new THREE.Raycaster();
const v0 = new THREE.Vector3();
const HOLD_DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0], [0, 0.7, 0.7], [0, -0.7, 0.7], [0, 0.7, -0.7], [0, -0.7, -0.7]].map((d) => new THREE.Vector3(...d).normalize());
const MOULDED = ['airliner', 'light', 'jet', 'racer'];
// The Nightjar's is a two-seat flight deck jet.js builds from four flat panes: no bubble canopy to detail.
const NO_CANOPY = ['nightjar'];
const WANT = {
  airliner: { 'window surround': 8, 'sill rail': 2, 'wall panel': 8, 'mask box': 2, 'overhead brow': 1 },
  light: { 'window surround': 8, 'sill rail': 2, 'wall panel': 4 },
  jet: { 'canopy seal': 2, 'canopy hook': 6, 'sill pad': 2 },
  racer: { 'canopy seal': 2, 'canopy hook': 6, 'sill pad': 2 },
};
const BROW_LIGHTS = ['b737'];
const COMPASS_NEVER_SEEN = ['c5', 'concorde'];

/** Degrees of clear view over and under the eye line, straight ahead, against `meshes`. */
function band(cp, meshes) {
  const eyeW = E.clone().applyMatrix4(cp.matrixWorld);
  const scale = cp.getWorldScale(new THREE.Vector3()).x;
  const blocked = (el) => {
    const b = THREE.MathUtils.degToRad(el);
    rc.set(eyeW, new THREE.Vector3(0, Math.sin(b), -Math.cos(b)).transformDirection(cp.matrixWorld));
    rc.far = 6 * scale;
    return rc.intersectObjects(meshes, false).length > 0;
  };
  let above = 0;
  while (above < 45 && !blocked(above + 0.5)) above += 0.5;
  let below = 0;
  while (below < 45 && !blocked(-(below + 0.5))) below += 0.5;
  return { above, below };
}

const seen = {};
for (const t of AIRCRAFT) {
  const id = t.id;
  if (ONLY && !ONLY.includes(id)) continue;
  const tris = {};
  for (const low of [false, true]) {
    const tag = `${id}${low ? ' (Low)' : ''}`;
    let s;
    try {
      s = seated(id);
    } catch (e) {
      ok(`cockpit rooms: ${tag} builds`, false, e.message);
      continue;
    }
    const cp = s.cockpit;
    const fam = cp.userData.family;
    const before = draws(cp);
    const bandBefore = MOULDED.includes(fam) && !NO_CANOPY.includes(id) && !low ? band(cp, solidsOf(cp, null)) : null;
    const warn = console.warn;
    const warned = [];
    console.warn = (...a) => warned.push(a.map(String).join(' ').slice(0, 160));
    // (Light aeroplanes, the An-225 and the C-5 are not moulded in the game, ROOMS.light and DECKS' `off`: their rooms are built here by `force`, so the code stays held.)
    const made = rooms(cp, { low, force: true });
    console.warn = warn;
    if (!MOULDED.includes(fam) || NO_CANOPY.includes(id)) {
      ok(`cockpit rooms: ${tag}: a ${fam} room is left as it was`, !made.mesh && draws(cp) === before);
      continue;
    }
    seen[fam] = (seen[fam] || 0) + 1;
    const mesh = made.mesh;
    ok(`cockpit rooms: ${tag}: the ${fam} room is moulded, one draw, nothing went wrong on the way`, !!mesh && draws(cp) - before === 1 && warned.length === 0, mesh ? `${made.triangles} triangles: ${Object.entries(made.parts).map(([k, v]) => `${k} ${v}`).join(', ')}` : warned.join(' | ') || 'none');
    if (!mesh) continue;
    const P = mesh.geometry.attributes.position;
    const cap = low ? ROOMS.lowTriangles : ROOMS.triangles;
    tris[low ? 'low' : 'high'] = made.triangles;
    ok(`cockpit rooms: ${tag}: within ${cap} triangles`, made.triangles <= cap && made.triangles === P.count / 3, `${made.triangles}`);
    let bad = 0;
    for (let i = 0; i < P.array.length; i++) if (!Number.isFinite(P.array[i])) bad++;
    const C = mesh.geometry.attributes.color;
    for (let i = 0; i < C.array.length; i++) if (!(C.array[i] >= 0 && C.array[i] <= 1.5)) bad++;
    ok(`cockpit rooms: ${tag}: every vertex and colour is a number`, bad === 0, `${bad}`);
    const want = { ...WANT[fam] };
    if (BROW_LIGHTS.includes(id)) want['brow lights'] = 2;
    const short = Object.entries(want).filter(([k, v]) => (made.parts[k] || 0) < v).map(([k, v]) => `${k} ${made.parts[k] || 0}/${v}`);
    ok(`cockpit rooms: ${tag}: has what a moulded ${fam} room has (${Object.keys(want).join(', ')})`, short.length === 0, short.join(', '));
    // Where it is: in the room, out of the face.
    cp.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
    const box = new THREE.Box3();
    const m = new THREE.Matrix4();
    cp.traverse((o) => {
      if (!o.isMesh || o === mesh || !o.geometry.attributes.position || !(o.layers.mask & 1)) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(o.geometry.boundingBox.clone().applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
    });
    box.expandByScalar(0.03);
    let outside = 0;
    let near = Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      if (!box.containsPoint(v)) outside++;
      near = Math.min(near, v.distanceTo(E));
    }
    /*
     * Every pane's surround sits on the room: something solid within 9 cm of each stretch of it. (This is
     * the check cockpit-deep.mjs ran on its own pane seals, "every pane seal sits in a frame": where the
     * panes are moulded cockpit-deep fits no seal, so that check has nothing to look at there, and this
     * one stands in for it, on what replaced the seals.)
     */
    if (!low && made.parts['window surround']) {
      const solids = solidsOf(cp, mesh);
      let loose = 0;
      let n = 0;
      const ray = new THREE.Raycaster();
      const c = new THREE.Vector3();
      for (const rg of mesh.userData.ranges) {
        if (rg.name !== 'window surround') continue;
        // (Every seventh triangle of it, at its own middle: a point that is on the surround.)
        for (let i = rg.start; i + 3 <= rg.start + rg.count; i += 21) {
          c.set(0, 0, 0);
          for (let k = 0; k < 3; k++) c.add(v0.fromBufferAttribute(P, i + k));
          c.divideScalar(3).applyMatrix4(cp.matrixWorld);
          n++;
          let held = false;
          for (const dir of HOLD_DIRS) {
            ray.set(c, dir);
            ray.far = 0.09 * cp.getWorldScale(new THREE.Vector3()).x;
            if (ray.intersectObjects(solids, false).length) {
              held = true;
              break;
            }
          }
          if (!held) loose++;
        }
      }
      ok(`cockpit rooms: ${tag}: every pane's surround sits on the room`, n > 0 && loose <= n * 0.04, `${loose} of ${n} points with nothing solid within 9 cm`);
    }
    /*
     * Nothing this lane moulds stands in open glass (every part of the room mesh but the wall of an opening,
     * which has its own glass beside it). Over the whole view from the seat, every ray that meets a
     * moulding before it meets the room must find the room right behind it (within 12 cm): a surround is ON
     * a post or a wall. (A 737's windscreen and side pane lap with no post between; a surround that ran on
     * towards the lap ended in a pointed shard with glass either side of it. The check above, "sits on the
     * room", did not see it: the shard's own narrow strip of skin was within its 9 cm.)
     */
    if (!low) {
      const solids = solidsOf(cp, mesh);
      const eyeW = E.clone().applyMatrix4(cp.matrixWorld);
      const sc = cp.getWorldScale(new THREE.Vector3()).x;
      mesh.material.side = THREE.DoubleSide;
      let stray = 0;
      let seenRays = 0;
      let where = '';
      const dirOf = (yaw, el) => {
        const a = THREE.MathUtils.degToRad(yaw);
        const b = THREE.MathUtils.degToRad(el);
        return new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)).transformDirection(cp.matrixWorld);
      };
      // Open: nothing there at all but glass and sky.
      const open = (yaw, el) => {
        rc.set(eyeW, dirOf(yaw, el));
        rc.far = 8 * sc;
        return !rc.intersectObject(mesh, false).length && !rc.intersectObjects(solids, false).length;
      };
      for (let yaw = -100; yaw <= 100; yaw += 1.5) {
        for (let el = -20; el <= 50; el += 1.5) {
          rc.set(eyeW, dirOf(yaw, el));
          rc.far = 8 * sc;
          const h = rc.intersectObject(mesh, false)[0];
          if (!h || mesh.userData.whose(h.face.a) === 'window reveal') continue;
          const wall = rc.intersectObjects(solids, false)[0];
          if (wall && wall.distance < h.distance) continue;
          seenRays++;
          if (wall && wall.distance <= h.distance + 0.12 * sc) continue;
          // No room behind it. A pad's shoulder seen past the edge of its post is that; a shard is that
          // with open glass on BOTH sides of it, across or up and down.
          // (3.5 cm either side of it, where it is: 3 degrees at the windscreen's distance, less at the far wall's.)
          const off = THREE.MathUtils.radToDeg(Math.atan((0.035 * sc) / h.distance));
          if ((open(yaw - off, el) && open(yaw + off, el)) || (open(yaw, el - off) && open(yaw, el + off))) {
            stray++;
            where = `yaw ${yaw} el ${el} at ${h.point.clone().applyMatrix4(inv).toArray().map((x) => x.toFixed(2)).join(' ')}`;
          }
        }
      }
      /*
       * ...and the same asked of the mouldings themselves, point by point (every 10th vertex that the eye can
       * see): a thin thing, a bead or a length of piping a centimetre across, slips between rays a degree and a
       * half apart. (A fighter's canopy seal ran on forward of its rail's visible part, a black line in the glass.)
       */
      let thin = 0;
      let thinWhere = '';
      {
        const pw = new THREE.Vector3();
        for (let i = 0; i < P.count; i += 10) {
          if (mesh.userData.whose(i) === 'window reveal') continue;
          pw.fromBufferAttribute(P, i).applyMatrix4(cp.matrixWorld);
          const dir = pw.clone().sub(eyeW);
          const dist = dir.length();
          dir.normalize();
          // In the view ahead and to the sides, and in sight.
          const local = dir.clone().transformDirection(inv);
          const yaw = THREE.MathUtils.radToDeg(Math.atan2(local.x, -local.z));
          const el = THREE.MathUtils.radToDeg(Math.asin(local.y));
          if (Math.abs(yaw) > 100 || el < -50 || el > 50) continue;
          rc.set(eyeW, dir);
          rc.far = dist - 0.01 * sc;
          if (rc.intersectObjects(solids, false).length || rc.intersectObject(mesh, false).length) continue;
          rc.far = dist + 0.12 * sc;
          if (rc.intersectObjects(solids, false).length) continue;
          const off = THREE.MathUtils.radToDeg(Math.atan((0.035 * sc) / dist));
          if ((open(yaw - off, el) && open(yaw + off, el)) || (open(yaw, el - off) && open(yaw, el + off))) {
            thin++;
            thinWhere = `${mesh.userData.whose(i)} at ${pw.clone().applyMatrix4(inv).toArray().map((x) => x.toFixed(2)).join(' ')}`;
          }
        }
      }
      // (One point allowed: a surround's square end beside a lap, as in the ray check. Against the jets as they
      // were at commit 842f0e05, with the piping, this fails: F-22 two points, F-35B six.)
      ok(`cockpit rooms: ${tag}: no bead, piping or edge of a moulding stands in open glass`, thin <= 1, `${thin} points${thinWhere ? ' (' + thinWhere + ')' : ''}`);
      mesh.material.side = THREE.FrontSide;
      // (At most one such ray: a surround's square end beside the 737's and the Q400's lap is one, at 1.5 degrees a ray.
      // The shard this was written for is two and more: run against that code, commit 66fdbfa9, the 737 fails.)
      ok(`cockpit rooms: ${tag}: nothing moulded stands in open glass`, stray <= 1, `${stray} of ${seenRays} rays that meet a moulding have glass behind them and either side${where ? ' (' + where + ')' : ''}`);
    }
    if (!low && fam === 'airliner') {
      /*
       * The side wall's mouldings belong under a side window. Ahead of the instrument panel, any of them that
       * stands above the glareshield must have a side window's glass over it within 35 cm: a sill rail carried on
       * round a blunt nose with a low shelf (the C-17's) was a dark bar on the skin under the windscreen, on
       * the room, so the check above had nothing to say about it.
       */
      const L2 = cp.userData.layout;
      const glassPts = [];
      const gm = new THREE.Matrix4();
      const inv2 = new THREE.Matrix4().copy(cp.matrixWorld).invert();
      const front = [];
      cp.traverse((o) => {
        if (!o.isMesh || !/window glass/.test(o.name)) return;
        const GP = o.geometry.attributes.position;
        gm.multiplyMatrices(inv2, o.matrixWorld);
        const pts = [];
        for (let i = 0; i < GP.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(GP, i).applyMatrix4(gm));
        front.push(pts);
      });
      // (Not the two windscreens: the panes furthest forward, one each side.)
      front.sort((a, b) => Math.min(...a.map((q) => q.z)) - Math.min(...b.map((q) => q.z)));
      for (const pts of front.slice(2)) glassPts.push(...pts);
      let bare = 0;
      let n = 0;
      for (const rg of mesh.userData.ranges) {
        if (!['sill rail', 'wall panel', 'wall rib', 'wall rail'].includes(rg.name)) continue;
        for (let i = rg.start; i < rg.start + rg.count; i += 5) {
          v0.fromBufferAttribute(P, i);
          if (v0.z > L2.zPanel - 0.05 || v0.y < L2.yG - 0.02) continue;
          n++;
          if (!glassPts.some((q) => Math.sign(q.x - L2.cx) === Math.sign(v0.x - L2.cx) && Math.abs(q.z - v0.z) < 0.2 && q.y > v0.y - 0.02 && q.y < v0.y + 0.35)) bare++;
        }
      }
      ok(`cockpit rooms: ${tag}: no wall moulding stands on the nose above the glareshield without a side window over it`, bare === 0, `${bare} of ${n} points`);
    }
    ok(`cockpit rooms: ${tag}: every moulding is inside the room`, outside === 0, `${outside} of ${P.count} vertices outside`);
    ok(`cockpit rooms: ${tag}: nothing within 12 cm of the eye`, near > 0.12, `${near.toFixed(3)} m`);
    if (!low) {
      const eyeW = E.clone().applyMatrix4(cp.matrixWorld);
      mesh.material.side = THREE.DoubleSide;
      let hidden = 0;
      let screens = 0;
      cp.traverse((o) => {
        if (!o.isMesh || !o.userData.display || !o.visible) return;
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const c = g.boundingBox.getCenter(new THREE.Vector3());
        const sz = g.boundingBox.getSize(new THREE.Vector3());
        screens++;
        for (const [a, b] of [[0, 0], [0.4, 0.4], [-0.4, 0.4], [0.4, -0.4], [-0.4, -0.4]]) {
          const w = new THREE.Vector3(c.x + a * sz.x, c.y + b * sz.y, c.z).applyMatrix4(o.matrixWorld);
          const d = w.clone().sub(eyeW);
          rc.set(eyeW, d.clone().normalize());
          rc.far = d.length() - 0.012;
          if (rc.intersectObject(mesh, false).length) hidden++;
        }
      });
      ok(`cockpit rooms: ${tag}: no moulding stands in front of a screen`, hidden === 0, `${hidden} points of ${screens} screens`);
      const after = band(cp, solidsOf(cp, null));
      ok(`cockpit rooms: ${tag}: the view ahead is the room's own (at most 1.5 degrees lost over or under the eye line)`, bandBefore.above - after.above <= 1.5 && bandBefore.below - after.below <= 1.5, `above ${bandBefore.above} -> ${after.above}, below ${bandBefore.below} -> ${after.below}`);
      mesh.material.side = THREE.FrontSide;
      // With the room moulded, cockpit-deep fits no seal of its own round the panes, and lands its fittings.
      const s2 = seated(id);
      const d2 = deep(s2.cockpit, null, {});
      // A hero light aeroplane (features/cockpit-hero, HERO.mouldLight) is moulded in the game; the others keep their shipped room.
      const heroLight = fam === 'light' && HERO.mouldLight && isHero(s2.cockpit);
      if ((fam === 'light' && !ROOMS.light && !heroLight) || (fam === 'airliner' && deckOf(id).off)) {
        ok(`cockpit rooms: ${tag}: in the game it keeps its shipped room, seals and all (light aeroplanes; the An-225 and the C-5)`, !d2.room && d2.parts['window seal'] > 0, `${d2.parts['window seal'] || 0} seals`);
      } else {
        if (fam === 'airliner') {
          // The standby compass hangs on the centre post: the moulded post must not stand in front of it.
          const fit = d2.fittings;
          const FP = fit.geometry.attributes.position;
          const cc = new THREE.Vector3();
          let nC = 0;
          for (const rg of fit.userData.ranges) if (rg.name === 'compass') for (let i = rg.start; i < rg.start + rg.count; i++) (cc.add(v0.fromBufferAttribute(FP, i)), nC++);
          if (nC) {
            cc.divideScalar(nC).applyMatrix4(s2.cockpit.matrixWorld);
            const eyeW2 = E.clone().applyMatrix4(s2.cockpit.matrixWorld);
            const sc2 = s2.cockpit.getWorldScale(new THREE.Vector3()).x;
            const fwd = cc.clone().sub(eyeW2).normalize();
            const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
            const up = new THREE.Vector3().crossVectors(right, fwd);
            const blockers = solidsOf(s2.cockpit, fit);
            d2.room.mesh.material.side = THREE.DoubleSide;
            // Thirteen points across its case, as the eye sees it.
            let inSight = 0;
            for (const [a, b] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]]) {
              const pnt = cc.clone().addScaledVector(right, a * 0.026 * sc2).addScaledVector(up, b * 0.022 * sc2);
              const dd = pnt.clone().sub(eyeW2);
              rc.set(eyeW2, dd.clone().normalize());
              rc.far = dd.length() - 0.035 * sc2;
              if (!rc.intersectObjects(blockers, false).length) inSight++;
            }
            d2.room.mesh.material.side = THREE.FrontSide;
            // (The C-5's and Concorde's hang behind their own shipped windscreen frames and overhead, 0 of 13 before
            // this lane too: held only to being no worse.)
            const need = COMPASS_NEVER_SEEN.includes(id) ? 0 : 9;
            ok(`cockpit rooms: ${tag}: the standby compass is in plain sight from the seat (${need}+ of 13 points of it)`, inSight >= need, `${inSight} of 13`);
          }
        }
        ok(`cockpit rooms: ${tag}: comes with cockpit-deep, first, and its panes carry their own gasket (no second seal)`, !!d2.room && !!d2.room.mesh && !d2.parts['window seal'] && s2.cockpit.children.indexOf(d2.room.mesh) < s2.cockpit.children.indexOf(d2.fittings), `${d2.room ? d2.room.triangles : 0} + ${d2.triangles} triangles`);
      }
    }
  }
  if (tris.high && tris.low) ok(`cockpit rooms: ${id}: Low is less than half of High`, tris.low < tris.high * 0.5, `${tris.low} / ${tris.high}`);
}
if (!ONLY) {
  ok('cockpit rooms: airliners, light aeroplanes and fast jets were seen', seen.airliner > 10 && seen.light >= 3 && seen.jet >= 4, JSON.stringify(seen));
  // Makers differ, and so do the types that have a look of their own.
  const diff = (a, b) => ['pad', 'wall', 'rail'].some((k) => deckOf(a)[k] !== deckOf(b)[k]);
  for (const [a, b] of [['a320', 'b737'], ['a320', 'a350'], ['a320', 'a380'], ['b737', 'b787'], ['b747', 'c17'], ['an225', 'c5']]) ok(`cockpit rooms: the ${a}'s room is not the ${b}'s`, diff(a, b));
  ok('cockpit rooms: every airliner with a look of its own is in the roster', Object.keys(DECKS).every((id) => AIRCRAFT.some((t) => t.id === id)), Object.keys(DECKS).filter((id) => !AIRCRAFT.some((t) => t.id === id)).join(', '));
}

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? 'ok  ' : 'FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
