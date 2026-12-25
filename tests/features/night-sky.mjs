/**
 * Node checks for the real night sky (src/features/night-sky.js,
 * src/features/night-sky/astro.js, assets/textures/sky/). Plain node:
 *
 *   node tests/features/night-sky.mjs
 *
 *   1. THE CATALOGUE as shipped (stars.bin): how many, the brightest ones by
 *      name's place, and the angles between named stars as the sky has them.
 *   2. THE SKY TURNS RIGHT: Polaris stands as high as the latitude (within a
 *      degree) all night at every climate's latitude; Orion is up at midnight
 *      in December and down in June; Sirius rises in the east and sets in the
 *      west; Vega is overhead on a July night and never sets from 56° N; the
 *      Southern Cross is seen only from the tropics; and the sun, put through
 *      the same turn, stands where the weather's own sun stands.
 *   3. THE MILKY WAY'S PICTURE is in register with the stars: the mesh's
 *      corners carry the u, v the picture has for their place (the picture
 *      itself, band through Sagittarius and Cassiopeia, is measured in the
 *      browser: night-sky.browser.js).
 *   4. NOT IN THE FIRST LOAD; under 1.5 MB fetched; the licences and credits.
 */
import { readFileSync, existsSync, statSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const path = (p) => new URL(p, root);
const text = (p) => readFileSync(path(p), 'utf8');
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} night-sky: ${name}${detail ? ' -- ' + detail : ''}`);
};

const A = await import(path('src/features/night-sky/astro.js').href);
const ATMOS = await import(path('src/world/atmos.js').href);
const { DEG } = A;

/* ---- 1. the catalogue ---- */
const buf = readFileSync(path('assets/textures/sky/stars.bin'));
const st = A.decodeStars(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
ok('stars.bin is the Bright Star Catalogue: 9,096 stars with a place, six bytes each', st.n === 9096 && buf.byteLength === 9096 * A.STAR_BYTES, `${st.n} stars, ${buf.byteLength} B`);
let sorted = true;
for (let i = 1; i < st.n; i++) if (st.mag[i] < st.mag[i - 1] - 1e-6) sorted = false;
ok('brightest first, from Sirius (-1.46) to the catalogue\'s faintest', sorted && Math.abs(st.mag[0] + 1.46) < 0.03 && st.mag[st.n - 1] > 6.5, `${st.mag[0].toFixed(2)} .. ${st.mag[st.n - 1].toFixed(2)}`);
const nakedEye = st.mag.filter((m) => m <= 6.5).length;
ok('the naked-eye sky: between 8,000 and 9,000 stars to magnitude 6.5', nakedEye > 8000 && nakedEye < 9000, `${nakedEye}`);

/** The catalogue's star nearest a place (degrees), and how far off it is. */
function find(ra, dec) {
  const e = A.equatorial(ra, dec);
  let best = -1;
  let bd = -2;
  for (let i = 0; i < st.n; i++) {
    const d = e[0] * st.pos[i * 3] + e[1] * st.pos[i * 3 + 1] + e[2] * st.pos[i * 3 + 2];
    if (d > bd) {
      bd = d;
      best = i;
    }
  }
  return { i: best, off: Math.acos(Math.min(1, bd)) / DEG, mag: st.mag[best], bv: st.bv[best], e: [st.pos[best * 3], st.pos[best * 3 + 1], st.pos[best * 3 + 2]] };
}
const sep = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.e[0] * b.e[0] + a.e[1] * b.e[1] + a.e[2] * b.e[2]))) / DEG;

// J2000 places, V and B-V as any almanac has them.
const NAMED = {
  Sirius: [101.287, -16.716, -1.46, 0.0],
  Canopus: [95.988, -52.696, -0.72, 0.15],
  Arcturus: [213.915, 19.182, -0.04, 1.23],
  Vega: [279.235, 38.784, 0.03, 0.0],
  Rigel: [78.634, -8.202, 0.12, -0.03],
  Betelgeuse: [88.793, 7.407, 0.5, 1.85],
  Altair: [297.696, 8.868, 0.77, 0.22],
  Polaris: [37.955, 89.264, 2.02, 0.6],
  Dubhe: [165.932, 61.751, 1.79, 1.07],
  Merak: [165.46, 56.382, 2.37, -0.02],
  Castor: [113.65, 31.888, 1.58, 0.03],
  Pollux: [116.329, 28.026, 1.14, 1.0],
  Acrux: [186.65, -63.099, 1.33, -0.24],
  Antares: [247.352, -26.432, 0.96, 1.83],
};
const N = {};
const wrong = [];
for (const [name, [ra, dec, v, bv]] of Object.entries(NAMED)) {
  const f = find(ra, dec);
  N[name] = f;
  // Betelgeuse and Antares vary, Castor and Acrux are doubles the catalogue lists apart: half a magnitude of room.
  if (f.off > 0.05 || Math.abs(f.mag - v) > 0.5 || Math.abs(f.bv - bv) > 0.12) wrong.push(`${name}: ${f.off.toFixed(3)}° off, V ${f.mag.toFixed(2)} (${v}), B-V ${f.bv.toFixed(2)} (${bv})`);
}
ok('fourteen named stars are where the almanac has them (within 0.05°), as bright and the same colour', wrong.length === 0, wrong.join(' | '));
ok('the brightest star in the file is Sirius, the second Canopus', N.Sirius.i === 0 && N.Canopus.i === 1, `Sirius #${N.Sirius.i}, Canopus #${N.Canopus.i}`);
const ANGLES = [
  ['Betelgeuse', 'Rigel', 18.6],
  ['Dubhe', 'Merak', 5.37],
  ['Castor', 'Pollux', 4.5],
  ['Vega', 'Altair', 34.2],
  ['Sirius', 'Betelgeuse', 27.1],
  ['Dubhe', 'Polaris', 28.7],
];
const off = ANGLES.map(([a, b, deg]) => [a, b, deg, sep(N[a], N[b])]).filter(([, , deg, got]) => Math.abs(got - deg) > 0.12);
ok('the angles between them are the sky\'s (Betelgeuse to Rigel 18.6°, the Pointers 5.4° apart and 28.7° from Polaris...)', off.length === 0, ANGLES.map(([a, b, deg]) => `${a}-${b} ${sep(N[a], N[b]).toFixed(2)}° (${deg})`).join(', '));
const cB = A.starColour(N.Betelgeuse.bv);
const cR = A.starColour(N.Rigel.bv);
ok('Betelgeuse is drawn orange and Rigel blue-white, both still mostly white', cB[0] > cB[2] + 0.2 && cR[2] >= cR[0] && Math.min(...cB, ...cR) >= 0.5, `Betelgeuse ${cB.map((v) => v.toFixed(2))}, Rigel ${cR.map((v) => v.toFixed(2))}`);

