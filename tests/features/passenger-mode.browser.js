/**
 * Browser checks for FLY AS PASSENGER (features/passenger), in a real page,
 * the clock driven by sim.step():
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/passenger-mode.browser.js check "" 1
 *
 *   1. THE DOOR (and lazy). Before a seat is chosen nothing of it is fetched.
 *      The jet bridge's door menu: Fly as passenger live in an airliner,
 *      greyed "no passenger cabin" in a one-pilot type; a tap shows the
 *      BOARDING PASS (airline, flight, from → to, gate, seat, times, a drawn
 *      code), BOARD takes the seat.
 *   2. THE CABIN. Seats in rows (N of them, the family's abreast), your seat
 *      empty, the camera in it inside the tube, the signs, the galley, the
 *      crew; drag to look round; STAND UP and walk the aisle; VIEW outside
 *      and back; every key a button on the card (touch); the HUD's
 *      instruments away; NO passengers rating card.
 *   3. FROM THE GATE: one of the airport's parked airliners, by the door's
 *      own way in — the pass names that gate and that airline's paint.
 *   4. FROM THE BOARD: the terminal's departures board, Fly as passenger on a
 *      flight — the pass keeps its flight number.
 *   5. FROM THE PLANE: walking up to a parked airliner, E — Fly as pilot,
 *      co-pilot or passenger.
 *   6. A WHOLE TRIP (Kestrel, the A320): boarding (skipped), pushback, taxi,
 *      take-off, climb, cruise, SKIP TO DESCENT (the crossing to the other
 *      map), approach, landing, taxi-in, arrived — every phase in order, the
 *      signs changing, the PA said, the tower unheard; off at the gate; the
 *      next pass with RETURN / NEXT / CONNECTING; a RETURN boarded.
 *   7. FRAME TIME in the cabin, Low and High (only when asked: 'frame').
 *
 * window.__paxCfg = { only: 'door' | 'gate' | 'board' | 'plane' | 'trip' | 'world' | 'frame' } runs one part (or a list); frameAc: the type timed (a320).
 */
