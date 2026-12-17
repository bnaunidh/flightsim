/**
 * Browser checks for Realistic mode's take-off and landing speeds (features/
 * realism.js, realism/vspeed-ui.js; the owner, 2026-12-16: "can we add v1 etc
 * stuff"), in a real page:
 *
 *   1. NORMAL SHOWS NONE OF IT. An A320 on Kestrel's runway on Normal: no
 *      speed tape, no take-off line, no calls through a whole roll, nothing on
 *      the cockpit's own speed tape.
 *   2. REALISTIC, BEFORE THE ROLL. The take-off line ("V1 92 · VR 92 · V2 105
 *      · flaps 1") as a chip that opens the card; the card's take-off section
 *      for this runway; a speed tape with the marks 1, R and 2 at those
 *      speeds, clear of everything else on the screen; the same marks on the
 *      cockpit's PFD. Nothing animates.
 *   3. THE ROLL. Full power: "80 KNOTS", "V1", "ROTATE", "POSITIVE CLIMB" (an
 *      Airbus), "V2" appear in that order, each at its speed, and STAY (a
 *      steady line: never hidden between calls, no animation). The voice: a
 *      slot asked for each, and nothing played (there are no clips yet).
 *   4. THE APPROACH. Gear and flaps out, low: the tape carries REF.
 *   5. REJECTED. With 650 m of runway ahead V1 is held well under VR: cut the
 *      power and brake just below V1 and it stops on the runway; ten knots
 *      above V1 and it runs off the end. Each is said once, in steady words.
 *   6. TOUCH. On a stand-in touch layer the tape sits clear of the controls
 *      (or stays away), and the take-off line is a button.
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */
export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`vspeeds: ${m}`); };
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const was = { difficulty: sim.settings.difficulty, wx: sim.settings.wxEmergencies, live: sim.settings.liveWeather };
  const realRender = sim.renderer.render;
  const KT = 1.94384;
  const N = 'vspeeds';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0;
  const q = (s) => document.querySelector(s);
  const TER = await import('../../src/world/terrain.js');
  const F = await import('../../src/features/realism.js');
  const D = await import('../../src/aircraft/cockpit/displays.js');
  const A = await import('../../src/features/aural.js');
  const { extLayer } = await import('../../src/game/extensions.js');
  const UI = F.__realism.VS.__vspeedUi;
  const toasts = () => [...document.querySelectorAll('#ui .hud-toast')].map((n) => n.textContent).join(' | ');
  const chip = (id) => q(`.rx-flags .rx-flag[data-rx="${id}"]`);
  const bugs = () => (shown(q('.rx-tape')) ? [...document.querySelectorAll('.rx-tape .rx-bug')].map((b) => `${b.textContent}${b.dataset.kt}`).join(' ') : '');
  const callIds = () => (shown(q('.rx-calls')) ? [...document.querySelectorAll('.rx-calls span[data-call]')].map((n) => n.dataset.call) : []);
  const rect = (n) => n.getBoundingClientRect();
  const hits = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
  /** Everything else on the screen that `el` lies on top of (the HUD's own children and the features' layer). */
  const overlaps = (el) => {
    const me = rect(el);
    const out = [];
    for (const layer of [sim.hud.wrap, extLayer()]) {
      for (const n of layer.children) {
        if (n === el || n.classList.contains('rx-tape') || n.classList.contains('rx-calls') || !shown(n)) continue;
        const b = rect(n);
        if (b.width < 2 || b.height < 2 || (b.width > innerWidth * 0.9 && b.height > innerHeight * 0.9)) continue;
        if (hits(me, b)) out.push(n.className.split(' ')[0] || n.tagName);
      }
    }
    return out;
  };
  /** The cockpit's PFD painted to a spare canvas: how many pixels beside the speed tape are a mark's green or magenta. */
  const pfdMarks = () => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');
    const d = D.readFlight(sim.aircraft, sim, {});
    D.paintPFD(g, 512, 512, d, {});
    const px = g.getImageData(105, 64, 26, 340).data;
    let n = 0;
    for (let i = 0; i < px.length; i += 4) {
      const [R, G, B] = [px[i], px[i + 1], px[i + 2]];
      if ((G > 170 && R < 140 && B < 190) || (R > 190 && B > 170 && G < 150)) n++;
    }
    return { n, sig: d.vbugs ? d.vbugs.sig : null, shown: d.shown.pfd };
  };
  /** A roll with the feet keeping it straight; `until(ac)` ends it. Returns what was seen each frame. */
  const drive = (ctrl, until, maxS = 90, each = null) => {
    const ac = sim.aircraft;
    const R = TER.AIRPORT.runway;
    const C = {};
    for (const k of ['pitch', 'roll', 'throttle', 'brakes']) Object.defineProperty(C, k, { enumerable: true, get: () => ctrl(ac)[k] || 0 });
    Object.defineProperty(C, 'yaw', { enumerable: true, get: () => (ac.onGround ? -clamp((ac.pos.z - R.cz) * 0.05 + (ac.vel.z || 0) * 0.3, -1, 1) : 0) });
    sim.override = C;
    sim.renderer.render = () => {};
    let t = 0;
    try {
      while (t < maxS && !until(ac) && !ac.crashed && sim.state === 'flying') {
        sim.step(1 / 30, 1 / 30);
        t += 1 / 30;
        clearTimeout(sim._crashDebriefT);
        if (each) each(ac, t);
      }
    } finally {
      sim.override = null;
      sim.renderer.render = realRender;
    }
    return t;
  };
  const start = async (opts = {}) => {
    await sim.startMode('free', { aircraft: 'a320', map: 'kestrel', time: 'day', condition: 'clear', windSpeedKts: 0, airborne: false, taxi: false, ...opts });
    sim.step(1.5, 1 / 30);
    if (!opts.airborne) sim.aircraft.setFlaps(1);
    return sim.aircraft;
  };

  try {
    sim.settings.wxEmergencies = 'off';
    sim.settings.liveWeather = 'off';

    /* ---- 1. Normal shows none of it ---- */
    log('normal');
    sim.applySetting('difficulty', 'normal');
    let ac = await start();
    r.ok(`${N}: on Normal there is no speed tape, no take-off line and no call line`, !shown(q('.rx-tape')) && !shown(q('.rx-calls')) && !chip('to') && ac.rx == null);
    const pfdNormal = pfdMarks();
    r.ok(`${N}: on Normal the cockpit's speed tape has no marks`, pfdNormal.sig === null && pfdNormal.n === 0 && !pfdNormal.shown.bugs, `${pfdNormal.n} px`);
    let sawNormal = 0;
    drive(() => ({ throttle: 1 }), (a) => a.ias * KT > 95, 60, () => { if (shown(q('.rx-tape')) || shown(q('.rx-calls'))) sawNormal++; });
    r.ok(`${N}: a whole take-off roll on Normal, through V1 and rotate, shows and says nothing`, sawNormal === 0 && ac.ias * KT > 90 && sim.aircraft.rx == null, `${Math.round(ac.ias * KT)} kt`);

    /* ---- 2. Realistic, before the roll ---- */
    log('realistic, standing');
    sim.applySetting('difficulty', 'realistic');
    ac = await start();
    sim.step(1, 1 / 30);
    const rx = ac.rx;
    const to = rx && rx.to;
    r.ok(`${N}: on Realistic the take-off's numbers are worked out for this runway: V1 <= VR < V2, runway 09, about 1,020 m ahead`, !!to && to.v1 != null && to.v1 <= to.vr && to.vr < to.v2 && to.name === '09' && Math.abs(to.runwayM - 1020) < 15 && !to.planned && !to.short, to ? `${to.line}; ${to.name} ${to.runwayM} m` : 'none');
    if (!to) return;
    const line = `V1 ${to.v1} · VR ${to.vr} · V2 ${to.v2} · flaps 1`;
    const tc = chip('to');
    r.ok(`${N}: the take-off line shows before the roll ("${line}"), a button that opens the card`, shown(tc) && tc.textContent === line && tc.tagName === 'BUTTON' && tc.dataset.act === 'realismCard', tc ? tc.textContent : 'no chip');
    const tape = q('.rx-tape');
    r.ok(`${N}: a speed tape with the marks 1, R and 2 at those speeds`, shown(tape) && bugs() === `1${to.v1} R${to.vr} 2${to.v2}`, bugs());
    const over = shown(tape) ? overlaps(tape) : ['no tape'];
    r.ok(`${N}: the tape sits clear of everything else on the screen`, over.length === 0 && rect(tape).left >= 0 && rect(tape).bottom <= innerHeight, over.join(', ') || `${Math.round(rect(tape).left)}, ${Math.round(rect(tape).top)}`);
    r.ok(`${N}: nothing about it animates or fades (flash-safe: it is there or it is not)`, getComputedStyle(tape).animationName === 'none' && getComputedStyle(q('.rx-calls')).animationName === 'none' && parseFloat(getComputedStyle(tape).transitionDuration) === 0 && parseFloat(getComputedStyle(q('.rx-calls')).transitionDuration) === 0 && [...tape.querySelectorAll('*')].every((n) => getComputedStyle(n).animationName === 'none'));
    // The realistic cockpit view puts the HUD's instruments away for the panel's: the tape goes with them.
    const wasMinimal = sim.hud.wrap.classList.contains('is-minimal');
    sim.hud.wrap.classList.add('is-minimal');
    sim.step(0.4, 1 / 30);
    const awayInCockpit = !shown(tape);
    sim.hud.wrap.classList.toggle('is-minimal', wasMinimal);
    sim.step(0.4, 1 / 30);
    r.ok(`${N}: in the realistic cockpit view (the HUD's instruments put away) the tape is away too, and back with them`, awayInCockpit && (wasMinimal || shown(tape)));
    const pfd = pfdMarks();
    r.ok(`${N}: the cockpit's own PFD is handed the same marks for its speed tape`, pfd.sig === rx.bugs.sig && pfd.shown.bugs === rx.bugs.sig, `${pfd.sig}`);
    tc.click();
    sim.step(0.3, 1 / 30);
    const card = q('.rx-card');
    const toCells = card ? [...card.querySelectorAll('[data-rx="takeoff"] .rx-cell')].map((c) => c.textContent) : [];
    r.ok(`${N}: the card has the take-off for this runway: V1, VR, V2, the flap, the runway needed`, shown(card) && toCells.length === 5 && toCells[0].startsWith(String(to.v1)) && /V1/.test(toCells[0]) && toCells[1].startsWith(String(to.vr)) && toCells[2].startsWith(String(to.v2)) && /runway 09 · 1,0\d\d m ahead/.test(card.querySelector('[data-rx="to-title"]').textContent), card ? card.querySelector('[data-rx="to-title"]').textContent : 'no card');
    if (card) card.querySelector('.touch-sheet-close').click();
    sim.step(0.2, 1 / 30);

    /* ---- 3. the roll ---- */
    log('the roll');
    sim.rxLog = [];
    const auralBefore = sim.aural ? sim.aural.logN : 0;
    const first = {};
    let gaps = 0;
    let started = false;
    let tapeGone = 0;
    let pfdRoll = null;
    drive((a) => ({ throttle: 1, pitch: a.ias * KT >= to.vr ? (a.onGround ? 0.3 : 0.1) : 0, roll: a.onGround ? 0 : -a.bankAngleRad() * 1.2 }),
      (a) => !a.onGround && (a.agl > 250 || first.v2 != null), 90, (a) => {
        const ids = callIds();
        for (const id of ids) if (first[id] == null) first[id] = { kt: a.ias * KT, air: !a.onGround, n: Object.keys(first).length };
        if (ids.length) started = true;
        else if (started) gaps++;
        if (!shown(q('.rx-tape'))) tapeGone++;
        // Ten knots short of rotate the marks are in the PFD's window: painted, beside its tape.
        if (!pfdRoll && a.ias * KT >= to.vr - 10) pfdRoll = pfdMarks();
      });
    const order = Object.keys(first).sort((a, b) => first[a].n - first[b].n).join(',');
    r.ok(`${N}: the roll is called on the screen in order: 80 knots, V1, rotate, positive climb (an Airbus), V2`, order === 'v80kt,v1,rotate,positiveClimb,v2', order);
    const near = (id, kt) => first[id] && first[id].kt >= kt - 0.5 && first[id].kt <= kt + 3.5;
    r.ok(`${N}: each at its speed (within three knots); positive climb and V2 only once it is off the ground`, near('v80kt', 80) && near('v1', to.v1) && near('rotate', to.vr) && first.v2 && first.v2.kt >= to.v2 - 0.5 && first.positiveClimb && first.positiveClimb.air && first.v2.air && !first.v1.air,
      Object.entries(first).map(([k, v]) => `${k}@${Math.round(v.kt)}`).join(' '));
    r.ok(`${N}: the line is steady: from the first call to the last it never goes away, and the tape stays up through the roll`, gaps === 0 && tapeGone === 0, `${gaps} frames without it, tape gone ${tapeGone}`);
    r.ok(`${N}: on the roll the PFD's speed tape shows them (green 1 and R, magenta 2, beside the scale)`, !!pfdRoll && pfdRoll.n > 40, pfdRoll ? `${pfdRoll.n} px` : 'never sampled');
    const now = q('.rx-calls .is-now');
    r.ok(`${N}: the newest call is the large one, the ones before it stay beside it (at most three)`, !!now && now.dataset.call === 'v2' && callIds().length <= 3 && callIds().length >= 2, callIds().join(','));
    const said = (sim.rxLog || []).filter((x) => x.startsWith('call:')).join(',');
    r.ok(`${N}: the voice is asked for each call, in order (v80kt, v1, rotate, positiveClimb, v2)`, said === 'call:v80kt,call:v1,call:rotate,call:positiveClimb,call:v2', said);
    const st = sim.aural && sim.aural.state ? sim.aural.state() : null;
    r.ok(`${N}: and nothing is played: the callout voice has no clips yet (its lines are the script: "V one", "Rotate")`, (!sim.aural || sim.aural.logN === auralBefore) && A.VOICE_LINES.v1 === 'V one' && A.VOICE_LINES.rotate === 'Rotate' && A.voiceKey({ sound: 'callout', id: 'positiveClimb' }, 'airbus') === 'positiveClimb' && (!st || !st.slots.some((s) => /^voice\.v/.test(s))));
    r.ok(`${N}: the take-off line is gone once it is rolling and flying`, !shown(chip('to')));
    drive((a) => ({ throttle: 0.9, pitch: 0.08, roll: -a.bankAngleRad() * 1.2 }), () => false, 7);
    r.ok(`${N}: a few seconds after the last call the line goes away`, !shown(q('.rx-calls')) && callIds().length === 0);

    /* ---- 4. the approach ---- */
    log('approach');
    ac = await start({ airborne: true });
    ac.gearDown = false;
    ac.gearPos = 0;
    ac.setFlaps(0);
    ac.flaps = 0;
    sim.step(0.5, 1 / 30);
    r.ok(`${N}: clean and flying there is no tape`, !shown(q('.rx-tape')), bugs());
    ac.gearDown = true;
    ac.gearPos = 1;
    ac.setFlaps(3);
    ac.flaps = 1;
    sim.step(1, 1 / 30);
    const low = ac.agl < 1000;
    r.ok(`${N}: gear and flaps out below 3,000 ft: the tape comes up with REF at the card's Vref`, !low || (shown(q('.rx-tape')) && bugs() === `REF${ac.rx.speeds.vref}` && /LANDING/.test(q('.rx-tape-cap').textContent)), low ? bugs() : `too high to check (${Math.round(ac.agl)} m)`);

    /* ---- 5. rejected ---- */
    const R = TER.AIRPORT.runway;
    const endX = R.cx + R.length / 2;
    const lineUp = async (aheadM) => {
      const a = await start();
      a.pos.x = endX - aheadM;
      a.pos.z = R.cz;
      a.vel.set(0, 0, 0);
      sim.step(2.5, 1 / 30);
      return a;
    };
    log('rejected below V1');
    ac = await lineUp(650);
    const t1 = { ...ac.rx.to };
    r.ok(`${N}: from an intersection with 650 m ahead, V1 is held well under VR, and the line and the tape say so`, t1.limited && t1.v1 < t1.vr - 8 && Math.abs(t1.runwayM - 650) < 15 && chip('to').textContent === t1.line && bugs().startsWith(`1${t1.v1} `), `${t1.line}; ${t1.runwayM} m`);
    let cutAt = 0;
    let cutT = -1;
    drive((a) => {
      if (cutT < 0 && a.ias * KT >= t1.v1 - 2) { cutT = 0; cutAt = a.ias * KT; }
      return cutT < 0 ? { throttle: 1 } : { throttle: 0, brakes: 1 };
    }, (a) => cutT >= 0 && a.groundSpeed < 0.5, 120);
    r.ok(`${N}: rejected just below V1 (throttle shut, full brakes): it stops on the runway`, ac.pos.x < endX && ac.onGround && !ac.crashed && ac.groundSpeed < 1, `cut at ${Math.round(cutAt)} kt (V1 ${t1.v1}); stopped ${Math.round(endX - ac.pos.x)} m before the end`);
    r.ok(`${N}: and it was told so, once, in steady words; no "rotate" was called`, /Rejected take-off below V1/.test(toasts()) && !/Rejected above V1/.test(toasts()) && !/too short/.test(toasts()) && !UI.U.log.slice(-3).some((c) => c.id === 'rotate'), toasts().slice(-140));

    log('rejected above V1');
    ac = await lineUp(650);
    const t2 = { ...ac.rx.to };
    cutT = -1;
    let chipSaid = '';
    drive((a) => {
      if (cutT < 0 && a.ias * KT >= t2.v1 + 10) { cutT = 0; cutAt = a.ias * KT; }
      return cutT < 0 ? { throttle: 1 } : { throttle: 0, brakes: 1 };
    }, (a) => cutT >= 0 && (a.groundSpeed < 0.5 || a.pos.x > endX + 120), 120, () => { const c = chip('rto'); if (shown(c)) chipSaid = c.textContent; });
    r.ok(`${N}: rejected ten knots above V1 on the same runway: it runs off the end`, ac.pos.x > endX || ac.crashed, `cut at ${Math.round(cutAt)} kt (V1 ${t2.v1}); ${ac.crashed ? `crashed: ${ac.crashReason}` : `${Math.round(ac.pos.x - endX)} m past the end at ${Math.round(ac.groundSpeed * KT)} kt`}`);
    r.ok(`${N}: and it was told what V1 meant (a steady line and a steady chip, no flashing)`, /Rejected above V1/.test(toasts()) && /REJECTED ABOVE V1/.test(chipSaid), `${chipSaid}; ${toasts().slice(-120)}`);

    /* ---- 6. touch ---- */
    log('touch');
    ac = await start();
    const TC = await import('../../src/ui/touch.js');
    const layer = sim.hud.wrap;
    const hadTouchClass = layer.classList.contains('is-touch');
    const before = new Set(layer.children);
    const realTouch = sim.touch;
    let touch = null;
    try {
      touch = new TC.TouchControls(layer, { input: sim.input, onAction: (a) => sim.hudAction(a), onHold: () => {}, state: () => sim.touchState() });
      layer.classList.add('is-touch');
    } catch (e) {
      r.ok(`${N}: a stand-in touch layer builds`, false, e.message);
    }
    if (touch) {
      try {
        sim.touch = touch;
        UI.U.place = '';
        sim.step(1.5, 1 / 30);
        const tp = q('.rx-tape');
        const fits = shown(tp);
        const ov = fits ? overlaps(tp) : [];
        r.ok(`${N}: on a touch screen the tape sits clear of the sticks and the buttons (or stays away when there is no room)`, ov.length === 0, fits ? ov.join(', ') || `at ${Math.round(rect(tp).left)}, ${Math.round(rect(tp).top)}` : 'no room: tape away');
        const tb = chip('to');
        r.ok(`${N}: the take-off line is there for a finger: a button, and it opens the card`, shown(tb) && tb.tagName === 'BUTTON' && (tb.click(), sim.step(0.3, 1 / 30), shown(q('.rx-card'))));
        if (shown(q('.rx-card'))) q('.rx-card .touch-sheet-close').click();
      } finally {
        sim.touch = realTouch;
        try { touch.dispose && touch.dispose(); } catch (e) { /* a stand-in */ }
        for (const c of [...layer.children]) if (!before.has(c)) c.remove();
        if (!hadTouchClass) layer.classList.remove('is-touch');
        F.__realism.U.sheet = null;
        UI.U.place = '';
      }
    }

    /* ---- back to Normal ---- */
    sim.applySetting('difficulty', 'normal');
    sim.step(0.7, 1 / 30);
    r.ok(`${N}: back on Normal the tape, the line and the calls are gone`, !shown(q('.rx-tape')) && !shown(q('.rx-calls')) && !shown(chip('to')) && sim.aircraft.rx == null);
    await wait(0);
  } finally {
    sim.override = null;
    sim.renderer.render = realRender;
    sim.rxLog = null;
    sim.settings.wxEmergencies = was.wx;
    sim.settings.liveWeather = was.live;
    sim.applySetting('difficulty', was.difficulty || 'normal');
    sim.autoPauseOnHide = origAuto;
    try { sim.quitToMenu('main'); } catch (e) { /* already */ }
  }
}
