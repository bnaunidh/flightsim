/* Notes on this file: git show release/v83.15:src/audio/vehicles.js */

import { clamp, lerp } from '../core/noise.js';


export function pulseCurve(duty = 0.2, shape = 1.6, n = 2048) {
  const d = clamp(duty, 0.01, 0.99);
  const thr = Math.cos(Math.PI * d);
  const curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = x <= thr ? 0 : Math.pow((x - thr) / (1 - thr), shape);
  }
  return curve;
}

const KTS = 1 / 1.94384;

class Budget {
  constructor(perSec) {
    this.rate = perSec;
    this.tokens = perSec;
  }
  tick(dt) {
    this.tokens = Math.min(this.rate, this.tokens + dt * this.rate);
  }
  take() {
    if (this.tokens < 1) return false;
    this.tokens -= 1;
    return true;
  }
}


export class DieselSound {
  constructor(mixer) {
    this.mixer = mixer;
    this.built = false;
    this.interior = false;
    this.running = false;
    this.rev = 0;
    this.slapAt = 0;
    this.budget = new Budget(6);
    this._lastJolt = 0;
    this._lastAground = false;
  }

  build() {
    const m = this.mixer;
    if (!m.ctx || this.built) return;
    const ctx = m.ctx;
    this.ctx = ctx;

    this.out = ctx.createGain();
    this.out.gain.value = 0;

    this.shaper = ctx.createWaveShaper();
    this.shaper.curve = m.distortionCurve(11);

    this.exhaust = ctx.createBiquadFilter();
    this.exhaust.type = 'peaking';
    this.exhaust.frequency.value = 96;
    this.exhaust.Q.value = 1.7;
    this.exhaust.gain.value = 7;

    this.water = ctx.createBiquadFilter();
    this.water.type = 'lowpass';
    this.water.frequency.value = 620;
    this.water.Q.value = 0.7;

    this.out.connect(this.shaper);
    this.shaper.connect(this.exhaust);
    this.exhaust.connect(this.water);
    this.water.connect(m.bus('engine'));

    const N = 14;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);
    const amps = [0, 1, 0.78, 0.55, 0.46, 0.3, 0.26, 0.18, 0.15, 0.1, 0.09, 0.07, 0.05, 0.04];
    for (let i = 0; i < N; i++) real[i] = amps[i] || 0;
    const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });

    this.firing = ctx.createOscillator();
    this.firing.setPeriodicWave(wave);
    this.firing2 = ctx.createOscillator();
    this.firing2.setPeriodicWave(wave);
    this.firing2.detune.value = -11;

    this.firingGain = ctx.createGain();
    this.firingGain.gain.value = 0.52;
    this.firing2Gain = ctx.createGain();
    this.firing2Gain.gain.value = 0.24;
    this.firing.connect(this.firingGain);
    this.firing2.connect(this.firing2Gain);

    this.lopeFloor = ctx.createGain();
    this.lopeFloor.gain.value = 0.58;
    this.lopeChop = ctx.createGain();
    this.lopeChop.gain.value = 0; // driven only by the shaper
    this.firingGain.connect(this.lopeFloor);
    this.firing2Gain.connect(this.lopeFloor);
    this.firingGain.connect(this.lopeChop);
    this.firing2Gain.connect(this.lopeChop);
    this.lopeFloor.connect(this.out);
    this.lopeChop.connect(this.out);

    this.lopeOsc = ctx.createOscillator();
    this.lopeOsc.type = 'sine';
    this.lopeOsc.frequency.value = 9;
    this.lopeShape = ctx.createWaveShaper();
    this.lopeShape.curve = pulseCurve(0.42, 1.0);
    this.lopeDepth = ctx.createGain();
    this.lopeDepth.gain.value = 0.34;
    this.lopeOsc.connect(this.lopeShape);
    this.lopeShape.connect(this.lopeDepth);
    this.lopeDepth.connect(this.lopeChop.gain);

    this.rumble = ctx.createOscillator();
    this.rumble.type = 'sine';
    this.rumble.frequency.value = 18;
    this.rumbleGain = ctx.createGain();
    this.rumbleGain.gain.value = 0;
    this.rumble.connect(this.rumbleGain);
    this.rumbleGain.connect(this.out);

    this.knockSrc = m.noiseSource(false);
    this.knockBand = ctx.createBiquadFilter();
    this.knockBand.type = 'bandpass';
    this.knockBand.frequency.value = 1700;
    this.knockBand.Q.value = 1.1;
    this.knockChop = ctx.createGain();
    this.knockChop.gain.value = 0;
    this.knockGain = ctx.createGain();
    this.knockGain.gain.value = 0;
    this.knockSrc.connect(this.knockBand);
    this.knockBand.connect(this.knockChop);
    this.knockChop.connect(this.knockGain);
    this.knockGain.connect(this.out);

    this.knockOsc = ctx.createOscillator();
    this.knockOsc.type = 'sine';
    this.knockOsc.frequency.value = 26;
    this.knockShape = ctx.createWaveShaper();
    this.knockShape.curve = pulseCurve(0.11, 2.0);
    this.knockDepth = ctx.createGain();
    this.knockDepth.gain.value = 1;
    this.knockOsc.connect(this.knockShape);
    this.knockShape.connect(this.knockDepth);
    this.knockDepth.connect(this.knockChop.gain);

    this.bodySrc = m.noiseSource(true);
    this.bodyFilter = ctx.createBiquadFilter();
    this.bodyFilter.type = 'lowpass';
    this.bodyFilter.frequency.value = 300;
    this.bodyGain = ctx.createGain();
    this.bodyGain.gain.value = 0;
    this.bodySrc.connect(this.bodyFilter);
    this.bodyFilter.connect(this.bodyGain);
    this.bodyGain.connect(this.out);

    const env = m.bus('environment');

    this.bowSrc = m.noiseSource(true);
    this.bowFilter = ctx.createBiquadFilter();
    this.bowFilter.type = 'bandpass';
    this.bowFilter.frequency.value = 320;
    this.bowFilter.Q.value = 0.7;
    this.bowGain = ctx.createGain();
    this.bowGain.gain.value = 0;
    this.bowSrc.connect(this.bowFilter);
    this.bowFilter.connect(this.bowGain);
    this.bowGain.connect(env);

    this.gurgleOsc = ctx.createOscillator();
    this.gurgleOsc.type = 'sine';
    this.gurgleOsc.frequency.value = 0.37;
    this.gurgleDepth = ctx.createGain();
    this.gurgleDepth.gain.value = 60;
    this.gurgleOsc.connect(this.gurgleDepth);
    this.gurgleDepth.connect(this.bowFilter.frequency);

    this.spraySrc = m.noiseSource(false);
    this.sprayFilter = ctx.createBiquadFilter();
    this.sprayFilter.type = 'highpass';
    this.sprayFilter.frequency.value = 2000;
    this.sprayGain = ctx.createGain();
    this.sprayGain.gain.value = 0;
    this.spraySrc.connect(this.sprayFilter);
    this.sprayFilter.connect(this.sprayGain);
    this.sprayGain.connect(env);

    this.washSrc = m.noiseSource(false);
    this.washFilter = ctx.createBiquadFilter();
    this.washFilter.type = 'bandpass';
    this.washFilter.frequency.value = 700;
    this.washFilter.Q.value = 0.5;
    this.washGain = ctx.createGain();
    this.washGain.gain.value = 0;
    this.washSrc.connect(this.washFilter);
    this.washFilter.connect(this.washGain);
    this.washGain.connect(env);

    for (const o of [this.firing, this.firing2, this.rumble, this.lopeOsc, this.knockOsc, this.gurgleOsc]) o.start();
    this.built = true;
  }

  setInterior(inside) {
    this.interior = inside;
  }

  playStart() {
    if (!this.built) return;
    const m = this.mixer;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 700;
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(7, t);
    osc.frequency.linearRampToValueAtTime(17, t + 2.0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.2, t + 0.2);
    g.gain.setValueAtTime(0.2, t + 1.9);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 2.5);
    osc.connect(filt);
    filt.connect(g);
    g.connect(m.bus('engine'));
    osc.start(t);
    osc.stop(t + 2.6);
    for (const d of [1.05, 1.62, 2.0, 2.18]) {
      m.noiseBurst({ bus: 'engine', when: t + d, duration: 0.2, gain: 0.26, freq: 120, q: 1.1, attack: 0.005 });
    }
    m.noiseBurst({ bus: 'engine', when: t + 2.02, duration: 0.5, gain: 0.18, freq: 300, q: 0.5, pink: true });
  }

  playStop() {
    if (!this.built) return;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    this.firing.frequency.setTargetAtTime(8, t, 0.25);
    this.rev = 0;
  }

  playSlam(strength = 0.6) {
    if (!this.built) return;
    const s = clamp(strength, 0, 1);
    const m = this.mixer;
    const t = this.ctx.currentTime;
    m.noiseBurst({ bus: 'environment', when: t, duration: 0.3 + s * 0.28, gain: 0.32 + s * 0.42, type: 'lowpass', freq: 110 + s * 90, q: 1.3, attack: 0.003 });
    m.noiseBurst({ bus: 'environment', when: t + 0.06, duration: 0.55 + s * 0.4, gain: 0.14 + s * 0.26, type: 'highpass', freq: 1500, attack: 0.02 });
  }

  playAground() {
    if (!this.built) return;
    const m = this.mixer;
    const t = this.ctx.currentTime;
    m.noiseBurst({ bus: 'alerts', when: t, duration: 1.1, gain: 0.4, type: 'bandpass', freq: 520, q: 0.6, attack: 0.01 });
    m.noiseBurst({ bus: 'alerts', when: t + 0.05, duration: 0.8, gain: 0.3, type: 'highpass', freq: 2200, attack: 0.02 });
    m.tone({ bus: 'alerts', freq: 88, sweepTo: 52, duration: 0.9, gain: 0.2, type: 'triangle' });
  }

  update(dt, reading, weather) {
    if (!this.built) return;
    const t = this.ctx.currentTime;
    const r = reading || {};
    const ms = Math.abs(r.speedKts || 0) * KTS;
    const speedN = clamp(ms / 14, 0, 1); // 14 m/s is her honest top speed
    const sea = clamp(r.sea || 0, 0, 1);
    const demand = clamp(r.throttle || 0, 0, 1);
    const astern = !!r.astern;

    const want = demand > 0.01 ? 0.18 + demand * 0.82 : r.crashed ? 0 : 0.13;
    this.rev += (want - this.rev) * clamp(dt * (want > this.rev ? 0.9 : 1.5), 0, 1);
    const rev = this.rev;
    const running = rev > 0.05 && !r.crashed;
    this.running = running;

    const rpm = lerp(520, 2400, clamp((rev - 0.13) / 0.87, 0, 1));
    const firingHz = clamp((rpm / 60) * 3, 8, 200); // 6-cyl 4-stroke: 3 per rev
    const crankHz = clamp(rpm / 60, 3, 60);

    const smooth = 0.12;
    this.firing.frequency.setTargetAtTime(firingHz, t, smooth);
    this.firing2.frequency.setTargetAtTime(firingHz * 1.004, t, smooth);
    this.rumble.frequency.setTargetAtTime(clamp(crankHz * 2, 16, 82), t, smooth);
    this.lopeOsc.frequency.setTargetAtTime(crankHz, t, smooth);
    this.knockOsc.frequency.setTargetAtTime(firingHz, t, smooth);

    const load = clamp(demand * 0.55 + clamp(demand - speedN, 0, 1) * 0.45, 0, 1);
    const inside = this.interior ? 0.7 : 1;

    this.out.gain.setTargetAtTime(running ? (0.26 + rev * 0.5) * inside : 0, t, 0.15);
    this.rumbleGain.gain.setTargetAtTime(running ? 0.3 + load * 0.26 : 0, t, 0.2);
    this.bodyGain.gain.setTargetAtTime(running ? 0.08 + load * 0.24 : 0, t, 0.2);
    this.bodyFilter.frequency.setTargetAtTime(220 + load * 320, t, 0.25);
    this.knockGain.gain.setTargetAtTime(running ? 0.16 + (1 - rev) * 0.16 + load * 0.1 : 0, t, 0.2);
    this.knockBand.frequency.setTargetAtTime(1450 + rev * 900, t, 0.25);
    this.lopeDepth.gain.setTargetAtTime(0.42 - rev * 0.26, t, 0.25);
    this.exhaust.frequency.setTargetAtTime(clamp(firingHz * 1.25, 60, 320), t, 0.2);

    const submerge = clamp(clamp(-(r.heave || 0) / 1.2, 0, 1) * 0.6 + sea * 0.3 + (astern ? 0.25 : 0), 0, 0.85);
    const wet = lerp(620, 2050, rev) * (1 - submerge * 0.62);
    this.water.frequency.setTargetAtTime(clamp(wet * (this.interior ? 0.55 : 1), 180, 4000), t, 0.12);

    this.bowGain.gain.setTargetAtTime(Math.pow(speedN, 1.6) * 0.4 + sea * 0.07, t, 0.18);
    this.bowFilter.frequency.setTargetAtTime(300 + speedN * 620, t, 0.2);
    this.gurgleDepth.gain.setTargetAtTime(50 + sea * 120, t, 0.3);
    this.gurgleOsc.frequency.setTargetAtTime(0.3 + sea * 0.55 + speedN * 0.3, t, 0.4);
    const planing = clamp((speedN - 0.6) / 0.4, 0, 1);
    this.sprayGain.gain.setTargetAtTime(Math.pow(planing, 1.4) * (0.1 + sea * 0.14), t, 0.25);
    this.sprayFilter.frequency.setTargetAtTime(1800 + planing * 1400, t, 0.3);
    this.washGain.gain.setTargetAtTime(astern ? 0.09 + demand * 0.16 : 0, t, 0.2);
    this.washFilter.frequency.setTargetAtTime(600 + demand * 500, t, 0.25);

    this.budget.tick(dt);
    this._slaps(t, dt, speedN, sea, ms);

    const jolt = r.jolt || 0;
    if (jolt - this._lastJolt > 0.18) this.playSlam(clamp(jolt, 0, 1));
    this._lastJolt = jolt;
    if (r.aground && !this._lastAground) this.playAground();
    this._lastAground = !!r.aground;
  }

  _slaps(t, dt, speedN, sea, ms) {
    const waveLen = lerp(22, 9, sea);
    const rate = ms / waveLen + 0.18 + sea * 0.66;
    const level = clamp(sea * 0.75 + speedN * 0.45, 0, 1);
    if (level < 0.12) {
      this.slapAt = t + 1;
      return;
    }
    if (this.slapAt < t - 1 || this.slapAt > t + 2) this.slapAt = t + 0.2;
    const m = this.mixer;
    let guard = 0;
    while (this.slapAt < t + 0.25 && guard++ < 8) {
      if (!this.budget.take()) {
        this.slapAt = t + 0.3;
        break;
      }
      const jitter = 0.7 + Math.random() * 0.6;
      const g = level * (0.5 + Math.random() * 0.5);
      m.noiseBurst({
        bus: 'environment',
        when: this.slapAt,
        duration: 0.18 + g * 0.2,
        gain: 0.1 + g * 0.34,
        type: 'lowpass',
        freq: 130 + g * 150,
        q: 1.2,
        attack: 0.004,
      });
      if (g > 0.42) {
        m.noiseBurst({
          bus: 'environment',
          when: this.slapAt + 0.03,
          duration: 0.3,
          gain: 0.06 + g * 0.16,
          type: 'highpass',
          freq: 1700,
          attack: 0.015,
        });
      }
      this.slapAt += jitter / Math.max(0.12, rate);
    }
  }
}


