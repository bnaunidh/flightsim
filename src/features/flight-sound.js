/**
 * What the flight sounds like beyond the engine, read from the flight itself:
 * where the listener is, the switches, the seatbelt sign, the recorded layer.
 * After the menu, like every feature; src/audio holds only what first load needs.
 *
 * WHERE YOU ARE. The camera's distance from the aeroplane sets a level, how much
 * top end the air has left, and a doppler ratio from how fast that distance is
 * changing. Nothing here asks which view it is: chase and cockpit sit inside
 * NEAR and come out unchanged, the tower and the fly-by do not, and neither does
 * walking away from a parked aeroplane.
 *
 * SWITCHES. Anything the pilot moved, whichever way they moved it (key, touch
 * sheet, pill, a mission), shows up as a changed field, so nothing hooks the
 * dozen places that can do it. Heard in the cockpit only. Compares numbers
 * every frame and allocates nothing.
 *
 * THE SIGN. An airliner's seatbelt chime, on the same flight as the PA's words
 * (features/passengers/pa.js): on before the roll, off once settled above 3,000
 * ft, on again for rough air or the descent.
 */
import { registerExtension } from '../game/extensions.js';
import { SoundSamples } from './sound-samples.js';
import { FAMILIES } from '../audio/profile.js';
import { MAP } from '../world/terrain.js';

/** Metres. Inside this the listener is on the aeroplane. Past it, 1/distance-ish. */
export const NEAR = 60;
const SOUND = 343;
const FT = 3.281;

/** Level and top end at `d` metres. Pure, for the node test. */
export function atDistance(d) {
  const r = Math.max(0, d - NEAR);
  return { gain: Math.max(0.015, 1 / (1 + (r / 110) ** 1.5)), cut: r > 0 ? 700 + 19300 * Math.exp(-r / 320) : 20000 };
}

/** The doppler ratio for a distance growing at `rate` m/s. Pure, for the node test. */
export function doppler(rate) {
  return Math.min(1.5, Math.max(0.7, SOUND / Math.max(1, SOUND + rate)));
}

/** The sign's state for this frame, from `on` and how long the climb has been settled. Pure, for the node test. */
export function beltSign(on, f) {
  if (f.onGround) return true;
  if (on) return f.settled > 8 && f.aglFt > 3000 && f.turb < 0.6 ? false : true;
  return f.turb > 0.7 || (f.vsFpm < -500 && f.aglFt < 9000 && f.settled === 0) ? true : false;
}

const S = {
  fx: null,
  sign: true,
  signSaid: false,
  settled: 0,
  flown: 0,
  dist: 0,
  rate: 0,
  camX: 0,
  init: false,
  sw: { gear: 0, flaps: 0, brake: 0, speedbrake: 0, armed: 0, ap: 0, lights: 0 },
};

export class FlightFx {
  constructor(sim) {
    this.sim = sim;
    this.mixer = sim.audio.mixer;
    this.samples = new SoundSamples(this.mixer);
    this.mixer.samples = this.samples;
  }

  /** A toggle: a dry tick off the panel. */
  click() {
    const m = this.mixer;
    if (!m.ctx || m.sampled('click.switch', { bus: 'alerts' })) return;
    m.noiseBurst({ bus: 'alerts', duration: 0.028, gain: 0.24, freq: 2800, q: 1.6, attack: 0.001 });
    m.noiseBurst({ bus: 'alerts', duration: 0.05, gain: 0.14, freq: 700, q: 1.4, attack: 0.002 });
  }

  /** A big lever going home: gear, flaps. */
  lever() {
    const m = this.mixer;
    if (!m.ctx || m.sampled('click.lever', { bus: 'alerts' })) return;
    m.noiseBurst({ bus: 'alerts', duration: 0.09, gain: 0.3, freq: 460, q: 1.2, attack: 0.002 });
    m.noiseBurst({ bus: 'alerts', duration: 0.03, gain: 0.16, freq: 1900, q: 1.6, attack: 0.001 });
  }

  /** The seatbelt sign's chime: one soft struck note, a touch inharmonic like a small bell. */
  chime() {
    const m = this.mixer;
    if (!m.ctx || m.sampled('chime.seatbelt', { bus: 'alerts' })) return;
    for (const [f, g, d] of [[880, 0.16, 1.5], [1759, 0.05, 0.9], [2429, 0.022, 0.5]]) {
      m.tone({ bus: 'alerts', freq: f, duration: d, gain: g, type: 'sine', attack: 0.004 });
    }
  }

