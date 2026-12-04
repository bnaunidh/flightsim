/**
 * Team C (v83.0 bug test): small probes for suspected bugs, one export each.
 *
 *   (driveQuit moved to drive-quit.browser.js)
 *   heliSea     a helicopter let down on the sea with the lever held at the
 *               bottom: what happens (ditch / float / held on the surface)
 */
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
function quiet(sim) {
  sim.autoPauseOnHide = false;
  if (sim.loading) sim.loading.enabled = false;
  const rr = sim.renderer.render;
  sim.renderer.render = () => {};
  return () => { sim.renderer.render = rr; };
}

export async function heliSea(sim, r, say = () => {}) {
  const undo = quiet(sim);
  try {
    if (sim.settings.map !== 'kestrel') { const b = sim.scenery; sim.setMap('kestrel'); for (let i = 0; i < 2000 && sim.scenery === b; i++) await wait(10); }
    await sim.startMode('free', { aircraft: 'h145', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
    if (sim.state === 'paused') sim.resume();
    const ac = sim.aircraft;
    const T = await import('../../src/world/terrain.js');
    sim.override = { throttle: 0, pitch: 0, roll: 0, yaw: 0 };
    let t = 0;
    for (; t < 120; t++) { sim.step(1); if (ac.crashed || ac.ditched || ac.onGround) break; }
    const g = T.heightAt(ac.pos.x, ac.pos.z);
    const out = { t, y: +ac.pos.y.toFixed(2), ground: +g.toFixed(1), agl: +ac.agl.toFixed(1), vs: +ac.vs.toFixed(2), onGround: ac.onGround, crashed: ac.crashed, ditched: ac.ditched, objective: sim.hud.objectiveText.textContent.slice(0, 120), state: sim.state };
    say('heliSea ' + JSON.stringify(out));
    r.ok('heli on the sea, lever down: it ends somehow (ditches, floats on the ground, or crashes) rather than hanging at the surface', ac.crashed || ac.ditched || ac.onGround, JSON.stringify(out));
  } finally {
    sim.override = null;
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    undo();
  }
}

/** The keys sweep's tab died on the 10th key (brakes, Space, in an airborne F/A-18): press it alone, and the next few, logging the heap. */
export async function spaceProbe(sim, r, say = () => {}) {
  const undo = quiet(sim);
  try {
    for (const code of ['Space', 'Semicolon', 'KeyG', 'KeyF', 'KeyV']) {
      await sim.startMode('free', { aircraft: 'fa18', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
      if (sim.state === 'paused') sim.resume();
      sim.step(1);
      const h0 = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0;
      say(`spaceProbe ${code}: before, heap ${h0} MB`);
      sim.key(code, true);
      for (let i = 0; i < 5; i++) { sim.step(0.1); say(`spaceProbe ${code}: +${(i + 1) * 0.1}s heap ${performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0} MB state ${sim.state}`); }
      sim.key(code, false);
      sim.step(0.3);
      r.ok(`probe key ${code} in an airborne F/A-18: the page survives it`, true, `state ${sim.state}`);
    }
  } finally {
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    undo();
  }
}
