/**
 * Node checks for the sea and the land as they are seen from the air
 * (render/ocean-material.js, world/land-look.js, world/terrain.js,
 * render/height-fog.js; 2026-12-16). Plain node:
 *
 *   node tests/features/ocean-air.mjs
 *
 *   1. DEPTH COLOUR: on every map's own palette the water gets darker and
 *      bluer, never lighter, from the sand to the deep; the shelf is lighter
 *      and greener than the open sea; the open sea is the colour it was.
 *   2. NO SINGLE WAVE DIRECTION: the octaves' grids are spread round the
 *      compass (none within 15 degrees of another's axes), and so are the ways
 *      they travel; the shader turns each octave by its own matrix and turns
 *      its slope back.
 *   3. THE GLITTER WIDENS WITH DISTANCE: an octave fades as a pixel outgrows
 *      its waves, what is faded becomes roughness, and the sun's lobe only
 *      ever gets wider as the pixel covers more sea — never a pixel-wide
 *      sparkle far off.
 *   4. A REALISTIC PALETTE: every colour the land is painted in sits inside a
 *      saturation band (no candy green), the farm fields' crops too.
 *   5. LOW IS UNCHANGED: with WATER_DETAIL 0 the sea's shader is, token for
 *      token, the one it was; so is the land's paint at Low; no shore map, no
 *      swash and no aerial haze at Low.
 *   6. The shore map, the aerial haze's numbers, the tap counts.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const store = new Map();
global.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const root = new URL('../../', import.meta.url);
const load = (p) => import(new URL(p, root).href);
const text = (p) => readFile(new URL(p, root), 'utf8');

let pass = 0;
const fails = [];
function ok(name, cond, detail = '') {
  if (cond) pass++;
  else fails.push(`${name}${detail ? ` — ${detail}` : ''}`);
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}${detail && !cond ? ` — ${detail}` : ''}`);
}

const THREE = await load('src/vendor/three.module.js');
const T = await load('src/world/terrain.js');
const MAPS = await load('src/world/maps.js');
const O = { ...(await load('src/render/ocean-material.js')), ...(await load('tests/ocean-look.js')) };
const L = await load('src/world/land-look.js');
const HF = await load('src/render/height-fog.js');

/** The GLSL with one tier's WATER_DETAIL applied: the #if blocks resolved, comments and spacing dropped. */
export function forTier(src, detail, fog = true) {
  const out = [];
  const stack = [];
  for (const line of src.split('\n')) {
    const t = line.trim();
    const m = /^#if (.*)$/.exec(t);
    if (m) {
      const e = m[1].trim();
      let v = null;
      if (e === 'WATER_DETAIL > 0') v = detail > 0;
      else if (e === 'WATER_DETAIL > 0 && defined(USE_FOG)') v = detail > 0 && fog;
      stack.push({ known: v !== null, on: v });
      if (v === null) out.push(t);
      continue;
    }
    if (/^#ifn?def /.test(t)) {
      stack.push({ known: false });
      out.push(t);
      continue;
    }
    if (t === '#else') {
      const top = stack[stack.length - 1];
      if (top.known) top.on = !top.on;
      else out.push(t);
      continue;
    }
    if (t === '#endif') {
      const top = stack.pop();
      if (!top.known) out.push(t);
      continue;
    }
    if (stack.every((s) => !s.known || s.on)) out.push(line);
  }
  return out.join('\n').replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
}
const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 16);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

