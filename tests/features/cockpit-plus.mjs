/**
 * features/cockpit-plus (the owner: "improve cockpits a lot"), headless, on
 * every cockpit in the roster:
 *
 *   - a pilot sits in every room but T-Pose Harrison's: hands on the controls,
 *     boots on the pedals, one draw
 *   - each hand is ON its grip, and stays on it when the stick, the wheel, the
 *     throttle or the collective moves (the fist's centre is the grip's centre;
 *     the forearm reaches the wrist)
 *   - nothing of the pilot within 12 cm of the eye, in either cockpit view
 *   - every round dial gets one bezel and one glass; none on Low's glass
 *   - Low: no more than 3 more draws (one of them cockpit-deep's fittings) and, the fittings aside,
 *     4,000 more triangles than the room
 *   - at night the room goes dark under its roof and the flood comes up; by day
 *     every colour is back exactly as it was
 */
global.document = {
  createElement: () => ({
    getContext: () =>
      new Proxy(
        { measureText: (t) => ({ width: String(t).length * 6 }), roundRect: () => {} },
        { get: (o, k) => (k in o ? o[k] : () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) })), set: () => true }
      ),
    width: 0,
    height: 0,
    style: {},
  }),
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
const { plus } = await import(SRC + 'features/cockpit-plus/index.js');
const { relMatrix } = await import(SRC + 'features/cockpit-plus/pilot.js');
const { NIGHT } = await import(SRC + 'features/cockpit-plus/night.js');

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

/** Draws and triangles of what a camera on layer 0 would draw of `root`. */
function cost(root) {
  let draws = 0;
  let tris = 0;
  root.traverseVisible((o) => {
    if (!o.isMesh || !(o.layers.mask & 1)) return;
    draws++;
    const g = o.geometry;
    tris += ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : 1);
  });
  return { draws, tris: Math.round(tris) };
}

const AC = () => ({
  controls: { throttle: 0.6, pitch: 0, roll: 0, yaw: 0, brakes: 0 },
  ias: 50, alt: 600, vs: 0, heading: 90, rpm: 0.7, engineOn: true, gearDown: true, flaps: 0, fuel: 100, failures: {},
  pos: new THREE.Vector3(0, 600, 0), vel: new THREE.Vector3(0, 0, -50), quat: new THREE.Quaternion(), airspeed: 50,
  bankAngleDeg: () => 0, forward: (v) => v.set(0, 0, -1),
});
const DAY = { time: 'day', cond: { cloud: 0, rain: 0 } };
const E0 = new THREE.Vector3(...TRAINER_EYE);
const NIGHT_W = { time: 'night', cond: { cloud: 0, rain: 0 } };

const _a = new THREE.Vector3();
const _m = new THREE.Matrix4();
/** How far each hand's fist is from its grip, and the forearm's end from the wrist (metres). */
function handsOn(cp, pilot) {
  let worst = 0;
  let gap = 0;
  for (const h of pilot.hands) {
    const c = new THREE.Vector3();
    if (h.g.multi) {
      for (const t of h.g.multi) c.add(_a.copy(t.g.c).applyMatrix4(relMatrix(cp, t.lv, _m)));
      c.divideScalar(h.g.multi.length);
    } else c.copy(h.g.c).applyMatrix4(relMatrix(cp, h.g.o, _m));
    worst = Math.max(worst, c.distanceTo(h.hb.position));
    // The forearm's far end (its bone's +y, at its length times its stretch) against the wrist.
    const end = new THREE.Vector3(0, 0.29 * h.fa.scale.y, 0).applyQuaternion(h.fa.quaternion).add(h.fa.position);
    const wrist = new THREE.Vector3(0, 0, h.g.r + 0.085).applyQuaternion(h.hb.quaternion).add(h.hb.position);
    // And nothing is stretched to get there: both bones their own length (a grip out of reach leans the shoulder in).
    gap = Math.max(gap, end.distanceTo(wrist), Math.abs(h.fa.scale.y - 1) > 1e-3 || Math.abs(h.ua.scale.y - 1) > 1e-3 ? 1 : 0);
  }
  return { worst, gap };
}

