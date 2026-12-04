/**
 * Browser check for the radio's channels, the ATIS and the aborts
 * (src/features/atc-radio-ui.js with features/atc-plus.js), in the real game:
 *   1. the ATIS on the card: a letter, the report one tap away, LISTEN plays it
 *      in the ATIS voice; the first call is asked "do you have information X?"
 *      and the card offers HAVE THE ATIS; the letter moves on with the weather;
 *   2. the channel picker: tap the frequency, every facility and 121.5 as
 *      44 px buttons, AUTO-TUNE among them;
 *   3. auto-tune follows the hand-off from Ground to Tower by itself;
 *   4. manual: tuned to the wrong channel a call gets no answer (and a word on
 *      what to try); a hand-off brings up TUNE, one tap and you are on it;
 *   5. abort take-off: rolling, ABORT TAKE-OFF, "stop, hold position", stopped
 *      "vacate ... taxi back to the holding point";
 *   6. cancel approach on the ILS: "approach cancelled" with vectors;
 *   7. go-around on final: the missed approach, the climb target, and the
 *      autopilot (only when it is on) given the height and heading.
 *
 *   node .claude/devtools/briefs/one-check-named.mjs <url>?mute=1 ./tests/features/atc-radio.browser.js check "" 1
 */
export const id = 'atc-radio';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r, say = () => {}) {
  const ok = (name, pass, detail = '') => r.ok(`atc-radio: ${name}`, !!pass, detail);
  const F = await import('../../src/features/pilot-systems.js');
  const terrain = await import('../../src/world/terrain.js');
  const q = (s) => document.querySelector(s);
  const shown = (el) => !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
  const frames = (n, dt = 1 / 30) => {
    for (let i = 0; i < n; i++) sim.update(dt);
  };
  const notes = () => [...document.querySelectorAll('#ui .hud-toast')].map((n) => n.textContent).join(' | ');
  const said = [];
  const speak = sim.speak;
  sim.speak = function (text, voice, ...rest) {
    said.push({ text: String(text), voice });
    return speak.call(this, text, voice, ...rest);
  };
  const saidSince = (n) => said.slice(n).map((s) => s.text).join(' | ');
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render;
  const autoWas = sim.settings ? sim.settings.atcAutoTune : undefined;
  const openCard = () => {
    if (!F.systemsState().radioOpen) {
      const btn = q('.ps-atc-btn');
      if (shown(btn)) btn.click();
      else sim.hudAction('atcRequest');
    }
    frames(3);
  };
  const tapX = (id) => {
    openCard();
    const b = q(`.ps-radio [data-atcx="${id}"]`);
    if (b) b.click();
    return !!b;
  };
  const R = () => F.atcPlus().state().radio;
  const R0 = terrain.AIRPORT.runway;
  try {
    /* ---- 1. the ATIS ---- */
    say('atc-radio: the ATIS');
    if (sim.settings) sim.settings.atcAutoTune = true;
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 4, windDirDeg: 90, airborne: false, taxi: false });
    frames(4);
    await F.atcPlusReady(sim);
    frames(12);
    const P = F.atcPlus();
    openCard();
    const atis = q('.ps-radio .ar-atis');
    const st0 = R();
    ok('ATIS: a line on the card with its letter, the wind and the runway', shown(atis) && st0.atis && new RegExp(`ATIS INFO ${st0.atis.letter.toUpperCase()}`).test(atis.textContent) && /RWY 09/.test(atis.textContent), atis && atis.textContent.replace(/\s+/g, ' ').slice(0, 90));
    q('.ps-radio [data-atis-more]').click();
    frames(2);
    const more = q('.ps-radio .ar-more');
    ok('ATIS: tapped, the whole report: runway and approach, wind and visibility, cloud, temperature and QNH', shown(more) && /RWY 09 · (VISUAL|ILS) APP/.test(more.textContent) && /VIS/.test(more.textContent) && /Q\d{3,4}/.test(more.textContent), more && more.textContent);
    let n0 = said.length;
    const lb = q('.ps-radio [data-listen]');
    const lbH = lb.getBoundingClientRect().height;
    lb.click();
    frames(2);
    const atisLine = said.slice(n0).find((s) => s.voice === 'atis');
    ok('ATIS: LISTEN plays it on the radio in the ATIS voice ("Kestrel information ...")', !!atisLine && new RegExp(`information ${st0.atis.letter}, time`).test(atisLine.text) && /Advise on first contact/.test(atisLine.text) && lbH >= 44, `${Math.round(lbH)} px; ${atisLine && atisLine.text.slice(0, 120)}`);
    ok('ATIS: marked as heard on the card (✓)', R().heard === st0.atis.letter && /✓/.test(q('.ps-radio .ar-atis-txt').textContent));
    // The first call after listening says "with information X" and is not asked.
    n0 = said.length;
    q('.ps-radio [data-atcx="clearance"]').click();
    frames(160);
    ok('ATIS: the first call says "with information X" and the controller does not ask', new RegExp(`with information ${st0.atis.letter}`).test(notes()) && !/do you have information|confirm you have/i.test(saidSince(n0)), notes().slice(-160));
    if (P.state().pending.length) P.readback(sim);
    frames(30);
    // A fresh flight without listening: asked.
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 4, windDirDeg: 90, airborne: false, taxi: false });
    frames(12);
    n0 = said.length;
    tapX('clearance');
    frames(200);
    const L = R().atis.letter;
    ok('ATIS: not listened, the first call is asked "do you have information X?"', new RegExp(`(information|ATIS,) ${L}`).test(saidSince(n0)) && /\?/.test(saidSince(n0)), saidSince(n0).slice(-160));
    if (P.state().pending.length) P.readback(sim);
    frames(30);
    n0 = said.length;
    const had = tapX('atis');
    frames(80);
    ok('ATIS: HAVE THE ATIS on the card; tapped, "we have information X" and the controller confirms', had && new RegExp(`we have information ${L}`).test(notes()) && new RegExp(`${L}`).test(saidSince(n0)), saidSince(n0).slice(0, 140));
    // The weather turns: a new letter once it has held.
    const w = sim.weather;
    w.windDirDeg = 250;
    w.windSpeedKts = 22;
    sim.renderer.render = () => {};
    for (let i = 0; i < 60; i++) sim.step(0.5, 1 / 30);
    sim.renderer.render = realRender;
    frames(10);
    const L2 = R().atis.letter;
    ok('ATIS: the wind swung round and held: the next letter, the new wind in the report', L2 !== L && /250\/2\dKT/.test(R().atis.lines[2]), `${L} -> ${L2}; ${R().atis.lines[2]}`);

    /* ---- 2. the channel picker ---- */
    say('atc-radio: the picker');
    openCard();
    q('.ps-radio .ar-head').click();
    frames(2);
    const chs = [...document.querySelectorAll('.ps-radio .ar-chs.is-open button')];
    const minH = Math.min(...chs.map((b) => b.getBoundingClientRect().height));
    const txt = chs.map((b) => b.textContent).join(' ');
    ok('picker: tap the frequency: every facility and 121.50, AUTO-TUNE, 44 px buttons', chs.length >= 9 && /ATIS/.test(txt) && /GND/.test(txt) && /TWR/.test(txt) && /APP/.test(txt) && /GUARD121\.50/.test(txt) && /AUTO-TUNE ON/.test(txt) && minH >= 44, `${chs.length} buttons, smallest ${Math.round(minH)} px: ${txt.slice(0, 120)}`);
    ok('picker: the frequency you are on is marked', !!q('.ps-radio .ar-chs .is-on') && q('.ps-radio .ar-chs .is-on').dataset.ch === R().tuned);

    /* ---- 3. auto-tune follows the hand-off ---- */
    say('atc-radio: auto-tune');
    const ac = sim.aircraft;
    const chOf = (id) => R().channels.find((c) => c.startsWith(`${id} `)).split(' ')[1];
    ac.pos.set(R0.cx - R0.length / 2 + 200, ac.pos.y, R0.cz + 140);
    frames(30);
    const onGround = R().tuned;
    ac.pos.set(R0.cx - R0.length / 2 + 150, ac.pos.y, R0.cz);
    frames(30);
    ok('auto-tune: off the runway on Ground, on it on Tower, by itself', onGround === chOf('ground') && R().tuned === chOf('tower') && /TOWER/.test(q('.ps-radio .ap-who').textContent), `${onGround} -> ${R().tuned}; ${q('.ps-radio .ap-who').textContent}`);

    /* ---- 4. manual: the wrong channel, then a hand-off and TUNE ---- */
    say('atc-radio: manual');
    openCard();
    if (!q('.ps-radio .ar-chs.is-open')) q('.ps-radio .ar-head').click();
    frames(2);
    q('.ps-radio .ar-chs [data-auto]').click();
    frames(2);
    ok('manual: AUTO-TUNE off from the picker, remembered', R().auto === false && sim.settings.atcAutoTune === false && /AUTO-TUNE OFF/.test(q('.ps-radio .ar-chs').textContent));
    q(`.ps-radio .ar-chs [data-ch="${chOf('approach')}"]`).click();
    frames(3);
    ok('manual: tuned to Approach on the runway: the head says so, and TUNE offers the Tower', R().tuned === chOf('approach') && /APPROACH/.test(q('.ps-radio .ap-who').textContent) && shown(q('.ps-radio [data-tune]')) && /TOWER/.test(q('.ps-radio [data-tune]').textContent));
    n0 = said.length;
    openCard();
    q('.ps-radio [data-atc="takeoff"]').click();
    frames(200);
    ok('manual: a take-off request on the wrong channel: your call, then silence — and a word on what to try', !/cleared for take-off|line up|hold short/i.test(saidSince(n0)) && /No reply/.test(notes()), `said: ${saidSince(n0).slice(0, 100) || 'nothing'}; ${notes().slice(-120)}`);
    // On the ground off the runway and on Ground's frequency: move on to the runway, the hand-off comes, TUNE.
    ac.pos.set(R0.cx - R0.length / 2 + 200, ac.pos.y, R0.cz + 140);
    frames(20);
    openCard();
    if (!q('.ps-radio .ar-chs.is-open')) q('.ps-radio .ar-head').click();
    frames(2);
    q(`.ps-radio .ar-chs [data-ch="${chOf('ground')}"]`).click();
    frames(10);
    n0 = said.length;
    ac.pos.set(R0.cx - R0.length / 2 + 150, ac.pos.y, R0.cz);
    frames(90);
    ok('manual: the controller changes and says so: "contact Kestrel Tower, 1xx.xx", and TUNE comes up', new RegExp(`contact Kestrel Tower(,| on)? ${chOf('tower').replace('.', '\\.')}`).test(saidSince(n0)) && R().tuned === chOf('ground') && R().tune && R().tune.id === 'tower', saidSince(n0).slice(0, 140));
    openCard();
    const tb = q('.ps-radio [data-tune]');
    const tbH = tb.getBoundingClientRect().height;
    tb.click();
    frames(3);
    ok('manual: one tap on TUNE and the radio is on the Tower', R().tuned === chOf('tower') && !R().tune && tbH >= 44, `${Math.round(tbH)} px`);
    n0 = said.length;
    openCard();
    q('.ps-radio [data-atc="takeoff"]').click();
    frames(120);
    ok('manual: on the right frequency the same call is answered', /take-off|line up|hold/i.test(saidSince(n0)), saidSince(n0).slice(0, 120));
    if (sim.settings) sim.settings.atcAutoTune = true;

    /* ---- 5. abort take-off ---- */
    say('atc-radio: abort take-off');
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: false, taxi: false });
    frames(10);
    const a5 = sim.aircraft;
    a5.engineOn = true;
    a5.parkingBrake = false;
    sim.renderer.render = () => {};
    sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 1, brakes: 0 };
    for (let i = 0; i < 80 && (a5.groundSpeed || 0) < 14; i++) sim.step(0.25, 1 / 30);
    sim.renderer.render = realRender;
    frames(10);
    openCard();
    const rto = q('.ps-radio [data-atcx="rto"]');
    ok('abort: rolling down the runway, ABORT TAKE-OFF on the card', !!rto && a5.onGround, `${Math.round((a5.groundSpeed || 0) * 1.94)} kt; ${[...document.querySelectorAll('.ps-radio [data-atcx]')].map((b) => b.dataset.atcx).join()}`);
    n0 = said.length;
    rto && rto.click();
    sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brakes: 1 };
    frames(60);
    ok('abort: "stopping" — the tower: "stop, hold position"', /stopping/.test(notes()) && /stop, hold position|hold position/i.test(saidSince(n0)), saidSince(n0).slice(0, 120));
    sim.renderer.render = () => {};
    for (let i = 0; i < 80 && !/vacate/i.test(saidSince(n0)); i++) {
      sim.step(0.25, 1 / 30);
      if (F.atcPlus().state().pending.length) F.atcPlus().readback(sim);
    }
    sim.renderer.render = realRender;
    ok('abort: stopped (you braked: the game did not), "vacate the runway, taxi back to the holding point"', (a5.groundSpeed || 0) < 2 && /vacate/i.test(saidSince(n0)) && /holding point/i.test(saidSince(n0)), saidSince(n0).slice(-160));
    sim.override = null;

    /* ---- 6. cancel approach ---- */
    say('atc-radio: cancel approach');
    await sim.startMode('free', { aircraft: 'b737', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true });
    frames(4);
    const a6 = sim.aircraft;
    a6.reset({ pos: a6.pos.clone().set(-30000, 0, 9000), headingDeg: 135, speed: 115, engineOn: true, gearDown: false });
    a6.pos.y = 6000 / 3.28084;
    a6.airborneTime = 60;
    frames(30);
    tapX('ils');
    frames(80);
    if (F.atcPlus().state().pending.length) F.atcPlus().readback(sim);
    frames(4);
    openCard();
    const ca = q('.ps-radio [data-atcx="cancelapp"]');
    ok('cancel: on the ILS, CANCEL APPROACH on the card', !!ca && F.atcPlus().state().approach, [...document.querySelectorAll('.ps-radio [data-atcx]')].map((b) => b.dataset.atcx).join());
    n0 = said.length;
    ca && ca.click();
    frames(80);
    const st6 = F.atcPlus().state();
    ok('cancel: "approach cancelled" — vectors, a hold or rejoin; the approach is off', /approach cancelled/i.test(saidSince(n0)) && !st6.approach && /cancelling the approach/.test(notes()), saidSince(n0).slice(0, 160));
    ok('cancel: then the ILS / visual on the card again (rejoin)', (() => { openCard(); return !!q('.ps-radio [data-atcx="ils"]') || !!q('.ps-radio [data-atcx="visual"]'); })());

    /* ---- 7. go-around ---- */
    say('atc-radio: go-around');
    await sim.startMode('free', { aircraft: 'b737', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true });
    frames(4);
    const a7 = sim.aircraft;
    const thx = R0.cx - R0.length / 2;
    a7.reset({ pos: a7.pos.clone().set(thx - 5000, 0, R0.cz), headingDeg: 90, speed: 75, engineOn: true, gearDown: true });
    a7.pos.y = terrain.heightAt(thx, R0.cz) + 1300 / 3.28084;
    a7.airborneTime = 120;
    const ap = sim.autopilot;
    frames(30);
    ap.setMode('hold');
    ap.setEngaged(true, a7);
    openCard();
    const ga = q('.ps-radio [data-atcx="goaround"]');
    ok('go-around: on final, GO AROUND on the card (CANCEL APPROACH is not)', !!ga && !q('.ps-radio [data-atcx="cancelapp"]'), [...document.querySelectorAll('.ps-radio [data-atcx]')].map((b) => b.dataset.atcx).join());
    n0 = said.length;
    ga && ga.click();
    const apAt = { engaged: ap.engaged, mode: ap.mode, alt: ap.selectedAltFt, hdg: ap.selectedHeadingDeg };
    frames(90);
    const st7 = F.atcPlus().state();
    ok('go-around: missed approach — runway heading, climb and maintain, and for another approach', /runway heading/i.test(saidSince(n0)) && /climb (and maintain )?\d/i.test(saidSince(n0)) && /(another approach|another ILS|(report|call)( me)? downwind|vectors|re-sequencing|bring you round)/i.test(saidSince(n0)), saidSince(n0).slice(0, 220));
    ok('go-around: the climb target on the card', st7.targets.alt >= 2000 && /ALT/.test(q('.ps-radio .ap-tg').textContent), `${st7.targets.alt} / ${q('.ps-radio .ap-tg').textContent}`);
    ok('go-around: the autopilot was ON, so it was given the climb (a level change to the height, runway heading)', apAt.engaged && apAt.mode === 'level' && apAt.alt === st7.targets.alt && apAt.hdg === 90, JSON.stringify(apAt));
    ap.setEngaged(false, a7);
    // And with it off: nothing is flown for you.
    await sim.startMode('free', { aircraft: 'b737', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true });
    frames(4);
    const a8 = sim.aircraft;
    a8.reset({ pos: a8.pos.clone().set(thx - 4000, 0, R0.cz), headingDeg: 90, speed: 75, engineOn: true, gearDown: true });
    a8.pos.y = terrain.heightAt(thx, R0.cz) + 1100 / 3.28084;
    a8.airborneTime = 120;
    frames(30);
    const apMode = ap.mode;
    tapX('goaround');
    frames(60);
    ok('go-around: with the autopilot off nothing is engaged or changed (you fly it)', !ap.engaged && ap.mode === apMode && F.atcPlus().state().targets.alt >= 2000, `${ap.engaged} ${ap.mode}`);
    await wait(0);
  } catch (e) {
    ok('the checks ran', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    sim.speak = speak;
    sim.override = null;
    sim.renderer.render = realRender;
    sim.autoPauseOnHide = autoPause;
    if (sim.settings) {
      if (autoWas === undefined) delete sim.settings.atcAutoTune;
      else sim.settings.atcAutoTune = autoWas;
      try {
        (await import('../../src/core/storage.js')).saveSettings(sim.settings);
      } catch (e) {
        void e;
      }
    }
  }
}
