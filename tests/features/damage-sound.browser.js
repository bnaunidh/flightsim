/**
 * The damage model's sounds (src/features/damage/sounds.js) as data, on
 * the game's real GameAudio in an OfflineAudioContext (./sound-lab.js) —
 * nothing reaches a loudspeaker. Run in the page:
 *
 *   one-check.mjs "<url>/?mute=1" ./tests/features/damage-sound.browser.js check "" 1
 *
 *   tree   a thump with crackle on top: louder than the quiet before it,
 *          below the crash's loudness (no new loudest thing), over within a
 *          second, and with real energy above 1 kHz (the branches)
 *   skim   a hiss: bright (centroid well above the thump's), steady while it
 *          is laid every SKIM_EVERY s, and gone within half a second of the
 *          last one — no loop left running
 *   leaves a rustle: heard, softer than the trunk, bright, over in a second
 *   gear   a crack and a thud: heard, below -6 dBFS, over within a second
 *   scrape metal on the runway: steady while laid, gone when she stops
 */

import { renderAudio, measure, flight, CALM } from './sound-lab.js';

export async function check(sim, r) {
  const S = await import('../../src/features/damage/sounds.js');
  const quietFrame = (audio, t, dt) => audio.update(dt, flight({ engineOn: false, rpm: 0, alt: 200, agl: 200 }), CALM);

  // The tree: one hit at 0.5 s.
  const tree = await renderAudio({
    seconds: 2,
    frame: (audio, t, dt) => {
      quietFrame(audio, t, dt);
      if (Math.abs(t - 0.5) < dt / 2) S.treeHit(audio.mixer, 0.8);
    },
  });
  const before = measure(tree.data, tree.rate, 0.1, 0.45);
  const hit = measure(tree.data, tree.rate, 0.5, 0.9);
  const after = measure(tree.data, tree.rate, 1.6, 1.95);
  r.ok('damage sound: the tree hit is heard over the quiet before it', hit.rms > before.rms + 12, `${hit.rms} vs ${before.rms} dB`);
  r.ok('damage sound: the tree hit peaks below -6 dBFS (never the loudest thing in the game)', hit.peak < -6, `${hit.peak} dBFS`);
  r.ok('damage sound: the tree hit is over within a second', after.rms < hit.rms - 20, `${after.rms} dB`);
  r.ok('damage sound: the tree hit has its crackle (centroid over 500 Hz)', (hit.centroid || 0) > 500, `${hit.centroid} Hz`);

  // The skim: laid every SKIM_EVERY from 0.3 s to 1.5 s, then nothing.
  let next = 0.3;
  const sea = await renderAudio({
    seconds: 2.5,
    frame: (audio, t, dt) => {
      quietFrame(audio, t, dt);
      if (t >= next && t < 1.5) {
        S.skim(audio.mixer, 0.7);
        next += S.SKIM_EVERY;
      }
    },
  });
  const a = measure(sea.data, sea.rate, 0.6, 0.95);
  const b = measure(sea.data, sea.rate, 1.05, 1.4);
  const gone = measure(sea.data, sea.rate, 2.05, 2.45);
  const pre = measure(sea.data, sea.rate, 0.05, 0.28);
  r.ok('damage sound: the skim hiss is heard', a.rms > pre.rms + 10, `${a.rms} vs ${pre.rms} dB`);
  r.ok('damage sound: the skim hiss is steady while laid (two stretches within 3 dB)', Math.abs(a.rms - b.rms) < 3, `${a.rms} / ${b.rms} dB`);
  r.ok('damage sound: the skim is a hiss, brighter than the tree\'s thump (centroid over 1.2 kHz)', (a.centroid || 0) > 1200, `${a.centroid} Hz`);
  r.ok('damage sound: the skim stops when the tip comes up (nothing left half a second on)', gone.rms < a.rms - 20, `${gone.rms} dB`);
  r.ok('damage sound: peaks stay below -6 dBFS', Math.max(a.peak, b.peak) < -6, `${Math.max(a.peak, b.peak)} dBFS`);

  // The leaves: a rustle at 0.5 s — heard, softer than the trunk's crunch, bright, over within a second.
  const lv = await renderAudio({
    seconds: 2,
    frame: (audio, t, dt) => {
      quietFrame(audio, t, dt);
      if (Math.abs(t - 0.5) < dt / 2) S.leaves(audio.mixer, 0.7);
    },
  });
  const lvHit = measure(lv.data, lv.rate, 0.5, 0.9);
  const lvPre = measure(lv.data, lv.rate, 0.1, 0.45);
  const lvAfter = measure(lv.data, lv.rate, 1.6, 1.95);
  r.ok('damage sound: the leaves are heard, softer than the trunk', lvHit.rms > lvPre.rms + 8 && lvHit.rms < hit.rms, `${lvHit.rms} dB (trunk ${hit.rms}, quiet ${lvPre.rms})`);
  r.ok('damage sound: the leaves are a rustle (centroid over 1 kHz), gone within a second', (lvHit.centroid || 0) > 1000 && lvAfter.rms < lvHit.rms - 15, `${lvHit.centroid} Hz, ${lvAfter.rms} dB after`);

  // A gear leg giving way: a crack and a thud at 0.5 s.
  const gc = await renderAudio({
    seconds: 2,
    frame: (audio, t, dt) => {
      quietFrame(audio, t, dt);
      if (Math.abs(t - 0.5) < dt / 2) S.gearCrack(audio.mixer, 1);
    },
  });
  const gcHit = measure(gc.data, gc.rate, 0.5, 0.8);
  const gcPre = measure(gc.data, gc.rate, 0.1, 0.45);
  const gcAfter = measure(gc.data, gc.rate, 1.6, 1.95);
  r.ok('damage sound: the gear crack is heard over the quiet before it', gcHit.rms > gcPre.rms + 12, `${gcHit.rms} vs ${gcPre.rms} dB`);
  r.ok('damage sound: the gear crack peaks below -6 dBFS and is over within a second', gcHit.peak < -6 && gcAfter.rms < gcHit.rms - 15, `${gcHit.peak} dBFS, ${gcAfter.rms} dB after`);

  // The scrape: laid every SCRAPE_EVERY from 0.3 s to 1.5 s, then nothing.
  let nextS = 0.3;
  const sc = await renderAudio({
    seconds: 2.5,
    frame: (audio, t, dt) => {
      quietFrame(audio, t, dt);
      if (t >= nextS && t < 1.5) {
        S.scrape(audio.mixer, 0.8);
        nextS += S.SCRAPE_EVERY;
      }
    },
  });
  const sa = measure(sc.data, sc.rate, 0.6, 0.95);
  const sb = measure(sc.data, sc.rate, 1.05, 1.4);
  const sGone = measure(sc.data, sc.rate, 2.05, 2.45);
  const sPre = measure(sc.data, sc.rate, 0.05, 0.28);
  r.ok('damage sound: the scrape is heard, steady while she slides (two stretches within 3 dB)', sa.rms > sPre.rms + 10 && Math.abs(sa.rms - sb.rms) < 3, `${sa.rms} / ${sb.rms} dB (quiet ${sPre.rms})`);
  r.ok('damage sound: the scrape stops when she does, and peaks below -6 dBFS', sGone.rms < sa.rms - 20 && Math.max(sa.peak, sb.peak) < -6, `${sGone.rms} dB after, peak ${Math.max(sa.peak, sb.peak)} dBFS`);
}