/* 1. the depth colour --------------------------------------------------------------------- */
{
  const lin = (hex) => {
    const c = new THREE.Color(hex);
    return [c.r, c.g, c.b];
  };
  const sandy = lin(0xb9a77c);
  let maps = 0;
  const worst = [];
  let mono = true;
  let bluer = true;
  let shelfLook = true;
  let open = true;
  for (const def of MAPS.MAP_LIST || Object.values(MAPS.MAPS || {})) {
    const pal = def && def.palette;
    if (!pal || pal.deepWater === undefined) continue;
    maps++;
    const deep = lin(pal.deepWater);
    const sh = pal.shallow || [0.31, 0.84, 0.78];
    let prev = null;
    for (let d = 0; d <= 40; d += 0.25) {
      const c = O.depthColour(d, deep, sh, sandy);
      const blue = c[2] / (c[0] + c[1] + c[2]);
      if (prev) {
        if (lum(c) > prev.l + 1e-6) {
          mono = false;
          worst.push(`${def.id} lighter at ${d} m`);
        }
        if (d > 1.5 && blue < prev.blue - 2e-3) {
          bluer = false;
          worst.push(`${def.id} less blue at ${d} m`);
        }
      }
      prev = { l: lum(c), blue };
    }
    const a = O.depthColour(2.5, deep, sh, sandy);
    const b = O.depthColour(34, deep, sh, sandy);
    if (!(lum(a) > lum(b) * 1.8 && a[1] / a[2] > b[1] / b[2])) {
      shelfLook = false;
      worst.push(`${def.id} shelf ${a.map((v) => v.toFixed(2))} sea ${b.map((v) => v.toFixed(2))}`);
    }
    // The open sea is what the one-number shelf drew at 34 m, within a shade: bluer, never brighter.
    const was = deep.map((v, k) => v + (sh[k] - v) * Math.exp(-34 / 12));
    if (!(lum(b) <= lum(was) * 1.02 && lum(b) >= lum(was) * 0.7)) {
      open = false;
      worst.push(`${def.id} open sea ${lum(b).toFixed(4)} was ${lum(was).toFixed(4)}`);
    }
  }
  ok('depth colour: every map with a sea is checked', maps >= 6, `${maps}`);
  ok('depth colour: never lighter with depth, on every map', mono, worst.slice(0, 4).join('; '));
  ok('depth colour: bluer with depth past the sand, on every map', bluer, worst.slice(0, 4).join('; '));
  ok('depth colour: the shelf is lighter and greener than the open sea', shelfLook, worst.slice(0, 4).join('; '));
  ok('depth colour: the open sea is no brighter than it was', open, worst.slice(0, 4).join('; '));
  ok('depth colour: red goes first, then green, then blue', O.SHELF_M[0] < O.SHELF_M[1] && O.SHELF_M[1] < O.SHELF_M[2]);
  const F = O.OCEAN_SHADERS.FRAG;
  ok('depth colour: the shader mixes by the same numbers', F.includes(`exp(-depth / vec3(${O.SHELF_M.map((v) => (Number.isInteger(v) ? v.toFixed(1) : String(v))).join(', ')}))`) && F.includes(`mix(mix(uDeep, uShallow, ${O.OPEN_SEA}), uShallow, shelf)`));
}

/* 2. no single wave direction ------------------------------------------------------------- */
{
  const W = O.WAVES;
  ok('waves: at least four octaves at Medium and up', W.length >= 4, `${W.length}`);
  // The normal map's own grain runs along its two axes, so a grid's direction is its turn modulo 90.
  let closest = 90;
  for (let i = 0; i < W.length; i++) {
    for (let j = i + 1; j < W.length; j++) {
      let d = Math.abs((((W[i].turn - W[j].turn) % 90) + 90) % 90);
      d = Math.min(d, 90 - d);
      closest = Math.min(closest, d);
    }
  }
  ok('waves: no two octaves share an axis (15 degrees apart or more)', closest >= 15, `${closest.toFixed(1)}°`);
  // The mean of the grids' directions (as axes: angles times four) is short: no direction leads.
  let sx = 0;
  let sy = 0;
  let sa = 0;
  for (const o of W) {
    sx += o.amp * Math.cos((o.turn * 4 * Math.PI) / 180);
    sy += o.amp * Math.sin((o.turn * 4 * Math.PI) / 180);
    sa += o.amp;
  }
  const lead = Math.hypot(sx, sy) / sa;
  ok('waves: no dominant direction (the axes\' resultant is under 0.5)', lead < 0.5, lead.toFixed(2));
  const drifts = W.map((o) => o.drift);
  ok('waves: they travel on a spread of courses round the wind', Math.max(...drifts) - Math.min(...drifts) >= 90 && new Set(drifts).size === W.length, drifts.join(','));
  ok('waves: all downwind (none runs against the wind)', drifts.every((d) => Math.abs(d) < 80));
  const tiles = W.map((o) => o.tile);
  ok('waves: several scales, each under half the one before', tiles.every((t, i) => i === 0 || t < tiles[i - 1] * 0.5), tiles.join(','));
  // No tile is a whole multiple of another: the pattern never lines up with itself.
  let ratioOk = true;
  for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) if (Math.abs(tiles[i] / tiles[j] - Math.round(tiles[i] / tiles[j])) < 0.04) ratioOk = false;
  ok('waves: no tile is a whole multiple of another', ratioOk);
  const rich = forTier(O.OCEAN_SHADERS.FRAG, 1);
  const turned = (rich.match(/n \+= \(nrm\(\(mat2\([^)]*\) \* p\) \/ [0-9.]+ \+ [^;]*\) \* mat2\([^)]*\)\) \* \(/g) || []).length
    + (rich.match(/if \(k[0-9] > 0\.0\) n \+= \(\(textureGrad\(uNormalMap, \(mat2\([^)]*\) \* p\) \/ [0-9.]+ \+ [^;]*\.xy \* 2\.0 - 1\.0\) \* mat2\([^)]*\)\) \* \(/g) || []).length;
  ok('waves: the shader turns each octave by its own matrix and turns its slope back', turned === W.length - 1, `${turned}`);
  ok('waves: in world metres still', rich.includes('vWorld.xz + uRenderOrigin') && !rich.includes('vUv'));
}

