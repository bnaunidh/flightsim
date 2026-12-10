/**
 * The concourse wings of a long terminal, in the page (the owner, 2026-12-08:
 * "the smaller part of the airport doesnt have an inside"). On Gateway, the hub:
 *
 *   - the head house is walked into as before, and nothing of a wing is drawn
 *     from the hall (a wing is only in the scene from upstairs, a length at a
 *     time);
 *   - a walker goes from the hall up the escalator and, on foot all the way and
 *     on one floor level, through the way in the core's end wall, down the wing
 *     to its last gate: never in a wall, the camera never out of the building,
 *     never under the wing's floor;
 *   - every mesh of a wing is inside the building's shell, under the wing's own
 *     (lower) roof;
 *   - it is furnished and peopled: seats, gate desks and numbers, shops, toilets,
 *     a board at each gate; the crowd drawn is capped;
 *   - the things to do work there, with the same prompts and thumb buttons as in
 *     the head: sit down, watch the aeroplanes, buy something, the departures board;
 *   - a gate with an airliner on its bridge opens its door onto the bridge, and
 *     the curtain wall has a doorway cut for every wing gate;
 *   - the same to the other wing, past the airline lounge;
 *   - back in the seat nothing of it is left.
 *
 * `perf` measures a frame (update + draw, the GPU waited for) at the worst view
 * in the head house and in each wing, on Low and on High.
 * Every check here fails on b77a47c1: the walk stops at the core's end wall.
 */
const load = async (path) => {
  try {
    return await import(path);
  } catch (e) {
    return { __error: String((e && e.message) || e) };
  }
};
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

export async function enter(sim, r, tag) {
  const OF = await load('../../src/features/onfoot.js');
  const PL = await load('../../src/features/terminal/plan.js');
  const TER = await load('../../src/world/terrain.js');
  const LAYOUT = await load('../../src/world/airport-layout.js');
  r.ok(`${tag}: its modules load`, !!(OF.onFoot && PL.planInterior && TER.MAP && LAYOUT.terminalParts), [OF, PL, TER, LAYOUT].map((m) => m.__error).filter(Boolean).join(' | '));
  if (!OF.onFoot || !PL.planInterior) return null;
  const foot = OF.onFoot;
  const dt = 1 / 60;
  const run = (n) => {
    for (let i = 0; i < n; i++) sim.update(dt);
  };
  for (const c of ['KeyW', 'ShiftLeft']) sim.key(c, false);
  if (TER.MAP.id !== 'gateway') {
    const before = sim.scenery;
    sim.setMap('gateway');
    for (let i = 0; i < 800 && (sim.scenery === before || TER.MAP.id !== 'gateway'); i++) await sleep(25);
  }
  await sim.startMode('free', { aircraft: 'skylark', taxi: false, startAt: 'runway' });
  if (sim.state === 'paused') sim.resume();
  run(60);
  sim.tap('KeyO');
  run(40);
  r.ok(`${tag}: on foot at the hub`, foot.active && TER.MAP.id === 'gateway', TER.MAP.id);
  const lay = sim.apron.lay;
  const P = PL.planInterior(lay);
  if (!P) {
    r.ok(`${tag}: the hub's terminal can be walked into`, false);
    return null;
  }
  const W = (u, b) => PL.toWorld(P, u, b);
  const d0 = P.land[0];
  const out = W(d0.u, P.D + 8);
  foot.place(out.x, out.z, 0);
  for (let i = 0; i < 6000 && !sim.walkIn.state().built && !sim.walkIn.state().failed; i++) {
    sim.update(dt);
    if (i % 20 === 0) await sleep(0);
  }
  run(5);
  const st = sim.walkIn.state();
  r.ok(`${tag}: the terminal is built and open`, st.built && st.open, JSON.stringify(st));
  if (!st.open) return null;
  const I = sim.walkIn.inside;
  const E = TER.AIRPORT.elev;
  // The building's own plan from here on: its wings are the ones its meshes were made from.
  const Q = I.P;
  const head = (u, b, du, db) => {
    const a = W(u, b);
    const c = W(u + du, b + db);
    return (Math.atan2(c.x - a.x, -(c.z - a.z)) * 180) / Math.PI;
  };
  /** Stood upstairs at (u, b), looking along (du, db). */
  const at = (u, b, du, db, frames = 6) => {
    const p = W(u, b);
    const h = head(u, b, du, db);
    foot.place(p.x, p.z, h);
    foot.walker.y = I.e + PL.UP + PL.FLOOR;
    foot.setCamera(h, -6);
    run(frames);
  };
  return { OF, PL, TER, LAYOUT, foot, dt, run, lay, P: Q, W, I, E, st, at, head, d0 };
}

