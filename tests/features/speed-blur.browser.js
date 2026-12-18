/**
 * The speed blur for every aircraft, in the real game (src/features/speed-blur.js; the owner, 2026-12-17:
 * "turn the blur on for all fast planes"). Run with ?mute=1.
 *
 *   1. THE GATE: an F-22 low and fast is blurred, the same F-22 high is not, a Skylark slow is not; the
 *      Tower view (a lens that stands still) is not; Reduce flashing off, only the sleigh is.
 *   2. THE PICTURE: nothing black, nothing blown out, no NaN; the aeroplane as sharp in the Follow view as
 *      without the blur while the ground under it is softer; a hard roll lets go of the blur; a jump of the
 *      camera starts it again (a cut).
 *   3. THE OLD FAILURES (flicker.browser.js SPOTS, `lowFast`), flown again under the flicker suite's own limits.
 *
 * `check(sim, r, say)`; every import dynamic. Leaves the setting and the game on the menu as it found them.
 */
export async function check(sim, r, say = () => {}) {
  const SB = await import('../../src/features/speed-blur.js');
  const P = await import('../flicker-probe.js');
  const FL = await import('./flicker.browser.js');
  const THREE = await import('../../src/vendor/three.module.js');
  const { FLASH } = await import('../../src/render/flash-safety.js');
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  const startReduce = sim.settings.reduceFlashing;
  const startRM = sim.settings.reducedMotion;
  const origAuto = sim.autoPauseOnHide;
  const st = () => SB.speedBlurState();
  const base = { map: 'kestrel', view: 'chase', look: 'level', windKts: 10, at: { x: 1500, z: 0 }, heading: 90 };
  /** Steady flight (the probe's own: attitude and velocity held), `secs` of it drawn at 30 frames a second. */
  const fly = async (s, secs = 1.5) => {
    await P.setupScenario(sim, { ...base, ...s });
    for (let i = 0; i < Math.round(secs * 30); i++) sim.step(1 / 30, 1 / 60);
  };
  const done = () => {
    sim.override = null;
    if (sim._flickerRestore) sim._flickerRestore();
  };
  /** The canvas as it is now: { W, H, px } (rows bottom-up, as WebGL reads them). */
  const grab = () => {
    const gl = sim.renderer.getContext();
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return { W, H, px };
  };
  const luma = (g, x, y) => {
    const j = (y * g.W + x) * 4;
    return (0.2126 * g.px[j] + 0.7152 * g.px[j + 1] + 0.0722 * g.px[j + 2]) / 255;
  };
  /**
   * Mean brightness, and the mean step between neighbouring 4 x 4 blocks (how much detail there is at the
   * scale of a panel line or a window; a pixel's own jaggies, which any average of frames smooths, are not it).
   */
  const box = (g, x0, y0, x1, y1) => {
    const C = 4;
    const cols = Math.floor((x1 - x0) / C);
    const rows = Math.floor((y1 - y0) / C);
    const cell = new Float32Array(cols * rows);
    let sum = 0;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        let a = 0;
        for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) a += luma(g, x0 + i * C + x, y0 + j * C + y);
        cell[j * cols + i] = a / (C * C);
        sum += a / (C * C);
      }
    }
    let edge = 0;
    let n = 0;
    for (let j = 0; j < rows - 1; j++) {
      for (let i = 0; i < cols - 1; i++) {
        const l = cell[j * cols + i];
        edge += Math.abs(l - cell[j * cols + i + 1]) + Math.abs(l - cell[(j + 1) * cols + i]);
        n++;
      }
    }
    return { mean: sum / (cols * rows), edge: edge / Math.max(1, n) };
  };
  try {
    sim.autoPauseOnHide = false;
    sim.applySetting('reduceFlashing', true);
    r.ok('speed-blur: it is in the game (the frame is its to finish) and Reduce flashing is on', st().wrapped && FLASH.reduce === true);

    /* ---- 1. the gate ---- */
    say('speed-blur: an F-22 low and fast');
    await fly({ aircraft: 'f22', speed: 300, altFt: 400 });
    const lowFast = st();
    r.ok('speed-blur: an F-22 at 300 m/s and 400 ft: the ground streams (blurred, all of it)', lowFast.keep >= 0.88 && lowFast.have && Math.abs(lowFast.eyeSpeed - 300) < 15 && lowFast.eyeHeight > 60 && lowFast.eyeHeight < 200,
      JSON.stringify({ keep: +lowFast.keep.toFixed(3), eye: Math.round(lowFast.eyeSpeed), h: Math.round(lowFast.eyeHeight), flow: +lowFast.flow.toFixed(2) }));

    done();
    say('speed-blur: an A320 at 120 m/s and 400 ft');
    await fly({ aircraft: 'a320', speed: 120, altFt: 400 }, 1);
    r.ok('speed-blur: an airliner at 120 m/s and 400 ft is blurred too (it is the streaming, not the type)', st().keep >= 0.7 && st().have, `kept ${st().keep.toFixed(3)}, flow ${st().flow.toFixed(2)}`);
    done();

    /* ---- 2. the picture ---- */
    // Without the air streaks (features/speed-feel.js; none under Reduce motion): they cross the aeroplane and
    // are a different draw every frame, so they would be what is measured.
    say('speed-blur: the picture');
    sim.settings.reducedMotion = true;
    sim.rig.reducedMotion = true;
    await fly({ aircraft: 'f22', speed: 300, altFt: 400 });
    // The aeroplane's place on the screen (canvas pixels, bottom-up).
    const g1 = grab();
    const p = sim.model.position.clone().project(sim.camera);
    const cx = Math.round((p.x * 0.5 + 0.5) * g1.W);
    const cy = Math.round((p.y * 0.5 + 0.5) * g1.H);
    const bw = Math.round(g1.W * 0.05);
    const bh = Math.round(g1.H * 0.035);
    const plane = [Math.max(1, cx - bw), Math.max(1, cy - bh), Math.min(g1.W - 2, cx + bw), Math.min(g1.H - 2, cy + bh)];
    const ground = [Math.round(g1.W * 0.1), Math.round(g1.H * 0.04), Math.round(g1.W * 0.9), Math.round(g1.H * 0.22)];
    const all = box(g1, 1, 1, g1.W - 2, g1.H - 2);
    r.ok('speed-blur: the picture is a picture (not black, not blown out, no NaN)', all.mean > 0.05 && all.mean < 0.97 && Number.isFinite(all.mean) && all.edge > 0.0003, `mean ${all.mean.toFixed(3)}, detail ${all.edge.toFixed(4)}`);
    const planeOn = box(g1, ...plane);
    const groundOn = box(g1, ...ground);
    // The same flight, the next frames, with none of it.
    SB.speedBlurForce(0);
    sim.step(1 / 30, 1 / 60);
    sim.step(1 / 30, 1 / 60);
    const g0 = grab();
    SB.speedBlurForce(null);
    const planeOff = box(g0, ...plane);
    const groundOff = box(g0, ...ground);
    r.ok('speed-blur: the aeroplane is as sharp in the Follow view as without it', planeOn.edge >= planeOff.edge * 0.9 && Math.abs(planeOn.mean - planeOff.mean) < 0.1,
      `detail ${planeOn.edge.toFixed(4)} with, ${planeOff.edge.toFixed(4)} without; brightness ${planeOn.mean.toFixed(3)} / ${planeOff.mean.toFixed(3)}`);
    r.ok('speed-blur: the ground under it is softer (it streams), and as bright (but for the two frames between)', groundOn.edge < groundOff.edge * 0.8 && Math.abs(groundOn.mean - groundOff.mean) < 0.1,
      `detail ${groundOn.edge.toFixed(4)} with, ${groundOff.edge.toFixed(4)} without; brightness ${groundOn.mean.toFixed(3)} / ${groundOff.mean.toFixed(3)}`);

    say('speed-blur: a hard roll, a cut');
    for (let i = 0; i < 20; i++) sim.step(1 / 30, 1 / 60);
    const before = st().keep;
    // A roll of 180 degrees a second, about its own nose.
    const ac = sim.aircraft;
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (6 * Math.PI) / 180);
    let least = 1;
    let most = 0;
    for (let i = 0; i < 8; i++) {
      ac.quat.multiply(q);
      sim.step(1 / 30, 1 / 60);
      least = Math.min(least, st().keep);
      most = Math.max(most, st().movedDeg);
    }
    r.ok('speed-blur: a hard roll lets go of it (the aeroplane is not smeared round its nose)', before >= 0.88 && least < 0.3, `kept ${before.toFixed(2)} steady, ${least.toFixed(2)} rolling; its image moved up to ${most.toFixed(2)} degrees a frame`);
    for (let i = 0; i < 12; i++) sim.step(1 / 30, 1 / 60);
    r.ok('speed-blur: ...and steady again it comes back', st().keep >= 0.6, `kept ${st().keep.toFixed(2)}`);
    const cuts = st().cuts;
    sim.rig.setMode('wing');
    sim.step(1 / 30, 1 / 60);
    r.ok('speed-blur: another view is a cut (nothing of the old picture in the new one)', st().cuts === cuts + 1, `${cuts} -> ${st().cuts}`);
    sim.rig.setMode('chase');
    done();
    sim.settings.reducedMotion = startRM;
    sim.rig.reducedMotion = !!startRM;

    say('speed-blur: high, slow, the Tower');
    await fly({ aircraft: 'f22', speed: 300, altFt: 30000 }, 1);
    r.ok('speed-blur: the same F-22 at 30,000 ft: none, the picture as it always was', st().keep === 0 && !st().have, JSON.stringify({ keep: st().keep, flow: +st().flow.toFixed(3) }));
    done();
    await fly({ aircraft: 'skylark', speed: 50, altFt: 3000 }, 1);
    r.ok('speed-blur: a Skylark at 50 m/s and 3,000 ft: none', st().keep === 0 && !st().have, JSON.stringify({ keep: st().keep, flow: +st().flow.toFixed(3) }));
    done();
    await fly({ aircraft: 'f22', speed: 300, altFt: 400, view: 'tower' }, 1);
    r.ok('speed-blur: the Tower view (its lens stands still): none', st().keep === 0, JSON.stringify({ keep: st().keep, eye: Math.round(st().eyeSpeed) }));
    done();

    say('speed-blur: Reduce flashing off');
    sim.applySetting('reduceFlashing', false);
    await fly({ aircraft: 'f22', speed: 300, altFt: 400 }, 1);
    r.ok('speed-blur: Reduce flashing off: an F-22 low and fast is as sharp as ever', FLASH.reduce === false && st().keep === 0 && !st().have, `keep ${st().keep}`);
    done();
    await fly({ aircraft: 'sleigh', speed: 1700, altFt: 400 }, 1);
    r.ok('speed-blur: Reduce flashing off: the sleigh keeps its own', st().keep > 0.5, `keep ${st().keep.toFixed(3)}`);
    done();
    sim.applySetting('reduceFlashing', true);

    /* ---- 3. the old failures ---- */
    for (const s of FL.SPOTS.filter((x) => x.lowFast)) {
      say(`speed-blur: ${s.name}`);
      const m = await P.runScenario(sim, s, { frames: 60, fps: 30, raycast: false });
      r.ok(`speed-blur: ${s.name} — under ${pct(FL.FLICKER_MAX)} of the screen flickers${s.was != null ? ` (was ${pct(s.was)})` : ''}`, m.percArea <= FL.FLICKER_MAX, `${pct(m.percArea)}, worst window ${pct(m.percWindow)}; kept ${st().keep.toFixed(3)}`);
      r.ok(`speed-blur: ${s.name} — WCAG flashing under ${pct(FL.WCAG_WINDOW_MAX)} of any 10-degree field`, m.wcagWindow <= FL.WCAG_WINDOW_MAX, `${pct(m.wcagWindow)} (area ${pct(m.wcagArea)})`);
    }
  } finally {
    SB.speedBlurForce(null);
    done();
    sim.settings.reducedMotion = startRM;
    sim.rig.reducedMotion = !!startRM;
    sim.applySetting('reduceFlashing', startReduce !== false);
    sim.autoPauseOnHide = origAuto;
    try { sim.quitToMenu('main'); } catch (e) { /* */ }
  }
}
