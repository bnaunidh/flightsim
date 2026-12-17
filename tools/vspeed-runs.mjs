/**
 * Measure how every fixed-wing type accelerates and stops on REALISTIC, in the
 * game's own flight model, for the take-off speeds (V1): full power from a
 * standstill on Gateway's long runway (a standard day, no wind, full tanks,
 * take-off flap), the nose held level to the reference card's rotate speed;
 * then the throttle shut and full brakes to a stop — on a dry runway, and
 * again on a wet one. src/features/realism/rules.js takeoffData() reads the
 * rows; its header says what each number is.
 *
 *   /opt/homebrew/bin/node tools/vspeed-runs.mjs           prints the table
 *   /opt/homebrew/bin/node tools/vspeed-runs.mjs --write   rewrites src/features/realism/vspeed-table.js's TABLE
 *
 * tests/features/realism-rules.mjs measures a few again and fails when the
 * table has drifted from the flight model.
 */
import { readFileSync, writeFileSync } from 'node:fs';

globalThis.document = globalThis.document || { createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }), body: { appendChild() {} } };
globalThis.localStorage = globalThis.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window = globalThis.window || { addEventListener() {} };

const SRC = new URL('../src/', import.meta.url).href;
const KT = 1.94384;
/** The rain the wet run is made in, and what it leaves of the brakes (rules.js runwayGrip: 1 - 0.32 x rain). */
const RAIN = 0.8;

/**
 * One roll: to `toKt` indicated (the card's rotate speed when null), then the
 * stop. { vrKt, v (m/s over the ground at the cut), mass, s50, v50, sAcc, sStop }.
 */
export async function oneRun(M, id, { rain = 0, toKt = null, env = {} } = {}) {
  const { THREE, TER, P, T, RX } = M;
  const r = TER.AIRPORT.runway;
  P.applyAircraft(id);
  const ac = new P.Aircraft();
  ac.difficulty = 'realistic';
  ac.mode = 'realistic';
  const weather = {
    windVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0), gustVector: (o) => (o || new THREE.Vector3()).set(0, 0, 0),
    turbulenceLevel: () => 0, cond: { rain, cloud: 0 }, time_s: 0, downdraft: 0, vortex: null, hour: 14,
  };
  const x0 = r.cx - r.length / 2 + 60;
  ac.reset({ pos: new THREE.Vector3(x0, TER.heightAt(r.cx, r.cz), r.cz), headingDeg: 90, engineOn: true });
  ac.setFlaps(1);
  const sim = { aircraft: ac, weather, settings: { difficulty: 'realistic' }, state: 'flying', mode: 'free', aircraftType: T.getAircraft(id), rxEnv: { surfaceC: 15, inCloud: 0, snow: 0, qnh: 1013, antiIce: false, humidity: 0.2, runwayM: null, ...env } };
  const step = (c) => {
    RX.stepRealism(sim, 1 / 60);
    for (let k = 0; k < 2; k++) {
      Object.assign(ac.controls, c);
      ac.update(1 / 120, weather);
    }
  };
  const feet = () => -Math.max(-1, Math.min(1, (ac.pos.z - r.cz) * 0.05 + (ac.vel.z || 0) * 0.3));
  for (let i = 0; i < 45; i++) step({ throttle: 0, brakes: 1, pitch: 0, roll: 0, yaw: 0 });
  const V = RX.speedsNow(sim);
  const target = toKt ?? V.vr;
  const xs = ac.pos.x;
  let s50 = null;
  let v50 = 0;
  let t = 0;
  while (ac.ias * KT < target && t < 150 && ac.onGround && !ac.crashed) {
    // Kept straight with the feet, as a pilot does (a propeller's swing is real on Realistic).
    step({ throttle: 1, brakes: 0, pitch: 0, roll: 0, yaw: feet() });
    t += 1 / 60;
    if (s50 == null && ac.ias * KT >= target * 0.5) {
      s50 = ac.pos.x - xs;
      v50 = ac.groundSpeed;
    }
  }
  const reached = ac.ias * KT >= target - 0.5 && ac.onGround;
  const v = ac.groundSpeed;
  const sAcc = ac.pos.x - xs;
  const xb = ac.pos.x;
  let tb = 0;
  while (ac.groundSpeed > 0.5 && tb < 150 && !ac.crashed) {
    step({ throttle: 0, brakes: 1, pitch: 0, roll: 0, yaw: feet() });
    tb += 1 / 60;
  }
  return { id, reached, crashed: !!ac.crashed, offZ: Math.round(ac.pos.z - r.cz), vrKt: V.vr, v, mass: P.SPEC.mass + (ac.extraMass || 0) + (ac.rx ? ac.rx.massAdd : 0), s50, v50, sAcc, sStop: ac.pos.x - xb, endX: ac.pos.x, onRunway: ac.pos.x < r.cx + r.length / 2 && Math.abs(ac.pos.z - r.cz) < r.halfWidth };
}

