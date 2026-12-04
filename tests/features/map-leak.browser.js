/**
 * MAP SWITCH LEAK (Performance & Battery team, v83.1).
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/map-leak.browser.js check "" 1
 *
 * Bug Test Team C found the GPU's texture count growing by 11-15 on every map
 * switch and never coming down (122 > 137 > 152 > 170 > 186 over five rounds).
 * The sea's shader textures (depth field, normal and foam clones, swell and
 * tsunami maps), the volcano's smoke and ember sprites and the crash puffs sit
 * in shader uniforms, and the old world's teardown only freed the named maps.
 *
 * Here: Kestrel > Gateway > Ember (> the World Map with `?leakworld=1` or
 * opts.world) > Kestrel, five rounds, a short flight on each; after each round,
 * back on the menu, renderer.info.memory.textures and .geometries. Round 5 may
 * not be above round 2 by more than a few (round 1 builds caches once).
 */
export const id = 'map-leak';
const wait = (ms) => new Promise((f) => setTimeout(f, ms));

async function goTo(sim, T, id) {
  if (id === 'world') {
    const wp = sim.worldPreview;
    if (T.MAP.id === 'world-preview') return true;
    const done = wp.whenBuilt();
    await wp.choose();
    await Promise.race([done, wait(180000)]);
    await wait(100);
    return T.MAP.id === 'world-preview';
  }
  if (T.MAP.id === id && sim.settings.map === id) return true;
  const before = sim.scenery;
  sim.setMap(id);
  for (let i = 0; i < 3000 && (sim.scenery === before || T.MAP.id !== id); i++) await wait(10);
  await wait(60);
  return T.MAP.id === id;
}

export async function check(sim, r, say = () => {}, opts = {}) {
  const T = await import('../../src/world/terrain.js');
  const world = opts.world || /[?&]leakworld=1/.test(location.search);
  const rounds = opts.rounds || 5;
  const startMap = sim.settings.map;
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const loadingWas = sim.loading ? sim.loading.enabled : null;
  if (sim.loading) sim.loading.enabled = false;
  const rows = [];
  try {
    const order = world ? ['kestrel', 'gateway', 'ember', 'world', 'kestrel'] : ['kestrel', 'gateway', 'ember', 'kestrel'];
    for (let round = 0; round < rounds; round++) {
      for (const m of order) {
        try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) { /* on the menu */ }
        if (!(await goTo(sim, T, m))) { r.ok(`map-leak: ${m} loads (round ${round + 1})`, false, T.MAP.id); continue; }
        await sim.startMode('free', { aircraft: 'a320', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
        if (sim.state === 'paused') sim.resume();
        for (let i = 0; i < 4; i++) sim.step(1);
      }
      sim.quitToMenu();
      sim.step(0.2);
      sim.renderFrame();
      const m = sim.renderer.info.memory;
      rows.push({ tex: m.textures, geo: m.geometries });
      say(`map-leak round ${round + 1}: textures ${m.textures}, geometries ${m.geometries}`);
    }
    const a = rows[1] || rows[0];
    const z = rows[rows.length - 1];
    const line = (k) => rows.map((x) => x[k]).join(' > ');
    r.ok('map-leak: textures stay flat over five rounds of map switching (round 5 within 3 of round 2)', z.tex <= a.tex + 3, line('tex'));
    r.ok('map-leak: geometries stay flat over five rounds of map switching (round 5 within 10 of round 2)', z.geo <= a.geo + 10, line('geo'));
    r.ok('map-leak: every round is within 3 textures of round 2 (no slow creep)', rows.slice(1).every((x) => Math.abs(x.tex - a.tex) <= 3), line('tex'));
  } finally {
    sim.autoPauseOnHide = autoPause;
    if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) { /* fine */ }
    if (startMap && sim.settings.map !== startMap) await goTo(sim, T, startMap === 'world-preview' ? 'world' : startMap);
  }
  return rows;
}
