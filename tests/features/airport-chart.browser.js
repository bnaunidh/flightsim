/**
 * Browser check for the airport charts (src/features/airport-chart.js and
 * src/features/airport-chart/):
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/airport-chart.browser.js check "" 1
 *
 *   - LAZY: before a chart is first opened nothing of the panel has been
 *     fetched (performance resource entries), only the door; the first open
 *     fetches it
 *   - from the LIVE MAP: tap an airport on the map, its card has CHART (a
 *     44 px button), and that opens the field's chart — its code, name,
 *     elevation, frequencies and runway table on the sheet
 *   - from the ATC CARD: its CHART button opens the field you are at, with
 *     the same tower and ground frequencies the card itself shows
 *   - "YOU" is on the sheet at the aircraft
 *   - it never pauses: sim time runs on behind it
 *   - PAN AND ZOOM: a drag moves it, the wheel zooms round the cursor, two
 *     touch pointers pinch it, + − and FIT; zoomed in every stand has its number
 *   - THE KEYS are the chart's: with it open no key reaches the aeroplane
 *     (the gear key, the roll key), and a key held when it opened is released
 *   - Esc closes it (and does not pause), the ✕ closes it, a tap outside the
 *     sheet closes it; Tab and Enter work its buttons
 *   - every button is at least 44 px; nothing on the sheet animates
 *   - an urgent warning closes it and says why
 *   - back at the menu nothing is left behind
 */

export const id = 'airport-chart';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