const GEAR_TOP_KPH = [34, 60, 92, 130];
const IDLE_RPM = 820;
const REDLINE_RPM = 6200;
const SHIFT_UP = 0.92;
const SHIFT_DOWN = 0.42;

const SURFACES = {
  tarmac: { f: 250, span: 430, q: 1.3, pink: 0.85, level: 0.34, grain: 0, squeal: 1 },
  gravel: { f: 720, span: 900, q: 0.5, pink: 0.15, level: 0.44, grain: 1, squeal: 0.15 },
  grass: { f: 190, span: 260, q: 0.75, pink: 0.9, level: 0.24, grain: 0.2, squeal: 0.1 },
  sand: { f: 520, span: 620, q: 0.4, pink: 0.6, level: 0.32, grain: 0.35, squeal: 0.05 },
};

export class CarSound {
  constructor(mixer) {
    this.mixer = mixer;
    this.built = false;
    this.interior = false;
    this.running = false;
    this.gear = 0;
    this.rpm = IDLE_RPM;
    this.shiftT = 0;
    this.shiftLock = 0;
    this.grainAt = 0;
    this.budget = new Budget(12);
    this._lastSlide = 0;
    this._surface = 'tarmac';
  }

  build() {
    const m = this.mixer;
    if (!m.ctx || this.built) return;
    const ctx = m.ctx;
    this.ctx = ctx;

    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.shaper = ctx.createWaveShaper();
    this.shaper.curve = m.distortionCurve(5); // softer than the diesel's 11
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 2200;
    this.tone.Q.value = 0.5;
    this.out.connect(this.shaper);
    this.shaper.connect(this.tone);
    this.tone.connect(m.bus('engine'));

    const N = 12;
    const real = new Float32Array(N);
    const imag = new Float32Array(N);
    const amps = [0, 0.8, 1, 0.52, 0.4, 0.3, 0.2, 0.16, 0.11, 0.08, 0.06, 0.04];
    for (let i = 0; i < N; i++) real[i] = amps[i] || 0;
    const wave = ctx.createPeriodicWave(real, imag, { disableNormalization: false });

    this.exhaust = ctx.createBiquadFilter();
    this.exhaust.type = 'peaking';
    this.exhaust.frequency.value = 140;
    this.exhaust.Q.value = 1.1;
    this.exhaust.gain.value = 4.5;
    this.exhaust.connect(this.out);

    this.firing = ctx.createOscillator();
    this.firing.setPeriodicWave(wave);
    this.firingGain = ctx.createGain();
    this.firingGain.gain.value = 0.5;
    this.firing.connect(this.firingGain);
    this.firingGain.connect(this.exhaust);

    this.firing2 = ctx.createOscillator();
    this.firing2.setPeriodicWave(wave);
    this.firing2.detune.value = 9;
    this.firing2Gain = ctx.createGain();
    this.firing2Gain.gain.value = 0.2;
    this.firing2.connect(this.firing2Gain);
    this.firing2Gain.connect(this.out);

    this.intakeSrc = m.noiseSource(false);
    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = 'bandpass';
    this.intakeFilter.frequency.value = 900;
    this.intakeFilter.Q.value = 0.8;
    this.intakeGain = ctx.createGain();
    this.intakeGain.gain.value = 0;
    this.intakeSrc.connect(this.intakeFilter);
    this.intakeFilter.connect(this.intakeGain);
    this.intakeGain.connect(this.out);

    this.whine = ctx.createOscillator();
    this.whine.type = 'sawtooth';
    this.whineFilter = ctx.createBiquadFilter();
    this.whineFilter.type = 'bandpass';
    this.whineFilter.frequency.value = 900;
    this.whineFilter.Q.value = 6;
    this.whineGain = ctx.createGain();
    this.whineGain.gain.value = 0;
    this.whine.connect(this.whineFilter);
    this.whineFilter.connect(this.whineGain);
    this.whineGain.connect(this.out);

    const env = m.bus('environment');
    this.tyreWhite = m.noiseSource(false);
    this.tyrePink = m.noiseSource(true);
    this.tyreWhiteGain = ctx.createGain();
    this.tyreWhiteGain.gain.value = 0.15;
    this.tyrePinkGain = ctx.createGain();
    this.tyrePinkGain.gain.value = 0.85;
    this.tyreBand = ctx.createBiquadFilter();
    this.tyreBand.type = 'bandpass';
    this.tyreBand.frequency.value = 250;
    this.tyreBand.Q.value = 1.3;
    this.tyreGain = ctx.createGain();
    this.tyreGain.gain.value = 0;
    this.tyreWhite.connect(this.tyreWhiteGain);
    this.tyrePink.connect(this.tyrePinkGain);
    this.tyreWhiteGain.connect(this.tyreBand);
    this.tyrePinkGain.connect(this.tyreBand);
    this.tyreBand.connect(this.tyreGain);
    this.tyreGain.connect(env);

    this.squeal = ctx.createOscillator();
    this.squeal.type = 'sawtooth';
    this.squeal2 = ctx.createOscillator();
    this.squeal2.type = 'sawtooth';
    this.squeal2.detune.value = 22;
    this.squealBand = ctx.createBiquadFilter();
    this.squealBand.type = 'bandpass';
    this.squealBand.frequency.value = 900;
    this.squealBand.Q.value = 4.5;
    this.squealGain = ctx.createGain();
    this.squealGain.gain.value = 0;
    this.squeal.connect(this.squealBand);
    this.squeal2.connect(this.squealBand);
    this.squealBand.connect(this.squealGain);
    this.squealGain.connect(env);

    this.scrabSrc = m.noiseSource(false);
    this.scrabFilter = ctx.createBiquadFilter();
    this.scrabFilter.type = 'bandpass';
    this.scrabFilter.frequency.value = 1600;
    this.scrabFilter.Q.value = 0.8;
    this.scrabGain = ctx.createGain();
    this.scrabGain.gain.value = 0;
    this.scrabSrc.connect(this.scrabFilter);
    this.scrabFilter.connect(this.scrabGain);
    this.scrabGain.connect(env);

    for (const o of [this.firing, this.firing2, this.whine, this.squeal, this.squeal2]) o.start();
    this.built = true;
  }

