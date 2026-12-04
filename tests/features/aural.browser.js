/**
 * The cockpit's aural alerts in the page (features/aural.js), as DATA.
 * NOTHING IS PLAYED: the clips are decoded and rendered into an
 * OfflineAudioContext (./sound-lab.js) and only numbers are read.
 *
 *   one-check.mjs "<url>/?mute=1&lazyfeatures=1" ./tests/features/aural.browser.js check "" 1
 *
 *   clips    every slot in assets/sounds/aural/manifest.json fetches and
 *            decodes; each one-shot is heard (RMS, a tablet speaker's band),
 *            never clips, and lasts what it should; each loop is steady,
 *            beats at its device's rate (clacker 8/s, CRC 2.5/s, gear horn
 *            2/s, fighter tone 5/s) or holds its tone (reed 1050 Hz, rotor
 *            horn 600 Hz), and is gone after it is let go
 *   wind     the slipstream is a broadband rush: no tone standing out of it
 *            at 60, 120 or 250 kt, calm or gusty, no warble in its loudness,
 *            louder as the speed goes up (the owner: "PLEASE FIX THE WIND
 *            NOISES IT SOUNDS LIKE A FIRE ALARM")
 *   in game  the A320 is an Airbus cockpit; past Vmo OVERSPEED lights and the
 *            word goes on the channel, and it clears when slowed; Mach past
 *            Mmo high up lights it at an indicated speed under Vmo; a
 *            replay on screen keeps the channel quiet; a helicopter whose
 *            rotor runs down gets ROTOR LOW; a fighter diving at the ground
 *            gets ALTITUDE or PULL UP; the Settings switch is there
 */
import { renderAudio, measure, beat, flight } from './sound-lab.js';

const KTS = 1.94384;

function allUp(sim) {
  for (const code of ['ShiftLeft', 'ControlLeft', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'Space']) sim.key(code, false);
}

async function freeFlight(sim, aircraft) {
  if (sim.mode === 'drive' && sim.stopDrive) sim.stopDrive();
  await sim.startMode('free', { aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true, taxi: false, traffic: false });
  if (sim.state === 'paused') sim.resume();
  allUp(sim);
  sim.override = null;
}

let TERRAIN = null;
function placeAirborne(sim, { x = -3400, z = 0, hdg = 90, speed = 120, agl = 1500, gear = false, flaps = 0, thr = 0.7 } = {}) {
  const ac = sim.aircraft;
  const V = ac.pos.constructor;
  const g = TERRAIN ? TERRAIN.heightAt(x, z) : 0;
  ac.reset({ pos: new V(x, 0, z), headingDeg: hdg, speed, altAGL: agl + Math.max(0, -g), engineOn: true, gearDown: gear });
  if (ac.setFlaps) ac.setFlaps(flaps);
  ac.controls.throttle = thr;
  sim.input.throttleTarget = thr;
  sim.input.out.throttle = thr;
  sim.warnings.reset();
}

function run(sim, seconds, each) {
  const seen = new Set();
  const dt = 1 / 30;
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    if (each) each(i * dt);
    sim.update(dt);
    for (const id of sim.warnings.active()) seen.add(id);
    if (sim.aircraft.crashed) break;
  }
  return seen;
}

/** Each clip rendered through the game's own mixer, on the alerts bus alone. */
async function renderSlot(slot, def, secs) {
  const { SoundSamples } = await import('../../src/features/sound-samples.js');
  const { BASE } = await import('../../src/features/aural.js');
  let S = null;
  let dur = 0;
  const r = await renderAudio({
    seconds: secs,
    setup: async (a) => {
      for (const b of ['engine', 'environment', 'atc', 'music']) a.mixer.buses[b].gain.value = 0;
      S = new SoundSamples(a.mixer, BASE);
      await S.load({ manifest: { slots: { [slot]: def } } });
      dur = S.slots.has(slot) ? S.slots.get(slot).buffers[0].duration : 0;
    },
    frame: (a, t) => {
      if (!S || !S.slots.has(slot)) return;
      if (def.loop) {
        if (t >= 0.1 && t < 3.6) S.follow(slot, 1, 1, 'alerts', { fade: 0.02 });
        else if (t >= 3.6) S.follow(slot, 0, 1, 'alerts', { release: 0.04 });
      } else if (Math.abs(t - 0.1) < 1 / 60) S.play(slot, { bus: 'alerts' });
    },
  });
  return { data: r.data, rate: r.rate, loaded: !!(S && S.slots.has(slot)), dur, skipped: S ? S.skipped : [] };
}

