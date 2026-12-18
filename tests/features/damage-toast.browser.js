/**
 * ONE NOTICE A KNOCK (2026-12-18: a leg folding said "The left main gear
 * collapsed..." AND "Undercarriage damaged — keep flying").
 *
 *   one-check.mjs "<url>/?mute=1&lazyfeatures=1" ./tests/features/damage-toast.browser.js check "" 1
 *
 * features/damage-model.js tells a leg gone, a hard landing, a bump and rough
 * ground in its own words; main.js's generic part line stays quiet for those
 * and still speaks for what has no words of its own (a tree through a wing).
 */
export const id = 'damage-toast';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r) {
  await sim.featuresReady;
  const DM = await import('../../src/features/damage-model.js');
  const autoWas = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const said = [];
  const real = sim.hud.notify;
  sim.hud.notify = function (text, ...rest) {
    said.push(String(text));
    return real.call(this, text, ...rest);
  };
  const gearLines = () => said.filter((t) => /undercarriage|gear|leg|wheel/i.test(t));
  try {
    await sim.startMode('free', { aircraft: 'skylark', map: 'kestrel', time: 'day', condition: 'clear', windSpeedKts: 0, airborne: false, taxi: false });
    sim.step(1, 1 / 30);
    const ac = sim.aircraft;
    // A leg folds (a hard landing's words).
    said.length = 0;
    const broke = DM.breakLeg(ac, 'left', { why: 'hard' });
    sim.step(0.2, 1 / 30);
    const g1 = gearLines();
    r.ok('damage-toast: a leg folding says so once (its own words, no generic "Undercarriage ..." line)', broke && g1.length === 1 && !/keep flying/.test(g1[0]), g1.join(' | ') || 'nothing said');
    // A tree through the wing has no words of its own: the generic line still speaks.
    said.length = 0;
    ac.takeHit('leftWing', 0.2, 'Clipped a tree');
    const w = said.filter((t) => /Left wing/.test(t));
    r.ok('damage-toast: a knock with no words of its own (a wing) still gets the generic line', w.length === 1 && /keep flying/.test(w[0]), said.join(' | '));
    // Rough ground: one line for the whole roll, not a line a knock.
    said.length = 0;
    ac.damage.gear = 0;
    for (let i = 0; i < 6; i++) DM.roughRoll(ac, 0.5, true);
    const g3 = said.filter((t) => /Undercarriage|undercarriage/.test(t));
    r.ok('damage-toast: rough ground says itself at most once, never the generic line a knock', g3.length <= 1 && !g3.some((t) => /keep flying/.test(t)), g3.join(' | ') || '(rough wear too small to say: fine)');
    r.ok('damage-toast: nothing left switched to quiet after (the next generic knock speaks)', !ac.hitTold);
  } finally {
    sim.hud.notify = real;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    sim.autoPauseOnHide = autoWas;
    await sleep(200);
  }
  return r;
}
