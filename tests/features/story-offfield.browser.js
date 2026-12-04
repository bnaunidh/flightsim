/**
 * Story: an aeroplane put down OFF the field, then crashed (team C, v83.0;
 * the owner: "i found a glitch with chapter 6, i landed on a mountain than
 * crashed than it said skip to runway and i pressed it").
 *
 *   node .claude/devtools/briefs/one-check.mjs "<url>&lazyfeatures=1" ./tests/features/story-offfield.browser.js check "" 1
 *
 * Played on chapter 6 (MAYDAY, the Meridian 220, an airliner with
 * passengers): Continue → GO; the aeroplane is set down on high ground well
 * away from the runway and left stopped there for 40 s (the chapter's
 * rolling autosave runs every 30 s); then it crashes. On the fail card:
 *   - Retry from checkpoint must not put you back stopped on the mountain:
 *     the checkpoint it goes back to is in the air (or on the field), not
 *     the off-field stop;
 *   - the passengers panel must not offer "Skip to the runway" in a story
 *     flight that started in the air, before or after the retry, and the
 *     skip must refuse there if pressed anyway;
 *   - after the retry the chapter is running (the same beat, a live step,
 *     not failed, no debrief), the aeroplane flying and not inside terrain.
 * Then the same off-field stop in chapter 1 (the Skylark, no passengers):
 * the retry is not on the off-field stop either.
 */
export const id = 'story-offfield';
const KEY = 'islandsim.story.v1';
const tick = (ms = 40) => new Promise((res) => setTimeout(res, ms));
async function waitFor(fn, tries = 200, ms = 40) {
  for (let i = 0; i < tries; i++) {
    if (fn()) return true;
    await tick(ms);
  }
  return !!fn();
}

/** A high, fairly flat spot on this map at least `away` m from the runway: [x, z, h]. */
function mountain(T, away = 3000, avoid = null) {
  for (const minH of [120, 60, 25]) {
    const m = highSpot(T, away, minH, avoid);
    if (m) return m;
  }
  return null;
}
function highSpot(T, away, minH, avoid) {
  const R = T.AIRPORT.runway;
  let best = null;
  for (let x = -9000; x <= 9000; x += 150) {
    for (let z = -9000; z <= 9000; z += 150) {
      if (Math.hypot(x - R.cx, z - R.cz) < away) continue;
      // Not at the step's own objective (stopping there is allowed: director.js offFieldStop).
      if (avoid && Math.hypot(x - avoid.x, z - avoid.z) < 1500) continue;
      const h = T.heightAt(x, z);
      if (h < minH) continue;
      // Off every runway, taxiway, apron and strip (a stop there is a landing, and may be kept).
      if (T.isPaved(x, z) || T.isOnAnyRunway(x, z, 60)) continue;
      const s = Math.max(Math.abs(T.heightAt(x + 15, z) - h), Math.abs(T.heightAt(x, z + 15) - h), Math.abs(T.heightAt(x - 15, z) - h), Math.abs(T.heightAt(x, z - 15) - h));
      if (s > 2.5) continue;
      if (!best || h > best[2]) best = [x, z, h];
    }
  }
  return best;
}

async function startChapter(sim, Save, Dir, chapterId, done) {
  localStorage.removeItem(KEY);
  if (sim.state !== 'menu') sim.quitToMenu('main');
  if (sim.prog) sim.prog.devUnlocked = false;
  const data = Save.blank();
  for (const cid of done) Save.recordChapter(data, cid, { medal: 'silver', score: 80, time: 400 });
  data.chapter = chapterId;
  data.flags.knowsFlying = true;
  data.flags.firstSeen = Date.now() - 864e5;
  Save.save(data);
  Dir.reloadSave();
  sim.menus.show('story');
  const cont = sim.menus.screens.story.querySelector('[data-story="continue"]');
  if (!cont) return false;
  cont.click();
  await waitFor(() => sim.menus.current === 'story-briefing', 150);
  const go = sim.menus.screens['story-briefing'] && sim.menus.screens['story-briefing'].querySelector('[data-go]');
  if (!go) return false;
  go.click();
  return waitFor(() => sim.state === 'flying' && sim.runner.def && /^story-/.test(sim.runner.def.id), 600, 50);
}

function paxButtons() {
  return [...document.querySelectorAll('.px-btn[data-act]')].filter((b) => b.offsetParent !== null).map((b) => b.dataset.act);
}

