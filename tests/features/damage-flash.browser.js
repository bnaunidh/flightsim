/**
 * Flash safety for the damage model's pictures (WCAG 2.3.1, Reduce flashing
 * on by default), measured on the real renderer with tests/flicker-probe.js —
 * the same probe and the same limits as ./flicker.browser.js:
 *
 *   the fuel mist     a holed left tank on an airliner, chase view, 2 s
 *   the sea skim      a Skylark's wing tip in the sea, spray and all, 2 s
 *   the gear scrape   a 737 sliding on a broken main leg at 55 m/s, the
 *                     trail of sparks off the runway, 1.5 s
 *
 * Each against the same flight with nothing wrong (the difference is what the
 * effect adds). The diagram has no animation at all now (CSS: no dmgPulse).
 *
 *   one-check.mjs "<url>/?mute=1" ./tests/features/damage-flash.browser.js check "" 1
 */

import { FLICKER_MAX, WCAG_WINDOW_MAX } from './flicker.browser.js';

export async function check(sim, r) {
  const P = await import('../flicker-probe.js');
  const THREE = await import('../../src/vendor/three.module.js');
  const { SPEC } = await import('../../src/aircraft/physics.js');
  const { heightAt } = await import('../../src/world/terrain.js');
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  const wasDamage = !!sim.settings.damageModel;
  sim.applySetting('damageModel', true);
  try {
    r.ok('damage flash: Reduce flashing is on', sim.settings.reduceFlashing !== false);
    const css = [...document.styleSheets].flatMap((s) => { try { return [...s.cssRules]; } catch (e) { return []; } });
    r.ok('damage flash: the diagram carries no animation (steady colours)', !css.some((c) => /hud-damage/.test(c.selectorText || '') && /animation/.test(c.cssText) && !/animation:\s*none/.test(c.cssText)));

    // ---- the fuel mist
    const air = { map: 'kestrel', aircraft: 'b747', altFt: 2500, view: 'chase', look: 'level', time: 'day', condition: 'clear' };
    await P.setupScenario(sim, air);
    const calm = await P.measure(sim, { frames: 60, fps: 30, raycast: false });
    if (sim._flickerRestore) sim._flickerRestore(); // or the second setup keeps the first one's stand-in as "the real update"
    await P.setupScenario(sim, air);
    const ac = sim.aircraft;
    ac.takeHit('leftWing', 0.5, 'test', SPEC.hardPoints.find((h) => h.part === 'leftWing').pos.clone().multiplyScalar(0.6).applyQuaternion(ac.quat).add(ac.pos));
    sim.step(0.2, 1 / 30);
    await new Promise((res) => setTimeout(res, 700));
    sim.step(2, 1 / 30);
    const mistOn = sim.damageModel.state().mist;
    const mist = await P.measure(sim, { frames: 60, fps: 30, raycast: false });
    r.ok('damage flash: the mist is in the air while it is measured', mistOn > 50, `${mistOn} puffs`);
    r.ok(`damage flash: fuel mist — under ${pct(FLICKER_MAX)} of the screen flickers`, mist.percArea <= Math.max(FLICKER_MAX, calm.percArea), `${pct(mist.percArea)} (clean ${pct(calm.percArea)})`);
    r.ok(`damage flash: fuel mist — WCAG flashing under ${pct(WCAG_WINDOW_MAX)} of any 10-degree field`, mist.wcagWindow <= WCAG_WINDOW_MAX, `${pct(mist.wcagWindow)} (clean ${pct(calm.wcagWindow)})`);

    // ---- the sea skim: a real flight (the probe's scenarios hold the aeroplane still, and a skim is physics).
    // The skim rolls her level again, and a horizon rolling across a chase view measures as change all by
    // itself (diagnosed: the same roll-out 12 m up, no water, ~8% / ~10%); so the spray — the effect — is
    // measured as what it adds: the same skim, flown twice from a fresh start, with the spray hidden and shown.
    if (sim._flickerRestore) sim._flickerRestore();
    const skimRun = async (hide) => {
      await sim.startMode('free', { ...(sim.freeOpts ? sim.freeOpts() : {}), map: 'kestrel', aircraft: 'skylark', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 3 });
      if (sim.state === 'paused') sim.resume();
      const a = sim.aircraft;
      let sea = null;
      for (let rr = 2500; rr < 30000 && !sea; rr += 500) for (let k = 0; k < 16 && !sea; k++) { const x = a.pos.x + Math.cos(k) * rr, z = a.pos.z + Math.sin(k) * rr; if (heightAt(x, z) < -5 && heightAt(x + 300, z) < -5 && heightAt(x - 300, z) < -5 && heightAt(x, z + 300) < -5) sea = { x, z }; }
      const level = () => { a.pos.set(sea.x, 30, sea.z); a.vel.y = 0; a.omega.set(0, 0, 0); sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0.8 }; };
      const dip = () => {
        const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(a.quat);
        a.quat.premultiply(new THREE.Quaternion().setFromAxisAngle(fwd, (24 * Math.PI) / 180));
        const tips = SPEC.hardPoints.filter((h) => /Wing/.test(h.part)).map((h) => h.pos.clone().applyQuaternion(a.quat).y);
        a.pos.y = -Math.min(...tips) - 0.1;
        a.vel.y = -0.2;
        a.omega.set(0, 0, 0);
        sim.override = { pitch: 0.1, roll: 0, yaw: 0, throttle: 1 };
      };
      level();
      sim.step(1, 1 / 30);
      dip();
      sim.step(0.05, 1 / 60);
      await new Promise((res) => setTimeout(res, 700)); // the spray's module, the first time
      level();
      sim.step(3, 1 / 30);
      dip();
      sim.step(0.05, 1 / 60);
      const skimming = sim.damageModel.state().skimming;
      const m = await P.measure(sim, { frames: 45, fps: 30, raycast: false, warm: 0, hide });
      return { m, skimming, flewOn: !a.crashed && !a.ditched, why: a.crashReason || (a.ditched ? 'ditched' : '') };
    };
    const bare = await skimRun(['damage-spray']);
    const wet = await skimRun([]);
    r.ok('damage flash: it was skimming when measured, and flew on (both runs)', bare.skimming && wet.skimming && bare.flewOn && wet.flewOn, `${bare.skimming}/${wet.skimming} ${bare.why} ${wet.why}`);
    r.ok(`damage flash: sea skim spray — adds under ${pct(FLICKER_MAX)} of the screen flickering`, wet.m.percArea <= bare.m.percArea + FLICKER_MAX, `${pct(wet.m.percArea)} with, ${pct(bare.m.percArea)} without`);
    r.ok(`damage flash: sea skim spray — adds under ${pct(FLICKER_MAX)} to WCAG flashing in any 10-degree field`, wet.m.wcagWindow <= bare.m.wcagWindow + FLICKER_MAX, `${pct(wet.m.wcagWindow)} with, ${pct(bare.m.wcagWindow)} without`);

    // ---- a broken leg scraping the runway: the trail of sparks (damage-model.js updateScrape), measured the
    // same way — the same slide twice, the break-up's points hidden and shown. A steady trail, not a burst.
    if (sim._flickerRestore) sim._flickerRestore();
    const scrapeRun = async (hide) => {
      await sim.startMode('free', { ...(sim.freeOpts ? sim.freeOpts() : {}), map: 'kestrel', aircraft: 'b737', airborne: false, time: 'day', condition: 'clear', windSpeedKts: 0 });
      if (sim.state === 'paused') sim.resume();
      const a = sim.aircraft;
      sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
      sim.step(1, 1 / 30);
      a.vel.copy(new THREE.Vector3(0, 0, -1).applyQuaternion(a.quat)).setY(0).normalize().multiplyScalar(55);
      sim.step(0.2, 1 / 60);
      sim.damageModel.breakLeg('left', { why: 'hard' });
      sim.step(1.2, 1 / 60);
      const s0 = sim.damageModel.stats().sparks;
      const m = await P.measure(sim, { frames: 45, fps: 30, raycast: false, warm: 0, hide });
      return { m, sparks: sim.damageModel.stats().sparks - s0, sliding: !a.crashed && a.groundSpeed > 15, why: a.crashReason || '' };
    };
    const dark = await scrapeRun(['breakup:glow', 'breakup:soft']);
    const lit = await scrapeRun([]);
    r.ok('damage flash: she was sliding on the broken leg, sparks trailing, when measured (both runs)', dark.sliding && lit.sliding && lit.sparks > 20 && dark.sparks > 20, `${dark.sparks}/${lit.sparks} sparks ${dark.why} ${lit.why}`);
    r.ok(`damage flash: gear scrape sparks — add under ${pct(FLICKER_MAX)} of the screen flickering`, lit.m.percArea <= dark.m.percArea + FLICKER_MAX, `${pct(lit.m.percArea)} with, ${pct(dark.m.percArea)} without`);
    r.ok(`damage flash: gear scrape sparks — add under ${pct(FLICKER_MAX)} to WCAG flashing in any 10-degree field`, lit.m.wcagWindow <= dark.m.wcagWindow + FLICKER_MAX, `${pct(lit.m.wcagWindow)} with, ${pct(dark.m.wcagWindow)} without`);
  } finally {
    if (sim._flickerRestore) sim._flickerRestore();
    sim.override = null;
    sim.applySetting('damageModel', wasDamage);
  }
}
