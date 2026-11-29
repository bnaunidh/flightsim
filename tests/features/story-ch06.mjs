/**
 * Node checks for SIGNAL ZERO chapter 6, MAYDAY (src/story/ch06-mayday.js).
 *
 *   node tests/features/story-ch06.mjs
 *
 * What node can see without a browser:
 *   1. the chapter graph — it ships sixth, lazily, with Dev mode off too; two
 *      beats in one flight in the Meridian 220 over Ironhead; every step has
 *      an objective, a check, a target and (where it lasts) a checkpoint;
 *   2. the places on Ironhead's ground: the air start over the sea west of
 *      the base, the final's join on 09's centreline, the Range Control hut;
 *   3. the drill as rules — handle, bottle one, a wait, bottle two, trim, in
 *      that order and no other — the dead engine's handling through the
 *      flight model's own lost-engine terms, and the medal table;
 *   4. the script (Mara's checklist, the MAYDAY, Guardian Two's "flames out,
 *      still smoking", the Colonel sees it), File 06, the recap, the
 *      achievements, and warnings.js's hold-mode fire;
 *   5. resume from every step.
 */

globalThis.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0,
    height: 0,
    style: {},
    classList: { add() {}, toggle() {}, remove() {} },
    addEventListener() {},
    appendChild() {},
    querySelector: () => null,
    querySelectorAll: () => [],
    setAttribute() {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
  getElementById: () => null,
  documentElement: { classList: { toggle() {}, add() {} } },
};

const root = new URL('../../', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
const { readFileSync } = await import('node:fs');

let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
}

const Chapters = await imp('src/story/chapters.js');
const Script = await imp('src/story/script.js');
const Save = await imp('src/story/save.js');
const Ch6 = await imp('src/story/ch06-mayday.js');
const { MAPS } = await imp('src/world/maps.js');
const { AIRCRAFT } = await imp('src/aircraft/types.js');
const T = await imp('src/world/terrain.js');
const A = await imp('src/world/airport.js');
const LZ = await imp('src/game/landing-zone.js');
const DH = await imp('src/aircraft/damage-handling.js');
const Ach = await imp('src/features/achievements/data.js');
const Rules = await imp('src/features/achievements/rules.js');

const mod = Ch6.CHAPTER_6;
const [CR, ES] = mod.beats;
const P = Ch6.PLACE;

