/**
 * The cockpit's own sounds: what each aircraft's warnings really sound like,
 * and the terminal's murmur.
 *
 * warnings.js (and its rules) decide WHEN — every threshold, the priority, the
 * cadence, what is inhibited. This decides what it SOUNDS like in the aircraft
 * being flown (aural/profiles.js):
 *
 *   airbus   red warning: the Continuous Repetitive Chime; amber: the single
 *            chime; autopilot off: the cavalry charge; overspeed: the CRC
 *   boeing   overspeed: the clacker; fire: the bell; autopilot off: the wailer
 *   both     STALL: the stick shaker, with the word on the aural channel
 *   light    stall: the reed horn; wheels up: the gear horn; no voice at all
 *   fighter  overspeed: a headset tone; ALTITUDE and PULL UP by voice
 *   heli     ROTOR LOW: the steady low-rotor horn, and the words
 *
 * The horns, the clacker and the shaker are LOOPS that run while their
 * condition holds and stop when it clears (or R is pressed, where a real one
 * can be). Everything else is one-shot, played when the rules say so.
 *
 * The clips are original synthesis (tools/sounds/build_aurals.py), 160 KB of
 * AAC, fetched only once somebody with sound ON is in an aircraft: sound
 * starts off, and the first load does not change by a byte. A slot that is
 * not loaded (still fetching, sound off, an iPad that refused one) answers
 * false and the first-load synth in audio/alerts.js plays as it always has.
 *
 * THE VOICE. The owner approved (2026-10-18) a calm AI female warning voice
 * for SYSTEM CALLOUTS ONLY, pre-rendered once to static clips. Those clips do
 * not exist yet: VOICE_LINES below is the full list, and assets/sounds/aural/
 * manifest.json takes a `voice.<id>` slot for each the moment they do. Until
 * then nothing here speaks (the player's own speech voice, if they chose it in
 * Settings, still says the words through sim.speak, as before).
 *
 * THE TERMINAL. Walked into (walk-in.js): a crowd's murmur, wordless (filtered
 * noise in syllable-length bursts: no recording of real people, so nothing can
 * be made out), louder the bigger the crowd; and every minute or two the PA's
 * three-note chime, with no announcement after it.
 */
import { registerExtension } from '../game/extensions.js';
import { TYPE } from '../aircraft/physics.js';
import { SoundSamples } from './sound-samples.js';
import { profileFor } from './aural/profiles.js';

export const BASE = 'assets/sounds/aural/';

/**
 * Every line the callout voice will need, keyed by its manifest slot
 * (`voice.<key>`). The GM's script for the clip session: calm, clear,
 * slightly synthetic female, each line its own file, cockpit-speaker EQ.
 */
export const VOICE_LINES = {
  pullup: 'Pull up',
  terrain: 'Terrain, terrain',
  terrainAhead: 'Caution, terrain',
  sinkrate: 'Sink rate',
  dontsink: "Don't sink",
  gear: 'Too low, gear',
  flaps: 'Too low, flaps',
  bankangle: 'Bank angle, bank angle',
  windshear: 'Windshear, windshear, windshear',
  stall: 'Stall, stall',
  overspeed: 'Overspeed',
  altitude: 'Altitude, altitude',
  rotorLow: 'Rotor low',
  tcasTA: 'Traffic, traffic',
  tcasClimb: 'Climb, climb',
  tcasDescend: 'Descend, descend',
  tcasClear: 'Clear of conflict',
  engineFire: 'Engine fire',
  ra2500: 'Two thousand five hundred',
  ra1000: 'One thousand',
  ra500: 'Five hundred',
  ra100: 'One hundred',
  ra50: 'Fifty',
  ra40: 'Forty',
  ra30: 'Thirty',
  ra20: 'Twenty',
  ra10: 'Ten',
  minimums: 'Minimums',
  minimum: 'Minimum',
  retard: 'Retard',
  // The take-off (Realistic mode: features/realism/rules.js takeoffCalls). "One hundred knots" and "Positive climb" are the Airbus wordings.
  v80kt: 'Eighty knots',
  v100kt: 'One hundred knots',
  v1: 'V one',
  rotate: 'Rotate',
  v2: 'V two',
  positiveRate: 'Positive rate',
  positiveClimb: 'Positive climb',
};

