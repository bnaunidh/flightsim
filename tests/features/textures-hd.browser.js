/**
 * HD TEXTURES, in the page (src/features/textures-hd.js). Run on the player's
 * path, where the features come after the menu:
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?lazyfeatures=1&mute=1' ./tests/features/textures-hd.browser.js check "" 1
 *
 *   1. NOT IN THE FIRST LOAD: the feature's code arrived with the menu already
 *      up, and no photograph was asked for before it (the static graph itself:
 *      tests/features/textures-hd.mjs and first-load.mjs).
 *   2. LOW: a flight on Low fetches no photograph, dresses nothing, and every
 *      surface is the drawn one.
 *   3. HIGH: the 2K set is fetched (and only it, under its budget), every
 *      group's files arrive, the runway, the apron, the island, the
 *      buildings and the aeroplane's paint are dressed, no shader fails, and
 *      the fade runs once, up.
 *      THE PICTURE, standing on the runway and on the grass: sharper (more
 *      fine contrast than the drawn textures alone), no darker or lighter on
 *      average, nothing black. FROM 1,100 M: nothing finer than without.
 *      The modelled airliners' skins, the curtain wall and the stands' oil.
 *   4. A FILE THAT IS NOT THERE: every group stays as the first load drew it
 *      (the same picture as with the detail off; nothing black, no error).
 *   5. MEDIUM: the 1K set, and only it (its bytes: tests/features/textures-hd.mjs).
 *
 * Leaves the quality, the map and the menu as it found them.
 */
export const id = 'textures-hd';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 20000, every = 100) => {
  const t = performance.now();
  while (performance.now() - t < ms) {
    try {
      if (fn()) return true;
    } catch (e) {
      /* keep waiting */
    }
    await sleep(every);
  }
  return false;
};

