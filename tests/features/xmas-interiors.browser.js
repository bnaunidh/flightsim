/**
 * Browser checks for the real 747 and A380 interiors (features/interiors), in
 * a real page, the clock driven by sim.step(). Run WITH the flag:
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1&xmasinteriors=1' ./tests/features/xmas-interiors.browser.js check "" 1
 *
 *   1. HIDDEN. With the flag out of the address (before December 14th) a
 *      passenger in an A380 rides the generic wide cabin exactly as before,
 *      nothing of the interior is fetched and the SYSTEMS panel has no WALK
 *      THE CABIN. (The date itself: tests/features/xmas-interiors.mjs.)
 *   2. PASSENGER MODE, the A380 and the 747, with the flag: you are seated in
 *      the interior, in an economy seat on the main deck, the camera in it.
 *      The A380 has both decks; the 747 its main deck and the hump. First,
 *      business and economy are there (premium on the A380), galleys,
 *      lavatories, bulkheads, a bar, a crew rest door, every real door.
 *   3. THE WALK. The plan's tour, walked by the cabin's own walker: flight
 *      deck → cabin → stair → the other deck → back, both decks' heights
 *      reached. RAYS from the walker's eye all along it: the eye is never in
 *      or against a surface, and what is round it is the cabin (no hole to
 *      the outside but a window). Pushed at a wall, a seat block and a rail,
 *      the walker stays inside. STAND UP / the ▲ button walk it for real.
 *   4. CHRISTMAS. With the holiday decorations on: garland the whole length
 *      of every cabin's bins, a tree, a festive tray at every galley, a present on every
 *      first-class ottoman and on a few empty seats, the two crew in red
 *      scarves, the greeting on the screens, nothing that changes from frame
 *      to frame; at night the cabin's light is the Christmas one (MOOD.xmas),
 *      as steady as the other; and when it is snowing outside, snow goes by
 *      the windows (window-snow.js), gone again at flying speed. With them
 *      off: every bit of it gone, and the interior still there.
 *      And measured on the real pixels (tests/flicker-probe.js, the flash
 *      gate's measure): standing by the tree and walking under the garland.
 *   5. LOW quality builds the same decks, classes and stairs with fewer
 *      triangles, and its tour is walked.
 *   6. THE PILOT'S WALK. SYSTEMS → WALK THE CABIN: out of the seat on the
 *      flight deck, the aeroplane parked; the on-foot keys and the thumb
 *      stick walk you through the door into the cabin; O sits you down again,
 *      the controls, the camera and the model's clipping back as they were.
 *   8. THE POLISH PASS (2026-12-11), inside 2-5: the eight textures arrive
 *      (under 2.5 MB), every furniture channel and both decks' shells wear
 *      one, and nothing of them is fetched before an interior is built; Low
 *      quality fetches none and is the same meshes in their own vertex
 *      colours; the light is baked (the shell's colours vary), and NOTHING is
 *      animated: no material, light or texture of the interior changes from
 *      one frame to the next. The new parts are there (sliding doors, lamps,
 *      closets, angled and staggered pods, nooks, reading lights, bottles,
 *      carts, ovens, VACANT plates, handrails, tread lights, a balustrade,
 *      wash lights, ceiling panels), and the eye is clear of every one of
 *      them: rays from where you can stand beside each piece.
 *   9. THE HOUR (2026-12-11), inside 2: by day there is daylight round every
 *      open window (the shell's second colour set, times the sky's uniform);
 *      at NIGHT the window band is no brighter than the wall beside it and
 *      a window's reveal is a dark recess, the cabin's own light is down and
 *      warm, the coves glow amber, the ceiling's light panels are out and
 *      the floor-path lights are on, along both edges of every aisle on both
 *      decks. DUSK is part-way. Nothing is rebuilt (no geometry attribute is
 *      touched) and every one of them is STEADY: over two seconds at night
 *      and at dusk nothing changes. Back to day: exactly as it was.
 *      And THE STAIR WALK: up and down every stair between the decks, on
 *      the centreline and hard against each side, rays from the eye all the
 *      way — the A380's front stair has its sweeping foot (wing walls, a
 *      newel each side, the lowest treads wider) and the walker's way up it
 *      is the straight stair's.
 *   7. FRAME TIME (only when asked: window.__xmasCfg = { only: 'frame' }):
 *      flying, the generic cabin, the interior from a seat and on the upper
 *      deck. And the draw calls.
 *
 * window.__xmasCfg = { only: 'hidden' | 'a380' | 'b747' | 'low' | 'pilot' | 'frame' } runs one part (or a list);
 * noFlicker: true leaves the pixel measure out.
 */
