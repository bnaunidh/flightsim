/**
 * Team C (v83.0 bug test): every aircraft in the roster, on Kestrel, Gateway
 * and the World Map, from the parking stand (a helicopter's pad), the runway
 * and the air.
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/teamc-aircraft-sweep.browser.js check "" 1
 *
 * Per start: it spawns, nothing is NaN, it is not inside the ground, it is
 * not already crashed; from the stand it stands still on its wheels; from the
 * runway it takes off (full power, rotate, gear up) and the game's autopilot
 * holds it level for 60 s; from the air the autopilot holds it level for 60 s;
 * then the power is cut and it is flown into the ground or the sea — it must
 * end (crashed, ditched or stopped), stay finite and not end up buried; the
 * sim must keep stepping afterwards (not frozen). Console errors are counted.
 * `opts.ids` / `opts.maps` / `opts.starts` narrow it.
 */
const KT = 1.94384;
const wait = (ms) => new Promise((f) => setTimeout(f, ms));

export async function check(sim, r, say = () => {}, opts = {}) {
  const T = await import('../../src/world/terrain.js');
  const Types = await import('../../src/aircraft/types.js');
  let ids = opts.ids || Types.AIRCRAFT.map((a) => a.id);
  if (opts.from) ids = ids.slice(Math.max(0, ids.indexOf(opts.from)));
  const maps = opts.maps || ['kestrel', 'gateway', 'world'];
  const starts = opts.starts || ['stand', 'runway', 'air'];
  const levelS = opts.levelS || 60;

  const errors = [];
  const oe = console.error;
  console.error = (...a) => { errors.push(a.map((x) => (x && x.message) || String(x)).join(' ').slice(0, 200)); oe.apply(console, a); };
  const onErr = (e) => errors.push(`uncaught: ${(e && e.message) || e}`.slice(0, 200));
  window.addEventListener('error', onErr);
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const loadingWas = sim.loading ? sim.loading.enabled : null;
  if (sim.loading) sim.loading.enabled = false;
  const realRender = sim.renderer.render;
  sim.renderer.render = () => {};
  const summary = [];

  const goTo = async (id) => {
    if (id === 'world') {
      const wp = sim.worldPreview;
      if (!wp) return false;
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
  };
  const finite = (ac) => [ac.pos.x, ac.pos.y, ac.pos.z, ac.vel.x, ac.vel.y, ac.vel.z].every(Number.isFinite);
  const ground = (ac) => T.heightAt(ac.pos.x, ac.pos.z);
  const buried = (ac) => {
    // Under the terrain by more than a few metres, on land (the sea: a ditched hull may sink).
    const g = ground(ac);
    return g > 0.5 && ac.pos.y < g - 3;
  };

  try {
    for (const map of maps) {
      if (!(await goTo(map))) { r.ok(`sweep: ${map} loads`, false, T.MAP.id); continue; }
      for (const id of ids) {
        const type = Types.getAircraft(id);
        const heli = !!(type && type.shape && type.shape.rotor) || (type && type.class === 'Helicopter');
        for (const start of starts) {
          const tag = `${id} @ ${map} / ${start}`;
          const e0 = errors.length;
          const row = { id, map, start, ok: true, notes: [] };
          const bad = (what, detail) => { row.ok = false; row.notes.push(`${what}: ${detail}`); r.ok(`${tag}: ${what}`, false, detail); };
          sim.override = null;
          try {
            const o = { aircraft: id, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false, fuel: 1 };
            if (start === 'stand') {
              // The ground start this type is offered here: a gate, the GA apron or a hangar (world/spawns.js spawnChoices).
              const ch = sim.spawns && sim.spawns.choices ? sim.spawns.choices(id).map((e) => e.id) : [];
              o.startAt = heli ? 'auto' : ch.find((c) => /^(gate|ga|hangar|stand)/.test(c)) || 'auto';
            }
            else if (start === 'runway') o.startAt = 'runway';
            else o.airborne = true;
            await sim.startMode('free', o);
            if (sim.state === 'paused') sim.resume();
            if (sim.autopilot.engaged) sim.autopilot.setEngaged(false, sim.aircraft);
            const ac = sim.aircraft;
            if (!sim.aircraftType || sim.aircraftType.id !== id) { bad('selected', sim.aircraftType && sim.aircraftType.id); continue; }
            sim.step(3);
            if (!finite(ac)) { bad('finite after spawn', JSON.stringify(sim.snapshot().pos)); continue; }
            if (buried(ac)) bad('not inside the ground after spawn', `y ${ac.pos.y.toFixed(1)} ground ${ground(ac).toFixed(1)}`);
            if (ac.crashed) { bad('not crashed after spawn', ac.crashReason); continue; }
            const air0 = !ac.onGround;
            row.spawn = { y: +ac.pos.y.toFixed(1), g: +ground(ac).toFixed(1), onGround: ac.onGround, x: Math.round(ac.pos.x), z: Math.round(ac.pos.z) };
            const dec = sim.spawns && sim.spawns.state ? sim.spawns.state().decided : null;
            row.placed = dec ? `${dec.startAt}:${dec.placed ? dec.kind || 'placed' : 'not placed'}${dec.why ? ' (' + String(dec.why).slice(0, 60) + ')' : ''}` : null;
            if (start === 'stand' && !heli && !(dec && dec.placed && /stand|gate|hangar|apron|ga/.test(String(dec.kind)))) row.notes.push('not on a stand: ' + row.placed + ' (choices ' + (sim.spawns && sim.spawns.choices ? sim.spawns.choices(id).map((e) => e.id).join(',') : '?') + ')');
            if (start === 'stand' && !heli && ac.onGround === false) bad('a stand start is on the ground', `agl ${ac.agl.toFixed(1)} (${row.placed})`);
            if (start === 'stand') {
              sim.step(5);
              if (!ac.onGround && !air0) bad('stays on the ground at the stand', `agl ${ac.agl.toFixed(1)}`);
              if (ac.onGround && ac.groundSpeed > 2.5) bad('stands still at the stand', `${ac.groundSpeed.toFixed(2)} m/s`);
              if (ac.crashed) bad('not crashed on the stand', ac.crashReason);
              const p0 = ac.pos.clone();
              // Not frozen: power up a little and it moves (helicopter: lifts).
              sim.override = heli ? { throttle: 0.85 } : { throttle: 0.6, brakes: 0, pitch: 0, roll: 0, yaw: 0 };
              if (!ac.engineOn) sim.tap('KeyI');
              sim.step(heli ? 12 : 15);
              sim.override = null;
              const moved = ac.pos.distanceTo(p0);
              row.moved = +moved.toFixed(1);
              if (!finite(ac)) bad('finite after power up', '');
              else if (moved < 1 && !ac.crashed) bad('moves under power (not frozen)', `${moved.toFixed(2)} m in 15 s`);
              if (buried(ac)) bad('not inside the ground after taxiing', `y ${ac.pos.y.toFixed(1)} ground ${ground(ac).toFixed(1)}`);
            } else {
              // Take off (unless the start already put it in the air: a giant on a short map).
              if (ac.onGround) {
                const perf = Types.performanceFor(id);
                const vRot = heli ? 0 : (perf.stallLanding / KT) * 1.3;
                if (!ac.engineOn) sim.tap('KeyI');
                let t = 0;
                const maxT = heli ? 40 : 150;
                for (; t < maxT && (ac.onGround || ac.agl < 60) && !ac.crashed; t += 0.5) {
                  const fast = ac.ias > vRot;
                  sim.override = heli ? { throttle: 0.95, pitch: 0, roll: 0, yaw: 0 } : { throttle: 1, brakes: 0, roll: 0, yaw: 0, pitch: fast ? Math.min(0.45, 0.15 + (ac.ias - vRot) * 0.02) : 0 };
                  sim.step(0.5);
                  if (!ac.onGround && ac.gearDown && !heli && ac.agl > 15) sim.tap('KeyG');
                }
                sim.override = null;
                row.takeoffS = t;
                if (ac.crashed) { bad('takes off without crashing', `${ac.crashReason} at ${t}s`); }
                else if (ac.onGround || ac.agl < 30) { bad('takes off', `agl ${ac.agl.toFixed(1)} m, ${(ac.ias * KT).toFixed(0)} kt after ${t}s`); }
              }
              if (!ac.crashed && !ac.onGround) {
                if (heli && ac.gearDown === false) {} // nothing
                sim.autopilot.setMode && sim.autopilot.setMode('hold');
                sim.autopilot.setEngaged(true, ac);
                // Settle, then measure the hold.
                sim.step(Math.min(30, levelS / 2));
                const ys = [];
                let minAgl = Infinity;
                for (let t = 0; t < levelS; t += 1) {
                  sim.step(1);
                  if (!finite(ac) || ac.crashed) break;
                  ys.push(ac.pos.y);
                  minAgl = Math.min(minAgl, ac.agl);
                }
                if (!finite(ac)) bad('finite in level flight', '');
                else if (ac.crashed) bad('autopilot level flight without crashing', `${ac.crashReason}`);
                else {
                  const span = Math.max(...ys) - Math.min(...ys);
                  row.levelSpan = +span.toFixed(0);
                  row.levelKts = Math.round(ac.ias * KT);
                  if (span > 150) bad('autopilot holds the height within 150 m over 60 s', `${span.toFixed(0)} m`);
                  if (minAgl < 30) bad('stays clear of the ground in level flight', `min agl ${minAgl.toFixed(0)} m`);
                  if (ac.onGround) bad('still flying after 60 s level', 'on the ground');
                }
                sim.autopilot.setEngaged(false, ac);
              }
            }
            // The end: power off, nose down, into the ground or the sea.
            if (!ac.crashed && finite(ac) && (start !== 'stand' || !ac.onGround)) {
              let t = 0;
              for (; t < 240 && !ac.crashed && !ac.ditched && !(ac.onGround && ac.groundSpeed < 0.5); t += 0.5) {
                sim.override = heli ? { throttle: 0.0, pitch: 0, roll: 0, yaw: 0 } : { throttle: 0, pitch: -0.25, roll: 0, yaw: 0, brakes: 1 };
                sim.step(0.5);
                if (!finite(ac)) break;
              }
              sim.override = null;
              row.endS = t;
              row.end = ac.crashed ? 'crashed' : ac.ditched ? 'ditched' : ac.onGround ? 'stopped' : 'still going';
              // A helicopter let down on the sea with the assist on: the gentle arrival treats the water as ground and
              // holds the skids on the surface for ever (never onGround, never ditched; FINDINGS C-3). Noted, not failed.
              if (row.end === 'still going' && heli && ground(ac) < 0 && ac.pos.y < 4 && Math.abs(ac.vs) < 0.5) { row.end = 'hovering on the sea'; row.notes.push('skids held on the water surface (not ditched, not on the ground)'); }
              if (!finite(ac)) bad('finite in the descent', '');
              else if (row.end === 'still going') bad('ends (crash, ditch or stop) within 4 min of cutting the power', `agl ${ac.agl.toFixed(0)} m, ${(ac.ias * KT).toFixed(0)} kt`);
              // A few seconds on: the wreck settles, nothing goes NaN, and it is not under the ground.
              sim.step(4);
              if (!finite(ac)) bad('finite after the end', JSON.stringify(sim.snapshot().pos));
              if (buried(ac)) bad('not buried after the end', `y ${ac.pos.y.toFixed(1)} ground ${ground(ac).toFixed(1)}`);
            }
            // Not frozen: the sim steps on (the clock moves).
            const tt = sim.clock ? sim.clock.elapsedTime : null;
            sim.step(0.5);
            if (sim.state !== 'flying' && sim.state !== 'crashed' && sim.state !== 'paused') bad('state after the flight', sim.state);
            const newErr = errors.slice(e0);
            if (newErr.length) bad('no console errors', newErr.slice(0, 3).join(' | '));
          } catch (e) {
            bad('runs without throwing', String(e && e.stack || e).slice(0, 300));
          } finally {
            sim.override = null;
            if (sim.autopilot.engaged) sim.autopilot.setEngaged(false, sim.aircraft);
          }
          if (row.ok) r.ok(`${tag}: ok`, true, JSON.stringify({ end: row.end, span: row.levelSpan, to: row.takeoffS, placed: row.placed, notes: row.notes }));
          summary.push(row);
          say(`${tag}: ${row.ok ? 'ok' : 'BAD ' + row.notes.join('; ')}${performance.memory ? ' heap ' + Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : ''} geo ${sim.renderer.info.memory.geometries} tex ${sim.renderer.info.memory.textures}`);
          await wait(0);
        }
      }
    }
  } finally {
    window.__tcSweep = summary;
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    sim.renderer.render = realRender;
    console.error = oe;
    window.removeEventListener('error', onErr);
    sim.autoPauseOnHide = autoPause;
    if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
  }
  return summary;
}

/** One map at a time (each is a long run). */
export const kestrel = (sim, r, say) => check(sim, r, say, { maps: ['kestrel'] });
export const gateway = (sim, r, say) => check(sim, r, say, { maps: ['gateway'] });
export const world = (sim, r, say) => check(sim, r, say, { maps: ['world'] });
/** A quick sample: four types on Kestrel. */
export const sample = (sim, r, say) => check(sim, r, say, { maps: ['kestrel'], ids: ['skylark', 'a320', 'h145', 'belugaxl'], levelS: 30 });

/** Stand starts only, every map (the first pass asked every type for a 'gate'). */
export const stands = (sim, r, say) => check(sim, r, say, { starts: ['stand'], maps: ['kestrel', 'gateway'] });
export const gatewayRest = (sim, r, say) => check(sim, r, say, { maps: ['gateway'], from: 'ch47' });
