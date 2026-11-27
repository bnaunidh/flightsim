/**
 * The ground reacting to the aircraft, in the page (src/features/ground-wash.js):
 *
 *   node .claude/devtools/briefs/one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/ground-wash.browser.js check "" 1
 *
 *   1. A Bell 407 hovering 3 m over the field's grass: the downwash is on, the
 *      ground is grass, puffs are alive and drawn, the flattened-grass pattern
 *      is under it; hovering at 60 m all of it eases away to nothing.
 *   2. Over the sea: the ground is water and the ripple ring is drawn.
 *   3. Over the runway: a faint haze at most — few puffs, no ground pattern.
 *   4. A Skylark at full power, held on the brakes on the grass: prop wash;
 *      rolling fast on the grass: dust off the wheels; on the runway, none.
 *   5. Never more puffs than the tier's cap; one frame's work on the full
 *      pool costs well under a millisecond.
 *   6. Flash safety, measured with tests/flicker-probe.js on the real
 *      renderer (Reduce flashing on, the default), hovering over grass and
 *      over water: (a) the dust on its own, everything else hidden, flickers
 *      on under 0.5% of the screen (flicker.browser.js's FLICKER_MAX) and no
 *      10-degree window flashes past 2% (WCAG 2.3.1); (b) over grass, in the
 *      scene, four runs each without and with it alternately: it adds under
 *      0.5% (not over the sea, which flickers on its own by more than that
 *      from one two seconds to the next).
 *   7. Low (the school iPads): the small pool, no debris, the ground pattern
 *      only on water.
 *
 * Leaves the game on the menu at the tier it found.
 */
