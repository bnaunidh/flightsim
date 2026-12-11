/**
 * Browser checks for LEAVING a passenger flight (features/passenger), in a
 * real page, the clock driven by sim.step():
 *
 *   node one-check-named.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/passenger-leave.browser.js check "" 1
 *
 * The owner, v83.2, on foot at a hub's gate: "pasgenger mode sucks, lots of
 * glitches esspcially sum dude just walking down a jet bridge that didnt exist
 * anymore" and "passenger ui still there when i get out". What was on the
 * screen: the passenger card (▲ FORWARD / ▼ BACK), a long white box with rows
 * of windows hanging over the apron, and somebody with a case walking along a
 * line in mid-air. All one thing: O (get out) is the walker's key and is
 * answered before the passenger's, so it put you on the apron with the
 * passenger flight still on — its card up, its cabin (and the people boarding
 * down its aisle) left where the aeroplane had stood, and the crew pushing
 * back and flying off without you.
 *
 *   1. GET OUT EARLY (O, seated or standing in the aisle): the flight is
 *      over — the card, the HUD's passenger look, the cabin and its people
 *      all gone; the crew does not take the aeroplane away; back in, the
 *      camera is the pilot's own again.
 *   2. THE OUTSIDE VIEW: the cabin is never left behind where the aeroplane
 *      was (it is put away while you look from outside, and comes back in
 *      the aeroplane when you sit down again).
 *   3. EVERY OTHER WAY OUT: the menu, another flight — nothing of the
 *      passenger's left on the screen or in the world.
 *   4. OFF AT THE GATE: once you have been stood at the bridge you are not
 *      pulled back to it when you walk away.
 *   5. GET OUT BY TOUCH: the passenger card's GET OUT button, there at the
 *      gate (boarding, arrived) and gone from pushback to the gate — even
 *      taxiing under the pilot's 15 knots — and O agrees; a tap takes O's way out.
 *   6. THE ARRIVAL PASS: up while getting off is still moving you (the jet
 *      bridge looked for, the step up into it); folded to a chip once you
 *      walk off, change view or get back in; a tap on the chip brings it
 *      back; CLOSE closes it.
 */
