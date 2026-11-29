/**
 * Down a jet bridge into an aeroplane, in the page, on the real keys:
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/jetway-walk.browser.js check "" 1
 *   (… jetway-walk.browser.js gateway "" 1 for the hub; or window.__jetwayMap = 'gateway' before check)
 *
 *   - none of it is fetched or drawn from the seat, or downstairs;
 *   - from the forecourt, W and Shift alone: kerb door, hall, security, up the
 *     escalator, along the concourse to a gate with an airliner on its bridge,
 *     through the gate door, the link, the rotunda, down (or up) the tunnel,
 *     the cab, to the aeroplane's door — never through a wall, never off the
 *     floor, the camera never outside;
 *   - at the door the menu: Fly as pilot, and Co-pilot and Passenger greyed
 *     out, every button 44 px or more; E puts you in the pilot's seat of THAT
 *     type, on THAT stand, on the ground, stopped, engines off, the bridge
 *     still on the door, and the prop that stood there put away;
 *   - the same by thumb-stick and a tap on the menu's button, at another gate;
 *   - a gate with no aeroplane stays shut, and is a wall;
 *   - your own aeroplane, docked: E beside it takes you up into the cab, you
 *     can walk to the lounge and back, and O at the door puts you back in the
 *     seat you left, by the walker's own way in;
 *   - a restart leaves nothing behind: the prop back on its stand, its crew
 *     back at work, the bridge's boxes back, the apron's mesh as it was.
 *
 * On Low the airport parks no airliners (world/apron.js): the gates are all
 * shut until you bring your own, and only that half is walked.
 */
export const id = 'jetway-walk';

async function load(path) {
  try {
    return await import(path);
  } catch (e) {
    return { __error: String((e && e.message) || e) };
  }
}

export async function gateway(sim, r, say) {
  window.__jetwayMap = 'gateway';
  try {
    return await check(sim, r, say);
  } finally {
    window.__jetwayMap = null;
  }
}