export async function check(sim, r, say = () => {}) {
  const ok = (name, pass, detail = '') => r.ok(`aural: ${name}`, !!pass, detail);
  const log = (...a) => say('[aural]', ...a);
  try {
    TERRAIN = await import('../../src/world/terrain.js');
  } catch (e) {
    TERRAIN = null;
  }

  /* ---------------- the clips ---------------- */
  const man = await fetch('assets/sounds/aural/manifest.json').then((x) => x.json());
  const slots = Object.entries(man.slots);
  ok('the manifest lists the twelve clips', slots.length === 12, slots.map(([k]) => k).join(' '));
  const BEATS = { clacker: 8, crc: 2.5, 'gear-horn': 2, 'fighter-tone': 5 };
  const TONES = { 'stall-horn': 1050, 'rotor-horn': 600 };
  for (const [slot, def] of slots) {
    log(slot);
    const secs = def.loop ? 5 : 3.5;
    const got = await renderSlot(slot, def, secs);
    ok(`${slot}: fetches and decodes`, got.loaded, got.skipped.join(', ') || `${got.dur.toFixed(2)} s`);
    if (!got.loaded) continue;
    if (def.loop) {
      const a = measure(got.data, got.rate, 1.0, 2.2);
      const b = measure(got.data, got.rate, 2.2, 3.4);
      const gone = measure(got.data, got.rate, 4.5, 4.95);
      ok(`${slot}: heard (RMS over -40 dBFS, on a tablet speaker over -42)`, a.rms > -40 && a.speaker > -42, `rms ${a.rms}, speaker ${a.speaker}`);
      ok(`${slot}: never clips`, Math.max(a.peak, b.peak) < -1, `peak ${Math.max(a.peak, b.peak)} dBFS`);
      ok(`${slot}: steady while it holds (two stretches within 2 dB)`, Math.abs(a.rms - b.rms) < 2, `${a.rms} / ${b.rms}`);
      ok(`${slot}: stops when let go (40 dB down within a second)`, gone.rms < a.rms - 40, `${gone.rms} dB`);
      if (BEATS[slot]) {
        const bt = beat(got.data, got.rate, 0.5, 3.6);
        ok(`${slot}: beats at ${BEATS[slot]} a second`, Math.abs(bt.hz - BEATS[slot]) < 0.6, `${bt.hz} Hz, depth ${bt.depth}`);
      }
      if (TONES[slot]) {
        const top = (a.tones || [])[0] || '';
        ok(`${slot}: holds its ${TONES[slot]} Hz tone`, Math.abs(parseInt(top, 10) - TONES[slot]) < 25, (a.tones || []).join(' '));
      }
    } else {
      const m = measure(got.data, got.rate, 0.1, 0.1 + got.dur);
      ok(`${slot}: heard (RMS over -40 dBFS, speaker over -42)`, m.rms > -40 && m.speaker > -42, `rms ${m.rms}, speaker ${m.speaker}`);
      ok(`${slot}: never clips`, m.peak < -1, `peak ${m.peak} dBFS`);
      ok(`${slot}: a sensible length (0.8 to 3 s)`, got.dur > 0.8 && got.dur < 3, `${got.dur.toFixed(2)} s`);
      const after = measure(got.data, got.rate, Math.min(secs - 0.3, 0.2 + got.dur), secs);
      ok(`${slot}: over when it is over`, after.rms < m.rms - 30, `${after.rms} dB`);
    }
  }

  /* ---------------- the wind ---------------- */
  const windAt = async (kts, turb) => {
    const ms = kts / KTS;
    const res = await renderAudio({
      seconds: 6,
      setup: (a) => {
        for (const b of ['engine', 'atc', 'alerts', 'music']) a.mixer.buses[b].gain.value = 0;
      },
      frame: (a, t, dt) => a.update(dt, flight({ airspeed: ms, ias: ms, alt: 600, agl: 600, rpm: 0.6, engineOn: false }), { cond: { turb, rain: 0 }, windSpeedKts: turb ? 25 : 0, lightningFlash: 0 }, 0, false),
    });
    return { m: measure(res.data, res.rate, 3, 6), b: beat(res.data, res.rate, 3, 6) };
  };
  const wind = {};
  for (const [k, turb] of [[60, 0], [120, 0], [250, 0], [120, 0.8]]) wind[`${k}${turb ? 'g' : ''}`] = await windAt(k, turb);
  for (const [k, w] of Object.entries(wind)) {
    const strongest = (w.m.tones || []).map((x) => Number(x.split('+')[1])).reduce((a, b) => Math.max(a, b), 0);
    ok(`wind at ${parseInt(k, 10)} kt${k.endsWith('g') ? ', gusty' : ''}: a broadband rush, no tone standing out (prominence under 15 dB)`, strongest < 15, (w.m.tones || []).join(' ') || 'no tones');
    ok(`wind at ${parseInt(k, 10)} kt${k.endsWith('g') ? ', gusty' : ''}: no siren-like warble in its loudness (beat depth under 0.25)`, w.b.depth < 0.25, `${w.b.hz} Hz, depth ${w.b.depth}`);
  }
  ok('wind: louder as the speed rises (60 < 120 < 250 kt)', wind['60'].m.rms < wind['120'].m.rms && wind['120'].m.rms < wind['250'].m.rms, `${wind['60'].m.rms} / ${wind['120'].m.rms} / ${wind['250'].m.rms} dB`);
  ok('wind: brighter as the speed rises (centroid 60 < 250 kt)', wind['60'].m.centroid < wind['250'].m.centroid, `${wind['60'].m.centroid} / ${wind['250'].m.centroid} Hz`);

  /* ---------------- in the game ---------------- */
  ok('the feature is loaded (sim.aural)', !!sim.aural && typeof sim.aural.play === 'function');
  if (!sim.warnings) return r;
  const W = sim.warnings;
  const physics = await import('../../src/aircraft/physics.js');

  log('a320 overspeed');
  await freeFlight(sim, 'a320');
  run(sim, 0.5);
  ok('the A320 is an Airbus cockpit', W.profile === 'airbus', W.profile);
  const vne = physics.SPEC.vne;
  placeAirborne(sim, { agl: 900, speed: vne * 1.22, thr: 1 });
  let n0 = W.logN;
  let seen = run(sim, 4, () => (sim.override = { pitch: -0.3, roll: 0, yaw: 0 }));
  sim.override = null;
  const words = W.log.filter((p) => p.n > n0 && p.id === 'overspeed');
  ok('A320 past Vmo: OVERSPEED lights', seen.has('overspeed'), `${(sim.aircraft.ias * KTS).toFixed(0)} kt; ${[...seen].join(', ')}`);
  ok('A320 past Vmo: the word goes on the aural channel, not twice inside 3 s', words.length >= 1 && words.slice(1).every((w, i) => w.t - words[i].t >= 2.9), words.map((w) => w.t).join(', ') || 'none');
  placeAirborne(sim, { agl: 1500, speed: vne * 0.7, thr: 0.4 });
  run(sim, 3);
  ok('A320 slowed to 70 % of Vmo: OVERSPEED clears', !W.isActive('overspeed'), W.active().join(', ') || 'clear');

  log('a320 mmo');
  placeAirborne(sim, { agl: 11300, speed: 258, thr: 0.9 });
  seen = run(sim, 2.5);
  const ac = sim.aircraft;
  ok('A320 at FL370, Mach over 0.82 but under Vmo indicated: OVERSPEED (Mmo)', seen.has('overspeed') && ac.ias < vne, `M${(ac.mach || 0).toFixed(3)}, ${(ac.ias * KTS).toFixed(0)} kt IAS, lit: ${[...seen].join(', ') || 'nothing'}`);

  log('replay quiet');
  placeAirborne(sim, { agl: 150, speed: 110, thr: 0.5 });
  document.documentElement.classList.add('is-replaying');
  n0 = W.logN;
  seen = run(sim, 3, () => (sim.override = { pitch: -0.7, roll: 0, yaw: 0 }));
  const quietPlays = W.log.filter((p) => p.n > n0).length;
  document.documentElement.classList.remove('is-replaying');
  sim.override = null;
  ok('a replay on screen: the lamps still light but the channel says nothing', quietPlays === 0, `lit ${[...seen].join(', ') || 'nothing'}, ${quietPlays} sounds`);
  run(sim, 0.4);

  log('fighter');
  await freeFlight(sim, 'f22');
  run(sim, 0.3);
  ok('the F-22 is a fighter cockpit', W.profile === 'fighter', W.profile);
  placeAirborne(sim, { agl: 130, speed: 160, thr: 0.6, gear: false });
  seen = run(sim, 2.5, () => (sim.override = { pitch: -0.5, roll: 0, yaw: 0 }));
  sim.override = null;
  ok('F-22 low and diving with the wheels up: ALTITUDE or PULL UP', seen.has('altitude') || seen.has('pullup'), [...seen].join(', ') || 'nothing');

  log('heli rotor low');
  await freeFlight(sim, 'h145');
  run(sim, 0.5);
  ok('the H145 is a helicopter cockpit', W.profile === 'heli', W.profile);
  placeAirborne(sim, { agl: 300, speed: 30, thr: 0.6, gear: true });
  run(sim, 1);
  const h = sim.aircraft;
  h.engineOn = false;
  n0 = W.logN;
  seen = run(sim, 6, () => {
    h.engineOn = false;
    sim.input.throttleTarget = 1;
    h.controls.throttle = 1;
  });
  const rl = W.log.filter((p) => p.n > n0 && p.id === 'rotorLow');
  ok('H145, engine out and the collective held up: ROTOR LOW', seen.has('rotorLow'), `NR ${(h.rotorNr || 0).toFixed(2)}; ${[...seen].join(', ') || 'nothing'}`);
  ok('ROTOR LOW is said on the channel, at most every 3 s', rl.length >= 1 && rl.slice(1).every((w, i) => w.t - rl[i].t >= 2.9), rl.map((w) => w.t).join(', ') || 'none');

  /* ---------------- Settings ---------------- */
  const box = document.querySelector('[data-set="cockpitCallouts"]');
  ok('Settings → Sound has the Cockpit callouts switch, on by default', !!box && sim.settings.cockpitCallouts !== false);
  const label = box && box.closest('label');
  ok('...a whole label row to tap (an iPad thumb), not just the box', !!label && /check/.test(label.className));
  if (sim.quitToMenu) sim.quitToMenu();
  return r;
}
