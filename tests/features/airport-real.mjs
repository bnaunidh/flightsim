/**
 * Airports that look like airports (owner, 2026-11-27: the hub's terminal "is
 * a km-long plain glass box"; "make sure models arent shit").
 *
 *   node tests/features/airport-real.mjs
 *
 *   - the hub's terminal is a head house and two lower wings (world/apron.js
 *     from airport-layout.js terminalParts), each with its own obstacles: the
 *     air over a wing is free where the same height over the head is not; the
 *     head's front glass is still the first pane of 'terminal-glass', and
 *     shellCut still covers the whole shell (the walk-in reads both)
 *   - every other terminal is one part, the size the layout gives it
 *   - the dressing (world/airport-dress.js) is not in the first load: only its
 *     door imports it, and only with import()
 *   - on all 31 maps it adds at most DRESS_MAX_MESHES meshes and a bounded
 *     number of triangles, in the apron's own materials (so no light of its
 *     own: nothing that could flash), only its trim on Low, nothing on an air
 *     base, no building on a strip
 *   - none of its footprints is on a runway, a taxiway, an apron it does not
 *     belong to, another stand, a pad or a building, on any map or from any of
 *     the World Map's 16 fields; every equipment bay is inside its own stand
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }),
    body: { appendChild() {} },
    head: { appendChild() {} },
  };
}
if (typeof globalThis.window === 'undefined') globalThis.window = { addEventListener() {}, devicePixelRatio: 1 };

const SRC = new URL('../../src/', import.meta.url);
const src = SRC.href;
const THREE = await import(src + 'vendor/three.module.js');
const T = await import(src + 'world/terrain.js');
const { MAPS } = await import(src + 'world/maps.js');
const AP = await import(src + 'world/airport.js');
const APR = await import(src + 'world/apron.js');
const LAY = await import(src + 'world/airport-layout.js');
const D = await import(src + 'world/airport-dress.js');
const { PADS } = await import(src + 'world/pads.js');
const PV = await import(src + 'world/worldmap/preview.js');

const results = [];
const ok = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail) });
const hit = (a, b, m = 0) => a.x0 < b.x1 + m && a.x1 > b.x0 - m && a.z0 < b.z1 + m && a.z1 > b.z0 - m;
const inside = (a, b, m = 0) => a.x0 >= b.x0 - m && a.x1 <= b.x1 + m && a.z0 >= b.z0 - m && a.z1 <= b.z1 + m;
const tris = (g) => {
  let n = 0;
  g.traverse((o) => {
    if (o.isMesh) n += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  });
  return n;
};

function build(map, quality = 'high') {
  T.applyMap(map);
  AP.refreshRunways && AP.refreshRunways();
  APR.refreshApronElevation();
  const scene = new THREE.Scene();
  new AP.Airport(scene);
  const apron = new APR.Apron(scene, quality);
  return { scene, apron, lay: apron.lay };
}
function dress(apron, env = null) {
  const group = new THREE.Group();
  const job = D.dressAirport({ apron, roads: null }, group, env);
  for (let i = 0; i < 2000 && !job.pump(50); i++);
  return { group, job };
}

/* ------------------------------------------------------------------ */
/* The hub's massing                                                   */
/* ------------------------------------------------------------------ */
{
  const { apron, lay } = build('gateway');
  const Tm = lay.terminal;
  const P = apron.parts;
  const zMid = (Tm.rect.z0 + Tm.rect.z1) / 2;
  const head = P[0];
  const wings = P.slice(1);
  ok('hub: the terminal is a head house and two wings, the head first', P.length === 3 && head.head && wings.every((w) => !w.head), P.map((p) => `${p.head ? 'head' : 'wing'} ${p.w.toFixed(0)} x ${p.H}`).join(', '));
  ok('hub: the head is full height round the middle, the wings lower and the rest of the length',
    head.H === Tm.H && Math.abs(head.cx - (Tm.rect.x0 + Tm.rect.x1) / 2) < 0.01 && Math.abs(head.w - 2 * LAY.HEAD_HALF) < 0.01 && wings.every((w) => w.H <= Tm.H * 0.62 && w.H >= 12) &&
      Math.abs(Math.min(...wings.map((w) => w.x0)) - Tm.rect.x0) < 0.01 && Math.abs(Math.max(...wings.map((w) => w.x1)) - Tm.rect.x1) < 0.01,
    `head ${head.H} m, wings ${wings.map((w) => w.H).join('/')} m`);
  // 8 m over a wing's eaves: free air there, inside the head house at the same height.
  const y = lay.elev + wings[0].H + 8;
  const over = wings.map((w) => T.obstacleAt(w.cx, y, zMid));
  ok('hub: 8 m over a wing is free air, the same height over the head is not', over.every((o) => !o) && !!T.obstacleAt(head.cx, y, zMid), `${y - lay.elev} m up`);
  ok('hub: each part is solid from the ground to its own roof', P.every((p) => !!T.obstacleAt(p.cx, lay.elev + p.H - 1, zMid) && !!T.obstacleAt(p.cx, lay.elev + 2, zMid)) && !T.obstacleAt(head.cx, lay.elev + head.H + 14, zMid));
  const glass = apron.group.getObjectByName('terminal-glass');
  const gp = glass.geometry.attributes.position;
  let x0 = Infinity;
  let x1 = -Infinity;
  let zs = new Set();
  for (let i = 0; i < 6; i++) {
    x0 = Math.min(x0, gp.getX(i));
    x1 = Math.max(x1, gp.getX(i));
    zs.add(gp.getZ(i).toFixed(2));
  }
  const zFront = lay.frame.z(Tm.front);
  ok('hub: the first pane of terminal-glass is the head house\'s front', Math.abs(x0 - head.x0) < 0.5 && Math.abs(x1 - head.x1) < 0.5 && zs.size === 1 && Math.abs(+[...zs][0] - zFront) < 0.3, `${x0.toFixed(1)}..${x1.toFixed(1)}`);
  const walls = apron.group.getObjectByName('terminal-walls');
  const cut = apron.shellCut;
  ok('hub: shellCut covers the whole shell: every wall, and both spandrel bands of every part',
    !!cut && cut.wall[0] === 0 && cut.wall[1] === walls.geometry.attributes.position.count && cut.vc.length === 2 && cut.vc.every(([a, b]) => b - a >= 3 * 36),
    cut ? `walls ${cut.wall.join('-')}, bands ${cut.vc.map((c) => c[1] - c[0]).join('/')} vertices` : 'none');
  // The glass has the head's ends above the wings: panes facing along x at the head's two ends, wholly above the wings' roofs.
  const gn = glass.geometry.attributes.normal;
  let gables = 0;
  for (let i = 0; i < gp.count; i += 6) {
    if (Math.abs(gn.getX(i)) < 0.99) continue;
    let lo = Infinity;
    for (let k = 0; k < 6; k++) lo = Math.min(lo, gp.getY(i + k));
    if (lo > lay.elev + wings[0].H && (Math.abs(gp.getX(i) - head.x0) < 0.5 || Math.abs(gp.getX(i) - head.x1) < 0.5)) gables++;
  }
  ok('hub: the head\'s ends are glazed above the wings', gables === 2, `${gables}`);
  const roof = apron.group.getObjectByName('terminal-roof');
  const rb = new THREE.Box3().setFromObject(roof);
  ok('hub: a roof over every part, the vault on the head only', apron.roofs.length === 3 && apron.roofs.filter((r) => r.rise > 0).length === 1 && apron.roofs[0].head && rb.min.x < Tm.rect.x0 - 2.5 && rb.max.x > Tm.rect.x1 + 2.5 && rb.max.y > lay.elev + Tm.H + 3,
    `rises ${apron.roofs.map((r) => r.rise.toFixed(1)).join('/')}`);
}

