/**
 * The sea you can hear: surf on the shore, water against a hull.
 *
 * Two voices into the environment bus, through one low-pass (the air's and the
 * cockpit's) and one panner (the surf sits towards the water):
 *
 *   SURF     a recording of waves on a beach (slot `loop.surf`) when there is
 *            one, and under it, or alone when there is not, the synth: pink
 *            noise through a low-pass that opens as each wave breaks, a hiss
 *            of foam on the break, a low roar that never stops. Its level
 *            follows ./maths.js swell(): two wave trains in sets, never a beat.
 *   LAPPING  ripples against a pontoon (slot `loop.lapping`), or the synth: a
 *            narrow band of noise in uneven slaps a second or two apart.
 *
 * A slot with no file (no manifest, a failed fetch, an iPad out of decode
 * room) leaves its synth in charge, as every other recorded slot does. The
 * recordings are lazy: asked for when the level first rises, let go when the
 * sea has been silent a while. Nothing is built while the game is muted, and
 * the whole group is off the graph while it is silent (an unconnected node is
 * not computed).
 */
import { seaMix, swell, sets, lap, LEVEL, SYNTH_UNDER } from './maths.js';

/** Seconds of silence before a recording is let go and the group comes off the graph. */
const LET_GO = 6;

export class Sea {
  constructor(mixer) {
    this.mixer = mixer;
    this.built = false;
    this.plugged = false;
    this.t = 0;
    this.quietFor = 0;
    this.mix = { surf: 0, lap: 0, cut: 9000, rough: 0, pan: 0 };
    /** slot -> { src, g } while its recording plays. */
    this.rec = {};
    /** param -> the value it was last sent towards. */
    this.aim = new WeakMap();
    /** What it is set to this frame, for the checks. */
    this.now = { surf: 0, lap: 0, recSurf: 0, recLap: 0, cut: 9000, pan: 0, swell: 0 };
  }

  build() {
    const m = this.mixer;
    if (!m.ctx || this.built) return;
    const ctx = (this.ctx = m.ctx);
    const gain = (v = 0) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const filter = (type, f, q) => {
      const b = ctx.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      return b;
    };
    this.room = filter('lowpass', 9000, 0.5);
    this.pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    this.out = gain(1);
    this.room.connect(this.pan || this.out);
    if (this.pan) this.pan.connect(this.out);

    // The wave itself: brighter as it breaks, darker as it runs back.
    this.surfLp = filter('lowpass', 1400, 0.4);
    this.surfGain = gain();
    // (Pink noise is all bottom: without this the surf is a rumble, and a recorded beach has little under 100 Hz.)
    const surfHp = filter('highpass', 170, 0.5);
    m.noiseSource(true).connect(surfHp);
    surfHp.connect(this.surfLp);
    this.surfLp.connect(this.surfGain);
    this.surfGain.connect(this.room);
    // Foam: only on the break.
    this.fizzBp = filter('bandpass', 3000, 0.5);
    this.fizzGain = gain();
    m.noiseSource(false).connect(this.fizzBp);
    this.fizzBp.connect(this.fizzGain);
    this.fizzGain.connect(this.room);
    // The sea beyond the break: a low roar that holds between waves.
    this.roarLp = filter('lowpass', 240, 0.5);
    this.roarGain = gain();
    m.noiseSource(true).connect(this.roarLp);
    this.roarLp.connect(this.roarGain);
    this.roarGain.connect(this.room);
    // Against the hull.
    this.lapBp = filter('bandpass', 640, 0.9);
    this.lapGain = gain();
    m.noiseSource(true).connect(this.lapBp);
    this.lapBp.connect(this.lapGain);
    this.lapGain.connect(this.room);

    this.gains = [this.surfGain, this.fizzGain, this.roarGain, this.lapGain];
    this.built = true;
  }

  _plug(on) {
    if (on === this.plugged || !this.built) return;
    this.plugged = on;
    try {
      if (on) this.out.connect(this.mixer.bus('environment'));
      else this.out.disconnect();
    } catch (e) {
      /* was not connected */
    }
  }

  /** A slot's recording, playing: null while there is none (not fetched yet, no file, no room). */
  _recorded(slot) {
    const have = this.rec[slot];
    if (have) return have;
    const s = this.mixer.samples;
    if (!s || !s.want(slot)) return null;
    const def = s.slots.get(slot);
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = def.buffers[0];
    src.loop = true;
    const a = def.start || 0;
    const b = def.end || src.buffer.duration;
    src.loopStart = a;
    src.loopEnd = b;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(g);
    g.connect(this.room);
    // A random point in the loop: two flights do not start on the same wave.
    src.start(this.mixer.time, a + Math.random() * Math.max(0, b - a));
    return (this.rec[slot] = { src, g, base: def.gain == null ? 1 : def.gain });
  }

  _letGo(slot) {
    const v = this.rec[slot];
    if (!v) return;
    try {
      v.src.stop();
    } catch (e) {
      /* never started */
    }
    v.g.disconnect();
    delete this.rec[slot];
    const s = this.mixer.samples;
    if (s) s.drop(slot);
  }

