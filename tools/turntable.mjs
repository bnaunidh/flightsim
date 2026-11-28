/**
 * The 360° turntable: every aircraft, photographed from all round in the real game.
 *
 *   node tools/turntable.mjs <url> <outdir> [--ids a,b,c] [--quality high|low] [--real on|off]
 *                                            [--tiles] [--tag name] [--first a,b] [--time day|night|…] [--condition clear|stormy|…]
 *                                            [--secrets] [--livery a,b] [--sheets ABCDE]
 *
 * --secrets registers what is nowhere until it is found (features/secrets.js): the Javelin joins AIRCRAFT
 * (so `--ids javelin` shoots it) and the Spireline scheme joins LIVERIES (`--livery spireline`).
 *
 * For each id in AIRCRAFT it starts a Free Flight in that aircraft, parks the game's own
 * camera at fixed stations round it and draws the game's own scene, so what it shows is what
 * a player sees (the real glTF skin when the type has one and --real is on, the Low path's
 * materials when --quality low). The cameras are a pure function of the type's own size, so
 * the same command on two builds gives shots that can be laid side by side.
 *
 * Per aircraft it writes five sheets (E-cockpit: the room from the seat, eight looks) of eight 800x500 tiles (JPEG):
 *   <id>-<tag>-A-ground-level.jpg   on the ground, 8 azimuths, 6° above level
 *   <id>-<tag>-B-ground-high.jpg    on the ground, 8 azimuths, 32° above
 *   <id>-<tag>-C-air-below.jpg      in the air, gear up, 8 azimuths, 35° below
 *   <id>-<tag>-D-details.jpg        nose gear, main gear, engine, windscreen, tail, cockpit,
 *                                   straight underneath (gear down), straight above
 * and, with --tiles, every tile on its own at full size as <id>-<tag>-<sheet><n>.jpg.
 * A line of JSON per aircraft goes to <outdir>/<tag>.jsonl (size, triangles, draw calls,
 * whether the real skin was worn, console errors).
 *
 * The browser is the project's shared headless Chrome (IFS_CDP, default the devtools copy).
 */
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';

const CDP = process.env.IFS_CDP || '/Users/bgaurav/Desktop/island-flight-sim/.claude/devtools/briefs/cdp2.mjs';
const { openPage } = await import(CDP);

const args = process.argv.slice(2);
const flag = (n, d) => { const i = args.indexOf('--' + n); return i < 0 ? d : args[i + 1]; };
const [url, outdir] = args;
if (!url || !outdir) { console.error('usage: turntable.mjs <url> <outdir> [--ids a,b] [--quality high|low] [--real on|off] [--tiles] [--tag t]'); process.exit(2); }
const quality = flag('quality', 'high');
const real = flag('real', 'on');
const tiles = args.includes('--tiles');
const tag0 = flag('tag', `${quality}-${real === 'on' ? 'real' : 'proc'}`);
const only = flag('ids', '');
const time = flag('time', 'day');
const cond = flag('condition', 'clear');
// --livery a,b: paint each aircraft in these schemes (files get the livery id after the tag); --sheets AB: only those sheets.
const liveries = flag('livery', '').split(',').filter(Boolean);
const want = flag('sheets', 'ABCDE').toUpperCase();
mkdirSync(outdir, { recursive: true });

const page = await openPage(url + (real === 'off' ? (url.includes('?') ? '&' : '?') + 'realmodels=off' : ''), { timeoutS: 400 });

const ids = JSON.parse(await page.eval(`
  sim.autoPauseOnHide = false; sim.settings.qualityAuto = false;
  if (sim.qualityBuilt !== '${quality}') { sim.applySetting('quality', '${quality}'); for (let i = 0; i < 400 && sim.qualityBuilt !== '${quality}'; i++) await new Promise(r => setTimeout(r, 100)); }
  // --secrets: the two that are nowhere until found (Nullspire's Javelin, the Spireline livery) are registered first.
  if (${args.includes('--secrets')}) {
    (await import('/src/aircraft/extra/javelin.js')).registerJavelin();
    (await import('/src/aircraft/extra/spireline.js')).registerSpireline();
    await (await import('/src/fleet/extra/wordmarks.js')).WORDMARKS;
    await new Promise((r) => setTimeout(r, 300));
  }
  const T = await import('/src/aircraft/types.js');
  window.__tt = { T, R: await import('/src/aircraft/real-models.js'), THREE: await import('/src/vendor/three.module.js') };
  return JSON.stringify(T.AIRCRAFT.map((t) => t.id));
`, 400));
const first = flag('first', '').split(',').filter((i) => ids.includes(i));
const list = only ? only.split(',').filter((i) => ids.includes(i)) : [...first, ...ids.filter((i) => !first.includes(i))];
console.log(`[turntable] ${list.length} aircraft, ${quality}, real ${real}, tag ${tag0}`);

