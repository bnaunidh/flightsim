/**
 * Team C (v83.0 bug test): resume after a reload, through the main menu's
 * own card. Two halves around a page reload (the team runner's RELOAD):
 *
 *   missionLeave  a mission (Island Circuit) flown on to its second step and
 *                 left running — the tab "closed"
 *   missionBack   after the reload: the menu offers "Resume your mission?",
 *                 its Resume button puts you back in that mission, on that
 *                 step, in the air where you were
 *   freeLeave / freeBack   the same for a Free Flight on Gateway in the B737
 *                 (owner: "if u refresh it should remember ur plane and map")
 */
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
const KEY = 'tc.resume.expect';

function quiet(sim) {
  sim.autoPauseOnHide = false;
  if (sim.loading) sim.loading.enabled = false;
  sim.renderer.render = () => {};
}

export async function missionLeave(sim, r, say = () => {}) {
  quiet(sim);
  await sim.startAnyMission('circuit');
  if (sim.state === 'paused') sim.resume();
  const ac = sim.aircraft;
  // Take off by hand and climb out until the runner is past its first step.
  for (let t = 0; t < 200 && sim.runner.stepIndex < 1; t += 0.5) {
    sim.override = { throttle: 1, brakes: 0, roll: 0, yaw: 0, pitch: ac.ias > 32 ? 0.3 : 0 };
    sim.step(0.5);
    if (!ac.onGround && ac.gearDown && ac.agl > 20) sim.tap('KeyG');
  }
  sim.override = null;
  sim.autopilot.setEngaged(true, ac);
  sim.step(12); // a checkpoint every 5 s
  const exp = { step: sim.runner.stepIndex, x: ac.pos.x, y: ac.pos.y, z: ac.pos.z, onGround: ac.onGround };
  localStorage.setItem(KEY, JSON.stringify(exp));
  r.ok('resume: the mission reached its second step before the reload', exp.step >= 1, JSON.stringify(exp));
  r.ok('resume: a checkpoint is written', !!localStorage.getItem('islandsim.checkpoint.v1'));
  say('resume leave ' + JSON.stringify(exp));
}

export async function missionBack(sim, r, say = () => {}) {
  quiet(sim);
  const exp = JSON.parse(localStorage.getItem(KEY) || 'null');
  await sim.featuresReady;
  await wait(500);
  const fresh = sim.menus.root.querySelector('[data-act="resume-discard"]'); const card = fresh && fresh.parentElement.querySelector('[data-act="resume"]');
  const shown = !!card && card.offsetParent !== null;
  r.ok('resume: after the reload the main menu offers Resume', shown && sim.state === 'menu', `${sim.state} card ${!!card} shown ${shown}`);
  if (card) card.click(); else await sim.resumeCheckpoint();
  for (let i = 0; i < 100 && sim.state !== 'flying'; i++) await wait(100);
  if (sim.state === 'paused') sim.resume();
  sim.step(0.5);
  const ac = sim.aircraft;
  r.ok('resume: Resume puts you back in the mission', sim.state === 'flying' && sim.mode === 'mission' && sim.runner.def && sim.runner.def.id === 'circuit', `${sim.state} ${sim.mode} ${sim.runner.def && sim.runner.def.id}`);
  r.ok('resume: on the step you were on', exp && sim.runner.stepIndex === exp.step, `${sim.runner.stepIndex} vs ${exp && exp.step}`);
  const d = exp ? Math.hypot(ac.pos.x - exp.x, ac.pos.z - exp.z) : Infinity;
  r.ok('resume: in the air, near where you were (within 1.5 km: the checkpoint is up to 5 s old)', !ac.onGround && d < 1500, `${Math.round(d)} m, agl ${ac.agl.toFixed(0)}`);
  sim.quitToMenu();
  localStorage.removeItem(KEY);
}

export async function freeLeave(sim, r) {
  quiet(sim);
  const T = await import('../../src/world/terrain.js');
  if (T.MAP.id !== 'gateway') { const b = sim.scenery; sim.setMap('gateway'); for (let i = 0; i < 3000 && sim.scenery === b; i++) await wait(10); }
  await sim.startMode('free', { aircraft: 'b737', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
  if (sim.state === 'paused') sim.resume();
  sim.autopilot.setEngaged(true, sim.aircraft);
  sim.step(12);
  const ac = sim.aircraft;
  localStorage.setItem(KEY, JSON.stringify({ x: ac.pos.x, z: ac.pos.z, map: T.MAP.id, type: sim.aircraftType.id }));
  r.ok('resume free: a checkpoint is written', !!localStorage.getItem('islandsim.checkpoint.v1'));
}

export async function freeBack(sim, r) {
  quiet(sim);
  const exp = JSON.parse(localStorage.getItem(KEY) || 'null');
  await sim.featuresReady;
  await wait(500);
  const fresh = sim.menus.root.querySelector('[data-act="resume-discard"]'); const card = fresh && fresh.parentElement.querySelector('[data-act="resume"]');
  r.ok('resume free: after the reload the menu offers Continue', !!card && card.offsetParent !== null, `card ${!!card}`);
  if (card) card.click(); else await sim.resumeCheckpoint();
  for (let i = 0; i < 300 && sim.state !== 'flying'; i++) await wait(100);
  if (sim.state === 'paused') sim.resume();
  sim.step(0.5);
  const T = await import('../../src/world/terrain.js');
  const ac = sim.aircraft;
  r.ok('resume free: same map and aeroplane', exp && T.MAP.id === exp.map && sim.aircraftType.id === exp.type, `${T.MAP.id} ${sim.aircraftType.id}`);
  const d = exp ? Math.hypot(ac.pos.x - exp.x, ac.pos.z - exp.z) : Infinity;
  r.ok('resume free: in the air near where you were', !ac.onGround && d < 1500, `${Math.round(d)} m`);
  sim.quitToMenu();
  localStorage.removeItem(KEY);
}
