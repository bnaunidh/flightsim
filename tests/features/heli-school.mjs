/**
 * THE HELICOPTER SCHOOL — First Light (the Rotors page's Tutorial) and the lines round it, from the
 * files and the real coach, no browser (heli sweep, 2026-11-28: "fix helicopter sim" / "and helicopter school").
 *
 *   node tests/features/heli-school.mjs
 *
 * What it pins, each found by playing the lesson on a desktop and on an emulated iPad (1024 x 768, 820 x 1180):
 *   - the coach: settling, a fast drop near the ground and a stick held hard over each get the instructor's
 *     words once (lower the collective a touch, stick forward, fly out of it; lever up; let go), a word of
 *     praise when it is flying again, nothing for an ordinary assisted descent, and the touch words name the
 *     lever and the stick, never a key;
 *   - a helicopter sinking fast is no longer told "Stall! Lower the nose and add power" (an aeroplane's words);
 *   - the lesson's hover talks about the hover, not a winch cable ("Cable running — hold it exactly there");
 *   - no "Tap here to get out" door on the pad in the lesson (it sat over the machine under the rotor);
 *   - every helicopter hint, on a touch screen, names no key: "Q and E are the pedals", "let go of W, or S to
 *     brake", "hold Ctrl all the way down" (which read "slide the throttle down all the way down");
 *   - a map chosen a moment before a flight is built before the flight spawns, not after it (First Light
 *     started on its pad and a moment later the Skyhook was on the runway 2 km away, the lesson waiting);
 *   - the smoke chip is placed again while a flight settles (it sat over the round map for 2 s on an iPad).
 */
import { readFileSync } from 'node:fs';

const NOOP = () => {};
const el = () => ({
  getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
  width: 0,
  height: 0,
  style: {},
  classList: { add() {}, toggle() {}, remove() {}, contains: () => false },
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
const read = (p) => readFileSync(new URL(p, root), 'utf8');

let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  — ${detail}` : ''}`);
}

const THREE = await imp('src/vendor/three.module.js');
const H = await imp('src/game/missions-heli.js');
const TW = await imp('src/ui/touch-words.js');
const C = await imp('src/game/heli-coach.js');
const { rotorSinkLine } = C;
const keyish = /<kbd>|\b(?:Shift|Ctrl)\b|\bQ and E\b|\bW A S D\b|\bwith [A-Z]\b|\bor [ADQEWS]\b|\b(?:Press|press|Hold|hold|Tap|tap) [A-Z]\b|the controls|down all the way down/;

