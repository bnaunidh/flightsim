/**
 * Team C (v83.0 bug test): every mode, started the way the menu starts it.
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/teamc-modes.browser.js missions "" 1
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/teamc-modes.browser.js disasters "" 1
 *
 * missions: every entry on the board (aeroplane, helicopter, boat, car, the
 *   extras) and the flight school — started through startAnyMission(), run
 *   for 60 s with nobody at the controls, paused (the pause screen shows),
 *   resumed, restarted, run 3 s and quit: no throw, no console error, nothing
 *   NaN, the state machine where it should be, the menu back after the quit,
 *   and the scene's object count back where it was (nothing left behind).
 * disasters: every natural event, in a Free Flight held level by the
 *   autopilot at 1,500 m — started from the pause card's own button, run to
 *   its end and 30 s on: it ends (sim.activeEvents empty), ATC's disaster
 *   clears, the hazard line goes, a tornado leaves the ground, the weather
 *   goes back to the flight's own, and the next flight starts clean.
 */
const wait = (ms) => new Promise((f) => setTimeout(f, ms));

function fence(sim) {
  const errors = [];
  const oe = console.error;
  console.error = (...a) => { errors.push(a.map((x) => (x && x.message) || String(x)).join(' ').slice(0, 220)); oe.apply(console, a); };
  const onErr = (e) => errors.push(`uncaught: ${(e && e.message) || e}`.slice(0, 220));
  const onRej = (e) => errors.push(`unhandled rejection: ${(e && e.reason && e.reason.message) || e.reason}`.slice(0, 220));
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onRej);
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
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
      sim.autoPauseOnHide = autoPause;
      if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
    },
  };
}

const finite = (ac) => [ac.pos.x, ac.pos.y, ac.pos.z, ac.vel.x, ac.vel.y, ac.vel.z].every(Number.isFinite);
const sceneCount = (sim) => { let n = 0; sim.scene.traverse(() => n++); return n; };
const visible = (el) => !!el && !el.hidden && el.offsetParent !== null && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';

export async function missions(sim, r, say = () => {}, opts = {}) {
  const M = await import('../../src/game/missions.js');
  const F = fence(sim);
  let list = opts.ids ? opts.ids.map((id) => M.findMission(id)).filter(Boolean) : [{ id: 'tutorial', name: 'Flight school', tutorial: true }, ...M.MISSIONS];
  // ?tcfrom=<id> resumes after a crashed tab; ?tcskip=a,b leaves some out (a mission that takes the tab down is run alone).
  const qs = new URLSearchParams(location.search);
  if (qs.get('tcfrom')) list = list.slice(Math.max(0, list.findIndex((m) => m.id === qs.get('tcfrom'))));
  if (qs.get('tcskip')) list = list.filter((m) => !qs.get('tcskip').split(',').includes(m.id));
  if (qs.get('tconlym')) list = list.filter((m) => qs.get('tconlym').split(',').includes(m.id));
  const runS = opts.runS || 60;
  const rows = [];
  // Settle the menu's own scene first.
  try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
  sim.setMap && sim.settings.map !== 'kestrel' && sim.setMap('kestrel');
  await wait(500);
  const base0 = sceneCount(sim);
  let lastMenuCount = base0;
  try {
    for (const m of list) {
      const tag = `mission ${m.id}`;
      const e0 = F.errors.length;
      const row = { id: m.id, ok: true, notes: [] };
      const bad = (what, detail = '') => { row.ok = false; row.notes.push(`${what}: ${detail}`); r.ok(`${tag}: ${what}`, false, detail); };
      try {
        if (m.tutorial) await sim.startMode('tutorial');
        else await sim.startAnyMission(m.id);
        await wait(30);
        if (sim.state === 'paused') sim.resume();
        row.state0 = sim.state;
        row.map = sim.settings.map;
        if (sim.state !== 'flying') bad('starts (state flying)', sim.state);
        const ac = sim.aircraft;
        const driving = !!sim.drive || !!sim.driving || !!sim.vehicle;
        let t = 0;
        for (; t < runS; t += 5) {
          sim.step(5);
          if (sim.state === 'menu') break;
          if (!finite(ac)) break;
        }
        row.status = sim.runner ? sim.runner.status : null;
        row.crashed = !!ac.crashed;
        row.stateRun = sim.state;
        if (!finite(ac)) bad(`finite after ${t}s`, JSON.stringify(sim.snapshot().pos));
        if (sim.state === 'menu') bad(`still running after ${runS}s`, 'back on the menu at ' + t + 's');
        // Pause → the pause screen shows; resume → flying.
        if (sim.state === 'flying') {
          sim.pause();
          const ps = sim.menus.screens && sim.menus.screens.pause;
          if (sim.state !== 'paused') bad('pauses', sim.state);
          else if (ps && !visible(ps)) bad('the pause screen shows', 'hidden');
          const pT = sim.clock ? sim.clock.elapsedTime : 0;
          const p0 = ac.pos.clone();
          sim.step(2);
          if (sim.state === 'paused' && ac.pos.distanceTo(p0) > 0.01 && !driving) bad('nothing moves while paused', `${ac.pos.distanceTo(p0).toFixed(2)} m`);
          sim.menus.root.querySelector('[data-screen="pause"] [data-act="resume"], .screen.pause [data-act="resume"]')?.click();
          if (sim.state === 'paused') sim.resume();
          if (sim.state !== 'flying') bad('resumes', sim.state);
          sim.step(1);
          // Restart: back at the start, running.
          sim.pause();
          sim.pauseAction('restart');
          await wait(30);
          if (sim.state === 'paused') sim.resume();
          sim.step(3);
          if (sim.state !== 'flying') bad('restarts (state flying)', sim.state);
          if (!finite(sim.aircraft)) bad('finite after restart', '');
        } else if (sim.state === 'debrief') {
          row.notes.push('debrief at ' + t + 's');
        }
        // Quit.
        sim.pause && sim.state === 'flying' && sim.pause();
        sim.pauseAction('quit');
        await wait(30);
        if (sim.state !== 'menu') { bad('quits to the menu', sim.state); try { sim.quitToMenu(); } catch (e) {} }
        if (sim.menus.current !== 'main') bad('the main menu shows after quit', sim.menus.current);
        if (sim.hud && sim.hud.root && visible(sim.hud.root)) bad('the HUD is hidden after quit', '');
        sim.step(0.5);
        await wait(50);
        const n = sceneCount(sim);
        row.scene = n;
        lastMenuCount = n;
        const newErr = F.errors.slice(e0);
        if (newErr.length) bad('no console errors', newErr.slice(0, 3).join(' | '));
      } catch (e) {
        bad('runs without throwing', String(e && e.stack || e).slice(0, 400));
        try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e2) {}
      }
      if (row.ok) r.ok(`${tag}: ok`, true, JSON.stringify({ map: row.map, status: row.status, crashed: row.crashed, scene: row.scene, notes: row.notes }));
      rows.push(row);
      say(`${tag} (${row.map}): heap ${performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : '?'} MB ${row.ok ? 'ok' : 'BAD ' + row.notes.join('; ')} status ${row.status} crashed ${row.crashed} scene ${row.scene}`);
      await wait(0);
    }
    // Back on Kestrel at the menu, the scene should be about the size it was.
    if (sim.settings.map !== 'kestrel') { sim.setMap('kestrel'); await wait(1500); }
    sim.step(0.5);
    const end = sceneCount(sim);
    r.ok('missions: the menu scene on Kestrel is no bigger after every mission than before (within 10%)', end <= base0 * 1.1 + 50, `${base0} -> ${end}`);
  } finally {
    window.__tcModes = rows;
    F.restore();
  }
  return rows;
}

