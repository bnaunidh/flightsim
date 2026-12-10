/**
 * The flight recorder (src/features/flight-recorder.js, ./flight-recorder/ui.js),
 * the replay glitches it came with, and the rescue's ending, on the real game:
 *
 *   - Record by its key: the REC indicator (steady: no animation, no blink)
 *     with the time and the time left of 20:00; the tray's button says Stop;
 *   - the buffer survives pause / resume: nothing is lost, nothing is
 *     sampled while paused, and the clock is flying time; the crash replay's
 *     own pre-roll survives it too (the glitch sweep's "−0.0 s" lead);
 *   - stop → the card → View plays it in the replay player (a flight
 *     recording: no impact mark, m:ss, 1x-8x, "10 s" skips, the game held)
 *     and Close gives the flight back as it was, with the card;
 *   - Save → IndexedDB → read back on a fresh connection, sample for sample
 *     (the reload) → the Recordings list in Pause → More options → Flight,
 *     with its size → Watch plays it and comes back to the list → Delete
 *     asks twice and removes it;
 *   - the 20-minute cap, by the recorder's own clock: it stops at 20:00 and
 *     keeps every sample, under 450 KB;
 *   - a crash stops it, and the card waits for the crash card, then stands
 *     over it, in the middle, to be answered first;
 *   - on a touch screen the replay buttons carry no key names;
 *   - "Watch the rescue": a progress line, then a "Rescued!" card with Fly
 *     again / Main menu — not a jump back to the crash card.
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */

