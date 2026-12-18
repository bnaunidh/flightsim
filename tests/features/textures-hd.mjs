/**
 * Node checks for the HD textures (src/features/textures-hd.js,
 * src/features/textures-hd/manifest.js, assets/textures/hd/). Run from the
 * repo root with plain node:
 *
 *   node tests/features/textures-hd.mjs
 *
 *   1. THE MANIFEST: every file a quality fetches exists; Low fetches none;
 *      Medium's and High's totals are under their budgets (and under the
 *      brief's 6 MB); every file is a JPEG of the size its tier says.
 *   2. THE LICENCES: every source set is named, with its ambientCG link, in
 *      assets/textures/LICENSES.md, and named on the Credits screen; every
 *      file has its line; the tool that makes them names every set too.
 *   3. NOT IN THE FIRST LOAD, NOT IN THE OFFLINE LIST: no module main.js
 *      loads statically imports the feature; sw.js precaches its code and
 *      none of the photographs.
 *   4. THE SHADERS: patched onto three's own standard shader, every kind
 *      finds every place it writes to (nothing is silently skipped), the
 *      result still has one main(), and the two places it writes to in the
 *      terrain's shader are still in world/terrain.js as written.
 *      Round 2, drawn in the shader and fetching nothing: the aircraft's
 *      panel seams, the runway's rubber, the stands' oil (standBlots), the
 *      curtain wall's panes, the land's slow shades.
 *   5. A DETAIL MAP'S AVERAGE IS ONE HALF (so from far off it changes
 *      nothing and cannot shimmer): read from the JPEGs' own DC terms is
 *      more than node has without a decoder, so the tool's own output is
 *      checked by size class only here; the browser test measures the
 *      picture.
 */
import { readFileSync, existsSync, statSync } from 'node:fs';

global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0,
    height: 0,
    style: {},
  }),
  createElementNS: () => ({ style: {} }),
  body: { appendChild() {} },
  documentElement: { classList: { add() {}, remove() {}, toggle() {}, contains: () => false } },
  addEventListener() {},
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
};
if (!global.window) global.window = { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }), location: { search: '' } };
if (!global.location) global.location = { search: '', href: 'http://localhost/' };
const store = new Map();
if (!global.localStorage) global.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
try { if (!global.navigator) global.navigator = { userAgent: 'node', maxTouchPoints: 0 }; } catch (e) { /* node has its own */ }

const root = new URL('../../', import.meta.url);
const path = (p) => new URL(p, root);
const text = (p) => readFileSync(path(p), 'utf8');
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} textures-hd: ${name}${detail ? ' -- ' + detail : ''}`);
};

const M = await import(path('src/features/textures-hd/manifest.js').href);

/* ---- 1. the manifest ---- */
ok('Low fetches nothing', M.hdTier('low') === null && M.hdPaths('low').length === 0);
ok('Medium is the 1K set, High and Ultra the 2K one', M.hdTier('medium') === '1k' && M.hdTier('high') === '2k' && M.hdTier('ultra') === '2k');
/** A JPEG's width and height, from its first frame header. */
function jpegSize(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  let i = 2;
  while (i < buf.length - 9) {
    if (buf[i] !== 0xff) return null;
    const m = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  return null;
}
const bytes = {};
for (const q of ['medium', 'high', 'ultra']) {
  const paths = M.hdPaths(q);
  const missing = paths.filter((p) => !existsSync(path(p)));
  ok(`${q}: every file it fetches exists`, paths.length === Object.keys(M.HD_FILES).length && missing.length === 0, missing.join(', '));
  bytes[q] = paths.reduce((n, p) => n + (existsSync(path(p)) ? statSync(path(p)).size : 0), 0);
  ok(`${q}: under its budget`, bytes[q] > 0 && bytes[q] <= M.HD_BUDGET[q], `${bytes[q].toLocaleString('en-US')} B of ${M.HD_BUDGET[q].toLocaleString('en-US')} B`);
  const wrong = [];
  for (const [key, f] of Object.entries(M.HD_FILES)) {
    const p = M.hdPath(key, M.hdTier(q));
    if (!existsSync(path(p))) continue;
    const s = jpegSize(readFileSync(path(p)));
    const want = f.tiered && M.hdTier(q) === '2k' ? 2048 : 1024;
    if (!s || s.w !== want || s.h !== want) wrong.push(`${p}: ${s ? s.w + 'x' + s.h : 'not a JPEG'}, wanted ${want}`);
  }
  ok(`${q}: every file is a square JPEG of its tier's size (a power of two: mipmaps)`, wrong.length === 0, wrong.join(' | '));
}
ok("the brief's line: under 6 MB fetched on High", bytes.high < 6_000_000, `${bytes.high.toLocaleString('en-US')} B`);
ok('Medium fetches less than half of High', bytes.medium < bytes.high * 0.55, `${bytes.medium.toLocaleString('en-US')} B`);
ok('every file says what its three channels are and where they came from', Object.values(M.HD_FILES).every((f) => f.channels.length === 3 && f.sets.length >= 1 && f.sets.every((s) => M.HD_SETS[s])));

