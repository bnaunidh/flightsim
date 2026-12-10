/**
 * The 360° model pass (feat/models-360), in node: what a turntable shot found, held as a rule.
 *
 *   node tests/features/models-360.mjs [--quiet]
 *
 *   BLUR DISCS  every builder of a propeller or rotor blur disc flags it userData.blurDisc, so
 *               main.js can draw the player's after the clouds (a cloud behind wiped them out):
 *               the legacy propeller, the civil builder's propeller / rotor / tail rotor, the
 *               pack helicopter's two, the pack aeroplanes' propeller disc, and the Blender
 *               helicopter the Skyhook flies as (its 'rotor_blur' material).
 *   GEAR UNDER A REAL SKIN (aircraft/real-gear.js; the owner: "the nose gear looks detached", "gear
 *               doors hang as flat slabs at wrong angles, floating free of the gear")
 *               - the downloads' own static gear is gone from every file that carried some (the A380's
 *                 twenty wheels, the 747's struts and nose doors, the 737's nose doors...), and a
 *                 second pass finds nothing more;
 *               - every leg's trunnion is in the real skin, or its housing reaches up into it;
 *               - an open wheel well has a roof (the sky showed through the wing from below);
 *               - the nose doors hang from the real belly, and go back with the skin off;
 *               - a main leg's door is narrower than its wheel; the nose has a pair of doors, not a
 *                 plate across the leg; the Meridian's side windows do not rise above its windscreen.
 *   COCKPITS, ROUND 2  every helicopter's room has a roof, walls and framed panes from the seat (rays from the
 *               eye); the Black Hawk and the Chinook sit in a flat-panel deck.
 */
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const quiet = process.argv.includes('--quiet');
let pass = 0;
let fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) pass++;
  else fail++;
  if (!cond || !quiet) console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' -- ' + detail : ''}`);
};
const count = (s, re) => (s.match(re) || []).length;

/* ---- blur discs ---- */
{
  const want = [
    ['src/aircraft/model.js', 1],
    ['src/aircraft/models/civil-build.js', 3],
    ['src/fleet/helicopter.js', 2],
    ['src/fleet/aircraft-core.js', 1],
    ['src/vehicles/blender-models.js', 1],
  ];
  for (const [file, n] of want) {
    const got = count(read(file), /userData\.blurDisc\s*=\s*true/g);
    ok(`blur discs: ${file} flags its ${n}`, got === n, `${got} flagged`);
  }
  // Every transparent disc built for a propeller or a rotor is one of those: no builder was missed.
  const src = ['src/aircraft/model.js', 'src/aircraft/models/civil-build.js', 'src/fleet/helicopter.js', 'src/fleet/aircraft-core.js'].map(read).join('\n');
  const built = count(src, /blurMaterial\(|Propeller motion disc|MainRotorBlur'|TailRotorBlur'/g) - count(src, /function blurMaterial\(|const blurMaterial = \(/g);
  const flagged = count(src, /userData\.blurDisc\s*=\s*true/g);
  ok('blur discs: as many flags as discs built', built === flagged, `${built} built, ${flagged} flagged`);
  ok('blur discs: the Blender helicopter flags the mesh that wears rotor_blur', /material\.name === 'rotor_blur'\) o\.userData\.blurDisc = true/.test(read('src/vehicles/blender-models.js')));
}

/* ---- gear under a real skin ---- */
{
  global.document = {
    createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }),
    body: { appendChild() {} },
    head: { appendChild() {} },
  };
  globalThis.window = globalThis.window || { addEventListener() {}, devicePixelRatio: 1 };
  const SRC = new URL('src/', root).href;
  const THREE = await import(SRC + 'vendor/three.module.js');
  const T = await import(SRC + 'aircraft/types.js');
  const A = await import(SRC + 'aircraft/model-adapter.js');
  const R = await import(SRC + 'aircraft/real-models.js');
  const G = await import(SRC + 'aircraft/real-gear.js');
  const PK = await import(SRC + 'aircraft/real-packed.js');
  const { parseGLB } = await import(SRC + 'vehicles/glb.js');
  const bytes = (url) => {
    const b = readFileSync(new URL(url));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
  };
  R.setRealModelLoader(bytes);
  const raw = async (id) => {
    const ab = bytes(R.realModelUrl(id));
    const u8 = new Uint8Array(ab);
    const json = new TextDecoder().decode(u8.subarray(20, 20 + new DataView(ab).getUint32(12, true)));
    const parsed = /EXT_meshopt|KHR_texture_basisu/.test(json) ? await PK.parsePacked(ab, 'test', null, 'high') : parseGLB(ab, { warn: () => {} });
    return parsed.scene.getObjectByName(id);
  };
  for (const id of Object.keys(G.LEFTOVER)) {
    const cut = G.tidyReal(id, await raw(id));
    const tpl = await R.loadRealModel(id);
    ok(`leftover gear: the ${id} file's own gear pieces are dropped`, cut > 0 && G.tidyReal(id, tpl.root) === 0, `${cut} triangles`);
  }
  const airliners = Object.keys(R.REAL_MODELS).filter((id) => !R.REAL_MODELS[id].heli && !R.REAL_MODELS[id].light);
  for (const id of airliners) {
    await R.loadRealModel(id);
    const m = A.createAircraftModel({ type: T.getAircraft(id), realModel: true });
    const rm = m.userData.realModel;
    const gear = m.userData.config && m.userData.config.gear;
    if (!rm || !rm.gear || !gear || !gear.retractable) continue;
    const tpl = await R.loadRealModel(id);
    m.userData.update(1 / 30, { gearPos: 1, onGround: true }, {});
    m.updateMatrixWorld(true);
    // Every leg: the skin's underside over its trunnion is not above it, or a housing spans the gap.
    const bad = [];
    for (const w of m.userData.parts.gear) {
      const p = new THREE.Vector3().setFromMatrixPosition(w.node.matrixWorld);
      const y = tpl.under.at(p.x, p.z);
      const mount = rm.gear.mounts.find((q) => q.leg === w.node);
      if (y !== Infinity && y - p.y > 0.05 && y - p.y < 3 && !(mount && Math.abs(mount.gap - (y - p.y)) < 0.25)) bad.push(`${w.id} ${(y - p.y).toFixed(2)} m short`);
    }
    ok(`reach: every ${id} leg meets the real skin`, bad.length === 0, bad.join(', ') || `${rm.gear.mounts.length} housings`);
    if (tpl.under.holes.length) ok(`wells: the ${id}'s ${tpl.under.holes.length} open wells have a roof`, !!rm.skin.getObjectByName('wheel wells'));
    const doors = m.getObjectByName('Nose gear doors');
    const move = doors && rm.gear.moves.find((q) => q[0] === doors);
    if (move) {
      const nose = m.userData.parts.gear.find((w) => !w.side).node;
      const belly = tpl.under.at(0.3, nose.position.z + 0.3);
      ok(`nose doors: the ${id}'s hang from the real belly`, doors.position.y === move[2].y && (belly === Infinity || Math.abs(nose.position.y + doors.position.y - belly) < 0.25), `${(nose.position.y + doors.position.y).toFixed(2)} against ${belly.toFixed(2)}`);
      try { m.userData.damagePart('leftWing', 0.4, 'bendWing'); } catch (e) { /* the hook ran first */ }
      ok(`nose doors: ...and from the procedural one with the skin off`, doors.position.y === move[1].y);
    }
  }
  /*
   * "weird wheels" (the owner, 2026-12-08, on foot under the C-5: most tyres bright white, the bogies
   * hanging under thin struts). Three things:
   *   - a wheel's colours are in its vertices: with one ring at the rim, the hub's grey ran out across
   *     the whole sidewall, and a wheel seen side-on was a pale disc;
   *   - a PARKED aeroplane is baked (world/airport-kit.js), and the bake painted every wheel in its
   *     material's colour, which is white;
   *   - the C-5 file has no gear pods: the game's wheels hung a metre under a smooth hull.
   */
  {
    const K = await import(SRC + 'world/airport-kit.js');
    const lum = (c, i) => (c.getX(i) + c.getY(i) + c.getZ(i)) / 3;
    for (const id of ['c5', 'an225', 'belugaxl', 'dreamlifter', 'a380', 'b747', 'b737']) {
      // Flown: every triangle of a tyre past its rim is rubber.
      const m = A.createAircraftModel({ type: T.getAircraft(id), realModel: false });
      m.userData.update(1 / 30, { gearPos: 1, onGround: true }, {});
      let pale = 0;
      let wheels = 0;
      let white = 0;
      m.traverse((o) => {
        if (!o.isInstancedMesh || !/tyres/i.test(o.name)) return;
        wheels += o.count;
        if (!o.material.vertexColors || !o.geometry.attributes.color) white++;
        const g = o.geometry;
        const [pos, col, ix] = [g.attributes.position, g.attributes.color, g.index.array];
        g.computeBoundingBox();
        const r = g.boundingBox.max.y;
        for (let t = 0; t + 2 < ix.length; t += 3) {
          const tri = [ix[t], ix[t + 1], ix[t + 2]];
          // (the axle is along x: a corner's radius is in y and z)
          const far = Math.max(...tri.map((i) => Math.hypot(pos.getY(i), pos.getZ(i))));
          if (far > r * 0.6 && tri.some((i) => lum(col, i) > 0.05)) pale++;
        }
      });
      ok(`tyres: the ${id}'s ${wheels} wheels are rubber from the rim out (not the hub's grey across the sidewall)`, wheels > 0 && !white && pale === 0, `${pale} pale sidewall triangles`);
      // Parked: the bake keeps the rubber. The tread is the lowest thing on the aeroplane.
      const bake = K.bakeModel(m);
      const plain = bake.parts.find((q) => q.plain);
      const [pp, pc] = [plain.geometry.attributes.position, plain.geometry.attributes.color];
      let low = Infinity;
      for (let i = 0; i < pp.count; i++) low = Math.min(low, pp.getY(i));
      let [tread, bright] = [0, 0];
      for (let i = 0; i < pp.count; i++) {
        if (pp.getY(i) > low + 0.04) continue;
        tread++;
        if (lum(pc, i) > 0.05) bright++;
      }
      ok(`tyres: a parked ${id} stands on dark rubber (the bake keeps a wheel's own colours)`, tread > 0 && bright === 0, `${bright} of ${tread} tread corners pale`);
    }
    // The C-5's pods: there (in the skin; on the game's own hull, which a parked one is baked from), and
    // every main wheel's top is up inside one.
    await R.loadRealModel('c5');
    const seated = (m, pods) => {
      let [n, out, worst] = [0, 0, 0];
      if (!pods) return { n, out, worst };
      m.updateMatrixWorld(true);
      const pp = pods.geometry.attributes.position;
      const inst = new THREE.Matrix4();
      const c = new THREE.Vector3();
      const v = new THREE.Vector3();
      const at = [];
      for (let i = 0; i < pp.count; i++) at.push(v.fromBufferAttribute(pp, i).applyMatrix4(pods.matrixWorld).toArray());
      m.traverse((o) => {
        if (!o.isInstancedMesh || !/bogie tyres/.test(o.name)) return;
        o.geometry.computeBoundingBox();
        const r = o.geometry.boundingBox.max.y;
        for (let k = 0; k < o.count; k++) {
          o.getMatrixAt(k, inst);
          c.setFromMatrixPosition(inst.premultiply(o.matrixWorld));
          // The pod's underside over this wheel.
          let under = Infinity;
          for (const q of at) if (Math.abs(q[0] - c.x) < 0.25 && Math.abs(q[2] - c.z) < 0.45) under = Math.min(under, q[1]);
          n++;
          const gap = under - (c.y + r);
          if (!(gap < 0.03)) out++;
          if (gap > worst) worst = gap;
        }
      });
      return { n, out, worst };
    };
    const m = A.createAircraftModel({ type: T.getAircraft('c5'), realModel: true });
    m.userData.update(1 / 30, { gearPos: 1, onGround: true }, {});
    const rm = m.userData.realModel;
    const pods = rm && rm.gear && rm.gear.pods;
    const sr = seated(m, pods);
    ok("gear pods: the C-5's 24 main wheels sit up in its pods (no strut showing over a tyre)", !!pods && pods.parent === rm.skin && sr.n === 24 && sr.out === 0, pods ? `${sr.n} wheels, ${sr.out} below a pod, worst gap ${sr.worst.toFixed(2)} m` : 'no pods');
    // (Its own hull's parts are merged by material: looked for by ray. From just inside a tyre's top, straight
    // down: the pod's underside, a hand's breadth below -- or, with no pod round the wheel, nothing.)
    R.setRealModels(false);
    const own = A.createAircraftModel({ type: T.getAircraft('c5') });
    R.setRealModels(true);
    own.userData.update(1 / 30, { gearPos: 1, onGround: true }, {});
    own.updateMatrixWorld(true);
    const hull = own.getObjectByName('Cabin and centre fuselage').children.filter((q) => q.isMesh && !q.isInstancedMesh);
    for (const q of hull) for (const mt of [].concat(q.material)) mt.side = THREE.DoubleSide;
    const ray = new THREE.Raycaster();
    ray.layers.enableAll();
    const inst = new THREE.Matrix4();
    const c = new THREE.Vector3();
    let [n, bare] = [0, 0];
    own.traverse((o) => {
      if (!o.isInstancedMesh || !/bogie tyres/.test(o.name)) return;
      o.geometry.computeBoundingBox();
      const r = o.geometry.boundingBox.max.y;
      for (let k = 0; k < o.count; k++) {
        o.getMatrixAt(k, inst);
        c.setFromMatrixPosition(inst.premultiply(o.matrixWorld));
        c.y += r - 0.02;
        ray.set(c, new THREE.Vector3(0, -1, 0));
        ray.far = 0.4;
        n++;
        if (!ray.intersectObjects(hull, false).length) bare++;
      }
    });
    ok("gear pods: ...and in the game's own hull's (a parked C-5 is baked from it)", n === 24 && bare === 0, `${n} wheels, ${bare} with no pod round the top of the tyre`);
    const strays = [];
    const tplC5 = await R.loadRealModel('c5');
    for (const o of [tplC5.root.getObjectByName('skin_l'), tplC5.root.getObjectByName('skin_r')]) {
      o.traverse((q) => {
        if (!q.isMesh) return;
        const [pos, ix] = [q.geometry.attributes.position, q.geometry.index.array];
        for (let t = 0; t < ix.length; t++) if (pos.getY(ix[t]) < -3.5 && Math.abs(pos.getZ(ix[t]) + 19.4) < 1) strays.push(pos.getY(ix[t]));
      });
    }
    ok("leftover gear: nothing of the C-5 file's nose leg hangs under its chin", strays.length === 0, `${strays.length} corners below the belly`);
  }
  {
    // The doors' shapes (fleet/extra/airliners.js refitLeg, models/civil-details.js oleoLeg).
    R.setRealModels(false);
    const m = A.createAircraftModel({ type: T.getAircraft('b737') });
    const main = m.userData.parts.gear.find((w) => w.side > 0);
    const door = main.node.children.find((c) => c.name === 'Gear leg door');
    door.geometry.computeBoundingBox();
    const dz = door.geometry.boundingBox.max.z - door.geometry.boundingBox.min.z;
    ok('doors: a main leg door is narrower than its wheel', dz < main.radius * 2 * 0.6, `${dz.toFixed(2)} m against a ${(main.radius * 2).toFixed(2)} m wheel`);
    ok('doors: the nose leg has a pair of doors on the belly', !!m.getObjectByName('Nose gear doors'));
    const mer = A.createAircraftModel({ type: T.getAircraft('meridian') });
    const top = (name) => Math.max(...mer.userData.flightDeck.panes.filter((q) => q.name.startsWith(name)).flatMap((q) => q.corners.map((c) => c[1])));
    ok("windscreen: the Meridian's side windows do not rise above its windscreen (dark ears over the frame)", top('Side window') - top('Windscreen') < 0.08 && top('Rear side window') - top('Windscreen') < 0.08,
      `${top('Windscreen').toFixed(2)} / ${top('Side window').toFixed(2)} / ${top('Rear side window').toFixed(2)} m`);
    R.setRealModels(true);
  }
}

