/**
 * The sea's sound (src/features/ocean*), rendered and measured. NOTHING IS
 * PLAYED: the game's own audio classes render into an OfflineAudioContext
 * (sound-lab.js) and only numbers are read; the live part runs muted, with
 * the mixer unplugged from the speakers as well.
 *
 *   node .claude/devtools/briefs/one-check.mjs <url>?mute=1 ./tests/features/ocean-ambience.browser.js check "" 1
 */
import { renderAudio, measure, beat, flight, CALM, TYPES } from './sound-lab.js';

export const id = 'ocean-ambience';

const GROUND = { onGround: true, gearDown: true, gearPos: 1, agl: 0 };
const only = (a, buses) => {
  for (const b of ['engine', 'environment', 'atc', 'alerts', 'music']) a.mixer.buses[b].gain.value = buses.includes(b) ? a.mixer.volumes[b] : 0;
};

/** An ear on the apron beside the beach, outside, a light breeze, daytime. */
export const STAND = { shore: 45, overSea: false, agl: 3, alt: 6, afloat: false, hull: 0, speed: 0, inside: false, doors: false, rpm: 0, windKts: 6, storm: 0, night: false, panTo: 0.8 };
/** ...and beside an aeroplane floating a long way out. */
export const AFLOAT = { ...STAND, shore: Infinity, overSea: true, afloat: true, hull: 12, agl: 3, alt: 3, panTo: 0 };
/** Cold and dark: engines off, nothing turning. */
export const COLD = { rpm: 0, engineOn: false, ...GROUND };
const BREEZE = { cond: { turb: 0, rain: 0 }, windSpeedKts: 6, lightningFlash: 0 };

/**
 * A scene with the sea in it. `ear` (or a function of t) is what
 * features/ocean-ambience.js listen() would hand over; `sea: false` leaves the
 * voice out, `recorded` loads the real files from assets/sounds.
 */
export async function scene({ ear = STAND, ac = COLD, family = 'piston', secs = 12, buses = ['environment'], weather = BREEZE, sea = true, solo = false, recorded = false, trace = null, master = null, channels = 1 }) {
  const { Sea } = await import('../../src/features/ocean/sea.js');
  const type = TYPES[family];
  let V = null;
  let S = null;
  const r = await renderAudio({
    seconds: secs,
    channels,
    setup: async (a) => {
      a.setEngineKind(type.shape.power.kind);
      a.setProfile(type);
      only(a, buses);
      if (master != null) a.mixer.master.gain.value = master;
      if (recorded) {
        const { SoundSamples } = await import('../../src/features/sound-samples.js');
        S = new SoundSamples(a.mixer, new URL('../../assets/sounds/', import.meta.url).href);
        const man = await fetch(new URL('../../assets/sounds/manifest.json', import.meta.url)).then((x) => x.json());
        // Only the sea's two slots: the scene is the sea, not the whole set.
        await S.load({ manifest: { slots: { 'loop.surf': man.slots['loop.surf'], 'loop.lapping': man.slots['loop.lapping'] } } });
        a.mixer.samples = S;
        // Lazy slots decode when first asked for; a render cannot wait on a fetch, so ask now.
        S.want('loop.surf');
        S.want('loop.lapping');
        await Promise.all([...S.pending.values()]);
      }
      if (sea) {
        let m = a.mixer;
        if (solo) {
          // The sea alone: its own way to the master, every other bus shut (the breeze and the cabin's bed with them).
          const tap = a.mixer.ctx.createGain();
          tap.gain.value = a.mixer.volumes.environment;
          tap.connect(a.mixer.beds);
          m = Object.create(a.mixer);
          m.bus = () => tap;
          only(a, []);
        }
        V = new Sea(m);
        V.build();
      }
    },
    frame: (a, t, dt) => {
      const e = typeof ear === 'function' ? ear(t) : ear;
      const f = flight(typeof ac === 'function' ? ac(t) : ac);
      a.setInterior(!!e.inside);
      const quiet = !!a._menu;
      a.update(dt, f, weather, 0, quiet);
      if (V && !quiet) V.update(dt, { ...e, rpm: f.engineOn === false ? 0 : f.rpm });
      if (trace) trace(a, V, t);
    },
  });
  return { ...r, sea: V, samples: S };
}

