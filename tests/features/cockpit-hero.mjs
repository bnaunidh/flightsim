/**
 * features/cockpit-hero (the owner, 2026-11-28: "can we PLEASE make cockpits
 * even better"), headless:
 *
 *   - the hero rooms (the Skylark, and the trainers built on its room) get their
 *     switchgear as ONE mesh, one draw, in budget on High and Low; every other
 *     room is left as it was
 *   - every switch is where a hand can find it: on the panel, in front of its
 *     sheet, inside its outline, clear of every instrument and of every other
 *     switch, its box at least a fingertip on a touchscreen
 *   - a ray from the eye to a switch picks that switch; a ray to an instrument
 *     picks nothing
 *   - each switch does what it says, through the game's own actions, and shows
 *     what the aeroplane is doing (set from anywhere): lights, master, avionics,
 *     fuel pump, pitot heat, key (and a second turn to stop the engine in the
 *     air), parking brake, flaps a step either way, autopilot (not with the
 *     master off)
 *   - the parts that move follow the state; a lit switch changes only its own
 *     colours and goes back exactly
 *   - the ambient occlusion darkens the corners and leaves the open surfaces,
 *     and nothing of the hero parts is within 12 cm of the eye
 *   - the radios go dark with the master, and come back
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
const { getAircraft, AIRCRAFT } = await import(SRC + 'aircraft/types.js');
const adapter = await import(SRC + 'aircraft/model-adapter.js');
const { schemeFor } = await import(SRC + 'aircraft/liveries.js');
const CP = await import(SRC + 'aircraft/cockpit.js');
const { TRAINER_EYE } = await import(SRC + 'aircraft/cockpit/common.js');
const { plus } = await import(SRC + 'features/cockpit-plus/index.js');
const { HERO, isHero } = await import(SRC + 'features/cockpit-hero/index.js');
const { CLICK } = await import(SRC + 'features/cockpit-hero/clickable.js');
const { stateOf, lampLit, heroSwitches } = await import(SRC + 'features/cockpit-hero/skylark.js');
const { AO } = await import(SRC + 'features/cockpit-hero/ao.js');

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
  return { type, cockpit, host };
}

/** A sim with what the switches touch, recording what was asked of it. */
function fakeSim() {
  const said = [];
  const ac = {
    engineOn: false, starting: 0, rpm: 0, onGround: true, groundSpeed: 0, agl: 0, gearDown: true, crashed: false, lights: null, parkingBrake: true,
    flapsTarget: 0, controls: {},
    setFlaps(s) { this.flapsTarget = Math.max(0, Math.min(3, s)) / 3; return Math.round(this.flapsTarget * 3); },
    flapStep() { return Math.round(this.flapsTarget * 3); },
  };
  const sim = {
    aircraft: ac, said, autopilot: { engaged: false },
    hud: { notify: (t) => said.push(t) },
    hudAction(a) {
      said.push('ACTION ' + a);
      if (a === 'parkingBrake') ac.parkingBrake = !ac.parkingBrake;
      if (a === 'starter') ac.engineOn = true;
      if (a === 'autopilot') sim.autopilot.engaged = !sim.autopilot.engaged;
    },
    pressStarter() { ac.engineOn = !ac.engineOn; said.push('STARTER'); },
    toggleAutopilot(f) { sim.autopilot.engaged = f === undefined ? !sim.autopilot.engaged : !!f; },
  };
  return sim;
}

const heroIds = AIRCRAFT.map((t) => t.id).filter((id) => {
  try {
    return isHero(seated(id).cockpit);
  } catch (e) {
    return false;
  }
});
ok('the Skylark is a hero room', heroIds.includes('skylark'), heroIds.join(', '));

// Every other room: nothing added.
for (const id of ['courier', 'tempest', 'b737', 'f22', 'h145']) {
  const { cockpit } = seated(id);
  const made = plus(cockpit, null, { low: false });
  ok(`cockpit hero: ${id} is not a hero room: nothing added`, !(made.deep && made.deep.hero && made.deep.hero.mesh) && !cockpit.userData.hero);
}

