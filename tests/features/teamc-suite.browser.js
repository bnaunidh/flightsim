/**
 * Team C: the whole browser suite, in pieces a crashed tab cannot lose.
 *
 *   core      tests/selftest.js's own flights (take-off, landings, weather,
 *             cameras, the tutorial, the missions, the three games) with the
 *             feature checks taken out of it for the run
 *   features  every entry of tests/features/index.js CHECKS, in order, each
 *             from the menu on the suite's settings (as selftest.js does),
 *             every assertion reported as it happens; starts after the id in
 *             localStorage 'tc.suite.after' if set (resume after a crash) and
 *             writes each finished id there
 */
const TEST_SETTINGS = { map: 'kestrel', aircraft: 'skylark', quality: 'high', flightMode: 'simplified', realisticCockpit: false, freeLook: false, randomWinds: false, realisticFuel: false, startAtGate: false, traffic: false };

async function useTestSettings(sim) {
  for (const [k, want] of Object.entries(TEST_SETTINGS)) {
    if (sim.settings[k] === want) continue;
    if (k === 'map') {
      sim.setMap(want);
      for (let i = 0; i < 200 && sim.settings.map !== want; i++) await new Promise((f) => setTimeout(f, 10));
      await new Promise((f) => setTimeout(f, 120));
    } else if (k === 'aircraft') {
      sim.setAircraft(want);
      sim.settings.aircraft = want;
    } else sim.settings[k] = want;
  }
}

export async function core(sim, r, say) {
  const fx = await import('./index.js');
  const keep = fx.CHECKS.slice();
  fx.CHECKS.length = 0;
  const real = sim.renderer.render;
  window.__realRender = real.bind(sim.renderer);
  sim.renderer.render = () => {};
  try {
    const { runSelfTest } = await import('../selftest.js');
    const res = await runSelfTest(sim, { verbose: true });
    for (const c of res.checks || []) r.ok('core: ' + c.name, c.pass, c.detail);
  } finally {
    fx.CHECKS.push(...keep);
    sim.renderer.render = real;
  }
}

export async function features(sim, r, say) {
  const fx = await import('./index.js');
  const after = new URLSearchParams(location.search).get('tcafter') || localStorage.getItem('tc.suite.after');
  const only = new URLSearchParams(location.search).get('tconly');
  let list = fx.CHECKS;
  if (after) list = list.slice(list.findIndex((c) => c.id === after) + 1);
  if (only) list = list.filter((c) => only.split(',').includes(c.id));
  const real = sim.renderer.render;
  // The checks that need a picture draw through window.__realRender (as .claude/devtools/briefs/full-run-nostuck.mjs sets it).
  window.__realRender = real.bind(sim.renderer);
  sim.renderer.render = () => {};
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const loadingWas = sim.loading ? sim.loading.enabled : null;
  if (sim.loading) sim.loading.enabled = false;
  try {
    for (const c of list) {
      try {
        if (sim.state !== 'menu' && typeof sim.quitToMenu === 'function') sim.quitToMenu();
        await useTestSettings(sim);
        say(`feature: ${c.id}`);
        const rr = { ok: (name, pass, detail) => r.ok(`[${c.id}] ${name}`, pass, detail) };
        await c.check(sim, rr, say);
      } catch (err) {
        r.ok(`[${c.id}] can be checked at all`, false, String(err && err.message));
      }
      localStorage.setItem('tc.suite.after', c.id);
    }
    localStorage.removeItem('tc.suite.after');
  } finally {
    sim.renderer.render = real;
    sim.autoPauseOnHide = autoPause;
    if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
  }
}