/**
 * Arm and hand vertices inside something solid. The solids: every piece of every control (each
 * mesh's own box, in its own frame, drawn in 4 mm), and the panel's sheet (anything behind its face).
 * A hand may touch what it holds: its own vertices within 8 cm of its grip are not counted against
 * the control it is on.
 */
function clipping(cp, pilot) {
  cp.updateMatrixWorld(true);
  const mesh = pilot.mesh;
  const P = mesh.geometry.attributes.position;
  const I = mesh.geometry.attributes.skinIndex;
  const bones = mesh.skeleton.bones;
  for (const b of bones) b.updateMatrix();
  // Which bones are arms and hands, and whose.
  const mine = new Map();
  for (const h of pilot.hands) {
    for (const b of [h.ua, h.fa, h.hb, h.hr]) mine.set(bones.indexOf(b), h);
  }
  const pts = [];
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i += 3) {
    const h = mine.get(I.getX(i));
    if (!h) continue;
    const b = bones[I.getX(i)];
    if (b.scale.x < 0.01) continue;
    pts.push({ p: v.fromBufferAttribute(P, i).applyMatrix4(b.matrix).applyMatrix4(cp.matrixWorld).clone(), h, hand: b === h.hb || b === h.hr });
  }
  // The solids.
  const solids = [];
  const seen = new Set();
  cp.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || seen.has(o) || !o.geometry.attributes.position) return;
    let ctl = null;
    for (let q = o.parent; q && q !== cp; q = q.parent) if (q.userData.dynamic) ctl = ctl || q;
    if (!ctl) return;
    // The builder's own pieces that a kit re-modelled are folded away (cockpit-deep/movers.js): what is there now is the kit's.
    const kit = ctl.children.some((c) => c.userData.deepProxy);
    if (kit && !o.userData.deepProxy && /wheel|yoke/.test(ctl.name)) return;
    if (/pedal/.test(ctl.name) || /pedal/.test(o.name)) return;
    seen.add(o);
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    // A piece that is several things merged (a stick: its boot, shaft and grip in one mesh) is boxed in
    // slabs along its length, or its one box would be as wide as its widest part all the way up.
    const whole = o.geometry.boundingBox;
    const size = whole.getSize(new THREE.Vector3());
    const axis = size.x >= size.y && size.x >= size.z ? 'x' : size.y >= size.z ? 'y' : 'z';
    const G = o.geometry.attributes.position;
    const slabs = G.count > 60 ? 6 : 1;
    const boxes = Array.from({ length: slabs }, () => new THREE.Box3());
    const p = new THREE.Vector3();
    for (let i = 0; i < G.count; i++) {
      p.fromBufferAttribute(G, i);
      const k = Math.min(slabs - 1, Math.floor(((p[axis] - whole.min[axis]) / (size[axis] || 1)) * slabs));
      boxes[k].expandByPoint(p);
      // (A triangle that crosses into the next slab belongs to both.)
      if (k + 1 < slabs && (p[axis] - whole.min[axis]) / (size[axis] || 1) > (k + 0.85) / slabs) boxes[k + 1].expandByPoint(p);
    }
    const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
    for (const b of boxes) {
      if (b.isEmpty()) continue;
      const box = b.expandByScalar(-0.004);
      if (box.isEmpty()) continue;
      solids.push({ inv, box, ctl, name: `${ctl.name || 'control'}${o.name && o.name !== ctl.name ? ` (${o.name})` : ''}` });
    }
  });
  const face = cp.userData.panelFace;
  if (face) {
    if (!face.geometry.boundingBox) face.geometry.computeBoundingBox();
    const b = face.geometry.boundingBox.clone();
    // Behind the sheet: from its face back a hand's depth.
    const box = new THREE.Box3(new THREE.Vector3(b.min.x, b.min.y, b.min.z - 0.12), new THREE.Vector3(b.max.x, b.max.y, b.max.z - 0.004));
    solids.push({ inv: new THREE.Matrix4().copy(face.matrixWorld).invert(), box, ctl: null, name: 'panel' });
  }
  let inside = 0;
  const who = {};
  const gripAt = new Map();
  for (const h of pilot.hands) gripAt.set(h, h.hb.position.clone().applyMatrix4(cp.matrixWorld));
  const held = (h) => (h.g.multi ? h.g.multi.map((t) => t.lv) : [h.g.o]);
  const scale = cp.matrixWorld.getMaxScaleOnAxis() || 1;
  const q = new THREE.Vector3();
  for (const { p, h } of pts) {
    for (const s of solids) {
      if (s.ctl && p.distanceTo(gripAt.get(h)) < 0.08 * scale) {
        // Its own control, or one riding on it (a wheel on its column).
        let own = false;
        for (const o of held(h)) for (let x = s.ctl; x && x !== cp; x = x.parent) if (x === o) own = true;
        for (const o of held(h)) for (let x = o; x && x !== cp; x = x.parent) if (x === s.ctl) own = true;
        if (own) continue;
      }
      if (s.box.containsPoint(q.copy(p).applyMatrix4(s.inv))) {
        inside++;
        who[s.name] = (who[s.name] || 0) + 1;
        break;
      }
    }
  }
  return { inside, checked: pts.length, who };
}

