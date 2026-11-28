/**
 * REAL MODELS (src/aircraft/real-models.js), checked in node against the
 * shipped files, the real roster and the real fleet factory.
 *
 *   node tests/features/real-models.mjs [id ...]
 *
 * Per type:
 *   - the file is there, parses with the game's own reader, and is small;
 *   - it carries NO colour images: the paint is the game's parody
 *     liveries, applied at run time. A packed file (tools/real-models/
 *     detail.py) may carry DETAIL maps -- normal, roughness/metal and
 *     occlusion, KTX2 only, on UV sets 1-2 -- and its detail-log says what
 *     of the source was kept and dropped; nothing in it but its credit
 *     names a real airline or maker;
 *   - its credit is in the file, on the Credits screen and in LICENSES.md;
 *   - its length is within 3% of the game's airframe, its span within 3%
 *     of the type's real span, and nothing of it hangs below the game's
 *     wheels (the gear contact the flight model lands on);
 *   - worn by the game's own model: the skin goes on, the procedural
 *     outside goes to the hidden layer while the gear, doors and lamps stay,
 *     the skin steps aside from the seat and on any damage, and comes back
 *     after a reset;
 * and for the loader: a file that fails, the switch off, a short-of-memory
 * device and a Low tier's parked aeroplanes all keep the built-in model,
 * without throwing; and sw.js never precaches the files.
 */
import { readFileSync, existsSync, statSync } from 'node:fs';

global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
globalThis.window = globalThis.window || { addEventListener() {}, devicePixelRatio: 1 };

const ROOT = new URL('../../', import.meta.url);
const SRC = new URL('src/', ROOT).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const T = await import(SRC + 'aircraft/types.js');
const A = await import(SRC + 'aircraft/model-adapter.js');
const R = await import(SRC + 'aircraft/real-models.js');
const L = await import(SRC + 'aircraft/liveries.js');
const TX = await import(SRC + 'render/textures.js');
const { parseGLB } = await import(SRC + 'vehicles/glb.js');
const PK = await import(SRC + 'aircraft/real-packed.js');
const isPacked = (j) => (j.extensionsUsed || []).some((e) => e === 'EXT_meshopt_compression' || e === 'KHR_texture_basisu');
/** The game's own way in: a packed file through real-packed.js (no detail decoding in node), else glb.js. */
const parseAny = async (buf) => {
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  return isPacked(glbJson(buf)) ? PK.parsePacked(ab, 'test', null, 'high') : parseGLB(ab, { warn: () => {} });
};
const K = await import(SRC + 'world/airport-kit.js');

