/**
 * The stand start's words (bug team, 2026-11-28): on an iPad the Skylark
 * started on its stand under five stacked prompts that disagreed — the taxi
 * guide's "release the BRAKES and taxi forward, about a quarter power", the
 * ground crew's "Follow a yellow line onto a numbered stand" (you are on
 * one) and the coach's "full power". While the taxi-out guide talks, the
 * other two keep quiet.
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/stand-start-words.browser.js check "" 1
 */
export const id = 'stand-start-words';

export async function check(sim, r) {
  try {
    await sim.startMode('free', { aircraft: 'skylark', taxi: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90 });
    for (let i = 0; i < 30; i++) sim.step(0.1);
    const taxiOn = !!(sim.taxi && sim.taxi.active);
    const coach = sim.coachHint(sim.aircraft);
    const prompts = [...document.querySelectorAll('.of-prompt, [class*=prompt]')]
      .filter((e) => e.getBoundingClientRect().width > 0)
      .map((e) => e.textContent)
      .join(' / ');
    r.ok('stand start: the taxi-out guide is on', taxiOn, `taxi ${taxiOn}`);
    r.ok('stand start: no "full power" coach under the guide', !taxiOn || !/full power/i.test(coach || ''), String(coach));
    r.ok('stand start: no "follow a yellow line onto a stand" when you start on one', !/onto a numbered stand/i.test(prompts), prompts.slice(0, 200));
  } finally {
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }
}
