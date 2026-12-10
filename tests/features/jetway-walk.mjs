/**
 * A jet bridge you can walk, as numbers:
 *
 *   node tests/features/jetway-walk.mjs
 *
 *   - whatever way the bridge is swung and however it slopes (a low regional
 *     jet's sill, a jumbo's), a person on it can get from the gate door to the
 *     aeroplane's door and nowhere else: a flood fill at walking radius over
 *     the walls (features/jetway/shape.js) never leaves the bridge except back
 *     through the gate door, and never through the cab's mouth;
 *   - the floor is one surface: no step anywhere a walker can stand, level at
 *     the gate door (the concourse's floor) and at the aeroplane's sill;
 *   - no wall stands across the way through, and no wall piece is left inside
 *     a room (the stubs that used to stand in the rotunda);
 *   - every terminal that can be walked into has a gate door at each jet
 *     bridge inside its fitted core: a gap in the wall at the concourse's
 *     level, exactly where the bridge's fixed link is, a portal round it, and
 *     nothing of the lounge's furniture in the way.
 */
const warn = console.warn;
console.warn = (...a) => (String(a[0]).includes('real vehicles') ? null : warn(...a));
global.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
};
globalThis.window = globalThis.window || { addEventListener() {}, devicePixelRatio: 1 };

const SRC = new URL('../../src/', import.meta.url).href;
const SH = await import(SRC + 'features/jetway/shape.js');
const TER = await import(SRC + 'world/terrain.js');
const MAPS = await import(SRC + 'world/maps.js');
const THREE = await import(SRC + 'vendor/three.module.js');
const APRON = await import(SRC + 'world/apron.js');
const PL = await import(SRC + 'features/terminal/plan.js');

let failed = 0;
let passed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  if (!pass || process.env.VERBOSE) console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? ` — ${detail}` : ''}`);
}

const R = 0.32;
/** A walker's centre may not be here: within its radius of a wall piece's box. */
function boxes(S) {
  const out = [];
  for (const p of S.pieces) {
    SH.pieceSolid(p, (x, z, headingDeg, hl, hw, y0, y1) => {
      const h = (headingDeg * Math.PI) / 180;
      out.push({ x, z, fx: Math.sin(h), fz: -Math.cos(h), hl, hw, y0, y1, mouth: p.mouth });
    });
  }
  return out;
}
const hits = (b, x, z) => {
  const px = x - b.x;
  const pz = z - b.z;
  const a = px * b.fx + pz * b.fz;
  const c = px * -b.fz + pz * b.fx;
  return Math.abs(a) < b.hl + R && Math.abs(c) < b.hw + R;
};

const D2R = Math.PI / 180;
/** A bridge as world/apron.js poses one: the rotunda 3.5 m out from the gate door, the cab `len` away at `swing` degrees, its floor `drop` under the rotunda's. */
function pose(swing, len, drop, cabTurn) {
  const rot = { x: 100, y: 14.6, z: -50 };
  const a = swing * D2R;
  const dock = { x: rot.x + Math.sin(a) * len, y: rot.y + 0.06 - drop + 1.7 - 0.06, z: rot.z - Math.cos(a) * len };
  return SH.bridgeShape({ rot, dock, yaw: -(swing + cabTurn) * D2R, wall: { x: 0, z: 1 }, door: 3.5 });
}

const CASES = [
  ['straight out, level', 0, 20, 0, 0],
  ['swung left to a narrow-body', -38, 21.5, 1.32, 52],
  ['swung right', 41, 18, 0.9, -60],
  ['a regional jet, low and close', -25, 13, 1.7, 35],
  ['a jumbo, high and far', 30, 33, -1.1, -45],
  ['cab square across the tunnel', -50, 24, 0.6, 90],
  ['nearly along the wall', 78, 22, 1.0, -30],
];
for (const [name, swing, len, drop, turn] of CASES) {
  const S = pose(swing, len, drop, turn);
  const B = boxes(S);
  ok(`${name}: it has walls`, S.pieces.length > 120 && S.pieces.length < 420, S.pieces.length);
  // Flood fill from the rotunda's middle on a 10 cm grid.
  const step = 0.1;
  const key = (i, j) => i * 100003 + j;
  const seen = new Set();
  const q = [[Math.round(S.rot.x / step), Math.round(S.rot.z / step)]];
  seen.add(key(q[0][0], q[0][1]));
  let out = 0;
  let outAt = '';
  let viaMouth = 0;
  let mouth = false;
  let cabCentre = false;
  let doorEnd = false;
  let steps = 0;
  while (q.length) {
    const [i, j] = q.pop();
    const x = i * step;
    const z = j * step;
    steps++;
    // Through the gate door is the way home, not a leak; stop there.
    if (S.link.along(x, z) > 3.5 && Math.abs(S.link.across(x, z)) < SH.LINK_HW) {
      doorEnd = true;
      continue;
    }
    if (!S.inside(x, z, -0.45)) {
      out++;
      if (!outAt) outAt = `${(x - S.rot.x).toFixed(1)}, ${(z - S.rot.z).toFixed(1)}`;
      continue;
    }
    if (S.cab.along(x, z) > SH.CAB_MOUTH) viaMouth++;
    if (Math.hypot(x - S.mouth.x, z - S.mouth.z) < 0.25) mouth = true;
    if (Math.hypot(x - S.dock.x, z - S.dock.z) < 0.15) cabCentre = true;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = key(i + di, j + dj);
      if (seen.has(k)) continue;
      seen.add(k);
      const nx = (i + di) * step;
      const nz = (j + dj) * step;
      if (B.some((b) => hits(b, nx, nz))) continue;
      q.push([i + di, j + dj]);
    }
    if (steps > 400000) break;
  }
  ok(`${name}: nobody gets out through a wall`, out === 0, `${out} cells, first at ${outAt}`);
  ok(`${name}: nobody walks out of the cab's mouth`, viaMouth === 0, viaMouth);
  ok(`${name}: the gate door, the cab and the aeroplane's door are all one walk`, doorEnd && cabCentre && mouth, `${doorEnd} ${cabCentre} ${mouth}`);
  // The floor: no step where anybody can stand.
  let worst = 0;
  let holes = 0;
  for (const k of seen) {
    const i = Math.floor(k / 100003 + 0.5);
    const j = k - i * 100003;
    const x = i * step;
    const z = j * step;
    if (!S.inside(x, z, 0)) continue;
    const f = S.floor(x, z);
    if (f === null) {
      holes++;
      continue;
    }
    for (const [dx, dz] of [[step, 0], [0, step]]) {
      const g = S.floor(x + dx, z + dz);
      if (g !== null && S.inside(x + dx, z + dz, 0)) worst = Math.max(worst, Math.abs(g - f));
    }
  }
  ok(`${name}: the floor has no step and no hole`, holes === 0 && worst < 0.12, `worst ${worst.toFixed(3)} m, ${holes} holes`);
  ok(`${name}: level with the concourse at the gate door`, Math.abs(S.floor(S.doorSpot.x, S.doorSpot.z) - (S.rot.y + SH.LIFT)) < 1e-6);
  ok(`${name}: at the aeroplane's sill in the cab`, Math.abs(S.floor(S.mouth.x, S.mouth.z) - (S.dock.y - 1.7 + SH.LIFT)) < 1e-6);
  ok(`${name}: the ramp is one a person walks`, Math.abs(S.slope) < 0.2, S.slope.toFixed(3));
  // No wall inside a room: each piece's middle is on the edge of the whole, not in it.
  const stubs = S.pieces.filter((p) => S.rooms.filter((r) => r.inside((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, 0.06)).length > 0);
  ok(`${name}: no wall is left standing inside a room`, stubs.length === 0, stubs.length);
  ok(`${name}: the mouth is walled right across`, S.pieces.filter((p) => p.mouth).reduce((n, p) => n + p.len, 0) > SH.CAB_HW * 2 - 0.05);
}

