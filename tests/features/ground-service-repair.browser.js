/**
 * Browser checks for Ground Service repairs (features/ground-service.js,
 * ground-service/repair-jobs.js and crew.js, damage-model.js repairPart):
 *
 *   1. NORMAL, BY TOUCH, ON THE GA APRON. A Skylark with jammed flaps, the left
 *      leg folded and the right one torn off: the SYSTEMS sheet → GROUND
 *      SERVICE → pick REPAIR DAMAGE → REQUEST, all by tap. The van and two
 *      engineers come out (a steady amber beacon, never flashing); after the one
 *      "Repair damage" item the flaps move, the gear is down and locked, the
 *      damage HUD is clear; the crew walks back and the van drives off.
 *   2. REALISTIC, COLD AND DARK, AT A GATE. An A320 parked cold: jam its flaps,
 *      the repair lists the flap actuator with its own bar; Quick service; the
 *      engines and electrics stay as they were.
 *   3. REALISTIC REFUSES without the parking brake, and says why.
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */
export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`ground-service-repair: ${m}`); };
  const N = 'gs-repair';
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render;
  const was = { difficulty: sim.settings.difficulty };
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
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
    await run(0.6);
  };
  // A tap on a sheet button: the sheets act on its click (as tests/features/systems.browser.js taps them).
  const tap = (el) => {
    if (!el) return false;
    el.click();
    return true;
  };
  const PWR = await import('../../src/features/aircraft-power.js');
  const SVC = await import('../../src/features/airport-services.js');
  const GS = await import('../../src/features/ground-service.js');
  const TC = await import('../../src/ui/touch.js');
  for (let i = 0; i < 400 && !(sim.groundService && sim.damageModel); i++) await wait(25);
  r.ok(`${N}: Ground Service and the damage model are installed`, !!(sim.groundService && sim.damageModel && sim.damageModel.repairPart));
  if (!sim.groundService) return;
  await PWR.panelModule();

  const wrap = sim.hud.wrap;
  const built = !sim.touch;
  const tc = built ? new TC.TouchControls(wrap, { input: sim.input, onAction: (a) => sim.hudAction(a), onHold: (a, d) => sim.holdAction(a, d), state: () => sim.touchState() }) : sim.touch;
  if (built) {
    sim.touch = tc;
    wrap.classList.add('is-touch');
    document.documentElement.classList.add('is-touch-device');
  }
  try {
    /* ---- 1. Normal, by touch, on the GA apron ---- */
    log('normal');
    sim.settings.difficulty = 'normal';
    await fly('skylark', { startAt: 'ga' });
    const ac = sim.aircraft;
    ac.controls.throttle = 0;
    ac.parkingBrake = true;
    await run(0.5);
    ac.flapsTarget = 0;
    await run(2);
    sim.damageModel.breakLeg('left', { tear: false });
    await run(2);
    sim.damageModel.breakLeg('right', { tear: true });
    await run(3);
    ac.hurt.flapsJam = true;
    ac.groundSpeed = 0;
    ac.parkingBrake = true;
    await run(0.3);
    const p = sim.hud.damagePanel;
    r.ok(`${N}: hurt — the damage HUD is up, the legs gone`, shown(p) && !!ac.hurt.gearGone.left && !!ac.hurt.gearTorn.right);
    const spot = sim.groundService.spot();
    r.ok(`${N}: on the GA apron Ground Service can come`, (spot.where === 'apron' || spot.where === 'stand') && !spot.why, JSON.stringify(spot));
    tc.closeSheets();
    tc.toggleSheet('systems');
    await run(0.1);
    const gsBtn = tc.sheets.systems && tc.sheets.systems.querySelector('[data-act="sysService"]');
    tap(gsBtn);
    await wait(60);
    await run(0.2);
    const S = tc.sheets.service;
    r.ok(`${N}: GROUND SERVICE opens by touch`, shown(S) && tc.openSheet === 'service', `${tc.openSheet} btn ${!!gsBtn} sheet ${!!S}`);
    const pick = S && S.querySelector('[data-act="sysSvc-repair"]');
    if (pick && !GS.picked().includes('repair')) tap(pick);
    for (const id of ['fuel', 'smoke']) if (GS.picked().includes(id)) GS.togglePick(id);
    await run(0.2);
    const req = S && S.querySelector('[data-act="sysSvc-request"]');
    const rq = req && req.getBoundingClientRect();
    r.ok(`${N}: REPAIR picked; REQUEST is a 44 px touch target`, GS.picked().includes('repair') && !!rq && rq.height >= 44, rq ? `${rq.width}x${rq.height}` : 'none');
    tap(req);
    SVC.crewNow(sim);
    await wait(150);
    await run(1);
    r.ok(`${N}: the repair is under way`, sim.groundService.status().active);
    await run(4);
    const c1 = sim.groundService.crew();
    r.ok(`${N}: the service van is on its way, a steady amber beacon on it`, c1.van && c1.seen >= 1, JSON.stringify(c1));
    const beacon = sim.scene.getObjectByName('gs-beacon');
    r.ok(`${N}: the beacon is a plain lit lamp (no animation, no light source)`, !!beacon && !beacon.isLight && beacon.material && beacon.material.type === 'MeshBasicMaterial');
    const note = S && S.querySelector('.sys-note');
    r.ok(`${N}: the panel shows a steady progress bar`, !!note && !!note.querySelector('.gs-bar i') && !/transition|animation/.test(note.innerHTML), note ? note.textContent.slice(0, 80) : '');
    await run(GS.JOB_SECS.repair + 2);
    r.ok(`${N}: Normal — one item fixed it all (nothing hurt)`, !ac.hurt && Object.values(ac.damage).every((v) => v === 0), JSON.stringify(ac.hurt));
    r.ok(`${N}: the gear is down and locked`, ac.gearDown && ac.gearPos === 1 && !(ac.hurt && ac.hurt.gearGone));
    r.ok(`${N}: the damage HUD is clear`, !shown(p) || Number(p.dataset.worst || 0) === 0, `${p.hidden ? 'hidden' : 'shown'} worst ${p.dataset.worst}`);
    const c2 = sim.groundService.crew();
    r.ok(`${N}: the crew was at work by the aeroplane`, c2.seen >= 1);
    ac.parkingBrake = true;
    ac.flapsTarget = 1;
    const f0 = ac.flaps;
    await run(5);
    r.ok(`${N}: the flaps move again`, ac.flaps > f0 + 0.2, `${f0.toFixed(2)} → ${ac.flaps.toFixed(2)}`);
    await run(25);
    const c3 = sim.groundService.crew();
    r.ok(`${N}: the crew has left — the van drove off`, c3.state === 'none' && !c3.van && c3.men === 0, JSON.stringify(c3));
    tc.closeSheets();

    /* ---- 2. Realistic, cold and dark, at a gate ---- */
    log('realistic cold');
    sim.settings.difficulty = 'realistic';
    await fly('a320', { startAt: 'gate' });
    const b = sim.aircraft;
    await run(1);
    const coldBefore = { eng: !!b.engineOn, screens: !!b.screensOff };
    r.ok(`${N}: the A320 at the gate is cold and dark`, !b.engineOn && b.parkingBrake, JSON.stringify(coldBefore));
    b.hurt = b.hurt || { thrust: 1, yawArm: 0, flapsJam: false, rudderJam: null, gearGone: null, leak: 0, leakSide: 0, engines: null };
    b.hurt.flapsJam = true;
    b.damage.leftWing = 0.2;
    await run(0.2);
    const plan = sim.groundService.plan();
    const fl = plan.find((it) => it.id === 'flaps');
    r.ok(`${N}: Realistic lists the flap actuator, 40 s, and the skin, 15 s`, !!fl && fl.secs === 40 && plan.some((it) => it.id === 'skin' && it.secs === 15), plan.map((it) => `${it.id}:${it.secs}`).join(', '));
    sim.groundService.quick(true);
    const go = sim.groundService.request(['repair'], { quiet: true });
    SVC.crewNow(sim);
    await run(1);
    const lines = (sim.groundService.status().jobs.find((j) => j.id === 'repair') || {}).lines || [];
    r.ok(`${N}: each line has its own bar`, go.ok && lines.length === plan.length, `${go.why || ''} ${lines.length}`);
    for (let i = 0; i < 20 && sim.groundService.status().active; i++) await run(1);
    r.ok(`${N}: Quick service fixed it in a few seconds`, !b.hurt || !b.hurt.flapsJam, JSON.stringify(b.hurt));
    r.ok(`${N}: cold and dark — the engines and screens are as they were`, !!b.engineOn === coldBefore.eng && !!b.screensOff === coldBefore.screens, JSON.stringify({ eng: !!b.engineOn, screens: !!b.screensOff }));
    sim.groundService.quick(false);

    /* ---- 3. refusal ---- */
    b.hurt = b.hurt || { thrust: 1, yawArm: 0, flapsJam: false, rudderJam: null, gearGone: null, leak: 0, leakSide: 0, engines: null };
    b.hurt.flapsJam = true;
    b.parkingBrake = false;
    await run(0.2);
    const no = sim.groundService.request(['repair'], { quiet: true });
    r.ok(`${N}: Realistic refuses without the parking brake and says why`, !no.ok && /PARKING BRAKE/.test(no.why || ''), no.why);
  } catch (e) {
    r.ok(`${N}: no error`, false, `${e.message} ${(e.stack || '').split('\n')[1] || ''}`);
  } finally {
    sim.settings.difficulty = was.difficulty;
    try { PWR.closePanel(); } catch (e) { void e; }
    try { tc.closeSheets(); } catch (e) { void e; }
    if (built) {
      try { tc.layer.remove(); } catch (e) { void e; }
      sim.touch = null;
      if (sim.input) sim.input.touch = null;
      wrap.classList.remove('is-touch');
      document.documentElement.classList.remove('is-touch-device');
    }
    sim.autoPauseOnHide = origAuto;
    sim.renderer.render = realRender;
  }
}
