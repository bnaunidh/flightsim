/**
 * Audio mixer.
 *
 * All sound in this simulator is synthesised live with the Web Audio API —
 * there are no audio files to download, so the game sounds exactly the same
 * offline as it does online, and every sample is original to the project.
 *
 * Five independent buses (engine, environment, ATC, alerts, music) hang off a
 * master gain, matching the five sliders in the settings screen.
 */

export const BUSES = ['engine', 'environment', 'atc', 'alerts', 'music'];

/*
 * One glide per parameter per instant.
 *
 * Every voice glides its gains and filters to a new target each frame with
 * setTargetAtTime(value, now, tau). While the audio clock runs that is one
 * event per param per frame and the old ones retire as time passes. When the
 * clock stalls and the game does not — a browser that suspends audio (an iPad
 * on a call, a tab coming back), or the self-test stepping the game far faster
 * than real time — every frame stacks another event at the SAME instant, the
 * param's timeline grows without end and each new call costs more than the
 * last: measured, the boat's frame time climbed from 0.2 ms to over 1 ms in
 * forty seconds of sim and kept going. A second target at the same instant
 * now replaces the first instead of queueing behind it.
 */
if (typeof AudioParam !== 'undefined' && AudioParam.prototype && !AudioParam.prototype.__oneGlidePerInstant) {
  const P = AudioParam.prototype;
  const glide = P.setTargetAtTime;
  const lastAt = new WeakMap();
  P.setTargetAtTime = function (value, startTime, tau) {
    if (lastAt.get(this) === startTime) {
      try {
        this.cancelScheduledValues(startTime);
      } catch (e) {
        /* a param that refuses is left as it was */
      }
    }
    lastAt.set(this, startTime);
    return glide.call(this, value, startTime, tau);
  };
  P.__oneGlidePerInstant = true;
}

/* Sound off: the context sleeps; one-shots asked for meanwhile are dropped, beds resume on wake. */
// (AudioBufferSourceNode has a start() of its own, so each prototype that does is wrapped.)
const ASN = typeof AudioScheduledSourceNode !== 'undefined' ? AudioScheduledSourceNode : null;
const stop = ASN && ASN.prototype.stop;
for (const C of ASN ? [ASN, globalThis.AudioBufferSourceNode] : []) {
  const P = C && C.prototype;
  const own = (k) => !!P && Object.prototype.hasOwnProperty.call(P, k);
  if (!P || own('__dropWhileAsleep')) continue;
  const start = P.start;
  if (own('start')) {
    P.start = function (...a) {
      const r = start.apply(this, a);
      if (this.context && this.context.__asleep) {
        this.__asleepStart = true;
        if (this.buffer !== undefined && !this.loop) {
          try {
            stop.call(this, 0);
          } catch (e) {
            /* already stopped */
          }
        }
      }
      return r;
    };
  }
  if (own('stop')) {
    P.stop = function (...a) {
      if (this.__asleepStart && this.context && this.context.__asleep) {
        try {
          return stop.call(this, 0);
        } catch (e) {
          return undefined;
        }
      }
      return stop.apply(this, a);
    };
  }
  P.__dropWhileAsleep = true;
}

export class AudioMixer {
  constructor() {
    this.ctx = null;
    this.buses = {};
    this.volumes = { master: 0.85, engine: 0.8, environment: 0.7, atc: 0.85, alerts: 0.9, music: 0.35 };
    this.muted = false;
    this._noise = null;
    this._pink = null;
    this.ready = false;
    this.failed = false;
    /** Where the listener is, set by features/flight-sound.js: level, doppler ratio, air's top-end cut (Hz). */
    this.view = { gain: 1, pitch: 1, cut: 20000, synth: 1 };
    /** The recorded sounds (features/sound-samples.js), when there are any. */
    this.samples = null;
    this._shots = 0;
  }

  /** Play the recording for a slot, if one is loaded. False: the caller synthesises it as usual. */
  sampled(slot, opts) {
    return !!(this.samples && this.samples.play(slot, opts));
  }

  /** A clock that is not running: a one-shot would queue on it and all of them go off together on resume. */
  get frozen() {
    return !this.lab && this.ctx.state !== 'running';
  }

  /**
   * Make the context now, without a gesture, so the first key press does not
   * pay for it: a browser lets an AudioContext be made at any time, it just
   * stays suspended until ensure() resumes it from a gesture. Measured 100
   * to 155 ms on the first press of a key (the Tomm1z profile). Harmless
   * when it cannot: ensure() makes it later as before.
   */
  prewarm() {
    if (this.ctx || this.failed) return !!this.ctx;
    try {
      this._build();
      return !!this.ctx;
    } catch (err) {
      this.ctx = null;
      return false;
    }
  }

