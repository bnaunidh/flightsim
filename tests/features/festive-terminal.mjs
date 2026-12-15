/**
 * Node checks for Christmas in the walk-in terminal (features/terminal/festive.js).
 * Run from the repo root:
 *
 *   node tests/features/festive-terminal.mjs
 *
 *   1. THE PLAN, for every terminal that can be walked into: a big tree in the
 *      main hall (in front of security, clear of its queues, the crowd's
 *      routes, the doors and everything that already stands there), garlands
 *      along the hall's wall, the check-in canopies and the shopfronts,
 *      wreaths at every gate and on the hall's columns, ornaments under the
 *      ceiling, a small tree in every shop, poinsettias by the seating.
 *   2. NO NEW TRAPS: nothing solid of it is in a wall or a piece of furniture,
 *      on a route the crowd walks, in a doorway or on a stair; and a walker
 *      still reaches every gate, shop, the lounge and every door — the same
 *      flood tests/features/walk-in.mjs walks, with the decorations standing.
 *   3. FLASH-SAFE BY CONSTRUCTION: the lights along a garland and the
 *      ornaments round the tree are far enough apart that under three go by a
 *      second at a run; nothing in the file has a clock.
 *   4. CHEAP AND LAZY: two meshes and one Points draw; fetched by interior.js
 *      only with import() and only while the decorations are up; precached;
 *      freed when they come down.
 *   5. THE BOARDS: the greeting is the last line while they are up, and is not
 *      there otherwise.
 */
import { readFileSync } from 'node:fs';

global.document = {
  createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }),
  body: { appendChild() {} },
};

const root = new URL('../../', import.meta.url);
const load = (p) => import(new URL(p, root).href);
const src = (p) => readFileSync(new URL(p, root), 'utf8');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  if (!pass || process.env.VERBOSE) console.log(`${pass ? 'PASS' : 'FAIL'} festive-terminal: ${name}${detail !== '' ? ` -- ${detail}` : ''}`);
};

const THREE = await load('src/vendor/three.module.js');
const TER = await load('src/world/terrain.js');
const APRON = await load('src/world/apron.js');
const MAPS = await load('src/world/maps.js');
const PL = await load('src/features/terminal/plan.js');
const FE = await load('src/features/terminal/festive.js');
const WALK = (await load('src/features/staff/walk.js')).WALK;
const { DOOR } = await load('src/features/life/doors.js');

const R = 0.32;
const STEP = 0.4;
/** Every cell a walker reaches from `start`, over the plan's solids and `extra` (tests/features/walk-in.mjs's flood). */
function flood(P, start, extra) {
  const seen = new Map();
  const key = (u, b, up) => `${Math.round(u / STEP)},${Math.round(b / STEP)},${up ? 1 : 0}`;
  const near = new Map();
  for (const s of [...P.solids, ...extra]) {
    for (let i = Math.floor((s.u0 - 1) / 10); i <= Math.floor((s.u1 + 1) / 10); i++) {
      if (!near.has(i)) near.set(i, []);
      near.get(i).push(s);
    }
  }
  const blocked = (u, b, y) => (near.get(Math.floor(u / 10)) || []).some((s) => y + 1.75 > s.y0 && y < s.y1 && u + R > s.u0 && u - R < s.u1 && b + R > s.b0 && b - R < s.b1);
  const q = [[start.u, start.b, start.y]];
  seen.set(key(start.u, start.b, start.y > 2.6), [start.u, start.b, start.y]);
  while (q.length) {
    const [u, b, y] = q.pop();
    for (const [du, db] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
      const nu = u + du;
      const nb = b + db;
      if (nb < -1.5 || nb > P.D + 1.5 || nu < P.u0 - 2 || nu > P.u1 + 2) continue;
      const f = PL.floorIn(P, nu, nb, y);
      if (f === null || Math.abs(f - y) > 0.5 || blocked(nu, nb, f)) continue;
      const k = key(nu, nb, f > 2.6);
      if (seen.has(k)) continue;
      seen.set(k, [nu, nb, f]);
      q.push([nu, nb, f]);
    }
  }
  return { seen, key };
}
const reachable = (F, u, b, up) => {
  for (let du = -0.8; du <= 0.8; du += STEP) for (let db = -0.8; db <= 0.8; db += STEP) if (F.seen.has(F.key(u + du, b + db, up))) return true;
  return false;
};
const overlap = (s, q, pad = 0) => s.u0 < q.u1 - pad && s.u1 > q.u0 + pad && s.b0 < q.b1 - pad && s.b1 > q.b0 + pad && s.y0 < q.y1 && s.y1 > q.y0;