let failed = 0;
let passed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail !== '' ? `  — ${detail}` : ''}`);
}

const read = (p) => readFileSync(new URL(p, ROOT));
const diskLoader = (url) => {
  const b = readFileSync(new URL(url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
R.setRealModelLoader(diskLoader);

/** The JSON chunk of a GLB. */
function glbJson(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const len = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + len)));
}

/** Real names that may appear in a credit (the uploader's title) and nowhere else in a file. */
const REAL_NAMES = /lion|qantas|qatar|boeing|airbus|bombardier|lockheed|cessna|emirates|lufthansa|british airways|air france|united|delta|american|ana\b|jal\b|klm|ryanair|easyjet/i;
const ROLES = new Set(['skin_l', 'skin_r', 'fin', 'wing', 'cowl', 'lip', 'duct', 'core', 'glass', 'window', 'dark', 'metal', 'prop']);

const credits = read('src/ui/credits.js').toString();
const licences = read('assets/models/LICENSES.md').toString();
const sw = read('sw.js').toString();

const ARGS = process.argv.slice(2);
const IDS = Object.keys(R.REAL_MODELS).filter((id) => !ARGS.length || ARGS.includes(id));
let totalBytes = 0;

for (const id of IDS) {
  const def = R.REAL_MODELS[id];
  if (def.heli || def.light) continue; // the helicopters and the light aeroplanes: their own blocks below
  const path = `assets/models/real/${def.file}`;
  ok(`${id}: ${path} is shipped`, existsSync(new URL(path, ROOT)));
  if (!existsSync(new URL(path, ROOT))) continue;
  const buf = read(path);
  const bytes = statSync(new URL(path, ROOT)).size;
  totalBytes += bytes;
  const j = glbJson(buf);
  const packedFile = isPacked(j);
  // A packed file has its detail maps: the brief's 2-3 MB an airliner; a plain one is geometry only.
  ok(`${id}: under ${packedFile ? 3 : 1.5} MB`, bytes < (packedFile ? 3 : 1.5) * 1024 * 1024, `${(bytes / 1024).toFixed(0)} KB`);
  // No colour images: nothing a real livery or logo could hide in. Detail maps only, KTX2 only, in a packed file.
  const texKeys = (j.materials || []).flatMap((m) => [
    ...Object.keys(m.pbrMetallicRoughness || {}).filter((k) => /Texture$/.test(k)),
    ...['normalTexture', 'occlusionTexture', 'emissiveTexture'].filter((k) => m[k]),
    ...Object.keys(m.extensions || {}),
  ]);
  if (!packedFile) {
    ok(`${id}: no images, textures or samplers in the file`, !j.images && !j.textures && !j.samplers && texKeys.length === 0 && !/image\/(png|jpeg)/.test(buf.toString('latin1')),
      texKeys.join(', '));
  } else {
    const bad = texKeys.filter((k) => !['normalTexture', 'occlusionTexture', 'metallicRoughnessTexture'].includes(k));
    ok(`${id}: only detail maps (normal, roughness/metal, occlusion) -- no colour, glow or other map`, bad.length === 0, bad.join(', '));
    const imgs = j.images || [];
    ok(`${id}: every image is KTX2, none PNG/JPEG/WebP`, imgs.length > 0 && imgs.every((im) => im.mimeType === 'image/ktx2') && !/image\/(png|jpeg|webp)/.test(buf.toString('latin1')),
      imgs.map((im) => im.mimeType).join(', '));
    const tc = (j.materials || []).flatMap((m) => [m.normalTexture, m.occlusionTexture, (m.pbrMetallicRoughness || {}).metallicRoughnessTexture].filter(Boolean).map((t) => t.texCoord || 0));
    ok(`${id}: detail maps on their own UV sets (1, 2), never the livery's (0)`, tc.length > 0 && tc.every((c) => c === 1 || c === 2), tc.join(','));
    const prims = (j.meshes || []).flatMap((m) => m.primitives);
    ok(`${id}: no TEXCOORD_0 in the file (the livery's UVs are made at run time)`, prims.every((p) => p.attributes.TEXCOORD_0 === undefined));
    const logPath = `tools/real-models/detail-log/${id}.json`;
    const log = existsSync(new URL(logPath, ROOT)) ? JSON.parse(read(logPath)) : null;
    ok(`${id}: ${logPath} records what was kept and dropped, every source colour map among the dropped`,
      !!log && Array.isArray(log.kept) && Array.isArray(log.dropped) && Object.values(log.materials || {}).every((m) => m.kept.every((k) => ['normal', 'mr', 'occlusion'].includes(k))),
      log ? `${log.kept.length} kept, ${log.dropped.length} dropped` : 'missing');
  }
  const names = [...(j.materials || []).map((m) => m.name), ...(j.nodes || []).map((n) => n.name), ...(j.meshes || []).map((m) => m.name)];
  ok(`${id}: only the game's own part names (no source material or node names)`,
    names.every((n) => n === id || ROLES.has(n) || ROLES.has(String(n).replace(/^rm_/, '').replace(/_\d+$/, ''))), names.filter((n) => n !== id && !ROLES.has(n) && !ROLES.has(String(n).replace(/^rm_/, '').replace(/_\d+$/, ''))).join(', '));
  const extras = (j.nodes.find((n) => n.name === id) || {}).extras || {};
  const scrubbed = JSON.stringify({ ...j, nodes: j.nodes.map((n) => ({ ...n, extras: n.extras ? { ...n.extras, credit: '' } : undefined })) });
  ok(`${id}: no real airline or maker name anywhere but the credit`, !REAL_NAMES.test(scrubbed), (scrubbed.match(REAL_NAMES) || [])[0] || '');
  ok(`${id}: the CC BY credit is in the file`, extras.license === 'CC BY 4.0' && typeof extras.credit === 'string' && extras.credit.includes(def.url.split('/').pop()));
  const author = def.author.split(' (')[0].replace(/,.*$/, '');
  ok(`${id}: credited on the Credits screen and in LICENSES.md`, credits.includes(author) && credits.includes(def.url.split('/').pop()) && licences.includes(def.file) && licences.includes(author));

  // The roster's own airframe.
  const type = T.getAircraft(id);
  const proc = A.createAircraftModel({ type });
  const fg = proc.userData.flightGeometry;
  const gameLen = fg.bounds.max[2] - fg.bounds.min[2];
  const parsed = await parseAny(buf);
  const box = new THREE.Box3().setFromObject(parsed.scene);
  const len = box.max.z - box.min.z;
  const span = box.max.x - box.min.x;
  const realSpan = type.aero.wingSpan;
  if (def.realLength) {
    // Fitted at one scale from the real span (process.py fit 'uniform'): the real aeroplane's
    // proportions, so its length is the real one, not the fleet model's (drawn longer).
    ok(`${id}: length within 5% of the real aeroplane's (one scale, its own proportions)`, Math.abs(len / def.realLength - 1) < 0.05, `${len.toFixed(2)} m against ${def.realLength}`);
    ok(`${id}: nose on the game's nose`, Math.abs(box.min.z - fg.bounds.min[2]) < 0.3, `${box.min.z.toFixed(2)} against ${fg.bounds.min[2].toFixed(2)}`);
    // ...and the procedural flames and heat haze moved to its own tail while the skin is on.
    if (def.shiftNodes) {
      const m2 = A.createAircraftModel({ type, realModel: true });
      await R.loadRealModel(id);
      R.wearRealModel(m2, type, { realModel: true });
      const moved = [];
      m2.traverse((n) => { if (n !== m2 && def.shiftNodes.test(n.name || '')) moved.push(n); });
      const tail = box.max.z;
      const dz = tail - fg.bounds.max[2];
      ok(`${id}: the flames' groups follow the real tail (${moved.length} moved ${dz.toFixed(2)} m)`, moved.length > 0 && m2.userData.realModel && m2.userData.realModel.shifts.length === moved.length
        && m2.userData.realModel.shifts.every(([n, z, d]) => Math.abs(n.position.z - (z + d)) < 1e-6 && Math.abs(d - dz) < 1e-3));
      try { m2.userData.damagePart('leftWing', 0.4, 'bendWing'); } catch (e) { /* the hook ran first */ }
      ok(`${id}: and go back where they were with the skin off (damage)`, m2.userData.realModel.shifts.every(([n, z]) => Math.abs(n.position.z - z) < 1e-6));
    }
  } else {
    ok(`${id}: length within 3% of the game's airframe`, Math.abs(len / gameLen - 1) < 0.03, `${len.toFixed(2)} m against ${gameLen.toFixed(2)}`);
    ok(`${id}: nose on the game's nose, tail on its tail`, Math.abs(box.min.z - fg.bounds.min[2]) < 0.3 && Math.abs(box.max.z - fg.bounds.max[2]) < 0.6,
      `${box.min.z.toFixed(2)}..${box.max.z.toFixed(2)} against ${fg.bounds.min[2].toFixed(2)}..${fg.bounds.max[2].toFixed(2)}`);
  }
  ok(`${id}: span within 3% of the real span`, Math.abs(span / realSpan - 1) < 0.03, `${span.toFixed(2)} m against ${realSpan}`);
  const ground = Math.min(...fg.gearPoints.map((g) => g.pos[1]));
  ok(`${id}: nothing hangs below the game's wheels (the gear contact the flight model lands on)`, box.min.y > ground + 0.05,
    `lowest ${box.min.y.toFixed(2)} m, wheels ${ground.toFixed(2)} m`);
  ok(`${id}: centred on the centreline`, Math.abs(box.max.x + box.min.x) < 0.04 * span, `${((box.max.x + box.min.x) / 2).toFixed(2)} m off`);
  {
    // Drawn one-sided: every part wound the way its normals face, or it is see-through
    // from outside (the A321's right engine and wing were), and each side's nacelles
    // sorted alike (a nacelle wound inside out came out as all duct, dark).
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const fn = new THREE.Vector3();
    const vn = new THREE.Vector3();
    const bad = [];
    const sideArea = {};
    parsed.scene.traverse((o) => {
      if (!o.isMesh) return;
      const role = o.parent.name;
      const g = o.geometry;
      const p = g.attributes.position;
      const nn = g.attributes.normal;
      const idx = g.index ? g.index.array : null;
      const count = idx ? idx.length : p.count;
      let against = 0;
      let total = 0;
      for (let t = 0; t < count; t += 3) {
        const i0 = idx ? idx[t] : t;
        const i1 = idx ? idx[t + 1] : t + 1;
        const i2 = idx ? idx[t + 2] : t + 2;
        a.fromBufferAttribute(p, i0);
        b.fromBufferAttribute(p, i1);
        c.fromBufferAttribute(p, i2);
        fn.subVectors(b, a).cross(c.clone().sub(a));
        const area = fn.length() / 2;
        total += area;
        if (nn) {
          vn.fromBufferAttribute(nn, i0).add(c.fromBufferAttribute(nn, i1)).add(b.fromBufferAttribute(nn, i2));
          if (fn.dot(vn) < 0) against += area;
        }
        a.fromBufferAttribute(p, i0).add(b.fromBufferAttribute(p, i1)).add(c.fromBufferAttribute(p, i2));
        const k = `${role}${a.x < 0 ? 'L' : 'R'}`;
        sideArea[k] = (sideArea[k] || 0) + area;
      }
      if (total && against / total > 0.03) bad.push(`${role} ${((100 * against) / total).toFixed(0)}%`);
    });
    ok(`${id}: every part wound the way its normals face (drawn one-sided, so none see-through)`, bad.length === 0, bad.join(', '));
    // The painted cowl, and the dark of the intake and the exhaust together (the A-10's
    // source has a fan face on one side only, dark either way).
    const area = (side, ...rs) => rs.reduce((s, r) => s + (sideArea[r + side] || 0), 0);
    const lop = [['cowl'], ['duct', 'core']].filter((rs) => area('L', ...rs) + area('R', ...rs) > 0 && Math.abs(area('L', ...rs) / (area('R', ...rs) || 1e-9) - 1) > 0.1);
    ok(`${id}: the engines on the two sides sorted alike (cowl, and duct with core, areas within 10%)`, lop.length === 0,
      lop.map((rs) => `${rs.join('+')} ${area('L', ...rs).toFixed(1)} / ${area('R', ...rs).toFixed(1)} m²`).join(', '));
  }
  const roles = new Set();
  parsed.scene.traverse((o) => o.isMesh && roles.add(o.parent.name));
  // A centreline fin, unless the type has twin fins (the A-10's are painted with the wings).
  const twinFins = !!(proc.userData.config && proc.userData.config.fin && proc.userData.config.fin.mirror);
  ok(`${id}: has a fuselage on both sides${twinFins ? '' : ', a fin'} and a wing`, ['skin_l', 'skin_r', 'wing', ...(twinFins ? [] : ['fin'])].every((k) => roles.has(k)), [...roles].join(' '));
  const livery = !!proc.userData.realPaint;

  // Worn by the game's own model.
  await R.loadRealModel(id);
  const scheme = L.schemeFor(type, 'house');
  const m = A.createAircraftModel({ type, livery: scheme, realModel: true });
  const rm = m.userData.realModel;
  ok(`${id}: the player's model wears it`, !!rm && rm.state === 'on' && rm.on && !!m.getObjectByName('Real model'));
  if (!rm || !rm.skin) continue;
  {
    // v81.2 (the owner's 747: "the wing line glitched"): a procedural flap, slat or spoiler is drawn over
    // the real wing only if it lies on it retracted and fully out (real-fit.js); the rest stay under the skin.
    const hid = new Set(rm.hidden.map(([o]) => o));
    const devs = [];
    m.traverse((o) => {
      if (!o.isMesh) return;
      for (let n = o; n && n !== m; n = n.parent) if (/^(inboard |outboard |fowler |trailing edge )?flaps?$|spoilers|slats|leading edge slat/i.test(n.name || '')) return void devs.push(o);
    });
    const bad = devs.filter((o) => !(rm.fit && rm.fit.get(o)) && (!hid.has(o) || rm.flaps.includes(o)));
    ok(`${id}: no procedural flap, slat or spoiler off the real wing is ever drawn over it`, devs.length > 0 && bad.length === 0,
      `${devs.length} devices, ${rm.fit ? [...rm.fit.values()].filter(Boolean).length : 0} on the wing; ${bad.map((o) => o.parent.name).slice(0, 3).join(', ')}`);
    if (id === 'b747') ok('b747: its flaps are never drawn over the real wing (they hung off it as a pale slab)', rm.flaps.length === 0);
  }
  {
    // A bake (the apron's parked aeroplanes, the ground crew's door finder) takes the
    // procedural airframe only: the skin's shell on top of it was the aeroplane twice.
    const tris = (b) => b.parts.reduce((s, p) => s + (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count) / 3, 0);
    R.setRealModels(false);
    const bare = A.createAircraftModel({ type, livery: scheme });
    R.setRealModels(true);
    const worn = A.createAircraftModel({ type, livery: scheme });
    const a = tris(K.bakeModel(worn));
    const b = tris(K.bakeModel(bare));
    if (def.all) {
      // ...but a type whose every aeroplane wears its real model (the 747) is parked in it: the skin and
      // the game's gear, never the procedural airframe under it as well.
      let hid = 0;
      worn.traverse((o) => { if (o.isMesh && !o.layers.isEnabled(0) && o.geometry.attributes.position) hid += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
      const tplTris = (await R.loadRealModel(id)).triangles;
      ok(`${id}: a bake of it is its real skin and the game's gear (not both shells)`, !!worn.userData.realSkin && a >= tplTris && a < tplTris + b - hid * 0.5, `${a} triangles worn (the skin ${tplTris}), ${b} bare, ${hid} under the skin`);
    } else ok(`${id}: a bake of it is the procedural airframe alone (not both shells)`, !!worn.userData.realSkin && a === b, `${a} triangles worn, ${b} bare`);
  }
  const layerOf = (o) => o.layers.mask;
  let hiddenSkin = 0;
  let shownGear = 0;
  let gearTotal = 0;
  let hiddenGear = 0;
  m.children[0].traverse((o) => {
    if (!o.isMesh) return;
    const gearish = /landing gear|bogie|twin tyres|oleo/i.test(o.name) || (o.parent && /landing gear|bogie/i.test(o.parent.name));
    if (gearish) {
      gearTotal++;
      if (layerOf(o) === 1) shownGear++;
      else hiddenGear++;
    }
    if (/skin|wing surface|Fan cowl/i.test(o.name) && !/^Door /.test(o.name) && !/door/i.test(o.parent.name) && layerOf(o) !== 1) hiddenSkin++;
  });
  ok(`${id}: the procedural outside goes under it, its gear stays in view`, hiddenSkin > 0 && gearTotal > 0 && hiddenGear === 0, `${hiddenSkin} hidden, gear ${shownGear}/${gearTotal}`);
  if (def.slats === false) {
    // The procedural slats did not sit on this download's leading edge (a plank ahead of and below it, out for take-off).
    const slats = [];
    m.children[0].traverse((o) => {
      if (!o.isMesh) return;
      for (let n = o; n && n !== m; n = n.parent) if (/slats|leading edge slat/i.test(n.name || '')) return slats.push(o);
    });
    ok(`${id}: its procedural slats stay under the real wing`, slats.length > 0 && slats.every((o) => !o.layers.isEnabled(0)), `${slats.length} slat meshes`);
  }
  const sprites = [];
  m.traverse((o) => o.isSprite && sprites.push(o));
  ok(`${id}: the lamps stay`, sprites.length >= 5 && sprites.every((s) => s.layers.mask === 1));
  let skinMats = 0;
  let unpainted = 0;
  rm.skin.traverse((o) => {
    if (!o.isMesh) return;
    skinMats++;
    const role = o.parent.name;
    if (/^skin_/.test(role) && !(o.material.map && o.geometry.attributes.uv)) unpainted++;
  });
  if (livery) ok(`${id}: the fuselage is painted with the livery (texture and coordinates)`, skinMats > 0 && unpainted === 0);
  else {
    // No livery map (a military type): the skin in the procedural skin's own flat colour, no texture at all.
    let flat = true;
    rm.skin.traverse((o) => { if (o.isMesh && o.material.map) flat = false; });
    ok(`${id}: painted flat in its own paint (no livery map, no texture)`, skinMats > 0 && flat);
  }
  const fin = rm.skin.getObjectByName('fin');
  const finMesh = fin && fin.children.find((c) => c.isMesh);
  const tail = scheme && scheme.tail != null ? new THREE.Color(scheme.tail) : new THREE.Color(type.accent || '#c8102e');
  if (livery) ok(`${id}: the fin wears the tail colour`, !!finMesh && finMesh.material.color.getHex() === tail.getHex(), finMesh ? `#${finMesh.material.color.getHexString()} against #${tail.getHexString()}` : 'no fin');
  // From the seat, and back.
  R.realModelInterior(m, true);
  ok(`${id}: from the seat the procedural model is drawn, not the skin`, !rm.skin.visible && !rm.on);
  R.realModelInterior(m, false);
  ok(`${id}: ...and the skin is back outside`, rm.skin.visible && rm.on);
  // Damage: the breakup pieces are the procedural model's.
  m.userData.update(1 / 60, { crashed: false, gearPos: 1, onGround: true }, {});
  if (typeof m.userData.damagePart === 'function') {
    try {
      m.userData.damagePart('leftWing', 0.4, 'bendWing');
    } catch (e) {
      /* the hook ran before it, which is what is checked */
    }
    ok(`${id}: any damage hands the airframe back to the procedural model`, !rm.on && !rm.skin.visible);
    m.userData.resetDamage();
    m.userData.update(1 / 60, { crashed: false, gearPos: 1, onGround: true }, {});
    ok(`${id}: ...until it is reset`, rm.on && rm.skin.visible);
  }
  m.userData.update(1 / 60, { crashed: true, gearPos: 1, onGround: true }, {});
  ok(`${id}: a crashed aeroplane is drawn by the procedural model`, !rm.on);
  // main.js asks realModelInterior every frame (no ac): the wreck must stay the procedural model's.
  R.realModelInterior(m, false);
  ok(`${id}: ...and stays so through the per-frame seat check`, !rm.on && !rm.skin.visible);
  m.userData.dispose();
}

/* --------------------------------------------------------- the A-10 -- */
// The download draws its flaps, split ailerons and elevators deflected well down, and carries
// its own pylons and racks under the wings and the fuselage. Worn as it came, the tailplane read
// from behind as two slabs with blocks under them, the wings drooped, and pylons the game does
// not use hung beside the game's own stores. tools/real-models (models.py a10: hinges, wedges,
// bends, dropPieces) puts the surfaces back to neutral and leaves the source's pylons out.
/*
 * THE HELICOPTERS (tools/real-models/helis.py, real-models.js dressHeli): worn over the civil
 * builder's own, whose rotors keep spinning, moved onto the real model's hubs.
 */
const { HELI_GEOMETRY } = await import(SRC + 'aircraft/extra/helis.js');
for (const id of IDS.filter((k) => R.REAL_MODELS[k].heli)) {
  const def = R.REAL_MODELS[id];
  const path = `assets/models/real/${def.file}`;
  ok(`${id}: ${path} is shipped`, existsSync(new URL(path, ROOT)));
  if (!existsSync(new URL(path, ROOT))) continue;
  const buf = read(path);
  const bytes = statSync(new URL(path, ROOT)).size;
  totalBytes += bytes;
  const j = glbJson(buf);
  // Packed (helis.py, 2026-11-11): baked AO and the game's own drawn panel maps, as the airliners.
  const packedHeli = isPacked(j);
  ok(`${id}: under ${packedHeli ? 900 : 700} KB`, bytes < (packedHeli ? 900 : 700) * 1024, `${(bytes / 1024).toFixed(0)} KB`);
  if (!packedHeli) ok(`${id}: no images, textures or samplers in the file (no insignia can come with it)`, !j.images && !j.textures && !j.samplers && !/image\/(png|jpeg|webp)/.test(buf.toString('latin1')));
  else {
    // No insignia can come with it: no source image is ever read for these maps, only the shape.
    const imgs = j.images || [];
    ok(`${id}: only its three detail maps, all KTX2 (AO baked from the shape, normal + roughness drawn by detail.py), none PNG/JPEG/WebP`,
      imgs.length === 3 && imgs.every((im) => im.mimeType === 'image/ktx2' && /_(ao_baked|surface_normal|surface_rough)$/.test(im.name || '')) && !/image\/(png|jpeg|webp)/.test(buf.toString('latin1')),
      imgs.map((im) => `${im.name} ${im.mimeType}`).join(', '));
    const texKeys = (j.materials || []).flatMap((m) => [...Object.keys(m.pbrMetallicRoughness || {}).filter((k) => /Texture$/.test(k)), ...['normalTexture', 'occlusionTexture', 'emissiveTexture'].filter((k) => m[k])]);
    ok(`${id}: no colour or glow map, detail maps on the atlas's own UVs (2)`, texKeys.every((k) => ['normalTexture', 'occlusionTexture', 'metallicRoughnessTexture'].includes(k)) &&
      (j.materials || []).flatMap((m) => [m.normalTexture, m.occlusionTexture, (m.pbrMetallicRoughness || {}).metallicRoughnessTexture].filter(Boolean)).every((t) => t.texCoord === 2), texKeys.join(', '));
    ok(`${id}: still painted per vertex (COLOR_0) -- the game's colours, no texture`, (j.meshes || []).flatMap((m) => m.primitives).every((p) => p.attributes.COLOR_0 !== undefined && p.attributes.TEXCOORD_0 === undefined));
  }
  const names = [...(j.materials || []).map((m) => m.name), ...(j.nodes || []).map((n) => n.name), ...(j.meshes || []).map((m) => m.name)];
  ok(`${id}: only its own part names`, names.every((n) => [id, 'body', 'glass', 'rs_body', 'rs_glass'].includes(n)), names.join(', '));
  const extras = (j.nodes.find((n) => n.name === id) || {}).extras || {};
  ok(`${id}: the CC BY credit is in the file`, extras.license === 'CC BY 4.0' && String(extras.credit).includes(def.url.split('/').pop()));
  const author = def.author.split(' (')[0];
  ok(`${id}: credited on the Credits screen and in LICENSES.md`, credits.includes(author) && credits.includes(def.url.split('/').pop()) && licences.includes(def.file) && licences.includes(author));
  const G = HELI_GEOMETRY[id];
  const parsed = await parseAny(buf);
  const box = new THREE.Box3().setFromObject(parsed.scene);
  ok(`${id}: the real length (within 2%)`, Math.abs((box.max.z - box.min.z) / G.length - 1) < 0.02, `${(box.max.z - box.min.z).toFixed(2)} m against ${G.length}`);
  ok(`${id}: no rotor in the file (narrower than the disc by far)`, box.max.x - box.min.x < G.R, `${(box.max.x - box.min.x).toFixed(2)} m wide, rotor ${G.R} m`);
  const type = T.getAircraft(id);
  const m = A.createAircraftModel({ type, realModel: true });
  const contacts = m.userData.parts.contacts;
  const ground = Math.min(...contacts.map((c) => c.y));
  ok(`${id}: standing on the flight model's wheels (lowest point on the contacts)`, Math.abs(box.min.y - ground) < 0.05, `${box.min.y.toFixed(2)} against ${ground}`);
  ok(`${id}: the main hub over the game's (fore and aft)`, extras.hubs && Math.abs(extras.hubs.main[2] - G.hubZ) < 0.05);
  await R.loadRealModel(id);
  const rm = m.userData.realModel;
  // A download held back (REAL_MODELS off: Marine One's, a Merlin in another air force's lettering) is not worn.
  if (def.off) {
    ok(`${id}: held back: the civil model is drawn, no skin`, !rm && !m.userData.realSkin);
    continue;
  }
  ok(`${id}: the skin goes on over the civil model`, !!(rm && rm.on && rm.skin && rm.skin.parent === m && m.userData.realSkin === rm.skin));
  if (!rm || !rm.skin) continue;
  const rotors = m.userData.parts.rotors;
  const hiddenRotor = rm.hidden.some(([o]) => { for (let n = o; n; n = n.parent) if (/^(rotor head|tail rotor)$/.test(n.name)) return true; return false; });
  ok(`${id}: its own rotors stay in view, the rest of its outside hidden`, !hiddenRotor && rm.hidden.length > 10 && rm.hidden.every(([o]) => o.layers.mask === (1 << 31) >>> 0));
  const h = rotors[0].head.position;
  ok(`${id}: the main rotor moved onto the real mast`, Math.abs(h.y - extras.hubs.main[1]) < 1e-6 && Math.abs(h.z - extras.hubs.main[2]) < 1e-6 && h.x === 0, h.toArray().map((v) => v.toFixed(2)).join(' '));
  if (G.tandem) ok(`${id}: the aft rotor onto the real aft tower`, Math.abs(rotors[1].head.position.z - extras.hubs.aft[2]) < 1e-6);
  if (extras.hubs.tail && rotors[0].tail) ok(`${id}: the tail rotor onto the real tail-rotor hub`, rotors[0].tail.parent.position.distanceTo(new THREE.Vector3(...extras.hubs.tail)) < 1e-6);
  // The rotors still turn under the skin.
  const a0 = rotors[0].spin.rotation.y;
  m.userData.update(0.1, { rotor: { nr: 1 }, rpm: 1, engineOn: true, controls: {}, onGround: false, agl: 20 }, {});
  m.userData.update(0.1, { rotor: { nr: 1 }, rpm: 1, engineOn: true, controls: {}, onGround: false, agl: 20 }, {});
  ok(`${id}: the rotor still spins under the skin`, rotors[0].spin.rotation.y !== a0);
  R.realModelInterior(m, true);
  ok(`${id}: from the seat, the civil model whole again (rotors home too)`, !rm.on && Math.abs(rotors[0].head.position.z - G.hubZ) < 1e-6);
  R.realModelInterior(m, false);
  m.userData.update(0.016, { crashed: true, controls: {} }, {});
  ok(`${id}: a crash hands it back to the civil model`, !rm.on && !rm.skin.visible);
  // The checker's crash in the page (2026-11-01): main.js calls realModelInterior(model, false)
  // every frame after the update, with no ac; the helicopter has no breakup hook to mark it struck,
  // so the intact real skin came back over the burning wreck.
  R.realModelInterior(m, false);
  ok(`${id}: ...and stays the civil model through the per-frame seat check`, !rm.on && !rm.skin.visible);
  m.userData.update(0.016, { crashed: false, controls: {} }, {});
  R.realModelInterior(m, false);
  ok(`${id}: ...until the flight is restarted (not crashed): the skin back on`, rm.on && rm.skin.visible);
}

/*
 * THE LIGHT AEROPLANES (tools/real-models/lightplanes.py, real-light.js dressLight): the Skylark,
 * worn over the civil builder's own. No paint in the file: it wears the built-in Skylark's own
 * materials; the game's propeller, undercarriage and lamps stay; its control surfaces turn.
 */
const LIGHT_ROLES = ['skin_l', 'skin_r', 'wing', 'fin', 'glass', 'reg_l', 'reg_r', 'rudder', 'elevator_l', 'elevator_r', 'flap_l', 'flap_r', 'aileron_l', 'aileron_r'];
for (const id of IDS.filter((k) => R.REAL_MODELS[k].light)) {
  const def = R.REAL_MODELS[id];
  const path = `assets/models/real/${def.file}`;
  ok(`${id}: ${path} is shipped`, existsSync(new URL(path, ROOT)));
  if (!existsSync(new URL(path, ROOT))) continue;
  const buf = read(path);
  const bytes = statSync(new URL(path, ROOT)).size;
  totalBytes += bytes;
  const j = glbJson(buf);
  ok(`${id}: under 400 KB (a light aeroplane: well inside the airliners' 2-3 MB)`, bytes < 400 * 1024, `${(bytes / 1024).toFixed(0)} KB`);
  const imgs = j.images || [];
  ok(`${id}: packed, and its only image is the AO baked from its shape (KTX2), none PNG/JPEG/WebP`,
    isPacked(j) && imgs.length === 1 && imgs[0].mimeType === 'image/ktx2' && /_ao_baked$/.test(imgs[0].name || '') && !/image\/(png|jpeg|webp)/.test(buf.toString('latin1')),
    imgs.map((im) => `${im.name} ${im.mimeType}`).join(', '));
  const texKeys = (j.materials || []).flatMap((m) => [...Object.keys(m.pbrMetallicRoughness || {}).filter((k) => /Texture$/.test(k)), ...['normalTexture', 'occlusionTexture', 'emissiveTexture'].filter((k) => m[k])]);
  ok(`${id}: no colour, glow or source map: occlusion only, on the atlas's own UVs (2)`, texKeys.length > 0 && texKeys.every((k) => k === 'occlusionTexture') &&
    (j.materials || []).map((m) => m.occlusionTexture).filter(Boolean).every((t) => t.texCoord === 2), [...new Set(texKeys)].join(', '));
  ok(`${id}: no paint in the file (no COLOR_0, no TEXCOORD_0: the game's own Skylark paint goes on at run time)`,
    (j.meshes || []).flatMap((m) => m.primitives).every((p) => p.attributes.COLOR_0 === undefined && p.attributes.TEXCOORD_0 === undefined));
  const names = [...(j.materials || []).map((m) => m.name), ...(j.nodes || []).map((n) => n.name), ...(j.meshes || []).map((m) => m.name)].filter((n) => n !== undefined);
  ok(`${id}: only its own part names`, names.every((n) => n === id || LIGHT_ROLES.includes(String(n).replace(/^rm_/, '').replace(/_\d+$/, ''))), [...new Set(names)].join(', '));
  const extras = (j.nodes.find((n) => n.name === id) || {}).extras || {};
  const LX = extras.light || {};
  ok(`${id}: the CC BY credit is in the file`, extras.license === 'CC BY 4.0' && String(extras.credit).includes(def.url.split('/').pop()));
  ok(`${id}: nothing in the file but its credit names a real maker or airline`, !REAL_NAMES.test(JSON.stringify({ ...j, nodes: j.nodes.map((n) => (n.extras ? { ...n, extras: { ...n.extras, credit: '' } } : n)) })));
  const author = def.author.split(' (')[0];
  ok(`${id}: credited on the Credits screen and in LICENSES.md`, credits.includes(author) && credits.includes(def.url.split('/').pop()) && licences.includes(def.file) && licences.includes(author));
  const parsed = await parseAny(buf);
  const roles = new Set();
  parsed.scene.traverse((o) => { if (o.isMesh) roles.add(o.parent && o.parent.name !== id ? o.parent.name : o.name); });
  ok(`${id}: every role is there (fuselage sides, wing, fin, glass, the label patches, seven control surfaces)`, LIGHT_ROLES.every((r) => roles.has(r)), LIGHT_ROLES.filter((r) => !roles.has(r)).join(', '));
  const box = new THREE.Box3().setFromObject(parsed.scene);
  const type = T.getAircraft(id);
  const span = box.max.x - box.min.x;
  const len = box.max.z - box.min.z;
  // The wings reach the flight model's wing-strike points (lightplanes.py wingFit), so a tip that
  // hits a tree or the ground is the tip that is drawn; the fuselage is a 172's own length.
  const hard = T.specFor(id).hardPoints;
  const strikeR = hard.find((h) => h.part === 'rightWing').pos;
  const tipLow = (() => { let lo = Infinity; const v = new THREE.Vector3(); parsed.scene.updateMatrixWorld(true); parsed.scene.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.x > box.max.x - 0.15) lo = Math.min(lo, v.y); } }); return lo; })();
  ok(`${id}: the drawn wing tips are the flight model's wing-strike points (span within 3 cm a side)`, Math.abs(box.max.x - strikeR.x) < 0.03 && Math.abs(box.min.x + strikeR.x) < 0.03, `tips ${box.min.x.toFixed(2)}..${box.max.x.toFixed(2)}, strike points +-${strikeR.x.toFixed(2)}`);
  ok(`${id}: ...and no more than 0.35 m under them (the tip's underside against the strike point's height)`, strikeR.y - tipLow >= -0.02 && strikeR.y - tipLow < 0.35, `tip underside ${tipLow.toFixed(2)}, strike point ${strikeR.y.toFixed(2)}`);
  ok(`${id}: a 172's own fuselage (7.85 m without its spinner, at the file's 0.95: within 3%)`, Math.abs(len / (7.85 * 0.95) - 1) < 0.03, `${len.toFixed(2)} m`);
  ok(`${id}: inside the game's own plan (the stands it is parked on fit it)`, span <= type.plan.span && box.min.z >= type.plan.nose - 0.05, `span ${span.toFixed(2)} of ${type.plan.span}, nose ${box.min.z.toFixed(2)} of ${type.plan.nose}`);
  const m = A.createAircraftModel({ type, realModel: true, livery: L.schemeFor(type, 'house') });
  const contacts = m.userData.parts.contacts;
  const ground = Math.min(...contacts.map((c) => c.y));
  ok(`${id}: nothing of it below the game's wheels`, box.min.y > ground, `${box.min.y.toFixed(2)} against ${ground}`);
  // Placed on the game's undercarriage: where the source's own wheels stood is where the flight model's contacts are.
  const wheelOff = (LX.wheels || []).map((w) => Math.min(...contacts.map((c) => Math.hypot(Math.abs(w[0]) < 0.1 ? c.x : 0, c.z - w[2]))));
  ok(`${id}: the real wheels' stations are the flight model's contact points (fore and aft, within 6 cm)`, wheelOff.length === 3 && wheelOff.every((d) => d < 0.06), wheelOff.map((d) => d.toFixed(3)).join(' '));
  ok(`${id}: ...and their tyres stood on the same ground (within 8 cm: the game's legs reach the real belly)`, (LX.wheels || []).every((w) => Math.abs(w[1] - ground) < 0.08), `${(LX.wheels || []).map((w) => w[1]).join(' ')} against ${contacts.map((c) => c.y).join(' ')}`);
  await R.loadRealModel(id);
  const rm = m.userData.realModel;
  ok(`${id}: the skin goes on over the civil model`, !!(rm && rm.on && rm.skin && rm.skin.parent === m && m.userData.realSkin === rm.skin), rm ? rm.state : 'none');
  if (!rm || !rm.skin) continue;
  const keptHidden = rm.hidden.some(([o]) => { for (let n = o; n; n = n.parent) if (/^(propeller|main gear|nose gear)$/.test(n.name)) return true; return false; });
  ok(`${id}: its own propeller and undercarriage stay in view, the rest of its outside hidden`, !keptHidden && rm.hidden.length > 10 && rm.hidden.every(([o]) => o.layers.mask === (1 << 31) >>> 0), `${rm.hidden.length} hidden`);
  const hull = m.getObjectByName('fuselage');
  const skinMats = {};
  let uvOk = true;
  let skinV = [1, 0];
  let regUv = [1, 0, 1, 0];
  rm.skin.traverse((o) => {
    if (!o.isMesh) return;
    const role = o.parent && o.parent.name && !/hinge$/.test(o.parent.name) && o.parent !== rm.skin ? o.parent.name : o.name;
    skinMats[role] = o.material;
    const uv = o.geometry.attributes.uv;
    if (!uv || uv.count !== o.geometry.attributes.position.count) uvOk = false;
    else if (/^skin_/.test(role)) for (let i = 0; i < uv.count; i++) { skinV[0] = Math.min(skinV[0], uv.getY(i)); skinV[1] = Math.max(skinV[1], uv.getY(i)); }
    else if (/^reg_/.test(role)) for (let i = 0; i < uv.count; i++) { regUv = [Math.min(regUv[0], uv.getX(i)), Math.max(regUv[1], uv.getX(i)), Math.min(regUv[2], uv.getY(i)), Math.max(regUv[3], uv.getY(i))]; }
  });
  ok(`${id}: every part is mapped for the game's paint (uv), the fuselage round from keel (0) to roof (1)`, uvOk && skinV[0] >= 0 && skinV[0] < 0.1 && skinV[1] <= 1 && skinV[1] > 0.9, skinV.map((v) => v.toFixed(2)).join('..'));
  ok(`${id}: the registration's patches take the whole label once (0..1 both ways)`, Math.abs(regUv[0]) < 0.01 && Math.abs(regUv[1] - 1) < 0.01 && Math.abs(regUv[2]) < 0.01 && Math.abs(regUv[3] - 1) < 0.01, regUv.map((v) => v.toFixed(2)).join(' '));
  const sameMap = (a, b) => !!a && !!b && a.map === b.map && a.color.equals(b.color);
  ok(`${id}: it wears the built-in Skylark's own paint and glass (the same stripes, whatever the scheme)`,
    sameMap(skinMats.skin_l, hull.material[0]) && sameMap(skinMats.skin_r, hull.material[0]) && sameMap(skinMats.wing, hull.material[0]) && skinMats.glass === hull.material[1] && !!hull.material[0].map);
  const reg = m.getObjectByName('Airframe registration');
  ok(`${id}: the game's own registration on its tail cone`, !!reg && skinMats.reg_l === reg.material && skinMats.reg_r === reg.material);
  const prop = m.getObjectByName('propeller');
  const hubNow = m.worldToLocal(m.userData.parts.props[0].spin.getWorldPosition(new THREE.Vector3()));
  ok(`${id}: the game's propeller on the real nose`, hubNow.distanceTo(new THREE.Vector3(...LX.hub)) < 1e-4, hubNow.toArray().map((v) => v.toFixed(2)).join(' '));
  const lamps = m.userData.parts.lamps;
  ok(`${id}: the lamps on the real wing tips, tail and fin`, Math.abs(lamps.navL.position.x + LX.lamps.tip[0]) < 1e-6 && Math.abs(lamps.navR.position.x - LX.lamps.tip[0]) < 1e-6 &&
    lamps.navL.position.x > box.min.x - 0.01 && lamps.tail.position.distanceTo(new THREE.Vector3(...LX.lamps.tail)) < 1e-6 && lamps.beacon.position.distanceTo(new THREE.Vector3(...LX.lamps.beacon)) < 1e-6);
  // The control surfaces turn with the built-in ones, about their own hinges.
  for (let i = 0; i < 120; i++) m.userData.update(1 / 60, { controls: { pitch: 1, roll: 1, yaw: 1 }, pitch: 1, roll: 1, yaw: 1, flaps: 1, engineOn: true, rpm: 0.5, onGround: false, agl: 100 }, {});
  const turned = (rm.turns || []).map((t) => [t.pivot.name, 2 * Math.acos(Math.min(1, Math.abs(t.pivot.quaternion.w))), Math.abs(t.src.userData.angle || 0)]);
  ok(`${id}: all seven control surfaces turn, each by the built-in surface's own angle`, turned.length === 7 && turned.every(([, a, b]) => b > 0.1 && Math.abs(a - b) < 1e-3), turned.map(([n, a]) => `${n.replace(' hinge', '')} ${a.toFixed(2)}`).join(', '));
  {
    // each surface's hinge lies on the surface itself (its leading edge), and the surface is on the airframe
    const bad = [];
    for (const t of rm.turns || []) {
      const b = new THREE.Box3().setFromObject(t.pivot.children[0]);
      t.pivot.quaternion.identity();
      t.pivot.updateMatrixWorld(true);
      const b0 = new THREE.Box3().setFromObject(t.pivot.children[0]).expandByScalar(0.03);
      if (!b0.containsPoint(t.pivot.getWorldPosition(new THREE.Vector3()))) bad.push(t.pivot.name);
      void b;
    }
    ok(`${id}: every hinge is on its own surface`, bad.length === 0, bad.join(', '));
  }
  // An up-elevator's trailing edge rises; a right roll raises the right aileron's and lowers the left's.
  {
    const te = (name) => {
      const t = rm.turns.find((q) => q.pivot.name === `${name} hinge`);
      t.pivot.updateMatrixWorld(true);
      const b = new THREE.Box3();
      const pos = t.pivot.children[0].isMesh ? t.pivot.children[0] : t.pivot.children[0].children[0];
      let best = null;
      const v = new THREE.Vector3();
      const p = pos.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(pos.matrixWorld); m.worldToLocal(v); if (!best || v.z > best.z) best = v.clone(); }
      void b;
      return best.y;
    };
    const at = (c) => { for (let i = 0; i < 200; i++) m.userData.update(1 / 60, { controls: c, ...c, flaps: 0, engineOn: true, rpm: 0.5, onGround: false, agl: 100 }, {}); return { aL: te('aileron_l'), aR: te('aileron_r'), e: te('elevator_l'), f: te('flap_l') }; };
    const n0 = at({ pitch: 0, roll: 0, yaw: 0 });
    const up = at({ pitch: 1, roll: 0, yaw: 0 });
    const rr = at({ pitch: 0, roll: 1, yaw: 0 });
    const proc = (kind) => m.userData.parts.surfaces.find((q) => q.kind === kind);
    // (the sense is the built-in model's: checked against ITS trailing edges, not assumed)
    const procTe = (kind) => { const o = proc(kind).obj; o.updateMatrixWorld(true); const g = o.children[0]; const p = g.geometry.attributes.position; const v = new THREE.Vector3(); let best = null; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(g.matrixWorld); m.worldToLocal(v); if (!best || v.z > best.z) best = v.clone(); } return best.y; };
    for (let i = 0; i < 200; i++) m.userData.update(1 / 60, { controls: { pitch: 0, roll: 0, yaw: 0 }, pitch: 0, roll: 0, yaw: 0, flaps: 0 }, {});
    const p0 = procTe('aileronL');
    for (let i = 0; i < 200; i++) m.userData.update(1 / 60, { controls: { pitch: 0, roll: 1, yaw: 0 }, pitch: 0, roll: 1, yaw: 0, flaps: 0 }, {});
    const p1 = procTe('aileronL');
    ok(`${id}: the ailerons go opposite ways, the left one the way the built-in left aileron goes`, (rr.aL - n0.aL) * (rr.aR - n0.aR) < 0 && (rr.aL - n0.aL) * (p1 - p0) > 0, `left ${(rr.aL - n0.aL).toFixed(3)}, right ${(rr.aR - n0.aR).toFixed(3)}, built-in left ${(p1 - p0).toFixed(3)}`);
    ok(`${id}: the elevator moves with the stick`, Math.abs(up.e - n0.e) > 0.03, (up.e - n0.e).toFixed(3));
  }
  R.realModelInterior(m, true);
  ok(`${id}: from the seat, the civil model whole again (propeller and lamps home too)`, !rm.on && !rm.skin.visible && Math.abs(prop.position.z - LX.hub[2]) > 0.3 && lamps.navR.position.distanceTo(new THREE.Vector3(...LX.lamps.tip)) > 0.1 && lamps.beacon.position.distanceTo(new THREE.Vector3(...LX.lamps.beacon)) > 0.3 && rm.hidden.every(([o]) => o.layers.mask !== (1 << 31) >>> 0));
  R.realModelInterior(m, false);
  m.userData.update(0.016, { crashed: true, controls: {} }, {});
  ok(`${id}: a crash hands it back to the civil model`, !rm.on && !rm.skin.visible);
  R.realModelInterior(m, false);
  ok(`${id}: ...and stays the civil model through the per-frame seat check`, !rm.on && !rm.skin.visible);
  m.userData.update(0.016, { crashed: false, controls: {} }, {});
  R.realModelInterior(m, false);
  ok(`${id}: ...until the flight is restarted (not crashed): the skin back on`, rm.on && rm.skin.visible);
  // PLANE DEPTH under the skin (plane-depth.js: the built-in Skylark keeps its shade and small
  // parts for the cockpit view and a crash): worked out with the skin stood aside, what it hangs
  // on the built-in model hidden with the rest, and nothing of it on the skin itself.
  {
    const PD = await import(SRC + 'aircraft/plane-depth.js');
    const m5 = A.createAircraftModel({ type, realModel: true, livery: L.schemeFor(type, 'house') });
    const rm5 = m5.userData.realModel;
    const before = rm5 ? rm5.hidden.length : 0;
    delete m5.userData.depth;
    PD.deepen(m5, type);
    const parts = [];
    for (const g of m5.userData.depthParts || []) g.traverse((o) => { if (o.isMesh) parts.push(o); });
    let onSkin = 0;
    if (rm5 && rm5.skin) rm5.skin.traverse((o) => { if (o.isMesh && o.geometry.attributes.depthAO) onSkin++; });
    const all = new Set((rm5 ? rm5.hidden : []).map(([o]) => o));
    ok(`${id}: the built-in model keeps its depth under the skin (shade worked out, ${parts.length} small-part meshes hung)`, !!rm5 && rm5.on && !!m5.userData.depth && m5.userData.depth.ao > 0 && parts.length > 0, JSON.stringify(m5.userData.depth));
    ok(`${id}: ...those parts go under the skin with the rest, and the skin itself is left alone`, parts.every((o) => all.has(o) && o.layers.mask === (1 << 31) >>> 0) && rm5.hidden.length > before && onSkin === 0 && rm5.skin.visible,
      `${rm5 ? rm5.hidden.length : 0} hidden (was ${before}), ${onSkin} skin meshes touched`);
    R.realModelInterior(m5, true);
    ok(`${id}: ...and are back in view from the seat`, parts.every((o) => o.layers.mask !== (1 << 31) >>> 0));
    R.realModelInterior(m5, false);
  }
  // Another scheme: the fin in the scheme's tail colour, the body in its own.
  {
    const scheme = L.LIVERIES.find((l) => l.tail && !l.house);
    const m2 = A.createAircraftModel({ type, realModel: true, livery: L.schemeFor ? L.schemeFor(type, scheme.id) : scheme });
    const rm2 = m2.userData.realModel;
    const mats2 = {};
    if (rm2 && rm2.skin) rm2.skin.traverse((o) => { if (o.isMesh) mats2[o.parent && o.parent.name && !/hinge$/.test(o.parent.name) && o.parent !== rm2.skin ? o.parent.name : o.name] = o.material; });
    const rud = m2.userData.parts.surfaces.find((q) => q.kind === 'rudder').obj.children.find((c) => c.isMesh).material;
    const hull2 = m2.getObjectByName('fuselage');
    ok(`${id}: in another scheme (${scheme.id}) the fin and rudder wear its tail colour, the body its own paint`, !!rm2 && rm2.on && sameMap(mats2.fin, rud) && sameMap(mats2.rudder, rud) && sameMap(mats2.skin_l, hull2.material[0]) && !mats2.fin.color.equals(mats2.skin_l.color));
  }
  // The Speedster is drawn as a Skylark in its own paint (model-adapter.js variantOf), so it wears
  // the same airframe in its own colours; the Petrel on floats is its own build and keeps it.
  {
    const sp = T.getAircraft('speedster');
    if (sp && sp.id === 'speedster') {
      const m3 = A.createAircraftModel({ type: sp, realModel: true });
      const rm3 = m3.userData.realModel;
      let body3 = null;
      if (rm3 && rm3.skin) rm3.skin.traverse((o) => { if (o.isMesh && o.parent && o.parent.name === 'skin_l') body3 = o.material; });
      ok(`${id}: the Speedster (a Skylark in racing paint) wears it too, in its own paint`, !!rm3 && rm3.on && !!body3 && sameMap(body3, m3.getObjectByName('fuselage').material[0]) && body3.map !== skinMats.skin_l.map);
    }
    const pe = T.getAircraft('petrel');
    if (pe && pe.id === 'petrel') {
      const m4 = A.createAircraftModel({ type: pe, realModel: true });
      ok(`${id}: the ${pe.name} keeps its own model`, !m4.userData.realModel && !m4.getObjectByName('Real model'));
    }
  }
}

