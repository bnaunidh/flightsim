/**
 * features/cockpit-deep (the owner, 2026-11-17: "make better cockpits"), headless,
 * on every cockpit in the roster:
 *
 *   - every room but T-Pose Harrison's gets its fittings, as ONE mesh (one draw),
 *     inside its triangle budget on High and on Low
 *   - each family has the fittings its kind of room has (an airliner its standby
 *     compass, grab handles, eye-reference beads and master warning caps; a light
 *     aeroplane its headset and door handles; a jet its indexer; a helicopter its
 *     overhead levers)
 *   - nothing is in the pilot's face, in front of a screen, or in the view ahead
 *     (but for a seal on a frame that is itself in the view)
 *   - every fitting is inside the room
 *   - the switches stand ON their sheet, on the pilot's side of it, where the print
 *     has them: the spots are checked against what the painters actually draw
 *     (kit.js switchPanelMaterial, art.js paintOverhead / paintPedestal)
 *   - the window light is baked into every surface that is drawn with it, no
 *     surface is left black, and restore() puts the room back
 *   - the padded sidewall's print is the right way up, and reads the right way
 *     round on both walls
 */
const calls = [];
let record = false;
const ctx = () =>
  new Proxy(
    { measureText: (t) => ({ width: String(t).length * 6 }), roundRect: () => {} },
    {
      get: (o, k) =>
        k in o
          ? o[k]
          : (...a) => {
              if (record) calls.push([k, ...a]);
              return { addColorStop() {}, data: new Uint8ClampedArray(4) };
            },
      set: () => true,
    }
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
const KIT = await import(SRC + 'aircraft/cockpit/kit.js');
const { TRAINER_EYE } = await import(SRC + 'aircraft/cockpit/common.js');
const { deep, DEEP } = await import(SRC + 'features/cockpit-deep/index.js');
const { BAKE } = await import(SRC + 'features/cockpit-deep/bake.js');
const { gridSpots, standOn } = await import(SRC + 'features/cockpit-deep/switchgear.js');
const { Parts, sheetOf } = await import(SRC + 'features/cockpit-deep/parts.js');
const ART = await import(SRC + 'features/cockpit-dress/art.js');
const { plus } = await import(SRC + 'features/cockpit-plus/index.js');

const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail) });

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

function draws(root) {
  let n = 0;
  root.traverseVisible((o) => {
    if (o.isMesh && o.layers.mask & 1) n++;
  });
  return n;
}

/** The room's own box, in its frame (every solid part drawn). */
function roomBox(cp, skip) {
  cp.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert();
  const box = new THREE.Box3();
  const m = new THREE.Matrix4();
  cp.traverse((o) => {
    if (!o.isMesh || o === skip || !o.geometry.attributes.position || !(o.layers.mask & 1)) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    box.union(o.geometry.boundingBox.clone().applyMatrix4(m.multiplyMatrices(inv, o.matrixWorld)));
  });
  return box;
}

const WANT = {
  airliner: ['compass', 'eye reference', 'grab handle', 'master warning'],
  light: ['headset', 'door handle'],
  jet: ['AoA indexer'],
  heli: ['overhead levers'],
};
// A room that has no place for one (looked at, each of them): the reason.
const EXCUSED = {
  // The Nightjar's is a flight deck built by jet.js: no HUD combiner to hang an indexer on.
  nightjar: ['AoA indexer'],
  // The F-35's head-up picture is in the helmet: no combiner either.
  f35b: ['AoA indexer'],
  // The SR-71 never had a head-up display (round 3 took the Hornet's off it): no combiner to hang one on.
  sr71: ['AoA indexer'],
  seaghost: ['AoA indexer'],
  // The Lancer's windscreen runs up to its roof glass: nothing behind a handle there to bolt it to (it hung in the sky).
  b1b: ['grab handle'],
  // The Apache's front seat is under its own canopy: no overhead console.
  ah64: ['overhead levers'],
};

// Which maker's kit each airliner gets (decks.js makerOf): everything else in its family gets the family's.
const KIT_OF = {
  a320: 'airbus', a321: 'airbus', a350: 'airbus', a380: 'airbus', belugaxl: 'airbus',
  b737: 'boeing', b747: 'boeing', b777: 'boeing', b787: 'boeing', dreamlifter: 'boeing', af1: 'boeing', meridian: 'boeing',
};
// The Nightjar's is a flight deck jet.js builds on sticks and thrust levers: a stick head, no throttle grip.
const NO_THROTTLE = [];
// What may be seen against the glass: it hangs in the view by design.
const IN_THE_GLASS = ['compass', 'eye reference', 'grab handle', 'headset', 'AoA indexer', 'coaming rail', 'window handle', 'window latch', 'coaming', 'overhead levers', 'canopy lock', 'mask hose', 'door handle'];

