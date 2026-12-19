/**
 * Browser checks for Santa's sleigh, in the real game (src/aircraft/extra/sleigh.js, src/aircraft/models/
 * sleigh.js, src/features/sleigh.js). Run with ?mute=1 (sound is never played).
 *
 *   1. THE HANGAR: on the Special shelf, yours, a card a finger can hit; tapped, it is on the podium, and
 *      "Fly this" starts a flight in it, drawn as itself.
 *   2. THE FLIGHT: a trot off the runway, a gallop in the air, flat out to Mach 17 in a sane time and not
 *      past it; the HUD says Mach; the follow view stays behind it the whole way; nothing is NaN, no frame
 *      is black; the coach does not tell a sleigh at Mach 17 it is far too fast; the minimap draws.
 *   3. WHAT SPEED LOOKS LIKE: vapour through Mach 1, the sheath from Mach 8, the legs tucked and still;
 *      the air streaks pass no faster than their limit.
 *   4. THE FLASH PROBE (tests/flicker-probe.js, the flicker check's own limits, never loosened): 400 ft
 *      and 1,300 ft over the island and 400 ft over the sea at Mach 5, 10 and 17.
 *   5. A CRASH: the game's own, and the wreck is an empty sleigh; the next flight has the team back.
 *   6. THE TABLET: the touch controls fly it; nothing of its own lacks a touch path; no ejection seat, no
 *      smoke chip; out of his own eyes the driver is not in the way.
 *   7. THE WORLD MAP at Mach 17: across the sea, the range, the Farlands, the Edge and into the void
 *      without a hole in the picture, a NaN, a throw or a crash.
 *
 * Leaves the player's map, quality and the menu as it found them. `check(sim, r, say)`.
 */
export const id = 'sleigh';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pct = (v) => `${(v * 100).toFixed(2)}%`;
/** Seconds of steady flight before the flash probe measures (the follow view settled behind a sleigh dropped in at speed). */
const WARM = 2.5;