if (IDS.includes('a10')) {
  const parsed = (await parseAny(read('assets/models/real/a10.glb')));
  parsed.scene.updateMatrixWorld(true);
  const tris = [];
  let verts = 0;
  parsed.scene.traverse((o) => {
    if (!o.isMesh) return;
    const p = o.geometry.attributes.position;
    verts += p.count;
    const idx = o.geometry.index ? o.geometry.index.array : null;
    const n = idx ? idx.length : p.count;
    const v = new THREE.Vector3();
    for (let t = 0; t < n; t += 3) {
      const tri = [];
      for (let k = 0; k < 3; k++) tri.push(v.fromBufferAttribute(p, idx ? idx[t + k] : t + k).applyMatrix4(o.matrixWorld).toArray());
      tris.push(tri);
    }
  });
  /** Where the airframe crosses the plane x = const: points [y, z]. */
  const section = (x) => {
    const out = [];
    for (const tri of tris) {
      for (let k = 0; k < 3; k++) {
        const a = tri[k];
        const b = tri[(k + 1) % 3];
        if ((a[0] - x) * (b[0] - x) < 0) {
          const t = (x - a[0]) / (b[0] - a[0]);
          out.push([a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]);
        }
      }
    }
    return out;
  };
  const type = T.getAircraft('a10');
  const proc = A.createAircraftModel({ type });
  const w = proc.userData.config.wing;
  // The wing's underside, from the real wing itself (its lowest point between the leading and trailing edges).
  const bad = [];
  // Where the source's pylons hung (|x| 1.4-1.65, 3.45-3.7, 4.5-4.8, 5.6-5.75, game metres), clear of the gear pods (2.62).
  for (const ax of [1.5, 3.55, 4.65, 5.68]) {
    for (const s of [-1, 1]) {
      const pts = section(s * ax).filter(([, z]) => z > w.rootZ - 1 && z < w.rootZ + w.rootChord + 1);
      const wing = pts.filter(([y]) => y > -0.6);
      const under = Math.min(...wing.map(([y]) => y));
      const hang = pts.filter(([y]) => y < under - 0.12);
      if (hang.length) bad.push(`x ${s * ax}: ${hang.length} edges ${(under - Math.min(...hang.map(([y]) => y))).toFixed(2)} m under the wing`);
    }
  }
  ok('a10: none of the source\'s own pylons or racks hang under the wings (the game hangs its own stores)', bad.length === 0, bad.slice(0, 4).join('; '));
  // The tailplane: thin and level, its trailing edge on its chord (the elevators were drawn ~20 degrees down).
  const tailBad = [];
  for (const ax of [0.9, 1.5, 2.2, 2.6]) {
    for (const s of [-1, 1]) {
      const pts = section(s * ax).filter(([y, z]) => z > 6.0 && y < 0.8);
      if (pts.length < 4) {
        tailBad.push(`x ${s * ax}: no tailplane`);
        continue;
      }
      const le = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
      const te = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
      const depth = Math.max(...pts.map(([y]) => y)) - Math.min(...pts.map(([y]) => y));
      if (depth > 0.4 || te[0] < le[0] - 0.12) tailBad.push(`x ${s * ax}: ${depth.toFixed(2)} m deep, trailing edge ${(le[0] - te[0]).toFixed(2)} m below the leading edge`);
    }
  }
  ok('a10: the tailplane is thin and level, the elevators neutral (no slabs from behind)', tailBad.length === 0, tailBad.slice(0, 4).join('; '));
  // The wing: the trailing edge on the chord's line, flaps and ailerons neutral (no droop from the side).
  const wingBad = [];
  for (const ax of [1.8, 3.6, 5.2, 6.2, 7.6]) {
    for (const s of [-1, 1]) {
      const pts = section(s * ax).filter(([y, z]) => z > w.rootZ - 1 && z < w.rootZ + w.rootChord + 1 && y > -0.75 && y < 0.8);
      const le = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
      const te = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
      const top = Math.max(...pts.map(([y]) => y));
      // a straight wing's trailing edge sits about level with its leading edge, well below its crown
      if (te[0] < le[0] - 0.2 || te[0] > top - 0.05) wingBad.push(`x ${s * ax}: trailing edge ${(te[0] - le[0]).toFixed(2)} m from the leading edge's height`);
    }
  }
  ok('a10: the wings\' trailing edges are on the chord (flaps and ailerons neutral, no droop)', wingBad.length === 0, wingBad.slice(0, 4).join('; '));
  // ...and one line from root to tip: the ailerons drawn again from the leading edge through the
  // middle of the wing's rear face rode up a cambered wing's and stood 0.3 m above the flaps' edge.
  const stepBad = [];
  for (const s of [-1, 1]) {
    let last = null;
    for (let ax = 3.0; ax <= 7.01; ax += 0.2) {
      const pts = section(s * ax).filter(([y, z]) => z > w.rootZ - 1 && z < w.rootZ + w.rootChord + 1 && y > -0.75 && y < 0.8);
      if (!pts.length) continue;
      const le = pts.reduce((a, b) => (b[1] < a[1] ? b : a));
      const te = pts.reduce((a, b) => (b[1] > a[1] ? b : a));
      const rel = te[0] - le[0];
      if (last !== null && Math.abs(rel - last) > 0.06) stepBad.push(`x ${(s * ax).toFixed(1)}: ${((rel - last) * 100).toFixed(0)} cm`);
      last = rel;
    }
  }
  ok('a10: the wings\' trailing edge is one line, flaps to ailerons (no step)', stepBad.length === 0, stepBad.slice(0, 4).join('; '));
  ok('a10: smooth-shaded (vertices shared across faces, not three to every facet)', verts < 1.5 * tris.length, `${verts} vertices, ${tris.length} triangles`);
  ok('a10: cheap enough for Low (under 32,000 triangles)', tris.length < 32000, `${tris.length}`);

  // Worn: nothing of the procedural airframe is left in view but its gear, its lamps and its stores --
  // and every store it keeps hangs from a pylon it keeps.
  await R.loadRealModel('a10');
  const m = A.createAircraftModel({ type, realModel: true });
  const rm = m.userData.realModel;
  const shown = [];
  m.children[0].traverse((o) => {
    if (!(o.isMesh || o.isInstancedMesh) || o.isSprite || !o.layers.isEnabled(0)) return;
    shown.push(o.name);
  });
  const allowed = /tyres|oleo|landing gear|rocket pod|heat haze|missile|pylon store/i;
  const stray = shown.filter((n) => !allowed.test(n));
  ok('a10: worn, the procedural tail, fins, wings and engines are all under the skin (only gear and stores show)', !!rm && rm.on && stray.length === 0, stray.slice(0, 6).join(', '));
  const pods = shown.filter((n) => /rocket pod$/.test(n)).length;
  const podPylons = shown.filter((n) => /rocket pod pylon/.test(n)).length;
  ok('a10: each rocket pod hangs from its own pylon, in view under the skin', pods === 2 && podPylons === 2, `${pods} pods, ${podPylons} pylons`);
  m.userData.dispose();
}