/** The voice slot for what the rules decided, or null. */
export function voiceKey(play, profile) {
  if (!play) return null;
  const { sound, id, arg } = play;
  if (sound === 'radioAltitude') {
    if (arg === 'minimums') return profile === 'airbus' ? 'minimum' : 'minimums';
    if (arg === 'retard') return 'retard';
    return Number.isFinite(arg) ? `ra${arg}` : null;
  }
  if (id === 'tcasRA') return arg === 'descend' ? 'tcasDescend' : 'tcasClimb';
  if (id === 'tcasClear') return 'tcasClear';
  return VOICE_LINES[id] ? id : null;
}

/**
 * The device sound for a one-shot in this cockpit: a slot name, or null to
 * leave it to the first-load synth. Pure, for the node test.
 */
export function cueFor(sound, profile) {
  if (sound === 'masterWarning') return profile === 'airbus' ? 'crc' : null;
  if (sound === 'masterCaution' || sound === 'caution') return profile === 'airbus' ? 'single-chime' : null;
  if (sound === 'fireBell') return profile === 'airbus' ? 'crc' : 'fire-bell';
  if (sound === 'autopilotOff') return profile === 'airbus' ? 'cavalry' : profile === 'boeing' ? 'wailer' : null;
  return null;
}

/**
 * The loops that should be sounding now, as { slot: level }. `al` is the
 * rules' alert table (warnings-rules.js), `quiet` the aural channel's
 * inhibit. Pure, for the node test.
 */
export function loopsFor(al, profile, quiet, out = {}) {
  for (const k in out) out[k] = 0;
  if (quiet || !al) return out;
  const os = al.overspeed;
  if (os && os.on && !os.acked) {
    const slot = profile === 'airbus' ? 'crc' : profile === 'fighter' ? 'fighter-tone' : profile === 'heli' ? null : 'clacker';
    if (slot) out[slot] = 1;
  }
  // The stall warner is a vane on the wing (or the shaker's motor): R does not silence it.
  const st = al.stall;
  if (st && st.on) {
    const slot = profile === 'airbus' || profile === 'boeing' ? 'shaker' : profile === 'light' ? 'stall-horn' : null;
    if (slot) out[slot] = 1;
  }
  const g = al.gear;
  if (g && g.on && !g.acked && profile === 'light') out['gear-horn'] = 1;
  const rl = al.rotorLow;
  if (rl && rl.on && !rl.acked && profile === 'heli') out['rotor-horn'] = 1;
  return out;
}

const LOOP_SLOTS = ['clacker', 'shaker', 'stall-horn', 'gear-horn', 'crc', 'fighter-tone', 'rotor-horn'];

const S = {
  sim: null,
  samples: null,
  asked: false,
  profile: null,
  want: {},
  /** What was played, for the tests and the console: the last forty. */
  log: [],
  logN: 0,
  crowd: null,
  pa: { t: 0, next: 12, n: 0 },
  inT: 0,
  indoors: false,
  people: 0,
};

function logIt(e) {
  e.n = ++S.logN;
  S.log.push(e);
  if (S.log.length > 40) S.log.shift();
}

function ready(sim) {
  const a = sim.audio;
  return !!(a && a.available && a.mixer && a.mixer.ctx && S.samples);
}

function profileNow(sim) {
  const w = sim.warnings;
  return (w && w.profile) || (sim.aircraft && TYPE ? profileFor(TYPE) : null);
}

/** One-shot from the aural channel; true when this cockpit handled it. */
function play(p, r) {
  const sim = S.sim;
  if (!p || !sim || !ready(sim)) return false;
  const prof = (r && r.profile) || profileNow(sim);
  const s = S.samples;
  const m = sim.audio.mixer;
  if (m.frozen) return false;
  let handled = false;
  const cue = cueFor(p.sound, prof);
  if (cue && s.has(cue)) {
    handled = s.play(cue, { bus: 'alerts' });
  }
  // The voice: never in a light aircraft, and only once its clip exists.
  const vk = prof === 'light' ? null : voiceKey(p, prof);
  if (vk && s.has(`voice.${vk}`)) handled = s.play(`voice.${vk}`, { bus: 'alerts', when: m.time + (handled ? 0.6 : 0) }) || handled;
  /*
   * A word whose device is already sounding (the shaker, the clacker, the
   * rotor horn): with no voice clip there is nothing more to add, and the
   * first-load stand-in (a master-warning chime for ROTOR LOW) would only
   * double it.
   */
  if (!handled && (p.sound === 'rotorLow' || p.sound === 'stall' || p.sound === 'overspeed')) {
    const dev = p.sound === 'rotorLow' ? 'rotor-horn' : p.sound === 'stall' ? 'shaker' : prof === 'airbus' ? 'crc' : 'clacker';
    handled = s.has(dev);
  }
  if (handled) logIt({ t: +m.time.toFixed(2), sound: p.sound, id: p.id, arg: p.arg ?? null, cue: cue && s.has(cue) ? cue : null, voice: vk && s.has(`voice.${vk}`) ? vk : null });
  return handled;
}

