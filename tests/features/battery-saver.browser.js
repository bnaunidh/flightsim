/**
 * BATTERY SAVER and the menus' idle frames (Performance & Battery, v83.1).
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/battery-saver.browser.js check "" 1
 *
 * The loop is driven by hand (sim._tick with made-up display timestamps; the
 * real requestAnimationFrame is held for the length of the check) and the
 * draws counted by standing in for sim.renderFrame:
 *   - the setting is in Settings > Graphics (Auto / On / Off), finger-sized;
 *     Auto follows a battery (on unplugged, off charging, off where the browser
 *     cannot say: Safari);
 *   - On: the picture a step smaller, half-size shadows, fewer clouds; Off puts
 *     the tier's own back;
 *   - On, flying: 30 draws a second on a 60 Hz display AND on a 120 Hz one
 *     (every 2nd / 4th display frame), evenly spaced; Off: every frame;
 *   - a hidden tab: no draw and no update;
 *   - paused: one draw on the way in, then none while nothing changes (On),
 *     at most the 2 s safety draw (Off); a change (a resize) draws again;
 *   - the front page's backdrop at 20 Hz (Off) and 12 Hz (On);
 *   - the background features ticked every 2nd live frame (3rd high up) with
 *     the time since; every frame from a check's step();
 *   - the flight model at 30 fps lands where it does at 60;
 *   - sound off: the AudioContext sleeps, and a one-shot asked for then is dropped.
 */