/* ------------------------------------------------------------------ *
 * 1. The graph.
 * ------------------------------------------------------------------ */
{
  Chapters.setDevCheck(() => false);
  const entry = Chapters.CHAPTERS.find((c) => c.id === 'ch06-mayday');
  ok('ch6: the sixth chapter ships to everyone, lazily', !!entry && entry.available && !entry.dev && typeof entry.load === 'function' && !entry.module && entry.n === 6 && entry.game === 'flight' && entry.map === 'airbase' && entry.vehicle === 'Meridian 220');
  const loaded = await Chapters.loadModule(entry);
  ok('ch6: loadModule brings the chapter in and it is this module', loaded === mod && entry.module === mod);
  const shippedN = Chapters.availableChapters().map((c) => c.n);
  ok('ch6: the shipped chapters run 1-6 with no gaps (Dev mode off); 7 onward are still coming soon', shippedN.join() === '1,2,3,4,5,6' && Chapters.CHAPTERS.filter((c) => c.n >= 7).every((c) => !Chapters.chapterOffered(c)), shippedN.join());
  ok('ch6: the tile is 6-8 minutes and keeps the bible\'s blurb', entry.minutes >= 6 && entry.minutes <= 8 && /engine on fire/.test(entry.blurb) && /fighters/.test(entry.blurb));
  ok('ch6: two beats in one flight — the cruise, then the escort (continues)', mod.beats.length === 2 && CR.id === 'story-ch06-cruise' && ES.id === 'story-ch06-escort' && ES.continues === true && !CR.continues);
  ok('ch6: the Meridian 220 over Ironhead in the late afternoon, cumulus and gusts', [CR, ES].every((b) => b.map === 'airbase' && b.aircraft === 'meridian' && b.weather.condition === 'cloudy' && b.weather.windSpeedKts >= 10) && MAPS.some((m) => m.id === 'airbase') && AIRCRAFT.find((a) => a.id === 'meridian').name === 'Meridian 220');
  ok('ch6: story defs, hidden from every board', [CR, ES].every((b) => b.game === 'story' && b.hidden === true && b.category === 'story'));
  ok('ch6: five objectives — the cruise, the fire drill, one engine, MAYDAY and the escort, the landing', mod.objectives.length === 5 && /Cruise/.test(mod.objectives[0]) && /fire handle/.test(mod.objectives[1]) && /bottle two/.test(mod.objectives[1]) && /one engine/.test(mod.objectives[2]) && /MAYDAY/.test(mod.objectives[3]) && /Guardian/.test(mod.objectives[3]) && /emergency services/.test(mod.objectives[4]));
  ok('ch6: a briefing — one line, three bullets, a route of four places', mod.briefing.line.length > 20 && mod.briefing.bullets.length === 3 && mod.briefing.route.length === 4 && mod.briefing.route.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[2]));
  const labels = [CR.startLabel, ...CR.steps.map((s) => s.checkpoint), ES.startLabel, ...ES.steps.map((s) => s.checkpoint)].filter((l) => l !== false);
  ok('ch6: checkpoints in the bible\'s order — air start, the fire, fire out, fighters joined, on final', labels.join('|') === 'Air start|The fire|Fire out|Engine secured|Fighters joined|On final|Short final|Landed', labels.join('|'));
  ok('ch6: only the seconds-long steps opt out of a checkpoint (the drill\'s items, the half-minute cruise, trim before the beat\'s own save, the MAYDAY call)', [...CR.steps, ...ES.steps].filter((s) => s.checkpoint === false).map((s) => s.id).join() === 'cruise,handle,bottle1,trim,mayday');
  ok('ch6: every step has an id, text, a check and a target', [...CR.steps, ...ES.steps].every((s) => s.id && typeof s.text === 'string' && s.text.length > 10 && typeof s.check === 'function' && typeof s.target === 'function'));
  ok('ch6: the emergency scene is declared on the runway for the vectors (beside the runway, never on it)', Array.isArray(ES.scenes) && ES.scenes[0].step === 'vectors' && ES.scenes[0].avoidRunway === true && ES.scenes[0].crews.fire >= 2);
  ok('ch6: the hooks the director calls', ['enterChapter', 'leaveChapter', 'medal', 'finale', 'update', 'onFail', 'onBeatDone', 'key'].every((k) => typeof mod[k] === 'function'));
  ok('ch6: difficulty modes Story / Pilot / Ace, kind to strict', Ch6.DIFF.story.fireLimit > Ch6.DIFF.pilot.fireLimit && Ch6.DIFF.pilot.fireLimit > Ch6.DIFF.ace.fireLimit && Ch6.DIFF.story.yaw < Ch6.DIFF.ace.yaw);
  ok('ch6: iPad wording — the drill says "tap" on a touch screen and names the key at a keyboard', (() => {
    const h = CR.steps.find((s) => s.id === 'handle');
    const b = CR.steps.find((s) => s.id === 'bottle1');
    mod.enterChapter(fakeApi({ touch: true }));
    const t1 = h.text + b.text;
    mod.enterChapter(fakeApi({ touch: false }));
    const t2 = h.text + b.text;
    return /tap PULL HANDLE/.test(t1) && /tap BOTTLE 1/.test(t1) && !/tap/.test(t2) && /press/.test(t2);
  })());
  Chapters.setDevCheck(() => true);
}

function fakeApi({ touch = false } = {}) {
  return { sim: { touch, runner: {}, aircraft: null }, data: { flags: { files: [] } }, difficulty: 'pilot', tracker() {}, say() {}, notify() {}, lowerThird() {} };
}

/* ------------------------------------------------------------------ *
 * 2. The places, on Ironhead's ground.
 * ------------------------------------------------------------------ */
T.applyMap('airbase');
A.refreshRunways();
{
  ok('place: the air start is over the sea well west of the base, at 8,000 ft, heading 090', T.heightAt(P.start.x, P.start.z) < 0 && P.start.x < -15000 && Math.abs(P.start.y - 8000 * 0.3048) < 1 && P.start.headingDeg === 90);
  const td = P.touchdown;
  ok('place: runway 09\'s touchdown is on the runway, in its landing zone', LZ.inZone(td, LZ.runwayZones()) && T.isOnRunway(td.x, td.z) && Math.abs(td.y - 300) < 2, `${td.x}, ${td.y}, ${td.z}`);
  const j = P.join;
  ok('place: the final\'s join is 9 km out on 09\'s centreline, about 2,800 ft over the field, over open ground', Math.abs(td.x - j.x - 9000) < 1 && Math.abs(j.z - td.z) < 1 && j.y - td.y > 800 && T.heightAt(j.x, j.z) < j.y - 500);
  // The straight in from the join: the plain's western rise stands 67 m over the field 1.5 km out, so 09's slope is a steep 4.5°.
  let low = Infinity;
  for (let d = 9000; d > 700; d -= 50) {
    const x = td.x - d;
    low = Math.min(low, td.y + d * Math.tan((Ch6.SLOPE_DEG * Math.PI) / 180) - T.heightAt(x, td.z));
  }
  ok('place: the 4.5° slope from the join to the touchdown clears the ground by 30 m all the way to the last 700 m (the field itself)', Ch6.SLOPE_DEG === 4.5 && low > 30, `${low.toFixed(0)} m at the least`);
  ok('place: the Range Control hut (File 06) is the map\'s own pad, on the plain north-west of the field', T.heightAt(P.hut.x, P.hut.z) > 250 && MAPS.find((m) => m.id === 'airbase').scenery.pads.some((p) => p.name === 'Range Control' && Math.hypot(p.x - P.hut.x, p.z - P.hut.z) < 100));
}

