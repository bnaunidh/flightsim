/**
 * Christmas in the walk-in terminal (features/terminal/festive.js), in the
 * page, on the real keys and the real pixels:
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/festive-terminal.browser.js check "" 1
 *
 *   1. ON. With the holiday decorations up, the terminal a walker comes to is
 *      dressed: the tree in the hall, garlands, wreaths, ornaments, the shops'
 *      trees, poinsettias — two meshes and one Points draw inside the
 *      building's own group, built a part a frame with no hitch, fetched only
 *      now; "Season's Greetings" along the foot of the departures board.
 *   2. STEADY. Nothing of it changes from one frame to the next.
 *   3. NO NEW TRAPS. The walk a passenger makes — kerb door, hall, a security
 *      lane, up the escalator, a gate, into a shop and out — is walked on W
 *      and Shift with the decorations up, without being stopped; the tree, a
 *      shop's tree and a pot by the seats stop a walker (nobody walks through
 *      them), and none of them is in a wall, a doorway or the crowd's way.
 *   4. OFF. Holiday decorations off: nothing of it is in the scene, its
 *      geometry is freed, the board has its tenth flight back, and a walker
 *      walks through where the tree stood. On again: back up.
 *   5. FLICKER, measured (tests/flicker-probe.js, the flash gate's own
 *      measure): walking and running past the tree, along the check-in
 *      garlands and along the shopfronts, decorations up against decorations
 *      down — up adds no more than the gate's own line.
 *
 * window.__festCfg = { noFlicker: true } leaves the pixel measure out;
 * { map: 'gateway' } walks a hub's terminal.
 */
export const id = 'festive-terminal';