const E = new THREE.Vector3(...TRAINER_EYE);
const rc = new THREE.Raycaster();
const SEAL_DIRS = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1], [0.7, 0.7, 0], [-0.7, 0.7, 0], [0.7, -0.7, 0], [-0.7, -0.7, 0], [0, 0.7, 0.7], [0, -0.7, 0.7], [0, 0.7, -0.7], [0, -0.7, -0.7]].map((d) => new THREE.Vector3(...d).normalize());
/** How many of `mesh`'s pane seals have nothing solid within 9 cm of them, and how many there are. */
function looseSeals(cp, mesh, solids) {
  let loose = 0;
  let seals = 0;
  const P = mesh.geometry.attributes.position;
  const c = new THREE.Vector3();
  const v = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  for (const r of mesh.userData.ranges) {
    if (r.name !== 'window seal') continue;
    // (Each seal is a box: 36 vertices.)
    for (let i = r.start; i < r.start + r.count; i += 36) {
      c.set(0, 0, 0);
      for (let k = 0; k < 36; k++) c.add(v.fromBufferAttribute(P, i + k));
      c.divideScalar(36).applyMatrix4(cp.matrixWorld);
      seals++;
      let held = false;
      for (const dir of SEAL_DIRS) {
        ray.set(c, dir);
        ray.far = 0.09;
        if (ray.intersectObjects(solids, false).length) {
          held = true;
          break;
        }
      }
      if (!held) loose++;
    }
  }
  return [loose, seals];
}
const solidsOf = (cp, skip) => {
  const out = [];
  cp.traverse((o) => {
    if (o.isMesh && o !== skip && !o.isSkinnedMesh && o.layers.mask & 1 && o.material && !o.material.transparent && !o.userData.display) out.push(o);
  });
  return out;
};
const families = {};
for (const t of AIRCRAFT) {
  const id = t.id;
  for (const low of [false, true]) {
    const tag = `${id}${low ? ' (Low)' : ''}`;
    let s;
    try {
      s = seated(id);
    } catch (e) {
      ok(`cockpit deep: ${tag} builds`, false, e.message);
      continue;
    }
    const cp = s.cockpit;
    const fam = cp.userData.family;
    const before = draws(cp);
    const made = deep(cp, null, { low });
    if (fam === 'none' || !fam) {
      ok(`cockpit deep: ${tag}: Harrison's view gets nothing`, !made.fittings && !made.bake);
      continue;
    }
    if (!low) families[fam] = (families[fam] || 0) + 1;
    const mesh = made.fittings;
    const moving = made.moving;
    // The room's own mouldings (features/cockpit-rooms, airliners and light aeroplanes) are one more draw: tests/features/cockpit-rooms.mjs holds them.
    const roomDraw = made.room && made.room.mesh ? 1 : 0;
    // A hero room's switchgear (features/cockpit-hero) is its own draw too, not counted in made.draws: tests/features/cockpit-hero.mjs holds it.
    const heroDraw = made.hero && made.hero.mesh ? made.hero.draws : 0;
    ok(`cockpit deep: ${tag}: the ${fam} room has its fittings, one draw${moving ? ', and one for what moves with the controls' : ''}${roomDraw ? ', and one for the moulded room' : ''}`, !!mesh && draws(cp) - before <= (moving ? 2 : 1) + roomDraw + heroDraw && made.draws === (moving ? 2 : 1) + roomDraw, mesh ? `${made.triangles} triangles (${made.movingTriangles} moving), ${Object.entries({ ...made.parts, ...made.movingParts }).map(([k, v]) => `${k} ${v}`).join(', ')}` : 'none');
    if (!mesh) continue;
    const cap = low ? DEEP.lowTriangles : DEEP.triangles;
    ok(`cockpit deep: ${tag}: within ${cap} triangles`, made.triangles <= cap && made.triangles === mesh.geometry.attributes.position.count / 3, `${made.triangles}`);
    if (moving) {
      const mcap = low ? DEEP.lowMoving : DEEP.moving;
      ok(`cockpit deep: ${tag}: what moves is within ${mcap} triangles`, made.movingTriangles <= mcap && made.movingTriangles === moving.geometry.attributes.position.count / 3, `${made.movingTriangles}`);
    }
    // The maker's own deck (decks.js).
    const kit = KIT_OF[id] || (fam === 'light' ? 'light' : fam === 'jet' || fam === 'racer' ? 'jet' : fam === 'airliner' ? 'plain' : null);
    const all = { ...made.parts, ...made.movingParts };
    const engines = cp.userData.deck ? cp.userData.deck.engines : 0;
    const needs = {
      airbus: { coaming: 1, 'autopilot panel': 1, 'thrust quadrant': 1, 'trim wheel': 2, 'side-stick head': 2, 'lever head': engines, ...(low ? {} : { 'FCU keys': 6, 'priority caps': 2, 'CDU keypad': 2 }) },
      boeing: { coaming: 1, 'autopilot panel': 1, 'MCP keys': low ? 6 : 12, 'six-pack': 2, 'thrust quadrant': 1, 'control wheel': 2, reverser: engines, ...(low ? {} : { 'CDU keypad': 2 }) },
      plain: { coaming: 1, 'autopilot panel': 1, 'thrust quadrant': 1 },
      light: { 'control wheel': 2 },
      jet: { HOTAS: NO_THROTTLE.includes(id) ? 1 : 2 },
    }[kit] || {};
    // A hero airliner (features/cockpit-hero fcu.js) builds its FCU / MCP keys itself, solid and working: tests/features/cockpit-hero.mjs holds them.
    if (cp.userData.heroSkip && cp.userData.heroSkip.fcu) {
      delete needs['FCU keys'];
      delete needs['MCP keys'];
    }
    const short = Object.entries(needs).filter(([k, v]) => (all[k] || 0) !== v).map(([k, v]) => `${k} ${all[k] || 0}/${v}`);
    if (kit) ok(`cockpit deep: ${tag}: its own deck (${kit}): ${Object.keys(needs).join(', ')}`, made.kit === kit && short.length === 0, `${made.kit}; ${short.join(', ') || 'all there'}`);
    const want = (WANT[fam] || []).filter((n) => !(EXCUSED[id] || []).includes(n));
    const missing = want.filter((n) => !made.parts[n]);
    ok(`cockpit deep: ${tag}: has what a ${fam} cockpit has (${want.join(', ') || 'its switches'})`, missing.length === 0, missing.length ? `missing: ${missing.join(', ')}` : '');
    // Where it all is: inside the room, out of the face, out of the view ahead, off the screens.
    const P = mesh.geometry.attributes.position;
    const box = roomBox(cp, mesh).expandByScalar(0.03);
    let outside = 0;
    let near = Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i);
      if (!box.containsPoint(v)) outside++;
      near = Math.min(near, v.distanceTo(E));
    }
    ok(`cockpit deep: ${tag}: every fitting is inside the room`, outside === 0, `${outside} of ${P.count} vertices outside`);
    // (12 cm: what the pilot's own body is held to. In the Courier the door pane's seal is 15 cm from the ear, as its frame is.)
    ok(`cockpit deep: ${tag}: nothing within 12 cm of the eye`, near > 0.12, `${near.toFixed(3)} m`);
    if (!low) {
      cp.updateMatrixWorld(true);
      const eyeW = E.clone().applyMatrix4(cp.matrixWorld);
      mesh.material.side = THREE.DoubleSide;
      // The view ahead: a cone 7 degrees round where the pilot looks, 4 degrees down.
      let blocked = 0;
      const solids = [];
      cp.traverse((o) => {
        if (o.isMesh && o !== mesh && !o.isSkinnedMesh && o.layers.mask & 1 && o.material && !o.material.transparent && !o.userData.display) solids.push(o);
      });
      const pitch = THREE.MathUtils.degToRad((cp.userData.viewPitchDeg || 4) * -1);
      for (const [dx, dy] of [[0, 0], [0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.1], [0.08, 0.08], [-0.08, 0.08]]) {
        const d = new THREE.Vector3(dx, Math.sin(pitch) + dy, -1).normalize().transformDirection(cp.matrixWorld);
        rc.set(eyeW, d);
        rc.far = 6;
        const h = rc.intersectObject(mesh, false)[0];
        if (!h) continue;
        // A seal on a frame that is itself in the view (a low windscreen head) hides nothing the frame did not.
        const wall = rc.intersectObjects(solids, false)[0];
        if (!wall || wall.distance > h.distance + 0.08) blocked++;
      }
      ok(`cockpit deep: ${tag}: nothing in the view ahead`, blocked === 0, `${blocked} of 7 rays`);
      // The screens: the middle and the four quarter points of each one, seen from the eye.
      let hidden = 0;
      let screens = 0;
      cp.traverse((o) => {
        if (!o.isMesh || !o.userData.display || !o.visible) return;
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        const c = g.boundingBox.getCenter(new THREE.Vector3());
        const sz = g.boundingBox.getSize(new THREE.Vector3());
        screens++;
        for (const [a, b] of [[0, 0], [0.3, 0.3], [-0.3, 0.3], [0.3, -0.3], [-0.3, -0.3]]) {
          const w = new THREE.Vector3(c.x + a * sz.x, c.y + b * sz.y, c.z).applyMatrix4(o.matrixWorld);
          const d = w.clone().sub(eyeW);
          const len = d.length();
          rc.set(eyeW, d.normalize());
          rc.far = len - 0.012;
          // The autopilot panel's knobs stand on its own glass, between its windows: they are meant to.
          if (/FCU|MCP/.test(o.name)) continue;
          if (rc.intersectObject(mesh, false).length) hidden++;
        }
      });
      ok(`cockpit deep: ${tag}: no fitting stands in front of a screen`, hidden === 0, `${hidden} points of ${screens} screens`);
      // Nothing stray in the windscreen: every ray of the view that meets a fitting before it meets the
      // room must find the room right behind it (a seal on its frame, a switch on its panel), unless it
      // is one of the things that hang in the view by design. (A 737's two seals stood in a gap between
      // panes with the airfield behind them: this is the check that would have said so.)
      {
        let seen = 0;
        const stray = {};
        for (let yaw = -62; yaw <= 62; yaw += 2) {
          for (let el = -6; el <= 38; el += 2) {
            const a = THREE.MathUtils.degToRad(yaw);
            const b = THREE.MathUtils.degToRad(el);
            const d = new THREE.Vector3(Math.sin(a) * Math.cos(b), Math.sin(b), -Math.cos(a) * Math.cos(b)).transformDirection(cp.matrixWorld);
            rc.set(eyeW, d);
            rc.far = 8;
            const h = rc.intersectObject(mesh, false)[0];
            if (!h) continue;
            const wall = rc.intersectObjects(solids, false)[0];
            if (wall && wall.distance < h.distance) continue;
            seen++;
            const who = mesh.userData.whose(h.face.a);
            if (IN_THE_GLASS.includes(who)) continue;
            if (!wall || wall.distance > h.distance + 0.12) stray[who] = (stray[who] || 0) + 1;
          }
        }
        // (A seal's own edge, caught end-on with the sky behind it, is a few rays of 1,400; a bar standing in the glass is dozens.)
        const n = Object.entries(stray).reduce((x, [k, y]) => x + (k === 'window seal' ? Math.max(0, y - 10) : y), 0);
        ok(`cockpit deep: ${tag}: nothing stray in the windscreen`, n === 0, `${seen} rays met a fitting; in the open: ${Object.entries(stray).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
        // And each seal has a frame to sit in: something solid within a hand's breadth of it.
        const [loose, seals] = looseSeals(cp, mesh, solids);
        if (seals) ok(`cockpit deep: ${tag}: every pane seal sits in a frame`, loose <= seals * 0.04, `${loose} of ${seals} with nothing solid within 9 cm`);
      }
      // The control wheel never stands in front of the pilot's own screens (hands off, wheel level).
      if (moving && (made.movingParts['control wheel'] || 0) > 0 && fam === 'airliner') {
        rc.layers.set(31);
        let crossed = 0;
        const proxies = [];
        cp.traverse((o) => {
          if (o.isMesh && o.userData.deepProxy) proxies.push(o);
        });
        cp.traverse((o) => {
          if (!o.isMesh || !o.userData.display || !/captain (PFD|ND)/.test(o.name)) return;
          const g = o.geometry;
          if (!g.boundingBox) g.computeBoundingBox();
          const cc = g.boundingBox.getCenter(new THREE.Vector3());
          const sz = g.boundingBox.getSize(new THREE.Vector3());
          for (let i = -2; i <= 2; i++) {
            for (let j = -2; j <= 2; j++) {
              const w = new THREE.Vector3(cc.x + (i / 4.4) * sz.x, cc.y + (j / 4.4) * sz.y, cc.z).applyMatrix4(o.matrixWorld);
              const d = w.clone().sub(eyeW);
              rc.set(eyeW, d.clone().normalize());
              rc.far = d.length();
              if (rc.intersectObjects(proxies, false).length) crossed++;
            }
          }
        });
        rc.layers.set(0);
        ok(`cockpit deep: ${tag}: the control wheel stands clear of the captain's two screens`, crossed === 0, `${crossed} of 50 points behind it`);
      }
      mesh.material.side = THREE.FrontSide;
    }
    // The bake.
    const bake = made.bake;
    let bare = 0;
    let odd = 0;
    let count = 0;
    const baked = new Set();
    cp.traverse((o) => {
      if (!o.isMesh || !(o.layers.mask & 1)) return;
      const m = o.material;
      if (!m || Array.isArray(m) || !m.vertexColors) return;
      const c = o.geometry.attributes.color;
      if (!c || c.count !== o.geometry.attributes.position.count) {
        bare++;
        return;
      }
      baked.add(m);
      count++;
      for (let i = 0; i < c.count; i += 7) {
        const r = c.getX(i);
        if (!(r >= 0 && r < 8) || Number.isNaN(r)) odd++;
      }
    });
    ok(`cockpit deep: ${tag}: the window light is baked, and no surface drawn with it is left without a colour`, !!bake && bake.meshes > 3 && bare === 0 && odd === 0, bake ? `${bake.meshes} meshes, ${bake.materials} materials, ${bake.verts} vertices from the ${bake.source}; ${bare} bare, ${odd} odd` : 'no bake');
    if (!low && bake) {
      // A wall near a pane is brighter than the floor under the panel.
      const expect = fam === 'jet' || fam === 'racer' ? 'dome' : 'glass';
      ok(`cockpit deep: ${tag}: lit from the room's own ${expect}`, bake.source === expect, bake.source);
      bake.restore();
      let left = 0;
      for (const m of baked) if (m.userData.deepColours) left++;
      let attrs = 0;
      cp.traverse((o) => {
        if (o.isMesh && o.geometry.userData.deepBase !== undefined) attrs++;
      });
      ok(`cockpit deep: ${tag}: restore() puts the room back`, left === 0 && attrs === 0, `${left} materials, ${attrs} geometries`);
    }
  }
}
ok('cockpit deep: every family was seen', ['light', 'airliner', 'jet', 'heli'].every((f) => families[f] > 0), JSON.stringify(families));
ok('cockpit deep: the bake never blacks a surface out, never blows one out', BAKE.lo * BAKE.well > 0.3 && BAKE.hi <= 1.5 && Math.max(...Object.values(BAKE.gain)) * BAKE.hi < 5, `${BAKE.lo} x ${BAKE.well} .. ${BAKE.hi}`);

