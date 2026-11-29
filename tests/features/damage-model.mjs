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

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