  setInterior(inside) {
    this.interior = inside;
    if (!this.built) return;
    this.tone.frequency.setTargetAtTime(inside ? 1300 : 2600, this.ctx.currentTime, 0.25);
  }

  playStart() {
    if (!this.built) return;
    const m = this.mixer;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 1500;
    const g = this.ctx.createGain();
    osc.frequency.setValueAtTime(22, t);
    osc.frequency.linearRampToValueAtTime(46, t + 0.5);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.13, t + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
    osc.connect(filt);
    filt.connect(g);
    g.connect(m.bus('engine'));
    osc.start(t);
    osc.stop(t + 0.8);
    m.noiseBurst({ bus: 'engine', when: t + 0.52, duration: 0.3, gain: 0.2, freq: 260, q: 0.9, attack: 0.005 });
    this.rpm = 1500;
  }

  playStop() {
    if (!this.built) return;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setValueAtTime(this.out.gain.value, t);
    this.out.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    this.rpm = IDLE_RPM;
  }

  playChirp(strength = 0.7) {
    if (!this.built) return;
    const s = clamp(strength, 0.15, 1);
    const m = this.mixer;
    const surf = SURFACES[this._surface] || SURFACES.tarmac;
    const bite = surf.squeal;
    if (bite > 0.4) {
      m.tone({ bus: 'environment', freq: 760 + s * 620, sweepTo: 240, duration: 0.16 + s * 0.18, gain: (0.05 + s * 0.13) * bite, type: 'sawtooth' });
      m.noiseBurst({ bus: 'environment', duration: 0.22, gain: 0.08 + s * 0.16, freq: 2400, q: 2.4 });
    } else {
      m.noiseBurst({ bus: 'environment', duration: 0.3 + s * 0.2, gain: 0.12 + s * 0.2, freq: 900, q: 0.7, pink: true });
    }
  }