/* ------------------------------------------------------------------ */
/* Every map                                                           */
/* ------------------------------------------------------------------ */
const faults = { parts: [], meshes: [], tris: [], mats: [], lights: [], low: [], foot: [], bays: [], cls: [] };
const seen = { hub: 0, regional: 0, strip: 0, military: 0, bays: 0, hatches: 0, buildings: 0, small: 0 };
let maxTris = 0;
let maxLow = 0;
const footprintFaults = (lay, plan, tag, extra = []) => {
  const stands = D.allStands(lay);
  const hard = [
    ...(lay.runways || []).map((r) => ['runway', r]),
    ...(lay.taxiways || []).map((t) => ['taxiway', t.rect]),
    ...[...(lay.links || []), ...(lay.connectors || [])].map((t) => ['taxiway', t.rect]),
    ...(lay.buildings || []).map((b) => ['building', b.rect]),
    ...stands.map((s) => ['stand', s.box]),
    ...[lay.apron, ...(lay.aprons || [])].filter(Boolean).map((a) => ['apron', a.rect]),
    ...(lay.aprons || []).filter((a) => a.shed).map((a) => ['building', a.shed.rect]),
    ...extra.map((e) => ['extra', e]),
  ].filter(([, r]) => r);
  const out = [];
  for (const b of plan.buildings) {
    for (const [kind, r] of hard) if (hit(b, r)) out.push(`${tag}: ${b.kind} on a ${kind}`);
    for (const p of PADS) if (p.pos.x > b.x0 - 20 && p.pos.x < b.x1 + 20 && p.pos.z > b.z0 - 20 && p.pos.z < b.z1 + 20) out.push(`${tag}: ${b.kind} on a pad`);
    for (const e of lay.rapidExits || []) for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]) if (LAY.onRapidExit(e, lay.frame, x, z, 2)) out.push(`${tag}: ${b.kind} on a rapid exit`);
    for (const o of plan.buildings) if (o !== b && hit(b, o)) out.push(`${tag}: ${b.kind} on ${o.kind}`);
  }
  for (const s of plan.small) {
    const q = { x0: s.x - 2.2, x1: s.x + 2.2, z0: s.z - 2.2, z1: s.z + 2.2 };
    for (const [kind, r] of hard) if (kind !== 'apron' && hit(q, r, -0.5)) out.push(`${tag}: ${s.kind} on a ${kind}`);
    if (s.kind !== 'pump' && LAY.pavedIn(lay, s.x, s.z)) out.push(`${tag}: ${s.kind} on the paving`);
    for (const p of PADS) if (Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < (p.r || 11) + 4) out.push(`${tag}: ${s.kind} on a pad`);
  }
  for (const b of plan.bays) {
    const own = stands.find((s) => s.id === b.stand && inside(b, s.box, 1.2));
    if (!own) out.push(`${tag}: a bay is not inside its stand ${b.stand}`);
    if (stands.some((s) => s !== own && s.box && hit(b, s.box, -0.05))) out.push(`${tag}: a bay of ${b.stand} is on another stand`);
    // Clear of the aeroplane it serves: outboard of the fuel bowser.
    if (own && Math.min(Math.abs(b.x0 - own.x), Math.abs(b.x1 - own.x)) < 16) out.push(`${tag}: a bay ${Math.min(Math.abs(b.x0 - own.x), Math.abs(b.x1 - own.x)).toFixed(1)} m from the centre line of ${b.stand}`);
  }
  const aprons = [lay.apron, ...(lay.aprons || [])].filter(Boolean).map((a) => a.rect);
  for (const h of [...plan.hatches, ...plan.bays]) if (!aprons.some((a) => inside(h, a, 0.3))) out.push(`${tag}: paint off the apron`);
  for (const t of plan.ties) if (!aprons.some((a) => t.x > a.x0 && t.x < a.x1 && t.z > a.z0 && t.z < a.z1)) out.push(`${tag}: a tie-down off the apron`);
  return out;
};

