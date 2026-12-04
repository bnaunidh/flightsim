/**
 * The AI traffic on an international field's PARALLEL runways (Gateway International: 09L/27R, and
 * 09R/27L 240 m south of it). The owner, 2026-11-30: AI on the parallel runways, "dont stage it but dont
 * let atc make them go around if u arriving/departing"; arrivals taxi to their stands and never pop in or
 * out. Bug Test Team C: a final to 09R sent the AI on 09L round (priority.js claimed both runways).
 *
 *   PATH=/opt/homebrew/bin:$PATH node tests/features/traffic-parallel.mjs
 *
 * Through the real extension hooks (traffic.harness.mjs), no page.
 */
const H = await import('./traffic.harness.mjs');
const PR = await import(new URL('../../src/features/traffic/priority.js', import.meta.url).href);
const TF = H.TF;

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

H.loadMap('gateway', 'low');
const A = H.TR.AIRPORT;
const rws = PR.runwayList(A);
const par = PR.parallelOf(rws);
ok('gateway: 09L/27R and the parallel 09R/27L beside it, not crossing it', !!par && par.name === '09R/27L' && rws[0].name === '09L/27R' && !par.crossesMain, `${rws.map((r) => r.name).join(', ')}`);

/* ---- priority, per runway (the coordinator's regression) ---- */
{
  const pilot = (x, z, agl) => ({ ...PR.blankPilot(), x, z, y: A.elev + agl, agl, vx: 70, vz: 0, vy: -3.5, gs: 70, hdgDeg: 90, onGround: false });
  const t = 100;
  // On final to 09R: 4 km out, on its centreline, on the slope.
  const cl = PR.updateClaim(PR.newClaim(), pilot(par.cx - par.half - 4000, par.cz, 230), rws, t);
  ok('a final to 09R claims 09R, not 09L: the traffic on 09L carries on', cl.kind === 'final' && cl.rw === par && !PR.blocksMain(cl) && PR.blocksRunway(cl, par), `${cl.kind} on ${cl.rw && cl.rw.name}`);
  const cl2 = PR.updateClaim(PR.newClaim(), pilot(rws[0].cx - rws[0].half - 4000, rws[0].cz, 230), rws, t);
  ok('a final to 09L claims 09L, not 09R: the traffic landing on 09R carries on', cl2.kind === 'final' && cl2.rw === rws[0] && PR.blocksMain(cl2) && !PR.blocksRunway(cl2, par), `${cl2.kind} on ${cl2.rw && cl2.rw.name}`);
  // Midway between the two (120 m off each): whichever is nearer, never both.
  const cl3 = PR.updateClaim(PR.newClaim(), pilot(rws[0].cx - rws[0].half - 3000, rws[0].cz + 150, 180), rws, t);
  ok('between the two, nearer 09R: 09R only', cl3.rw === par && !PR.blocksMain(cl3), `${cl3.rw && cl3.rw.name}`);
  // Low along 09R near its far end (past where 09R's final window ends, inside 09L's): still 09R (Team C's parallel check, 2026-12-01).
  const lowPasses = [0.4, 0.6, 0.65, 0.7, 0.8, 0.95].map((k) => PR.updateClaim(PR.newClaim(), { ...pilot(par.cx + par.half * k, par.cz, 30), vy: -0.5 }, rws, t));
  // ...and on past its end, in the circuit (gear down: meaning to land): the circuit of 09R, not 09L's.
  for (const k of [1.05, 1.3, 1.6]) lowPasses.push(PR.updateClaim(PR.newClaim(), { ...pilot(par.cx + par.half * k, par.cz, 30), vy: -1.2, gearDown: true, retractable: true, flaps: 3 }, rws, t));
  ok('low along 09R to its far end: never 09L', lowPasses.every((c) => !PR.blocksMain(c)), lowPasses.map((c) => `${c.kind} ${c.rw && c.rw.name}`).join(', '));
  // On the parallel itself, rolling: 09R is yours, 09L is not.
  const roll = { ...pilot(par.cx, par.cz, 0), y: A.elev, agl: 0, vy: 0, gs: 40, vx: 40, onGround: true };
  const cl4 = PR.updateClaim(PR.newClaim(), roll, rws, t);
  ok('rolling on 09R: 09R yours, 09L not', cl4.kind === 'runway' && cl4.rw === par && !PR.blocksMain(cl4));
}

/* ---- the traffic, flown ---- */
// Seeded (traffic.soak.mjs does the same): the same day every run, so a check is a check and not a dice roll.
function freshSim(seed = 11) {
  H.loadMap('gateway', 'low');
  const sim = H.makeSim({ quality: 'high', wind: [90, 4] });
  H.startFlight(sim, { trafficSeed: seed });
  return sim;
}
const st = () => TF.trafficState();
const gaOn = (prefix) => Object.entries(st().parallel.ga).filter(([k]) => k.startsWith(prefix) && k !== `${prefix}unstable`).reduce((n, [, v]) => n + v, 0);

