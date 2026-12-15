/**
 * The damage model (src/features/damage-model.js, damage/rules.js), in node,
 * on the real flight model:
 *
 *   1. RULES. Engines one by one, a tree, the sea, a folding gear leg.
 *   2. NOTHING HURT, NOTHING CHANGES. An empty `hurt` record and a strike
 *      hook that declines fly the same flight to the last bit.
 *   3. PER PART. A dead engine on one side swings the nose towards it; jammed
 *      flaps stay put; a folded leg scrapes and slews but does not crash.
 *   4. A TREE. A wing tip through a trunk slows her, hurts that wing, flies
 *      on; the nose into one at speed still crashes; damage off, it crashes.
 *   5. THE SEA. A light aeroplane's wing tip brushing the sea skims (no crash,
 *      a tug); without the hook, or steep, it is the old "into the sea".
 *
 *   6. A TREE ANYWHERE ON HER (the owner, 2026-12-14). A trunk half way along
 *      the wing hurts that wing and she flies on (it used to pass clean
 *      through); the leaves round a trunk are a scratch; a wheel through a
 *      trunk loses the leg; the nose into one still crashes.
 *   7. THE UNDERCARRIAGE BREAKS, whole, in the default settings: the numbers
 *      per kind of aeroplane (rules.js GEAR), a hard touchdown, a sideways
 *      one, a wheel into something, rough ground; she sits down and slides,
 *      she does not crash; a new flight starts whole.
 *
 * Run: node tests/features/damage-model.mjs
 */

globalThis.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0,
    height: 0,
    style: {},
  }),
  body: { appendChild() {} },
};

