/**
 * THE SEA AND THE LAND FROM THE AIR, in the page (render/ocean-material.js,
 * world/land-look.js, render/height-fog.js; 2026-12-16):
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/ocean-air.browser.js check "" 1
 *
 *   1. THE SEA RENDERS on Low, Medium and High: its shader compiles (no
 *      program error), nothing in the picture of open sea or of the shelf is
 *      black or broken, and the sea is sea-coloured (bluer than it is red).
 *      Low has no shore map and none of the new uniforms; Medium and High do.
 *   2. DEPTH: looking straight down, the water over the shelf by a beach is
 *      lighter and greener than the water a kilometre and a half out.
 *   3. STEADY: from a cruise over the sea, toward the sun's glitter, and again
 *      in a gale with whitecaps, the picture does not flicker (the flicker
 *      probe's own measures and the flicker check's own limits), and the
 *      frame's mean brightness does not swing.
 *   4. THE LAND: the island from 2,000 m is drawn on every tier, in shades, in
 *      a real green, and Medium's is not washed out by the clear air's haze.
 *
 * Leaves the quality, the map and the menu as it found them.
 */
export const id = 'ocean-air';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r, say = () => {}) {
  const P = await import('../flicker-probe.js');
  const T = await import('../../src/world/terrain.js');
  const SU = await import('../../src/render/surfaces.js');
  const HF = await import('../../src/render/height-fog.js');
  const { FLICKER_MAX, WCAG_WINDOW_MAX } = await import('./flicker.browser.js');
  await sim.featuresReady;
  const before = { quality: sim.settings.quality, auto: sim.settings.qualityAuto, map: sim.settings.map, check: sim.renderer.debug.checkShaderErrors };
  const gl = sim.renderer.getContext();
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  const quality = async (q) => {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (sim.settings.quality !== q || sim.settings.qualityAuto) {
      sim.applySetting('quality', q);
      await sleep(600);
    }
  };
  const fly = async (opts = {}) => {
    await P.setupScenario(sim, { map: 'kestrel', altFt: 6500, speed: 70, windKts: 8, skyClock: P.SKY_CLOCK, ...opts });
    for (let i = 0; i < 12; i++) sim.step(1 / 30);
  };
  /** The frame from here, the season's snow off: a box of it (fractions of the frame) as mean [r, g, b] 0..1, the darkest pixel, and how its 16 x 16 blocks differ. */
  const look = (pos, at, box = [0.25, 0.25, 0.75, 0.75]) => {
    for (let i = 0; i < 2; i++) {
      sim.camera.position.set(...pos);
      sim.camera.lookAt(...at);
      sim.camera.updateMatrixWorld(true);
      SU.SNOW_COVER.value = 0;
      SU.SNOW_BEACH.value = 0;
      if (sim.ocean && sim.ocean.follow) sim.ocean.follow({ x: pos[0], z: pos[2] });
      sim.renderFrame();
    }
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const x0 = Math.floor(W * box[0]);
    const y0 = Math.floor(H * (1 - box[3]));
    const w = Math.floor(W * (box[2] - box[0]));
    const h = Math.floor(H * (box[3] - box[1]));
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(x0, y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const sum = [0, 0, 0];
    let darkest = 765;
    let black = 0;
    const B = 16;
    const bw = Math.floor(w / B);
    const bh = Math.floor(h / B);
    const blocks = new Float64Array(B * B);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const k = (y * w + x) * 4;
        const s = px[k] + px[k + 1] + px[k + 2];
        sum[0] += px[k];
        sum[1] += px[k + 1];
        sum[2] += px[k + 2];
        if (s < darkest) darkest = s;
        if (s < 9) black++;
        const bx = Math.min(B - 1, Math.floor(x / bw));
        const by = Math.min(B - 1, Math.floor(y / bh));
        blocks[by * B + bx] += (0.3 * px[k] + 0.59 * px[k + 1] + 0.11 * px[k + 2]) / 255;
      }
    }
    const n = w * h;
    let bm = 0;
    for (let i = 0; i < B * B; i++) {
      blocks[i] /= bw * bh;
      bm += blocks[i];
    }
    bm /= B * B;
    let bv = 0;
    for (let i = 0; i < B * B; i++) bv += (blocks[i] - bm) ** 2;
    const mean = sum.map((v) => v / n / 255);
    return { mean, luma: 0.3 * mean[0] + 0.59 * mean[1] + 0.11 * mean[2], darkest, black: black / n, shades: Math.sqrt(bv / (B * B)) / Math.max(1e-6, bm) };
  };
  // Kestrel's east coast on z = 0: where the ground goes under.
  const coastX = () => {
    let lo = 400;
    let hi = 4600;
    for (let k = 0; k < 30; k++) {
      const m = (lo + hi) / 2;
      if (T.heightAt(m, 0) > 0) lo = m;
      else hi = m;
    }
    return (lo + hi) / 2;
  };
  const errors = [];
  const onErr = sim.renderer.debug.onShaderError;
  sim.renderer.debug.checkShaderErrors = true;
  sim.renderer.debug.onShaderError = (g, program, vs, fs) => {
    errors.push((g.getProgramInfoLog(program) || g.getShaderInfoLog(fs) || g.getShaderInfoLog(vs) || 'shader error').slice(0, 200));
  };

  try {
    const landShades = {};
    for (const q of ['low', 'medium', 'high']) {
      say(`ocean-air: ${q}`);
      await quality(q);
      await fly();
      const u = sim.ocean.deepMat.uniforms;
      const rich = q !== 'low';
      r.ok(`ocean-air ${q}: the sea is the ${rich ? 'full' : 'cheap'} one`, sim.ocean.quality === q && sim.ocean.deepMat.defines.WATER_DETAIL === (rich ? 1 : 0) && !!u.uShoreMap === rich && !!(sim.ocean.depthField && sim.ocean.depthField.shore) === rich,
        `built ${sim.ocean.quality}, detail ${sim.ocean.deepMat.defines.WATER_DETAIL}, shore ${!!u.uShoreMap}`);
      const cx = coastX();
      // Open sea from a cruise, the horizon out of the box; then straight down on the shelf and on deep water.
      const open = look([cx + 5200, 2000, 5200], [cx + 9000, 0, 9000], [0.2, 0.55, 0.8, 0.95]);
      r.ok(`ocean-air ${q}: open sea from 2,000 m is drawn, nothing black or broken`, open.black === 0 && open.darkest > 24 && open.luma > 0.08 && open.luma < 0.7 && Number.isFinite(open.luma), `luma ${open.luma.toFixed(3)}, darkest ${open.darkest}, black ${pct(open.black)}`);
      r.ok(`ocean-air ${q}: the sea is sea-coloured`, open.mean[2] > open.mean[0] * 1.3 && open.mean[2] >= open.mean[1] * 0.9, open.mean.map((v) => v.toFixed(3)).join(' '));
      const shelf = look([cx + 45, 500, 0], [cx + 45, 0, 1], [0.5, 0.35, 0.62, 0.65]);
      const deep = look([cx + 1500, 500, 0], [cx + 1500, 0, 1], [0.35, 0.35, 0.65, 0.65]);
      r.ok(`ocean-air ${q}: the shelf by the beach is lighter than the water 1.5 km out`, shelf.luma > deep.luma * 1.25 && shelf.black === 0 && deep.black === 0, `${shelf.luma.toFixed(3)} against ${deep.luma.toFixed(3)}`);
      r.ok(`ocean-air ${q}: …and greener`, shelf.mean[1] / Math.max(1e-3, shelf.mean[2]) > deep.mean[1] / Math.max(1e-3, deep.mean[2]) * 1.08, `g/b ${(shelf.mean[1] / shelf.mean[2]).toFixed(2)} against ${(deep.mean[1] / deep.mean[2]).toFixed(2)}`);
      // The island from 2,000 m, the middle of it.
      const land = look([-1500, 2000, 2600], [0, 0, 0], [0.3, 0.4, 0.7, 0.75]);
      landShades[q] = land;
      // (A few far trees draw as near-black specks at Medium on v83.6.1 too: under a thousandth of the box.)
      r.ok(`ocean-air ${q}: the island from 2,000 m is drawn, nothing black`, land.black < 0.001 && land.luma > 0.12 && land.luma < 0.75, `luma ${land.luma.toFixed(3)}`);
      const sat = (Math.max(...land.mean) - Math.min(...land.mean)) / Math.max(...land.mean);
      r.ok(`ocean-air ${q}: its green is a real one (saturation 0.12 to 0.55)`, sat > 0.12 && sat < 0.55, sat.toFixed(2));
      if (rich) {
        // The haze: the same hillside is nearer the sky's colour from 14 km than from 3, and hardly touched from 600 m.
        r.ok(`ocean-air ${q}: the clear air's haze is set, and thin`, HF.AERIAL_FOG.x > 0 && HF.AERIAL_FOG.x <= HF.AERIAL_K * 1.0001 && 1 - Math.exp(-HF.AERIAL_FOG.x * 600) < 0.015, `${HF.AERIAL_FOG.x}`);
      }
    }
    r.ok('ocean-air: no shader failed on any tier', errors.length === 0, errors.slice(0, 2).join(' | '));
    // The island is in shades (its blocks differ by a fifth of their mean and more), and the haze has not washed it out
    // (v83.6.1 measured 0.466 at Medium from here; the haze at 3 km is 6%).
    r.ok('ocean-air: from the air the land is in shades on every tier, and Medium\'s is not washed out',
      ['low', 'medium', 'high'].every((q) => landShades[q].shades > 0.18) && landShades.medium.luma < 0.52 && landShades.high.luma < 0.52,
      `shades ${['low', 'medium', 'high'].map((q) => landShades[q].shades.toFixed(3)).join(' ')}, luma ${['low', 'medium', 'high'].map((q) => landShades[q].luma.toFixed(3)).join(' ')}`);

    /* ---- 3. steady ---- */
    await quality('medium');
    const steady = [
      { name: 'a cruise at 6,500 ft over open sea, toward the sun', map: 'kestrel', altFt: 6500, view: 'chase', look: 'level', at: { x: 9000, z: 9000 }, heading: 135, windKts: 10 },
      { name: 'low over the sea at 400 ft, toward the sun', map: 'kestrel', altFt: 400, view: 'chase', look: 'level', at: { x: 8000, z: 8000 }, heading: 135, windKts: 10 },
      { name: 'a gale: 3,000 ft over the sea, whitecaps', map: 'kestrel', altFt: 3000, view: 'chase', look: 'down', dive: 25, at: { x: 7000, z: -7000 }, heading: 45, windKts: 34, condition: 'cloudy' },
      { name: 'the atoll\'s shelf from 8,000 ft, diving', map: 'atoll', altFt: 8000, view: 'chase', look: 'down' },
    ];
    for (const s of steady) {
      say(`ocean-air: ${s.name}`);
      const m = await P.runScenario(sim, { skyClock: P.SKY_CLOCK, ...s }, { frames: 60, fps: 30, raycast: false, meanLog: true });
      r.ok(`ocean-air steady: ${s.name} — under ${pct(FLICKER_MAX)} of the screen flickers`, m.percArea <= FLICKER_MAX, `${pct(m.percArea)}, worst window ${pct(m.percWindow)}`);
      r.ok(`ocean-air steady: ${s.name} — WCAG flashing under ${pct(WCAG_WINDOW_MAX)} of any 10-degree field`, m.wcagWindow <= WCAG_WINDOW_MAX, `${pct(m.wcagWindow)} (area ${pct(m.wcagArea)})`);
      const log = m.meanLum.log || [];
      let step = 0;
      for (let i = 1; i < log.length; i++) step = Math.max(step, Math.abs(log[i] - log[i - 1]));
      r.ok(`ocean-air steady: ${s.name} — the frame's brightness never steps by 2% from one frame to the next`, log.length > 30 && step < 0.02 && m.meanLum.swings === 0, `worst step ${step.toFixed(4)} over ${log.length} frames`);
    }
  } finally {
    sim.renderer.debug.onShaderError = onErr;
    sim.renderer.debug.checkShaderErrors = before.check;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (before.auto) sim.applySetting('qualityAuto', true);
    else if (sim.settings.quality !== before.quality) sim.applySetting('quality', before.quality);
    if (sim.settings.map !== before.map) sim.setMap(before.map);
    await sleep(300);
  }
  return r;
}