/* ---- the seal check has teeth: the 737's seals as they were first fitted, a bar each side of a gap ---- */
{
  const { gaskets } = await import(SRC + 'features/cockpit-deep/fittings.js');
  const { cockpit } = seated('b737');
  const parts = new Parts();
  gaskets(cockpit, parts, { bead: 0.014 });
  const mesh = parts.mesh(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), 'seals');
  cockpit.add(mesh);
  cockpit.updateMatrixWorld(true);
  const [loose, seals] = looseSeals(cockpit, mesh, solidsOf(cockpit, mesh));
  ok('cockpit deep: the seal check catches a seal fitted where there is no frame (the 737, unfiltered)', seals > 60 && loose > seals * 0.04, `${loose} of ${seals} loose`);
}

/* ---- the controls the kits re-model still follow the sim's inputs ---- */
{
  const AC = (c) => ({
    controls: { throttle: 0, pitch: 0, roll: 0, yaw: 0, brakes: 0, ...c },
    ias: 50, alt: 600, vs: 0, heading: 90, rpm: 0.7, engineOn: true, gearDown: true, flaps: 0, fuel: 100, failures: {},
    pos: new THREE.Vector3(0, 600, 0), vel: new THREE.Vector3(0, 0, -50), quat: new THREE.Quaternion(), airspeed: 50,
    bankAngleDeg: () => 0, forward: (v) => v.set(0, 0, -1),
  });
  const W = { time: 'day', cond: { cloud: 0, rain: 0 } };
  for (const [id, part, input] of [['b737', 'control wheel', { roll: 0.9 }], ['b747', 'reverser', { throttle: 1 }], ['a320', 'lever head', { throttle: 1 }], ['a320', 'side-stick head', { roll: 0.9, pitch: -0.8 }], ['skylark', 'control wheel', { roll: 0.9, pitch: 0.8 }], ['f22', 'HOTAS', { roll: 0.9, pitch: 0.8, throttle: 1 }]]) {
    const { cockpit } = seated(id);
    const made = plus(cockpit, null, { low: false, fill: [], fillLevel: () => 0.08 }).deep;
    const m = made.moving;
    if (!m || !made.movingParts[part]) {
      ok(`cockpit deep: ${id}: its ${part} moves with the controls`, false, 'not fitted');
      continue;
    }
    const pose = () => {
      cockpit.updateMatrixWorld(true);
      m.skeleton.update();
      const out = [];
      const p = new THREE.Vector3();
      for (let i = 0; i < m.geometry.attributes.position.count; i += 11) out.push(m.getVertexPosition(i, p).clone());
      return out;
    };
    for (let i = 0; i < 30; i++) cockpit.userData.update(1 / 30, AC({}), W, null);
    const rest = pose();
    for (let i = 0; i < 60; i++) cockpit.userData.update(1 / 30, AC(input), W, null);
    const moved = pose();
    // Each sampled vertex is exactly where its control's own group has taken it.
    const I = m.geometry.attributes.skinIndex;
    const P = m.geometry.attributes.position;
    let off = 0;
    let far = 0;
    const want = new THREE.Vector3();
    const invBind = m.skeleton.boneInverses;
    const toMesh = new THREE.Matrix4().copy(m.matrixWorld).invert();
    for (let k = 0, i = 0; i < P.count; i += 11, k++) {
      const b = I.getX(i);
      want.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix).applyMatrix4(invBind[b]).applyMatrix4(m.skeleton.bones[b].matrixWorld).applyMatrix4(toMesh);
      off = Math.max(off, want.distanceTo(moved[k]));
      far = Math.max(far, moved[k].distanceTo(rest[k]));
    }
    ok(`cockpit deep: ${id}: its ${part} moves with the controls (${Object.keys(input).join(', ')})`, far > 0.015 && off < 1e-4, `moved up to ${(far * 100).toFixed(1)} cm, ${off.toExponential(1)} m from its control`);
  }
  // And nothing of them is left behind: the builder's own pieces under a re-modelled wheel are folded away.
  {
    const { cockpit } = seated('b737');
    deep(cockpit, null, {});
    const wheel = cockpit.userData.controls.yokes[0].userData.wheel;
    let left = 0;
    for (const c of wheel.children) {
      if (!c.isMesh || c.userData.deepProxy) continue;
      const sk = c.userData.batchedIn;
      const part = sk && sk.userData.parts.find((p) => p.mesh === c);
      if (!part) {
        if (c.visible) left++;
        continue;
      }
      const P = sk.geometry.attributes.position;
      const a = new THREE.Vector3().fromBufferAttribute(P, part.start);
      for (let i = part.start; i < part.start + part.count; i++) if (a.distanceTo(new THREE.Vector3().fromBufferAttribute(P, i)) > 1e-9) left++;
    }
    ok("cockpit deep: the builder's own wheel is folded away under the modelled one", left === 0, `${left} vertices still drawn`);
  }
}