export async function check(sim, r, say = () => {}) {
  const OF = await load('../../src/features/onfoot.js');
  const PL = await load('../../src/features/terminal/plan.js');
  const TER = await load('../../src/world/terrain.js');
  const UI = await load('../../src/features/staff/ui.js');
  const IA = await load('../../src/features/interact.js');
  const JW = await load('../../src/features/jetway-walk.js');
  const AS = await load('../../src/features/airport-services.js');
  r.ok('jetway: its modules load', !!(OF.onFoot && PL.planInterior && JW.JETWAY_WALK !== undefined && sim.jetway), [OF, PL, JW].map((m) => m.__error).filter(Boolean).join(' | '));
  if (!OF.onFoot || !sim.jetway) return r;
  if (!JW.JETWAY_WALK) {
    r.ok('jetway: switched off (JETWAY_WALK)', true);
    return r;
  }
  const foot = OF.onFoot;
  const dt = 1 / 60;
  const run = (n) => {
    for (let i = 0; i < n; i++) sim.update(dt);
  };
  const up = () => {
    for (const c of ['KeyW', 'ShiftLeft']) sim.key(c, false);
    if (UI.touch) UI.touch.y = 0;
  };
  const tick = () => new Promise((res) => setTimeout(res, 0));
  const fetched = () => performance.getEntriesByType('resource').some((e) => /features\/jetway\/(walk|shape|board)\.js/.test(e.name));

  say('jetway: starting');
  up();
  const map = (typeof window !== 'undefined' && (window.__jetwayMap || new URLSearchParams(location.search).get('jwmap'))) || '';
  if (map && TER.MAP.id !== map) {
    const before = sim.scenery;
    sim.setMap(map);
    for (let i = 0; i < 800 && (sim.scenery === before || TER.MAP.id !== map); i++) await new Promise((res) => setTimeout(res, 25));
  }
  await sim.startMode('free', { aircraft: 'skylark', taxi: false, startAt: 'runway' });
  run(60);
  const fetchedAtStart = fetched();
  r.ok('jetway: nothing of it in the seat', sim.jetway.state().active === -1 && !sim.scene.getObjectByName('jetway:inside'));
  sim.tap('KeyO');
  run(40);
  r.ok('jetway: on foot', foot.active);
  const lay = sim.apron.lay;
  const P = PL.planInterior(lay);
  r.ok('jetway: a terminal with gate doors', !!P && P.jets.length >= 1, P ? P.jets.length : 'no plan');
  if (!P || !P.jets.length) return r;
  const E = TER.AIRPORT.elev;
  const W = (u, b) => PL.toWorld(P, u, b);
  const ap = sim.apron;
  const vc = ap.group.getObjectByName('apron-structures');
  const sum = () => {
    const a = vc.geometry.attributes.position.array;
    let s = 0;
    for (let i = 0; i < a.length; i += 7) s += a[i];
    return s;
  };
  const shell0 = sum();
  const glass = ap.group.getObjectByName('terminal-glass');
  const glass0 = glass.geometry;

  const d0 = P.land[0];
  const out = W(d0.u, P.D + 8);
  foot.place(out.x, out.z, 0);
  for (let i = 0; i < 4000 && !sim.walkIn.state().built && !sim.walkIn.state().failed; i++) {
    sim.update(dt);
    if (i % 20 === 0) await tick();
  }
  run(5);
  r.ok('jetway: the terminal is open', sim.walkIn.state().open, JSON.stringify(sim.walkIn.state()));
  if (!sim.walkIn.state().open) return r;
  const I = sim.walkIn.inside;
  r.ok('jetway: a door for every gate with a bridge in the core, all shut', I.jets.length === P.jets.length && I.jets.every((j) => j.open === 0) && !!I.group.getObjectByName('inside:gate-doors'), I.jets.length);
  const shellOpen = sum();
  r.ok('jetway: open, the curtain wall has its doorways cut (and nothing else changed)', glass.geometry !== glass0 && glass.geometry.attributes.position.count === glass0.attributes.position.count + P.jets.length * 18, `${glass.geometry.attributes.position.count} vs ${glass0.attributes.position.count}`);

  /* ---- walking, and what is watched every frame of it ---- */
  let wall = 0;
  let wallAt = '';
  let fell = 0;
  let camOut = 0;
  let camAt = '';
  let frames = 0;
  const cam = sim.camera.position;
  const watch = () => {
    const st = sim.jetway.state();
    const S = sim.jetway.mod ? sim.jetway.mod.shape() : null;
    if (!S || !st.inside) return;
    frames++;
    const w = foot.walker;
    const f = S.floor(w.x, w.z);
    // In a room with a walker's half-width to spare of every wall, on the floor, not in the air.
    if (!S.inside(w.x, w.z, 0.2) && PL.fromWorld(P, w.x, w.z).b < 0) {
      wall++;
      if (!wallAt) wallAt = `${(w.x - S.rot.x).toFixed(2)}, ${(w.z - S.rot.z).toFixed(2)}`;
    }
    if (f === null || Math.abs(w.y - f) > 0.05 || w.air) fell++;
    const cf = S.floor(cam.x, cam.z);
    const inTerminal = PL.fromWorld(P, cam.x, cam.z).b > 0.2;
    if (!inTerminal && (cf === null || !S.inside(cam.x, cam.z, 0.05) || cam.y < cf + 0.1 || cam.y > cf + 2.5)) {
      camOut++;
      if (!camAt) camAt = `${(cam.x - S.rot.x).toFixed(2)}, ${(cam.y - S.floor0).toFixed(2)}, ${(cam.z - S.rot.z).toFixed(2)}`;
    }
  };
  /** To a point in the world on W (and Shift), or on the thumb-stick. */
  const go = (x, z, label, { tol = 0.6, secs = 90, fast = true, stick = false } = {}) => {
    const w = foot.walker;
    if (stick) UI.touch.y = fast ? 1 : 0.55;
    else {
      sim.key('KeyW', true);
      if (fast) sim.key('ShiftLeft', true);
    }
    let best = 1e9;
    let stuck = 0;
    for (let i = 0; i < secs * 60; i++) {
      const dx = x - w.x;
      const dz = z - w.z;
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
      watch();
    }
    up();
    r.ok(`jetway: reached ${label}`, false, `stopped ${best.toFixed(1)} m short at ${w.x.toFixed(1)}, ${(w.y - E).toFixed(1)}, ${w.z.toFixed(1)}: ${w.lastBlock}`);
    return false;
  };
  const walk = (u, b, label, o) => {
    const t = W(u, b);
    return go(t.x, t.z, label, o);
  };
  /**
   * Upstairs from where you stand to (u, b), round the seats, the desks and the
   * stair wells: the shortest way over the plan's own solids, then walked.
   */
  const route = (u1, b1, label, o) => {
    const here = PL.fromWorld(P, foot.walker.x, foot.walker.z);
    const y = PL.UP + PL.FLOOR;
    const solids = [...P.solids, ...(sim.walkIn.inside.extraSolids || [])].filter((s) => y + 1.75 > s.y0 && y < s.y1);
    const c = 0.25;
    const pad = 0.5;
    const blocked = (i, j) => {
      const u = i * c;
      const b = j * c;
      if (b < 0.9 || b > P.B - 0.5 || u < P.cu0 + 0.6 || u > P.cu1 - 0.6) return true;
      for (const h of P.holes) if (u > h.u0 - pad && u < h.u1 + pad && b > h.b0 - pad && b < h.b1 + pad) return true;
      for (const s of solids) if (u > s.u0 - pad && u < s.u1 + pad && b > s.b0 - pad && b < s.b1 + pad) return true;
      return false;
    };
    const key = (i, j) => i * 100003 + j;
    const s0 = [Math.round(here.u / c), Math.round(here.b / c)];
    const s1 = [Math.round(u1 / c), Math.round(b1 / c)];
    const from = new Map([[key(s0[0], s0[1]), null]]);
    let q = [s0];
    let found = false;
    while (q.length && !found) {
      const next = [];
      for (const [i, j] of q) {
        if (i === s1[0] && j === s1[1]) {
          found = true;
          break;
        }
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = key(i + di, j + dj);
          if (from.has(k) || blocked(i + di, j + dj)) continue;
          from.set(k, [i, j]);
          next.push([i + di, j + dj]);
        }
      }
      q = next;
    }
    if (!found) {
      r.ok(`jetway: a way to ${label}`, false, `none from u ${here.u.toFixed(1)} b ${here.b.toFixed(1)} to u ${u1.toFixed(1)} b ${b1.toFixed(1)}`);
      return false;
    }
    const path = [];
    for (let at = s1; at; at = from.get(key(at[0], at[1]))) path.push(at);
    path.reverse();
    // The corners only.
    for (let n = 1; n < path.length; n++) {
      const last = n === path.length - 1;
      const turn = !last && (path[n + 1][0] - path[n][0] !== path[n][0] - path[n - 1][0] || path[n + 1][1] - path[n][1] !== path[n][1] - path[n - 1][1]);
      if (!last && !turn) continue;
      if (!walk(path[n][0] * c, path[n][1] * c, label, { ...o, tol: last ? 0.5 : 0.3 })) return false;
    }
    return true;
  };
  const bridgeOf = (g) => ap.bridges.find((b) => b.st === g.stand);
  /** A gate's door as the terminal has it NOW: back in the seat for half a minute the inside is let go and built afresh. */
  const jetOf = (g) => sim.walkIn.inside.jets.find((j) => j.g.number === g.number);
  const docked = (g) => {
    const b = bridgeOf(g);
    return !!(b && b.dock && b.ext === 1 && b.target === 1 && g.stand.parked);
  };
  const withJet = I.jets.map((j) => j.g);
  const withPlane = withJet.filter(docked);
  const empty = withJet.filter((g) => !docked(g) && !(bridgeOf(g) && bridgeOf(g).visitor));

  // What the HUD is told, for the lines this feature says.
  const notes = [];
  const hudNotify = sim.hud.notify;
  sim.hud.notify = function (text, ...rest) {
    notes.push(String(text));
    return hudNotify.call(this, text, ...rest);
  };

  /** Everything checked at the aeroplane's door, then the way in `how` ('key' or 'tap'). */
  const board = async (g, how, tag) => {
    const S = sim.jetway.mod.shape();
    const st = g.stand;
    const tg = st.parked;
    const typeId = tg.info.typeId;
    run(5);
    const menu = sim.jetway.state().menu;
    const btns = menu.el ? [...menu.el.querySelectorAll('button')] : [];
    const rects = btns.map((b) => b.getBoundingClientRect());
    r.ok(`jetway${tag}: the menu is up at the aeroplane's door`, menu.shown && btns.length === 3 && menu.el.classList.contains('on'), menu.el ? menu.el.innerText.replace(/\n/g, ' / ') : 'no menu');
    // Co-pilot is live in an airliner (features/copilot, 2026-11-28); Passenger is still the next lane.
    r.ok(`jetway${tag}: Fly as pilot and Fly as co-pilot work; Passenger is greyed out, coming soon`, btns.length === 3 && !btns[0].disabled && /pilot/i.test(btns[0].textContent) && !btns[1].disabled && /co-pilot/i.test(btns[1].textContent) && btns[2].disabled && /coming soon/i.test(btns[2].textContent), btns.map((b) => `${b.textContent}${b.disabled ? ' (off)' : ''}`).join(' / '));
    r.ok(`jetway${tag}: every button is a thumb's size`, rects.length === 3 && rects.every((q) => q.height >= 44 && q.width >= 44), rects.map((q) => `${q.width | 0}x${q.height | 0}`).join(' '));
    const f = IA.interactState().focus;
    r.ok(`jetway${tag}: E is "Fly as pilot"`, !!f && f.id === 'jetway:pilot', f ? f.label : 'nothing in focus');
    r.ok(`jetway${tag}: the prompt says so (O gets you in too)`, /as pilot/i.test(foot.snapshot().prompt || ''), foot.snapshot().prompt);
    const prop = ap.parked.find((q) => q.stand === st);
    const crew = ap.crews.find((c) => c.tg === tg);
    if (how === 'tap') btns[0].dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch' }));
    else sim.tap('KeyE');
    run(3);
    for (let i = 0; i < 400 && (foot.active || sim.state !== 'flying' || !sim.aircraftType || sim.aircraftType.id !== typeId || !sim.jetway.state().taken); i++) await new Promise((res) => setTimeout(res, 25));
    if (sim.state === 'paused') sim.resume();
    run(150);
    const ac = sim.aircraft;
    r.ok(`jetway${tag}: in the pilot's seat of that type`, !foot.active && sim.state === 'flying' && sim.aircraftType.id === typeId, `${sim.aircraftType.id} (wanted ${typeId}), ${sim.state}`);
    const off = Math.hypot(ac.pos.x - tg.ox, ac.pos.z - tg.oz);
    const dh = Math.abs(((ac.heading - tg.heading + 540) % 360) - 180);
    r.ok(`jetway${tag}: exactly where the prop stood, facing as it did`, off < 0.6 && dh < 1.5, `${off.toFixed(2)} m, ${dh.toFixed(1)} deg`);
    r.ok(`jetway${tag}: on the ground, whole, stopped, engines off, nothing held over the controls`, ac.onGround && !ac.crashed && !ac.engineOn && (ac.groundSpeed || 0) < 0.3 && Math.abs(ac.pos.y - tg.oy) < 0.6 && !sim.override && sim.input.throttleTarget === 0, `gs ${(ac.groundSpeed || 0).toFixed(2)}, y ${(ac.pos.y - tg.oy).toFixed(2)}, engine ${ac.engineOn}, override ${!!sim.override}`);
    const e = prop.meshes[0].instanceMatrix.array;
    const wore = String(prop.key).split('|')[1];
    r.ok(`jetway${tag}: in the paint the prop wore, for this flight only`, sim.flightPaint === wore, `${sim.flightPaint} (prop ${wore})`);
    r.ok(`jetway${tag}: the prop is put away, not left under you`, e[prop.index * 16] === 0 && e[prop.index * 16 + 5] === 0 && st.parked === null);
    const b = bridgeOf(g);
    r.ok(`jetway${tag}: the bridge is still on the door, and is yours`, b.ext === 1 && b.target === 1 && b.visitor === 'player' && ap.bridgeCab.instanceMatrix.array[b.slot * 16] !== 0, `${b.ext} ${b.visitor}`);
    r.ok(`jetway${tag}: the crew that worked the prop has stood down`, !crew || crew.state !== 'working');
    r.ok(`jetway${tag}: the hollow bridge is gone and the apron's mesh is whole again`, !sim.scene.getObjectByName('jetway:inside') && Math.abs(sum() - shell0) < 1e-3 && sim.jetway.state().active === -1, `${sum() - shell0}`);
    r.ok(`jetway${tag}: back in the seat the terminal is shut and its glass whole`, !sim.walkIn.state().open && glass.geometry === glass0);
    r.ok(`jetway${tag}: the menu is off the screen`, !sim.jetway.state().menu.shown && !menu.el.classList.contains('on'));
    return { st, tg, prop, crew, S };
  };

  /** From upstairs at the gate, through the door and down the bridge to the aeroplane. */
  const downBridge = async (g, tag, o = {}) => {
    if (!route(g.link, 3.25, `${tag} the gate's roped lane`, o)) return null;
    for (let i = 0; i < 400 && !(sim.jetway.state().ready && jetOf(g).open === 1); i++) {
      sim.update(dt);
      if (i % 20 === 0) await tick();
    }
    const st = sim.jetway.state();
    r.ok(`jetway${tag}: at a gate with an airliner on its bridge, the door slides open`, st.ready && st.gate === g.number && jetOf(g).open === 1, JSON.stringify({ ready: st.ready, gate: st.gate, who: st.who }));
    if (!st.ready) return null;
    const S = sim.jetway.mod.shape();
    const b = bridgeOf(g);
    r.ok(`jetway${tag}: only that bridge's boxes are put away, and a hollow one stands in`, ap.bridgeCab.instanceMatrix.array[b.slot * 16] === 0 && st.folded > 50 && !!sim.scene.getObjectByName('jetway:inside') && ap.bridges.every((q) => q === b || ap.bridgeCab.instanceMatrix.array[q.slot * 16] !== 0), `${st.folded} triangles folded`);
    r.ok(`jetway${tag}: the bridge's floor meets the concourse's`, Math.abs(S.floor0 - (E + PL.UP + PL.FLOOR)) < 0.02, (S.floor0 - E).toFixed(3));
    go(S.doorSpot.x, S.doorSpot.z, `${tag} the gate door`, { ...o, tol: 0.45, fast: false });
    go(S.rot.x, S.rot.z, `${tag} the rotunda`, { ...o, fast: false });
    r.ok(`jetway${tag}: on the bridge, in the building's light`, sim.jetway.state().inside && sim.walkIn.state().indoors);
    const mid = S.tun.at(S.L * 0.5, 0);
    go(mid.x, mid.z, `${tag} half way down the tunnel`, o);
    const y = foot.walker.y;
    const lo = Math.min(S.floor0, S.cabFloor);
    const hi = Math.max(S.floor0, S.cabFloor);
    r.ok(`jetway${tag}: the tunnel slopes to the aeroplane's sill`, y >= lo - 0.01 && y <= hi + 0.01 && (hi - lo < 0.1 || (y > lo + 0.05 && y < hi - 0.05)), `${(y - E).toFixed(2)} between ${(S.floor0 - E).toFixed(2)} and ${(S.cabFloor - E).toFixed(2)}`);
    go(S.dock.x, S.dock.z, `${tag} the cab`, o);
    // (As near the mouth as the aeroplane's own skin lets you: its box is as wide as its widest frame.)
    go(S.mouth.x, S.mouth.z, `${tag} the aeroplane's door`, { ...o, tol: 1.1, fast: false });
    r.ok(`jetway${tag}: at the sill`, Math.abs(foot.walker.y - S.cabFloor) < 0.02 && Math.abs(S.cabFloor - (g.stand.parked ? g.stand.parked.oy + g.stand.parked.info.sill : S.cabFloor)) < 0.12, (foot.walker.y - E).toFixed(2));
    // Leaning on the mouth: the aeroplane's skin is not walked through, nor the gap fallen down.
    const w = foot.walker;
    sim.key('KeyW', true);
    for (let i = 0; i < 120; i++) {
      foot.setCamera((Math.atan2(S.fwd.x, -S.fwd.z) * 180) / Math.PI, -6);
      sim.update(dt);
      watch();
    }
    up();
    r.ok(`jetway${tag}: the cab's mouth is as far as you go on foot`, S.cab.along(w.x, w.z) < 2.5 - 0.3 && Math.abs(w.y - S.cabFloor) < 0.02, S.cab.along(w.x, w.z).toFixed(2));
    return S;
  };

  if (withPlane.length) {
    /* ---- the long way, on the keys ---- */
    say('jetway: the walk from the forecourt');
    walk(d0.u, P.D + 2.4, 'the kerb door');
    run(50);
    walk(d0.u, P.D - 2.5, 'the hall');
    const lane = P.sec.lanes[1].u + 2;
    walk(d0.u, P.B + 3.5, 'the front of the hall');
    walk(lane, P.B + 3.5, 'a security lane');
    walk(lane, P.B - 6.3, 'through security');
    r.ok('jetway: downstairs, nothing of it is fetched or made', (fetchedAtStart || !fetched()) && sim.jetway.state().active === -1, `${fetchedAtStart} ${fetched()}`);
    const es = P.stairs[0];
    const bm = (es.b0 + es.b1) / 2;
    walk(es.u0 - 0.2, bm, 'the foot of the escalator');
    walk(es.uFoot + PL.STAIR_LEN + 1.4, bm, 'the top of the escalator');
    walk(es.uFoot + PL.STAIR_LEN + 1.4, P.walkB0 + 2.5, 'the walkway');
    r.ok('jetway: upstairs', Math.abs(foot.walker.y - E - PL.UP - PL.FLOOR) < 0.2, (foot.walker.y - E).toFixed(2));
    // The nearest gate with an aeroplane on it.
    const here = PL.fromWorld(P, foot.walker.x, foot.walker.z).u;
    const g1 = withPlane.slice().sort((a, c) => Math.abs(a.link - here) - Math.abs(c.link - here))[0];
    walk(g1.link, P.walkB0 + 2.5, `the walkway at gate ${g1.number}`);
    const walked0 = foot.walker.walked;
    if (!(await downBridge(g1, ''))) return r;
    r.ok('jetway: it was walked, not jumped to', foot.walker.walked - walked0 > 20, (foot.walker.walked - walked0).toFixed(1));
    r.ok('jetway: never through a wall of the bridge', frames > 300 && wall === 0, `${wall} of ${frames} frames, first at ${wallAt}`);
    r.ok('jetway: never off its floor', fell === 0, fell);
    r.ok('jetway: the camera stayed inside with you', camOut <= 3, `${camOut} of ${frames} frames, first at ${camAt}`);
    const one = await board(g1, 'key', '');

    /* ---- a restart: all of it back ---- */
    say('jetway: a restart');
    await sim.startMode('free', { aircraft: 'skylark', taxi: false, startAt: 'runway' });
    run(30);
    const e = one.prop.meshes[0].instanceMatrix.array;
    r.ok('jetway: a new flight is in your own paint again', !sim.flightPaint, String(sim.flightPaint));
    r.ok('jetway: a new flight puts the prop back on its stand', e[one.prop.index * 16] !== 0 && one.st.parked === one.tg && !sim.jetway.state().taken && !(lay.undrawn && lay.undrawn.has(one.st)));
    r.ok('jetway: ...its crew back at work', !one.crew || one.crew.state === 'working');
    const b1 = bridgeOf(g1);
    r.ok('jetway: ...and the bridge on its door, nobody\'s visitor', b1.ext === 1 && b1.target === 1 && !b1.visitor && !!b1.dock);

    /* ---- the same on a touch screen, at another gate ---- */
    const g2 = withPlane.find((g) => g !== g1);
    if (UI && UI.touch && g2) {
      say('jetway: by thumb-stick');
      sim.tap('KeyO');
      run(40);
      const k = W(d0.u, P.D + 8);
      foot.place(k.x, k.z, 0);
      for (let i = 0; i < 4000 && !sim.walkIn.state().open; i++) {
        sim.update(dt);
        if (i % 20 === 0) await tick();
      }
      // Up to the gate lounge (the way up was walked above), then the stick alone.
      const a = W(g2.link + 6, P.walkB0 + 1);
      foot.place(a.x, a.z, 0);
      foot.walker.y = E + PL.UP + PL.FLOOR;
      run(2);
      foot.walker.y = E + PL.UP + PL.FLOOR;
      run(10);
      wall = 0;
      fell = 0;
      camOut = 0;
      frames = 0;
      wallAt = '';
      camAt = '';
      if (!(await downBridge(g2, ' (touch)', { stick: true }))) return r;
      r.ok('jetway (touch): the stick walks the whole bridge, in its walls and on its floor', frames > 300 && wall === 0 && fell === 0 && camOut <= 3, `${wall} wall, ${fell} fell, ${camOut} camera of ${frames}, ${wallAt} ${camAt}`);
      await board(g2, 'tap', ' (touch)');
      await sim.startMode('free', { aircraft: 'skylark', taxi: false, startAt: 'runway' });
      run(30);
    }
  } else {
    r.ok('jetway: no airliners parked at this quality: the gates wait for yours', sim.qualityBuilt === 'low' || sim.qualityBuilt === 'medium' || ap.parked.length === 0, sim.qualityBuilt);
  }

  /* ---- a gate with no aeroplane ---- */
  if (empty.length) {
    say('jetway: an empty gate');
    if (!foot.active) {
      sim.tap('KeyO');
      run(40);
      const k = W(d0.u, P.D + 8);
      foot.place(k.x, k.z, 0);
      for (let i = 0; i < 4000 && !sim.walkIn.state().open; i++) {
        sim.update(dt);
        if (i % 20 === 0) await tick();
      }
    }
    const g = empty[0];
    const a = W(g.link, 4);
    foot.place(a.x, a.z, 0);
    foot.walker.y = E + PL.UP + PL.FLOOR;
    run(2);
    foot.walker.y = E + PL.UP + PL.FLOOR;
    const w = foot.walker;
    const t = W(g.link, -3);
    sim.key('KeyW', true);
    sim.key('ShiftLeft', true);
    for (let i = 0; i < 300; i++) {
      foot.setCamera((Math.atan2(t.x - w.x, -(t.z - w.z)) * 180) / Math.PI, -6);
      sim.update(dt);
    }
    up();
    const at = PL.fromWorld(P, w.x, w.z);
    const j = jetOf(g);
    r.ok('jetway: a gate with no aeroplane stays shut', j.open === 0 && !j.want && sim.jetway.state().active === -1);
    r.ok('jetway: ...and its door is a wall', at.b > PL.JET.b1 + 0.25 && Math.abs(w.y - E - PL.UP - PL.FLOOR) < 0.02, `b ${at.b.toFixed(2)}, ${w.lastBlock}`);
    r.ok('jetway: ...and it says why', /no aircraft at this gate/i.test(notes.join(' | ')), notes.slice(-3).join(' | '));
    r.ok('jetway: ...and no bridge was hollowed for it', !sim.scene.getObjectByName('jetway:inside') && Math.abs(sum() - shellOpen) < 1e-3, sum() - shellOpen);
    foot.end(sim);
    run(3);
  }

  /* ---- your own aeroplane on a bridge ---- */
  say('jetway: your own aeroplane');
  let mine = null;
  let myGate = null;
  // (A gate start picks any free stand that fits: on a hub, most are out along the wings. A few goes at one in the fitted core.)
  for (let attempt = 0; attempt < 6 && !myGate; attempt++) {
    await sim.startMode('free', { aircraft: 'a320', startAt: 'gate' });
    if (sim.state === 'paused') sim.resume();
    mine = null;
    for (let i = 0; i < 40; i++) {
      run(60);
      await tick();
      mine = ap.bridges.find((b) => b.visitor === 'player' && b.ext === 1);
      if (mine || (i > 2 && !ap.bridges.some((b) => b.visitor === 'player'))) break;
    }
    myGate = mine ? withJet.find((g) => g.stand === mine.st) || null : null;
  }
  if (!mine || !myGate) {
    // Every stand in the fitted core taken, or the gate start put it outside the core: nothing to walk here.
    r.ok('jetway: your own aeroplane found no bridge in the walked part of the terminal (not a failure)', true);
  } else {
    const engine = sim.aircraft.engineOn;
    const acRef = sim.aircraft;
    sim.tap('KeyO');
    for (let i = 0; i < 400 && !(sim.walkIn.state().open && sim.jetway.mod); i++) {
      run(5);
      await new Promise((res) => setTimeout(res, 10));
    }
    run(10);
    const myJet = jetOf(myGate);
    r.ok('jetway: stepped down beside it as ever', foot.active && foot.walker.y - E < 0.5);
    const f = IA.interactState().focus;
    r.ok('jetway: E beside your own docked aeroplane is "Leave by the jet bridge"', !!f && f.id === 'jetway:up', f ? f.label : 'nothing');
    sim.tap('KeyE');
    for (let i = 0; i < 300 && !sim.jetway.state().inside; i++) {
      sim.update(dt);
      if (i % 20 === 0) await tick();
    }
    run(20);
    const S = sim.jetway.mod.shape();
    r.ok('jetway: ...and puts you in the cab, on its floor', sim.jetway.state().inside && !!S && Math.abs(foot.walker.y - S.cabFloor) < 0.02 && S.cab.inside(foot.walker.x, foot.walker.z, 0.3));
    if (S) {
      r.ok('jetway: no boarding menu until you turn back to the door', !sim.jetway.state().menu.shown);
      wall = 0;
      fell = 0;
      camOut = 0;
      frames = 0;
      wallAt = '';
      camAt = '';
      go(S.rot.x, S.rot.z, 'the rotunda, from the cab');
      go(S.doorSpot.x, S.doorSpot.z, 'the gate door, from the bridge', { tol: 0.45, fast: false });
      walk(myJet.g.link, 2.6, 'the gate lounge');
      r.ok('jetway: up the bridge and into the gate lounge', !sim.jetway.state().inside && Math.abs(foot.walker.y - E - PL.UP - PL.FLOOR) < 0.02 && PL.fromWorld(P, foot.walker.x, foot.walker.z).b > 2);
      go(S.doorSpot.x, S.doorSpot.z, 'the gate door again', { tol: 0.45, fast: false });
      go(S.rot.x, S.rot.z, 'the rotunda again', { fast: false });
      /*
       * The bridge pulls back with you on it (the aeroplane leaving, the crew
       * taking it away): nobody rides a moving tunnel. You are stood in the
       * gate lounge, the door shuts, and the bridge is the apron's again.
       */
      const ejected0 = sim.jetway.state().stats.ejected;
      // (The ground crew's own way of taking a bridge off the door and keeping it off: airport-services.js.)
      AS.holdBridgeBack(sim, true);
      run(3);
      const lounge = PL.fromWorld(P, foot.walker.x, foot.walker.z);
      r.ok('jetway: a bridge that pulls back puts you in the gate lounge, on its floor', sim.jetway.state().stats.ejected === ejected0 + 1 && lounge.b > 1.5 && lounge.b < 4 && Math.abs(lounge.u - myJet.g.link) < 1 && Math.abs(foot.walker.y - E - PL.UP - PL.FLOOR) < 0.02 && sim.jetway.state().active === -1, `u ${lounge.u.toFixed(1)} b ${lounge.b.toFixed(1)}`);
      r.ok('jetway: ...and its boxes are back while it moves', ap.bridgeCab.instanceMatrix.array[mine.slot * 16] !== 0 && !sim.scene.getObjectByName('jetway:inside') && Math.abs(sum() - shellOpen) < 1e-3);
      r.ok('jetway: ...and the door is shutting behind you', myJet.open < 1 && !myJet.want, `${myJet.open} ${myJet.want}`);
      // It comes back to the door (the aeroplane never left), and opens for you again.
      AS.holdBridgeBack(sim, false);
      for (let i = 0; i < 60 && !(mine.ext === 1 && mine.target === 1); i++) {
        run(30);
        await tick();
      }
      for (let i = 0; i < 400 && !(sim.jetway.state().ready && myJet.open === 1); i++) {
        sim.update(dt);
        if (i % 20 === 0) await tick();
      }
      r.ok('jetway: docked again, the door opens again', sim.jetway.state().ready && myJet.open === 1, `ext ${mine.ext} target ${mine.target} visitor ${mine.visitor} dock ${!!mine.dock} open ${myJet.open} want ${myJet.want} y ${(foot.walker.y - E).toFixed(2)} b ${PL.fromWorld(P, foot.walker.x, foot.walker.z).b.toFixed(2)} ${JSON.stringify({ ...sim.jetway.state(), menu: 0 })}`);
      go(S.doorSpot.x, S.doorSpot.z, 'the gate door, after the bridge came back', { tol: 0.45, fast: false });
      go(S.rot.x, S.rot.z, 'the rotunda, after the bridge came back', { fast: false });
      go(S.dock.x, S.dock.z, 'the cab again');
      go(S.mouth.x, S.mouth.z, 'your aeroplane\'s door', { tol: 1.1, fast: false });
      run(5);
      r.ok('jetway: both ways, in its walls, on its floor, the camera inside', frames > 300 && wall === 0 && fell === 0 && camOut <= 3, `${wall} wall, ${fell} fell, ${camOut} camera of ${frames}, ${wallAt} ${camAt}`);
      const menu = sim.jetway.state().menu;
      r.ok('jetway: the menu at your own door', menu.shown && /pilot/i.test(menu.el.innerText));
      r.ok('jetway: the prompt is the way in', /pilot|get in/i.test(foot.snapshot().prompt || ''), foot.snapshot().prompt);
      sim.tap('KeyO');
      run(40);
      r.ok('jetway: back in the seat you left: the same aeroplane, its engines coming back if they were running', !foot.active && sim.aircraft === acRef && sim.aircraftType.id === 'a320' && !sim.override && (engine ? sim.aircraft.engineOn || sim.aircraft.starting > 0 : !sim.aircraft.engineOn), `${sim.aircraftType.id} foot ${foot.active} same ${sim.aircraft === acRef} override ${!!sim.override} engine ${sim.aircraft.engineOn} was ${engine}`);
      r.ok('jetway: ...and the bridge as it was', mine.ext === 1 && mine.visitor === 'player' && ap.bridgeCab.instanceMatrix.array[mine.slot * 16] !== 0 && !sim.scene.getObjectByName('jetway:inside') && Math.abs(sum() - shell0) < 1e-3);
    }
  }
  if (foot.active) foot.end(sim);
  sim.hud.notify = hudNotify;
  await sim.startMode('free', { aircraft: 'skylark', taxi: false, startAt: 'runway' });
  run(30);
  r.ok('jetway: a restart leaves nothing behind', !sim.scene.getObjectByName('jetway:inside') && Math.abs(sum() - shell0) < 1e-3 && glass.geometry === glass0 && sim.jetway.state().active === -1 && !sim.jetway.state().taken && ap.bridges.every((b) => !b.st.parked || ap.bridgeCab.instanceMatrix.array[b.slot * 16] !== 0));

  /* ---- the world rebuilt under a taken aeroplane (a change of detail in the middle of the flight) ---- */
  if (withPlane.length) {
    say('jetway: a rebuild with a taken aeroplane');
    sim.tap('KeyO');
    run(40);
    const k = W(d0.u, P.D + 8);
    foot.place(k.x, k.z, 0);
    for (let i = 0; i < 4000 && !sim.walkIn.state().open; i++) {
      sim.update(dt);
      if (i % 20 === 0) await tick();
    }
    const g = withPlane[0];
    const a = W(g.link, 3.2);
    foot.place(a.x, a.z, 0);
    foot.walker.y = E + PL.UP + PL.FLOOR;
    run(2);
    foot.walker.y = E + PL.UP + PL.FLOOR;
    const jet = sim.walkIn.inside.jets.find((j) => j.g.number === g.number);
    for (let i = 0; i < 600 && !(sim.jetway.state().ready && jet.open === 1); i++) {
      sim.update(dt);
      if (i % 20 === 0) await tick();
    }
    const S = sim.jetway.mod.shape();
    if (S) {
      // (The walk is proved above: this is about what happens after.)
      foot.place(S.mouth.x - S.fwd.x * 0.6, S.mouth.z - S.fwd.z * 0.6, 0);
      foot.walker.y = S.cabFloor;
      run(5);
      const typeId = g.stand.parked.info.typeId;
      const number = g.stand.number;
      sim.tap('KeyE');
      run(3);
      for (let i = 0; i < 400 && (foot.active || !sim.jetway.state().taken); i++) await new Promise((res) => setTimeout(res, 25));
      if (sim.state === 'paused') sim.resume();
      run(30);
      const at = { x: sim.aircraft.pos.x, z: sim.aircraft.pos.z };
      sim.buildWorld(sim.settings.quality);
      for (let i = 0; i < 40; i++) {
        run(5);
        await tick();
      }
      const ap2 = sim.apron;
      const st2 = ap2.lay.stands.find((q) => q.number === number);
      const prop2 = ap2.parked.find((q) => q.stand === st2);
      const e2 = prop2 ? prop2.meshes[0].instanceMatrix.array : null;
      r.ok('jetway: a world rebuilt under your taken aeroplane does not park the prop through it', ap2 !== ap && !!prop2 && e2[prop2.index * 16] === 0 && st2.parked === null && !!sim.jetway.state().taken && sim.aircraftType.id === typeId && Math.hypot(sim.aircraft.pos.x - at.x, sim.aircraft.pos.z - at.z) < 0.5, `${ap2 !== ap} ${!!prop2} ${e2 ? e2[prop2.index * 16] : ''} ${st2.parked === null}`);
      await sim.startMode('free', { aircraft: 'skylark', taxi: false, startAt: 'runway' });
      run(30);
      r.ok('jetway: ...and the next flight puts it back', !!prop2 && e2[prop2.index * 16] !== 0 && !!st2.parked && !sim.jetway.state().taken);
    } else r.ok('jetway: a bridge to board for the rebuild check', false);
  }
  if (sim.quitToMenu) sim.quitToMenu();
  return r;
}