export async function check(sim, r, say = () => {}) {
  say('wings: starting');
  const X = await enter(sim, r, 'wings');
  if (!X) return r;
  const { PL, TER, LAYOUT, foot, dt, run, lay, P, W, I, E, st, at, d0 } = X;
  const IA = await load('../../src/features/interact.js');
  const WG = await load('../../src/features/terminal/wing.js');
  const UI = await load('../../src/features/staff/ui.js');
  const THREE = await load('../../src/vendor/three.module.js');
  const T = lay.terminal;
  const parts = LAYOUT.terminalParts(T.u0, T.u1, T.H).filter((p) => !p.head);
  const wings = P.wings || [];
  r.ok('wings: the hub has two concourse wings, and both have an inside', parts.length === 2 && wings.length === 2 && !!I.wings && !WG.__error, `${wings.length} of ${parts.length}; ${WG.__error || ''}`);
  if (!I.wings || wings.length !== parts.length) return r;
  r.ok('wings: no build step is a hitch', st.longestStep < 24, `longest step ${st.longestStep.toFixed(1)} ms`);
  const chunks = I.wings.chunks;
  r.ok('wings: each wing is drawn in lengths, each with its fittings, floor, ceiling and glass', chunks.length >= 4 && chunks.every((c) => ['fittings', 'floors', 'ceilings', 'glass'].every((n) => c.group.getObjectByName(`${c.group.name}:${n}`))), chunks.length);
  r.ok('wings: from the kerb and the hall none of it is in the scene', I.wings.shown === 0 && chunks.every((c) => !c.group.visible));

  /* ---- inside the shell, under the wing's own roof ---- */
  const zs = [P.F.z(P.T.front), P.F.z(P.T.front + P.B + 0.31)];
  let outside = '';
  let tris = 0;
  for (const c of chunks) {
    const part = parts.find((p) => (c.w.s < 0) === (p.u1 <= P.mid));
    const box = new THREE.Box3().setFromObject(c.group);
    const xs = [P.F.x(c.w.u0), P.F.x(c.w.u1)];
    const okX = box.min.x >= Math.min(...xs) - 0.01 && box.max.x <= Math.max(...xs) + 0.01;
    const okZ = box.min.z >= Math.min(...zs) - 0.01 && box.max.z <= Math.max(...zs) + 0.01;
    const okY = box.min.y >= E + PL.UP - 0.41 && box.max.y <= E + part.H - 1;
    if (!(okX && okZ && okY) && !outside) outside = `${c.group.name}: x ${box.min.x.toFixed(1)}..${box.max.x.toFixed(1)} y ${(box.min.y - E).toFixed(2)}..${(box.max.y - E).toFixed(2)} (eaves ${part.H}) z ${box.min.z.toFixed(1)}..${box.max.z.toFixed(1)}`;
    c.group.traverse((o) => {
      if (o.isMesh) tris += o.geometry.attributes.position.count / 3;
    });
  }
  r.ok('wings: every mesh of a wing is inside the shell and under its own roof', !outside, outside || `${tris} triangles in ${chunks.length} lengths`);

  /* ---- the walk ---- */
  let leak = 0;
  let leakAt = '';
  let camOut = 0;
  let camFrames = 0;
  let camWhere = '';
  let low = 0;
  const extra = I.extraSolids || [];
  const solids = [...P.solids, ...extra];
  const cam = sim.camera.position;
  const up = () => {
    for (const c of ['KeyW', 'ShiftLeft']) sim.key(c, false);
  };
  const walk = (u, b, label, tol = 0.9, secs = 240) => {
    const w = foot.walker;
    const t = W(u, b);
    sim.key('KeyW', true);
    sim.key('ShiftLeft', true);
    let best = 1e9;
    let stuck = 0;
    for (let i = 0; i < secs * 60; i++) {
      const dx = t.x - w.x;
      const dz = t.z - w.z;
      const d = Math.hypot(dx, dz);
      if (d < tol) {
        up();
        return true;
      }
      if (d < best - 0.05) {
        best = d;
        stuck = 0;
      } else if (++stuck > 240) break;
      foot.setCamera((Math.atan2(dx, -dz) * 180) / Math.PI, -6);
      sim.update(dt);
      const q = PL.fromWorld(P, w.x, w.z);
      const wg = PL.wingOf(P, q.u, q.b);
      if (!wg || (q.u > P.cu0 && q.u < P.cu1)) continue;
      // Down a wing: on its one floor, in no solid, and the lens in the room with you.
      if (Math.abs(w.y - E - PL.UP - PL.FLOOR) > 0.2) low++;
      if (solids.some((s) => w.y - E + 1.2 > s.y0 && w.y - E + 0.1 < s.y1 && q.u > s.u0 + 0.05 && q.u < s.u1 - 0.05 && q.b > s.b0 + 0.05 && q.b < s.b1 - 0.05)) {
        leak++;
        if (!leakAt) leakAt = `${label}: u ${q.u.toFixed(1)} b ${q.b.toFixed(1)}`;
      }
      camFrames++;
      const c = PL.fromWorld(P, cam.x, cam.z);
      const bad = cam.y - E > wg.ceil - 0.2 || cam.y - E < PL.UP + 0.2 || c.b < 0.1 || c.b > P.B - 0.1 || c.u < P.u0 + 0.4 || c.u > P.u1 - 0.4 || I.grid.at(cam.x, cam.y, cam.z, 0.05);
      if (bad) {
        camOut++;
        if (!camWhere) camWhere = `${label}: u ${c.u.toFixed(1)} b ${c.b.toFixed(1)} y ${(cam.y - E).toFixed(1)}`;
      }
    }
    up();
    r.ok(`wings: reached ${label}`, false, `stopped ${best.toFixed(1)} m short at u ${PL.fromWorld(P, w.x, w.z).u.toFixed(1)}, y ${(w.y - E).toFixed(1)}: ${w.lastBlock}`);
    return false;
  };
  say('wings: in by the kerb door, up the escalator');
  walk(d0.u, P.D + 2.4, 'the kerb door');
  run(50);
  walk(d0.u, P.D - 2.5, 'the hall');
  const lane = P.sec.lanes[1].u + 2;
  walk(d0.u, P.B + 3.5, 'the front of the hall');
  walk(lane, P.B + 3.5, 'a security lane');
  walk(lane, P.B - 6.3, 'through security');
  const es = P.stairs[0];
  const bm = (es.b0 + es.b1) / 2;
  walk(es.u0 - 0.2, bm, 'the foot of the escalator');
  walk(es.uFoot + PL.STAIR_LEN + 1.4, bm, 'the top of the escalator');
  const wb = P.walkB0 + 2.5;
  walk(es.uFoot + PL.STAIR_LEN + 1.4, wb, 'the walkway');
  r.ok('wings: upstairs in the head house, on the concourse floor', Math.abs(foot.walker.y - E - PL.UP - PL.FLOOR) < 0.2, (foot.walker.y - E).toFixed(2));

  for (const w of wings.slice().sort((a, c) => a.s - c.s)) {
    const name = w.s < 0 ? 'the first wing' : 'the second wing';
    say(`wings: on foot to ${name}`);
    const walked0 = foot.walker.walked;
    // (From the last wing: stood back on the walkway, then every metre of the head on foot.)
    const here = PL.fromWorld(P, foot.walker.x, foot.walker.z);
    if (Math.abs(here.b - wb) > 1) at(here.u, wb, w.s, 0);
    // Up to the way in: by now the first length of the wing is in the scene.
    walk(w.inner - w.s * 30, wb, `the head's end at ${name}`);
    const mineChunks = chunks.filter((c) => c.w === w);
    r.ok(`wings: ${name} is in the scene before its way in is reached`, mineChunks.some((c) => c.group.visible), I.wings.shown);
    const okIn = walk(w.inner + w.s * 4, wb, `the way into ${name}`);
    r.ok(`wings: ${name}: through the core's end wall on the same floor`, okIn && Math.abs(foot.walker.y - E - PL.UP - PL.FLOOR) < 0.05, (foot.walker.y - E).toFixed(2));
    r.ok(`wings: ${name}: indoors, in the building's light`, sim.walkIn.state().indoors);
    // To each gate in turn, out from the head; then the far end.
    const gates = w.gates.slice().sort((a, c) => (a.u - c.u) * w.s);
    for (const g of gates) {
      walk(g.u, wb, `the walkway at gate ${g.number}`);
      const ok = walk(g.u, P.walkB0 - 1.5, `gate ${g.number}`);
      r.ok(`wings: gate ${g.number} (${name}) is walked to from the hall`, ok, `${(foot.walker.walked - walked0).toFixed(0)} m into it`);
      walk(g.u, wb, `the walkway again at gate ${g.number}`);
    }
    const far = w.outer - w.s * 6;
    const okFar = walk(far, wb, `the far end of ${name}`);
    r.ok(`wings: ${name} is walked to its far end, ${Math.abs(far - w.inner).toFixed(0)} m from the head`, okFar);
    // The end wall is a wall.
    sim.key('KeyW', true);
    const tEnd = W(w.outer + w.s * 20, wb);
    for (let i = 0; i < 240; i++) {
      foot.setCamera((Math.atan2(tEnd.x - foot.walker.x, -(tEnd.z - foot.walker.z)) * 180) / Math.PI, -6);
      sim.update(dt);
    }
    up();
    const qe = PL.fromWorld(P, foot.walker.x, foot.walker.z);
    r.ok(`wings: ${name}: the building's end wall stops you`, (w.outer - qe.u) * w.s > 0.3, `u ${qe.u.toFixed(2)}, wall at ${w.outer}`);
    // ...and so is the back wall, and the glass.
    const tb = wings.indexOf(w) >= 0 && w.back.find(([a, c]) => c - a > 12);
    if (tb) {
      const mu = (tb[0] + tb[1]) / 2;
      at(mu, wb, 0, 1);
      sim.key('KeyW', true);
      run(240);
      up();
      const qb = PL.fromWorld(P, foot.walker.x, foot.walker.z);
      r.ok(`wings: ${name}: the back wall stops you`, qb.b < P.shopB0 - 0.2, `b ${qb.b.toFixed(2)}, wall at ${P.shopB0}`);
      at(mu, 4.2, 0, -1);
      sim.key('KeyW', true);
      run(240);
      up();
      const qg = PL.fromWorld(P, foot.walker.x, foot.walker.z);
      r.ok(`wings: ${name}: the apron glass stops you`, qg.b > 0.3 && Math.abs(foot.walker.y - E - PL.UP - PL.FLOOR) < 0.05, `b ${qg.b.toFixed(2)}`);
    }

    /* ---- what is in it ---- */
    const mid = (w.u0 + w.u1) / 2;
    at(mid, wb, w.s, 0, 30);
    const shown = mineChunks.filter((c) => c.group.visible).length;
    r.ok(`wings: in ${name}, its lengths are drawn (${shown} of ${mineChunks.length})`, shown >= 2 && shown === I.wings.shown - chunks.filter((c) => c.w !== w && c.group.visible).length);
    const crowd = I.wings.crowd;
    const cap = WG.PEOPLE[I.tier] || WG.PEOPLE.high;
    r.ok(`wings: ${name} has people in it, and never more drawn than the cap (${cap})`, !!crowd && crowd.group.visible && crowd.drawn >= 8 && crowd.drawn <= cap && I.wings.count >= crowd.drawn, crowd ? `${crowd.drawn} drawn of ${I.wings.count}` : 'no crowd');
    const seated = I.wings.list.filter((p) => p.sit).length;
    const walking = I.wings.list.filter((p) => p.route).length;
    r.ok(`wings: well down ${name}, the head house's own crowd is not drawn`, I.crowd.group.visible === Math.abs(mid - w.inner) < 160, Math.abs(mid - w.inner).toFixed(0));
    r.ok(`wings: ${name}: some sit, some walk, somebody serves`, seated >= 3 && walking >= 1 && I.wings.still.some((p) => p.outfit === 7 && p.u > w.u0 && p.u < w.u1), `${seated} seated, ${walking} walking`);
    r.ok(`wings: ${name}: it does not rain in here (each length stops the rain as the head does)`, mineChunks.every((c) => c.group.getObjectByName(`${c.group.name}:fittings`).onBeforeRender === I.fit.onBeforeRender));
    const fit = mineChunks.reduce((n, c) => n + c.group.getObjectByName(`${c.group.name}:fittings`).geometry.attributes.position.count / 3, 0);
    r.ok(`wings: ${name} is furnished (seats, desks, shops, signs)`, fit > 12000 && w.shops.length >= 2 && w.toilets.length >= 1 && w.seatBlocks.length >= 8, `${fit} triangles of fittings`);
    r.ok(`wings: ${name}: a board at every gate`, w.gates.length >= 1 && mineChunks.reduce((n, c) => n + (c.group.getObjectByName(`${c.group.name}:boards`) ? c.group.getObjectByName(`${c.group.name}:boards`).geometry.attributes.position.count / 6 : 0), 0) === w.gates.length);

    /* ---- things to do, as in the head ---- */
    const A = I.acts;
    const use = () => {
      sim.tap('KeyE');
      run(2);
    };
    if (A) {
      const s = A.seats.find((q) => q.wing === w.id);
      r.ok(`wings: ${name} has free seats`, !!s, A.seats.filter((q) => q.wing === w.id).length);
      if (s) {
        at(s.au, s.ab + (s.ab > s.b ? 0.3 : -0.3), 0, s.b - s.ab);
        const f1 = IA.focus();
        r.ok(`wings: ${name}: by a seat, "Sit down"`, !!f1 && f1.id === 'terminal:sit', f1 && f1.label);
        use();
        run(30);
        r.ok(`wings: ${name}: sat down, with a thumb button to stand`, A.mode === 'sit' && !!foot.control && !!foot.control.buttons && foot.control.buttons[0].id === 'stand', String(A.mode));
        use();
        run(5);
        r.ok(`wings: ${name}: stood up again`, A.mode === null && !foot.control);
      }
      const g = w.gates[0];
      at(g.link - 6, 1.1, 0, -1);
      const f2 = IA.focus();
      r.ok(`wings: ${name}: at the glass, "Watch the aeroplanes"`, !!f2 && f2.id === 'terminal:window', f2 && f2.label);
      use();
      run(10);
      r.ok(`wings: ${name}: watching, with a thumb button to step back`, A.mode === 'watch' && !!foot.control && !!foot.control.buttons, String(A.mode));
      use();
      run(5);
      const cs = w.shops.find((q) => q.kind === 'coffee' || q.kind === 'burger' || q.kind === 'pizza');
      if (cs) {
        at((cs.u0 + cs.u1) / 2, cs.b1 - 3.9, 0, 1);
        const f3 = IA.focus();
        const b0 = A.state().bought;
        r.ok(`wings: ${name}: at a counter, something to buy`, !!f3 && /^terminal:buy/.test(f3.id), f3 && f3.label);
        use();
        r.ok(`wings: ${name}: bought`, A.state().bought === b0 + 1);
      }
      at(g.u + 3, P.walkB0 - 2.5, 0, 1);
      const f4 = IA.focus();
      r.ok(`wings: ${name}: under a gate's board, "Departures"`, !!f4 && f4.id === 'terminal:board', f4 && f4.label);
    }
  }
  r.ok('wings: never once inside a wall', leak === 0, `${leak} ${leakAt}`);
  r.ok('wings: never off the wing\'s one floor', low === 0, low);
  r.ok('wings: the camera stayed in the building with you', camFrames > 3000 && camOut <= 6, `${camOut} of ${camFrames} frames ${camWhere}`);
  if (UI && UI.touch) {
    const w = wings[0];
    at(w.inner - w.s * 6, wb, w.s, 0);
    UI.touch.y = 1;
    for (let i = 0; i < 400 && (PL.fromWorld(P, foot.walker.x, foot.walker.z).u - w.inner) * w.s < 6; i++) sim.update(dt);
    UI.touch.y = 0;
    r.ok('wings: the thumb-stick walks into a wing by the same way', (PL.fromWorld(P, foot.walker.x, foot.walker.z).u - w.inner) * w.s >= 6, PL.fromWorld(P, foot.walker.x, foot.walker.z).u.toFixed(1));
  }

  /* ---- the doors onto the bridges ---- */
  say('wings: the gate doors');
  const ap = sim.apron;
  const glass = ap.group.getObjectByName('terminal-glass');
  const wingJets = I.jets.filter((j) => j.g.wing);
  r.ok('wings: a door onto its bridge for every wing gate with one', wingJets.length === wings.reduce((n, w) => n + w.gates.filter((g) => g.stand && g.stand.bridge).length, 0) && wingJets.length >= 2, wingJets.length);
  // A doorway in the curtain wall at each: nothing of the pane is left across it at head height.
  const zf = glass.geometry.attributes.position.getZ(0);
  const covered = (x, y) => {
    const pos = glass.geometry.attributes.position;
    for (let i = 0; i + 2 < pos.count; i += 3) {
      if (Math.abs(pos.getZ(i) - zf) > 1e-3 || Math.abs(pos.getZ(i + 1) - zf) > 1e-3 || Math.abs(pos.getZ(i + 2) - zf) > 1e-3) continue;
      const x0 = Math.min(pos.getX(i), pos.getX(i + 1), pos.getX(i + 2));
      const x1 = Math.max(pos.getX(i), pos.getX(i + 1), pos.getX(i + 2));
      const y0 = Math.min(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2));
      const y1 = Math.max(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2));
      if (x > x0 && x < x1 && y > y0 && y < y1) return true;
    }
    return false;
  };
  r.ok('wings: the curtain wall has a doorway at every wing gate, and is whole beside it', wingJets.every((j) => !covered(P.F.x(j.g.link), E + PL.UP + 1.2) && covered(P.F.x(j.g.link + 3), E + PL.UP + 1.2)), wingJets.filter((j) => covered(P.F.x(j.g.link), E + PL.UP + 1.2)).map((j) => j.g.number).join(' '));
  const bridgeOf = (g) => ap.bridges.find((b) => b.st === g.stand);
  const docked = wingJets.map((j) => j.g).find((g) => {
    const b = bridgeOf(g);
    return !!(b && b.dock && b.ext === 1 && b.target === 1 && g.stand.parked);
  });
  if (sim.qualityBuilt !== 'low') r.ok('wings: an airliner is on a wing gate\'s bridge', !!docked);
  if (docked) {
    at(docked.link, 3.25, 0, -1, 2);
    const jet = () => sim.walkIn.inside.jets.find((j) => j.g.number === docked.number);
    for (let i = 0; i < 1200 && !(sim.jetway.state().ready && jet().open === 1); i++) {
      sim.update(dt);
      if (i % 20 === 0) await sleep(0);
    }
    const js = sim.jetway.state();
    r.ok(`wings: at gate ${docked.number}, the door onto the bridge slides open`, js.ready && js.gate === docked.number && jet().open === 1, JSON.stringify({ ready: js.ready, gate: js.gate }));
    if (js.ready) {
      const S = sim.jetway.mod.shape();
      r.ok('wings: the bridge\'s floor meets the wing\'s', Math.abs(S.floor0 - (E + PL.UP + PL.FLOOR)) < 0.02, (S.floor0 - E).toFixed(3));
      const go = (x, z) => {
        sim.key('KeyW', true);
        for (let i = 0; i < 1200 && Math.hypot(x - foot.walker.x, z - foot.walker.z) > 0.5; i++) {
          foot.setCamera((Math.atan2(x - foot.walker.x, -(z - foot.walker.z)) * 180) / Math.PI, -6);
          sim.update(dt);
        }
        up();
      };
      go(S.doorSpot.x, S.doorSpot.z);
      go(S.rot.x, S.rot.z);
      const q = PL.fromWorld(P, foot.walker.x, foot.walker.z);
      r.ok('wings: through the door and onto the bridge, on foot, in the building\'s light', q.b < 0 && sim.jetway.state().inside && sim.walkIn.state().indoors && Math.abs(foot.walker.y - S.floor0) < 0.3, `b ${q.b.toFixed(1)}, inside ${sim.jetway.state().inside}`);
      r.ok('wings: the wing is still drawn behind you on the bridge', I.wings.shown >= 1);
    }
  }

  /* ---- what is left behind ---- */
  say('wings: leaving');
  foot.end(sim);
  run(3);
  r.ok('wings: back in the seat it is shut, and no length of a wing is drawn', !sim.walkIn.state().open && chunks.every((c) => !c.group.visible) && (!I.wings.crowd || !I.wings.crowd.group.visible));
  r.ok('wings: back in the seat the curtain wall is whole', wingJets.every((j) => covered(P.F.x(j.g.link), E + PL.UP + 1.2)));
  r.ok('wings: the crash box is back', TER.OBSTACLES.every((o) => !o.walkIn));
  if (sim.quitToMenu) sim.quitToMenu();
  return r;
}