  update(dt, reading, weather) {
    if (!this.built) return;
    const t = this.ctx.currentTime;
    const r = reading || {};
    const kph = Math.abs(r.speedKph || 0);
    const demand = clamp(r.throttle || 0, 0, 1);
    const surfKind = SURFACES[r.surface] ? r.surface : 'tarmac';
    const surf = SURFACES[surfKind];
    this._surface = surfKind;
    const grip = r.grip != null ? clamp(r.grip, 0, 1) : 1;
    const airborne = !!r.airborne;
    const swamped = !!r.swamped;
    const running = !r.crashed;
    this.running = running;

    this.shiftT = Math.max(0, this.shiftT - dt);
    this.shiftLock = Math.max(0, this.shiftLock - dt);
    let g = this.gear;
    let f = kph / GEAR_TOP_KPH[g];
    if (this.shiftLock > 0) {
    } else if (f > SHIFT_UP && g < GEAR_TOP_KPH.length - 1) {
      g += 1;
      this.shiftT = 0.3;
      this.shiftLock = 0.5;
    } else if (f < SHIFT_DOWN && g > 0) {
      g -= 1;
      this.shiftT = 0.22;
      this.shiftLock = 0.5;
      this.mixer.noiseBurst({ bus: 'engine', duration: 0.16, gain: 0.1, freq: 420, q: 1.1 });
    }
    this.gear = g;
    f = kph / GEAR_TOP_KPH[g];

    let targetRpm = lerp(IDLE_RPM, REDLINE_RPM, clamp(f, 0, 1.04));
    if (kph < 2) targetRpm = IDLE_RPM + demand * 1500; // slipping the clutch
    if (airborne) targetRpm = Math.max(targetRpm, IDLE_RPM + demand * 4200);
    const k = this.shiftT > 0 ? 8 : 3.2;
    this.rpm += (targetRpm - this.rpm) * clamp(dt * k, 0, 1);
    const rpm = this.rpm;
    const firingHz = clamp(rpm / 30, 10, 260);
    const smooth = this.shiftT > 0 ? 0.03 : 0.07;
    this.firing.frequency.setTargetAtTime(firingHz, t, smooth);
    this.firing2.frequency.setTargetAtTime(firingHz * 1.003, t, smooth);
    this.exhaust.frequency.setTargetAtTime(clamp(firingHz * 1.4, 80, 500), t, 0.1);
    this.whine.frequency.setTargetAtTime(clamp((rpm / 60) * 4.5, 40, 700), t, 0.08);
    this.whineFilter.frequency.setTargetAtTime(clamp((rpm / 60) * 4.5, 80, 900), t, 0.08);

    const revN = clamp((rpm - IDLE_RPM) / (REDLINE_RPM - IDLE_RPM), 0, 1);
    const load = clamp(demand * 0.7 + revN * 0.3, 0, 1);
    const inside = this.interior ? 0.75 : 1;
    const shiftDip = this.shiftT > 0 ? lerp(0.42, 1, 1 - this.shiftT / 0.3) : 1;
    const drown = swamped ? 0.35 : 1;

    this.out.gain.setTargetAtTime(running ? (0.2 + revN * 0.42 + load * 0.16) * inside * shiftDip * drown : 0, t, 0.06);
    this.intakeGain.gain.setTargetAtTime(running ? demand * (0.07 + revN * 0.2) : 0, t, 0.1);
    this.intakeFilter.frequency.setTargetAtTime(600 + revN * 1700, t, 0.15);
    this.whineGain.gain.setTargetAtTime(running ? 0.012 + revN * 0.03 : 0, t, 0.12);
    this.tone.frequency.setTargetAtTime(
      (this.interior ? 1100 : 2100) + revN * (this.interior ? 700 : 1900) * (swamped ? 0.3 : 1),
      t,
      0.15
    );

    const speedN = clamp(kph / 105, 0, 1);
    const rolling = !airborne && kph > 1;
    this.tyreGain.gain.setTargetAtTime(
      rolling ? (0.03 + Math.pow(speedN, 1.25) * surf.level) * (swamped ? 0.4 : 1) : 0,
      t,
      0.1
    );
    this.tyreBand.frequency.setTargetAtTime(surf.f + speedN * surf.span, t, 0.3);
    this.tyreBand.Q.setTargetAtTime(surf.q, t, 0.3);
    this.tyrePinkGain.gain.setTargetAtTime(surf.pink, t, 0.3);
    this.tyreWhiteGain.gain.setTargetAtTime(1 - surf.pink, t, 0.3);

    const slip = clamp(Math.max(r.slip || 0, r.slide || 0), 0, 1);
    const slipping = rolling ? slip : 0;
    this.squealGain.gain.setTargetAtTime(slipping * surf.squeal * grip * 0.13, t, 0.08);
    this.squeal.frequency.setTargetAtTime(560 + slipping * 720, t, 0.1);
    this.squeal2.frequency.setTargetAtTime(566 + slipping * 720, t, 0.1);
    this.squealBand.frequency.setTargetAtTime(800 + slipping * 1100, t, 0.1);
    this.scrabGain.gain.setTargetAtTime(slipping * (1 - surf.squeal) * 0.2 * (0.4 + speedN), t, 0.1);
    this.scrabFilter.frequency.setTargetAtTime(1200 + speedN * 1400, t, 0.15);

    const slide = r.slide || 0;
    if (slide - this._lastSlide > 0.22 && kph > 6) this.playChirp(clamp(slide, 0, 1));
    this._lastSlide = slide;

    const shock = r.shockFlash || 0;
    if (shock - (this._lastShock || 0) > 0.3) this.playThud(clamp(0.35 + kph / 60, 0.35, 1));
    this._lastShock = shock;

    this.budget.tick(dt);
    this._grit(t, speedN, surf, rolling);
  }