/* ---- Air Massimo's cockpit (the owner: "what in the-") ---- */
{
  const jet = read('src/aircraft/cockpit/jet.js');
  // Round 3 (the owner's second shot: a dark coaming slab, a chunky HUD frame on a box, a red arc on the nose).
  ok("racer cockpit: the coaming ends a hand's span ahead of the panel (it ran 1.5 m to the canopy's point: a slab), and sits low", /if \(C\.racer\) zMeet = Math\.max\(zMeet, zPanel - 0\.24\)/.test(jet) && /const yGlare = E\.y - \(C\.racer \? 0\.25 : 0\.2\)/.test(jet));
  ok('racer cockpit: a dark tub and a matt black coaming, not white walls', /massimo: \{[^\n]*trim: '#2b2e33'/.test(jet) && /M\.glare\.color\.multiplyScalar\(C\.racer \? 0\.4 : 0\.6\)/.test(jet));
  ok('racer cockpit: slim sill rails, and no arch on the nose (the red hoop under the HUD)', /C\.racer \? 0\.013 : 0\.022/.test(jet) && !/'windscreen arch'\)/.test(jet));
  ok('racer cockpit: a frameless combiner on a low projector (no posts, no box of keys), a crowned hood', /if \(!hmd && C\.racer\) racerHud\(/.test(jet) && /function racerHud\(/.test(jet) && /function racerCoaming\(/.test(jet));
  ok('racer cockpit: no key box under the HUD, no loose boxes on the deck behind the seat', /if \(!C\.racer\) part\(group, new THREE\.PlaneGeometry\(0\.15, keysH\)/.test(jet) && (jet.match(/if \(!C\.racer\) part\(group, (roundedBox|new THREE\.CylinderGeometry)/g) || []).length === 3);
  ok('jet cockpits: the gear handle ends in a small dark wheel, not a white ball', /CylinderGeometry\(0\.012, 0\.012, 0\.014, 14\), M\.rubber/.test(jet));
  ok("racer cockpit: nothing hung off the slim HUD's posts", /hudMesh && cp\.userData\.family !== 'racer'/.test(read('src/features/cockpit-deep/fittings.js')));
  const pilot = read('src/features/cockpit-plus/pilot.js');
  ok('pilot: racing and helicopter gloves are not black (a black hand on a black grip was a blob)', /racer: \{[^\n]*hand: '#c4c7cc'/.test(pilot) && /heli: \{[^\n]*hand: '#3d4038'/.test(pilot));
  ok('pilot: a wide throttle grip is held over its head, across the cockpit', /s\.x > 0\.055 && s\.x >= s\.z/.test(pilot));
  ok('pack tyres are rounder (14 sides, not 12: the A-10 stays under its 2,500 triangles)', /CylinderGeometry\(r,r,r\*\.48,14\)/.test(read('src/fleet/aircraft-core.js')));
}

/* ---- real skins the second sweep found broken ---- */
{
  const rm = read('src/aircraft/real-models.js');
  ok("737: its windscreen is its own glass, no panes painted over it (dark polygons above the windscreen frame)", /b737: \{[^\n]*ownDeckGlass: true/.test(rm));
  ok("F-22: the game's own canopy stays over the download's open tub", /f22: \{[^\n]*keep: \/afterburner\|cockpit glazing\/i/.test(rm));
  ok("Marine One: the download (a Merlin in another air force's lettering, its rotor on stilts) is not worn", /vh3d: \{[^\n]*off: true/.test(rm) && /REAL_MODELS\[id\]\.off \|\|/.test(rm));
}

/* ---- cockpits, round 2: the rooms are rooms (the owner: "so many 3d model fixes") ---- */
{
  const cx2d = () => new Proxy({ measureText: (t) => ({ width: String(t).length * 6 }), roundRect: () => {} }, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) })), set: () => true });
  global.document.createElement = () => {
    const c = cx2d();
    return { getContext: () => c, width: 0, height: 0, style: {} };
  };
  const SRC = new URL('src/', root).href;
  const THREE = await import(SRC + 'vendor/three.module.js');
  const { getAircraft } = await import(SRC + 'aircraft/types.js');
  const adapter = await import(SRC + 'aircraft/model-adapter.js');
  const { schemeFor } = await import(SRC + 'aircraft/liveries.js');
  const CP = await import(SRC + 'aircraft/cockpit.js');
  const { TRAINER_EYE } = await import(SRC + 'aircraft/cockpit/common.js');
  const { plus } = await import(SRC + 'features/cockpit-plus/index.js');
  const seated = (id, low = false) => {
    const type = getAircraft(id);
    const S = type.shape;
    const model = adapter.createAircraftModel({ type, livery: schemeFor(type, 'house') });
    const cockpit = CP.createCockpit({ type, model });
    const k = model.userData.fleetBridge ? 1 : S.scale;
    const eye = adapter.eyeFor(model, [S.eye[0] * S.scale, S.eye[1] * S.scale, S.eye[2] * S.scale]);
    cockpit.scale.setScalar(1 / k);
    cockpit.position.set((eye[0] - TRAINER_EYE[0]) / k, (eye[1] - TRAINER_EYE[1]) / k, (eye[2] - TRAINER_EYE[2]) / k);
    model.add(cockpit);
    plus(cockpit, null, { low });
    model.updateMatrixWorld(true);
    const solids = [];
    let tris = 0;
    cockpit.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!o.isSkinnedMesh && o.visible && !(m && m.transparent && m.opacity < 0.5)) solids.push(o);
    });
    const E = cockpit.localToWorld(new THREE.Vector3(...TRAINER_EYE));
    const q = model.getWorldQuaternion(new THREE.Quaternion());
    const rc = new THREE.Raycaster();
    rc.near = 0.02;
    rc.far = 12;
    /** What the eye sees `yaw` degrees to the left and `pitch` up: the first solid of the room, or null for the outside. */
    const look = (yaw, pitch) => {
      const d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler((pitch * Math.PI) / 180, (yaw * Math.PI) / 180, 0, 'YXZ')).applyQuaternion(q);
      rc.set(E, d);
      const h = rc.intersectObjects(solids, false)[0];
      return h ? { name: h.object.name || 'part', d: h.distance } : null;
    };
    /** The share of a fan of looks that end on the room. */
    const closed = (looks) => looks.filter(([y, p]) => look(y, p)).length / looks.length;
    return { cockpit, ud: cockpit.userData, look, closed, tris: Math.round(tris) };
  };
  const fan = (yaws, pitches) => yaws.flatMap((y) => pitches.map((p) => [y, p]));
  /* Helicopters: a roof over the head, walls beside the legs, and the view ahead still open. */
  for (const id of ['harrier', 'bell407', 'h145', 'r44', 'aw139', 'uh60', 'ch47', 'ah64', 'vh3d']) {
    const s = seated(id);
    const tandem = !!(s.ud.character && s.ud.character.tandem);
    // (The Black Hawk has a window over each pilot's head: its roof is the strip between them, where the overhead console hangs.)
    const up = id === 'uh60' ? s.closed(fan([-90], [40, 45, 50])) : s.closed(fan([-25, 0, 25], [80, 90]));
    // (The Apache's roof is flat glass in a frame: its roof is the frame's rails, checked below.)
    if (!tandem) ok(`heli room: ${id} has a roof over the pilot's head (it was open sky)`, up === 1, `${Math.round(up * 100)}% of straight up is roof`);
    // (A light helicopter's doors are glass to the knee; the service machines' walls come up to the elbow.)
    const deck = id === 'uh60' || id === 'ch47';
    // (Abeam and aft of it: ahead of the feet are the chin windows.)
    const legs = deck || tandem ? fan([70, 90, 110, -70, -90, -110], [-45, -55]) : fan([90, 110, -90, -110], [-70, -78]);
    const beside = s.closed(legs);
    ok(`heli room: ${id} has walls beside the pilot's legs (the pad showed beside the thighs)`, beside === 1, `${Math.round(beside * 100)}%`);
    ok(`heli room: ${id} the view ahead is the outside`, !s.look(0, 0) && !s.look(0, 6), JSON.stringify(s.look(0, 0)));
    const frames = s.ud.shell.meshes.frame.geometry.attributes.position.count / 3;
    ok(`heli room: ${id} every pane is in a frame`, frames > 300 && s.ud.shell.openings.length >= (tandem ? 6 : 4), `${frames} frame triangles, ${s.ud.shell.openings.length} panes`);
    if (deck) {
      const names = s.ud.shell.openings.map((o) => `${o.from}>${o.to}`);
      ok(`heli room: ${id} is a flat-panel deck: a centre pane and two mains between posts, quarter lights, door glass, chin windows`, s.ud.glazing.source === 'deck' && ['top>pA', 'pB>cA', 'cB>sill', 'chT>chB'].every((n) => names.includes(n)), names.join(' '));
      // The header is ahead of and above the eyes, the door post beside them: the windscreen is not over the head.
      ok(`heli room: ${id} the windscreen ends at a header ahead of the eyes`, !!s.look(0, 50) && !s.look(0, 25), `${JSON.stringify(s.look(0, 50))}`);
      ok(`heli room: ${id} both pilots have their screens (the far side of the panel was bare)`, s.ud.panel.group.children.filter((c) => c.userData.display).length === 2 * s.ud.displays.filter((d) => /PFD|ND/.test(d.name)).length + s.ud.displays.length - 2);
    }
    if (tandem) ok(`heli room: ${id} sits in a framed canopy with a sill at the elbow`, !!s.look(90, -45) && !s.look(90, 5) && !s.look(-90, 5) && !!s.look(-90, -45));
    const lo = seated(id, true);
    ok(`heli room: ${id} on Low is the same room inside a sane triangle count`, lo.closed(legs) === 1 && lo.tris < 45000, `${lo.tris} triangles (High ${s.tris})`);
  }
  /* The Nightjar: a roof ahead of the head, and flown like a fighter. */
  {
    const s = seated('nightjar');
    ok('nightjar: the headliner comes forward inside the glass to a brow (it read as open-topped: two posts and sky)', !!s.look(0, 45) && !!s.look(20, 50) && !s.look(0, 8) && !s.look(0, 20), JSON.stringify([s.look(0, 45), s.look(0, 20)]));
    const lv = s.ud.controls.levers.map((l) => l.position.x - s.ud.eye.x);
    ok('nightjar: four throttles at the left hand of each seat (they were only in the middle)', lv.length === 8 && lv.filter((x) => x < -0.2).length === 4 && s.ud.stickHand === 'right', lv.map((x) => x.toFixed(2)).join(' '));
    const st = s.ud.controls.sticks[0];
    ok('nightjar: the stick is between the knees, clear of the panel', s.ud.eye.z - st.position.z < 0.34 && st.position.z - s.ud.panel.group.position.z > 0.15, `${(s.ud.eye.z - st.position.z).toFixed(2)} m ahead of the eye`);
    const pick = (await import(SRC + 'features/cockpit-plus/pilot.js')).pickControls(s.cockpit, 'jet');
    ok('nightjar: the right hand flies, the left is on the throttles', !!pick.right && /stick/.test(pick.right.o.name) && !!pick.left && !!pick.left.group && pick.left.group.every((l) => l.position.x < s.ud.eye.x - 0.2));
  }
  /* Fast jets. */
  {
    const jet = read('src/aircraft/cockpit/jet.js');
    ok('vanguard: a paint band round the fuselage at the cockpit is not drawn from the seat (thin black lines in mid-air either side of the sill)', /\/accent\/i\.test\(\(o\.material && o\.material\.name\) \|\| ''\)/.test(jet) && /cut\.hidden\.push\(o\)/.test(jet));
    const a10 = seated('a10');
    ok('a10: the windscreen has its arch (no bow or frame at all)', Array.isArray(a10.ud.bow) && a10.ud.bow.length > 10 && !a10.look(14, 4));
    for (const id of ['vanguard', 'osprey', 'f22', 'f35b', 'fa18', 'a10']) {
      const j = seated(id);
      const tub = j.closed(fan([90, -90, 70, -70], [-50, -65]));
      ok(`jet room: ${id} tub walls up to the sills, a seat behind, the view ahead open`, tub === 1 && !!j.look(180, -35) && !j.look(14, 4), `${Math.round(tub * 100)}% tub, behind ${JSON.stringify(j.look(180, -35))}, ahead ${JSON.stringify(j.look(14, 4))}`);
    }
  }
  /* Flight decks. */
  for (const id of ['b747', 'af1', 'b787', 'b777', 'a350', 'concorde', 'a320', 'meridian']) {
    const s = seated(id);
    const names = [];
    s.cockpit.traverse((o) => names.push(o.name));
    ok(`flight deck: ${id} has no loose sun visor (a grey panel in the sky beyond the far window; over the Concorde's roof)`, !names.includes('sun visor'));
    const grabs = (s.ud.deep && s.ud.deep.parts && s.ud.deep.parts['grab handle']) || 0;
    if (id === 'concorde') ok('flight deck: concorde has no grab handle hung in its roof window (one stays, on the header)', grabs <= 1, `${grabs}`);
    if (id === 'b747' || id === 'af1') {
      const thrust = [];
      s.cockpit.traverse((o) => o.name === 'thrust lever' && thrust.push(o));
      ok(`flight deck: ${id} four thrust levers on the pedestal, six screens and more, an overhead panel, glass each side`, thrust.length >= 4 && s.ud.displays.length >= 6 && names.includes('overhead panel') && !s.look(75, 0) && !s.look(-75, 0) && !!s.look(0, 75), `${thrust.length} levers, ${s.ud.displays.length} screens`);
    }
  }
  ok('flight deck: the side console is a dark top on a set-back plinth, not one grey box to the floor (the blank board by the seat)', /roundedBox\(conHalf \* 2, 0\.07, 0\.95, 0\.02\), M\.panel/.test(read('src/aircraft/cockpit/flightdeck.js')) && /'side console plinth'/.test(read('src/aircraft/cockpit/flightdeck.js')));
}

/* ---- real skins, round 2: the belly, the Q400's windows, the Beluga's chin, the C-5's windscreen, the long reach ---- */
{
  const SRC = new URL('src/', root).href;
  const THREE = await import(SRC + 'vendor/three.module.js');
  const T = await import(SRC + 'aircraft/types.js');
  const A = await import(SRC + 'aircraft/model-adapter.js');
  const R = await import(SRC + 'aircraft/real-models.js');
  R.setRealModels(true);
  const roleOf = (o, top) => (o.parent && o.parent !== top ? o.parent.name : o.name);
  const dressed = async (id) => {
    const tpl = await R.loadRealModel(id);
    const m = A.createAircraftModel({ type: T.getAircraft(id), realModel: true });
    return { tpl, m, P: m.userData.realPaint, rm: m.userData.realModel };
  };
  /* The belly: no wing-painted triangle under the body's waist reaches inboard of the body's line (it was a saw-tooth of wing grey across a coloured belly). */
  for (const id of ['b737', 'b747', 'a320']) {
    const { tpl, P } = await dressed(id);
    const h = P.hull;
    let teeth = 0;
    tpl.root.traverse((o) => {
      if (!o.isMesh || roleOf(o, tpl.root) !== 'wing') return;
      const p = o.geometry.attributes.position;
      const idx = o.geometry.index;
      for (let t = 0; t < idx.count; t += 3) {
        const v = [0, 1, 2].map((k) => idx.getX(t + k));
        const z = v.reduce((a, i) => a + p.getZ(i), 0) / 3;
        const y = v.reduce((a, i) => a + p.getY(i), 0) / 3;
        if (z < h.zMin || z > h.zMax) continue;
        const sec = h.section(z);
        if (y > sec.yc) continue;
        // (the body's line: 1.3 x its half-width + 0.2 m, or more; a wing triangle wholly or partly inside the half-width itself is a tooth)
        if (v.some((i) => Math.abs(p.getX(i)) < sec.w * 0.98)) teeth++;
      }
    });
    ok(`belly: no wing-painted tooth under the ${id}'s body`, teeth === 0, `${teeth} triangles`);
  }
  /* The Q400: its cabin windows are holes in the download; lined 2 cm under the skin, never outside it, in the skin's paint. */
  {
    const { tpl } = await dressed('q400');
    const skins = [];
    const liners = [];
    tpl.root.traverse((o) => {
      if (!o.isMesh) return;
      const r = roleOf(o, tpl.root);
      if (/^skin_|glass/.test(r)) (o.userData.liner ? liners : skins).push(o);
    });
    const mats = skins.map((o) => [o, o.material]);
    for (const o of skins) o.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    tpl.root.updateMatrixWorld(true);
    const rc = new THREE.Raycaster();
    let out = 0;
    let n = 0;
    for (const l of liners) {
      const q = l.geometry.attributes.position;
      for (let i = 0; i < q.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(q, i);
        rc.set(new THREE.Vector3(0, p.y, p.z), new THREE.Vector3(Math.sign(p.x), 0, 0));
        const hit = rc.intersectObjects(skins, false).filter((x) => x.distance > 0.3).pop();
        n++;
        if (hit && Math.abs(p.x) > hit.distance + 0.002) out++;
      }
    }
    for (const [o, m] of mats) o.material = m;
    ok('Q400 windows: the cabin wall is lined behind its window holes, both sides, in the skin paint', liners.length === 2 && liners.every((l) => l.geometry.attributes.uv && (l.name === 'skin_l' || l.name === 'skin_r')), `${liners.length} liners`);
    ok('Q400 windows: the liner never stands outside the real skin (2 cm under it)', n > 1000 && out === 0, `${out} of ${n} corners outside`);
    ok("Q400 windscreen: its own glass, the game's panes not painted over it (dark shards above the frame)", R.REAL_MODELS.q400.ownDeckGlass === true);
    const roofs = [];
    const { rm } = await dressed('q400');
    rm.skin.traverse((o) => o.name === 'wheel wells' && roofs.push(o));
    const zmin = Math.min(...roofs.map((o) => (o.geometry.computeBoundingBox(), o.geometry.boundingBox.min.z)));
    ok("Q400 radome: no well roof ahead of the nose bay (its upturned chin was a 'well'; the roof stuck out as black blades)", roofs.length === 1 && zmin > -14.6, `roof from z ${zmin.toFixed(2)}`);
  }
  /* The Beluga's chin: the cut-away is closed with a patch of the skin's paint, a dark well only round the nose leg. */
  {
    const { tpl, rm } = await dressed('belugaxl');
    const big = tpl.under.holes.filter((h) => h.big);
    const patch = rm.skin.getObjectByName('belly patch');
    ok("Beluga chin: the cut-away chin is found (it reached the grid's edge and was never closed)", big.length === 1 && big[0].cells.length * 0.01 > 8, `${big.map((h) => (h.cells.length * 0.01).toFixed(1) + ' m2')}`);
    ok('Beluga chin: closed in the skin paint, a well only round the nose leg', !!patch && patch.material.name === 'Real_livery' && !!patch.geometry.attributes.uv && !!rm.skin.getObjectByName('wheel wells'));
    for (const id of ['b737', 'b747', 'a320', 'q400', 'c5']) {
      const d = await dressed(id);
      ok(`cut-outs: the ${id} has no skin patch (only a far bigger cut-out than a well is one)`, !d.rm.skin.getObjectByName('belly patch'));
    }
  }
  /* The C-5: the flight deck's panes go onto its real nose (they lay above it: a black slit, no windscreen). */
  {
    const { tpl, P } = await dressed('c5');
    const dz = R.REAL_MODELS.c5.deckAt;
    // The crown: straight down onto the skin at the centreline.
    const sk = [];
    tpl.root.traverse((o) => o.isMesh && /^skin_/.test(roleOf(o, tpl.root)) && sk.push(o));
    const keep = sk.map((o) => o.material);
    for (const o of sk) o.material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    tpl.root.updateMatrixWorld(true);
    const rc = new THREE.Raycaster();
    const top = (z) => {
      rc.set(new THREE.Vector3(0.05, 30, z), new THREE.Vector3(0, -1, 0));
      const h = rc.intersectObjects(sk, false)[0];
      return h ? 30 - h.distance : -Infinity;
    };
    const corners = P.panes.filter((q) => q.side === 'right').flatMap((q) => q.corners);
    const off = corners.map(([, y, z]) => y - top(z + dz)).filter((d) => d > 0.05);
    const before = corners.filter(([, y, z]) => y - top(z) > 0.05).length;
    sk.forEach((o, i) => (o.material = keep[i]));
    ok('C-5 windscreen: unshifted, most of its corners lay above the real nose (the slit)', before >= corners.length / 2, `${before} of ${corners.length}`);
    ok('C-5 windscreen: the pane corners land on the real nose', dz > 1 && off.length <= 3 && off.every((d) => d < 0.2), `${off.length} corners above the crown, by ${off.map((d) => d.toFixed(2))}`);
  }
  /* The long reach: a centre stick in reach (C-17, B-1B); no grip on any deck pulls the shoulder off the body. */
  {
    const cx2d = () => new Proxy({ measureText: (t) => ({ width: String(t).length * 6 }), roundRect: () => {} }, { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) })), set: () => true });
    global.document.createElement = () => {
      const c = cx2d();
      return { getContext: () => c, width: 0, height: 0, style: {} };
    };
    const CP = await import(SRC + 'aircraft/cockpit.js');
    const { plus } = await import(SRC + 'features/cockpit-plus/index.js');
    const { schemeFor } = await import(SRC + 'aircraft/liveries.js');
    const worst = [];
    for (const t of T.AIRCRAFT) {
      if (t.id === 'tpose') continue;
      const model = A.createAircraftModel({ type: t, livery: schemeFor(t, 'house') });
      const cockpit = CP.createCockpit({ type: t, model });
      const made = plus(cockpit, null, {});
      if (!made.pilot) continue;
      made.pilot.update(0);
      for (const hnd of made.pilot.hands) if ((hnd.lean || 0) > 0.05) worst.push(`${t.id} ${hnd.side < 0 ? 'L' : 'R'} ${hnd.lean.toFixed(2)}`);
      if (t.id === 'c17' || t.id === 'b1b') {
        const st = cockpit.userData.controls.sticks[0];
        const E = cockpit.userData.eye;
        ok(`reach: the ${t.id}'s centre stick stands where a fighter's does (from the floor it was out of reach)`, st.position.y > E.y - 0.85 && E.z - st.position.z < 0.45, `${(st.position.y - E.y).toFixed(2)} below, ${(E.z - st.position.z).toFixed(2)} ahead`);
      }
    }
    ok('reach: no hand pulls its shoulder more than 5 cm off the body (a short sleeve in mid-view, a cut cone over the pedestal)', worst.length === 0, worst.join(', '));
  }
}

console.log(`${pass}/${pass + fail} passed`);
process.exit(fail ? 1 : 0);