/* ---- 2. the sky turns right ---- */
const at = (star, lat, day, hour) => A.altAz(A.toWorld(A.skyMatrix(lat, A.siderealTime(day, hour)), star.e));
{
  let worst = 0;
  for (const lat of Object.values(ATMOS.LATITUDE_BY_CLIMATE)) {
    for (const day of [1, 100, 200, 355]) for (let h = 0; h < 24; h += 1.5) worst = Math.max(worst, Math.abs(at(N.Polaris, lat, day, h).altDeg - lat));
  }
  ok('Polaris stands as high as the latitude, within a degree, at every hour of every night (56°, 46°, 33°, 12° N)', worst < 1, `worst ${worst.toFixed(2)}° off`);
  const p = at(N.Polaris, 46, 355, 0);
  ok('and it is in the north (the game\'s -Z)', p.azDeg < 2 || p.azDeg > 358, `azimuth ${p.azDeg.toFixed(1)}°`);
}
{
  const dec = at(N.Betelgeuse, 46, 355, 24);
  const jun = at(N.Betelgeuse, 46, 172, 24);
  ok('Orion is high in the south at midnight on 21 December from 46° N, and under the ground at midnight in June', dec.altDeg > 40 && Math.abs(dec.azDeg - 180) < 25 && jun.altDeg < -20, `December ${dec.altDeg.toFixed(1)}° up at azimuth ${dec.azDeg.toFixed(0)}°; June ${jun.altDeg.toFixed(1)}°`);
}
{
  // Sirius through a January night at 46° N: find where it crosses the horizon going up and going down.
  let rise = null;
  let set = null;
  let prev = at(N.Sirius, 46, 15, 12);
  for (let h = 12.1; h < 36; h += 0.1) {
    const cur = at(N.Sirius, 46, 15, h % 24);
    if (prev.altDeg < 0 && cur.altDeg >= 0) rise = cur;
    if (prev.altDeg >= 0 && cur.altDeg < 0) set = cur;
    prev = cur;
  }
  ok('Sirius rises in the east-south-east and sets in the west-south-west', rise && set && rise.azDeg > 95 && rise.azDeg < 125 && set.azDeg > 235 && set.azDeg < 265, rise && set ? `rises at ${rise.azDeg.toFixed(0)}°, sets at ${set.azDeg.toFixed(0)}°` : 'no crossing');
  let top = -90;
  for (let h = 0; h < 24; h += 0.1) top = Math.max(top, at(N.Sirius, 46, 15, h).altDeg);
  ok('and stands 27° up at its highest from 46° N (90 - 46 - 16.7)', Math.abs(top - (90 - 46 - 16.716)) < 0.3, `${top.toFixed(2)}°`);
}
{
  let top = -90;
  let low56 = 90;
  let low12 = 90;
  for (let h = 0; h < 24; h += 0.1) {
    top = Math.max(top, at(N.Vega, 46, 190, h).altDeg);
    low56 = Math.min(low56, at(N.Vega, 56, 190, h).altDeg);
    low12 = Math.min(low12, at(N.Vega, 12, 190, h).altDeg);
  }
  const midJuly = at(N.Vega, 46, 190, 23.5);
  ok('Vega is nearly overhead late on a July night from 46° N, never sets from 56° N and does from 12° N', top > 82 && midJuly.altDeg > 75 && low56 > 0 && low12 < 0, `highest ${top.toFixed(1)}°, 23:30 on 9 July ${midJuly.altDeg.toFixed(1)}°, lowest from 56° N ${low56.toFixed(1)}°, from 12° N ${low12.toFixed(1)}°`);
}
{
  let top46 = -90;
  let top12 = -90;
  for (let h = 0; h < 24; h += 0.1) {
    top46 = Math.max(top46, at(N.Acrux, 46, 100, h).altDeg);
    top12 = Math.max(top12, at(N.Acrux, 12, 100, h).altDeg);
  }
  ok('the Southern Cross never rises from 46° N and stands 15° up, due south, from 12° N', top46 < -15 && Math.abs(top12 - (90 - 12 - 63.099)) < 0.3, `46° N: ${top46.toFixed(1)}°; 12° N: ${top12.toFixed(1)}°`);
}
{
  // The sun as a star: its right ascension and the game's declination, through the same turn, against the weather's own sun.
  let worst = 0;
  for (const lat of [56, 46, 33, 12]) {
    for (const day of [1, 80, 172, 266, 355]) {
      for (let h = 0; h < 24; h += 2) {
        const e = A.equatorial(A.sunRightAscension(day) / DEG, ATMOS.solarDeclinationDeg(day));
        const mine = A.altAz(A.toWorld(A.skyMatrix(lat, A.siderealTime(day, h)), e));
        const sun = ATMOS.sunPosition(lat, day, h);
        const a = [Math.cos(mine.altDeg * DEG) * Math.sin(mine.azDeg * DEG), Math.sin(mine.altDeg * DEG), Math.cos(mine.altDeg * DEG) * Math.cos(mine.azDeg * DEG)];
        const b = [Math.cos(sun.elevDeg * DEG) * Math.sin(sun.azimDeg * DEG), Math.sin(sun.elevDeg * DEG), Math.cos(sun.elevDeg * DEG) * Math.cos(sun.azimDeg * DEG)];
        worst = Math.max(worst, Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) / DEG);
      }
    }
  }
  ok('the sun, turned with the stars, stands where the weather\'s sun stands (one clock for both)', worst < 0.05, `worst ${worst.toFixed(4)}° apart`);
  // In late June the sun is in Gemini/Taurus, 15° or so from Betelgeuse's side of the sky; in December opposite it.
  const sunJun = A.equatorial(A.sunRightAscension(172) / DEG, ATMOS.solarDeclinationDeg(172));
  const sunDec = A.equatorial(A.sunRightAscension(355) / DEG, ATMOS.solarDeclinationDeg(355));
  const dJ = sep({ e: sunJun }, N.Betelgeuse);
  const dD = sep({ e: sunDec }, N.Betelgeuse);
  ok('and it is by Orion in June (why Orion is a winter sight) and across the sky from it in December', dJ < 25 && dD > 150, `June ${dJ.toFixed(0)}°, December ${dD.toFixed(0)}° from Betelgeuse`);
}
{
  const dark = A.visibility(1, 0, 0);
  const full = A.visibility(1, 1, 0);
  const dusk = A.visibility(0.25, 0, 0);
  const hazy = A.visibility(1, 0, 0.7);
  ok('a moonless clear night shows the catalogue to about 6.5; a full moon about 4; haze and dusk less still; the Milky Way goes first', dark.limit > 6.3 && dark.limit < 6.8 && full.limit > 3.6 && full.limit < 4.5 && dusk.limit < full.limit && hazy.limit < 5.2 && dark.milky === 1 && full.milky === 0 && A.visibility(1, 0.5, 0).milky < 0.4 && A.visibility(0, 0, 0).gain === 0,
    `limit ${dark.limit.toFixed(1)} dark, ${full.limit.toFixed(1)} full moon, ${dusk.limit.toFixed(1)} at dusk, ${hazy.limit.toFixed(1)} in haze`);
}