  playThud(strength = 0.6) {
    if (!this.built) return;
    const s = clamp(strength, 0.2, 1);
    const m = this.mixer;
    m.noiseBurst({ bus: 'environment', duration: 0.18 + s * 0.12, gain: 0.1 + s * 0.14, freq: 150, q: 0.9, pink: true, attack: 0.003 });
    m.tone({ bus: 'environment', freq: 95, sweepTo: 55, duration: 0.16, gain: 0.05 + s * 0.06, type: 'sine' });
  }

  _grit(t, speedN, surf, rolling) {
    if (!rolling || surf.grain <= 0 || speedN < 0.05) {
      this.grainAt = t + 0.5;
      return;
    }
    const rate = surf.grain * (1.5 + speedN * 14);
    if (this.grainAt < t - 0.5 || this.grainAt > t + 1.5) this.grainAt = t + 0.05;
    let guard = 0;
    while (this.grainAt < t + 0.2 && guard++ < 10) {
      if (!this.budget.take()) {
        this.grainAt = t + 0.25;
        break;
      }
      this.mixer.noiseBurst({
        bus: 'environment',
        when: this.grainAt,
        duration: 0.035 + Math.random() * 0.04,
        gain: 0.03 + Math.random() * 0.06 * speedN,
        type: 'bandpass',
        freq: 1800 + Math.random() * 3400,
        q: 3.5,
        attack: 0.002,
      });
      this.grainAt += (0.4 + Math.random() * 1.2) / rate;
    }
  }
}


const MAIN_RPM = 400;
const MAIN_BLADES = 4;
const TAIL_RATIO = 5.25;
const TAIL_BLADES = 2;
export const MAIN_BLADE_PASS_HZ = (MAIN_RPM / 60) * MAIN_BLADES;
export const TAIL_BLADE_PASS_HZ = ((MAIN_RPM * TAIL_RATIO) / 60) * TAIL_BLADES;

export class RotorSound {
  constructor(mixer) {
    this.mixer = mixer;
    this.built = false;
    this.interior = false;
    this.running = false;
    this.nr = 0;
    this.n1 = 0;
    this.slap = 0;
  }

  build() {
    const m = this.mixer;
    if (!m.ctx || this.built) return;
    const ctx = m.ctx;
    this.ctx = ctx;

    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.tone = ctx.createBiquadFilter();
    this.tone.type = 'lowpass';
    this.tone.frequency.value = 4200;
    this.tone.Q.value = 0.5;
    this.out.connect(this.tone);
    this.tone.connect(m.bus('engine'));

    this.bladeOsc = ctx.createOscillator();
    this.bladeOsc.type = 'sine';
    this.bladeOsc.frequency.value = MAIN_BLADE_PASS_HZ;

    this.softShape = ctx.createWaveShaper();
    this.softShape.curve = pulseCurve(0.34, 1.0);
    this.hardShape = ctx.createWaveShaper();
    this.hardShape.curve = pulseCurve(0.13, 2.4);
    this.bladeOsc.connect(this.softShape);
    this.bladeOsc.connect(this.hardShape);

    this.softDepth = ctx.createGain();
    this.softDepth.gain.value = 0.7;
    this.hardDepth = ctx.createGain();
    this.hardDepth.gain.value = 0;
    this.softShape.connect(this.softDepth);
    this.hardShape.connect(this.hardDepth);

    this.slapSrc = m.noiseSource(true);
    this.slapBand = ctx.createBiquadFilter();
    this.slapBand.type = 'bandpass';
    this.slapBand.frequency.value = 110;
    this.slapBand.Q.value = 1.1;
    this.slapSrc.connect(this.slapBand);

    this.softChop = ctx.createGain();
    this.softChop.gain.value = 0;
    this.hardChop = ctx.createGain();
    this.hardChop.gain.value = 0;
    this.slapBand.connect(this.softChop);
    this.slapBand.connect(this.hardChop);
    this.softDepth.connect(this.softChop.gain);
    this.hardDepth.connect(this.hardChop.gain);

    this.slapGain = ctx.createGain();
    this.slapGain.gain.value = 0;
    this.softChop.connect(this.slapGain);
    this.hardChop.connect(this.slapGain);
    this.slapGain.connect(this.out);

    this.thump = ctx.createOscillator();
    this.thump.type = 'sine';
    this.thump.frequency.value = MAIN_BLADE_PASS_HZ;
    this.thumpChop = ctx.createGain();
    this.thumpChop.gain.value = 0;
    this.thumpGain = ctx.createGain();
    this.thumpGain.gain.value = 0;
    this.thump.connect(this.thumpChop);
    this.hardDepth.connect(this.thumpChop.gain);
    this.softDepth.connect(this.thumpChop.gain);
    this.thumpChop.connect(this.thumpGain);
    this.thumpGain.connect(this.out);

    this.washSrc = m.noiseSource(true);
    this.washFilter = ctx.createBiquadFilter();
    this.washFilter.type = 'lowpass';
    this.washFilter.frequency.value = 700;
    this.washFilter.Q.value = 0.6;
    this.washFloor = ctx.createGain();
    this.washFloor.gain.value = 0.78;
    this.washChop = ctx.createGain();
    this.washChop.gain.value = 0;
    this.washGain = ctx.createGain();
    this.washGain.gain.value = 0;
    this.washSrc.connect(this.washFilter);
    this.washFilter.connect(this.washFloor);
    this.washFilter.connect(this.washChop);
    this.washFloor.connect(this.washGain);
    this.washChop.connect(this.washGain);
    this.washGain.connect(this.out);
    this.washDepth = ctx.createGain();
    this.washDepth.gain.value = 0.12;
    this.softShape.connect(this.washDepth);
    this.washDepth.connect(this.washChop.gain);

    this.tailOsc = ctx.createOscillator();
    this.tailOsc.type = 'sine';
    this.tailOsc.frequency.value = TAIL_BLADE_PASS_HZ;
    this.tailShape = ctx.createWaveShaper();
    this.tailShape.curve = pulseCurve(0.26, 1.5);
    this.tailDepth = ctx.createGain();
    this.tailDepth.gain.value = 1;
    this.tailOsc.connect(this.tailShape);
    this.tailShape.connect(this.tailDepth);

    this.tailSrc = m.noiseSource(false);
    this.tailBand = ctx.createBiquadFilter();
    this.tailBand.type = 'bandpass';
    this.tailBand.frequency.value = 1500;
    this.tailBand.Q.value = 1.6;
    this.tailChop = ctx.createGain();
    this.tailChop.gain.value = 0;
    this.tailGain = ctx.createGain();
    this.tailGain.gain.value = 0;
    this.tailSrc.connect(this.tailBand);
    this.tailBand.connect(this.tailChop);
    this.tailDepth.connect(this.tailChop.gain);
    this.tailChop.connect(this.tailGain);
    this.tailGain.connect(this.out);

    this.turbine = ctx.createOscillator();
    this.turbine.type = 'sawtooth';
    this.turbineBand = ctx.createBiquadFilter();
    this.turbineBand.type = 'bandpass';
    this.turbineBand.frequency.value = 2600;
    this.turbineBand.Q.value = 3.2;
    this.turbineGain = ctx.createGain();
    this.turbineGain.gain.value = 0;
    this.turbine.connect(this.turbineBand);
    this.turbineBand.connect(this.turbineGain);
    this.turbineGain.connect(this.out);

    this.coreSrc = m.noiseSource(true);
    this.coreFilter = ctx.createBiquadFilter();
    this.coreFilter.type = 'lowpass';
    this.coreFilter.frequency.value = 280;
    this.coreGain = ctx.createGain();
    this.coreGain.gain.value = 0;
    this.coreSrc.connect(this.coreFilter);
    this.coreFilter.connect(this.coreGain);
    this.coreGain.connect(this.out);

    for (const o of [this.bladeOsc, this.thump, this.tailOsc, this.turbine]) o.start();
    this.built = true;
  }

