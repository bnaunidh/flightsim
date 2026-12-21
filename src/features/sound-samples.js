/**
 * Recorded sounds, where there are any.
 *
 * Every sound in the game is synthesised until a recording is added:
 * assets/sounds/manifest.json names a file per slot, and a slot with no file
 * is simply not here, so mixer.sampled() answers false and the caller plays
 * its own synth. A file that fails to fetch or decode (an old iPad that will
 * not take AAC, a dropped connection) only leaves its slot synthesised.
 *
 * Two kinds of slot:
 *   eager   the one-shots and the cabin, fetched once a flight with sound on
 *           is a few seconds old, one at a time, in manifest order;
 *   lazy    ("lazy": true) the engine and weather beds, fetched when they are
 *           wanted (want()) and let go when they are not (drop()): a flight
 *           in the Skylark never decodes the 747's engines, and a dry day
 *           never decodes the rain.
 * Never on the first-load path. The service worker caches each file the
 * first time, by its normal rule.
 *
 * Decoded audio is what costs an iPad its memory, about 176 KB a second, so
 * no more than MAX_SECONDS of it is held at once (a weak device gets half);
 * past that a slot stays synthesised. Two slots naming one file share one
 * decoded copy. Every fetch counts towards MAX_TOTAL, once per file.
 */

export const MAX_FILE = 200 * 1024;
// 600 KB until the sea (v83.14): its two loops are longer than an engine's (a wave takes seconds), 126 KB between them.
export const MAX_TOTAL = 720 * 1024;
export const MAX_SECONDS = 40;
const MAX_VOICES = 6;
/** How long a lazy slot that would not load waits before it is tried again. */
export const RETRY_MS = 20000;

export class SoundSamples {
  constructor(mixer, base = 'assets/sounds/') {
    this.mixer = mixer;
    this.base = base;
    /** slot -> its manifest entry plus `buffers`, once loaded. */
    this.slots = new Map();
    /** slot -> manifest entry, loaded or not. */
    this.defs = new Map();
    /** file -> { buf, bytes, users:Set } */
    this.files = new Map();
    this.fetched = new Set();
    this.pending = new Map();
    /** slot -> when it may be asked for again (ms since 1970). */
    this.refused = new Map();
    this.loaded = false;
    this.loading = null;
    this.bytes = 0;
    this.seconds = 0;
    this.limitSeconds = MAX_SECONDS;
    this.voices = 0;
    this.loops = new Map();
    this.skipped = [];
  }

  /** Fetch the manifest and its eager slots. Once; never throws. */
  load({ manifest = null, limitSeconds = MAX_SECONDS } = {}) {
    if (!this.loading) this.loading = this._load(manifest, limitSeconds).catch(() => {}).then(() => (this.loaded = true));
    return this.loading;
  }

  async _load(manifest, limitSeconds) {
    this.limitSeconds = limitSeconds;
    const m = manifest || (await fetch(`${this.base}manifest.json`).then((r) => (r.ok ? r.json() : null)));
    const slots = (m && m.slots) || {};
    for (const slot of Object.keys(slots)) this.defs.set(slot, slots[slot]);
    for (const slot of Object.keys(slots)) if (!slots[slot].lazy) await this._slot(slot);
  }

  /** Load one slot's files; true when it has at least one. */
  async _slot(slot) {
    const def = this.defs.get(slot);
    if (!def) return false;
    if (this.slots.has(slot)) return true;
    const buffers = [];
    for (const file of [].concat(def.file || [])) {
      try {
        const buf = await this._fetch(file, slot);
        if (buf) buffers.push(buf);
      } catch (e) {
        this.skipped.push(file); // a bad file leaves the synth in charge
      }
    }
    if (buffers.length) this.slots.set(slot, { ...def, buffers, slot });
    return buffers.length > 0;
  }

  async _fetch(file, slot) {
    const have = this.files.get(file);
    if (have) {
      have.users.add(slot);
      return have.buf;
    }
    const url = /^(blob:|data:|https?:)/.test(file) ? file : this.base + file;
    const res = await fetch(url);
    if (!res.ok) throw new Error(res.status);
    const bytes = await res.arrayBuffer();
    // Read before decoding: decodeAudioData detaches the buffer, and its length reads 0 after
    // (so the 600 KB budget was never counting anything).
    const size = bytes.byteLength;
    const fresh = !this.fetched.has(file);
    if (size > MAX_FILE || (fresh && this.bytes + size > MAX_TOTAL)) {
      this.skipped.push(file);
      return null;
    }
    const buf = await this.mixer.ctx.decodeAudioData(bytes);
    if (this.seconds + buf.duration > this.limitSeconds) {
      this.skipped.push(file);
      return null;
    }
    if (fresh) this.bytes += size;
    this.fetched.add(file);
    this.seconds += buf.duration;
    this.files.set(file, { buf, users: new Set([slot]) });
    return buf;
  }