/* ------------------------------------------- nothing is see-through -- */
// Rays at the airframe: the first triangle a ray meets, front or back, must be one the game
// draws (front-facing, or a material drawn both sides). A back face it would skip is a hole.
// The A321neo download's intake walls are wound inside out (from ahead the fan's blades seemed
// to stick out of the nacelle); the A-10's tail cone is drawn facing in (from behind, an open
// shell with ragged edges).
{
  const holes = (m, origin, targets) => {
    m.updateMatrixWorld(true);
    const meshes = [];
    m.userData.realModel.skin.traverse((o) => o.isMesh && meshes.push(o));
    const rc = new THREE.Raycaster();
    let n = 0;
    let bad = 0;
    for (const t of targets) {
      const o = m.localToWorld(origin.clone());
      rc.set(o, m.localToWorld(t.clone()).sub(o).normalize());
      const seen = rc.intersectObjects(meshes, false)[0];
      const sides = meshes.map((x) => x.material.side);
      for (const x of meshes) x.material.side = THREE.DoubleSide;
      const first = rc.intersectObjects(meshes, false)[0];
      meshes.forEach((x, i) => (x.material.side = sides[i]));
      if (!first) continue;
      n++;
      if (!seen || seen.distance > first.distance + 1e-3) bad++;
    }
    return [bad, n];
  };
  const grid = (cx, cy, z, rx, ry, k = 9) => {
    const a = [];
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) a.push(new THREE.Vector3(cx + rx * ((2 * i) / (k - 1) - 1), cy + ry * ((2 * j) / (k - 1) - 1), z));
    return a;
  };
  for (const id of ['a320', 'a321'].filter((k) => IDS.includes(k))) {
    await R.loadRealModel(id);
    const type = T.getAircraft(id);
    const m = A.createAircraftModel({ type, realModel: true });
    const out = [];
    for (const s of [-1, 1]) {
      const ex = 5.65 * s;
      for (const [from, o] of [['ahead and outboard', new THREE.Vector3(ex + 5 * s, -1.3, -9)], ['ahead and inboard', new THREE.Vector3(ex - 3 * s, -1.3, -12)]]) {
        const [bad, n] = holes(m, o, grid(ex, -1.75, -4.0, 0.9, 0.9));
        // a ray or two grazing a seam is not a hole (the inside-out intake let half of them through)
        if (bad > 2 || n < 40) out.push(`${s < 0 ? 'left' : 'right'} engine from ${from}: ${bad} of ${n} rays through`);
      }
    }
    ok(`${id}: its nacelles are not see-through from ahead (the intake's walls drawn both sides)`, out.length === 0, out.join('; '));
    m.userData.dispose();
  }
  if (IDS.includes('a10')) {
    await R.loadRealModel('a10');
    const m = A.createAircraftModel({ type: T.getAircraft('a10'), realModel: true });
    const out = [];
    for (const [from, o] of [['behind', new THREE.Vector3(0, 0.8, 14)], ['above and behind', new THREE.Vector3(1.5, 1.6, 10.5)]]) {
      const [bad, n] = holes(m, o, grid(0, 0.3, 6.5, 0.45, 0.45));
      if (bad || n < 40) out.push(`from ${from}: ${bad} of ${n} rays through`);
    }
    ok('a10: its tail cone is not an open shell from behind', out.length === 0, out.join('; '));
    // The nozzles: the real exhaust is its own unlit copy, not the hot nozzle the engines light.
    const core = [];
    m.userData.realModel.skin.traverse((o) => o.isMesh && o.name === 'core' && core.push(o.material));
    const hot = [];
    m.traverse((o) => o.isMesh && o.material && o.material.name === 'Aircraft_hot_nozzle' && hot.push(o.material));
    for (const h of hot) h.emissiveIntensity = 1.2; // full power (fleet/aircraft-core.js)
    ok('a10: its real exhaust does not glow (a turbofan: the hot nozzle\'s orange read as two flames)',
      core.length > 0 && core.every((c) => !hot.includes(c) && (c.emissiveIntensity === 0 || c.emissive.getHex() === 0)), `${core.length} core, ${hot.length} hot`);
    for (const h of hot) h.emissiveIntensity = 0;
    m.userData.dispose();
  }
}