/* ---- 3. the Milky Way in register ---- */
{
  const gc = A.milkyWayUV(266.4, -29.0);
  const cas = A.milkyWayUV(15, 60);
  ok('the picture\'s layout: RA 0h at its centre, RA growing to the left, north at the top (Sagittarius at the right, low; Cassiopeia just left of centre, high)', Math.abs(gc[0] - 0.76) < 0.001 && Math.abs(gc[1] - 0.6611) < 0.001 && Math.abs(cas[0] - 0.4583) < 0.001 && Math.abs(cas[1] - 0.1667) < 0.001, `Sgr A* u ${gc[0].toFixed(3)} v ${gc[1].toFixed(3)}; Cas u ${cas[0].toFixed(3)} v ${cas[1].toFixed(3)}`);
  const src = text('src/features/night-sky.js');
  ok('the mesh is laid out the same way (its right ascension runs 0.5 - u, its declination 0.5 - v from the top), on the stars\' own turn', src.includes('const ra = (0.5 - i / W) * 2 * Math.PI;') && src.includes('const dec = (0.5 - j / H) * Math.PI;') && src.includes('uv[k * 2 + 1] = 1 - j / H;') && (src.match(/uSky: \{ value: S\.rot \}/g) || []).length === 2);
  const tool = text('tools/sky/make-sky.py');
  ok('the tool that makes the files names its three sources and the layer with no stars in it', tool.includes('heasarc_bsc5p.tdat.gz') && tool.includes('milkyway_2020_4k.exr') && tool.includes('lroc_color_2k.jpg'));
}