  /**
   * Ask for a lazy slot. False until it is decoded (or if it never will be:
   * no such slot, no room); the caller keeps its synth meanwhile.
   */
  want(slot) {
    if (this.slots.has(slot)) return true;
    if (!this.loaded || !this.defs.has(slot) || this.pending.has(slot) || !this.mixer.ctx) return false;
    // A slot that would not load (no decode room left, a dead file) is left alone for a while: asked every frame, it
    // was fetched and decoded again every time the last try finished, which on Low (20 s of room) is most of a flight.
    if ((this.refused.get(slot) || 0) > Date.now()) return false;
    this.pending.set(
      slot,
      this._slot(slot)
        .catch(() => false)
        .then((ok) => {
          this.pending.delete(slot);
          if (!ok) this.refused.set(slot, Date.now() + RETRY_MS);
        })
    );
    return false;
  }

  /** Let a lazy slot go: its loop stops, and its decoded audio is freed once no other slot uses the file. */
  drop(slot) {
    const def = this.slots.get(slot);
    if (!def || !def.lazy) return;
    const v = this.loops.get(slot);
    if (v) {
      try {
        v.src.stop();
      } catch (e) {
        /* never started */
      }
      v.g.disconnect();
      this.loops.delete(slot);
    }
    this.slots.delete(slot);
    // Room has come free: whatever was refused for want of it may ask again.
    this.refused.clear();
    for (const [file, f] of this.files) {
      if (!f.users.delete(slot) || f.users.size) continue;
      this.seconds -= f.buf.duration;
      this.files.delete(file);
    }
  }

  has(slot) {
    return this.slots.has(slot);
  }

  _source(def) {
    const ctx = this.mixer.ctx;
    const src = ctx.createBufferSource();
    src.buffer = def.buffers[Math.floor(Math.random() * def.buffers.length)];
    const g = ctx.createGain();
    g.gain.value = def.gain == null ? 1 : def.gain;
    src.connect(g);
    return { src, g };
  }

  /** A one-shot, if its slot has a recording. True when it played. */
  play(slot, { gain = 1, rate = 1, bus = null, when = null } = {}) {
    const def = this.slots.get(slot);
    const m = this.mixer;
    if (!def || !m.ctx || m.frozen || this.voices >= MAX_VOICES) return false;
    const { src, g } = this._source(def);
    g.gain.value *= gain;
    src.playbackRate.value = rate * (def.rate || 1) * (1 + (def.vary || 0) * (Math.random() * 2 - 1));
    g.connect(m.bus(bus || def.bus || 'environment'));
    this.voices++;
    src.onended = () => {
      this.voices--;
      g.disconnect();
    };
    src.start(when == null ? m.time : Math.max(m.time, when), def.start || 0);
    return true;
  }

  /**
   * A loop that follows a number: call every frame, or with level 0 to let it
   * go. False when there is no recording, so the caller knows the synth is on
   * its own. Rate, level and (when `cut` is given) a low-pass glide, with no
   * new nodes after the first call. A loop starts from silence and comes up
   * over `fade` seconds (a time constant), never at full level.
   */
  follow(slot, level, rate = 1, bus = 'environment', { cut = 20000, fade = 0.6, release = 0.25 } = {}) {
    const def = this.slots.get(slot);
    const m = this.mixer;
    if (!def || !m.ctx) return false;
    let v = this.loops.get(slot);
    if (!v) {
      if (level <= 0) return true;
      const { src, g } = this._source(def);
      src.loop = true;
      if (def.end) {
        src.loopStart = def.start || 0;
        src.loopEnd = def.end;
      }
      src.disconnect();
      const lp = m.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = cut;
      lp.Q.value = 0.5;
      src.connect(lp);
      lp.connect(g);
      g.gain.value = 0;
      g.connect(m.bus(bus));
      // A random point in the loop: two flights do not start on the same breath of it.
      const a = def.start || 0;
      const b = def.end || src.buffer.duration;
      src.start(m.time, a + Math.random() * Math.max(0, b - a));
      v = { src, g, lp, base: def.gain == null ? 1 : def.gain };
      this.loops.set(slot, v);
    }
    const t = m.time;
    v.g.gain.setTargetAtTime(Math.max(0, level) * v.base, t, level > 0 ? fade : release);
    v.src.playbackRate.setTargetAtTime(rate, t, 0.2);
    v.lp.frequency.setTargetAtTime(Math.min(20000, Math.max(200, cut)), t, 0.25);
    return true;
  }

  /** Every loop to nothing, for the menus and the debrief. */
  hush() {
    for (const v of this.loops.values()) v.g.gain.setTargetAtTime(0, this.mixer.time, 0.08);
  }

  /** What is loaded, for the checks and the debug overlay. */
  stats() {
    return { slots: [...this.slots.keys()], files: this.files.size, seconds: +this.seconds.toFixed(2), bytes: this.bytes, skipped: [...this.skipped], loops: [...this.loops.keys()] };
  }
}