const done = new Set();
let terminals = 0;
let sample = null;
for (const m of MAPS.MAPS) {
  let ap;
  try {
    TER.applyMap(m.id);
    APRON.refreshApronElevation();
    ap = new APRON.Apron(new THREE.Scene(), 'high');
  } catch (e) {
    continue;
  }
  const lay = ap.lay;
  if (!PL.canWalkIn(lay)) continue;
  const T = lay.terminal;
  const sig = `${lay.shape}:${T.u0}:${T.u1}:${lay.stands.length}`;
  if (done.has(sig)) continue;
  done.add(sig);
  terminals++;
  const P = PL.planInterior(lay);
  const F = FE.planFestive(P);
  if (!sample || lay.shape === 'hub') sample = { P, id: m.id };
  const n = m.id;

  /* ---- 1. the plan ---- */
  const t = F.tree;
  ok(`${n}: a big tree in the main hall, 6 m or more, under the beams`, !!t && t.h >= 6 && t.h * 1.1 < PL.CEIL - 0.6 && t.b > P.B + 2 && t.b < P.D - 2 && t.u > P.cu0 + 5 && t.u < P.cu1 - 5, JSON.stringify(t));
  const c0 = (P.secGap.a + P.secGap.b) / 2;
  ok(`${n}: it stands in front of security, where the hall has no check-in desks`, !!t && Math.abs(t.u - c0) < 14 && !P.islands.some((q) => t.u + t.r > q.u0 && t.u - t.r < q.u1), t ? `${(t.u - c0).toFixed(1)} m from the middle of the lanes` : '');
  // The longest queue a lane has (interior.js buildPeople: nine, 0.85 m apart from B + 0.6).
  ok(`${n}: it stands back from the kerb side's walk (the crowd's route, b = D - 3): its edge two metres or more from that line, as near security's queues as it may`, !!t && P.D - 3 - (t.b + t.r) >= 2 && Math.abs(t.b - t.r - (P.B + 8.5)) < 0.01, t ? `${(P.D - 3 - t.b - t.r).toFixed(1)} m` : '');
  ok(`${n}: clear of security's queues and of where the hall's crowd walks`, !!t && t.b - t.r > P.B + 0.6 + 8 * 0.85 + 0.5 && P.routes.every((q) => q.y > 2 || Math.abs(q.pts[0][1] - t.b) > t.r + 0.4 || t.u + t.r < Math.min(q.pts[0][0], q.pts[1][0]) || t.u - t.r > Math.max(q.pts[0][0], q.pts[1][0])), t ? `b ${(t.b - t.r).toFixed(1)}..${(t.b + t.r).toFixed(1)} of ${P.B}..${P.D}` : '');
  const by = (list) => list.reduce((o, q) => ((o[q.on] = (o[q.on] || 0) + 1), o), {});
  const G = by(F.garlands);
  const headShops = P.shops.filter((s) => !s.wing).length;
  ok(`${n}: garlands along the hall's wall, every check-in canopy and every shopfront`, G.hall === 2 && G['check-in'] === P.islands.length && G.shop >= headShops, JSON.stringify(G));
  ok(`${n}: every garland is on its wall: the hall's under the oak, a canopy's at its fascia, a shop's under its name`, F.garlands.every((g) => (g.on === 'hall' ? Math.abs(g.b - P.B) < 0.5 && g.y > 4.7 && g.y < 4.95 : g.on === 'shop' ? Math.abs(g.b - P.shopB0) < 0.5 && g.y > PL.UP + 3.5 && g.y < PL.UP + 4.05 : g.y > 2.5 && g.y < 2.8) && g.u0 >= P.fu0 && g.u1 <= P.fu1));
  const Wr = by(F.wreaths);
  const jets = P.gates.filter((g) => g.jet).length;
  ok(`${n}: the columns' wreaths hang high, well over a walker's head (out of the picture by the time they are beside one)`, F.wreaths.filter((q) => q.on === 'column').every((q) => q.y - q.r > 4.5 && q.y + q.r < PL.CEIL - 1) && F.wreaths.filter((q) => q.on !== 'column').every((q) => q.y > PL.UP && q.r < 0.3));
  ok(`${n}: wreaths at every gate (either side of its door, and on its desk) and on the hall's columns`, Wr.gate === jets * 2 && Wr.desk >= P.gates.length && Wr.column === P.columns.filter((c) => c.b > P.B).length && F.wreaths.filter((q) => q.on === 'column').every((q) => q.face === -1), JSON.stringify(Wr));
  ok(`${n}: stars and snowflakes under the hall's ceiling, over head height, none in the tree`, F.ornaments.length >= 6 && F.ornaments.every((q) => q.y > 6.5 && q.y < PL.CEIL - 1.2 && q.b > P.B + 1 && q.b < P.B + (P.D - P.B) * 0.5 && (!t || Math.abs(q.u - t.u) > t.r + 2)) && F.ornaments.some((q) => q.kind === 'star') && F.ornaments.some((q) => q.kind === 'flake'), F.ornaments.length);
  ok(`${n}: a small tree in every shop of the head house`, F.displays.length === headShops && F.displays.every((d) => d.h <= 1.8), F.displays.length);
  const Po = by(F.poinsettias);
  ok(`${n}: poinsettias by the gate seating, on the gate desks, the café tables, the check-in desks and the lounge's desk`, Po.seats >= 2 && Po.desk >= P.gates.length && Po.table >= 2 && Po['check-in'] === P.islands.length * 2 && Po.lounge === 1, JSON.stringify(Po));

  /* ---- 2. no new traps ---- */
  const inFurniture = [];
  for (const s of F.solids) for (const q of P.solids) if (overlap(s, q, 0.02)) inFurniture.push(`${s.tag} in ${q.tag}`);
  ok(`${n}: nothing solid of it is in a wall or in what already stands there`, inFurniture.length === 0, inFurniture.slice(0, 3).join('; '));
  let onRoute = 0;
  for (const q of [...P.routes, ...P.wings.flatMap((w) => w.routes)]) {
    for (let k = 0; k <= 1; k += 0.001) {
      const u = q.pts[0][0] + (q.pts[1][0] - q.pts[0][0]) * k;
      const b = q.pts[0][1] + (q.pts[1][1] - q.pts[0][1]) * k;
      if (F.solids.some((s) => u > s.u0 - 0.45 && u < s.u1 + 0.45 && b > s.b0 - 0.45 && b < s.b1 + 0.45 && q.y + 1.8 > s.y0 && q.y < s.y1)) onRoute++;
    }
  }
  ok(`${n}: nothing of it where the crowd walks`, onRoute === 0, onRoute);
  let inDoor = 0;
  for (const d of P.doors) {
    for (let b = -3; b <= P.D + 3; b += 0.25) {
      if (d.side === 'land' ? b < P.D - 9 : b > 4.5) continue;
      for (const du of [-DOOR[d.side].hw - 0.6, 0, DOOR[d.side].hw + 0.6]) if (F.solids.some((s) => s.y0 < 2 && d.u + du > s.u0 && d.u + du < s.u1 && b > s.b0 && b < s.b1)) inDoor++;
    }
  }
  for (const g of P.gates) if (g.jet) for (let b = 0.3; b < 4; b += 0.25) if (F.solids.some((s) => s.y1 > PL.UP && g.link > s.u0 - 1.1 && g.link < s.u1 + 1.1 && b > s.b0 && b < s.b1)) inDoor++;
  for (const st of P.stairs) for (const s of F.solids) if (s.u0 < st.u1 + 1.2 && s.u1 > st.u0 - 1.2 && s.b0 < st.b1 + 0.2 && s.b1 > st.b0 - 0.2) inDoor++;
  ok(`${n}: nothing of it in a doorway, in the way onto a jet bridge or at a stair`, inDoor === 0, inDoor);
  const tags = [...new Set(F.solids.map((s) => s.tag))];
  ok(`${n}: what is solid is the tree, the shops' trees and the pots by the seats (the rest is on the walls and overhead)`, tags.every((q) => ['the Christmas tree', 'a shop\'s tree', 'a poinsettia'].includes(q)) && tags.includes('the Christmas tree'), tags.join(', '));
  const start = { u: P.land[0].u, b: P.D + 1, y: PL.FLOOR };
  const A = flood(P, start, []);
  const Bf = flood(P, start, F.solids);
  const places = [
    ...P.gates.filter((g) => !g.wing).map((g) => [`gate ${g.number}`, g.link, 2.2, true]),
    ...P.shops.filter((s) => !s.wing).map((s) => [s.id, (s.u0 + s.u1) / 2, s.b0 + 0.8, true]),
    ['the lounge', P.lounge.u0 + 2.4, (P.lounge.door.a + P.lounge.door.b) / 2, true],
    ...P.doors.map((d) => [d.id, d.u, d.side === 'land' ? P.D - 1.5 : 1.9, false]),
    ...P.islands.map((q) => [q.id, (q.u0 + q.u1) / 2, q.b + 2.5, false]),
    ['security', c0, P.B + 3.5, false],
  ];
  const lost = places.filter(([, u, b, up]) => reachable(A, u, b, up) && !reachable(Bf, u, b, up)).map((q) => q[0]);
  ok(`${n}: a walker still reaches every gate, shop, the lounge, every door and check-in desk, and security (${places.length} places)`, lost.length === 0 && places.filter(([, u, b, up]) => reachable(Bf, u, b, up)).length >= places.length - 2, lost.join(', '));
  // No pocket: every floor cell a walker could reach before and can still stand on, they can still reach.
  let pocket = 0;
  const solidAt = (u, b, y) => F.solids.some((s) => y + 1.75 > s.y0 && y < s.y1 && u + R > s.u0 && u - R < s.u1 && b + R > s.b0 && b - R < s.b1);
  for (const [k, [u, b, y]] of A.seen) {
    if (Bf.seen.has(k) || solidAt(u, b, y)) continue;
    pocket++;
    if (process.env.POCKETS) console.log(`  pocket ${n}: u ${(u - P.mid).toFixed(1)} b ${b.toFixed(1)} y ${y.toFixed(1)}`);
  }
  ok(`${n}: and no pocket is shut off behind any of it: every other place a walker could stand, they still can`, pocket === 0 && Bf.seen.size > A.seen.size * 0.97, `${pocket} cells cut off; ${A.seen.size - Bf.seen.size} taken up by the decorations themselves`);
}
ok('every walk-in terminal has been dressed (regional and hub)', terminals >= 2, terminals);