  /** A glide to `v`, unless that is where the param is already headed (a silent voice costs nothing). */
  _to(param, v, t, tau) {
    const was = this.aim.get(param);
    if (was !== undefined && Math.abs(v - was) <= 1e-4 * Math.max(1, Math.abs(was))) return;
    this.aim.set(param, v);
    param.setTargetAtTime(v, t, tau);
  }

  /** A flight with sound on, about twenty times a second (the swell is slow). `ear`: ./maths.js seaMix. */
  update(dt, ear) {
    if (!this.built) return;
    this.t += dt;
    this.hushed = false;
    const mix = seaMix(ear, this.mix);
    const n = this.now;
    const live = mix.surf > 0 || mix.lap > 0;
    this.quietFor = live ? 0 : this.quietFor + dt;
    // Silent and off the graph (inland, up high): nothing to do. Silent for a while: off the graph, the recordings let go.
    if (!live && (!this.plugged || this.quietFor > LET_GO)) {
      if (this.plugged) {
        this._plug(false);
        this._letGo('loop.surf');
        this._letGo('loop.lapping');
      }
      n.surf = n.lap = n.recSurf = n.recLap = 0;
      return;
    }
    this._plug(true);
    const t = this.ctx.currentTime;
    const tt = this.t;
    const w = swell(tt, mix.rough);
    n.swell = w;

    /* Surf. */
    const recS = mix.surf > 0 ? this._recorded('loop.surf') : this.rec['loop.surf'];
    const under = recS ? SYNTH_UNDER : 1;
    const surf = mix.surf * LEVEL.surf * under;
    n.surf = surf * w;
    this._to(this.surfGain.gain, surf * w, t, 0.25);
    if (mix.surf > 0) this._to(this.surfLp.frequency, 1300 + 3600 * w * w * (0.8 + 0.4 * mix.rough), t, 0.3);
    this._to(this.fizzGain.gain, surf * 0.1 * w * w, t, 0.2);
    this._to(this.roarGain.gain, mix.surf * LEVEL.surf * (recS ? 0.25 : 1) * (0.1 + 0.1 * mix.rough), t, 0.6);
    if (recS) {
      // The recording has its own waves; the sets and a slow drift of its speed keep its 12 s from being a beat.
      n.recSurf = mix.surf * LEVEL.recSurf * (0.72 + 0.28 * sets(tt)) * recS.base;
      this._to(recS.g.gain, n.recSurf, t, mix.surf > 0 ? 0.8 : 0.3);
      if (mix.surf > 0) this._to(recS.src.playbackRate, 1 + 0.035 * Math.sin(tt / 23) + 0.05 * mix.rough, t, 0.5);
    } else n.recSurf = 0;

    /* Lapping. */
    const recL = mix.lap > 0 ? this._recorded('loop.lapping') : this.rec['loop.lapping'];
    n.lap = mix.lap * LEVEL.lap * (recL ? SYNTH_UNDER : 1) * lap(tt, mix.rough);
    this._to(this.lapGain.gain, n.lap, t, 0.07);
    if (mix.lap > 0) this._to(this.lapBp.frequency, 520 + 260 * Math.sin(tt * 0.9) + 200 * mix.rough, t, 0.2);
    if (recL) {
      n.recLap = mix.lap * LEVEL.recLap * recL.base;
      this._to(recL.g.gain, n.recLap, t, mix.lap > 0 ? 0.6 : 0.3);
      if (mix.lap > 0) this._to(recL.src.playbackRate, 1 + 0.03 * Math.sin(tt / 17) + 0.06 * mix.rough, t, 0.5);
    } else n.recLap = 0;

    n.cut = mix.cut;
    n.pan = mix.pan;
    this._to(this.room.frequency, mix.cut, t, 0.3);
    if (this.pan) this._to(this.pan.pan, mix.pan, t, 0.4);
  }

  /** To nothing inside a quarter of a second: the menus, the debrief, sound switched off. Once, not every frame. */
  silence() {
    if (!this.built || this.hushed) return;
    this.hushed = true;
    const t = this.ctx.currentTime;
    for (const g of [...this.gains, ...Object.values(this.rec).map((v) => v.g)]) {
      try {
        g.gain.cancelScheduledValues(t);
        g.gain.setValueAtTime(Math.max(0, g.gain.value), t);
        g.gain.linearRampToValueAtTime(0, t + 0.25);
      } catch (e) {
        g.gain.value = 0;
      }
    }
    this.aim = new WeakMap();
    const n = this.now;
    n.surf = n.lap = n.recSurf = n.recLap = 0;
    this.quietFor = 0;
  }

  /** Sound off: silent and off the graph, the recordings let go. */
  park() {
    if (!this.built || !this.plugged) return;
    this.silence();
    this._plug(false);
    this._letGo('loop.surf');
    this._letGo('loop.lapping');
  }

  /** What is sounding, as numbers, for the checks. */
  levels() {
    const n = this.now;
    const r = (x) => +x.toFixed(4);
    return { surf: r(n.surf), lap: r(n.lap), recSurf: r(n.recSurf), recLap: r(n.recLap), cut: Math.round(n.cut), pan: r(n.pan), swell: r(n.swell), plugged: this.plugged, recorded: Object.keys(this.rec) };
  }
}
