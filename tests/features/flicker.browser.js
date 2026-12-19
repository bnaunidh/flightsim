/**
 * Browser checks for the flicker fix — the owner: "graphic errors that can
 * cause seziure" — measured on the real renderer with tests/flicker-probe.js:
 * two seconds of steady flight at 30 frames a second, every frame read back,
 * every pixel's brightness reversals counted.
 *
 *   1. The wiring: Reduce flashing on by default, in Settings → Graphics,
 *      switching it flips the effects' switch; the sea's layers carry their
 *      depth offsets and the terrain its sea cut.
 *   2. The worst places the probe found before the fix, flown again:
 *        the owner's screenshot   Kestrel, 27,700 ft, chase, diving   2.95%
 *        the worst of the sweep   the atoll, 27,000 ft, sunset         16.1%
 *        high and far             Kestrel, 45,000 ft, chase, diving    6.80%
 *        the cockpit              Kestrel, 27,000 ft, level            5.26%
 *        the aurora               Nunatak, 3,000 ft, night, facing N   4.30%
 *        the helicopter start     Kestrel hospital pad, the town behind (z-fight guard; see SPOTS)
 *      (the share of the screen flickering more than three times a second
 *      by the probe's perceptual measure, 0.05 of display brightness).
 *      Each must now stay under FLICKER_MAX of the screen, and the worst
 *      third-of-the-screen window under WCAG_WINDOW_MAX by the standard's
 *      own measure (0.10 of relative luminance).
 *   3. A lightning strike with Reduce flashing on changes no more than
 *      LIGHTNING_MAX of the screen by WCAG's 0.10 beyond what the same two
 *      seconds change without one.
 *   4. Last Flight Out's worst frames (src/features/scp-escape.js): the
 *      warhead going off 5.5 km from the aeroplane, seen from the air with
 *      the Site in view — measured like the lightning strike, against the
 *      same two seconds of the same night sky without it (the night sky over
 *      Nunatak measures 2.4% on its own, aurora and cloud, warhead or no
 *      warhead; the probe said so to the pixel): the dome and the column add
 *      under FLICKER_MAX of flicker, under WCAG_WINDOW_MAX of WCAG flashing
 *      and under LIGHTNING_MAX of full-screen swing. And the apron with every
 *      sector gone dark and the red lamps pulsing, under the places' own
 *      limits.
 *
 *   5. A belly slide down the runway, the first two seconds: under WCAG's
 *      25% in the views that moved with the wreck, with Reduce flashing on
 *      and off. Measured before SlideLens (src/features/breakup/crash-view.js):
 *      Follow 29-53% on, 39-73% off; Cockpit 87%, 99%; Orbit 68%; Wing 31%, 53%.
 *      Now under 2% everywhere: SLIDE_MAX has the room for another GPU.
 *
 * WHY THESE NUMBERS. After the fix the four places measure 0.03-0.10% (the
 * cockpit about 0.2%): what is left is a ship's deck markings at 11 km and
 * the odd thin line shimmering as the world slides by. FLICKER_MAX = 0.5% is
 * five times that, for another GPU's rounding, and still six to thirty times
 * under what each place measured before. WCAG fails a flash that covers a
 * quarter of a 10-degree field (a third of the screen each way); the
 * windows measure under 1% after the fix and up to 54% before, so
 * WCAG_WINDOW_MAX = 2% leaves room and catches any return of the strobe.
 *
 * Leaves the player's map, the setting and the game on the menu as it found
 * them. `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */

export const FLICKER_MAX = 0.005;
export const WCAG_WINDOW_MAX = 0.02;
export const LIGHTNING_MAX = 0.1;
export const SLIDE_MAX = 0.08;
/** [aircraft, m/s, view, Reduce flashing]: the scenes of check 5. */
export const SLIDES = [
  ['skylark', 62, 'chase', true], ['skylark', 62, 'chase', false], ['f22', 70, 'chase', true], ['f22', 70, 'chase', false],
  ['a320', 72, 'chase', true], ['skylark', 62, 'cockpit', true], ['skylark', 62, 'cockpit', false], ['a320', 72, 'orbit', true], ['skylark', 62, 'wing', false],
];

