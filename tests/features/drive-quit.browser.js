/**
 * Quit to menu from a drive (team C, v83.0): the boat and the van, quit from
 * the pause screen, leave the scene; the aeroplane's model is shown again on
 * the front page; sim.vehicle is cleared; the next flight starts clean.
 * Before: the hull (or the van) stayed in the scene with sim.vehicle set and
 * the aeroplane hidden until the next flight's startMode called stopDrive.
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/drive-quit.browser.js check "" 1
 */
export const id = 'drive-quit';
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
function quiet(sim) {
  sim.autoPauseOnHide = false;
  if (sim.loading) sim.loading.enabled = false;
  const rr = sim.renderer.render;
  sim.renderer.render = () => {};
  return () => { sim.renderer.render = rr; };
}

export async function check(sim, r, say = () => {}) {
  const undo = quiet(sim);
  try {
    for (const kind of ['boat', 'car']) {
      try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
      sim.startDrive(kind);
      if (sim.state === 'paused') sim.resume();
      sim.step(2);
      const vm = sim.vehicleModel;
      r.ok(`drive ${kind}: started (a vehicle model in the scene)`, !!vm && !!vm.parent, `${sim.state} ${!!vm}`);
      sim.pause();
      sim.pauseAction('quit');
      await wait(50);
      sim.step(0.3);
      const inScene = !!(vm && vm.parent);
      r.ok(`drive ${kind}: after Quit to menu the ${kind} is gone from the scene and sim.vehicle is cleared`, !inScene && !sim.vehicleModel && !sim.vehicle, `vehicleModel ${!!sim.vehicleModel}, old one in scene ${inScene}, vehicle ${!!sim.vehicle}`);
      r.ok(`drive ${kind}: after Quit the aeroplane model is visible again on the menu`, !!sim.model && sim.model.visible, `model.visible ${sim.model && sim.model.visible}`);
      await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
      if (sim.state === 'paused') sim.resume();
      sim.step(1);
      r.ok(`drive ${kind}: the next flight has no ${kind} about and flies the aeroplane`, !sim.vehicle && sim.model.visible && !(vm && vm.parent), `vehicle ${!!sim.vehicle}`);
    }
  } finally {
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    undo();
  }
}
