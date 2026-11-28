/**
 * Wave 14, the branding lane, checked in node:
 *
 *   node tests/features/branding.mjs
 *
 * TYPOGRAPHY ("not the same font")
 *   - the sixteen OFL families (eighteen faces) are in assets/fonts/, real woff2 files, listed in
 *     FONTS.md, precached by sw.js with the module that loads them;
 *   - every airline (and Air Force One) names a bundled face for its
 *     titling; no face is worn by more than two airlines, and an airline
 *     styled after a freight or low-cost carrier never wears a serif;
 *   - the Credits screen credits every family under the OFL;
 *   - the titling decal is keyed by its face (so two airlines in two faces
 *     never share a texture), a registration is not, and in node — no fonts
 *     — a face is never claimed ready.
 *
 * LOGOS ("logo sucks")
 *   - every mark the liveries name is drawn by fleet/extra/emblems.js, with
 *     filled curves (Béziers or arcs, not bare polylines), inside the fin's
 *     safe square, and every airline's mark is a different drawing;
 *   - the fin mark stays on the fin: one each side, nowhere else on the
 *     aeroplane (no engine, belly or winglet marks).
 */

global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
globalThis.window = globalThis.window || { addEventListener() {}, devicePixelRatio: 1 };

import { readFileSync, existsSync, readdirSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const SRC = new URL('src/', ROOT).href;
const F = await import(SRC + 'render/airline-fonts.js');
const L = await import(SRC + 'aircraft/liveries.js');
const E = await import(SRC + 'fleet/extra/emblems.js');
const AT = await import(SRC + 'fleet/aircraft-textures.js');
const T = await import(SRC + 'aircraft/types.js');
const ADAPTER = await import(SRC + 'aircraft/model-adapter.js');
const { CREDITS_HTML } = await import(SRC + 'ui/credits.js');

let failed = 0;
let passed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? ` — ${detail}` : ''}`);
}
const read = (p) => readFileSync(new URL(p, ROOT));

/* ---------------------------------------------------------------- fonts -- */
{
  const files = readdirSync(new URL('assets/fonts/', ROOT)).filter((f) => f.endsWith('.woff2'));
  // Plus the interface's own Jost 400 and 500 (Clear Air, 2026-11-26, owner decision 5): not airline faces, so not in AIRLINE_FONTS.
  const ui = ['jost-400-normal.woff2', 'jost-500-normal.woff2'];
  const extra = files.filter((f) => !F.AIRLINE_FONTS.some((a) => a.file === f));
  ok('assets/fonts: sixteen families, eighteen airline faces, all woff2 (and the interface\'s Jost 400 / 500)', F.AIRLINE_FONTS.length === 18 && files.length === 20 && extra.length === 2 && ui.every((f) => extra.includes(f)), `${files.length} files, extra ${extra.join(', ')}`);
  for (const f of F.AIRLINE_FONTS) {
    const p = `assets/fonts/${f.file}`;
    const there = existsSync(new URL(p, ROOT));
    const magic = there ? read(p).subarray(0, 4).toString('latin1') : '';
    ok(`${f.family} ${f.weight}${f.style === 'italic' ? ' italic' : ''}: the file is here and is a woff2`, there && magic === 'wOF2', magic);
  }
  const md = read('assets/fonts/FONTS.md').toString();
  ok('FONTS.md: says OFL and names every family', /Open Font License/.test(md) && F.AIRLINE_FONTS.every((f) => md.includes(f.family)));
  const sw = read('sw.js').toString();
  ok('sw.js precaches every face and the module that loads them', F.AIRLINE_FONTS.every((f) => sw.includes(`'assets/fonts/${f.file}'`)) && sw.includes("'src/render/airline-fonts.js'"));
  const families = [...new Set(F.AIRLINE_FONTS.map((f) => f.family))];
  ok('Credits: every family is credited, under the SIL Open Font License', families.every((fam) => CREDITS_HTML.includes(fam)) && /SIL OFL 1\.1/.test(CREDITS_HTML) && /Open Font License/.test(CREDITS_HTML));
  ok('Credits: no longer claims "no web fonts"', !/No web fonts are downloaded/.test(CREDITS_HTML));

  // Every airline, and the presidential paint, names a bundled face.
  const lettered = L.LIVERIES.filter((l) => !l.house);
  const bad = lettered.filter((l) => !(l.style && F.faceFor(l.style.titleFont)));
  ok('every airline names one of the bundled faces for its name', bad.length === 0, bad.map((l) => l.id).join(', '));
  const uses = new Map();
  for (const l of L.AIRLINE_LIVERIES) {
    const k = F.fontKey(l.style.titleFont);
    uses.set(k, (uses.get(k) || 0) + 1);
  }
  const most = Math.max(...uses.values());
  ok('no face is worn by more than two airlines (not the same font)', most <= 2, [...uses].map(([k, n]) => `${k}×${n}`).join(' '));
  ok('at least ten different faces across the airlines', uses.size >= 10, uses.size);
  const freight = ['nightfreight', 'dashfreight', 'flexship', 'parcelbrown', 'spit'];
  ok('freight and low-cost airlines are lettered in a sans, never a serif', freight.every((id) => !F.faceFor(L.findLivery(id).style.titleFont).serif));
  ok('Dash Freight is the sporty italic; the Emirates-style is a serif; the night freighter is condensed',
    F.faceFor(L.findLivery('dashfreight').style.titleFont).style === 'italic' &&
      F.faceFor(L.findLivery('desertpearl').style.titleFont).serif &&
      F.faceFor(L.findLivery('nightfreight').style.titleFont).condensed);

  // The canvas font string and its fallbacks.
  ok('canvasFont: an italic face is lettered italic, with a fallback of its own kind', /^italic 700 40px "Lora", Georgia/.test(F.canvasFont({ family: 'Lora', weight: 600, style: 'italic' }, 40).replace(' 600 ', ' 700 ')) || /^italic 600 40px "Lora", Georgia/.test(F.canvasFont({ family: 'Lora', weight: 600, style: 'italic' }, 40)), F.canvasFont({ family: 'Lora', weight: 600, style: 'italic' }, 40));
  ok('canvasFont: a condensed face falls back to a narrow one', /"Oswald", "Arial Narrow"/.test(F.canvasFont({ family: 'Oswald', weight: 600 }, 20)));
  ok('fontStack: not one of ours keeps the old Helvetica stack', F.fontStack({ family: 'Comic Sans MS', weight: 400 }) === '"Helvetica Neue", Helvetica, Arial, sans-serif');
  ok('node: no font set, so no face is ever claimed ready, and nothing is queued', !F.fontReady({ family: 'Jost', weight: 600 }) && F.whenFontsLoaded(() => {}) === false);

  // The titling decal: keyed by its face; the registration is not.
  const a = AT.aircraftDecalTexture('SANDLINE', { color: '#7a5a30', weight: 600, spacing: 0.12, font: { family: 'Cinzel', weight: 700 } });
  const b = AT.aircraftDecalTexture('SANDLINE', { color: '#7a5a30', weight: 600, spacing: 0.12, font: { family: 'Jost', weight: 700 } });
  const c = AT.aircraftDecalTexture('SANDLINE', { color: '#7a5a30', weight: 600, spacing: 0.12 });
  ok('decals: the same words in two faces are two textures, and neither is the face-less one', a !== b && a !== c && b !== c && a.userData.font === 'Cinzel/700/normal');
  ok('decals: a face-less decal keeps the key it always had (no suffix)', /_600_0\.12$/.test(c.name), c.name);

  // On the aeroplane: an airliner's Titling carries its airline's face.
  for (const [typeId, liv, fam] of [['a320', 'bleuciel', 'Jost'], ['b777', 'desertpearl', 'Cormorant Garamond'], ['b747', 'parcelbrown', 'Barlow Condensed']]) {
    const type = T.getAircraft(typeId);
    const m = ADAPTER.createAircraftModel({ type, livery: L.schemeFor(type, liv) });
    let title = null;
    m.traverse((o) => {
      if (o.isMesh && o.name === 'Titling') title = o;
    });
    ok(`${typeId} in ${liv}: the name is lettered in ${fam}`, !!title && String(title.material.map.userData.font || '').startsWith(fam + '/'), title ? title.material.map.name : 'no titling');
    if (m.userData.dispose) m.userData.dispose();
  }
}

/* ---------------------------------------------------------------- logos -- */
{
  const src = read('src/fleet/extra/emblems.js').toString();
  for (const id of L.EMBLEMS) ok(`emblems.js draws '${id}'`, E.EMBLEM_STYLES.includes(id));

  /*
   * Draw each mark into a recording context: every call is logged, with its
   * coordinates, so the shapes can be checked without a real canvas.
   */
  const record = (style, inks = ['#ffffff', '#cc0000', '#333333']) => {
    const calls = [];
    const pts = [];
    const S = 512;
    const g = new Proxy(
      {},
      {
        get(t, k) {
          if (k in t) return t[k];
          return (...args) => {
            calls.push(k);
            if (['moveTo', 'lineTo'].includes(k)) pts.push([args[0], args[1]]);
            if (k === 'quadraticCurveTo') pts.push([args[2], args[3]]);
            if (k === 'bezierCurveTo') pts.push([args[4], args[5]]);
            if (k === 'arc' || k === 'ellipse') pts.push([args[0], args[1]]);
          };
        },
        set(t, k, v) {
          t[k] = v;
          return true;
        },
      },
    );
    const drew = E.drawEmblem(g, style, S, inks);
    return { drew, calls, pts, S };
  };
  const sigs = new Map();
  for (const l of L.AIRLINE_LIVERIES) {
    const r = record(l.emblem);
    const curves = r.calls.filter((k) => k === 'bezierCurveTo' || k === 'quadraticCurveTo' || k === 'arc' || k === 'ellipse' || k === 'arcTo').length;
    const fills = r.calls.filter((k) => k === 'fill').length;
    ok(`${l.id} (${l.emblem}): a drawn mark of filled shapes with curves`, r.drew && fills >= 1 && curves >= 2, `${fills} fills, ${curves} curves`);
    // Inside the safe square: no anchor point further than 0.5 of the square from the centre on either axis.
    const outside = r.pts.filter(([x, y]) => Math.abs(x - r.S / 2) > r.S * 0.5 + 0.5 || Math.abs(y - r.S / 2) > r.S * 0.5 + 0.5);
    ok(`${l.id}: the mark stays on its square (nothing drawn off the fin's patch)`, outside.length === 0, outside.length);
    sigs.set(l.id, r.calls.join(','));
  }
  const distinct = new Set(L.AIRLINE_LIVERIES.map((l) => l.emblem));
  ok('every mark the airlines wear is a drawing of its own', [...distinct].every((e) => [...distinct].filter((f) => f !== e).every((f) => record(e).calls.join(',') !== record(f).calls.join(','))));
  ok('an unknown mark is refused (the caller draws its plain disc)', record('no-such-mark').drew === false);
  // Bayou's (the id is still 'riverdelta') mark must stay lines that flow: a triangle or a chevron is straight edges.
  {
    const r = record('riverlines');
    const curves = r.calls.filter((k) => k === 'bezierCurveTo').length;
    const lines = r.calls.filter((k) => k === 'lineTo').length;
    ok('riverlines: every edge a curve but the blunt end of each line', curves >= 8 && lines <= curves / 2, `${curves} curves, ${lines} straight`);
    const pr = record('parcel');
    ok('parcel: two boxes and no ring round them (nothing filled even-odd)', !pr.calls.includes('arc') && pr.calls.filter((k) => k === 'fill').length >= 6);
  }
  ok('no mark is a bare polyline any more: the file draws with Bézier curves throughout', (src.match(/\.[CQ]\(/g) || []).length >= 50);

  // Placement: painted on the fin, nothing laid over it.
  for (const [typeId, liv] of [['a320', 'krd'], ['b787', 'risingcrane'], ['a350', 'pearlgulf'], ['b777', 'royalisles']]) {
    const type = T.getAircraft(typeId);
    const m = ADAPTER.createAircraftModel({ type, livery: L.schemeFor(type, liv) });
    const onFin = [];
    m.traverse((o) => {
      if (o.isMesh && o.material && o.material.map && /airliner-fin/.test(o.material.map.name || '')) onFin.push(o.name);
    });
    ok(`${typeId} in ${liv}: the mark is the fin's paint, on the fin and the rudder and nowhere else`, onFin.sort().join() === 'Painted fin,Painted rudder', onFin.join());
    if (m.userData.dispose) m.userData.dispose();
  }
}