/* ------------------------------------------------------------ the coach */
{
  const fl = H.HELI_MISSIONS.find((d) => d.id === 'firstlight');
  const mh = read('src/game/missions-heli.js');
  ok('First Light is the helicopter\'s lesson (lesson: true), loads the coach off the first load and ticks it', !!(fl && fl.lesson) && /import\('\.\/heli-coach\.js'\)\.then\(\(m\) => \{ ctx\.data\.coach = m\.heliCoach; \}\)/.test(mh) && /if \(ctx\.data\.coach\) ctx\.data\.coach\(ctx, dt\);/.test(mh));
  ok('…and heli-coach.js is precached (sw.js)', /'src\/game\/heli-coach\.js'/.test(read('sw.js')));

  const run = ({ touch = false, assist = true, frames }) => {
    const said = [];
    const cards = [];
    const ac = {
      onGround: false, crashed: false, engineOn: true, hoverAssist: assist, vs: 0, agl: 40,
      rotor: { heightAbove: 40, vrs: 0 }, omega: new THREE.Vector3(), pitch: 0, bank: 0,
      readouts() { return { pitch: this.pitch, bank: this.bank }; },
    };
    const ctx = { ac, data: {}, sim: { touch: touch ? {} : null, speak: (t) => said.push(t), hud: { notify: (t) => cards.push(t) } } };
    for (const f of frames) {
      Object.assign(ac, f.ac || {});
      Object.assign(ac.rotor, f.rotor || {});
      for (let i = 0; i < Math.round((f.secs || 1) * 30); i++) C.heliCoach(ctx, 1 / 30);
    }
    return { said, cards, data: ctx.data };
  };

  const settle = run({ assist: false, frames: [{ secs: 1 }, { rotor: { vrs: 0.6, heightAbove: 60 }, ac: { vs: -9 }, secs: 2 }, { rotor: { vrs: 0 }, ac: { vs: -1 }, secs: 3 }] });
  ok('settling high up: the instructor says lower the collective, stick forward, fly out of it — once', settle.said.filter((t) => /settling/i.test(t)).length === 1 && /lower the collective/i.test(settle.said[0]) && /stick forward/i.test(settle.said[0]) && /fly out of it/i.test(settle.said[0]), settle.said.join(' | '));
  ok('…the card says it too, with the keys on a keyboard', /Settling!/.test(settle.cards[0] || '') && /\bW\b/.test(settle.cards[0]), settle.cards[0]);
  ok('…and once it is flying again, a word of praise', settle.said.some((t) => /Nicely recovered/.test(t)), settle.said.join(' | '));

  const settleT = run({ touch: true, frames: [{ rotor: { vrs: 0.6, heightAbove: 60 }, ac: { vs: -9 }, secs: 1 }] });
  ok('on a touch screen the card names the lever and the stick, no key', /lever/.test(settleT.cards[0] || '') && /stick/.test(settleT.cards[0]) && !keyish.test(settleT.cards[0]), settleT.cards[0]);

  const twice = run({ frames: [{ rotor: { vrs: 0.6, heightAbove: 60 }, ac: { vs: -9 }, secs: 1 }, { rotor: { vrs: 0 }, ac: { vs: 0 }, secs: 3 }, { rotor: { vrs: 0.6 }, ac: { vs: -9 }, secs: 1 }] });
  ok(`a second settle straight after is not nagged at (a ${C.HELI_COACH_GAP} s gap)`, twice.said.filter((t) => /settling/i.test(t)).length === 1, twice.said.join(' | '));

  const low = run({ assist: false, frames: [{ rotor: { heightAbove: 8 }, ac: { vs: -5 }, secs: 1 }] });
  const lowA = run({ frames: [{ rotor: { heightAbove: 12 }, ac: { vs: -6 }, secs: 1 }, { rotor: { heightAbove: 3 }, ac: { vs: -1 }, secs: 1 }] });
  ok('…but not while the assist is bringing it down to cushion it (passes 12 m at 6 m/s, as measured)', lowA.said.length === 0, lowA.said.join(' | '));
  ok('dropping fast near the ground: lever up and cushion her', /Lever up/.test(low.said[0] || '') && /Raise the collective/.test(low.cards[0] || ''), `${low.said[0]} / ${low.cards[0]}`);

  const much = run({ touch: true, frames: [{ ac: { bank: 45 }, secs: 1 }, { ac: { bank: 3 }, secs: 3 }] });
  ok('the stick held hard over: let go, she levels herself (touch words), then "That is better"', /Let go/.test(much.said[0] || '') && /Let go of the stick/.test(much.cards[0] || '') && !keyish.test(much.cards[0]) && much.said.some((t) => /better/.test(t)), `${much.said.join(' | ')} / ${much.cards[0]}`);

  const ordinary = run({ frames: [{ rotor: { heightAbove: 68, vrs: 0.32 }, ac: { vs: -8.5 }, secs: 4 }, { rotor: { heightAbove: 20, vrs: 0 }, ac: { vs: -3 }, secs: 3 }, { ac: { pitch: -29 }, secs: 3 }] });
  ok('nothing for what the assist does on its own: Ctrl held from 68 m (-8.5 m/s, R.vrs 0.32 as measured), W held (29° nose down)', ordinary.said.length === 0 && ordinary.cards.length === 0, ordinary.said.join(' | '));
  const deep = run({ frames: [{ rotor: { vrs: 0.7, heightAbove: 60 }, ac: { vs: -11 }, secs: 1 }] });
  ok('…but a deep settle with the assist on is coached', deep.said.length === 1 && /settling/.test(deep.said[0]), deep.said.join(' | '));

  const ground = run({ frames: [{ ac: { onGround: true, vs: -5, bank: 40 }, rotor: { heightAbove: 0, vrs: 0.6 }, secs: 2 }] });
  ok('and nothing on the ground', ground.said.length === 0);
}