for (const m of MAPS) {
  const { apron, lay } = build(m);
  const kind = lay.military ? 'military' : lay.shape === 'strip' ? 'strip' : lay.cls === 'hub' ? 'hub' : 'regional';
  seen[kind]++;
  const P = apron.parts || [];
  const Tm = lay.terminal;
  if (Tm && kind !== 'hub') {
    const p = P[0];
    if (P.length !== 1 || Math.abs(p.x0 - Tm.rect.x0) > 0.01 || Math.abs(p.x1 - Tm.rect.x1) > 0.01 || p.H !== Tm.H) faults.parts.push(`${m.id}: ${P.length} parts`);
    if (Tm.u1 - Tm.u0 >= LAY.TERMINAL_LONG) faults.parts.push(`${m.id}: a long terminal that is not a hub`);
  }
  const own = new Set(Object.values(apron.mats));
  const { group, job } = dress(apron);
  const n = tris(group);
  maxTris = Math.max(maxTris, n);
  if (!job.ready) faults.meshes.push(`${m.id}: never finished`);
  if (job.meshes > D.DRESS_MAX_MESHES || group.children.length !== job.meshes) faults.meshes.push(`${m.id}: ${group.children.length} meshes`);
  if (n > 26000) faults.tris.push(`${m.id}: ${n} triangles`);
  group.traverse((o) => {
    if (o === group) return;
    if (!o.isMesh || o.isInstancedMesh || o.isPoints || o.isLight) faults.lights.push(`${m.id}: a ${o.type}`);
    else if (!own.has(o.material)) faults.mats.push(`${m.id}: ${o.name} has a material of its own`);
    else if (o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender) faults.lights.push(`${m.id}: ${o.name} does something per frame`);
  });
  const plan = job.plan;
  if (kind === 'military' && (group.children.length || plan.bays.length || plan.buildings.length || plan.small.length)) faults.cls.push(`${m.id}: an air base is dressed`);
  if (kind === 'strip' && (plan.buildings.length || plan.bays.length || plan.hatches.length || group.getObjectByName('dress-trim'))) faults.cls.push(`${m.id}: a strip has a hub's things`);
  if (kind !== 'strip' && plan.small.length) faults.cls.push(`${m.id}: a strip's things on a ${kind}`);
  if (kind === 'regional' && plan.buildings.length) faults.cls.push(`${m.id}: a hub's buildings on a regional field`);
  if ((kind === 'hub' || kind === 'regional') && (!group.getObjectByName('dress-trim') || plan.bays.length < 2 || plan.hatches.length !== lay.stands.filter((s) => s.bridge).length)) faults.cls.push(`${m.id}: ${plan.bays.length} bays, ${plan.hatches.length} hatches`);
  seen.bays += plan.bays.length;
  seen.hatches += plan.hatches.length;
  seen.buildings += plan.buildings.length;
  seen.small += plan.small.length;
  // The plan the world drew is the plan the pure function gives with the same surroundings.
  faults.foot.push(...footprintFaults(lay, plan, m.id));
  // Each building is an obstacle now.
  for (const b of plan.buildings) if (!T.obstacleAt((b.x0 + b.x1) / 2, lay.elev + 3, (b.z0 + b.z1) / 2)) faults.foot.push(`${m.id}: ${b.kind} is not solid`);

  // Low: the trim only.
  const lo = build(m, 'low');
  const dl = dress(lo.apron);
  maxLow = Math.max(maxLow, tris(dl.group));
  if (dl.group.children.some((c) => c.name !== 'dress-trim') || dl.job.plan) faults.low.push(`${m.id}: ${dl.group.children.map((c) => c.name).join(', ')}`);
}
const say = (k, fallback) => faults[k].slice(0, 4).join('; ') || fallback;
ok('every other terminal is one part, the size the layout gives it', faults.parts.length === 0, say('parts', `${seen.regional} regional and compact, ${seen.strip} strips, ${seen.military} air bases`));
ok(`the dressing is at most ${D.DRESS_MAX_MESHES} meshes on every map`, faults.meshes.length === 0, say('meshes', `${MAPS.length} maps`));
ok('and a bounded number of triangles', faults.tris.length === 0, say('tris', `${maxTris} at most`));
ok('in the apron\'s own materials', faults.mats.length === 0, say('mats', 'vc, paint, wall'));
ok('with no light, no points and nothing per frame: nothing of it can flash', faults.lights.length === 0, say('lights', 'meshes only'));
ok('each field to its size: nothing on an air base, no building or bay on a strip, a strip\'s small things nowhere else', faults.cls.length === 0, say('cls', `${seen.bays} bays, ${seen.hatches} hatches, ${seen.buildings} buildings, ${seen.small} small things`));
ok('the hub gets its multi-storey, its offices and a GA terminal', seen.buildings === 3 && seen.hub === 1, `${seen.buildings}`);
ok('Low gets the terminal\'s trim and nothing else', faults.low.length === 0, say('low', `${maxLow} triangles at most`));
ok('no footprint is on a runway, a taxiway, another stand, a pad or a building; every bay is inside its own stand, clear of the aeroplane; all paint is on an apron', faults.foot.length === 0, say('foot', `${MAPS.length} maps`));