/* ------------------------------------------------------------------ *
 * 3. The drill, the engine, the medals.
 * ------------------------------------------------------------------ */
{
  const d = Ch6.DIFF.pilot;
  const k = { fire: false, fireOut: false, handle: false, bottle1: false, bottle2: false, trimmed: false, bottle1At: null };
  ok('drill: nothing to do before the fire', Ch6.nextItem(k, d, 0) === null);
  k.fire = true;
  ok('drill: the fire handle first', Ch6.nextItem(k, d, 0).id === 'handle');
  k.handle = true;
  ok('drill: then bottle one', Ch6.nextItem(k, d, 1).id === 'bottle1');
  k.bottle1 = true;
  k.bottle1At = 2;
  ok('drill: then a wait — the first bottle gets its few seconds — then bottle two', Ch6.nextItem(k, d, 3).id === 'wait' && Ch6.nextItem(k, d, 2 + d.secondBottleAfter).id === 'bottle2');
  k.bottle2 = true;
  ok('drill: nothing while the second bottle works', Ch6.nextItem(k, d, 9) === null);
  k.fire = false;
  k.fireOut = true;
  ok('drill: fire out, then the rudder trim; then nothing', Ch6.nextItem(k, d, 10).id === 'trim' && Ch6.nextItem({ ...k, trimmed: true }, d, 11) === null);
  // The dead engine, through the flight model's own terms.
  const spec = AIRCRAFT.find((a) => a.id === 'meridian').aero;
  const dead = DH.handlingFor({}, { engines: [{ x: Ch6.ENGINE_X }], engineCount: 2 }, spec);
  const trimmed = DH.handlingFor({}, { engines: [{ x: Ch6.ENGINE_X * Ch6.TRIM_LEFT }], engineCount: 2 }, spec);
  ok('engine: number two out — half the thrust, and the nose swings towards it (right: a yaw to the left is negative)', dead && Math.abs(dead.thrust - 0.5) < 1e-9 && dead.yawArm < 0 && Math.abs(dead.yawArm + Ch6.ENGINE_X) < 1e-9);
  ok('engine: trimmed, the same half thrust with a quarter of the yaw', trimmed && Math.abs(trimmed.thrust - 0.5) < 1e-9 && Math.abs(trimmed.yawArm / dead.yawArm - Ch6.TRIM_LEFT) < 1e-9);
  ok('engine: the nacelle is out on the right wing, below it', Ch6.NACELLE[0] > 4 && Ch6.NACELLE[1] < 0);
  const bronze = Ch6.verdict({ fireAt: 50, bottle2At: 120, landing: { score: 55, vs: -3 } });
  const silver = Ch6.verdict({ fireAt: 50, bottle2At: 80, landing: { score: 75, vs: -2.4 } });
  const gold = Ch6.verdict({ fireAt: 50, bottle2At: 66, landing: { score: 90, vs: -1.1 } });
  const hard = Ch6.verdict({ fireAt: 50, bottle2At: 66, landing: { score: 90, vs: -2.0 } });
  ok('medal: bronze is landed; silver the drill inside 40 s and a landing ≥ 70', bronze.medal === 'bronze' && silver.medal === 'silver', `${bronze.medal} ${silver.medal}`);
  ok('medal: gold the drill inside 20 s, a landing ≥ 85 and the One-Engine Greaser (< 1.5 m/s)', gold.medal === 'gold' && hard.medal === 'silver');
  ok('medal: the score is 0..100, better is higher, and the breakdown names the drill, the landing and the greaser', [bronze, silver, gold].every((v) => v.score >= 0 && v.score <= 100) && gold.score > silver.score && silver.score > bronze.score && gold.breakdown.map((b) => b.label).join('|') === 'Fire drill|Landing|One-Engine Greaser');
}