// 1. You fly a final to 09R and land on it; an AI arriving at the same time lands on 09L beside you.
{
  const sim = freshSim();
  const f = TF.trafficState().parallel;
  ok('the field: the traffic knows the parallel and where it crosses to the apron', !!f && f.crossX.length >= 1, f ? `crossings at x ${f.crossX.join(', ')}` : 'none');
  // 7 km out on the 09R final, low enough to be landing: the parallel is yours from the start.
  let x = par.cx - par.half - 7000;
  H.placePlayer(sim, x, par.cz, { headingDeg: 90, agl: 370, speed: 70 });
  // Just the one, so it is the one watched: on to 09L (the parallel is yours, so it is not offered it).
  TF.clearTraffic(sim);
  H.run(sim, H.makeWatch(sim), 1, 0.1, () => H.placePlayer(sim, x, par.cz, { headingDeg: 90, agl: 370, speed: 70 }));
  const r = TF.spawnTraffic(sim, 'arrive');
  const W = H.makeWatch(sim);
  let mainLanded = false;
  H.run(sim, W, 420, 0.1, () => {
    // Down the 09R final at 70 m/s on a 3-degree slope, then rolled out to a stop.
    const toTD = par.cx - par.half + 250 - x;
    if (toTD > 0) {
      x += 7;
      H.placePlayer(sim, x, par.cz, { headingDeg: 90, agl: Math.max(0, toTD * 0.052), speed: 70 });
    } else if (x < par.cx + 600) {
      x += 3;
      H.placePlayer(sim, x, par.cz, { headingDeg: 90, speed: 30 });
    }
    for (const c of sim.traffic) if (c.onGround && Math.abs(c.pos.z - rws[0].cz) < 20 && (c.phase === 'rollout' || c.phase === 'landing')) mainLanded = true;
  });
  ok('your final to 09R: the AI arrival on 09L is never sent round for you (nor stepped aside into an unstable approach)', r.ok && gaOn('main:') === 0 && !st().parallel.ga['main:unstable'], `${JSON.stringify(st().parallel.ga)}`);
  ok('...and lands on 09L beside you', mainLanded, `${r.ok ? r.callsign : r.why} (ga ${st().stats.goArounds} ${JSON.stringify(st().parallel)}): ${sim.traffic.map((c) => `${c.phase}${c.onGround ? '' : '*'} ${Math.round(c.pos.x)},${Math.round(c.pos.z)}`).join('; ')}`);
  ok('...nobody on the ground through anybody', W.merged === 0 && W.touch === 0 && !W.threw, JSON.stringify(H.summary(W)).slice(0, 200));
}

// 2. You fly a final to 09L; the AI arrivals land on 09R, cross 09L behind you and taxi in to park.
{
  const sim = freshSim();
  let x = rws[0].cx - rws[0].half - 9000;
  H.placePlayer(sim, x, rws[0].cz, { headingDeg: 90, agl: 480, speed: 70 });
  TF.clearTraffic(sim);
  H.run(sim, H.makeWatch(sim), 1, 0.1, () => H.placePlayer(sim, x, rws[0].cz, { headingDeg: 90, agl: 480, speed: 70 }));
  const r = TF.spawnTraffic(sim, 'arrive');
  const W = H.makeWatch(sim);
  let parLanded = false;
  H.run(sim, W, 600, 0.1, () => {
    const toTD = rws[0].cx - rws[0].half + 250 - x;
    if (toTD > 0) {
      x += 7;
      H.placePlayer(sim, x, rws[0].cz, { headingDeg: 90, agl: Math.max(0, toTD * 0.052), speed: 70 });
    } else if (x < rws[0].cx + 1500) {
      x += 3;
      H.placePlayer(sim, x, rws[0].cz, { headingDeg: 90, speed: 30 });
    } else if (x < rws[0].cx + 1600) {
      // Off the runway on to the apron side, and stopped there.
      x += 200;
      H.placePlayer(sim, rws[0].cx + 1740, rws[0].cz - 150, { headingDeg: 0, speed: 0 });
    }
    for (const c of sim.traffic) if (c.onGround && Math.abs(c.pos.z - par.cz) < 20 && (c.phase === 'rollout' || c.phase === 'landing')) parLanded = true;
  });
  const P = st().parallel;
  ok('your final to 09L: the AI arrival on 09R is never sent round for you (nor stepped aside into an unstable approach)', r.ok && gaOn('par:') === 0 && !P.ga['par:unstable'], JSON.stringify(P.ga));
  ok('...it lands on 09R, turns off, crosses 09L and taxis in (no scripted moment: the planner chose it)', parLanded && P.landed >= 1 && P.crossed >= 1, JSON.stringify(P));
  ok('...nobody on the ground through anybody or through you', W.merged === 0 && W.touch === 0 && W.player === 0 && W.touchPlayer === 0 && !W.threw, JSON.stringify(H.summary(W)).slice(0, 240));
}