/* ------------------------------------------------------------------ */
/* The World Map's fields                                              */
/* ------------------------------------------------------------------ */
{
  const def = PV.previewDef();
  const bad = [];
  let n = 0;
  let things = 0;
  const built = [];
  for (const a of PV.PREVIEW.airports) {
    PV.setDeparture(a.id);
    T.applyMap(def);
    AP.refreshRunways && AP.refreshRunways();
    const lay = LAY.airportLayout();
    const extras = (a.extras || []).filter((e) => Number.isFinite(e.x0)).map((e) => ({ x0: a.x + e.x0, x1: a.x + e.x1, z0: a.z + e.z0, z1: a.z + e.z1, y0: a.elev, kind: e.kind }));
    const plan = D.dressPlan(lay, { height: T.heightAt, pads: PADS, obstacles: extras, skip: new Set((a.extras || []).map((e) => e.kind)) });
    bad.push(...footprintFaults(lay, plan, a.code, extras));
    for (const b of plan.buildings) if ((a.extras || []).some((e) => e.kind === b.kind)) bad.push(`${a.code}: a second ${b.kind}`);
    if (plan.buildings.length) built.push(`${a.code} ${plan.buildings.map((b) => b.kind).join('+')}`);
    for (const b of plan.buildings) for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1]]) if (Math.abs(T.heightAt(x, z) - lay.elev) > 1.2) bad.push(`${a.code}: ${b.kind} off level ground`);
    n++;
    things += plan.bays.length + plan.buildings.length + plan.small.length;
  }
  T.applyMap('kestrel');
  ok('from each of the World Map\'s fields the same holds, and nothing a persona already has is doubled', n === 16 && bad.length === 0, bad.slice(0, 4).join('; ') || `${n} fields, ${things} things; ${built.join(', ')}`);
}

