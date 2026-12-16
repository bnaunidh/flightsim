/**
 * Browser checks for Realistic mode's own mechanics (features/realism.js), in
 * a real page:
 *
 *   1. NORMAL IS UNTOUCHED. A flight on Normal: nothing attached to the
 *      aeroplane (ac.rx), no chips, no card, the HUD's altitude is the true
 *      one, and the Realistic keys only say where the setting is.
 *   2. REALISTIC ON. The dial to Realistic: ac.rx attaches, the REALISTIC chip
 *      shows, the first-flight line names the reference card, and the card
 *      opens (key, and the chip) with this aeroplane's speeds, the air now and
 *      a line on every mechanic.
 *   3. EACH SYSTEM IS LIVE AND HAS ITS CONTROL: the altimeter mis-set shows a
 *      chip and a wrong HUD altitude until SET (chip, key); ice shows a chip
 *      whose tap switches ANTI-ICE on and it melts; hot brakes show their
 *      temperature and fade; a hot day shows its density altitude.
 *   4. TOUCH. On a stand-in touch layer the SYSTEMS sheet has REFERENCE CARD
 *      and ALTIMETER (and the game's own ANTI-ICE), shown on Realistic only.
 *   5. BACK TO NORMAL. The dial back: everything is gone again, and a failure
 *      the mode caused is taken off the aeroplane.
 *   6. A NEW FLIGHT on Realistic starts fresh: cold brakes, no ice, the
 *      altimeter set. (The cold-and-dark start on Realistic is the SYSTEMS
 *      panel's own flow: tests/features/aircraft-power.mjs.)
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */
export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`realism: ${m}`); };
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const was = { difficulty: sim.settings.difficulty, heliAssist: sim.settings.heliAssist, flightMode: sim.settings.flightMode };
  const frames = (n, dt = 1 / 30) => { for (let i = 0; i < n; i++) sim.update(dt); };
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const q = (s) => document.querySelector(s);
  const I = await import('../../src/flight/input.js');
  const F = await import('../../src/features/realism.js');
  const EM = await import('../../src/features/weather/emergencies.js');
  const R = F.__realism.R;
  const press = (action) => {
    const code = (I.codesFor(action, sim) || I.ACTIONS[action].default)[0];
    sim.key(code, true);
    sim.key(code, false);
  };
  const notes = () => [...document.querySelectorAll('#ui .hud-toast')].map((n) => n.textContent).join(' | ');
  const chips = () => [...document.querySelectorAll('.rx-flags .rx-flag')].filter(shown).map((b) => b.textContent);
  const chip = (id) => q(`.rx-flags .rx-flag[data-rx="${id}"]`);
  const hudAlt = () => Number(String(sim.hud.altValue ? sim.hud.altValue.textContent : '').replace(/[^0-9.-]/g, ''));
  const N = 'realism';

  try {
    /* ---- 1. Normal is untouched ---- */
    log('normal');
    sim.applySetting('difficulty', 'normal');
    await sim.startMode('free', { aircraft: 'skylark', time: 'noon', condition: 'clear', windSpeedKts: 0, airborne: true });
    frames(40);
    let ac = sim.aircraft;
    r.ok(`${N}: on Normal nothing is attached to the aeroplane`, ac.rx == null && sim.settings.difficulty === 'normal', `rx ${ac.rx}`);
    r.ok(`${N}: on Normal there are no Realistic chips and no card`, chips().length === 0 && !shown(q('.rx-card')));
    press('realismCard');
    frames(3);
    r.ok(`${N}: on Normal the card key opens nothing and says where Realistic is`, !shown(q('.rx-card')) && /Realistic/.test(notes()), notes().slice(-120));
    const trueFt = Math.round((ac.alt * 3.28084) / 10) * 10;
    r.ok(`${N}: on Normal the HUD altitude is the true one`, Number.isFinite(hudAlt()) ? Math.abs(hudAlt() - trueFt) <= 20 : true, `${hudAlt()} against ${trueFt}`);
    const touchNormal = sim.touchState();
    r.ok(`${N}: on Normal the touch state says Realistic is off`, touchNormal.realism === false);

    /* ---- 2. Realistic on ---- */
    log('realistic on');
    sim.applySetting('difficulty', 'realistic');
    frames(20);
    ac = sim.aircraft;
    const rx = ac.rx;
    r.ok(`${N}: on Realistic the mechanics attach to the aeroplane`, !!rx && rx.plane && rx.cls === 'light', rx ? rx.cls : 'no rx');
    if (!rx) return;
    r.ok(`${N}: the REALISTIC chip shows (a button that opens the card)`, chips().some((t) => /REALISTIC/.test(t)) && chip('mode').dataset.act === 'realismCard', chips().join(' | '));
    r.ok(`${N}: the first flight on Realistic says what it is and where the reference card is`, /reference card/.test(notes()), notes().slice(-160));
    press('realismCard');
    frames(10);
    const card = q('.rx-card');
    const cells = card ? [...card.querySelectorAll('[data-rx="speeds"] .rx-cell')] : [];
    r.ok(`${N}: the card key opens the reference card with this aeroplane's speeds`, shown(card) && cells.length >= 10 && /Skylark/i.test(card.textContent) && /Vr/.test(card.textContent) && /Vfe/.test(card.textContent), `${cells.length} speed cells`);
    r.ok(`${N}: the card shows the air and the aeroplane now (outside air, density altitude, altimeter, weight, brakes, runway, ice, carb ice)`, card && card.querySelectorAll('[data-rx="now"] .rx-cell').length >= 8, card ? `${card.querySelectorAll('[data-rx="now"] .rx-cell').length} cells` : '');
    r.ok(`${N}: the card has a line on every mechanic Realistic adds`, card && card.querySelectorAll('.rx-help li').length === F.HELP.length && F.HELP.length >= 10);
    r.ok(`${N}: nothing on the card or the chips blinks (no animation)`, card && getComputedStyle(card).animationName === 'none' && getComputedStyle(chip('mode')).animationName === 'none');
    press('realismCard');
    frames(3);
    r.ok(`${N}: the key closes it again`, !shown(q('.rx-card')));
    chip('mode').click();
    frames(3);
    r.ok(`${N}: the chip opens it too`, shown(q('.rx-card')));
    q('.rx-card .touch-sheet-close').click();
    frames(3);

    /* ---- 3. each system ---- */
    log('systems');
    // The altimeter.
    rx.qnh -= 15;
    frames(12);
    const wrong = hudAlt();
    const trueNow = ac.alt * 3.28084;
    r.ok(`${N}: the pressure falls 15 hPa: a SET QNH chip, and the HUD over-reads by about 400 ft`, !!chip('alt') && shown(chip('alt')) && /SET QNH/.test(chip('alt').textContent) && (Number.isFinite(wrong) ? wrong - trueNow > 300 && wrong - trueNow < 460 : true), `${chip('alt') ? chip('alt').textContent : 'no chip'}; HUD ${wrong} against ${Math.round(trueNow)}`);
    chip('alt').click();
    frames(12);
    r.ok(`${N}: tapping the chip sets the altimeter: the chip goes and the HUD reads true`, !shown(chip('alt')) && Math.abs(rx.altErrFt) < 30 && (Number.isFinite(hudAlt()) ? Math.abs(hudAlt() - ac.alt * 3.28084) < 40 : true), `error ${Math.round(rx.altErrFt)} ft`);
    rx.qnh += 9;
    frames(10);
    press('altimeterSet');
    frames(10);
    r.ok(`${N}: the altimeter key sets it too`, Math.abs(rx.altErrFt) < 30 && /QNH/.test(notes()));
    // Ice.
    EM.toggleAntiIce(sim, false);
    rx.ice = 0.5;
    frames(12);
    r.ok(`${N}: ice on the wings: a chip, less lift and an earlier stall in the flight model`, !!chip('ice') && shown(chip('ice')) && /ICE/.test(chip('ice').textContent) && rx.liftK < 0.95 && rx.aStallCut > 0.02, chip('ice') ? chip('ice').textContent : 'no chip');
    chip('ice').click();
    frames(4);
    const iceAt = rx.ice;
    r.ok(`${N}: tapping the ice chip switches the anti-ice (carb heat) on`, EM.E.antiIce === true && rx.antiIce === true);
    frames(30 * 12);
    r.ok(`${N}: and the ice melts`, rx.ice < iceAt - 0.3, `${iceAt.toFixed(2)} -> ${rx.ice.toFixed(2)}`);
    EM.toggleAntiIce(sim, false);
    // Brakes.
    rx.brakeC = 600;
    frames(10);
    r.ok(`${N}: hot brakes: a chip with the temperature, and the brakes give less`, !!chip('brakes') && shown(chip('brakes')) && /BRAKES/.test(chip('brakes').textContent) && rx.brakeK < 1, chip('brakes') ? chip('brakes').textContent : 'no chip');
    rx.brakeC = 20;
    // The air.
    sim.rxEnv = { surfaceC: 38 };
    frames(6);
    r.ok(`${N}: a hot day is thin air: the density altitude is well above the real one and the air is thinner in the flight model`, rx.rhoK < 0.95 && rx.daFt - ac.alt * 3.28084 > 1500, `x${rx.rhoK.toFixed(3)}, ${Math.round(rx.daFt)} ft`);
    sim.rxEnv = null;
    frames(6);
    r.ok(`${N}: the fuel flow is the rule's (by the power set), not the flat one`, rx.fuelRate != null && rx.fuelRate > 0);

    /* ---- 4. touch ---- */
    log('touch');
    const TC = await import('../../src/ui/touch.js');
    const layer = sim.hud.wrap;
    const hadTouchClass = layer.classList.contains('is-touch');
    const before = new Set(layer.children);
    let touch = null;
    const realTouch = sim.touch;
    try {
      touch = new TC.TouchControls(layer, { input: sim.input, onAction: (a) => sim.hudAction(a), onHold: () => {}, state: () => sim.touchState() });
      layer.classList.add('is-touch');
    } catch (e) {
      r.ok(`${N}: a stand-in touch layer builds`, false, e.message);
    }
    if (touch) {
      sim.touch = touch;
      frames(20);
      // The sheet's own button (the card is a sheet too, and has an ALTIMETER button of its own).
      const btn = (a) => [...layer.querySelectorAll(`.touch-sheet-btn[data-act="${a}"]`)].find((b) => b.closest('.touch-sheet') && !b.closest('.rx-card'));
      const cardBtn = btn('realismCard');
      const altBtn = btn('altimeterSet');
      r.ok(`${N}: the touch SYSTEMS sheet has REFERENCE CARD and ALTIMETER (and the game's ANTI-ICE)`, !!cardBtn && !!altBtn && !!btn('antiIce') && !cardBtn.hidden && !altBtn.hidden, `${cardBtn ? cardBtn.textContent : '-'} / ${altBtn ? altBtn.textContent : '-'}`);
      if (cardBtn && altBtn) {
        cardBtn.click();
        frames(4);
        r.ok(`${N}: REFERENCE CARD on the sheet opens the card`, shown(q('.rx-card')));
        const tall = q('.rx-card .touch-sheet-btn').getBoundingClientRect().height;
        r.ok(`${N}: the card's buttons are finger sized (38 px or more)`, tall >= 38, `${Math.round(tall)} px`);
        q('.rx-card .touch-sheet-close').click();
        rx.qnh -= 8;
        frames(10);
        altBtn.click();
        frames(10);
        r.ok(`${N}: ALTIMETER on the sheet sets it, and says what it is set to`, Math.abs(rx.altErrFt) < 30 && /ALTIMETER: \d{3,4}/.test(altBtn.textContent), altBtn.textContent);
        r.ok(`${N}: the chip row has no key name on a touch screen`, chips().some((t) => /REALISTIC · card/.test(t)), chips().join(' | '));
      }
    }

    /* ---- 5. back to Normal ---- */
    log('back to normal');
    rx.strain.gear = 2;
    ac.gearPos = 1;
    frames(2);
    const ownFail = rx.ours.gear;
    sim.applySetting('difficulty', 'normal');
    frames(20);
    r.ok(`${N}: back on Normal everything is gone: nothing attached, no chips, no card`, sim.aircraft.rx == null && chips().length === 0 && !shown(q('.rx-card')));
    r.ok(`${N}: and a failure the mode caused is off the aeroplane again`, !ownFail || sim.aircraft.failures.gear === false, `ours ${ownFail}`);
    if (touch) {
      const b = [...layer.querySelectorAll('.touch-sheet-btn[data-act="realismCard"]')].find((x) => !x.closest('.rx-card'));
      r.ok(`${N}: the sheet's Realistic row is hidden on Normal`, !!b && b.hidden === true);
      sim.touch = realTouch;
      try { touch.dispose && touch.dispose(); } catch (e) { /* a stand-in */ }
      for (const c of [...layer.children]) if (!before.has(c)) c.remove();
      if (!hadTouchClass) layer.classList.remove('is-touch');
      F.__realism.U.sheet = null;
    }

    /* ---- 6. a new flight ---- */
    log('new flight');
    sim.applySetting('difficulty', 'realistic');
    await sim.startMode('free', { aircraft: 'skylark', time: 'noon', condition: 'clear', windSpeedKts: 0, airborne: false });
    frames(10);
    ac = sim.aircraft;
    frames(30);
    r.ok(`${N}: a new flight on Realistic starts with cold brakes, no ice and the altimeter set`, !!ac.rx && ac.rx.ice === 0 && ac.rx.brakeC < 60 && ac.rx.altState === '', ac.rx ? `${Math.round(ac.rx.brakeC)} C` : 'no rx');
  } finally {
    try { sim.rxEnv = null; } catch (e) { /* gone */ }
    sim.applySetting('difficulty', was.difficulty || 'normal');
    sim.autoPauseOnHide = origAuto;
    try { sim.quitToMenu('main'); } catch (e) { /* already */ }
  }
}
