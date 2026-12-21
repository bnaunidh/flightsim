/**
 * Node checks for the sea's sound (src/features/ocean*): where the waterline
 * is, what is left of the surf at a distance and a height, the cockpit, the
 * night and the storm, the swell's rhythm; and where it sits: after the menu,
 * never on first load, muted by default, a synth under every recorded slot.
 * The audio itself: ocean-ambience.browser.js.
 *
 *   node tests/features/ocean-ambience.mjs
 */
import { readFileSync, statSync } from 'node:fs';
import { load, ok, report, root } from './tomm1z-common.mjs';

const src = (p) => readFileSync(new URL(p, root), 'utf8');
const M = await load('src/features/ocean/maths.js');
const { MAX_FILE, MAX_TOTAL, MAX_SECONDS } = await load('src/features/sound-samples.js');

/** An ear on the beach, outside, engines off, a calm day: a scene changes what it needs. */
const EAR = { shore: 10, overSea: false, agl: 2, alt: 3, afloat: false, hull: 0, speed: 0, inside: false, doors: false, rpm: 0, windKts: 5, storm: 0, night: false, panTo: 1 };
const mix = (over = {}) => M.seaMix({ ...EAR, ...over }, {});

/* ---- the waterline ---- */
{
  // A straight coast: land where x < 0, sea where x > 0, the beach sloping 1 in 20.
  const coast = (x) => -x / 20;
  const p = M.shoreProbe(coast, -30, 0, {});
  ok('probe: 30 m up the beach, the waterline is 30 m away, towards the sea', !p.sea && Math.abs(p.dist - 30) < 3 && p.dx > 0.9, JSON.stringify(p));
  const far = M.shoreProbe(coast, -400, 0, {});
  // Eight bearings: the nearest one can be 22.5 degrees off the true line, so far away the estimate reads up to 8 % long.
  ok('probe: 400 m inland it is still found, within a tenth', !far.sea && far.dist >= 400 && far.dist < 440, JSON.stringify(far));
  const inland = M.shoreProbe(coast, -5000, 0, {});
  ok('probe: 5 km inland there is none in reach', inland.dist === Infinity && !inland.sea, JSON.stringify(inland));
  const out = M.shoreProbe(coast, 5000, 0, {});
  ok('probe: 5 km out to sea the ear is over water, with no shore in reach', out.sea && out.dist === Infinity, JSON.stringify(out));
  const off = M.shoreProbe(coast, 120, 0, {});
  ok('probe: 120 m offshore the land is found from the water side', off.sea && Math.abs(off.dist - 120) < 12 && off.dx < -0.9, JSON.stringify(off));
  ok('probe: never more than 97 heights, 65 when it finds nothing', inland.calls === 65 && [p, far, off].every((q) => q.calls <= 97), `${inland.calls} / ${p.calls} ${far.calls} ${off.calls}`);
  ok('probe: on the beach it stops at the first ring', p.calls <= 2 * 8 + 1 + 4 * 8, String(p.calls));
  // A small island in open sea, the ear in the middle of it.
  const isle = (x, z) => 60 - Math.hypot(x, z);
  const mid = M.shoreProbe(isle, 0, 0, {});
  ok('probe: in the middle of a 60 m island the shore is 60 m off', Math.abs(mid.dist - 60) < 6, JSON.stringify(mid));
}

/* ---- the real ground ---- */
{
  const TR = await load('src/world/terrain.js');
  const g = (x, z) => TR.groundHeightAt(x, z);
  // Walk out from the home airfield until the sea: the beach.
  let bx = null;
  for (let x = 0; x < 12000; x += 5) {
    if (g(x, 0) < 0) {
      bx = x;
      break;
    }
  }
  ok('ground: the home island has a shore east of the airfield', bx != null, String(bx));
  const beach = M.shoreProbe(g, bx - 15, 0, {});
  ok('ground: 15 m up the real beach the waterline is found close by', !beach.sea && beach.dist < 40, JSON.stringify(beach));
  ok('ground: on the real beach the surf is at (nearly) full level', mix({ shore: beach.dist }).surf > 0.75, String(mix({ shore: beach.dist }).surf));
  const field = M.shoreProbe(g, 0, 0, {});
  ok('ground: the runway\'s middle is not in the sea', !field.sea, JSON.stringify(field));
  const sea = M.shoreProbe(g, bx + 6000, 0, {});
  ok('ground: 6 km out is open water', sea.sea, JSON.stringify(sea));
  // The cost: a probe three times a second.
  const spots = [[bx - 15, 0], [0, 0], [bx + 6000, 0], [bx - 300, 200], [bx + 200, -300]];
  // The best of ten batches: on a busy machine (a full suite run beside a game) the mean reads 15 times the cost.
  const N = 50;
  const out = {};
  let ms = Infinity;
  for (let b = 0; b < 10; b++) {
    const t0 = performance.now();
    for (let i = 0; i < N; i++) M.shoreProbe(g, spots[i % 5][0] + (i % 7), spots[i % 5][1], out);
    ms = Math.min(ms, (performance.now() - t0) / N);
  }
  // 3 a second: under 0.5 ms each is under 1.5 ms a second, 0.15 % of the time; a 60 Hz frame is 16.7 ms.
  ok('ground: a probe of the real ground costs under 0.5 ms (three a second: under 0.15 % of a second)', ms < 0.5, `${ms.toFixed(4)} ms a probe, ${(ms * 3 / 10).toFixed(4)} % of the time at 3 Hz`);
  console.log(`      probe cost: ${ms.toFixed(4)} ms each`);
}

