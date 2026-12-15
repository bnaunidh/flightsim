/**
 * SNOW FOR THE HOLIDAYS, in the page (features/festive/snow.js; the owner,
 * 2026-12-14: "add snow and stuff").
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/festive-snow.browser.js check "" 1
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/festive-snow.browser.js flicker "" 1
 *
 * check:
 *   - the switch: Automatic follows the decorations (up with them, down with
 *     them), On snows without them, Off never; down means the ground is the
 *     weather's again at once, no flakes, no piles;
 *   - WHAT IS DRAWN, read back off the canvas from over the home runway: the
 *     grass beside the runway goes white, the RUNWAY STAYS AS DARK AS IT WAS
 *     (to a few percent) and is far darker than the snow beside it — a
 *     landing reads better, not worse;
 *   - roofs and trees are dusted on High (their materials, no new draw), and
 *     left alone on Low, where there are no flakes either;
 *   - the fall: whole when parked, half the flake block at most, lighten-only;
 *     none at 2,000 ft, none at an airliner's approach speed;
 *   - the plough's piles: a handful, off the pavement;
 *   - COST on High at the home field: the draws it adds, and the frame time
 *     with it and without, turn about.
 *
 * flicker (tests/flicker-probe.js): parked on the runway by day, low and slow
 * over the airport by day, and parked at night — the snow on, against the
 * same two seconds with it off: under the game's own limits more than bare.
 *
 * Leaves the settings, the map and the game on the menu as it found them.
 */
export const id = 'festive-snow';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fly(sim, opts = {}) {
  await sim.startMode('free', { loadingScreen: false, time: 'day', condition: 'clear', aircraft: 'skylark', ...opts });
  if (sim.state === 'paused') sim.resume();
  for (let i = 0; i < 20; i++) sim.step(1 / 30);
  await sleep(100);
  for (let i = 0; i < 10; i++) sim.step(1 / 30);
}

async function snowModule(sim, F) {
  for (let i = 0; i < 100; i++) {
    const d = F.festiveDebug();
    if (d.whenReady) await d.whenReady();
    if (d.snow && d.snow.debug) return d.snow;
    sim.step(1 / 30);
    await sleep(30);
  }
  return null;
}

const draw = (sim) => (sim.renderFrame ? sim.renderFrame() : sim.renderer.render(sim.scene, sim.camera));

/** The mean display luma (0..1) of a 7 x 7 block of the canvas where a world point is drawn, by the camera as it stands. */
function lumaAt(sim, THREE, x, y, z) {
  const gl = sim.renderer.getContext();
  const v = new THREE.Vector3(x, y, z).project(sim.camera);
  const W = gl.drawingBufferWidth;
  const H = gl.drawingBufferHeight;
  const px = Math.round(((v.x + 1) / 2) * W) - 3;
  const py = Math.round(((v.y + 1) / 2) * H) - 3;
  if (px < 0 || py < 0 || px + 7 > W || py + 7 > H || v.z > 1) return NaN;
  const buf = new Uint8Array(7 * 7 * 4);
  gl.readPixels(px, py, 7, 7, gl.RGBA, gl.UNSIGNED_BYTE, buf);
  let s = 0;
  for (let i = 0; i < buf.length; i += 4) s += (0.2126 * buf[i] + 0.7152 * buf[i + 1] + 0.0722 * buf[i + 2]) / 255;
  return s / 49;
}