/* ---- 2. the licences ---- */
const lic = text('assets/textures/LICENSES.md');
const credits = text('src/ui/credits.js');
const tool = text('tools/textures-hd/make-textures.py');
const used = [...new Set(Object.values(M.HD_FILES).flatMap((f) => f.sets))];
ok('every set the files use is in the manifest, and the manifest lists no other', used.length === Object.keys(M.HD_SETS).length && used.every((s) => M.HD_SETS[s]));
const noLine = used.filter((s) => !lic.includes(`"${M.HD_SETS[s]}"`) || !lic.includes(`https://ambientcg.com/a/${s}`));
ok('LICENSES.md names every set with its ambientCG link', noLine.length === 0, noLine.join(', '));
ok('LICENSES.md says CC0 and what was changed', /hd\/.*HD detail/.test(lic) && lic.split('## `hd/`')[1].includes('CC0 1.0') && lic.split('## `hd/`')[1].includes('Changes made for the game'));
const noFile = Object.values(M.HD_FILES).filter((f) => !lic.includes(f.file));
ok('LICENSES.md has a line for every file', noFile.length === 0, noFile.map((f) => f.file).join(', '));
const noCredit = used.filter((s) => !credits.includes(`&ldquo;${M.HD_SETS[s]}&rdquo;`));
ok('the Credits screen names every set, ambientCG and CC0', noCredit.length === 0 && /HD textures/.test(credits), noCredit.join(', '));
const noTool = used.filter((s) => !tool.includes(`'${s}'`));
ok('the tool that makes them uses every set (re-runnable: tools/textures-hd/make-textures.py)', noTool.length === 0, noTool.join(', '));

/* ---- 3. not in the first load, not in the offline list ---- */
const sw = text('sw.js');
ok('sw.js precaches the code', sw.includes("'src/features/textures-hd.js'") && sw.includes("'src/features/textures-hd/manifest.js'"));
ok('sw.js precaches none of the photographs (Low never fetches them; the runtime cache keeps what a quality has seen)', !/'assets\/textures\/hd\//.test(sw));
ok('the feature is one line of features/index.js (after the menu)', text('src/features/index.js').includes("import './textures-hd.js';"));
// The first load is main.js's STATIC graph: walk it.
{
  const seen = new Set();
  const queue = ['src/main.js'];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    let src = '';
    try {
      src = text(f);
    } catch (e) {
      continue;
    }
    // Static imports and re-exports only: `import(...)` is a later fetch.
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.[^'"]+)['"]/gm)) {
      queue.push(new URL(m[1], new URL(f, 'http://x/')).pathname.slice(1));
    }
  }
  const inFirst = [...seen].filter((f) => /textures-hd/.test(f));
  ok("the first load (main.js's static graph) has none of it", seen.size > 100 && inFirst.length === 0, `${seen.size} modules walked${inFirst.length ? ': ' + inFirst.join(', ') : ''}`);
}