export const id = 'xmas-interiors';

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`xmas-interiors: ${m}`); };
  const cfg = (typeof window !== 'undefined' && window.__xmasCfg) || {};
  const want = (k) => (!cfg.only && k !== 'frame') || cfg.only === k || (Array.isArray(cfg.only) && cfg.only.includes(k));
  const ok = (name, pass, detail = '') => r.ok(`xmas-interiors: ${name}`, !!pass, detail);
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e));
  window.addEventListener('error', onErr);
  const origCE = console.error;
  console.error = (...a) => {
    errors.push(a.map(String).join(' ').slice(0, 200));
    origCE.apply(console, a);
  };
  const url0 = location.pathname + location.search + location.hash;
  const flagged = /[?&]xmasinteriors=1\b/.test(location.search);
  const THREE = await import('../../src/vendor/three.module.js');
  const HOOK = await import('../../src/features/passenger/hook.js');
  const GATE = await import('../../src/features/interiors/gate.js');
  const IH = await import('../../src/features/interiors/hook.js');
  const PL = await import('../../src/features/interiors/plan.js');
  const AL = await import('../../src/aircraft/extra/airliners.js');
  const OF = (await import('../../src/features/onfoot.js')).onFoot;
  const FUI = await import('../../src/features/staff/ui.js');
  const INPUT = await import('../../src/flight/input.js');
  const fetched = (re) => performance.getEntriesByType('resource').some((e) => re.test(e.name));
  const festiveWas = sim.settings.festive;
  const fly = async (aircraft, extra = {}) => {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu('main');
    await wait(50);
    await sim.startMode('free', { aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, startAt: 'gate', ...extra });
    sim.step(1, 1 / 30);
  };
  const untilP = async (fn, n = 300, ms = 30) => {
    for (let i = 0; i < n; i++) {
      let v = false;
      try {
        v = fn();
      } catch (e) {
        v = false;
      }
      if (v) return v;
      await wait(ms);
    }
    return false;
  };
  const board = async (aircraft) => {
    await fly(aircraft);
    const M = await HOOK.passengerModule();
    const seated = await HOOK.flyAsPassenger(sim, { from: 'test' });
    M.__passenger.S.boardT = 999;
    sim.step(1, 1 / 30);
    return { M, seated, S: M.__passenger.S };
  };
  /** The camera's place in the aeroplane's own frame. */
  const camLocal = () => {
    const model = sim.model;
    const p = sim.camera.position.clone().sub(model ? model.position : sim.aircraft.pos);
    return p.applyQuaternion((model ? model.quaternion : sim.aircraft.quat).clone().invert());
  };

  try {
    /* ---------------- 1. hidden until the drop ---------------- */
    if (want('hidden')) {
      log('hidden without the flag');
      ok('this run has the flag (?xmasinteriors=1): the interiors are out for the tests', flagged && GATE.interiorsOpen(), location.search);
      const INTERIOR_FILES = /features\/interiors\/(build|decor|walk|furniture|materials)\.js|assets\/textures\/interiors\//;
      const before = fetched(INTERIOR_FILES);
      history.replaceState(null, '', location.pathname + '?mute=1');
      const shut = !GATE.interiorsOpen(new Date(2026, 11, 10)) && !GATE.hasInterior('a380', new Date(2026, 11, 10));
      const realDate = GATE.interiorsOpen();
      const expectNow = Date.now() >= new Date(GATE.DROP.year, GATE.DROP.month, GATE.DROP.day).getTime();
      ok('without the flag the gate goes by the date: shut on December 10th, and today as the calendar says', shut && realDate === expectNow, `today ${realDate ? 'open' : 'shut'}`);
      if (!realDate) {
        const { M, seated } = await board('a380');
        const c = M.state().cabin;
        ok('hidden: a passenger in an A380 rides the generic wide cabin exactly as before (no interior)', seated && !!c && !c.interior && c.family === 'wide' && c.abreast === 10 && c.rows >= 45 && c.galley, c ? `${c.rows} rows × ${c.abreast}, ${c.draws} draws, interior ${!!c.interior}` : 'no cabin');
        ok('hidden: nothing of the interior has been fetched: not its code, not its textures', !before && !fetched(INTERIOR_FILES));
        ok('hidden: no WALK THE CABIN for the pilot', !IH.cabinWalkOffered(sim) && IH.cabinWalkWhy(sim) === 'no interior');
        M.end(sim, 'left');
      } else ok('hidden: (the interiors are out for good today: the shut side is the node test\'s)', true);
      history.replaceState(null, '', url0);
      ok('the flag is back for the rest of the run', GATE.interiorsOpen());
    }

    /* ---------------- 2-4. the two aeroplanes ---------------- */
    for (const type of ['a380', 'b747']) {
      if (!want(type)) continue;
      const n = type === 'a380' ? 'A380' : '747';
      log(`${n}: passenger mode`);
      sim.settings.festive = 'on';
      const { M, seated, S } = await board(type);
      const c = S.cabin;
      const st = M.state();
      const I = st.cabin && st.cabin.interior;
      ok(`${n}: passenger mode seats you in the real interior`, seated && !!c && c.interior === true && !!I && I.type === type && st.frames.cabin > 0, I ? `${I.decks.length} decks, seat ${st.pass && st.pass.seat}` : 'no interior');
      if (!c || !c.interior) continue;
      const plan = c.plan;
      const main = plan.decks.main;
      const upper = plan.decks.upper;
      const cl = camLocal();
      ok(`${n}: your seat is an economy seat on the main deck, empty, the camera in it`, main.ok[c.row] && st.cabin.mySeatEmpty && Math.abs(cl.y - (main.y + 1.18)) < 0.05 && Math.abs(cl.x - c.seatX) < 0.2 && Math.abs(cl.z - c.seatZ) < 0.2, `row ${c.row + 1}, eye ${cl.x.toFixed(2)}, ${cl.y.toFixed(2)}, ${cl.z.toFixed(2)}`);
      ok(`${n}: the pass, the card and the cabin name the same seat`, st.seats && st.seats.pass === st.seats.cabin && (!st.seats.card || st.seats.card === st.seats.cabin), JSON.stringify(st.seats));
      const meshes = [];
      c.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
      const named = (re) => meshes.filter((o) => re.test(o.name));
      const upperMeshes = meshes.filter((o) => { let p = o; while (p && p !== c.upper.root) p = p.parent; return !!p; });
      if (type === 'a380') {
        ok('A380: BOTH decks exist: two full-length cabins, each with its own shell, windows, floor and seats', I.decks.length === 2 && I.decks.every((d) => d.length > 45) && upperMeshes.length >= 10 && upperMeshes.some((o) => /cabin shell/.test(o.name)) && upperMeshes.some((o) => /carpet/.test(o.name)) && upperMeshes.some((o) => /window panes/.test(o.name) && o.count > 100) && I.upperSeats > 100 && I.upperAboard > 50, I.decks.map((d) => `${d.id} ${d.length.toFixed(1)} m × ${d.width.toFixed(1)} m at y ${d.y}`).join('; ') + `; upper ${I.upperSeats} seats, ${I.upperAboard} aboard`);
        ok('A380: the stairs between them: the front and the rear stair, and the steps up to the flight deck', ['front', 'rear', 'cockpit'].every((k) => I.stairs.some((s) => s.id === k)), I.stairs.map((s) => `${s.id} ${s.steps} steps / ${s.rise} m`).join(', '));
      } else {
        ok('747: the main deck, the upper deck in the hump (shorter and narrower) and its stair', I.decks.length === 2 && I.decks[0].length > 45 && I.decks[1].length < 20 && I.decks[1].width < I.decks[0].width - 1 && I.stairs.length === 1 && upperMeshes.some((o) => /cabin shell/.test(o.name)), I.decks.map((d) => `${d.id} ${d.length.toFixed(1)} m × ${d.width.toFixed(1)} m at y ${d.y}`).join('; '));
      }
      ok(`${n}: the cabin classes are present: first (suites), business (pods), economy (rows)${type === 'a380' ? ', premium economy upstairs' : ''}`, I.classes.first >= 4 && I.classes.business >= 12 && I.classes.economy >= 200 && st.cabin.seats === I.classes.economy && (type !== 'a380' || I.classes.premium >= 100), JSON.stringify(I.classes));
      ok(`${n}: galleys, lavatories, bulkheads, a bar, the flight deck, a frame at every real door`, I.counts.galleys >= 3 && I.counts.lavs >= 6 && I.counts.bulkheads >= 4 && I.counts.bars >= 1 && I.cockpit && I.doors === AL.doorsFor(type).filter((d) => d.kind === 'passenger').length, `${JSON.stringify(I.counts)}, ${I.doors} doors`);
      const fur = named(/^interior: furniture$/)[0];
      const lab = named(/^interior: screens and signs$/)[0];
      ok(`${n}: merged per material: the furniture is one mesh, its lights one, the screens and signs one; people in the pods`, !!fur && fur.geometry.attributes.position.count > 30000 && named(/^interior: lights$/).length === 1 && !!lab && I.labels >= 40 && I.podPeople >= 10, `${fur ? Math.round(fur.geometry.attributes.position.count / 3) : 0} furniture tris, ${I.labels} screens and signs, ${I.podPeople} in suites and pods`);
      ok(`${n}: modest draw calls for the whole interior`, st.cabin.draws <= 60, `${st.cabin.draws} draws, ${Math.round(st.cabin.tris / 1000)}k tris`);

      /* ---- the polish pass: materials, baked light, the new parts ---- */
      log(`${n}: materials`);
      const tx = await c.texturesReady();
      // Their size: each file as it is served (the page's resource timings are full long before an interior is built).
      const texBytes = new Map();
      for (const t of Object.values(c.mats.tex)) {
        const src = t.image && t.image.src;
        if (!src || !/assets\/textures\/interiors\//.test(src)) continue;
        texBytes.set(src, (await (await fetch(src)).arrayBuffer()).byteLength);
      }
      const texTotal = [...texBytes.values()].reduce((a, b) => a + b, 0);
      ok(`${n}: the eight textures arrive (wood, leather, steel, wall fabric, marble, two carpets, the galley's vinyl), under 2.5 MB in all`, tx.wanted === 8 && tx.loaded === 8 && tx.failed === 0 && texBytes.size === 8 && texTotal > 50000 && texTotal <= 2.5e6, `${tx.loaded} of ${tx.wanted} loaded, ${tx.failed} failed; ${texBytes.size} files, ${texTotal} B`);
      const chan = named(/^interior: furniture \(/);
      const floorsM = named(/^interior: floor \(/);
      const shells = [c.shell, c.upper.shell];
      const mapped = (o) => !!o.material.map && !!o.material.map.image && !!o.geometry.attributes.uv && o.geometry.attributes.uv.count === o.geometry.attributes.position.count;
      ok(`${n}: merged per material and textured: five furniture channels, three floors and both decks' shells each wear their texture`, chan.length === 5 && chan.every(mapped) && floorsM.length === 3 && floorsM.every(mapped) && shells.every(mapped) && shells[0].material === shells[1].material, `${chan.map((o) => o.name.replace('interior: furniture ', '')).join(' ')}; ${floorsM.map((o) => o.name.replace('interior: floor ', '')).join(' ')}`);
      // The detail maps leave the furniture its own colours: the material doubles the map (which averages one half).
      ok(`${n}: the furniture's textures are detail maps over its vertex colours (doubled, the map round one half), so the fallback is the same mesh`, chan.every((o) => Math.abs(o.material.color.r - 2) < 1e-6 && o.material.vertexColors && !!o.geometry.attributes.color) && fur.material.map == null);
      // Baked light: the shell's vertex colours are not one flat colour any more, and nothing casts or takes a real-time shadow.
      const lumRange = (g) => {
        const C = g.attributes.color;
        let lo = Infinity;
        let hi = -Infinity;
        for (let i = 0; i < C.count; i += 7) {
          const l = 0.2126 * C.getX(i) + 0.7152 * C.getY(i) + 0.0722 * C.getZ(i);
          if (l < lo) lo = l;
          if (l > hi) hi = l;
        }
        return [lo, hi];
      };
      const lr = lumRange(c.shell.geometry);
      ok(`${n}: the light is baked into the vertex colours (the wall darker at the floor, brighter under the bins), with no real-time shadow`, lr[1] - lr[0] > 0.25 && meshes.every((o) => !o.castShadow && !o.receiveShadow), `shell luminance ${lr[0].toFixed(2)} … ${lr[1].toFixed(2)}`);
      const md = I.made || {};
      const suites = plan.pieces.filter((q) => q.kind === 'suite').length;
      const pods = plan.pieces.filter((q) => q.kind === 'pod').length;
      const stairsUp = plan.stairs.filter((q) => !q.corridor).length;
      ok(`${n}: first class: every suite has its sliding door, armchair, lamp and closet; the bar its bottles and glasses`, md.slidingDoors === suites && md.lamps === suites && md.closets === suites && md.bottles >= 10 && md.glasses >= 8, `${md.slidingDoors} doors, ${md.lamps} lamps, ${md.closets} closets, ${md.bottles} bottles, ${md.glasses} glasses`);
      ok(`${n}: business: every pod has a storage nook and a reading light, the seats angled (herringbone) or staggered`, md.nooks === pods && md.readingLights === pods && md.angledPods >= 6 && md.angledPods + md.staggeredPods >= pods * 0.4 && md.armchairs === suites + pods, `${pods} pods: ${md.angledPods} angled, ${md.staggeredPods} staggered`);
      ok(`${n}: galleys and lavatories: carts, ovens and coffee makers; a VACANT / OCCUPIED plate on every lavatory door`, md.carts >= 20 && md.ovens >= 10 && md.coffeeMakers >= 4 && md.plates >= I.counts.lavs - 2 && I.labels >= 40 + md.plates, `${md.carts} carts, ${md.ovens} ovens, ${md.coffeeMakers} coffee makers, ${md.plates} plates`);
      ok(`${n}: stairs: two handrails each, a light under every tread, a balustrade round the well; wash lights and ceiling light panels on both decks`, md.handrails === plan.stairs.length * 2 && md.treadLights === plan.stairs.reduce((a, q) => a + q.steps, 0) && md.balusters >= stairsUp * 6 && md.washLights === 4 && md.ceilingPanels >= 60 && md.seams >= 30, `${md.handrails} handrails, ${md.treadLights} tread lights, ${md.balusters} balusters, ${md.ceilingPanels} ceiling panels`);
      // STEADY: no material, light or texture of the interior changes from one frame to the next (no animated emissive).
      const interiorSig = () => {
        const out = [];
        c.root.traverse((o) => {
          if (!o.isMesh || !/^(interior|passenger: cabin (shell|lights))/.test(o.name)) return;
          const m = o.material;
          const g = o.geometry.attributes;
          out.push([o.name, m.version, m.color ? m.color.getHex() : 0, m.emissive ? m.emissive.getHex() : 0, m.opacity, m.map ? m.map.version : -1, g.position.version, g.color ? g.color.version : -1, o.visible].join('/'));
        });
        return out.join(',');
      };
      const sigA = interiorSig();
      sim.step(2, 1 / 30);
      const sigB = interiorSig();
      ok(`${n}: steady lights: nothing of the interior is animated — no material, emissive, colour or texture changes over two seconds`, sigA === sigB && sigA.split(',').length >= 12, `${sigA.split(',').length} meshes`);

      /* ---- the hour: the day round the windows, the night cabin ---- */
      log(`${n}: day, dusk and night`);
      {
        const WX = sim.weather;
        const hex3 = (col) => `${col.r.toFixed(3)}/${col.g.toFixed(3)}/${col.b.toFixed(3)}`;
        const lum = (col) => 0.2126 * col.r + 0.7152 * col.g + 0.0722 * col.b;
        const g = c.shell.geometry;
        const C = g.attributes.color;
        const D = g.attributes.dayGlow;
        const P3 = g.attributes.position;
        const sky = c.mats.sky.value;
        // What the shell's material draws at a vertex: its colour, plus its day's part times the sky (materials.js shell()).
        const shown = (i) => 0.2126 * (C.getX(i) + D.getX(i) * sky.r) + 0.7152 * (C.getY(i) + D.getY(i) * sky.g) + 0.0722 * (C.getZ(i) + D.getZ(i) * sky.b);
        // The window band's lit vertices (on the wall, round an open window), the reveals', and the plain wall just over and under the band.
        const band = [];
        const reveal = [];
        const plain = [];
        const wyC = c.cab.windowY;
        for (let i = 0; i < P3.count; i++) {
          const ax = Math.abs(P3.getX(i));
          const y = P3.getY(i);
          const lit = D.getX(i) + D.getY(i) + D.getZ(i) > 1e-4;
          if (lit && ax > c.W + 0.02) reveal.push(i);
          else if (lit && ax > c.W - 0.05 && ax < c.W + 0.004 && Math.abs(y - wyC) < 0.25) band.push(i);
          else if (!lit && ax > c.W - 0.08 && ax < c.W + 0.004 && Math.abs(y - wyC) >= 0.25 && Math.abs(y - wyC) < 0.31) plain.push(i);
        }
        const mean = (list) => list.reduce((a, i) => a + shown(i), 0) / Math.max(1, list.length);
        // The same places with the day's part left out: the colours themselves (the cabin at night).
        const unlit = (list) => list.reduce((a, i) => a + 0.2126 * C.getX(i) + 0.7152 * C.getY(i) + 0.0722 * C.getZ(i), 0) / Math.max(1, list.length);
        const versions = () => [g.attributes.position.version, C.version, D.version, c.upper.shell.geometry.attributes.color.version, c.hourLights.geometry.attributes.position.version, c.hourLights.geometry.attributes.color.version, c.fittings.geometry.attributes.color.version, c.glow.geometry.attributes.color.version].join('/');
        const moodSig = () => `${interiorSig()}|${c.hour.value}|${hex3(sky)}|${hex3(c.mat.emissive)}|${hex3(c.glowMat.color)}|${hex3(c.upper.glowMat.color)}`;
        const litMats = [];
        for (const cab of [c, c.upper]) for (const m of cab.disposables) if (m && m.isMeshLambertMaterial) litMats.push(m);
        const v0 = versions();
        const day = { band: mean(band), plain: mean(plain), reveal: mean(reveal), em: c.mat.emissive.clone(), glow: c.glowMat.color.clone(), sig: moodSig(), dark: c.dark, hour: c.hour.value };
        ok(`${n}: by day there is daylight round every open window: the panel round it is lit by it (its colour and the day's part), the reveal half as bright again as without`, D && D.count === P3.count && band.length > 200 && reveal.length > 200 && plain.length >= 4 && Math.abs(sky.r - 1) < 1e-6 && Math.abs(sky.b - 1) < 1e-6 && day.band > unlit(band) * 1.05 && day.reveal > unlit(reveal) * 1.4 && day.dark === 0 && day.hour === 0,
          `band ${day.band.toFixed(3)} (${unlit(band).toFixed(3)} without the day), reveal ${day.reveal.toFixed(3)} (${unlit(reveal).toFixed(3)}); the wall over and under ${day.plain.toFixed(3)}; ${band.length} band and ${reveal.length} reveal vertices; sky ${hex3(sky)}`);
        ok(`${n}: the shell's own material draws it (one for both decks, the day's part a uniform), and it is in a program`, c.shell.material === c.upper.shell.material && c.shell.material === c.mats.shell() && !!c.upper.shell.geometry.attributes.dayGlow && sim.renderer.info.programs.some((q) => /interior-shell/.test(q.cacheKey)) && sim.renderer.info.programs.some((q) => /interior-hour-lights/.test(q.cacheKey)));
        // Night.
        WX.setTime('night');
        sim.step(0.3, 1 / 30);
        const night = { band: mean(band), plain: mean(plain), reveal: mean(reveal), em: c.mat.emissive.clone(), glow: c.glowMat.color.clone() };
        ok(`${n}: at NIGHT the window band is dark: its own colour and no more (the day's part is out), no brighter than the wall over and under it, the reveal a recess darker than the panel it is in`, sky.r === 0 && sky.g === 0 && sky.b === 0 && c.dark === 1 && Math.abs(night.band - unlit(band)) < 1e-9 && night.band <= night.plain && night.band < day.band * 0.95 && night.reveal < night.band * 0.8 && night.reveal < day.reveal * 0.7,
          `band ${night.band.toFixed(3)} (day ${day.band.toFixed(3)}), wall ${night.plain.toFixed(3)}, reveal ${night.reveal.toFixed(3)} (day ${day.reveal.toFixed(3)})`);
        ok(`${n}: no geometry is rebuilt for it: not one attribute of the shells or the lights is touched from day to night`, versions() === v0, versions());
        const warmth = (col) => col.r / Math.max(1e-6, col.b);
        ok(`${n}: the night cabin: its own light down and warmer on every lit material, the coves and lamps amber, the screens a little down`, litMats.length >= 8 && litMats.every((m) => hex3(m.emissive) === hex3(night.em)) && lum(night.em) < lum(day.em) * 0.45 && lum(night.em) > lum(day.em) * 0.2 && warmth(night.em) > warmth(day.em) * 1.25 && night.glow.r > night.glow.g && night.glow.g > night.glow.b * 1.3 && hex3(c.upper.glowMat.color) === hex3(night.glow) && c.labelMesh.material.color.r < 1 && c.labelMesh.material.color.r >= 0.7,
          `lit ${hex3(day.em)} → ${hex3(night.em)} on ${litMats.length} materials; glow ${hex3(night.glow)}`);
        // THE CHRISTMAS NIGHT LIGHT (the decorations are up for this run): the night cabin is MOOD.xmas — a red-gold
        // glow, a candle's warmth, never brighter than the plain night's. (Down, it is the plain night's: the node test.)
        {
          const BLDm = await import('../../src/features/interiors/build.js');
          const of = (m) => `${m.glow[0].toFixed(3)}/${m.glow[1].toFixed(3)}/${m.glow[2].toFixed(3)}`;
          const plain = BLDm.MOOD.night;
          const xm = BLDm.MOOD.xmas;
          ok(`${n}: at night, with the decorations up, the cabin's light is the Christmas mood (MOOD.xmas): a red-gold glow on both decks, the cabin's own light no brighter than the plain night's`, c.decorOn && c.dark === 1 && hex3(night.glow) === of(xm) && of(xm) !== of(plain) && hex3(c.upper.glowMat.color) === of(xm) && Math.abs(night.em.r - xm.lit[0]) < 1e-6 && xm.lit[0] + xm.lit[1] + xm.lit[2] <= plain.lit[0] + plain.lit[1] + plain.lit[2] && xm.glow[0] > xm.glow[1] * 2, `glow ${hex3(night.glow)} (the plain night's ${of(plain)})`);
        }
        // The lights of the hour: the ceiling's panels (out at night) and the floor-path lights (on at night), one mesh.
        const HL = c.hourLights;
        const NO = HL.geometry.attributes.nightOnly;
        const HP = HL.geometry.attributes.position;
        let pathV = 0;
        let ceilV = 0;
        let pathOffFloor = 0;
        const lineX = new Set();
        for (let i = 0; i < NO.count; i++) {
          if (NO.getX(i) > 0.5) {
            pathV++;
            const y = HP.getY(i);
            if (!(Math.abs(y - main.y) < 0.03 || Math.abs(y - upper.y) < 0.03)) pathOffFloor++;
            lineX.add(`${y > main.y + 1 ? 'u' : 'm'}${HP.getX(i).toFixed(2)}`);
          } else ceilV++;
        }
        const aislesN = main.aisles.length + upper.aisles.length;
        ok(`${n}: the floor-path lights are on at night: a line along each edge of every aisle on both decks, on the floor; the ceiling's light panels are out`, c.hour.value === 1 && I && c.stats().interior.pathLights === aislesN * 2 && lineX.size === aislesN * 4 && pathV >= aislesN * 2 * 6 && pathOffFloor === 0 && ceilV > 0 && named(/^interior: lights of the hour$/).length === 1 && HL.visible,
          `${c.stats().interior.pathLights} lines (${aislesN} aisles), ${pathV} vertices, ${lineX.size} edges; ${ceilV} ceiling-panel vertices`);
        const nA = moodSig();
        sim.step(2, 1 / 30);
        ok(`${n}: steady at night: the dimmed coves and the floor-path lights do not change over two seconds (no pulse, no blink)`, moodSig() === nA && versions() === v0);
        // Dusk: part-way.
        let hDusk = null;
        for (let h = 12; h < 24; h += 0.02) {
          WX.setHour(h);
          const dl = WX.timeInfo.daylight;
          if (dl < 0.6 && dl > 0.3) {
            hDusk = h;
            break;
          }
        }
        sim.step(0.3, 1 / 30);
        const dusk = { band: mean(band), plain: mean(plain), em: c.mat.emissive.clone(), dl: WX.timeInfo.daylight };
        const dA = moodSig();
        sim.step(2, 1 / 30);
        ok(`${n}: dusk is part-way and steady: some day left round the windows (warm, the sun low), the cabin's light and the path lights part-way, nothing changing`, hDusk != null && c.dark > 0.05 && c.dark < 0.95 && c.hour.value === c.dark && sky.r > 0.2 && sky.r < 0.8 && sky.r > sky.b * 1.3 && dusk.band > night.band * 1.01 && dusk.band < day.band * 0.995 && lum(dusk.em) < lum(day.em) && lum(dusk.em) > lum(night.em) && moodSig() === dA && versions() === v0,
          `daylight ${dusk.dl.toFixed(2)} at ${hDusk != null ? hDusk.toFixed(2) : '?'} h: dark ${c.dark.toFixed(2)}, sky ${hex3(sky)}, band ${dusk.band.toFixed(3)} (night ${night.band.toFixed(3)}, day ${day.band.toFixed(3)})`);
        // And back to the day: exactly as it was.
        WX.setTime('day');
        sim.step(0.3, 1 / 30);
        ok(`${n}: back in the day everything is as it was: the daylight round the windows, the cabin's light, the ceiling's panels on, the path lights off`, moodSig() === day.sig && c.dark === 0 && Math.abs(mean(band) - day.band) < 1e-9 && versions() === v0, `band ${mean(band).toFixed(3)}`);
      }

      /* ---- the walk ---- */
      log(`${n}: the walk`);
      c.root.updateMatrixWorld(true);
      const ray = new THREE.Raycaster();
      ray.near = 0;
      ray.far = 80;
      const world = (x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(c.root.matrixWorld);
      const dirW = (x, y, z) => new THREE.Vector3(x, y, z).transformDirection(c.root.matrixWorld);
      // `only`: the first thing met among the meshes whose name matches (the furniture's own surfaces).
      const cast = (eye, d, only = null) => {
        ray.set(world(eye.x, eye.y, eye.z), dirW(d[0], d[1], d[2]));
        const hits = ray.intersectObject(c.root, true);
        if (only) return hits.find((h) => only.test(h.object.name)) || null;
        return hits.length ? hits[0] : null;
      };
      const DIRS = [];
      for (let k = 0; k < 12; k++) DIRS.push([Math.sin((k / 12) * Math.PI * 2), 0, Math.cos((k / 12) * Math.PI * 2)]);
      DIRS.push([0, 1, 0], [0, -1, 0]);
      // The tour, by the cabin's own walker (the same steps STAND UP and the pilot's walk take).
      const tour = plan.tour;
      c.standAt({ x: tour[0].x, z: tour[0].z, y: plan.spots.cockpit.y });
      const places = [c.place()];
      let minY = c.walker.y;
      let maxY = c.walker.y;
      let stuck = null;
      let near = Infinity;
      let nearAt = '';
      let rays = 0;
      let misses = 0;
      let outside = 0;
      let samples = 0;
      let sinceSample = 99;
      let blocked = 0;
      const eye = new THREE.Vector3();
      const sample = (only = null) => {
        samples++;
        c.walkEye(eye);
        if (c.blocked(eye.x, eye.y, eye.z)) blocked++;
        for (const d of DIRS) {
          rays++;
          const h = cast(eye, d, only);
          if (!h) {
            if (!only) misses++;
            continue;
          }
          if (h.distance < near) {
            near = h.distance;
            nearAt = `${c.place()} (${eye.x.toFixed(2)}, ${eye.z.toFixed(2)}) → ${h.object.name}`;
          }
          // What a level ray meets first is the cabin's own: inside the fuselage's width.
          if (d[1] === 0) {
            const hp = h.point.clone().applyMatrix4(c.root.matrixWorld.clone().invert());
            if (Math.abs(hp.x) > plan.clip.x + 0.25) outside++;
          }
        }
      };
      for (let i = 0; i < tour.length && !stuck; i++) {
        const t = tour[i];
        for (let guard = 0; ; guard++) {
          const dx = t.x - c.walker.x;
          const dz = t.z - c.walker.z;
          const d = Math.hypot(dx, dz);
          if (d < 0.12) break;
          const k = Math.min(0.12, d) / d;
          const moved = c.walk(dx * k, dz * k);
          minY = Math.min(minY, c.walker.y);
          maxY = Math.max(maxY, c.walker.y);
          const pl = c.place();
          if (pl && pl !== places[places.length - 1]) places.push(pl);
          sinceSample += moved;
          if (sinceSample >= 1.5) {
            sinceSample = 0;
            sample();
            if (samples % 12 === 0) await wait(0);
          }
          if (moved < 1e-4 || guard > 4000) {
            stuck = `waypoint ${i} at ${c.walker.x.toFixed(2)}, ${c.walker.y.toFixed(2)}, ${c.walker.z.toFixed(2)}`;
            break;
          }
        }
      }
      const missesTour = misses;
      const raysTour = rays;
      // And beside the furniture: where you can stand nearest each suite, the bar, the pods, the galleys, the lavatories,
      // the sofas and the tables (pushed as hard against each as the walker goes), the same rays.
      const tourSamples = samples;
      let beside = 0;
      const kinds = {};
      for (const q of plan.pieces) {
        if (!['suite', 'pod', 'bar', 'galley', 'lav', 'sofa', 'table'].includes(q.kind)) continue;
        kinds[q.kind] = (kinds[q.kind] || 0) + 1;
        if (q.kind === 'pod' && kinds.pod % 5 !== 1) continue;
        const dk = plan.decks[q.deck];
        const qx = (q.x0 + q.x1) / 2;
        const qz = (q.z0 + q.z1) / 2;
        const ax = dk.aisles.reduce((b, v) => (Math.abs(v - qx) < Math.abs(b - qx) ? v : b), dk.aisles[0]);
        for (const from of [{ x: ax, z: qz }, { x: qx, z: q.z1 + 0.45 }, { x: qx, z: q.z0 - 0.45 }]) {
          if (PL.floorAt(plan, from.x, from.z, dk.y) == null) continue;
          c.standAt({ x: from.x, z: from.z, y: dk.y });
          // (Only where somebody can stand: a spot inside the next piece along is not one.)
          if (PL.solidAt(plan, c.walker.x, c.walker.z, c.walker.y, PL.WALKER.r - 0.005) || PL.floorAt(plan, c.walker.x, c.walker.z, c.walker.y) == null) continue;
          for (let k = 0; k < 12; k++) c.walk((qx - c.walker.x) * 0.1, (qz - c.walker.z) * 0.1);
          // The furniture's own surfaces (the generic cabin's shell and the people in it are the tour's rays' business).
          sample(/^interior: /);
          beside++;
        }
        if (beside % 10 === 0) await wait(0);
      }
      const order = type === 'a380' ? ['cockpit', 'stair:cockpit', 'main', 'stair:front', 'upper', 'stair:rear', 'main'] : ['cockpit', 'upper', 'stair:main', 'main', 'stair:main', 'upper', 'cockpit'];
      let oi = 0;
      for (const p of places) if (p === order[oi]) oi++;
      ok(`${n}: a walker goes flight deck → cabin → stair → the other deck → and back, without being stopped`, !stuck && oi === order.length && places[places.length - 1] === 'cockpit', stuck || places.join(' → '));
      ok(`${n}: up and down the stairs for real: the walker's feet reach both decks' floors`, Math.abs(minY - main.y) < 1e-6 && Math.abs(maxY - upper.y) < 1e-6, `${minY.toFixed(2)} … ${maxY.toFixed(2)} m`);
      ok(`${n}: no clipping (rays from the eye every 1.5 m of the tour, and pushed up against every piece of furniture): never in or against a surface`, tourSamples > 40 && beside > 25 && near >= 0.12 && blocked === 0, `${tourSamples} places on the tour, ${beside} beside the furniture, ${rays} rays; nearest surface ${near.toFixed(2)} m at ${nearAt}; ${blocked} inside a solid`);
      ok(`${n}: and what is round the eye is the cabin: level rays meet it inside the fuselage, the only holes the windows and the windscreen`, outside === 0 && missesTour / raysTour < 0.12, `${missesTour} of ${raysTour} rays met nothing; ${outside} met something outside the fuselage`);
      // Pushed hard at things: the eye stays this side of them.
      const push = (from, dx, dz, steps = 60) => {
        c.standAt(from);
        for (let i = 0; i < steps; i++) c.walk(dx * 0.1, dz * 0.1);
        c.walkEye(eye);
        const h = cast(eye, [dx, 0, dz]);
        return { x: c.walker.x, y: c.walker.y, z: c.walker.z, d: h ? h.distance : Infinity, what: h ? h.object.name : 'nothing' };
      };
      const a = main.aisles[1];
      const run = PL.seatRuns(main)[0];
      const p1 = push({ x: main.walkW - 0.4, z: AL.doorsFor(type)[1].z, y: main.y }, 1, 0);
      const p2 = push({ x: a, z: (run.z0 + run.z1) / 2, y: main.y }, 1, 0);
      const p3 = push({ x: a, z: main.zr - 1.5, y: main.y }, 0, 1);
      const s2 = plan.stairs.find((s) => s.upper === 'upper');
      const p4 = push({ x: s2.E + 0.3, z: (s2.z0 + s2.z1) / 2, y: upper.y }, -1, 0);
      ok(`${n}: pushed at the side wall, a seat block, the rear wall and a stairwell's rail: stopped by each, the eye clear of it`, p1.x <= main.walkW + 1e-6 && p1.d > 0.15 && Math.abs(p2.x - a) < 0.3 && p3.z < main.zr && p3.d > 0.15 && p4.x >= s2.E && Math.abs(p4.y - upper.y) < 1e-6,
        `wall x ${p1.x.toFixed(2)} (${p1.d.toFixed(2)} m to ${p1.what}); seats x ${p2.x.toFixed(2)}; rear z ${p3.z.toFixed(2)} (${p3.d.toFixed(2)} m); rail x ${p4.x.toFixed(2)} y ${p4.y.toFixed(2)}`);
      if (type === 'b747') {
        // The hump's bins hang lower than your eyes: pushed outboard where there is open floor (by door U1, and behind the
        // galley), you stop short of them — the eye is never inside a bin, and there is a ceiling over it.
        const out = [];
        for (const zz of [AL.doorsFor(type).find((q) => q.deck === 'upper').z, upper.zr - 1.0]) {
          for (const sgn of [-1, 1]) {
            const pb = push({ x: sgn * (s2.E + 0.25), z: zz, y: upper.y }, sgn, 0, 40);
            c.walkEye(eye);
            const side = cast(eye, [sgn, 0, 0]);
            const up = cast(eye, [0, 1, 0]);
            out.push({ x: pb.x, side: side ? side.distance : -1, up: up ? up.distance : -1 });
          }
        }
        ok('747: nobody walks in under the hump\'s low bins: pushed outboard, the eye stops clear of a bin\'s face with the ceiling over it', out.every((q) => Math.abs(q.x) <= upper.walkW + 1e-6 && q.side >= 0.12 && q.up >= 0.12) && upper.walkW < c.upper.binIn - 0.15 && c.upper.binLow - upper.y < PL.WALKER.eye,
          out.map((q) => `x ${q.x.toFixed(2)}: ${q.side.toFixed(2)} m to the bin, ${q.up.toFixed(2)} m to the ceiling`).join('; '));
      }
      /* ---- the stair walk: up and down every stair between the decks, on its centreline and against each side ---- */
      for (const st of plan.stairs.filter((q) => !q.corridor)) {
        const dirUp = Math.sign(st.zHigh - st.zLow);
        const lanes = [0, -(st.tread - 0.21), st.tread - 0.21];
        let fails = '';
        let nearS = Infinity;
        let nearSAt = '';
        let widest = 0;
        let steps = 0;
        const eyeS = new THREE.Vector3();
        // Level rays, and rays down at 45° (the wing walls and the newels of a sweeping foot are below the eye).
        const DIRS2 = DIRS.filter((d, k) => k < 12 && k % 2 === 0);
        for (let k = 0; k < 8; k++) DIRS2.push([Math.sin((k / 8) * Math.PI * 2) * 0.7071, -0.7071, Math.cos((k / 8) * Math.PI * 2) * 0.7071]);
        const look = () => {
          c.walkEye(eyeS);
          if (c.blocked(eyeS.x, eyeS.y, eyeS.z)) fails += ` eye in a solid at ${eyeS.x.toFixed(2)}, ${eyeS.z.toFixed(2)};`;
          for (const d of DIRS2) {
            const h = cast(eyeS, d);
            if (h && h.distance < nearS) {
              nearS = h.distance;
              nearSAt = `(${eyeS.x.toFixed(2)}, ${eyeS.y.toFixed(2)}, ${eyeS.z.toFixed(2)}) → ${h.object.name}`;
            }
          }
        };
        for (const lane of lanes) {
          // From the lower deck, a stride short of the foot; up to a stride past the head; and down again. Pushed
          // sideways all the way when the lane is a side one (so the walker is hard against the stair's wall).
          c.standAt({ x: lane, z: st.zLow - dirUp * 0.5, y: st.yLow });
          // (Sideways only on the stair itself: before its foot that would walk you round it.)
          const onStair = () => dirUp * (c.walker.z - st.zLow) > 0.05 && dirUp * (st.zHigh - c.walker.z) > 0.05;
          const sideways = () => (onStair() ? Math.sign(lane) * 0.03 : 0);
          let ok1 = Math.abs(c.walker.y - st.yLow) < 1e-6;
          let lastY = c.walker.y;
          for (let i = 0; i < 400 && dirUp * (st.zHigh + dirUp * 0.5 - c.walker.z) > 0.02; i++) {
            c.walk(sideways(), dirUp * 0.08);
            if (c.walker.y < lastY - 1e-6) ok1 = false;
            lastY = c.walker.y;
            if (onStair()) widest = Math.max(widest, Math.abs(c.walker.x));
            if (++steps % 8 === 0) look();
          }
          const up = Math.abs(c.walker.y - st.yHigh) < 1e-6 && c.place() === st.upper;
          for (let i = 0; i < 400 && dirUp * (c.walker.z - (st.zLow - dirUp * 0.5)) > 0.02; i++) {
            c.walk(sideways(), -dirUp * 0.08);
            if (c.walker.y > lastY + 1e-6) ok1 = false;
            lastY = c.walker.y;
            if (onStair()) widest = Math.max(widest, Math.abs(c.walker.x));
            if (++steps % 8 === 0) look();
          }
          const down = Math.abs(c.walker.y - st.yLow) < 1e-6 && c.place() === st.lower;
          if (!ok1 || !up || !down) fails += ` lane x ${lane.toFixed(2)}: ${ok1 ? '' : 'the height went the wrong way; '}${up ? '' : 'did not reach the top; '}${down ? '' : `did not come back down (y ${c.walker.y.toFixed(2)}, ${c.place()})`};`;
          await wait(0);
        }
        // From the lobby beside the foot: pushed at the stair's side (the wing wall and its newel are there on a sweeping foot).
        for (const sgn of [-1, 1]) {
          c.standAt({ x: sgn * (st.E + 0.5), z: st.zLow + dirUp * 0.15, y: st.yLow });
          const there = !PL.solidAt(plan, c.walker.x, c.walker.z, c.walker.y, PL.WALKER.r - 0.005);
          for (let i = 0; i < 20 && there; i++) c.walk(-sgn * 0.05, 0);
          if (there) {
            if (Math.abs(c.walker.x) < st.E + PL.WALKER.r - 1e-6 || Math.abs(c.walker.y - st.yLow) > 1e-6) fails += ` walked into the stair's side at x ${c.walker.x.toFixed(2)};`;
            look();
          }
        }
        const sweep = !!st.sweep;
        const walls = plan.solids.filter((q) => q.tag === 'stair-wall' && q.z0 === st.z0 && q.z1 === st.z1 && Math.abs(Math.abs(q.x0 + q.x1) / 2 - (st.tread + st.E) / 2) < 1e-6);
        ok(`${n}: the stair walk (${st.id}${sweep ? ', its foot sweeping' : ''}): up and down on the centreline and hard against each side, the height only ever going the way you walk, the eye clear of everything`, !fails && nearS >= 0.12 && steps > 300,
          fails || `${steps} steps on 3 lanes; nearest surface ${nearS.toFixed(2)} m at ${nearSAt}`);
        ok(`${n}: and its collision is the straight stair's: two full-length side walls in the plan, a walker on it never wider than its treads less a shoulder`, walls.length === 2 && widest <= st.tread - PL.WALKER.r + 1e-6 && widest >= st.tread - PL.WALKER.r - 0.03, `${walls.length} walls; widest x ${widest.toFixed(3)} of ${(st.tread - PL.WALKER.r).toFixed(3)}`);
        if (type === 'a380') {
          ok(`A380: the ${st.id} stair ${st.id === 'front' ? 'has its sweeping foot: the lowest treads widen between two wing walls, a newel each side' : 'is straight (the sweep is the front stair\'s)'}`, st.id === 'front' ? sweep && st.sweep.n >= 2 && st.sweep.out >= 0.08 && st.sweep.out <= 0.2 && md.newels === 2 : !sweep, JSON.stringify(st.sweep || null));
        }
      }
      if (type === 'b747') ok('747: its stair is the straight one (no sweeping foot, no newel)', plan.stairs.every((q) => !q.sweep) && !md.newels);
      c.sit();
      // STAND UP and the card's ▲: the passenger's own way of walking it.
      M.__passenger.press(sim, 'stand', true);
      sim.step(0.2, 1 / 30);
      const z0 = c.walker.z;
      const stood = M.state().standing && c.walking && Math.abs(c.walker.x - c.aisleX) < 0.05;
      S.yaw = 0;
      M.__passenger.press(sim, 'fwd', true);
      sim.step(1.5, 1 / 30);
      M.__passenger.press(sim, 'fwd', false);
      const cl2 = camLocal();
      ok(`${n}: STAND UP puts you in the aisle by your seat and ▲ walks you up it, the camera at eye height`, stood && c.walker.z < z0 - 1.2 && Math.abs(cl2.y - (c.walker.y + PL.WALKER.eye)) < 0.02 && Math.abs(cl2.z - c.walker.z) < 0.05, `walked ${(z0 - c.walker.z).toFixed(2)} m forward, eye ${cl2.y.toFixed(2)}`);
      const card = M.state().card;
      const btns = card ? [...card.querySelectorAll('button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()) : [];
      ok(`${n}: every control is a button on the passenger card (touch): look, forward, back, sit down`, btns.some((t) => /FORWARD/i.test(t)) && btns.some((t) => /BACK/i.test(t)) && btns.filter((t) => /LOOK/i.test(t)).length >= 2 && btns.some((t) => /SIT DOWN/i.test(t)), btns.join(' | ').slice(0, 160));
      M.__passenger.press(sim, 'stand', true);
      sim.step(0.2, 1 / 30);
      ok(`${n}: SIT DOWN: back in your seat`, !M.state().standing && !c.walking && Math.abs(camLocal().y - (main.y + 1.18)) < 0.05);

      /* ---- Christmas ---- */
      log(`${n}: the decorations`);
      sim.step(1.2, 1 / 30);
      const dOn = M.state().cabin.interior;
      const decorMeshes = () => named(/^interior: (garland and trees|holiday bulbs)$/);
      meshes.length = 0;
      c.root.traverse((o) => { if (o.isMesh) meshes.push(o); });
      const shownDecor = () => decorMeshes().length === 2 && decorMeshes().every((o) => { let p = o; while (p) { if (!p.visible) return false; p = p.parent; } return true; });
      const fronts = Object.keys(plan.decks).reduce((s, k) => s + 1 + plan.pieces.filter((p) => p.kind === 'bulkhead' && p.deck === k && !p.front).length, 0);
      ok(`${n}: festive ON: garland along the bins at the front of each cabin, a small tree, bulbs`, dOn.decor && shownDecor() && dOn.decorStats.garlands >= dOn.decorStats.fronts * 2 && dOn.decorStats.fronts >= Math.min(4, fronts - 1) && dOn.decorStats.trees >= 1 && dOn.decorStats.bulbs >= dOn.decorStats.garlands * 3 && dOn.decorStats.bows > 20, JSON.stringify(dOn.decorStats));
      // The whole cabin, not its front: metres of garland against the decks' own lengths, and it never runs through a wall.
      const DC = await import('../../src/features/interiors/decor.js');
      const WS = await import('../../src/features/interiors/window-snow.js');
      const BLD = await import('../../src/features/interiors/build.js');
      const deckLen = Object.values(plan.decks).reduce((q, d) => q + (d.zr - d.zf), 0);
      const runsOk = [];
      for (const [dk, cab] of [['main', c], ['upper', c.upper]]) {
        const xs = [[cab.binIn - 0.06, false], [-(cab.binIn - 0.06), false]];
        if (cab.cab.wide && cab.cols.aisles.length === 2) xs.push([cab.centerBin().x + 0.06, true], [-(cab.centerBin().x + 0.06), true]);
        for (const [x, centre] of xs) {
          for (const run of DC.garlandRuns(plan, dk, x, centre)) {
            const thru = plan.pieces.filter((q) => q.deck === dk && (q.kind === 'bulkhead' ? q.z > run.z0 - 0.1 && q.z < run.z0 + run.len + 0.1 : !['suite', 'pod', 'bar', 'sofa', 'table'].includes(q.kind) && x > q.x0 && x < q.x1 && q.z1 > run.z0 && q.z0 < run.z0 + run.len));
            runsOk.push(thru.length === 0 && run.len >= DC.GARLAND.hook - 1e-9);
          }
        }
      }
      ok(`${n}: the garland runs the WHOLE length of the bins, both decks, both sides (and the centre bins): well over the decks' own length of it, stopping at every bulkhead, galley and lavatory`, dOn.decorStats.metres > deckLen * 1.7 && runsOk.length >= 8 && runsOk.every(Boolean) && dOn.decorStats.garlands === runsOk.length, `${dOn.decorStats.metres} m of garland in ${dOn.decorStats.garlands} runs; the decks are ${deckLen.toFixed(0)} m`);
      const suitesN = plan.pieces.filter((q) => q.kind === 'suite').length;
      ok(`${n}: no wreaths in the cabin (a ring at eye height beside an aisle goes by at arm's length: measured over the gate's line)`, !('wreaths' in dOn.decorStats) && !DC.wreathSpots);
      ok(`${n}: a festive galley: a tray with a gingerbread house, mince pies and cups at each galley against the side (the door lobbies', the tail's), no further out than a walker's own radius; none on a galley between the aisles`, dOn.decorStats.spreads >= 1 && dOn.decorStats.spreads <= plan.counts.galleys && DC.spreadSpots(plan).length === dOn.decorStats.spreads && DC.spreadSpots(plan).every((q) => q.w <= 0.34 && Math.abs(q.y - plan.decks[q.deck].y - 1.006) < 1e-6) && dOn.decorStats.spreads === plan.pieces.filter((q) => q.kind === 'galley' && DC.bySide(q, plan.decks[q.deck])).length && PL.WALKER.r >= 0.19, `${dOn.decorStats.spreads} trays, ${plan.counts.galleys} galleys`);
      const seatG = DC.seatGifts(c).length + DC.seatGifts(c.upper).length;
      ok(`${n}: a present on the ottoman of every first-class suite (${suitesN}) and a present or a card on the empty seats (${seatG} this flight) — never on yours, never on a taken one`, dOn.decorStats.gifts + dOn.decorStats.cards === suitesN + seatG && DC.suiteGifts(plan).length === suitesN && (() => {
        const ncol = c.cols.seats.length;
        const mine = { x: c.cols.seats[c.seatIndex % ncol].x, z: c.zOf(Math.floor(c.seatIndex / ncol)) - 0.02 };
        const all = DC.seatGifts(c);
        const taken = new Set(c.taken);
        const seatOf = (q) => { const k = c.cols.seats.findIndex((w) => Math.abs(w.x - q.x) < 1e-6); let rr = -1; for (let rw = 0; rw < c.rows; rw++) if (Math.abs(c.zOf(rw) - 0.02 - q.z) < 1e-6) rr = rw; return rr * ncol + k; };
        return !all.some((q) => Math.abs(q.x - mine.x) < 0.01 && Math.abs(q.z - mine.z) < 0.01) && all.every((q) => !taken.has(seatOf(q)));
      })(), `${dOn.decorStats.gifts} presents, ${dOn.decorStats.cards} cards`);
      // The crew: two red scarves, standing exactly where the two crew stand, this frame and after they have moved.
      const scarf = named(/^interior: crew scarves$/)[0];
      const same = () => {
        const A = new THREE.Matrix4();
        const B = new THREE.Matrix4();
        for (let j = 0; j < 2; j++) {
          c.standing.clothes.getMatrixAt(j, A);
          scarf.getMatrixAt(j, B);
          if (A.elements.some((v, k) => Math.abs(v - B.elements[k]) > 1e-6)) return false;
        }
        return true;
      };
      const scarfRed = scarf ? (() => {
        const col = scarf.geometry.attributes.color;
        return col.getX(0) > col.getY(0) * 3 && col.getX(0) > col.getZ(0) * 3;
      })() : false;
      ok(`${n}: the two cabin crew wear a red scarf (no hats): one instanced mesh that stands where they stand`, !!scarf && scarf.visible && scarf.count === 2 && dOn.scarves === 2 && scarfRed && same() && scarf.geometry.boundingSphere.radius < 0.4, scarf ? `${scarf.count} scarves` : 'none');
      // The greeting on the screens: the card's part of the canvas is the green card, not the blue one.
      const px = (g, x, y) => Array.from(g.getImageData(x, y, 1, 1).data.slice(0, 3));
      const cardOn = c.atlasG ? px(c.atlasG, 300, 150) : null;
      const mapOn = c.mapG ? px(c.mapG, 4, c.mapCanvas.height - 12) : null;
      ok(`${n}: festive ON: "Season's greetings" on the first and business screens and along the foot of your seat-back map`, !!cardOn && cardOn[1] > cardOn[2] && cardOn[1] > cardOn[0] && !!mapOn && mapOn[0] > 100 && mapOn[0] > mapOn[2] * 2, `screen card rgb ${cardOn}, map strip rgb ${mapOn}`);
      // Steady: nothing of the decorations changes from frame to frame.
      const sig = () => decorMeshes().map((o) => `${o.geometry.attributes.position.version}/${o.geometry.attributes.color.version}/${o.material.version}/${o.visible}/${o.material.opacity}/${o.material.color.getHex()}`).join(',');
      const s0 = sig();
      const col0 = c.glowMat.color.getHex();
      sim.step(2, 1 / 30);
      ok(`${n}: the lights are steady: no bulb or star changes from one frame to the next (Reduce flashing)`, sig() === s0 && c.glowMat.color.getHex() === col0 && !c.decor.update, s0);
      sim.settings.festive = 'off';
      sim.step(1.5, 1 / 30);
      const dOff = M.state().cabin.interior;
      const cardOff = c.atlasG ? px(c.atlasG, 300, 150) : null;
      const mapOff = c.mapG ? px(c.mapG, 4, c.mapCanvas.height - 12) : null;
      ok(`${n}: festive OFF: the scarves are off too`, dOff.scarves === 0 && !!scarf && !scarf.visible);
      ok(`${n}: festive OFF: the garland, the tree and the greeting are gone`, !dOff.decor && !shownDecor() && !!cardOff && cardOff[2] > cardOff[1] && !!mapOff && !(mapOff[0] > 100 && mapOff[0] > mapOff[2] * 2), `screen card rgb ${cardOff}, map strip rgb ${mapOff}`);
      ok(`${n}: and the interior itself is year-round: still there with the decorations off`, M.state().cabin.interior.decks.length === 2 && !!named(/^interior: furniture$/)[0].visible && c.root.visible);
      sim.settings.festive = 'on';
      sim.step(1.5, 1 / 30);
      ok(`${n}: festive ON again: back up`, M.state().cabin.interior.decor && shownDecor());
      // The real pixels (tests/flicker-probe.js, the flash gate's own measure): two seconds standing in first class by
      // the tree and the garland, and two walking down the aisle under the bins, every frame read back.
      if (!cfg.noFlicker) {
        log(`${n}: flicker, measured`);
        const FP = await import('../flicker-probe.js');
        const FL = await import('./flicker.browser.js');
        const pct = (x) => `${(x * 100).toFixed(2)}%`;
        const noMore = (on, off) => on.percArea <= off.percArea + FL.FLICKER_MAX && on.wcagWindow <= off.wcagWindow + FL.WCAG_WINDOW_MAX;
        if (!M.state().standing) M.__passenger.press(sim, 'stand', true);
        const tree = type === 'a380' ? { x: a, z: -19.6, yaw: 50 } : { x: a, z: -23.1, yaw: 20 };
        c.standAt({ x: tree.x, z: tree.z, y: main.y });
        S.yaw = tree.yaw;
        S.pitch = -6;
        sim.step(0.3, 1 / 30);
        const still = await FP.measure(sim, { frames: 60, fps: 30, raycast: false });
        // Walking: under the garland at the front of the economy cabin (aft), and through business into first (forward),
        // decorations up and then down over the same steps. A cabin of seat rows walked past flickers by this measure
        // whatever is hung in it (the generic cabin's aisle does, and its people and crew make two runs differ by a
        // per cent or so), so the decorations are measured on their own: the seats, the people and the furniture out
        // of the picture, the shell, the bins, the windows and the decorations in it.
        const bhs = plan.pieces.filter((q) => q.kind === 'bulkhead' && q.deck === 'main' && !q.front).map((q) => q.z).sort((x, y) => x - y);
        // (The crew's scarves are the crew: one of them walks this aisle in the cruise, and goes by the lens with her.)
        const BARE = [...new Set(meshes.map((o) => o.name).filter((nm) => /^(passenger: (seats|people|crew|your screen)|interior: (furniture|lights|screens|crew scarves))/.test(nm)))];
        // And the world outside out of it too. With the furniture hidden the stairwell and the flight deck's doorway are
        // holes onto the apron, and the aeroplane is taxiing: what goes by out there is not the same in the walk with the
        // decorations up as in the one with them down, two seconds later (measured: that alone was +0.6 to +0.8% of the
        // screen whichever decoration was taken away — more than the decorations' own line of +0.5%, now that the bare
        // shell is 1% of the screen and not 13%). Everything in the scene that is not the aeroplane and holds no light.
        let top = c.root;
        while (top.parent && top.parent !== sim.scene) top = top.parent;
        const hasLight = (o) => { let f = false; o.traverse((q) => { if (q.isLight) f = true; }); return f; };
        window.__xmasOutside = sim.scene.children.filter((o) => o !== top && !hasLight(o) && o.visible);
        BARE.push('js:window.__xmasOutside');
        const walkIt = async (from, yaw) => {
          c.standAt({ x: a, z: from, y: main.y });
          S.yaw = yaw;
          S.pitch = 4;
          sim.step(0.1, 1 / 30);
          M.__passenger.press(sim, 'fwd', true);
          const m = await FP.measure(sim, { frames: 60, fps: 30, warm: 0.2, hide: BARE });
          M.__passenger.press(sim, 'fwd', false);
          // (What is under the worst of it, by a ray through its flickering pixels: said if this ever fails.)
          return { ...m, z: c.walker.z, under: m.worst && m.worst.hits ? m.worst.hits.slice(0, 2).join('; ') : '' };
        };
        const onAft = await walkIt(bhs[bhs.length - 1] + 0.5, 180);
        const onFwd = await walkIt(bhs[0] + 3, 0);
        sim.settings.festive = 'off';
        sim.step(1.2, 1 / 30);
        const offAft = await walkIt(bhs[bhs.length - 1] + 0.5, 180);
        const offFwd = await walkIt(bhs[0] + 3, 0);
        sim.settings.festive = 'on';
        sim.step(1.2, 1 / 30);
        ok(`${n}: measured on the real pixels, decorations up: standing by the tree, under ${pct(FL.FLICKER_MAX)} of the screen flickers and no WCAG flashing`, still.percArea <= FL.FLICKER_MAX && still.wcagWindow <= FL.WCAG_WINDOW_MAX, `${pct(still.percArea)} of the screen, worst window ${pct(still.wcagWindow)}`);
        // And the snow at the windows, looked at: standing in the aisle facing the windows of the economy cabin, two
        // seconds with it snowing against the same two seconds without. Flakes drift down the glass; nothing strobes.
        const lookOut = async () => {
          c.standAt({ x: a, z: bhs[bhs.length - 1] + 4, y: main.y });
          S.yaw = 90;
          S.pitch = -4;
          sim.step(0.3, 1 / 30);
          return FP.measure(sim, { frames: 60, fps: 30, raycast: false, warm: 0.2, hide: ['js:window.__xmasOutside'] });
        };
        const snowWas = sim.seasonSnow;
        sim.seasonSnow = 0;
        sim.step(0.3, 1 / 30);
        const dry = await lookOut();
        sim.seasonSnow = 0.9;
        sim.step(0.5, 1 / 30);
        const snowing = !!(M.state().cabin.interior.snow && M.state().cabin.interior.snow.shown);
        const snowy = await lookOut();
        sim.seasonSnow = snowWas;
        if (snowWas === undefined) delete sim.seasonSnow;
        sim.step(0.3, 1 / 30);
        const slow = (sim.aircraft.groundSpeed || 0) < 12;
        ok(`${n}: the snow at the windows is gentle: looking out at it falling adds no flicker (+${pct(FL.FLICKER_MAX)} of the screen, +${pct(FL.WCAG_WINDOW_MAX)} of a window, against the same view without it)`, (snowing || !slow) && noMore(snowy, dry), `snowing ${pct(snowy.percArea)} / window ${pct(snowy.wcagWindow)}, not snowing ${pct(dry.percArea)} / ${pct(dry.wcagWindow)}; ${(sim.aircraft.groundSpeed || 0).toFixed(1)} m/s over the ground${snowing ? '' : ', no snow shown'}`);
        delete window.__xmasOutside;
        ok(`${n}: walking under the garland and past the tree, the decorations add no flicker: up measures no more than down (+${pct(FL.FLICKER_MAX)} of the screen, +${pct(FL.WCAG_WINDOW_MAX)} of a window)`, BARE.length >= 10 && BARE.includes('interior: crew scarves') && noMore(onAft, offAft) && noMore(onFwd, offFwd) && onAft.z > bhs[bhs.length - 1] + 2 && onFwd.z < bhs[0] + 1,
          `the economy cabin's front, walking aft: up ${pct(onAft.percArea)} / window ${pct(onAft.wcagWindow)}, down ${pct(offAft.percArea)} / ${pct(offAft.wcagWindow)}; the business cabin's front into first: up ${pct(onFwd.percArea)} / ${pct(onFwd.wcagWindow)}, down ${pct(offFwd.percArea)} / ${pct(offFwd.wcagWindow)}${noMore(onAft, offAft) && noMore(onFwd, offFwd) ? '' : `; under the worst of it, up: ${onAft.under} // ${onFwd.under}`}`);
      }
      // SNOW AT THE WINDOWS (after the pixel measure: nothing above it may take more of the flight than it did). Asked
      // of the cabin itself with the aeroplane standing: none when it is not snowing; snowing (the season's snow,
      // sim.seasonSnow), flakes go by both decks' windows — one Points draw outside the walls, falling in the shader,
      // nothing rebuilt; gone at flying speed and with the decorations.
      {
        const WSm = await import('../../src/features/interiors/window-snow.js');
        const still0 = (snow) => ({ aircraft: { groundSpeed: 0 }, weather: null, seasonSnow: snow });
        const had = !!c.snow;
        const none = c.setOutside(still0(0), 1 / 30);
        ok(`${n}: no snow at the windows when it is not snowing outside`, none === false && (!c.snow || !c.snow.points.visible) && (had || !c.snow || /[?&]cabinsnow=1\b/.test(location.search)));
        const shown = c.setOutside(still0(0.8), 1 / 30);
        const sn = c.stats().interior.snow;
        const pts = c.snow && c.snow.points;
        const outside = pts ? (() => {
          const P3 = pts.geometry.attributes.position;
          let inside = 0;
          const Wn = Math.min(...Object.values(plan.decks).map((d) => d.W));
          for (let i = 0; i < P3.count; i++) if (Math.abs(P3.getX(i)) < Wn + 0.3) inside++;
          return inside === 0;
        })() : false;
        const ver = pts ? `${pts.geometry.attributes.position.version}/${pts.material.version}` : '';
        const fall0 = pts ? pts.material.uniforms.uFall.value : 0;
        for (let i = 0; i < 60; i++) c.setOutside(still0(0.8), 1 / 30);
        const sn2 = c.stats().interior.snow;
        ok(`${n}: snowing outside, snow goes by the windows of both decks: one Points draw of soft flakes inside the interior's own root, every one of them outside the walls, falling (the shader moves them: no buffer is touched), its brightness steady`, shown === true && !!sn && sn.shown && sn.flakes === WSm.SNOW.flakes * 4 && !!pts && pts.isPoints && pts.visible && pts.parent === c.root && outside && Math.abs(pts.material.uniforms.uFall.value - fall0 - 2 * WSm.SNOW.fall) < 1e-6 && `${pts.geometry.attributes.position.version}/${pts.material.version}` === ver && sn2.opacity === sn.opacity && sn.opacity > 0.2 && sn.opacity <= WSm.SNOW.opacity, JSON.stringify(sn));
        const fast = c.setOutside({ aircraft: { groundSpeed: WSm.SNOW.fadeTo + 5 }, weather: null, seasonSnow: 0.8 }, 1 / 30);
        ok(`${n}: by flying speed the flakes are gone (they would be streaks going by the glass): all of them taxiing, none at ${WSm.SNOW.fadeTo} m/s`, fast === false && !pts.visible && WSm.snowAtSpeed(0) === 1 && WSm.snowAtSpeed(WSm.SNOW.fadeFrom) === 1 && WSm.snowAtSpeed(WSm.SNOW.fadeTo) === 0 && WSm.snowAtSpeed(25) > 0 && WSm.snowAtSpeed(25) < 1);
        // And asked by the game's own loop, with the season's snow on: it shows as the aeroplane's own speed allows.
        const was = sim.seasonSnow;
        sim.seasonSnow = 0.8;
        sim.step(0.4, 1 / 30);
        const live = c.stats().interior.snow;
        const want = 0.8 * WSm.snowAtSpeed(sim.aircraft.groundSpeed || 0) > 0.02;
        ok(`${n}: the passenger seat's own loop asks it every frame: with the season's snow on, it is ${want ? 'snowing at the windows' : 'gone at this speed'}`, !!live && live.shown === want, `${(sim.aircraft.groundSpeed || 0).toFixed(1)} m/s over the ground: ${JSON.stringify(live)}`);
        sim.settings.festive = 'off';
        sim.step(1.2, 1 / 30);
        const off = c.stats().interior.snow;
        ok(`${n}: decorations off: no snow at the windows either (it is the season's)`, /[?&]cabinsnow=1\b/.test(location.search) || (!!off && !off.shown && !pts.visible), JSON.stringify(off));
        sim.settings.festive = 'on';
        sim.seasonSnow = was;
        if (was === undefined) delete sim.seasonSnow;
        sim.step(0.5, 1 / 30);
        // THE SEASON'S OWN SNOW (features/festive/snow.js, Settings → Snow), nothing standing in for it: on, the world
        // is white and it snows at the windows; off, it does not (the weather here is clear).
        {
          const FESTm = await import('../../src/features/festive.js');
          const SURF = await import('../../src/render/surfaces.js');
          const snowSet = sim.settings.festiveSnow;
          const forcedS = /[?&]cabinsnow=[01]\b/.test(location.search);
          sim.settings.festiveSnow = 'on';
          sim.step(0.5, 1 / 30);
          await FESTm.festiveDebug().whenReady();
          sim.step(0.8, 1 / 30);
          const floorOn = SURF.SNOW_SEASON.floor;
          const onS = c.stats().interior.snow;
          const slowS = WSm.SNOW.season * WSm.snowAtSpeed(sim.aircraft.groundSpeed || 0) > 0.02;
          sim.settings.festiveSnow = 'off';
          sim.step(1.2, 1 / 30);
          const floorOff = SURF.SNOW_SEASON.floor;
          const offS = c.stats().interior.snow;
          sim.settings.festiveSnow = snowSet;
          sim.step(0.6, 1 / 30);
          ok(`${n}: the windows follow the season's snow: Snow on, the ground is white and it ${slowS ? 'snows at the windows' : 'would snow at the windows (gone at this speed)'}; Snow off, it does not`, forcedS || (floorOn > 0.5 && floorOff === 0 && !!onS && onS.shown === slowS && (!slowS || Math.abs(onS.amount - WSm.SNOW.season * WSm.snowAtSpeed(sim.aircraft.groundSpeed || 0)) < 0.2) && !!offS && !offS.shown), `floor ${floorOn} / ${floorOff}; on ${JSON.stringify(onS)}; off ${JSON.stringify(offS)}; ${(sim.aircraft.groundSpeed || 0).toFixed(1)} m/s`);
        }
      }
      M.end(sim, 'left');
      ok(`${n}: out of the seat: the interior is gone from the scene and the model's clipping is off`, !M.state().active && !c.root.parent && M.__passenger.CLIP.mats.size === 0);
    }
    sim.settings.festive = festiveWas;

    /* ---------------- 5. Low quality ---------------- */
    if (want('low')) {
      log('Low quality');
      const B = await import('../../src/features/interiors/build.js');
      for (const type of ['a380', 'b747']) {
        const n = type === 'a380' ? 'A380' : '747';
        let hi = null;
        let lo = null;
        let err = '';
        try {
          hi = new B.Interior({ id: type }, AL.doorsFor(type), { rowFrac: 0.5, col: 0 }, 7, { low: false });
          lo = new B.Interior({ id: type }, AL.doorsFor(type), { rowFrac: 0.5, col: 0 }, 7, { low: true });
        } catch (e) {
          err = String((e && e.message) || e);
        }
        const a = hi && hi.stats();
        const b = lo && lo.stats();
        ok(`${n}: Low quality builds, simpler: fewer triangles, plain seats`, !!b && b.low === true && b.tris < a.tris * 0.75 && b.draws <= a.draws, err || `Low ${Math.round(b.tris / 1000)}k tris / ${b.draws} draws, High ${Math.round(a.tris / 1000)}k / ${a.draws}`);
        if (hi && lo) {
          // Low quality: no texture is asked for; it is the same channels in their own vertex colours, the light still baked in.
          const th = await hi.texturesReady();
          const tl = await lo.texturesReady();
          const ms = (I2) => { const out = []; I2.root.traverse((o) => { if (o.isMesh && /^(interior: (furniture|floor)|passenger: cabin shell)/.test(o.name)) out.push(o); }); return out; };
          const lm = ms(lo);
          const hm = ms(hi);
          const C0 = lo.shell.geometry.attributes.color;
          let lo0 = Infinity;
          let hi0 = -Infinity;
          for (let i = 0; i < C0.count; i += 7) { const l = C0.getY(i); if (l < lo0) lo0 = l; if (l > hi0) hi0 = l; }
          ok(`${n}: Low quality falls back to vertex colours: no texture fetched, no map on any of its meshes, the baked light still there; High has all eight`, tl.wanted === 0 && tl.loaded === 0 && lm.length >= 8 && lm.every((o) => !o.material.map) && hi0 - lo0 > 0.25 && th.loaded === 8 && th.failed === 0 && hm.filter((o) => !!o.material.map).length >= 10,
            `Low: ${lm.length} meshes, ${lm.filter((o) => !!o.material.map).length} with a map, shell colours ${lo0.toFixed(2)} … ${hi0.toFixed(2)}; High: ${th.loaded} textures, ${hm.filter((o) => !!o.material.map).length} meshes with a map`);
        }
        ok(`${n}: Low quality has the same layout: the same decks, classes, stairs, galleys, lavatories and doors`, !!b && JSON.stringify(b.interior.decks) === JSON.stringify(a.interior.decks) && JSON.stringify(b.interior.classes) === JSON.stringify(a.interior.classes) && JSON.stringify(b.interior.stairs) === JSON.stringify(a.interior.stairs) && JSON.stringify(b.interior.counts) === JSON.stringify(a.interior.counts) && b.interior.doors === a.interior.doors && b.interior.labels === a.interior.labels);
        if (lo) {
          lo.standAt({ x: lo.plan.tour[0].x, z: lo.plan.tour[0].z, y: lo.plan.spots.cockpit.y });
          const t = PL.walkTour(lo.plan);
          lo.setDecor(true);
          const d = lo.stats().interior;
          ok(`${n}: Low quality is never broken: its tour is walked, its decorations go up`, t.ok && d.decor && d.decorStats.garlands > 0 && d.decorStats.trees > 0, `${t.reached} waypoints; ${JSON.stringify(d.decorStats)}`);
        }
        if (hi) hi.dispose();
        if (lo) lo.dispose();
      }
    }

    /* ---------------- 6. the pilot's walk ---------------- */
    if (want('pilot')) {
      log('the pilot\'s walk');
      for (const type of ['b747', 'a380']) {
        const n = type === 'a380' ? 'A380' : '747';
        await fly(type);
        sim.step(1, 1 / 30);
        const AP = await import('../../src/features/aircraft-power.js');
        const panel = await AP.panelModule();
        await AP.openPanel(sim);
        sim.step(0.3, 1 / 30);
        const root = panel.panelEls().root;
        const sb = root && root.querySelector('[data-act="sysCabinWalk"]');
        const vis = sb && getComputedStyle(sb).display !== 'none' && !sb.hidden;
        ok(`${n}: the SYSTEMS panel has WALK THE CABIN, live when stopped on the ground`, !!sb && vis && sb.getAttribute('aria-disabled') === 'false' && IH.cabinWalkWhy(sim) === '', sb ? sb.textContent.replace(/\s+/g, ' ') : 'no button');
        const near0 = sim.camera.near;
        const over0 = sim.override || null;
        if (sb) sb.click();
        const W = await IH.cabinWalkModule();
        await untilP(() => W.state().active, 200, 30);
        sim.step(0.3, 1 / 30);
        let s = W.state();
        const c = W.__walk.S.cabin;
        ok(`${n}: it stands you on the flight deck behind the seats, the aeroplane parked, your own seat empty`, s.active && s.place === 'cockpit' && s.parked && sim.override && sim.override.brakes === 1 && s.frames > 0 && !!c && c.noCaptain, `${s.place}; ${s.chip}`);
        if (!c) continue;
        const cl = camLocal();
        ok(`${n}: the camera is your own eyes, inside`, Math.abs(cl.y - (c.walker.y + PL.WALKER.eye)) < 0.02 && Math.abs(cl.x - c.walker.x) < 0.02 && Math.abs(cl.z - c.walker.z) < 0.02 && sim.camera.near <= 0.06);
        // The keys: forward (you face the door) out of the flight deck and into the cabin.
        const code = (act) => (INPUT.bindingsFor ? INPUT.bindingsFor(sim, act) : null) || INPUT.ACTIONS[act].default;
        const press = (act, down) => {
          const k = code(act)[0];
          window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code: k, key: k, bubbles: true }));
          W.__walk.KEYS[k] = down;
        };
        const z0 = c.walker.z;
        press('walkForward', true);
        sim.step(3, 1 / 30);
        press('walkForward', false);
        s = W.state();
        const target = type === 'a380' ? 'main' : 'upper';
        ok(`${n}: W walks you out of the flight deck's door into the cabin${type === 'a380' ? ', down its steps to the main deck' : ' on the upper deck'}`, s.place === target && c.walker.z > z0 + 1.5 && s.walked > 1.5, `${s.place}, ${s.walked.toFixed(1)} m walked, feet at y ${c.walker.y.toFixed(2)}`);
        ok(`${n}: the aeroplane has not moved and the flying keys do nothing while you are up`, (sim.aircraft.groundSpeed || 0) < 0.5 && sim.aircraft.controls.throttle < 0.05);
        // The thumb stick (iPad): the on-foot touch controls' stick walks it (staff/ui.js touch, the same one onfoot.js reads).
        const z1 = c.walker.z;
        FUI.touch.y = 1;
        sim.step(1.2, 1 / 30);
        FUI.touch.y = 0;
        sim.step(0.3, 1 / 30);
        ok(`${n}: touch: the on-foot thumb stick walks you, and "Back to your seat" is one of its buttons`, c.walker.z > z1 + 0.8 && W.__walk.BUTTONS.some((b) => /Back to your seat/.test(b.label)) && typeof W.__walk.onButton === 'function', `${(c.walker.z - z1).toFixed(2)} m by the stick; buttons: ${W.__walk.BUTTONS.map((b) => b.label).join(', ')}`);
        // A stair, by the keys alone: no button, no key of its own.
        const st = c.plan.stairs.find((q) => q.upper === 'upper');
        const dirDown = Math.sign(st.zLow - st.zHigh);
        c.standAt({ x: 0, z: st.zHigh - dirDown * 0.4, y: st.yHigh });
        W.__walk.S.yaw = dirDown > 0 ? 180 : 0;
        W.__walk.S.vx = 0;
        W.__walk.S.vz = 0;
        press('walkForward', true);
        sim.step(5, 1 / 30);
        press('walkForward', false);
        ok(`${n}: the stairs need no key of their own: walking onto one takes you down it`, Math.abs(c.walker.y - st.yLow) < 1e-6 && W.state().place === 'main', `feet at y ${c.walker.y.toFixed(2)} (${W.state().place})`);
        // O: back in the seat, everything as it was.
        OF.pressO(sim);
        sim.step(0.3, 1 / 30);
        let clipped = 0;
        sim.model.traverse((o) => { if (o.isMesh && o.material) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m && m.clippingPlanes && m.clippingPlanes.length) clipped++; });
        ok(`${n}: O sits you down again: the controls, the camera and the model back as they were, the interior gone`, !W.state().active && (sim.override || null) === over0 && sim.camera.near === near0 && W.__walk.S.fovWas == null && clipped === 0 && !c.root.parent && sim.riding == null && !OF.active, `override ${(sim.override || null) === over0}, near ${sim.camera.near} (was ${near0}), ${clipped} materials still clipped, on foot ${OF.active}`);
        // And the touch screen's way back: the button.
        await IH.walkCabin(sim);
        sim.step(0.3, 1 / 30);
        const again = W.state().active;
        W.__walk.onButton('seat');
        sim.step(0.2, 1 / 30);
        ok(`${n}: the "Back to your seat" button does the same`, again && !W.state().active && (sim.override || null) === over0 && !W.__walk.S.cabin);
      }
    }

    /* ---------------- 7. frame time ---------------- */
    if (want('frame')) {
      log('frame time');
      // Update + render + the GPU's own work (gl.finish: without it the draw is only queued and every view times alike).
      // The draw calls and triangles are a whole frame's, every pass (info.autoReset off for the count).
      const gl = sim.renderer.getContext();
      const time = async (nFrames = 120) => {
        for (let i = 0; i < 40; i++) {
          sim.update(1 / 60);
          sim.renderFrame();
          if (i % 20 === 19) await wait(0);
        }
        const info = sim.renderer.info;
        const auto = info.autoReset;
        info.autoReset = false;
        info.reset();
        sim.update(1 / 60);
        sim.renderFrame();
        const calls = info.render.calls;
        const tris = info.render.triangles;
        info.autoReset = auto;
        gl.finish();
        const t = [];
        for (let i = 0; i < nFrames; i++) {
          const t0 = performance.now();
          sim.update(1 / 60);
          sim.renderFrame();
          gl.finish();
          t.push(performance.now() - t0);
          if (i % 30 === 29) await wait(0);
        }
        t.sort((a, b) => a - b);
        return { median: t[Math.floor(nFrames / 2)], p95: t[Math.floor(nFrames * 0.95)], calls, tris };
      };
      const fmt = (v) => `${v.median.toFixed(1)} ms median / ${v.p95.toFixed(1)} p95, ${v.calls} draws, ${Math.round(v.tris / 1000)}k tris`;
      for (const type of cfg.frameTypes || ['a380', 'b747']) {
        const n = type === 'a380' ? 'A380' : '747';
        const out = {};
        await fly(type, { startAt: undefined, airborne: true });
        out.flying = await time();
        await fly(type);
        out.gate = await time();
        // The generic cabin (the gate shut), then the interior.
        history.replaceState(null, '', location.pathname + '?mute=1&xmasinteriors=0');
        let M = await HOOK.passengerModule();
        await HOOK.flyAsPassenger(sim, { from: 'test' });
        M.__passenger.S.boardT = 999;
        out.generic = await time();
        M.end(sim, 'left');
        history.replaceState(null, '', url0);
        await fly(type);
        await HOOK.flyAsPassenger(sim, { from: 'test' });
        M.__passenger.S.boardT = 999;
        out.seat = await time();
        const c = M.__passenger.S.cabin;
        M.__passenger.press(sim, 'stand', true);
        c.standAt({ x: c.plan.spots.main.x, z: c.plan.spots.main.z, y: c.plan.spots.main.y });
        M.__passenger.S.yaw = 180;
        out.mainDeck = await time();
        c.standAt({ x: c.plan.spots.upper.x, z: c.plan.spots.upper.z, y: c.plan.spots.upper.y });
        out.upperDeck = await time();
        c.standAt({ x: 0, z: c.plan.cockpit.seatZ + 1.1, y: c.plan.cockpit.y });
        M.__passenger.S.yaw = 0;
        out.flightDeck = await time();
        M.end(sim, 'left');
        const worst = Math.max(out.seat.median, out.mainDeck.median, out.upperDeck.median, out.flightDeck.median);
        ok(`${n}: frame time inside the interior is no worse than flying (update + render)`, worst <= Math.max(out.flying.median, out.gate.median) * 1.1, `flying ${fmt(out.flying)} · at the gate ${fmt(out.gate)} · generic cabin ${fmt(out.generic)} · interior: seat ${fmt(out.seat)} · main deck ${fmt(out.mainDeck)} · upper deck ${fmt(out.upperDeck)} · flight deck ${fmt(out.flightDeck)}`);
      }
    }

    ok('no errors on the console', errors.length === 0, errors.slice(0, 4).join(' || '));
  } finally {
    window.removeEventListener('error', onErr);
    console.error = origCE;
    sim.autoPauseOnHide = origAuto;
    sim.settings.festive = festiveWas;
    if (location.pathname + location.search + location.hash !== url0) history.replaceState(null, '', url0);
  }
  return r;
}
