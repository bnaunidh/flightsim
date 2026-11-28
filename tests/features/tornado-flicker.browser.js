/**
 * The tornado, and what it now does to the world (world/tornado-damage.js:
 * bending and snapped trees, roof panels in the air, stripped roofs, tossed
 * cars and aeroplanes), measured for flashing with tests/flicker-probe.js —
 * Reduce flashing on, as by default (WCAG 2.3.1).
 *
 * One place three times — Kestrel, 1,200 ft, chase view, looking at the field
 * from 2.5 km: a clear sky; an EF4 on the field with its damage held off
 * (sim.__noTornadoDamage: the funnel as it always was); and the same EF4
 * eight seconds into its damage. Held to:
 *   - WCAG flashing under WCAG_WINDOW_MAX of any 10-degree field, with the damage;
 *   - the damage adds under FLICKER_MAX of perceptual flicker to the funnel's own;
 *   - under LIGHTNING_MAX more full-screen swing than the clear sky.
 * The funnel's own perceptual number is reported, not held: it is the base's
 * (4.3% on a4b232b4, measured A/B 2026-11-27), from its scrolling dust.
 */
export const id = 'tornado-flicker';

const FLICKER_MAX = 0.005;
const WCAG_WINDOW_MAX = 0.02;
const LIGHTNING_MAX = 0.1;

export async function check(sim, r, say = () => {}) {
  const P = await import('../flicker-probe.js');
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  const place = { map: 'kestrel', altFt: 1200, view: 'chase', look: 'level', heading: 80, at: { x: 0, z: 0 }, windKts: 0 };
  let AD = null;
  try {
    AD = await import('../../src/features/atc-disasters.js');
  } catch (e) {
    AD = null;
  }
  const twister = async (damage) => {
    await P.setupScenario(sim, place);
    sim.__noTornadoDamage = !damage;
    const T = sim.tornado;
    T.spawn(sim.aircraft.pos, 260, 4);
    T.pos.set(150, 0, 80);
    T.drift.set(6, 0, 3);
    T.t = 8;
    sim.weather.vortex = T;
    // Eight seconds of it, in batches with a breath between (the damage module arrives by import()).
    for (let i = 0; i < 240; i++) {
      sim.update(1 / 30);
      if (i % 15 === 14) await new Promise((res) => setTimeout(res, 0));
    }
    const dmg = AD ? AD.atcDisasterState().damage : null;
    const m = await P.measure(sim, { frames: 60, fps: 30, raycast: false });
    sim.override = null;
    if (sim._flickerRestore) sim._flickerRestore();
    T.clear();
    sim.weather.vortex = null;
    return { m, dmg };
  };
  try {
    say('tornado-flicker: the clear sky');
    const calm = await P.runScenario(sim, place, { frames: 60, fps: 30, raycast: false });
    say('tornado-flicker: the funnel alone');
    const bare = await twister(false);
    say('tornado-flicker: the funnel and its damage');
    const full = await twister(true);
    const m = full.m;
    const d = full.dmg;
    const what = d ? `damage ${JSON.stringify({ bent: d.bentNow, snapped: d.snapped, panels: d.panelsFlying, roofs: d.roofs, planes: d.planes })}` : 'no damage module (base)';
    r.ok('tornado-flicker: the funnel on its own (reported, the base\'s)', true, `${pct(bare.m.percArea)} perceptual, WCAG window ${pct(bare.m.wcagWindow)} (clear ${pct(calm.percArea)} / ${pct(calm.wcagWindow)})`);
    r.ok(`tornado-flicker: with its damage, WCAG flashing under ${pct(WCAG_WINDOW_MAX)} of any 10-degree field`, m.wcagWindow <= WCAG_WINDOW_MAX, `${pct(m.wcagWindow)} (funnel alone ${pct(bare.m.wcagWindow)}), area ${pct(m.wcagArea)}; ${what}`);
    r.ok(`tornado-flicker: the damage adds under ${pct(FLICKER_MAX)} of perceptual flicker`, m.percArea - bare.m.percArea <= FLICKER_MAX, `${pct(m.percArea)} with, ${pct(bare.m.percArea)} without`);
    r.ok(`tornado-flicker: under ${pct(LIGHTNING_MAX)} more full-screen swing than the clear sky`, m.swingArea - calm.swingArea <= LIGHTNING_MAX, `${pct(m.swingArea - calm.swingArea)} (${pct(m.swingArea)} vs ${pct(calm.swingArea)})`);
    r.ok('tornado-flicker: the damage was there to be measured (trees bending, panels up)', !AD || (d && d.bentNow + d.panelsFlying + d.roofs > 0), what);
  } catch (e) {
    r.ok('tornado-flicker: the probe ran', false, String((e && e.stack) || e).slice(0, 300));
  } finally {
    sim.__noTornadoDamage = false;
    if (sim.tornado) sim.tornado.clear();
    if (sim.weather) sim.weather.vortex = null;
    sim.override = null;
    if (sim._flickerRestore) sim._flickerRestore();
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
