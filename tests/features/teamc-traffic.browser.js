/**
 * Team C (v83.0 bug test): AI traffic manners the owner asked for.
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/teamc-traffic.browser.js popins "" 1
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/teamc-traffic.browser.js parallel "" 1
 *
 * popins: "arrivals MUST taxi to the gate after landing and never pop in or
 *   out on the ground". At Gateway (and Kestrel, and the World Map's first
 *   field), the player parked on a stand with the traffic on, 20 simulated
 *   minutes, arrivals added on the way: once a second every other aircraft
 *   (the sky's bodies, the traffic list, and every aircraft model drawn in
 *   the scene) is listed; anything that appears or disappears within 3 km of
 *   the player while the player is on the ground, or below 300 m AGL within
 *   6 km of the field, is a pop. Every arrival that lands must reach its
 *   stand (phase parked / push-in / shutdown) without vanishing.
 * parallel: "ATC must not send the player around or hold them for traffic on
 *   the PARALLEL runway". At Gateway (09L the traffic's, 09R the parallel):
 *   the player on a short final to 09R with an arrival landing on 09L — no
 *   go-around and no "traffic on the runway"; lined up on 09R holding short
 *   while one is on final to 09L — no hold for it. And the same-runway case
 *   still holds/goes round (the rule is not simply switched off).
 */
const wait = (ms) => new Promise((f) => setTimeout(f, ms));

function fence(sim) {
  const errors = [];
  const oe = console.error;
  console.error = (...a) => { errors.push(a.map((x) => (x && x.message) || String(x)).join(' ').slice(0, 220)); oe.apply(console, a); };
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const loadingWas = sim.loading ? sim.loading.enabled : null;
  if (sim.loading) sim.loading.enabled = false;
  const realRender = sim.renderer.render;
  sim.renderer.render = () => {};
  return {
    errors,
    restore() {
      sim.renderer.render = realRender;
      console.error = oe;
      sim.autoPauseOnHide = autoPause;
      if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
    },
  };
}

async function goTo(sim, T, id) {
  if (id === 'world') {
    const wp = sim.worldPreview;
    if (T.MAP.id === 'world-preview') return true;
    const done = wp.whenBuilt();
    await wp.choose();
    await Promise.race([done, wait(180000)]);
    await wait(100);
    return T.MAP.id === 'world-preview';
  }
  if (T.MAP.id === id && sim.settings.map === id) return true;
  const before = sim.scenery;
  sim.setMap(id);
  for (let i = 0; i < 3000 && (sim.scenery === before || T.MAP.id !== id); i++) await wait(10);
  await wait(60);
  return T.MAP.id === id;
}

/** Every aircraft model in the scene (an object carrying userData.aircraftId), not the player's, shown or not. */
function sceneAircraft(sim, out) {
  const own = sim.model;
  const v = new sim.aircraft.pos.constructor();
  const walk = (o, shown) => {
    const vis = shown && o.visible;
    if (o !== own && o.userData && o.userData.aircraftId) {
      o.getWorldPosition(v);
      out.set('m:' + o.uuid, { kind: 'model', type: o.userData.aircraftId, x: v.x, y: v.y, z: v.z, shown: vis });
      return; // not into its parts
    }
    if (o === own) return;
    for (const c of o.children) walk(c, vis);
  };
  walk(sim.scene, true);
}