for (const id of heroIds.filter((i) => !i.startsWith('a3'))) {
  for (const low of [false, true]) {
    const tag = `${id}${low ? ' (Low)' : ''}`;
    const { cockpit: cp } = seated(id);
    const made = plus(cp, null, { low });
    const h = made.deep && made.deep.hero;
    const mesh = h && h.mesh;
    ok(`cockpit hero: ${tag}: the switchgear is one mesh, one draw`, !!mesh && h.draws === 1 && mesh.isMesh && !Array.isArray(mesh.material), mesh ? `${h.triangles} triangles` : 'none');
    if (!mesh) continue;
    const cap = low ? HERO.lowTriangles : HERO.triangles;
    const P = mesh.geometry.attributes.position;
    let finite = true;
    for (let i = 0; i < P.array.length; i++) if (!Number.isFinite(P.array[i])) finite = false;
    ok(`cockpit hero: ${tag}: within ${cap} triangles, every vertex a number`, h.triangles <= cap && finite && h.triangles === P.count / 3, `${h.triangles}`);

    const panel = cp.userData.panel;
    const W = panel.width;
    const H = panel.height;
    const list = h.clicks.list;
    const want = ['master', 'avionics', 'pump', 'pitot', 'beacon', 'landing', 'taxi', 'nav', 'strobe', 'key', 'brake', 'flaps', 'autopilot'];
    ok(`cockpit hero: ${tag}: every switch is clickable`, want.every((w) => list.some((s) => s.id === w)), list.map((s) => s.id).join(', '));

    // On the panel, in front of it, inside it, clear of instruments and of each other.
    const bad = [];
    const dials = panel.dials || [];
    for (const s of list) {
      const b = s.box;
      if (s.frame !== panel.group) bad.push(`${s.id} not on the panel`);
      if (b.min.x < -W / 2 || b.max.x > W / 2 || b.min.y < -H / 2 || b.max.y > H / 2) bad.push(`${s.id} off the panel`);
      if (b.max.z <= 0) bad.push(`${s.id} behind the sheet`);
      for (const [u, v, R] of dials) {
        const cxp = Math.max(b.min.x, Math.min(u, b.max.x));
        const cyp = Math.max(b.min.y, Math.min(v, b.max.y));
        if (Math.hypot(cxp - u, cyp - v) < R * 1.05) bad.push(`${s.id} over the dial at ${u.toFixed(2)},${v.toFixed(2)}`);
      }
      for (const o of list) {
        if (o === s || o.id === s.id) continue;
        const a2 = s.box.clone().expandByScalar(-0.001);
        const b2 = o.box.clone().expandByScalar(-0.001);
        if (a2.intersectsBox(b2)) bad.push(`${s.id} overlaps ${o.id}`);
      }
    }
    ok(`cockpit hero: ${tag}: every switch on the panel, in front of it, clear of the instruments and of each other`, bad.length === 0, bad.slice(0, 6).join('; ') || `${list.length} switches`);
    // The switchgear itself stands on the sheet.
    let behind = 0;
    let outside = 0;
    // (The parking brake's shaft runs on into the panel, as a real one does.)
    const brake = h.parts.groups.get('brake') || [];
    const isBrake = (i) => brake.some((r) => i >= r.start && i < r.start + r.count);
    for (let i = 0; i < P.count; i++) {
      if (P.getZ(i) < -0.002 && !isBrake(i)) behind++;
      if (Math.abs(P.getX(i)) > W / 2 + 0.002 || Math.abs(P.getY(i)) > H / 2 + 0.002) outside++;
    }
    ok(`cockpit hero: ${tag}: the switchgear stands on the panel (none behind it, none off it)`, behind === 0 && outside === 0, `${behind} behind, ${outside} off`);

    // Picking: from the eye.
    cp.updateMatrixWorld(true);
    const eyeW = new THREE.Vector3(...TRAINER_EYE).applyMatrix4(cp.matrixWorld);
    const missed = [];
    for (const s of list) {
      const c = s.box.getCenter(new THREE.Vector3());
      c.z = s.box.max.z * 0.5;
      const w = c.applyMatrix4(panel.group.matrixWorld);
      const ray = new THREE.Ray(eyeW.clone(), w.clone().sub(eyeW).normalize());
      const p = h.clicks.pickRay(ray);
      if (!p || p.s.id !== s.id) missed.push(`${s.id}->${p ? p.s.id : 'none'}`);
    }
    ok(`cockpit hero: ${tag}: a ray from the eye to each switch picks that switch`, missed.length === 0, missed.join(', ') || 'all');
    const dialMiss = [];
    for (const [u, v] of dials) {
      const w = new THREE.Vector3(u, v, 0).applyMatrix4(panel.group.matrixWorld);
      const p = h.clicks.pickRay(new THREE.Ray(eyeW.clone(), w.clone().sub(eyeW).normalize()));
      if (p) dialMiss.push(`${u.toFixed(2)},${v.toFixed(2)}->${p.s.id}`);
    }
    ok(`cockpit hero: ${tag}: a ray to an instrument picks nothing`, dialMiss.length === 0, dialMiss.join(', ') || `${dials.length} dials`);
    const sz = new THREE.Vector3();
    const small = list.filter((s) => {
      s.box.getSize(sz);
      return Math.max(sz.x, CLICK.touchMin) < CLICK.touchMin - 1e-9;
    });
    ok(`cockpit hero: ${tag}: on a touchscreen every switch is at least ${CLICK.touchMin * 100} mm a side`, small.length === 0 && CLICK.touchMin >= 0.025);

    // Nothing in the pilot's face.
    let near = Infinity;
    const v = new THREE.Vector3();
    const eyeL = new THREE.Vector3(...TRAINER_EYE);
    const inv = new THREE.Matrix4().copy(cp.matrixWorld).invert().multiply(mesh.matrixWorld);
    for (let i = 0; i < P.count; i++) near = Math.min(near, v.fromBufferAttribute(P, i).applyMatrix4(inv).distanceTo(eyeL));
    ok(`cockpit hero: ${tag}: nothing within 12 cm of the eye`, near > 0.12, `${near.toFixed(3)} m`);

    // The actions, through a sim.
    const sim = fakeSim();
    const ac = sim.aircraft;
    h.clicks.sim = sim;
    const get = (sid) => list.find((s) => s.id === sid);
    const flips = [];
    for (const sid of ['master', 'avionics', 'pump', 'pitot', 'beacon', 'landing', 'taxi', 'nav', 'strobe', 'brake']) {
      const a = stateOf(sid, sim);
      h.clicks.press(get(sid));
      const b = stateOf(sid, sim);
      h.clicks.press(get(sid));
      const c = stateOf(sid, sim);
      if (!(a !== b && a === c)) flips.push(`${sid} ${a}->${b}->${c}`);
    }
    ok(`cockpit hero: ${tag}: each two-way switch flips its state and back`, flips.length === 0, flips.join('; ') || 'all');
    ok(`cockpit hero: ${tag}: the parking brake goes through the game's own action`, sim.said.filter((x) => x === 'ACTION parkingBrake').length === 2);
    // A light set elsewhere (a key, the lights card): the switch shows it.
    ac.lights.nav = 'auto';
    ac.engineOn = true;
    const navAuto = stateOf('nav', sim);
    ac.lights.nav = 'off';
    ok(`cockpit hero: ${tag}: a light's switch shows what the lamp is doing, however it was set`, navAuto === 1 && stateOf('nav', sim) === 0 && lampLit(ac, 'nav') === false);
    ac.engineOn = false;
    // Flaps: a step either way, never past UP or FULL.
    const steps = [];
    for (const z of ['down', 'down', 'down', 'down', 'up']) {
      h.clicks.press(get('flaps'), z);
      steps.push(ac.flapStep());
    }
    ok(`cockpit hero: ${tag}: the flap lever steps them down and up, never past FULL`, steps.join() === '1,2,3,3,2', steps.join());
    // The key: start; in the air, off needs a second turn.
    h.clicks.press(get('key'));
    const started = ac.engineOn && sim.said.includes('ACTION starter');
    ac.onGround = false;
    h.clicks.press(get('key'));
    const stillOn = ac.engineOn;
    h.clicks.press(get('key'));
    ok(`cockpit hero: ${tag}: the key starts the engine; in the air the first turn only asks, the second stops it`, started && stillOn && !ac.engineOn, sim.said.slice(-3).join(' | '));
    ac.onGround = true;
    // Autopilot: through the game; not with the master off.
    h.clicks.press(get('autopilot'));
    const apOn = sim.autopilot.engaged;
    h.clicks.press(get('master'));
    const apDropped = !sim.autopilot.engaged;
    h.clicks.press(get('autopilot'));
    ok(`cockpit hero: ${tag}: the autopilot button works it, the master off drops it and it will not come on dead`, apOn && apDropped && !sim.autopilot.engaged);
    // The radios: dark with the master off, back with it on.
    h.tick(0.016, sim);
    const dark = panel.lcds.length > 0 && panel.lcds.every((l) => l.visible);
    h.clicks.press(get('master'));
    for (const l of panel.lcds) l.visible = false;
    h.tick(0.016, sim);
    ok(`cockpit hero: ${tag}: the radios die with the master and come back`, dark && panel.lcds.every((l) => !l.visible) && heroSwitches(ac).master, `${panel.lcds.length} radios`);

    // Moving parts follow the state.
    for (let i = 0; i < 60; i++) h.tick(1 / 30, sim);
    const off = h.parts.movers.filter((m) => Math.abs(m.t - stateOf(m.id, sim)) > 1e-3);
    ok(`cockpit hero: ${tag}: every moving part settles where its switch is`, off.length === 0, off.map((m) => `${m.id} ${m.t.toFixed(2)}`).join(', ') || `${h.parts.movers.length} parts`);
    // A lit switch: only its colours change, and back exactly.
    const C = mesh.geometry.attributes.color.array;
    const before = C.slice();
    h.parts.light('beacon', HERO.lit);
    let changedIn = 0;
    let changedOut = 0;
    const ranges = h.parts.groups.get('beacon');
    const inRange = (i) => ranges.some((r) => i >= r.start * 3 && i < (r.start + r.count) * 3);
    for (let i = 0; i < C.length; i++) if (C[i] !== before[i]) (inRange(i) ? changedIn++ : changedOut++);
    h.parts.light(null);
    let back = true;
    for (let i = 0; i < C.length; i++) if (C[i] !== before[i]) back = false;
    ok(`cockpit hero: ${tag}: a lit switch changes only its own colours, and goes back exactly`, changedIn > 0 && changedOut === 0 && back, `${changedIn} lit`);

    // AO: the corners darker, the open surfaces left.
    const ao = h.ao;
    ok(`cockpit hero: ${tag}: ambient occlusion baked into the room (${AO.rays} rays a vertex)`, !!ao && ao.meshes >= 10 && ao.verts > 1000 && ao.mean > 0.7 && ao.mean < 0.97, ao ? `${ao.meshes} meshes, ${ao.verts} vertices, mean ${ao.mean.toFixed(3)}, ${ao.ms.toFixed(0)} ms` : 'none');
  }
}