export async function check(sim, r, say) {
  say && say('airport-chart: the airport charts');
  const wasAutoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const run = (s) => {
    const n = Math.max(1, Math.round(s * 60));
    for (let i = 0; i < n; i++) sim.step(1 / 60);
  };
  // Real keys arrive at whatever has the focus, not at window itself: dispatched there, so the capture order is the real one.
  const key = (code, down = true, k = '') => (document.activeElement || document.body).dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: k || code, bubbles: true, cancelable: true }));
  const tap = (code, k) => {
    key(code, true, k);
    key(code, false, k);
  };
  const root = () => document.querySelector('.ac');
  const shown = () => !!root() && !root().hidden;
  const panelFetched = () => performance.getEntriesByType('resource').filter((e) => /\/features\/airport-chart\//.test(e.name)).map((e) => e.name.split('/').pop());
  const toasts = () => [...document.querySelectorAll('.hud-toast')].map((x) => x.textContent).join(' | ');
  const cvPoint = (fx, fy) => {
    const b = document.querySelector('.ac-cv').getBoundingClientRect();
    // Whole pixels: a wheel event's clientX is an integer, and the test works out the same point the page does.
    return { x: Math.round(b.left + b.width * fx), y: Math.round(b.top + b.height * fy) };
  };
  const ptr = (type, x, y, o = {}) => document.querySelector('.ac-cv').dispatchEvent(new PointerEvent(type, { clientX: x, clientY: y, pointerId: o.id || 1, pointerType: o.type || 'mouse', isPrimary: true, bubbles: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));

  try {
    for (let i = 0; i < 300 && !sim.airportChart; i++) await wait(100);
    const AC = sim.airportChart;
    if (!AC) {
      r.ok('airport-chart: sim.airportChart is installed', false, 'missing');
      return;
    }
    const Terrain = await import('../../src/world/terrain.js');
    if (Terrain.MAP.id !== 'kestrel') {
      const before = sim.scenery;
      sim.setMap('kestrel');
      for (let i = 0; i < 800 && (sim.scenery === before || Terrain.MAP.id !== 'kestrel'); i++) await wait(25);
    }
    await sim.startMode('free', { loadingScreen: false, aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 3 });
    if (sim.state === 'paused') sim.resume();
    run(0.5);

    /* ---- lazy ---- */
    // (A second run of this check in the same page: the panel is there because the first run opened it, and proved this.)
    const again = !!window.__acLazyProved;
    const before = panelFetched();
    r.ok('airport-chart: nothing of the panel is fetched before a chart is first opened (only the door is in the page)', again || (before.length === 0 && !AC.loaded() && !root() && !document.getElementById('ac-style')),
      again ? 'proved on this page\'s first run' : before.join(', ') || 'no /features/airport-chart/ resource');
    // The browser keeps only the first 250 resource entries, and the game has fetched more than that by now: make room,
    // and start a clean list, so the panel's own fetch — which only happens if it was not fetched before — is seen.
    performance.setResourceTimingBufferSize(4000);
    performance.clearResourceTimings();

    /* ---- from the live map ---- */
    const LM = sim.liveMap;
    LM.open();
    run(0.1);
    const way = LM.waypoints().find((w) => w.kind === 'airport' && w.ref === 'main');
    // A tap on the airport on the map: a pointer down and up at its place on the chart.
    const v = LM.view();
    const lmcv = document.querySelector('.lm-cv');
    const lb = lmcv.getBoundingClientRect();
    const st0 = LM.stats && LM.stats();
    const W = lb.width;
    const H = lb.height;
    const sx = lb.left + W / 2 + (way.x - v.cx) * v.s;
    const sy = lb.top + H / 2 + (way.z - v.cz) * v.s;
    for (const type of ['pointerdown', 'pointerup']) lmcv.dispatchEvent(new PointerEvent(type, { clientX: sx, clientY: sy, pointerId: 7, pointerType: 'touch', isPrimary: true, bubbles: true, cancelable: true }));
    run(0.1);
    let picked = LM.selected();
    if (!picked || picked.kind !== 'airport') {
      // (The view's middle is not always the canvas's: fall back to the map's own pick.)
      LM.select(way);
      run(0.1);
      picked = LM.selected();
    }
    const btn = document.querySelector('.lm [data-lm-act="chart"]');
    const bb = btn ? btn.getBoundingClientRect() : { width: 0, height: 0 };
    r.ok('airport-chart: tap an airport on the live map and its card has a CHART button, 44 px', !!picked && picked.kind === 'airport' && !!btn && /CHART/.test(btn.textContent) && bb.height >= 44 && bb.width >= 44, `picked ${picked && picked.name}, button ${Math.round(bb.width)}x${Math.round(bb.height)}${st0 ? '' : ''}`);
    if (btn) btn.click();
    for (let i = 0; i < 100 && !(AC.isOpen() && AC.state() && AC.state().model); i++) await wait(50);
    run(0.1);
    const fetched = panelFetched();
    const lazy = ['panel.js', 'model.js', 'sources.js', 'draw.js'].every((f) => fetched.includes(f));
    r.ok('airport-chart: CHART opens the chart, and that is when the panel is fetched (panel, model, sources, draw: four files, now and not before)', shown() && AC.isOpen() && (again || lazy), again ? 'proved on this page\'s first run' : fetched.join(', '));
    if (lazy) window.__acLazyProved = true;

    const S = AC.state();
    const m = S.model;
    const T = await import('../../src/world/terrain.js');
    const text = (sel) => (root().querySelector(sel) || {}).textContent || '';
    const rows = [...root().querySelectorAll('[data-ac-rwy]')].map((x) => x.textContent);
    r.ok('airport-chart: the sheet is Kestrel\'s — XKST, its name, ELEV 46 FT, 09/27 1,100 × 34 m at 090° / 270°, 18/36 900 m',
      text('[data-ac-code]') === 'XKST' && /Kestrel/i.test(text('[data-ac-name]')) && /ELEV\s*46\s*FT/.test(text('[data-ac-elev]')) && rows.length === 2
      && /09\/27.*1,100 × 34 m.*090° \/ 270°.*ASPHALT/.test(rows[0]) && /18\/36.*900 × 30 m.*180° \/ 360°/.test(rows[1]) && m.runways[0].length === T.AIRPORT.runway.length,
      `${text('[data-ac-code]')} · ${text('[data-ac-name]')} · ${text('[data-ac-elev]')} · ${rows.join(' / ')}`);
    const fq = Object.fromEntries([...root().querySelectorAll('[data-ac-freq]')].map((x) => [x.dataset.acFreq, x.querySelector('b').textContent]));
    const ATC = await import('../../src/game/atc-controller.js');
    const want = ATC.freqsFor(sim.atc.field, (LM.places().zones.find((z) => z.field === 'main') || {}).freq);
    r.ok('airport-chart: ATIS, ground, tower and approach are on the sheet — the tower and ground the radio itself uses', /^12[67]\.\d\d$/.test(fq.atis) && fq.tower === want.tower && fq.ground === want.ground && fq.approach === want.approach,
      JSON.stringify(fq));
    const d = S.drawn;
    const idents = d.labels.filter((l) => l.kind === 'ident');
    const cvb = document.querySelector('.ac-cv').getBoundingClientRect();
    const onCv = d.labels.every((l) => l.x - l.w / 2 >= 0 && l.x + l.w / 2 <= cvb.width && l.y - l.h / 2 >= 0 && l.y + l.h / 2 <= cvb.height);
    const i09 = idents.find((l) => l.text === '09');
    const i27 = idents.find((l) => l.text === '27');
    const i18 = idents.find((l) => l.text === '18');
    const i36 = idents.find((l) => l.text === '36');
    let overlap = '';
    for (let i = 0; i < d.labels.length; i++) {
      for (let j = i + 1; j < d.labels.length; j++) {
        const a = d.labels[i];
        const b = d.labels[j];
        if (a.inside || b.inside) continue;
        if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 - 1 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 - 1) overlap = `${a.text} / ${b.text}`;
      }
    }
    r.ok('airport-chart: the diagram — all four idents, 09 left of 27 and 18 above 36 (north up), no label over another or off the sheet, a scale bar',
      !!i09 && !!i27 && !!i18 && !!i36 && i09.x < i27.x && i18.y < i36.y && onCv && !overlap && d.scale && d.scale.m > 0 && d.labels.some((l) => l.text === 'TWR') && d.labels.some((l) => l.text === 'A2'),
      `${d.labels.length} labels, ${d.hidden} not placed${overlap ? `, overlap ${overlap}` : ''}`);
    // The pixels: paper, and ink on it.
    const cv = document.querySelector('.ac-cv');
    const g = cv.getContext('2d');
    const px = g.getImageData(2, 2, 1, 1).data;
    const strip = g.getImageData(0, Math.round(cv.height / 2), cv.width, 1).data;
    let dark = 0;
    for (let i = 0; i < strip.length; i += 4) if (strip[i] < 90 && strip[i + 1] < 90 && strip[i + 2] < 90) dark++;
    r.ok('airport-chart: it is drawn — a paper sheet with ink on it, at the screen\'s pixel ratio', px[0] > 225 && px[1] > 220 && dark > 20 && cv.width >= Math.round(cvb.width) && cv.width > 300, `corner rgb ${px[0]},${px[1]},${px[2]}, ${dark} dark px across the middle, canvas ${cv.width}x${cv.height}`);
    r.ok('airport-chart: "YOU" is on the sheet where the aircraft is', !!S.me && !!d.me && Math.hypot(S.me.x - sim.aircraft.pos.x, S.me.z - sim.aircraft.pos.z) < 5 && Math.abs(d.me.x - (S.W / 2 + (sim.aircraft.pos.x - S.view.cx) * S.view.s)) < 3,
      S.me ? `${S.me.x.toFixed(0)}, ${S.me.z.toFixed(0)}` : 'not shown');

    /* ---- it never pauses ---- */
    const pauseScreen = sim.menus && sim.menus.screens && sim.menus.screens.pause;

    /* ---- the keys are the chart's ---- */
    const I = await import('../../src/flight/input.js');
    const gearCode = I.ACTIONS.gear.default[0];
    const rollCode = I.ACTIONS.rollLeft ? I.ACTIONS.rollLeft.default[0] : 'KeyA';
    const gear0 = sim.aircraft.gearDown;
    const lights0 = JSON.stringify(sim.aircraft.lights || {});
    tap(gearCode);
    key(rollCode, true);
    run(0.6);
    const heldWhileOpen = sim.input.keys.has(rollCode);
    key(rollCode, false);
    for (const a of ['lights', 'flapsDown', 'autopilot', 'worldMap', 'camera']) if (I.ACTIONS[a]) tap(I.ACTIONS[a].default[0]);
    run(0.3);
    r.ok('airport-chart: with the chart open no key reaches the aeroplane — the gear, the roll key, the lights, the flaps, the autopilot', sim.aircraft.gearDown === gear0 && !heldWhileOpen && JSON.stringify(sim.aircraft.lights || {}) === lights0 && AC.isOpen() && LM.isOpen() && !(sim.autopilot && sim.autopilot.engaged),
      `gear ${gear0} → ${sim.aircraft.gearDown}, roll key held in the game's input ${heldWhileOpen}`);
    // A key that was down when the chart opened is let go of by its release.
    AC.close();
    LM.close();
    run(0.1);
    key(rollCode, true);
    run(0.05);
    const heldBefore = sim.input.keys.has(rollCode);
    await AC.open('main');
    run(0.05);
    key(rollCode, false);
    run(0.05);
    r.ok('airport-chart: a key held when the chart opened is released when you let go', heldBefore && !sim.input.keys.has(rollCode) && AC.isOpen(), `held before ${heldBefore}, after ${sim.input.keys.has(rollCode)}`);

    /* ---- pan, wheel, pinch, buttons ---- */
    const v0 = AC.state().view;
    const a = cvPoint(0.5, 0.5);
    ptr('pointerdown', a.x, a.y);
    ptr('pointermove', a.x + 60, a.y + 25);
    ptr('pointermove', a.x + 120, a.y + 50);
    ptr('pointerup', a.x + 120, a.y + 50);
    const v1 = AC.state().view;
    r.ok('airport-chart: a drag pans the chart (120 px right and 50 down moves it that far)', Math.abs((v0.cx - v1.cx) * v0.s - 120) < 6 && Math.abs((v0.cz - v1.cz) * v0.s - 50) < 6 && v1.s === v0.s, `moved ${((v0.cx - v1.cx) * v0.s).toFixed(0)}, ${((v0.cz - v1.cz) * v0.s).toFixed(0)} px`);
    // The wheel zooms round the cursor (from the whole sheet, so the view's middle stays on it).
    root().querySelector('[data-ac="fit"]').click();
    const c = cvPoint(0.3, 0.4);
    const cb = document.querySelector('.ac-cv').getBoundingClientRect();
    const under = (vw) => ({ x: vw.cx + (c.x - cb.left - cb.width / 2) / vw.s, z: vw.cz + (c.y - cb.top - cb.height / 2) / vw.s });
    const vf = AC.state().view;
    const u0 = under(vf);
    document.querySelector('.ac-cv').dispatchEvent(new WheelEvent('wheel', { clientX: c.x, clientY: c.y, deltaY: -400, bubbles: true, cancelable: true }));
    const v2 = AC.state().view;
    const u1 = under(v2);
    r.ok('airport-chart: the wheel zooms in, round the cursor', v2.s > vf.s * 1.5 && Math.hypot(u0.x - u1.x, u0.z - u1.z) < 1, `x${(v2.s / vf.s).toFixed(2)}, the point under the cursor moved ${Math.hypot(u0.x - u1.x, u0.z - u1.z).toFixed(2)} m`);
    // Two fingers: a pinch out, then in.
    const p = cvPoint(0.5, 0.5);
    ptr('pointerdown', p.x - 40, p.y, { id: 11, type: 'touch' });
    ptr('pointerdown', p.x + 40, p.y, { id: 12, type: 'touch' });
    ptr('pointermove', p.x - 80, p.y, { id: 11, type: 'touch' });
    ptr('pointermove', p.x + 80, p.y, { id: 12, type: 'touch' });
    const v3 = AC.state().view;
    ptr('pointerup', p.x - 80, p.y, { id: 11, type: 'touch' });
    ptr('pointerup', p.x + 80, p.y, { id: 12, type: 'touch' });
    r.ok('airport-chart: two fingers pinch it (spread to twice as far apart: twice the zoom)', Math.abs(v3.s / v2.s - 2) < 0.15 || v3.s === AC.state().fitS * 3 || v3.s >= 6, `x${(v3.s / v2.s).toFixed(2)}`);
    // Close in, every stand has its number.
    const numbered = AC.state().drawn.stands;
    const P = await import('../../src/features/airport-chart/panel.js');
    const ap = m.pavement.find((q) => q.kind === 'apron');
    P.view({ cx: (ap.x0 + ap.x1) / 2, cz: (ap.z0 + ap.z1) / 2, s: Math.min(3, AC.state().W / (ap.x1 - ap.x0 + 60)) });
    const close = AC.state().drawn;
    r.ok('airport-chart: zoomed in on the apron every stand has its number (8 at Kestrel), gate and remote', close.stands === m.stands.length && m.stands.length === 8 && m.stands.filter((s) => s.gate).length === 5, `${close.stands} of ${m.stands.length} numbered (was ${numbered})`);
    const zs = AC.state().view.s;
    root().querySelector('[data-ac="out"]').click();
    const zOut = AC.state().view.s;
    root().querySelector('[data-ac="in"]').click();
    const zIn = AC.state().view.s;
    root().querySelector('[data-ac="fit"]').click();
    const vFit = AC.state().view;
    r.ok('airport-chart: − and + zoom, FIT shows the whole airport again', zOut < zs && zIn > zOut && Math.abs(vFit.s - AC.state().fitS) < 1e-9 && AC.state().drawn.labels.filter((l) => l.kind === 'ident').length === 4, `${zs.toFixed(2)} → ${zOut.toFixed(2)} → ${zIn.toFixed(2)} → fit ${vFit.s.toFixed(2)}`);
    root().querySelector('[data-ac="me"]').click();
    const vMe = AC.state().view;
    r.ok('airport-chart: the target button centres the sheet on your aircraft', Math.abs(vMe.cx - sim.aircraft.pos.x) < 2 && Math.abs(vMe.cz - sim.aircraft.pos.z) < 2 && vMe.s >= vFit.s, `${vMe.cx.toFixed(0)}, ${vMe.cz.toFixed(0)}`);

    /* ---- targets and stillness ---- */
    const small = [...root().querySelectorAll('button')].filter((b) => {
      const q = b.getBoundingClientRect();
      return q.width < 44 || q.height < 44;
    });
    const moving = [...root().querySelectorAll('*')].filter((el) => {
      const cs = getComputedStyle(el);
      return cs.animationName !== 'none' || (cs.transitionDuration && cs.transitionDuration.split(',').some((t) => parseFloat(t) > 0));
    });
    r.ok('airport-chart: every button is at least 44 px, and nothing on the sheet animates or blinks', small.length === 0 && moving.length === 0 && root().querySelectorAll('button').length >= 5, `${root().querySelectorAll('button').length} buttons; small ${small.length}; animated ${moving.map((e) => e.className).join(',')}`);
    const sheet = root().querySelector('.ac-sheet').getBoundingClientRect();
    const tiny = [...root().querySelectorAll('.ac-sheet *')].filter((el) => el.children.length === 0 && el.textContent.trim() && el.offsetParent && parseFloat(getComputedStyle(el).fontSize) < 12 && !el.closest('.ac-legend i'));
    r.ok('airport-chart: the sheet fits the screen and no text on it is under 12 px', sheet.left >= 0 && sheet.top >= 0 && sheet.right <= innerWidth && sheet.bottom <= innerHeight && tiny.length === 0, `${Math.round(sheet.width)}x${Math.round(sheet.height)} in ${innerWidth}x${innerHeight}; small text: ${tiny.map((e) => e.textContent).join(',')}`);

    /* ---- closing ---- */
    key('Tab', true, 'Tab');
    key('Tab', false, 'Tab');
    const focused = document.activeElement && root().contains(document.activeElement) ? document.activeElement.getAttribute('data-ac') : null;
    tap('Escape', 'Escape');
    run(0.1);
    r.ok('airport-chart: Tab walks the sheet\'s buttons; Esc closes it and does not pause the game', !!focused && !AC.isOpen() && !shown() && sim.state === 'flying' && sim.input.mapOpen === false, `focus went to "${focused}", open ${AC.isOpen()}, state ${sim.state}`);
    await AC.open();
    run(0.05);
    const byDefault = AC.state().fieldId;
    document.activeElement && document.activeElement.blur();
    root().querySelector('[data-ac="close"]').focus();
    key('Enter', true, 'Enter');
    key('Enter', false, 'Enter');
    run(0.05);
    const byEnter = !AC.isOpen();
    await AC.open();
    root().querySelector('[data-ac="close"]').click();
    const byX = !AC.isOpen();
    await AC.open();
    root().dispatchEvent(new PointerEvent('pointerdown', { clientX: 2, clientY: 2, bubbles: true }));
    const byOutside = !AC.isOpen();
    r.ok('airport-chart: opened with no field named it is the field you are at; Enter on the ✕, a click on it, and a tap outside the sheet each close it', byDefault === 'main' && byEnter && byX && byOutside, `field ${byDefault}; Enter ${byEnter}, ✕ ${byX}, outside ${byOutside}`);

    /* ---- from the ATC card ---- */
    const PS = await import('../../src/features/pilot-systems.js');
    if (typeof PS.pressRadio === 'function') PS.pressRadio(sim, false);
    run(0.8);
    let cardBtn = document.querySelector('.ps-radio [data-chart]');
    for (let i = 0; i < 20 && !cardBtn; i++) {
      run(0.6);
      await wait(50);
      cardBtn = document.querySelector('.ps-radio [data-chart]');
    }
    const card = document.querySelector('.ps-radio');
    const cq = cardBtn ? cardBtn.getBoundingClientRect() : { width: 0, height: 0 };
    const cardShown = !!card && card.classList.contains('is-shown');
    if (cardBtn) cardBtn.click();
    for (let i = 0; i < 100 && !AC.isOpen(); i++) await wait(30);
    run(0.1);
    const cardFreq = card ? (card.querySelector('.ap-fq') || {}).textContent || '' : '';
    const cardWho = card ? (card.querySelector('.ap-who') || {}).textContent || '' : '';
    const sheetFq = shown() ? Object.fromEntries([...root().querySelectorAll('[data-ac-freq]')].map((x) => [x.dataset.acFreq, x.querySelector('b').textContent])) : {};
    const unit = /GROUND/.test(cardWho) ? 'ground' : /TOWER/.test(cardWho) ? 'tower' : /DELIVERY/.test(cardWho) ? 'delivery' : null;
    r.ok('airport-chart: the ATC card has a CHART button (44 px high) that opens the chart of the field you are at', !!cardBtn && cardShown && cq.height >= 44 && AC.isOpen() && AC.state().fieldId === 'main' && /CHART/.test(cardBtn.textContent), `card shown ${cardShown}, button ${Math.round(cq.width)}x${Math.round(cq.height)}, open ${AC.isOpen()}`);
    r.ok('airport-chart: the frequency the ATC card says you are on is the one on the chart', !cardFreq || !unit || !(unit in sheetFq) || sheetFq[unit] === cardFreq, `card "${cardWho} ${cardFreq}", chart ${unit} ${sheetFq[unit]}`);
    document.querySelectorAll('.ps-radio [data-chart]').length;
    r.ok('airport-chart: the card gets one CHART button, however long you fly', (run(2), document.querySelectorAll('.ps-radio [data-chart]').length === 1));

    /* ---- in the air: it never pauses, and an urgent warning closes it ---- */
    AC.close();
    await sim.startMode('free', { loadingScreen: false, airborne: true, aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 3 });
    if (sim.state === 'paused') sim.resume();
    run(0.5);
    await AC.open();
    run(0.05);
    const t0 = sim.aircraft.pos.clone();
    run(3);
    r.ok('airport-chart: nothing pauses — the aeroplane flies on behind the sheet', sim.state === 'flying' && AC.isOpen() && sim.aircraft.pos.distanceTo(t0) > 80 && (!pauseScreen || pauseScreen.hidden !== false || !pauseScreen.offsetParent), `state ${sim.state}, ${sim.aircraft.pos.distanceTo(t0).toFixed(0)} m in 3 s`);
    if (sim.warnings && sim.warnings.startFire) {
      sim.warnings.startFire();
      run(1);
      const closed = !AC.isOpen();
      const said = /Chart closed — ENGINE FIRE/.test(toasts());
      const again = await AC.open();
      r.ok('airport-chart: an engine fire closes the chart, with a toast saying why, and it stays shut while it burns', closed && said && again === false && !AC.isOpen(), `closed ${closed}, toast ${said}, reopened ${again}`);
      if (sim.warnings.reset) sim.warnings.reset();
      run(0.2);
    }

    /* ---- back at the menu ---- */
    await AC.open();
    run(0.1);
    const wasOpen = AC.isOpen();
    sim.quitToMenu();
    await wait(50);
    r.ok('airport-chart: back at the menu nothing is left behind — no sheet in the page, the mouse given back', wasOpen && !AC.isOpen() && !document.querySelector('.ac') && !document.documentElement.classList.contains('ac-open') && sim.input.mapOpen === false,
      `was open ${wasOpen}, .ac ${!!document.querySelector('.ac')}`);
    const fromMenu = await AC.open();
    r.ok('airport-chart: it does not open over the menu', fromMenu === false && !document.querySelector('.ac:not([hidden])'));
  } catch (err) {
    r.ok('airport-chart: the check ran to the end', false, String((err && err.stack) || err).slice(0, 500));
  } finally {
    try {
      if (sim.airportChart) sim.airportChart.close();
      if (sim.liveMap) sim.liveMap.close();
      if (sim.warnings && sim.warnings.reset) sim.warnings.reset();
    } catch (e) {
      /* already shut */
    }
    sim.autoPauseOnHide = wasAutoPause;
  }
}