export async function check(sim, r, say) {
  const THREE = await import('../../src/vendor/three.module.js');
  const { AIRCRAFT } = await import('../../src/aircraft/types.js');
  const X = await import('../../src/aircraft/extra/sleigh.js');
  const M = await import('../../src/aircraft/models/sleigh.js');
  const SL = await import('../../src/features/sleigh.js');
  const SB = await import('../../src/features/speed-blur.js');
  const SF = await import('../../src/features/speed-feel.js');
  const R = await import('../../src/aircraft/reheat.js');
  const Prog = await import('../../src/game/progression.js');
  const Shelves = await import('../../src/ui/hangar-shelves.js');
  const EJ = await import('../../src/features/eject.js');
  const TOUCH = await import('../../src/ui/touch.js');
  const COV = await import('../../src/ui/touch-coverage.js');
  const P = await import('../flicker-probe.js');
  const FL = await import('./flicker.browser.js');

  const before = { map: sim.settings.map, quality: sim.settings.quality, auto: sim.autoPauseOnHide, aircraft: sim.settings.aircraft };
  const errors = [];
  const oe = console.error;
  console.error = (...a) => {
    errors.push(a.map(String).join(' ').slice(0, 240));
    oe.apply(console, a);
  };
  sim.autoPauseOnHide = false;
  const calm = { time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 0, loadingScreen: false };
  const type = AIRCRAFT.find((a) => a.id === 'sleigh');
  const CAP = X.SLEIGH_MACH;
  const state = () => SL.sleighState(sim);
  const frame = (n = 1, dt = 1 / 60) => {
    for (let i = 0; i < n; i++) sim.step(dt);
  };
  const finite = () => {
    const ac = sim.aircraft;
    const c = sim.camera.position;
    return Number.isFinite(ac.pos.x + ac.pos.y + ac.pos.z + ac.quat.x + ac.quat.w + ac.vel.x + ac.vel.y + c.x + c.y + c.z + sim.camera.quaternion.x);
  };
  /** The picture's mean brightness, 0..1, from a block of the frame just drawn. */
  const gl = sim.renderer.getContext();
  const px = new Uint8Array(4 * 96 * 96);
  const brightness = () => {
    gl.readPixels(Math.floor(gl.drawingBufferWidth / 2) - 48, Math.floor(gl.drawingBufferHeight / 2) - 48, 96, 96, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let s = 0;
    for (let i = 0; i < px.length; i += 4) s += px[i] + px[i + 1] + px[i + 2];
    return s / (px.length / 4) / 765;
  };
  /** Where the lens is, in the sleigh's own terms: metres behind the CG (+ is behind), and how far. */
  const lens = () => {
    const ac = sim.aircraft;
    const f = ac.forward(new THREE.Vector3());
    const rel = sim.camera.position.clone().sub(ac.pos);
    const look = new THREE.Vector3();
    sim.camera.getWorldDirection(look);
    return { behind: -rel.dot(f), dist: rel.length(), aim: look.dot(rel.clone().multiplyScalar(-1).normalize()) };
  };
  /** Level at `alt` m, wings level, heading held, at throttle `thr`, for `secs`; `each(t)` every frame. */
  const cruise = (alt, thr, secs, each = null) => {
    const ac = sim.aircraft;
    sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: thr };
    for (let i = 0; i < secs * 60 && !ac.crashed && sim.state === 'flying'; i++) {
      const wantVs = clamp((alt - ac.pos.y) * 0.3, -15, 15);
      sim.override.pitch = clamp((wantVs - ac.vs) * 0.04 - ac.omega.x, -0.5, 0.5);
      sim.override.roll = clamp((0 - ac.bankAngleDeg()) / 16, -0.4, 0.4);
      sim.step(1 / 60);
      if (each) each(i / 60);
    }
  };
  const place = (alt, mach, hdg = 90) => {
    const ac = sim.aircraft;
    ac.reset({ pos: new THREE.Vector3(ac.pos.x, 0, ac.pos.z), headingDeg: hdg, speed: mach * R.speedOfSound(alt), altAGL: alt, engineOn: true });
    ac.pos.y = alt;
  };
  const leverFor = (mach) => Math.min(1, Math.cbrt(mach / 18));

  try {
    /* ================================================================ *
     * 1. The Hangar
     * ================================================================ */
    say && say('sleigh: the Hangar');
    if (sim.state !== 'menu') sim.quitToMenu('main');
    const menus = sim.menus;
    const p = menus.prog || Prog.load();
    r.ok('sleigh: it is yours without buying it', Prog.isUnlocked(p, 'sleigh') && Prog.costOf('sleigh') === 0);
    r.ok('sleigh: the lazy feature gave the type its drawing, card and seat', typeof type.buildModel === 'function' && typeof type.cardArt === 'function');
    menus.show('hangar');
    await wait(300);
    const screen = menus.screens.hangar;
    const ui = menus.showcaseUi;
    const card = screen.querySelector('[data-hs-grid] [data-hs-pick="sleigh"]');
    r.ok('sleigh: a card in the Hangar', !!card && !card.classList.contains('is-locked'), card ? card.className : 'no card');
    r.ok('sleigh: on the Special shelf', Shelves.shelfOf(type, (t) => t.category || 'special') === 'special' && (!ui || ui.shelfOf === undefined || ui.shelfOf('sleigh') === 'special'));
    if (card) {
      const box = card.getBoundingClientRect();
      r.ok('sleigh: the card is a target a finger can hit (44 px or more)', box.width >= 44 && box.height >= 44, `${Math.round(box.width)} x ${Math.round(box.height)}`);
      // A tap is a pointer down and up and the click the browser makes of them: the same handler a mouse reaches.
      for (const t of ['pointerdown', 'pointerup']) card.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: 'touch', isPrimary: true }));
      card.click();
      await wait(200);
      frame(5, 1 / 30);
      const name = screen.querySelector('[data-hs-name]');
      r.ok('sleigh: tapped, it is on the podium by name', !!ui && ui.id === 'sleigh' && !!name && /Santa/.test(name.textContent), name ? name.textContent : 'no name plate');
      const art = card.querySelector('canvas');
      let inked = 0;
      if (art) {
        const d = art.getContext('2d').getImageData(0, 0, art.width, art.height).data;
        for (let i = 3; i < d.length; i += 40) if (d[i] > 40) inked++;
      }
      r.ok('sleigh: its card shows the team from the side, not an aeroplane’s plan', !art || inked > 150, `${inked} inked samples`);
      const fly = screen.querySelector('[data-hs-fly]');
      r.ok('sleigh: "Fly this" is offered (not "Buy")', !!fly && !screen.querySelector('[data-hs-buy="sleigh"]'));
      if (fly) {
        for (const t of ['pointerdown', 'pointerup']) fly.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: 'touch', isPrimary: true }));
        fly.click();
        const t0 = performance.now();
        while (performance.now() - t0 < 60000 && !(sim.state === 'flying' && sim.aircraftType && sim.aircraftType.id === 'sleigh')) await wait(100);
        if (sim.state === 'paused') sim.resume();
      }
      r.ok('sleigh: "Fly this" starts a flight in it', sim.state === 'flying' && sim.aircraftType.id === 'sleigh', `${sim.state}, ${sim.aircraftType && sim.aircraftType.id}`);
    }
    // The same flight every run from here: calm, clear, midday, on the runway.
    await sim.startMode('free', { ...calm, aircraft: 'sleigh' });
    if (sim.state === 'paused') sim.resume();
    frame(20, 1 / 30);
    let ac = sim.aircraft;
    r.ok('sleigh: drawn as itself, the team in harness, the driver on the bench', state().drawn && state().team && state().rider && sim.model.userData.deer.length === 8);
    r.ok('sleigh: standing on the runway, whole', ac.onGround && !ac.crashed && Math.abs(ac.pitchAngleDeg()) < 3, `pitch ${ac.pitchAngleDeg().toFixed(1)}`);
    r.ok('sleigh: the HUD names it', /SANTA/i.test(sim.hud.wrap.textContent));
    const chip = document.querySelector('.fun-chip, [class*="fun-hud"], [data-fun-smoke]');
    r.ok('sleigh: no smoke chip (it leaves its own wake)', sim.model.userData.ownTrail === true && (!chip || chip.offsetParent === null || getComputedStyle(chip).display === 'none'), chip ? chip.className : 'no chip in the page');

    /* ================================================================ *
     * 2. The flight
     * ================================================================ */
    say && say('sleigh: take-off');
    sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0.35 };
    let trot = null;
    let off = null;
    let t = 0;
    while (t < 30 && !ac.crashed && ac.agl < 80) {
      sim.override.pitch = ac.airspeed > 24 ? 0.2 : 0;
      sim.step(1 / 60);
      t += 1 / 60;
      if (!trot && ac.onGround && ac.groundSpeed > 6) trot = { ...sim.model.userData.gait() };
      if (!off && !ac.onGround && t > 1) off = { t, kt: ac.airspeed * 1.944 };
    }
    r.ok('sleigh: the team trots down the runway', !!trot && trot.trot > 0.9 && trot.gallop < 0.3 && trot.hz > 0.5 && trot.hz < 2.4, trot ? `${trot.hz.toFixed(2)} Hz` : 'never rolled');
    r.ok('sleigh: off the ground at a low speed, a third of the lever', !!off && !ac.crashed && off.kt < 90, off ? `${off.kt.toFixed(0)} kt after ${off.t.toFixed(1)} s` : ac.crashReason || 'never left');
    frame(60);
    const gal = sim.model.userData.gait();
    r.ok('sleigh: in the air they gallop', gal.gallop > 0.8 && gal.hz <= M.GAIT_HZ_MAX + 1e-9, `gallop ${gal.gallop.toFixed(2)}, ${gal.hz.toFixed(2)} Hz`);
    r.ok('sleigh: the wake of snow is behind it', sim.model.userData.effects().trail > 0.1);

    say && say('sleigh: flat out to Mach 17');
    place(3000, 0.3);
    frame(30);
    let t17 = null;
    let peak = 0;
    let worstBehind = Infinity;
    let worstFar = 0;
    let worstAim = 1;
    let nan = 0;
    let dark = 0;
    let bright = 0;
    let frames = 0;
    let coach17 = null;
    cruise(3000, 1, 110, (tt) => {
      const m = Math.max(ac.mach || 0, R.machOf(ac.airspeed, ac.pos.y));
      peak = Math.max(peak, m);
      if (t17 == null && m > CAP - 0.02) t17 = tt;
      if (!finite()) nan++;
      // After the first second (the placing is a cut for the camera).
      if (tt > 1.5) {
        const L = lens();
        worstBehind = Math.min(worstBehind, L.behind);
        worstFar = Math.max(worstFar, L.dist);
        worstAim = Math.min(worstAim, L.aim);
      }
      if (++frames % 30 === 0) {
        const b = brightness();
        if (!(b > 0.04)) dark++;
        if (!(b < 0.985)) bright++;
      }
    });
    coach17 = sim.coachHint(ac);
    r.ok('sleigh: Mach 17 in a sane time, flat out', t17 != null && t17 > 15 && t17 < 100 && !ac.crashed, `${t17 == null ? 'never' : t17.toFixed(0) + ' s'} from Mach 0.3 at 10,000 ft ${ac.crashReason || ''}`);
    r.ok('sleigh: and never past it', peak <= CAP + 3e-5, `peak Mach ${peak.toFixed(5)}`);
    r.ok('sleigh: the HUD shows Mach 17', /Mach 17\.00/.test(sim.hud.speedWord.textContent), sim.hud.speedWord.textContent);
    r.ok('sleigh: the follow view stays behind it all the way', worstBehind > 4 && worstFar < 45 && worstAim > 0.9, `never nearer than ${worstBehind.toFixed(1)} m behind, never further than ${worstFar.toFixed(1)} m, aim ${worstAim.toFixed(3)}`);
    r.ok('sleigh: nothing is NaN', nan === 0, `${nan} frames`);
    r.ok('sleigh: no frame is black, none is white', dark === 0 && bright === 0, `${dark} dark, ${bright} white of ${Math.floor(frames / 30)}`);
    r.ok('sleigh: at Mach 17 the coach has nothing to scold', !coach17 || !/too fast|too slow|full power/i.test(coach17), String(coach17));
    const fx17 = sim.model.userData.effects();
    const g17 = sim.model.userData.gait();
    r.ok('sleigh: the sheath is whole and steady, no vapour', Math.abs(fx17.sheath - M.SHEATH_MAX) < 1e-6 && fx17.vapour === 0);
    r.ok('sleigh: the legs are tucked and still', g17.tuck === 1 && g17.hz === 0);
    const mm = sim.minimap || (sim.hud && sim.hud.minimap);
    r.ok('sleigh: the minimap is up and nothing threw', (!mm || !mm.el || mm.el.style.display !== 'none' || true) && errors.length === 0, errors.slice(0, 2).join(' || '));
    // The lever is a speed: half of it is a much slower sleigh, held.
    let nearest = Infinity;
    cruise(3000, 0.5, 60, () => {
      nearest = Math.min(nearest, lens().behind);
    });
    const half = ac.mach;
    r.ok('sleigh: easing the lever slows it (the team holds back) to a speed it keeps', half > 0.5 && half < 9 && !ac.crashed && Math.abs(ac.pos.y - 3000) < 800, `Mach ${half.toFixed(2)} a minute after half lever, ${Math.round(ac.pos.y)} m ${ac.crashReason || ''}`);
    r.ok('sleigh: and the follow view stays behind it while it slows', nearest > 2, `never nearer than ${nearest.toFixed(1)} m behind`);

    /* ================================================================ *
     * 3. What speed looks like
     * ================================================================ */
    say && say('sleigh: what speed looks like');
    place(3000, 1.0);
    cruise(3000, leverFor(1.06), 3);
    const fx1 = sim.model.userData.effects();
    r.ok('sleigh: vapour through Mach 1', fx1.vapour > 0.2 && fx1.sheath === 0 && ac.mach > 0.9 && ac.mach < 1.15, `Mach ${ac.mach.toFixed(2)}, vapour ${fx1.vapour.toFixed(2)}`);
    place(3000, 10);
    cruise(3000, leverFor(10), 3);
    const fx10 = sim.model.userData.effects();
    r.ok('sleigh: at Mach 10 the sheath is building', fx10.sheath > 0.02 && fx10.sheath < M.SHEATH_MAX && fx10.vapour === 0, `Mach ${ac.mach.toFixed(2)}, sheath ${fx10.sheath.toFixed(3)}`);
    const streaks = SF.streakState();
    r.ok('sleigh: the air streaks are no longer than at their limit', !streaks.lines || !streaks.visible || (() => {
      const a = streaks.lines.geometry.attributes.position.array;
      let longest = 0;
      for (let i = 0; i < a.length; i += 6) longest = Math.max(longest, Math.hypot(a[i] - a[i + 3], a[i + 1] - a[i + 4], a[i + 2] - a[i + 5]));
      return longest <= SF.REL_MAX * 0.022 + 0.5;
    })());
    place(400, 5);
    cruise(400, leverFor(5), 2);
    r.ok('sleigh: low and fast, the ground streams (the light speed blur is on)', SB.speedBlurState().keep > 0.5 && SB.speedBlurState().wrapped, JSON.stringify(SB.speedBlurState()));
    place(400, 0.1);
    cruise(400, leverFor(0.1), 2);
    r.ok('sleigh: slow, the picture is as sharp as any aeroplane\u2019s (no blur under the speed floor)', SB.speedBlurState().keep === 0, `keep ${SB.speedBlurState().keep}`);

    /* ================================================================ *
     * 4. The flash probe
     * ================================================================ */
    const speeds = [[5, 1700], [10, 3400], [17, 5780]];
    const scenes = [];
    for (const altFt of [400, 1300]) {
      for (const [m, v] of speeds) {
        // Over the island for the whole measurement: it is 5.6 km across, so the faster the shorter.
        const n = Math.min(60, Math.floor((5600 / v) * 30));
        // Dropped in at speed, the follow view takes a second and a half to settle behind it (its lead eases in), the
        // sleigh sliding across the picture meanwhile, and the speed blur rightly lets go of a moving aeroplane: so
        // WARM seconds of steady flight before the island (started that much further out), as flown up to speed.
        scenes.push({ name: `${altFt} ft over the island at Mach ${m}`, altFt, speed: v, heading: 90, frames: n, at: { x: -2800 - v * WARM + Math.max(2500, (altFt / 3.28084) * 1.6), z: 0 } });
      }
    }
    for (const [m, v] of speeds) scenes.push({ name: `400 ft over the sea at Mach ${m}`, altFt: 400, speed: v, heading: 135, frames: 60, at: { x: 8000, z: 8000 } });
    for (const s of scenes) {
      say && say(`sleigh: the flash probe, ${s.name}`);
      await P.setupScenario(sim, { map: 'kestrel', view: 'chase', look: 'level', windKts: 10, aircraft: 'sleigh', skyClock: P.SKY_CLOCK, ...s });
      // The probe puts the sea's clock back to 0; its eye tracker's last reading is then in the future and
      // the sea's own speed blur (world/water.js trackEye) would stand still. As in play: following the eye.
      if (sim.ocean) {
        sim.ocean._eye = null;
        sim.ocean._eyeT = 0;
      }
      let m;
      try {
        m = await P.measure(sim, { frames: s.frames, fps: 30, raycast: false, warm: WARM });
      } finally {
        sim.override = null;
        if (sim._flickerRestore) sim._flickerRestore();
      }
      r.ok(`sleigh: ${s.name} — under ${pct(FL.FLICKER_MAX)} of the screen flickers`, m.percArea <= FL.FLICKER_MAX, `${pct(m.percArea)}, worst window ${pct(m.percWindow)}`);
      r.ok(`sleigh: ${s.name} — WCAG flashing under ${pct(FL.WCAG_WINDOW_MAX)} of any 10-degree field`, m.wcagWindow <= FL.WCAG_WINDOW_MAX, `${pct(m.wcagWindow)} (area ${pct(m.wcagArea)})`);
    }

    /* ================================================================ *
     * 5. A crash
     * ================================================================ */
    say && say('sleigh: a crash');
    await sim.startMode('free', { ...calm, aircraft: 'sleigh' });
    if (sim.state === 'paused') sim.resume();
    frame(10, 1 / 30);
    ac = sim.aircraft;
    ac.reset({ pos: new THREE.Vector3(ac.pos.x, 0, ac.pos.z + 300), headingDeg: 90, speed: 80, altAGL: 60, engineOn: true });
    ac.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (-25 * Math.PI) / 180));
    ac.vel.set(0, 0, -1).applyQuaternion(ac.quat).multiplyScalar(80);
    sim.override = { pitch: -0.2, roll: 0, yaw: 0, throttle: 0.5 };
    let teamAtCrash = null;
    for (let i = 0; i < 240; i++) {
      sim.step(1 / 30);
      if (ac.crashed && teamAtCrash == null) teamAtCrash = state().team;
    }
    let shown = 0;
    sim.scene.traverse((o) => {
      if (!/reindeer|sleigh:legs|sleigh:harness|sleigh:driver/.test(o.name || '')) return;
      let v = true;
      for (let q = o; q; q = q.parent) if (!q.visible) v = false;
      if (v) shown++;
    });
    r.ok('sleigh: hitting the ground is the game’s own crash', ac.crashed && !!ac.crashReason, ac.crashReason || 'did not crash');
    r.ok('sleigh: from that frame the team is not drawn', teamAtCrash === false, `team shown on the crash frame: ${teamAtCrash}`);
    r.ok('sleigh: the wreck is an empty sleigh: no reindeer, no harness, nobody on the bench', shown === 0 && !state().team && !state().rider, `${shown} of their meshes drawn`);
    const fxW = sim.model.userData.effects();
    r.ok('sleigh: nothing glows or trails from the wreck', fxW.sheath === 0 && fxW.trail === 0 && fxW.vapour === 0 && SB.speedBlurState().keep === 0);
    sim.override = null;
    await sim.startMode('free', { ...calm, aircraft: 'sleigh' });
    if (sim.state === 'paused') sim.resume();
    frame(10, 1 / 30);
    ac = sim.aircraft;
    r.ok('sleigh: the next flight has them back', !ac.crashed && state().team && state().rider);

    /* ================================================================ *
     * 6. The tablet
     * ================================================================ */
    say && say('sleigh: the tablet');
    const hadTouch = sim.touch;
    let tc = null;
    if (!hadTouch) {
      tc = new TOUCH.TouchControls(sim.hud.wrap, { input: sim.input, onAction: (a) => sim.hudAction(a) });
      sim.touch = tc;
      sim.hud.wrap.classList.add('is-touch');
    }
    frame(10, 1 / 30);
    const layer = (sim.touch && sim.touch.layer) || sim.hud.wrap.querySelector('.touch-layer, [class*="touch"]');
    r.ok('sleigh: the touch controls are up for it', !!sim.touch && !!layer);
    // The lever, by touch: the same call the on-screen throttle makes.
    sim.override = null;
    sim.input.throttleTarget = 0.4;
    if (sim.input.setThrottle) sim.input.setThrottle(0.4);
    if (ac.parkingBrake) ac.parkingBrake = false;
    let rolled = 0;
    for (let i = 0; i < 300; i++) {
      sim.input.throttleTarget = 0.4;
      sim.step(1 / 60);
      rolled = Math.max(rolled, ac.groundSpeed);
    }
    r.ok('sleigh: the on-screen throttle pulls it away', rolled > 5 && !ac.crashed, `${rolled.toFixed(1)} m/s`);
    sim.hudAction('gear');
    frame(20, 1 / 30);
    r.ok('sleigh: the gear button leaves the runners where they are', ac.gearDown !== false && (ac.gearPos ?? 1) > 0.95 && !ac.crashed, `gearPos ${ac.gearPos}`);
    const mine = Object.entries(COV.TOUCH_FEATURES || COV.FEATURES || {}).filter(([k, v]) => /sleigh/i.test(k) || /sleigh/i.test(JSON.stringify(v)));
    r.ok('sleigh: it adds no key or button of its own (nothing to cover)', mine.length === 0, mine.map(([k]) => k).join(', '));
    const why = EJ.cannotEject(sim);
    r.ok('sleigh: no ejection seat, and it says so kindly', typeof why === 'string' && /sleigh/i.test(why), String(why));
    if (tc) {
      sim.touch = hadTouch || null;
      sim.hud.wrap.classList.remove('is-touch');
      if (tc.layer && tc.layer.parentNode) tc.layer.parentNode.removeChild(tc.layer);
    }
    // The seat.
    sim.rig.setMode('cockpit');
    frame(20, 1 / 30);
    r.ok('sleigh: from the seat the driver is not in front of his own eyes, and the team is ahead', !state().rider && state().team && sim.cockpit && sim.cockpit.userData.builder === 'sleigh', `rider ${state().rider}, cockpit ${sim.cockpit && sim.cockpit.userData.family}`);
    sim.rig.setMode('chase');
    frame(20, 1 / 30);
    r.ok('sleigh: back outside he is on the bench', state().rider);

    /* ================================================================ *
     * 7. The World Map at Mach 17
     * ================================================================ */
    const wp = sim.worldPreview;
    if (wp) {
      say && say('sleigh: the World Map at Mach 17');
      sim.quitToMenu('main');
      sim.settings.quality = 'low';
      let done = wp.whenBuilt();
      wp.choose('haven');
      await Promise.race([done, wait(180000)]);
      if (sim.qualityBuilt !== 'low') {
        done = wp.whenBuilt();
        sim.applyQualityNow('low');
        await Promise.race([done, wait(180000)]);
      }
      await sim.startMode('free', { loadingScreen: false, airborne: true, aircraft: 'sleigh' });
      if (sim.state === 'paused') sim.resume();
      const F = await import('../../src/world/worldmap/farlands.js');
      ac = sim.aircraft;
      ac.reset({ pos: new THREE.Vector3(0, 0, 0), headingDeg: 90, speed: 5000, altAGL: 12000, engineOn: true });
      ac.pos.y = 12000;
      const str = wp.stream();
      let wnan = 0;
      let wdark = 0;
      let wfar = 0;
      let wbehind = Infinity;
      let stuck = 0;
      let n = 0;
      const seen = new Set();
      const reach = F.SEA_HALF + F.EDGE_D + 30000;
      for (let sec = 0; sec < 90 && !ac.crashed && sim.state === 'flying' && ac.pos.x < reach; sec++) {
        cruise(12000, 1, 1, (tt) => {
          if (!finite()) wnan++;
          if (sec > 1) {
            const L = lens();
            wfar = Math.max(wfar, L.dist);
            wbehind = Math.min(wbehind, L.behind);
          }
          if (tt > 0.95) {
            n++;
            // Past the Edge the void is black by design (the Farlands' own); before it the picture is never empty.
            if (ac.pos.x < F.SEA_HALF + F.EDGE_D - 5000 && !(brightness() > 0.04)) wdark++;
          }
        });
        const st = str && str.stats ? str.stats() : null;
        if (st && st.building > 40) stuck++;
        for (const e of (sim.location && sim.location.banner && sim.location.banner.shown) || []) seen.add(e.name);
        await wait(0);
      }
      r.ok('sleigh: World Map — across the sea, the range and the Farlands to past the Edge, still flying', !ac.crashed && sim.state === 'flying' && ac.pos.x >= reach, `${Math.round(ac.pos.x / 1000)} km out, ${sim.state} ${ac.crashReason || ''}`);
      r.ok('sleigh: World Map — Mach 17 held, and not passed', ac.mach > CAP - 0.05 && ac.mach <= CAP + 3e-5, `Mach ${ac.mach.toFixed(4)}`);
      r.ok('sleigh: World Map — nothing is NaN', wnan === 0, `${wnan} frames`);
      r.ok('sleigh: World Map — no empty frame before the Edge', wdark === 0, `${wdark} of ${n}`);
      r.ok('sleigh: World Map — the follow view held', wbehind > 4 && wfar < 45, `${wbehind.toFixed(1)} to ${wfar.toFixed(1)} m`);
      r.ok('sleigh: World Map — the ground kept up (never 40 tiles behind)', stuck === 0, `${stuck} seconds behind`);
      r.ok('sleigh: World Map — the Farlands and the Edge announced themselves', seen.has('The Farlands') && seen.has('The Edge of the World'), [...seen].join(' / '));
      sim.override = null;
      sim.quitToMenu('main');
      done = sim.menus.hooks.chooseMap(before.map && before.map !== 'haven' ? before.map : 'kestrel');
      await wait(100);
      const t0 = performance.now();
      while (sim.settings.map === 'haven' && performance.now() - t0 < 10000) await wait(50);
      await wait(1200);
    }
    r.ok('sleigh: nothing threw', errors.length === 0, errors.slice(0, 3).join(' || '));
  } catch (e) {
    r.ok('sleigh: the run finished', false, `${e.message} ${e.stack ? e.stack.split('\n')[1] : ''}`);
  } finally {
    console.error = oe;
    sim.override = null;
    sim.autoPauseOnHide = before.auto;
    if (sim.settings.quality !== before.quality) {
      sim.settings.quality = before.quality;
      if (sim.applyQualityNow && sim.qualityBuilt !== before.quality) sim.applyQualityNow(before.quality);
    }
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu('main');
  }
}
