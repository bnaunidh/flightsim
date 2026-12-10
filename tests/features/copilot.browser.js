/**
 * Browser checks for FLY AS CO-PILOT (features/copilot, 2026-11-28), in a real
 * page, the clock driven by sim.step():
 *
 *   1. THE DOOR. The jet bridge's door menu: Fly as co-pilot is a live button
 *      in an airliner and greyed "single pilot" in a one-pilot type;
 *      Passenger stays greyed (the next lane). The SYSTEMS panel has FLY AS
 *      CO-PILOT. Before the seat is chosen nothing of the co-pilot is loaded.
 *   2. A WHOLE TRIP, Kestrel and Gateway: boarded at a gate as co-pilot, the
 *      captain starts up, is pushed back, taxis, takes off, flies the route,
 *      lands and taxis to a stand. The test is a good first officer — it
 *      does every job the card asks (G, flaps, the checklists' ✓, the RADIO
 *      card's ILS APPROACH, the parking brake) — and then: Flight complete,
 *      a co-pilot score of 100 and credits paid.
 *   3. THE SEAT. The eye is on the right of the centreline, the hands are on
 *      the right-hand controls, the captain has a head.
 *   4. I HAVE CONTROL mid-flight (the key), flown a little, handed back
 *      (the card's button): the captain picks the route up and lands.
 *   5. A DANGEROUS DIVE while the player flies: the captain takes control
 *      back, recovers and carries on.
 *   6. MISSED JOBS: nobody does them, the captain does them himself, the
 *      score says so.
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 * window.__copCfg = { only: 'trip-kestrel' | 'trip-gateway' | 'trip-world' | 'door' | 'control' | 'dive' | 'missed' } runs one part
 * (or a list); the World Map trip (Haven to the nearest field that takes the type) runs only when named.
 */

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`copilot: ${m}`); };
  const cfg = (typeof window !== 'undefined' && window.__copCfg) || {};
  // The World Map trip is asked for by name (only: 'trip-world'): it builds a second, much bigger world in the same page.
  const want = (k) => (!cfg.only && k !== 'trip-world') || cfg.only === k || (Array.isArray(cfg.only) && cfg.only.includes(k));
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e));
  window.addEventListener('error', onErr);
  const origCE = console.error;
  console.error = (...a) => {
    errors.push(a.map(String).join(' ').slice(0, 200));
    origCE.apply(console, a);
  };
  const HOOK = await import('../../src/features/copilot/hook.js');
  const fly = async (aircraft, map, extra = {}) => {
    const T = await import('../../src/world/terrain.js');
    if (map === 'world') {
      // The World Map, built round Haven: the trip is to another field.
      const WP = await import('../../src/features/world-preview.js');
      if (!WP.active()) {
        const built = WP.whenBuilt();
        WP.choosePreview(sim, 'haven');
        await Promise.race([built, wait(150000)]);
      }
    } else if (map && T.MAP.id !== map) {
      const before = sim.scenery;
      if (sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
      sim.setMap(map);
      for (let i = 0; i < 1600 && (sim.scenery === before || T.MAP.id !== map); i++) await wait(25);
    }
    await sim.startMode('free', { aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, startAt: 'gate', ...extra });
    sim.step(1, 1 / 30);
  };
  /** Step `secs` of game time at 30 Hz, rendering nothing; `each(t)` every half second; stop when it returns true. */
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
  let PLUS = null;
  const asked = new Set();
  /** The good first officer: every job the card shows, done. */
  const helper = (M) => () => {
    const st = M.state();
    const ac = sim.aircraft;
    for (const t of st.tasks) {
      if (t.state !== 'open') continue;
      if (t.id === 'checklist' || t.id === 'approachChecklist') {
        const b = document.querySelector('.cop-card [data-cop-check]');
        if (b && !b.hidden) b.click();
      } else if (t.id === 'gearUp' && ac.gearDown) sim.tap('KeyG');
      else if (t.id === 'gearDown' && !ac.gearDown) sim.tap('KeyG');
      else if ((t.id === 'flapsTakeoff' || t.id === 'flaps1') && ac.flapStep() < 1) sim.tap('KeyF');
      else if (t.id === 'flapsUp' && ac.flapStep() > 0) sim.tap('KeyV');
      else if (t.id === 'parkBrake' && !ac.parkingBrake) sim.tap('Digit2');
      else if (t.id.startsWith('readback') && PLUS && PLUS.pendingCount() > 0) PLUS.readback(sim);
      else if (t.id === 'radio' && PLUS && !asked.has(M.state().captain + st.trip.cruiseFt)) {
        asked.add(M.state().captain + st.trip.cruiseFt);
        PLUS.request(sim, 'ils');
      }
    }
  };

  /** One whole trip on `map`. Returns what happened. */
  const trip = async (map, aircraft = 'a320', opts = {}) => {
    log(`trip on ${map} in the ${aircraft}`);
    await fly(aircraft, map);
    const ac = sim.aircraft;
    const okStart = await HOOK.flyAsCopilot(sim, { from: 'test' });
    const M = await HOOK.copilotModule();
    try {
      const PS = await import('../../src/features/pilot-systems.js');
      PLUS = await PS.atcPlusReady(sim);
    } catch (e) {
      PLUS = null;
    }
    const seen = new Set();
    const times = {};
    const doJobs = helper(M);
    let crashed = false;
    let maxAlt = 0;
    const secs = await run(opts.secs || 1500, (t) => {
      const st = M.state();
      if (!seen.has(st.phase)) {
        seen.add(st.phase);
        times[st.phase] = t;
      }
      maxAlt = Math.max(maxAlt, ac.readouts().altFt);
      if (opts.each && opts.each(t, st, M)) return true;
      if (!opts.lazy) doJobs();
      if (ac.crashed) {
        crashed = true;
        return true;
      }
      return sim.state === 'debrief' || !st.active;
    });
    const st = M.state();
    return { okStart, M, st, seen, times, secs, crashed, maxAlt, ac };
  };

  try {
    if (want('door')) {
      log('the door menu');
      const Board = await import('../../src/features/jetway/board.js');
      const fetched = () => performance.getEntriesByType('resource').some((e) => /features\/copilot\/(index|captain|ui|lines)\.js/.test(e.name));
      const lazy = !fetched();
      const A = { inB: true, i: 0, who: 'player', shape: { cab: { along: () => 2.5, across: () => 0, hw: 2 } } };
      const menuFor = async (id) => {
        await fly(id, null, { startAt: undefined });
        Board.hideMenu();
        Board.atDoor(sim, A, { x: sim.aircraft.pos.x, z: sim.aircraft.pos.z });
        const el = Board.menuState().el;
        return el ? [...el.querySelectorAll('button')] : [];
      };
      const sky = await menuFor('skylark');
      r.ok('copilot: door: in a one-pilot type Fly as co-pilot is greyed, "single pilot"', sky.length === 3 && sky[1].disabled && /single pilot/i.test(sky[1].textContent), sky.map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`).join(' / '));
      const bus = await menuFor('a320');
      const rects = bus.map((b) => b.getBoundingClientRect());
      r.ok('copilot: door: in an airliner Fly as co-pilot is live (and Fly as passenger beside it, the passenger lane\'s)', bus.length === 3 && !bus[1].disabled && /co-pilot/i.test(bus[1].textContent) && /Fly as passenger/.test(bus[2].textContent), bus.map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`).join(' / '));
      r.ok('copilot: door: its buttons are a thumb\'s size', rects.every((q) => q.height >= 44 && q.width >= 44), rects.map((q) => `${q.width | 0}x${q.height | 0}`).join(' '));
      r.ok('copilot: nothing of the co-pilot is fetched before the seat is chosen', lazy);
      bus[1].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
      let M = null;
      for (let i = 0; i < 200; i++) {
        M = await HOOK.copilotModule();
        if (M && M.state().active) break;
        await wait(30);
      }
      sim.step(2, 1 / 30);
      const st = M ? M.state() : {};
      r.ok('copilot: door: a tap on Fly as co-pilot puts you in the right seat, the captain in the left', !!st.active && !st.you && sim.rig.mode === 'cockpit' && !!sim.override && sim.override.brakes === 1, `active ${st.active}, view ${sim.rig.mode}, phase ${st.phase}`);
      const card = st.card;
      const cb = card && card.querySelector('[data-cop-control]');
      r.ok('copilot: the card is up in the HUD\'s right-hand stack, in the radio card\'s classes, with I HAVE CONTROL', !!card && card.classList.contains('ps-card') && card.parentNode === (sim.hud.stack && sim.hud.stack.el) && !!cb && /I HAVE CONTROL/.test(cb.textContent), card ? card.className : 'no card');
      // The cockpit's pilot (cockpit-plus) is fetched the first time anyone sits in a cockpit: let it arrive.
      for (let i = 0; i < 40 && !M.state().fo; i++) {
        sim.step(0.25, 1 / 30);
        await wait(50);
      }
      sim.step(6, 1 / 30);
      const st2 = M.state();
      const eyeR = sim.rig.eye.x;
      r.ok('copilot: the seat: the eye is across on the first officer\'s side, with hands on the right-hand controls and a captain beside', st2.eyeDx > 0.4 && st2.fo && st2.head, `eye moved ${st2.eyeDx.toFixed(2)} m to x ${eyeR.toFixed(2)}; hands ${st2.fo}; captain's head ${st2.head}`);
      const who = sim.hud.subtitleWho ? sim.hud.subtitleWho.textContent : '';
      r.ok('copilot: the captain talks (subtitles under his name, the instructor\'s style)', st2.said.length >= 1 && /^Captain /.test(who), `"${who}": ${st2.said.slice(0, 3).join(' / ')}`);
      const panel = await (await import('../../src/features/aircraft-power.js')).panelModule();
      M.end(sim, 'seat');
      r.ok('copilot: out of the seat: the eye back on the left, nothing held over the controls, the card gone', !M.state().active && !sim.override && Math.abs(sim.rig.eye.x - (eyeR - st2.eyeDx)) < 1e-6 && !(card && card.parentNode), `eye ${sim.rig.eye.x.toFixed(2)}, override ${!!sim.override}`);
      await (await import('../../src/features/aircraft-power.js')).openPanel(sim);
      sim.step(0.2, 1 / 30);
      const sb = panel.panelEls().root && panel.panelEls().root.querySelector('[data-act="sysCopilot"]');
      r.ok('copilot: the SYSTEMS panel has FLY AS CO-PILOT, live on the ground in an airliner', !!sb && sb.getAttribute('aria-disabled') === 'false', sb ? sb.textContent : 'none');
      if (sb) sb.click();
      for (let i = 0; i < 100 && !M.state().active; i++) await wait(30);
      r.ok('copilot: and it puts you in the right seat', M.state().active);
      M.end(sim, 'seat');
    }
    if (want('trip-kestrel') || want('trip-gateway') || want('trip-world')) {
      for (const map of ['kestrel', 'gateway', 'world']) {
        if (!want(`trip-${map}`)) continue;
        if (sim.state !== 'menu') sim.quitToMenu('main');
        // The big fields have the airport traffic to give way to on the way out and on the way in — the World Map
        // too since 2026-12-08 (measured: Gateway 1,441 s, Haven to Longbank 1,381-1,483 s) — so they get the
        // passenger check's 30 minutes rather than Kestrel's 25.
        const T = await trip(map, 'a320', map === 'kestrel' ? {} : { secs: 1800 });
        const st = T.st;
        const d = st.debrief;
        const phases = ['checklist', 'start', 'push', 'taxi-out', 'hold-short', 'lineup', 'takeoff', 'climb', 'cruise', 'approach', 'final', 'rollout', 'taxi-in', 'park', 'done'];
        const missing = phases.filter((p) => !T.seen.has(p));
        r.ok(`copilot: ${map}: the captain flies the whole trip, start → push → taxi → take-off → cruise → land → stand`, T.okStart && !T.crashed && missing.length === 0,
          `${Math.round(T.secs)} s; ${T.crashed ? `CRASHED (${T.ac.crashReason}) at ${Math.round(T.ac.pos.x)},${Math.round(T.ac.pos.z)}; ` : ''}${st.ended ? `ended: ${st.ended}; ` : ''}missing ${missing.join(',') || 'none'}; held for traffic ${st.trafficHolds}×; ${Object.entries(T.times).map(([k, v]) => `${k}@${v}`).join(' ')}; max ${Math.round(T.maxAlt)} ft; log ${st.log.slice(-8).join(' | ')}`);
        r.ok(`copilot: ${map}: Flight complete — the debrief, a 100 co-pilot score with every job done, and credits`, !!d && sim.state === 'debrief' && d.copilot === 100 && d.paid && d.paid.credits > 0 && /Flight complete/.test(document.querySelector('[data-title]') ? document.querySelector('[data-title]').textContent : ''),
          d ? `total ${d.total}, landing ${d.land}, co-pilot ${d.copilot} (${d.jobs.done}/${d.jobs.asked}), +${d.paid.credits} credits` : `no debrief (state ${sim.state}, phase ${st.phase})`);
        const jobs = (st.tasks || []).map((t) => `${t.id}:${t.state}`);
        r.ok(`copilot: ${map}: the captain asked for the jobs (checklists, flaps, gear, radio, parking brake) and each was done`, ['checklist', 'gearUp', 'flapsUp', 'radio', 'approachChecklist', 'flaps1', 'gearDown', 'parkBrake'].every((id) => jobs.includes(`${id}:done`)), jobs.join(' '));
        r.ok(`copilot: ${map}: she ends parked (${map === 'world' ? 'on the destination\'s apron' : 'on a stand'}), engines off, parking brake set${map === 'world' ? ` — ${st.trip && st.trip.from} to ${st.trip && st.trip.to}` : ''}`, !T.ac.engineOn && T.ac.parkingBrake && T.ac.groundSpeed < 0.5, `engine ${T.ac.engineOn}, brake ${T.ac.parkingBrake}, gs ${T.ac.groundSpeed.toFixed(2)}`);
        if (sim.state === 'debrief') sim.quitToMenu('main');
      }
      const TT = await import('../../src/world/terrain.js');
      if (TT.MAP.id !== 'kestrel' && (want('control') || want('dive') || want('missed'))) await fly('skylark', 'kestrel', { startAt: undefined });
    }
    if (want('control')) {
      // I HAVE CONTROL in the cruise (the key), a minute of the player's flying, then YOU HAVE CONTROL (the card's button).
      let took = -1;
      let gave = -1;
      let youFlew = 0;
      const T = await trip('kestrel', 'a320', {
        each: (t, st) => {
          if (took < 0 && st.phase === 'cruise') {
            took = t;
            sim.tap('Digit3');
          } else if (took >= 0 && gave < 0 && sim.copilot && sim.copilot.you) {
            youFlew = t - took;
            if (youFlew >= 40) {
              gave = t;
              document.querySelector('.cop-card [data-cop-control]').click();
            }
          }
          return false;
        },
      });
      const st = T.st;
      r.ok('copilot: I HAVE CONTROL (3) in the cruise: you fly, the captain watches; the card\'s button gives it back', took > 0 && youFlew >= 40 && gave > 0 && st.handovers === 1 && st.takeovers === 0, `took at ${took}s, flew ${youFlew}s, gave back at ${gave}s; ${st.handovers} handovers, ${st.takeovers} takeovers`);
      r.ok('copilot: handed back, the captain picks the plan up from there and lands at the stand', T.seen.has('final') && T.seen.has('taxi-in') && !!st.debrief && !T.crashed, `${Object.entries(T.times).map(([k, v]) => `${k}@${v}`).join(' ')}; ${st.debrief ? `debrief ${st.debrief.total}` : `no debrief, ${st.phase}`}`);
      if (sim.state === 'debrief') sim.quitToMenu('main');
    }
    if (want('dive')) {
      // The player takes it and dives at the sea: the captain takes control back and recovers.
      let took = -1;
      let back = -1;
      let low = Infinity;
      const DIVE = { pitch: -0.9, roll: 0.35, yaw: 0, throttle: 1, brakes: 0 };
      const T = await trip('kestrel', 'a320', {
        each: (t, st) => {
          const ac = sim.aircraft;
          if (took < 0 && st.phase === 'cruise') {
            took = t;
            sim.tap('Digit3');
            sim.override = DIVE;
          }
          if (took >= 0) low = Math.min(low, ac.readouts().aglFt);
          if (took >= 0 && back < 0 && sim.copilot && !sim.copilot.you && t > took) {
            back = t;
            if (sim.override === DIVE) sim.override = null;
          }
          return back > 0 && t > back + 40 && st.phase !== 'recover';
        },
      });
      const st = T.st;
      r.ok('copilot: a dangerous dive while you fly: the captain says "my controls" and takes it back', took > 0 && back > took && st.takeovers === 1 && st.said.concat(st.log).join(' ').length > 0, `dived at ${took}s, taken back at ${back}s (${back - took}s later); ${st.takeovers} takeover(s)`);
      r.ok('copilot: and recovers — wings level, climbing away, never near the ground — then carries on with the plan', !T.crashed && low > 600 && ['climb', 'cruise', 'reposition', 'approach'].includes(st.phase), `lowest ${Math.round(low)} ft AGL; now ${st.phase}; ${st.log.slice(-4).join(' | ')}`);
      r.ok('copilot: the takeover costs the co-pilot score', st.score.pct <= 85, `score ${st.score.pct}`);
      if (st.active) T.M.end(sim, 'seat');
    }
    if (want('missed')) {
      // Nobody does the jobs: the captain does them himself, and the score says so.
      const T = await trip('kestrel', 'a320', { lazy: true, each: (t, st) => st.phase === 'cruise' && st.tasks.some((k) => k.id === 'flapsUp' && k.state !== 'open') });
      const st = T.st;
      const by = Object.fromEntries(st.tasks.map((k) => [k.id, k.state]));
      r.ok('copilot: jobs not done in time: the checklist, gear up and flaps up are missed, and the captain did the gear and the flaps himself', by.checklist === 'missed' && by.gearUp === 'missed' && by.flapsUp === 'missed' && !T.ac.gearDown && T.ac.flapStep() === 0, `${JSON.stringify(by)}; gear ${T.ac.gearDown ? 'down' : 'up'}, flaps ${T.ac.flapStep()}; ${T.crashed ? `CRASHED (${T.ac.crashReason}) ` : ''}${st.ended ? `ended ${st.ended} ` : ''}phase ${st.phase} at ${Math.round(T.secs)} s`);
      r.ok('copilot: the card\'s co-pilot score shows it', st.score.pct === 0 && /score 0/.test((st.card && st.card.textContent) || ''), `score ${st.score.pct}; "${st.card && st.card.querySelector('.cop-score').textContent}"`);
      if (st.active) T.M.end(sim, 'seat');
    }
    r.ok('copilot: no console errors through all of it', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    sim.autoPauseOnHide = origAuto;
    sim.renderer.render = realRender;
    window.removeEventListener('error', onErr);
    console.error = origCE;
    try {
      const M = await HOOK.copilotModule();
      if (M && M.state().active) M.end(sim, 'menu');
    } catch (e) {
      /* nothing on */
    }
  }
}