  /** A cabin door: the latch, the weight of it, the seal. */
  door() {
    const m = this.mixer;
    if (!m.ctx || m.sampled('door', {})) return;
    const t = m.time;
    m.noiseBurst({ bus: 'environment', duration: 0.05, gain: 0.26, freq: 1500, q: 1.3, attack: 0.002 });
    m.noiseBurst({ bus: 'environment', when: t + 0.05, duration: 0.3, gain: 0.42, freq: 260, q: 1, attack: 0.006 });
    m.noiseBurst({ bus: 'environment', when: t + 0.08, duration: 0.5, gain: 0.05, type: 'highpass', freq: 2600, attack: 0.04 });
  }
}

function listen(sim, ac, dt) {
  const v = sim.audio.mixer.view;
  const c = sim.camera && sim.camera.position;
  if (!c || !ac.pos) return;
  const d = c.distanceTo(ac.pos);
  const raw = dt > 0 ? (d - S.dist) / dt : 0;
  S.dist = d;
  // A view change is a jump in distance, not a speed.
  const jumped = !S.init || Math.abs(raw) > 900;
  S.init = true;
  S.rate = jumped ? 0 : S.rate + (raw - S.rate) * Math.min(1, dt * 5);
  const near = atDistance(d);
  v.gain += (near.gain - v.gain) * Math.min(1, dt * 8);
  v.cut = near.cut;
  v.pitch = d < NEAR && Math.abs(S.rate) < 15 ? 1 : doppler(S.rate);
}

function switches(sim, ac, fx) {
  const w = S.sw;
  const L = ac.lights || {};
  const flaps = ac.flapsTarget;
  const lights = (L.nav === 'off') + (L.beacon === 'off') * 2 + (L.strobe === 'off') * 4 + (L.landing === 'off') * 8 + (L.taxi === 'off') * 16 + (L.landing === 'on') * 32 + (L.taxi === 'on') * 64 + (L.nav === 'on') * 128;
  const gear = ac.gearDown ? 1 : 0;
  const brake = ac.parkingBrake ? 1 : 0;
  const sb = ac.speedbrake ? 1 : 0;
  const armed = ac.spoilersArmed ? 1 : 0;
  const ap = sim.autopilot && sim.autopilot.engaged ? 1 : 0;
  const big = gear !== w.gear || flaps !== w.flaps;
  const small = brake !== w.brake || sb !== w.speedbrake || armed !== w.armed || ap !== w.ap || lights !== w.lights;
  if (sim.audio.engine.interior) {
    if (big) fx.lever();
    else if (small) fx.click();
  }
  // The cockpit voice, if its clips are there (owner-approved, recorded clips only; never a device voice).
  const locked = ac.gearPos >= 1 ? 1 : ac.gearPos <= 0 ? 0 : -1;
  if (locked >= 0 && locked !== w.locked) {
    w.locked = locked;
    sim.audio.mixer.sampled(locked ? 'voice.gear-down' : 'voice.gear-up', { bus: 'alerts' });
  }
  w.gear = gear;
  w.flaps = flaps;
  w.brake = brake;
  w.speedbrake = sb;
  w.armed = armed;
  w.ap = ap;
  w.lights = lights;
}

function sign(sim, ac, fx, dt) {
  const t = sim.aircraftType;
  if (!t || t.class !== 'Airliner' || t.category === 'military') return;
  const vsFpm = ac.vs * 196.85;
  S.settled = !ac.onGround && Math.abs(vsFpm) < 700 ? S.settled + dt : 0;
  const next = beltSign(S.sign, { onGround: ac.onGround, aglFt: ac.agl * FT, vsFpm, settled: S.settled, turb: sim.weather.cond.turb });
  if (next !== S.sign) {
    S.sign = next;
    fx.chime();
  }
  // The sign is on from the start of a flight: say so once the engines are heard.
  S.flown += dt;
  if (!S.signSaid && S.flown > 2 && ac.onGround && ac.rpm > 0.1) {
    S.signSaid = true;
    fx.chime();
  }
}

/**
 * Recorded beds, when there are any: the engine's own loops under the synth,
 * the cabin, the rain on the windscreen.
 *
 * An engine slot is `loop.<family>` (its working power) and/or
 * `loop.<family>.idle`, or any slot whose manifest entry lists the family in
 * `families`. Each says what it was recorded at, so it can be played in tune
 * with the synth over it:
 *   hz     propellers and rotors: the blade-pass rate in the recording
 *   n1     jets: the spool speed it was recorded at (0..1)
 *   fixed  another type's recording: its own speed, moving only with the rotor or spool
 *   rpm    [from, to]: where in the lever's travel it is the engine's voice;
 *          it fades out over `edge` either side, and the synth carries on
 *   inside its level heard from the cockpit (default 0.55), through `cut` Hz;
 *          outside, its level from outside (default 1: a cabin recording is 0)
 * Pitch moves only within RATE of the recording (the calm-sound rule:
 * beyond ±20 % a loop starts to sound wrong); past that it fades out.
 * The synth stays under it at `synth` of its level (default 0.55), so the
 * cues it carries (spool lag, the twin's beat, the slap) are never lost.
 */