  _build() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      this.failed = true;
      return;
    }
    this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volumes.master;
    // A gentle limiter keeps layered synthesis from clipping.
    this.limiter = this.ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -8;
    this.limiter.knee.value = 6;
    this.limiter.ratio.value = 9;
    this.limiter.attack.value = 0.004;
    this.limiter.release.value = 0.16;
    // Nothing below 32 Hz: no speaker here plays it, and it spent the limiter.
    this.subs = this.ctx.createBiquadFilter();
    this.subs.type = 'highpass';
    this.subs.frequency.value = 32;
    this.subs.Q.value = 0.5;
    // The limiter is a compressor and lets peaks by (+0.1 dBFS measured with
    // everything at once). A waveshaper's output cannot leave its curve, so
    // this is the actual ceiling: straight to 0.8, rounding off to 0.98.
    this.ceiling = this.ctx.createWaveShaper();
    const n = 2049;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      const a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < 0.8 ? a : 0.8 + 0.18 * Math.sin(((a - 0.8) / 0.2) * Math.PI * 0.5));
    }
    this.ceiling.curve = curve;
    this.master.connect(this.subs);
    this.subs.connect(this.limiter);
    this.limiter.connect(this.ceiling);
    this.ceiling.connect(this.ctx.destination);
    // The flight's own beds (engine, environment) come up through one more
    // stage, so a new flight fades in over a couple of seconds (fadeIn)
    // instead of starting at full level: the calm-sound rule.
    this.beds = this.ctx.createGain();
    this.beds.connect(this.master);
    for (const b of BUSES) {
      const g = this.ctx.createGain();
      g.gain.value = this.volumes[b];
      g.connect(b === 'engine' || b === 'environment' ? this.beds : this.master);
      this.buses[b] = g;
    }
    this.ready = true;
  }

  /** Create (or resume) the context. Must be called from a user gesture. */
  async ensure() {
    if (this.failed) return false;
    try {
      if (!this.ctx) {
        this._build();
        if (this.failed) return false;
      }
      // Not awaited for ever: outside a gesture this promise may never settle
      // (a touch's pointerdown is not one), and everything built here works on
      // a sleeping context. The next gesture wakes it (resume()).
      if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 150))]);
      return true;
    } catch (err) {
      console.warn('Audio unavailable:', err);
      this.failed = true;
      return false;
    }
  }

  get time() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  bus(name) {
    return this.buses[name] || this.master;
  }

  /**
   * Switch a whole source on or off, keeping whatever volume it had.
   *
   * Separate from the slider on purpose: turning the ATC down to zero and
   * forgetting is not the same as switching the radio off, and only one of
   * those is obvious to undo.
   */
  setBusEnabled(name, on) {
    this.off = this.off || {};
    this.off[name] = !on;
    // Re-apply through the same path, so the switch and the slider can never
    // disagree about what the gain ought to be.
    this.setVolume(name, this.volumes[name] != null ? this.volumes[name] : 1);
  }

  busEnabled(name) {
    return !(this.off && this.off[name]);
  }

  setVolume(name, value) {
    this.volumes[name] = value;
    if (!this.ctx) return;
    const gain = this.busEnabled(name) ? value : 0;
    if (name === 'master') {
      this.master.gain.setTargetAtTime(this.muted ? 0 : gain, this.time, 0.05);
    } else if (this.buses[name]) {
      this.buses[name].gain.setTargetAtTime(gain, this.time, 0.05);
    }
  }

  setMuted(m) {
    this.muted = m;
    // Off at once; back on over about a second, never a blast.
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volumes.master, this.time, m ? 0.04 : 0.3);
    if (m) this.sleep();
    else this.wake();
  }

  sleep() {
    if (!this.ctx || this.lab) return;
    this.ctx.__asleep = true;
    if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
  }

  /** Sound on: the context runs, unless the game holds it (suspend(): the pause card, a hidden tab). */
  wake() {
    if (!this.ctx || this.lab) return;
    this.ctx.__asleep = false;
    if (!this.held && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {});
  }

  /** The engine and environment beds from silence over `seconds` (a new flight). */
  fadeIn(seconds = 2.5) {
    if (!this.ctx || !this.beds) return;
    const g = this.beds.gain;
    const t = this.time;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0, t);
    g.linearRampToValueAtTime(1, t + seconds);
  }

  /**
   * A slow random wander, for an oscillator's detune: `cents` of it, moving
   * at about `hz`. A machine that holds one pitch dead still sounds like a
   * test tone (and a test tone in the dark is the "horror" cue); a real
   * engine's speed and a real fan's never stand quite still. Already started.
   */
  drift(cents = 6, hz = 2.5) {
    const src = this.noiseSource(true);
    src.playbackRate.value = 0.25; // the 3 s buffer repeats every 12 s, slower than anyone notices
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = hz;
    lp.Q.value = -3.0103;
    const g = this.ctx.createGain();
    g.gain.value = cents / 0.07; // the filtered pink noise is about 0.07 RMS
    src.connect(lp);
    lp.connect(g);
    return g;
  }

  /** Shared white-noise buffer (2 s, looped). */
  noiseBuffer() {
    if (!this._noise) {
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._noise = buf;
    }
    return this._noise;
  }

  /** Pink-ish noise (Voss-McCartney): better for wind and rain than white. */
  pinkBuffer() {
    if (!this._pink) {
      const len = this.ctx.sampleRate * 3;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      // A run past the end, crossfaded over the start, so the loop joins with no click.
      const fade = 2048;
      const tail = new Float32Array(fade);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len + fade; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856;
        b4 = 0.55 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.016898;
        const v = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
        if (i < len) d[i] = v;
        else tail[i - len] = v;
      }
      for (let i = 0; i < fade; i++) d[i] = d[i] * (i / fade) + tail[i] * (1 - i / fade);
      this._pink = buf;
    }
    return this._pink;
  }

  /**
   * Looping noise source, already started.
   *
   * Every layer in the game — slipstream, rain, tyres, cabin, prop, jet core,
   * radio static — draws on the same two cached buffers, and they all used to
   * start at offset zero in the same tick. That put the whole world in
   * lockstep: the identical two- and three-second stretch of noise played in
   * every layer at once, which the ear hears as a loop rather than as weather.
   * Starting each source at a random point in the buffer decorrelates them, and
   * costs nothing.
   */
  noiseSource(pink = false) {
    const src = this.ctx.createBufferSource();
    src.buffer = pink ? this.pinkBuffer() : this.noiseBuffer();
    src.loop = true;
    src.start(this.time, Math.random() * src.buffer.duration);
    return src;
  }

  /**
   * One-shot noise burst with an envelope; returns the gain node.
   *
   * `when` is an absolute time on the audio clock. It exists because callers
   * that want a run of bursts a fixed distance apart — the starter catching,
   * for one — had no way to say so and ended up firing everything on the same
   * tick. Left out, the burst plays now, as it always did. Times already in
   * the past are pulled up to now, since the Web Audio clock will not accept a
   * ramp scheduled behind itself.
   */
  noiseBurst({ bus = 'environment', duration = 0.3, gain = 0.5, type = 'bandpass', freq = 1200, q = 1, attack = 0.005, pink = false, when = null } = {}) {
    if (!this.ctx || this.frozen || this._shots >= 24) return null;
    const src = this.ctx.createBufferSource();
    this._shot(src);
    src.buffer = pink ? this.pinkBuffer() : this.noiseBuffer();
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = this.ctx.createGain();
    const t = when == null ? this.time : Math.max(when, this.time);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.bus(bus));
    // Same decorrelation as noiseSource: without an offset, every burst is the
    // identical slice of the cached buffer and repeated hits sound like one
    // sample being retriggered.
    src.start(t, Math.random() * src.buffer.duration);
    src.stop(t + duration + 0.05);
    return { gain: g, filter, src };
  }

  /** Simple synth tone with an envelope — used for beeps and chimes. */
  tone({ bus = 'alerts', freq = 880, duration = 0.2, gain = 0.25, type = 'sine', attack = 0.005, detune = 0, sweepTo = null, when = null } = {}) {
    if (!this.ctx || this.frozen || this._shots >= 24) return null;
    const osc = this.ctx.createOscillator();
    this._shot(osc);
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    const g = this.ctx.createGain();
    const t = when == null ? this.time : Math.max(when, this.time);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    if (sweepTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), t + duration);
    osc.connect(g);
    g.connect(this.bus(bus));
    osc.start(t);
    osc.stop(t + duration + 0.05);
    return { osc, gain: g };
  }

  /** The one-shot voice cap: a pile-up drops the newest, not the frame rate. */
  _shot(node) {
    this._shots++;
    node.onended = () => this._shots--;
  }

  /** Waveshaper curve for gentle analogue-style distortion. */
  distortionCurve(amount = 12) {
    const n = 1024;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = ((1 + amount) * x) / (1 + amount * Math.abs(x));
    }
    return curve;
  }

  suspend() {
    this.held = true;
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  /** From a gesture, or back from another tab. iOS parks a context as 'interrupted', not 'suspended'. Sound off: asleep. */
  resume() {
    this.held = false;
    if (this.muted) {
      this.sleep();
      return;
    }
    if (this.ctx) this.ctx.__asleep = false;
    if (this.ctx && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {});
  }
}