  setInterior(inside) {
    this.interior = inside;
    if (!this.built) return;
    this.tone.frequency.setTargetAtTime(inside ? 1600 : 4200, this.ctx.currentTime, 0.3);
  }

  playStart() {
    if (!this.built) return;
    const m = this.mixer;
    const t = this.ctx.currentTime;
    m.noiseBurst({ bus: 'engine', when: t + 0.3, duration: 0.12, gain: 0.14, freq: 900, q: 2.2, attack: 0.003 });
    m.noiseBurst({ bus: 'engine', when: t + 0.6, duration: 3.4, gain: 0.1, freq: 520, q: 0.8, attack: 1.4 });
  }

  playStop() {
    if (!this.built) return;
    const t = this.ctx.currentTime;
    this.turbineGain.gain.setTargetAtTime(0, t, 1.1);
    this.coreGain.gain.setTargetAtTime(0, t, 1.4);
  }

  _slapDrive(ac) {
    const coll = clamp(ac && ac.rpm != null ? ac.rpm : 0, 0, 1);
    const vs = ac ? ac.vs || 0 : 0;
    const v = ac ? ac.airspeed || 0 : 0;
    const down = clamp((-vs - 1.2) / 5, 0, 1) * clamp((v - 8) / 18, 0, 1);
    let bank = 0;
    if (ac) {
      if (typeof ac.bankAngleRad === 'function') bank = Math.abs(ac.bankAngleRad());
      else if (ac.bank != null) bank = Math.abs(ac.bank) > 3.2 ? Math.abs(ac.bank) / 57.2958 : Math.abs(ac.bank);
    }
    const turn = clamp(bank / 0.7, 0, 1);
    return clamp(coll * 0.55 + down * 0.5 + down * turn * 0.35, 0, 1);
  }

  update(dt, ac, weather) {
    if (!this.built || !ac) return;
    const t = this.ctx.currentTime;

    const coll = clamp(ac.rpm != null ? ac.rpm : 0, 0, 1);
    const powered = ac.engineOn !== false && (ac.fuel == null || ac.fuel > 0);

    const RR = ac.rotor;
    const nrKnown = RR && Number.isFinite(RR.nr);
    const nrTarget = nrKnown ? clamp(RR.nr, 0, 1.05) : powered ? 1 : 0.86;
    const nrRate = powered ? (this.nr < nrTarget ? 0.25 : 0.9) : nrKnown ? 0.9 : 0.22;
    this.nr += (nrTarget - this.nr) * clamp(dt * nrRate, 0, 1);
    if (!powered && this.nr < 0.05) this.nr = Math.max(0, this.nr - dt * 0.02);
    const nr = clamp(this.nr, 0, 1.05);
    const mainHz = RR && RR.bladePassHz > 0 ? RR.bladePassHz : MAIN_BLADE_PASS_HZ;

    const n1Target = powered ? 0.45 + coll * 0.55 : 0;
    this.n1 += (n1Target - this.n1) * clamp(dt * (n1Target > this.n1 ? 0.7 : 1.1), 0, 1);
    const n1 = this.n1;

    const turning = nr > 0.04;
    this.running = turning;

    const bladeHz = clamp(mainHz * nr * this.mixer.view.pitch, 0.4, 60);
    const tailHz = clamp(TAIL_BLADE_PASS_HZ * (mainHz / MAIN_BLADE_PASS_HZ) * nr * this.mixer.view.pitch, 1, 150);
    const smooth = 0.2;
    this.bladeOsc.frequency.setTargetAtTime(bladeHz, t, smooth);
    this.thump.frequency.setTargetAtTime(bladeHz, t, smooth);
    this.tailOsc.frequency.setTargetAtTime(tailHz, t, smooth);

    const want = this._slapDrive(ac);
    this.slap += (want - this.slap) * clamp(dt * 1.4, 0, 1);
    const slap = this.slap * clamp(nr * 1.2, 0, 1);
    const inside = this.interior ? 1.15 : 1; // louder inside, not quieter

    this.softDepth.gain.setTargetAtTime(lerp(0.78, 0.18, slap), t, 0.25);
    this.hardDepth.gain.setTargetAtTime(lerp(0.05, 0.82, slap), t, 0.25);
    this.slapGain.gain.setTargetAtTime(turning ? (0.16 + slap * 0.46) * inside : 0, t, 0.2);
    this.thumpGain.gain.setTargetAtTime(turning ? (0.05 + slap * 0.17) * inside : 0, t, 0.2);
    this.slapBand.frequency.setTargetAtTime(170 + slap * 300, t, 0.25);
    this.slapBand.Q.setTargetAtTime(1.1 + slap * 1.1, t, 0.25);

    this.washGain.gain.setTargetAtTime(turning ? (0.1 + coll * 0.3) * nr : 0, t, 0.2);
    this.washFilter.frequency.setTargetAtTime(500 + coll * 900 + clamp((ac.airspeed || 0) / 60, 0, 1) * 500, t, 0.25);
    this.washDepth.gain.setTargetAtTime(0.12 + slap * 0.1, t, 0.3);

    const pedal = ac.controls ? Math.abs(ac.controls.yaw || 0) : 0;
    this.tailGain.gain.setTargetAtTime(turning ? (0.05 + pedal * 0.1 + coll * 0.05) * nr : 0, t, 0.15);
    this.tailBand.frequency.setTargetAtTime(1300 + pedal * 900, t, 0.2);

    this.turbine.frequency.setTargetAtTime(lerp(340, 1180, Math.pow(n1, 1.2)), t, 0.4);
    this.turbineBand.frequency.setTargetAtTime(1800 + n1 * 2600, t, 0.4);
    this.turbineGain.gain.setTargetAtTime(n1 * 0.03 * (this.interior ? 0.4 : 1), t, 0.4);
    this.coreGain.gain.setTargetAtTime(powered ? 0.1 + n1 * 0.2 : 0, t, 0.5);
    this.coreFilter.frequency.setTargetAtTime(200 + n1 * 240, t, 0.4);

    this.out.gain.setTargetAtTime(turning ? (0.7 + nr * 0.85) * this.mixer.view.gain * this.mixer.view.synth : 0, t, 0.25);
    this.tone.frequency.setTargetAtTime(
      Math.min((this.interior ? 1400 : 3400) + coll * (this.interior ? 600 : 1600), this.mixer.view.cut),
      t,
      0.3
    );
  }
}


