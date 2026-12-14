/**
 * THE WEATHER TEAM in the game: live weather, weather emergencies, the
 * weather radar, the seasons — and that none of it flashes.
 *
 *   node .claude/devtools/briefs/one-check.mjs "<url>?mute=1" ./tests/features/weather-live.browser.js check "" 1
 *
 * `check(sim, r, say)`:
 *   - the settings: Settings → Flying → Weather (live weather, emergencies,
 *     season, rain on the minimap) and the pause menu's Weather buttons
 *   - an event transitions smoothly: a front forced on the Random sky, every
 *     frame at 20 Hz, no jump in the visibility, the rain, the cloud, the
 *     wind or the fog the renderer draws over a threshold; the tower says
 *     what changed
 *   - each emergency forced by its test hook, and what it does: icing builds
 *     (the ICE failure, the cue) and anti-ice clears it; a strike takes the
 *     avionics out and gives them back, steady with Reduce flashing on;
 *     windshear gains then loses headwind and sinks, and tells its listeners;
 *     hail is heard and dents lightly; severe turbulence jolts; gusts gust;
 *     none in a lesson
 *   - the radar draws its returns where the cells are (the bin and the
 *     pixel), steps its range, and the minimap shows the rain
 *   - a season changes the ground (the picture of it, read back)
 *   - flash safety with a lightning strike and hail forced (Reduce flashing
 *     on): the probe's swing and its WCAG window against the same storm
 *     without them
 * Puts the settings, the map and the game back as it found them.
 */
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const pct = (v) => `${(v * 100).toFixed(2)}%`;