function loops(sim, dt) {
  const s = S.samples;
  const w = sim.warnings;
  const al = w && w.engine && w.engine.alerts;
  const prof = profileNow(sim);
  if (prof !== S.profile) {
    S.profile = prof;
    for (const slot of LOOP_SLOTS) s.follow(slot, 0, 1, 'alerts');
  }
  const flying = sim.state === 'flying' && sim.aircraft && !sim.aircraft.crashed && !(sim.walking && sim.walking.ejected) && sim.mode !== 'drive';
  const want = loopsFor(al, prof, !flying || !!(w && w.quiet), S.want);
  const alerts = sim.audio.alerts;
  let stallVoiced = false;
  let gearVoiced = false;
  let overVoiced = false;
  for (const slot of LOOP_SLOTS) {
    const lv = want[slot] || 0;
    if (lv > 0) s.want(slot);
    if (!s.has(slot)) continue;
    // On at once and off at once, as a horn or a clacker is: no swell, no tail.
    s.follow(slot, lv, 1, 'alerts', { fade: 0.02, release: 0.04 });
  }
  // While a loop of ours carries it, the first-load synth stands aside (and comes back if ours is not loaded).
  if (prof === 'light') {
    stallVoiced = s.has('stall-horn');
    gearVoiced = s.has('gear-horn');
  } else if (prof === 'airbus' || prof === 'boeing') {
    stallVoiced = s.has('shaker');
  }
  overVoiced = prof === 'airbus' ? s.has('crc') : prof === 'fighter' ? s.has('fighter-tone') : prof === 'heli' ? false : s.has('clacker');
  if (alerts) {
    alerts.stallVoiced = stallVoiced;
    alerts.gearVoiced = gearVoiced;
    alerts.overspeedVoiced = overVoiced;
  }
}

/* ------------------------------------------------------------------ */
/* The terminal                                                         */
/* ------------------------------------------------------------------ */

/** The murmur's level for a crowd of `people`: a hub's 224 is 1, never above 1.5. Pure. */
export function crowdLevel(people) {
  if (!(people > 0)) return 0;
  return Math.min(1.5, Math.max(0.2, Math.sqrt(people / 224)));
}

const VOICES = 6;

function buildCrowd(m) {
  const ctx = m.ctx;
  const out = ctx.createGain();
  out.gain.value = 0;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3000;
  lp.Q.value = 0.5;
  out.connect(lp);
  lp.connect(m.bus('environment'));
  const voices = [];
  for (let i = 0; i < VOICES; i++) {
    const src = m.noiseSource(i % 2 === 0);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 600 + i * 220;
    bp.Q.value = 1.4;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    voices.push({ src, bp, g, ph: Math.random(), rate: 3.5 + Math.random() * 2.5 });
  }
  // The room under the voices: a low, steady wash of a big hall (feet, air handling).
  const room = m.noiseSource(true);
  const rlp = ctx.createBiquadFilter();
  rlp.type = 'lowpass';
  rlp.frequency.value = 420;
  const rg = ctx.createGain();
  rg.gain.value = 0.35;
  room.connect(rlp);
  rlp.connect(rg);
  rg.connect(out);
  return { out, voices, room };
}

/**
 * A wordless crowd: each voice is filtered noise switched on and off in
 * syllable-length bursts (3.5-6 a second), with pauses, its formant moving
 * from one burst to the next. Driven from here at frame rate, nothing scheduled.
 */