export class VehicleAudio {
  constructor(mixer) {
    this.mixer = mixer;
    this.boat = new DieselSound(mixer);
    this.car = new CarSound(mixer);
    this.rotor = new RotorSound(mixer);
    this.kind = null;
    this.interior = false;
  }

  ensure(kind) {
    const s = this[kind];
    if (!s) return null;
    if (!s.built) {
      s.build();
      s.setInterior(this.interior);
    }
    return s;
  }

  get active() {
    return this.kind ? this[this.kind] : null;
  }

  setKind(kind) {
    if (kind === this.kind) return;
    const prev = this.active;
    if (prev && prev.built) prev.playStop();
    this.kind = this[kind] ? kind : null;
    if (this.kind) this.ensure(this.kind);
  }

  setInterior(inside) {
    this.interior = !!inside;
    for (const k of ['boat', 'car', 'rotor']) if (this[k].built) this[k].setInterior(this.interior);
  }

  playStart() {
    const s = this.active;
    if (s && s.built) s.playStart();
  }

  playStop() {
    const s = this.active;
    if (s && s.built) s.playStop();
  }

  updateSurface(dt, reading, weather) {
    const kind = reading && reading.kind === 'car' ? 'car'
      : reading && reading.kind === 'boat' ? 'boat'
      : reading && reading.lever !== undefined ? 'boat'
      : 'car';
    this.setKind(kind);
    const s = this.ensure(kind);
    if (s) s.update(dt, reading, weather);
  }

  updateRotor(dt, ac, weather) {
    this.setKind('rotor');
    const s = this.ensure('rotor');
    if (s) s.update(dt, ac, weather);
  }

  stats() {
    return {
      kind: this.kind,
      built: { boat: this.boat.built, car: this.car.built, rotor: this.rotor.built },
      nodes: (this.boat.built ? 36 : 0) + (this.car.built ? 27 : 0) + (this.rotor.built ? 34 : 0),
      gear: this.car.gear + 1,
      rpm: Math.round(this.car.rpm),
      nr: Math.round(this.rotor.nr * 100) / 100,
      slap: Math.round(this.rotor.slap * 100) / 100,
      rev: Math.round(this.boat.rev * 100) / 100,
    };
  }
}

