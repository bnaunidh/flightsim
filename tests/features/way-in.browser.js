/**
 * Browser check: THE WAY IN (features/copilot/captain.js wayIn, 2026-12-23), the sessions' side of it.
 *
 *   node one-check-named.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/way-in.browser.js check "" 1
 *
 *   1. REFUSED BEFORE IT STARTS. Fly as co-pilot at Firewatch (a strip in a bowl: no final an airliner can fly):
 *      the trip does not start; a card says why in a few words and offers other airfields as buttons; a tap on one
 *      goes there and the captain has the aeroplane. "Not now" is the flight you were in.
 *   2. NOT REFUSED where there is a way: an A320 at Cape (a steeper final over West Head) starts.
 *   3. FOUND OUT IN THE AIR, co-pilot: the captain says there is no way in and it is your aeroplane (no circling).
 *   4. FOUND OUT IN THE AIR, passenger: the cabin is told why and where to, and the flight crosses to that field.
 *
 * window.__wayCfg = { only: 'refuse' | 'cape' | 'air' | 'pax' } runs one part.
 */
export const id = 'way-in';

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`way-in: ${m}`); };
  const cfg = (typeof window !== 'undefined' && window.__wayCfg) || {};
  const want = (k) => !cfg.only || cfg.only === k;
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const T = await import('../../src/world/terrain.js');
  const HOOK = await import('../../src/features/copilot/hook.js');
  const fly = async (aircraft, map, game = 'flight') => {
    if (sim.state !== 'menu') sim.quitToMenu('main');
    if (T.MAP.id !== map) {
      const before = sim.scenery;
      if (sim.game !== game && sim.switchGame) sim.switchGame(game);
      sim.setMap(map);
      for (let i = 0; i < 1600 && (sim.scenery === before || T.MAP.id !== map); i++) await wait(25);
    }
    await sim.startMode('free', { aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, startAt: 'gate' });
    sim.step(1, 1 / 30);
  };
  const run = async (secs, each) => {
    sim.renderer.render = () => {};
    let t = 0;
    try {
      while (t < secs) {
        sim.step(0.5, 1 / 30);
        t += 0.5;
        if (each && each(t)) break;
        if (t % 20 === 0) await wait(0);
      }
    } finally {
      sim.renderer.render = realRender;
    }
    return t;
  };
  const buttons = () => [...document.querySelectorAll('[data-actions] button')].filter((b) => b.offsetParent !== null);
  try {
    if (want('refuse')) {
      log('refused at Firewatch');
      await fly('a320', 'firewatch', 'flight');
      const M = await HOOK.copilotModule();
      const started = await HOOK.flyAsCopilot(sim, { from: 'test' });
      const st = M.state();
      const bs = buttons();
      const title = document.querySelector('.debrief-title') ? document.querySelector('.debrief-title').textContent : '';
      const body = document.querySelector('[data-body]') ? document.querySelector('[data-body]').textContent : '';
      r.ok('way-in: Firewatch, A320: the co-pilot trip is refused before it starts (nothing moves, the captain has nothing)', started === false && !st.active && st.refused && st.refused.why === 'hill', `started ${started}, active ${st.active}, refused ${JSON.stringify(st.refused)}`);
      r.ok('way-in: the card says why in a few plain words', sim.state === 'debrief' && /No safe way in/.test(title) && /hills/.test(body) && body.length < 160, `"${title}" / "${body}" (${body.length} chars)`);
      r.ok('way-in: it offers other airfields as buttons (a tap does it), and Not now', bs.length >= 2 && bs.length <= 4 && bs.some((b) => /Not now/.test(b.textContent)) && bs.every((b) => b.tagName === 'BUTTON' && b.getBoundingClientRect().height >= 36), bs.map((b) => `${b.textContent} ${Math.round(b.getBoundingClientRect().height)}px`).join(' | '));
      // Not now: back in the flight you were in.
      const not = bs.find((b) => /Not now/.test(b.textContent));
      if (not) not.click();
      r.ok('way-in: Not now is the flight you were in', sim.state === 'flying' && T.MAP.id === 'firewatch' && !M.state().active, `${sim.state} on ${T.MAP.id}`);
      // Again, and the first airfield offered.
      await HOOK.flyAsCopilot(sim, { from: 'test' });
      const first = buttons().find((b) => !/Not now/.test(b.textContent));
      const name = first ? first.textContent : '';
      const alt = (M.state().refused || { alts: [] }).alts[0];
      if (first) first.click();
      for (let i = 0; i < 2400 && !(T.MAP.id === alt && M.state().active); i++) await wait(25);
      r.ok('way-in: a tap on an airfield goes there, same aeroplane, and the captain has it', T.MAP.id === alt && M.state().active && sim.aircraftType.id === 'a320', `${name}: map ${T.MAP.id}, active ${M.state().active}, ${sim.aircraftType && sim.aircraftType.id}`);
      M.end(sim, 'test');
    }
    if (want('cape')) {
      log('not refused at Cape');
      await fly('a320', 'cape', 'flight');
      const M = await HOOK.copilotModule();
      const started = await HOOK.flyAsCopilot(sim, { from: 'test' });
      const S = M.__copilot.S;
      r.ok('way-in: Cape, A320: there is a way in (a steeper final), so the trip starts', started === true && M.state().active && S.cap && S.cap.way && S.cap.way.ok && S.cap.trip.F.tan > 0.06, `started ${started}; way ${S.cap && JSON.stringify({ ok: S.cap.way.ok, dir: S.cap.way.dir, deg: +(Math.atan(S.cap.way.tan) * 57.3).toFixed(1) })}`);
      M.end(sim, 'test');
    }
    if (want('air')) {
      log('found out in the air (co-pilot)');
      await fly('a320', 'kestrel', 'flight');
      const M = await HOOK.copilotModule();
      await HOOK.flyAsCopilot(sim, { from: 'test' });
      const S = M.__copilot.S;
      // Up and away with the crew's own hands, then the wind comes round so that neither end can be landed on.
      await run(900, () => S.cap && S.cap.departed && !sim.aircraft.onGround && sim.aircraft.agl > 300);
      const notes = [];
      const orig = sim.hud.notify.bind(sim.hud);
      sim.hud.notify = (t, k, s) => { notes.push(t); return orig(t, k, s); };
      S.cap.way = { ok: false, why: 'hill' };
      S.cap.flags.held = true;
      S.cap.noWayIn();
      const wasPhase = S.cap.phase;
      await run(3);
      sim.hud.notify = orig;
      r.ok('way-in: in the air with no way in: the captain says so and it is your aeroplane (she does not circle)', wasPhase === 'divert' && S.you === true && sim.override !== S.ctrl && notes.some((n) => /No safe way in/.test(n) && /You have control/.test(n)), `phase ${wasPhase}, you ${S.you}, notes ${JSON.stringify(notes.slice(-2))}`);
      M.end(sim, 'test');
    }
    if (want('pax')) {
      log('found out in the air (passenger)');
      await fly('a320', 'kestrel', 'flight');
      const PH = await import('../../src/features/passenger/hook.js');
      const M = await PH.passengerModule();
      const PX = M.__passenger;
      const from = await PX.here(sim, sim.aircraft.pos.x, sim.aircraft.pos.z);
      const to = (await PX.places()).find((q) => q.id === 'fjord');
      const okStart = await PH.flyAsPassenger(sim, { from: 'test', pass: PX.passFor(sim, sim.aircraftType, from, to, { seed: 4242 }) });
      const S = PX.S;
      sim.step(1, 1 / 30);
      M.state().card.querySelector('[data-pax-act="skip"]').click();
      // Across to the fjord, and on its approach the crew finds there is no way in.
      let t = 0;
      let told = false;
      let toName = '';
      sim.renderer.render = () => {};
      try {
        while (t < 3000) {
          if (S.hopping) { await wait(100); continue; }
          sim.step(0.5, 1 / 30);
          t += 0.5;
          const cap = S.cap;
          if (cap && cap.phase === 'cruise' && !S.hopped && cap.pt > 4 && !told) sim.tap('Digit4');
          if (cap && S.hopped && T.MAP.id === 'fjord' && !told) {
            told = true;
            cap.way = { ok: false, why: 'hill' };
            cap.flags.held = true;
            cap.noWayIn();
          }
          if (told && M.state().diverted) toName = M.state().diverted.to;
          if (told && T.MAP.id !== 'fjord' && S.hopped && S.cap) break;
          if (!M.state().active && !S.hopping) break;
          if (t % 10 === 0) await wait(0);
        }
      } finally {
        sim.renderer.render = realRender;
      }
      const d = M.state().diverted;
      r.ok('way-in: passenger: no way in on the approach: the cabin is told why and where to', okStart && told && !!d && d.why === 'hill' && !!d.to && d.to !== d.from, JSON.stringify(d));
      r.ok('way-in: passenger: the flight crosses to that field and the crew flies its approach (still a passenger)', M.state().active && T.MAP.id !== 'fjord' && T.MAP.id !== 'kestrel' && !!S.cap && !S.cap.divert, `map ${T.MAP.id} (${toName}), active ${M.state().active}, crew ${S.cap && S.cap.phase}`);
      M.end(sim, 'left');
    }
  } finally {
    sim.renderer.render = realRender;
    sim.autoPauseOnHide = origAuto;
  }
}