/** Put it down on the spot, stopped, and keep it there `secs` (the rolling autosave gets its chance). */
function landThere(sim, spot, secs) {
  const ac = sim.aircraft;
  ac.reset({ pos: new ac.pos.constructor(spot[0], 0, spot[1]), headingDeg: 90, speed: 0, altAGL: null, engineOn: true, fuel: 0.6 });
  sim.override = { throttle: 0, brakes: 1, pitch: 0, roll: 0, yaw: 0 };
  for (let t = 0; t < secs; t += 0.5) sim.step(0.5);
  sim.override = null;
}

async function crashAndRetry(sim, r, tag) {
  const ac = sim.aircraft;
  ac.crash('You flew into the side of the mountain');
  for (let i = 0; i < 40; i++) sim.step(0.25);
  await waitFor(() => sim.menus.current === 'story-fail' || !!document.querySelector('[data-fact="retry"]'), 200, 50);
  const retry = document.querySelector('[data-fact="retry"]');
  r.ok(`${tag}: after the crash the fail card offers Retry from checkpoint`, !!retry, sim.menus.current);
  if (!retry) return false;
  retry.click();
  await waitFor(() => sim.state === 'flying', 300, 50);
  for (let i = 0; i < 12; i++) sim.step(0.5); // through the READY hold
  return true;
}