/* ------------------------------------------------------------------ */
/* Not in the first load                                               */
/* ------------------------------------------------------------------ */
{
  const walk = (dir, out = []) => {
    for (const f of readdirSync(dir)) {
      const p = dir + '/' + f;
      if (statSync(p).isDirectory()) {
        if (f !== 'vendor') walk(p, out);
      } else if (f.endsWith('.js')) out.push(p);
    }
    return out;
  };
  const root = fileURLToPath(SRC).replace(/\/$/, '');
  const stat = [];
  const dyn = [];
  for (const p of walk(root)) {
    const s = readFileSync(p, 'utf8');
    if (/from\s+['"][^'"]*airport-dress\.js['"]/.test(s)) stat.push(p.slice(root.length + 1));
    if (/import\(\s*['"][^'"]*airport-dress\.js['"]\s*\)/.test(s)) dyn.push(p.slice(root.length + 1));
  }
  ok('nothing imports the dressing but its door, and that with import()', stat.length === 0 && dyn.length === 1 && dyn[0] === 'features/airport-real.js', `static: ${stat.join(', ') || 'none'}; lazy: ${dyn.join(', ')}`);
  const door = readFileSync(root + '/features/airport-real.js', 'utf8');
  ok('the door fetches it from update(), after the world is built, not from buildWorld()', /update\(sim, dt\)[\s\S]*import\(/.test(door) && !/buildWorld\([^)]*\)\s*\{[^}]*import\(/.test(door));
  ok('the door is registered', readFileSync(root + '/features/index.js', 'utf8').includes("import './airport-real.js';"));
}

/* The missions' "runway 09" reads 09L where the runway has a parallel, and is left alone everywhere else. */
{
  const L = await import('../../src/world/airport-layout.js');
  const T = await import('../../src/world/terrain.js');
  const say = (map) => { T.applyMap(map); return L.runwayText('Take off from runway 09, land on RWY 27'); };
  const hub = say('gateway');
  const reg = say('kestrel');
  const door = (await import('node:fs')).readFileSync(new URL('../../src/features/airport-real.js', import.meta.url), 'utf8');
  const ok2 = (name, pass, detail = '') => results.push({ name, pass: !!pass, detail: String(detail) });
  ok2('runway words: 09L/27R at the hub, untouched at Kestrel', /runway 09L, land on RWY 27R/.test(hub) && reg === 'Take off from runway 09, land on RWY 27', `${hub} | ${reg}`);
  ok2('runway words: the HUD objective and notices go through runwayText', /'setObjective', 'notify'/.test(door) && /runwayText\(v\)/.test(door));
}
const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  — ' + r.detail : ''}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
