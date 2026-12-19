/**
 * Browser checks for the COLD AND DARK start (features/aircraft-power.js,
 * features/realism/cold-dark.js and its card), in a real page:
 *
 *   1. NORMAL UNCHANGED. An A320 at a gate on Normal: engines off as ever,
 *      but powered (battery, APU), no checklist card, the HUD lit.
 *   2. REALISTIC AT A GATE: cold and dark — engines and electrics off, the
 *      parking brake set, the lamps off, the cockpit screens and the HUD's
 *      instruments dark, the card up; full power moves nothing and the card
 *      says why, steadily.
 *   3. TOUCH WALKS THE A320 to running: only the card's own big buttons
 *      (each at least 44 px tall), waiting out the APU and each engine's real
 *      spool; then the screens are up, the brake off and it taxis.
 *   4. TOUCH WALKS A SKYLARK (the GA apron) the same way; the I key does an
 *      item too.
 *   5. QUICK START on the card: an A320 running in about five seconds.
 *   6. A RUNWAY START and an AIRBORNE START on Realistic: unchanged.
 *   7. THE SETTING: Settings → Flying has "Realistic: start parked cold and
 *      dark"; off, a gate on Realistic starts as on Normal.
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */
export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`cold-dark: ${m}`); };
  const N = 'cold-dark';
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render;
  const was = { difficulty: sim.settings.difficulty, heliAssist: sim.settings.heliAssist };
  let savedCold = null;
  try { savedCold = localStorage.getItem('islandsim.coldDark'); } catch (e) { void e; }
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const q = (s) => document.querySelector(s);
  // (Not the computed opacity: the card's fade runs on the wall clock, and these checks step the game faster than it.)
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && !n.classList.contains('is-out');
  const AP = await import('../../src/features/aircraft-power.js');
  for (let i = 0; i < 400 && !sim.coldDark; i++) await wait(25);
  r.ok(`${N}: the feature is installed (sim.coldDark)`, !!sim.coldDark);
  if (!sim.coldDark) return;
  await AP.cardModule();

  /** Step `secs` of game time at 30 Hz, drawing nothing but the last frame. */
  const run = async (secs) => {
    sim.renderer.render = () => {};
    try {
      let t = 0;
      while (t < secs) {
        const s = Math.min(0.5, secs - t);
        sim.step(s, 1 / 30);
        t += s;
        if (Math.round(t * 2) % 20 === 0) await wait(0);
      }
    } finally {
      sim.renderer.render = realRender;
    }
  };
  const fly = async (aircraft, extra = {}) => {
    await sim.startMode('free', { aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false, ...extra });
    await run(0.4);
  };
  const tapEl = (el) => {
    if (!el) return false;
    for (const t of ['pointerdown', 'pointerup']) el.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: 'touch' }));
    el.click();
    return true;
  };
  /** Tap the card's big button for each item, waiting out the busy ones. Returns [order, secs, the smallest button height]. */
  const walkByTouch = async (limit = 260) => {
    const order = [];
    let t = 0;
    let minH = 1e9;
    let last = '';
    for (; t < limit; t += 0.5) {
      const st = sim.coldDark.state();
      if (!st || st.done) break;
      const row = st.rows[st.cur];
      if (row.id !== last) {
        order.push(row.id);
        last = row.id;
      }
      if (row.state === 'now') {
        await run(0.15);
        const b = q('.cd-card .cd-do');
        if (b) minH = Math.min(minH, b.getBoundingClientRect().height);
        tapEl(b);
      }
      await run(0.5);
    }
    return { order, t, minH, done: !!(sim.coldDark.state() && sim.coldDark.state().done) || sim.coldDark.state() === null };
  };

  try {
    try { localStorage.removeItem('islandsim.coldDark'); } catch (e) { void e; }

    /* ---- 1. Normal unchanged ---- */
    log('normal');
    sim.applySetting('difficulty', 'normal');
    await fly('a320', { startAt: 'gate' });
    let ac = sim.aircraft;
    let p = AP.powerOf(sim);
    const atGate = sim.spawns && sim.spawns.state().decided;
    r.ok(`${N}: the A320 starts at a gate`, !!atGate && atGate.placed && atGate.kind === 'stand', JSON.stringify(atGate));
    await run(1);
    r.ok(`${N}: Normal at a gate: engines off as ever, but powered (battery, APU running), no checklist card`, !ac.engineOn && p.battery && p.apu === 'on' && !p.cold && !shown(q('.cd-card')) && sim.coldDark.state() === null);
    r.ok(`${N}: Normal: the HUD's instruments are lit (no cold-and-dark class), the screens on`, !sim.hud.wrap.classList.contains('is-cold-dark') && !ac.screensOff);

    /* ---- 2. Realistic at a gate: cold and dark ---- */
    log('realistic gate');
    sim.applySetting('difficulty', 'realistic');
    await fly('a320', { startAt: 'gate' });
    ac = sim.aircraft;
    p = AP.powerOf(sim);
    await run(1);
    const card = q('.cd-card');
    r.ok(`${N}: Realistic at a gate: cold and dark (engines off, no battery, no APU, parking brake set, lamps off)`,
      !!p.cold && !ac.engineOn && !p.battery && p.apu === 'off' && ac.parkingBrake && ac.parkSet && ac.lights.beacon === 'off' && ac.lights.nav === 'off',
      `cold ${p.cold}, engine ${ac.engineOn}, batt ${p.battery}, apu ${p.apu}, park ${ac.parkingBrake}/${ac.parkSet}`);
    const CC = await import('../../src/aircraft/cockpit/common.js');
    const env = CC.cockpitEnv(sim.weather, sim, {});
    r.ok(`${N}: the cockpit's screens are dark (cockpitEnv blackout, power 0)`, env.blackout === true && env.power === 0 && ac.screensOff);
    await wait(1500); // the HUD's fade runs on the wall clock (1.2 s)
    r.ok(`${N}: the HUD's instruments are faded right down`, sim.hud.wrap.classList.contains('is-cold-dark') && Number(getComputedStyle(q('#ui .hud-left') || sim.hud.wrap).opacity) < 0.5,
      `${getComputedStyle(q('#ui .hud-left') || sim.hud.wrap).opacity}`);
    r.ok(`${N}: the checklist card is up: COLD AND DARK, the A320's list, BATTERY ON the big button`, shown(card) && /COLD AND DARK/.test(card.textContent) && /Airbus A320/.test(card.textContent) && /BATTERY ON/.test((q('.cd-card .cd-do') || {}).textContent || ''),
      card ? card.textContent.slice(0, 120) : 'no card');
    const x0 = ac.pos.clone();
    sim.input.throttleTarget = 1;
    await run(3);
    const why = q('.cd-card .cd-why');
    r.ok(`${N}: full power with no engine running: nothing moves — and the card says why (steady text)`, ac.pos.distanceTo(x0) < 0.1 && ac.rpm < 0.01 && shown(why) && /No power yet/.test(why.textContent), `${ac.pos.distanceTo(x0).toFixed(2)} m · "${why ? why.textContent : ''}"`);
    sim.input.throttleTarget = 0;
    await run(0.6);
    r.ok(`${N}: the lever back: the line goes`, !shown(q('.cd-card .cd-why')));

    /* ---- 3. touch walks the A320 ---- */
    log('touch A320');
    const w = await walkByTouch();
    r.ok(`${N}: the card's buttons alone walk the A320 to running, in order`, w.done && ac.engineOn && p.eng.every((e) => e.st === 'run') && w.order.join(' > ') === 'battery > apu > bleed > beacon > eng1 > eng0 > gens > brake',
      `${w.order.join(' > ')} · ${Math.round(w.t)} s`);
    r.ok(`${N}: each item's button is a finger's size (44 px or more)`, w.minH >= 44, `${Math.round(w.minH)} px`);
    r.ok(`${N}: with the real spool (well over a minute for APU and two engines)`, w.t >= 70, `${Math.round(w.t)} s`);
    await run(1.5);
    const env2 = CC.cockpitEnv(sim.weather, sim, {});
    r.ok(`${N}: then the screens are up (faded up to full), the HUD lit, the brake off`, env2.blackout === false && env2.power === 1 && !sim.hud.wrap.classList.contains('is-cold-dark') && !ac.parkingBrake);
    await run(4);
    r.ok(`${N}: and the card goes after "Ready to taxi"`, !shown(q('.cd-card')) && sim.coldDark.state() === null);
    const x1 = ac.pos.clone();
    sim.input.throttleTarget = 0.5;
    await run(8);
    sim.input.throttleTarget = 0;
    r.ok(`${N}: and it taxis`, ac.pos.distanceTo(x1) > 2, `${ac.pos.distanceTo(x1).toFixed(1)} m`);

    /* ---- 4. touch walks a Skylark; the I key does an item ---- */
    log('touch Skylark');
    await fly('skylark', { startAt: 'ga' });
    ac = sim.aircraft;
    p = AP.powerOf(sim);
    const ga = sim.spawns.state().decided;
    r.ok(`${N}: the Skylark on the GA apron on Realistic: cold and dark`, !!p.cold && !ac.engineOn && !p.battery && ac.parkSet, JSON.stringify(ga));
    sim.tap('KeyI');
    await run(0.3);
    r.ok(`${N}: the I key does the item in hand (MASTER ON)`, p.battery === true && sim.coldDark.state().rows[0].state === 'done');
    const ws = await walkByTouch(60);
    r.ok(`${N}: the card's buttons walk the Skylark to running (master, beacon, fuel, starter, running, avionics)`, ws.done && ac.engineOn && p.avionics === true, `${['master', ...ws.order].join(' > ')} · ${ws.t} s`);

    /* ---- 5. QUICK START ---- */
    log('quick start');
    await fly('a320', { startAt: 'gate' });
    ac = sim.aircraft;
    p = AP.powerOf(sim);
    await run(0.5);
    const qb = q('.cd-card .cd-quick');
    r.ok(`${N}: QUICK START is on the card (a finger's size; data-act coldQuickStart for touch-coverage)`, shown(qb) && qb.dataset.act === 'coldQuickStart' && qb.getBoundingClientRect().height >= 44);
    tapEl(qb);
    let tq = 0;
    for (; tq < 15 && !(sim.coldDark.state() === null || sim.coldDark.state().done); tq += 0.25) await run(0.25);
    r.ok(`${N}: QUICK START: the A320 runs in about five seconds, everything made, brake off`, tq <= 7 && ac.engineOn && p.eng.every((e) => e.st === 'run') && p.gens && !ac.parkingBrake, `${tq} s`);

    /* ---- 6. runway and airborne: unchanged ---- */
    log('runway / airborne');
    await fly('a320', { startAt: 'runway' });
    ac = sim.aircraft;
    await run(1);
    r.ok(`${N}: Realistic, a runway start: unchanged (engines running, no card, HUD lit)`, ac.engineOn && !AP.powerOf(sim).cold && !shown(q('.cd-card')) && !sim.hud.wrap.classList.contains('is-cold-dark'));
    await fly('skylark', { airborne: true });
    ac = sim.aircraft;
    await run(1);
    r.ok(`${N}: Realistic, an airborne start: unchanged`, ac.engineOn && !ac.onGround && !AP.powerOf(sim).cold && !shown(q('.cd-card')));

    /* ---- 7. the setting ---- */
    log('setting');
    const box = q('input[data-colddark]');
    r.ok(`${N}: Settings → Flying has "Realistic: start parked cold and dark", on`, !!box && box.checked && /cold and dark/.test(box.parentNode.textContent));
    if (box) {
      box.checked = false;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
    await fly('a320', { startAt: 'gate' });
    p = AP.powerOf(sim);
    await run(0.5);
    r.ok(`${N}: the setting off: a gate on Realistic starts as on Normal (powered, no card)`, !p.cold && p.battery && p.apu === 'on' && !shown(q('.cd-card')));
    if (box) {
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
    }
  } finally {
    sim.input.throttleTarget = 0;
    sim.applySetting('difficulty', was.difficulty);
    if (was.heliAssist !== undefined) sim.applySetting('heliAssist', was.heliAssist);
    try {
      if (savedCold == null) localStorage.removeItem('islandsim.coldDark');
      else localStorage.setItem('islandsim.coldDark', savedCold);
    } catch (e) { void e; }
    sim.autoPauseOnHide = origAuto;
    sim.renderer.render = realRender;
  }
}
