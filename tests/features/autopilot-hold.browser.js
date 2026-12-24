/**
 * Browser checks for the autopilot's hold, in the real page through the
 * game's own loop (sim.update: the input, the autopilot, the assists, the
 * physics, everything main.js does in a frame). The flights and the numbers
 * are autopilot-hold-lib.js's; autopilot-hold.mjs flies every type against
 * the flight model alone.
 *
 * The owner, 2026-12-22: "we really need to fix autopilot" — it wobbles and
 * cannot hold — and then: "it wobbles worst on the a320 at kestrel".
 *
 *   1. THE A320 AT KESTREL, first and hardest. Measured on the old law, the
 *      A320 anywhere under about 175 kt — every climb-out, circuit and
 *      approach on a map four kilometres across — pitched 3-10 degrees every
 *      2-3 s on the default difficulty (0.5-1.5 g), 18-27 degrees with the
 *      flaps out, and 36-52 degrees on Realistic (-1.5 to 3.5 g). Not the
 *      hills (Kestrel's top out at 608 ft, under the 500 ft floor from
 *      1,200 ft up): the height loop's one gain, right for the trainer, was
 *      six times too much for an airliner's short period at that speed.
 *      Here: hold, level change and approach, 2,000-10,000 ft, 130-250 kt,
 *      clean and with flap and wheels, both difficulties, at 60 fps and an
 *      iPad's 20-30 — no porpoise at all.
 *   2. THE REST: a Skylark, a 747, a Q400, Concorde, an F-22, a C-17 and a
 *      Black Hawk through hold, a heading change and a level change.
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 * window.__apHoldCfg = { only: 'a320' | 'rest', report: true } runs one part;
 * `report` adds every number to the details (the baseline table).
 */

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`autopilot-hold: ${m}`); };
  const cfg = (typeof window !== 'undefined' && window.__apHoldCfg) || {};
  const want = (k) => !cfg.only || cfg.only === k;
  const L = await import('./autopilot-hold-lib.js');
  const THREE = await import('../../src/vendor/three.module.js');
  const P = await import('../../src/aircraft/physics.js');
  const T = await import('../../src/world/terrain.js');
  const AP = await import('../../src/flight/autopilot.js');
  const FT = 3.28084;
  const KTS = 1.94384;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render;
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e));
  window.addEventListener('error', onErr);
  const f0 = (v) => (Number.isFinite(v) ? v.toFixed(0) : '—');
  const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
  const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '—');

  /** A type in the air on Kestrel, calm and clear, nothing drawn. */
  const board = async (aircraft) => {
    if (T.MAP.id !== 'kestrel') {
      const before = sim.scenery;
      if (sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
      sim.setMap('kestrel');
      for (let i = 0; i < 1600 && (sim.scenery === before || T.MAP.id !== 'kestrel'); i++) await wait(25);
    }
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    await sim.startMode('free', { loadingScreen: false, airborne: true, aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90 });
    if (sim.state === 'paused') sim.resume();
    sim.renderer.render = () => {};
    sim.update(1 / 60);
  };
  /**
   * The aeroplane put somewhere, steady: o { altFt, kts, x, z, headingDeg, mode, flaps, gear, rough }.
   * Flown level on the autopilot for 35 s first and handed back, so every flight starts trimmed.
   */
  const place = (o) => {
    const ac = sim.aircraft;
    if (sim.autopilot.engaged) sim.toggleAutopilot(false);
    ac.mode = o.mode || 'simplified';
    sim.weather.windSpeedKts = o.windKts || 0;
    sim.weather.turbulenceScale = o.rough ? 1 : 0;
    const altM = o.altFt / FT;
    const pos = new THREE.Vector3(o.x ?? -9000, 0, o.z ?? -1200);
    let tas = (o.kts || 0) / KTS;
    const start = () => {
      ac.reset({ pos, headingDeg: o.headingDeg ?? 90, engineOn: true, gearDown: !!o.gear, speed: tas, altAGL: altM });
      ac.pos.y = altM;
      ac.rpm = P.SPEC.rotor ? 0.75 : 0.62;
      ac.controls.throttle = ac.rpm;
      sim.input.throttleTarget = ac.rpm;
    };
    start();
    if (!P.SPEC.rotor) {
      ac.update(1 / 120, sim.weather);
      if (ac.ias > 1) tas *= (o.kts / KTS) / ac.ias;
      start();
      if (o.flaps) ac.setFlaps(o.flaps);
    }
    const flight = {
      ac,
      ap: sim.autopilot,
      frame(dt) {
        sim.update(dt);
      },
      engage(on) {
        if (!!on !== sim.autopilot.engaged) sim.toggleAutopilot(!!on);
      },
    };
    if (!P.SPEC.rotor && o.settle !== false) {
      sim.autopilot.setMode('hold');
      flight.engage(true);
      sim.autopilot.setSelectedSpeed(o.kts);
      sim.autopilot.targetAltFt = o.altFt;
      for (let f = 0; f < 60 * 35 && sim.autopilot.engaged; f++) sim.update(1 / 60);
      flight.engage(false);
      // ...and put back where the flight starts (it has flown half a minute east).
      ac.pos.x = pos.x;
      ac.pos.z = pos.z;
    }
    return flight;
  };
  const still = () => sim.state === 'flying' && !sim.aircraft.crashed;
  const tag = (o) => `${o.kts} kt ${o.altFt} ft${o.flaps ? ` flap ${o.flaps}` : ''}${o.gear ? ' wheels' : ''} ${L.rateName(o.rate)}${o.mode === 'realistic' ? ' realistic' : ''}${o.rough ? ' rough' : ''}`;
  const holdLine = (h) => `height ${f0(h.altErr)} off / ${f0(h.altP2P)} p2p ft, pitch ${f1(h.pitchP2P)} deg p2p${h.pitchPeriod ? ` every ${f1(h.pitchPeriod)} s` : ''}, ${f2(h.gLo)}-${f2(h.gHi)} g, hdg ${f1(h.hdgErr)}`;
  const LIM = { alt: 30, porpoise: 20, pitch: 1, g: 0.15, hdg: 1, over: 50, roll: 3 };
  const holdBad = (h) => {
    const b = [];
    if (!h) return ['no hold'];
    if (!(h.altErr <= LIM.alt)) b.push(`${f0(h.altErr)} ft off`);
    if (!(h.altP2P <= LIM.porpoise)) b.push(`${f0(h.altP2P)} ft p2p`);
    if (!(h.pitchP2P <= LIM.pitch)) b.push(`pitch ${f1(h.pitchP2P)} deg p2p every ${f1(h.pitchPeriod)} s`);
    if (!(h.gHi <= 1 + LIM.g && h.gLo >= 1 - LIM.g)) b.push(`${f2(h.gLo)}-${f2(h.gHi)} g`);
    if (!(h.hdgErr <= LIM.hdg)) b.push(`hdg ${f1(h.hdgErr)}`);
    return b;
  };
  const cruiseBad = (c) => {
    const b = holdBad(c.hold);
    if (c.crashed) b.push('crashed');
    if (c.dropped) b.push('dropped out');
    const t = c.turn;
    if (!t) b.push('no turn');
    else {
      if (!t.reached) b.push('turn: never on the heading');
      if (!(t.over <= LIM.roll)) b.push(`turn: ${f1(t.over)} deg past`);
      if (!(t.tailErr <= LIM.hdg)) b.push(`turn: ${f1(t.tailErr)} deg off after`);
      if (!(t.altDev <= 100)) b.push(`turn: ${f0(t.altDev)} ft off`);
    }
    for (const k of ['climb', 'descend']) {
      const v = c[k];
      if (!v) { b.push(`no ${k}`); continue; }
      if (!v.reached) b.push(`${k}: never there`);
      if (!(v.over <= LIM.over)) b.push(`${k}: ${f0(v.over)} ft past`);
      if (!(v.tailP2P <= LIM.porpoise)) b.push(`${k}: ${f0(v.tailP2P)} ft p2p after`);
      if (!(v.tailErr <= LIM.alt)) b.push(`${k}: ${f0(v.tailErr)} ft off after`);
      if (!(v.gHi <= 1.3 && v.gLo >= 0.7)) b.push(`${k}: ${f2(v.gLo)}-${f2(v.gHi)} g`);
    }
    return b;
  };
  const cruiseLine = (c) => `${c.hold ? holdLine(c.hold) : ''}${c.turn ? ` | turn ${c.turn.reached ? f0(c.turn.secs) + ' s' : 'NO'}, ${f1(c.turn.over)} past, ${f0(c.turn.altDev)} ft` : ''}${['climb', 'descend'].map((k) => (c[k] ? ` | ${k} ${c[k].reached ? f0(c[k].secs) + ' s' : 'NO'}, ${f0(c[k].over)} ft past, ${f0(c[k].tailP2P)} p2p after, ${f2(c[k].gLo)}-${f2(c[k].gHi)} g` : '')).join('')}`;

  const R60 = { hz: 60 };
  const R30 = { hz: 30 };
  const R20 = { hz: 20 };
  const IPAD = { hz: 20, to: 30 };
  const t0 = performance.now();
  try {
    /* ------------------------------------------------ 1. the A320 at Kestrel -- */
    if (want('a320')) {
      await board('a320');
      const report = [];
      /* the hold: every height and speed it is flown at here, clean and dirty, both difficulties, four frame rates */
      const holds = [];
      for (const altFt of [2000, 5000, 10000]) for (const kts of [140, 180, 250]) holds.push({ altFt, kts, rate: R60 });
      for (const mode of ['simplified', 'realistic']) {
        for (const rate of mode === 'simplified' ? [R60, R30, R20, IPAD] : [R60, R20, IPAD]) {
          holds.push({ altFt: 2000, kts: 130, rate, mode });
          holds.push({ altFt: 3000, kts: 160, rate, mode });
          holds.push({ altFt: 2000, kts: 140, flaps: 2, gear: true, rate, mode });
        }
      }
      const worst = { pitch: 0, p2p: 0, g: 0, err: 0, where: '' };
      const fails = [];
      for (const o of holds) {
        const fl = place(o);
        const c = L.flyCruise(fl, { rate: o.rate, kts: o.kts, holdOnly: true });
        const h = c.hold;
        const b = holdBad(h);
        if (c.crashed) b.push('crashed');
        if (c.dropped) b.push('dropped out');
        if (b.length) fails.push(`${tag(o)}: ${b.join(', ')}`);
        if (h && h.pitchP2P > worst.pitch) Object.assign(worst, { pitch: h.pitchP2P, where: `${tag(o)}: ${holdLine(h)}` });
        if (h) {
          worst.p2p = Math.max(worst.p2p, h.altP2P);
          worst.err = Math.max(worst.err, h.altErr);
          worst.g = Math.max(worst.g, h.gHi - 1, 1 - h.gLo);
        }
        report.push(`hold ${tag(o)}: ${h ? holdLine(h) : 'none'}`);
        if (!still()) await board('a320');
      }
      log(`a320 holds done ${((performance.now() - t0) / 1000).toFixed(0)} s`);
      r.ok(`autopilot-hold: THE A320 AT KESTREL holds — ${holds.length} holds, 2,000-10,000 ft, 130-250 kt, clean and with flap and wheels, Normal and Realistic, 60, 30 and 20 fps and an uneven 20-30: no porpoise (pitch under ${LIM.pitch} degree and height under ${LIM.porpoise} ft peak to peak, 1 +/- ${LIM.g} g), within ${LIM.alt} ft and ${LIM.hdg} degree`,
        !fails.length,
        `worst height ${f0(worst.err)} ft off, ${f0(worst.p2p)} ft p2p, ${f2(worst.g)} g; worst pitch ${worst.where}${fails.length ? ` || FAILED ${fails.length}: ${fails.slice(0, 6).join(' ; ')}` : ''}`);

      /* hold, heading bug, level change: the whole flight */
      const cf = [];
      const cl = [];
      for (const o of [
        { altFt: 3000, kts: 160, rate: R60 },
        { altFt: 3000, kts: 160, rate: IPAD },
        { altFt: 3000, kts: 160, rate: IPAD, mode: 'realistic' },
        { altFt: 6000, kts: 220, rate: R30 },
        { altFt: 3000, kts: 160, rate: R20 },
      ]) {
        const fl = place(o);
        const c = L.flyCruise(fl, { rate: o.rate, kts: o.kts });
        const b = cruiseBad(c);
        if (b.length) cf.push(`${tag(o)}: ${b.join(', ')}`);
        cl.push(`${tag(o)}: ${cruiseLine(c)}`);
        report.push(`cruise ${tag(o)}: ${cruiseLine(c)}`);
        if (!still()) await board('a320');
      }
      log(`a320 cruises done ${((performance.now() - t0) / 1000).toFixed(0)} s`);
      r.ok(`autopilot-hold: THE A320 AT KESTREL, the heading bug round 90 degrees and 1,000 ft up and down: on the heading within ${LIM.roll} degrees past, levelled off within ${LIM.over} ft past and held, 0.7-1.3 g throughout`,
        !cf.length, cf.length ? cf.slice(0, 4).join(' ; ') : cl[1]);

      /* low over the hills: the floor that keeps it off the ground must not cut in and out */
      {
        const o = { altFt: 1100, kts: 150, rate: IPAD, x: -6000, z: -1500, settle: false };
        const fl = place(o);
        const dtOf = L.frameClock(o.rate);
        const rec = L.recorder(fl);
        sim.autopilot.setMode('hold');
        fl.engage(true);
        sim.autopilot.targetAltFt = 1100;
        rec.run(75, dtOf, () => !sim.autopilot.engaged);
        const g = L.span(rec, 'g', 3, rec.clock);
        const pw = L.wave(rec, 'pitch', 3, rec.clock);
        const vs = L.span(rec, 'vs', 3, rec.clock);
        report.push(`hills 1,100 ft: min ${f0(rec.minAgl)} ft over the ground, ${f2(g.lo)}-${f2(g.hi)} g, vs ${f0(vs.lo)}..${f0(vs.hi)} fpm, pitch cycles ${pw.cycles}`);
        r.ok('autopilot-hold: THE A320 OVER KESTREL\'S HILLS at 1,100 ft: climbs to keep 500 ft over them, once and smoothly — never under 350 ft, never a crash, 0.7-1.3 g, no pumping',
          !sim.aircraft.crashed && sim.autopilot.engaged && rec.minAgl > 350 && g.lo >= 0.7 && g.hi <= 1.3 && pw.cycles <= 6,
          `lowest ${f0(rec.minAgl)} ft over the ground, ${f2(g.lo)}-${f2(g.hi)} g, ${f0(vs.lo)}..${f0(vs.hi)} fpm, ${pw.cycles} pitch cycles in ${f0(rec.clock)} s`);
        if (!still()) await board('a320');
      }

      /* the approach */
      const A = T.AIRPORT;
      const thrX = A.runway.cx - A.runway.length / 2;
      const af = [];
      const al = [];
      for (const o of [
        { altFt: 2500, kts: 160, rate: R60, x: thrX - 16000, z: A.runway.cz + 2500 },
        { altFt: 2500, kts: 160, rate: IPAD, x: thrX - 16000, z: A.runway.cz - 2500 },
        { altFt: 2500, kts: 160, rate: IPAD, mode: 'realistic', x: thrX - 16000, z: A.runway.cz + 2500 },
      ]) {
        const fl = place(o);
        const ap = sim.autopilot;
        const c = L.flyApproach(fl, { rate: o.rate, kts: o.kts, runway: { thrX, z: A.runway.cz, elev: A.elev }, secs: 420 });
        const a = c.approach;
        const why = a.why;
        // The hand-back is the autopilot's own word for it (the game says it and switches off on the next frame).
        const got = !sim.aircraft.crashed && a.established && a.endOff < 150 && a.endAgl < 750;
        const b = [];
        if (!got) b.push(`not handed back lined up (${f0(a.endOff)} m off, ${f0(a.endAgl)} ft, ${sim.aircraft.crashed ? 'crashed' : why || 'no hand-back'})`);
        if (Number.isFinite(a.gpP2P) && !(a.gpP2P <= 80)) b.push(`${f0(a.gpP2P)} ft about the glidepath`);
        if (!(a.gHi <= 1.35 && a.gLo >= 0.65)) b.push(`${f2(a.gLo)}-${f2(a.gHi)} g`);
        if (b.length) af.push(`${tag(o)}: ${b.join(', ')}`);
        const line = `${tag(o)}: ${got ? 'handed back' : 'NOT'} ${f0(a.endOff)} m off at ${f0(a.endAgl)} ft after ${f0(a.secs)} s, glidepath ${f0(a.gpLo)}..${f0(a.gpHi)} ft, ${f2(a.gLo)}-${f2(a.gHi)} g${why ? ` "${String(why).slice(0, 50)}"` : ''}`;
        al.push(line);
        report.push(`approach ${line}`);
        await board('a320');
      }
      log(`a320 approaches done ${((performance.now() - t0) / 1000).toFixed(0)} s`);
      r.ok('autopilot-hold: THE A320 AT KESTREL, line up with the runway: flown down the glidepath and handed back lined up, within 80 ft of the slope peak to peak, 0.65-1.35 g',
        !af.length, af.length ? af.join(' ; ') : al[1]);
      if (cfg.report) r.ok('autopilot-hold: (report) the A320 at Kestrel, every number', true, report.join(' ## '));
    }

    /* ----------------------------------------------------------- 2. the rest -- */
    if (want('rest')) {
      const fails = [];
      const lines = [];
      for (const [id, kts, altFt] of [['skylark', 100, 3000], ['b747', 220, 5000], ['q400', 180, 4000], ['concorde', 250, 6000], ['f22', 320, 6000], ['c17', 200, 4000]]) {
        if (!AP.hasAutopilot(id)) continue;
        await board(id);
        for (const o of [{ altFt, kts, rate: R60 }, { altFt, kts, rate: IPAD, mode: 'realistic' }]) {
          const fl = place(o);
          const c = L.flyCruise(fl, { rate: o.rate, kts: o.kts });
          const b = cruiseBad(c);
          if (b.length) fails.push(`${id} ${tag(o)}: ${b.join(', ')}`);
          lines.push(`${id} ${tag(o)}: ${cruiseLine(c)}`);
          if (!still()) await board(id);
        }
        log(`${id} done ${((performance.now() - t0) / 1000).toFixed(0)} s`);
      }
      r.ok('autopilot-hold: a Skylark, a 747, a Q400, Concorde, an F-22 and a C-17 at 60 fps and at 20-30 fps on Realistic: hold, heading bug, 1,000 ft up and down, all inside the limits',
        !fails.length, fails.length ? `FAILED ${fails.length}: ${fails.slice(0, 6).join(' ; ')}` : lines[lines.length - 1]);
      if (cfg.report) r.ok('autopilot-hold: (report) the rest, every number', true, lines.join(' ## '));

      /* a helicopter */
      await board('uh60');
      const hf = [];
      let hl = '';
      for (const rate of [R60, IPAD]) {
        const o = { altFt: 1500, kts: 0, rate, x: -9000, z: -1200 };
        const fl = place(o);
        const c = L.flyHeli(fl, { rate });
        const b = [];
        if (c.crashed) b.push('crashed');
        if (c.dropped) b.push('dropped out');
        if (!c.hover || !(c.hover.altErr <= LIM.alt) || !(c.hover.drift <= 25)) b.push(`hover ${c.hover ? `${f0(c.hover.altErr)} ft, ${f0(c.hover.drift)} m` : 'none'}`);
        if (!c.cruise || !c.cruise.reached || !(c.cruise.altErr <= LIM.alt) || !(c.cruise.over <= LIM.over)) b.push(`cruise ${c.cruise ? `${f0(c.cruise.altErr)} ft off, ${f0(c.cruise.over)} past` : 'none'}`);
        if (!c.turn || !c.turn.reached || !(c.turn.over <= LIM.roll + 2)) b.push(`turn ${c.turn ? f1(c.turn.over) : 'none'}`);
        if (b.length) hf.push(`${L.rateName(rate)}: ${b.join(', ')}`);
        hl = `hover ${c.hover ? f0(c.hover.altErr) : '—'} ft / ${c.hover ? f0(c.hover.drift) : '—'} m, cruise ${c.cruise ? f0(c.cruise.altErr) : '—'} ft off, turn ${c.turn ? f1(c.turn.over) : '—'} past`;
        if (!still()) await board('uh60');
      }
      r.ok('autopilot-hold: a Black Hawk: the hover held, sent off and levelled at a new height, turned on to the heading bug (60 fps and 20-30 fps)', !hf.length, hf.length ? hf.join(' ; ') : hl);
    }
    r.ok('autopilot-hold: no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    sim.renderer.render = realRender;
    sim.autoPauseOnHide = origAuto;
    window.removeEventListener('error', onErr);
    if (sim.autopilot.engaged) sim.toggleAutopilot(false);
    if (sim.weather) sim.weather.turbulenceScale = 1;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
