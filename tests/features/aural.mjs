/**
 * The sound design team's cockpit warnings (v83.x), in node: the rules that
 * decide WHEN (warnings-rules.js) and the choices of WHAT each cockpit plays
 * (features/aural.js, aural/profiles.js). Nothing is played, nothing decoded:
 * the clips themselves are checked by aural.browser.js and by the file checks
 * at the bottom of this one.
 *
 *   - every aircraft gets a cockpit: airbus, boeing, light, fighter, heli
 *   - OVERSPEED past Vmo and past Mmo high up; clears when slowed; not on the
 *     ground; the clacker (boeing), the CRC (airbus), the tone (fighter); in
 *     an airliner the word every 3 s on the aural channel, never inside that
 *   - STALL: the shaker and "STALL" in an airliner, the reed horn in a
 *     trainer and no word
 *   - an airliner's callouts 2500 1000 500 MINIMUMS 100 50 40 30 20 10, once
 *     each; an Airbus says RETARD from twenty feet until the levers are idle
 *   - a fighter's ALTITUDE, a helicopter's ROTOR LOW (and its horn)
 *   - priority: PULL UP wins over ALTITUDE and SINK RATE; one sound at a time
 *   - inhibited: on the ground, crashed, in a replay or cutscene (r.inhibit),
 *     and the callouts off by the Settings switch
 *   - WINDSHEAR is said once per encounter, not every 4 s (the "fire alarm")
 *
 *   node tests/features/aural.mjs
 */
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';

let fails = 0;
let n = 0;
function ok(name, pass, detail = '') {
  n++;
  if (pass) console.log(`PASS  ${name}${detail ? `  — ${detail}` : ''}`);
  else {
    fails++;
    console.log(`FAIL  ${name}${detail ? `  — ${detail}` : ''}`);
  }
}
const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

const R = await import(new URL('src/features/warnings-rules.js', root).href);
const P = await import(new URL('src/features/aural/profiles.js', root).href);
const T = await import(new URL('src/aircraft/types.js', root).href);

/* ---------------- profiles ---------------- */
const prof = (id) => P.profileFor(T.getAircraft(id));
ok('A320, A321, A350, A380 are Airbus cockpits', ['a320', 'a321', 'a350', 'a380'].every((i) => prof(i) === 'airbus'));
ok('737, 747, 777, 787, Q400, C-17 are Boeing-style cockpits', ['b737', 'b747', 'b777', 'b787', 'q400', 'c17'].every((i) => prof(i) === 'boeing'));
ok('the trainer, the tourer, the floatplane are light aircraft (no voice)', ['skylark', 'courier', 'petrel', 'speedster'].every((i) => prof(i) === 'light'));
ok('F-22, F-35B, F/A-18, A-10, SR-71 are fighters', ['f22', 'f35b', 'fa18', 'a10', 'sr71'].every((i) => prof(i) === 'fighter'));
ok('every helicopter is a helicopter', ['harrier', 'bell407', 'h145', 'r44', 'uh60', 'ch47'].every((i) => prof(i) === 'heli'));
ok('every roster aircraft has a profile', T.AIRCRAFT.every((a) => ['airbus', 'boeing', 'light', 'fighter', 'heli'].includes(P.profileFor(a))));
ok('Mmo: the published ones (A320 0.82, 747 0.92, 787 0.90, Concorde 2.04)', P.mmoFor(T.getAircraft('a320')) === 0.82 && P.mmoFor(T.getAircraft('b747')) === 0.92 && P.mmoFor(T.getAircraft('b787')) === 0.9 && P.mmoFor(T.getAircraft('concorde')) === 2.04);

/* ---------------- the rules ---------------- */
function reading(o = {}) {
  return {
    kind: 'plane', category: 'airliner', profile: 'boeing', inhibit: false, airborne: true, crashed: false,
    aglFt: 5000, altFt: 5050, vsFpm: 0, iasKt: 250, bankDeg: 0, gearDown: false, flapStep: 0, throttle: 0.6,
    needsFlaps: true, stallLandingKt: 110, vneKt: 340, mmo: 0.82, mach: 0.5, stallWarn: false, fuelFrac: 0.8,
    engineOn: true, engineStarting: false, engineFailed: false, engineStopReason: null, engineRough: false,
    fuelLeak: false, fire: false, fireOut: false, apOffEvent: false, terrainS: Infinity, windshearF: 0,
    tcasLevel: 0, tcasSense: null, speedKt: 0, shoalS: Infinity, aground: false, rotorNr: 1, callouts: true,
    ...o,
  };
}
const DT = 1 / 30;
function run(E, r, seconds) {
  const plays = [];
  for (let t = 0; t < seconds; t += DT) {
    R.evaluate(E, typeof r === 'function' ? r(t) : r, DT);
    if (E.play) plays.push({ t: +E.t.toFixed(2), ...E.play, say: E.say });
  }
  return plays;
}
const lit = (E, id) => !!E.alerts[id].on;