export async function modules() {
  const THREE = await import(SRC + 'vendor/three.module.js');
  const TER = await import(SRC + 'world/terrain.js');
  const P = await import(SRC + 'aircraft/physics.js');
  const T = await import(SRC + 'aircraft/types.js');
  const RX = await import(SRC + 'features/realism/core.js');
  return { THREE, TER, P, T, RX };
}

/** The table's row for one type: [vr (m/s), mass, a0, beta, B, res], or null if it never got there. */
export async function measureRow(M, id) {
  const dry = await oneRun(M, id);
  if (!dry.reached || !dry.onRunway || !(dry.s50 > 0)) return null;
  const wet = await oneRun(M, id, { rain: RAIN });
  const aHalf = (dry.v50 * dry.v50) / (2 * dry.s50);
  const aFull = (dry.v * dry.v) / (2 * dry.sAcc);
  const xh = dry.v50 / dry.v;
  // aMean(v) = a0 (1 - beta (v / vr)^2), through the two points.
  let beta = (aHalf - aFull) / (aHalf - aFull * xh * xh);
  beta = Math.max(-0.8, Math.min(0.85, beta));
  const a0 = aFull / (1 - beta);
  const dDry = (dry.v * dry.v) / (2 * dry.sStop);
  const dWet = (wet.v * wet.v) / (2 * wet.sStop);
  const B = Math.max(0.3, (dDry - dWet) / (0.32 * RAIN));
  const res = dDry - B;
  const q = (n, p = 100) => Math.round(n * p) / p;
  return [q(dry.v, 10), Math.round(dry.mass / 10) * 10, q(a0), q(beta), q(B), q(res)];
}

export async function measureRuns(ids = null) {
  const M = await modules();
  const prevMap = M.TER.MAP && M.TER.MAP.id;
  M.TER.applyMap('gateway');
  const out = {};
  for (const t of M.T.AIRCRAFT) {
    if (ids && !ids.includes(t.id)) continue;
    if (t.class === 'Helicopter' || !t.aero || !t.aero.thrustMax) continue;
    out[t.id] = await measureRow(M, t.id);
  }
  M.P.applyAircraft(M.T.AIRCRAFT[0].id);
  if (prevMap) M.TER.applyMap(prevMap);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const runs = await measureRuns(only.length ? only : null);
  console.log(runs);
  if (process.argv.includes('--write')) {
    const p = new URL('../src/features/realism/vspeed-table.js', import.meta.url);
    const s = readFileSync(p, 'utf8');
    const body = Object.entries(runs).filter(([, v]) => v != null).map(([k, v]) => `  ${/^[a-z_][a-z0-9_]*$/i.test(k) ? k : JSON.stringify(k)}: [${v.join(', ')}],`).join('\n');
    const next = s.replace(/(\/\* TABLE \*\/\nexport const VSPEED_RUNS = Object\.freeze\(\{\n)[\s\S]*?(\}\);)/, `$1${body}\n$2`);
    writeFileSync(p, next);
    console.log('wrote', p.pathname);
  }
}
