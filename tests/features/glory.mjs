/**
 * Node checks for the glory and the aircraft's shadow on the cloud
 * (src/features/glory.js, src/features/glory/optics.js). Plain node:
 *
 *   node tests/features/glory.mjs
 *
 *   1. THE RINGS as optics has them: nothing at the middle or outside; blue
 *      inside and red outside; faint, the second order barely there; a few
 *      degrees across; never a grey ring; never brighter than the cloud.
 *   2. THE ANTISOLAR POINT: on the line from the eye straight away from the
 *      sun, on the cloud top; none with the sun down or the eye under the top.
 *   3. THE SHADOW: its edge is the sun's half degree times the fall; it is
 *      the aircraft's own size at the cloud, and gone a kilometre or two up.
 *   4. WHEN IT SHOWS: fades with distance, a low sun, haze, fog and cloud.
 *   5. THE SHADER is the same sums (built from the same numbers), raw (no
 *      relink when the lights change), one draw; Medium and up; not in the
 *      first load.
 */
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const path = (p) => new URL(p, root);
const text = (p) => readFileSync(path(p), 'utf8');
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} glory: ${name}${detail ? ' -- ' + detail : ''}`);
};
const O = await import(path('src/features/glory/optics.js').href);
const f2 = (a) => a.map((v) => v.toFixed(3)).join(', ');

/* ---- 1. the rings ---- */
{
  const mid = O.ringTint(0);
  const out = O.ringTint(O.END_DEG[1] + 0.5);
  ok('nothing at the very middle and nothing outside the last ring', mid.every((v) => v === 1) && out.every((v) => v === 1), `middle ${f2(mid)}; at ${O.END_DEG[1] + 0.5}° ${f2(out)}`);
  let over = 0;
  let deepest = 1;
  let grey = 0;
  for (let t = 0; t <= 10; t += 0.01) {
    const c = O.ringTint(t);
    for (const v of c) {
      if (v > 1 + 1e-9) over++;
      deepest = Math.min(deepest, v);
    }
    // Some colour is always left whole: the rings never darken the cloud, they only colour it.
    if (Math.max(...c) < 1 - 1e-9) grey++;
  }
  ok('it only ever tints the cloud (a factor of at most 1), and faintly: never under 0.88', over === 0 && deepest > 0.88 && deepest < 0.97, `deepest ${deepest.toFixed(3)}`);
  ok('no grey ring anywhere: at every angle one of red, green and blue is left whole (the shadow is the only dark thing)', grey === 0);
  // Each order: blue's ring is inside green's is inside red's.
  const [r, g, b] = O.RING_DEG;
  ok('a ring\'s radius goes with the wavelength: blue 2.15°, green 2.6°, red 3.1° for the first order', b < g && g < r && r > 2.5 && r < 3.6 && b > 1.8, `${b}, ${g}, ${r}`);
  const atBlue = O.ringTint(b);
  const atRed = O.ringTint(r);
  ok('so the first ring is blue on the inside and red on the outside', atBlue[2] === 1 && atBlue[0] < atBlue[2] - 0.05 && atRed[0] === 1 && atRed[2] < atRed[0] - 0.05, `at ${b}°: ${f2(atBlue)}; at ${r}°: ${f2(atRed)}`);
  const sat = (t) => {
    const c = O.ringTint(t);
    return Math.max(...c) - Math.min(...c);
  };
  const o1 = Math.max(sat(b), sat(r));
  const o2 = Math.max(sat(2 * b), sat(2 * r));
  const o3 = Math.max(sat(3 * b), sat(3 * r));
  ok('the first order faint (under a tenth of the cloud\'s light), the second barely there, a third not at all', o1 > 0.04 && o1 < 0.1 && o2 < o1 * 0.5 && o2 > 0.01 && o3 < 0.008, `colour ${o1.toFixed(3)}, ${o2.toFixed(3)}, ${o3.toFixed(3)}`);
  // Between the middle and the first ring: a rim that is red outside (blue goes first).
  const rim = O.ringTint(0.75);
  ok('the bright middle has a reddish rim (blue fades first going out)', rim[0] > rim[1] && rim[1] > rim[2], f2(rim));
  ok('all of it within a few degrees: nothing past 9°', O.END_DEG[1] <= 9 && O.END_DEG[0] >= 4);
  const half = O.ringTint(r, 0.5);
  ok('at half strength the tint is half as deep', Math.abs((1 - half[2]) - (1 - atRed[2]) / 2) < 1e-9);
}

/* ---- 2. the antisolar point ---- */
{
  const el = 30 * O.DEG;
  const az = 200 * O.DEG;
  const sun = [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
  const eye = [1200, 3600, -800];
  const h = O.antisolarHit(sun, eye, 3000);
  const d = [h.x - eye[0], 3000 - eye[1], h.z - eye[2]];
  const len = Math.hypot(...d);
  const dot = (d[0] * -sun[0] + d[1] * -sun[1] + d[2] * -sun[2]) / len;
  ok('the middle of the glory is on the cloud top straight down-sun of the EYE', Math.abs(dot - 1) < 1e-9 && Math.abs(len - h.dist) < 1e-6 && Math.abs(h.dist - 1200) < 1e-6 && h.height === 600, `${h.dist.toFixed(1)} m away with the sun 30° up and the eye 600 m over the top`);
  const seat = O.antisolarHit(sun, [eye[0] + 3, eye[1] - 1, eye[2] + 2], 3000);
  ok('move the eye and it moves with it, metre for metre (from the seat it is round where you sit)', Math.abs(seat.x - h.x - 3 - sun[0] * (1 / sun[1])) < 1e-6 && Math.abs(seat.z - h.z - 2 - sun[2] * (1 / sun[1])) < 1e-6);
  ok('none with the sun on or under the horizon, or the eye under the top', O.antisolarHit([1, 0, 0], eye, 3000) === null && O.antisolarHit([0.8, -0.6, 0], eye, 3000) === null && O.antisolarHit(sun, [0, 2900, 0], 3000) === null);
}

/* ---- 3. the shadow ---- */
{
  ok('the sun is 0.533° wide: a shadow\'s edge is 0.93% of how far it has fallen', Math.abs(O.SUN_WIDTH - 0.0093) < 0.0001 && Math.abs(O.penumbra(1000, 11).blur - 9.3) < 0.01);
  const near = O.penumbra(5, 11);
  const mid = O.penumbra(300, 11);
  const far = O.penumbra(2500, 11);
  ok('an 11 m aeroplane: crisp 5 m over the cloud, a soft shape at 300 m, all but gone at 2,500 m', near.dark > 0.98 && near.grow < 1.01 && mid.dark > 0.55 && mid.dark < 0.7 && far.dark < 0.11, `dark ${near.dark.toFixed(3)}, ${mid.dark.toFixed(3)}, ${far.dark.toFixed(3)}`);
  const big = O.penumbra(2500, 65);
  ok('an airliner\'s lasts longer than a light aeroplane\'s at the same height', big.dark > far.dark * 4, `${big.dark.toFixed(3)} against ${far.dark.toFixed(3)}`);
  let mono = true;
  for (let L = 0; L < 6000; L += 50) if (O.penumbra(L + 50, 20).dark > O.penumbra(L, 20).dark) mono = false;
  ok('it only ever fades with height, and the same shade is spread over more cloud (dark × grow² is constant)', mono && Math.abs(mid.dark * mid.grow * mid.grow - 1) < 1e-9);
  ok('never black: a cloud top lights itself from inside', O.SHADOW_DARK <= 0.6 && O.SHADOW_DARK >= 0.3);
}

/* ---- 4. when it shows ---- */
{
  const base = { sunElevDeg: 35, dist: 500, height: 280, haze: 0, fogDensity: 0.00002, immersion: 0, daylight: 1 };
  const s = (o) => O.gloryStrength({ ...base, ...o });
  ok('in full sun a few hundred metres over the cloud it is all there', s({}) > 0.95);
  ok('gone with the sun under 4°, and half-way at about 8°', s({ sunElevDeg: 3 }) === 0 && s({ sunElevDeg: 8 }) > 0.3 && s({ sunElevDeg: 8 }) < 0.7);
  ok('it fades with the distance to the cloud: most of it at 3 km, none at 14', s({ dist: 3000 }) > 0.9 && s({ dist: 8000 }) < 0.6 && s({ dist: 14000 }) === 0);
  ok('haze and thick air take it', s({ haze: 1 }) < 0.35 && s({ fogDensity: 0.002, dist: 1500 }) < 0.01);
  ok('skimming the tops (inside their wisps) or in cloud there is none', s({ height: 2 }) === 0 && s({ immersion: 0.3 }) === 0 && s({ height: 20 }) < 0.5);
  ok('none at night', s({ daylight: 0 }) === 0);
}

/* ---- 5. the shader and the wiring ---- */
{
  const src = text('src/features/glory.js');
  const deck = text('src/world/cloud-deck.js');
  ok('the shader is built from the optics\' own numbers (rings, fade, end, depth)', src.includes('${RING_DEG.map(') && src.includes('${(FADE_DEG * FADE_DEG).toFixed(3)}') && src.includes('${END_DEG[0].toFixed(2)}') && src.includes('${DEPTH.toFixed(3)}'));
  ok('it asks the cloud layer\'s own field where there is cloud (the same textures, tile sizes and billow push)', src.includes('deck.field.macroTex') && src.includes('deck.field.detailTex') && src.includes('${FIELD_SIZE.toFixed(1)}') && src.includes('${DETAIL_SIZE.toFixed(1)}') && /const DETAIL_AMP = 0\.2;/.test(src) && /const DETAIL_AMP = 0\.2;/.test(deck));
  ok('raw shaders (no relink when the scene\'s lights change), GLSL 3', (src.match(/new THREE\.RawShaderMaterial\(/g) || []).length === 2 && !/new THREE\.ShaderMaterial\(/.test(src) && (src.match(/glslVersion: THREE\.GLSL3/g) || []).length === 2);
  ok('drawn by multiplying what is there (zero, source colour), after the cloud sheets, writing no depth', src.includes('blendSrc: THREE.ZeroFactor') && src.includes('blendDst: THREE.SrcColorFactor') && src.includes('depthWrite: false') && src.includes('S.mesh.renderOrder = 4.6') && deck.includes('this.mesh.renderOrder = 4.5'));
  ok('Medium and up; nothing built on Low', src.includes("if (qualityOf(sim) === 'low' || !sim.clouds || !sim.clouds.layer) return;"));
  ok('the silhouette\'s program is compiled with the world too (a hidden mesh in the group)', src.includes("warm.name = 'glory-silhouette-warm'") && src.includes('group.add(warm)'));
  const sw = text('sw.js');
  ok('sw.js precaches the code', sw.includes("'src/features/glory.js'") && sw.includes("'src/features/glory/optics.js'"));
  const idx = text('src/features/index.js');
  ok('one line of features/index.js, after the cloud layer it reads', idx.includes("import './glory.js';") && idx.indexOf("import './cloud-layer.js';") < idx.indexOf("import './glory.js';"));
  const seen = new Set();
  const queue = ['src/main.js'];
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    let s = '';
    try {
      s = text(f);
    } catch (e) {
      continue;
    }
    for (const m of s.matchAll(/^\s*(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.[^'"]+)['"]/gm)) queue.push(new URL(m[1], new URL(f, 'http://x/')).pathname.slice(1));
  }
  ok('nothing in the first load imports it', ![...seen].some((f) => /features\/glory/.test(f)));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