/* ---- distance and height ---- */
ok('surf: full on the beach', mix().surf > 0.8, String(mix().surf));
ok('surf: nothing inland', mix({ shore: Infinity }).surf === 0 && mix({ shore: 1500 }).surf === 0);
{
  const d = [10, 100, 250, 500, 800].map((s) => mix({ shore: s }).surf);
  ok('surf: fades steadily with distance, to under a tenth by 800 m', d.every((v, i) => i === 0 || v < d[i - 1]) && d[4] < 0.1 && d[2] > 0.15, JSON.stringify(d));
  const a = [0, 20, 50, 100, 149, 150, 400].map((h) => mix({ agl: h, alt: h + 1 }).surf);
  ok(`surf: full on the ground, gone by ${M.AGL_GONE} m above it`, a[0] > 0.8 && a.every((v, i) => i === 0 || v <= a[i - 1]) && a[2] > 0.2 && a[5] === 0 && a[6] === 0, JSON.stringify(a));
  ok('surf: a stand on a cliff hears less than the beach below it (the slant distance)', mix({ shore: 60, alt: 120 }).surf < mix({ shore: 60, alt: 3 }).surf * 0.8);
  ok('surf: from a boat off the beach it is there, but less than on the sand', mix({ overSea: true, shore: 30 }).surf > 0.3 && mix({ overSea: true, shore: 30 }).surf < mix({ shore: 30 }).surf);
}

/* ---- open water ---- */
{
  const afloat = { overSea: true, shore: Infinity, afloat: true, hull: 12, agl: 3, alt: 3 };
  const m = mix(afloat);
  ok('afloat on the open sea: lapping against the hull, no surf', m.lap > 0.5 && m.surf === 0, JSON.stringify(m));
  ok('on the beach, not afloat: surf, no lapping', mix().lap === 0);
  ok('lapping goes once she is moving (the wash is the hull\'s own sound)', mix({ ...afloat, speed: 20 }).lap === 0 && mix({ ...afloat, speed: 2 }).lap > 0.5);
  ok('lapping is the hull\'s: from a camera 300 m off it is nearly gone', mix({ ...afloat, hull: 300 }).lap < m.lap * 0.05);
  ok('over the water but airborne (not afloat): neither', mix({ overSea: true, shore: Infinity, agl: 40 }).lap === 0 && mix({ overSea: true, shore: Infinity, agl: 40 }).surf === 0);
  ok('afloat off a beach: both, the lapping the nearer sound', mix({ ...afloat, shore: 200 }).lap > mix({ ...afloat, shore: 200 }).surf && mix({ ...afloat, shore: 200 }).surf > 0);
}

/* ---- rooms and engines ---- */
{
  const out = mix();
  const pit = mix({ inside: true });
  const door = mix({ inside: true, doors: true });
  ok('cockpit: quieter (under a third) and low-passed under 1 kHz', pit.surf < out.surf * 0.33 && pit.surf > 0 && pit.cut <= 900 && out.cut > 5000, JSON.stringify({ out, pit }));
  ok('a door open lets some of it back in', door.surf > pit.surf && door.surf < out.surf && door.cut > pit.cut && door.cut < out.cut, JSON.stringify(door));
  const idle = mix({ rpm: 0.2 });
  const full = mix({ rpm: 1 });
  ok('engines: the sea steps well back under a running engine (under half by idle), never off', idle.surf < out.surf * 0.5 && full.surf < idle.surf && full.surf > out.surf * 0.2, JSON.stringify([out.surf, idle.surf, full.surf]));
  ok('the air takes the top off distant surf', mix({ shore: 600 }).cut < mix({ shore: 10 }).cut * 0.4);
}