export async function check(sim, r, say = () => {}) {
  const cfg = (typeof window !== 'undefined' && window.__festCfg) || {};
  const ok = (name, pass, detail = '') => r.ok(`festive-terminal: ${name}`, !!pass, detail);
  const log = (m) => say(`festive-terminal: ${m}`);
  const OF = await import('../../src/features/onfoot.js');
  const PL = await import('../../src/features/terminal/plan.js');
  const TER = await import('../../src/world/terrain.js');
  const FEST = await import('../../src/features/festive.js');
  const foot = OF.onFoot;
  const dt = 1 / 60;
  const run = (n) => {
    for (let i = 0; i < n; i++) sim.update(dt);
  };
  const keysUp = () => {
    for (const c of ['KeyW', 'ShiftLeft']) sim.key(c, false);
  };
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e));
  window.addEventListener('error', onErr);
  const origCE = console.error;
  console.error = (...a) => {
    errors.push(a.map(String).join(' ').slice(0, 200));
    origCE.apply(console, a);
  };
  const festiveWas = sim.settings.festive;
  const autoWas = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  try {
    keysUp();
    sim.settings.festive = 'on';
    if (cfg.map) sim.setMap(cfg.map);
    await sim.startMode('free', { aircraft: 'skylark', taxi: false, time: 'day', condition: 'clear' });
    run(90);
    ok('the decorations are up (Settings → Graphics → Holiday decorations: on)', FEST.festiveOn(), `festive ${sim.settings.festive}`);
    ok('from the seat nothing of the terminal\'s Christmas is fetched or built (there is no terminal inside at all)', !sim.walkIn.inside && !sim.walkIn.state().built);
    sim.tap('KeyO');
    run(40);
    const lay = sim.apron.lay;
    const P = PL.planInterior(lay);
    ok('on foot at a terminal that can be walked into', foot.active && !!P);
    if (!P || !foot.active) return r;
    const E = TER.AIRPORT.elev;
    const W = (u, b) => PL.toWorld(P, u, b);
    const d0 = P.land[0];
    const o = W(d0.u, P.D + 8);
    foot.place(o.x, o.z, 0);
    let longest = 0;
    for (let i = 0; i < 6000 && !sim.walkIn.state().built && !sim.walkIn.state().failed; i++) {
      const t0 = performance.now();
      sim.update(dt);
      longest = Math.max(longest, performance.now() - t0);
      if (i % 20 === 0) await new Promise((res) => setTimeout(res, 0));
    }
    run(10);
    const st = sim.walkIn.state();
    const I = sim.walkIn.inside;
    ok('the terminal is built and open', st.built && st.open && !!I, JSON.stringify(st));
    if (!I || !st.open) return r;

    /* ---- 1. on ---- */
    log('decorations up');
    const F = I.fest;
    const inGroup = () => !!I.group.getObjectByName('inside:festive');
    ok('ON: the decorations are built with the building, inside its own group, and fetched only now', !!F && I.festOn && inGroup() && F.group.visible && !!I.festMod, F ? JSON.stringify(F.stats) : 'not built');
    if (!F) return r;
    const s = F.stats;
    ok('ON: a big tree in the main hall with baubles, a star and presents under it', s.trees === 1 && s.baubles >= 20 && s.presents >= 12 && !!F.plan.tree && F.plan.tree.h >= 6, JSON.stringify(F.plan.tree));
    ok('ON: garlands with steady warm lights and bows along the hall\'s wall, the check-in canopies and the shopfronts', s.garlands >= P.islands.length + 2 + 3 && s.bulbs >= 150 && s.bows >= 20, `${s.garlands} garlands, ${s.metres} m, ${s.bulbs} bulbs, ${s.bows} bows`);
    ok('ON: wreaths at the gates and on the hall\'s columns; stars and snowflakes under the ceiling', s.wreaths >= P.gates.filter((g) => g.jet).length * 2 + 4 && s.ornaments >= 6, `${s.wreaths} wreaths, ${s.ornaments} ornaments`);
    ok('ON: a small tree in every shop, poinsettias by the seating and on the desks', s.displays === P.shops.filter((q) => !q.wing).length && s.poinsettias >= 10, `${s.displays} shop trees, ${s.poinsettias} poinsettias`);
    const kids = F.group.children;
    ok('ON: cheap: two merged meshes and one Points draw, unlit like the rest of the building', kids.length === 3 && kids.filter((q) => q.isMesh && q.material.isMeshBasicMaterial).length === 2 && kids.filter((q) => q.isPoints).length === 1 && s.tris < 80000, `${s.tris} triangles`);
    ok('ON: no hitch on the way to the doors: no build step, and no frame, is long', st.longestStep < 24 && longest < 60, `longest step ${st.longestStep.toFixed(1)} ms, longest frame ${longest.toFixed(1)} ms`);
    // The board: its foot is the greeting's deep red band.
    const bg = I.boardCanvas.getContext('2d');
    const px = (x, y) => Array.from(bg.getImageData(x, y, 1, 1).data.slice(0, 3));
    run(30);
    const foot0 = px(300, 500);
    ok('ON: "Season\'s Greetings · Happy Holidays" along the foot of the departures board', foot0[0] > 90 && foot0[0] > foot0[1] * 2.5 && foot0[0] > foot0[2] * 2.5, `rgb ${foot0}`);

    /* ---- 2. steady ---- */
    const sig = () => kids.map((q) => `${q.geometry.attributes.position.version}/${q.geometry.attributes.color.version}/${q.material.version}/${q.visible}/${q.material.opacity}/${q.material.color.getHex()}/${q.material.size || 0}`).join(',');
    const s0 = sig();
    run(120);
    ok('STEADY: no light, colour or shape of it changes over two seconds (nothing blinks, twinkles or chases)', sig() === s0 && typeof F.update !== 'function', s0);

    /* ---- 3. no new traps ---- */
    log('the walk');
    const extra = [...(I.extraSolids || []), ...F.plan.solids];
    let leak = 0;
    const walk = (u, b, label, tol = 0.9, secs = 90) => {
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
          keysUp();
          return true;
        }
        if (d < best - 0.05) {
          best = d;
          stuck = 0;
        } else if (++stuck > 240) break;
        foot.setCamera((Math.atan2(dx, -dz) * 180) / Math.PI, -6);
        sim.update(dt);
        const q = PL.fromWorld(P, w.x, w.z);
        if (q.u > P.cu0 + 0.2 && q.u < P.cu1 - 0.2 && q.b > 0.3 && q.b < P.D - 0.3 && [...P.solids, ...extra].some((k) => w.y - E + 1.2 > k.y0 && w.y - E + 0.1 < k.y1 && q.u > k.u0 + 0.05 && q.u < k.u1 - 0.05 && q.b > k.b0 + 0.05 && q.b < k.b1 - 0.05)) leak++;
      }
      keysUp();
      ok(`the walk: reached ${label}`, false, `stopped ${best.toFixed(1)} m short: ${w.lastBlock}`);
      return false;
    };
    const a0 = W(d0.u, P.D + 6);
    foot.place(a0.x, a0.z, 0);
    run(20);
    const es = P.stairs[0];
    const bm = (es.b0 + es.b1) / 2;
    const lane = P.sec.lanes[1].u + 2;
    const gate = P.gates[0];
    const shop = P.shops.find((q) => q.kind === 'coffee' && !q.wing);
    const route = [
      [d0.u, P.D + 2.4, 'the kerb door'], [d0.u, P.D - 2.5, 'the hall'], [d0.u, P.B + 3.5, 'the front of the hall'], [lane, P.B + 3.5, 'a security lane'],
      [lane, P.B - 6.3, 'through security'], [es.u0 - 0.2, bm, 'the foot of the escalator'], [es.uFoot + PL.STAIR_LEN + 1.4, bm, 'the top'],
      [es.uFoot + PL.STAIR_LEN + 1.4, P.walkB0 + 2.5, 'the walkway'], [gate.u, P.walkB0 + 1, `gate ${gate.number}`],
      [(shop.u0 + shop.u1) / 2, P.walkB0 + 2.5, 'the walkway at the coffee shop'], [(shop.u0 + shop.u1) / 2, shop.b0 + 0.8, 'inside the coffee shop'], [(shop.u0 + shop.u1) / 2, P.walkB0 + 2.5, 'back on the walkway'],
    ];
    let reached = 0;
    for (const [u, b, label] of route) {
      if (!walk(u, b, label)) break;
      reached++;
    }
    ok('NO NEW TRAPS: kerb door → hall → security → up the escalator → a gate → into a shop and out, on W and Shift, never stopped', reached === route.length, `${reached} of ${route.length} legs`);
    ok('NO NEW TRAPS: never once inside a wall or a decoration', leak === 0, leak);
    // And straight across the hall past the tree, both sides of it.
    const t = F.plan.tree;
    let across = 0;
    for (const side of [-1, 1]) {
      const a = W(t.u + side * (t.r + 1.6), P.D - 2.5);
      foot.place(a.x, a.z, 0);
      run(10);
      if (walk(t.u + side * (t.r + 1.6), P.B + 9.2, `the far side of the tree (${side < 0 ? 'one' : 'the other'} side)`, 0.9, 30)) across++;
    }
    ok('NO NEW TRAPS: there is room to walk past the tree on both sides of it', across === 2, across);
    const into = (q, fromU, fromB, label, y = 0) => {
      const mu = (q.u0 + q.u1) / 2;
      const mb = (q.b0 + q.b1) / 2;
      const a = W(mu + fromU, mb + fromB);
      foot.place(a.x, a.z, 0);
      if (y) foot.walker.y = E + y;
      run(20);
      const w = foot.walker;
      const c = W(mu, mb);
      sim.key('KeyW', true);
      for (let i = 0; i < 220; i++) {
        foot.setCamera((Math.atan2(c.x - w.x, -(c.z - w.z)) * 180) / Math.PI, -6);
        sim.update(dt);
      }
      keysUp();
      const at = PL.fromWorld(P, w.x, w.z);
      return { stopped: Math.abs(at.b - mb) > (q.b1 - q.b0) / 2 + 0.1 || Math.abs(at.u - mu) > (q.u1 - q.u0) / 2 + 0.1, at, y: w.y - E, why: w.lastBlock };
    };
    const tagged = (tag) => F.plan.solids.filter((q) => q.tag === tag);
    const hitTree = into(tagged('the Christmas tree')[0], 0, 4.5, 'the tree');
    ok('the tree is solid: a walker does not go through it', hitTree.stopped && /tree/i.test(String(hitTree.why || '')), `u ${hitTree.at.u.toFixed(1)} b ${hitTree.at.b.toFixed(1)}, ${hitTree.why}`);
    const up = PL.UP + PL.FLOOR;
    const hitShop = into(tagged('a shop\'s tree')[1] || tagged('a shop\'s tree')[0], 2.2, 1.2, 'a shop\'s tree', up);
    ok('a shop\'s tree is solid, upstairs', hitShop.stopped && Math.abs(hitShop.y - up) < 0.2, `u ${hitShop.at.u.toFixed(1)} b ${hitShop.at.b.toFixed(1)} y ${hitShop.y.toFixed(1)}, ${hitShop.why}`);
    // None of it stands in a doorway, on the crowd's routes or inside the building's own furniture.
    const hit = (u, b, y) => F.plan.solids.some((q) => u > q.u0 - 0.45 && u < q.u1 + 0.45 && b > q.b0 - 0.45 && b < q.b1 + 0.45 && y + 1.8 > q.y0 && y < q.y1);
    let inWay = 0;
    for (const d of P.doors) for (let b = -6; b <= P.D + 6; b += 0.5) if (d.side === 'land' ? b > P.D - 8 && hit(d.u, b, 0) : b < 4 && hit(d.u, b, 0)) inWay++;
    for (const q of P.routes) for (let k = 0; k <= 1; k += 0.002) if (hit(q.pts[0][0] + (q.pts[1][0] - q.pts[0][0]) * k, q.pts[0][1] + (q.pts[1][1] - q.pts[0][1]) * k, q.y)) inWay++;
    const inThings = F.plan.solids.filter((a) => [...P.solids, ...(I.extraSolids || [])].some((q) => a.u0 < q.u1 - 0.02 && a.u1 > q.u0 + 0.02 && a.b0 < q.b1 - 0.02 && a.b1 > q.b0 + 0.02 && a.y0 < q.y1 && a.y1 > q.y0));
    ok('none of it is in a doorway, where the crowd walks, or in the furniture the building already has (kiosks, planters, seats, desks)', inWay === 0 && inThings.length === 0, `${inWay} in the way; in things: ${inThings.map((q) => q.tag).slice(0, 3).join(', ')}`);
    // Nobody of the crowd stands in the tree.
    const inTree = I.people.filter((p) => {
      const q = PL.fromWorld(P, p.x, p.z);
      return p.y - E < 2 && Math.hypot(q.u - t.u, q.b - t.b) < t.r + 0.2;
    }).length;
    ok('nobody of the crowd stands in the tree or walks through it', inTree === 0, inTree);

    /* ---- 5. flicker (up and down in turn, over the same steps) ---- */
    let fl = null;
    if (!cfg.noFlicker) {
      log('flicker, measured');
      const FP = await import('../flicker-probe.js');
      const FL = await import('./flicker.browser.js');
      const pct = (x) => `${(x * 100).toFixed(2)}%`;
      // The building alone: its crowd (two runs of it differ) and the world outside the glass (traffic, the kerb's
      // people) out of the picture, so what is measured is the hall with its decorations against the hall without.
      let top = I.group;
      while (top.parent && top.parent !== sim.scene) top = top.parent;
      const hasLight = (q) => {
        let f = false;
        q.traverse((k) => {
          if (k.isLight) f = true;
        });
        return f;
      };
      window.__festOutside = sim.scene.children.filter((q) => q !== top && !hasLight(q) && q.visible);
      const HIDE = ['inside:people', 'js:window.__festOutside'];
      // The hall's own walk along the kerb side is the crowd's route there (plan.js: b = D - 3): past the tree on it.
      const kerbB = P.D - 3;
      const spots = [
        { name: 'past the tree, walking', u: t.u + t.r + 7, b: kerbB, to: -1, run: false, y: 0 },
        { name: 'past the tree, running', u: t.u + t.r + 12, b: kerbB, to: -1, run: true, y: 0 },
        { name: 'along the check-in garlands, running', u: P.islands[P.islands.length - 1].u0 - 1, b: P.islands[0].b + 5.2, to: 1, run: true, y: 0 },
        { name: 'along the shopfronts, running', u: shop.u1 + 14, b: P.walkB0 + 2.6, to: -1, run: true, y: up },
      ];
      const measureAll = async (hide = HIDE) => {
        const out = [];
        for (const q of spots) {
          const a = W(q.u, q.b);
          const c = W(q.u + q.to * 10, q.b);
          foot.place(a.x, a.z, 0);
          if (q.y) foot.walker.y = E + q.y;
          foot.setCamera((Math.atan2(c.x - a.x, -(c.z - a.z)) * 180) / Math.PI, -4);
          sim.step(0.4, 1 / 30);
          sim.key('KeyW', true);
          if (q.run) sim.key('ShiftLeft', true);
          const m = await FP.measure(sim, { frames: 60, fps: 30, raycast: false, warm: 0.3, hide });
          keysUp();
          const at = PL.fromWorld(P, foot.walker.x, foot.walker.z);
          out.push({ ...m, moved: Math.abs(at.u - q.u), y: foot.walker.y - E });
        }
        return out;
      };
      // Up and down three times each, ALTERNATING (up first, then down first, then up first: the hall's own figure
      // creeps up a fifth of a per cent over a minute of this — the world outside the glass goes on — and taking turns
      // keeps that out of the difference). EVERY pair is held to the flash gate's own line, at a walk and at a run alike. "Down" is this building's decorations out of the picture and nothing
      // else changed: the same walk round the same tree's place, the game's holiday setting still on. (Switching the
      // setting off takes the kerb's own tree and the eaves' lights away outside the glass as well — the outdoor
      // decorations, which have their own gate — and the fall of snow: that pair is measured too, and said.)
      // (Run through the hall and the hall itself measures 8% of the screen with or without Christmas — its floor's
      // tiles, the queue posts and the seats go by fast enough to count: what is asked of the decorations is that they
      // add nothing to it.)
      const DOWN = [...HIDE, 'inside:festive'];
      const rounds = [];
      for (let k = 0; k < 3; k++) {
        if (k % 2) {
          const d = await measureAll(DOWN);
          rounds.push([await measureAll(HIDE), d]);
        } else rounds.push([await measureAll(HIDE), await measureAll(DOWN)]);
      }
      const shownAfter = I.fest.group.visible;
      sim.settings.festive = 'off';
      sim.step(1.5, 1 / 30);
      const gone = !I.fest;
      const setOff = await measureAll(HIDE);
      sim.settings.festive = 'on';
      sim.step(1.5, 1 / 30);
      for (let i = 0; i < 60 && !I.fest; i++) {
        await new Promise((res) => setTimeout(res, 50));
        sim.step(0.1, 1 / 30);
      }
      delete window.__festOutside;
      const most = (i, key) => Math.max(...rounds.map((q) => q[0][i][key] - q[1][i][key]));
      const mean = (i, key) => rounds.reduce((a, q) => a + q[0][i][key] - q[1][i][key], 0) / rounds.length;
      fl = spots.map((q, i) => `${q.name}: up ${rounds.map((w) => `${pct(w[0][i].percArea)} / ${pct(w[0][i].wcagWindow)}`).join(', ')}; down ${rounds.map((w) => `${pct(w[1][i].percArea)} / ${pct(w[1][i].wcagWindow)}`).join(', ')}; up adds ${pct(mean(i, 'percArea'))} on average, ${pct(most(i, 'percArea'))} at most; with the holiday setting off altogether ${pct(setOff[i].percArea)} / ${pct(setOff[i].wcagWindow)}`);
      const on = rounds[0][0];
      ok('FLICKER: the decorations were really in and out of the picture for each measure (and put back), and the walker really moved in every one', shownAfter && gone && !!I.fest && rounds.every((w) => w.every((m) => m.every((x, i) => x.moved > (spots[i].run ? 6 : 2)))) && Math.abs(on[3].y - up) < 0.3 && t.b + t.r < kerbB - 1.5, `${on.map((m) => m.moved.toFixed(1)).join(' / ')} m; the tree's edge ${(kerbB - t.b - t.r).toFixed(1)} m from the walk`);
      spots.forEach((q, i) => ok(`FLICKER: ${q.name}: the decorations add none — in each of three alternating pairs, up measures no more than down (+${pct(FL.FLICKER_MAX)} of the screen, +${pct(FL.WCAG_WINDOW_MAX)} of a window)`, most(i, 'percArea') <= FL.FLICKER_MAX && most(i, 'wcagWindow') <= FL.WCAG_WINDOW_MAX, fl[i]));
    }

    /* ---- 4. off, and on again ---- */
    log('decorations down');
    let freed = 0;
    const cur = I.fest;
    if (cur) for (const q of cur.group.children) q.geometry.addEventListener('dispose', () => freed++);
    sim.settings.festive = 'off';
    run(90);
    ok('OFF: nothing of it is in the scene and its geometry is freed', !I.fest && !I.festOn && !inGroup() && freed === 3, `freed ${freed}`);
    run(BOARD_FRAMES);
    const foot1 = px(300, 500);
    ok('OFF: the departures board has no greeting', !(foot1[0] > 90 && foot1[0] > foot1[1] * 2.5), `rgb ${foot1}`);
    const thru = into(tagged('the Christmas tree')[0], 0, 4.5, 'where the tree stood');
    ok('OFF: a walker walks straight through where the tree stood (its solid is out of the way)', !thru.stopped, `u ${thru.at.u.toFixed(1)} b ${thru.at.b.toFixed(1)}, ${thru.why}`);
    ok('OFF: the terminal itself is as it was: open, its fittings and people there', sim.walkIn.state().open && !!I.group.getObjectByName('inside:fittings') && I.people.length >= 20);
    sim.settings.festive = 'on';
    run(60);
    for (let i = 0; i < 60 && !I.fest; i++) {
      await new Promise((res) => setTimeout(res, 50));
      run(2);
    }
    ok('ON again: back up, the same decorations', !!I.fest && inGroup() && JSON.stringify(I.fest.stats) === JSON.stringify(s), I.fest ? '' : 'not rebuilt');
    const again = into(tagged('the Christmas tree')[0], 0, 4.5, 'the tree again');
    ok('ON again: and the tree is solid again', again.stopped, again.why);

    /* ---- leaving ---- */
    foot.end(sim);
    run(5);
    ok('back in the seat the building is shut, decorations and all', !sim.walkIn.state().open && !I.group.visible);
    ok('no errors on the console', errors.length === 0, errors.slice(0, 4).join(' || '));
  } catch (e) {
    ok('the check ran to its end', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    keysUp();
    sim.settings.festive = festiveWas;
    sim.autoPauseOnHide = autoWas;
    window.removeEventListener('error', onErr);
    console.error = origCE;
    delete window.__festOutside;
    if (sim.quitToMenu) sim.quitToMenu();
  }
  return r;
}

/** Frames for the board to be drawn again (interior.js redraws it when the decorations change, and every twelve seconds). */
const BOARD_FRAMES = 30;