export async function popins(sim, r, say = () => {}, opts = {}) {
  const T = await import('../../src/world/terrain.js');
  const Sky = await import('../../src/features/sky.js');
  let Tr = null;
  try { Tr = await import('../../src/features/traffic.js'); } catch (e) {}
  const F = fence(sim);
  const maps = opts.maps || ['gateway', 'kestrel', 'world'];
  const minutes = opts.minutes || 20;
  const out = [];
  try {
    for (const map of maps) {
      if (!(await goTo(sim, T, map))) { r.ok(`traffic ${map}: loads`, false, T.MAP.id); continue; }
      const mins = map === 'gateway' ? minutes : Math.ceil(minutes / 2);
      if (sim.settings.traffic === false) sim.applySetting && sim.applySetting('traffic', true);
      await sim.startMode('free', { aircraft: 'a320', startAt: 'gate', taxi: false, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, fuel: 1 });
      if (sim.state === 'paused') sim.resume();
      const ac = sim.aircraft;
      sim.step(2);
      const field = { x: T.AIRPORT.runway.cx, z: T.AIRPORT.runway.cz };
      const prev = new Map();
      const pops = [];
      const farPops = [];
      const arrivals = new Map(); // id -> { landed, parked, lastPhase, gone }
      let spawned = 0;
      const e0 = F.errors.length;
      let maxN = 0;
      const tick = (t) => {
        const now = new Map();
        for (const b of Sky.bodies()) if (b && b.pos) now.set('b:' + b.id, { kind: b.kind, type: b.bodyName || b.name, x: b.pos.x, y: b.pos.y, z: b.pos.z, onGround: !!b.onGround, phase: b.phase, shown: true });
        for (const c of sim.traffic || []) if (c && c.pos) now.set('b:' + c.id, { kind: 'traffic', type: c.typeId, x: c.pos.x, y: c.pos.y, z: c.pos.z, onGround: !!c.onGround, phase: c.phase, shown: true });
        sceneAircraft(sim, now);
        maxN = Math.max(maxN, now.size);
        const pOn = ac.onGround;
        const judge = (k, o, what) => {
          if (o.kind === 'model' && what === 'appears' && !o.shown) return;
          const d = Math.hypot(o.x - ac.pos.x, o.z - ac.pos.z);
          const agl = o.y - Math.max(0, T.heightAt(o.x, o.z));
          const nearField = Math.hypot(o.x - field.x, o.z - field.z) < 6000;
          const row = `${t}s ${k} (${o.type}, ${o.kind}${o.phase ? ', ' + o.phase : ''}) ${what} ${Math.round(d)} m from you, ${Math.round(agl)} m AGL${o.onGround ? ' on the ground' : ''}`;
          if (d < 3000 && (pOn || (agl < 300 && nearField))) pops.push(row);
          else if (agl < 300 && nearField) farPops.push(row);
        };
        for (const [k, o] of now) {
          const p = prev.get(k);
          if (!p) { if (t > 0) judge(k, o, 'appears'); }
          else if (o.kind === 'model' && o.shown && !p.shown && t > 0) judge(k, o, 'is shown');
          else if (o.kind === 'model' && !o.shown && p.shown && t > 0) judge(k, p, 'is hidden');
        }
        for (const [k, p] of prev) if (!now.has(k)) judge(k, p, 'disappears');
        // Arrivals: anything seen airborne on approach/landing, then followed.
        for (const c of sim.traffic || []) {
          if (!c || !c.id) continue;
          let a = arrivals.get(c.id);
          if (!a && (c.phase === 'approach' || c.phase === 'landing')) { a = { landed: false, parked: false, phases: [] }; arrivals.set(c.id, a); }
          if (!a) continue;
          if (a.phases[a.phases.length - 1] !== c.phase) a.phases.push(c.phase);
          if (c.phase === 'rollout' || (c.onGround && (c.phase === 'vacate' || c.phase === 'taxi-in'))) a.landed = true;
          if (a.landed && /parked|push-in|shutdown/.test(c.phase)) a.parked = true;
        }
        for (const [id, a] of arrivals) if (!a.gone && !(sim.traffic || []).some((c) => c && c.id === id)) { a.gone = t; }
        prev.clear();
        for (const [k, o] of now) prev.set(k, o);
      };
      tick(0);
      for (let t = 1; t <= mins * 60; t++) {
        // An arrival every two minutes (the Dev button's), for there to be landings to watch.
        if (Tr && t % 120 === 30) { const s = Tr.spawnTraffic(sim, 'arrive'); if (s && s.ok) spawned++; }
        sim.step(1);
        tick(t);
        if (t % 60 === 0) await wait(0);
      }
      const landed = [...arrivals.entries()].filter(([, a]) => a.landed);
      const vanished = landed.filter(([, a]) => !a.parked && a.gone);
      const stillGoing = landed.filter(([, a]) => !a.parked && !a.gone);
      const row = { map, pops: pops.length, farPops: farPops.length, arrivals: arrivals.size, landed: landed.length, parked: landed.filter(([, a]) => a.parked).length, vanished: vanished.length, stillTaxiing: stillGoing.length, spawned, maxN, pOnGround: ac.onGround };
      out.push(row);
      say(`traffic ${map}: ${JSON.stringify(row)}`);
      for (const p of pops.slice(0, 12)) say('  POP ' + p);
      for (const p of farPops.slice(0, 6)) say('  far pop ' + p);
      r.ok(`traffic ${map}: the player stayed parked on the stand for the run`, ac.onGround && !ac.crashed, `${ac.onGround} ${ac.crashed}`);
      r.ok(`traffic ${map}: nothing pops in or out within 3 km of the player on the ground (or below 300 m AGL near the field)`, pops.length === 0, `${pops.length}: ${pops.slice(0, 6).join(' || ')}`);
      r.ok(`traffic ${map}: nothing pops in or out below 300 m AGL near the field, even far from you`, farPops.length === 0, `${farPops.length}: ${farPops.slice(0, 4).join(' || ')}`);
      if (map !== 'world') {
        r.ok(`traffic ${map}: there were landings to watch`, landed.length > 0, `${arrivals.size} arrivals, ${landed.length} landed, ${spawned} added`);
        r.ok(`traffic ${map}: every arrival that landed taxied to a stand (none vanished)`, vanished.length === 0, vanished.map(([id, a]) => `${id}: ${a.phases.join('>')} gone at ${a.gone}s`).join(' | '));
      }
      r.ok(`traffic ${map}: no console errors`, F.errors.length === e0, F.errors.slice(e0, e0 + 3).join(' | '));
    }
  } finally {
    window.__tcTraffic = out;
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    F.restore();
  }
  return out;
}

