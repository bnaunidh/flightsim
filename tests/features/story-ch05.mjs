/**
 * Node checks for SIGNAL ZERO chapter 5, THE BRIDGE (src/story/ch05-the-bridge.js).
 *
 *   node tests/features/story-ch05.mjs
 *
 * What node can see without a browser:
 *   1. the chapter graph — it ships fifth, lazily, with Dev mode off too; one
 *      beat in the Skyhook on Gateway; every step has an objective, a check,
 *      a target and a checkpoint; the bible's five objectives and checkpoints;
 *   2. the route, on Gateway's real height field: every road on dry land, the
 *      tunnel's two ends either side of runway 09/27, the bridge deck at 56 m
 *      between the ramps, the junctions in drive order, the stop mid-deck;
 *   3. the pure rules — sight, the meter's fill and drain (and not in the
 *      tunnel), the call windows, the truck's pace and its stop — and the
 *      medal table;
 *   4. the script (Cole turns, Teague's "paperwork error", RANGE CONTROL on
 *      the police band in capitals), File 05, the recap, the achievements;
 *   5. resume: a save at every step resumes exactly there, and the beat's
 *      save() is small plain data that resume() takes back.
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
const Ch5 = await imp('src/story/ch05-the-bridge.js');
const { MAPS } = await imp('src/world/maps.js');
const { AIRCRAFT } = await imp('src/aircraft/types.js');
const T = await imp('src/world/terrain.js');
const Ach = await imp('src/features/achievements/data.js');
const Rules = await imp('src/features/achievements/rules.js');

const mod = Ch5.CHAPTER_5;
const [B] = mod.beats;
const P = Ch5.PLACE;

/* ------------------------------------------------------------------ *
 * 1. The graph.
 * ------------------------------------------------------------------ */
{
  Chapters.setDevCheck(() => false);
  const entry = Chapters.CHAPTERS.find((c) => c.id === 'ch05-the-bridge');
  ok('ch5: the fifth chapter ships to everyone, lazily (available, not dev-only, a load(), no module until asked)', !!entry && entry.available && !entry.dev && typeof entry.load === 'function' && !entry.module && entry.n === 5 && entry.game === 'heli' && entry.map === 'gateway' && entry.vehicle === 'Skyhook H-3');
  const loaded = await Chapters.loadModule(entry);
  ok('ch5: loadModule brings the chapter in and it is this module', loaded === mod && entry.module === mod);
  const shippedN = Chapters.availableChapters().map((c) => c.n);
  ok('ch5: the shipped chapters run from 1 with no gaps and include 5 (Dev mode off)', shippedN.length >= 5 && shippedN.every((n, i) => n === i + 1), shippedN.join());
  ok('ch5: the tile is 6-8 minutes and keeps the bible\'s blurb', entry.minutes >= 6 && entry.minutes <= 8 && /fake papers/.test(entry.blurb) && /reporter/.test(entry.blurb));
  ok('ch5: one beat, the Skyhook on Gateway by day, gusty', mod.beats.length === 1 && B.id === 'story-ch05-chase' && B.map === 'gateway' && B.aircraft === 'harrier' && B.weather.time === 'day' && B.weather.windSpeedKts >= 12 && MAPS.some((m) => m.id === 'gateway') && AIRCRAFT.find((a) => a.id === 'harrier').name === 'Skyhook H-3');
  ok('ch5: a story def, hidden from every board', B.game === 'story' && B.hidden === true && B.category === 'story');
  ok('ch5: five objectives, as the bible lists them', mod.objectives.length === 5 && /truck/.test(mod.objectives[0]) && /sight/.test(mod.objectives[1]) && /junction/.test(mod.objectives[2]) && /tunnel/.test(mod.objectives[3]) && /box/.test(mod.objectives[4]));
  ok('ch5: a briefing — one line, three bullets, a route of four real places', mod.briefing.line.length > 20 && mod.briefing.bullets.length === 3 && mod.briefing.route.length === 4 && mod.briefing.route.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[2]));
  const labels = [B.startLabel, ...B.steps.map((s) => s.checkpoint)];
  ok('ch5: checkpoints in the bible\'s order — lift-off, first sighting, the interchange, the tunnel, the bridge', labels.join('|') === 'Lift-off|First sighting|The interchange|The tunnel|Out of the tunnel|The bridge|Boxed in', labels.join('|'));
  ok('ch5: every step has an id, text, a check and a target (a marker from the first second)', B.steps.every((s) => s.id && typeof s.text === 'string' && s.text.length > 10 && typeof s.check === 'function' && typeof s.target === 'function'));
  ok('ch5: every step rolls a save (a heli in a hover is a safe place to save)', B.steps.every((s) => s.rolling === true));
  ok('ch5: the hooks the director calls', ['enterChapter', 'leaveChapter', 'medal', 'finale', 'update', 'onFail', 'onBeatDone', 'key'].every((k) => typeof mod[k] === 'function'));
  ok('ch5: difficulty modes Story / Pilot / Ace, kind to strict', Ch5.DIFF.story.sight > Ch5.DIFF.pilot.sight && Ch5.DIFF.pilot.sight > Ch5.DIFF.ace.sight && Ch5.DIFF.story.drain > Ch5.DIFF.pilot.drain && Ch5.DIFF.pilot.drain > Ch5.DIFF.ace.drain && Ch5.DIFF.story.speed < Ch5.DIFF.ace.speed && Ch5.DIFF.story.window > Ch5.DIFF.ace.window);
  ok('ch5: iPad wording — the call steps say "tap CALL" on a touch screen and the key at a keyboard', (() => {
    const step = B.steps.find((s) => s.id === 'junction1');
    mod.enterChapter(fakeApi({ touch: true }));
    const touch = step.text;
    mod.enterChapter(fakeApi({ touch: false }));
    const keys = step.text;
    return /tap CALL/.test(touch) && !/tap/.test(keys) && /press/.test(keys);
  })());
  Chapters.setDevCheck(() => true);
}

