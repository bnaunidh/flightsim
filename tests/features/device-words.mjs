/**
 * Say the right thing on every device (Clear Air, 2026-11-26; PLAN.md step 2).
 * From the files, no browser:
 *   - every Flight School line, as a touch screen shows it (touch-words.js),
 *     names no key: the audit found "Look around with C" on an iPad;
 *   - the engine pad is called ENGINE, and every touch sentence that names it
 *     says ENGINE (it said "Tap ENGINE" over a pad reading START);
 *   - the seizure warning's "Enter continues" is only for a keyboard;
 *   - the first-flight speed tip has a touch wording.
 *   node tests/features/device-words.mjs
 */
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

const TW = await import(new URL('src/ui/touch-words.js', root));
const tut = read('src/game/tutorial.js');
const lines = [...tut.matchAll(/^\s+text: '((?:[^'\\]|\\.)*)'/gm)].map((m) => m[1]);
ok('Flight School has its lines', lines.length >= 10, `${lines.length}`);
const keyish = /<kbd>|\b(?:Press|press|Hold|hold) (?:Shift|Ctrl|Space|Esc|Enter|[A-Z])\b|\bwith [A-Z]\b(?! [a-z])|\b[QEWASDCI] (?:nudges|to)\b/;
const leaks = lines.map((t) => [t, TW.touchWording(t)]).filter(([, w]) => keyish.test(w));
ok('every Flight School line, on a touch screen, names no key', leaks.length === 0, leaks.map(([, w]) => w).join(' | ').slice(0, 300));
const bare = lines.filter((t) => /\b(?:with|Press|press|Hold|hold) (?:Shift|Ctrl|[A-Z])\b(?!<)/.test(t.replace(/<kbd>[^<]*<\/kbd>/g, '')));
ok('…because every key in them is written as a <kbd> (the one form touch-words.js can find)', bare.length === 0, bare.join(' | ').slice(0, 300));

const touch = read('src/ui/touch.js');
ok('the engine pad says ENGINE and its state, not START / STOP', /ENGINE<small class="tp-state">\$\{state\}<\/small>/.test(touch) && !/running \? 'STOP' : 'START'/.test(touch));
const words = read('src/ui/touch-words.js') + read('src/ui/hud-rotor.js') + read('src/features/warnings.js');
ok('every touch sentence that names the engine pad says ENGINE', /Tap ENGINE to start the engine/.test(words) && !/Tap START/.test(words));

const si = read('src/ui/safety-intro.js');
ok('the seizure warning says "Enter continues" only where there is a keyboard', /coarsePointer\(\) \? '' : 'Enter continues · '/.test(si));
ok('the first-flight speed tip has a touch wording', /first number in the bar along the top/.test(read('src/main.js')));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