// Overspeed: Vmo
{
  const E = R.createEngine();
  const p = run(E, reading({ iasKt: 350 }), 0.5);
  ok('OVERSPEED: 350 kt in a 340-kt Vmo airliner comes on', lit(E, 'overspeed'));
  const words = p.concat(run(E, reading({ iasKt: 350 }), 10)).filter((x) => x.id === 'overspeed');
  const gaps = words.slice(1).map((w, i) => +(w.t - words[i].t).toFixed(2));
  ok('OVERSPEED: in an airliner the word repeats every 3 s, never inside it', words.length >= 3 && gaps.every((g) => g >= 2.95), `at ${words.map((w) => w.t).join(', ')}`);
  ok('OVERSPEED: the aural channel plays "overspeed" (the clacker is aural.js\'s loop)', words.every((w) => w.sound === 'overspeed'));
  run(E, reading({ iasKt: 335 }), 0.6);
  ok('OVERSPEED: still lit at 335 kt (it clears below 97 %, not at the line)', lit(E, 'overspeed'));
  run(E, reading({ iasKt: 300 }), 1.5);
  ok('OVERSPEED: clears once slowed to 300 kt', !lit(E, 'overspeed'));
}
// Overspeed: Mmo
{
  const E = R.createEngine();
  run(E, reading({ altFt: 37000, aglFt: 37000, iasKt: 280, mach: 0.84 }), 1);
  ok('OVERSPEED: Mach 0.84 at FL370 in a Mmo-0.82 airliner (indicated only 280 kt)', lit(E, 'overspeed'));
  run(E, reading({ altFt: 37000, aglFt: 37000, iasKt: 270, mach: 0.8 }), 1.5);
  ok('OVERSPEED: clears at Mach 0.80', !lit(E, 'overspeed'));
}
{
  const E = R.createEngine();
  run(E, reading({ airborne: false, aglFt: 0, iasKt: 360 }), 2);
  ok('OVERSPEED: not on the ground (inhibited with the wheels on the runway)', !lit(E, 'overspeed'));
}
{
  const E = R.createEngine();
  const p = run(E, reading({ profile: 'light', category: 'light', vneKt: 159, mmo: 0, iasKt: 170 }), 6);
  ok('OVERSPEED in a trainer: lit, but no word on the channel (its device is the clacker loop)', lit(E, 'overspeed') && !p.some((x) => x.id === 'overspeed'));
}
// Stall
{
  const E = R.createEngine();
  const p = run(E, reading({ stallWarn: true, iasKt: 120 }), 4);
  const st = p.filter((x) => x.id === 'stall');
  ok('STALL in an airliner: lit and "STALL" on the channel, every 1.6 s', lit(E, 'stall') && st.length >= 2 && st.slice(1).every((w, i) => w.t - st[i].t >= 1.55), st.map((w) => w.t).join(', '));
  const E2 = R.createEngine();
  const p2 = run(E2, reading({ profile: 'light', category: 'light', stallWarn: true, iasKt: 45 }), 4);
  ok('STALL in a trainer: lit, no word (the reed horn is the warning)', lit(E2, 'stall') && !p2.some((x) => x.id === 'stall'));
}
// The airliner's approach: callouts in order, MINIMUMS, RETARD
function approach(profile, { flareThrottle = 0.3, idleAt = 8 } = {}) {
  const E = R.createEngine();
  const plays = [];
  let agl = 3200;
  const step = (r) => {
    R.evaluate(E, r, DT);
    if (E.play) plays.push({ t: +E.t.toFixed(2), ...E.play, say: E.say, shown: E.callout.shown });
  };
  while (agl > 0) {
    let vs = -750;
    if (agl < 50) vs = -300;
    if (agl < 15) vs = -120;
    agl = Math.max(0, agl + (vs / 60) * DT);
    step(reading({ profile, aglFt: agl, altFt: agl + 20, vsFpm: vs, iasKt: 140, gearDown: agl < 2000, flapStep: 3, throttle: agl > idleAt ? flareThrottle : 0, airborne: agl > 0 }));
  }
  for (let t = 0; t < 4; t += DT) step(reading({ profile, airborne: false, aglFt: 0, altFt: 20, iasKt: 120, gearDown: true, flapStep: 3, throttle: 0 }));
  return { E, plays };
}
{
  const { plays } = approach('boeing');
  const co = plays.filter((p) => p.sound === 'radioAltitude').map((p) => p.arg);
  ok('Boeing approach: 2500 1000 500 MINIMUMS 100 50 40 30 20 10, once each, in order', co.join(' ') === '2500 1000 500 minimums 100 50 40 30 20 10', co.join(' '));
  ok('Boeing: no RETARD (that is an Airbus\'s)', !co.includes('retard'));
  const m = plays.find((p) => p.arg === 'minimums');
  ok('MINIMUMS is said "Minimums" in a Boeing and shown big', m && m.say === 'Minimums' && m.shown === 'MINIMUMS');
}
{
  const { plays } = approach('airbus');
  const co = plays.filter((p) => p.sound === 'radioAltitude').map((p) => p.arg);
  const rt = plays.filter((p) => p.arg === 'retard');
  ok('Airbus approach: the same marks, then RETARD from twenty feet', co.slice(0, 9).join(' ') === '2500 1000 500 minimum 100 50 40 30 20'.replace('minimum ', 'minimums ') && rt.length >= 1, co.join(' '));
  ok('Airbus: RETARD repeats about once a second until the levers come back, then stops', rt.length >= 1 && rt.length <= 4 && rt.slice(1).every((w, i) => w.t - rt[i].t >= 0.95), `${rt.length}: ${rt.map((w) => w.t).join(', ')}`);
  ok('Airbus: "Minimum", not "Minimums"', (plays.find((p) => p.arg === 'minimums') || {}).say === 'Minimum');
  ok('Airbus: RETARD in place of TEN while it is calling', !co.includes(10) || co.indexOf(10) < co.indexOf('retard'));
}
{
  // Levers held up to the ground: RETARD keeps on for a few seconds on the runway, not for ever.
  const { plays } = approach('airbus', { flareThrottle: 0.3, idleAt: -1 });
  const rt = plays.filter((p) => p.arg === 'retard');
  ok('Airbus: levers left up — RETARD keeps calling, then gives up on the ground', rt.length >= 4 && rt.length <= 12, `${rt.length} times`);
}
{
  const { plays } = approach('light');
  const co = plays.filter((p) => p.sound === 'radioAltitude').map((p) => p.arg);
  ok('trainer: only the six flare marks (no 2500, no MINIMUMS) — unchanged', co.join(' ') === '100 50 40 30 20 10', co.join(' '));
}
{
  // Settings → Sound → Cockpit callouts off.
  const E = R.createEngine();
  let agl = 3000;
  const plays = [];
  while (agl > 5) {
    agl -= (750 / 60) * DT;
    R.evaluate(E, reading({ aglFt: agl, altFt: agl, vsFpm: -750, iasKt: 140, gearDown: true, flapStep: 3, callouts: false }), DT);
    if (E.play) plays.push(E.play);
  }
  ok('callouts switched off: no height callouts at all', !plays.some((p) => p.sound === 'radioAltitude'), plays.map((p) => p.sound).join(' ') || 'none');
}
{
  // Level over a hill: the approach marks want a descent.
  const E = R.createEngine();
  const plays = run(E, (t) => reading({ aglFt: 2700 - t * 300, altFt: 3000, vsFpm: 0, gearDown: true }), 6).filter((p) => p.sound === 'radioAltitude');
  ok('an airliner in level flight over rising ground: no "two thousand five hundred"', plays.length === 0, plays.map((p) => p.arg).join(' ') || 'none');
}
// Fighter ALTITUDE, priority under PULL UP
{
  const E = R.createEngine();
  const p = run(E, reading({ profile: 'fighter', category: 'military', aglFt: 250, vsFpm: -800, iasKt: 400, gearDown: false }), 4);
  ok('fighter: ALTITUDE at 250 ft coming down with the wheels up', lit(E, 'altitude') && p.some((x) => x.id === 'altitude'));
  const E2 = R.createEngine();
  run(E2, reading({ profile: 'fighter', category: 'military', aglFt: 250, vsFpm: -800, gearDown: true, iasKt: 160 }), 4);
  ok('fighter: no ALTITUDE with the gear down (an approach)', !lit(E2, 'altitude'));
  const E3 = R.createEngine();
  const p3 = run(E3, reading({ profile: 'fighter', category: 'military', aglFt: 600, vsFpm: -6000, iasKt: 450, gearDown: false }), 4);
  ok('priority: diving at 6,000 ft/min at 600 ft, PULL UP has the channel, not ALTITUDE or SINK RATE', lit(E3, 'pullup') && !lit(E3, 'altitude') && !lit(E3, 'sinkrate') && p3.filter((x) => x.t > 1).every((x) => x.id === 'pullup'), p3.map((x) => x.id).join(' '));
  const E4 = R.createEngine();
  run(E4, reading({ profile: 'boeing', aglFt: 250, vsFpm: -800, iasKt: 200, gearDown: false }), 3);
  ok('an airliner gets no ALTITUDE (that is a fighter\'s)', !lit(E4, 'altitude'));
}
// ROTOR LOW
{
  const E = R.createEngine();
  const p = run(E, reading({ kind: 'heli', category: 'helicopter', profile: 'heli', aglFt: 400, iasKt: 60, rotorNr: 0.9, gearDown: true }), 7);
  const w = p.filter((x) => x.id === 'rotorLow');
  ok('helicopter: ROTOR LOW at 90 % NR, the words every 3 s', lit(E, 'rotorLow') && w.length >= 2 && w.slice(1).every((x, i) => x.t - w[i].t >= 2.95), w.map((x) => x.t).join(', '));
  run(E, reading({ kind: 'heli', category: 'helicopter', profile: 'heli', aglFt: 400, iasKt: 60, rotorNr: 0.96, gearDown: true }), 1.5);
  ok('helicopter: still lit at 96 % (clears above 97 %)', lit(E, 'rotorLow'));
  run(E, reading({ kind: 'heli', category: 'helicopter', profile: 'heli', aglFt: 400, iasKt: 60, rotorNr: 1.0, gearDown: true }), 1.5);
  ok('helicopter: clears with the rotor back at 100 %', !lit(E, 'rotorLow'));
  const E2 = R.createEngine();
  run(E2, reading({ kind: 'heli', category: 'helicopter', profile: 'heli', airborne: false, aglFt: 0, iasKt: 0, rotorNr: 0.4, gearDown: true }), 3);
  ok('helicopter on the ground, rotor winding down: no ROTOR LOW', !lit(E2, 'rotorLow'));
}
// Inhibits
{
  const E = R.createEngine();
  const p = run(E, reading({ aglFt: 500, vsFpm: -4000, inhibit: true }), 3);
  ok('inhibited (a replay, a cutscene, a brace): PULL UP is lit but says nothing', lit(E, 'pullup') && p.length === 0);
  const E2 = R.createEngine();
  const p2 = run(E2, reading({ aglFt: 500, vsFpm: -4000, crashed: true }), 3);
  ok('crashed: nothing at all', p2.length === 0 && !lit(E2, 'pullup'));
}
// Acknowledge stops the repeats
{
  const E = R.createEngine();
  run(E, reading({ aglFt: 500, vsFpm: -4000 }), 2);
  R.acknowledge(E);
  const p = run(E, reading({ aglFt: 500, vsFpm: -4000 }), 4);
  ok('PULL UP acknowledged (R): no more repeats while it lasts', p.filter((x) => x.id === 'pullup').length === 0);
}
// Windshear once
{
  const E = R.createEngine();
  const p = run(E, reading({ aglFt: 800, windshearF: 0.2 }), 40).filter((x) => x.id === 'windshear');
  ok('WINDSHEAR: said once through a 40-second shear, not every 4 s (the "fire alarm")', lit(E, 'windshear') && p.length === 1, `${p.length} times`);
}