export const RATE = [0.8, 1.25];

/**
 * 0..1: how much of a slot's voice to use at lever `rpm` and playback `rate`:
 * all of it within ±15 % of the pitch it was recorded at, none by RATE, so
 * a recording is never heard pushed further than that. Pure, for the node test.
 */
export function bedWeight(def, rpm, rate) {
  const [lo, hi] = def.rpm || [0, 1];
  const e = def.edge == null ? 0.15 : def.edge;
  const inRpm = Math.min(1, Math.max(0, (rpm - (lo - e)) / e), Math.max(0, ((hi + e) - rpm) / e));
  const over = rate < 0.86 ? (0.86 - rate) / (0.86 - RATE[0]) : rate > 1.15 ? (rate - 1.15) / (RATE[1] - 1.15) : 0;
  return +(inRpm * Math.max(0, 1 - over)).toFixed(4);
}

/** The playback rate that puts a slot in tune with the engine as it is now. Pure, for the node test. */
export function bedRate(def, eng) {
  // A recording of another type than the one flown (the helicopter: a Gazelle's 19 Hz blades under an
  // H145's 25.5) plays at its own speed, moving only as the rotor or engine itself speeds up or droops.
  if (def.fixed) return eng.scale == null ? 1 : eng.scale;
  if (def.hz && eng.hz) return eng.hz / def.hz;
  if (def.n1 != null && eng.n1 != null) return (0.55 + 0.45 * eng.n1) / (0.55 + 0.45 * def.n1);
  return 1;
}

/** What the engine is doing, in the units the slots are tuned in. */
function engineNow(a, ac) {
  const F = FAMILIES[a.family] || FAMILIES.piston;
  const pitch = a.mixer.view.pitch;
  if (F.rotor) {
    const r = a.vehicles.rotor;
    const RR = ac.rotor;
    const main = RR && RR.bladePassHz > 0 ? RR.bladePassHz : 26.67;
    const nr = r && r.built ? r.nr : 1;
    return { hz: main * nr * pitch, n1: null, scale: nr * pitch, lever: Math.min(1, Math.max(0, ac.rpm || 0)), on: !!(r && r.running) };
  }
  if (F.prop) {
    const n = F.turbo ? Math.min(1, Math.max(0, ac.rpm / 0.45)) : ac.rpm;
    const sf = Math.min(1, Math.max(0, (ac.airspeed || 0) / 70));
    const rpmAbs = (n <= 0.18 ? (n / 0.18) * F.idleRpm : F.idleRpm + (F.maxRpm - F.idleRpm) * ((n - 0.18) / 0.82)) * (1 + sf * 0.04);
    return { hz: Math.max(2, (rpmAbs / 60) * F.blades) * pitch, n1: null, lever: ac.rpm, on: ac.rpm > 0.04 };
  }
  const n1 = a.jet.n1;
  return { hz: null, n1: n1 * pitch, lever: n1, on: n1 > 0.03 };
}

/** Which slots voice this family's engine. */
function engineSlots(s, family) {
  const out = [];
  for (const [slot, def] of s.defs) {
    if (!/^loop\./.test(slot) || slot === 'loop.cabin' || slot === 'loop.rain') continue;
    if (slot === `loop.${family}` || slot === `loop.${family}.idle` || (def.families && def.families.includes(family))) out.push(slot);
  }
  return out;
}

const BED = { family: null, slots: [], want: new Set() };