function fakeApi({ touch = false } = {}) {
  return {
    sim: { touch, runner: {}, aircraft: null },
    data: { flags: { files: [] } },
    difficulty: 'pilot',
    tracker() {},
    say() {},
    notify() {},
  };
}

/* ------------------------------------------------------------------ *
 * 2. The route, on Gateway's own ground.
 * ------------------------------------------------------------------ */
T.applyMap('gateway');
{
  const dry = (pts) => pts.every(([x, z]) => T.heightAt(x, z) > 2);
  ok('route: every leg of every road is on dry land', dry(Ch5.roundRoute(Ch5.ROUTE_A)) && dry(Ch5.roundRoute(Ch5.ROUTE_B)) && dry(Ch5.roundRoute(Ch5.ROUTE_C)));
  ok('route: the tunnel\'s south end is south of runway 09/27 and its north and west ends north of it, all on the island', P.portalS.z > 60 && P.portalN.z < -60 && P.portalW.z < -60 && [P.portalS, P.portalN, P.portalW].every((p) => T.heightAt(p.x, p.z) > 20));
  ok('route: the tunnel passes under the runway (it is the only way across)', T.isOnAnyRunway(P.portalS.x, 0, 0));
  ok('route: the bridge road meets the bridge\'s south end on land, the strait under the deck', T.heightAt(104, -3240) > 5 && T.heightAt(100, -4000) < 0 && T.heightAt(100, -4950) > 0);
  ok('route: the deck is level at 56 m mid-strait and ramps down to the land at the south end', Ch5.deckY(104, -4000) === 56 && Math.abs(Ch5.deckY(104, -3250) - (T.heightAt(104, -3250) + 0.6)) < 0.8 && Ch5.deckY(130, -4000) === null);
  ok('route: drive order — junction one, the tunnel, the tunnel exit, junction three, the deck, the stop', Ch5.S_JUNCTION[0] < Ch5.S_JUNCTION[1] && Ch5.S_JUNCTION[1] <= Ch5.S_TUNNEL_IN + 5 && Ch5.S_TUNNEL_IN < Ch5.S_TUNNEL_OUT && Ch5.S_TUNNEL_OUT < Ch5.S_JUNCTION[2] && Ch5.S_JUNCTION[2] < Ch5.S_DECK && Ch5.S_DECK < Ch5.S_STOP && Ch5.S_STOP <= Ch5.DRIVE.len, [...Ch5.S_JUNCTION, Ch5.S_TUNNEL_IN, Ch5.S_TUNNEL_OUT, Ch5.S_DECK, Ch5.S_STOP].map(Math.round).join());
  const stop = Ch5.DRIVE.at(Ch5.S_STOP);
  ok('route: the box-in stops it mid-deck, between the towers, over the water', stop.z < P.bridge.towers[1] && stop.z > P.bridge.towers[0] && Math.abs(stop.x - P.laneX) < 2 && Ch5.surfaceY(stop.x, stop.z) === 56);
  // Pace: the drive takes 6-7 minutes at Pilot's speed, so the chapter is 6-8 with the lift-off and the scenes.
  let s = 0;
  let v = 0;
  let t = 0;
  while (s < Ch5.S_STOP - 0.5 && t < 1200) {
    const want = Ch5.truckWant(s, Ch5.DIFF.pilot);
    v += Math.max(-3.6 / 30, Math.min(2.2 / 30, want - v));
    s += Math.max(0, v) / 30;
    t += 1 / 30;
  }
  ok('route: at Pilot\'s pace the truck reaches the stop in 5½-7 minutes, and stops there', t > 330 && t < 420 && Ch5.truckWant(Ch5.S_STOP - 0.1) < 1.2, `${Math.round(t)} s`);
  ok('route: it slows under the runway and brakes for the box-in', Ch5.truckWant((Ch5.S_TUNNEL_IN + Ch5.S_TUNNEL_OUT) / 2) < Ch5.DIFF.pilot.speed && Ch5.truckWant(Ch5.S_STOP - 40) < 15);
  const gate = P.gate;
  ok('route: the cargo gatehouse (File 05) stands at the east end of Airport Way, beside the road', Math.hypot(gate.x - Ch5.ROUTE_A[0][0], gate.z - Ch5.ROUTE_A[0][1]) < 60 && T.heightAt(gate.x, gate.z) > 20);
}