/* ------------------------------------------------------------------ *
 * 4. The script, the file, the achievements, the fire.
 * ------------------------------------------------------------------ */
{
  const own = Object.keys(Script.LINES).filter((id) => Script.chapterOfLine(id) === 6);
  ok('script: chapter 6 has lines, 40 or fewer', own.length >= 20 && own.length <= 40, `${own.length}`);
  ok('script: every line has a cast member; the Colonel is first seen here, and Ironhead Approach and Guardian Two are new', own.every((id) => Script.CAST[Script.LINES[id].who]) && Script.CAST.alvarez.firstSeen === 6 && Script.CAST.ironhead.firstSeen === 6 && Script.CAST.guardian2.firstSeen === 6 && Script.CAST.guardian2.look.kind === 'helmet');
  ok('script: Mara reads the checklist in the room — handle, bottle one, still burning, bottle two', ['c6-mara-3', 'c6-mara-4', 'c6-mara-5'].every((id) => Script.LINES[id].who === 'mara' && Script.LINES[id].radio === false) && /handle/i.test(Script.LINES['c6-mara-3'].text) && /Bottle one/.test(Script.LINES['c6-mara-4'].text) && /Still burning. Bottle two/.test(Script.LINES['c6-mara-5'].text));
  ok('script: the MAYDAY, Guardian Two\'s report, and the Colonel sees it', /Mayday, mayday, mayday/.test(Script.LINES['c6-lark-3'].text) && /trailing smoke/.test(Script.LINES['c6-g2-1'].text) && /still smoking/.test(Script.LINES['c6-g2-1'].text) && /What in the world/.test(Script.LINES['c6-alvarez-3'].text) && /radar/.test(Script.LINES['c6-s-alvarez-1'].text) && /reserve commission/.test(Script.LINES['c6-s-alvarez-3'].text));
  ok('script: RANGE CONTROL\'s phase two in capitals, no contractions, and never a threat', ['c6-range-1', 'c6-range-2'].every((id) => Script.LINES[id].text === Script.LINES[id].text.toUpperCase() && !/'|’/.test(Script.LINES[id].text) && !/DESTROY|KILL/.test(Script.LINES[id].text)) && /PHASE TWO: ESCORT/.test(Script.LINES['c6-range-1'].text) && /FORTY-EIGHT HOURS/.test(Script.LINES['c6-range-2'].text));
  ok('script: the fail lines are kind (nobody hurt, go again)', ['c6-fail-fire', 'c6-fail-crash'].every((id) => /again|retry|checkpoint/i.test(Script.LINES[id].text) && !/dead|died|killed/i.test(Script.LINES[id].text)));
  ok('script: parody names only — no real airline, maker or country in chapters 5-6', Object.keys(Script.LINES).filter((id) => /^c[56]-/.test(id)).every((id) => !/\b(Boeing|Airbus|Lockheed|Embraer|Bombardier|United|Delta|Air Force One|F-22|Raptor)\b/i.test(Script.LINES[id].text)));
  ok('file: File 06 is the Kittiwake boundary sign at Ironhead\'s Range Control hut', Script.FILES.f06 && Script.FILES.f06.chapter === 'ch06-mayday' && /KITTIWAKE RANGE/.test(Script.FILES.f06.text) && /Range Control hut/.test(Script.FILES.f06.where));
  ok('recap: chapter 6\'s "Previously on" is three short lines', Script.RECAPS['ch06-mayday'].length === 3 && Script.RECAPS['ch06-mayday'].every((l) => l.split(/\s+/).length <= 14));
  const a1 = Ach.ACHIEVEMENTS.find((a) => a.id === 'story-two-bottles');
  const a2 = Ach.ACHIEVEMENTS.find((a) => a.id === 'story-one-engine-greaser');
  ok('achievements: "Two Bottles" (finish) and "One-Engine Greaser" (style) exist in the story group', !!a1 && a1.name === 'Two Bottles' && a1.group === 'story' && !!a2 && a2.tier === 'silver');
  const store = { unlocked: {}, progress: {} };
  const out = Rules.applyEvent(store, 'storyChapter', { chapter: 'ch06-mayday', medal: 'gold', style: ['one-engine-greaser'], secrets: [], files: ['f06'] });
  const got = (Array.isArray(out) ? out : out && out.unlocked ? out.unlocked : []).map((u) => (typeof u === 'string' ? u : u.id));
  const unlocked = Object.keys(store.unlocked || {});
  ok('achievements: finishing chapter 6 with the greaser unlocks both', (got.includes('story-two-bottles') || unlocked.includes('story-two-bottles')) && (got.includes('story-one-engine-greaser') || unlocked.includes('story-one-engine-greaser')), JSON.stringify({ got, unlocked }));
  const W = readFileSync(new URL('src/features/warnings.js', root), 'utf8');
  ok('warnings: a hold-mode fire — neither the handle nor the 25 s clock puts it out; putOutFire does, with a smoke trail of its own length', /if \(F\.hold\) return;/.test(W) && /function putOutFire\(sim, \{ smoke = 5, rough = false \} = \{\}\)/.test(W) && /putOutFire: \(o\) => putOutFire\(sim, o\)/.test(W) && /get fireHandle\(\)/.test(W) && /smokeUntil/.test(W));
  ok('warnings: the right-hand engine can burn (side +1), and a caller may name the nacelle', /W\.fire\.side > 0 \? 1 : -1/.test(W) && /const at = W\.fire\.at;/.test(W));
}

/* ------------------------------------------------------------------ *
 * 5. Resume from every checkpoint.
 * ------------------------------------------------------------------ */
{
  const CH = Chapters.CHAPTERS.map((c) => ({ id: c.id, available: c.available, beats: c.module ? c.module.beats : [] }));
  const bad = [];
  let n = 0;
  mod.beats.forEach((b, bi) => {
    b.steps.forEach((s, si) => {
      const data = Save.blank();
      data.chapter = mod.id;
      data.beat = b.id;
      data.step = si;
      data.checkpoint = typeof s.checkpoint === 'string' ? s.checkpoint : b.startLabel;
      data.pose = Save.sanitisePose({ game: 'flight', map: b.map, aircraft: b.aircraft, pos: [-12000, 2000, 300], quat: [0, 0, 0, 1], vel: [100, 0, 0] });
      const back = Save.migrate(JSON.parse(JSON.stringify(data)));
      const p = Save.resumePlan(back, CH);
      n++;
      if (!(p.kind === 'resume' && p.exact && p.beatIndex === bi && p.step === si && p.beat === b.id)) bad.push(`${b.id}#${si}:${JSON.stringify(p)}`);
    });
  });
  ok('resume: a save at every step of both beats resumes exactly there', bad.length === 0 && n === 11, bad.slice(0, 3).join(' ') || `${n} checkpoints`);
  const K = mod._state;
  K.t = 80;
  K.fire = true;
  K.fireAt = 51;
  K.handle = true;
  K.handleAt = 54;
  K.engineDead = true;
  K.bottle1 = false;
  K.said = { 'c6-mara-3': true };
  const saved = JSON.parse(JSON.stringify(CR.save()));
  ok('resume: the cruise\'s save() is small plain data (where the drill is, the lines said…)', saved.fire === true && saved.handle === true && saved.bottle1 === false && saved.fireAt === 51 && saved.said.includes('c6-mara-3') && JSON.stringify(saved).length < 600);
  K.fire = K.handle = K.engineDead = false;
  K.fireAt = K.handleAt = null;
  K.said = {};
  const lostSet = [];
  CR.resume(saved, { runner: { step: { id: 'bottle1' } }, sim: { aircraft: { set lost(v) { lostSet.push(v); } }, warnings: null } });
  ok('resume: the cruise\'s resume() puts the drill back where it was, number two shut down', K.fire === true && K.handle === true && K.bottle1 === false && K.fireAt === 51 && K.said['c6-mara-3'] === true && lostSet.length === 1 && lostSet[0] && lostSet[0].engines[0].x > 0);
  // After chapter 6 the pointer goes to chapter 7, which has not shipped: TO BE CONTINUED.
  Chapters.setDevCheck(() => false);
  const done = Save.blank();
  for (const id of ['ch01-the-glint', 'ch02-fire-line', 'ch03-range-control', 'ch04-low-water', 'ch05-the-bridge', 'ch06-mayday']) Save.recordChapter(done, id, { medal: 'silver', score: 80, time: 400 });
  done.chapter = 'ch07-dark-road';
  const plan = Save.resumePlan(done, Chapters.offeredChapters());
  ok('after: Continue after chapter 6 is TO BE CONTINUED from chapter 6 (chapter 7 has not shipped)', plan.kind === 'tbc' && plan.last === 'ch06-mayday', JSON.stringify(plan));
  Chapters.setDevCheck(() => true);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