/* ---- the gate doors, on every terminal that can be walked into ---- */
let withJets = 0;
for (const m of MAPS.MAPS) {
  let lay = null;
  try {
    TER.applyMap(m.id);
    APRON.refreshApronElevation();
    lay = new APRON.Apron(new THREE.Scene(), 'high').lay;
  } catch (e) {
    continue;
  }
  const P = PL.planInterior(lay);
  if (!P) continue;
  const bridged = P.gates.filter((g) => g.stand && g.stand.bridge);
  if (!P.jets.length) {
    ok(`${m.id}: no bridges in the core, no gate doors`, bridged.length === 0 || P.gates.every((g) => !g.jet));
    continue;
  }
  withJets++;
  ok(`${m.id}: a gate door for each jet bridge it has gates for`, P.gates.filter((g) => g.jet).length === P.jets.length && P.jets.length >= 1, `${P.jets.length} doors, ${bridged.length} bridged gates`);
  for (const g of P.gates) {
    if (!g.jet) continue;
    // Where apron.js stands the rotunda: st.u + side * (16 heavy | 9).
    const st = g.stand;
    const rotU = st.u + lay.side * (st.size === 'heavy' ? 16 : 9);
    ok(`${m.id} gate ${g.number}: the door is on the bridge's fixed link`, Math.abs(g.link - rotU) < 0.01, `${g.link} vs ${rotU}`);
    const y = PL.UP + PL.FLOOR;
    const blocked = (u, b, yy) => P.solids.some((s) => yy + 1.75 > s.y0 && yy < s.y1 && u + R > s.u0 && u - R < s.u1 && b + R > s.b0 && b - R < s.b1);
    let clear = true;
    for (let b = 3.4; b >= -0.5; b -= 0.1) for (const du of [-0.6, 0, 0.6]) if (blocked(g.link + du, b, y)) clear = false;
    ok(`${m.id} gate ${g.number}: the way through the wall is clear at the concourse's level`, clear);
    ok(`${m.id} gate ${g.number}: it is a wall below and above the door`, blocked(g.link, 0, 1) && blocked(g.link, 0, PL.UP + PL.JET.h + 0.4) && blocked(g.link + PL.JET.hw + 0.5, 0.45, y) && blocked(g.link - PL.JET.hw - 0.5, 0.45, y));
    // (A gate down a concourse wing, plan.js P.wings: its door is inside that wing's own fitted-out length.)
    const wg = g.wing ? P.wings.find((w) => w.id === g.wing) : null;
    if (g.wing) ok(`${m.id} gate ${g.number}: the door is inside its wing`, !!wg && g.link - PL.JET.out > wg.u0 + 1 && g.link + PL.JET.out < wg.u1 - 1);
    else ok(`${m.id} gate ${g.number}: the door is inside the fitted core, clear of the lounge and the stairs`, g.link - PL.JET.out > P.cu0 && g.link + PL.JET.out < P.lounge.u0 && P.holes.every((h) => g.link + 1.2 < h.u0 || g.link - 1.2 > h.u1 || h.b0 > 3.6));
  }
}
ok('a map has gate doors to test', withJets >= 1, withJets);

console.log(`jetway-walk: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