export async function check(sim, r, say = () => {}) {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) { saved = null; }
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render.bind(sim.renderer);
  sim.renderer.render = () => {};
  const Dir = await import('../../src/story/director.js');
  const Save = await import('../../src/story/save.js');
  const T = await import('../../src/world/terrain.js');
  try {
    /* ---- chapter 6 ---- */
    const ok6 = await startChapter(sim, Save, Dir, 'ch06-mayday', ['ch01-the-glint', 'ch02-fire-line', 'ch03-range-control', 'ch04-low-water', 'ch05-the-bridge']);
    r.ok('ch6: the chapter starts in the air', ok6 && !sim.aircraft.onGround, `${sim.state} ${sim.runner.def && sim.runner.def.id}`);
    if (ok6) {
      for (let i = 0; i < 16; i++) sim.step(0.5); // through the READY hold, a checkpoint in the air
      const beat0 = sim.runner.def.id;
      const spot = mountain(T);
      r.ok('ch6: a mountain to land on (high, flat enough, away from the runway)', !!spot, JSON.stringify(spot));
      landThere(sim, spot, 40);
      const ac = sim.aircraft;
      say(`ch6 on the mountain: ${JSON.stringify({ y: ac.pos.y.toFixed(1), g: T.heightAt(ac.pos.x, ac.pos.z).toFixed(1), onGround: ac.onGround, crashed: ac.crashed, state: sim.state, step: sim.runner.step && sim.runner.step.id, cp: Dir.storyState ? '' : '', pax: paxButtons() })}`);
      const b1 = paxButtons();
      r.ok('ch6: stopped on the mountain, the passengers panel does not offer "Skip to the runway"', !b1.includes('skipRunway'), b1.join(','));
      const PX = sim.passengers;
      if (PX && PX.skipToRunway) {
        const p0 = ac.pos.clone();
        const did = PX.skipToRunway(sim);
        r.ok('ch6: the skip refuses on the mountain if pressed anyway', !did && ac.pos.distanceTo(p0) < 1, `did ${did}`);
      }
      if (await crashAndRetry(sim, r, 'ch6')) {
        const a2 = sim.aircraft;
        const offField = a2.onGround && !T.isPaved(a2.pos.x, a2.pos.z) && !T.isOnAnyRunway(a2.pos.x, a2.pos.z, 10);
        const d = Math.hypot(a2.pos.x - spot[0], a2.pos.z - spot[1]);
        say(`ch6 after retry: ${JSON.stringify({ x: Math.round(a2.pos.x), z: Math.round(a2.pos.z), y: a2.pos.y.toFixed(1), g: T.heightAt(a2.pos.x, a2.pos.z).toFixed(1), onGround: a2.onGround, state: sim.state, def: sim.runner.def && sim.runner.def.id, status: sim.runner.status, step: sim.runner.step && sim.runner.step.id, pax: paxButtons(), d: Math.round(d) })}`);
        r.ok('ch6: Retry does not put you back stopped on the mountain (off the field)', !offField && d > 200, `onGround ${a2.onGround}, ${Math.round(d)} m from the spot`);
        r.ok('ch6: after Retry the chapter runs: the same beat, a live step, flying, not failed', sim.state === 'flying' && sim.runner.status === 'running' && sim.runner.def && /^story-ch06/.test(sim.runner.def.id) && !!sim.runner.step, `${sim.state} ${sim.runner.status} ${sim.runner.def && sim.runner.def.id} (began ${beat0})`);
        r.ok('ch6: after Retry the aeroplane is not inside the ground and not crashed', !a2.crashed && a2.pos.y > T.heightAt(a2.pos.x, a2.pos.z) - 1, `${a2.pos.y.toFixed(1)} vs ${T.heightAt(a2.pos.x, a2.pos.z).toFixed(1)}`);
        const b2 = paxButtons();
        r.ok('ch6: after Retry no "Skip to the runway" on the passengers panel', !b2.includes('skipRunway'), b2.join(','));
        // And it keeps flying for a while without the chapter falling over.
        for (let i = 0; i < 20; i++) sim.step(0.5);
        r.ok('ch6: ten seconds on, still a running chapter (no debrief, no fail card)', sim.state === 'flying' && sim.runner.status === 'running', `${sim.state} ${sim.runner.status}`);
      }
    }
    /* ---- chapter 1 (the Skylark, no passengers) ---- */
    const ok1 = await startChapter(sim, Save, Dir, 'ch01-the-glint', []);
    if (ok1) {
      for (let i = 0; i < 16; i++) sim.step(0.5);
      const tg = sim.runner.activeTarget ? sim.runner.activeTarget() : null;
      const spot = mountain(T, 3000, tg && tg.pos);
      say(`ch1 spot ${JSON.stringify(spot)} target ${tg && tg.pos ? Math.round(tg.pos.x) + ',' + Math.round(tg.pos.z) : 'none'} step ${sim.runner.step && sim.runner.step.id}`);
      if (spot) {
        // Chapter 1 starts on the runway: fly a little first so a checkpoint is taken in the air.
        landThere(sim, spot, 40);
        const a1 = sim.aircraft;
        say(`ch1 on the spot: offFieldStop ${Dir.offFieldStop ? Dir.offFieldStop(sim) : '?'}; onGround ${a1.onGround} agl ${a1.agl && a1.agl.toFixed(1)} gs ${a1.groundSpeed && a1.groundSpeed.toFixed(1)} rotor ${!!a1.rotor} spec ${!!a1.spec} type ${sim.aircraftType && sim.aircraftType.class} paved ${T.isPaved(a1.pos.x, a1.pos.z)} rw ${T.isOnAnyRunway(a1.pos.x, a1.pos.z, 15)} mode ${sim.mode}`);
        const cp = Dir.D && Dir.D.checkpoint;
        say(`ch1 before the crash: checkpoint ${cp ? cp.id + ' "' + cp.label + '" at ' + (cp.pose && cp.pose.pos ? cp.pose.pos.map((v) => Math.round(v)).join(',') : JSON.stringify(cp.pose).slice(0, 120)) : 'none'}; saves ${JSON.stringify((Dir.D && Dir.D.saveLog || []).slice(-4))}`);
        if (await crashAndRetry(sim, r, 'ch1')) {
          const a2 = sim.aircraft;
          const d = Math.hypot(a2.pos.x - spot[0], a2.pos.z - spot[1]);
          const offField = a2.onGround && !T.isPaved(a2.pos.x, a2.pos.z) && !T.isOnAnyRunway(a2.pos.x, a2.pos.z, 10);
          const tg2 = sim.runner.activeTarget ? sim.runner.activeTarget() : null;
          say(`ch1 after retry: ${JSON.stringify({ x: Math.round(a2.pos.x), z: Math.round(a2.pos.z), onGround: a2.onGround, step: sim.runner.step && sim.runner.step.id, toTarget: tg2 && tg2.pos ? Math.round(Math.hypot(tg2.pos.x - a2.pos.x, tg2.pos.z - a2.pos.z)) : null, map: T.MAP.id })}`);
          r.ok('ch1: Retry does not put you back stopped off the field', !offField && d > 200, `onGround ${a2.onGround}, ${Math.round(d)} m from the spot`);
          r.ok('ch1: after Retry the chapter runs', sim.state === 'flying' && sim.runner.status === 'running', `${sim.state} ${sim.runner.status}`);
        }
      } else r.ok('ch1: a mountain to land on', false, '');
    } else r.ok('ch1: the chapter starts', false, sim.state);
  } finally {
    sim.override = null;
    try { if (sim.state !== 'menu') sim.quitToMenu('main'); } catch (e) {}
    try { if (saved) localStorage.setItem(KEY, saved); else localStorage.removeItem(KEY); Dir.reloadSave(); } catch (e) {}
    sim.renderer.render = realRender;
    sim.autoPauseOnHide = origAuto;
  }
}