function stepCrowd(m, C, level, dt) {
  const t = m.time;
  C.out.gain.setTargetAtTime(0.11 * level, t, level > 0 ? 0.6 : 0.3);
  if (level <= 0) return;
  for (const v of C.voices) {
    v.ph += dt * v.rate;
    if (v.ph < 1) continue;
    v.ph -= 1;
    const pause = Math.random() < 0.28;
    v.g.gain.setTargetAtTime(pause ? 0 : 0.25 + Math.random() * 0.75, t, 0.035);
    v.bp.frequency.setTargetAtTime(380 + Math.random() * 1700, t, 0.05);
    if (Math.random() < 0.05) v.rate = 3.5 + Math.random() * 2.5;
  }
}

function terminal(sim, dt) {
  const wi = sim.walkIn;
  S.inT -= dt;
  if (S.inT <= 0) {
    S.inT = 0.25;
    let st = null;
    try {
      st = wi && typeof wi.state === 'function' ? wi.state() : null;
    } catch (e) {
      st = null;
    }
    S.indoors = !!(st && st.indoors);
    S.people = st ? st.people || 0 : 0;
  }
  const m = sim.audio.mixer;
  if (!S.indoors && !S.crowd) return;
  if (!S.crowd) S.crowd = buildCrowd(m);
  const level = S.indoors ? crowdLevel(S.people) : 0;
  stepCrowd(m, S.crowd, level, dt);
  const pa = S.pa;
  if (!S.indoors) {
    pa.t = 0;
    return;
  }
  pa.t += dt;
  if (pa.t >= pa.next) {
    pa.t = 0;
    pa.next = 70 + Math.random() * 70;
    if (S.samples.has('pa-chime') || S.samples.want('pa-chime')) {
      if (S.samples.play('pa-chime', { bus: 'environment' })) {
        pa.n++;
        logIt({ t: +m.time.toFixed(2), sound: 'paChime', id: 'terminal', arg: S.people, cue: 'pa-chime', voice: null });
      }
    } else pa.next = 2; // not decoded yet: try again shortly
  }
}

function hush() {
  if (S.samples) S.samples.hush();
  if (S.crowd && S.sim && S.sim.audio && S.sim.audio.mixer && S.sim.audio.mixer.ctx) S.crowd.out.gain.setTargetAtTime(0, S.sim.audio.mixer.time, 0.1);
  const a = S.sim && S.sim.audio && S.sim.audio.alerts;
  if (a) {
    a.stallVoiced = false;
    a.gearVoiced = false;
    a.overspeedVoiced = false;
  }
  S.indoors = false;
}

registerExtension({
  id: 'aural',

  install(sim) {
    S.sim = sim;
    if (sim.audio && sim.audio.mixer) S.samples = new SoundSamples(sim.audio.mixer, BASE);
    sim.aural = {
      play,
      get log() {
        return S.log;
      },
      get logN() {
        return S.logN;
      },
      /** For the checks: what is loaded, what is looping, the terminal. */
      state() {
        const s = S.samples;
        return {
          asked: S.asked,
          loaded: !!(s && s.loaded),
          profile: S.profile,
          slots: s ? [...s.slots.keys()] : [],
          defs: s ? [...s.defs.keys()] : [],
          loops: s ? [...s.loops.entries()].filter(([, v]) => v.g.gain.value > 0.01).map(([k]) => k) : [],
          want: Object.keys(S.want).filter((k) => S.want[k] > 0),
          indoors: S.indoors,
          people: S.people,
          crowd: S.crowd ? +S.crowd.out.gain.value.toFixed(4) : 0,
          paChimes: S.pa.n,
          bytes: s ? s.bytes : 0,
          skipped: s ? [...s.skipped] : [],
        };
      },
      samples: () => S.samples,
      /** Load now (the checks; the game waits until a flight with sound on is a few seconds old). */
      load: () => (S.samples ? ((S.asked = true), S.samples.load()) : Promise.resolve()),
      voiceLines: VOICE_LINES,
    };
  },

  startMode() {
    S.pa.t = 0;
    S.pa.next = 12 + Math.random() * 10;
  },

  stop() {
    hush();
  },

  update(sim, dt) {
    if (!ready(sim)) return;
    if (sim.state !== 'flying') {
      hush();
      return;
    }
    // Only for somebody who can hear it: sound starts off, and a muted class on school wifi must not pay for clips.
    if (!S.asked && !sim.settings.muted) {
      S.asked = true;
      setTimeout(() => S.samples.load({ limitSeconds: 30 }), 5000);
    }
    if (!S.samples.loaded) return;
    loops(sim, dt);
    terminal(sim, dt);
  },
});

export const __aural = { S, play, loops, terminal };
