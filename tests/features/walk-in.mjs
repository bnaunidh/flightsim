/**
 * The terminal's inside, as numbers, on every map with a terminal to walk into:
 *
 *   node tests/features/walk-in.mjs
 *
 *   - a person starting at a kerb door can get to every shop, every gate, the
 *     lounge, both floors, and out of every apron door, with the walls in the way
 *     (a flood fill at walking radius over the plan's own solids and floors);
 *   - nothing solid stands in a door, on a stair or across a stair's top;
 *   - no shop, seat or island overlaps another, and all of it is inside the core;
 *   - every name on the sheet is one of ours (not a real shop's or airline's);
 *   - a long terminal's concourse wings (world/airport-layout.js terminalParts)
 *     have an inside too (the owner, 2026-12-08: "the smaller part of the airport
 *     doesnt have an inside"): every gate down each wing is reached on foot from
 *     the hall, its number the stand's, its door onto the bridge where the stand
 *     has one; nobody gets through a wall, under the floor or out of the shell;
 *     the ceiling is under the wing's own lower roof. Every one of these fails
 *     on b77a47c1, where the core's end wall was the end of the inside.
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
const warn = console.warn;
console.warn = (...a) => (String(a[0]).includes('real vehicles') ? null : warn(...a));

const SRC = new URL('../../src/', import.meta.url).href;
const THREE = await import(SRC + 'vendor/three.module.js');
const TER = await import(SRC + 'world/terrain.js');
const APRON = await import(SRC + 'world/apron.js');
const MAPS = await import(SRC + 'world/maps.js');
const PL = await import(SRC + 'features/terminal/plan.js');
const LAYOUT = await import(SRC + 'world/airport-layout.js');
const DOORS = await import(SRC + 'features/life/doors.js');
const { BRANDS, LOUNGE, Atlas } = await import(SRC + 'features/terminal/atlas.js');

let failed = 0;
let passed = 0;
function ok(name, pass, detail = '') {
  if (pass) passed++;
  else failed++;
  if (!pass || process.env.VERBOSE) console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? ` — ${detail}` : ''}`);
}

const R = 0.32;
const STEP = 0.4;

/** Flood from `start` on floors, as the walker moves: (u, b, y). */
function flood(P, start) {
  const seen = new Set();
  const key = (u, b, up) => `${Math.round(u / STEP)},${Math.round(b / STEP)},${up ? 1 : 0}`;
  const q = [[start.u, start.b, start.y]];
  seen.add(key(start.u, start.b, start.y > 2.6));
  const inSolid = (u, b, y) => P.solids.some((s) => y + 1.75 > s.y0 && y < s.y1 && u + R > s.u0 && u - R < s.u1 && b + R > s.b0 && b - R < s.b1);
  const near = new Map();
  for (const s of P.solids) {
    const a = Math.floor((s.u0 - 1) / 10);
    const c = Math.floor((s.u1 + 1) / 10);
    for (let i = a; i <= c; i++) {
      if (!near.has(i)) near.set(i, []);
      near.get(i).push(s);
    }
  }
  const blocked = (u, b, y) => (near.get(Math.floor(u / 10)) || []).some((s) => y + 1.75 > s.y0 && y < s.y1 && u + R > s.u0 && u - R < s.u1 && b + R > s.b0 && b - R < s.b1);
  void inSolid;
  while (q.length) {
    const [u, b, y] = q.pop();
    for (const [du, db] of [[STEP, 0], [-STEP, 0], [0, STEP], [0, -STEP]]) {
      const nu = u + du;
      const nb = b + db;
      if (nb < -1.5 || nb > P.D + 1.5 || nu < P.u0 - 2 || nu > P.u1 + 2) continue;
      const f = PL.floorIn(P, nu, nb, y);
      if (f === null) continue;
      if (Math.abs(f - y) > 0.5) continue;
      if (blocked(nu, nb, f)) continue;
      const k = key(nu, nb, f > 2.6);
      if (seen.has(k)) continue;
      seen.add(k);
      q.push([nu, nb, f]);
    }
  }
  return { seen, key };
}

/** Every cell the flood reached, as { u, b, up }. */
const cells = (F) => [...F.seen].map((k) => {
  const [i, j, up] = k.split(',').map(Number);
  return { u: i * STEP, b: j * STEP, up: !!up };
});

const reachable = (F, u, b, up) => {
  for (let du = -0.8; du <= 0.8; du += STEP) {
    for (let db = -0.8; db <= 0.8; db += STEP) if (F.seen.has(F.key(u + du, b + db, up))) return true;
  }
  return false;
};