/* ---------------------------------- the A-10's nozzles, the A320 deck -- */
{
  /** Triangles of one role in a shipped file: centroid, unit normal, area. */
  const trisOf = async (id, role) => {
    const g = (await parseAny(read(`assets/models/real/${id}.glb`)));
    g.scene.updateMatrixWorld(true);
    const out = [];
    g.scene.traverse((o) => {
      if (!o.isMesh || o.name !== role) return;
      const p = o.geometry.attributes.position;
      const idx = o.geometry.index;
      const n = idx ? idx.count : p.count;
      const a = new THREE.Vector3();
      const b = new THREE.Vector3();
      const c = new THREE.Vector3();
      for (let t = 0; t < n; t += 3) {
        a.fromBufferAttribute(p, idx ? idx.getX(t) : t).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(p, idx ? idx.getX(t + 1) : t + 1).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(p, idx ? idx.getX(t + 2) : t + 2).applyMatrix4(o.matrixWorld);
        const fn = b.clone().sub(a).cross(c.clone().sub(a));
        const area = fn.length() / 2;
        out.push({ c: a.clone().add(b).add(c).divideScalar(3), n: fn.normalize(), area });
      }
    });
    return out;
  };
  if (IDS.includes('a10')) {
    // Core is the nozzle inside; the nacelle's tapering outside there is cowl. Sorted by radius
    // alone, the outside near the nozzle came out in ragged dark teeth: rays from all round each
    // nacelle's back half, at its axis, must meet no core first.
    const g = (await parseAny(read('assets/models/real/a10.glb')));
    g.scene.updateMatrixWorld(true);
    const meshes = [];
    g.scene.traverse((o) => o.isMesh && meshes.push(o));
    const rc = new THREE.Raycaster();
    let rays = 0;
    let core = 0;
    for (const s of [-1, 1]) {
      const box = new THREE.Box3();
      const cowl = meshes.find((o) => o.name === 'cowl');
      const p = cowl.geometry.attributes.position;
      const v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) if (v.fromBufferAttribute(p, i).applyMatrix4(cowl.matrixWorld).x * s > 0.5) box.expandByPoint(v);
      const cx = (box.min.x + box.max.x) / 2;
      const cy = (box.min.y + box.max.y) / 2;
      const z0 = (box.min.z + box.max.z) / 2;
      // up to the cowl's back edge (the core's own nozzle stands out behind it), and from the
      // outboard side, above and below (not from inside the fuselage or the other nacelle)
      for (let z = z0; z < box.max.z - 0.25; z += 0.06) {
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          if (s * Math.cos(a) < -0.3) continue;
          const o = new THREE.Vector3(cx + 2.5 * Math.cos(a), cy + 2.5 * Math.sin(a), z);
          rc.set(o, new THREE.Vector3(cx, cy, z).sub(o).normalize());
          rc.far = 2.5;
          const hit = rc.intersectObjects(meshes, false)[0];
          if (!hit) continue;
          rays++;
          if (hit.object.name === 'core') core++;
        }
      }
    }
    ok('a10: from outside, its nacelles\' backs are cowl, not the nozzles\' dark core', rays > 300 && core === 0, `${core} of ${rays} rays meet core first`);
  }
  for (const id of ['a320', 'a321'].filter((k) => IDS.includes(k))) {
    const w = A.createAircraftModel({ type: T.getAircraft(id) }).userData.config.wing;
    // Ahead of the wing there is no wing: the flight deck's crown came out as wing-grey teeth.
    const teeth = (await trisOf(id, 'wing')).filter((t) => Math.abs(t.c.x) < 2.4 && t.c.z < w.rootZ - 1);
    ok(`${id}: nothing ahead of the wing is painted as wing (the flight deck's crown is fuselage)`, teeth.length === 0, `${teeth.length} triangles`);
    // The windscreen's front panes are the download's own glass, not a hole where they were left
    // out: looking straight at them from ahead, either side of the centre post, rays meet glass.
    {
      const g = (await parseAny(read(`assets/models/real/${id}.glb`)));
      g.scene.updateMatrixWorld(true);
      const meshes = [];
      g.scene.traverse((o) => o.isMesh && meshes.push(o));
      const glass = meshes.find((o) => o.name === 'glass');
      const gb = new THREE.Box3().setFromObject(glass);
      const rc = new THREE.Raycaster();
      const met = [];
      for (const x of [-0.45, -0.3, 0.3, 0.45]) {
        for (const f of [0.4, 0.55, 0.7]) {
          rc.set(new THREE.Vector3(x, gb.min.y + f * (gb.max.y - gb.min.y), gb.min.z - 6), new THREE.Vector3(0, 0, 1));
          const hit = rc.intersectObjects(meshes, false)[0];
          met.push(hit ? hit.object.name : 'nothing');
        }
      }
      ok(`${id}: its windscreen has its front panes (looked at from ahead: glass)`, met.every((n) => n === 'glass'), met.join(','));
    }
    ok(`${id}: the procedural flight deck's panes are not painted on over its own windscreen`, R.REAL_MODELS[id].ownDeckGlass === true);
  }
}