export const id = 'battery-saver';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r) {
  const BS = await import('../../src/features/battery-saver.js');
  const s0 = { setting: sim.settings.batterySaver, state: sim.state };
  const raf = window.requestAnimationFrame;
  const realRender = sim.renderFrame;
  let draws = 0;
  let drawTimes = [];
  let clockT = performance.now() + 1e6; // ahead of the real frames the loop saw before the check
  window.requestAnimationFrame = () => 0;
  // A display at `hz` for `secs`: the loop's frames, with the draws counted.
  const display = async (hz, secs, { realMs = 0 } = {}) => {
    draws = 0;
    drawTimes = [];
    const n = Math.round(hz * secs);
    for (let i = 0; i < n; i++) {
      clockT += 1000 / hz;
      sim._tick(clockT);
      if (realMs) await sleep(realMs);
    }
    return draws;
  };
  sim.renderFrame = function (live) {
    if (live) {
      draws++;
      drawTimes.push(clockT);
      return undefined;
    }
    return realRender.call(this, live);
  };
  try {
    r.ok('battery-saver: the loop can be driven (sim._tick) and the feature is in (sim.pace, sim.backdropSkip)', typeof sim._tick === 'function' && typeof sim.pace === 'function' && typeof sim.backdropSkip === 'function');

    /* ---------- the setting ---------- */
    const menus = sim.menus;
    menus.show('settings');
    const tab = menus.screens.settings.querySelector('[data-tab="graphics"]');
    if (tab) tab.click();
    await sleep(50);
    const sel = menus.screens.settings.querySelector('select[data-set="batterySaver"]');
    r.ok('battery-saver: the Battery saver choice is in Settings > Graphics with Auto / On / Off', !!sel && [...sel.options].map((o) => o.value).join(',') === 'auto,on,off', sel ? [...sel.options].map((o) => o.value).join(',') : 'missing');
    if (sel) {
      const h = (sel.closest('label') || sel).getBoundingClientRect().height;
      r.ok('battery-saver: ...finger-sized (>= 40 px)', h >= 40, `${Math.round(h)} px`);
    }
    menus.show('main');
    r.ok('battery-saver: Auto follows the battery: on unplugged, off charging, off where the browser cannot say (Safari)',
      BS.saverActive('auto', { charging: false }) && !BS.saverActive('auto', { charging: true }) && !BS.saverActive('auto', null) && BS.saverActive('on', null) && !BS.saverActive('off', { charging: false }));
    r.ok('battery-saver: the default is Auto, and Auto is off in this browser on mains or without a battery to ask', s0.setting === 'auto' && sim.saverState().active === saverWouldBe(sim), JSON.stringify(sim.saverState()));

    /* ---------- On / Off: resolution, shadows, clouds ---------- */
    sim.applySetting('batterySaver', 'off');
    const q = sim.qualityBuilt || sim.settings.quality;
    const prOff = sim.renderer.getPixelRatio();
    const shOff = sim.saverState().shadowMap;
    sim.applySetting('batterySaver', 'on');
    let st = sim.saverState();
    const prOn = sim.renderer.getPixelRatio();
    r.ok('battery-saver: On draws the picture a step smaller (x0.85)', st.active && Math.abs(prOn / prOff - 0.85) < 0.01, `${prOff} > ${prOn}`);
    r.ok('battery-saver: On draws 70% of the clouds', st.clouds === 0.7, String(st.clouds));
    r.ok('battery-saver: On halves the sun shadow map (not under 1024; none on Low)', !sim.sky.shadowsEnabled || st.shadowMap === Math.max(1024, shOff / 2), `${q}: ${shOff} > ${st.shadowMap}`);
    r.ok('battery-saver: the setting is saved', sim.settings.batterySaver === 'on');

    /* ---------- pacing, flying ---------- */
    await sim.startMode('free', { aircraft: 'skylark', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
    if (sim.state === 'paused') sim.resume();
    r.ok('battery-saver: (a flight is up)', sim.state === 'flying', sim.state);
    await display(60, 0.5);
    const on60 = await display(60, 2);
    const gaps = drawTimes.slice(1).map((t, i) => t - drawTimes[i]);
    const even = gaps.every((g) => Math.abs(g - 1000 / 30) < 1);
    r.ok('battery-saver: On, 60 Hz display: 30 draws a second (every other frame), evenly spaced', Math.abs(on60 - 60) <= 1 && even, `${on60} draws in 2 s; gaps ${[...new Set(gaps.map((g) => g.toFixed(1)))].join(',')}`);
    const on120 = await display(120, 2);
    r.ok('battery-saver: On, 120 Hz display (an iPad Pro): 30 draws a second (every 4th frame)', Math.abs(on120 - 60) <= 1, `${on120} draws in 2 s`);
    const on75 = await display(75, 2);
    r.ok('battery-saver: On, 75 Hz display: 30 a second on average', Math.abs(on75 - 60) <= 2, `${on75} draws in 2 s`);
    sim.applySetting('batterySaver', 'off');
    const off60 = await display(60, 2);
    r.ok('battery-saver: Off, 60 Hz: every frame is drawn (as before)', off60 === 120, `${off60} draws in 2 s`);
    const off120 = await display(120, 1);
    r.ok('battery-saver: Off, 120 Hz: every frame is drawn (as before)', off120 === 120, `${off120} draws in 1 s`);
    r.ok('battery-saver: Off puts the full picture back', Math.abs(sim.renderer.getPixelRatio() - prOff) < 1e-6, `${sim.renderer.getPixelRatio()} vs ${prOff}`);

    /* ---------- a hidden tab ---------- */
    const upd = sim.update;
    let updates = 0;
    sim.update = function (dt) { updates++; return upd.call(this, dt); };
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    sim.autoPauseOnHide = false;
    const hid = await display(60, 1);
    delete document.hidden;
    sim.autoPauseOnHide = true;
    r.ok('battery-saver: a hidden tab draws nothing and runs nothing', hid === 0 && updates === 0, `${hid} draws, ${updates} updates`);
    sim.update = upd;

    /* ---------- paused: a static picture ---------- */
    for (const mode of ['on', 'off']) {
      sim.applySetting('batterySaver', mode);
      if (sim.state !== 'flying') sim.resume();
      sim.step(4); // the chase view settled behind the aeroplane, as after any real flying
      sim.pause();
      // The chase view eases to a stop behind the parked aeroplane (a second or two of frames), then nothing moves.
      await display(60, 3, { realMs: 16 });
      const upd2 = sim.update;
      let ticks = 0;
      sim.update = function (dt) { ticks++; return upd2.call(this, dt); };
      const still = await display(60, 1, { realMs: 16 });
      sim.update = upd2;
      const cap = mode === 'on' ? 10 : 20;
      r.ok(`battery-saver: paused (${mode}), the game ticks at ${cap} a second behind the card, not 60`, Math.abs(ticks - cap) <= 1, `${ticks} updates for 60 display frames`);
      r.ok(`battery-saver: paused (${mode}), nothing changing: ${mode === 'on' ? 'no draws' : 'at most the 2 s safety draw'}`, mode === 'on' ? still === 0 : still <= 1, `${still} draws in about a second`);
      sim.onResize();
      const after = await display(60, 0.05);
      r.ok(`battery-saver: paused (${mode}), a change (a resize) draws it again`, after >= 1, `${after}`);
      sim.resume();
    }

    /* ---------- the front page ---------- */
    sim.quitToMenu();
    menus.show('main');
    for (const [mode, want] of [['off', 20], ['on', 12]]) {
      sim.applySetting('batterySaver', mode);
      await display(60, 0.2, { realMs: 16 });
      const t0 = performance.now();
      const n = await display(60, 1, { realMs: 16 });
      const secs = (performance.now() - t0) / 1000;
      const hz = n / secs;
      r.ok(`battery-saver: the front page's backdrop at ${want} Hz (${mode})`, Math.abs(hz - want) <= want * 0.3, `${n} draws in ${secs.toFixed(2)} s = ${hz.toFixed(1)} Hz`);
    }
    // Another menu page is static too.
    sim.applySetting('batterySaver', 'on');
    menus.show('settings');
    await display(60, 3, { realMs: 16 });
    const settingsDraws = await display(60, 1, { realMs: 16 });
    r.ok('battery-saver: Settings over the menu (On): no draws while nothing changes', settingsDraws === 0, `${settingsDraws}`);
    menus.show('main');

    /* ---------- the background's tick rate ---------- */
    let calls = 0;
    let got = 0;
    const f = BS.throttled((s, d) => { calls++; got += d; });
    const fake = { batterySaving: true, _liveFrame: true, state: 'flying', mode: 'free', aircraft: { agl: 100 } };
    for (let i = 0; i < 60; i++) f(fake, 1 / 30);
    r.ok('battery-saver: On, a background feature is ticked every 2nd frame with the time since (low)', calls === 30 && Math.abs(got - 2) < 1e-9, `${calls} ticks, ${got.toFixed(3)} s`);
    calls = 0; got = 0;
    fake.aircraft.agl = 1200;
    for (let i = 0; i < 60; i++) f(fake, 1 / 30);
    r.ok('battery-saver: ...every 3rd 400 m up', calls === 20, `${calls}`);
    calls = 0;
    fake._liveFrame = false;
    for (let i = 0; i < 60; i++) f(fake, 1 / 60);
    r.ok('battery-saver: ...and every one from a check (not a live frame)', calls === 60, `${calls}`);
    const wrapped = (await import('../../src/game/extensions.js')).extensions().filter((e) => BS.SAVER.background.includes(e.id));
    r.ok('battery-saver: the street life and the airfield\'s people are the ones throttled', wrapped.length > 0 && wrapped.every((e) => e.__saverWrapped), wrapped.map((e) => `${e.id}:${!!e.__saverWrapped}`).join(' '));
  } catch (err) {
    r.ok('battery-saver: the checks ran to the end', false, String((err && err.stack) || err).slice(0, 500));
  } finally {
    sim.renderFrame = realRender;
    window.requestAnimationFrame = raf;
    try { delete document.hidden; } catch (e) { /* fine */ }
  }

  /* ---------- the flight model at 30 fps ---------- */
  try {
    const fly = async (dt) => {
      if (sim.state !== 'menu') sim.quitToMenu();
      await sim.startMode('free', { aircraft: 'skylark', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
      if (sim.state === 'paused') sim.resume();
      sim.override = { throttle: 0.8, pitch: 0.05, roll: 0.1, yaw: 0 };
      sim.step(12, dt);
      const a = sim.aircraft;
      const out = { x: a.pos.x, y: a.pos.y, z: a.pos.z, v: a.vel.length() };
      sim.override = null;
      return out;
    };
    const a60 = await fly(1 / 60);
    const a30 = await fly(1 / 30);
    const d = Math.hypot(a60.x - a30.x, a60.y - a30.y, a60.z - a30.z);
    r.ok('battery-saver: the flight model at 30 fps lands within 2 m of 60 fps after 12 s of a climbing turn', d < 2 && Math.abs(a60.v - a30.v) < 0.5, `${d.toFixed(2)} m apart, ${a60.v.toFixed(2)} vs ${a30.v.toFixed(2)} m/s`);
  } catch (err) {
    r.ok('battery-saver: the flight-model check ran', false, String(err && err.message));
  }

  /* ---------- sound off: the context sleeps ---------- */
  try {
    const m = sim.audio && sim.audio.mixer;
    if (!sim.audio.available || !m.ctx) {
      r.ok('battery-saver: sound off sleeps the audio (no Web Audio started here: nothing running)', true);
    } else {
      if (!sim.settings.muted) sim.applySetting('muted', true);
      await sleep(100);
      r.ok('battery-saver: sound off: the AudioContext sleeps (suspended)', m.ctx.__asleep === true && m.ctx.state !== 'running', `${m.ctx.state}, asleep ${m.ctx.__asleep}`);
      const src = m.ctx.createBufferSource();
      src.buffer = m.ctx.createBuffer(1, 4800, 48000);
      src.connect(m.ctx.destination);
      src.start();
      r.ok('battery-saver: ...and a one-shot asked for meanwhile is dropped, not queued for the unmute', src.__asleepStart === true);
      m.resume(); // a gesture while muted: stays asleep
      await sleep(50);
      r.ok('battery-saver: ...a tap while the sound is off does not wake it', m.ctx.__asleep === true && m.ctx.state !== 'running', m.ctx.state);
    }
  } catch (err) {
    r.ok('battery-saver: the sound check ran', false, String(err && err.message));
  }

  try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) { /* fine */ }
  sim.applySetting('batterySaver', s0.setting || 'auto');
}


function saverWouldBe(sim) {
  const st = sim.saverState();
  return st.battery ? !st.battery.charging : false;
}
