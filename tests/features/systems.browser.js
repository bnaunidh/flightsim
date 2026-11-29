/**
 * Browser checks for the SYSTEMS work (2026-11-28), in a real page:
 *
 *   1. THE BUTTON. Desktop: the dock has a SYSTEMS button (the dock's own
 *      .hud-btn, before ⋯); a click opens the panel and a click closes it;
 *      the key (1) opens it, Esc puts it away without pausing.
 *   2. ENGINE N. For a 1-, 2-, 4- and 8-engine type, the panel's ENG 1 is a
 *      real shutdown (the single engine stops; on a twin and more, the thrust
 *      share drops to (n-1)/n with the yaw arm towards the dead side), and
 *      ENG 1 again restarts it, spooling up to all of it.
 *   3. THE PARKING BRAKE. On a light aeroplane the key (2) sets it, the pill
 *      reads PARK BRAKE, it holds at full power, and 2 again lets it go.
 *   4. QUICK START. Engine off, one click of QUICK START and it runs; I still
 *      starts it as ever. With Realistic start on, I on a cold aeroplane says
 *      what is next and QUICK START is still one click.
 *   5. GROUND SERVICE. On a stand, refused without the parking brake; with it
 *      set, a request for fuel and repair calls the airport's crew, the
 *      bowser fills to the chosen share and the damage is repaired.
 *   6. TOUCH. On a stand-in touch layer the SYSTEMS sheet carries ENG 1/2,
 *      OVERHEAD and GROUND SERVICE; a tap on ENG 1 shuts it down; OVERHEAD
 *      opens its own sheet with 44 px targets.
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`systems: ${m}`); };
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const run = (s) => {
    const n = Math.max(1, Math.round(s * 60));
    for (let i = 0; i < n; i++) sim.update(1 / 60);
  };
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const key = (code, down = true) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, bubbles: true, cancelable: true }));
  const tap = (code) => {
    key(code, true);
    run(1 / 30);
    key(code, false);
    run(1 / 30);
  };
  const PWR = await import('../../src/features/aircraft-power.js');
  const SVC = await import('../../src/features/airport-services.js');
  const EXT = await import('../../src/game/extensions.js');
  const panel = await PWR.panelModule();
  r.ok('systems: the panel module loads on demand', !!panel && typeof panel.open === 'function');
  const el = () => panel.panelEls().root;
  const btnIn = (rootEl, act) => rootEl && rootEl.querySelector(`.touch-sheet-btn[data-act="${act}"]`);
  const click = (b) => {
    if (b) b.click();
    run(1 / 30);
  };
  const fly = async (aircraft, extra = {}) => {
    await sim.startMode('free', { aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, ...extra });
    run(1);
  };

  try {
    /* ---- 1. the button ---- */
    log('the dock button');
    await fly('a320');
    const dockBtn = document.querySelector('.hud-buttons .hud-btn-systems');
    const more = sim.hud && sim.hud.btnMore;
    r.ok('systems: the dock has a SYSTEMS button, the dock\'s own .hud-btn, before ⋯', shown(dockBtn) && dockBtn.classList.contains('hud-btn') && dockBtn.nextElementSibling === more, dockBtn ? `${dockBtn.className}, next ${dockBtn.nextElementSibling && dockBtn.nextElementSibling.getAttribute('aria-label')}` : 'none');
    const db = dockBtn && dockBtn.getBoundingClientRect();
    const mb = more && more.getBoundingClientRect();
    r.ok('systems: it is the same size as the dock\'s other buttons', !!db && !!mb && Math.abs(db.width - mb.width) < 1 && Math.abs(db.height - mb.height) < 1, db ? `${db.width}x${db.height} vs ${mb.width}x${mb.height}` : '');
    dockBtn.click();
    await wait(50);
    run(0.1);
    r.ok('systems: a click on it opens the panel', panel.isOpen() && shown(el()) && dockBtn.classList.contains('is-on'), `open ${panel.isOpen()}`);
    const want = ['sysQuickStart', 'sysEng1', 'sysEng2', 'parkingBrake', 'autopilot', 'lights', 'spoilers', 'reversers', 'trimUp', 'lookBehind', 'atcRequest', 'minimap', 'sysSvc-request', 'sysPow-battery', 'sysPow-apu', 'sysPow-pumps'];
    const missing = want.filter((a) => !btnIn(el(), a));
    r.ok('systems: the panel has the SYSTEMS sheet\'s switches and the new ones (start, power, engines, park brake, Ground Service)', missing.length === 0, missing.join(', ') || `${want.length} switches`);
    const pb = el().getBoundingClientRect();
    r.ok('systems: the panel stands on the screen, above the dock', pb.top >= 0 && pb.right <= innerWidth + 1 && pb.bottom <= db.top + 1 && pb.width > 300, `${Math.round(pb.left)},${Math.round(pb.top)} ${Math.round(pb.width)}x${Math.round(pb.height)} in ${innerWidth}x${innerHeight}`);
    const font = getComputedStyle(btnIn(el(), 'sysEng1')).fontFamily === getComputedStyle(document.querySelector('.hud-btn')).fontFamily;
    r.ok('systems: its buttons are in the HUD\'s own font', font, getComputedStyle(btnIn(el(), 'sysEng1')).fontFamily);
    dockBtn.click();
    run(0.1);
    r.ok('systems: a second click closes it', !panel.isOpen() && !shown(el()));
    tap('Digit1');
    await wait(30);
    run(0.1);
    const byKey = panel.isOpen() && shown(el());
    tap('Escape');
    run(0.1);
    r.ok('systems: the key (1) opens it; Esc puts it away first, without pausing', byKey && !panel.isOpen() && sim.state === 'flying', `by key ${byKey}, state ${sim.state}`);

    /* ---- 2. engine N off / on ---- */
    for (const [id, n] of [['skylark', 1], ['a320', 2], ['b747', 4], ['b52', 8]]) {
      log(`engine 1 off and on, ${id}`);
      await fly(id);
      const ac = sim.aircraft;
      await PWR.openPanel(sim);
      run(0.1);
      const engs = [...el().querySelectorAll('.touch-sheet-btn[data-act^="sysEng"]')].filter(shown);
      click(btnIn(el(), 'sysEng1'));
      // The thrust spools away (SPOOL_DOWN_TAU 1.6 s): eight seconds is all of it.
      run(8);
      const h = ac.hurt;
      const offOk = n === 1 ? !ac.engineOn : !!h && Math.abs(h.thrust - (n - 1) / n) < 0.02 && h.yawArm > 0 && ac.engineOn;
      const label = btnIn(el(), 'sysEng1').textContent;
      r.ok(`systems: ${id} (${n} engine${n > 1 ? 's' : ''}): ${n} ENG switches; ENG 1 off is a real shutdown${n > 1 ? ' — the others push alone and the nose yaws towards it' : ''}`, engs.length === n && offOk && /OFF/.test(label),
        `${engs.length} switches; engineOn ${ac.engineOn}, thrust ${h ? h.thrust.toFixed(3) : 'whole'}, yaw arm ${h ? h.yawArm.toFixed(2) : 0}; "${label}"`);
      click(btnIn(el(), 'sysEng1'));
      run(n > 1 ? 11 : 2.5);
      const h2 = ac.hurt;
      r.ok(`systems: ${id}: ENG 1 again restarts it, all the thrust back`, ac.engineOn && (!h2 || (Math.abs(h2.thrust - 1) < 1e-6 && Math.abs(h2.yawArm) < 1e-6)) && /RUN/.test(btnIn(el(), 'sysEng1').textContent),
        `engineOn ${ac.engineOn}, thrust ${h2 ? h2.thrust : 'whole'}; "${btnIn(el(), 'sysEng1').textContent}"`);
      PWR.closePanel();
    }

    /* ---- 3. the parking brake ---- */
    log('the parking brake');
    await fly('skylark');
    {
      const ac = sim.aircraft;
      ac.vel.set(0, 0, 0);
      ac.parkingBrake = false;
      run(0.5);
      tap('Digit2');
      const set = ac.parkingBrake && ac.parkSet;
      run(0.3);
      const pill = [...document.querySelectorAll('.hud-pill, .pill, [data-pill]')].map((p) => p.textContent).join(' | ');
      const p0 = ac.pos.clone();
      for (let i = 0; i < 6 * 60; i++) {
        sim.input.throttleTarget = 1;
        sim.update(1 / 60);
      }
      const moved = Math.hypot(ac.pos.x - p0.x, ac.pos.z - p0.z);
      r.ok('systems: 2 sets the parking brake on its switch, the pill reads PARK BRAKE (steady)', set && /PARK BRAKE/.test(pill), `set ${set}; pills "${pill.slice(0, 120)}"`);
      r.ok('systems: the parking brake holds a light aeroplane against full power', moved < 0.1 && ac.parkingBrake && ac.controls.throttle > 0.9, `moved ${moved.toFixed(3)} m at throttle ${ac.controls.throttle.toFixed(2)}`);
      tap('Digit2');
      for (let i = 0; i < 3 * 60; i++) {
        sim.input.throttleTarget = 1;
        sim.update(1 / 60);
      }
      r.ok('systems: 2 again releases it and she rolls', !ac.parkingBrake && ac.groundSpeed > 2, `gs ${ac.groundSpeed.toFixed(1)} m/s`);
      sim.input.throttleTarget = 0;
    }

    /* ---- 4. quick start ---- */
    log('quick start');
    await fly('skylark');
    {
      const ac = sim.aircraft;
      ac.vel.set(0, 0, 0);
      sim.input.throttleTarget = 0;
      ac.stopEngine('shutdown');
      run(2);
      await PWR.openPanel(sim);
      run(0.1);
      const off = !ac.engineOn;
      click(btnIn(el(), 'sysQuickStart'));
      run(2.5);
      r.ok('systems: engine off, ONE click of QUICK START and it runs', off && ac.engineOn, `before ${off ? 'off' : 'on'}, after ${ac.engineOn ? 'running' : 'off'}`);
      PWR.closePanel();
      ac.stopEngine('shutdown');
      run(2);
      tap('KeyI');
      run(2.5);
      r.ok('systems: I still starts the engine (Quick Start stays the default)', ac.engineOn && !PWR.realistic());
      // Realistic: a cold aeroplane, I says what is next, QUICK START still one click.
      PWR.setRealistic(sim, true);
      await fly('a320', { spawn: undefined });
      const a2 = sim.aircraft;
      a2.vel.set(0, 0, 0);
      a2.stopEngine('shutdown');
      const p = PWR.powerOf(sim);
      Object.assign(p, { battery: false, pumps: false, gens: false, apu: 'off', ext: false });
      run(2);
      tap('KeyI');
      await wait(40);
      run(2);
      const refused = !a2.engineOn && !(a2.starting > 0);
      run(0.1);
      const openNow = panel.isOpen();
      click(btnIn(el(), 'sysQuickStart'));
      run(2.5);
      r.ok('systems: Realistic start — I on a cold airliner starts nothing and opens the panel; QUICK START is still one click', refused && openNow && a2.engineOn && p.battery && p.pumps,
        `refused ${refused}, panel ${openNow}, after ${a2.engineOn ? 'running' : 'off'}`);
      PWR.setRealistic(sim, false);
      PWR.closePanel();
    }

    /* ---- 5. ground service ---- */
    log('ground service');
    await fly('a320');
    {
      const park = EXT.extDevActions().find((a) => a.ext === 'airport' && /free stand/i.test(a.label));
      r.ok('systems: the "park at a free stand" dev action is there', !!park);
      if (park) {
        park.run(sim);
        run(1.5);
        const ac = sim.aircraft;
        const S = SVC.__airportServices.S;
        const GSm = await import('../../src/features/ground-service.js');
        ac.parkingBrake = false;
        const cap = (await import('../../src/aircraft/physics.js')).SPEC.fuelCapacity;
        ac.fuel = cap * 0.3;
        ac.damage.leftWing = 0.4;
        ac.damage.nose = 0.2;
        run(0.2);
        const noBrake = GSm.requestService(sim, ['fuel', 'repair']);
        r.ok('systems: Ground Service asks for the parking brake first', !noBrake.ok && /PARKING BRAKE/.test(noBrake.why || ''), noBrake.why);
        tap('Digit2');
        await PWR.openPanel(sim, 'service');
        run(0.2);
        GSm.setFuelTo(0.75);
        if (!GSm.picked().includes('repair')) GSm.togglePick('repair');
        if (!GSm.picked().includes('fuel')) GSm.togglePick('fuel');
        run(0.1);
        const req = btnIn(el(), 'sysSvc-request');
        const able = req && req.getAttribute('aria-disabled') === 'false';
        click(req);
        const calling = S.state === 'calling' || S.state === 'serviced';
        SVC.crewNow(sim);
        run(1);
        r.ok('systems: REQUEST GROUND SERVICE (brake set, on a stand) calls the airport\'s own crew', able && calling && S.state === 'serviced', `able ${able}, state ${S.state}`);
        for (let i = 0; i < 30 && sim.groundService.status().active; i++) run(1);
        const frac = ac.fuel / cap;
        r.ok('systems: the bowser fills to the share asked for (75%), not past it', frac > 0.74 && frac < 0.76, `${(frac * 100).toFixed(1)}%`);
        r.ok('systems: and the damage is repaired', ac.damage.leftWing === 0 && ac.damage.nose === 0 && !ac.hurt, JSON.stringify(ac.damage));
        PWR.closePanel();
      }
    }

    /* ---- 6. touch ---- */
    log('touch sheets');
    await fly('a320');
    {
      const TC = await import('../../src/ui/touch.js');
      const wrap = sim.hud.wrap;
      const built = !sim.touch;
      const tc = built ? new TC.TouchControls(wrap, { input: sim.input, onAction: (a) => sim.hudAction(a), onHold: (a, d) => sim.holdAction(a, d), state: () => sim.touchState() }) : sim.touch;
      if (built) {
        sim.touch = tc;
        wrap.classList.add('is-touch');
        document.documentElement.classList.add('is-touch-device');
      }
      try {
        run(0.2);
        tc.toggleSheet('systems');
        run(0.2);
        const Y = tc.sheets.systems;
        const e1 = Y.querySelector('[data-act="sysEng1"]');
        const e2 = Y.querySelector('[data-act="sysEng2"]');
        const ov = Y.querySelector('[data-act="sysOverhead"]');
        const gs = Y.querySelector('[data-act="sysService"]');
        r.ok('systems (touch): the SYSTEMS sheet has ENG 1, ENG 2, OVERHEAD and GROUND SERVICE', shown(e1) && shown(e2) && shown(ov) && shown(gs), [e1, e2, ov, gs].map((b) => (b ? b.textContent : '—')).join(' | '));
        r.ok('systems (touch): no dock SYSTEMS button on a touch screen (the pad has it)', !shown(document.querySelector('.hud-btn-systems')));
        e1.click();
        run(3);
        r.ok('systems (touch): a tap on ENG 1 shuts it down', !!sim.aircraft.hurt && sim.aircraft.hurt.thrust < 0.6 && /OFF/.test(e1.textContent), `"${e1.textContent}"`);
        e1.click();
        run(11);
        ov.click();
        await wait(50);
        run(0.2);
        const O = tc.sheets.overhead;
        const small = O ? [...O.querySelectorAll('.touch-sheet-btn, .touch-sheet-close')].filter(shown).filter((b) => { const q = b.getBoundingClientRect(); return q.width < 44 || q.height < 44; }) : [];
        r.ok('systems (touch): OVERHEAD opens its own sheet, every target 44 px or more, the words say "tap"', shown(O) && tc.openSheet === 'overhead' && small.length === 0 && /tap/.test(O.textContent) && !/click/.test(O.textContent),
          `${O ? 'open' : 'none'}; small: ${small.map((b) => b.textContent.slice(0, 12)).join(', ') || 'none'}`);
        tc.closeSheets();
        tc.toggleSheet('systems');
        run(0.1);
        gs.click();
        await wait(30);
        run(0.2);
        r.ok('systems (touch): GROUND SERVICE opens its sheet', shown(tc.sheets.service) && tc.openSheet === 'service' && !!tc.sheets.service.querySelector('[data-act="sysSvc-request"]'));
        tc.closeSheets();
      } finally {
        if (built) {
          try { tc.layer.remove(); } catch (e) { /* fine */ }
          sim.touch = null;
          if (sim.input) sim.input.touch = null;
          wrap.classList.remove('is-touch');
          document.documentElement.classList.remove('is-touch-device');
          run(0.1);
        }
      }
    }
  } catch (e) {
    r.ok('systems: no error', false, `${e.message} ${(e.stack || '').split('\n')[1] || ''}`);
  } finally {
    PWR.setRealistic(sim, false);
    PWR.closePanel();
    sim.autoPauseOnHide = origAuto;
  }
}