export const id = 'passenger-leave';

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`passenger-leave: ${m}`); };
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const realRender = sim.renderer.render;
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e));
  window.addEventListener('error', onErr);
  const HOOK = await import('../../src/features/passenger/hook.js');
  const OF = (await import('../../src/features/onfoot.js')).onFoot;
  const T = await import('../../src/world/terrain.js');
  const fly = async (aircraft = 'a320') => {
    if (T.MAP.id !== 'kestrel') {
      const before = sim.scenery;
      if (sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
      sim.setMap('kestrel');
      for (let i = 0; i < 1600 && (sim.scenery === before || T.MAP.id !== 'kestrel'); i++) await wait(25);
    }
    await sim.startMode('free', { aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, startAt: 'gate' });
    sim.step(1, 1 / 30);
  };
  /** Everything of the passenger's that can be seen: on the screen and in the world. */
  const left = (M) => {
    const card = document.querySelector('.pax-card');
    const cabins = [];
    sim.scene.traverse((o) => { if (o.name === 'passenger:cabin') cabins.push(o); });
    return {
      active: M.state().active,
      card: !!(card && card.isConnected),
      riding: document.documentElement.classList.contains('pax-riding'),
      cabins: cabins.length,
      simRiding: !!sim.riding,
      trip: !!(sim.paxTrip && sim.paxTrip.active),
    };
  };
  const shownPass = () => {
    const el = document.querySelector('.pax-pass.is-shown');
    return el && el.isConnected ? el : null;
  };
  const clean = (q) => !q.active && !q.card && !q.riding && !q.cabins && !q.simRiding && !q.trip;

  try {
    /* ---- 1. O, standing in the aisle while they board ---- */
    log('get out early');
    await fly();
    const fov0 = sim.camera.fov;
    const M = await HOOK.passengerModule();
    await HOOK.flyAsPassenger(sim, { from: 'test' });
    const S = M.__passenger.S;
    for (let i = 0; i < 6; i++) sim.step(0.25, 1 / 30);
    M.__passenger.toggleStand(sim);
    sim.step(0.5, 1 / 30);
    const before = left(M);
    const fwd = document.querySelector('.pax-card [data-pax-act="fwd"]');
    r.ok('passenger-leave: (set-up) seated on a flight at the gate, standing: the card with ▲ FORWARD, the cabin round you', before.active && before.card && before.cabins === 1 && !!fwd && !fwd.hidden, JSON.stringify(before));
    const at0 = sim.aircraft.pos.clone();
    sim.tap('KeyO');
    sim.step(0.5, 1 / 30);
    const out = left(M);
    r.ok('passenger-leave: O puts you on the apron', OF.active, `on foot ${OF.active}`);
    r.ok('passenger-leave: got out early, the passenger flight is over: no passenger card, no passenger HUD', !out.active && !out.card && !out.riding && !out.trip, JSON.stringify(out));
    r.ok('passenger-leave: got out early, no cabin is left in the world (the white box of windows over the apron, somebody walking down its aisle)', out.cabins === 0, `${out.cabins} cabin(s) in the scene`);
    // A minute on the apron: the crew has not pushed back and gone. (Nothing drawn: the clock is what is wanted.)
    sim.renderer.render = () => {};
    try {
      for (let i = 0; i < 60; i++) {
        sim.step(1, 1 / 30);
        if (i % 10 === 9) await wait(0);
      }
    } finally {
      sim.renderer.render = realRender;
    }
    const moved = sim.aircraft.pos.distanceTo(at0);
    const after = left(M);
    r.ok('passenger-leave: a minute later the aeroplane is where you left it (the crew did not fly off without you), and nothing of the passenger\'s is back', moved < 1.5 && clean(after) && OF.active, `moved ${moved.toFixed(1)} m, ${JSON.stringify(after)}`);
    r.ok('passenger-leave: the crew\'s hands are off the controls', sim.override !== S.ctrl, sim.override === S.ctrl ? 'the passenger flight\'s crew still has it' : 'released');
    // Back in: the pilot's seat, the pilot's lens.
    if (OF.active) {
      OF.place(sim.aircraft.pos.x, sim.aircraft.pos.z, 0);
      sim.step(0.2, 1 / 30);
      sim.tap('KeyO');
      sim.step(0.5, 1 / 30);
    }
    r.ok('passenger-leave: back in the aeroplane the camera is as it was before the flight (not the cabin\'s lens)', !OF.active && Math.abs(sim.camera.fov - fov0) < 0.5, `on foot ${OF.active}, fov ${sim.camera.fov.toFixed(1)} (was ${fov0.toFixed(1)})`);

    /* ---- 2. the outside view while the aeroplane moves off ---- */
    log('the outside view');
    await fly();
    await HOOK.flyAsPassenger(sim, { from: 'test' });
    for (let i = 0; i < 4; i++) sim.step(0.25, 1 / 30);
    const cabin = S.cabin;
    const start = sim.aircraft.pos.clone();
    M.__passenger.doSkip(sim);
    M.__passenger.toggleView(sim);
    let far = 0;
    let worst = 0;
    sim.renderer.render = () => {};
    try {
      for (let t = 0; t < 400 && far < 40; t++) {
        sim.step(0.5, 1 / 30);
        far = sim.aircraft.pos.distanceTo(start);
        // Seen from outside it is either put away, or in the aeroplane: never somewhere else.
        const c = S.cabin;
        if (c && c.root.parent && c.root.visible) worst = Math.max(worst, c.root.position.distanceTo(sim.model ? sim.model.position : sim.aircraft.pos));
        if (!M.state().active) break;
        if (t % 20 === 19) await wait(0);
      }
    } finally {
      sim.renderer.render = realRender;
    }
    r.ok('passenger-leave: (set-up) from the outside view the aeroplane left its stand', !!cabin && far >= 40 && M.state().active && M.state().view === 'outside', `${far.toFixed(0)} m from the stand, view ${M.state().view}`);
    r.ok('passenger-leave: the outside view: the cabin is never left hanging where the aeroplane was', worst < 1, `the cabin up to ${worst.toFixed(1)} m from the aeroplane while seen`);
    M.__passenger.toggleView(sim);
    sim.step(0.2, 1 / 30);
    const backIn = S.cabin && S.cabin.root.visible ? S.cabin.root.position.distanceTo(sim.model ? sim.model.position : sim.aircraft.pos) : -1;
    r.ok('passenger-leave: back to your seat, the cabin is round you again, in the aeroplane', backIn >= 0 && backIn < 0.5 && M.state().view === 'seat', `${backIn.toFixed(2)} m`);

    /* ---- 5. GET OUT, by touch ---- */
    log('get out by touch');
    // (Still riding, taxiing out from section 2: fast, then stopped.)
    const outBtn = () => document.querySelector('.pax-card [data-pax-act="out"]');
    const ac = sim.aircraft;
    const real = Object.getOwnPropertyDescriptor(ac, 'groundSpeed');
    let offered = null;
    if (M.state().active) {
      Object.defineProperty(ac, 'groundSpeed', { configurable: true, get: () => 20, set: () => {} });
      M.__passenger.S.syncT = 0;
      sim.step(0.3, 1 / 30);
      offered = { fast: !!outBtn() && !outBtn().hidden, why: OF.cannotGetOut(sim) };
      if (real) Object.defineProperty(ac, 'groundSpeed', real);
      else delete ac.groundSpeed;
    }
    r.ok('passenger-leave: GET OUT is not on the card while the aeroplane is too fast to step off (the walker\'s own rule)', !!offered && !offered.fast && !!offered.why, JSON.stringify(offered));
    // The owner: GET OUT showed while the crew taxied. Under 15 knots is the PILOT's rule; a passenger gets off at the gate.
    let taxiing = null;
    if (M.state().active) {
      Object.defineProperty(ac, 'groundSpeed', { configurable: true, get: () => 3, set: () => {} });
      M.__passenger.S.syncT = 0;
      sim.step(0.3, 1 / 30);
      taxiing = { phase: M.__passenger.S.phase, shown: !!outBtn() && !outBtn().hidden, why: OF.cannotGetOut(sim) };
      sim.tap('KeyO');
      sim.step(0.3, 1 / 30);
      taxiing.onFoot = OF.active;
      taxiing.stillAboard = M.state().active;
      if (real) Object.defineProperty(ac, 'groundSpeed', real);
      else delete ac.groundSpeed;
    }
    r.ok('passenger-leave: taxiing slowly (3 m/s, under the pilot\'s 15 knots) the doors are shut: no GET OUT on the card, and O keeps you in your seat', !!taxiing && /^(pushback|taxi)$/.test(taxiing.phase) && !taxiing.shown && /doors/.test(taxiing.why || '') && !taxiing.onFoot && taxiing.stillAboard, JSON.stringify(taxiing));
    await fly();
    await HOOK.flyAsPassenger(sim, { from: 'test' });
    for (let i = 0; i < 6; i++) sim.step(0.25, 1 / 30);
    const ob = outBtn();
    const obOn = !!ob && !ob.hidden && ob.isConnected;
    r.ok('passenger-leave: at the gate the passenger card has GET OUT, a thumb\'s size', obOn && ob.getBoundingClientRect().height >= 40 && /GET OUT/.test(ob.textContent), ob ? `${ob.textContent} ${ob.getBoundingClientRect().height | 0}px${ob.hidden ? ' hidden' : ''}` : 'no button');
    if (obOn) {
      ob.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
      ob.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerType: 'touch' }));
      ob.click();
    }
    sim.step(0.5, 1 / 30);
    const tapped = left(M);
    r.ok('passenger-leave: a tap on GET OUT is O: the flight is over (no card, no passenger HUD, no cabin, the crew\'s hands off) and you are on the apron', OF.active && clean(tapped) && sim.override !== S.ctrl && M.state().ended === 'got out', `on foot ${OF.active}, ended "${M.state().ended}", ${JSON.stringify(tapped)}`);

    /* ---- 3. the other ways out ---- */
    log('the menu, another flight');
    sim.quitToMenu('main');
    await wait(50);
    const menu = left(M);
    r.ok('passenger-leave: quit to the menu: nothing of the passenger\'s is left', clean(menu), JSON.stringify(menu));
    await fly();
    await HOOK.flyAsPassenger(sim, { from: 'test' });
    for (let i = 0; i < 8; i++) sim.step(0.25, 1 / 30);
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90 });
    sim.step(1, 1 / 30);
    const other = left(M);
    r.ok('passenger-leave: another flight started: nothing of the passenger\'s is left', clean(other), JSON.stringify(other));

    /* ---- 4. off at the gate, then walking away; 6. the arrival pass ---- */
    log('off at the gate');
    const IA = await import('../../src/features/interact.js');
    const ap0 = () => sim.apron;
    const chip = () => {
      const c = document.querySelector('.pax-chip');
      return c && c.isConnected ? c : null;
    };
    /** Arrive at the gate with a bridge "docked" 14 m off (and, with `up`, a way up it that puts you 25 m on). */
    const arriveAt = async (up) => {
      await fly();
      await HOOK.flyAsPassenger(sim, { from: 'test' });
      for (let i = 0; i < 4; i++) sim.step(0.25, 1 / 30);
      const ap = ap0();
      const realBridges = ap.bridges;
      const p = sim.aircraft.pos;
      const dock = { x: p.x + 14, z: p.z + 3 };
      ap.bridges = [{ visitor: 'player', dock }];
      const cab = { x: dock.x + 25, z: dock.z };
      let ran = 0;
      if (up) {
        IA.addInteractSource({
          id: 'test:bridge',
          list(s, w, add) {
            add({ id: 'jetway:up', label: 'Leave by the jet bridge', short: 'Bridge', x: dock.x, z: dock.z, reach: 9, look: 180, run: () => {
              ran++;
              // As jetway/walk.js does a frame later: up into the cab.
              setTimeout(() => OF.place(cab.x, cab.z, 0), 150);
              return '';
            } });
          },
        });
      }
      M.__passenger.arrive(sim);
      return { dock, cab, ran: () => ran, restore: () => { ap.bridges = realBridges; IA.removeInteractSource('test:bridge'); } };
    };

    // 4/6a. No way up the bridge yet: stood at it, the pass up; looking round and a few steps do not fold it.
    let G = await arriveAt(false);
    await wait(700);
    sim.step(0.2, 1 / 30);
    const atDock = OF.active ? Math.hypot(OF.walker.x - G.dock.x, OF.walker.z - G.dock.z) : -1;
    r.ok('passenger-leave: arrived: off the aeroplane, the passenger card gone, the arrival pass up (with CLOSE)', OF.active && !left(M).card && !left(M).riding && M.state().passShown && !chip(), JSON.stringify({ ...left(M), pass: M.state().passShown, deboard: M.state().deboard }));
    const view0 = OF.view;
    OF.setView(view0 === 'eyes' ? 'chase' : 'eyes');
    OF.place(G.dock.x + 6, G.dock.z, 0);
    sim.step(0.4, 1 / 30);
    const during = { looking: M.state().arriving, shown: M.state().passShown, chip: !!chip() };
    r.ok('passenger-leave: while getting off is still looking for the bridge the arrival pass stays up (a look round, a few steps)', during.looking && during.shown && !during.chip, JSON.stringify(during));
    OF.setView(view0);
    // Walk off across the apron.
    const there = { x: G.dock.x + 30, z: G.dock.z + 30 };
    OF.place(there.x, there.z, 0);
    await wait(900);
    sim.step(0.3, 1 / 30);
    const pulled = OF.active ? Math.hypot(OF.walker.x - there.x, OF.walker.z - there.z) : -1;
    G.restore();
    r.ok('passenger-leave: arrived: walking away from the bridge you are not pulled back to it', atDock >= 0 && atDock < 7.5 && pulled >= 0 && pulled < 3, `stood ${atDock.toFixed(1)} m from the bridge; 30 m off, then pulled ${pulled.toFixed(1)} m`);
    let c = chip();
    r.ok('passenger-leave: walked off: the arrival pass folds to a chip, a thumb\'s size, out of the middle of the picture (the top on touch, the bottom edge on a keyboard)', !M.state().passShown && M.state().passChip && !!c && c.getBoundingClientRect().height >= 40 && (c.getBoundingClientRect().bottom < window.innerHeight / 2 || c.getBoundingClientRect().top > window.innerHeight * 0.75), c ? `${c.textContent} · ${c.getBoundingClientRect().height | 0}px, bottom at ${c.getBoundingClientRect().bottom | 0} of ${window.innerHeight}` : `no chip (shown ${M.state().passShown})`);
    if (c) {
      c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
      c.click();
    }
    sim.step(0.3, 1 / 30);
    const again = shownPass();
    r.ok('passenger-leave: a tap on the chip brings the arrival pass back, its flights on it, and it stays while you stand there', M.state().passShown && !chip() && !!again && /YOU HAVE ARRIVED/.test(again.textContent) && again.querySelectorAll('[data-pax-pass^="opt:"]').length >= 1, again ? again.textContent.replace(/\s+/g, ' ').slice(0, 80) : 'no pass');
    // Another view folds it again; and it comes back; then CLOSE.
    OF.setView(OF.view === 'eyes' ? 'chase' : 'eyes');
    sim.step(0.3, 1 / 30);
    r.ok('passenger-leave: another view folds it to the chip again', !M.state().passShown && !!chip(), `shown ${M.state().passShown}, chip ${!!chip()}`);
    c = chip();
    if (c) c.click();
    sim.step(0.2, 1 / 30);
    const close = document.querySelector('.pax-pass.is-shown [data-pax-pass="close"]');
    if (close) close.click();
    sim.step(0.3, 1 / 30);
    OF.place(there.x + 40, there.z, 0);
    sim.step(0.3, 1 / 30);
    r.ok('passenger-leave: CLOSE puts the arrival pass away for good: no pass, no chip', !!close && !M.state().passShown && !chip() && !M.state().passChip, `shown ${M.state().passShown}, chip ${!!chip()}`);

    // 6b. Up by the jet bridge (25 m in one step): the pass is still up when you get there; then your own walk folds it.
    G = await arriveAt(true);
    const seen = [];
    for (let i = 0; i < 14; i++) {
      await wait(100);
      sim.step(0.1, 1 / 30);
      seen.push(M.state().passShown && !chip());
    }
    const inCab = OF.active ? Math.hypot(OF.walker.x - G.cab.x, OF.walker.z - G.cab.z) : -1;
    r.ok('passenger-leave: taken up the jet bridge (25 m, not your own walk) the arrival pass never folds', G.ran() === 1 && M.state().deboard === 'bridge' && inCab >= 0 && inCab < 1 && seen.slice(4).every(Boolean) && !M.state().arriving, `ran ${G.ran()}, deboard ${M.state().deboard}, ${inCab.toFixed(1)} m from the cab, shown ${seen.map((q) => (q ? 1 : 0)).join('')}`);
    OF.place(G.cab.x + 6, G.cab.z, 0);
    sim.step(0.3, 1 / 30);
    const near = M.state().passShown;
    OF.place(G.cab.x + 13, G.cab.z, 0);
    sim.step(0.3, 1 / 30);
    r.ok('passenger-leave: …then 6 m of your own walk leaves it, and 13 m folds it to the chip', near && !M.state().passShown && !!chip(), `at 6 m shown ${near}; at 13 m shown ${M.state().passShown}, chip ${!!chip()}`);
    G.restore();
    // Back in the aeroplane (O beside it): the chip, not the pass over the cockpit; and another flight takes both away.
    OF.place(sim.aircraft.pos.x, sim.aircraft.pos.z, 0);
    sim.step(0.2, 1 / 30);
    c = chip();
    if (c) c.click();
    sim.step(0.2, 1 / 30);
    const reShown = M.state().passShown;
    sim.tap('KeyO');
    sim.step(0.5, 1 / 30);
    r.ok('passenger-leave: back in the aeroplane the arrival pass folds to the chip', reShown && !OF.active && !M.state().passShown && !!chip(), `re-opened ${reShown}, on foot ${OF.active}, shown ${M.state().passShown}, chip ${!!chip()}`);
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90 });
    sim.step(0.5, 1 / 30);
    r.ok('passenger-leave: another flight started: no pass, no chip', !M.state().passShown && !chip(), `shown ${M.state().passShown}, chip ${!!chip()}`);
    sim.quitToMenu('main');
    r.ok('passenger-leave: no errors on the page', errors.length === 0, errors.slice(0, 4).join(' || '));
  } finally {
    window.removeEventListener('error', onErr);
    sim.renderer.render = realRender;
    sim.autoPauseOnHide = origAuto;
  }
  return r;
}