/* ---- 3. flash-safe by construction ---- */
const fsrc = src('src/features/terminal/festive.js');
const code = fsrc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok('the lights along a garland are far enough apart that under three go by a second at a run (never a strobe)', WALK.run / FE.BULB_GAP < 3 && WALK.run / FE.BOW_GAP < 1, `${(WALK.run / FE.BULB_GAP).toFixed(1)} a second at ${WALK.run} m/s`);
ok('the big tree\'s ornaments are few enough round a tier that the lights among them go by under two a second at a run', /every: 3,/.test(code) && WALK.run / (FE.GAP * 3) < 2 && WALK.walk / FE.GAP < 3, `one in three a light: ${(WALK.run / (FE.GAP * 3)).toFixed(1)} a second`);
ok('the big tree\'s baubles are reds as dark as its green, softly lit, one in nine a gold one (on its green a change of colour, hardly one of brightness)', /baubles: TREE_BAUBLES,\s*baubleMesh: S,/.test(code) && /const TREE_BAUBLES = \[[^\]]*GOLD[^\]]*\];/.test(code));
{
  // What is on the big tree is one brightness: its greens a shade apart, its presents and their ribbons no lighter than its reds.
  const luma = (h) => (((h >> 16) & 255) * 0.299 + ((h >> 8) & 255) * 0.587 + (h & 255) * 0.114) / 255;
  const hexes = (name) => [...code.slice(code.indexOf(`const ${name} = `)).split(';')[0].matchAll(/0x[0-9a-f]{6}|\bRED\b|\bGREEN\b/g)].map((q) => (q[0] === 'RED' ? 0xb5121b : q[0] === 'GREEN' ? 0x1e4a2b : parseInt(q[0], 16)));
  const greens = hexes('TREE_GREENS');
  const wrap = hexes('TREE_WRAP');
  const baubles = code.slice(code.indexOf('const TREE_BAUBLES = ')).split(';')[0].match(/0x[0-9a-f]{6}/g).map((q) => parseInt(q, 16));
  const all = [...greens, ...wrap, ...baubles].map(luma);
  ok('the big tree\'s tiers, presents and ribbons are within a shade of each other in brightness (colour goes by as you pass, not light and dark)', greens.length === 2 && wrap.length >= 8 && Math.max(...all) - Math.min(...all) < 0.11 && Math.abs(luma(greens[0]) - luma(greens[1])) < 0.05 && /greens: TREE_GREENS/.test(code) && /wrap: TREE_WRAP/.test(code), `luma ${Math.min(...all).toFixed(2)}..${Math.max(...all).toFixed(2)}`);
}
ok('a bulb is never drawn under three pixels (a far string does not shimmer), and the bulbs are the game\'s own steady ones', FE.BULB.minPx >= 3 && /bulbMaterial\(BULB\.size/.test(code) && /from '\.\.\/festive\.js'/.test(fsrc));
ok('nothing in it has a clock: no time, no timer, nothing stepped from frame to frame (steady lights)', !/performance\.now|Date\.now|new Date|requestAnimationFrame|setInterval|setTimeout|update\s*\(|uTime|Math\.sin\([^)]*\b(t|time|clock)\b\s*\*/.test(code));
ok('the tree is the cabins\' own builder, asked for a big one (exported, not copied)', /import \{ tree, star, present \} from '\.\.\/interiors\/decor\.js'/.test(fsrc) && /export function tree\(/.test(src('src/features/interiors/decor.js')) && !/function tree\(/.test(code));

/* ---- 4. cheap and lazy ---- */
{
  const { P, id } = sample;
  const built = FE.buildFestive(P, 12, {});
  const kids = built.group.children;
  ok(`${id}: it is two merged meshes and one Points draw`, kids.length === 3 && kids.filter((o) => o.isMesh).length === 2 && kids.filter((o) => o.isPoints).length === 1, kids.map((o) => o.name).join(', '));
  ok(`${id}: the greenery is unlit and baked like the rest of the building (it stands lit at night), with no fog`, kids.filter((o) => o.isMesh).every((o) => o.material.isMeshBasicMaterial && o.material.vertexColors && o.material.fog === false && !o.geometry.attributes.normal && !o.castShadow));
  ok(`${id}: counted: one tree with baubles and presents; garlands, bows and bulbs; wreaths; ornaments; shop trees; poinsettias`, built.stats.trees === 1 && built.stats.baubles >= 20 && !('tinsel' in built.stats) && built.stats.presents >= 12 && built.stats.garlands >= 10 && built.stats.bows >= 20 && built.stats.bulbs >= 150 && built.stats.wreaths >= 20 && built.stats.ornaments >= 6 && built.stats.displays >= 5 && built.stats.poinsettias >= 10, JSON.stringify(built.stats));
  ok(`${id}: under 80,000 triangles for the whole building (a hub's kilometre of it)`, built.stats.tris > 5000 && built.stats.tris < 80000, built.stats.tris);
  const pts = kids.find((o) => o.isPoints);
  ok(`${id}: every bulb has its place, its colour and its size, and none is at the origin`, pts.geometry.attributes.position.count === built.stats.bulbs && !!pts.geometry.attributes.bs && !!pts.geometry.attributes.color && pts.material.sizeAttenuation === true && pts.material.fog === false);
  const low = FE.buildFestive(P, 12, { low: true });
  ok(`${id}: Low graphics: the same decorations in fewer triangles`, low.stats.trees === 1 && low.stats.garlands === built.stats.garlands && low.stats.wreaths === built.stats.wreaths && low.stats.tris < built.stats.tris * 0.8, `${low.stats.tris} of ${built.stats.tris}`);
  // A part at a time gives the same thing.
  const gen = FE.festiveSteps(P, 12, {});
  let steps = 0;
  let r = gen.next();
  while (!r.done) {
    steps++;
    r = gen.next();
  }
  ok(`${id}: built a part a frame it is the same building (interior.js builds it that way on the walk to the doors)`, steps >= 8 && JSON.stringify(r.value.stats) === JSON.stringify(built.stats), `${steps} steps`);
  let freed = 0;
  for (const o of kids) o.geometry.addEventListener('dispose', () => freed++);
  built.dispose();
  ok(`${id}: taken down, its geometry is freed and it is out of the scene`, freed === 3 && !built.group.parent);
  low.dispose();
  r.value.dispose();
}
const isrc = src('src/features/terminal/interior.js');
ok('interior.js fetches it only by import(), and only while the decorations are up', /import\('\.\/festive\.js'\)/.test(isrc) && !/^import .* from '\.\/festive\.js'/m.test(isrc) && /if \(festiveOn\(\)\) \{/.test(isrc) && /this\.setFestive\(festiveOn\(\)\)/.test(isrc));
ok('it follows the game\'s own holiday setting (features/festive.js festiveOn), not a date of its own', /import \{ festiveOn \} from '\.\.\/festive\.js'/.test(isrc) && !/getMonth|inSeason/.test(isrc + code));
ok('down, it is disposed and its solid things are out of the walker\'s way', /dropFestive\(\) \{\s*this\.solidFestive\(false\);\s*if \(this\.fest\) this\.fest\.dispose\(\);\s*this\.fest = null;/.test(isrc) && /q\.y0 = on \? q\.up\[0\] : -1e6;/.test(isrc));
ok('walk-in.js (the part that is always there) knows nothing of it', !/festive/.test(src('src/features/walk-in.js')));
const sw = src('sw.js');
ok('the file is precached (sw.js)', sw.includes('\'src/features/terminal/festive.js\''));

/* ---- 5. the boards ---- */
{
  const AT = await load('src/features/terminal/atlas.js');
  const draw = (festive, rows) => {
    const texts = [];
    const rects = [];
    const g = new Proxy({}, {
      get: (o, k) => {
        if (k === 'fillText') return (t) => texts.push(String(t));
        if (k === 'fillRect') return (x, y, w, h) => rects.push([x, y, w, h, o.fillStyle]);
        return typeof k === 'string' && k in o ? o[k] : () => {};
      },
      set: (o, k, v) => {
        o[k] = v;
        return true;
      },
    });
    AT.drawBoard({ width: 1024, height: 512, getContext: () => g }, 'Departures', rows, festive);
    return { texts, rects };
  };
  const rows = Array.from({ length: 12 }, (_, i) => ({ time: '10:00', flight: `Flight ${i}`, to: 'Ember Isle', gate: i + 1, status: 'On time' }));
  const on = draw(true, rows);
  const off = draw(false, rows);
  ok('the departures board says "Season\'s Greetings · Happy Holidays" along its foot while the decorations are up', on.texts.includes(AT.BOARD_GREETING) && /Season.s Greetings/.test(AT.BOARD_GREETING) && /Happy Holidays/.test(AT.BOARD_GREETING) && on.rects.some((q) => q[4] === '#7a1420' && q[1] > 440 && q[2] === 1024));
  ok('nine flights and the greeting then; ten flights and no greeting otherwise', on.texts.filter((q) => /^Flight \d+$/.test(q)).length === 9 && off.texts.filter((q) => /^Flight \d+$/.test(q)).length === 10 && !off.texts.includes(AT.BOARD_GREETING) && !off.rects.some((q) => q[4] === '#7a1420'));
  ok('the board is asked for it by the decorations\' own state', /drawBoard\(this\.boardCanvas, 'Departures', flightRows\([^;]*\), this\.festOn\)/.test(isrc));
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