export const VEHICLE_SCENES = {

  'first-shout': {
    key: 'D', mode: 'dorian', rest: 0.45, base: 0.25, pulseOn: true, auto: 'ground', cap: 0.6,
    phases: { slip: 0.2, out: 0.35, alongside: 0.45, home: 0.3, berth: 0.15 },
    pulseOff: ['berth'],
    calm: { reg: 0.6, bright: 0.45, tension: 0.12, space: 0.55, pad: 0.88, bass: 0.42, bell: 0.36, pulse: 0.24, air: 0.34, tempo: 64, bellEvery: 9, chordEvery: 15 },
    peak: { reg: 0.6, bright: 0.62, tension: 0.2, space: 0.6, pad: 0.92, bass: 0.5, bell: 0.46, pulse: 0.4, air: 0.44, tempo: 64, bellEvery: 7, chordEvery: 12 },
  },

  'man-overboard': {
    key: 'E', mode: 'aeolian', rest: 0.4, base: 0.35, colour: [1], pulseOn: true,
    phases: { launch: 0.5, search: 0.18, recover: 0.6, home: 0.25 },
    pulseOff: ['search', 'home'],
    calm: { reg: 0.5, bright: 0.42, tension: 0.22, space: 0.6, pad: 0.85, bass: 0.5, bell: 0.3, pulse: 0.26, air: 0.4, tempo: 72, bellEvery: 11, chordEvery: 15 },
    peak: { reg: 0.45, bright: 0.66, tension: 0.5, space: 0.55, pad: 0.9, bass: 0.62, bell: 0.4, pulse: 0.46, air: 0.55, tempo: 72, bellEvery: 7, chordEvery: 10 },
  },

  'wren-aground': {
    key: 'A', mode: 'dorian', rest: 0.45, base: 0.25, auto: 'ground', cap: 0.6, drift: 0.06,
    phases: { launch: 0.3, out: 0.35, 'take-off': 0.55, home: 0.22 },
    calm: { reg: 0.65, bright: 0.44, tension: 0.12, space: 0.6, pad: 0.88, bass: 0.38, bell: 0.32, air: 0.38, bellEvery: 10, chordEvery: 16 },
    peak: { reg: 0.7, bright: 0.64, tension: 0.2, space: 0.62, pad: 0.92, bass: 0.46, bell: 0.44, air: 0.5, bellEvery: 7.5, chordEvery: 12 },
  },

  'night-shout': {
    key: 'F#', mode: 'aeolian', rest: 0.55, base: 0.25, colour: [6],
    phases: { launch: 0.35, out: 0.28, alongside: 0.45, home: 0.2 },
    calm: { reg: 0.35, bright: 0.3, tension: 0.18, space: 0.85, pad: 0.9, bass: 0.55, bell: 0.26, air: 0.36, bellEvery: 14, chordEvery: 19 },
    peak: { reg: 0.4, bright: 0.5, tension: 0.32, space: 0.8, pad: 0.94, bass: 0.6, bell: 0.36, air: 0.5, bellEvery: 10, chordEvery: 14 },
  },

  'in-the-gale': {
    key: 'D', mode: 'aeolian', rest: 0.35, base: 0.5, colour: [1], pinTension: 0.6,
    phases: { launch: 0.5, chase: 0.7, alongside: 0.8, home: 0.4 },
    calm: { reg: 0.4, bright: 0.4, tension: 0.4, space: 0.5, pad: 0.9, bass: 0.62, bell: 0.22, air: 0.6, bellEvery: 13, chordEvery: 16 },
    peak: { reg: 0.3, bright: 0.6, tension: 0.95, space: 0.45, pad: 0.95, bass: 0.75, bell: 0.28, air: 0.85, bellEvery: 10, chordEvery: 11 },
  },

  'long-tow': {
    key: 'C', mode: 'mixolydian', rest: 0.45, base: 0.25, pulseOn: true, walkingBass: true,
    phases: { out: 0.3, pass: 0.5, tow: 0.18, repass: 0.5, berth: 0.15 },
    pulseOff: ['berth'],
    calm: { reg: 0.55, bright: 0.42, tension: 0.12, space: 0.6, pad: 0.85, bass: 0.5, bell: 0.3, pulse: 0.2, air: 0.34, tempo: 52, bellEvery: 12, chordEvery: 18 },
    peak: { reg: 0.55, bright: 0.6, tension: 0.26, space: 0.55, pad: 0.9, bass: 0.6, bell: 0.4, pulse: 0.38, air: 0.46, tempo: 52, bellEvery: 8, chordEvery: 13 },
  },

  'boat-patrol': {
    key: 'G', mode: 'lydian', rest: 0.6, base: 0.15, auto: 'ground', cap: 0.34, drift: 0.07,
    calm: { reg: 0.85, bright: 0.4, tension: 0.08, space: 0.65, pad: 0.88, bass: 0.1, bell: 0.3, air: 0.42, bellEvery: 13, chordEvery: 18 },
    peak: { reg: 0.88, bright: 0.55, tension: 0.16, space: 0.66, pad: 0.92, bass: 0.2, bell: 0.38, air: 0.58, bellEvery: 10, chordEvery: 14 },
  },


  firstlight: {
    key: 'F', mode: 'ionian', rest: 0.5, base: 0.2,
    phases: { lift: 0.32, hold: 0.12, turn: 0.26, down: 0.22 },
    calm: { reg: 0.68, bright: 0.44, tension: 0.1, space: 0.55, pad: 0.88, bass: 0.3, bell: 0.32, air: 0.24, bellEvery: 10, chordEvery: 17 },
    peak: { reg: 0.72, bright: 0.58, tension: 0.16, space: 0.58, pad: 0.92, bass: 0.36, bell: 0.42, air: 0.32, bellEvery: 8, chordEvery: 13 },
  },

  covepickup: {
    key: 'G', mode: 'dorian', rest: 0.5, base: 0.25,
    phases: { out: 0.3, land: 0.2, wait: 0.12, home: 0.28 },
    calm: { reg: 0.7, bright: 0.42, tension: 0.12, space: 0.6, pad: 0.88, bass: 0.34, bell: 0.3, air: 0.3, bellEvery: 10, chordEvery: 16 },
    peak: { reg: 0.72, bright: 0.58, tension: 0.2, space: 0.6, pad: 0.92, bass: 0.42, bell: 0.4, air: 0.42, bellEvery: 8, chordEvery: 12 },
  },

  overboard: {
    key: 'D', mode: 'aeolian', rest: 0.35, base: 0.35, pulseOn: true, colour: [6],
    phases: { out: 0.42, winch: 0.55, home: 0.25 },
    pulseOff: ['home'],
    calm: { reg: 0.5, bright: 0.44, tension: 0.24, space: 0.55, pad: 0.86, bass: 0.5, bell: 0.3, pulse: 0.26, air: 0.42, tempo: 72, bellEvery: 10, chordEvery: 14 },
    peak: { reg: 0.45, bright: 0.66, tension: 0.48, space: 0.5, pad: 0.9, bass: 0.6, bell: 0.38, pulse: 0.42, air: 0.58, tempo: 72, bellEvery: 7, chordEvery: 10 },
  },

  stackrescue: {
    key: 'B', mode: 'phrygian', rest: 0.35, base: 0.45, colour: [1, 6], pinTension: 0.7,
    phases: { out: 0.4, winch: 0.75, home: 0.3 },
    calm: { reg: 0.42, bright: 0.4, tension: 0.35, space: 0.5, pad: 0.88, bass: 0.55, bell: 0.24, air: 0.45, bellEvery: 12, chordEvery: 16 },
    peak: { reg: 0.36, bright: 0.6, tension: 1, space: 0.45, pad: 0.94, bass: 0.68, bell: 0.3, air: 0.68, bellEvery: 9, chordEvery: 11 },
  },

  nightdeck: {
    key: 'Eb', mode: 'aeolian', rest: 0.5, base: 0.3, colour: [1], drift: 0.07,
    phases: { out: 0.35, land: 0.55, wait: 0.15, home: 0.25 },
    calm: { reg: 0.34, bright: 0.3, tension: 0.24, space: 0.8, pad: 0.9, bass: 0.56, bell: 0.24, air: 0.36, bellEvery: 13, chordEvery: 18 },
    peak: { reg: 0.3, bright: 0.52, tension: 0.45, space: 0.75, pad: 0.94, bass: 0.66, bell: 0.32, air: 0.52, bellEvery: 9, chordEvery: 13 },
  },

  lastlight: {
    key: 'A', mode: 'phrygian', rest: 0.3, base: 0.45, pulseOn: true, colour: [1],
    phases: { choose: 0.5, first: 0.45, drop: 0.3, second: 0.6, finish: 0.2 },
    pulseOff: ['finish'],
    calm: { reg: 0.45, bright: 0.4, tension: 0.3, space: 0.55, pad: 0.88, bass: 0.55, bell: 0.28, pulse: 0.3, air: 0.4, tempo: 60, bellEvery: 10, chordEvery: 14 },
    peak: { reg: 0.4, bright: 0.62, tension: 0.6, space: 0.5, pad: 0.92, bass: 0.66, bell: 0.36, pulse: 0.5, air: 0.56, tempo: 60, bellEvery: 7, chordEvery: 10 },
  },

  oncall: {
    key: 'Bb', mode: 'mixolydian', rest: 0.6, base: 0.12, auto: 'flight', cap: 0.36, drift: 0.06,
    phases: { patrol: 0.15 },
    calm: { reg: 0.75, bright: 0.4, tension: 0.1, space: 0.75, pad: 0.88, bass: 0.28, bell: 0.28, air: 0.3, bellEvery: 12, chordEvery: 18 },
    peak: { reg: 0.7, bright: 0.6, tension: 0.26, space: 0.7, pad: 0.92, bass: 0.4, bell: 0.38, air: 0.44, bellEvery: 8.5, chordEvery: 13 },
  },

  helifree: {
    key: 'Bb', mode: 'lydian', rest: 0.65, base: 0.1, auto: 'flight', cap: 0.34, drift: 0.07,
    calm: { reg: 0.82, bright: 0.38, tension: 0.08, space: 0.85, pad: 0.88, bass: 0.22, bell: 0.28, air: 0.26, bellEvery: 13, chordEvery: 19 },
    peak: { reg: 0.78, bright: 0.58, tension: 0.24, space: 0.8, pad: 0.92, bass: 0.34, bell: 0.36, air: 0.4, bellEvery: 9, chordEvery: 14 },
  },
};

export const CAR_PHASES = {
  pickup: 0.18, road: 0.35, drop: 0.5,
  collect: 0.18, run: 0.38, deliver: 0.5,
  away: 0.25, mid: 0.35, far: 0.45, light: 0.55,
  climb: 0.4, descend: 0.55,
  track: 0.5, unload: 0.3,
  out: 0.3, back: 0.22,
};