export async function check(sim, r, say = () => {}) {
  const THREE = await import('../../src/vendor/three.module.js');
  const F = await import('../../src/features/festive.js');
  const SU = await import('../../src/render/surfaces.js');
  const L = await import('../../src/world/airport-layout.js');
  const before = { festive: sim.settings.festive, snow: sim.settings.festiveSnow, map: sim.settings.map, quality: sim.settings.quality, aircraft: sim.menus.chosenAircraft };
  const forced = F.festiveDebug().forced;
  const set = (k, v) => {
    sim.settings[k] = v;
    sim.applySetting(k, v);
    F.festiveDebug().refresh(sim);
  };
  const settle = (n = 12) => {
    for (let i = 0; i < n; i++) sim.step(1 / 30);
  };
  try {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (sim.settings.quality !== 'high') {
      sim.applySetting('quality', 'high');
      await sleep(300);
    }
    if (sim.settings.map !== 'kestrel') {
      sim.setMap('kestrel');
      await sleep(400);
    }
    set('festive', 'on');
    set('festiveSnow', 'off');
    await fly(sim);
    const lay = L.airportLayout();
    const R = lay.runway;
    const E = lay.elev;
    // Over the runway, looking straight down its middle third: a point on the tarmac (clear of the paint) and one on the grass, the far side from the apron.
    const away = -(lay.side || 1);
    const tar = [R.cx + 60, E + 0.1, R.cz + away * R.halfWidth * 0.45];
    const grass = [R.cx + 60, E + 0.1, R.cz + away * (R.halfWidth + 55)];
    const look = () => {
      sim.camera.position.set(R.cx + 60, E + 170, R.cz + away * 40);
      sim.camera.up.set(1, 0, 0);
      sim.camera.lookAt(R.cx + 60, E, R.cz + away * 40);
      sim.camera.up.set(0, 1, 0);
      sim.camera.updateMatrixWorld(true);
      draw(sim);
      return { tar: lumaAt(sim, THREE, ...tar), grass: lumaAt(sim, THREE, ...grass) };
    };

    /* ---- Off: today's game ---- */
    settle();
    const bare = look();
    r.ok('festive-snow: Off — no snow lies, none falls, with the decorations up', SU.SNOW_COVER.value === 0 && SU.SNOW_SEASON.floor === 0 && SU.SNOW_SEASON.fall === 0 && !(sim.rain && sim.rain.mesh.visible) && F.festiveDebug().on,
      `cover ${SU.SNOW_COVER.value}, fall ${SU.SNOW_SEASON.fall}`);

    /* ---- Automatic: with the decorations ---- */
    set('festiveSnow', 'auto');
    const SN = await snowModule(sim, F);
    if (!SN) {
      r.ok('festive-snow: the snow module loads when the snow is wanted', false);
      return;
    }
    settle();
    SN.debug().flush(sim);
    settle(4);
    let d = SN.debug();
    r.ok('festive-snow: Automatic with the decorations up — the snow is lying at once (no minute of settling), and falling', d.on && SU.SNOW_COVER.value >= 0.9 && d.fall > 0 && d.fade === 1 && !!sim.rain && sim.rain.mesh.visible && sim.rain.kind === 'snow',
      `cover ${SU.SNOW_COVER.value.toFixed(2)}, fall ${d.fall}, fade ${d.fade}, flakes shown ${sim.rain && sim.rain.mesh.visible}`);
    const white = look();
    r.ok('festive-snow: the grass beside the runway is white', white.grass > bare.grass + 0.12 && white.grass > 0.6, `grass ${bare.grass.toFixed(2)} bare → ${white.grass.toFixed(2)} under snow`);
    r.ok('festive-snow: THE RUNWAY STAYS CLEAR AND DARK — as it was, and far darker than the snow beside it', Math.abs(white.tar - bare.tar) < 0.06 && white.tar < white.grass - 0.25,
      `tarmac ${bare.tar.toFixed(2)} bare → ${white.tar.toFixed(2)} under snow; snow beside it ${white.grass.toFixed(2)}`);
    r.ok('festive-snow: the lying snow is the season\'s (kept off the sand: the beaches stay beaches)', SU.SNOW_BEACH.value === 1);
    r.ok('festive-snow: roofs and trees are dusted on High (their own materials; nothing new is drawn for it)', d.dusted >= 3 && d.dust === 1, `${d.dusted} materials`);
    const m = sim.rain.material;
    r.ok('festive-snow: the fall is gentle — half the flake block at most, close round the camera, and the flakes only lighten', sim.rain.geo.instanceCount <= sim.rain.count * 0.5 + 1 && sim.rain.geo.instanceCount > 0 && m.blending === THREE.CustomBlending && m.blendEquation === THREE.MaxEquation && m.uniforms.uLighten.value === 1 && SU.SNOW_SEASON.box <= 40,
      `${sim.rain.geo.instanceCount} of ${sim.rain.count} flakes, block ±${SU.SNOW_SEASON.box} m`);
    const piles = [];
    sim.scene.traverse((o) => o.name === 'Holiday snow piles' && piles.push(o));
    let onPave = 0;
    if (piles[0]) {
      const p = piles[0].geometry.attributes.position;
      for (let i = 0; i < p.count; i += 40) if (L.onAirportPavement(p.getX(i), p.getZ(i))) onPave++;
    }
    r.ok('festive-snow: the plough\'s piles — one draw, a handful, none on the pavement', piles.length === 1 && d.piles >= 1 && d.piles <= 6 && onPave === 0, `${d.piles} piles, ${onPave} sampled points on pavement`);
    let men = 0;
    sim.scene.traverse((o) => /snowman/i.test(o.name || '') && men++);
    r.ok('festive-snow: no snowmen', men === 0);

    /* ---- the fall thins out ---- */
    say('festive-snow: the fall, in flight');
    const aloft = (agl, speed) => {
      const ac = sim.aircraft;
      ac.reset({ pos: new THREE.Vector3(R.cx - 400, 0, R.cz), headingDeg: 90, speed, altAGL: agl, engineOn: true, gearDown: false });
      ac.pos.y = E + agl;
      ac.controls.throttle = 0.7;
      sim.input.throttleTarget = 0.7;
      sim.rig.setMode('chase');
      settle(8);
    };
    aloft(610, 50);
    d = SN.debug();
    r.ok('festive-snow: at 2,000 ft there are no flakes (and the ground below is still white)', d.fade === 0 && d.fall === 0 && !(sim.rain && sim.rain.mesh.visible) && SU.SNOW_COVER.value >= 0.9, `fade ${d.fade.toFixed(2)}, camera ${Math.round(sim.camera.position.y - E)} m over the field`);
    aloft(60, 30);
    d = SN.debug();
    r.ok('festive-snow: low and slow over the field (a light aeroplane on its approach) they are there, thinner', d.fade > 0.3 && d.fade < 1 && d.fall > 0 && sim.rain.mesh.visible, `fade ${d.fade.toFixed(2)} at ${sim.aircraft.vel.length().toFixed(0)} m/s, ${Math.round(sim.camera.position.y - E)} m up`);
    if (sim.state !== 'menu') sim.quitToMenu();
    await fly(sim, { aircraft: 'a320' });
    aloft(90, 74);
    d = SN.debug();
    const v = sim.aircraft && sim.aircraft.vel ? sim.aircraft.vel.length() : 0;
    r.ok('festive-snow: an airliner low on the approach has none in its windscreen (too fast for them)', v > 60 && d.fade < 0.05 && !(sim.rain && sim.rain.mesh.visible && sim.rain.material.uniforms.uOpacity.value > 0.03), `${v.toFixed(0)} m/s, fade ${d.fade.toFixed(2)}`);

    /* ---- Low ---- */
    if (sim.state !== 'menu') sim.quitToMenu();
    sim.applySetting('quality', 'low');
    await sleep(400);
    await fly(sim);
    SN.debug().flush(sim);
    settle();
    d = SN.debug();
    r.ok('festive-snow: Low graphics — the ground is white, no flakes, roofs and trees left as they are', SU.SNOW_COVER.value >= 0.9 && d.fall === 0 && d.dust === 0 && !(sim.rain && sim.rain.mesh.visible), `cover ${SU.SNOW_COVER.value.toFixed(2)}, fall ${d.fall}, dusting ${d.dust}`);
    if (sim.state !== 'menu') sim.quitToMenu();
    sim.applySetting('quality', 'high');
    await sleep(400);

    /* ---- cost ---- */
    say('festive-snow: cost');
    await fly(sim, { aircraft: 'a320' });
    SN.debug().flush(sim);
    const frame = () => {
      const t0 = performance.now();
      sim.step(1 / 60);
      sim.renderer.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4));
      return performance.now() - t0;
    };
    const measure = async () => {
      for (let i = 0; i < 20; i++) frame();
      const ts = [];
      const calls = [];
      // (The frame is several passes: count every draw of it, not the last pass's.)
      const info = sim.renderer.info;
      const auto = info.autoReset;
      info.autoReset = false;
      for (let i = 0; i < 80; i++) {
        info.reset();
        ts.push(frame());
        calls.push(info.render.calls);
        if (i % 20 === 0) await sleep(0);
      }
      info.autoReset = auto;
      ts.sort((a, b) => a - b);
      calls.sort((a, b) => a - b);
      return { median: ts[40], p90: ts[72], calls: calls[40] };
    };
    const runs = { on: [], off: [] };
    for (let round = 0; round < 3; round++) {
      set('festiveSnow', 'auto');
      settle(20);
      SN.debug().flush(sim);
      runs.on.push(await measure());
      set('festiveSnow', 'off');
      settle(10);
      runs.off.push(await measure());
    }
    const best = (a, k) => Math.min(...a.map((x) => x[k]));
    const on = { median: best(runs.on, 'median') };
    const off = { median: best(runs.off, 'median') };
    // (The field's own traffic and vans come and go between one measure and the next: the nearest of the three turns.)
    const added = Math.min(...runs.on.map((x, i) => x.calls - runs.off[i].calls));
    r.ok('festive-snow: on High at the home field it adds at most 3 draws a frame (the flakes, the piles)', added <= 3, `${runs.on.map((x, i) => `${x.calls} with snow, ${runs.off[i].calls} without`).join('; ')} (median draws a frame, three turns)`);
    r.ok('festive-snow: ...and the frame is not slower for it (best median of three turns each, within 10% + 0.5 ms)', on.median <= off.median * 1.1 + 0.5,
      `median ${on.median.toFixed(2)} ms with snow (${runs.on.map((x) => x.median.toFixed(1)).join(', ')}) vs ${off.median.toFixed(2)} without (${runs.off.map((x) => x.median.toFixed(1)).join(', ')})`);

    /* ---- Off again; On without the decorations; Automatic out of season ---- */
    settle();
    r.ok('festive-snow: switched Off in flight — the ground is bare again at once, the flakes and the piles gone, the decorations still up', SU.SNOW_COVER.value === 0 && SU.SNOW_SEASON.floor === 0 && SU.SNOW_SEASON.fall === 0 && !SN.debug().pileMesh && !(sim.rain && sim.rain.mesh.visible) && F.festiveDebug().on,
      `cover ${SU.SNOW_COVER.value}`);
    const back = look();
    r.ok('festive-snow: ...and the picture is the bare one again', Math.abs(back.grass - bare.grass) < 0.1 && Math.abs(back.tar - bare.tar) < 0.1, `grass ${back.grass.toFixed(2)} (was ${bare.grass.toFixed(2)}), tarmac ${back.tar.toFixed(2)} (was ${bare.tar.toFixed(2)})`);
    if (!forced) {
      set('festive', 'off');
      set('festiveSnow', 'auto');
      settle();
      r.ok('festive-snow: Automatic with the decorations Off — no snow', !SN.debug().on && SU.SNOW_COVER.value === 0);
      set('festiveSnow', 'on');
      settle();
      r.ok('festive-snow: On with the decorations Off — it snows anyway, and nothing else is put up', SN.debug().on && SU.SNOW_COVER.value >= 0.9 && !F.festiveDebug().on, `cover ${SU.SNOW_COVER.value.toFixed(2)}`);
      set('festive', 'auto');
      set('festiveSnow', 'auto');
      F.festiveDebug().setToday(new Date(2026, 6, 1, 12));
      settle();
      r.ok('festive-snow: Automatic in July — no snow', !SN.debug().on && SU.SNOW_COVER.value === 0 && SU.SNOW_SEASON.floor === 0);
      F.festiveDebug().setToday(new Date(2026, 11, 20, 12));
      settle();
      r.ok('festive-snow: Automatic on December 20th — snow', SN.debug().on && SU.SNOW_COVER.value >= 0.9);
      F.festiveDebug().setToday(null);
    }
  } catch (e) {
    r.ok('festive-snow: the check ran to the end', false, String((e && e.stack) || e).slice(0, 500));
  } finally {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    F.festiveDebug().setToday(null);
    sim.settings.festive = before.festive || 'auto';
    sim.applySetting('festive', sim.settings.festive);
    sim.settings.festiveSnow = before.snow || 'auto';
    sim.applySetting('festiveSnow', sim.settings.festiveSnow);
    if (sim.settings.quality !== before.quality) sim.applySetting('quality', before.quality);
    if (sim.settings.map !== before.map) sim.setMap(before.map);
    if (before.aircraft) sim.menus.chosenAircraft = before.aircraft;
    await sleep(400);
    F.festiveDebug().refresh(sim);
  }
}