/* Runs in the page: one aircraft, returns { info, sheets: {name: dataURL}, tiles: {name: dataURL} }. */
const SHOOT = `
  const { T, R, THREE } = window.__tt;
  const type = T.AIRCRAFT.find((t) => t.id === ID);
  const errors = [];
  const origError = console.error;
  console.error = (...a) => { errors.push(a.map(String).join(' ').slice(0, 160)); };
  const TW = 800, TH = 500;
  const FIT = 0.62; // the game's lens is wider than its fov says (its own zoom): this fills the tile
  const sheets = {}, tilesOut = {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const cam = sim.camera;
  const keepFov = cam.fov, keepNear = cam.near, keepFar = cam.far;
  const gl = sim.renderer.domElement;
  const newSheet = () => { const c = document.createElement('canvas'); c.width = TW * 4; c.height = TH * 2; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); return { c, x, n: 0 }; };
  const put = (sh, key, label) => {
    const col = sh.n % 4, row = (sh.n / 4) | 0;
    sh.x.drawImage(gl, col * TW, row * TH, TW, TH);
    if (WANT_TILES) { const c = document.createElement('canvas'); c.width = TW * 2; c.height = TH * 2; c.getContext('2d').drawImage(gl, 0, 0, TW * 2, TH * 2); tilesOut[key + (sh.n + 1)] = c.toDataURL('image/jpeg', 0.9); }
    sh.x.font = '600 20px sans-serif'; sh.x.fillStyle = 'rgba(0,0,0,.6)'; sh.x.fillRect(col * TW, row * TH, sh.x.measureText(label).width + 16, 28);
    sh.x.fillStyle = '#fff'; sh.x.fillText(label, col * TW + 8, row * TH + 21);
    sh.n++;
  };
  /* The aircraft's own frame: nose is -Z, up is +Y. The box is of what is drawn solid. */
  const frame = () => {
    const m = sim.model; m.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(m.matrixWorld).invert();
    const box = new THREE.Box3(); const v = new THREE.Vector3();
    m.traverse((o) => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      for (let p = o; p; p = p.parent) { if (!p.visible) return; if (p === sim.cockpit) return; }
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!mat || (mat.transparent && mat.opacity < 0.9) || mat.blending === THREE.AdditiveBlending || mat.depthWrite === false) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      const b = o.geometry.boundingBox; if (!b || !isFinite(b.min.x)) return;
      const mw = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < 8; i++) { v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(mw); if (v.length() < 200) box.expandByPoint(v); }
    });
    return { m, box, size: box.getSize(new THREE.Vector3()), centre: box.getCenter(new THREE.Vector3()) };
  };
  const view = (f, local, target, fov) => {
    if (sim.rig) sim.rig.frozen = true;
    cam.fov = fov || 34; cam.near = 0.3; cam.far = keepFar; cam.updateProjectionMatrix();
    const p = local.clone().applyMatrix4(f.m.matrixWorld), t = target.clone().applyMatrix4(f.m.matrixWorld);
    cam.position.copy(p); cam.up.set(0, 1, 0);
    if (Math.abs(p.x - t.x) + Math.abs(p.z - t.z) < 0.01) cam.up.set(0, 0, -1).applyQuaternion(f.m.quaternion);
    cam.lookAt(t); cam.updateMatrixWorld(true);
    sim.renderer.render(sim.scene, cam);
  };
  const orbit = (f, elDeg, sh, key) => {
    const R0 = Math.max(f.size.x, f.size.z, f.size.y * 1.6) * 0.5;
    const dist = R0 / Math.tan(THREE.MathUtils.degToRad(34 / 2)) * FIT;
    const el = THREE.MathUtils.degToRad(elDeg);
    for (let a = 0; a < 8; a++) {
      const az = a * Math.PI / 4; // 0 = from dead ahead, going round to starboard
      const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(dist);
      view(f, f.centre.clone().add(d), f.centre);
      put(sh, key, ID + ' ' + TAG + ' az' + (a * 45) + ' el' + elDeg);
    }
  };
  const settle = async (s) => { if (sim.state === 'paused') sim.resume(); sim.step(s, 1 / 30); await wait(50); };
  const info = { id: ID, name: type.name, tag: TAG, hasReal: !!R.REAL_MODELS[ID] };
  const waitSkin = async () => {
    if (!R.REAL_MODELS[ID] || !R.realModelsOn()) return;
    for (let i = 0; i < 300 && R.realModelStatus(ID) === 'loading'; i++) await wait(100);
    await settle(0.3);
  };
  const calm = { time: TIME, condition: COND, windSpeedKts: 0, windDirDeg: 90, aircraft: ID, map: 'kestrel' };
  try {
    if (LIV) sim.applySetting('liveries.' + ID, LIV);
    /* ---- on the ground ---- */
    await sim.startMode('free', { ...(sim.freeOpts ? sim.freeOpts() : {}), ...calm, airborne: false });
    if (sim.rig && sim.rig.setMode) sim.rig.setMode('chase');
    sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 1 };
    await settle(1.5); await waitSkin(); await settle(0.5);
    let f = frame();
    info.size = [f.size.x, f.size.y, f.size.z].map((n) => +n.toFixed(2));
    info.realStatus = R.REAL_MODELS[ID] ? R.realModelStatus(ID) : null;
    info.realWorn = !!(sim.model.userData.realModel && sim.model.userData.realModel.on);
    info.flown = sim.aircraftType && sim.aircraftType.id;
    let tris = 0, meshes = 0;
    sim.model.traverse((o) => { if (!o.isMesh || !o.geometry) return; for (let p = o; p; p = p.parent) if (!p.visible || p === sim.cockpit) return; meshes++; const g = o.geometry; tris += (g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3 * (o.isInstancedMesh ? o.count : 1); });
    info.tris = Math.round(tris); info.meshes = meshes;
    info.livery = LIV || null;
    if (SHEETS.includes('A')) { const A = newSheet(); orbit(f, 6, A, 'A'); sheets['A-ground-level'] = A.c.toDataURL('image/jpeg', 0.86); }
    if (SHEETS.includes('B')) { const B = newSheet(); orbit(f, 32, B, 'B'); sheets['B-ground-high'] = B.c.toDataURL('image/jpeg', 0.86); }
    if (!/[CDE]/.test(SHEETS)) throw 0;
    /* ---- details, on the ground ---- */
    const D = newSheet();
    const sc = (type.shape && type.shape.scale) || 1;
    const sh = type.shape || {};
    const L = f.size.z, W = f.size.x, H = f.size.y, c = f.centre, b = f.box;
    const g = (o, dflt) => (o && isFinite(o.z) ? new THREE.Vector3((o.x || 0) * sc, b.min.y + H * 0.12, o.z * sc) : dflt);
    const noseG = g(sh.nose, new THREE.Vector3(0, b.min.y + H * 0.12, b.min.z + L * 0.22));
    const mainG = g(sh.main, new THREE.Vector3(W * 0.08, b.min.y + H * 0.12, c.z + L * 0.05));
    const k = Math.max(L, W);
    view(f, noseG.clone().add(new THREE.Vector3(k * 0.1, H * 0.05, -k * 0.13)), noseG, 40); put(D, 'D', ID + ' nose gear');
    view(f, mainG.clone().add(new THREE.Vector3(k * 0.14, H * 0.06, k * 0.1)), mainG, 40); put(D, 'D', ID + ' main gear');
    const eng = new THREE.Vector3(W * 0.16, c.y - H * 0.05, c.z - L * 0.05);
    view(f, eng.clone().add(new THREE.Vector3(k * 0.1, H * 0.1, -k * 0.24)), eng, 40); put(D, 'D', ID + ' engine / wing root');
    const ws = new THREE.Vector3(0, c.y + H * 0.05, b.min.z + L * 0.1);
    view(f, ws.clone().add(new THREE.Vector3(k * 0.07, H * 0.22, -k * 0.13)), ws, 40); put(D, 'D', ID + ' windscreen');
    const tail = new THREE.Vector3(0, c.y + H * 0.15, b.max.z - L * 0.1);
    view(f, tail.clone().add(new THREE.Vector3(k * 0.16, H * 0.25, k * 0.2)), tail, 40); put(D, 'D', ID + ' tail');
    /* ---- the cockpit, as the game frames it ---- */
    sim.rig.frozen = false; cam.fov = keepFov; cam.near = keepNear; cam.far = keepFar; cam.up.set(0, 1, 0); cam.updateProjectionMatrix();
    sim.rig.setMode('cockpit'); await settle(0.6);
    info.cockpit = sim.cockpit && sim.cockpit.userData.builder;
    await wait(1500); await settle(0.4); // the lazy cockpit detail (hands, fittings) arrives
    sim.renderer.render(sim.scene, cam); put(D, 'D', ID + ' cockpit (' + info.cockpit + ')');
    {
      /* The room from the seat: ahead, down at the controls, left, right; then again with the stick held over. */
      const E = newSheet();
      const q0 = cam.quaternion.clone();
      const look = (yaw, pitch, label) => {
        cam.quaternion.copy(q0).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ')));
        cam.updateMatrixWorld(true); sim.renderer.render(sim.scene, cam); put(E, 'E', ID + ' ' + label);
      };
      look(0, 0, 'seat: ahead'); look(0, -0.75, 'seat: down at the controls'); look(0.9, -0.3, 'seat: left'); look(-0.9, -0.3, 'seat: right');
      sim.override = { pitch: 0.6, roll: 0.7, yaw: 0.4, throttle: 0.8, brake: 1 };
      await settle(0.8);
      const q1 = cam.quaternion.clone(); q0.copy(q1);
      look(0, -0.75, 'stick over: down'); look(0.6, -0.6, 'stick over: down left'); look(-0.6, -0.6, 'stick over: down right'); look(0, 0.5, 'seat: up');
      sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 1 };
      sheets['E-cockpit'] = E.c.toDataURL('image/jpeg', 0.88);
    }
    /* ---- in the air ---- */
    await sim.startMode('free', { ...(sim.freeOpts ? sim.freeOpts() : {}), ...calm, airborne: true });
    sim.rig.setMode('chase');
    sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0.6 };
    await settle(1.0); await waitSkin();
    const ac = sim.aircraft;
    if (ac.gearDown && ac.toggleGear) ac.toggleGear();
    await settle(6);
    f = frame();
    info.airGearDown = !!ac.gearDown;
    const C = newSheet(); orbit(f, -35, C, 'C'); sheets['C-air-below'] = C.c.toDataURL('image/jpeg', 0.86);
    if (!ac.gearDown && ac.toggleGear) ac.toggleGear();
    sim.rig.frozen = false; await settle(6);
    f = frame();
    const R1 = Math.max(f.size.x, f.size.z) * 0.5 / Math.tan(THREE.MathUtils.degToRad(17)) * FIT;
    view(f, f.centre.clone().add(new THREE.Vector3(0, -R1, 0)), f.centre); put(D, 'D', ID + ' straight underneath, gear down');
    view(f, f.centre.clone().add(new THREE.Vector3(0, R1, 0)), f.centre); put(D, 'D', ID + ' straight above');
    sheets['D-details'] = D.c.toDataURL('image/jpeg', 0.86);
  } catch (e) { if (e !== 0) info.error = String(e && e.stack || e).slice(0, 400); }
  if (LIV) sim.applySetting('liveries.' + ID, 'house');
  console.error = origError;
  if (sim.rig) sim.rig.frozen = false;
  cam.fov = keepFov; cam.near = keepNear; cam.far = keepFar; cam.up.set(0, 1, 0); cam.updateProjectionMatrix();
  sim.override = null;
  info.errors = errors.slice(0, 6);
  return JSON.stringify({ info, sheets, tiles: tilesOut });
`;