// 3. A long day with you sat at the field: both runways in use, the arrivals park, and nobody pops in or out near you.
{
  const sim = freshSim();
  const me = { x: rws[0].cx + 1740, z: rws[0].cz - 180 };
  H.placePlayer(sim, me.x, me.z, { headingDeg: 0, speed: 0 });
  for (let i = 0; i < 6; i++) TF.spawnTraffic(sim, i % 2 ? 'arrive' : 'depart');
  const W = H.makeWatch(sim);
  const seen = new Map(); // id -> last { x, z, phase }
  let popIn = 0;
  let popOut = 0;
  const why = [];
  let mainDeps = 0;
  const depSeen = new Set();
  H.run(sim, W, 1800, 0.1, () => {
    const now = new Set();
    for (const c of sim.traffic) {
      now.add(c.id);
      const d = Math.hypot(c.pos.x - me.x, c.pos.z - me.z);
      if (!seen.has(c.id) && W.t > 1 && d < 3000) {
        popIn++;
        if (why.length < 3) why.push(`in ${c.id} ${Math.round(d)} m ${c.phase}`);
      }
      seen.set(c.id, { x: c.pos.x, z: c.pos.z, phase: c.phase, ground: c.onGround });
      if (c.phase === 'takeoff' && c.onGround && Math.abs(c.pos.z - rws[0].cz) < 20 && !depSeen.has(c.id)) {
        depSeen.add(c.id);
        mainDeps++;
      }
      if (c.phase !== 'takeoff') depSeen.delete(c.id);
    }
    for (const [id, last] of seen) {
      if (now.has(id)) continue;
      if (Math.hypot(last.x - me.x, last.z - me.z) < 3000 && last.phase !== 'knocked') {
        popOut++;
        if (why.length < 3) why.push(`out ${id} ${last.phase}`);
      }
      seen.delete(id);
    }
  });
  const P = st().parallel;
  const S = H.summary(W);
  ok('a day at Gateway: arrivals on 09R and departures from 09L, both in use', P.landed >= 2 && mainDeps >= 2, `${P.landed} landed on 09R (${P.crossed} crossed 09L), ${mainDeps} take-offs from 09L`);
  ok('the arrivals taxi in and park on their stands', S.parked >= 2, `${S.parked} parked`);
  ok('nobody appears or vanishes within 3 km of you on the ground', popIn === 0 && popOut === 0, `${popIn} in, ${popOut} out ${why.join('; ')}`);
  ok('nobody inside anybody, no deadlock, no jump, no wing tip through a building', S.merged === 0 && S.touching === 0 && S.deadlocks === 0 && S.jumps === 0 && S.tips === 0 && !S.threw, JSON.stringify(S).slice(0, 260));
  const own = TF.trafficState();
  // (Six about on a busy hub: a crossing can wait a few minutes — landings and departures on 09L, and a way in to its
  // stand blocked by others taxiing, which it waits for here rather than in the main runway's exit — but never for ever.)
  ok('a crossing is never stuck (four minutes at most, six aeroplanes about)', P.crossWaitMax < 240, `${Math.round(P.crossWaitMax)} s; held for ${JSON.stringify(P.held)}; owner ${own.runwayOwner} ${JSON.stringify((own.list || own.craft || []).filter ? (own.list || own.craft || []).filter((q) => q.id === own.runwayOwner) : '')}`.slice(0, 600));
}

// 4. The Dev button's arrival never appears within 3.2 km of you at the field.
{
  const sim = freshSim();
  const me = { x: rws[0].cx - rws[0].half + 100, z: rws[0].cz - 180 };
  H.placePlayer(sim, me.x, me.z, { headingDeg: 0, speed: 0 });
  TF.clearTraffic(sim);
  H.run(sim, H.makeWatch(sim), 2, 0.1);
  const r = TF.spawnTraffic(sim, 'arrive');
  H.run(sim, H.makeWatch(sim), 0.1, 0.1);
  const c = sim.traffic.find((q) => !q.onGround);
  const d = c ? Math.hypot(c.pos.x - me.x, c.pos.z - me.z) : 0;
  ok('an arrival added with you at the field appears 3.2 km away or more', r.ok && !!c && d >= TF.NO_POP_M - 1, `${Math.round(d)} m, ${c && c.phase}; ${JSON.stringify(r)}; ${sim.traffic.map((q) => q.phase).join(',')}`);
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
