/**
 * Holiday decorations (the owner, 2026-11-01: "nov 1st its time to get ready
 * for christmas"; 2026-12-09: "christmas stuff doesnt work, and christmas decor
 * should be on planes aswell"): on by themselves Dec 1 - Jan 6 only, so the
 * Nov 4 class demo is untouched; steady lights (flash-safe); one Points draw a
 * field; the aeroplanes' part is its own lazy module, off the first load.
 * What a player SEES is tests/features/festive.browser.js and festive-planes.browser.js.
 */
import { readFileSync } from 'node:fs';
const SRC = new URL('../../src/', import.meta.url).href;
let n = 0;
let fails = 0;
const ok = (name, pass, detail = '') => { n++; if (!pass) fails++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };
const src = readFileSync(new URL('../../src/features/festive.js', import.meta.url), 'utf8');
// The module draws with three.js; only its date rules are imported here, by evaluating them alone.
const rules = src.slice(src.indexOf('export const SEASON'), src.indexOf('function forcedByUrl'))
  .replace(/^export const TREE.*$/m, '').replace(/^const BULB_GAP[\s\S]*?^const BULB_COLOURS.*$/m, '').replace(/export /g, '');
const { inSeason, decorationsOn } = new Function(`${rules}; return { inSeason, decorationsOn };`)();
const d = (m, day) => new Date(2026, m - 1, day, 12);
ok('not up for the class demo (Nov 4)', !inSeason(d(11, 4)) && !decorationsOn('auto', d(11, 4)));
ok('not up on Nov 30', !inSeason(d(11, 30)));
ok('up on Dec 1, Christmas Day and New Year\'s Eve', inSeason(d(12, 1)) && inSeason(d(12, 25)) && inSeason(d(12, 31)));
ok('up on Jan 1 to Jan 6, down on Jan 7', inSeason(d(1, 1)) && inSeason(d(1, 6)) && !inSeason(d(1, 7)));
ok('"On" and "Off" beat the calendar', decorationsOn('on', d(7, 1)) && !decorationsOn('off', d(12, 25)));
ok('?festive=1 puts them up for a test', decorationsOn('off', d(7, 1), true));
ok('flash-safe: nothing in it animates the lights', !/requestAnimationFrame|Math\.sin\([^)]*time|opacity\s*=|\.size\s*=/.test(src.slice(src.indexOf('registerExtension'))));
ok('one Points draw for every bulb of a field, and one for every bulb of a town', (src.match(/new THREE\.Points\(/g) || []).length === 2 && /function buildSite[\s\S]*?new THREE\.Points\([\s\S]*?function buildTown[\s\S]*?new THREE\.Points\(/.test(src));
// The owner, 2026-12-10: "add christmas decor to the towns too".
const scen = readFileSync(new URL('../../src/world/scenery.js', import.meta.url), 'utf8');
ok('the towns: addTown records each house\'s front eave and door, and each block\'s roof edge and door', /fest\.lines\.push\(\{ pts: line, i: bi, kind: 'house' \}\)/.test(scen) && /kind: 'block' \}\)/.test(scen) && (scen.match(/fest\.doors\.push/g) || []).length === 2 && /\n    fest,\n/.test(scen));
ok('the towns: not on a real house standing in for a drawn one', /if \(!b\.real\) \{[\s\S]{0,1400}fest\.lines\.push/.test(scen));
ok('the towns: the home town and the World Map\'s downtowns are both dressed, a town a frame', /sim\.scenery && sim\.scenery\.town/.test(src) && /out && out\.towns/.test(src) && /else if \(S\.townQueue\.length\) buildNextTown/.test(src));
ok('the towns: taken down with everything else', /function takeDown\(\)[\s\S]{0,400}S\.townQueue = \[\]/.test(src));
ok('a bulb has one size and one floor in pixels, day and night', /export const BULB = Object\.freeze\(\{ size: [\d.]+, minPx: [\d.]+ \}\)/.test(src) && /clamp\( gl_PointSize, festiveMinPx/.test(src));
ok('a field is taken down (and its geometry freed) when the decorations go off', /function takeDown\(\)[\s\S]{0,200}removeFromParent\(\)[\s\S]{0,120}dispose\(\)/.test(src));
ok("the World Map's other fields are decorated from their own plans", /export function fieldSite\(/.test(src) && /fieldPlan/.test(src) && /wp\.outstations/.test(src));
const planes = readFileSync(new URL('../../src/features/festive/planes.js', import.meta.url), 'utf8');
ok('the aeroplanes: fetched only while the decorations are up (a dynamic import, not a static one)', /import\('\.\/festive\/planes\.js'\)/.test(src) && !/^import .*festive\/planes/m.test(src));
ok('the aeroplanes: flash-safe — paint and steady bulbs, nothing driven by a clock', !/requestAnimationFrame|Math\.sin\([^)]*(time|clock|now)|\.opacity\s*=|emissiveIntensity\s*=|\.size\s*=/.test(planes));
ok('the aeroplanes: no hats, no faces', !/santa|\bhats?\b|googly|reindeer|antler/i.test(planes.replace(/No hats, no faces\./, '')));
ok('the aeroplanes: every decal is laid by casting at the skin, a fixed lift off it', /export const LIFT = 0\.012/.test(planes) && /intersectObjects\(E\.meshes/.test(planes));
const adapter = readFileSync(new URL('../../src/aircraft/model-adapter.js', import.meta.url), 'utf8');
ok('every aeroplane built is offered to the dresser (model-adapter modelMade), and nothing else of it is in the first load', /if \(modelMade\.fn\) modelMade\.fn\(m, t, opts\)/.test(adapter) && !/festive/.test(adapter.replace(/features\/festive\/planes\.js/, '')));
const store = readFileSync(new URL('../../src/core/storage.js', import.meta.url), 'utf8');
ok("the setting defaults to 'auto', the aircraft's to on", /festive: 'auto'/.test(store) && /festivePlanes: true/.test(store));
const menus = readFileSync(new URL('../../src/ui/menus.js', import.meta.url), 'utf8');
ok('Settings → Graphics has the Holiday decorations picker (works by touch: a select)', /<select data-set="festive">/.test(menus));
const sw = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
ok('...and the "on the aircraft" box (works by touch: a 44 px checkbox row)', /<label class="check check-perf"><input type="checkbox" data-set="festivePlanes">/.test(menus));
ok('both files are in the offline cache', /src\/features\/festive\.js/.test(sw) && /src\/features\/festive\/planes\.js/.test(sw));
// The World Map's parked airliners (field-look.js standsOf): every drawn one has a wreath on its nose, a turboprop too (the GM saw bare turboprops, 2026-12-10).
{
  if (typeof globalThis.window === 'undefined') globalThis.window = { addEventListener() {}, devicePixelRatio: 1 };
  const FS = await import(SRC + 'features/festive.js');
  const PV = await import(SRC + 'world/worldmap/preview.js');
  const OUT = await import(SRC + 'world/worldmap/outstation.js');
  const PE = await import(SRC + 'world/worldmap/personas.js');
  const FL = await import(SRC + 'world/worldmap/field-look.js');
  let jets = 0;
  let turbos = 0;
  const bad = [];
  for (const a of PV.AIRPORTS) {
    const stands = FL.standsOf(a);
    const drawn = stands.filter((q) => q.on && !q.light);
    const d = FS.fieldSite(a, OUT.fieldPlan(a), PE.styleOf(a), false, () => 0, stands);
    const noses = d.wreaths.filter((w) => w.nose);
    if (noses.length !== drawn.length) bad.push(`${a.id}: ${noses.length} noses wreathed, ${drawn.length} drawn`);
    for (const q of drawn) {
      const w = noses.find((x) => x.x === q.x);
      if (!w) { bad.push(`${a.id} stand ${q.n}: none`); continue; }
      if (q.turbo) turbos++; else jets++;
      if (!q.nose) { bad.push(`${a.id} stand ${q.n}: no nose recorded`); continue; }
      const { r, y, tipZ, len, tip } = q.nose;
      // On the cone: its radius at the ring's z, against the ring's inner edge (0.8 R); between the tip and the hull; on the axis.
      const along = w.z - (q.z + tipZ);
      const coneR = r * tip + (r - r * tip) * (along / len);
      if (!(along >= 0 && along < len * 0.5)) bad.push(`${a.id} stand ${q.n}: ring ${along.toFixed(2)} m behind the tip of a ${len.toFixed(2)} m cone`);
      if (Math.abs(coneR - w.r * 0.8) > 0.03 && along > 0.001) bad.push(`${a.id} stand ${q.n}: ring edge ${(w.r * 0.8).toFixed(3)} vs cone ${coneR.toFixed(3)}`);
      if (w.y !== y || w.r > 0.75 || w.nz !== -1) bad.push(`${a.id} stand ${q.n}: not on the axis`);
      // Clear of a turboprop's props (on the wings, S * 0.19 off the axis, 0.135 L aft of the tip's frame centre, 1.8 m discs).
      if (q.turbo) {
        const px = q.S * 0.19;
        const pz = q.z - q.L * 0.135;
        if (Math.abs(w.x - q.x) + w.r > px - 1.8 || w.z > pz - 3) bad.push(`${a.id} stand ${q.n}: in the prop disc`);
      }
    }
  }
  ok('World Map: every drawn parked airliner has a wreath on its nose, resting on the cone, turboprops included and clear of their props', bad.length === 0 && turbos > 0 && jets > 0, bad.slice(0, 4).join(' | ') || `${jets} jets, ${turbos} turboprops`);
  const fl = readFileSync(new URL('../../src/world/worldmap/field-look.js', import.meta.url), 'utf8');
  ok('the nose cone has one set of numbers: parkedJet, parkedTurboprop and the wreath all read noseOf', (fl.match(/noseOf\(/g) || []).length >= 4 && !/s\.turbo\) continue/.test(src));
}
console.log(`\nfestive: ${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