/* ------------------------------------------------------------ loader -- */
{
  const type = T.getAircraft('b737');
  await R.loadRealModel('b737');
  R.setRealModels(false);
  const off = A.createAircraftModel({ type, realModel: true });
  ok('switched off: the built-in model, no skin', !off.userData.realModel && !off.getObjectByName('Real model'));
  R.setRealModels(true);

  // Parked and traffic aeroplanes wear it only once it is here, and never on Low.
  TX.setTextureTier('low');
  const parked = A.createAircraftModel({ type });
  ok('Low: a parked aeroplane keeps the built-in model', !parked.userData.realModel);
  const own = A.createAircraftModel({ type, realModel: true });
  ok("Low: the player's own still wears it", !!own.userData.realModel && own.userData.realModel.on);
  TX.setTextureTier('high');
  const parked2 = A.createAircraftModel({ type });
  ok('High: a parked aeroplane of a type already loaded wears it too', !!parked2.userData.realModel && parked2.userData.realModel.on);

  // A memory-starved phone keeps the built-in models.
  const nav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', { value: { deviceMemory: 2 }, configurable: true });
  const phone = A.createAircraftModel({ type, realModel: true });
  ok('2 GB device: the built-in model', !phone.userData.realModel);
  if (nav) Object.defineProperty(globalThis, 'navigator', nav);
  else delete globalThis.navigator;

  // A file that will not come: the built-in model, quietly, and nothing throws.
  const id = 'a350';
  const warn = console.warn;
  const warned = [];
  console.warn = (...a) => warned.push(a.join(' '));
  R.setRealModelLoader(() => {
    throw new Error('offline');
  });
  let threw = null;
  let m = null;
  try {
    // a fresh id the earlier loop may have loaded: use a type whose template is not cached
    m = A.createAircraftModel({ type: T.getAircraft(id), realModel: true });
  } catch (e) {
    threw = e;
  }
  const status = await R.loadRealModel(id);
  console.warn = warn;
  const cached = R.realModelReady(id);
  ok('a file that cannot be fetched: no throw, and the built-in model stays drawn', !threw && !!m && (cached ? m.userData.realModel.on : !m.getObjectByName('Real model')),
    cached ? '(already loaded earlier in this run)' : `status ${R.realModelStatus(id)}, ${warned.length} warning(s)`);
  R.setRealModelLoader(diskLoader);
}