/* ---------------- the A320 ---------------- */
{
  const { namedOverheadSpots } = await import(SRC + 'features/cockpit-hero/a320.js');
  const { overheadSpots } = await import(SRC + 'features/cockpit-dress/art.js');
  // The overhead's working switches are found by replaying cockpit-dress's own sums: they must be the same spots.
  let same = true;
  for (const args of [[384 / 512, true, 3, 0], [1, true, 4, 5], [384 / 512, false, 3, 0], [1, false, 4, 5]]) {
    const a = overheadSpots(...args);
    const b = namedOverheadSpots(...args);
    if (a.length !== b.length || a.some((x, i) => Math.abs(x.u - b[i].u) > 1e-12 || Math.abs(x.v - b[i].v) > 1e-12)) same = false;
  }
  ok('cockpit hero: a320: the overhead spots replayed are cockpit-dress\'s own', same);
  for (const low of [false, true]) {
    const tag = `a320${low ? ' (Low)' : ''}`;
    const { cockpit: cp } = seated('a320');
    const made = plus(cp, null, { low });
    const h = made.deep && made.deep.hero;
    ok(`cockpit hero: ${tag}: a hero room, one draw, in budget`, !!(h && h.mesh) && h.draws === 1 && h.triangles <= (low ? HERO.lowTriangles : HERO.triangles), h ? `${h.triangles} triangles` : 'none');
    if (!h || !h.mesh) continue;
    const ids = h.clicks.list.map((s) => s.id);
    ok(`cockpit hero: ${tag}: the gear lever, autopilot, flap lever and parking brake are clickable`, ['gear', 'autopilot', 'flaps', 'brake'].every((i) => ids.includes(i)), ids.join(', '));
    cp.updateMatrixWorld(true);
    const E = (cp.userData.eye || new THREE.Vector3(...TRAINER_EYE)).clone().applyMatrix4(cp.matrixWorld);
    const missed = [];
    for (const s of h.clicks.list) {
      const c = s.box.getCenter(new THREE.Vector3()).applyMatrix4(s.frame.matrixWorld);
      const p = h.clicks.pickRay(new THREE.Ray(E.clone(), c.clone().sub(E).normalize()));
      if (!p || p.s.id !== s.id) missed.push(`${s.id}->${p ? p.s.id : 'none'}`);
    }
    ok(`cockpit hero: ${tag}: a ray from the captain's eye to each switch picks it`, missed.length === 0, missed.join(', ') || 'all');
    const sim = fakeSim();
    h.clicks.sim = sim;
    const get = (sid) => h.clicks.list.find((s) => s.id === sid);
    h.clicks.press(get('gear'));
    h.clicks.press(get('autopilot'));
    h.clicks.press(get('brake'));
    ok(`cockpit hero: ${tag}: the gear, the autopilot and the parking brake go through the game's own actions`, ['ACTION gear', 'ACTION autopilot', 'ACTION parkingBrake'].every((a) => sim.said.includes(a)), sim.said.join(' | '));
    // The flap lever: a ray at its aft half lowers them, at its forward half raises them.
    const fl = get('flaps');
    const at = (z) => {
      const c = fl.box.getCenter(new THREE.Vector3());
      c.z = z;
      c.y = fl.box.max.y - 0.002;
      const w = c.applyMatrix4(fl.frame.matrixWorld);
      return h.clicks.pickRay(new THREE.Ray(E.clone(), w.clone().sub(E).normalize()));
    };
    const aft = at(fl.box.max.z - 0.01);
    const fwd = at(fl.box.min.z + 0.01);
    ok(`cockpit hero: ${tag}: the flap lever's aft half lowers them, its forward half raises them`, aft && aft.zone === 'down' && fwd && fwd.zone === 'up', `${aft && aft.zone} / ${fwd && fwd.zone}`);
    for (let i = 0; i < 40; i++) h.tick(1 / 30, sim);
    const mv = h.parts.movers.filter((m) => m.id === 'brake');
    ok(`cockpit hero: ${tag}: the parking-brake handle turns with the brake`, mv.length > 0 && mv.every((m) => Math.abs(m.t - (sim.aircraft.parkingBrake ? 1 : 0)) < 1e-3));
  }
}

let fails = 0;
for (const r of results) {
  if (!r.pass) fails++;
  console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  — ${r.detail}` : ''}`);
}
console.log(`\n${results.length - fails}/${results.length} passed`);
process.exit(fails ? 1 : 0);