/* ---- 4. the load, the licences ---- */
{
  const files = ['stars.bin', 'milkyway.jpg', 'moon.jpg'];
  const missing = files.filter((f) => !existsSync(path('assets/textures/sky/' + f)));
  const total = files.reduce((n, f) => n + (existsSync(path('assets/textures/sky/' + f)) ? statSync(path('assets/textures/sky/' + f)).size : 0), 0);
  ok('the three files exist and are under 1.5 MB together (the brief\'s line for a night flight)', missing.length === 0 && total < 1_500_000, `${total.toLocaleString('en-US')} B`);
  const sw = text('sw.js');
  ok('sw.js precaches the code and none of the files', sw.includes("'src/features/night-sky.js'") && sw.includes("'src/features/night-sky/astro.js'") && !/'assets\/textures\/sky\//.test(sw));
  ok('the feature is one line of features/index.js (after the menu)', text('src/features/index.js').includes("import './night-sky.js';"));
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
    for (const m of src.matchAll(/^\s*(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.[^'"]+)['"]/gm)) queue.push(new URL(m[1], new URL(f, 'http://x/')).pathname.slice(1));
  }
  ok('nothing in the first load imports it', ![...seen].some((f) => /night-sky/.test(f)), `${seen.size} modules in the static graph`);
  const sky = text('src/world/sky.js');
  ok('the dome keeps its own stars until the catalogue has come (realStars) and its plain moon until the face has (uMoonFace 0, one grey texel)', sky.includes('(1 - (this.realStars || 0))') && sky.includes('uMoonFace: { value: 0 }') && sky.includes('uMoonMap: { value: GREY }'));
  const lic = text('assets/textures/LICENSES.md');
  const credits = text('src/ui/credits.js');
  ok('LICENSES.md has the three files, their sources and that they are public', files.every((f) => lic.includes('sky/' + f)) && lic.includes('heasarc.gsfc.nasa.gov') && lic.includes('svs.gsfc.nasa.gov/4851') && lic.includes('svs.gsfc.nasa.gov/4720') && lic.includes('Public domain'));
  ok('the Credits screen names the catalogue, NASA/Goddard SVS and the Moon Kit', credits.includes('Bright Star Catalogue') && credits.includes('Deep Star Maps 2020') && credits.includes('NASA/Goddard Space Flight Center Scientific Visualization Studio') && credits.includes('CGI Moon Kit'));
  ok('not the HYG database (share-alike)', !/hyg/i.test(text('tools/sky/make-sky.py').replace(/NOT the HYG[^\n]*/g, '')) && !/hyg/i.test(lic));
}

/* ---- the moon's disc: no black hole at new moon, no dark rim, nothing showing through ---- */
{
  const sky = text('src/world/sky.js');
  const src = text('src/features/night-sky.js');
  ok('the moon\'s glow is the lit part\'s light: it scales with the phase and is nothing at new moon', sky.includes('pow(md, 300.0) * 0.5 * uMoon * uMoonPhase;') && !sky.includes('0.25 + 0.75 * uMoonPhase'));
  ok('the unlit part is the sky that is there plus a hint of earthshine, never darkened', !/col \* 0\.35/.test(sky) && sky.includes('vec3 dark = col + ') && sky.includes('(1.0 - uMoonPhase)'));
  ok('the lit part is the moon\'s own face laid over the sky (not added to the glow), under full white', sky.includes('mix(dark, vec3(0.8, 0.82, 0.86) * face, lit)') && sky.includes('1.0 - exp(-1.6 * texture2D(uMoonMap'));
  ok('a crisp edge a pixel wide, its width worked out outside the branch', sky.includes('float aa = clamp(fwidth(r), 0.002, 0.08);') && sky.indexOf('float aa = clamp(fwidth(r)') < sky.indexOf('if (md > 0.99) {') && sky.includes('1.0 - smoothstep(1.0 - aa, 1.0 + aa, r)'));
  ok('no star and no Milky Way shows through the disc, lit or not (the catalogue\'s, and the dome\'s own drawn ones)', (src.match(/uniform vec3 uMoonDir;/g) || []).length === 2 && src.includes('if (dot(d, uMoonDir) > 0.99933) b = 0.0;') && src.includes('dot(normalize(vD), uMoonDir)') && sky.includes('* (1.0 - moonHide)'));
  ok('the hole is where the dome draws its moon as seen from the eye (the dome is not centred at the eye\'s height)', src.includes('.add(dome.position).sub(sim.camera.position).normalize()'));
  const tool = text('tools/sky/make-sky.py');
  ok('the Milky Way is smoothed before it is packed (no mottle in the dark between the stars) and gated in the shader', tool.includes('ker = np.exp(-0.5 * (np.arange(-6, 7) / 2.0) ** 2)') && src.includes('t *= smoothstep(0.03, 0.16, max(t.r, max(t.g, t.b)));'));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