/* ------------------------------------------------- the sinking toast */
{
  ok('a helicopter sinking fast high up: settle words', /Settling!/.test(rotorSinkLine(60, false)) && /fly out of it/.test(rotorSinkLine(60, true)));
  ok('…low down: lever up, cushion her (no "fly out" without the room)', /cushion/.test(rotorSinkLine(10, true)) && !/fly out/.test(rotorSinkLine(10, false)));
  ok('…its touch words name no key', !keyish.test(rotorSinkLine(60, true)) && !keyish.test(rotorSinkLine(10, true)));
  const main = read('src/main.js');
  ok('main.js: the rotor\'s STALL toast is rotorSinkLine (heli-coach.js), not the aeroplane\'s "Lower the nose and add power"', /m\.rotorSinkLine\(ac\.rotor && ac\.rotor\.heightAbove, !!this\.touch\)/.test(main) && !/Stall! Lower the nose and add power/.test(main));
}

/* ------------------------------------------------- the lesson's hover */
{
  const src = read('src/game/missions-heli.js');
  ok('First Light\'s hover is spec lesson: true', /seconds: 5, drain: 0\.7, lesson: true/.test(src));
  ok('…and with it the hover lines talk about the hover, not a cable or a winch', /lesson \? 'That is a hover — hold it right there\.' : (this\.landed \? '[^']*' : )?'Cable running/.test(src) && /lesson \? 'Lost it\./.test(src) && /const w = lesson \? '' : ' for the winch';/.test(src) && /Too low\$\{w\}/.test(src));
  const onfoot = read('src/features/onfoot.js');
  ok('no "get out" door in the helicopter\'s lesson (nor Flight School)', /def\.lesson && sim\.runner\.status === 'running'/.test(onfoot) && /&& !lesson;/.test(onfoot));
}

/* --------------------------------------------------- the touch words */
{
  const files = ['src/game/missions-heli.js', 'src/game/more/heli.js', 'src/game/more/heli-fun.js'];
  const lines = [];
  for (const f of files) for (const m of read(f).matchAll(/(['`])((?:(?!\1)[^\\\n]|\\.){12,})\1/g)) if (/\b(?:Shift|Ctrl|W|S|Q|E)\b/.test(m[2]) && /[a-z] [a-z]/.test(m[2])) lines.push(m[2].replace(/\\'/g, "'"));
  const bad = lines.map((t) => TW.touchWording(t).replace(/the throttle/g, 'the lever')).filter((w) => keyish.test(w));
  ok('the helicopter missions have key-named lines to check', lines.length > 15, `${lines.length}`);
  ok('every one of them, on a touch screen, names no key (Q and E, W or S, Ctrl all the way down)', bad.length === 0, bad.join(' | ').slice(0, 500));
  ok('"Q and E are the pedals" names the strip', /strip along the bottom is the pedals/.test(TW.touchWording('Q and E are the pedals. They spin the nose without moving the machine anywhere.')));
  ok('"turn right on the spot with E" says which way to slide it', /slide the bottom strip right/.test(TW.touchWording('Good. Now turn right on the spot with E, until you are facing the sea.')));
}

/* ------------------------------------------- the map before the flight */
{
  const main = read('src/main.js');
  ok('setMap holds its build as pending until it has run, and startMode runs it before the flight spawns',
    /this\._pendingMap = run;/.test(main) && /if \(this\._pendingMap !== run\) return;/.test(main) && /if \(this\._pendingMap && !this\._worldBuilding\) this\._pendingMap\(\);/.test(main));
  const fun = read('src/features/fun/ui.js');
  ok('the smoke chip is placed again every quarter second while a flight settles', /this\._settle = 2;/.test(fun) && /this\.placeT = this\._settle > 0 \? 0\.25 : 2;/.test(fun));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
