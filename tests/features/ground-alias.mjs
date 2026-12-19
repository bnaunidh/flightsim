/**
 * Node checks for the calm ground and woods (the owner, 2026-12-17: "fix the trees and ground flashing too").
 * Run from the repo root:
 *
 *   node tests/features/ground-alias.mjs
 *
 *   1. THE SHUTTER (src/features/ground-calm.js): none standing, taxiing, rolling or on a Skylark's approach;
 *      whole from 45 m/s; eased, never switched; never longer than WCAG's third of a second.
 *   2. THE SHADER: every lookup of the made ground's maps (and the HD photographs') goes through the widened
 *      lookup; patching twice changes nothing; the lines' patch mixes toward the tarmac by pixel cover only.
 *   3. WHICH MATERIALS: the tarmac, the roads, the runway numbers, the lines; not a building, not a see-through one.
 *   4. FILTERING: the made ground is read anisotropically, no map anywhere is read with a negative mip bias, the
 *      woods' softening is a positive bias only and only far off.
 *   5. NO POP: a woods tile is switched only where its cards have already faded out (world/woods.js).
 *   6. WIRING: lazy (not in the first load), precached, the flicker suite flies the slow scenes at unchanged limits.
 *
 * The game itself is tests/features/flicker.browser.js. Exits non-zero if anything fails.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0,
    height: 0,
    style: {},
  }),
  body: { appendChild() {} },
};

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const load = (p) => import(new URL(`../../${p}`, import.meta.url).href);
const read = (p) => readFileSync(resolve(ROOT, p), 'utf8');

let passed = 0;
let failed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` :: ${detail}` : ''}`);
}

const THREE = await load('src/vendor/three.module.js');
const G = await load('src/features/ground-calm.js');

/* ---- 1. the shutter ---- */
const sh = (v) => G.shutterFor(v);
ok('shutter: standing, taxiing, a take-off roll: none', sh(0) === 0 && sh(10) === 0 && sh(25) === 0);
ok('shutter: a Skylark on its approach (33 m/s, 64 knots): none, the runway sharp to the flare', sh(33) === 0, String(sh(33)));
ok('shutter: whole from 45 m/s', sh(45) === G.SHUTTER && sh(70) === G.SHUTTER && sh(300) === G.SHUTTER);
let mono = true;
let jump = 0;
for (let v = 0; v < 60; v += 0.25) {
  if (sh(v + 0.25) < sh(v)) mono = false;
  jump = Math.max(jump, sh(v + 0.25) - sh(v));
}
ok('shutter: eased, never switched (rises with speed, no step bigger than 6% of it a quarter m/s)', mono && jump <= G.SHUTTER * 0.06, jump.toFixed(4));
ok('shutter: between 0.15 s (as calm as any longer, measured) and WCAG\'s third of a second', G.SHUTTER >= 0.15 && G.SHUTTER <= 1 / 3, String(G.SHUTTER));