/* ---- night, wind, storm ---- */
{
  const day = mix();
  ok('night: calmer', mix({ night: true }).surf < day.surf && mix({ night: true }).surf > day.surf * 0.7);
  ok('wind: rougher and louder', mix({ windKts: 30 }).surf > day.surf * 1.2 && mix({ windKts: 30 }).rough > 0.5);
  ok('storm: rougher still', mix({ windKts: 30, storm: 1 }).rough > mix({ windKts: 30 }).rough && M.roughness(60, 1) === 1 && M.roughness(0, 0) === 0);
  ok('a calm day is not silent', M.roughness(3, 0) < 0.1 && day.surf > 0.8);
}

/* ---- left and right ---- */
ok('pan: the surf sits towards the water, not hard over', mix({ panTo: 1 }).pan > 0.4 && mix({ panTo: 1 }).pan <= 0.65 && mix({ panTo: -1 }).pan < -0.4);
ok('pan: far off, or out on the water, it is all round', mix({ shore: 600, panTo: 1 }).pan === 0 && mix({ overSea: true, panTo: 1 }).pan === 0);

/* ---- the swell: sets, not a metronome ---- */
{
  const peaks = [];
  let prev = M.swell(0);
  let rising = false;
  let lo = 1;
  let hi = 0;
  for (let t = 0.05; t < 600; t += 0.05) {
    const v = M.swell(t);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
    if (v < prev && rising && prev > 0.55) peaks.push(t);
    rising = v > prev;
    prev = v;
  }
  const gaps = peaks.slice(1).map((t, i) => t - peaks[i]);
  const mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
  const sd = Math.sqrt(gaps.reduce((a, b) => a + (b - mean) ** 2, 0) / gaps.length);
  ok('swell: a wave every few seconds (3 to 12 s apart on average)', mean > 3 && mean < 12, `${mean.toFixed(2)} s over ${peaks.length} waves`);
  ok('swell: never a metronome (the gaps vary by more than a quarter of their mean)', sd / mean > 0.25, `sd ${sd.toFixed(2)} s of ${mean.toFixed(2)} s`);
  ok('swell: it breathes between 0.2 and 1, never to silence', lo >= 0.2 && lo < 0.35 && hi > 0.9 && hi <= 1, `${lo.toFixed(3)}..${hi.toFixed(3)}`);
  const heights = peaks.map((t) => M.swell(t - 0.05));
  ok('swell: waves come in sets (the big ones are a third bigger than the small)', Math.max(...heights) > Math.min(...heights) * 1.33, `${Math.min(...heights).toFixed(2)}..${Math.max(...heights).toFixed(2)}`);
  let roughMean = 0;
  let calmMean = 0;
  for (let t = 0; t < 300; t += 0.1) {
    roughMean += M.swell(t, 1);
    calmMean += M.swell(t, 0);
  }
  ok('swell: a rough sea fills the gaps between waves', roughMean > calmMean * 1.15, `${(roughMean / 3000).toFixed(3)} rough, ${(calmMean / 3000).toFixed(3)} calm`);
  ok('breaker: up in a sixth of the wave, then a long wash back', M.breaker(0) === 0 && M.breaker(0.16) === 1 && M.breaker(0.5) > 0.25 && M.breaker(0.5) < 0.4 && M.breaker(0.99) < 0.07);
  let laps = 0;
  let was = 0;
  for (let t = 0; t < 60; t += 0.02) {
    const v = M.lap(t);
    if (v > 0.6 && was <= 0.6) laps++;
    was = v;
  }
  ok('lapping: a slap every second or two, between 0.2 and 1', laps >= 30 && laps <= 80 && M.lap(0.3) >= 0.2 && M.lap(0.3) <= 1, `${laps} in a minute`);
}