export const id = 'ground-wash';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r, say = () => {}) {
  const T = await import('../../src/world/terrain.js');
  const THREE = await import('../../src/vendor/three.module.js');
  const GW = await import('../../src/features/ground-wash.js');
  const P = await import('../flicker-probe.js');
  const startQ = sim.settings.quality;
  const startMap = sim.settings.map;
  const origRender = sim.renderer.render;
  sim.autoPauseOnHide = false;
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v));

  const start = async (aircraft) => {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu('main');
    if (sim.settings) sim.settings.heliAssist = true;
    await sim.startMode('free', { aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 250 });
    sim.autoPauseOnHide = false;
    await GW.groundWashReady(sim);
  };
  /** Hold the helicopter at `h` m over (x, z), level, still, for `secs`. */
  const hover = (x, z, h, secs, water = false) => {
    const ac = sim.aircraft;
    const gy = water ? 0 : Math.max(0, T.heightAt(x, z));
    const q = new THREE.Quaternion();
    const n = Math.round(secs * 30);
    for (let i = 0; i < n; i++) {
      ac.pos.set(x, gy + h, z);
      ac.vel.set(0, 0, 0);
      ac.quat.copy(q);
      ac.onGround = false;
      ac.engineOn = true;
      sim.update(1 / 30);
    }
    return GW.groundWash();
  };
  const st = () => GW.groundWash() || {};

  try {
    if (startMap !== 'kestrel') {
      const before = sim.scenery;
      sim.setMap('kestrel');
      for (let i = 0; i < 3000 && (sim.scenery === before || T.MAP.id !== 'kestrel'); i++) await sleep(10);
    }
    sim.renderer.render = () => {};

    /* ---- 1. the hover over grass ---- */
    say('ground-wash: the hover');
    await start('bell407');
    r.ok('ground-wash: the module arrives with the flight (fetched, not in the first load)', !!GW.groundWash() && st().built, JSON.stringify({ built: st().built, q: st().quality }));
    let s = hover(200, 200, 3, 4);
    r.ok('ground-wash: hovering 3 m over the field, the downwash is on', s.heli > 0.4, `level ${f2(s.heli)}, hub ${f2(s.hubH)} m, vi ${f2(s.vi)} m/s`);
    r.ok('ground-wash: ...the ground under it is grass', s.surface === 'grass', s.surface);
    r.ok('ground-wash: ...puffs alive and drawn', s.alive > 5 && s.drawn, `${s.alive} of ${s.cap}`);
    r.ok('ground-wash: ...the flattened-grass pattern under it', s.discVisible && s.disc > 0.2, `disc ${f2(s.disc)}`);
    r.ok('ground-wash: ...never more puffs than the cap', s.alive <= s.cap);
    // Cost: one frame's work on a full pool.
    {
      const fx = s.fx;
      // Filled to the cap first: the worst case.
      while (fx.alive < fx.cap) fx.spawn(200 + Math.random() * 30, 15, 200 + Math.random() * 30, 3, 1, 3, 2, 8, 30, 0.4, [0.8, 0.7, 0.5], 0, 0.3, 1, 14);
      // The median frame: a busy machine (or the CPU governor stopping the browser for a moment) lands on a few.
      const times = [];
      for (let i = 0; i < 120; i++) {
        const t0 = performance.now();
        fx.update(1 / 120, { x: 0, z: 0 }, { x: 200, z: 200, r: 30, v: 10, on: true });
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      const ms = times[60];
      r.ok('ground-wash: a frame\'s work on the pool is well under a millisecond', ms < 0.5, `median ${ms.toFixed(3)} ms, worst ${times[119].toFixed(2)} ms (${fx.alive} puffs)`);
      fx.clear();
    }
    s = hover(200, 200, 60, 6);
    r.ok('ground-wash: at 60 m the downwash has eased away', s.heli < 0.02 && s.target === 0, `level ${f2(s.heli)}`);
    r.ok('ground-wash: ...and the last puffs have gone', s.alive === 0 && !s.discVisible, `${s.alive} alive, disc ${s.discVisible}`);

    /* ---- 2. water ---- */
    say('ground-wash: water');
    s = hover(-3000, -5000, 4, 4, true);
    r.ok('ground-wash: over the sea the ground is water', s.surface === 'water', s.surface);
    r.ok('ground-wash: ...spray and the ripple ring', s.alive > 3 && s.discVisible && s.disc > 0.2, `${s.alive} puffs, disc ${f2(s.disc)}`);

    /* ---- 3. the runway ---- */
    say('ground-wash: runway');
    hover(200, 200, 60, 6);
    s = hover(-200, 0, 3, 4);
    r.ok('ground-wash: over the runway the ground is paved', s.surface === 'paved', s.surface);
    r.ok('ground-wash: ...a faint haze at most, no ground pattern', s.alive < s.cap * 0.3 && !s.discVisible, `${s.alive} puffs, disc ${s.discVisible}`);

    /* ---- 4. the aeroplane ---- */
    say('ground-wash: the Skylark');
    await start('skylark');
    const ac = sim.aircraft;
    const gy = T.heightAt(200, 200);
    ac.reset({ pos: new THREE.Vector3(200, gy + 2, 200), headingDeg: 90, speed: 0, altAGL: null, engineOn: true, fuel: 1 });
    ac.parkingBrake = true;
    for (let i = 0; i < 120; i++) {
      sim.input.throttleTarget = 1;
      ac.controls.throttle = 1;
      ac.pos.x = 200;
      ac.pos.z = 200;
      ac.vel.set(0, ac.vel.y, 0);
      sim.update(1 / 30);
    }
    s = st();
    r.ok('ground-wash: full power on the grass: prop wash behind', s.engine > 0.5 && s.alive > 3, `wash ${f2(s.engine)}, ${s.alive} puffs, rpm ${f2(ac.rpm)}, on ground ${ac.onGround}`);
    // Rolling fast on the grass, at idle.
    const roll = (x, z) => {
      ac.reset({ pos: new THREE.Vector3(x, T.heightAt(x, z) + 2, z), headingDeg: 90, speed: 0, altAGL: null, engineOn: true, fuel: 1 });
      ac.parkingBrake = false;
      for (let i = 0; i < 90; i++) {
        sim.input.throttleTarget = 0;
        ac.controls.throttle = 0;
        ac.pos.z = z;
        ac.pos.x = x + i * 0.9;
        ac.vel.set(27, ac.vel.y, 0);
        sim.update(1 / 30);
      }
      return st();
    };
    s = roll(150, 200);
    r.ok('ground-wash: rolling at 27 m/s on the grass: a dust trail off the wheels', s.wheel > 0.4 && s.alive > 3 && s.surface === 'grass', `wheels ${f2(s.wheel)}, ${s.alive} puffs, ${s.surface}, on ground ${ac.onGround}`);
    for (let i = 0; i < 150; i++) sim.update(1 / 30);
    s = roll(-300, 0);
    r.ok('ground-wash: ...on the dry runway, none', s.surface === 'paved' && s.alive === 0, `${s.surface}, ${s.alive} puffs`);

    /* ---- 6. flash safety ---- */
    sim.renderer.render = origRender;
    for (const [where, x, z, water] of [['grass', 200, 200, false], ['water', -3000, -5000, true]]) {
      say(`ground-wash: flicker over ${where}`);
      await start('bell407');
      sim.rig.setMode('chase');
      hover(x, z, 3, 4, water);
      // Held still from here (the flight model set aside, its last lift kept), so all that moves is the dust.
      const heli = sim.aircraft;
      const own = Object.prototype.hasOwnProperty.call(heli, 'update') ? heli.update : null;
      heli._rotorLift = 1;
      heli.update = function still() {};
      try {
        // One throwaway: the first two seconds after a start carry the view settling, dust or none (measured).
        await P.measure(sim, { frames: 60, fps: 30, warm: 0, raycast: false });
        const med = (a, k) => a.map((m) => m[k]).sort((x, y) => x - y)[a.length >> 1];
        const drawn = st().drawn;
        // (a) The dust on its own: every other material in the scene switched off for the measurement (the sky's
        //     colour behind it), so whatever flickers is the dust's. Materials, not objects: the sea and the
        //     terrain set their own objects visible again every frame, and so does the dust (so hiding it is done
        //     on its group, 'ground-wash-fx', which nothing touches). Three runs; the median against FLICKER_MAX.
        const mine = (o) => { for (let p = o; p; p = p.parent) if (p.name === 'ground-wash-fx') return true; return false; };
        const off_ = [];
        sim.scene.traverse((o) => {
          if (!o.material || mine(o)) return;
          for (const m of [].concat(o.material)) if (m && m.visible) { m.visible = false; off_.push(m); }
        });
        const alone = [];
        let empty = null;
        try {
          for (let i = 0; i < 3; i++) alone.push(await P.measure(sim, { frames: 60, fps: 30, warm: 0, raycast: false }));
          empty = await P.measure(sim, { frames: 60, fps: 30, warm: 0, raycast: false, hide: ['ground-wash-fx'] });
        } finally {
          for (const m of off_) m.visible = true;
        }
        r.ok(`ground-wash: hovering over ${where}, the dust on its own flickers on under 0.5% of the screen`, drawn && med(alone, 'percArea') <= 0.005,
          `${pct(med(alone, 'percArea'))} (median of 3; the empty frame ${pct(empty.percArea)})${drawn ? '' : ' NOT drawn'}`);
        const worst = Math.max(...alone.map((m) => m.wcagWindow));
        r.ok(`ground-wash: ...and no 10-degree window of it flashes past 2% (WCAG 2.3.1)`, worst <= 0.02, `worst ${pct(worst)}`);
        // (b) In the scene, alternately without and with the dust, four each, over grass, which is steady enough to
        //     judge (a few hundredths of a per cent run to run). Not over the sea, which moves by a per cent or two
        //     from one two seconds to the next on its own: there (a) is the check.
        const on = [];
        const off = [];
        // (Not over water, where it could only be reported: the whole check has to finish inside one-check's 30 minutes.)
        for (let i = 0; i < (water ? 0 : 4); i++) {
          off.push(await P.measure(sim, { frames: 60, fps: 30, warm: 0, raycast: false, hide: ['ground-wash-fx'] }));
          on.push(await P.measure(sim, { frames: 60, fps: 30, warm: 0, raycast: false }));
        }
        if (!water) {
          const added = med(on, 'percArea') - med(off, 'percArea');
          const spread = Math.max(...off.map((m) => m.percArea)) - Math.min(...off.map((m) => m.percArea));
          r.ok(`ground-wash: ...in the scene over ${where}, the dust adds under 0.5% to what flickers`, added <= 0.005,
            `${pct(med(on, 'percArea'))} with, ${pct(med(off, 'percArea'))} without (median of 4 each; without it ranged ${pct(spread)}), WCAG window with ${pct(Math.max(...on.map((m) => m.wcagWindow)))}`);
        }
      } finally {
        if (own) heli.update = own;
        else delete heli.update;
      }
    }
    sim.renderer.render = () => {};

    /* ---- 7. Low ---- */
    say('ground-wash: Low');
    if (sim.state !== 'menu') sim.quitToMenu('main');
    sim.applySetting('quality', 'low');
    for (let i = 0; i < 3000 && sim.qualityBuilt !== 'low'; i++) await sleep(10);
    await start('bell407');
    s = hover(200, 200, 3, 4);
    r.ok('ground-wash: Low: the small pool, 24 puffs at most', s.quality === 'low' && s.cap <= 24 && s.alive <= s.cap && s.alive > 2, `${s.quality} ${s.alive}/${s.cap}`);
    r.ok('ground-wash: Low: no ground pattern over grass', !s.discVisible);
    r.ok('ground-wash: Low: no debris (no bits in the pool)', ![...s.fx.frame.subarray(0, s.alive)].includes(3));
    s = hover(-3000, -5000, 4, 4, true);
    r.ok('ground-wash: Low: the ripple ring on water still', s.discVisible, `disc ${f2(s.disc)}`);
  } catch (e) {
    r.ok('ground-wash: ran', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    sim.renderer.render = origRender;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu('main');
    if (sim.settings.quality !== startQ) {
      sim.applySetting('quality', startQ);
      for (let i = 0; i < 3000 && sim.qualityBuilt !== startQ; i++) await sleep(10);
    }
    if (startMap && sim.settings.map !== startMap) {
      const before = sim.scenery;
      sim.setMap(startMap);
      for (let i = 0; i < 3000 && (sim.scenery === before || T.MAP.id !== startMap); i++) await sleep(10);
    }
  }
  return r;
}