export async function parallel(sim, r, say = () => {}) {
  const T = await import('../../src/world/terrain.js');
  const Tr = await import('../../src/features/traffic.js');
  const F = fence(sim);
  const said = [];
  const realSpeak = sim.speak;
  sim.speak = function (text, ...rest) { said.push(String(text)); return realSpeak.call(this, text, ...rest); };
  try {
    if (!(await goTo(sim, T, 'gateway'))) { r.ok('parallel: Gateway loads', false, T.MAP.id); return; }
    const main = T.AIRPORT.runway;
    const par = (T.AIRPORT.runways || []).find((q) => q.id === 'p1');
    r.ok('parallel: Gateway has its parallel runway', !!par, JSON.stringify(T.AIRPORT.runways || null));
    if (!par) return;
    const elev = T.heightAt(main.cx, main.cz);
    const run = async (label, rw, { onGround, sameRunway }) => {
      await sim.startMode('free', { aircraft: 'a320', airborne: !onGround, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false, startAt: onGround ? 'runway' : undefined });
      if (sim.state === 'paused') sim.resume();
      Tr.clearTraffic(sim);
      const ac = sim.aircraft;
      const thrX = rw.cx - rw.length / 2;
      sim.step(1);
      // The arrival first, while you are not yet anywhere near (it holds at the gate for a pilot on final).
      const s = Tr.spawnTraffic(sim, 'arrive', 'a320');
      say(`parallel ${label}: arrival ${JSON.stringify(s)}`);
      said.length = 0;
      if (onGround) {
        // Lined up on the runway's threshold, stopped, as if told to hold short and then lined up.
        ac.reset({ pos: new ac.pos.constructor(thrX + 150, 0, rw.cz), headingDeg: 90, speed: 0, altAGL: null, engineOn: true, fuel: 1 });
        sim.override = { throttle: 0, brakes: 1 };
        // The controller's hold-short state, as after "taxi to holding point, hold short runway".
        const AP = await import('../../src/features/atc-plus.js');
        const ctl = AP.controller();
        if (ctl && ctl.st) { ctl.st.holdShort = true; ctl.st.conflictSaid = false; }
      } else {
        // Short final: 2.2 km out, on the glide path, 3 degrees.
        const dist = 2200;
        ac.reset({ pos: new ac.pos.constructor(thrX - dist, 0, rw.cz), headingDeg: 90, speed: 72, altAGL: dist * Math.tan(3 * Math.PI / 180) + 15, engineOn: true, fuel: 1 });
        if (!ac.gearDown) ac.toggleGear();
        ac.setFlaps && ac.setFlaps(3);
        sim.override = null;
        sim.autopilot.setEngaged(false, ac);
      }
      const phases = [];
      let busyOnMain = false;
      for (let t = 0; t < 75; t += 0.5) {
        if (!onGround) {
          // Fly the glide path: 3 degrees to the threshold, on the centreline.
          const along = ac.pos.x - thrX;
          const wantY = elev + Math.max(0, -along) * Math.tan(3 * Math.PI / 180) + 12;
          const vErr = wantY - ac.pos.y;
          sim.override = { throttle: Math.max(0.15, Math.min(0.8, 0.45 + (72 - ac.ias) * 0.05)), pitch: Math.max(-0.3, Math.min(0.3, vErr * 0.01 - ac.vel.y * 0.04)), roll: Math.max(-0.4, Math.min(0.4, -(ac.pos.z - rw.cz) * 0.004 - ac.vel.z * 0.02)), yaw: 0, brakes: 0 };
          if (ac.onGround) break;
        }
        sim.step(0.5);
        for (const c of sim.traffic || []) {
          if (c && c.phase && phases[phases.length - 1] !== c.phase) phases.push(c.phase);
          if (c && c.onGround && T.isOnRunway(c.pos.x, c.pos.z, 6)) busyOnMain = true;
        }
      }
      sim.override = null;
      // Only what the tower tells YOU (lines to the traffic's own callsigns, e.g. "Surya four four, go around", are theirs).
      const cs = String((sim.atc && sim.atc.callsign) || '').toLowerCase();
      const mine = said.filter((x) => !cs || x.toLowerCase().startsWith(cs));
      const theirs = said.filter((x) => cs && !x.toLowerCase().startsWith(cs) && /go around|hold short|three-sixty/i.test(x));
      const bad = mine.filter((x) => /go around|hold short|hold position|traffic on the runway|traffic vacating|traffic on final|number two/i.test(x));
      say(`parallel ${label}: traffic ${phases.join('>')}; busy on 09L ${busyOnMain}; said: ${said.slice(0, 12).join(' / ')}`);
      if (theirs.length) say(`parallel ${label}: the traffic was told: ${theirs.join(' / ')}`);
      return { bad, said: said.slice(), phases, busyOnMain, theirs };
    };
    // The parallel: nothing about the traffic on the other runway.
    const a = await run('final to the parallel', par, { onGround: false });
    r.ok('parallel: an arrival came in to 09L during the run (the check saw the case)', a.phases.includes('approach') || a.phases.includes('landing') || a.busyOnMain, a.phases.join('>'));
    // Noted, not failed: whether your final to 09R sent the 09L traffic round (traffic/priority.js claims 09L too inside 700 m).
    say(`parallel: traffic sent round for a player on the parallel: ${a.theirs.length ? 'YES' : 'no'}`);
    r.ok('parallel: on final to the parallel runway, no go-around / hold / runway-busy call for traffic on the other runway', a.bad.length === 0, a.bad.join(' | '));
    const b = await run('lined up on the parallel', par, { onGround: true });
    r.ok('parallel: lined up on the parallel runway, no hold for traffic on final to the other runway', b.bad.length === 0, b.bad.join(' | '));
    // The same runway: the rule still bites.
    const c = await run('final to the same runway', main, { onGround: false });
    r.ok('parallel: on final to the SAME runway with traffic on it, the tower still says so (go-around / continue / number two)', c.bad.length > 0 || !c.busyOnMain, `busy ${c.busyOnMain}; said ${c.said.slice(0, 8).join(' / ')}`);
  } finally {
    sim.speak = realSpeak;
    sim.override = null;
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    F.restore();
  }
}

export const popinSample = (sim, r, say) => popins(sim, r, say, { maps: ['gateway'], minutes: 4 });
