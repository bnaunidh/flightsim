/**
 * Node checks for motion calm (src/features/motion-calm.js) and for the speed blur being gone (the owner,
 * 2026-12-18: "remove the blur btw it sucks"). Run from the repo root:
 *
 *   node tests/features/motion-calm.mjs
 *
 *   1. NO BLUR HERE: the calm modules keep no frame history (no copy of the frame buffer, no render target); the
 *      speed blur's law gives none below its floor; Reduce flashing's words say where the light blur is.
 *   2. THE LAW: the share kept is a camera's (size over size plus motion), whole for a big still thing, never
 *      more than whole, less the faster; a thing under a pixel fades; the woods' reach only ever comes in, and
 *      not at all for an approach's speed.
 *   3. THE SHADERS: the instanced patch reads each instance's own size and the eye's velocity in view space, an
 *      instance with no radius (mcR 0) is left alone, the switch is a uniform (Reduce flashing), patching twice
 *      changes nothing; the Points patch keeps a festive string's minimum size and runs it to one colour when
 *      crowded; alpha to coverage where there are samples, a cut where there are not.
 *   4. WHICH: small instanced clutter yes, trees no (their own law), a hangar-sized thing no, see-through no;
 *      PointsMaterial lights yes, shader-drawn points (snow, fire) no.
 *   5. WIRING: lazy (not in the first load), precached, after ground-calm; the flicker suite's limits unchanged.
 *
 * The game itself is tests/features/flicker.browser.js. Exits non-zero if anything fails.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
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
const M = await load('src/features/motion-calm.js');

/* ---- 1. no blur ---- */
const idx = read('src/features/index.js');
const SB = await load('src/features/speed-blur.js');
ok('no blur below the floor: none for a Skylark, an airliner or anything high up (the speed blur\'s law; tests/features/speed-blur.mjs)',
  SB.keepFor(70, 120) === 0 && SB.keepFor(150, 120) === 0 && SB.keepFor(300, 3000) === 0);
const calmSrc = read('src/features/motion-calm.js') + read('src/features/ground-calm.js');
ok('no blur: the calm modules keep no frame history (no frame-buffer copy, no render target)', !/copyFramebufferToTexture|FramebufferTexture|WebGLRenderTarget/.test(calmSrc));
const menus = read('src/ui/menus.js');
const hint = (menus.match(/data-set="reduceFlashing"[\s\S]*?<\/p>/) || [''])[0];
ok('words: Reduce flashing says the blur is light and only very fast and low, never in a light aeroplane, an airliner or up high', !!hint && /light blur/.test(hint) && /very fast and low/.test(hint) && /never in a light\s+aeroplane, an airliner or up high/.test(hint), hint.replace(/\s+/g, ' ').slice(0, 200));

/* ---- 2. the law ---- */
ok('law: a big still thing is kept whole', Math.abs(M.keptShare(200, 0) - 1) < 1e-9);
ok('law: a camera\'s share (size over size plus motion)', Math.abs(M.keptShare(20, 20) - 0.5) < 1e-9 && Math.abs(M.keptShare(10, 30) - 0.25) < 1e-9);
let mono = true;
for (let m = 0; m < 200; m += 1) if (M.keptShare(8, m + 1) > M.keptShare(8, m) + 1e-12) mono = false;
ok('law: the faster, the less (never more than whole)', mono && M.keptShare(8, 0) <= 1);
ok('law: under a pixel it fades to nothing (no sparkle), whole by a couple of pixels', M.keptShare(M.SUB[0], 0) === 0 && M.keptShare(M.SUB[1], 0) === 1 && M.SUB[1] <= 3);
ok('law: a long exposure but under WCAG\'s third of a second', M.EXPOSURE > 1 / 30 && M.EXPOSURE < 1 / 3);
ok('woods: as drawn on an approach (33 m/s at 400 ft) and high up', M.woodsReach(33, 120) === 1 && M.woodsReach(300, 12000) === 1);
ok('woods: in nearer when low and fast, never further than drawn, never under REACH_MIN',
  M.woodsReach(300, 120) === M.REACH_MIN && M.woodsReach(70, 120) < 1 && M.woodsReach(70, 120) >= M.REACH_MIN, String(M.woodsReach(70, 120)));
