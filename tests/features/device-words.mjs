/**
 * Say the right thing on every device (Clear Air, 2026-11-26; PLAN.md step 2).
 * From the files, no browser:
 *   - every Flight School line, as a touch screen shows it (touch-words.js),
 *     names no key: the audit found "Look around with C" on an iPad;
 *   - the engine pad reads START / STOP again (v81.4's pad, back with the old
 *     HUD on 2026-11-27), and every touch sentence that names it says START
 *     (v81.4 said "Tap ENGINE" over a pad reading START);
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

/*
 * And every mission's, job's and event's line (glitch hunt, 2026-11-26): the
 * objective AND the hint, which the Flight School check above never read.
 * On an iPad the hints said "Ctrl takes power off", "Space is the brakes",
 * "Let go of W A S D", and the objectives "squawk 7500: press the controls".
 * Dev-console entries (devActions) are not for players and are left out.
 */
{
  const { readdirSync } = await import('node:fs');
  const files = [
    ...readdirSync(new URL('src/game/', root)).filter((f) => f.endsWith('.js')).map((f) => `src/game/${f}`),
    ...readdirSync(new URL('src/features/', root)).filter((f) => f.endsWith('.js')).map((f) => `src/features/${f}`),
    // Chapter 1 is the one that is out; 2-4 are locked ("Coming soon") and get their touch pass when they open.
    ...readdirSync(new URL('src/story/', root)).filter((f) => f.endsWith('.js') && !/^ch0[2-9]|^ch1/.test(f)).map((f) => `src/story/${f}`),
  ];
  const leak = /\bSPACE\b|<kbd>|\b(?:Shift|Ctrl|Esc)\b|\b(?:Press|press|Hold|hold|Tap|tap) (?:Space|Enter|[A-Z0-9])\b(?! [A-Z])|\(Space\)|W A S D|\bwith [A-Z]\b|\bor [ADQEWS]\b|(?:press|Press|Tap|tap) the controls|the controls or|with BRAKES|throttle [a-z ]{0,12}with the throttle/;
  const bad = [];
  let n = 0;
  for (const f of files) {
    const src = read(f).replace(/devActions: \[[\s\S]*?\n  \],/g, '');
    for (const m of src.matchAll(/^\s+(text|hint): (['"`])((?:(?!\2)[^\\\n]|\\.)*)\2/gm)) {
      n++;
      const w = TW.touchWording(m[3].replace(/\\'/g, "'"));
      if (leak.test(w)) bad.push(`${f.split('/').pop()}: ${w}`);
    }
  }
  ok('the missions, jobs and events have their lines', n > 250, `${n}`);
  ok('every objective and hint, on a touch screen, names no key and never says "press the controls"', bad.length === 0, bad.join(' | ').slice(0, 400));
  const ramp = TW.touchWording('Lower the cargo ramp — press 6, or tap OPEN RAMP — and hold.');
  ok('"press 6, or tap OPEN RAMP" reads as the tap', ramp === 'Lower the cargo ramp — tap OPEN RAMP — and hold.', ramp);
  ok('a hint with a bare key name is reworded ("Ctrl takes power off")', !/Ctrl/.test(TW.touchWording('Hold Shift until the green power bar is all the way up. Ctrl takes power off.')));
  const glint = TW.touchWording('Cole Bannerman is up there too. Catch it first: get alongside (400 m) and press SPACE.');
  ok('the story\'s briefing names the PHOTO button, and the briefing screen runs its lines through touchWording on a touch device',
    /tap PHOTO/.test(glint) && /onTouch\(\) \? touchWording\(t\) : t/.test(read('src/story/ui.js')) && /Tap GO · starts on its own/.test(read('src/story/ui.js')), glint);
  ok('a line with no key in it is still untouched', TW.touchWording('Turn left to about south (180°).') === 'Turn left to about south (180°).');
}

// Flight School has one voice: Ground's "Taxi and hold" and Approach's "report your intentions" are not said over the instructor.
{
  const { TUTORIAL } = await import(new URL('src/game/tutorial.js', root));
  const q = (TUTORIAL.radio && TUTORIAL.radio.quiet) || [];
  ok('Flight School keeps the generic "Taxi and hold" and "report your intentions" calls off the air', q.includes('start') && q.includes('airborne') && !q.includes('clearance'), q.join(', '));
  const dir = read('src/game/atc-director.js');
  ok('…and those are the keys the radio uses for them', /this\.once\('start'\)/.test(dir) && /this\.once\('airborne'\)/.test(dir) && /mr\.quiet\.includes\(key\)/.test(dir));
}

const touch = read('src/ui/touch.js');
ok('the engine pad reads START / STOP (v81.4\'s pad)', /running \? 'STOP' : 'START'/.test(touch) && !/tp-state/.test(touch));
const words = read('src/ui/touch-words.js') + read('src/ui/hud-rotor.js') + read('src/features/warnings.js');
ok('every touch sentence that names the engine pad says START', /Tap START to start the engine/.test(words) && !/[Tt]ap ENGINE|ENGINE pad/.test(words));

const si = read('src/ui/safety-intro.js');
ok('the seizure warning says "Enter continues" only where there is a keyboard', /coarsePointer\(\) \? '' : 'Enter continues · '/.test(si));
ok('the first-flight speed tip has a touch wording', /first number in the bar along the top/.test(read('src/main.js')));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