/* ---------------- what each cockpit plays (aural.js) ---------------- */
// aural.js imports the game; only its pure exports are used here.
globalThis.window = globalThis.window || globalThis;
let A = null;
try {
  A = await import(new URL('src/features/aural.js', root).href);
} catch (e) {
  ok('aural.js loads in node', false, e.message);
}
if (A) {
  ok('Airbus: master warning is the CRC, caution the single chime, A/P off the cavalry charge', A.cueFor('masterWarning', 'airbus') === 'crc' && A.cueFor('masterCaution', 'airbus') === 'single-chime' && A.cueFor('autopilotOff', 'airbus') === 'cavalry');
  ok('Boeing: A/P off the wailer, fire the bell', A.cueFor('autopilotOff', 'boeing') === 'wailer' && A.cueFor('fireBell', 'boeing') === 'fire-bell');
  ok('a trainer\'s chimes stay the first-load synth', A.cueFor('masterCaution', 'light') === null && A.cueFor('autopilotOff', 'light') === null);
  const al = Object.fromEntries(['overspeed', 'stall', 'gear', 'rotorLow'].map((k) => [k, { on: false, acked: false }]));
  const loops = (p, set, quiet = false) => {
    for (const k in al) al[k].on = set.includes(k);
    return Object.entries(A.loopsFor(al, p, quiet, {})).filter(([, v]) => v > 0).map(([k]) => k).sort().join(' ');
  };
  ok('overspeed loop: clacker (Boeing, trainer), CRC (Airbus), tone (fighter)', loops('boeing', ['overspeed']) === 'clacker' && loops('light', ['overspeed']) === 'clacker' && loops('airbus', ['overspeed']) === 'crc' && loops('fighter', ['overspeed']) === 'fighter-tone');
  ok('stall loop: the shaker in an airliner, the reed horn in a trainer', loops('boeing', ['stall']) === 'shaker' && loops('airbus', ['stall']) === 'shaker' && loops('light', ['stall']) === 'stall-horn');
  ok('gear horn in a trainer; rotor horn in a helicopter', loops('light', ['gear']) === 'gear-horn' && loops('heli', ['rotorLow']) === 'rotor-horn');
  ok('quiet (a replay, a cutscene, the menu): no loop at all', loops('boeing', ['overspeed', 'stall'], true) === '');
  al.overspeed.on = true;
  al.overspeed.acked = true;
  ok('overspeed acknowledged (R): the clacker stops', !A.loopsFor(al, 'boeing', false, {}).clacker);
  al.stall.on = true;
  al.stall.acked = true;
  ok('stall acknowledged: the shaker does NOT stop (a real one cannot be silenced)', A.loopsFor(al, 'boeing', false, {}).shaker === 1);
  ok('voice keys: PULL UP, the heights, MINIMUM(S), RETARD, TCAS', A.voiceKey({ sound: 'gpwsWarning', id: 'pullup' }) === 'pullup' && A.voiceKey({ sound: 'radioAltitude', arg: 2500, id: 'callout' }) === 'ra2500' && A.voiceKey({ sound: 'radioAltitude', arg: 'minimums' }, 'airbus') === 'minimum' && A.voiceKey({ sound: 'radioAltitude', arg: 'minimums' }, 'boeing') === 'minimums' && A.voiceKey({ sound: 'radioAltitude', arg: 'retard' }) === 'retard' && A.voiceKey({ sound: 'tcasResolution', id: 'tcasRA', arg: 'descend' }) === 'tcasDescend');
  ok('every height the rules can call has a voice line', [...R.CALLOUTS_AIRLINER].every((h) => A.VOICE_LINES[`ra${h}`]));
  ok('every alert that plays on the channel has a voice line or is not a voice (tones, fire out, boat)', R.ORDER.filter((id) => R.DEFS[id].sound && !['engineFail', 'engineOff', 'engineRough', 'shoal', 'fuelLeak', 'apOff', 'tcasRA'].includes(id)).every((id) => A.VOICE_LINES[id]),
    R.ORDER.filter((id) => R.DEFS[id].sound && !A.VOICE_LINES[id]).join(', '));
  ok('crowd murmur scales with the crowd: regional 140 < hub 224 < international 336', A.crowdLevel(140) < A.crowdLevel(224) && A.crowdLevel(224) < A.crowdLevel(336) && A.crowdLevel(224) === 1 && A.crowdLevel(0) === 0);
}