export const id = 'flight-recorder';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`flight-recorder: ${m}`); };
  const ok = (name, pass, detail = '') => r.ok(`flight-recorder: ${name}`, !!pass, `${name}${detail !== '' ? ` — ${detail}` : ''}`);
  const THREE = await import('../../src/vendor/three.module.js');
  const T = await import('../../src/world/terrain.js');
  const FR = await import('../../src/features/flight-recorder.js');
  const bu = await import('../../src/features/breakup.js');
  const D = () => FR.recorderDebug();
  const BD = () => bu.breakupDebug();
  const autoWas = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const calm = { loadingScreen: false, airborne: true, aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90 };
  const key = (code) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true }));
    window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true, cancelable: true }));
  };
  const I = await import('../../src/flight/input.js');
  const code = (a) => I.codesFor(a, sim)[0];
  const fly = (n) => { for (let i = 0; i < n; i++) sim.update(1 / 30); };
  const ui = () => D().ui();
  const until = async (fn, ms = 3000) => { const t0 = Date.now(); while (!fn() && Date.now() - t0 < ms) await wait(50); return fn(); };

  try {
    await D().loadUi();
    await ui().clearAll();

    /* ---- 1: record by the key ---- */
    log('record');
    await sim.startMode('free', calm);
    fly(30);
    ok('the tray has a Record flight button', D().btn && D().btn.connected && /Record flight/.test(D().btn.label), JSON.stringify(D().btn));
    ok('the key is a registry action (Settings can move it), L by default', !!I.ACTIONS.flightRecord && code('flightRecord') === 'KeyL', code('flightRecord'));
    key(code('flightRecord'));
    ok('the key starts it: the REC indicator shows the time and the time left of 20:00', D().on && D().chip && D().chip.shown && /REC 0:00 · 20:00 LEFT/i.test(D().chip.text), JSON.stringify(D().chip));
    const chipEl = document.querySelector('[data-flight-rec]');
    const cs = chipEl ? getComputedStyle(chipEl) : null;
    ok('...steady: no animation and no transition on it (Reduce flashing; WCAG 2.3.1)', cs && (cs.animationName === 'none' || cs.animationName === '') && !/opacity/.test(cs.transitionProperty || ''), cs ? `${cs.animationName} / ${cs.transitionProperty}` : 'none');
    ok('...and the tray button now says Stop recording', /Stop recording/.test(D().btn.label));

    /* ---- 2: pause / resume ---- */
    log('pause and resume');
    fly(150);
    const n1 = D().n;
    const t1 = D().t;
    sim.pause();
    fly(90);
    const n2 = D().n;
    const t2 = D().t;
    sim.resume();
    fly(150);
    const snap = D().snapshot();
    ok('the buffer survives pause / resume: nothing sampled while paused, the clock is flying time', n2 === n1 && Math.abs(t2 - t1) < 1e-6 && snap.n > n1 + 60 && Math.abs(snap.dur - 10) < 0.2, `${n1} → ${n2} paused → ${snap.n}; ${snap.dur.toFixed(2)} s`);
    ok('...and every sample from before the pause is still there, in order', snap.t[0] === 0 && [...snap.t].every((v, i, a) => i === 0 || v > a[i - 1]), `${snap.n} samples`);
    ok('15 samples a second, 24 bytes each', Math.abs(snap.n / snap.dur - 15) < 1 && ui().framesOf && (snap.t.byteLength + snap.pos.byteLength + snap.rot.byteLength) / snap.n === 24, `${(snap.n / snap.dur).toFixed(1)} Hz`);

    /* ---- 3: stop, the card, View ---- */
    log('stop and view');
    key(code('flightRecord'));
    await until(() => ui() && ui().card);
    let c = ui().card;
    ok('Stop offers the card: View / Save / Discard, with the time and the size', c && c.shown && !c.modal && /Recording stopped/.test(c.head) && /0:10/.test(c.text) && /KB/.test(c.text) && /View/.test(c.text) && /Save/.test(c.text) && /Discard/.test(c.text), c && c.text);
    const small = [...document.querySelectorAll('[data-rec-card] button')].filter((b) => b.getBoundingClientRect().height < 44);
    ok('...every button a finger\'s 44 px', small.length === 0, small.map((b) => b.textContent).join(', ') || 'all 44+');
    const livePos = sim.model.position.clone();
    document.querySelector('[data-rec-card] [data-rec="view"]').click();
    await until(() => BD().replaying);
    await bu.loadReplayPlayer();
    fly(10);
    let R = BD().replay;
    const bar = document.querySelector('.breakup-replay-bar');
    ok('View plays it in the replay player, as a flight recording', R && R.flight && bar && bar.style.display !== 'none' && /FLIGHT RECORDING/.test(document.querySelector('.rp-tag-title').textContent), JSON.stringify(R));
    ok('...the game held under it (paused, no pause card) and the card out of the way', sim.state === 'paused' && !sim.menus.current && !ui().card.shown, `${sim.state} ${sim.menus.current}`);
    const speeds = [...bar.querySelectorAll('[data-replay="speed"]')].map((b) => b.textContent);
    ok('...no impact mark, a m:ss clock, 1x to 8x, skips of 10 s', bar.querySelectorAll('.rp-mark').length === 0 && /^\d+:\d\d$/.test(document.querySelector('.rp-end').textContent) && speeds.join(' ') === '1× 2× 4× 8×' && /10 s/.test(bar.querySelector('[data-replay="back"]').textContent), `${speeds.join(' ')} · ${document.querySelector('.rp-end').textContent}`);
    bu.seekReplay(sim, 5);
    const fr = ui().framesOf(snap);
    const want = fr.find((f) => f.t >= 5);
    ok('...scrubbed to 0:05, the aeroplane is where the recording has it', want && sim.model.position.distanceTo(want.pos) < 8, want ? `${sim.model.position.distanceTo(want.pos).toFixed(2)} m` : 'no frame');
    bu.endReplay(sim, true);
    fly(2);
    ok('Close: the flight is given back as it was, and the card comes back', sim.state === 'flying' && !BD().replaying && ui().card && ui().card.shown && sim.hud.enabled !== false, `${sim.state}`);
    ok('...the aeroplane flying on from where it was, not where the replay left it', sim.model.position.distanceTo(livePos) < 60, `${sim.model.position.distanceTo(livePos).toFixed(1)} m`);

    /* ---- 4: save, reload, the list, watch, delete ---- */
    log('save, read back, list');
    document.querySelector('[data-rec-card] [data-rec="save"]').click();
    await until(() => ui().card && ui().card.saved);
    c = ui().card;
    ok('Save keeps it on this device and says where to find it', c.saved && /Saved/.test(c.head) && /Recordings/.test(c.text), c.text);
    const metas = await ui().listRecs();
    const back = metas.length ? await ui().loadRec(metas[0].id) : null;
    const same = back && back.n === snap.n && back.t.every((v, i) => v === snap.t[i]) && back.pos.every((v, i) => v === snap.pos[i]) && back.rot.every((v, i) => v === snap.rot[i]);
    ok('read back from IndexedDB on its own (the reload): sample for sample the same', metas.length === 1 && same, `${metas.length} saved, ${back ? back.n : 0} samples`);
    document.querySelector('[data-rec-card] [data-rec="close"]').click();
    ok('...Close puts the card away', !ui().card);
    sim.pause();
    sim.menus.openPauseSheet('flight');
    await until(() => document.querySelector('[data-pause-item="recordings"] [data-rec-id]'));
    const row = document.querySelector('[data-pause-item="recordings"] [data-rec-id]');
    ok('Pause → More options → Flight: Recordings lists it with its size, and Watch / Video / Delete', row && /KB/.test(row.textContent) && ['watch', 'video', 'delete'].every((k) => row.querySelector(`[data-rec="${k}"]`)), row ? row.textContent.replace(/\s+/g, ' ') : 'no row');
    row.querySelector('[data-rec="watch"]').click();
    await until(() => BD().replaying);
    R = BD().replay;
    ok('Watch plays the saved one', R && R.flight && Math.abs(R.end - snap.dur) < 0.01 && !sim.menus.current, R ? `${R.end.toFixed(2)} s` : 'not playing');
    bu.endReplay(sim, true);
    await wait(50);
    ok('...and closing it comes back to the list', sim.state === 'paused' && sim.menus.current === 'pause' && !document.querySelector('[data-pause-sheet]').hidden);
    const delBtn = () => document.querySelector('[data-pause-item="recordings"] [data-rec-id] [data-rec="delete"]');
    delBtn().click();
    await until(() => /again/.test(delBtn().textContent));
    ok('Delete asks twice (it cannot be undone)', /again to delete/.test(delBtn().textContent) && (await ui().listRecs()).length === 1, delBtn().textContent);
    delBtn().click();
    await until(() => !document.querySelector('[data-pause-item="recordings"] [data-rec-id]'));
    ok('...the second tap deletes it', (await ui().listRecs()).length === 0);
    sim.resume();

    /* ---- 5: the 20-minute cap ---- */
    log('the cap');
    fly(5);
    D().start();
    D().advance(1205);
    const cap = D().stats.reasons.cap;
    await until(() => ui().card && ui().card.why === 'cap');
    c = ui().card;
    const capSnap = D().snapshot();
    ok('the cap: it stops itself at 20:00 and says so', !D().on && cap === 1 && c && /20:00 reached/.test(c.head), c && c.head);
    ok('...keeping every sample: 20 minutes at 15 Hz, under 450 KB', capSnap && Math.abs(capSnap.dur - 1200) < 0.1 && capSnap.n >= 17990 && capSnap.n <= 18010 && ui().card.text.includes('432 KB'), capSnap ? `${capSnap.n} samples, ${capSnap.dur.toFixed(1)} s, ${c.text.match(/\d+ KB/)}` : '');
    ui().closeCard();

    /* ---- 6: a crash stops it; the card waits for the crash card ---- */
    log('a crash');
    D().start();
    fly(60);
    const ac = sim.aircraft;
    ac.quat.setFromEuler(new THREE.Euler(-0.8, 0, 0, 'YXZ'));
    for (let i = 0; i < 1200 && !ac.crashed; i++) {
      ac.vel.set(0, -40, -40);
      sim.update(1 / 30);
    }
    fly(2);
    await until(() => ui().card && ui().card.why === 'crash');
    ok('a crash stops it and keeps it', !D().on && D().stats.reasons.crash >= 1 && ui().card && ui().card.why === 'crash');
    ok('...the card waits while the wreck is shown', sim.state !== 'flying' || !ui().card.shown, sim.state);
    // The crash card comes when the wreck's own shot is done (a slide, a sink): skip it, as a player may.
    for (let i = 0; i < 150 && sim.state !== 'debrief'; i++) {
      await wait(100);
      sim.step(0.1);
      if (BD().S.view && BD().S.view.skip && i > 10) BD().S.view.skip();
    }
    await until(() => ui().card.shown, 1500);
    await wait(350);
    ok('...then stands with the crash card (above it where there is room, else in the middle)', sim.state === 'debrief' && ui().card.shown && (ui().card.modal || ui().card.above), `${sim.state} ${JSON.stringify(ui().card)}`);
    // The owner, 2026-12-09: "the replay button after crash does nothing" — it was under this card's veil.
    const reach = (b) => {
      const q = b.getBoundingClientRect();
      const top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return top === b || b.contains(top);
    };
    const crashBtns = [...document.querySelectorAll('[data-screen="debrief"] [data-actions] button')].filter((b) => b.getClientRects().length);
    const dead = crashBtns.filter((b) => !reach(b)).map((b) => b.textContent);
    ok('...and takes no click that is not on it: every crash-card button ("Watch the replay", "Reset on the runway") is still reached', crashBtns.length >= 2 && dead.length === 0 && getComputedStyle(document.querySelector('.rec-wrap')).pointerEvents === 'none', `${crashBtns.length} buttons, under the card: ${dead.join(' | ') || 'none'}`);
    const disc = () => document.querySelector('[data-rec-card] [data-rec="discard"]');
    disc().click();
    ok('Discard asks twice', /again to discard/.test(disc().textContent) && ui().card, disc().textContent);
    disc().click();
    ok('...the second tap throws it away', !ui().card);
    clearTimeout(sim._crashDebriefT);

    /* ---- 6b: a Saved card does not stand in the way of the pause card ---- */
    log('a saved card and the pause card');
    await sim.startMode('free', calm);
    fly(30);
    D().start();
    fly(60);
    D().stop('user');
    await until(() => ui().card && ui().card.shown);
    document.querySelector('[data-rec-card] [data-rec="save"]').click();
    await until(() => ui().card && ui().card.saved);
    ok('saved in flight: the card stays, saying Saved', ui().card && ui().card.shown && /Saved/.test(ui().card.head));
    sim.pause();
    await until(() => !ui().card, 1500);
    const more = document.querySelector('[data-pause-more]');
    ok('...and goes when the pause card comes up: "More options" (where it said the recording is) is reached', !ui().card && sim.state === 'paused' && more && reach(more), JSON.stringify(ui().card));
    sim.resume();
    D().start();
    fly(40);
    D().stop('user');
    await until(() => ui().card && ui().card.shown);
    sim.pause();
    await wait(350);
    ok('an UNSAVED card stays over the pause card (it still has a question), and still takes no click that is not on it', ui().card && ui().card.shown && ui().card.modal && getComputedStyle(document.querySelector('.rec-wrap')).pointerEvents === 'none' && reach(document.querySelector('[data-rec-card] [data-rec="save"]')), JSON.stringify(ui().card));
    sim.resume();
    D().start();
    ok('starting a new recording leaves an unanswered card alone (only a Saved one is put away)', !!ui().card);
    D().stop('user');
    ui().closeCard();

    /* ---- 6c: a replay that breaks is closed, not left holding the game ---- */
    log('a replay that breaks');
    await sim.startMode('free', calm);
    fly(30);
    D().start();
    fly(60);
    const brk = D().stop('user');
    await until(() => ui().card && ui().card.shown);
    await ui().play(sim, brk, 'card');
    fly(3);
    const wasPlaying = BD().replaying && sim.state === 'paused';
    const warn = console.warn;
    console.warn = () => {};
    for (const f of BD().S.rec.frames) f.pos = null; // the next frame of it throws
    try {
      fly(2);
    } finally {
      console.warn = warn;
    }
    ok('a replay that throws mid-play is closed: the flight is given back (flying, HUD on) and the player is gone', wasPlaying && !BD().replaying && sim.state === 'flying' && !document.documentElement.classList.contains('is-replaying') && sim.hud.enabled !== false, `${wasPlaying} ${BD().replaying} ${sim.state} ${document.documentElement.className}`);
    ok('...and the recorder\'s card is back on screen, not hidden for the rest of the session', ui().card && ui().card.shown, JSON.stringify(ui().card));
    BD().S.warned = false;
    ui().closeCard();

    /* ---- 7: the crash replay's pre-roll survives pause / resume ---- */
    log('the crash replay after pause and resume');
    await sim.startMode('free', calm);
    fly(30);
    let sea = null;
    for (let rr = 3000; rr < 9000 && !sea; rr += 500) for (let a = 0; a < 360 && !sea; a += 15) {
      const x = Math.cos(a / 57.3) * rr;
      const z = Math.sin(a / 57.3) * rr;
      if (T.heightAt(x, z) < -20 && T.heightAt(x + 400, z) < -20) sea = { x, z };
    }
    ac.pos.set(sea.x, 260, sea.z);
    ac.vel.set(0, 0, -55);
    fly(60);
    sim.pause();
    fly(30);
    sim.resume();
    for (let i = 0; i < 900 && !sim.aircraft.crashed; i++) {
      sim.aircraft.quat.setFromEuler(new THREE.Euler(-0.9, 0, 0, 'YXZ'));
      sim.aircraft.vel.set(0, -45, -40);
      sim.update(1 / 30);
    }
    const rec = BD().S.rec;
    ok('the crash replay after pause / resume still opens 1.5 s before the hit (the "−0.0 s" lead was the clock, not the buffer)', rec && rec.pre.length >= 30 && rec.pre[0].t <= -1.2 && rec.wreck.inWater, rec ? `${rec.pre.length} poses from ${rec.pre[0].t.toFixed(2)} s` : 'no recording');
    for (let i = 0; i < 200 && rec && !rec.done; i++) {
      sim.update(1 / 30);
      clearTimeout(sim._crashDebriefT);
    }
    clearTimeout(sim._crashDebriefT);

    /* ---- 8: no key names on a touch screen ---- */
    log('touch words');
    const root = document.documentElement;
    const wasTouch = root.classList.contains('is-touch-device');
    root.classList.add('is-touch-device');
    bu.startReplay(sim, false);
    await bu.loadReplayPlayer();
    fly(2);
    const named = [...document.querySelectorAll('.breakup-replay-bar button')].map((b) => b.getAttribute('aria-label') || '').filter((s) => /\((Space|Esc|H|V|C|←|→|,|\.)\)|\(.+\)$/.test(s));
    ok('on a touch screen the replay buttons carry no key names ("Pause", not "Pause (Space)")', BD().replaying && named.length === 0, named.join(' | ') || 'none');
    ok('...and the skips say how far: "5 s"', /5 s/.test(document.querySelector('[data-replay="back"]').textContent) && /5 s/.test(document.querySelector('[data-replay="fwd"]').textContent));
    bu.endReplay(sim, false);
    if (!wasTouch) root.classList.remove('is-touch-device');

    /* ---- 9: the rescue's ending ---- */
    log('watch the rescue');
    await sim.startMode('free', calm);
    fly(10);
    const town = T.MAP.scenery.town;
    let field = null;
    for (let a = 0; a < 360 && !field; a += 20) {
      const x = town.cx + Math.sin(a / 57.3) * (town.radius + 120);
      const z = town.cz - Math.cos(a / 57.3) * (town.radius + 120);
      const h = T.heightAt(x, z);
      if (h > 3 && Math.abs(T.heightAt(x + 15, z) - h) < 1.5 && Math.abs(T.heightAt(x, z + 15) - h) < 1.5 && !T.isOnAnyRunway(x, z, 450)) field = { x, z };
    }
    sim.aircraft.reset({ pos: new THREE.Vector3(field.x, T.heightAt(field.x, field.z) + 1.2, field.z), headingDeg: 90, speed: 0, engineOn: false });
    sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brakes: 1 };
    for (let i = 0; i < 10; i++) sim.step(0.05);
    sim.aircraft.crash('Test: came down in a field');
    for (let i = 0; i < 30; i++) sim.step(0.1);
    for (let i = 0; i < 50 && sim.state !== 'debrief'; i++) {
      await wait(100);
      sim.step(0.02);
    }
    sim.override = null;
    const watch = document.querySelector('[data-screen="debrief"] [data-actions] [data-city-watch]');
    ok('the crash card offers "Watch the rescue"', !!watch, sim.state);
    if (watch) {
      watch.click();
      for (let i = 0; i < 20; i++) sim.step(0.1);
      const st = sim.cityEmergency.state();
      const line = document.querySelector('[data-city-status]');
      ok('watching: a progress line over "Back to results" says how far it has got', line && line.isConnected && /^Rescue \d+ of \d+ · .+/.test(line.textContent) && !!document.querySelector('[data-city-back]'), line ? line.textContent : 'no line');
      let seen = st.progress ? st.progress.done : 0;
      let rose = false;
      for (let t = 0; t < 1500 && !sim.menus.current; t++) {
        sim.step(0.1);
        const p = sim.cityEmergency.state().progress;
        if (p && p.done > seen) {
          rose = true;
          seen = p.done;
        }
      }
      ok('...and it counts up as the crews do their work', rose, `${seen}`);
      const title = document.querySelector('[data-screen="debrief"] [data-title]');
      const acts = [...document.querySelectorAll('[data-screen="debrief"] [data-actions] button')].map((b) => b.textContent);
      ok('the end: a "Rescued!" card with Fly again and Main menu, waiting for a tap (no sudden respawn)', sim.menus.current === 'debrief' && title && /Rescued!/.test(title.textContent) && acts.includes('Fly again') && acts.includes('Main menu') && sim.state === 'debrief' && sim.aircraft.crashed, `${title && title.textContent}: ${acts.join(' | ')}`);
      ok('...the progress line is gone with it', !document.querySelector('[data-city-status]') || !document.querySelector('[data-city-status]').isConnected);
    }
  } catch (err) {
    ok('ran to the end', false, String((err && err.stack) || err).slice(0, 400));
  } finally {
    try {
      if (BD().replaying) bu.endReplay(sim, false);
      if (D().on) D().stop('user');
      if (ui()) {
        ui().closeCard();
        await ui().clearAll();
      }
    } catch (e) {
      /* tidy */
    }
    sim.override = null;
    sim.autoPauseOnHide = autoWas;
  }
}