export async function check(sim, r, say = () => {}) {
  const H = await import('../../src/features/textures-hd.js');
  const M = await import('../../src/features/textures-hd/manifest.js');
  const P = await import('../flicker-probe.js');
  const T = await import('../../src/world/terrain.js');
  const SU = await import('../../src/render/surfaces.js');
  await sim.featuresReady;
  const before = { quality: sim.settings.quality, auto: sim.settings.qualityAuto, map: sim.settings.map, perf: sim.settings.performanceMode, check: sim.renderer.debug.checkShaderErrors };
  const res = () => performance.getEntriesByType('resource');
  const hdReq = () => res().filter((e) => e.name.includes('/assets/textures/hd'));
  const rel = (e) => e.name.replace(/^.*?\/assets\//, 'assets/').replace(/\?.*$/, '');
  const fly = async (aircraft = 'a320') => {
    await P.setupScenario(sim, { map: 'kestrel', altFt: 0, speed: 0, windKts: 0, aircraft });
    sim.override = null;
    for (let i = 0; i < 20; i++) sim.step(1 / 30);
  };
  const quality = async (q) => {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (sim.settings.quality !== q || sim.settings.qualityAuto) {
      sim.applySetting('quality', q);
      await sleep(500);
    }
  };
  const gl = sim.renderer.getContext();
  /** The frame from here: its mean, the share of near-black pixels, and its fine contrast (mean |pixel - right neighbour|). */
  const look = (pos, at) => {
    for (let i = 0; i < 2; i++) {
      sim.camera.position.set(...pos);
      sim.camera.lookAt(...at);
      sim.camera.updateMatrixWorld(true);
      // The season's snow hides the ground this is about: the bare ground, whatever the date.
      SU.SNOW_COVER.value = 0;
      SU.SNOW_BEACH.value = 0;
      sim.renderFrame();
    }
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    // The lower middle of the frame: the ground, clear of the HUD's corners and the sky.
    const x0 = Math.floor(w * 0.3);
    const y0 = Math.floor(h * 0.12);
    const cw = Math.floor(w * 0.4);
    const ch = Math.floor(h * 0.3);
    const px = new Uint8Array(cw * ch * 4);
    gl.readPixels(x0, y0, cw, ch, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let sum = 0;
    let black = 0;
    let fine = 0;
    const lum = new Float32Array(cw * ch);
    for (let i = 0; i < cw * ch; i++) {
      const l = px[i * 4] * 0.2126 + px[i * 4 + 1] * 0.7152 + px[i * 4 + 2] * 0.0722;
      lum[i] = l;
      sum += l;
      if (l < 6) black++;
    }
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw - 1; x++) fine += Math.abs(lum[y * cw + x] - lum[y * cw + x + 1]);
    return { mean: sum / (cw * ch), black: black / (cw * ch), fine: fine / (ch * (cw - 1)), lum };
  };
  const diff = (a, b) => {
    let d = 0;
    for (let i = 0; i < a.lum.length; i++) d += Math.abs(a.lum[i] - b.lum[i]);
    return d / a.lum.length;
  };

  try {
    /* ---- 1. not in the first load ---- */
    // (The browser keeps only its last 250 requests, and the game has made more than that by now: the module says when it arrived.)
    const st0 = H.hdState();
    r.ok('textures-hd: the page took the player\'s path, and the feature arrived with the menu already up', sim.playerPath === true && st0.arrived.state === 'menu' && st0.arrived.at <= sim.featuresInAt, `playerPath=${sim.playerPath}, the game was on "${st0.arrived.state}" when it arrived (${Math.round(st0.arrived.at)} ms)`);
    r.ok('textures-hd: no photograph was asked for before that (none in the first load)', st0.firstFetchAt === null || st0.firstFetchAt >= st0.arrived.at, st0.firstFetchAt === null ? 'none asked for yet' : `the first at ${Math.round(st0.firstFetchAt)} ms`);

    /* ---- 2. Low ---- */
    say('textures-hd: Low');
    await quality('low');
    await sleep(300);
    performance.clearResourceTimings();
    await fly('skylark');
    await sleep(600);
    for (let i = 0; i < 30; i++) sim.step(1 / 30);
    let st = H.hdState();
    r.ok('textures-hd: Low fetches no photograph', hdReq().length === 0 && st.tier === null, hdReq().map(rel).join(', ') || 'none');
    r.ok('textures-hd: Low keeps every surface as it is drawn (nothing ready, every mix at nought)', Object.values(st.ready).every((v) => !v) && Object.values(st.mix).every((v) => v === 0), JSON.stringify(st.mix));
    const lowDressed = [];
    sim.scene.traverse((o) => {
      if (o.isMesh) for (const m of [].concat(o.material)) if (m && H.hdKind(m)) lowDressed.push(H.hdKind(m));
    });
    r.ok('textures-hd: Low dresses no material of the world it built', lowDressed.length === 0, `${lowDressed.length} dressed`);
    r.ok('textures-hd: Performance mode counts as Low', M.hdTier('low') === null);

    /* ---- 3. High ---- */
    say('textures-hd: High');
    await quality('high');
    sim.renderer.debug.checkShaderErrors = true;
    performance.clearResourceTimings();
    await fly('a320');
    const all = await until(() => Object.values(H.hdState().ready).every(Boolean), 30000);
    st = H.hdState();
    r.ok('textures-hd: High — every group\'s files arrive', all && st.tier === '2k' && st.failed.length === 0, JSON.stringify(st.ready));
    const got = [...new Set(hdReq().map(rel))].sort();
    const want = M.hdPaths('high').slice().sort();
    r.ok('textures-hd: High fetches the 2K set and nothing else of it', JSON.stringify(got) === JSON.stringify(want), got.join(', '));
    const bytes = hdReq().reduce((n, e) => n + (e.encodedBodySize || e.decodedBodySize || 0), 0);
    r.ok('textures-hd: High\'s photographs are under 6 MB', bytes > 1_000_000 && bytes <= M.HD_BUDGET.high, `${bytes.toLocaleString('en-US')} B`);
    // The fade: from nought, up, once.
    sim.step(1 / 60);
    const m0 = H.hdState().mix.ground;
    const seen = [m0];
    for (let i = 0; i < Math.ceil(H.FADE_S * 30) + 6; i++) {
      sim.step(1 / 30);
      seen.push(H.hdState().mix.ground);
    }
    r.ok('textures-hd: the detail fades in once, upwards, and stays', seen.every((v, i) => i === 0 || v >= seen[i - 1]) && seen[seen.length - 1] === 1, `${m0.toFixed(2)} → ${seen[seen.length - 1]} over ${seen.length} frames`);
    H.hdSweep(sim);
    st = H.hdState();
    const d = st.dressed;
    r.ok('textures-hd: the runway, the apron, the island, the buildings and the paint are dressed', d.runway >= 1 && d.concrete >= 1 && d.terrain >= 1 && d.wall + (d.clad || 0) + (d.roof || 0) >= 2 && d.skin >= 1, JSON.stringify(d));
    // Round 2: the modelled airliner's skin by its materials' names, the curtain wall, the stands' oil.
    const named = [];
    let glass = 0;
    sim.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material)) {
        if (m && /^(Airliner_livery|Aircraft_wing|Aircraft_tail)$/.test(m.name || '') && m.map) named.push(H.hdKind(m));
        if (m && H.hdKind(m) === 'glass') glass++;
      }
    });
    r.ok('textures-hd: the airliners\' modelled skins (fuselage, wing, tail) wear the panels', named.length >= 3 && named.every((k) => k === 'skin'), `${named.filter((k) => k === 'skin').length} of ${named.length}`);
    r.ok('textures-hd: the terminal\'s curtain wall has its panes', glass >= 1 && d.glass >= 1, `${glass} mesh material(s)`);
    r.ok('textures-hd: every stand has its oil, in one small map', st.oilStands >= 4 && st.oil && st.oil.w >= 8 && st.oil.w <= 1024 && st.oil.h <= 1024, JSON.stringify(st.oil));
    r.ok('textures-hd: every place the detail is written to was found in every shader', st.misses.length === 0, st.misses.join(' | '));

    const ac = sim.aircraft.pos;
    const gy = (x, z) => T.heightAt(x, z);
    const spots = {
      runway: [[ac.x + 60, gy(ac.x + 60, 0) + 1.6, 6], [ac.x + 62.2, gy(ac.x + 60, 0), 7]],
      grass: [[300, gy(300, 140) + 1.7, 140], [304, gy(300, 140), 144]],
    };
    const far = [[-2500, gy(0, 0) + 1100, 2200], [0, gy(0, 0), 0]];
    for (const [name, [pos, at]] of Object.entries(spots)) {
      H.hdSettle(0);
      const off = look(pos, at);
      H.hdSettle(1);
      const on = look(pos, at);
      r.ok(`textures-hd: standing on the ${name} — sharper than the drawn texture alone`, on.fine > off.fine * 1.5, `fine contrast ${off.fine.toFixed(2)} → ${on.fine.toFixed(2)}`);
      r.ok(`textures-hd: ...no darker or lighter on average, and nothing black`, Math.abs(on.mean - off.mean) < off.mean * 0.12 && on.black <= off.black + 0.001, `mean ${off.mean.toFixed(1)} → ${on.mean.toFixed(1)}, black ${(on.black * 100).toFixed(2)}%`);
    }
    H.hdSettle(0);
    const farOff = look(...far);
    H.hdSettle(1);
    const farOn = look(...far);
    r.ok('textures-hd: from 1,100 m nothing is finer than it was (the slow shades of the land only: nothing to shimmer), and no darker or lighter overall', farOn.fine < farOff.fine * 1.1 + 0.05 && Math.abs(farOn.mean - farOff.mean) < farOff.mean * 0.1, `mean pixel change ${diff(farOn, farOff).toFixed(3)} of 255, fine contrast ${farOff.fine.toFixed(2)} → ${farOn.fine.toFixed(2)}`);
    const bad = (sim.renderer.info.programs || []).filter((p) => p.diagnostics && p.diagnostics.runnable === false);
    r.ok('textures-hd: no shader program failed', bad.length === 0, bad.map((p) => p.name || p.cacheKey.slice(-40)).join(' | '));

    /* ---- 4. a file that is not there ---- */
    say('textures-hd: missing files');
    H.hdSettle(0);
    const drawn = look(...spots.runway);
    const failedBefore = H.hdState().failed.length;
    H.HD.dir = 'assets/textures/hd-not-here/';
    H.hdReload(sim);
    await until(() => H.hdState().failed.length >= failedBefore + Object.keys(M.HD_FILES).length, 15000);
    for (let i = 0; i < 45; i++) sim.step(1 / 30);
    st = H.hdState();
    const gone = look(...spots.runway);
    r.ok('textures-hd: files that do not come — nothing is ready and every mix stays at nought', st.failed.length >= failedBefore + Object.keys(M.HD_FILES).length && Object.values(st.ready).every((v) => !v) && Object.values(st.mix).every((v) => v === 0), `${st.failed.length - failedBefore} failed`);
    r.ok('textures-hd: ...and the runway is the drawn one: the same picture, nothing black', diff(gone, drawn) < 2.5 && gone.black <= drawn.black + 0.001 && gone.mean > 20, `mean pixel change ${diff(gone, drawn).toFixed(3)} of 255, mean ${gone.mean.toFixed(1)}`);
    H.HD.dir = null;
    H.hdReload(sim);
    const back = await until(() => Object.values(H.hdState().ready).every(Boolean), 30000);
    r.ok('textures-hd: ...and they come back when the files do', back);

    /* ---- 5. Medium ---- */
    say('textures-hd: Medium');
    await quality('medium');
    const asked = H.hdState().fetched.length;
    await fly('skylark');
    const med = await until(() => H.hdState().tier === '1k' && Object.values(H.hdState().ready).every(Boolean), 30000);
    const gotM = H.hdState().fetched.slice(asked).sort();
    const wantM = M.hdPaths('medium').slice().sort();
    r.ok('textures-hd: Medium fetches the 1K set and nothing else of it', med && JSON.stringify(gotM) === JSON.stringify(wantM), gotM.join(', '));
    for (let i = 0; i < 45; i++) sim.step(1 / 30);
    H.hdSweep(sim);
    const tm = [];
    sim.scene.traverse((o) => {
      if (o.isMesh) for (const m of [].concat(o.material)) if (m && H.hdKind(m) === 'terrain') tm.push(m);
    });
    r.ok('textures-hd: Medium\'s island is dressed too', tm.length >= 1 && H.hdState().mix.terrain === 1, `${tm.length} terrain material(s)`);
  } finally {
    H.HD.dir = null;
    sim.renderer.debug.checkShaderErrors = before.check;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (sim.settings.quality !== before.quality) sim.applySetting('quality', before.quality);
    if (before.auto) sim.settings.qualityAuto = true;
    if (sim.settings.map !== before.map) sim.setMap(before.map);
    await sleep(400);
  }
  return r;
}