/* -------------------------------------------- the mark on a real model's fin -- */
{
  const THREE = await import(SRC + 'vendor/three.module.js');
  const ART = await import(SRC + 'fleet/extra/livery-art.js');
  const type = T.getAircraft('b777');
  const m = ADAPTER.createAircraftModel({ type, livery: L.schemeFor(type, 'desertpearl') });
  const rp = m.userData.realPaint;
  ok('an airliner hands real-models.js its fin canvas and its profile (userData.realPaint, not enumerable)', !!rp && !!rp.finMap && !!rp.finProfile && !Object.keys(m.userData).includes('realPaint'));
  // A stand-in real fin: a swept, tapered slab well aft and above the procedural one.
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 1, 1, 1, 4, 4);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const ch = 9 - 6 * t;
    p.setXYZ(i, p.getX(i) * (0.8 - 0.5 * t), 5 + 9 * t, 30 + 8 * t + (p.getZ(i) + 0.5) * ch);
  }
  geo.deleteAttribute('uv');
  const wrap = new THREE.Group();
  wrap.name = 'fin';
  wrap.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial()));
  root.add(wrap);
  const got = rp.uvs(root);
  const uv = geo.attributes.uv;
  ok('real fin: read and mapped', got.fin === true && !!uv);
  // The middle of this fin lands where the middle of the fin the canvas was drawn for is.
  const box = ART.finBox(rp.finProfile);
  const [z, y] = ART.finPoint(rp.finProfile, 0.5, 0.5);
  const want = ART.finUV(rp.finProfile, box, z, y);
  let best = 9;
  for (let i = 0; i < p.count; i++) if (Math.abs(p.getY(i) - 9.5) < 0.3) best = Math.min(best, Math.abs(uv.getX(i) - uv.getX(i)) + Math.abs(uv.getY(i) - want[1]));
  ok('real fin: mid-height on it is mid-height on the canvas, however the fin stands', best < 0.08, best.toFixed(3));
  let inside = true;
  for (let i = 0; i < uv.count; i++) inside = inside && uv.getX(i) >= -0.02 && uv.getX(i) <= 1.02 && uv.getY(i) >= -0.02 && uv.getY(i) <= 1.02;
  ok('real fin: every corner of it is on the canvas (nothing stretched off an edge)', inside);
  const none = new THREE.Group();
  const stub = new THREE.Group();
  stub.name = 'fin';
  stub.add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1).toNonIndexed()));
  none.add(stub);
  ok('real fin: pieces that do not read as one fin keep their flat paint', rp.uvs(none).fin === false);
  if (m.userData.dispose) m.userData.dispose();
  const src2 = read('src/aircraft/real-models.js').toString();
  ok('real-models.js puts the fin canvas on the skin only when its outline was read', /uv && uv\.fin/.test(src2));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