/* 3. the glitter widens with distance ------------------------------------------------------ */
{
  let keepMono = true;
  for (let i = 0; i < O.WAVES.length; i++) {
    let prev = 2;
    for (let f = 0.01; f < 400; f *= 1.15) {
      const k = O.octaveKeep(i, f);
      if (k > prev + 1e-9 || k < 0 || k > 1) keepMono = false;
      prev = k;
    }
  }
  ok('fade: an octave only ever fades as the pixel grows', keepMono);
  ok('fade: every octave is whole under the wing and gone far off', O.WAVES.every((o, i) => O.octaveKeep(i, 0.02) === 1 && O.octaveKeep(i, 300) === 0));
  ok('fade: the fine octaves go first', O.WAVES.every((o, i) => i === 0 || O.octaveKeep(i, o.tile / 7) < O.octaveKeep(i - 1, o.tile / 7) + 1e-9));
  // An octave is gone before a pixel holds two of its waves (Nyquist): nothing is left to alias.
  ok('fade: gone before a pixel holds two waves', O.KEEP[1] <= 2 && O.KEEP[0] < O.KEEP[1]);
  // THE SLIDE: from a moving eye a wave passes under a pixel speed / length times a second. None with any contrast
  // left may pass more than four times a second, at any speed an aeroplane, a boat or a car here does.
  let slideOk = true;
  let slideWorst = '';
  for (const v of [0, 5, 12, 30, 70, 120, 250, 400]) {
    for (let i = 0; i < O.WAVES.length; i++) {
      const wave = O.WAVES[i].tile / O.WAVES_PER_TILE;
      const keep = O.octaveKeep(i, O.footprint(0.01, v));
      if (v / wave > 4 && keep > 0) {
        slideOk = false;
        slideWorst = `${wave.toFixed(1)} m waves at ${v} m/s: ${(v / wave).toFixed(1)} a second, kept ${keep.toFixed(2)}`;
      }
      if (v / wave > 3 && keep > 0.3) {
        slideOk = false;
        slideWorst = `${wave.toFixed(1)} m waves at ${v} m/s: kept ${keep.toFixed(2)}`;
      }
    }
  }
  ok('slide: no wave with any contrast passes a pixel more than four times a second, at any speed', slideOk, slideWorst);
  ok('slide: standing still every wave is there; at a cruise the long swell still is', O.WAVES.every((o, i) => O.octaveKeep(i, O.footprint(0.01, 0)) === 1) && O.octaveKeep(0, O.footprint(0.01, 70)) === 1 && O.octaveKeep(1, O.footprint(0.01, 70)) > 0.9);
  {
    const rich = forTier(O.OCEAN_SHADERS.FRAG, 1);
    const water = await text('src/world/water.js');
    ok('slide: the shader fades by the eye\'s speed, and the sea measures it from the camera it is drawn for', rich.includes(`foot = max(foot, uSlide * ${O.SLIDE_S});`) && /deep\.onBeforeRender = \(renderer, scene, camera\) => this\.trackEye\(camera\)/.test(water) && /Math\.min\(EYE_MAX, Math\.hypot\(/.test(water) && Number((/const EYE_MAX = (\d+);/.exec(water) || [])[1]) >= 5800);
    ok('slide: the reef\'s patches and the whitecaps fade the same way', /reef = smoothstep\([^;]*smoothstep\([0-9.]+, [0-9.]+, foot\)\);/.test(rich) && /float cap = [^;]*\* k3;/.test(rich));
  }
  let wMono = true;
  let prevW = 0;
  for (let f = 0.01; f < 400; f *= 1.15) {
    const w = O.glintWidth(f, 0.8, 0.07);
    if (w < prevW - 1e-9) wMono = false;
    prevW = w;
  }
  ok('glitter: the lobe only widens as the pixel covers more sea', wMono);
  const near = O.glintWidth(0.05, 0.8, 0.07);
  const far = O.glintWidth(120, 0.8, 0.07);
  ok('glitter: broad far off, and never the bare sharp lobe close to (the short waves are always in its width)', far >= near * 1.2 && near >= 0.07 * 1.5, `${near.toFixed(3)} → ${far.toFixed(3)}`);
  ok('glitter: drawn on the long waves only', O.GLINT_OCTAVES >= 1 && O.WAVES[O.GLINT_OCTAVES].tile / O.WAVES_PER_TILE < 12 && O.WAVES[O.GLINT_OCTAVES - 1].tile / O.WAVES_PER_TILE > 20 && O.GLINT_OCTAVES <= 3);
  // The pixel's footprint grows with distance (0.0013 rad a pixel, seen from 1,000 m), so the lobe does.
  const foot = (dist) => (dist * 0.0013 * 0.5) * (1 + dist / 1000);
  ok('glitter: wider at 10 km than at 1 km than at 100 m', O.glintWidth(foot(10000)) > O.glintWidth(foot(1000)) && O.glintWidth(foot(1000)) >= O.glintWidth(foot(100)));
  ok('glitter: the hidden roughness is a real sea\'s (rms slope 0.08 to 0.25)', O.hiddenSlope(300, 0.35) > 0.08 && O.hiddenSlope(300, 1.35) < 0.25, `${O.hiddenSlope(300, 0.35).toFixed(3)}..${O.hiddenSlope(300, 1.35).toFixed(3)}`);
  const rich = forTier(O.OCEAN_SHADERS.FRAG, 1);
  ok('glitter: the shader widens the lobe by what the pixel hides', rich.includes('float a = sqrt(uGlintRough * uGlintRough + 1.7 * sigG * sigG);') && rich.includes('vec2 nLong = n;') && /float NdH = max\(dot\(normalize\(N \/ max\(N\.y, 1e-3\) - vec3\(nShort\.x, 0\.0, nShort\.y\)\), H\), 0\.0\);/.test(rich) && rich.includes('float foot = 0.5 * (length(dpx) + length(dpy));'));
  ok('glitter: still compressed (never a white-out), and lightning is not on the sea', rich.includes('spec = spec / (1.0 + spec);') && !/uFlash/.test(rich));
  ok('sea: the resolved slopes are a real sea\'s too', O.SLOPE_RMS * O.SLOPE_GAIN * 0.8 > 0.08 && O.SLOPE_RMS * O.SLOPE_GAIN * 1.35 * 1.2 < 0.3);
}

/* 4. a realistic palette ------------------------------------------------------------------- */
{
  const sat = (c) => {
    const mx = Math.max(...c);
    const mn = Math.min(...c);
    return mx <= 0 ? 0 : (mx - mn) / mx;
  };
  const P = L.landPalette();
  const all = [];
  for (const set of P.crops) for (const c of set) all.push(['crop', c]);
  for (const set of P.wood) for (const c of set) all.push(['wood', c]);
  for (const c of P.scrub) all.push(['scrub', c]);
  const bad = all.filter(([, c]) => sat(c) < 0.18 || sat(c) > 0.6 || Math.max(...c) > 0.66);
  ok('palette: every land colour is inside the band (saturation 0.18..0.6, no brighter than 0.66)', all.length >= 20 && !bad.length, bad.map(([n, c]) => `${n} ${c}`).join('; '));
  // Green never leads red by a candy margin: grass is olive, not lime.
  const lime = all.filter(([, c]) => c[1] > c[0] * 1.75 && c[1] > 0.3);
  ok('palette: no lime (green under 1.75 x red wherever it is bright)', !lime.length, lime.map(([n, c]) => `${n} ${c}`).join('; '));
  // The turf's three tones over a mid olive: dry is paler and yellower, lush darker and greener, all inside the band.
  const mid = [0.33, 0.37, 0.2];
  const tone = (m) => mid.map((v, k) => Math.pow(Math.pow(v, 2.2) * m[k], 1 / 2.2));
  const dry = tone(L.TURF.dry);
  const lush = tone(L.TURF.lush);
  ok('palette: dry grass is paler and yellower, lush is darker and greener', lum(dry) > lum(lush) * 1.2 && dry[0] / dry[1] > lush[0] / lush[1], `${dry.map((v) => v.toFixed(2))} / ${lush.map((v) => v.toFixed(2))}`);
  ok('palette: the turf\'s tones stay in the band', [dry, tone(L.TURF.mid), lush].every((c) => sat(c) > 0.18 && sat(c) < 0.6 && Math.max(...c) < 0.66));
  ok('palette: the grass keeps less of its own green than it did', L.TURF.keep <= 0.74 && L.TURF.keep >= 0.5);
  // The farm's own fields (world/features.js), which are meshes of their own.
  const src = await text('src/world/features.js');
  const m = /const CROPS = \[([\s\S]*?)\];/.exec(src);
  const crops = [...m[1].matchAll(/\[([0-9.]+), ([0-9.]+), ([0-9.]+)\]/g)].map((x) => [Number(x[1]), Number(x[2]), Number(x[3])]);
  const loud = crops.filter((c) => sat(c) > 0.66 || Math.max(...c) > 0.8);
  ok('palette: the farm\'s crops are not candy either', crops.length === 6 && !loud.length, loud.join('; '));
  for (const c of [0, 1, 2]) {
    const g = L.landGlsl(c, true);
    ok(`land ${c}: from the air it has the wide patches, the ragged wood and its scrub`, g.includes('(tint - 0.54)') && g.includes('float fw = smoothstep(') && g.includes('float wet = clamp('));
  }
}

/* 5. Low is unchanged ----------------------------------------------------------------------- */
{
  const F = O.OCEAN_SHADERS.FRAG;
  const low = forTier(F, 0);
  // The Low shader of v83.6.1 (integrate/v832 5ac89aa4), resolved the same way.
  ok('Low: the sea\'s shader is the one it was', sha(low) === '2b0992936d38156d', sha(low));
  ok('Low: three texture reads a pixel, as before', (low.match(/nrm\(|texture2D\(/g) || []).length - 2 === 3, `${(low.match(/nrm\(|texture2D\(/g) || []).length - 2}`);
  ok('Low: none of the new sea in it', !/foot|lane|uShoreMap|uSlide|steep|sig\b|dFdx/.test(low));
  const was = { 0: 'd2f72a81d55bd0a3', 1: 'dd36a177bc5a95c0', 2: 'cbe361cc2f43cfc6' };
  for (const c of [0, 1, 2]) {
    const g = L.landGlsl(c, false).replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').trim();
    ok(`Low: the land's paint is the one it was (climate ${c})`, sha(g) === was[c], sha(g));
  }
  T.applyMap('kestrel');
  const lowField = O.buildDepthField('low');
  const medField = O.buildDepthField('medium');
  ok('Low: no shore map is built', !lowField.shore && !lowField.shoreData && !!medField.shore && medField.shoreData.length === medField.n * medField.n);
  const ter = await text('src/world/terrain.js');
  ok('Low: no swash in the terrain shader', /replace\('\/\*RICH_ROCK\*\/', ''\)\.replace\('\/\*RICH_SWASH\*\/', ''\)/.test(ter) && /\.replace\('\/\*RICH_SWASH\*\/', RICH_FRAGMENT_SWASH\)/.test(ter));
  ok('Low: the swash does not move (nothing of time in it)', !/uTime|uSeason/.test(/const RICH_FRAGMENT_SWASH = `([\s\S]*?)`;/.exec(ter)[1]));
  const mat = await text('src/render/ocean-material.js');
  ok('Low: the material gives it no shore sampler', /if \(quality !== 'low'\) \{\s*shoreTex = field && field\.shore;/.test(mat));
  const main = await text('src/main.js');
  ok('Low: the fog chunks are still not installed at Low', /if \(this\.settings\.quality !== 'low'\) installHeightFog\(\);/.test(main));

  /* 6. the shore map ---------------------------------------------------------------------- */
  const at = (f, x, z) => {
    const i = Math.min(f.n - 1, Math.max(0, Math.floor(((x - f.cx) * f.xform.z + 0.5) * f.n)));
    const j = Math.min(f.n - 1, Math.max(0, Math.floor(((z - f.cz) * f.xform.z + 0.5) * f.n)));
    return f.shoreData[j * f.n + i];
  };
  let lo = 400;
  let hi = 4600;
  for (let k = 0; k < 30; k++) {
    const m = (lo + hi) / 2;
    if (T.heightAt(m, 0) > 0) lo = m;
    else hi = m;
  }
  const coast = (lo + hi) / 2;
  ok('shore: full at the beach, nothing in the open sea', at(medField, coast + 20, 0) > 150 && at(medField, coast + 900, 0) === 0 && at(medField, 6000, 6000) === 0, `${at(medField, coast + 20, 0)}, ${at(medField, coast + 900, 0)}`);
  // A bank that never dries has no shore: no ring of surf on the open sea.
  const n = 9;
  const bank = new Uint8Array(n * n * 2).fill(200);
  bank[(4 * n + 4) * 2] = 6;
  ok('shore: a sandbank under a metre of water is not a shore', O.shoreMask(bank, n).every((v) => v === 0));
  bank[(4 * n + 4) * 2] = 0;
  const isle = O.shoreMask(bank, n);
  ok('shore: a rock that dries is one, for a texel or two round it', isle[4 * n + 4] === 255 && isle[4 * n + 6] > 0 && isle[4 * n + 7] === 0, `${isle[4 * n + 4]}, ${isle[4 * n + 6]}, ${isle[4 * n + 7]}`);
  const rich = forTier(F, 1);
  ok('shore: the surf is kept to it', /foam \*= [^;]*smoothstep\(0\.03, 0\.45, shore\)/.test(rich));
  // (less nrm()'s own definition and the read inside it; the cloud shadow's reads are in clouds.js's function)
  const taps = (rich.match(/nrm\(|texture2D\(/g) || []).length - 2;
  ok('sea: at a cruise seven texture reads a pixel of open sea (Low\'s three, the lanes, a third octave, the foam\'s two) and the cloud shadow\'s', taps <= 8, `${taps}`);
  // The rest sit in branches: the short octaves where they are still drawn, the bed and the shore on the shelf.
  const branched = (rich.match(/if \([^)]*\) n \+= \(\(textureGrad\(/g) || []).length;
  ok('sea: the short octaves, the bed and the shore are read only where they show', branched === O.WAVES.length - O.BRANCH_FROM && /if \(depth < 16\.0 && uDepthXform\.w > 0\.5\) \{ bedN = textureGrad\(/.test(rich) && /shore = textureLod\(uShoreMap, duv, 0\.0\)\.r; \}/.test(rich), `${branched}`);
  // …and those are the ones the slide takes at any aeroplane's speed.
  ok('sea: every branched octave is gone at 40 m/s', O.WAVES.every((o, i) => i < O.BRANCH_FROM || O.octaveKeep(i, O.footprint(0.01, 40)) === 0));
  ok('sea: the far sea goes into the haze before the plane ends (28 km)', O.FAR_FADE[1] < 28000 && O.FAR_FADE[0] >= 6000 && O.FAR_FADE[2] <= 1 && /length\(toCam\.xz\)/.test(rich));
  ok('sea: whitecaps need wind (uCaps) and a steep crest, and are capped', /float cap = smoothstep\(1\.7, 2\.4, steep\) \* uCaps/.test(rich));

  /* the aerial haze */
  ok('haze: 1% or less at 500 m (the ground under the wing is not washed out)', O.aerialAt(500) <= 0.011, O.aerialAt(500).toFixed(4));
  ok('haze: a shade at 10 km, never more than half', O.aerialAt(10000) > 0.12 && O.aerialAt(10000) < 0.25 && O.aerialAt(1e6) <= 0.5, O.aerialAt(10000).toFixed(3));
  HF.installHeightFog();
  const C = THREE.ShaderChunk;
  ok('haze: in the shared fog chunk, behind the layer\'s own switch (off at Low)', /aerialFog\.x \* heightFog\.w \* vFogDepth/.test(C.fog_fragment) && /uniform vec2 aerialFog;/.test(C.fog_pars_fragment));
  ok('haze: one object for every material', THREE.UniformsLib.fog.aerialFog.value === HF.AERIAL_FOG && THREE.UniformsUtils.clone(THREE.UniformsLib.fog).aerialFog.value === HF.AERIAL_FOG);
}

console.log(`\nocean-air: ${pass}/${pass + fails.length} passed`);
if (fails.length) {
  for (const f of fails) console.log('  FAIL ' + f);
  process.exit(1);
}
