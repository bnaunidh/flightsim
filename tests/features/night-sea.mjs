/**
 * THE SEA BY NIGHT: the colour of shallow water is sunlight scattered back up through it, so
 * by night it is the moon's and goes by how much moon there is. Day and sunset are untouched.
 *   node tests/features/night-sea.mjs
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
let pass = 0;
let fail = 0;
const ok = (c, m, d = '') => {
  if (c) pass++;
  else {
    fail++;
    console.log(`FAIL ${m}${d ? ` -- ${d}` : ''}`);
  }
};
const near = (a, b) => Math.abs(a - b) < 1e-9;
const { reefLight } = await import(join(ROOT, 'src/world/features.js'));
const w = (o) => ({ isNight: false, time: 'day', cond: { cloud: 0 }, moonPhase: 0.5, ...o });

ok(near(reefLight(w({})), 1), 'by day the reef is as it was', `${reefLight(w({}))}`);
ok(near(reefLight(w({ moonPhase: 0 })), 1) && near(reefLight(w({ moonPhase: 1 })), 1), 'whatever the moon');
ok(near(reefLight(w({ time: 'sunset' })), 0.42), 'at sunset as it was');
ok(near(reefLight(w({ cond: { cloud: 1 } })), 0.65), 'under cloud as it was');
ok(near(reefLight(w({ isNight: true, time: 'night', moonPhase: 1 })), 0.1), 'under a full moon the night it had');
const dark = reefLight(w({ isNight: true, time: 'night', moonPhase: 0 }));
ok(dark > 0.01 && dark < 0.03, 'under no moon a fifth of that', `${dark}`);
ok(reefLight(w({ isNight: true, time: 'night', moonPhase: 0.5 })) > dark, 'more moon, more light');
ok(near(reefLight({ isNight: true, time: 'night', cond: { cloud: 0 } }), 0.1), 'no moon told: as it was');

const water = readFileSync(join(ROOT, 'src/world/water.js'), 'utf8');
const m = /const moonlit = night \? \(([\d.]+) \+ ([\d.]+) \* [^;]+ : 1;/.exec(water);
ok(m && near(+m[1] + +m[2], 1) && +m[1] >= 0.15 && +m[1] <= 0.3, 'the shelf: all of it under a full moon, a fifth under none, and 1 by day', m ? `${m[1]} + ${m[2]}` : 'not found');
ok(/if \(night\) \{\s*u\.uShallow\.value\.multiplyScalar\(moonlit\);\s*u\.uSandy\.value\.multiplyScalar\(moonlit\);/.test(water), 'only by night are the shelf and the pale bed touched');
ok(/f\.mat\.color\.setScalar\(night \? [^:]+ : 1\)/.test(water), 'the surf line is white by day, as it was');

const main = readFileSync(join(ROOT, 'src/main.js'), 'utf8');
const drive = main.slice(main.indexOf('  updateDrive(dt) {'), main.indexOf('\n  update(dt) {'));
ok(/this\.features\.lightReef\(this\.weather\)/.test(drive), 'the boat game tells the shoals the hour too (it never did)');
const feat = readFileSync(join(ROOT, 'src/world/features.js'), 'utf8');
ok(/\n    this\.lightReef\(weather\);/.test(feat), 'and the flight loop still does');

console.log(`night-sea: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