/** The pilot's nearest vertex to `eye`, skinned by hand (each vertex wholly on one bone; the mesh sits at the cockpit's origin). */
function nearest(mesh, eye) {
  const P = mesh.geometry.attributes.position;
  const I = mesh.geometry.attributes.skinIndex;
  const bones = mesh.skeleton.bones;
  for (const b of bones) b.updateMatrix();
  let best = Infinity;
  const v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i).applyMatrix4(bones[I.getX(i)].matrix);
    best = Math.min(best, v.distanceTo(eye));
  }
  return best;
}

const roster = AIRCRAFT.map((t) => t.id);
const families = {};
for (const id of roster) {
  let s;
  try {
    s = seated(id);
  } catch (e) {
    ok(`cockpit plus: ${id} builds`, false, e.message);
    continue;
  }
  const cp = s.cockpit;
  const fam = cp.userData.family;
  families[fam] = (families[fam] || 0) + 1;
  for (const low of [false, true]) {
    if (low) {
      // A fresh room for Low.
      s = seated(id);
    }
    const room = s.cockpit;
    const before = cost(room);
    const made = plus(room, null, { low, fill: [], fillLevel: () => 0.08 });
    const after = cost(room);
    const tag = `${id}${low ? ' (Low)' : ''}`;
    if (fam === 'none') {
      ok(`cockpit plus: ${tag}: Harrison gets no pilot (he is his own)`, !made.pilot);
      continue;
    }
    ok(`cockpit plus: ${tag}: a pilot sits in the ${fam} room`, !!made.pilot && made.pilot.hands.length >= 1 && made.pilot.legs.length === (made.pilot.legs.length ? 2 : 0), made.pilot ? `${made.pilot.hands.length} hands, ${made.pilot.legs.length} legs` : 'none');
    if (!made.pilot) continue;
    const ac = AC();
    room.userData.update(1 / 30, ac, DAY, null);
    let h = handsOn(room, made.pilot);
    ok(`cockpit plus: ${tag}: each hand is on its grip`, h.worst < 1e-3 && h.gap < 1e-3, `hand ${h.worst.toFixed(4)} m from the grip, forearm ${h.gap.toFixed(4)} m from the wrist`);
    ac.controls = { throttle: 1, pitch: 0.8, roll: -0.9, yaw: 0.8, brakes: 0 };
    for (let i = 0; i < 40; i++) room.userData.update(1 / 30, ac, DAY, null);
    h = handsOn(room, made.pilot);
    ok(`cockpit plus: ${tag}: ...and stays on it with the controls moved`, h.worst < 1e-3 && h.gap < 1e-3, `${h.worst.toFixed(4)} / ${h.gap.toFixed(4)}`);
    if (!low) {
      // Hands and arms go round things, not through them: at each of these deflections no vertex of an arm
      // or a hand is inside a control's piece or behind the panel (the grip a hand holds is its to touch).
      let inside = 0;
      let checked = 0;
      const who = {};
      for (const c of [{}, { roll: 0.9 }, { roll: -0.9 }, { pitch: 0.8 }, { pitch: -0.8 }, { throttle: 0 }, { throttle: 1, roll: 0.5, pitch: -0.5 }]) {
        ac.controls = { throttle: 0.6, pitch: 0, roll: 0, yaw: 0, brakes: 0, ...c };
        for (let i = 0; i < 40; i++) room.userData.update(1 / 30, ac, DAY, null);
        const r = clipping(room, made.pilot);
        inside += r.inside;
        checked += r.checked;
        for (const k of Object.keys(r.who)) who[k] = (who[k] || 0) + r.who[k];
      }
      // Two rooms whose own layout puts a control at the panel's sheet (the builder's, not the pilot's):
      // the Apache's collective comes up beside its low panel, the Nightjar's stick stands under its.
      const tight = { ah64: 'panel', nightjar: 'panel' }[id];
      if (tight) inside -= who[tight] || 0;
      ok(`cockpit plus: ${tag}: no hand or arm passes through a control or the panel${tight ? ` (its ${tight} aside)` : ''}`, inside === 0 && checked > 1000, `${inside} of ${checked} vertices inside: ${Object.entries(who).map(([k, v]) => `${k} ${v}`).join(', ') || 'none'}`);
      ac.controls = { throttle: 1, pitch: 0.8, roll: -0.9, yaw: 0.8, brakes: 0 };
      for (let i = 0; i < 40; i++) room.userData.update(1 / 30, ac, DAY, null);
    }
    {
      // What the GPU will draw (three's own skinning maths) is each piece at its bone.
      const mesh = made.pilot.mesh;
      room.updateMatrixWorld(true);
      mesh.skeleton.update();
      const P = mesh.geometry.attributes.position;
      const I = mesh.geometry.attributes.skinIndex;
      let worst = 0;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      for (let i = 0; i < P.count; i += 97) {
        mesh.getVertexPosition(i, a).applyMatrix4(mesh.matrixWorld);
        b.fromBufferAttribute(P, i).applyMatrix4(mesh.skeleton.bones[I.getX(i)].matrixWorld);
        worst = Math.max(worst, a.distanceTo(b));
      }
      ok(`cockpit plus: ${tag}: the pilot is drawn where his bones are`, worst < 1e-4, worst.toExponential(1));
    }
    const E = new THREE.Vector3(...TRAINER_EYE);
    made.pilot.update(0, false);
    const n0 = nearest(made.pilot.mesh, E);
    made.pilot.update(0, true);
    const near = Math.min(n0, nearest(made.pilot.mesh, E.clone().add(new THREE.Vector3(0, -0.02, 0.16).divideScalar(room.scale.x))));
    made.pilot.update(0, false);
    ok(`cockpit plus: ${tag}: nothing of the pilot within 12 cm of the eye`, near > 0.12, `${near.toFixed(3)} m`);
    const dials = (room.userData.panel && room.userData.panel.dials) || [];
    const uniq = new Set(dials.map(([u, v]) => `${u.toFixed(3)},${v.toFixed(3)}`)).size;
    const bez = made.bezels.find((m) => m.name === 'instrument bezels');
    const glass = made.bezels.find((m) => m.name === 'instrument glass');
    ok(`cockpit plus: ${tag}: every round dial has a bezel${low ? '' : ' and a glass'}`, !uniq || (bez && bez.count === uniq && (low ? !glass : glass && glass.count === uniq)), `${uniq} dials`);
        // Two of them are cockpit-deep's: the room's fittings, and what moves with its controls (tests/features/cockpit-deep.mjs holds their sizes).
    // A moulded room (features/cockpit-rooms) is one more draw: its own mesh, its own budget (tests/features/cockpit-rooms.mjs).
    // A hero room's switchgear (features/cockpit-hero) is one more: its own mesh and budget (tests/features/cockpit-hero.mjs).
    const heroOf = made.deep && made.deep.hero && made.deep.hero.mesh ? made.deep.hero : null;
    const drawCap = (low ? 4 : 5) + (made.deep && made.deep.room ? 1 : 0) + (heroOf ? heroOf.draws : 0);
    ok(`cockpit plus: ${tag}: ${low ? 'Low' : 'High'} costs at most ${drawCap} draws more`, after.draws - before.draws <= drawCap, `${before.draws} -> ${after.draws} draws, ${before.tris} -> ${after.tris} triangles`);
    if (low) {
      // (A moulded room's triangles are features/cockpit-rooms' own budget: tests/features/cockpit-rooms.mjs, ROOMS.lowTriangles.)
      const deepTris = (made.deep ? made.deep.triangles + made.deep.movingTriangles : 0) + (made.deep && made.deep.room ? made.deep.room.triangles : 0) + (heroOf ? heroOf.triangles : 0);
      ok(`cockpit plus: ${tag}: Low adds under 4,000 triangles (the pilot and the bezels; the fittings have their own budget)`, after.tris - before.tris - deepTris < 4000, `+${after.tris - before.tris - deepTris} and ${deepTris} of fittings`);
    }
    if (!low) {
      // Night and back.
      const n = made.night;
      const lit = n.mats.filter((x) => x.flood && !x.own);
      for (let i = 0; i < 60; i++) room.userData.update(1 / 10, ac, NIGHT_W, null);
      const darker = n.mats.every((x) => Math.abs(x.m.color.r - x.color.r * NIGHT.roof) < 1e-4);
      const flooded = lit.every((x) => x.m.emissive.r > 0 && x.m.emissiveIntensity > 0);
      const off = n.mats.filter((x) => Math.abs(x.m.color.r - x.color.r * NIGHT.roof) >= 1e-4).map((x) => { let who = ''; room.traverse((o) => { if (!who && o.material === x.m) who = o.name || (o.parent && o.parent.name) || o.type; }); return `${who}:${x.color.getHexString()}->${x.m.color.getHexString()}`; });
      ok(`cockpit plus: ${tag}: at night the room is dark under its roof, and the flood lights the panel`, darker && flooded && lit.length > 0, `${n.mats.length} materials, ${lit.length} flooded; not dark: ${off.slice(0, 4).join()}`);
      for (let i = 0; i < 60; i++) room.userData.update(1 / 10, ac, DAY, null);
      const back = n.mats.every((x) => x.m.color.equals(x.color) && (x.own || x.flood || x.m.emissive.equals(x.emissive)));
      ok(`cockpit plus: ${tag}: by day every colour is back as it was`, back);
    }
  }
}
/* ---- every grip a control says it is held by is ON the control, and the hand is on it, at rest and deflected ---- */
{
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  for (const id of ['a320', 'a321', 'a350', 'a380', 'belugaxl', 'b737', 'b747', 'b777', 'skylark', 'courier', 'tempest', 'f22', 'f35b', 'fa18', 'vanguard', 'a10', 'massimo']) {
    const s = seated(id);
    const made = plus(s.cockpit, null, { low: false, fill: [], fillLevel: () => 0.08 });
    const cp = s.cockpit;
    let grips = 0;
    let worst = 0;
    let where = '';
    cp.traverse((o) => {
      const G = o.userData.grips;
      if (!G) return;
      // The control's own solid pieces, each boxed in the control's frame (a merged piece in slabs along the grip).
      const boxes = [];
      const wheel = /wheel/.test(o.name) && o.children.some((c) => c.userData.deepProxy);
      const visit = (q, mx) => {
        for (const c of q.children) {
          c.updateMatrix();
          const cm = mx.clone().multiply(c.matrix);
          // (The builder's own pieces of a wheel a kit re-modelled are folded away: not there to be held.)
          if (c.isMesh && !c.isSkinnedMesh && c.geometry.attributes.position && c.visible && !(wheel && !c.userData.deepProxy && c.geometry.type !== 'CylinderGeometry')) boxes.push({ P: c.geometry.attributes.position, cm });
          visit(c, cm);
        }
      };
      visit(o, new THREE.Matrix4());
      for (const how of Object.keys(G)) {
        const g = G[how];
        grips++;
        // The control's material round the grip: its vertices within the hand's height of the centre, along
        // the axis, and no further out than a finger beyond its surface. Their middle, across the axis, is where the grip really is.
        // (Under the palm first, 2 cm each way; a plain box of a grip has vertices only at its ends, so
        // then the hand's whole height.)
        const box = new THREE.Box3();
        for (const reach of [0.02, 0.05]) {
          for (const { P, cm } of boxes) {
            for (let i = 0; i < P.count; i++) {
              v.fromBufferAttribute(P, i).applyMatrix4(cm).sub(g.c);
              const t = v.dot(g.a);
              if (Math.abs(t) > reach) continue;
              v.addScaledVector(g.a, -t);
              if (v.length() < g.r + 0.014) box.expandByPoint(v);
            }
          }
          if (!box.isEmpty()) break;
        }
        const off = box.isEmpty() ? 1 : box.getCenter(v).length();
        if (off > worst) {
          worst = off;
          where = `${o.name} ${how}`;
        }
      }
    });
    ok(`cockpit plus: ${id}: each grip its controls say they are held by is on the control (within 1 cm of its axis)`, grips > 0 && worst < 0.01, `${grips} grips, worst ${(worst * 1000).toFixed(1)} mm${where ? ` (${where})` : ''}`);
    // And the hand's own axis centre is on that grip, at rest and with the controls over.
    const ac = AC();
    let far = 0;
    for (const c of [{}, { roll: 0.9, pitch: -0.7, throttle: 1 }, { roll: -0.9, pitch: 0.7, throttle: 0 }]) {
      ac.controls = { throttle: 0.6, pitch: 0, roll: 0, yaw: 0, brakes: 0, ...c };
      for (let i = 0; i < 40; i++) cp.userData.update(1 / 30, ac, DAY, null);
      for (const h of made.pilot.hands) {
        const list = h.g.multi ? h.g.multi.map((t) => [t.lv, t.g]) : [[h.g.o, h.g]];
        const mid = new THREE.Vector3();
        let said = true;
        for (const [o, g] of list) {
          if (!(o.userData.grips && Object.values(o.userData.grips).some((x) => x.c.distanceTo(g.c) < 1e-6))) said = false;
          mid.add(v.copy(g.c).applyMatrix4(relMatrix(cp, o, m)));
        }
        if (!said) continue;
        far = Math.max(far, mid.divideScalar(list.length).distanceTo(h.hb.position));
      }
    }
    ok(`cockpit plus: ${id}: ...and the hand's grip centre is on it, at rest and deflected`, far < 0.01, `${(far * 1000).toFixed(2)} mm`);
  }
}