function beds(sim, ac, fx) {
  const s = fx.samples;
  const a = sim.audio;
  const v = a.mixer.view;
  if (!s.defs.size) {
    v.synth = 1;
    return;
  }
  const inside = a.engine.interior;
  // The family's slots, asked for when the aeroplane changes; the last one's let go.
  if (BED.family !== a.family) {
    for (const slot of BED.slots) s.drop(slot);
    BED.family = a.family;
    BED.slots = engineSlots(s, a.family);
  }
  const eng = engineNow(a, ac);
  let voiced = 0;
  for (const slot of BED.slots) {
    if (!s.want(slot)) continue;
    const def = s.slots.get(slot);
    const raw = bedRate(def, eng);
    const w = eng.on ? bedWeight(def, eng.lever, raw) : 0;
    const rate = Math.min(RATE[1], Math.max(RATE[0], raw));
    const loud = (0.35 + 0.65 * Math.min(1, eng.lever)) * (def.burner && ac.burner ? 1 + 0.4 * ac.burner : 1);
    const lvl = w * loud * v.gain * (inside ? (def.inside == null ? 0.55 : def.inside) : def.outside == null ? 1 : def.outside);
    s.follow(slot, lvl, rate, 'engine', { cut: Math.min(v.cut, inside ? def.cut || 1100 : 20000) });
    // Only what is heard from where the ear is lets the synth step back.
    voiced = Math.max(voiced, w * Math.min(1, inside ? (def.inside == null ? 1 : def.inside / 0.55) : def.outside == null ? 1 : def.outside));
  }
  const def0 = BED.slots.length ? s.defs.get(BED.slots[0]) : null;
  const keep = def0 && def0.synth != null ? def0.synth : 0.55;
  // The synth gives way only as far as a recording is really playing (the weight), and glides there.
  const want = 1 - (1 - keep) * voiced;
  v.synth += (want - v.synth) * 0.08;
  // The cabin: an airliner's or a jet's, from the seat; a light aircraft keeps its synth cabin.
  const F = FAMILIES[a.family] || {};
  const cabin = inside && !F.rotor && !(F.prop && !F.turbo) ? 0.5 + Math.min(1, (ac.airspeed || 0) / 130) * 0.5 : 0;
  if (cabin > 0) s.want('loop.cabin');
  s.follow('loop.cabin', cabin * 0.8, 1, 'environment', { cut: 2000, fade: 1.2 });
  // The rain on the windscreen, from the seat, while it rains (not on a snow map: snow is quiet).
  const rain = sim.weather && sim.weather.cond ? sim.weather.cond.rain || 0 : 0;
  const wet = inside && rain > 0.05 && !(MAP && MAP.precip === 'snow') ? Math.sqrt(rain) * (0.7 + 0.3 * Math.min(1, (ac.ias || 0) / 60)) : 0;
  if (wet > 0) s.want('loop.rain');
  else if (s.has('loop.rain') && !s.loops.has('loop.rain')) s.drop('loop.rain');
  // Thunder is a one-shot, but only worth decoding when there is a storm about.
  const cond = (sim.weather && sim.weather.cond) || {};
  if ((cond.storm || 0) > 0.2 || (cond.cb || 0) > 0.5) {
    s.want('thunder.far');
    s.want('thunder.near');
  }
  const recorded = s.follow('loop.rain', wet * v.gain, 1, 'environment', { fade: 1.5 }) && wet > 0;
  // The recorded rain carries it: the first-load hiss comes down under it (audio/ambience.js reads rainDuck).
  a.ambience.rainDuck = recorded ? 0.55 : 1;
}

function reset(sim) {
  S.sign = true;
  S.signSaid = false;
  S.settled = 0;
  S.flown = 0;
  S.init = false;
  S.rate = 0;
  const ac = sim.aircraft;
  if (ac) {
    S.sw.gear = ac.gearDown ? 1 : 0;
    S.sw.flaps = ac.flapsTarget;
    S.sw.locked = ac.gearPos >= 1 ? 1 : 0;
  }
  const v = sim.audio.mixer.view;
  v.gain = 1;
  v.pitch = 1;
  v.cut = 20000;
  v.synth = 1;
}

/** A new flight's engine and air come up from silence over a couple of seconds, never at full level. */
function fadeIn(sim) {
  const m = sim.audio && sim.audio.mixer;
  if (m && m.ctx && sim.audio.available) m.fadeIn(2.5);
}

registerExtension({
  id: 'flight-sound',
  install(sim) {
    if (sim.audio && sim.audio.mixer) sim.audio.fx = S.fx = new FlightFx(sim);
  },
  startMode(sim) {
    reset(sim);
    fadeIn(sim);
  },
  stop(sim) {
    if (S.fx) S.fx.samples.hush();
    reset(sim);
  },
  update(sim, dt) {
    const ac = sim.aircraft;
    const fx = S.fx;
    if (!fx || !ac || !sim.audio.available || sim.state !== 'flying') return;
    // Only for somebody who can hear it: sound starts off, and a muted class on
    // school wifi must not pay for recordings. A few seconds in, past the flight's own first frames.
    if (!S.asked && !sim.settings.muted) {
      S.asked = true;
      setTimeout(() => fx.samples.load({ limitSeconds: sim.settings.quality === 'low' ? 20 : 40 }), 4000);
    }
    listen(sim, ac, dt);
    switches(sim, ac, fx);
    sign(sim, ac, fx, dt);
    beds(sim, ac, fx);
  },
});