/**
 * FLASH SAFETY, measured (tests/flicker-probe.js): the snow on against the
 * same scene with it off — parked, low and slow over the airport, and at night.
 */
export async function flicker(sim, r, say = () => {}) {
  const F = await import('../../src/features/festive.js');
  const P = await import('../flicker-probe.js');
  const FL = await import('./flicker.browser.js');
  const before = { festive: sim.settings.festive, snow: sim.settings.festiveSnow, map: sim.settings.map };
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  const set = (v) => {
    sim.settings.festiveSnow = v;
    sim.applySetting('festiveSnow', v);
    F.festiveDebug().refresh(sim);
  };
  try {
    sim.settings.festive = 'on';
    sim.applySetting('festive', 'on');
    const spots = [
      { name: 'Kestrel by day, parked on the runway, chase', map: 'kestrel', aircraft: 'a320', altFt: 0, speed: 0, windKts: 6, view: 'chase', look: 'level', time: 'day' },
      { name: 'Kestrel by day, the Skylark low and slow over the airport (300 ft, 35 m/s), chase', map: 'kestrel', aircraft: 'skylark', altFt: 300, speed: 35, view: 'chase', look: 'level', time: 'day', at: { x: 2000, z: 0 }, heading: 90 },
      { name: 'Kestrel by day, the Skylark low and slow over the airport (300 ft, 35 m/s), cockpit', map: 'kestrel', aircraft: 'skylark', altFt: 300, speed: 35, view: 'cockpit', look: 'level', time: 'day', at: { x: 2000, z: 0 }, heading: 90 },
      { name: 'Kestrel at night, parked on the runway, cockpit', map: 'kestrel', aircraft: 'a320', altFt: 0, speed: 0, windKts: 6, view: 'cockpit', look: 'level', time: 'night' },
    ];
    for (const s of spots) {
      say(`festive-snow flicker: ${s.name}`);
      set('off');
      const bare = await P.runScenario(sim, s, { frames: 60, fps: 30, raycast: false });
      set('on');
      // (The snow comes down in the scenario's own first frames; measured twice, the second with all of it lying.)
      await P.runScenario(sim, s, { frames: 20, fps: 30, raycast: false });
      const d = F.festiveDebug();
      if (d.whenReady) await d.whenReady();
      const snowy = await P.runScenario(sim, s, { frames: 60, fps: 30, raycast: false });
      const sn = d.snow && d.snow.debug ? d.snow.debug() : null;
      r.ok(`festive-snow flicker: ${s.name} — with the snow on, under ${pct(FL.FLICKER_MAX)} of the screen flickers more than without`, !!sn && sn.on && snowy.percArea <= bare.percArea + FL.FLICKER_MAX,
        `${pct(snowy.percArea)} with snow vs ${pct(bare.percArea)} without; fall ${sn ? sn.fall : '-'} fade ${sn ? sn.fade.toFixed(2) : '-'}`);
      r.ok(`festive-snow flicker: ${s.name} — WCAG flashing no more than without + ${pct(FL.WCAG_WINDOW_MAX)} of any 10-degree field`, snowy.wcagWindow <= bare.wcagWindow + FL.WCAG_WINDOW_MAX,
        `${pct(snowy.wcagWindow)} with snow vs ${pct(bare.wcagWindow)} without`);
    }
  } catch (e) {
    r.ok('festive-snow flicker: the check ran to the end', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    sim.settings.festive = before.festive || 'auto';
    sim.applySetting('festive', sim.settings.festive);
    sim.settings.festiveSnow = before.snow || 'auto';
    sim.applySetting('festiveSnow', sim.settings.festiveSnow);
    if (sim.settings.map !== before.map) sim.setMap(before.map);
    await sleep(300);
    F.festiveDebug().refresh(sim);
  }
}