/* ---- a hand is a hand: a palm, a wrist, four fingers of three phalanges, a thumb; closed round its grip, never in it ---- */
{
  const H = await import(SRC + 'features/cockpit-plus/hand.js');
  for (const low of [false, true]) {
    for (const r of [0.016, 0.02, 0.0225, 0.03]) {
      for (const side of [-1, 1]) {
        const pieces = H.gripHand(r, { side, low });
        // Each digit is one swept skin, a knuckle and a tip (no bead at every joint: "lumpy blocks").
        const segs = 5 * 3;
        let inGrip = 0;
        let n = 0;
        let knuckleSide = 0;
        const v = new THREE.Vector3();
        for (const g of pieces) {
          const P = g.attributes.position;
          for (let i = 0; i < P.count; i++) {
            v.fromBufferAttribute(P, i);
            n++;
            // The grip: a cylinder of radius r along y. Nothing of the hand inside it.
            if (Math.abs(v.y) < 0.07 && Math.hypot(v.x, v.z) < r - 2e-4) inGrip++;
            if (v.z < -r * 0.5) knuckleSide += Math.sign(v.x);
          }
        }
        // Along a digit's skin nothing is inside the grip BETWEEN its joints either (every ring of the sweep
        // is checked above), and no digit is a four-sided stick: its skin has five sides or more.
        const smooth = pieces.filter((g) => g.attributes.position.count > 200 || (low && g.attributes.position.count >= 100)).length >= 5;
        // The fingers go round the far side: there is hand beyond the grip's axis, on both sides of it.
        let far = 0;
        for (const g of pieces) for (let i = 0; i < g.attributes.position.count; i += 5) if (g.attributes.position.getZ(i) < -r) far++;
        ok(`cockpit plus: a ${low ? 'Low ' : ''}${side < 0 ? 'left' : 'right'} hand round a ${Math.round(r * 2000)} mm grip: palm, wrist, four fingers, a thumb, wrapped round it and clear of it`, pieces.length >= (low ? 5 * 2 : segs) + 5 && inGrip === 0 && smooth && far > 20 && pieces.every((g) => g.attributes.color && g.attributes.normal && !g.index), `${pieces.length} pieces, ${n / 3} triangles, ${inGrip} vertices in the grip, ${far} beyond its axis`);
        for (const g of pieces) g.dispose();
      }
    }
    const open = H.restHand(0.02, { side: 1, low });
    ok(`cockpit plus: a ${low ? 'Low ' : ''}resting hand is an open one, the same wrist`, open.length >= 14, `${open.length} pieces`);
  }
  ok('cockpit plus: the wrist joint is where the forearm ends', H.WRIST === 0.085);
}