const done = new Set();
for (const m of MAPS.MAPS) {
  let ap;
  try {
    TER.applyMap(m.id);
    APRON.refreshApronElevation();
    ap = new APRON.Apron(new THREE.Scene(), 'high');
  } catch (e) {
    ok(`${m.id}: the apron builds`, false, e.message);
    continue;
  }
  const lay = ap.lay;
  if (!PL.canWalkIn(lay)) {
    ok(`${m.id}: no plan where it cannot be walked into`, PL.planInterior(lay) === null);
    continue;
  }
  const T = lay.terminal;
  const sig = `${lay.shape}:${T.u0}:${T.u1}:${lay.stands.length}`;
  if (done.has(sig)) continue;
  done.add(sig);
  const P = PL.planInterior(lay);
  ok(`${m.id}: has both kinds of door`, P.air.length > 0 && P.land.length >= 2, `${P.air.length} air, ${P.land.length} land`);
  ok(`${m.id}: apron shellCut says what to fold`, !!ap.shellCut && ap.shellCut.wall[1] > ap.shellCut.wall[0] && ap.shellCut.vc.length === 2);
  ok(`${m.id}: frame round trip`, (() => {
    const w = PL.toWorld(P, 31, 7);
    const q = PL.fromWorld(P, w.x, w.z);
    return Math.abs(q.u - 31) < 1e-6 && Math.abs(q.b - 7) < 1e-6;
  })());
  const d0 = P.land[0];
  const F = flood(P, { u: d0.u, b: P.D + 1, y: PL.FLOOR });
  ok(`${m.id}: every kerb door is on the same floor plan`, P.land.every((d) => reachable(F, d.u, P.D + 1, false)));
  for (const d of P.air) ok(`${m.id}: apron door at ${d.u | 0} reached from the kerb`, reachable(F, d.u, -1, false));
  for (const s of P.shops) {
    ok(`${m.id}: ${s.id} (${s.kind}) reached`, reachable(F, (s.u0 + s.u1) / 2, s.b0 + 1, true));
    ok(`${m.id}: ${s.id} is a useful size`, s.u1 - s.u0 >= 12, `${(s.u1 - s.u0).toFixed(1)} m`);
  }
  for (const g of P.gates) ok(`${m.id}: gate ${g.number} reached`, reachable(F, g.u, P.walkB0 + 1, true));
  ok(`${m.id}: the lounge is reached, right to its glass`, reachable(F, P.lounge.u0 + 3, 1.2, true) && reachable(F, P.lounge.u1 - 2, 1.2, true));
  for (const i of P.islands) ok(`${m.id}: ${i.id} reached`, reachable(F, (i.u0 + i.u1) / 2, i.b + 2, false));
  ok(`${m.id}: there are shops, of at least 4 kinds`, new Set(P.shops.map((s) => s.kind)).size >= 4, P.shops.length);
  ok(`${m.id}: there are gates and check-in`, P.gates.length >= 2 && P.islands.length >= 2, `${P.gates.length} gates, ${P.islands.length} islands`);
  const all = [...P.shops.map((s) => ({ ...s, n: s.id })), ...P.seatBlocks.map((s, i) => ({ u0: s.u0, u1: s.u1, b0: s.b - 0.75, b1: s.b + 0.75, n: `seat${i}` }))];
  const clash = [];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const c = all[j];
      if (a.u0 < c.u1 - 0.01 && c.u0 < a.u1 - 0.01 && a.b0 < c.b1 - 0.01 && c.b0 < a.b1 - 0.01) clash.push(`${a.n}/${c.n}`);
    }
  }
  ok(`${m.id}: nothing overlaps upstairs`, !clash.length, clash.slice(0, 4).join(' '));
  ok(`${m.id}: seats keep out of the stair wells`, P.seatBlocks.every((s) => P.holes.every((h) => s.u1 < h.u0 || s.u0 > h.u1 || s.b + 0.75 < h.b0 || s.b - 0.75 > h.b1)));
  for (const s of P.stairs) {
    const yAt = (u) => PL.floorIn(P, u, (s.b0 + s.b1) / 2, 0);
    ok(`${m.id}: stair ${s.id} rises to the concourse`, Math.abs(yAt(s.uFoot) - PL.FLOOR) < 0.01 && Math.abs(yAt(s.uFoot + PL.STAIR_LEN) - PL.UP - PL.FLOOR) < 0.01);
  }

  /* ---- the paint sheet has room for every sign, at both sizes (Low's is half) ---- */
  for (const small of [false, true]) {
    const a = new Atlas(small, (P.wings || []).length > 0);
    for (const _ of a.cells(P)) void _;
    const foot = Object.values(a.rects).reduce((v, q) => Math.min(v, q[1]), 1);
    const names = ['sign:security', 'sign:upgates', ...P.gates.map((g) => `gate:${g.number}`), ...(P.wings || []).flatMap((w) => ['sign:toilets', `sign:${w.id}`, ...w.bus.map((q) => `gate:${q.number}`)])];
    ok(`${m.id}: every sign has its place on the ${small ? 'half-size ' : ''}paint sheet`, !a.full && foot >= 0 && names.every((n) => a.rects[n] && a.rects[n] !== a.rects.blank),
      `${a.full || 0} left off, lowest at v ${foot.toFixed(3)}, missing ${names.filter((n) => !a.rects[n] || a.rects[n] === a.rects.blank).slice(0, 4).join(' ')}`);
  }

  /* ---- nobody gets out of the building, whatever it is ---- */
  const C = cells(F);
  ok(`${m.id}: nobody walks out through an end wall`, C.every((c) => c.u > P.u0 && c.u < P.u1), C.filter((c) => !(c.u > P.u0 && c.u < P.u1)).length);
  ok(`${m.id}: nobody upstairs is past the hall wall`, C.every((c) => !c.up || c.b < P.B + 0.01));
  ok(`${m.id}: every solid is inside the shell`, P.solids.every((q) => q.u0 >= P.u0 - 0.31 && q.u1 <= P.u1 + 0.31 && q.b0 >= -0.51 && q.b1 <= P.D + 0.56 && q.y1 <= P.H + 0.01),
    P.solids.filter((q) => !(q.u0 >= P.u0 - 0.31 && q.u1 <= P.u1 + 0.31 && q.b0 >= -0.51 && q.b1 <= P.D + 0.56 && q.y1 <= P.H + 0.01)).length);

  /* ---- the concourse wings ---- */
  const parts = lay.shape === 'hub' ? LAYOUT.terminalParts(T.u0, T.u1, T.H) : [];
  const wingParts = parts.filter((p) => !p.head);
  const W = P.wings || [];
  ok(`${m.id}: every wing the building has outside has an inside (${wingParts.length})`, W.length === wingParts.length, `${W.length} fitted out of ${wingParts.length}`);
  if (!wingParts.length) continue;
  const airAll = DOORS.terminalDoors(lay).filter((d) => d.side === 'air');
  const standOf = (d) => lay.stands.find((q) => (q.id ?? q.number) === d.stand) || null;
  let wingGates = 0;
  for (const part of wingParts) {
    const name = part.u1 <= P.mid ? 'the wing towards u0' : 'the wing towards u1';
    const w = W.find((q) => q.u0 >= part.u0 - 6.01 && q.u1 <= part.u1 + 6.01) || null;
    ok(`${m.id}: ${name} is fitted out to the building's end`, !!w && Math.abs((w.s < 0 ? w.u0 : w.u1) - (w.s < 0 ? part.u0 : part.u1)) < 0.01);
    // The far end of its walkway, and half way: on foot from the kerb, upstairs all the way.
    const far = part.u1 <= P.mid ? part.u0 + 8 : part.u1 - 8;
    ok(`${m.id}: ${name} is walked to its far end from the hall`, reachable(F, far, P.walkB0 + 2, true), `u ${far | 0}`);
    ok(`${m.id}: ${name} is walked half way down`, reachable(F, (part.u0 + part.u1) / 2, P.walkB0 + 2, true));
    // Every stand's door along it: a gate, with the stand's number, reached; and a door onto the bridge where there is one.
    for (const d of airAll) {
      if (d.u < part.u0 + 6 || d.u > part.u1 - 6 || (d.u > P.cu0 + 2 && d.u < P.cu1 - 2)) continue;
      const st = standOf(d);
      const g = P.gates.find((q) => q.stand === st) || null;
      wingGates++;
      ok(`${m.id}: stand ${st && st.number} has its gate in ${name}`, !!g && g.number === st.number && !!g.wing, g ? g.id : 'no gate');
      ok(`${m.id}: gate ${st && st.number} is reached on foot from the hall`, !!g && reachable(F, g.u, P.walkB0 + 1, true));
      ok(`${m.id}: gate ${st && st.number} has a desk and seats`, !!g && !!g.desk && g.seats.length >= 2, g ? g.seats.length : '');
      if (st && st.bridge) {
        ok(`${m.id}: gate ${st.number} has its door onto the jet bridge, and it is walked up to`, !!g && !!g.jet && P.jets.includes(g.link) && reachable(F, g.link, 1.4, true), g && g.jet ? '' : 'no door');
        // Through it: nothing solid in the doorway at head height but the door's own frame.
        const inDoor = !!g && P.solids.some((q) => q.y0 < PL.UP + 1.8 && q.y1 > PL.UP + 0.3 && g.link > q.u0 && g.link < q.u1 && 0.1 > q.b0 && 0.1 < q.b1);
        ok(`${m.id}: gate ${st.number}'s doorway is a hole in the wall`, !!g && !inDoor);
      }
    }
    if (!w) continue;
    // What is in it.
    ok(`${m.id}: ${name} has shops, toilets and somewhere to sit`, w.shops.length >= 2 && new Set(w.shops.map((q) => q.kind)).size >= 2 && w.toilets.length >= 1 && w.seatBlocks.length >= 4,
      `${w.shops.length} shops, ${w.toilets.length} toilets, ${w.seatBlocks.length} rows of seats`);
    for (const q of w.shops) ok(`${m.id}: ${q.id} (${q.kind}) in ${name} reached`, reachable(F, (q.u0 + q.u1) / 2, q.b0 + 1, true));
    // The ceiling is under this wing's own roof, with room to stand; the way in is under the ceiling.
    ok(`${m.id}: ${name}'s ceiling is under its roof`, w.ceil <= part.H - 1 && w.ceil - PL.UP >= 3.4 && PL.UP + w.open.h < w.ceil, `ceiling ${w.ceil} m, eaves ${part.H} m`);
    ok(`${m.id}: nothing in ${name} stands higher than its roof`, P.solids.every((q) => q.u1 < w.u0 || q.u0 > w.u1 || q.tag === 'a wall' || q.y1 <= w.ceil + 0.01),
      P.solids.filter((q) => !(q.u1 < w.u0 || q.u0 > w.u1 || q.tag === 'a wall' || q.y1 <= w.ceil + 0.01)).map((q) => q.tag).slice(0, 3).join(', '));
    // Its things are inside it: along u, and between the glass and the hall wall's line.
    const things = [
      ...w.shops.map((q) => ({ n: q.id, u0: q.u0, u1: q.u1, b0: q.b0, b1: q.b1 })),
      ...w.seatBlocks.map((q, i) => ({ n: `seats ${i}`, u0: q.u0, u1: q.u1, b0: q.b - 0.75, b1: q.b + 0.75 })),
      ...w.columns.map((q, i) => ({ n: `column ${i}`, u0: q.u - 0.45, u1: q.u + 0.45, b0: q.b - 0.45, b1: q.b + 0.45 })),
      ...[...w.gates, ...w.bus].map((q) => ({ n: `desk ${q.number}`, u0: q.desk.u - 1.2, u1: q.desk.u + 1.2, b0: 0.55, b1: 1.45 })),
    ];
    const outside = things.filter((q) => q.u0 < w.u0 + 0.3 || q.u1 > w.u1 - 0.3 || q.b0 < 0.3 || q.b1 > P.B + 0.01);
    ok(`${m.id}: everything in ${name} is inside its shell`, !outside.length, outside.map((q) => q.n).slice(0, 4).join(', '));
    const hits = [];
    for (let i = 0; i < things.length; i++) {
      for (let j = i + 1; j < things.length; j++) {
        const a = things[i];
        const c = things[j];
        if (a.u0 < c.u1 - 0.01 && c.u0 < a.u1 - 0.01 && a.b0 < c.b1 - 0.01 && c.b0 < a.b1 - 0.01) hits.push(`${a.n}/${c.n}`);
      }
    }
    ok(`${m.id}: nothing overlaps in ${name}`, !hits.length, hits.slice(0, 4).join(' '));
    // No walking through its walls: nobody is downstairs in it, nobody is behind the shops' line except in a shop.
    const inW = C.filter((c) => c.u > w.u0 + 0.5 && c.u < w.u1 - 0.5);
    ok(`${m.id}: ${name}: nobody is under its floor`, inW.length > 500 && inW.every((c) => c.up), `${inW.filter((c) => !c.up).length} of ${inW.length} cells downstairs`);
    const behind = inW.filter((c) => c.b > P.shopB0 + 0.5 && !w.shops.some((q) => c.u > q.u0 && c.u < q.u1));
    ok(`${m.id}: ${name}: nobody is behind its back wall`, !behind.length, behind.length);
    ok(`${m.id}: ${name}: its people walk where a walker can`, w.routes.length >= 1 && w.routes.every((r) => r.pts.every(([u, b]) => reachable(F, u, b, true))));
  }
  ok(`${m.id}: the wings have gates (${wingGates})`, wingGates >= 2, wingGates);
  ok(`${m.id}: gate numbers are each used once`, new Set(P.gates.map((g) => g.number)).size === P.gates.length, P.gates.map((g) => g.number).join(' '));
}

/* ---- names ---- */
const REAL = /starbucks|mcdonald|apple|burger king|dunkin|subway|costa|samsung|hudson|dufry|wh smith|delta|united|american|lufthansa|emirates/i;
for (const b of [...Object.values(BRANDS), LOUNGE]) ok(`"${b.name}" is not a real brand`, !REAL.test(b.name));

console.log(`walk-in: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