/* ---- it comes with cockpit-plus, before the pilot and the night ---- */
{
  const { cockpit } = seated('a320');
  const made = plus(cockpit, null, { low: false, fill: [], fillLevel: () => 0.08 });
  ok('cockpit deep: cockpit-plus brings it (the fittings, then the pilot, then the night)', !!made.deep && !!made.deep.fittings && cockpit.userData.deep === made.deep && !!made.pilot);
  const fm = made.deep.fittings.material;
  ok('cockpit deep: the fittings go dark at night with the room', made.night.mats.some((x) => x.m === fm));
}

/* ---- the spots are where the painters paint ---- */
{
  // kit.js switchPanelMaterial: toggles are an arc of rh*0.13, knobs an arc of rh*0.17.
  for (const [rows, cols, seed, w, h] of [[8, 3, 11, 256, 512], [8, 3, 5, 256, 512], [6, 9, 71, 512, 384], [1, 4, 9, 256, 96], [6, 4, 61, 256, 384]]) {
    calls.length = 0;
    record = true;
    KIT.switchPanelMaterial({ w, h, rows, cols, seed });
    record = false;
    const rh = h / rows;
    const arcs = calls.filter((c) => c[0] === 'arc');
    const tog = arcs.filter((c) => Math.abs(c[3] - rh * 0.13) < 1e-6).map((c) => [c[1], c[2]]);
    const knb = arcs.filter((c) => Math.abs(c[3] - rh * 0.17) < 1e-6).map((c) => [c[1], c[2]]);
    const spots = gridSpots(rows, cols, seed, h / w);
    const mine = (kind) => spots.filter((sp) => sp.kind === kind).map((sp) => [sp.u * w, sp.v * h]);
    const same = (a, b) => a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) < 0.01 && Math.abs(p[1] - b[i][1]) < 0.01);
    ok(`cockpit deep: the ${rows}x${cols} switch sheet (seed ${seed}): each toggle and knob stands on its print`, same(tog, mine('toggle')) && same(knb, mine('knob')) && spots.length === rows * cols, `${tog.length} toggles, ${knb.length} knobs, ${spots.length - tog.length - knb.length} buttons`);
  }
  // art.js paintOverhead, toggles (a Boeing's, a helicopter's): the base is an arc of 4 units.
  for (const [W, H, rows, seed, square] of [[512, 384, 3, 0, false], [512, 512, 4, 5, false], [256, 384, 4, 8, false], [1024, 768, 3, 0, true], [512, 512, 4, 5, true]]) {
    const got = [];
    const g = new Proxy(
      {},
      {
        get: (o, k) => (...a) => {
          got.push([k, ...a]);
          return { addColorStop() {} };
        },
        set: () => true,
      }
    );
    ART.paintOverhead(g, W, H, { ...ART.styleOf(square ? 'airbus' : 'boeing'), square }, rows, seed);
    const unit = W / 512;
    const spots = ART.overheadSpots(H / W, square, rows, seed);
    let a;
    let b;
    if (square) {
      a = got.filter((c) => c[0] === 'fillText' && c[1] === 'FAULT').map((c) => [c[2], c[3]]);
      b = spots.map((sp) => [sp.u * W, (sp.v - sp.h * 0.2) * H]);
    } else {
      a = got.filter((c) => c[0] === 'arc' && Math.abs(c[3] - 4 * unit) < 1e-6).map((c) => [c[1], c[2]]);
      b = spots.map((sp) => [sp.u * W, sp.v * H]);
    }
    const same = a.length === b.length && a.every((p, i) => Math.abs(p[0] - b[i][0]) < 0.02 * unit && Math.abs(p[1] - b[i][1]) < 0.02 * unit);
    ok(`cockpit deep: the ${square ? 'push-button' : 'toggle'} overhead (${W}x${H}, ${rows} rows): each ${square ? 'rim is round its legend' : 'toggle stands on its print'}`, same && a.length > 20, `${a.length} painted, ${b.length} spots`);
  }
  {
    const got = [];
    const g = new Proxy({}, { get: (o, k) => (...a) => (got.push([k, ...a]), { addColorStop() {} }), set: () => true });
    ART.paintPedestal(g, 256, 512, ART.styleOf('airbus'), { airbus: true, engines: 4 });
    // knob(): its body is the second arc of each, radius r at (x, y).
    const arcs = got.filter((c) => c[0] === 'arc' && [7, 9, 12].includes(c[3])).map((c) => [c[1], c[2]]);
    const spots = ART.pedestalSpots(2, { engines: 4 }).filter((sp) => sp.kind !== 'button').map((sp) => [sp.u * 256, sp.v * 512]);
    ok('cockpit deep: the pedestal: each knob and engine master stands on its print', arcs.length === spots.length && spots.every((p) => arcs.some((q) => Math.abs(p[0] - q[0]) < 0.01 && Math.abs(p[1] - q[1]) < 0.01)), `${arcs.length} painted, ${spots.length} spots`);
  }
  // On the sheet, on the pilot's side of it, whichever way the sheet was wound.
  for (const flip of [false, true]) {
    const root = new THREE.Group();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshStandardMaterial());
    q.rotation.x = flip ? Math.PI / 2 : -Math.PI / 2;
    q.position.set(0.1, 0.9, -0.2);
    root.add(q);
    root.updateMatrixWorld(true);
    const eye = new THREE.Vector3(0, 0.4, 0);
    const sheet = sheetOf(root, q, eye);
    const parts = new Parts();
    const n = standOn(parts, sheet, [{ u: 0.25, v: 0.25, w: 0.03, h: 0.03, kind: 'toggle', up: true }, { u: 0.75, v: 0.5, r: 0.03, kind: 'knob' }, { u: 0.5, v: 0.8, w: 0.1, h: 0.1, kind: 'button' }]);
    let lo = Infinity;
    let hi = -Infinity;
    const v = new THREE.Vector3();
    for (let i = 0; i < parts.pos.length; i += 3) {
      const d = v.set(parts.pos[i], parts.pos[i + 1], parts.pos[i + 2]).sub(sheet.mid).dot(sheet.N);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    // Facing the eye: the mean normal of what was built points at it.
    let facing = 0;
    for (let i = 0; i < parts.nor.length; i += 3) facing += parts.nor[i + 1];
    const m = parts.mesh(new THREE.MeshStandardMaterial(), 'x');
    m.geometry.computeBoundingBox();
    // Wound the right way: each triangle's own normal agrees with the normal it was given.
    let wrong = 0;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const nn = new THREE.Vector3();
    for (let i = 0; i < parts.pos.length; i += 9) {
      a.fromArray(parts.pos, i);
      b.fromArray(parts.pos, i + 3);
      c.fromArray(parts.pos, i + 6);
      nn.fromArray(parts.nor, i);
      if (b.sub(a).cross(c.sub(a)).dot(nn) < -1e-12) wrong++;
    }
    ok(`cockpit deep: switches stand on the pilot's side of a sheet${flip ? ' wound the other way' : ''}, right side out`, n === 3 && lo > -1e-6 && hi < 0.05 && hi > 0.004 && sheet.N.y < 0 && wrong === 0, `${lo.toFixed(4)} .. ${hi.toFixed(4)} m off the sheet, ${wrong} triangles inside out, mean normal y ${(facing / (parts.nor.length / 3)).toFixed(2)}`);
  }
}