/* ----------------------------------------------------------- vehicles -- */
{
  const V = await import(SRC + 'world/airport-vehicles.js');
  const C = await import(SRC + 'features/ambient/cars.js');
  const path = `assets/models/real/${R.REAL_VEHICLES.file}`;
  ok('vehicles: the file is shipped', existsSync(new URL(path, ROOT)));
  const buf = read(path);
  totalBytes += buf.length;
  const j = glbJson(buf);
  ok('vehicles: no images, textures or samplers', !j.images && !j.textures && !j.samplers && !/image\/(png|jpeg)/.test(buf.toString('latin1')));
  const extras = (j.nodes.find((n) => n.name === 'vehicles') || {}).extras || {};
  ok('vehicles: every credit in the file, on the Credits screen and in LICENSES.md',
    R.REAL_VEHICLES.credits.every((c) => (extras.credit || []).some((x) => x.includes(c.url.split('/').pop())) && credits.includes(c.url.split('/').pop()) && licences.includes(c.url.split('/').pop())));
  TX.setTextureTier('high');
  const geos = await R.loadRealVehicles();
  ok('vehicles: every kind loads', !!geos && R.REAL_VEHICLES.kinds.every((k) => geos.has(k)), geos ? [...geos.keys()].join(' ') : 'none');
  if (geos) {
    const box = (k) => (geos.get(k).computeBoundingBox(), geos.get(k).boundingBox);
    const sizes = [];
    for (const k of ['car', 'taxi', 'bus', 'van', 'jeep', 'fourx4']) {
      const b = box(k);
      const L = b.max.z - b.min.z;
      sizes.push(`${k} ${L.toFixed(2)}/${C.KINDS[k].L}`);
      if (Math.abs(L / C.KINDS[k].L - 1) > 0.03) ok(`vehicles: ${k} is the road traffic's length`, false, `${L.toFixed(2)} m against ${C.KINDS[k].L}`);
    }
    ok('vehicles: the cars are the road traffic\'s lengths (within 3%)', true, sizes.join(', '));
    const truck = box('truck');
    ok('vehicles: the truck is the traffic truck\'s height and no longer than its slot', Math.abs(truck.max.y - C.KINDS.truck.H) < 0.1 && truck.max.z - truck.min.z <= C.KINDS.truck.L);
    const all = R.REAL_VEHICLES.kinds.map((k) => [k, box(k)]);
    ok('vehicles: every one stands on the ground (y = 0) and is centred', all.every(([, b]) => Math.abs(b.min.y) < 0.02 && Math.abs(b.max.x + b.min.x) < 0.25),
      all.filter(([, b]) => !(Math.abs(b.min.y) < 0.02 && Math.abs(b.max.x + b.min.x) < 0.25)).map(([k]) => k).join(' '));
    const tug = box('tug');
    ok('vehicles: the tug\'s towbar reaches the nose leg (TUG_BAR_TIP ahead of its middle)', Math.abs(-tug.min.z - V.TUG_BAR_TIP) < 0.1, `${(-tug.min.z).toFixed(2)} m against ${V.TUG_BAR_TIP}`);
    ok('vehicles: the tug carries its beacon where the glow is drawn', tug.max.y > V.TUG_BEACON[1] - 0.15 && tug.max.y < V.TUG_BEACON[1] + 0.3, `top ${tug.max.y.toFixed(2)} m, glow ${V.TUG_BEACON[1]}`);
    ok('vehicles: vertex colours on every one', all.every(([k]) => !!geos.get(k).attributes.color));
    // Worn by an InstancedMesh of that kind.
    const mesh = new THREE.InstancedMesh(V.tugGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true }), 2);
    const own = mesh.geometry;
    R.wearRealVehicle(mesh, 'tug');
    ok('vehicles: an apron tug wears it (its own copy), the instances untouched', mesh.geometry !== own && mesh.geometry !== geos.get('tug') && mesh.count === 2 && mesh.userData.realVehicle === 'tug');
    TX.setTextureTier('low');
    const low = new THREE.InstancedMesh(V.baggageCartGeometry(), new THREE.MeshStandardMaterial(), 3);
    const lowOwn = low.geometry;
    R.wearRealVehicle(low, 'cart');
    ok('vehicles: Low keeps the built-in shapes', low.geometry === lowOwn && !low.userData.realVehicle);
    TX.setTextureTier('high');
    const fire = new THREE.InstancedMesh(V.fireEngineGeometry(), new THREE.MeshStandardMaterial(), 1);
    ok('vehicles: a kind without a real model is left alone', R.wearRealVehicle(fire, 'firetruck') === false && !fire.userData.realVehicle);
  }
}

/* ------------------------------------------------------- the shipping -- */
ok('sw.js precaches the module', sw.includes("'src/aircraft/real-models.js'"));
{
  const lists = sw.slice(sw.indexOf('const PRECACHE'), sw.indexOf("self.addEventListener('install'"));
  const entries = lists.split('\n').map((l) => l.match(/^\s*'([^']+)',?/)).filter(Boolean).map((x) => x[1]);
  ok('sw.js never precaches a model file (they are fetched when picked, kept once seen)', entries.length > 50 && !entries.some((e) => e.startsWith('assets/models/real/')));
}
ok('tools/sync-precache.mjs leaves them out too', read('tools/sync-precache.mjs').toString().includes("'assets/models/real'"));
// 32 MB since the detail maps (owner's brief, 2026-11-11: "about 2-3 MB per airliner"; was 7 MB
// with geometry only): each is still fetched only when it is used, never before the menu, never
// in the service worker's install.
if (!ARGS.length) ok('all the real models together stay under 32 MB', totalBytes < 32 * 1024 * 1024, `${(totalBytes / 1024 / 1024).toFixed(2)} MB`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