for (const id of list) for (const liv of liveries.length ? liveries : ['']) {
  const t0 = Date.now();
  const tag = liv ? `${tag0}-${liv}` : tag0;
  let res;
  try {
    res = JSON.parse(await page.eval(`const ID = ${JSON.stringify(id)}, LIV = ${JSON.stringify(liv)}, SHEETS = ${JSON.stringify(want)}, TAG = ${JSON.stringify(tag)}, WANT_TILES = ${tiles}, TIME = ${JSON.stringify(time)}, COND = ${JSON.stringify(cond)};` + SHOOT, 900));
  } catch (e) { console.log(`[turntable] ${id} FAILED ${String(e).slice(0, 200)}`); appendFileSync(`${outdir}/${tag}.jsonl`, JSON.stringify({ id, tag, error: String(e).slice(0, 300) }) + '\n'); continue; }
  for (const [name, data] of Object.entries(res.sheets)) writeFileSync(`${outdir}/${id}-${tag}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  for (const [name, data] of Object.entries(res.tiles)) writeFileSync(`${outdir}/${id}-${tag}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'));
  res.info.seconds = Math.round((Date.now() - t0) / 1000);
  appendFileSync(`${outdir}/${tag0}.jsonl`, JSON.stringify(res.info) + '\n');
  console.log(`[turntable] ${id} ${res.info.seconds}s ${res.info.error || ''} ${(res.info.errors || []).join(' | ')}`);
}
await page.close();
process.exit(0);