export async function disasters(sim, r, say = () => {}, opts = {}) {
  const D = await import('../../src/game/disasters.js');
  const F = fence(sim);
  const ids = opts.ids || D.NATURAL_EVENTS.map((e) => e.id);
  const extra = 60;
  const rows = [];
  try {
    for (const id of ids) {
      const ev = D.findEvent(id);
      const tag = `disaster ${id}`;
      const row = { id, ok: true, notes: [] };
      const bad = (what, detail = '') => { row.ok = false; row.notes.push(`${what}: ${detail}`); r.ok(`${tag}: ${what}`, false, detail); };
      const e0 = F.errors.length;
      try {
        const map = id === 'ashCloud' || id === 'eruption' ? 'ember' : id === 'tsunami' ? 'kestrel' : 'kestrel';
        if (sim.settings.map !== map) {
          const before = sim.scenery;
          sim.setMap(map);
          for (let i = 0; i < 2000 && sim.scenery === before; i++) await wait(10);
          await wait(100);
        }
        await sim.startMode('free', { aircraft: 'a320', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 5, windDirDeg: 90, taxi: false });
        if (sim.state === 'paused') sim.resume();
        const ac = sim.aircraft;
        ac.pos.y = 1500;
        ac.vel.set(110, 0, 0);
        sim.autopilot.setMode && sim.autopilot.setMode('hold');
        sim.autopilot.setEngaged(true, ac);
        sim.step(2);
        const cond0 = sim.weather.serialize ? JSON.stringify(sim.weather.serialize()) : '';
        const wind0 = sim.weather.windSpeedKts != null ? sim.weather.windSpeedKts : null;
        // From the pause card's button, as a player does.
        sim.pause();
        const btn = sim.menus.root.querySelector(`[data-natural="${id}"]`);
        if (btn) btn.click(); else { row.notes.push('no pause-card button'); sim.triggerNatural(id); }
        if (sim.state === 'paused') sim.resume();
        sim.step(1);
        const started = !!(sim.activeEvents && sim.activeEvents[id]) || (id === 'tornado' && sim.tornado.active) || !!sim.atcDisaster;
        row.started = started;
        if (!started && id !== 'birdStrike') bad('starts', JSON.stringify(sim.activeEvents));
        const dur = (ev && ev.duration) || 30;
        let t = 0;
        let hazardSeen = false;
        for (; t < dur + extra + 400; t += 5) {
          if (ac.crashed || ac.ditched) break;
          // keep it flying high (a typhoon's wind can be too much for the autopilot): this is about the event, not the pilot
          if (ac.pos.y < 600) { ac.pos.y = 1500; ac.vel.y = 0; }
          sim.step(5);
          const hz = (sim.hud && sim.hud.hazard && sim.hud.hazard.style.display !== 'none' ? sim.hud.hazard.textContent : '');
          if (hz) hazardSeen = true;
          const live = (sim.activeEvents && Object.keys(sim.activeEvents).length) || (sim.tornado && sim.tornado.active) || sim.atcDisaster;
          if (!live && t > dur) break;
        }
        row.t = t;
        if (ac.crashed) { row.notes.push('crashed at ' + t + 's: ' + ac.crashReason); }
        // 30 s after the end.
        if (!ac.crashed) sim.step(30);
        const left = sim.activeEvents ? Object.keys(sim.activeEvents) : [];
        if (left.length) bad('ends (sim.activeEvents empty)', `${left.join(',')} after ${t + 30}s`);
        if (sim.tornado && sim.tornado.active) bad('the tornado has gone', '');
        if (sim.atcDisaster) bad("ATC's disaster clears", JSON.stringify(sim.atcDisaster).slice(0, 120));
        if (sim.lightningStorm) bad('the lightning storm ends', JSON.stringify(sim.lightningStorm));
        if (sim.erupting > 0) bad('the eruption ends', sim.erupting);
        const hzEnd = (sim.hud && sim.hud.hazard && sim.hud.hazard.style.display !== 'none' ? sim.hud.hazard.textContent : '');
        if (hzEnd) bad('the hazard line clears', hzEnd.slice(0, 120));
        const w = sim.weather;
        if (w._tempCond) bad('the weather goes back (no temporary condition left)', JSON.stringify(w._tempCond).slice(0, 120));
        if (w._shear && w._shear.left > 0) bad('the shear ends', JSON.stringify(w._shear).slice(0, 120));
        if (w._front) bad('the gust front ends', JSON.stringify(w._front).slice(0, 120));
        if (wind0 != null && Math.abs(w.windSpeedKts - wind0) > 1) bad('the wind goes back to the flight\'s own', `${wind0} -> ${w.windSpeedKts}`);
        const condEnd = w.serialize ? JSON.stringify(w.serialize()) : '';
        row.cond = [cond0, condEnd];
        if (cond0 && condEnd && cond0 !== condEnd) row.notes.push(`weather ${cond0} -> ${condEnd}`);
        row.hazardSeen = hazardSeen;
        row.failures = Object.entries(ac.failures).filter(([, v]) => v === true).map(([k]) => k);
        // The next flight starts clean.
        sim.autopilot.setEngaged(false, ac);
        await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
        if (sim.state === 'paused') sim.resume();
        sim.step(2);
        const left2 = sim.activeEvents ? Object.keys(sim.activeEvents) : [];
        if (left2.length || sim.atcDisaster || (sim.tornado && sim.tornado.active)) bad('a new flight starts with no disaster', `${left2} ${!!sim.atcDisaster}`);
        const f2 = Object.entries(sim.aircraft.failures).filter(([, v]) => v === true).map(([k]) => k);
        if (f2.length) bad('a new flight starts with no failure', f2.join(','));
        const hz2 = (sim.hud && sim.hud.hazard && sim.hud.hazard.style.display !== 'none' ? sim.hud.hazard.textContent : '');
        if (hz2) bad('a new flight starts with no hazard line', hz2.slice(0, 120));
        const newErr = F.errors.slice(e0);
        if (newErr.length) bad('no console errors', newErr.slice(0, 3).join(' | '));
      } catch (e) {
        bad('runs without throwing', String(e && e.stack || e).slice(0, 400));
      } finally {
        sim.autopilot.setEngaged(false, sim.aircraft);
      }
      if (row.ok) r.ok(`${tag}: ok`, true, JSON.stringify({ t: row.t, hazard: row.hazardSeen, failures: row.failures, notes: row.notes }));
      rows.push(row);
      say(`${tag}: ${row.ok ? 'ok' : 'BAD ' + row.notes.join('; ')} (t ${row.t}, failures left on that flight: ${row.failures})`);
    }
  } finally {
    window.__tcDisasters = rows;
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    F.restore();
  }
  return rows;
}

export const missionSample = (sim, r, say) => missions(sim, r, say, { ids: ['circuit', 'firstlight'], runS: 20 });
export const disasterSample = (sim, r, say) => disasters(sim, r, say, { ids: ['microburst'] });