const root = new URL('../../src/', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
const THREE = await imp('vendor/three.module.js');
const P = await imp('aircraft/physics.js');
const TER = await imp('world/terrain.js');
const R = await imp('features/damage/rules.js');
const DM = await imp('features/damage-model.js');
TER.applyMap(TER.MAP.id);

let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? '  — ' + detail : ''}`);
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const f2 = (v) => (Math.round(v * 100) / 100).toString();

/* ---- 1. rules ---------------------------------------------------------------- */
{
  const whole = R.engineShare([{ x: -5, d: 0 }, { x: 5, d: 0 }]);
  ok('rules: two whole engines give full thrust and no yaw', whole.thrust === 1 && whole.yawArm === 0);
  const leftDead = R.engineShare([{ x: -5, d: 1 }, { x: 5, d: 0 }]);
  ok('rules: the left engine dead — half the thrust, the right one pushing the nose LEFT (+)', leftDead.thrust === 0.5 && leftDead.yawArm === 5, JSON.stringify(leftDead));
  const leftHurt = R.engineShare([{ x: -5, d: 0.5 }, { x: 5, d: 0 }]);
  ok('rules: a half-hurt engine gives 1 - 0.85 x 0.5 of its share, and a smaller swing', Math.abs(leftHurt.thrust - (1 + 0.575) / 2) < 1e-9 && leftHurt.yawArm > 0 && leftHurt.yawArm < 5, JSON.stringify(leftHurt));
  const hits = R.engineHits([{ x: -10 }, { x: -4 }, { x: 4 }, { x: 10 }], -1, -9, 0.6, 6);
  ok('rules: a knock near the left outer engine hurts it most, the inner less, the right ones not at all', hits[0] > hits[1] && hits[1] >= 0 && hits[2] === 0 && hits[3] === 0, hits.map(f2).join(','));
  ok('rules: a wing at the leak level holes its tank; below it does not', R.leakRate(0.3) > 0 && R.leakRate(0.29) === 0);
  ok('rules: a wrecked gear folds on any arrival, a half one on a firm one, a whole one never', R.gearFolds(1, 50) && R.gearFolds(0.5, 600) && !R.gearFolds(0.5, 300) && !R.gearFolds(0.2, 2000));
  const tip = R.treeBlow({ part: 'leftWing', speed: 50, mass: 1100, trunk: 1.2, height: 10 });
  ok('rules: a light aeroplane\'s wing tip through a tree at 50 m/s — hurt, slowed a little, flying', !tip.crash && tip.keep < 1 && tip.keep > 0.9 && tip.severity > 0.1, JSON.stringify(tip));
  const jet = R.treeBlow({ part: 'rightWing', speed: 75, mass: 64000, trunk: 1.5, height: 14 });
  ok('rules: an airliner\'s wing tip through the same — it barely notices the speed', !jet.crash && jet.keep > 0.999, f2(jet.keep));
  const nose = R.treeBlow({ part: 'nose', speed: 45, mass: 1100, trunk: 1.2, height: 10 });
  ok('rules: the nose into a trunk at 45 m/s is the big hit — a crash', nose.crash);
  const tail = R.treeBlow({ part: 'tail', speed: 40, mass: 1100, trunk: 1.2, height: 8 });
  ok('rules: the tail through a tree at 40 m/s is a hurt tail', !tail.crash && tail.severity > 0, JSON.stringify(tail));
  const stop = R.treeBlow({ part: 'leftWing', speed: 18, mass: 900, trunk: 2.2, height: 22 });
  ok('rules: a tree that would take more than half of what you have is a stop — a crash', stop.crash, JSON.stringify(stop));
  ok('rules: a light aeroplane\'s wing tip brushing the sea skims', R.skimOk({ part: 'leftWing', closing: 1, speed: 35, depth: 0.2, light: true, damageOn: false }));
  ok('rules: a heavy one only with the damage model on', !R.skimOk({ part: 'leftWing', closing: 1, speed: 60, depth: 0.2, light: false, damageOn: false }) && R.skimOk({ part: 'leftWing', closing: 1, speed: 60, depth: 0.2, light: false, damageOn: true }));
  ok('rules: steep (3.5 m/s down), fast or deep is a dig-in', !R.skimOk({ part: 'leftWing', closing: 3.5, speed: 35, depth: 0.2, light: true }) && !R.skimOk({ part: 'leftWing', closing: 1, speed: 90, depth: 0.2, light: true }) && !R.skimOk({ part: 'leftWing', closing: 1, speed: 35, depth: 1.2, light: true }));
  ok('rules: the nose and the tail never skim', !R.skimOk({ part: 'nose', closing: 0.2, speed: 30, depth: 0.1, light: true }) && !R.skimOk({ part: 'tail', closing: 0.2, speed: 30, depth: 0.1, light: true }));
  ok('rules: bands are the HUD\'s own (0 green .. 3 red)', R.band(0) === 0 && R.band(0.2) === 1 && R.band(0.5) === 2 && R.band(0.9) === 3);
}

/* ---- 2. nothing hurt, nothing changes ----------------------------------------- */
const weather = {
  windVector: (o) => (o || new THREE.Vector3()).set(3, 0, -2),
  gustVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0),
  turbulenceLevel: () => 0,
  cond: { rain: 0, cloud: 0 },
  time_s: 0,
  downdraft: 0,
  vortex: null,
};
function fly(id, setup, seconds = 10, ctrl = null, each = null) {
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  ac.mode = 'realistic';
  ac.reset({ pos: V(-1500, 0, 0), headingDeg: 90, speed: id === 'skylark' ? 50 : 110, altAGL: 600, engineOn: true });
  if (setup) setup(ac);
  for (let f = 0; f < seconds * 60; f++) {
    const t = f / 60;
    ac.controls.throttle = 0.75;
    ac.controls.pitch = ctrl ? ctrl.pitch : 0.15 * Math.sin(t * 0.9);
    ac.controls.roll = ctrl ? ctrl.roll : 0.2 * Math.sin(t * 0.5);
    ac.controls.yaw = ctrl ? ctrl.yaw : 0.1 * Math.sin(t * 1.3);
    ac.update(1 / 120, weather);
    ac.update(1 / 120, weather);
    if (each) each(ac, t);
    if (ac.crashed) break;
  }
  return { ac, state: [...ac.pos.toArray(), ...ac.quat.toArray(), ...ac.vel.toArray(), ...ac.omega.toArray()] };
}
for (const id of ['skylark', 'meridian']) {
  const a = fly(id, null);
  const b = fly(id, (ac) => {
    ac.hurt = { thrust: 1, yawArm: 0, flapsJam: false, rudderJam: null, gearGone: null, leak: 0, leakSide: 0, engines: null };
    ac.strikeHook = () => false;
    ac.sweepHook = DM.sweep;
    ac.survivableStrikes = true;
  });
  ok(`unchanged: ${id} — an empty hurt record and the hook fly the same flight to the last bit`, a.state.every(Number.isFinite) && a.state.every((v, i) => Object.is(v, b.state[i])), a.state.slice(0, 3).map(f2).join(','));
}

/* ---- 3. per part ---------------------------------------------------------------- */
{
  const hold = { pitch: 0, roll: 0, yaw: 0 };
  const yawRate = (setup) => {
    let sum = 0;
    let n = 0;
    fly('meridian', setup, 4, hold, (ac) => {
      sum += ac.omega.y;
      n++;
    });
    return sum / Math.max(1, n);
  };
  const base = yawRate(null);
  const deadLeft = yawRate((ac) => {
    ac.hurt = { thrust: 1, yawArm: 0, flapsJam: false, rudderJam: null, gearGone: null, ...R.engineShare([{ x: -4, d: 1 }, { x: 4, d: 0 }]) };
  });
  const deadRight = yawRate((ac) => {
    ac.hurt = { thrust: 1, yawArm: 0, flapsJam: false, rudderJam: null, gearGone: null, ...R.engineShare([{ x: -4, d: 0 }, { x: 4, d: 1 }]) };
  });
  ok('per part: a dead left engine yaws the nose left (+), a dead right one right (-), against the whole pair', deadLeft > base && deadRight < base, `${f2(deadLeft * 1000)} / ${f2(base * 1000)} / ${f2(deadRight * 1000)} mrad/s`);
  const flaps = fly('skylark', (ac) => {
    ac.hurt = { thrust: 1, yawArm: 0, flapsJam: true, rudderJam: null, gearGone: null };
    ac.flapsTarget = 1;
  }, 5, hold);
  ok('per part: jammed flaps stay where they were when the lever goes down', flaps.ac.flaps === 0, f2(flaps.ac.flaps));
  const free = fly('skylark', (ac) => {
    ac.flapsTarget = 1;
  }, 5, hold);
  ok('per part: (and without the jam they run out)', free.ac.flaps > 0.9, f2(free.ac.flaps));
}
{
  // A folded left main leg on the runway at a roll: she sits down on that side and scrapes, and does not crash.
  const roll = (gone) => {
    P.applyAircraft('skylark');
    const ac = new P.Aircraft();
    ac.mode = 'realistic';
    const a = TER.AIRPORT || { x: 0, z: 0 };
    ac.reset({ pos: V(a.x || 0, 0, a.z || 0), headingDeg: a.headingDeg || 0, speed: 20, altAGL: null, engineOn: true });
    ac.survivableStrikes = true;
    if (gone) ac.hurt = { thrust: 1, yawArm: 0, flapsJam: false, rudderJam: null, gearGone: { left: true } };
    const v0 = ac.groundSpeed || 20;
    for (let f = 0; f < 3 * 120; f++) {
      ac.controls.throttle = 0;
      ac.update(1 / 120, weather);
      if (ac.crashed) break;
    }
    return { ac, v0 };
  };
  const whole = roll(false);
  const folded = roll(true);
  ok('per part: a folded main leg — no crash, she sits down on that side', !folded.ac.crashed && folded.ac.bankAngleDeg() < whole.ac.bankAngleDeg() - 1, `bank ${f2(folded.ac.bankAngleDeg())} vs ${f2(whole.ac.bankAngleDeg())}${folded.ac.crashed ? ' crashed: ' + folded.ac.crashReason : ''}`);
  ok('per part: and the scrape slows her more than rolling on the wheel', folded.ac.groundSpeed < whole.ac.groundSpeed, `${f2(folded.ac.groundSpeed)} vs ${f2(whole.ac.groundSpeed)} m/s`);
}

/* ---- 4. a tree ------------------------------------------------------------------ */
function treeRun({ id = 'skylark', part = 'leftWing', damage = true, hook = true, speed = 50, trunk = 1.4 }) {
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  ac.mode = 'realistic';
  ac.reset({ pos: V(-1500, 0, 0), headingDeg: 90, speed, altAGL: 300, engineOn: true });
  ac.survivableStrikes = damage;
  if (hook) ac.strikeHook = DM.strike;
  const hp = P.SPEC.hardPoints.find((h) => h.part === part);
  const at = hp.pos.clone().applyQuaternion(ac.quat).add(ac.pos);
  const fwd = V(0, 0, -1).applyQuaternion(ac.quat);
  at.addScaledVector(fwd, 15);
  const box = TER.addObstacle({ x0: at.x - trunk / 2, x1: at.x + trunk / 2, z0: at.z - trunk / 2, z1: at.z + trunk / 2, y0: at.y - 4, y1: at.y + 4, what: 'You flew into a tree' });
  const v0 = ac.vel.length();
  let hitT = -1;
  for (let f = 0; f < 120 * 1.2; f++) {
    ac.controls.throttle = 0;
    ac.update(1 / 120, weather);
    if (hitT < 0 && ac.damage[part] > 0) hitT = f;
    if (ac.crashed) break;
  }
  const i = TER.OBSTACLES.indexOf(box);
  if (i >= 0) TER.OBSTACLES.splice(i, 1);
  return { ac, v0, v: ac.vel.length(), hit: hitT >= 0 };
}
{
  const tip = treeRun({});
  ok('tree: a wing tip through a trunk — hurt, flying on', tip.hit && !tip.ac.crashed && tip.ac.damage.leftWing > 0.08, `left wing ${f2(tip.ac.damage.leftWing)}${tip.ac.crashed ? ', crashed: ' + tip.ac.crashReason : ''}`);
  const clear = treeRun({ trunk: 0.01 });
  ok('tree: and slowed by it, against the same flight past a twig', tip.v < clear.v - 0.2, `${f2(tip.v)} vs ${f2(clear.v)} m/s`);
  const nose = treeRun({ part: 'nose', speed: 50 });
  ok('tree: the nose into a trunk at 50 m/s still crashes', nose.ac.crashed, nose.ac.crashReason);
  const off = treeRun({ damage: false });
  ok('tree: with the damage model off, the wing tip crashes as it always did', off.ac.crashed && /tree/i.test(off.ac.crashReason), off.ac.crashReason);
}

/* ---- 5. the sea ----------------------------------------------------------------- */
{
  // Somewhere open sea.
  let sea = null;
  for (let r = 3000; r < 60000 && !sea; r += 1500) {
    for (let a = 0; a < 8 && !sea; a++) {
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      if (TER.heightAt(x, z) < -5 && TER.heightAt(x + 300, z) < -5 && TER.heightAt(x, z + 300) < -5 && TER.heightAt(x - 300, z) < -5) sea = { x, z };
    }
  }
  ok('sea: found open sea to try it on', !!sea, sea ? `${Math.round(sea.x)}, ${Math.round(sea.z)}` : '');
  const dip = ({ hook = true, down = 0.6, id = 'skylark', damage = false }) => {
    P.applyAircraft(id);
    const ac = new P.Aircraft();
    ac.mode = 'realistic';
    ac.reset({ pos: V(sea.x, 0, sea.z), headingDeg: 90, speed: 32, altAGL: 50, engineOn: true });
    ac.survivableStrikes = damage;
    if (hook) ac.strikeHook = DM.strike;
    // Banked 24 degrees, low enough that the low tip is 15 cm under.
    const bank = (24 * Math.PI) / 180;
    const q = new THREE.Quaternion().setFromAxisAngle(V(0, 0, -1).applyQuaternion(ac.quat), bank);
    ac.quat.premultiply(q);
    const tip = P.SPEC.hardPoints.find((h) => h.part === 'leftWing').pos.clone().applyQuaternion(ac.quat);
    const other = P.SPEC.hardPoints.find((h) => h.part === 'rightWing').pos.clone().applyQuaternion(ac.quat);
    const low = tip.y < other.y ? tip : other;
    ac.pos.y = -low.y - 0.15;
    ac.vel.y = -down;
    const v0 = Math.hypot(ac.vel.x, ac.vel.z);
    for (let f = 0; f < 30; f++) {
      ac.update(1 / 120, weather);
      if (ac.crashed) break;
    }
    return { ac, v0, v: Math.hypot(ac.vel.x, ac.vel.z) };
  };
  if (sea) {
    const s = dip({});
    ok('sea: a light aeroplane\'s wing tip brushing the sea skims — no crash, a tug on the speed', !s.ac.crashed && s.v < s.v0, `${f2(s.v0)} -> ${f2(s.v)} m/s${s.ac.crashed ? ', crashed: ' + s.ac.crashReason : ''}`);
    const n = dip({ hook: false });
    ok('sea: without the damage model\'s hook it is the old "into the sea"', n.ac.crashed && /sea/i.test(n.ac.crashReason), n.ac.crashReason);
    const steep = dip({ down: 6 });
    ok('sea: coming down steeply onto it is still a dig-in', steep.ac.crashed, steep.ac.crashReason);
    const big = dip({ id: 'meridian' });
    ok('sea: a heavier aeroplane with the damage model off digs in as before', big.ac.crashed, big.ac.crashReason);
  }
}

/* ---- 6. a tree anywhere on her --------------------------------------------------- */
const calm = { ...weather, windVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0) };
const hooked = (id) => {
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  ac.mode = 'realistic';
  // The game's own wiring (damage-model.js attach), which is on in the default settings.
  ac.survivableStrikes = true;
  ac.strikeHook = DM.strike;
  ac.sweepHook = DM.sweep;
  ac.on(P.EVENTS.TOUCHDOWN, (g) => {
    ac._td = ac._td || g;
    if (!g.crashed) DM.touchdown(ac, g);
  });
  return ac;
};
const hurtParts = (ac) => Object.fromEntries(Object.entries(ac.damage).filter(([, v]) => v > 0).map(([k, v]) => [k, +v.toFixed(2)]));
/** A 12 m tree `ahead` of body point `local`. `drop`: its trunk's top that far under the point (the leaves only). `sweep`: with the walk along the wing, or as it was. */
function treeAt({ id = 'skylark', local, speed = 50, drop = null, sweep = true, ahead = 15 }) {
  const ac = hooked(id);
  ac.reset({ pos: V(-1500, 0, 0), headingDeg: 90, speed, altAGL: 300, engineOn: true });
  ac.survivableStrikes = true;
  if (!sweep) ac.sweepHook = null;
  const at = local(P.SPEC).applyQuaternion(ac.quat).add(ac.pos).addScaledVector(V(0, 0, -1).applyQuaternion(ac.quat), ahead);
  const y1 = drop == null ? at.y + 5 : at.y - drop;
  const box = TER.addObstacle({ x0: at.x - 0.7, x1: at.x + 0.7, z0: at.z - 0.7, z1: at.z + 0.7, y0: y1 - 12 * 0.86, y1, what: 'You flew into a tree' });
  const s0 = DM.debugStats();
  const v0 = ac.vel.length();
  for (let f = 0; f < 120; f++) {
    ac.controls.throttle = 0;
    ac.update(1 / 120, calm);
    if (ac.crashed) break;
  }
  TER.OBSTACLES.splice(TER.OBSTACLES.indexOf(box), 1);
  const s1 = DM.debugStats();
  return { ac, v0, v: ac.vel.length(), sounds: { tree: s1.sounds.tree - s0.sounds.tree, leaves: s1.sounds.leaves - s0.sounds.leaves, crack: s1.sounds.crack - s0.sounds.crack }, marks: s1.queued - s0.queued };
}
const alongWing = (k, side = -1) => (SPEC) => {
  const tip = SPEC.hardPoints.find((h) => h.part === (side < 0 ? 'leftWing' : 'rightWing')).pos;
  return V(tip.x * k, tip.y, tip.z);
};
{
  const old = treeAt({ local: alongWing(0.5), sweep: false });
  ok('tree anywhere: (as it was — a trunk half way along the wing passed clean through, nothing hurt)', !old.ac.crashed && old.ac.damage.leftWing === 0, JSON.stringify(hurtParts(old.ac)));
  for (const k of [0.25, 0.5, 0.75]) {
    const t = treeAt({ local: alongWing(k) });
    ok(`tree anywhere: a trunk ${k * 100}% of the way along the left wing — that wing hurt, slowed, flying on`, !t.ac.crashed && t.ac.damage.leftWing > 0.08 && t.ac.damage.rightWing === 0 && t.v < t.v0 - 0.5, `${JSON.stringify(hurtParts(t.ac))}, ${f2(t.v0)} -> ${f2(t.v)} m/s${t.ac.crashed ? ', crashed: ' + t.ac.crashReason : ''}`);
    ok(`tree anywhere: …the crunch is asked for, and the mark at that spot (${k * 100}%)`, t.sounds.tree === 1 && t.marks === 1, JSON.stringify(t));
  }
  const right = treeAt({ local: alongWing(0.6, 1) });
  ok('tree anywhere: the right wing the same', !right.ac.crashed && right.ac.damage.rightWing > 0.08 && right.ac.damage.leftWing === 0, JSON.stringify(hurtParts(right.ac)));
  const jet = treeAt({ id: 'b737', local: alongWing(0.4), speed: 75 });
  ok('tree anywhere: an airliner\'s wing through a trunk — hurt, barely slowed, flying on', !jet.ac.crashed && jet.ac.damage.leftWing > 0.08 && jet.v > jet.v0 - 3, `${JSON.stringify(hurtParts(jet.ac))}, ${f2(jet.v0)} -> ${f2(jet.v)} m/s`);
  const twin = treeAt({ id: 'b737', local: (SPEC) => V(-5.5, -1.6, -1), speed: 75 });
  ok('tree anywhere: an engine under the wing through a trunk hurts that wing', !twin.ac.crashed && twin.ac.damage.leftWing > 0.08, JSON.stringify(hurtParts(twin.ac)));
  const nose = treeAt({ local: (SPEC) => SPEC.hardPoints.find((h) => h.part === 'nose').pos.clone() });
  ok('tree anywhere: the nose into a trunk at 50 m/s still crashes', nose.ac.crashed && /tree/i.test(nose.ac.crashReason), nose.ac.crashReason);
  const stop = treeAt({ local: alongWing(0.3), speed: 18, ahead: 6 });
  ok('tree anywhere: a tree that would stop her (the inner wing into it at 18 m/s) still crashes', stop.ac.crashed && /tree/i.test(stop.ac.crashReason), stop.ac.crashReason || JSON.stringify(hurtParts(stop.ac)));
  const leafy = treeAt({ local: alongWing(0.6), drop: 1 });
  ok('leaves: through the canopy over a trunk — a scratch on that wing, never a crash', !leafy.ac.crashed && leafy.ac.damage.leftWing > 0 && leafy.ac.damage.leftWing <= R.CANOPY.MAX_KNOCK + 1e-9, JSON.stringify(hurtParts(leafy.ac)));
  ok('leaves: the rustle is asked for (not the crunch), and leaves on the wing', leafy.sounds.leaves >= 1 && leafy.sounds.tree === 0 && leafy.marks >= 1, JSON.stringify(leafy.sounds));
  const can = R.canopyOf({ x0: 0, x1: 1.4, z0: 0, z1: 1.4, y0: 10, y1: 10 + 12 * 0.86 });
  ok('leaves: a 12 m tree\'s canopy is about 2.5 m round its trunk, from 45% of its height to its top', Math.abs(can.r - 2.55) < 0.1 && Math.abs(can.y0 - 15.4) < 0.01 && Math.abs(can.y1 - 22) < 0.01, JSON.stringify(can));
  ok('leaves: the knock is 0.03 at a walk and 0.1 at 80 m/s and past', Math.abs(R.brush(0) - 0.03) < 1e-9 && Math.abs(R.brush(80) - 0.1) < 1e-9 && R.brush(200) === R.brush(80));
  // A wheel through a trunk in the air: the leg goes with it.
  const wheel = treeAt({ local: (SPEC) => SPEC.gearPoints.find((g) => g.name === 'left').pos.clone().add(V(0, 0.2, 0)), drop: -0.6 });
  ok('tree anywhere: a wheel through a treetop in flight tears that leg off — and she flies on', !wheel.ac.crashed && !!(wheel.ac.hurt && wheel.ac.hurt.gearGone && wheel.ac.hurt.gearGone.left) && !!(wheel.ac.hurt.gearTorn && wheel.ac.hurt.gearTorn.left) && wheel.sounds.crack === 1, `${JSON.stringify(wheel.ac.hurt && wheel.ac.hurt.gearGone)} ${JSON.stringify(hurtParts(wheel.ac))}${wheel.ac.crashed ? ' crashed: ' + wheel.ac.crashReason : ''}`);
}

/* ---- 7. the undercarriage breaks -------------------------------------------------- */
{
  const G = R.GEAR;
  ok('gear rules: light under 3 t, heavy from 15 t, medium between, naval by class or hook', R.gearClass({ mass: 1100 }) === 'light' && R.gearClass({ mass: 7200 }) === 'medium' && R.gearClass({ mass: 18000 }) === 'heavy' && R.gearClass({ mass: 6800, cls: 'Carrier' }) === 'naval' && R.gearClass({ mass: 6800, hook: true }) === 'naval');
  ok('gear rules: the numbers — sink 640 / 700 / 660 / 860 ft/min, side 6.5 / 8 / 10 / 10 m/s, taxi 4 / 5 / 6 / 5 m/s', [G.light, G.medium, G.heavy, G.naval].map((g) => g.sink).join() === '640,700,660,860' && [G.light, G.medium, G.heavy, G.naval].map((g) => g.side).join() === '6.5,8,10,10' && [G.light, G.medium, G.heavy, G.naval].map((g) => g.taxi).join() === '4,5,6,5');
  ok('gear rules: every line is above the firm-landing band (560) and under the crash line (900; Easy 1350, Realistic 820)', ['light', 'medium', 'heavy', 'naval'].every((k) => R.gearSinkLimit(k, 1) > 560 && R.gearSinkLimit(k, 1) < 900 && R.gearSinkLimit(k, R.gearForgiving('easy')) < 1350 && R.gearSinkLimit(k, R.gearForgiving('realistic')) > 560 && R.gearSinkLimit(k, R.gearForgiving('realistic')) < 820 && R.gearSinkLimit(k, 0.5, true) >= G.FLOOR_FPM));
  ok('gear rules: a firm landing (500 ft/min) breaks nothing on any kind', ['light', 'medium', 'heavy', 'naval'].every((k) => R.gearBreak({ kind: k, sinkFpm: 500 }) === null));
  ok('gear rules: 700 ft/min breaks a light aeroplane\'s leg and an airliner\'s, not a carrier jet\'s', !!R.gearBreak({ kind: 'light', sinkFpm: 700 }).legs && !!R.gearBreak({ kind: 'heavy', sinkFpm: 700 }).legs && R.gearBreak({ kind: 'naval', sinkFpm: 700 }) === null);
  ok('gear rules: just under the line is a knock on the gear, not a break', R.gearBreak({ kind: 'light', sinkFpm: 600 }).knock === G.KNOCK && !R.gearBreak({ kind: 'light', sinkFpm: 600 }).legs);
  ok('gear rules: the leg on the low wing\'s side goes; nose-first, the nose leg; much harder, both main legs', R.gearBreak({ kind: 'light', sinkFpm: 700, bankDeg: 4 }).legs.join() === 'right' && R.gearBreak({ kind: 'light', sinkFpm: 700, bankDeg: -4 }).legs.join() === 'left' && R.gearBreak({ kind: 'light', sinkFpm: 700, noseFirst: true }).legs.join() === 'nose' && R.gearBreak({ kind: 'light', sinkFpm: 850 }).legs.length === 2);
  ok('gear rules: sideways past the line takes the leg on the side she slides towards; under it, nothing', R.gearBreak({ kind: 'light', sinkFpm: 200, sideMs: 7 }).legs.join() === 'right' && R.gearBreak({ kind: 'light', sinkFpm: 200, sideMs: -7 }).legs.join() === 'left' && R.gearBreak({ kind: 'light', sinkFpm: 200, sideMs: 6 }) === null && R.gearBreak({ kind: 'heavy', sinkFpm: 200, sideMs: 9 }) === null && !!R.gearBreak({ kind: 'heavy', sinkFpm: 200, sideMs: 11 }).legs);
  ok('gear rules: rough ground lowers the line (an airliner\'s to 0.6 of it, never under the floor)', R.gearSinkLimit('heavy', 1, true) === G.FLOOR_FPM && R.gearSinkLimit('light', 1, true) === G.FLOOR_FPM && R.gearSinkLimit('naval', 1, true) === 860 * 0.75);
  const t = (c) => R.taxiStrike({ kind: 'light', closing: c });
  ok('gear rules: a wheel into something — under 4 m/s a bump, over it a broken leg, past 12 torn off', !t(2).breaks && t(2).knock > 0 && t(5).breaks && !t(5).tear && t(13).breaks && t(13).tear);
  ok('gear rules: rough ground wears the gear only past the line (40 m/s light, 26 heavy)', R.roughWear('light', 39) === 0 && R.roughWear('light', 45) > 0 && R.roughWear('heavy', 25) === 0 && R.roughWear('heavy', 50) > R.roughWear('heavy', 30));
}
/** On the runway at `speed`, lifted a little and let down at `fpm` (the touchdown's own reading is a little more). */
function arrive(id, fpm, { speed = null, side = 0, pitch = 4, bank = 0, secs = 6, difficulty = null } = {}) {
  const ac = hooked(id);
  const a = TER.AIRPORT || { x: 0, z: 0 };
  ac.reset({ pos: V(a.x || 0, 0, a.z || 0), headingDeg: a.headingDeg || 0, speed: speed == null ? (P.SPEC.mass < 3000 ? 28 : 50) : speed, altAGL: null, engineOn: true });
  ac.survivableStrikes = true;
  if (difficulty) ac.difficulty = difficulty;
  for (let f = 0; f < 60; f++) ac.update(1 / 120, calm);
  ac._td = null;
  ac.pos.y += 0.25;
  ac.vel.y = -fpm / 196.85;
  ac.onGround = false;
  ac.airborneTime = 3;
  if (side) ac.vel.addScaledVector(V(1, 0, 0).applyQuaternion(ac.quat), side);
  if (pitch) ac.quat.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (pitch * Math.PI) / 180));
  if (bank) ac.quat.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, -1), (bank * Math.PI) / 180));
  let maxBank = 0;
  for (let f = 0; f < 120 * secs; f++) {
    ac.controls.throttle = 0;
    ac.update(1 / 120, calm);
    maxBank = Math.max(maxBank, Math.abs(ac.bankAngleDeg()));
    if (ac.crashed) break;
  }
  return { ac, td: ac._td ? ac._td.vsFpm : 0, gone: (ac.hurt && ac.hurt.gearGone) || {}, maxBank };
}
const said = (x) => `touched at ${x.td} ft/min, gone ${JSON.stringify(x.gone)}, gear ${f2(x.ac.damage.gear)}, bank up to ${f2(x.maxBank)}${x.ac.crashed ? ', CRASHED: ' + x.ac.crashReason : ''}`;
{
  const firm = arrive('skylark', 380);
  ok('gear: a firm landing on a whole gear — nothing breaks, nothing hurt', !firm.ac.crashed && !firm.ac.hurt && firm.ac.damage.gear === 0, said(firm));
  const hard = arrive('skylark', 680);
  ok('gear: a Skylark put down at about 700 ft/min — a main leg breaks, no crash', !hard.ac.crashed && (hard.gone.left === true || hard.gone.right === true) && hard.td > 640 && hard.td < 900, said(hard));
  ok('gear: …she sits down on that side (banked over, not on her back) and slides, slowing', hard.maxBank > 3 && hard.maxBank < 25 && hard.ac.groundSpeed < 25, `${said(hard)}, ${f2(hard.ac.groundSpeed)} m/s`);
  ok('gear: …and the diagram\'s gear is hurt', hard.ac.damage.gear >= 0.3);
  const jet = arrive('b737', 700);
  ok('gear: a 737 at about 730 ft/min — a main leg breaks, she sits on the nacelle, no crash', !jet.ac.crashed && (jet.gone.left === true || jet.gone.right === true) && jet.maxBank < 15, said(jet));
  const navy = arrive('fa18', 700);
  ok('gear: a carrier jet at the same — built for it, nothing breaks', !navy.ac.crashed && !navy.ac.hurt, said(navy));
  const easy = arrive('skylark', 680, { difficulty: 'easy' });
  ok('gear: on Easy the same Skylark landing holds (the line is 1.3 times as far)', !easy.ac.crashed && !easy.ac.hurt, said(easy));
  const flat = arrive('skylark', 680, { pitch: 0 });
  ok('gear: put down flat, the nose wheel first — the nose leg goes, the propeller strikes, no crash and not over on her back', !flat.ac.crashed && flat.gone.nose === true && flat.ac.damage.nose > 0 && flat.maxBank < 20, said(flat));
  const crashLine = arrive('skylark', 950);
  ok('gear: past the crash line it is still a crash', crashLine.ac.crashed && /too fast/i.test(crashLine.ac.crashReason), said(crashLine));
  const crab = arrive('skylark', 150, { side: 8 });
  ok('gear: sliding 8 m/s to the right at touchdown — the right main leg is pushed out from under her, no crash', !crab.ac.crashed && crab.gone.right === true && !crab.gone.left, said(crab));
  const drift = arrive('skylark', 150, { side: 4 });
  ok('gear: 4 m/s of drift is an ordinary crosswind landing: nothing breaks', !drift.ac.crashed && !drift.ac.hurt, said(drift));
  const jetCrab = arrive('b737', 150, { side: 8 });
  ok('gear: 8 m/s sideways is inside an airliner\'s line (10)', !jetCrab.ac.crashed && !jetCrab.ac.hurt, said(jetCrab));
}
{
  // A wheel into a crate on the runway.
  const into = (speed) => {
    const ac = hooked('skylark');
    const a = TER.AIRPORT || { x: 0, z: 0 };
    ac.reset({ pos: V(a.x || 0, 0, a.z || 0), headingDeg: a.headingDeg || 0, speed, altAGL: null, engineOn: true });
    ac.survivableStrikes = true;
    for (let f = 0; f < 30; f++) ac.update(1 / 120, calm);
    const gp = P.SPEC.gearPoints.find((g) => g.name === 'left');
    const fwd = V(0, 0, -1).applyQuaternion(ac.quat).setY(0).normalize();
    const at = gp.pos.clone().applyQuaternion(ac.quat).add(ac.pos).addScaledVector(fwd, 1 + speed * 0.25);
    const g = TER.heightAt(at.x, at.z);
    const box = TER.addObstacle({ x0: at.x - 0.5, x1: at.x + 0.5, z0: at.z - 0.5, z1: at.z + 0.5, y0: g - 0.2, y1: g + 0.7, what: 'You hit a test crate' });
    for (let f = 0; f < 150; f++) {
      ac.controls.throttle = speed < 3 ? 0.3 : 0;
      ac.update(1 / 120, calm);
      if (ac.crashed) break;
    }
    TER.OBSTACLES.splice(TER.OBSTACLES.indexOf(box), 1);
    return { ac, gone: (ac.hurt && ac.hurt.gearGone) || {}, torn: (ac.hurt && ac.hurt.gearTorn) || {} };
  };
  const bump = into(2);
  ok('strike: a wheel into a crate at 2 m/s — a bump: stopped against it, a knock on the gear, nothing broken', !bump.ac.crashed && !bump.gone.left && bump.ac.damage.gear > 0 && bump.ac.groundSpeed < 1, `${f2(bump.ac.groundSpeed)} m/s, gear ${f2(bump.ac.damage.gear)}`);
  const fold = into(8);
  ok('strike: at 8 m/s the leg folds (and no other)', !fold.ac.crashed && !!fold.gone.left && !fold.gone.right && !fold.gone.nose && !fold.torn.left, `${JSON.stringify(fold.gone)}${fold.ac.crashed ? ' crashed: ' + fold.ac.crashReason : ''}`);
  const tear = into(15);
  ok('strike: at 15 m/s it is torn off', !tear.ac.crashed && !!tear.gone.left && !!tear.torn.left, `${JSON.stringify(tear.torn)}${tear.ac.crashed ? ' crashed: ' + tear.ac.crashReason : ''}`);
}
{
  // Taxiing a wing into a trunk: stopped against it, the wing knocked, not a wreck.
  const ac = hooked('skylark');
  const a = TER.AIRPORT || { x: 0, z: 0 };
  ac.reset({ pos: V(a.x || 0, 0, a.z || 0), headingDeg: a.headingDeg || 0, speed: 6, altAGL: null, engineOn: true });
  ac.survivableStrikes = true;
  for (let f = 0; f < 30; f++) ac.update(1 / 120, calm);
  const tip = P.SPEC.hardPoints.find((h) => h.part === 'rightWing').pos;
  const at = V(tip.x * 0.6, tip.y, tip.z).applyQuaternion(ac.quat).add(ac.pos).addScaledVector(V(0, 0, -1).applyQuaternion(ac.quat).setY(0).normalize(), 3);
  const g = TER.heightAt(at.x, at.z);
  const box = TER.addObstacle({ x0: at.x - 0.7, x1: at.x + 0.7, z0: at.z - 0.7, z1: at.z + 0.7, y0: g - 0.4, y1: g + 10, what: 'You flew into a tree' });
  for (let f = 0; f < 240; f++) {
    ac.controls.throttle = 0.3;
    ac.update(1 / 120, calm);
    if (ac.crashed) break;
  }
  TER.OBSTACLES.splice(TER.OBSTACLES.indexOf(box), 1);
  const past = V(0, 0, -1).applyQuaternion(ac.quat).dot(at.clone().sub(ac.pos)) < -1;
  ok('taxi: a wing into a trunk at 6 m/s — stopped against it, that wing knocked, not a crash and not through it', !ac.crashed && ac.damage.rightWing > 0.05 && ac.damage.rightWing < 0.35 && !past, `${JSON.stringify(hurtParts(ac))}, ${f2(ac.groundSpeed)} m/s${ac.crashed ? ', crashed: ' + ac.crashReason : ''}`);
}
{
  // Rough ground at speed: the wear adds up to a broken leg, the nose leg first.
  const ac = hooked('b737');
  const a = TER.AIRPORT || { x: 0, z: 0 };
  ac.reset({ pos: V(a.x || 0, 0, a.z || 0), headingDeg: a.headingDeg || 0, speed: 0, altAGL: null, engineOn: true });
  ac.survivableStrikes = true;
  for (let f = 0; f < 30; f++) ac.update(1 / 120, calm);
  ac.groundSpeed = 20;
  for (let f = 0; f < 600; f++) DM.roughRoll(ac, 1 / 60, true);
  ok('rough: an airliner rolling on rough ground at 20 m/s (under its 26) wears nothing', ac.damage.gear === 0 && !ac.hurt);
  ac.groundSpeed = 45;
  let t = 0;
  for (; t < 30 && !(ac.hurt && ac.hurt.gearGone); t += 1 / 60) DM.roughRoll(ac, 1 / 60, true);
  ok('rough: at 45 m/s the gear is hammered, and in a few seconds the nose leg gives', !!(ac.hurt && ac.hurt.gearGone && ac.hurt.gearGone.nose) && t > 2 && t < 15, `after ${f2(t)} s, gear ${f2(ac.damage.gear)}`);
  ac.reset({ pos: V(a.x || 0, 0, a.z || 0), headingDeg: a.headingDeg || 0, speed: 0, altAGL: null, engineOn: true });
  ok('repair: a new flight (reset) starts on a whole undercarriage', ac.hurt === null && ac.damage.gear === 0);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
