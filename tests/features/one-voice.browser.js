/**
 * ONE VOICE AT A TIME (Clear Air, 2026-11-26; ~/Desktop/ui-review/PLAN.md step 1).
 *
 * The audit counted seven boxes of words at the first second of Flight School:
 * the objective, a tip card, "Press O to get out", the coach line, the
 * instructor, the brake pill and the key line. Now a tip rides the coach line
 * (hud.tip) instead of being a card, and Flight School has no "get out" door.
 *
 *   - a tip is never a .hud-toast card: it is on the coach line or waiting;
 *   - at 0, 3 and 10 s into Flight School at most ONE thing tells you what to
 *     do (the coach line), never beside a "get out" prompt or a tip card;
 *   - the speed tip still appears, on the coach line, and points at the speed.
 *
 * `check(sim, r)`, as tests/features/index.js expects.
 */
export const id = 'one-voice';

const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && Number(getComputedStyle(e).opacity) > 0.05;

export async function check(sim, r, say = () => {}) {
  const ok = (name, pass, detail = '') => r.ok(`one-voice: ${name}`, !!pass, detail);
  let seenWas = null;
  try { seenWas = localStorage.getItem('islandsim.hints.v1'); } catch (e) { seenWas = null; }
  try {
    sim.resetHints();
    say('one-voice: Flight School, first seconds');
    await sim.startMode('tutorial');
    if (sim.state === 'paused') sim.resume();
    const tipCards = () => [...document.querySelectorAll('.hud-toast')].filter((t) => vis(t) && /speed is the|Look round the cockpit/i.test(t.textContent)).length;
    const voices = () => {
      const coach = vis(sim.hud.coach) && sim.hud.coach.textContent.trim() ? 1 : 0;
      const door = [...document.querySelectorAll('.of-prompt.on')].filter(vis).length;
      return { coach, door, tipCards: tipCards(), total: coach + door + tipCards() };
    };
    const seen = [];
    for (const t of [0.3, 3, 10]) {
      while ((sim.__ovT || 0) < t) { sim.step(0.1); sim.__ovT = (sim.__ovT || 0) + 0.1; }
      seen.push([t, voices()]);
    }
    delete sim.__ovT;
    ok('at 0, 3 and 10 s into Flight School at most one thing says what to do', seen.every(([, v]) => v.total <= 1), JSON.stringify(seen));
    ok('…and no "get out" door in Flight School', seen.every(([, v]) => v.door === 0), JSON.stringify(seen));
    // Flight School writes its keys as <kbd> (for touch-words.js); the objective is plain text, so it shows the key's name.
    const obj = sim.hud.objectiveText.textContent;
    ok('the objective shows a key by its name, never as markup', !/<\/?kbd>/.test(obj) && obj.length > 10, obj.slice(0, 120));
    sim.quitToMenu('main');

    say('one-voice: a first free flight');
    sim.resetHints();
    await sim.startMode('free', { aircraft: 'skylark', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0 });
    if (sim.state === 'paused') sim.resume();
    sim.step(0.3);
    const said = (sim.hud.tips ? sim.hud.tips() : []).join(' | ') + ' | ' + sim.hud.coach.textContent;
    ok('the first flight still says where the speed is — on the coach line, not as a card', /speed is the/i.test(said) && tipCards() === 0, said.slice(0, 200));
    ok('…and the tip is the coach line\'s second line, or the whole line', !!sim.hud.coach.querySelector('.hud-coach-tip'), sim.hud.coach.innerHTML.slice(0, 200));
  } finally {
    try { if (seenWas === null) localStorage.removeItem('islandsim.hints.v1'); else localStorage.setItem('islandsim.hints.v1', seenWas); } catch (e) { void e; }
    sim._hintsSeen = null;
    try { sim.quitToMenu('main'); } catch (e) { void e; }
  }
}