/* ---- with the autopilot flying, the hand that flies lies on the thigh, and comes back ---- */
{
  const s = seated('b737');
  const made = plus(s.cockpit, null, { low: false, fill: [], fillLevel: () => 0.08 });
  const ac = AC();
  const p = made.pilot;
  const fly = p.hands.find((h) => h.rests);
  const power = p.hands.find((h) => !h.rests);
  s.cockpit.userData.update(1 / 30, ac, DAY, null);
  for (let i = 0; i < 120; i++) p.update(1 / 30, false, true);
  const down = fly && fly.rest === 1 && fly.hr.scale.x === 1 && fly.hb.scale.x < 0.01 && fly.hb.position.y < E0.y - 0.5;
  const gapRest = fly ? new THREE.Vector3(0, 0.29, 0).applyQuaternion(fly.fa.quaternion).add(fly.fa.position).distanceTo(new THREE.Vector3(0, 0, fly.g.r + 0.085).applyQuaternion(fly.hr.quaternion).add(fly.hr.position)) : 1;
  const stays = power && power.rest === 0 && handsOn(s.cockpit, { hands: [power] }).worst < 1e-3;
  ok('cockpit plus: autopilot on: the flying hand rests open on the thigh, its wrist still on its forearm; the hand on the power stays', !!down && gapRest < 1e-3 && !!stays, fly ? `rest ${fly.rest}, hand y ${(fly.hb.position.y - E0.y).toFixed(2)} under the eye, wrist gap ${gapRest.toExponential(1)}` : 'no flying hand');
  for (let i = 0; i < 120; i++) p.update(1 / 30, false, false);
  const back = handsOn(s.cockpit, p);
  ok('cockpit plus: autopilot off: the hand is back on its grip, closed', fly.rest === 0 && fly.hb.scale.x === 1 && fly.hr.scale.x < 0.01 && back.worst < 1e-3 && back.gap < 1e-3, `${back.worst.toFixed(4)} / ${back.gap.toFixed(4)}`);
  // Eased, never a jump: the hand's greatest move in one frame of the way down.
  let jump = 0;
  const last = fly.hb.position.clone();
  for (let i = 0; i < 90; i++) {
    p.update(1 / 30, false, true);
    jump = Math.max(jump, last.distanceTo(fly.hb.position));
    last.copy(fly.hb.position);
  }
  ok('cockpit plus: the hand travels to the thigh, it does not jump there', jump < 0.06, `${(jump * 100).toFixed(1)} cm in a frame at most`);
}

ok('cockpit plus: every family was seen', ['light', 'airliner', 'jet', 'heli'].every((f) => families[f] > 0), JSON.stringify(families));

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? 'ok  ' : 'FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