/* ---- the padded sidewall reads the right way up and the right way round ---- */
{
  const { dress } = await import(SRC + 'features/cockpit-dress.js');
  const { cockpit } = seated('a320');
  dress(cockpit, { settings: { quality: 'high' } });
  let wall = null;
  cockpit.traverse((o) => {
    if (o.name === 'padded sidewall') wall = o;
  });
  let up = 0;
  let round = 0;
  let n = 0;
  if (wall) {
    const P = wall.geometry.attributes.position;
    const T = wall.geometry.attributes.uv;
    const cx = cockpit.userData.layout.cx;
    for (let i = 0; i < P.count; i++) {
      for (let j = i + 1; j < P.count; j += 5) {
        const dy = P.getY(j) - P.getY(i);
        const dz = P.getZ(j) - P.getZ(i);
        const sameSide = Math.sign(P.getX(i) - cx) === Math.sign(P.getX(j) - cx);
        if (!sameSide) continue;
        if (Math.abs(dy) > 0.05 && Math.abs(dz) < 0.01) up += Math.sign(dy) === Math.sign(T.getY(j) - T.getY(i)) ? 1 : -1;
        // Seen from inside: on the left wall forward (-z) is to the right, on the right wall to the left.
        if (Math.abs(dz) > 0.05 && Math.abs(dy) < 0.01) {
          const side = Math.sign(P.getX(i) - cx);
          const right = side < 0 ? -dz : dz;
          round += Math.sign(right) === Math.sign(T.getX(j) - T.getX(i)) ? 1 : -1;
        }
        n++;
      }
    }
  }
  ok('cockpit deep: the padded sidewall is the right way up on both walls', !!wall && up > 0 && n > 0, `${up} of ${n} pairs`);
  ok('cockpit deep: ...and its print reads left to right on both walls', !!wall && round > 0, `${round}`);
  const pr = cockpit.userData.printed;
  ok('cockpit deep: the dress says what it reprinted, for the switches that stand on it', !!pr && !!pr.dressed && Array.isArray(pr.dressed.a) && Array.isArray(pr.dressed.top));
  const made = deep(cockpit, null, {});
  ok('cockpit deep: a dressed Airbus overhead gets a rim round every push-button, the pedestal its knobs and masters', made.parts.overhead > 30 && made.parts['overhead aft'] > 30 && made.parts.pedestal >= 13, JSON.stringify(made.parts));
}

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? 'ok  ' : 'FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