/* ---------------- the cockpit's bed by class (soundscape/layers.js) ---------------- */
{
  let L = null;
  try {
    L = await import(new URL('src/features/soundscape/layers.js', root).href);
  } catch (e) {
    ok('soundscape/layers.js loads in node', false, e.message);
  }
  if (L) {
    const B = L.PIT_BED;
    ok('cockpit beds: airliner, fighter, helicopter and light aircraft each have one', ['airliner', 'fighter', 'heli', 'light'].every((k) => B[k]));
    ok('airliner: the 400 Hz avionics and the cooling fans; no gyro whine', B.airliner.hum > 0 && B.airliner.fan > 0 && B.airliner.gyro === 0);
    ok('fighter: the ECS air is brighter and louder than an airliner\'s fans', B.fighter.fanHz > B.airliner.fanHz * 1.5 && B.fighter.fan > B.airliner.fan);
    ok('light aircraft: the gyros, a small fan, no 400 Hz', B.light.gyro > 0 && B.light.hum === 0 && B.light.fan < B.airliner.fan);
    ok('helicopter: its own (fans, a little 400 Hz, the gyros)', B.heli.hum > 0 && B.heli.gyro > 0 && B.heli.fan > B.light.fan);
  }
}

/* ---------------- the files ---------------- */
const dir = new URL('assets/sounds/aural/', root);
const man = JSON.parse(read('assets/sounds/aural/manifest.json')).slots;
const files = Object.values(man).map((d) => d.file);
const sizes = files.map((f) => (existsSync(new URL(f, dir)) ? statSync(new URL(f, dir)).size : -1));
ok('every clip the manifest names is there', sizes.every((s) => s > 0), files.filter((f, i) => sizes[i] < 0).join(', '));
ok('no stray files in assets/sounds/aural', readdirSync(dir).filter((f) => /\.(m4a|mp3|ogg|wav)$/.test(f)).every((f) => files.includes(f)));
ok('AAC in .m4a only (what every iPad\'s Safari decodes)', files.every((f) => /\.m4a$/.test(f)));
const total = sizes.reduce((a, b) => a + b, 0);
ok('the new audio is small: under 300 KB in all (the budget was 2 MB)', total < 300 * 1024, `${total} B`);
ok('each clip under the 200 KB per-file limit', sizes.every((s) => s < 200 * 1024));
ok('loops say where they loop', Object.values(man).filter((d) => d.loop).every((d) => d.end > d.start && d.start > 0));
ok('every slot plays on the alerts bus (the warnings slider and switch apply)', Object.entries(man).every(([k, d]) => d.bus === 'alerts'));
ok('no voice slot yet: the approved callout voice clips do not exist', !Object.keys(man).some((k) => /^voice\./.test(k)));
// AAC-LC, mono, 44.1 kHz: what iOS Safari's decodeAudioData takes (checked with ffprobe where there is one).
{
  const { execFileSync } = await import('node:child_process');
  let probe = null;
  for (const bin of ['/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe', 'ffprobe']) {
    try {
      execFileSync(bin, ['-version'], { stdio: 'ignore' });
      probe = bin;
      break;
    } catch (e) {
      /* not here */
    }
  }
  if (probe) {
    const bad = files.filter((f) => {
      const o = execFileSync(probe, ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,profile,channels,sample_rate', '-of', 'csv=p=0', new URL(f, dir).pathname]).toString().trim();
      return o !== 'aac,LC,44100,1';
    });
    ok('every clip is AAC-LC, mono, 44.1 kHz (iOS Safari decodes it)', bad.length === 0, bad.join(', ') || 'ffprobe');
  } else console.log('note  ffprobe not found: codec check skipped');
}
const sw = read('sw.js');
ok('the clips are not precached (fetched only with sound on, cached on first fetch)', !/assets\/sounds\/aural\//.test(sw));
ok('LICENSES.md says where they came from', /aural\//.test(read('assets/sounds/LICENSES.md')));
ok('the Credits screen says so too', /build_aurals|cockpit (alert|warning) sounds/i.test(read('src/ui/credits.js')));

/* ---------------- the wiring ---------------- */
ok('aural.js is a lazy feature (src/features/index.js, after warnings)', /import '\.\/warnings\.js';\n[^\n]*\nimport '\.\/aural\.js';/.test(read('src/features/index.js')));
ok('main.js does not import it (the first load is unchanged)', !/aural/.test(read('src/main.js')));
ok('Settings has the Cockpit callouts switch, saved, on by default', /data-set="cockpitCallouts"/.test(read('src/ui/menus.js')) && /cockpitCallouts: true/.test(read('src/core/storage.js')));
ok('warnings.js inhibits the channel in a replay and a story cutscene', /is-replaying/.test(read('src/features/warnings.js')) && /cutscene/.test(read('src/features/warnings.js')));

console.log(`\n${n - fails} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
