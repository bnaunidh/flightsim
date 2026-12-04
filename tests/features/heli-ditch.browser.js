/**
 * A HELICOPTER ON THE SEA, IN THE BROWSER (features/ditching.js, v83.1).
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/heli-ditch.browser.js check "" 1
 *
 * Bug Test Team C: a helicopter let down onto the sea hovered with its skids
 * in the water for ever. In the real game, on real keys: the Skyhook taken
 * out over open sea and Ctrl held — the card says OVER WATER under 3 m, she
 * ditches gently, the floats come out, she sits upright, the rescue comes and
 * the Ditching card follows; a Black Hawk (no floats) rolls over slowly; and
 * both scenes stay under the flicker line with Reduce flashing on.
 */
const KEYS = { Shift: ['ShiftLeft', 'Shift'], Ctrl: ['ControlLeft', 'Control'] };

export async function check(sim, r, say = () => {}) {
  const press = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { code: KEYS[k][0], key: KEYS[k][1], bubbles: true }));
  const release = (k) => window.dispatchEvent(new KeyboardEvent('keyup', { code: KEYS[k][0], key: KEYS[k][1], bubbles: true }));
  const ac = () => sim.aircraft;
  const text = (el) => (el && el.textContent ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : String(v));
  const DT = 1 / 15;
  const run = (secs, each) => {
    const n = Math.max(1, Math.round(secs / DT));
    for (let i = 0; i < n; i++) {
      if (sim.state === 'paused' && typeof sim.resume === 'function') sim.resume();
      sim.step(DT);
      if (each && each() === true) return true;
    }
    return false;
  };
  const T = await import('../../src/world/terrain.js');
  const origRender = sim.renderer.render;
  const origAutoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const origUnlocking = sim._unlocking;
  if (sim.audio && !sim.audio.started) sim._unlocking = true;
  const origFlash = sim.settings ? sim.settings.reduceFlashing : undefined;
  try {
    sim.renderer.render = () => {};
    if (sim.applySetting) sim.applySetting('reduceFlashing', true);
    let SEA = null;
    for (let rr = 1500; rr < 9000 && !SEA; rr += 250) {
      for (let a = 0; a < 16 && !SEA; a++) {
        const x = Math.cos((a / 16) * Math.PI * 2) * rr;
        const z = Math.sin((a / 16) * Math.PI * 2) * rr;
        let deep = true;
        for (const [dx, dz] of [[0, 0], [60, 0], [-60, 0], [0, 60], [0, -60]]) if (T.heightAt(x + dx, z + dz) > -6 || T.platformAt(x + dx, z + dz) || T.obstacleAt(x + dx, 5, z + dz)) deep = false;
        if (deep) SEA = { x, z };
      }
    }
    r.ok('heli-ditch: there is open sea to ditch in', !!SEA, SEA ? `${Math.round(SEA.x)}, ${Math.round(SEA.z)}` : 'none');
    if (!SEA) return;

    /** Free Flight in `type`, lifted to 20 m, then carried out over the sea at the same height above it. */
    const outOverSea = async (type) => {
      for (const k in KEYS) release(k);
      if (sim.applyDifficulty) sim.applyDifficulty('normal');
      if (sim.settings) sim.settings.heliAssist = true;
      if (sim.switchGame) sim.switchGame('heli');
      await sim.startMode('free', { aircraft: type, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 250 });
      run(1);
      press('Shift');
      run(20, () => ac().rotor && ac().rotor.heightAbove + Math.max(0, ac().vs) * 1.2 > 20);
      release('Shift');
      run(4);
      const h = ac().rotor.heightAbove;
      const low = ac().pos.y - (ac().pos.y - ac().agl) - h; // skid offset below the middle
      ac().pos.set(SEA.x, h + low, SEA.z);
      ac().vel.set(0, 0, 0);
      run(6);
    };
    const flicker = async (label) => {
      const Probe = await import('../flicker-probe.js');
      const FB = await import('./flicker.browser.js');
      sim.renderer.render = origRender;
      const m = await Probe.measure(sim, { frames: 45, fps: 30, warm: 1, raycast: false });
      sim.renderer.render = () => {};
      r.ok(`heli-ditch flicker: ${label} stays under the line (Reduce flashing on)`, m.percArea <= FB.FLICKER_MAX && m.wcagWindow <= FB.WCAG_WINDOW_MAX, `perc ${(m.percArea * 100).toFixed(2)}%, WCAG window ${(m.wcagWindow * 100).toFixed(2)}%`);
    };

    /* ---- the Skyhook ---- */
    await outOverSea('harrier');
    let sawWarn = '';
    let touchVs = 0;
    press('Ctrl');
    run(80, () => {
      const c = text(sim.hud && sim.hud.heliState);
      if (/OVER WATER/.test(c)) sawWarn = `${c}: ${text(sim.hud.heliSay)}`;
      if (!ac().ditched) touchVs = ac().vs;
      return ac().ditched || ac().crashed;
    });
    release('Ctrl');
    const st = sim.ditching ? sim.ditching.state() : {};
    r.ok('heli-ditch: Skyhook, Ctrl held over the sea — she ditches gently instead of hovering with her skids in the water', ac().ditched && !ac().crashed && st.heli && touchVs > -1.2, `ditched ${ac().ditched}, crashed ${ac().crashed} ${ac().crashReason || ''}, ${f1(touchVs)} m/s onto the water`);
    r.ok('heli-ditch: the card warned OVER WATER on the way down', /OVER WATER/.test(sawWarn) && /ditch/i.test(sawWarn), sawWarn || 'never');
    run(4);
    const st2 = sim.ditching.state();
    const b = ac().readouts();
    r.ok('heli-ditch: the floats are out and she sits upright on them', st2.floats && st2.bags > 0.99 && Math.abs(b.bank) < 3 && Math.abs(b.pitch) < 4, `floats ${st2.floats}, bags ${f1(st2.bags * 100)}%, bank ${f1(b.bank)} pitch ${f1(b.pitch)}`);
    await flicker('the Skyhook afloat on her floats');
    run(50);
    const card = document.querySelector('[data-screen="debrief"]');
    r.ok('heli-ditch: the rescue comes and the Ditching card follows', sim.state === 'debrief' && /Ditching/.test(text(card)) && /floats/i.test(text(card)), `${sim.state}: ${text(card).slice(0, 140)}`);

    /* ---- the Black Hawk: no floats ---- */
    await outOverSea('uh60');
    press('Ctrl');
    run(80, () => ac().ditched || ac().crashed);
    release('Ctrl');
    // The tilt off upright, from the machine's own up vector (a bank readout jumps past 90 degrees).
    const THREE = await import('../../src/vendor/three.module.js');
    const upV = new THREE.Vector3();
    const tilt = () => (Math.acos(Math.max(-1, Math.min(1, ac().up(upV).y))) * 180) / Math.PI;
    let fastest = 0;
    let last = tilt();
    const watch = () => {
      const tt = tilt();
      fastest = Math.max(fastest, Math.abs(tt - last) / DT);
      last = tt;
    };
    run(5, watch);
    await flicker('the Black Hawk rolling over');
    last = tilt();
    run(8, watch);
    const st3 = sim.ditching.state();
    r.ok('heli-ditch: the Black Hawk has no floats — she ditches and rolls over slowly', ac().ditched && !ac().crashed && !st3.floats && tilt() > 120 && fastest < 40, `ditched ${ac().ditched}, ${f1(tilt())} deg off upright, fastest ${f1(fastest)} deg/s`);
  } catch (e) {
    r.ok('heli-ditch ran without throwing', false, (e && e.stack) || String(e));
  } finally {
    for (const k in KEYS) release(k);
    if (sim.applySetting && origFlash !== undefined) sim.applySetting('reduceFlashing', origFlash);
    sim.renderer.render = origRender;
    sim.autoPauseOnHide = origAutoPause;
    sim._unlocking = origUnlocking;
  }
}