/* ------------------------------------------------------------------ *
 * 3. The rules and the medals.
 * ------------------------------------------------------------------ */
{
  const truck = (s, x, y, z) => ({ s, group: { position: { x, y, z } } });
  const ac = (x, y, z) => ({ pos: { x, y, z } });
  ok('rule: in sight inside the range, out of it beyond, and never while it is under the runway', Ch5.inSight(ac(0, 100, 0), truck(1000, 300, 40, 0)) && !Ch5.inSight(ac(0, 100, 0), truck(1000, 900, 40, 0)) && !Ch5.inSight(ac(0, 100, 0), truck((Ch5.S_TUNNEL_IN + Ch5.S_TUNNEL_OUT) / 2, 10, 40, 0)));
  let m = 1;
  for (let i = 0; i < 100; i++) m = Ch5.meterStep(m, { seen: false, counting: true, dt: 0.1 });
  const after10 = m;
  for (let i = 0; i < 10; i++) m = Ch5.meterStep(m, { seen: true, counting: true, dt: 0.1 });
  ok('rule: the meter drains over 24 s out of sight (Pilot) and fills again in 5 s', Math.abs(after10 - (1 - 10 / 24)) < 0.01 && Math.abs(m - (after10 + 0.2)) < 0.01, `${after10.toFixed(2)} → ${m.toFixed(2)}`);
  ok('rule: nothing drains while it is not counting (before the first sighting, in the tunnel)', Ch5.meterStep(0.6, { seen: false, counting: false, dt: 5 }) === 0.6);
  ok('rule: the meter is clamped to 0..1', Ch5.meterStep(0.99, { seen: true, counting: true, dt: 9 }) === 1 && Ch5.meterStep(0.01, { seen: false, counting: true, dt: 9 }) === 0);
  ok('rule: a call window opens either side of each junction, and closes once that one is called', Ch5.callWindow(Ch5.S_JUNCTION[0] - 50) === 0 && Ch5.callWindow(Ch5.S_JUNCTION[0] + 300) === -1 && Ch5.callWindow(Ch5.S_JUNCTION[2] + 20) === 2 && Ch5.callWindow(Ch5.S_JUNCTION[0], [true, false, false]) === -1);
  const bronze = Ch5.verdict({ calls: [true, false, false], unseenT: 30 });
  const silver = Ch5.verdict({ calls: [true, true, true], unseenT: 6, rightExit: false });
  const gold = Ch5.verdict({ calls: [true, true, true], unseenT: 2, rightExit: true, bridgeRun: true });
  const noRun = Ch5.verdict({ calls: [true, true, true], unseenT: 2, rightExit: true, bridgeRun: false });
  ok('medal: bronze is boxed in; silver needs every call and under 8 s out of sight', bronze.medal === 'bronze' && silver.medal === 'silver' && Ch5.verdict({ calls: [true, true, true], unseenT: 9 }).medal === 'bronze', `${bronze.medal} ${silver.medal}`);
  ok('medal: gold needs the right tunnel exit and the Bridge Run as well', gold.medal === 'gold' && noRun.medal === 'silver');
  ok('medal: the score is 0..100, better is higher, and the breakdown names sight, calls, tunnel and Bridge Run', [bronze, silver, gold].every((v) => v.score >= 0 && v.score <= 100) && gold.score > silver.score && silver.score > bronze.score && gold.breakdown.map((b) => b.label).join('|') === 'Out of sight|Calls|Tunnel|Bridge Run');
}