/* ---- the slots: recorded, with a synth under each ---- */
{
  const man = JSON.parse(src('assets/sounds/manifest.json')).slots;
  const lic = src('assets/sounds/LICENSES.md');
  const credits = src('src/ui/credits.js');
  const sea = src('src/features/ocean/sea.js');
  for (const [slot, page] of [['loop.surf', 'https://bigsoundbank.com/sea-waves-s0698.html'], ['loop.lapping', 'https://bigsoundbank.com/pontoon-marina-s1444.html']]) {
    const d = man[slot];
    ok(`${slot}: in the manifest, a lazy loop`, d && d.loop === true && d.lazy === true && d.end > d.start + 4);
    const size = d ? statSync(new URL(`assets/sounds/${d.file}`, root)).size : Infinity;
    ok(`${slot}: its file is under the per-file cap (${MAX_FILE / 1024} KB) and the brief's 250 KB`, size <= MAX_FILE && size <= 250 * 1024, `${size} B`);
    const row = lic.split('\n').find((l) => l.startsWith('| `' + slot + '`')) || '';
    ok(`${slot}: LICENSES.md names its file, CC0 and its source page`, row.includes(d.file) && row.includes('CC0 1.0') && row.includes(page), row.slice(0, 120));
    ok(`${slot}: credited on the Credits screen`, credits.includes(page) && credits.includes(`<code>${slot}</code>`));
    ok(`${slot}: the voice asks for it by name and plays its own loop points`, sea.includes(`'${slot}'`) && /loopStart = a/.test(sea));
  }
  ok('fallback: the synth is built whether or not there is a recording (noise through filters, no file)', /noiseSource\(true\)\.connect\(surfHp\)/.test(sea) && /surfHp\.connect\(this\.surfLp\)/.test(sea) && /noiseSource\(true\)\.connect\(this\.lapBp\)/.test(sea));
  ok('fallback: with no recording the synth carries all of it; with one it steps back under it', /const under = recS \? SYNTH_UNDER : 1/.test(sea) && M.SYNTH_UNDER > 0 && M.SYNTH_UNDER < 0.5);
  ok('a recording is let go when the sea has been silent a while (its decoded audio freed)', /_letGo\('loop\.surf'\)/.test(sea) && /s\.drop\(slot\)/.test(sea));
  // Memory: one aeroplane's whole set with the sea on top still fits the decode budget.
  const m4a = (f) => {
    const buf = readFileSync(new URL(`assets/sounds/${f}`, root));
    const i = buf.indexOf('mvhd');
    return buf.readUInt32BE(i + 20) / buf.readUInt32BE(i + 16);
  };
  const eager = Object.keys(man).filter((s) => !man[s].lazy);
  const once = (list) => [...new Set(list.flatMap((s) => [].concat(man[s].file)))].reduce((a, f) => a + m4a(f), 0);
  const skylark = once([...eager, 'loop.piston', 'loop.surf']);
  const liner = once([...eager, 'loop.jet', 'loop.cabin', 'loop.surf']);
  ok(`memory: a light aircraft's set with the surf fits ${MAX_SECONDS} s decoded; an airliner's too`, skylark <= MAX_SECONDS && liner <= MAX_SECONDS, `${skylark.toFixed(1)} s, ${liner.toFixed(1)} s`);
  const total = [...new Set(Object.values(man).flatMap((d) => [].concat(d.file)))].reduce((a, f) => a + statSync(new URL(`assets/sounds/${f}`, root)).size, 0);
  ok(`every recording together is under the session's budget (${MAX_TOTAL / 1024} KB)`, total <= MAX_TOTAL, `${total} B`);
}

/* ---- where it sits ---- */
{
  const wiring = src('src/features/ocean-ambience.js');
  const later = src('src/features/later.js');
  const sw = src('sw.js');
  ok('lazy: it arrives with the second bundle (features/later.js), after the menu', later.includes("import './ocean-ambience.js';"));
  const main = src('src/main.js');
  ok('lazy: main.js does not import it', !/ocean-ambience|ocean\/sea|ocean\/maths/.test(main));
  for (const f of ['src/features/ocean-ambience.js', 'src/features/ocean/sea.js', 'src/features/ocean/maths.js']) ok(`offline: ${f} is in sw.js's precache`, sw.includes(`'${f}'`));
  const pre = sw.slice(sw.indexOf('const PRECACHE = ['), sw.indexOf('];', sw.indexOf('const PRECACHE = [')));
  ok('the recordings are not precached (fetched only with sound on)', !pre.includes('sea-surf.m4a') && !pre.includes('sea-lapping.m4a'));
  ok('muted (how the game starts): nothing built, nothing probed', /if \(muted && !sea\.hold\) \{\s*sea\.park\(\);\s*return;/.test(wiring));
  ok('sound still starts muted (settings default muted: true)', /muted:\s*true/.test(src('src/core/storage.js')));
  ok('the probe is not every frame: a third of a second near the shore, 1.5 s away from it, never high up', /S\.probeT = p\.dist < Infinity \? 0\.33 : 1\.5/.test(wiring) && /agl > AGL_GONE \+ 50/.test(wiring));
  const W = await load('src/features/ocean-ambience.js').catch(() => null);
  ok('the voice is set twenty times a second, not every frame', /if \(S\.acc < TICK\) return;/.test(wiring) && /export const TICK = 0\.05;/.test(wiring), String(W && W.TICK));
  ok('the menus take the sea with them (GameAudio.hush is wrapped)', /audio\.hush = function/.test(wiring) && /sea\.silence\(\)/.test(wiring));
  ok('the engines are never turned down for it: it touches no engine gain', !/engine\.out|jet\.out|buses\.engine|bus\('engine'\)/.test(wiring + src('src/features/ocean/sea.js')));
  ok('it is on the environment bus (the Environment volume and its switch)', /bus\('environment'\)/.test(src('src/features/ocean/sea.js')));
  ok('no sound is ever played by a test or a tool here: no afplay / say', !/afplay|\bsay\b /.test(wiring));
}

report();