/**
 * A frame's cost at the worst view of the head house and of each wing, on Low
 * and on High. Not a pass/fail on milliseconds (a headless page's are its own):
 * the draw calls and triangles are exact, and the wings must not cost more than
 * the head.
 */
export async function perf(sim, r, say = () => {}) {
  const before = sim.settings.quality;
  const out = {};
  for (const q of ['low', 'high']) {
    say(`wings perf: ${q}`);
    sim.applySetting('quality', q);
    for (let i = 0; i < 300 && sim.qualityBuilt !== q; i++) await sleep(100);
    const X = await enter(sim, r, `wings perf ${q}`);
    if (!X) continue;
    const { PL, P, I, at, run, dt } = X;
    const gl = sim.renderer.getContext();
    const px = new Uint8Array(4);
    const wb = P.walkB0 + 2.5;
    const measure = (u, du) => {
      at(u, wb, du, 0, 90);
      const info = sim.renderer.info;
      let cpu = 0;
      let all = 0;
      const N = 150;
      const ts = [];
      for (let i = 0; i < N; i++) {
        const t0 = performance.now();
        sim.update(dt);
        sim.renderer.render(sim.scene, sim.camera);
        const t1 = performance.now();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const t2 = performance.now();
        cpu += t1 - t0;
        all += t2 - t0;
        ts.push(t2 - t0);
      }
      ts.sort((a, c) => a - c);
      return { cpu: cpu / N, frame: all / N, median: ts[N >> 1], calls: info.render.calls, tris: info.render.triangles, wingLengths: I.wings ? I.wings.shown : 0, people: (I.crowd && I.crowd.group.visible ? I.crowd.drawn : 0) + (I.wings && I.wings.crowd && I.wings.crowd.group.visible ? I.wings.crowd.drawn : 0) };
    };
    const res = {};
    // The head house: from one end of its concourse, looking down all of it.
    res.head = measure(P.cu0 + 30, 1);
    res.headMid = measure(P.mid, -1);
    for (const w of P.wings || []) {
      const name = w.s < 0 ? 'wingA' : 'wingB';
      // From a wing's far end looking back down all of it at the head; from its middle looking out; just inside it.
      res[`${name}Far`] = measure(w.outer - w.s * 30, -w.s);
      res[`${name}Mid`] = measure((w.u0 + w.u1) / 2, w.s);
      res[`${name}In`] = measure(w.inner + w.s * 20, w.s);
    }
    out[q] = res;
    const worstHead = Math.max(res.head.median, res.headMid.median);
    const wingKeys = Object.keys(res).filter((k) => /^wing/.test(k));
    const worstWing = Math.max(0, ...wingKeys.map((k) => res[k].median));
    const fmt = (m) => `${m.median.toFixed(2)} ms (${m.calls} calls, ${Math.round(m.tris / 1000)}k tris, ${m.people} people, ${m.wingLengths} lengths)`;
    r.ok(`wings perf ${q}: measured`, wingKeys.length >= 2, Object.keys(res).map((k) => `${k} ${fmt(res[k])}`).join('; '));
    r.ok(`wings perf ${q}: a frame down a wing is no dearer than the head house's worst (within 15%)`, worstWing <= worstHead * 1.15 + 0.3, `wing ${worstWing.toFixed(2)} ms, head ${worstHead.toFixed(2)} ms`);
    r.ok(`wings perf ${q}: a wing draws no more triangles than the head house's worst view`, Math.max(...wingKeys.map((k) => res[k].tris)) <= Math.max(res.head.tris, res.headMid.tris) * 1.1, `wing ${Math.max(...wingKeys.map((k) => res[k].tris))}, head ${Math.max(res.head.tris, res.headMid.tris)}`);
    X.foot.end(sim);
    run(3);
    if (sim.quitToMenu) sim.quitToMenu();
  }
  sim.applySetting('quality', before);
  for (let i = 0; i < 300 && sim.qualityBuilt !== before; i++) await sleep(100);
  if (typeof window !== 'undefined') window.__wingsPerf = out;
  return r;
}