/* ------------------------------------------------------------------ *
 * 4. The script, the file, the achievements.
 * ------------------------------------------------------------------ */
{
  const own = Object.keys(Script.LINES).filter((id) => Script.chapterOfLine(id) === 5);
  ok('script: chapter 5 has lines, 40 or fewer', own.length >= 20 && own.length <= 40, `${own.length}`);
  ok('script: every line the chapter speaks has a cast member, and the new one (Gateway Police) has a colour, a radio voice and a look', own.every((id) => Script.CAST[Script.LINES[id].who]) && Script.CAST.police && /^#[0-9a-f]{6}$/i.test(Script.CAST.police.colour) && Script.CAST.police.firstSeen === 5);
  ok('script: Cole is the driver and turns — "red flag", "ten grand to burn junk", "I\'m in"', /red flag/.test(Script.LINES['c5-s-cole-2'].text) && /burn junk/.test(Script.LINES['c5-s-cole-4'].text) && /in\./.test(Script.LINES['c5-s-cole-4'].text) && Script.LINES['c5-s-cole-1'].who === 'cole');
  ok('script: Teague, on air: "An unfortunate paperwork error." (his first scene)', /unfortunate paperwork error/.test(Script.LINES['c5-s-teague-1'].text) && Script.CAST.teague.firstSeen === 5);
  ok('script: the thread moves on and stays open — RANGE CONTROL on the police band (capitals, no contractions), T-minus fifty hours, and the papers name Cape Vessel', Script.LINES['c5-range-1'].who === 'range' && Script.LINES['c5-range-1'].text === Script.LINES['c5-range-1'].text.toUpperCase() && /FIFTY HOURS/.test(Script.LINES['c5-range-1'].text) && /police band/.test(Script.LINES['c5-lark-3'].text) && /Cape Vessel/.test(Script.LINES['c5-s-priya-1'].text));
  ok('script: Priya rides in the left seat (in the room, not on the radio)', ['c5-priya-1', 'c5-priya-2', 'c5-priya-4', 'c5-priya-5'].every((id) => Script.LINES[id].who === 'priya' && Script.LINES[id].radio === false));
  ok('script: the fail lines are kind (nobody hurt, go again)', ['c5-fail-lost', 'c5-fail-crash'].every((id) => /again|checkpoint/i.test(Script.LINES[id].text) && !/dead|died|killed/i.test(Script.LINES[id].text)));
  ok('file: File 05 is the custody papers — Head of Range Security, Cape Vessel — found at the cargo gatehouse', Script.FILES.f05 && Script.FILES.f05.chapter === 'ch05-the-bridge' && /Range Security/.test(Script.FILES.f05.text) && /Cape Vessel/.test(Script.FILES.f05.text) && /gatehouse/.test(Script.FILES.f05.where));
  ok('recap: chapter 5\'s "Previously on" is three short spoiler-safe lines', Script.RECAPS['ch05-the-bridge'].length === 3 && Script.RECAPS['ch05-the-bridge'].every((l) => l.split(/\s+/).length <= 14));
  const a1 = Ach.ACHIEVEMENTS.find((a) => a.id === 'story-red-flag');
  const a2 = Ach.ACHIEVEMENTS.find((a) => a.id === 'story-bridge-run');
  ok('achievements: "Red Flag" (finish) and "Bridge Run" (style) exist in the story group', !!a1 && a1.group === 'story' && a1.name === 'Red Flag' && !!a2 && a2.group === 'story' && a2.tier === 'silver');
  const store = { unlocked: {}, progress: {} };
  const out = Rules.applyEvent(store, 'storyChapter', { chapter: 'ch05-the-bridge', medal: 'gold', style: ['bridge-run', 'right-exit'], secrets: [], files: ['f05'] });
  const got = (Array.isArray(out) ? out : out && out.unlocked ? out.unlocked : []).map((u) => (typeof u === 'string' ? u : u.id));
  const unlocked = Object.keys(store.unlocked || {});
  ok('achievements: finishing chapter 5 with the Bridge Run unlocks both', (got.includes('story-red-flag') || unlocked.includes('story-red-flag')) && (got.includes('story-bridge-run') || unlocked.includes('story-bridge-run')), JSON.stringify({ got, unlocked }));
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
      data.pose = Save.sanitisePose({ game: 'heli', map: b.map, aircraft: b.aircraft, pos: [0, 120, 600], quat: [0, 0, 0, 1], vel: [0, 0, 0] });
      const back = Save.migrate(JSON.parse(JSON.stringify(data)));
      const p = Save.resumePlan(back, CH);
      n++;
      if (!(p.kind === 'resume' && p.exact && p.beatIndex === bi && p.step === si && p.beat === b.id)) bad.push(`${b.id}#${si}:${JSON.stringify(p)}`);
    });
  });
  ok('resume: a save at every step resumes exactly there', bad.length === 0 && n === 6, bad.slice(0, 3).join(' ') || `${n} checkpoints`);
  const K = mod._state;
  K.t = 120;
  K.meter = 0.7;
  K.unseenT = 3.5;
  K.calls = [true, false, false];
  K.sighted = true;
  K.moving = true;
  K.truck = { s: 2400, v: 21, group: { position: { x: 0, y: 0, z: 0 } } };
  K.said = { 'c5-priya-3': true };
  const saved = JSON.parse(JSON.stringify(B.save()));
  ok('resume: the beat\'s save() is small plain data (the truck\'s place, the meter, the calls, the lines said…)', saved.s === 2400 && saved.meter === 0.7 && saved.calls.join() === 'true,false,false' && saved.said.includes('c5-priya-3') && JSON.stringify(saved).length < 700, `${JSON.stringify(saved).length} bytes`);
  K.truck = null;
}

/* ------------------------------------------------------------------ *
 * 6. Unlock order: after chapter 4, Continue is chapter 5.
 * ------------------------------------------------------------------ */
{
  Chapters.setDevCheck(() => false);
  const done = Save.blank();
  for (const id of ['ch01-the-glint', 'ch02-fire-line', 'ch03-range-control', 'ch04-low-water']) Save.recordChapter(done, id, { medal: 'silver', score: 80, time: 400 });
  done.chapter = 'ch05-the-bridge';
  const plan = Save.resumePlan(done, Chapters.offeredChapters());
  ok('after: with Dev mode off, Continue after chapter 4 starts chapter 5', plan.kind === 'start' && plan.chapter === 'ch05-the-bridge', JSON.stringify(plan));
  Chapters.setDevCheck(() => true);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