/** The loudness in `step`-second slices, dB. */
function slices(data, rate, from, to, step = 0.25) {
  const out = [];
  for (let t = from; t + step <= to; t += step) out.push(measure(data, rate, t, t + step).rms);
  return out;
}

export async function check(sim, r, say = () => {}) {
  const ok = (name, pass, detail = '') => r.ok(`ocean-ambience: ${name}`, !!pass, `${name}: ${detail}`);

  /* ---- parked cold and dark at a coastal stand: the main moment ---- */
  say('ocean-ambience: the stand');
  const stand = await scene({ secs: 40 });
  const bare = await scene({ secs: 40, sea: false });
  const ms = measure(stand.data, stand.rate, 4, 40);
  const mb = measure(bare.data, bare.rate, 4, 40);
  ok('cold and dark at a coastal stand: the sea is clearly there (over 12 dB above the breeze alone)', ms.rms - mb.rms > 12 && ms.rms > -46, `${mb.rms} dBFS without, ${ms.rms} with`);
  ok('...and nowhere near loud: under -24 dBFS, peaks under -12', ms.rms < -24 && ms.peak < -12, `${ms.rms} rms, ${ms.peak} peak`);
  ok('it is noise, not a tone (nothing standing 9 dB out of the spectrum)', (ms.tones || []).length === 0, JSON.stringify(ms.tones));
  {
    const env = slices(stand.data, stand.rate, 4, 40, 0.5);
    const lo = Math.min(...env);
    const hi = Math.max(...env);
    ok('the swell breathes: 4 dB or more between a wave and the gap after it, never to silence', hi - lo >= 4 && lo > hi - 20, `${lo}..${hi} dBFS in half-second slices`);
    // Waves: the times the level crosses its middle going up, and how uneven the gaps between them are.
    const mid = (lo + hi) / 2;
    const ups = [];
    for (let i = 1; i < env.length; i++) if (env[i] > mid && env[i - 1] <= mid) ups.push(i * 0.5);
    const gaps = ups.slice(1).map((t, i) => t - ups[i]);
    const mean = gaps.reduce((a, b) => a + b, 0) / (gaps.length || 1);
    const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / (gaps.length || 1));
    ok('waves a few seconds apart, and not on a beat', gaps.length >= 2 && mean > 2.5 && mean < 16 && sd > 0.5, `${ups.length} waves, gaps ${gaps.map((g) => g.toFixed(1)).join(' ')} s`);
  }
  ok('the group is on the graph while it sounds', stand.sea.levels().plugged === true, JSON.stringify(stand.sea.levels()));

  /* ---- inland, and up high ---- */
  say('ocean-ambience: inland and aloft');
  const inland = await scene({ secs: 10, ear: { ...STAND, shore: Infinity } });
  const mi = measure(inland.data, inland.rate, 3, 10);
  const mbi = measure(bare.data, bare.rate, 3, 10);
  ok('an inland airfield: nothing (the same as with no sea at all, within 0.3 dB), and off the graph', Math.abs(mi.rms - mbi.rms) < 0.3 && inland.sea.levels().surf === 0 && inland.sea.levels().plugged === false, `${mi.rms} vs ${mbi.rms} dBFS, ${JSON.stringify(inland.sea.levels())}`);
  {
    const L = {};
    // A take-off from the stand: on the ground for 6 s, then up at 15 m/s.
    const climb = await scene({ secs: 26, ear: (t) => ({ ...STAND, agl: t < 6 ? 3 : 3 + (t - 6) * 15, alt: t < 6 ? 6 : 6 + (t - 6) * 15 }), trace: (a, V, t) => {
      for (const at of [5, 9, 12, 17, 25]) if (Math.abs(t - at) < 0.02) L[at] = { ...V.levels(), agl: at < 6 ? 3 : 3 + (at - 6) * 15 };
    } });
    const surf = (k) => L[k].surf + L[k].recSurf;
    ok('climbing away: fading from the ground up', surf(5) > surf(9) || L[9].swell > L[5].swell * 1.5, JSON.stringify(L));
    const mEnd = measure(climb.data, climb.rate, 21, 26);
    const mBare = measure(bare.data, bare.rate, 21, 26);
    ok('past 150 m above the ground: gone (within 0.5 dB of no sea)', L[17].agl > 150 && surf(17) === 0 && surf(25) === 0 && Math.abs(mEnd.rms - mBare.rms) < 0.5, `agl ${L[17].agl} m: ${surf(17)}; ${mEnd.rms} vs ${mBare.rms} dBFS`);
  }

  /* ---- the cockpit ---- */
  say('ocean-ambience: the cockpit');
  {
    // The sea alone (solo), so the cabin's own bed is not what is measured.
    const out = await scene({ secs: 30, solo: true });
    const pit = await scene({ secs: 30, solo: true, ear: { ...STAND, inside: true } });
    const door = await scene({ secs: 30, solo: true, ear: { ...STAND, inside: true, doors: true } });
    const mo = measure(out.data, out.rate, 4, 30);
    const mp = measure(pit.data, pit.rate, 4, 30);
    const md = measure(door.data, door.rate, 4, 30);
    const L = pit.sea.levels();
    ok('from the cockpit: low-passed (under 900 Hz) and at least 8 dB quieter than outside', L.cut <= 900 && mp.rms < mo.rms - 8, `cut ${L.cut} Hz; ${mo.rms} out, ${mp.rms} in`);
    ok('...its brightness goes with it (the centroid at under half)', mp.centroid < mo.centroid * 0.5, `${mo.centroid} Hz out, ${mp.centroid} Hz in`);
    // 1 kHz and up: what a closed cockpit keeps out.
    const top = (m) => m.rms + 10 * Math.log10(10 ** (m.bands[3] / 10) + 10 ** (m.bands[4] / 10) + 10 ** (m.bands[5] / 10));
    ok('...its top end stays outside (1 kHz and up: 15 dB less in the seat)', top(mp) < top(mo) - 15, `${top(mo).toFixed(1)} out, ${top(mp).toFixed(1)} in`);
    ok('...but still there in the seat (over -60 dBFS)', mp.rms > -60, `${mp.rms}`);
    ok('a door open: between the two', md.rms > mp.rms + 2 && md.rms < mo.rms - 2, `${mp.rms} shut, ${md.rms} open, ${mo.rms} outside`);
  }

  /* ---- on the water ---- */
  say('ocean-ambience: afloat');
  {
    const fl = await scene({ secs: 24, ear: AFLOAT, solo: true });
    const L = fl.sea.levels();
    const mf = measure(fl.data, fl.rate, 4, 24);
    ok('afloat on the open sea: lapping, no surf', L.lap > 0 && L.surf === 0 && L.recSurf === 0, JSON.stringify(L));
    ok('heard: 8 dB or more over the breeze alone, under -24 dBFS', mf.rms - mb.rms > 8 && mf.rms < -24, `breeze ${mb.rms}, lapping ${mf.rms}`);
    // Slaps: the level moves much faster than the surf's does.
    const fast = slices(fl.data, fl.rate, 4, 24, 0.1);
    let turns = 0;
    for (let i = 2; i < fast.length; i++) if ((fast[i] - fast[i - 1]) * (fast[i - 1] - fast[i - 2]) < 0 && Math.abs(fast[i] - fast[i - 1]) > 1) turns++;
    ok('it slaps: the level turns round more than once a second', turns / 20 > 1, `${(turns / 20).toFixed(1)} turns a second`);
    const b = beat(fl.data, fl.rate, 4, 24);
    ok('...unevenly: no single beat owns it', !(b && b.depth > 0.6), JSON.stringify(b));
    const under = await scene({ secs: 8, ear: { ...AFLOAT, speed: 25 } });
    ok('under way at 25 m/s: the lapping is gone', under.sea.levels().lap === 0, JSON.stringify(under.sea.levels()));
  }

  /* ---- engines ---- */
  say('ocean-ambience: engines');
  for (const family of ['piston', 'narrow']) {
    const idle = { rpm: 0.18, engineOn: true, ...GROUND };
    const eng = await scene({ family, secs: 12, ac: idle, buses: ['engine'], sea: false, master: 0.3 });
    const seaOn = await scene({ family, secs: 12, ac: idle, buses: ['environment'], master: 0.3 });
    const seaOff = await scene({ family, secs: 12, ac: COLD, buses: ['environment'], master: 0.3 });
    const me = measure(eng.data, eng.rate, 6, 12);
    const m1 = measure(seaOn.data, seaOn.rate, 6, 12);
    const m0 = measure(seaOff.data, seaOff.rate, 6, 12);
    ok(`${family}: at idle the engine is well over the sea (8 dB or more), under the limiter`, me.rms - m1.rms >= 8, `engine ${me.rms}, sea and air ${m1.rms} dBFS`);
    ok(`${family}: the sea steps back as the engine starts`, m1.rms < m0.rms, `${m0.rms} engines off, ${m1.rms} at idle`);
    // The engine's own level is the same with the sea there or not: nothing ducks it.
    const both = await scene({ family, secs: 12, ac: idle, buses: ['engine'], master: 0.3 });
    const mboth = measure(both.data, both.rate, 6, 12);
    ok(`${family}: the engine is not turned down for it`, Math.abs(mboth.rms - me.rms) < 0.3, `${me.rms} without the sea, ${mboth.rms} with`);
  }

  /* ---- night, storm ---- */
  say('ocean-ambience: night and storm');
  {
    const still = { cond: { turb: 0, rain: 0 }, windSpeedKts: 0, lightningFlash: 0 };
    const lvl = async (ear) => measure((await scene({ secs: 40, weather: still, ear, solo: true })).data, 44100, 4, 40).rms;
    const day = await lvl({ ...STAND, windKts: 6 });
    const night = await lvl({ ...STAND, windKts: 6, night: true });
    const storm = await lvl({ ...STAND, windKts: 34, storm: 1 });
    ok('calmer at night, a little', night < day - 0.5 && night > day - 5, `${day} day, ${night} night`);
    ok('rougher and louder in a storm', storm > day + 2, `${day} calm, ${storm} storm`);
  }

  /* ---- the recordings ---- */
  say('ocean-ambience: the recordings');
  {
    const rec = await scene({ secs: 40, recorded: true, solo: true });
    const syn = await scene({ secs: 40, solo: true });
    const ms = measure(syn.data, syn.rate, 6, 40);
    const L = rec.sea.levels();
    const st = rec.samples.stats();
    ok('loop.surf loads from assets/sounds and plays, the synth stepping back under it', st.slots.includes('loop.surf') && L.recSurf > 0 && L.recorded.includes('loop.surf') && L.surf < syn.sea.levels().surf * 0.5, JSON.stringify({ L, synth: syn.sea.levels().surf, st }));
    const mr = measure(rec.data, rec.rate, 6, 40);
    ok('recorded or synthesised, the level is alike (within 6 dB), so the fallback is a like-for-like', Math.abs(mr.rms - ms.rms) < 6, `${ms.rms} synth, ${mr.rms} recorded`);
    // The fallback sounds like the thing it stands in for: its spectrum is the recording's shape, not a rumble or a hiss.
    ok('the synthesised surf has the recording\'s spectrum: centroid within a factor of 1.6, every band from 100 Hz to 8 kHz within 5 dB',
      ms.centroid < mr.centroid * 1.6 && ms.centroid > mr.centroid / 1.6 && [1, 2, 3, 4].every((i) => Math.abs(ms.bands[i] - mr.bands[i]) < 5),
      `synth ${ms.centroid} Hz ${JSON.stringify(ms.bands)}, recorded ${mr.centroid} Hz ${JSON.stringify(mr.bands)}`);
    ok('recorded: under -24 dBFS, peaks under -10, no tone', mr.rms < -24 && mr.peak < -10 && (mr.tones || []).length === 0, `${mr.rms} rms, ${mr.peak} peak, ${JSON.stringify(mr.tones)}`);
    // The loop's join (12 s): no click. A click is one slice whose top end jumps out of its neighbours'.
    const env = slices(rec.data, rec.rate, 6, 40, 0.05);
    let worst = 0;
    for (let i = 1; i < env.length - 1; i++) worst = Math.max(worst, env[i] - Math.max(env[i - 1], env[i + 1]));
    ok('no click at the loop\'s join: no 50 ms slice stands 6 dB out of both its neighbours', worst < 6, `worst ${worst.toFixed(1)} dB`);
    // The joins themselves, in the decoded files: the last of the loop running into the first of it.
    for (const slot of ['loop.surf', 'loop.lapping']) {
      const def = rec.samples.slots.get(slot) || (await scene({ secs: 1, recorded: true, ear: AFLOAT, solo: true })).samples.slots.get(slot);
      const buf = def.buffers[0];
      const d = buf.getChannelData(0);
      const sr = buf.sampleRate;
      const a = Math.round(def.start * sr);
      const b = Math.round(def.end * sr);
      const at = (i) => d[a + (((i % (b - a)) + (b - a)) % (b - a))]; // the loop, as it plays: i = 0 is the join
      const w = Math.round(0.003 * sr);
      const top = (from) => {
        let e = 0;
        for (let i = from; i < from + w; i++) e += (at(i) - 2 * at(i - 1) + at(i - 2)) ** 2;
        return e;
      };
      const all = [];
      for (let i = 0; i + w < b - a; i += w) all.push(top(i));
      const med = [...all].sort((x, y) => x - y)[all.length >> 1] || 1e-12;
      let join = 0;
      for (let i = -Math.round(0.02 * sr); i < Math.round(0.02 * sr); i += w) join = Math.max(join, top(i));
      const lvl = (from, n) => {
        let e = 0;
        for (let i = from; i < from + n; i++) e += at(i) ** 2;
        return 10 * Math.log10(e / n + 1e-20);
      };
      const n = Math.round(0.1 * sr);
      const step = Math.abs(lvl(-n, n) - lvl(0, n));
      const clickDb = 10 * Math.log10(join / med);
      ok(`${slot}: no click at its join (the top octaves within 20 ms of it under 10 dB over the loop's median) and no step in level across it (under 3 dB)`, clickDb < 10 && step < 3, `${clickDb.toFixed(1)} dB, step ${step.toFixed(1)} dB`);
    }
    const lapR = await scene({ secs: 24, recorded: true, ear: AFLOAT, solo: true });
    const lapS = await scene({ secs: 24, ear: AFLOAT, solo: true });
    const LL = lapR.sea.levels();
    const ml = measure(lapR.data, lapR.rate, 6, 24);
    const mls = measure(lapS.data, lapS.rate, 6, 24);
    ok('lapping recorded or synthesised: alike in level (within 6 dB)', Math.abs(ml.rms - mls.rms) < 6, `${mls.rms} synth, ${ml.rms} recorded`);
    ok('loop.lapping loads and plays afloat', lapR.samples.stats().slots.includes('loop.lapping') && LL.recLap > 0 && LL.recSurf === 0, JSON.stringify(LL));
    ok('lapping recorded: heard and quiet (-60 to -24 dBFS), peaks under -8', ml.rms > -60 && ml.rms < -24 && ml.peak < -8, `${ml.rms} rms, ${ml.peak} peak`);
    // No room (an iPad on Low, 20 s of decoded audio): the slot is refused once, not fetched and decoded again every frame.
    {
      const real = window.fetch;
      let fetches = 0;
      window.fetch = (...args) => {
        if (/sea-surf\.m4a/.test(String(args[0]))) fetches++;
        return real(...args);
      };
      try {
        const tight = await scene({ secs: 6, recorded: true, solo: true, trace: (a, V, t) => {
          const S = a.mixer.samples;
          if (!a._tight) {
            a._tight = true;
            // As if the engine's loops had taken the room: let the surf go, and leave less room than it needs.
            V._letGo('loop.surf');
            S.limitSeconds = S.seconds + 5;
          }
          void t;
        } });
        // The render is over before the fetch is: ask again, as later frames would, once it has been refused.
        for (let i = 0; i < 4; i++) {
          await new Promise((res) => setTimeout(res, 150));
          tight.samples.want('loop.surf');
        }
        await new Promise((res) => setTimeout(res, 150));
        const st = tight.samples.stats();
        ok('no decode room: the surf is refused once (one fetch, not one a frame) and the synth carries it', fetches === 2 && !st.slots.includes('loop.surf') && tight.sea.levels().recSurf === 0 && tight.sea.levels().surf > 0.02, `${fetches} fetches (1 at load, 1 refused), ${JSON.stringify(tight.sea.levels())}`);
      } finally {
        window.fetch = real;
      }
    }
    // Let go: silence for a while frees the decoded audio.
    const gone = await scene({ secs: 16, recorded: true, ear: (t) => (t < 4 ? STAND : { ...STAND, shore: Infinity }) });
    ok('silent for a while: the recording is let go (its decoded audio freed) and the group comes off the graph', !gone.samples.stats().slots.includes('loop.surf') && gone.sea.levels().plugged === false && gone.sea.levels().recorded.length === 0, JSON.stringify(gone.samples.stats()));
  }

  /* ---- the menus ---- */
  {
    const { wrap } = await import('../../src/features/ocean-ambience.js');
    let V = null;
    const hush = await scene({ secs: 8, trace: (a, sea, t) => {
      V = sea;
      if (!a._wrapped) a._wrapped = wrap(a, sea);
      if (t > 5 && !a._menu) a._menu = true;
    } });
    const before = measure(hush.data, hush.rate, 3, 5);
    const after = measure(hush.data, hush.rate, 6, 8);
    ok('into a menu: silent inside half a second', after.rms < -90 && before.rms > -50 && V.levels().surf === 0, `${before.rms} flying, ${after.rms} in the menu`);
  }

  /* ---- the live game, muted all the way ---- */
  say('ocean-ambience: the live game');
  const mx = sim.audio && sim.audio.mixer;
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  let unplugged = false;
  for (let i = 0; i < 400 && !(sim.audio && sim.audio.sea); i++) await new Promise((res) => setTimeout(res, 25));
  const sea = sim.audio && sim.audio.sea;
  try {
    ok('installed on the game\'s audio (sim.audio.sea)', !!sea, '');
    ok('sound still starts muted', sim.settings.muted === true, String(sim.settings.muted));
    if (!sea) return;
    const unplug = () => {
      if (!unplugged && mx && mx.ctx && mx.limiter) {
        mx.limiter.disconnect();
        unplugged = true;
      }
    };
    unplug();
    sim.audio.setMuted(true);
    if (!sim.audio.available) await sim.audio.start();
    sim.audio.setMuted(true);
    unplug();
    const TR = await import('../../src/world/terrain.js');
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 6, windDirDeg: 90, startAt: 'runway' });
    sim.rig.setMode('chase');
    sim.step(1);
    ok('muted: nothing of it built, nothing probed', !sea.built && sea.state.cost.n === 0, JSON.stringify({ built: sea.built, probes: sea.state.cost.n }));
    sea.hold = true;
    const ac = sim.aircraft;
    const park = (x, z, up = 0) => {
      ac.pos.x = x;
      ac.pos.z = z;
      ac.pos.y = Math.max(0, TR.heightAt(x, z)) + 1.2 + up;
      if (ac.vel && ac.vel.set) ac.vel.set(0, 0, 0);
      ac.parkingBrake = true;
      sim.input.throttleTarget = 0;
    };
    // Engines off and on the way a pilot does it (features/aircraft-power.js owns the switches).
    const PWR = await import('../../src/features/aircraft-power.js');
    const cold = () => {
      PWR.setEngine(sim, 0, false);
    };
    sim.step(2);
    const L0 = sea.levels();
    ok('the home runway (2 km inland): no sea', L0.surf === 0 && L0.lap === 0 && !(sea.state.ear.shore < 900), JSON.stringify({ L0, shore: sea.state.ear.shore }));
    // The beach east of the field.
    let bx = 0;
    for (let x = 0; x < 12000; x += 5) {
      if (TR.groundHeightAt(x, 0) < 0) {
        bx = x;
        break;
      }
    }
    // (The chase camera takes a few seconds to come 2 km across the island: the ear is the camera.)
    const settle = (secs, up = 0) => {
      for (let i = 0; i < secs * 2; i++) {
        park(bx - 30, 0, up);
        if (up) ac.onGround = false;
        sim.step(0.5);
      }
    };
    // First as she spawned, engine running at idle: the sea is there, stepped back under it.
    settle(6);
    const L3 = sea.levels();
    const rpm3 = sea.state.ear.rpm;
    // Then shut down: cold and dark.
    cold();
    settle(4);
    const L1 = sea.levels();
    const e1 = { ...sea.state.ear };
    ok('parked cold and dark by the beach: the sea is up', L1.surf + L1.recSurf > 0.02 && L1.plugged && e1.shore < 120 && !e1.overSea && e1.rpm === 0, JSON.stringify({ L1, shore: e1.shore, agl: e1.agl, rpm: e1.rpm }));
    ok('...and it sits to one side or the other of where the camera faces, or dead ahead', Math.abs(L1.pan) <= 0.65, String(L1.pan));
    sim.rig.setMode('cockpit');
    park(bx - 30, 0);
    cold();
    sim.step(1.5);
    const L2 = sea.levels();
    ok('from the cockpit: low-passed', L2.cut <= 900 && sea.state.ear.inside === true && L2.cut < L1.cut, JSON.stringify({ out: L1.cut, in: L2.cut }));
    sim.rig.setMode('chase');
    // (Muted, the audio clock stands still, so the engine's own gain reads 0 here: its level against the sea's is measured in the lab above.)
    ok('engine running (as she spawned, at idle): the sea was stepped back under it, to under half', rpm3 > 0.05 && L3.surf > 0 && L3.surf / L3.swell < (L1.surf / L1.swell) * 0.5, JSON.stringify({ off: L1.surf / L1.swell, on: L3.surf / L3.swell, rpm: rpm3 }));
    ok('still muted the whole time, and off the speakers', mx.muted === true && sim.settings.muted === true && (mx.master.gain.value === 0 || unplugged), JSON.stringify({ muted: mx.muted, master: mx.master.gain.value, unplugged }));

    // What a frame costs: held against parked on the beach (the same flight, interleaved), and the probe by itself.
    cold();
    settle(6);
    const per = { held: Infinity, parked: Infinity };
    for (let i = 0; i < 4; i++) {
      for (const k of ['parked', 'held']) {
        sea.hold = k === 'held';
        park(bx - 30, 0);
        sim.step(0.3);
        const t0 = performance.now();
        sim.step(2);
        per[k] = Math.min(per[k], (performance.now() - t0) / 120);
      }
    }
    sea.hold = true;
    const c = sea.state.cost;
    const probe = c.n ? c.ms / c.n : 0;
    // Against the clock on a quiet machine (0.04 ms measured), or against the game's own frame on a busy one: three
    // probes a second at a fifth of a stepped frame each is 1 % of sixty frames' work.
    ok('cost: the shoreline probe is under 0.3 ms (or a fifth of one stepped frame of the game), three times a second', c.n > 5 && (probe < 0.3 || probe < per.parked * 0.2), `${probe.toFixed(4)} ms a probe over ${c.n} probes, ${(c.calls / c.n).toFixed(0)} heights each; a stepped frame ${per.parked.toFixed(3)} ms`);
    // 1 % of a 60 Hz frame is 0.167 ms: the sea, sounding at full on the beach, against the same frames with it parked.
    ok('cost: a frame of the live game with the sea sounding costs under 1 % of a 16.7 ms frame more (0.167 ms)', per.held - per.parked < 0.167, `${per.parked.toFixed(3)} ms without, ${per.held.toFixed(3)} ms with: +${(per.held - per.parked).toFixed(3)} ms (a stepped frame, whole game, quality ${sim.settings.quality})`);

    // In the air over the same beach: nothing.
    sea.hold = false;
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 6, windDirDeg: 90, airborne: true });
    sim.rig.setMode('chase');
    sea.hold = true;
    sim.aircraft.pos.x = bx - 30;
    sim.aircraft.pos.z = 0;
    sim.step(4);
    const L4 = sea.levels();
    ok('in the air over the beach (over 150 m up): nothing', L4.surf === 0 && L4.recSurf === 0 && L4.lap === 0 && sea.state.ear.agl > 150 && Math.abs(sim.camera.position.x - bx) < 1500, JSON.stringify({ L4, agl: sea.state.ear.agl, x: sim.camera.position.x - bx }));

    // The Petrel, on the water.
    sea.hold = false;
    await sim.startMode('free', { aircraft: 'petrel', time: 'day', condition: 'clear', windSpeedKts: 6, windDirDeg: 90 });
    sim.rig.setMode('chase');
    sea.hold = true;
    sim.input.throttleTarget = 0;
    PWR.setEngine(sim, 0, false);
    sim.step(4);
    const L5 = sea.levels();
    ok('the Petrel on the water, engine off: lapping against the floats', sim.aircraft.onWater === true && sea.state.ear.afloat && L5.lap + L5.recLap > 0.01, JSON.stringify({ onWater: sim.aircraft.onWater, L5, shore: sea.state.ear.shore, speed: sea.state.ear.speed }));
    sea.hold = false;
    sim.step(0.5);
    ok('let go: off the graph again while muted', sea.plugged === false, String(sea.plugged));
  } finally {
    if (sea) sea.hold = false;
    sim.autoPauseOnHide = autoPause;
    try {
      sim.quitToMenu('main');
    } catch (e) {
      void e;
    }
    if (unplugged) {
      try {
        mx.limiter.connect(mx.ceiling);
      } catch (e) {
        void e;
      }
    }
  }
}