export const id = 'passenger-mode';

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`passenger: ${m}`); };
  const cfg = (typeof window !== 'undefined' && window.__paxCfg) || {};
  const want = (k) => (!cfg.only && k !== 'world' && k !== 'frame') || cfg.only === k || (Array.isArray(cfg.only) && cfg.only.includes(k));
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
  const HOOK = await import('../../src/features/passenger/hook.js');
  const OF = (await import('../../src/features/onfoot.js')).onFoot;
  const T = await import('../../src/world/terrain.js');
  const fetched = () => performance.getEntriesByType('resource').some((e) => /features\/passenger\/(index|cabin|ui|plan)\.js/.test(e.name));
  const lazy = !fetched();
  const fly = async (aircraft, map, extra = {}) => {
    if (map === 'world') {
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
  const shown = () => {
    const el = document.querySelector('.pax-pass.is-shown');
    return el && el.isConnected ? el : null;
  };
  const untilP = async (fn, n = 300, ms = 30) => {
    for (let i = 0; i < n; i++) {
      let v = false;
      try {
        v = fn();
      } catch (e) {
        v = false;
      }
      if (v) return v;
      await wait(ms);
    }
    return false;
  };
  const tapEl = (el) => {
    el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
    el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerType: 'touch' }));
    el.click();
  };
  const passWords = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  /** Board from the pass on screen: BOARD, then the crew has the aeroplane. */
  const boardShown = async (M) => {
    const el = shown();
    const b = el && el.querySelector('[data-pax-pass="board"]');
    if (!b) return false;
    b.click();
    const ok = await untilP(() => M.state().active, 400, 40);
    sim.step(0.5, 1 / 30);
    return !!ok;
  };

  try {
    let M = null;
    if (want('door')) {
      log('the door menu and the pass');
      const Board = await import('../../src/features/jetway/board.js');
      const A = { inB: true, i: 0, who: 'player', b: { st: { number: 4 } }, shape: { cab: { along: () => 2.5, across: () => 0, hw: 2 } } };
      const menuFor = async (id) => {
        await fly(id, 'kestrel', { startAt: undefined });
        Board.hideMenu();
        Board.atDoor(sim, A, { x: sim.aircraft.pos.x, z: sim.aircraft.pos.z });
        const el = Board.menuState().el;
        return el ? [...el.querySelectorAll('button')] : [];
      };
      const sky = await menuFor('skylark');
      r.ok('passenger: door: in a one-pilot type Fly as passenger is greyed, "no passenger cabin"', sky.length === 3 && sky[2].disabled && /no passenger cabin/i.test(sky[2].textContent), sky.map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`).join(' / '));
      const bus = await menuFor('a320');
      r.ok('passenger: door: in an airliner Fly as passenger is live (no more "coming soon")', bus.length === 3 && !bus[2].disabled && /Fly as passenger/.test(bus[2].textContent) && !/coming soon/i.test(Board.menuState().el.textContent), bus.map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`).join(' / '));
      r.ok('passenger: nothing of the passenger seat is fetched before one is chosen', lazy);
      bus[2].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
      const pel = await untilP(shown);
      M = await HOOK.passengerModule();
      const words = passWords(pel);
      const canvas = pel && pel.querySelector('canvas.pp-code');
      let dark = 0;
      if (canvas) {
        const d = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        for (let i = 0; i < d.length; i += 4) if (d[i] < 60) dark++;
      }
      r.ok('passenger: a tap shows the BOARDING PASS: airline, flight, from → to, gate, seat, boarding and departure times', !!pel && /BOARDING PASS/.test(words) && /KES/.test(words) && /GATE/.test(words) && /SEAT/.test(words) && /BOARDS/.test(words) && /DEPARTS/.test(words) && /\d{1,2}:\d{2}/.test(words), words.slice(0, 220));
      r.ok('passenger: the pass has its code drawn (a QR-ish square, dark and light)', dark > 400 && dark < canvas.width * canvas.height * 0.8, `${dark} dark pixels`);
      const pb = pel ? [...pel.querySelectorAll('button')] : [];
      r.ok('passenger: the pass\'s buttons are a thumb\'s size (BOARD, CLOSE)', pb.length === 2 && pb.every((b) => b.getBoundingClientRect().height >= 40), pb.map((b) => `${b.textContent.split(/\s/)[0]} ${b.getBoundingClientRect().height | 0}px`).join(' '));
      const okB = await boardShown(M);
      r.ok('passenger: BOARD takes the seat: the crew has the aeroplane, the pass is put away', okB && M.state().active && !shown() && !!sim.override && sim.riding === sim.aircraft, JSON.stringify({ active: M.state().active, phase: M.state().phase }));

      /* ---- the cabin ---- */
      log('the cabin');
      for (let i = 0; i < 6; i++) sim.step(0.25, 1 / 30);
      let st = M.state();
      const c = st.cabin;
      r.ok('passenger: the cabin is drawn: rows of seats (the narrowbody\'s six abreast), your seat empty, the galley, the signs, two crew', !!c && c.family === 'narrow' && c.abreast === 6 && c.seats >= 120 && c.mySeatEmpty && c.galley && c.crew === 2 && st.frames.cabin > 0, c ? `${c.seats} seats (${c.rows} rows × ${c.abreast}), ${c.seated} seated, ${c.draws} draws, galley ${c.galley}, crew ${c.crew}` : 'no cabin');
      const S = M.__passenger.S;
      const local = sim.camera.position.clone().sub(sim.model.position).applyQuaternion(sim.model.quaternion.clone().invert());
      const cab = S.cabin.cab;
      r.ok('passenger: the camera is in your seat, inside the tube (between the walls, the floor and the ceiling, the front and the back)', Math.abs(local.x) < cab.wallW && local.y > cab.floorY && local.y < cab.ceilingY && local.z > cab.front.z && local.z < cab.rear.z + 0.3, `local ${local.x.toFixed(2)}, ${local.y.toFixed(2)}, ${local.z.toFixed(2)}`);
      const agree = (q) => !!q && q.pass && q.pass === q.card && q.pass === q.banner && q.pass === q.cabin;
      sim.step(0.5, 1 / 30);
      const seats0 = M.state().seats;
      r.ok('passenger: one seat everywhere: the pass, the card, the banner and the seat you sit in agree', agree(seats0), JSON.stringify(seats0));
      // Every seat type: the eye in the cabin, at a seated height, clear of the seat in front; the look round held.
      const CABM = await import('../../src/features/passenger/cabin.js');
      const seatsSeen = [];
      for (const col of [0, 1, 2]) {
        S.cabin.dispose();
        S.cabin = null;
        S.pass.col = col;
        sim.step(0.1, 1 / 30);
        S.yaw = 170;
        S.pitch = -80;
        sim.step(0.1, 1 / 30);
        const cc = S.cabin;
        const lc = sim.camera.position.clone().sub(sim.model.position).applyQuaternion(sim.model.quaternion.clone().invert());
        const ahead = cc.zOf(cc.row - 1) + CABM.SEAT.backZ + 0.075 + (lc.y - cc.y0 - CABM.SEAT.pivot.py) * Math.tan(CABM.SEAT.tilt);
        seatsSeen.push({ kind: cc.kind, up: lc.y - cc.y0, gap: lc.z - ahead, inside: Math.abs(lc.x) < cc.W - 0.25, yaw: S.yaw, pitch: S.pitch });
      }
      r.ok('passenger: window, middle and aisle seats: the eye inside the cabin at a seated height, clear of the seat in front; the look round held (±100°, not down through the seat)', seatsSeen.map((q) => q.kind).join() === 'window,middle,aisle' && seatsSeen.every((q) => q.up > 1.1 && q.up < 1.25 && q.gap > 0.3 && q.inside && Math.abs(q.yaw) <= 100 && q.pitch >= -50),
        seatsSeen.map((q) => `${q.kind}: ${q.up.toFixed(2)} m up, ${q.gap.toFixed(2)} m clear, yaw ${q.yaw}, pitch ${q.pitch}`).join(' · '));
      S.pitch = -6;
      S.yaw = 0;
      sim.step(0.5, 1 / 30);
      const seats1 = M.state().seats;
      r.ok('passenger: moved through the window, middle and aisle seats (the cabin rebuilt each time), the pass, the card and the banner follow every move', agree(seats1) && seats1.moved >= 2, `${seats0.pass} → ${JSON.stringify(seats1)}`);
      r.ok('passenger: the aeroplane\'s own parts inside the cabin are clipped while riding (they covered the floor)', M.__passenger.CLIP.mats.size > 0 && sim.renderer.localClippingEnabled, `${M.__passenger.CLIP.mats.size} materials`);
      const card = st.card;
      const acts = ['view', 'stand', 'left', 'right', 'fwd', 'back', 'skip'];
      const btns = Object.fromEntries(acts.map((a) => [a, card && card.querySelector(`[data-pax-act="${a}"]`)]));
      r.ok('passenger: the passenger card in the HUD\'s right-hand stack, a button for every key (VIEW, STAND UP, ◀ LOOK ▶, ▲ ▼, SKIP)', !!card && card.classList.contains('ps-card') && card.parentNode === (sim.hud.stack && sim.hud.stack.el) && acts.every((a) => !!btns[a]), card ? acts.map((a) => `${a}:${btns[a] ? (btns[a].hidden ? 'hidden' : 'on') : 'none'}`).join(' ') : 'no card');
      const shownBtns = [...card.querySelectorAll('button:not([hidden])')];
      r.ok('passenger: the card\'s buttons are a thumb\'s size', shownBtns.every((b) => b.getBoundingClientRect().height >= 40), shownBtns.map((b) => b.getBoundingClientRect().height | 0).join(' '));
      const px = document.querySelector('.px-panel');
      const pxOn = !!(px && px.isConnected && !px.hidden && getComputedStyle(px).display !== 'none');
      r.ok('passenger: NO passengers rating card on the HUD ("PASSENGERS ★ 4.8 Happy · 34 aboard")', !pxOn && !/★|Happy/.test(card.textContent), px ? `px-panel ${px.hidden ? 'hidden' : 'shown'}` : 'no px-panel');
      const left = document.querySelector('.hud-left');
      r.ok('passenger: the HUD\'s instruments are away (a passenger has none)', document.documentElement.classList.contains('pax-riding') && (!left || getComputedStyle(left).display === 'none'));
      const signs = card.querySelectorAll('.pax-sign.is-lit').length;
      r.ok('passenger: the seat belt and no-smoking signs are lit at the gate (the card and the cabin)', signs === 2 && c.signs.belt && c.signs.smoke, `${signs} lit`);
      // Look round: a drag on the picture.
      const yaw0 = M.state().yaw;
      const cv = sim.renderer.domElement;
      const rect = cv.getBoundingClientRect();
      const x0 = rect.left + rect.width / 2;
      const y0 = rect.top + rect.height / 2;
      cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x0, clientY: y0, pointerId: 7, pointerType: 'touch', button: 0 }));
      window.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x0 + 120, clientY: y0 - 30, pointerId: 7, pointerType: 'touch' }));
      window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: x0 + 120, clientY: y0 - 30, pointerId: 7, pointerType: 'touch' }));
      sim.step(0.1, 1 / 30);
      const yaw1 = M.state().yaw;
      r.ok('passenger: a drag on the picture looks round (mouse or finger)', Math.abs(yaw1 - yaw0) > 20, `yaw ${yaw0.toFixed(0)}° → ${yaw1.toFixed(0)}°`);
      // ◀ LOOK held.
      btns.left.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 8 }));
      sim.step(0.5, 1 / 30);
      btns.left.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 8 }));
      const yaw2 = M.state().yaw;
      r.ok('passenger: ◀ LOOK, held, turns your head', yaw2 > yaw1 + 15, `${yaw1.toFixed(0)}° → ${yaw2.toFixed(0)}°`);
      // Stand up, walk forward, sit down.
      btns.stand.click();
      // (The card is written five times a second.)
      sim.step(0.5, 1 / 30);
      const z0 = M.state().aisleZ;
      const fwdB = card.querySelector('[data-pax-act="fwd"]');
      const standOk = M.state().standing && !fwdB.hidden;
      fwdB.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 9 }));
      sim.step(2, 1 / 30);
      fwdB.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 9 }));
      const z1 = M.state().aisleZ;
      const camStand = sim.camera.position.clone().sub(sim.model.position).applyQuaternion(sim.model.quaternion.clone().invert());
      r.ok('passenger: STAND UP, then ▲ FORWARD walks up the aisle (standing height, in the aisle)', standOk && z1 < z0 - 1 && camStand.y > local.y + 0.3 && Math.abs(camStand.x - S.cabin.aisleX) < 0.05, `standing ${standOk}; z ${z0.toFixed(2)} → ${z1.toFixed(2)}; eye ${camStand.y.toFixed(2)} (seated ${local.y.toFixed(2)})`);
      btns.stand.click();
      sim.step(0.2, 1 / 30);
      r.ok('passenger: SIT DOWN: back in your seat', !M.state().standing && card.querySelector('[data-pax-act="fwd"]').hidden);
      // VIEW: outside and back.
      const f0 = M.state().frames.cabin;
      btns.view.click();
      sim.step(0.5, 1 / 30);
      const f1 = M.state().frames.cabin;
      const out = M.state().view;
      btns.view.click();
      sim.step(0.2, 1 / 30);
      r.ok('passenger: VIEW: the outside view (the game\'s own camera), and back to your seat', out === 'outside' && f1 === f0 && M.state().view === 'seat' && M.state().frames.cabin > f1, `${out}; cabin frames ${f0} → ${f1} → ${M.state().frames.cabin}`);
      // The keys: C and E, as the card says.
      sim.tap('KeyC');
      sim.step(0.1, 1 / 30);
      const kOut = M.state().view;
      sim.tap('KeyC');
      sim.tap('KeyE');
      sim.step(0.1, 1 / 30);
      const kStand = M.state().standing;
      sim.tap('KeyE');
      sim.step(0.1, 1 / 30);
      r.ok('passenger: the keys do the same (C: view, E: stand up / sit down), and no flying key reaches the aeroplane (G)', kOut === 'outside' && kStand && !M.state().standing && (() => {
        const g0 = sim.aircraft.gearDown;
        sim.tap('KeyG');
        sim.step(0.1, 1 / 30);
        return sim.aircraft.gearDown === g0;
      })(), `C ${kOut}, E ${kStand}`);
      // Boarding: the cabin fills; SKIP BOARDING.
      st = M.state();
      const seated0 = st.cabin.seated;
      for (let i = 0; i < 10; i++) sim.step(0.5, 1 / 30);
      const seated1 = M.state().cabin.seated;
      const skipB = card.querySelector('[data-pax-act="skip"]');
      const skipWord = skipB && !skipB.hidden ? skipB.textContent : '';
      skipB.click();
      sim.step(0.5, 1 / 30);
      st = M.state();
      r.ok('passenger: boarding: the cabin fills seat by seat while you sit; SKIP BOARDING fills it at once', seated1 > seated0 && /SKIP BOARDING/.test(skipWord) && st.boarded && st.cabin.seated === st.cabin.aboard, `seated ${seated0} → ${seated1} → ${st.cabin.seated}/${st.cabin.aboard}; phase ${st.phase}`);
      // The pilot's notices, as main.js and aircraft-power.js put them up when the crew starts the engines: held back.
      sim.hud.notify('Starting the engine…', 'info', 2.4);
      sim.hud.notify(`Quick start — ${(await import('../../src/features/aircraft-power.js')).allEngines(2)} coming up`, 'good', 2);
      sim.step(0.1, 1 / 30);
      const toasts = [...document.querySelectorAll('.hud-toasts > *')].map((n) => n.textContent).filter((t) => /engine|quick start/i.test(t));
      const hushed = M.state().hushed;
      r.ok('passenger: the pilot\'s notices are held back while you ride (engines starting, quick start): none on screen', hushed.some((h) => /engine/i.test(h)) && toasts.length === 0 && hushed.some((h) => /both engines/.test(h)), `held back: ${hushed.slice(0, 4).join(' / ')}; on screen: ${toasts.join(' / ') || 'none'}`);
      const ap = document.querySelector('.ap-prompt.on');
      r.ok('passenger: the ground crew\'s prompt is not shown to a passenger', !ap || getComputedStyle(ap).display === 'none');
      M.end(sim, 'left');
      r.ok('passenger: out of the seat: the card gone, the controls free, the HUD back, the clipping off', !M.state().active && !sim.override && !(card && card.parentNode) && !document.documentElement.classList.contains('pax-riding') && sim.riding == null && M.__passenger.CLIP.mats.size === 0);
      // The SYSTEMS panel's way in.
      const AP = await import('../../src/features/aircraft-power.js');
      const panel = await AP.panelModule();
      await AP.openPanel(sim);
      sim.step(0.2, 1 / 30);
      const sb = panel.panelEls().root && panel.panelEls().root.querySelector('[data-act="sysPassenger"]');
      r.ok('passenger: the SYSTEMS panel has FLY AS PASSENGER (the Free Flight way in), live on the ground in an airliner', !!sb && sb.getAttribute('aria-disabled') === 'false', sb ? sb.textContent : 'none');
      if (sb) sb.click();
      await untilP(() => M.state().active, 200, 30);
      r.ok('passenger: and it seats you, a pass made for this flight', M.state().active && !!M.state().pass, JSON.stringify(M.state().pass));
      M.end(sim, 'left');
    }

    if (want('gate')) {
      log('from the gate');
      await fly('skylark', 'kestrel', { startAt: undefined });
      M = await HOOK.passengerModule();
      const Board = await import('../../src/features/jetway/board.js');
      const parked = (sim.apron && sim.apron.parked) || [];
      const p = parked.find((q) => q.stand && q.tg && q.tg.info && HOOK.hasSeats({ class: 'airliner', id: q.tg.info.typeId }) && q.stand.parked === q.tg);
      if (!p) r.ok('passenger: gate: (no airliner parked at a gate on this tier)', true);
      else {
        const st = p.stand;
        const typeId = p.tg.info.typeId;
        const A = { who: 'parked', b: (sim.apron.bridges || []).find((q) => q.st === st) || { st } };
        const said = Board.board(sim, A, 'passenger');
        const pel = await untilP(shown);
        const words = passWords(pel);
        r.ok('passenger: gate: the door\'s way in shows the pass for that gate', !said && !!pel && new RegExp(`GATE\\s*${st.number}(?!\\d)`).test(words), `${said || ''} ${words.slice(0, 160)}`);
        const ok = await boardShown(M);
        const ac = sim.aircraft;
        r.ok('passenger: gate: BOARD: in that aeroplane at that stand, the crew flying', ok && sim.aircraftType.id === typeId && Math.hypot(ac.pos.x - p.tg.ox, ac.pos.z - p.tg.oz) < 3, `${sim.aircraftType.id}/${typeId}; ${Math.hypot(ac.pos.x - p.tg.ox, ac.pos.z - p.tg.oz).toFixed(1)} m`);
        M.end(sim, 'left');
      }
    }

    if (want('board')) {
      log('from the departures board');
      const PL = await import('../../src/features/terminal/plan.js');
      const IA = await import('../../src/features/interact.js');
      await fly('skylark', 'kestrel', { startAt: undefined });
      M = await HOOK.passengerModule();
      sim.tap('KeyO');
      for (let i = 0; i < 40; i++) sim.update(1 / 60);
      const P = PL.planInterior(sim.apron.lay);
      const W = (u, b) => PL.toWorld(P, u, b);
      const head = (u, b, du, db) => {
        const a = W(u, b);
        const c = W(u + du, b + db);
        return (Math.atan2(c.x - a.x, -(c.z - a.z)) * 180) / Math.PI;
      };
      const d = P.land[0];
      const out = W(d.u, P.D + 3);
      OF.place(out.x, out.z, head(d.u, P.D + 3, 0, -1));
      OF.setCamera(head(d.u, P.D + 3, 0, -1), -6);
      for (let i = 0; i < 900 && !sim.walkIn.state().open; i++) {
        sim.update(1 / 60);
        await wait(0);
      }
      const I = sim.walkIn.inside;
      const A = I && I.acts;
      if (!A) r.ok('passenger: board: the terminal opened', false);
      else {
        const e = P.stairs[0];
        const at = W(e.u1 + 4.5, P.walkB0 + 1.5);
        OF.place(at.x, at.z, head(e.u1 + 4.5, P.walkB0 + 1.5, 0, 1));
        // Upstairs: the floor under the feet is the one they are on (terminal-acts.browser.js).
        OF.walker.y = I.e + PL.UP + PL.FLOOR;
        OF.setCamera(head(e.u1 + 4.5, P.walkB0 + 1.5, 0, 1), -8);
        for (let i = 0; i < 6; i++) sim.update(1 / 60);
        const f = IA.focus();
        if (f && f.id === 'terminal:board') {
          sim.tap('KeyE');
          for (let i = 0; i < 2; i++) sim.update(1 / 60);
        }
        await untilP(() => A.menu, 60, 20);
        const rows = A.menuRows || [];
        const pbtn = A.menu && A.menu.querySelector('button[data-seat="passenger"]:not([disabled])');
        r.ok('passenger: board: every flight has Fly as passenger (no "coming soon")', !!A.menu && rows.length >= 1 && A.menu.querySelectorAll('button[data-seat="passenger"]').length === rows.length && !/coming soon/i.test(A.menu.textContent), `${rows.length} flights`);
        if (pbtn) {
          const row = rows[Number(pbtn.dataset.i)];
          const rowType = row.stand.parked.info.typeId;
          pbtn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
          const pel = await untilP(shown);
          const words = passWords(pel);
          r.ok('passenger: board: the pass keeps the board\'s flight, its gate and where it is going', !!pel && words.includes(row.flight) && words.includes(row.to) && new RegExp(`GATE\\s*${row.gate}(?!\\d)`).test(words), `${row.flight} gate ${row.gate} to ${row.to} — ${words.slice(0, 140)}`);
          const ok = await boardShown(M);
          r.ok('passenger: board: BOARD seats you in that flight\'s aeroplane', ok && !OF.active && sim.aircraftType.id === rowType, `${sim.aircraftType && sim.aircraftType.id}/${rowType}`);
          M.end(sim, 'left');
        }
      }
    }

    if (want('plane')) {
      log('from the plane (a walk-up)');
      const IA = await import('../../src/features/interact.js');
      const RD = await import('../../src/features/rides.js');
      await fly('skylark', 'kestrel', { startAt: undefined });
      M = await HOOK.passengerModule();
      sim.tap('KeyO');
      for (let i = 0; i < 40; i++) sim.update(1 / 60);
      const parked = (sim.apron && sim.apron.parked) || [];
      // A type you own, as every ride (rides.js owned): the test owns them all for a moment.
      const unl = sim.prog.unlocked.slice();
      for (const p of parked) if (p.tg && p.tg.info && !sim.prog.unlocked.includes(p.tg.info.typeId)) sim.prog.unlocked.push(p.tg.info.typeId);
      let cand = null;
      let spot = null;
      for (const p of parked) {
        if (!p.tg || !p.tg.info || !HOOK.hasSeats({ class: 'airliner', id: p.tg.info.typeId }) || !RD.owned(sim, { id: p.tg.info.typeId })) continue;
        for (let rr = 4; rr < 40 && !cand; rr += 1.5) {
          for (let a = 0; a < 360 && !cand; a += 15) {
            const w = { x: p.tg.ox + Math.sin((a * Math.PI) / 180) * rr, z: p.tg.oz - Math.cos((a * Math.PI) / 180) * rr, heading: 0 };
            OF.place(w.x, w.z, 0);
            const list = IA.gather(sim, OF.walker) || [];
            const c = list.find((q) => q && /^copilot:/.test(q.id));
            if (c) {
              cand = c;
              spot = w;
            }
          }
        }
        if (cand) break;
      }
      if (!cand) {
        sim.prog.unlocked.length = 0;
        sim.prog.unlocked.push(...unl);
        r.ok('passenger: plane: a parked airliner to walk up to', false, `${parked.length} parked`);
      }
      else {
        r.ok('passenger: plane: beside a parked airliner, E says Board — pilot, co-pilot or passenger', /pilot, co-pilot or passenger/.test(cand.label), cand.label);
        cand.run(sim);
        const menu = await untilP(() => RD.seatsMenu(), 60, 20);
        const bs = menu ? [...menu.querySelectorAll('button')] : [];
        r.ok('passenger: plane: the menu: Fly as pilot, Fly as co-pilot, Fly as passenger (thumb-sized)', bs.length === 4 && /Fly as pilot/.test(bs[0].textContent) && /co-pilot/.test(bs[1].textContent) && /Fly as passenger/.test(bs[2].textContent) && !bs[2].disabled && bs.every((b) => b.getBoundingClientRect().height >= 44), bs.map((b) => b.textContent).join(' / '));
        const typeId = cand.id.split(':')[1];
        bs[2].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
        await untilP(shown);
        // A slow device: the new type's drawing takes its whole 1.2 s. (The seat used to be taken meanwhile, in an aeroplane still on the runway.)
        const warm = sim.awaitModelWarm;
        sim.awaitModelWarm = async function slowWarm() {
          await wait(1200);
          return warm.call(this);
        };
        const ok = await boardShown(M);
        sim.awaitModelWarm = warm;
        sim.prog.unlocked.length = 0;
        sim.prog.unlocked.push(...unl);
        r.ok('passenger: plane: BOARD seats you in that aeroplane where it stands', ok && sim.aircraftType.id === typeId && Math.hypot(sim.aircraft.pos.x - spot.x, sim.aircraft.pos.z - spot.z) < 60, `${sim.aircraftType && sim.aircraftType.id}/${typeId}; boarded ${ok}; ${Math.round(Math.hypot(sim.aircraft.pos.x - spot.x, sim.aircraft.pos.z - spot.z))} m from where you stood; ${M.state().ended || ''} ${JSON.stringify(M.state().pass)}`);
        M.end(sim, 'left');
      }
    }

    if (want('trip') || want('world')) {
      for (const map of ['kestrel', 'world']) {
        if (!want(map === 'kestrel' ? 'trip' : 'world')) continue;
        log(`a whole trip from ${map}`);
        if (sim.state !== 'menu') sim.quitToMenu('main');
        await fly('a320', map);
        M = await HOOK.passengerModule();
        const okStart = await HOOK.flyAsPassenger(sim, { from: 'test' });
        const S = M.__passenger.S;
        const pass0 = M.state().pass;
        const hist0 = M.state().history.length;
        const card = M.state().card;
        // Skip boarding by the card's button.
        sim.step(1, 1 / 30);
        card.querySelector('[data-pax-act="skip"]').click();
        const beltAt = {};
        const times = {};
        let t = 0;
        let crashed = false;
        let skipped = false;
        let maxAlt = 0;
        sim.renderer.render = () => {};
        const T0 = performance.now();
        try {
          while (t < 1800) {
            if (S.hopping) {
              await wait(100);
              continue;
            }
            sim.step(0.5, 1 / 30);
            t += 0.5;
            const st = M.state();
            if (st.phase && times[st.phase] == null) {
              times[st.phase] = t;
              beltAt[st.phase] = st.cabin ? st.cabin.signs.belt : null;
            }
            maxAlt = Math.max(maxAlt, sim.aircraft.readouts().altFt);
            if (st.phase === 'cruise' && !skipped && t - times.cruise >= (map === 'kestrel' ? 4 : 0)) {
              skipped = true;
              sim.tap('Digit4');
            }
            if (sim.aircraft.crashed) {
              crashed = true;
              break;
            }
            if (!st.active && !S.hopping) break;
            if (t % 10 === 0) await wait(0);
          }
        } finally {
          sim.renderer.render = realRender;
        }
        // Off the aeroplane: the walk-in and the bridge are built a few frames at a time.
        for (let i = 0; i < 100 && OF.active && M.state().deboard !== 'bridge'; i++) {
          sim.step(0.25, 1 / 30);
          await wait(80);
        }
        const st = M.state();
        const seen = st.seen;
        const P = await import('../../src/features/passenger/plan.js');
        const missing = P.PHASES.filter((p) => !seen.includes(p));
        r.ok(`passenger: ${map}: the crew flies the whole trip, every phase in order: boarding → pushback → taxi → take-off → climb → cruise → descent → approach → landing → taxi-in → arrived`, okStart && !crashed && missing.length === 0 && P.sequenceProblem(seen) === '' && st.ended === 'arrived',
          `${t}s game, ${Math.round((performance.now() - T0) / 1000)}s real; ${crashed ? `CRASHED (${sim.aircraft.crashReason}); ` : ''}ended ${st.ended}; seen ${seen.join('>')}; missing ${missing.join(',') || 'none'}; ${st.hopErr ? `hop: ${st.hopErr}; ` : ''}max ${Math.round(maxAlt)} ft; log ${st.log.slice(-6).join(' | ')}`);
        if (map === 'kestrel') r.ok('passenger: kestrel: SKIP TO DESCENT in the cruise: the crossing to the destination map, landed there', st.hopped && T.MAP.id === pass0.toId && skipped, `${pass0.from} → ${pass0.to} (${pass0.toId}); now on ${T.MAP.id}; hopped ${st.hopped}`);
        else r.ok('passenger: world: a real leg (40 km or more); SKIP TO DESCENT on along the route; landed at the destination field', skipped && st.skipMoved >= 1 && Math.hypot(sim.aircraft.pos.x - 0, sim.aircraft.pos.z - 0) > 30000, `${pass0.from} → ${pass0.to}; skips ${st.skips}, moved on ${st.skipMoved}; ${Math.round(Math.hypot(sim.aircraft.pos.x, sim.aircraft.pos.z) / 1000)} km from Haven`);
        r.ok(`passenger: ${map}: the seat belt sign: on for the taxi and take-off, off in the cruise, on for the descent and landing`, beltAt.taxi === true && beltAt.takeoff === true && beltAt.cruise === false && (beltAt.descent === true || beltAt.approach === true) && beltAt.landing === true, JSON.stringify(beltAt));
        r.ok(`passenger: ${map}: the cabin's announcements as subtitles (welcome, take-off, cruise, descent, landing, arrival), the tower unheard`, st.pa.length >= 6 && st.pa.some((l) => /cruising altitude/.test(l)) && st.pa.some((l) => /descent/.test(l)) && st.atcHeard >= 1, `${st.pa.length} lines; tower calls kept quiet ${st.atcHeard}; last "${st.pa[st.pa.length - 1]}"`);
        const nel = await untilP(shown, 100, 30);
        const words = passWords(nel);
        const opts = st.options || M.state().options || [];
        r.ok(`passenger: ${map}: off the aeroplane — by the jet bridge into the terminal where one is on the door (${st.deboard || 'none'}${st.deboardBridge ? ', a bridge' : ', no bridge'})`, OF.active && (st.deboard === 'bridge' || (!st.deboardBridge && st.deboard === 'apron')), JSON.stringify({ deboard: st.deboard, bridge: st.deboardBridge, jet: sim.jetway && sim.jetway.state ? sim.jetway.state().inside : null }));
        r.ok(`passenger: ${map}: at the gate, the pass again: RETURN, NEXT, CONNECTING`, OF.active && !!nel && /RETURN FLIGHT/.test(words) && /NEXT FLIGHT/.test(words) && /CONNECTING FLIGHT/.test(words) && ['return', 'next', 'connecting'].every((k) => opts.some((o) => o.kind === k)), `on foot ${OF.active}; ${words.slice(0, 200)}`);
        r.ok(`passenger: ${map}: the trip is in the history`, M.state().history.length === hist0 + 1 && M.state().history[0].flight === pass0.flight, JSON.stringify(M.state().history[0]));
        // RETURN: its pass, then BOARD — a new flight from here, back.
        const ri = opts.findIndex((o) => o.kind === 'return');
        const rb = nel && nel.querySelector(`[data-pax-pass="opt:${ri}"]`);
        if (rb) rb.click();
        const rel = await untilP(() => (shown() && /BOARDING PASS/.test(shown().textContent) ? shown() : null), 100, 30);
        const rw = passWords(rel);
        r.ok(`passenger: ${map}: RETURN shows its pass (from here, back to ${pass0.from}), with BACK to the list`, !!rel && rw.indexOf(pass0.to) < rw.indexOf(pass0.from) && !!rel.querySelector('[data-pax-pass="back"]'), rw.slice(0, 160));
        if (map === 'kestrel' && rel) {
          rel.querySelector('[data-pax-pass="board"]').click();
          const back = await untilP(() => M.state().active, 1500, 60);
          r.ok('passenger: kestrel: BOARD the return: a new flight at a gate here, seated, going back', !!back && M.state().pass.from === pass0.to && M.state().pass.to === pass0.from && sim.aircraft.onGround, JSON.stringify(M.state().pass));
          M.end(sim, 'left');
        }
        if (shown()) (await import('../../src/features/passenger/ui.js')).hidePass();
      }
    }

    if (want('frame')) {
      log('frame time in the cabin');
      const qualityWas = sim.settings.quality;
      const out = {};
      for (const q of ['low', 'high']) {
        if (sim.state !== 'menu') sim.quitToMenu('main');
        if (sim.settings.quality !== q) sim.applySetting('quality', q);
        await wait(500);
        await fly(cfg.frameAc || 'a320', 'kestrel');
        M = await HOOK.passengerModule();
        await HOOK.flyAsPassenger(sim, { from: 'test' });
        M.__passenger.S.boardT = 999;
        for (let i = 0; i < 60; i++) {
          sim.update(1 / 60);
          sim.renderFrame();
          if (i % 20 === 19) await wait(0);
        }
        const times = [];
        for (let i = 0; i < 180; i++) {
          const t0 = performance.now();
          sim.update(1 / 60);
          sim.renderFrame();
          times.push(performance.now() - t0);
          if (i % 30 === 29) await wait(0);
        }
        times.sort((a, b) => a - b);
        out[q] = { median: times[90], p95: times[171], cabin: M.state().frames.cabin, low: M.state().cabin.low, tris: M.state().cabin.tris };
        // The same frames from the outside view, for comparison.
        M.__passenger.toggleView(sim);
        const outT = [];
        for (let i = 0; i < 180; i++) {
          const t0 = performance.now();
          sim.update(1 / 60);
          sim.renderFrame();
          outT.push(performance.now() - t0);
          if (i % 30 === 29) await wait(0);
        }
        outT.sort((a, b) => a - b);
        out[q].outside = outT[90];
        M.end(sim, 'left');
      }
      if (sim.settings.quality !== qualityWas) sim.applySetting('quality', qualityWas);
      r.ok('passenger: frame time in the cabin, Low (plain cabin) and High (update + render, ms)', out.low.cabin > 0 && out.high.cabin > 0 && out.low.low === true && out.high.low === false, Object.entries(out).map(([q, v]) => `${q}: cabin ${v.median.toFixed(1)} ms median / ${v.p95.toFixed(1)} p95 (outside view ${v.outside.toFixed(1)} median; cabin ${Math.round(v.tris / 1000)}k tris)`).join(' · '));
    }
    r.ok('passenger: no errors on the console', errors.length === 0, errors.slice(0, 4).join(' || '));
  } finally {
    window.removeEventListener('error', onErr);
    console.error = origCE;
    sim.renderer.render = realRender;
    sim.autoPauseOnHide = origAuto;
  }
  return r;
}