let rmono = true;
for (let v = 0; v < 400; v += 2) if (M.woodsReach(v + 2, 200) > M.woodsReach(v, 200) + 1e-12) rmono = false;
ok('woods: eased with speed, never switched', rmono);

/* ---- 3. the shaders ---- */
const vtx = THREE.ShaderLib.standard.vertexShader;
const pv = M.patchMeshVertex(vtx);
ok('shader: each instance\'s own size (instanceMatrix, mcR) and the eye\'s velocity in view space', /attribute float mcR;/.test(pv) && /instanceMatrix \* mcC/.test(pv) && /mat3\(viewMatrix\) \* uMcEye/.test(pv));
ok('shader: an instance with no radius (mcR 0) and Reduce flashing off are left exactly as drawn', /if \(mcR > 0\.0 && uMcOn > 0\.5\)/.test(pv) && /vMc = 1\.0;/.test(pv));
ok('shader: patching twice changes nothing', M.patchMeshVertex(pv) === pv);
const frg = THREE.ShaderLib.standard.fragmentShader;
const fa = M.patchMeshFragment(frg, true);
const fc = M.patchMeshFragment(frg, false);
ok('shader: with samples it is coverage (alpha), no discard anywhere (early depth kept)', /diffuseColor\.a \*= vMc;/.test(fa) && !/discard/.test(fa.replace(frg, '')) && !/discard/.test(pv));
ok('shader: without samples the fragment is untouched and the vertex shader cuts a thing under CUT out whole', fc === frg && new RegExp(`if \\(vMc < ${M.CUT.toFixed(2)}\\) gl_Position`).test(M.patchMeshVertex(vtx, M.CUT)));
ok('shader: the fragment patch twice changes nothing', M.patchMeshFragment(fa, true) === fa);
const ptsV = THREE.ShaderLib.points.vertexShader.replace('#include <logdepthbuf_vertex>', 'gl_PointSize = clamp( gl_PointSize, festiveMinPx, 40.0 );\n\t#include <logdepthbuf_vertex>');
const pp = M.patchPointsVertex(ptsV);
ok('points: a festive bulb keeps its minimum size (it is seen), crowded at its own size\'s share', /gl_PointSize = clamp\( gl_PointSize, festiveMinPx, 40\.0 \);/.test(pp) && /mcCrowd = clamp\(/.test(pp) && /\* mcCrowd;/.test(pp));
ok('points: crowded, a string runs to one warm colour (Reduce flashing only)', /if \(uMcOn > 0\.5\) vColor\.rgb = mix\(vec3\(/.test(pp));
ok('points: any other point light, its drawn size\'s share', /mcSz \/ \(mcSz \+ mcMove/.test(M.patchPointsVertex(THREE.ShaderLib.points.vertexShader)));
ok('points: the fragment multiplies alpha by it, once', (M.patchPointsFragment(THREE.ShaderLib.points.fragmentShader).match(/diffuseColor\.a \*= vMc;/g) || []).length === 1);

/* ---- 4. which ---- */
const box = (r) => new THREE.SphereGeometry(r, 4, 3);
const std = (o = {}) => Object.assign(new THREE.MeshStandardMaterial(), o);
const inst = (name, r, mat = std()) => Object.assign(new THREE.InstancedMesh(box(r), mat, 2), { name });
ok('which: a tug, a cone, a parked airliner', M.isClutter(inst('ground:tug', 3)) && M.isClutter(inst('ground:cone', 0.4)) && M.isClutter(inst('parked:a320|x', 20)));
ok('which: not the trees (their own law), not a hangar-sized thing, not a see-through one, not a single mesh',
  !M.isClutter(inst('trees:woods', 6)) && !M.isClutter(inst('big', M.MAX_R + 5)) && !M.isClutter(inst('glass', 2, std({ transparent: true }))) && !M.isClutter(Object.assign(new THREE.Mesh(box(2), std()), { name: 'x' })));
ok('which: PointsMaterial lights, not shader-drawn points (snow, fire)', M.isLights(new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial())) && !M.isLights(new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial())));

/* ---- 4b. one number for a geometry, whoever draws it; and our dressing left where it is ---- */
{
  const geo = box(3);
  const eight = new THREE.InstancedMesh(geo, std(), 8);
  const nine = new THREE.InstancedMesh(geo, std(), 9);
  geo.computeBoundingSphere();
  M.radiusAttr(eight);
  const a = geo.getAttribute('mcR');
  ok('size: a geometry two meshes share has a number for every instance of either (Kestrel: nine houses with numbers for eight)', a.isInstancedBufferAttribute && a.count * a.meshPerAttribute >= nine.count && a.count * a.meshPerAttribute >= 1e6 && Math.abs(a.array[0] - 3) < 1e-6, `${a.count} x ${a.meshPerAttribute}`);
  M.radiusAttr(nine);
  ok('size: and the second mesh leaves it as it is', geo.getAttribute('mcR') === a);
  // The two calmers sweep a scene in turn: ground-calm on top, ours under it, and neither takes it off the other again.
  const mat = std({ map: new THREE.Texture() });
  mat.map.wrapS = mat.map.wrapT = THREE.RepeatWrapping;
  const doors = Object.assign(new THREE.InstancedMesh(geo, mat, 4), { name: 'hangar-doors' });
  const scene = new THREE.Scene().add(doors);
  const gl = { getContextAttributes: () => ({ antialias: true }) };
  const fake = { scene, renderer: { getContext: () => gl, capabilities: { isWebGL2: true, getMaxAnisotropy: () => 16 } } };
  M.motionCalmSweep(fake);
  const other = mat.onBeforeCompile;
  const key = mat.customProgramCacheKey;
  mat.onBeforeCompile = function (s, r) { other.call(this, s, r); };
  mat.customProgramCacheKey = function () { return key.call(this) + '|gc'; };
  const v = mat.version;
  const k = mat.customProgramCacheKey();
  for (let i = 0; i < 5; i++) M.motionCalmSweep(fake);
  ok('dressing: under somebody else\'s it is left there (the hangars were compiled again every two seconds of a flight)', mat.version === v && mat.customProgramCacheKey() === k && /\|mca\|gc$/.test(k), k.slice(-12));
  mat.onBeforeCompile = () => {};
  mat.customProgramCacheKey = () => 'somebody|new';
  M.motionCalmSweep(fake);
  ok('dressing: thrown off, it goes back on', mat.version > v && /\|mca$/.test(mat.customProgramCacheKey()));
  const piece = Object.assign(new THREE.InstancedMesh(geo, std(), 2), { name: 'Fan blades' });
  const wreck = Object.assign(new THREE.Group(), { name: 'breakup:pieces' }).add(piece);
  scene.add(wreck);
  M.motionCalmSweep(fake);
  ok('which: not a piece broken off an aeroplane (its metal was compiled again just after the hit)', piece.material.version === 0);
}

/* ---- 5. wiring ---- */
ok('wiring: fetched after the menu (features/index.js, after ground-calm), not from main.js',
  /import '\.\/motion-calm\.js';/.test(idx) && idx.indexOf("import './ground-calm.js';") < idx.indexOf("import './motion-calm.js';") && !/motion-calm/.test(read('src/main.js')));
ok('wiring: precached (sw.js)', /'src\/features\/motion-calm\.js'/.test(read('sw.js')));
ok('wiring: Reduce flashing is the switch (FLASH.reduce)', /FLASH\.reduce/.test(read('src/features/motion-calm.js')));
const FL = read('tests/features/flicker.browser.js');
ok('wiring: the flicker suite\'s limits are unchanged and it never holds the blur', /export const FLICKER_MAX = 0\.005;/.test(FL) && /export const WCAG_WINDOW_MAX = 0\.02;/.test(FL) && !/speedBlurForce/.test(FL));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