async function load(path) {
  try {
    return await import(path);
  } catch (e) {
    return { __error: String((e && e.message) || e) };
  }
}

export const SPOTS = [
  { name: "the owner's screenshot: Kestrel, 27,700 ft, chase, diving", map: 'kestrel', altFt: 27700, view: 'chase', look: 'down', was: 0.0295 },
  { name: 'the atoll at sunset, 27,000 ft, chase, diving', map: 'atoll', altFt: 27000, view: 'chase', look: 'down', time: 'sunset', was: 0.1612 },
  { name: 'Kestrel, 45,000 ft, chase, diving', map: 'kestrel', altFt: 45000, view: 'chase', look: 'down', was: 0.068 },
  { name: 'the cockpit, Kestrel, 27,000 ft, level', map: 'kestrel', altFt: 27000, view: 'cockpit', look: 'level', was: 0.0526 },
  // The night sky over Nunatak, facing the northern lights (world/features.js AURORA): the old 100 m striations
  // stacked to white and shimmered — 4.3% of the screen, WCAG window 10%, before the realism pass.
  { name: 'the Nunatak night sky: the aurora and the cloud, 3,000 ft, chase, facing north', map: 'nunatak', altFt: 3000, view: 'chase', look: 'level', time: 'night', heading: 0, was: 0.043 },
  /*
   * The helicopter Free Flight start: Kestrel's Cottage Hospital roof pad, the Skyhook parked (speed 0), calm,
   * the Follow view looking over the town's roofs 50-60 m behind the pad (2026-11-28). The heli sweep flagged the
   * town here at WCAG 1.45% / window 11.3% — with the probe's ground roll (setupScenario's 5 m/s at altFt 0)
   * gliding the machine off the deck: that was the houses' windows and shutters sliding across the screen, not a
   * flash (no z-fight on any ray, no coplanar faces in any building — buildings.mjs; the same frames averaged over
   * 8 px blocks 0.06%, over 32 px and over WCAG's own 10-degree field nothing at all). Parked, as the game starts,
   * it is 0.01% flickering / WCAG window 0.01%. A copy of the town's roofs and walls 0.3 mm off them (a real
   * z-fight, injected) reads 0.8% / 4.2% here from the camera's own sway, failing both checks: this is the spot
   * that catches one coming back.
   */
  { name: 'the helicopter Free Flight start: the Kestrel Cottage Hospital roof pad, the town behind, chase', map: 'kestrel', aircraft: 'harrier', altFt: 0, speed: 0, windKts: 0, view: 'chase', look: 'level', was: null },
  /*
   * LOW AND FAST (2026-12-17). Every place above is high or parked; none flew low. Low over the land every tree,
   * roof and rock is somewhere else on each frame, and the sleigh lane's probe found ordinary types flashing there
   * (snow or no snow): measured on v83.7, the share of the screen flickering / WCAG's worst 10-degree field,
   *   an F-22 at 300 m/s, 400 ft, east over the island    22.6% / 43.0%
   *   a Skylark at 70 m/s, 400 ft, over the airfield        2.5% /  7.0%
   *   an F-22 at 250 m/s, 500 ft, over Kestrel town         7.9% / 28.3%
   *   an F-22 at 300 m/s, 400 ft, over the open sea         0.02% / 0.00%  (the sea slides for itself: the guard)
   * From 2026-12-17 a speed blur (frames averaged) held them at 0.20% / 0.00%, 0.19% / 0.25%, 0.00% / 0.00%. The
   * owner had it taken out on 2026-12-18 ("it sucks"; without it, with every spatial calm: 7.8% / 27.9%,
   * 0.52% / 1.87%, 2.6% / 4.9%), then back, light, for the super fast and low only (features/speed-blur.js: none
   * under 225 m/s or from 2,500 ft, keep 0.84 at 250 m/s, 0.935 at 300 m/s). The two F-22 places are in it; the
   * Skylark is not and is held by features/motion-calm.js and ground-calm.js alone (no frame history).
   * (No pinned sky here: pinning it puts the sea's clock back and its eye tracker must then be reset, as
   * sleigh.browser.js does.)
   */
  ...[
    { name: 'low and fast: an F-22 at 300 m/s, 400 ft over the island, chase', aircraft: 'f22', speed: 300, altFt: 400, at: { x: 1500, z: 0 }, heading: 90, was: 0.2259 },
    { name: 'low and fast: a Skylark at 70 m/s, 400 ft over the airfield, chase', aircraft: 'skylark', speed: 70, altFt: 400, at: { x: 1500, z: 0 }, heading: 90, was: 0.0253, known: 0.0065 },
    { name: 'low and fast: an F-22 at 250 m/s, 500 ft over Kestrel town, chase', aircraft: 'f22', speed: 250, altFt: 500, at: { x: 700, z: 620 }, heading: 45, was: 0.079 },
    { name: 'low and fast: an F-22 at 300 m/s, 400 ft over the open sea, chase', aircraft: 'f22', speed: 300, altFt: 400, at: { x: 8000, z: 8000 }, heading: 135, was: null },
  ].map((s) => ({ map: 'kestrel', view: 'chase', look: 'level', windKts: 10, lowFast: true, ...s })),
  /*
   * LOW AND SLOW (2026-12-18). Added while a speed blur was in the game; it is gone (the owner, 2026-12-18), so
   * the picture must be calm on its own (src/features/ground-calm.js: the made ground reads its textures over the ground a
   * pixel passes in a shutter's time, lines thinner than a pixel keep one brightness; world/woods.js: the far woods
   * read their pictures a step softer). Measured on v83.9 (the blur on): 1.69% / 2.36%, 1.41% / 2.64%,
   * 2.02% / 2.90%. Settled for SETTLE seconds first (the woods planting, the blur easing in), as flown.
   * Measured in December, the holiday snow down (2026-12-18: 0.35%, 0.36%, 0.46%). With the snow switched off and
   * the decorations still up the first and third read 0.55-0.59% and 0.52%: the terminal's block and its lights
   * at 2,000 ft. When the snow goes (January) these lines may need that last step; never a looser limit.
   * Since 2026-12-18 these never have any blur (all under its 225 m/s floor): motion calm and ground calm alone.
   */
  ...[
    { name: 'low and slow: a Skylark at 70 m/s, 2,000 ft over the airfield, chase', speed: 70, altFt: 2000, was: 0.0169, known: 0.0065 },
    { name: 'low and slow: a Skylark at 45 m/s, 400 ft over the airfield, chase', speed: 45, altFt: 400, was: 0.0141 },
    { name: 'low and slow: a Skylark at 55 m/s, 1,000 ft over the airfield, chase', speed: 55, altFt: 1000, was: 0.0202, known: 0.0065 },
  ].map((s) => ({ map: 'kestrel', view: 'chase', look: 'level', windKts: 10, aircraft: 'skylark', at: { x: 1500, z: 0 }, heading: 90, settle: true, ...s })),
];
/** Seconds of flight (and a moment of the wall clock for what arrives by import) before a settled place is measured. */
export const SETTLE = 3;