/* ---- 2. the shader ---- */
const frag = `#include <common>\nvoid main() {\n#include <map_fragment>\n#include <normal_fragment_maps>\n#include <roughnessmap_fragment>\nvec4 hd = texture2D(uHdA, vUv);\nvec2 hdDy = dFdy(hdUv);\n}`;
const p1 = G.patchFragment(frag);
const p2 = G.patchFragment(p1);
ok('shader: every map lookup goes through the widened lookup (map, normalMap, roughnessMap, the HD photographs)',
  !/texture2D\(\s*(map|normalMap|roughnessMap|uHdA|uHdB)\s*,/.test(p1) && /gcTex\(map,/.test(p1) && /gcTex\(uHdA,/.test(p1), '');
ok('shader: the HD textures\' own gradients are widened where they are made', /hdDy = dFdy\(hdUv\);\/\*gc\*\/\s*gcWiden\(hdDx, hdDy\);/.test(p1));
ok('shader: patching twice changes nothing', p1 === p2);
ok('shader: one lookup, by gradient (textureGrad), and the stream is the eye\'s, in view space', /textureGrad\(t, uv, dx, dy\)/.test(G.FRAG_COMMON) && /mat3\(viewMatrix\) \* uGcE/.test(G.FRAG_COMMON));
const lines = G.patchPaint('#include <common>\nvoid main(){\n#include <color_fragment>\n}', 0.3);
ok('lines: mixed toward the tarmac by how much of a pixel they cover, never brightened', /mix\(vec3\([0-9.]+\), diffuseColor\.rgb, max\(uGpFloor, clamp\(0\.300 \/ max\(uGpK \* gpF/.test(lines));
ok('lines: patching twice changes nothing', G.patchPaint(lines, 0.3) === lines);
ok('lines: widths are real paint (0.1-1 m) and a line is its own colour from PAINT_PX pixels (1-4)',
  Object.values(G.PAINT_W).every((w) => w >= 0.1 && w <= 1) && G.PAINT_PX.value >= 1 && G.PAINT_PX.value <= 4 && G.PAINT_FLOOR.value >= 0);

/* ---- 3. which materials ---- */
const tex = new THREE.Texture();
const std = (o = {}) => Object.assign(new THREE.MeshStandardMaterial({ map: tex }), o);
const mesh = (name) => ({ name });
const wet = std();
wet.userData.surface = { kind: 'wet' };
ok('which: the tarmac that goes dark in the rain', G.isMadeGround(wet, mesh('pavement')));
ok('which: the roads and the runway numbers', G.isMadeGround(std(), mesh('roads')) && G.isMadeGround(std(), mesh('runway-numbers')));
ok('which: not a see-through material, not one with no map, not a plain building', !G.isMadeGround(std({ transparent: true }), mesh('roads')) && !G.isMadeGround(new THREE.MeshStandardMaterial(), mesh('roads')) && !G.isMadeGround(std(), mesh('terminal-walls')));
const paintMat = new THREE.MeshStandardMaterial();
paintMat.userData.paint = true;
ok('which lines: the airport\'s paint, the apron\'s, the roads\' paint; not the roads\' tarmac, not a mapped material',
  G.paintWidth(new THREE.MeshStandardMaterial(), mesh('paint')) === G.PAINT_W.paint && G.paintWidth(new THREE.MeshStandardMaterial(), mesh('apron-paint')) === G.PAINT_W['apron-paint'] &&
  G.paintWidth(paintMat, mesh('roads')) === G.PAINT_W.roads && G.paintWidth(new THREE.MeshStandardMaterial(), mesh('roads')) === null && G.paintWidth(std(), mesh('paint')) === null);

/* ---- 4. filtering ---- */
ok('filtering: the made ground is read with a 16x anisotropic filter (or the card\'s most)', G.ANISO === 16 && /t\.anisotropy < S\.aniso/.test(read('src/features/ground-calm.js')));
const files = [];
const walk = (d) => {
  for (const f of readdirSync(resolve(ROOT, d))) {
    const p = join(d, f);
    if (p.includes('vendor')) continue;
    if (statSync(resolve(ROOT, p)).isDirectory()) walk(p);
    else if (p.endsWith('.js')) files.push(p);
  }
};
walk('src');
const negBias = files.filter((f) => /(texture2D|texture)\(\s*\w+\s*,\s*[^,()]+(\([^()]*\))?\s*,\s*-\s*[0-9.]/.test(read(f)) || /mipmapBias\s*=\s*-/.test(read(f)));
ok('filtering: no map anywhere in the game is read with a negative mip bias', negBias.length === 0, negBias.join(', '));
const W = await load('src/world/woods.js');
const woods = read('src/world/woods.js');
ok('woods: the far pictures are read softer by a positive bias only (2 from two texels a pixel, 1 more from eight)', W.WOOD.bias.value > 0 && W.WOOD.bias.value <= 2 && W.WOOD.far.value >= 0 && W.WOOD.far.value <= 1 &&
  /uWoodBias \* smoothstep\(0\.0, 2\.0, wLod\) \+ uWoodFar \* smoothstep\(3\.0, 5\.0, wLod\)/.test(woods));
ok('woods: up close (a texel a pixel or more) the picture is as drawn', /smoothstep\(0\.0, 2\.0, wLod\)/.test(woods));

/* ---- 5. no pop ---- */
const tile = Number((woods.match(/const TILE = (\d+)/) || [])[1]);
const k = Number((woods.match(/\(this\.tier\.tile \|\| TILE\) \* ([0-9.]+)/) || [])[1]);
const fadeEnd = /smoothstep\(\$\{fade\[0\]\}( \* uWoodReach)?, \$\{fade\[1\]\}/.test(woods) && /\[this\.tier\.reach \* 0\.65, this\.tier\.reach\]/.test(woods);
const lowTile = W.TIERS.low.tile;
ok('no pop: a woods tile is switched further out than its farthest card can reach past the fade (half a diagonal)', tile > 0 && k >= Math.SQRT1_2 && fadeEnd, `TILE ${tile}, x${k}, low tile ${lowTile}`);
ok('no pop: the cards fade out over the last third of the reach, never cut', /1\.0 - smoothstep\(\$\{fade\[0\]\} \* uWoodReach, \$\{fade\[1\]\} \* uWoodReach, length\(vViewPosition\)\)/.test(woods));
// motion-calm.js only ever brings the reach in (never past the tier's own, where the tiles are switched off).
ok('no pop: the reach is only ever brought in (WOOD.reach 1 at most)', W.WOOD.reach.value === 1);

/* ---- 6. wiring ---- */
const idx = read('src/features/index.js');
ok('wiring: fetched after the menu (features/index.js), not from main.js', /import '\.\/ground-calm\.js';/.test(idx) && !/ground-calm/.test(read('src/main.js')));
ok('wiring: precached (sw.js)', /'src\/features\/ground-calm\.js'/.test(read('sw.js')));
const FL = read('tests/features/flicker.browser.js');
ok('wiring: the flicker suite flies the three slow scenes, settled, at its own unchanged limits',
  (FL.match(/low and slow: a Skylark at (70|45|55) m\/s/g) || []).length === 3 && /export const FLICKER_MAX = 0\.005;/.test(FL) && /export const WCAG_WINDOW_MAX = 0\.02;/.test(FL));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