export async function check(sim, r, say0 = () => {}) {
  let phase = 'start';
  const say = (t) => { phase = t; say0(t); };
  const WL = await import('../../src/features/weather-live.js');
  const X = WL.__weatherLive;
  const EM = X.emergencies;
  const E = X.EM;
  const T = await import('../../src/world/terrain.js');
  const THREE = await import('../../src/vendor/three.module.js');
  const keys = ['liveWeather', 'wxEmergencies', 'season', 'wxRadarMap', 'reduceFlashing'];
  const before = { map: sim.settings.map, s: Object.fromEntries(keys.map((k) => [k, sim.settings[k]])), weather: JSON.parse(JSON.stringify(sim.settings.weather || {})) };
  const errors = [];
  const oe = console.error;
  console.error = (...a) => {
    errors.push(`[${phase}] ${a.map(String).join(' ').slice(0, 200)}`);
    oe.apply(console, a);
  };
  const said = [];
  const atcSay = sim.atc && sim.atc.say;
  if (atcSay) {
    sim.atc.say = function sayAndNote(text, ...rest) {
      said.push(String(text));
      return atcSay.call(this, text, ...rest);
    };
  }
  const heard = [];
  const off = EM.onWxEmergency((d) => heard.push(`${d.kind}:${d.phase}`));
  const steps = (seconds, dt = 1 / 30) => {
    for (let t = 0; t < seconds; t += 1) sim.step(Math.min(1, seconds - t), dt);
  };
  const fly = async (opts = {}) => {
    if (sim.state !== 'menu') sim.quitToMenu();
    await sim.startMode('free', { loadingScreen: false, aircraft: 'meridian', airborne: true, time: 'day', condition: 'random', windSpeedKts: 10, windDirDeg: 250, ...opts });
    sim.step(0.5);
    if (sim.autopilot && !sim.autopilot.engaged && sim.toggleAutopilot) sim.toggleAutopilot(true);
  };
  try {
    sim.settings.reduceFlashing = true;
    /* ---- the settings ---- */
    const set = sim.menus.screens.settings;
    const box = set && set.querySelector('[data-wx-settings]');
    const sel = (k) => box && box.querySelector(`[data-set="${k}"]`);
    r.ok('weather-live: Settings → Flying → Weather has live weather, emergencies, season and rain on the minimap',
      !!box && sel('liveWeather') && [...sel('liveWeather').options].map((o) => o.value).join() === 'on,slow,off'
      && [...sel('wxEmergencies').options].map((o) => o.value).join() === 'off,rare,sometimes'
      && [...sel('season').options].map((o) => o.value).join() === 'auto,spring,summer,autumn,winter' && !!sel('wxRadarMap'),
      box ? [...box.querySelectorAll('select')].map((s) => `${s.dataset.set}=${s.value}`).join(' ') : 'no block');
    const pause = sim.menus.screens.pause && sim.menus.screens.pause.querySelector('[data-pause-item="weather"]');
    r.ok('weather-live: the pause menu has Weather buttons (touch)', !!pause && pause.querySelectorAll('button[data-wx-p]').length === 5, pause ? [...pause.querySelectorAll('button')].map((b) => b.textContent).join(' | ') : 'none');

    /* ---- an event transitions smoothly ---- */
    say('weather-live: a front, frame by frame');
    sim.settings.liveWeather = 'on';
    sim.settings.wxEmergencies = 'off';
    window.__wxSeed = 777;
    await fly();
    const w = sim.weather;
    const ev = WL.forceLive(sim, 'front', { dur: 90 });
    const sample = () => {
      const p = w.palette();
      return { vis: w.cond.visM, rain: w.cond.rain, cloud: w.cond.cloud, kts: w.windSpeedKts, dir: w.windDirDeg, fog: p.fogDensity };
    };
    let prev = sample();
    const first = prev;
    const jump = { vis: 0, rain: 0, cloud: 0, kts: 0, dir: 0, fog: 0 };
    let peakRain = 0;
    let minVis = prev.vis;
    for (let i = 0; i < 100 * 20; i++) {
      sim.update(1 / 20);
      if (i % 40 === 0) sim.renderFrame();
      const s = sample();
      jump.vis = Math.max(jump.vis, Math.abs(Math.log(s.vis / prev.vis)));
      jump.rain = Math.max(jump.rain, Math.abs(s.rain - prev.rain));
      jump.cloud = Math.max(jump.cloud, Math.abs(s.cloud - prev.cloud));
      jump.kts = Math.max(jump.kts, Math.abs(s.kts - prev.kts));
      jump.dir = Math.max(jump.dir, Math.abs(((s.dir - prev.dir + 540) % 360) - 180));
      jump.fog = Math.max(jump.fog, Math.abs(Math.log(Math.max(1e-7, s.fog) / Math.max(1e-7, prev.fog))));
      peakRain = Math.max(peakRain, s.rain);
      minVis = Math.min(minVis, s.vis);
      prev = s;
    }
    const veered = Math.abs(((prev.dir - first.dir + 540) % 360) - 180);
    r.ok('weather-live: a forced front brings rain and murk and veers the wind', !!ev && peakRain > 0.3 && minVis < first.vis * 0.5 && veered > 15,
      `rain to ${peakRain.toFixed(2)}, vis ${Math.round(first.vis)} → ${Math.round(minVis)} m, veered ${veered.toFixed(0)}°`);
    const J = Object.fromEntries(Object.entries(jump).map(([k, v]) => [k, +v.toFixed(4)]));
    r.ok('weather-live: the front transitions smoothly — no frame-to-frame jump over the threshold (20 Hz)',
      jump.vis < 0.02 && jump.rain < 0.01 && jump.cloud < 0.01 && jump.kts < 0.25 && jump.dir < 0.6 && jump.fog < 0.03, JSON.stringify(J));
    r.ok('weather-live: the tower talks about it (all aircraft, the wind, the visibility)', X.LIVE.lines.some((l) => /All aircraft, .* Tower\./.test(l)) && said.some((l) => /front|wind/i.test(l)),
      X.LIVE.lines.slice(-2).join(' / ').slice(0, 220));
    // A fixed sky stays fixed.
    await fly({ condition: 'clear' });
    const fixed = WL.forceLive(sim, 'front', { dur: 30 });
    r.ok('weather-live: a fixed sky ("Clear always") takes no live events', fixed === null && sim.weather.cond.rain === 0);

    /* ---- the emergencies, forced ---- */
    sim.settings.wxEmergencies = 'rare';
    await fly({ condition: 'random' });
    const ac = () => sim.aircraft;
    // Icing.
    say('weather-live: icing');
    EM.force(sim, 'icing');
    steps(40);
    const cue = document.querySelector('.wxe-cue');
    const iceBuilt = E.ice;
    r.ok('weather-live: icing builds ice, the ICE failure comes on (lift down, the stall earlier), the cue says ICING', iceBuilt >= 0.35 && ac().failures.icing === true && cue && cue.classList.contains('is-on') && /ICING/.test(cue.textContent),
      `ice ${iceBuilt.toFixed(2)}, failure ${ac().failures.icing}, cue "${cue ? cue.textContent.slice(0, 40) : ''}"`);
    EM.toggleAntiIce(sim, true);
    steps(25);
    r.ok('weather-live: anti-ice clears the ice and the failure goes off', E.ice === 0 && ac().failures.icing === false, `ice ${E.ice.toFixed(2)}`);
    steps(12);
    r.ok('weather-live: then the icing emergency is over and the cue goes', !E.active && !(cue && cue.classList.contains('is-on')));
    EM.toggleAntiIce(sim, false);
    // Lightning.
    say('weather-live: a lightning strike');
    sim.instrumentBlackout = 0;
    const flashes0 = E.stats.flashes;
    EM.force(sim, 'lightning');
    const out = sim.instrumentBlackout;
    let peak = 0;
    for (let i = 0; i < 30; i++) {
      sim.step(1 / 30, 1 / 60);
      peak = Math.max(peak, sim.weather.lightningFlash);
    }
    const left = document.querySelector('.hud.is-blackout .hud-left') || document.querySelector('.hud-left');
    const anim = left ? getComputedStyle(left).animationName : 'none';
    const blackedOut = !!document.querySelector('.hud.is-blackout');
    r.ok('weather-live: a strike takes some avionics out for a few seconds (one soft swell of light, under the storm\'s peak)', out >= 3.9 && blackedOut && peak > 0 && peak <= 0.4501 && E.stats.flashes - flashes0 <= 1,
      `out ${out.toFixed(1)} s, light peak ${peak.toFixed(2)}`);
    r.ok('weather-live: with Reduce flashing on, the dead instruments dim steadily — they do not blink', document.documentElement.classList.contains('reduce-flashing') && (anim === 'none' || anim === ''), `animation: ${anim}`);
    steps(8);
    r.ok('weather-live: the avionics come back', sim.instrumentBlackout === 0 && !document.querySelector('.hud.is-blackout') && !E.active);
    // The faults a strike can leave: a compass that reads wrong (eased in), a radio full of static (plain words, no error).
    EM.reset(sim, 'stop');
    EM.startFault(sim, 'compass');
    steps(6);
    const raw = sim.aircraft.heading;
    const shown = sim.aircraft.readouts().heading;
    const off = Math.abs(((shown - raw + 540) % 360) - 180);
    EM.reset(sim, 'stop');
    EM.startFault(sim, 'radio');
    let radioErr = '';
    try {
      for (let i = 0; i < 3; i++) { sim.atc.cool = 0; sim.atc.say(`Test call ${i}`, 'approach'); }
    } catch (e) {
      radioErr = e.message;
    }
    EM.reset(sim, 'stop');
    const back = Math.abs(((sim.aircraft.readouts().heading - sim.aircraft.heading + 540) % 360) - 180);
    r.ok('weather-live: a strike\'s faults — the compass reads 15-30° out (and true again after), the radio breaks up without an error', off >= 14 && off <= 31 && back < 0.01 && !radioErr,
      `compass ${off.toFixed(1)}° out, after ${back.toFixed(2)}°${radioErr ? `, radio: ${radioErr}` : ''}`);
    // Windshear.
    say('weather-live: windshear');
    heard.length = 0;
    EM.force(sim, 'windshear', { dur: 20 });
    let minHead = 0;
    let maxHead = 0;
    let maxDown = 0;
    let shJump = 0;
    let lastH = sim.weather.shearHeadwind;
    for (let i = 0; i < 22 * 30; i++) {
      sim.update(1 / 30);
      const h = sim.weather.shearHeadwind;
      minHead = Math.min(minHead, h);
      maxHead = Math.max(maxHead, h);
      maxDown = Math.max(maxDown, sim.weather.downdraft);
      shJump = Math.max(shJump, Math.abs(h - lastH));
      lastH = h;
    }
    sim.renderFrame();
    r.ok('weather-live: windshear — a headwind gain, then the loss, and the sink; smooth (no step)', maxHead > 2 && minHead < -4 && maxDown > 4 && shJump < 0.2,
      `gain ${maxHead.toFixed(1)}, loss ${minHead.toFixed(1)} m/s, sink ${maxDown.toFixed(1)} m/s, biggest step ${shJump.toFixed(3)}`);
    r.ok('weather-live: windshear tells its listeners (start, the WINDSHEAR alert hook, end)', heard.includes('windshear:start') && heard.includes('windshear:alert') && heard.includes('windshear:end'), heard.join(' '));
    // Hail.
    say('weather-live: hail');
    const dmg0 = { ...ac().damage };
    EM.force(sim, 'hail', { dur: 12 });
    let hailPeak = 0;
    for (let i = 0; i < 13; i++) {
      sim.step(1, 1 / 30);
      hailPeak = Math.max(hailPeak, sim.weather.hailForced || 0);
    }
    const dmg = ac().damage;
    const dented = Object.keys(dmg).filter((k) => dmg[k] > dmg0[k]);
    r.ok('weather-live: hail is heard (the soundscape\'s hook) and dents lightly — never past a fifth', hailPeak > 0.5 && dented.length > 0 && Object.values(dmg).every((v) => v <= 0.2) && !(sim.weather.hailForced > 0) && !ac().crashed,
      `hail ${hailPeak}, dents on ${dented.join(', ')}`);
    // Severe turbulence.
    say('weather-live: severe turbulence');
    const scale0 = sim.weather.turbulenceScale;
    const jolts0 = E.stats.jolts;
    EM.force(sim, 'turbulence', { dur: 15 });
    let scalePeak = 0;
    for (let i = 0; i < 16; i++) {
      sim.step(1, 1 / 30);
      scalePeak = Math.max(scalePeak, sim.weather.turbulenceScale);
    }
    r.ok('weather-live: severe turbulence jolts (several) and roughens the air, then puts it back', E.stats.jolts - jolts0 >= 3 && scalePeak > scale0 * 1.5 && sim.weather.turbulenceScale === scale0,
      `${E.stats.jolts - jolts0} jolts, roughness ×${(scalePeak / scale0).toFixed(1)}`);
    // Gusts.
    say('weather-live: strong gusts');
    EM.force(sim, 'gusts', { dur: 20 });
    let gustOver = 0;
    for (let i = 0; i < 21 * 30; i++) {
      sim.update(1 / 30);
      gustOver = Math.max(gustOver, sim.weather.effectiveWindKts - sim.weather.windSpeedKts);
    }
    sim.renderFrame();
    r.ok('weather-live: strong gusts gust (12-20 kt over the wind)', gustOver > 8 && !E.active, `${gustOver.toFixed(1)} kt over`);
    // Never stacked, and not in a lesson.
    EM.force(sim, 'turbulence', { dur: 10 });
    EM.force(sim, 'gusts', { dur: 10 });
    const one = E.active && E.active.kind === 'gusts';
    const stormEnv = { airborne: true, agl: 400, storm: 1, cb: 1, tcu: 1, inCloud: 1, oatC: -5, nearCellM: 500, windKts: 25, gustKts: 40, approach: true };
    const none = E.clock.update(5, stormEnv);
    EM.end(sim, 'stop');
    r.ok('weather-live: one at a time — a second one replaces, and the clock starts none while one runs', one && none === null);
    r.ok('weather-live: none in a lesson, Flight School or the Story; yes in Free Flight', EM.allowedIn(sim) === true && !EM.allowedIn({ ...sim, mode: 'tutorial', state: 'flying', aircraft: sim.aircraft }) && !EM.allowedIn({ ...sim, mode: 'mission', runner: { def: { story: true } }, state: 'flying', aircraft: sim.aircraft }));

    /* ---- the radar ---- */
    say('weather-live: the radar');
    await WL.toggleRadar(sim, true);
    const R = await X.loadRadar();
    const a = sim.aircraft;
    const hdg = a.readouts().heading;
    const b = (hdg * Math.PI) / 180;
    const cells = sim.clouds && sim.clouds.cells;
    const cell = cells && cells[0];
    let radarOk = false;
    let pixOk = false;
    let detail = 'no cells';
    if (cell) {
      Object.assign(cell, { x: a.pos.x + Math.sin(b) * 25000, z: a.pos.z - Math.cos(b) * 25000, vis: 1, range: 1, size: 1 });
      R.RADAR.rangeNm = 40;
      R.sweepNow(sim);
      const M = await import('../../src/features/weather/radar-math.js');
      const own = R.RADAR.own;
      const bin = M.binOf(own, 40 * M.NM, 36, 44, cell.x, cell.z);
      const lv = bin ? R.RADAR.lastLevels[bin.i * 44 + bin.j] : -1;
      radarOk = lv === 3;
      // The pixel: straight ahead, 25 of 40 NM (13.5 NM) up the screen.
      const cv = R.RADAR.canvas;
      const g = cv.getContext('2d');
      const Rr = cv.height - 26;
      const y = Math.round(cv.height - 14 - (25000 / (40 * M.NM)) * Rr);
      const px = g.getImageData(Math.round(cv.width / 2) + 2, y, 1, 1).data;
      pixOk = px[0] > 180 && px[1] < 90 && px[2] < 90;
      detail = `bin ${bin ? `${bin.i},${bin.j}` : '-'} level ${lv}, pixel rgb(${px[0]},${px[1]},${px[2]}), ${R.RADAR.sweeps} sweeps`;
    }
    r.ok('weather-live: the radar draws a red return where the storm cell is (the bin and the pixel)', radarOk && pixOk && R.RADAR.el.classList.contains('is-on'), detail);
    const nm1 = await WL.radarRange(sim);
    const nm2 = await WL.radarRange(sim);
    r.ok('weather-live: RANGE steps 40 → 80 → 10 NM', nm1 === 80 && nm2 === 10, `${nm1}, ${nm2}`);
    const sheetHas = !sim.touch || [...document.querySelectorAll('.touch-sheet-btn')].some((x) => x.dataset.act === 'wxRadar');
    r.ok('weather-live: the radar and anti-ice have touch buttons (SYSTEMS sheet, when there is a touch layer)', sheetHas && WL.hudAction(sim, 'antiIce') === true && E.antiIce === true);
    WL.hudAction(sim, 'antiIce');
    sim.settings.wxRadarMap = false;
    WL.pauseAction(sim, 'map');
    await wait(50);
    const draws0 = R.RADAR.mapDraws;
    if (sim.minimap && sim.minimap.toggle) sim.minimap.toggle(true);
    steps(2);
    r.ok('weather-live: the minimap shows the rain when asked (Settings → Flying)', sim.settings.wxRadarMap === true && R.RADAR.mapOn && R.RADAR.mapDraws > draws0, `${R.RADAR.mapDraws - draws0} redraws in 2 s`);
    await WL.toggleRadar(sim, false);

    /* ---- a season changes the ground ---- */
    say('weather-live: the seasons');
    const rt = new THREE.WebGLRenderTarget(128, 72);
    const buf = new Uint8Array(128 * 72 * 4);
    const Air = await import('../../src/world/airport.js');
    const cam = sim.camera;
    // A piece of high, green ground near the field (a grid search, the same every run), looked down on.
    let land = { x: Air.RUNWAY.cx, z: Air.RUNWAY.cz };
    search: for (let rr = 500; rr < 20000; rr += 500) {
      for (let k = 0; k < 16; k++) {
        const x = Air.RUNWAY.cx + Math.cos(k * 0.3927) * rr;
        const z = Air.RUNWAY.cz + Math.sin(k * 0.3927) * rr;
        if (T.heightAt(x, z) > 25 && T.heightAt(x + 300, z) > 15 && T.heightAt(x, z + 300) > 15) { land = { x, z }; break search; }
      }
    }
    const mean = () => {
      const keep = { p: cam.position.clone(), q: cam.quaternion.clone() };
      const cx = land.x;
      const cz = land.z;
      cam.position.set(cx, T.heightAt(cx, cz) + 700, cz + 300);
      cam.lookAt(cx, T.heightAt(cx, cz), cz);
      cam.updateMatrixWorld();
      sim.renderer.setRenderTarget(rt);
      sim.renderer.render(sim.scene, cam);
      sim.renderer.readRenderTargetPixels(rt, 0, 0, 128, 72, buf);
      sim.renderer.setRenderTarget(null);
      cam.position.copy(keep.p);
      cam.quaternion.copy(keep.q);
      let rr = 0;
      let gg = 0;
      let bb = 0;
      const n = 128 * 72;
      for (let i = 0; i < n; i++) { rr += buf[i * 4]; gg += buf[i * 4 + 1]; bb += buf[i * 4 + 2]; }
      return [rr / n / 255, gg / n / 255, bb / n / 255];
    };
    const look = {};
    for (const s of ['summer', 'autumn', 'winter']) {
      sim.settings.season = s;
      X.applySeason(sim);
      look[s] = { rgb: mean(), u: T.SEASON_LOOK.value.toArray().map((v) => +v.toFixed(2)), doy: sim.weather.dayOfYear };
    }
    const d = (p, q) => Math.max(...p.map((v, i) => Math.abs(v - q[i])));
    const dSW = d(look.summer.rgb, look.winter.rgb);
    r.ok(`weather-live: a season changes the ground (${X.SEASON.climate}: summer and winter read back differently) and the sun's day`,
      dSW > 0.01 && look.summer.doy !== look.winter.doy, `Δ ${dSW.toFixed(3)}; summer ${look.summer.u} / winter ${look.winter.u}; days ${look.summer.doy}, ${look.winter.doy}; trees tinted ${X.SEASON.trees}`);
    sim.settings.season = 'auto';
    X.applySeason(sim);
    r.ok('weather-live: Auto is the real date\'s season and day', X.SEASON.setting === 'auto' && sim.weather.dayOfYear === (await import('../../src/world/atmos.js')).dayOfYearOf(), `${X.SEASON.season}, day ${sim.weather.dayOfYear}`);
    // A mission can pin its own season (def.season): chapter 2's wildfire is always in fire season.
    {
      const r0 = sim.runner;
      const was = { status: r0.status, def: r0.def };
      sim.settings.season = 'winter';
      r0.status = 'running';
      r0.def = { id: 'season-pin-probe', season: 'summer' };
      X.applySeason(sim);
      const pinned = { season: X.SEASON.season, u: T.SEASON_LOOK.value.toArray().map((v) => +v.toFixed(2)).join(), doy: sim.weather.dayOfYear };
      r0.status = was.status;
      r0.def = was.def;
      X.applySeason(sim);
      const ch2 = (await import('../../src/story/ch02-fire-line.js'));
      const defs = Object.values(ch2).filter((v) => v && typeof v === 'object' && v.map === 'firewatch' && v.weather);
      r.ok('weather-live: a mission\'s own season wins over the setting (winter set, summer flown), and chapter 2 pins summer',
        pinned.season === 'summer' && pinned.u === look.summer.u.join() && pinned.doy === look.summer.doy && X.SEASON.season === 'winter'
        && defs.length >= 1 && defs.every((v) => v.season === 'summer'),
        `${pinned.season} ${pinned.u} day ${pinned.doy}; after: ${X.SEASON.season}; ch2 defs ${defs.map((v) => v.season).join()}`);
      sim.settings.season = 'auto';
      X.applySeason(sim);
    }
    rt.dispose();

    /* ---- flash safety, with lightning and hail forced ---- */
    say('weather-live: flash safety');
    const P = await import('../flicker-probe.js');
    sim.autoPauseOnHide = false;
    // The cloud layer's wall clock pinned and a settled start, as tests/features/flicker.browser.js's strike (flicker-probe.js SKY_CLOCK).
    const storm = { map: 'kestrel', altFt: 5000, view: 'chase', look: 'level', time: 'sunset', condition: 'stormy', lightningAt: 99, skyClock: P.SKY_CLOCK };
    const calm = await P.runScenario(sim, storm, { frames: 45, fps: 30, raycast: false, warm: 3 });
    const struck = await P.runScenario(sim, { ...storm, events: [{ at: 0.4, kind: 'call', fn: (s) => { s.weather._lastFlashAt = -1e9; EM.force(s, 'lightning'); } }] }, { frames: 45, fps: 30, raycast: false, warm: 3 });
    EM.end(sim, 'stop');
    const extra = struck.swingArea - calm.swingArea;
    r.ok('weather-live: flash-safe — a forced lightning strike (Reduce flashing on) swings under 10% of the screen by WCAG\'s 0.10 beyond the storm alone',
      extra <= 0.1 && struck.wcagWindow <= 0.02, `+${pct(extra)} (${pct(struck.swingArea)} vs ${pct(calm.swingArea)}), WCAG window ${pct(struck.wcagWindow)}`);
    const hailed = await P.runScenario(sim, { ...storm, events: [{ at: 0.1, kind: 'call', fn: (s) => EM.force(s, 'hail', { dur: 10 }) }] }, { frames: 45, fps: 30, raycast: false, warm: 3 });
    EM.end(sim, 'stop');
    r.ok('weather-live: flash-safe — hail forced: no flashing (WCAG window and the swing as the storm alone)', hailed.wcagWindow <= 0.02 && hailed.swingArea - calm.swingArea <= 0.05,
      `WCAG window ${pct(hailed.wcagWindow)}, swing ${pct(hailed.swingArea)} vs ${pct(calm.swingArea)}`);
    const jolted = await P.runScenario(sim, { ...storm, events: [{ at: 0.1, kind: 'call', fn: (s) => EM.force(s, 'turbulence', { dur: 10 }) }] }, { frames: 45, fps: 30, raycast: false, warm: 3 });
    EM.end(sim, 'stop');
    r.ok('weather-live: flash-safe — severe turbulence forced: the jolts do not strobe the picture (WCAG window under 2%)', jolted.wcagWindow <= 0.02, `WCAG window ${pct(jolted.wcagWindow)}, flicker area ${pct(jolted.percArea)}`);

    r.ok('weather-live: no errors on the console', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    off();
    console.error = oe;
    if (atcSay) sim.atc.say = atcSay;
    try {
      EM.reset(sim, 'stop');
      if (sim.state !== 'menu') sim.quitToMenu();
      for (const k of keys) {
        if (before.s[k] === undefined) delete sim.settings[k];
        else sim.settings[k] = before.s[k];
      }
      sim.settings.weather = before.weather;
      if (sim.weather && sim.weather.load) sim.weather.load(before.weather);
      if (before.map && sim.settings.map !== before.map && sim.setMap) sim.setMap(before.map);
      X.applySeason(sim);
      delete window.__wxSeed;
    } catch (e) {
      /* best effort */
    }
  }
}