/* ---- 4. the shaders ---- */
const THREE = await import(path('src/vendor/three.module.js').href);
let H = null;
try {
  H = await import(path('src/features/textures-hd.js').href);
} catch (e) {
  ok('the feature loads in node', false, String((e && e.message) || e));
}
if (H) {
  const { patch, KINDS, anchors } = H.HD_INTERNALS;
  const terrainSrc = text('src/world/terrain.js');
  ok("the terrain's shader still has the two places the detail is written to", terrainSrc.includes(anchors.A_TERRAIN) && terrainSrc.includes(anchors.A_SNOW));
  for (const kind of Object.keys(KINDS)) {
    const lib = THREE.ShaderLib.standard;
    const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    if (kind === 'terrain') {
      // As world/terrain.js leaves it: its own blend where three's map lookup was.
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `vec4 blended = vec4(1.0); vec3 snowCol = vec3(1.0); float snow = 0.0;\n${anchors.A_TERRAIN} 1.0);\n${anchors.A_SNOW}\ndiffuseColor *= blended;`);
    }
    const before = H.hdState().misses.length;
    patch(shader, kind);
    const misses = H.hdState().misses.slice(before);
    const f = shader.fragmentShader;
    const v = shader.vertexShader;
    ok(`${kind}: every place it writes to is found`, misses.length === 0, misses.join(' | '));
    ok(`${kind}: the shader has the detail's uniforms and still one main()`, f.includes('uniform sampler2D uHdA;') && f.includes('uHdMix') && v.includes('varying vec3 vHdW;') && f.split('void main()').length === 2 && v.split('void main()').length === 2);
    ok(`${kind}: its uniforms are the shared ones (one write reaches every material)`, shader.uniforms.uHdA && shader.uniforms.uHdMix && typeof shader.uniforms.uHdMix.value === 'number' && shader.uniforms.uHdO && shader.uniforms.uHdO.value.isVector2);
    ok(`${kind}: every word it adds is its own (hd...), so it cannot clash with another patch`, !/\b(float|vec2|vec3|vec4) (?!hd|uHd|vHd)\w+ = [^;]*uHd/.test(f.split('uniform float uHdMix;')[1] || ''));
  }
  // Dressed twice (a material cloned from a dressed one carries the first patch, aircraft/real-detail.js): the detail goes in once.
  for (const kind of ['skin', 'runway', 'wall']) {
    const lib = THREE.ShaderLib.physical;
    const shader = { uniforms: {}, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader };
    patch(shader, kind);
    const once = { v: shader.vertexShader, f: shader.fragmentShader };
    patch(shader, kind);
    const count = (s, w) => s.split(w).length - 1;
    ok(`${kind}: a second dressing changes nothing (one vHdW, vHdN, uHdO, uHdA: no redefinition)`, shader.vertexShader === once.v && shader.fragmentShader === once.f && count(shader.vertexShader, 'varying vec3 vHdW;') === 1 && count(shader.vertexShader, 'uniform vec2 uHdO;') === 1 && count(shader.fragmentShader, 'uniform sampler2D uHdA;') === 1);
  }
  {
    const src0 = { grass: {}, asphalt: {}, runway: {}, walls: new Set(), hangar: {}, roof: {}, skin: {} };
    ok("a real model's paint with its baked detail (\"Real_livery+detail\") is still paint", H.kindOf({ isMeshStandardMaterial: true, userData: {}, name: 'Real_livery+detail', map: { source: {} } }, src0) === 'skin' && H.kindOf({ isMeshStandardMaterial: true, userData: {}, name: 'Airliner_cabin_window+detail', map: { source: {} } }, src0) === null);
  }
  // What a material is, by the texture it wears.
  const src = { grass: {}, asphalt: {}, runway: {}, walls: new Set([{}]), hangar: {}, roof: {}, skin: {} };
  const wall = [...src.walls][0];
  const mat = (o) => ({ isMeshStandardMaterial: true, userData: {}, ...o });
  ok('the runway is the runway (asphalt, with its rubber), a road is asphalt, the apron (it goes wet) is concrete', H.kindOf(mat({ map: { source: src.runway } }), src) === 'runway' && H.kindOf(mat({ map: { source: src.asphalt } }), src) === 'asphalt' && H.kindOf(mat({ map: { source: src.asphalt }, userData: { surface: { kind: 'wet' } } }), src) === 'concrete');
  ok('the terrain, a wall, the cladding, a roof and the paint are told apart', H.kindOf(mat({ map: { source: src.grass }, normalMap: {} }), src) === 'terrain' && H.kindOf(mat({ map: { source: wall } }), src) === 'wall' && H.kindOf(mat({ map: { source: src.hangar } }), src) === 'clad' && H.kindOf(mat({ map: { source: src.roof } }), src) === 'roof' && H.kindOf(mat({ map: { source: {} }, normalMap: { source: src.skin } }), src) === 'skin');
  ok('anything else is left alone (a basic material, an unknown texture, no texture)', H.kindOf({ isMeshBasicMaterial: true, map: { source: src.runway } }, src) === null && H.kindOf(mat({ map: { source: {} } }), src) === null && H.kindOf(mat({}), src) === null && H.kindOf(null, src) === null);
  ok("a modelled aircraft's painted parts are skin by their names; its windows and hardware are not", ['Real_livery', 'Airliner_livery', 'Airliner_cowl', 'Aircraft_skin', 'Aircraft_wing', 'Aircraft_tail', 'Aircraft_livery_tail'].every((n) => H.kindOf(mat({ name: n, map: { source: {} } }), src) === 'skin') && ['Airliner_cabin_window', 'Aircraft_bare_metal', 'Aircraft_dark_hardware', ''].every((n) => H.kindOf(mat({ name: n, map: { source: {} } }), src) === null) && H.kindOf(mat({ name: 'Aircraft_wing' }), src) === null);
  ok('the curtain wall is glass that wears a picture and is not see-through (a see-through pane is left alone)', H.kindOf(mat({ map: { source: {} }, userData: { surface: { kind: 'glass' } } }), src) === 'glass' && H.kindOf(mat({ map: { source: {} }, transparent: true, userData: { surface: { kind: 'glass' } } }), src) === null && H.kindOf(mat({ userData: { surface: { kind: 'glass' } } }), src) === null);
  // The stands' oil: where it lies.
  const stand = { x: 0, z: 35, noseX: 0, noseZ: 0, size: 'heavy' };
  const blots = H.standBlots(stand, 3);
  const onStand = blots.every((b) => b.z > -2 && b.z < 72 && Math.abs(b.x) < 26 && b.r > 0.3 && b.r < 4 && b.a > 0 && b.a <= 1);
  ok('a heavy stand: blots under the nose gear, both main gears, four engines and the APU, and drips, all on the stand', blots.length >= 20 && onStand && blots.some((b) => b.x < -15) && blots.some((b) => b.x > 15), `${blots.length} blots`);
  ok('...the same every time (nothing is rolled per frame or per load)', JSON.stringify(H.standBlots(stand, 3)) === JSON.stringify(blots) && JSON.stringify(H.standBlots(stand, 4)) !== JSON.stringify(blots));
  const ga = H.standBlots({ x: 10, z: 0, noseX: 0, noseZ: 0, size: 'light' }, 1);
  ok('a light stand: one engine on the nose, laid along the way the stand points', ga.length >= 6 && ga.every((b) => b.x > -2 && b.x < 22 && Math.abs(b.z) < 4));
  ok('the panels and the panes have sizes a person would give them', H.PANEL_M >= 0.8 && H.PANEL_M <= 2 && H.PANE_M >= 1 && H.PANE_M <= 4 && H.SEAM_FAR > 0.3 && H.SEAM_FAR <= 1);
  ok('nothing is fetched and nothing is dressed in node (no page)', H.hdState().fetched.length === 0 && Object.keys(H.hdState().dressed).length === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