/** Set up, fly SETTLE seconds and let the imports land, put the aeroplane back where it was, then measure. */
async function settled(sim, P, s) {
  await P.setupScenario(sim, s);
  try {
    // (The probe pins the sea's clock: its eye tracker starts again, as sleigh.browser.js does.)
    if (sim.ocean) { sim.ocean._eye = null; sim.ocean._eyeT = 0; }
    const p0 = sim.aircraft.pos.clone();
    sim.step(SETTLE);
    await new Promise((f) => setTimeout(f, 1500));
    sim.step(0.5);
    sim.aircraft.pos.copy(p0);
    sim.rig.initialised = false;
    sim.step(0.2);
    sim.aircraft.pos.copy(p0);
    return await P.measure(sim, { frames: 60, fps: 30, raycast: false });
  } finally {
    sim.override = null;
    if (sim._flickerRestore) sim._flickerRestore();
  }
}

export async function check(sim, r, say = () => {}) {
  say('flicker: loading');
  const P = await load('../flicker-probe.js');
  const FS = await load('../../src/render/flash-safety.js');
  const DL = await load('../../src/render/depth-layers.js');
  const T = await load('../../src/world/terrain.js');
  const mods = { P, FS, DL, T };
  const missing = Object.entries(mods).filter(([, m]) => !m || m.__error).map(([k, m]) => `${k}: ${m && m.__error}`);
  r.ok('flicker: its modules load', missing.length === 0, missing.join(' | '));
  if (missing.length) return r;

  const startMap = sim.settings.map;
  const startReduce = sim.settings.reduceFlashing;
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  try {
    /* ---- 1. wiring ---- */
    const html = document.documentElement.classList;
    r.ok('flicker: Reduce flashing is on by default and in force',
      sim.settings.reduceFlashing !== false && FS.FLASH.reduce === true && html.contains('reduce-flashing'),
      `setting ${sim.settings.reduceFlashing}, switch ${FS.FLASH.reduce}`);
    const box = sim.menus && sim.menus.screens && sim.menus.screens.settings
      ? sim.menus.screens.settings.querySelector('[data-panel="graphics"] [data-set="reduceFlashing"]')
      : document.querySelector('[data-panel="graphics"] [data-set="reduceFlashing"]');
    r.ok('flicker: Settings → Graphics has the Reduce flashing box', !!box && box.type === 'checkbox');
    sim.applySetting('reduceFlashing', false);
    const offOk = FS.FLASH.reduce === false && !html.contains('reduce-flashing');
    sim.applySetting('reduceFlashing', true);
    r.ok('flicker: switching it off and on again reaches the effects', offOk && FS.FLASH.reduce === true && html.contains('reduce-flashing'));

    const deep = DL.SEA_DEPTH.deep;
    const band = DL.SEA_DEPTH.band;
    const offset = (m, want) => !!m && m.polygonOffset === true && m.polygonOffsetUnits === want.polygonOffsetUnits && m.polygonOffsetFactor === want.polygonOffsetFactor;
    r.ok('flicker: the deep sea and the swell carry their depth offsets', !!sim.ocean && offset(sim.ocean.deepMat, deep) && offset(sim.ocean.swellMat, band));
    const named = (n) => {
      const out = [];
      sim.scene.traverse((o) => o.name === n && o.material && out.push(o.material));
      return out;
    };
    const bands = [...named('shallows'), ...named('surf'), ...named('reef')];
    r.ok('flicker: every shallows, surf and reef band sits behind the land', bands.length > 0 && bands.every((m) => offset(m, band)), `${bands.length} bands`);
    const chunks = sim.terrain ? sim.terrain.children.filter((c) => c.isMesh) : [];
    r.ok('flicker: every terrain chunk is cut at sea level', chunks.length > 0 && chunks.every((c) => c.onBeforeRender === T.seaCut), `${chunks.length} chunks`);

    /* ---- 2. the worst places ---- */
    for (const s of SPOTS) {
      say(`flicker: ${s.name}`);
      const m = s.settle ? await settled(sim, P, s) : await P.runScenario(sim, s, { frames: 60, fps: 30, raycast: false });
      // s.known: owner-approved known miss (2026-12-18, "ship it, note the 3"): no blur below 225 m/s, WCAG still enforced
      // below; over FLICKER_MAX is reported as a KNOWN MISS and may not grow past s.known. FLICKER_MAX itself is unchanged.
      const miss = s.known && m.percArea > FLICKER_MAX;
      r.ok(`flicker: ${s.name} — under ${pct(FLICKER_MAX)} of the screen flickers${s.was != null ? ` (was ${pct(s.was)})` : ''}${miss ? ` — KNOWN MISS, owner OK 2026-12-18, held under ${pct(s.known)}` : ''}`,
        m.percArea <= (miss ? s.known : FLICKER_MAX), `${pct(m.percArea)}, worst window ${pct(m.percWindow)}`);
      r.ok(`flicker: ${s.name} — WCAG flashing under ${pct(WCAG_WINDOW_MAX)} of any 10-degree field`, m.wcagWindow <= WCAG_WINDOW_MAX,
        `${pct(m.wcagWindow)} (area ${pct(m.wcagArea)})`);
    }

    /* ---- 3. a lightning strike ---- */
    say('flicker: a lightning strike');
    // At 5,000 ft the storm's eye is inside the cloud layer, which drifts by the wall clock: pinned (flicker-probe.js
    // SKY_CLOCK), or at some minutes of the day both skies fly out of a hole into the white-out and read 95-99%.
    // Three seconds' warm-up, not one: the first run after another place now and then starts 0.004 brighter and
    // settles during it (calm 1.9-2.8% after one second, 2.0-2.3% after three).
    const storm = { map: 'kestrel', altFt: 5000, view: 'chase', look: 'level', time: 'sunset', condition: 'stormy', lightningAt: 99, skyClock: P.SKY_CLOCK };
    const calm = await P.runScenario(sim, storm, { frames: 45, fps: 30, raycast: false, warm: 3 });
    const struck = await P.runScenario(sim, { ...storm, events: [{ at: 0.5, kind: 'lightning' }] }, { frames: 45, fps: 30, raycast: false, warm: 3 });
    const imm = (m) => (m.immersion ? `${m.immersion.min}..${m.immersion.max}` : 'no layer');
    const still = (m) => !m.immersion || m.immersion.max - m.immersion.min <= 0.02;
    r.ok('flicker: the lightning strike is measured against the same sky — the eye\'s cloud holds still through both runs and is the same in each',
      still(calm) && still(struck) && Math.abs((calm.immersion ? calm.immersion.max : 0) - (struck.immersion ? struck.immersion.max : 0)) <= 0.02,
      `the eye's white-out ${imm(calm)} without, ${imm(struck)} with`);
    const extra = struck.swingArea - calm.swingArea;
    r.ok(`flicker: with Reduce flashing a lightning strike swings under ${pct(LIGHTNING_MAX)} of the screen by WCAG's 0.10`, extra <= LIGHTNING_MAX,
      `${pct(extra)} more than the same sky without one (${pct(struck.swingArea)} vs ${pct(calm.swingArea)})`);

    /* ---- 4. Last Flight Out's worst frames ---- */
    say('flicker: Last Flight Out, the warhead from the air');
    const Esc = await load('../../src/features/scp-escape.js');
    const THREE = await load('../../src/vendor/three.module.js');
    if (Esc.__error || THREE.__error) {
      r.ok('flicker: Last Flight Out loads', false, Esc.__error || THREE.__error);
    } else {
      sim.autoPauseOnHide = false;
      // The same place twice: 5.5 km out, turned to face the Site so the dome is in the picture, the chase view
      // behind, the aeroplane holding its velocity (the flight model set aside, as the places above are measured).
      const place = async () => {
        if (sim.state !== 'menu') sim.quitToMenu('main');
        await sim.startMode('mission', { id: 'last-flight', seed: 7 });
        const ac = sim.aircraft;
        const c = T.MAP.scp;
        const px = c.cx - 3900;
        const pz = c.cz + 3900;
        const hdg = (Math.atan2(c.cx - px, -(c.cz - pz)) * 180) / Math.PI;
        ac.reset({ pos: new THREE.Vector3(px, 0, pz), headingDeg: hdg, speed: 90, altAGL: 700, engineOn: true, gearDown: false });
        sim.rig.setMode('chase');
        sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0.7 };
        const own = Object.prototype.hasOwnProperty.call(ac, 'update') ? ac.update : null;
        ac.update = function steady(dt) { this.pos.addScaledVector(this.vel, dt); };
        sim._flickerRestore = () => { if (own) ac.update = own; else delete ac.update; sim._flickerRestore = null; };
        sim.step(1);
      };
      await place();
      const calmSky = await P.measure(sim, { frames: 60, fps: 30, raycast: false });
      sim._flickerRestore();
      await place();
      Esc.__escape.detonateIn(0.3);
      const blast = await P.measure(sim, { frames: 60, fps: 30, raycast: false });
      const st = Esc.escapeState();
      r.ok('flicker: Last Flight Out — the warhead went during the two seconds measured (the dome, the column)', !!(st && st.blast), st ? `blast ${!!st.blast}` : 'no run');
      const extraPerc = blast.percArea - calmSky.percArea;
      const extraWcag = blast.wcagWindow - calmSky.wcagWindow;
      const extraSwing = blast.swingArea - calmSky.swingArea;
      r.ok(`flicker: Last Flight Out — the warhead from 5.5 km adds under ${pct(FLICKER_MAX)} of flicker to the same night sky without it`, extraPerc <= FLICKER_MAX,
        `${pct(extraPerc)} more (${pct(blast.percArea)} vs ${pct(calmSky.percArea)} — the sky's own, aurora and cloud)`);
      r.ok(`flicker: Last Flight Out — the warhead adds under ${pct(WCAG_WINDOW_MAX)} of WCAG flashing in any 10-degree field`, extraWcag <= WCAG_WINDOW_MAX,
        `${pct(extraWcag)} more (${pct(blast.wcagWindow)} vs ${pct(calmSky.wcagWindow)})`);
      r.ok(`flicker: Last Flight Out — with Reduce flashing the dome swings under ${pct(LIGHTNING_MAX)} of the screen by WCAG's 0.10 (no full-screen white)`, extraSwing <= LIGHTNING_MAX,
        `${pct(extraSwing)} more (${pct(blast.swingArea)} vs ${pct(calmSky.swingArea)})`);
      sim._flickerRestore();
      sim.override = null;
      sim.quitToMenu('main');

      say('flicker: Last Flight Out, the dark apron');
      await sim.startMode('mission', { id: 'last-flight', seed: 7 });
      Esc.__escape.loseThrough(5);
      sim.rig.setMode('chase');
      sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brakes: 1 };
      sim.step(3);
      const apron = await P.measure(sim, { frames: 60, fps: 30, raycast: false });
      const st2 = Esc.escapeState();
      r.ok('flicker: Last Flight Out — every sector dark on the apron, the red lamps pulsing', !!st2 && st2.lost === 6 && st2.lamps.every((l) => l.lost), st2 ? `${st2.lost} lost` : 'no run');
      r.ok(`flicker: Last Flight Out — the dark apron: under ${pct(FLICKER_MAX)} of the screen flickers`, apron.percArea <= FLICKER_MAX, `${pct(apron.percArea)}, worst window ${pct(apron.percWindow)}`);
      r.ok(`flicker: Last Flight Out — the dark apron: WCAG flashing under ${pct(WCAG_WINDOW_MAX)} of any 10-degree field`, apron.wcagWindow <= WCAG_WINDOW_MAX, `${pct(apron.wcagWindow)} (area ${pct(apron.wcagArea)})`);
      sim.override = null;
      sim.quitToMenu('main');
    }

    /* ---- 5. a belly slide on the runway, its first two seconds ---- */
    {
      const THREE = await load('../../src/vendor/three.module.js');
      const comicWas = sim.settings.comicEffects;
      const isStub = /^\(\)=>\{\}$/.test(String(sim.renderer.render).replace(/\s/g, ''));
      const stub = sim.renderer.render;
      const real = (typeof window !== 'undefined' && window.__realRender) || (isStub ? null : stub);
      if (real) sim.renderer.render = real;
      sim.applySetting('comicEffects', false);
      sim.autoPauseOnHide = false;
      const spot = { x: -420, z: 0 };
      for (const [id, fwd, view, reduce] of SLIDES) {
        say(`flicker: a belly slide, ${id}, ${view}`);
        sim.applySetting('reduceFlashing', reduce);
        await sim.startMode('free', { airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 0, aircraft: id });
        sim.step(0.3);
        sim.rig.setMode(view);
        sim.step(0.3);
        const ac = sim.aircraft;
        const y = T.heightAt(spot.x, spot.z);
        ac.reset({ pos: new THREE.Vector3(spot.x - 40, 0, spot.z), headingDeg: 90, speed: fwd, altAGL: 3, engineOn: true, gearDown: false });
        ac.quat.setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0, 'YXZ'));
        ac.pos.y = y + 3;
        ac.vel.set(fwd, 0, 0);
        ac.onGround = false;
        ac._spawnOnGround = false;
        sim.rig.initialised = false;
        sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0.3 };
        for (let i = 0; i < 40; i++) {
          sim.update(1 / 60);
          clearTimeout(sim._crashDebriefT);
        }
        sim.override = null;
        ac.pos.set(spot.x, y + 1.4, spot.z);
        ac.vel.set(fwd, -2, 0);
        if (!ac.crashed) ac.crash('The belly hit the ground', { worldPoint: ac.pos.clone().setY(y + 0.3), part: 'fuselage' });
        clearTimeout(sim._crashDebriefT);
        await new Promise((f) => setTimeout(f, 30));
        const m = await P.measure(sim, { frames: 60, fps: 30, warm: 0, raycast: false });
        clearTimeout(sim._crashDebriefT);
        const drawn = !!real && m.meanLum.max > 0.01;
        r.ok(`flicker: a belly slide on the runway, ${id}, ${view}, Reduce flashing ${reduce ? 'on' : 'off'}: under ${pct(SLIDE_MAX)} of any 10-degree field`, drawn && m.wcagWindow <= SLIDE_MAX,
          `${pct(m.wcagWindow)} (area ${pct(m.wcagArea)})${drawn ? '' : ' NOT drawn'}`);
        sim.quitToMenu('main');
      }
      sim.applySetting('comicEffects', comicWas === true);
      sim.applySetting('reduceFlashing', true);
      sim.renderer.render = stub;
    }

    /* ---- 6. the SR-71's afterburners and drag chute, the B-52's eight engines (2026-11-27) ---- */
    /*
     * Flown at 27,000 ft like the spots above: low over Kestrel the ground's own shimmer is already 0.5% of
     * the chase view in the F-22 (measured 2026-11-27), whatever is drawn. The chute is measured against the
     * same roll without it: a roll at 130 kt in the chase view flickers on its own (15% of the screen, the
     * runway going by: the belly slides above have SLIDE_MAX for it), so what the chute ADDS is held.
     */
    {
      const isStub = /^\(\)=>\{\}$/.test(String(sim.renderer.render).replace(/\s/g, ''));
      const stub = sim.renderer.render;
      const real = (typeof window !== 'undefined' && window.__realRender) || (isStub ? null : stub);
      if (real) sim.renderer.render = real;
      sim.applySetting('reduceFlashing', true);
      for (const [id, view] of [['sr71', 'chase'], ['sr71', 'cockpit'], ['b52', 'chase']]) {
        say(`flicker: ${id} flat out, ${view}`);
        await P.setupScenario(sim, { map: 'kestrel', altFt: 27000, view, look: 'level', aircraft: id, speed: 230, windKts: 0 });
        sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 1 };
        sim.aircraft.rpm = 1;
        sim.step(2);
        // Three seconds' warm-up: the first frames of a type built for the first time (its canvas paint going up to
        // the GPU) read as flicker on their own — 0.6% in the first scenario of a run, 0.03% the same scene after.
        const m = await P.measure(sim, { frames: 60, fps: 30, raycast: false, warm: 3 });
        // The flames are drawn from the spool (the steady kinematic flight here keeps rpm where it is put).
        const lit = sim.aircraft.rpm >= 0.98 || id !== 'sr71';
        r.ok(`flicker: ${id} at full power${id === 'sr71' ? ' (burners lit)' : ''}, 27,000 ft, ${view}: under ${pct(FLICKER_MAX)} flickers, WCAG under ${pct(WCAG_WINDOW_MAX)}`,
          lit && m.percArea <= FLICKER_MAX && m.wcagWindow <= WCAG_WINDOW_MAX, `${pct(m.percArea)}, WCAG ${pct(m.wcagWindow)}${lit ? '' : ' (burners NOT lit)'}`);
        sim.override = null;
        if (sim._flickerRestore) sim._flickerRestore();
        sim.quitToMenu('main');
      }
      say('flicker: sr71 drag chute on the roll');
      await sim.startMode('free', { time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 0, aircraft: 'sr71', map: 'kestrel' });
      sim.rig.setMode('chase');
      const ac = sim.aircraft;
      sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brakes: 0 };
      sim.step(1);
      ac.vel.set(Math.sin((ac.heading * Math.PI) / 180) * 67, 0, -Math.cos((ac.heading * Math.PI) / 180) * 67);
      sim.step(0.3);
      /*
       * What the CHUTE adds, against the same roll without it. (2026-12-17 to 12-18 a speed blur softened the
       * roll by its speed and this was measured with it held off; the blur is gone, so the picture measured is
       * the picture played.) The roll itself, chute out, has its own line below.
       */
      const without = await P.measure(sim, { frames: 30, fps: 30, raycast: false });
      ac.vel.set(Math.sin((ac.heading * Math.PI) / 180) * 67, 0, -Math.cos((ac.heading * Math.PI) / 180) * 67);
      const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'Semicolon', key: ';', bubbles: true }));
      key('keydown');
      sim.step(0.05);
      key('keyup');
      sim.step(0.3);
      let chute = false;
      sim.scene.traverse((o) => { if (o.name === 'eject:dragchute' && o.visible) chute = true; });
      const mc = await P.measure(sim, { frames: 30, fps: 30, raycast: false });
      r.ok(`flicker: the SR-71's drag chute on the roll, chase: adds under ${pct(FLICKER_MAX)} of flicker and ${pct(WCAG_WINDOW_MAX)} of WCAG flashing to the roll itself`,
        chute && mc.percArea <= without.percArea + FLICKER_MAX && mc.wcagWindow <= without.wcagWindow + WCAG_WINDOW_MAX,
        `with ${pct(mc.percArea)} / WCAG ${pct(mc.wcagWindow)}, roll alone ${pct(without.percArea)} / WCAG ${pct(without.wcagWindow)}${chute ? '' : ' (chute NOT out)'}`);
      // As played, the chute still out and the roll put back to 130 knots.
      ac.vel.set(Math.sin((ac.heading * Math.PI) / 180) * 67, 0, -Math.cos((ac.heading * Math.PI) / 180) * 67);
      sim.step(0.3);
      const played = await P.measure(sim, { frames: 30, fps: 30, raycast: false });
      r.ok(`flicker: the SR-71's roll with the chute out, as played: WCAG flashing under ${pct(SLIDE_MAX)} of any 10-degree field`,
        played.wcagWindow <= SLIDE_MAX,
        `${pct(played.percArea)} / WCAG ${pct(played.wcagWindow)} (the first measure of it: ${pct(mc.percArea)} / ${pct(mc.wcagWindow)})`);
      sim.override = null;
      if (sim._flickerRestore) sim._flickerRestore();
      sim.quitToMenu('main');
      sim.renderer.render = stub;
    }
  } catch (e) {
    r.ok('flicker: the probe ran', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    if (sim._flickerRestore) sim._flickerRestore();
    sim.override = null;
    if (sim.settings.reduceFlashing !== startReduce) sim.applySetting('reduceFlashing', startReduce !== false);
    if (sim.state !== 'menu' && typeof sim.quitToMenu === 'function') sim.quitToMenu('main');
    if (startMap && sim.settings.map !== startMap) {
      const before = sim.scenery;
      sim.setMap(startMap);
      for (let i = 0; i < 600 && (sim.scenery === before || T.MAP.id !== startMap); i++) await new Promise((f) => setTimeout(f, 10));
    }
  }
  return r;
}
