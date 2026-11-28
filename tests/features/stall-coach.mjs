/**
 * Flight School's stall coach (src/game/tutorial.js stallCoach): the owner,
 * 2026-11-27, "incase a stall happens in training school it'll tell you how
 * to get out of it". Run: node tests/features/stall-coach.mjs
 */

const NOOP = () => {};
const el = () => ({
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
});
globalThis.document = {
  createElement: el,
  body: { appendChild() {} },
  head: { appendChild() {} },
  getElementById: () => null,
  documentElement: { classList: { toggle() {}, add() {} } },
};
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
globalThis.window = globalThis.window || { addEventListener() {} };


const root = new URL('../../', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  — ${detail}` : ''}`);
}
const TU = await imp('src/game/tutorial.js');
const said = [];
const cards = [];
const ac = { stalled: false, onGround: false, crashed: false };
const ctx = { ac, data: {}, sim: { speak: (t, v) => said.push({ t, v }), hud: { notify: (t, k) => cards.push({ t, k }) } } };
const step = (secs, dt = 1 / 30) => { for (let t = 0; t < secs; t += dt) TU.TUTORIAL.tick(ctx, dt); };
ok('the lesson has a frame hook for the coach', typeof TU.TUTORIAL.tick === 'function');
step(1);
ok('flying normally: nothing said', said.length === 0 && cards.length === 0);
ac.stalled = true;
step(0.5);
ok('a stall: the instructor says how to recover, once', said.length === 1 && said[0].v === 'instructor' && /nose down/i.test(said[0].t) && /full power/i.test(said[0].t), JSON.stringify(said));
ok('...and a card spells it out, in words both a keyboard and an iPad fit', cards.length === 1 && cards[0].k === 'warn' && /nose down/i.test(cards[0].t) && !/<kbd>|Shift|press/i.test(cards[0].t), cards[0] && cards[0].t);
step(3);
ok('still stalled: not repeated', said.length === 1 && cards.length === 1);
ac.stalled = false;
step(1);
ok('not yet praised after one second of flying', said.length === 1);
step(1.5);
ok('flying again for two seconds: praised', said.length === 2 && /recovered/i.test(said[1].t), said[1] && said[1].t);
ac.stalled = true;
step(1);
ok('a second stall straight after: no nagging inside the gap', said.length === 2, `${TU.STALL_COACH_GAP} s gap`);
ac.stalled = false;
step(TU.STALL_COACH_GAP + 1);
ac.stalled = true;
step(0.2);
ok('after the gap: coached again', said.length === 3);
ac.stalled = false; ac.onGround = true;
step(3);
ok('a stall ending on the ground: no praise', said.length === 3);
ac.onGround = false; ac.crashed = false;
const ctx2 = { ac: { stalled: true, onGround: true, crashed: false }, data: {}, sim: ctx.sim };
const n = said.length;
for (let i = 0; i < 30; i++) TU.TUTORIAL.tick(ctx2, 1 / 30);
ok('a stall flag on the ground (taxiing) says nothing', said.length === n);
console.log(`\nstall-coach: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
