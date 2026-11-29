/**
 * Node checks for the story's credits (src/story/credits.js) and the save
 * fields that keep them honest (src/story/save.js), plus the cinema's scene
 * planning (src/story/cinema.js planScene) that the chapter 3 freeze fix
 * relies on.
 *
 *   node tests/features/story-credits.mjs
 *
 *   - the medal ladder: bronze < silver < gold, in line with the missions
 *     (a Hard danger mission pays up to 500; a gold chapter on Pilot 600);
 *   - first finish pays in full; a better medal pays the difference; a
 *     replay pays a tenth; no amount of replays out-earns one mission;
 *   - Files pay 50 once each; New game keeps what was paid;
 *   - the save keeps `paid` and `paidFiles` through migrate();
 *   - a scene's planned length covers all its lines, never more than its
 *     authored length + SCENE_STRETCH_MAX.
 */

globalThis.localStorage = (() => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
})();

const Cr = await import('../../src/story/credits.js');
const Save = await import('../../src/story/save.js');
const Prog = await import('../../src/game/progression.js');

let pass = 0;
let fail = 0;
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else fail++;
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
}

// The ladder.
const b = Cr.medalPay('bronze');
const s = Cr.medalPay('silver');
const g = Cr.medalPay('gold');
ok('ladder: bronze < silver < gold on Pilot', b < s && s < g, `${b} / ${s} / ${g}`);
ok('ladder: Story pays less, Ace more', Cr.medalPay('gold', 'story') < g && Cr.medalPay('gold', 'ace') > g, `${Cr.medalPay('gold', 'story')} / ${Cr.medalPay('gold', 'ace')}`);
const hardDanger = Prog.maxPayout({ difficulty: 'Hard', category: 'rescue' });
const mediumJob = Prog.maxPayout({ difficulty: 'Medium', category: 'delivery' });
ok('in line with the missions: bronze ≈ a Medium job, gold a little over a Hard danger mission', b >= mediumJob * 0.8 && b <= mediumJob * 1.2 && g >= hardDanger && g <= hardDanger * 1.4, `job ${mediumJob}, hard danger ${hardDanger}`);
ok('every figure is a round 5', [b, s, g, Cr.medalPay('silver', 'story'), Cr.medalPay('bronze', 'ace')].every((n) => n % 5 === 0));

// First, better, replay.
const first = Cr.chapterPayout(0, 'silver');
ok('first finish pays the medal in full', first.credits === s && first.paid === s && first.why === 'first');
const same = Cr.chapterPayout(first.paid, 'silver');
ok('a replay at the same medal pays a tenth, and the paid figure stays', same.credits === Math.round((s * Cr.REPLAY_SHARE) / 5) * 5 && same.paid === s && same.why === 'replay', `${same.credits}`);
const worse = Cr.chapterPayout(first.paid, 'bronze');
ok('a worse medal on a replay pays a tenth of its own, and the paid figure stays', worse.credits < same.credits + 1 && worse.paid === s);
const better = Cr.chapterPayout(first.paid, 'gold');
ok('a better medal pays only the difference', better.credits === g - s && better.paid === g && better.why === 'better');
const ace = Cr.chapterPayout(better.paid, 'gold', 'ace');
ok('the same medal on Ace pays the difference too', ace.credits === Cr.medalPay('gold', 'ace') - g && ace.why === 'better');
let farmed = 0;
let paid = Cr.chapterPayout(0, 'gold').paid;
for (let i = 0; i < 10; i++) farmed += Cr.chapterPayout(paid, 'gold').credits;
ok('no farming: a six-minute replay pays less than the worst finish of a Medium job, and ten pay no more than one first gold', Cr.chapterPayout(paid, 'gold').credits < Prog.payoutFor(mediumJob, 0) && farmed <= g, `${farmed} for ten replays; a Medium job pays ${Prog.payoutFor(mediumJob, 0)}-${mediumJob} each`);

// Files.
const f1 = Cr.filesPayout(['f03'], ['f01', 'f03'], []);
ok('a found File pays 50, once', f1.credits === Cr.FILE_PAY && f1.ids.join() === 'f03');
ok('a File already paid pays nothing', Cr.filesPayout(['f03'], ['f03'], ['f03']).credits === 0);
ok('a File not found pays nothing', Cr.filesPayout(['f03'], [], []).credits === 0);

// The debrief's small print.
ok('the note says first / difference / replay', /first finish/.test(Cr.payNote({ why: 'first' }, 'silver')) && /difference/.test(Cr.payNote({ why: 'better' }, 'gold')) && /replay/.test(Cr.payNote({ why: 'replay' }, 'gold')));

// The save keeps it.
const raw = Save.blank();
raw.chapters['ch01-the-glint'] = { done: true, medal: 'gold', score: 90, bestTime: 300, style: [], paid: 600 };
raw.flags.paidFiles = ['f01', 7];
const m = Save.migrate(JSON.parse(JSON.stringify(raw)));
ok('migrate keeps a chapter\'s paid figure', m.chapters['ch01-the-glint'].paid === 600);
ok('migrate keeps the paid Files (strings only)', m.flags.paidFiles.join() === 'f01');
const old = Save.migrate({ chapters: { 'ch01-the-glint': { done: true, medal: 'silver', score: 70 } } });
ok('a save from before credits paid nothing: paid 0, so its next finish pays in full once', old.chapters['ch01-the-glint'].paid === 0 && Cr.chapterPayout(old.chapters['ch01-the-glint'].paid, 'silver').why === 'first');
Save.recordChapter(m, 'ch01-the-glint', { medal: 'silver', score: 60, time: 400 });
ok('recordChapter keeps the paid figure', m.chapters['ch01-the-glint'].paid === 600);

// The scene plan (the chapter 3 freeze fix).
globalThis.document = undefined;
const Cin = await import('../../src/story/cinema.js');
const { LINES } = await import('../../src/story/script.js');
const apron = { dur: 18, beats: [{ at: 0.8, line: 'c3-h-mara-1' }, { at: 3.6, line: 'c3-h-lark-1' }, { at: 6.6, line: 'c3-h-mara-2' }, { at: 10.4, line: 'c3-h-mara-3' }, { at: 14.2, line: 'c3-h-mara-4' }] };
const need = apron.beats.reduce((a, x) => a + Cin.sceneLineSeconds(LINES[x.line].text), 0.8);
const plan = Cin.planScene(apron, 0);
ok('scene plan: chapter 3\'s apron runs long enough to read all five lines', plan >= need && plan <= apron.dur + Cin.SCENE_STRETCH_MAX, `${plan.toFixed(1)} s for ${need.toFixed(1)} s of lines`);
const lead = Cin.planScene(apron, 3.5);
ok('scene plan: a lead-in line pushes it on, still capped', lead >= plan && lead <= apron.dur + Cin.SCENE_STRETCH_MAX, `${lead.toFixed(1)} s`);
ok('scene plan: a scene with no lines keeps its authored length', Cin.planScene({ dur: 8, beats: [{ at: 1, fn() {} }] }) === 8);
ok('scene plan: never shorter than authored', Cin.planScene({ dur: 20, beats: [{ at: 1, line: 'c3-h-mara-1' }] }) === 20);

console.log(`\nstory-credits: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
