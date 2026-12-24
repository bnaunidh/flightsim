/**
 * Browser check: the AI crew (features/copilot/captain.js, flying YOUR aeroplane in FLY AS PASSENGER) goes round
 * and lands again with the gear DOWN and LOCKED and the flaps back out.
 *
 *   node one-check-named.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/passenger-goaround.browser.js check "" 1
 *
 * An A320 on Kestrel, flown twice: to Aurora Fjords (800 m walls either side of the runway) and to Ember Isle (a
 * 1,150 m volcano off the far end, whose eruptions leave the engine running rough at 45% thrust). The destinations
 * are named, not drawn from the clock as a passenger's are, so every run flies the same hills; window.__gaCfg =
 * { to, aircraft, forceAt, windDirDeg } flies another, and { world: 'haven', to: 'aldermere' } a World Map leg
 * between two of its fields. Each flight is boarded by the real door; SKIP TO DESCENT hands the crew the approach;
 * the first time they are on final (about 1.5 km out) the test forces a go-around (the same phase the
 * unstable-approach and runway-busy calls use), and again from the flare (300 m out, 15 m up). The crew pulls the
 * gear up in the climb-out, goes round, and the last approach must have the gear down + fully extended (gearPos 1)
 * from 60 ft down to the touchdown, and the flaps out again.
 *
 * Every way round (captain.js _reposition: the missed approach) must stay 150 m clear of the ground under it, and
 * the speed must never fall to the stall: the old base leg went through the hills one run in three.
 */
export const id = 'passenger-goaround';

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`passenger-goaround: ${m}`); };
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const HOOK = await import('../../src/features/passenger/hook.js');
  const T = await import('../../src/world/terrain.js');
  const cfg = (typeof window !== 'undefined' && window.__gaCfg) || {};
  const flight = async (dest) => {
    if (sim.state !== 'menu') sim.quitToMenu('main');
    const before = sim.scenery;
    if (sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
    const home = cfg.from || 'kestrel';
    if (cfg.world) {
      const WP = await import('../../src/features/world-preview.js');
      const built = WP.whenBuilt();
      WP.choosePreview(sim, cfg.world);
      await Promise.race([built, wait(150000)]);
    } else if (T.MAP.id !== home) {
      sim.setMap(home);
      for (let i = 0; i < 1600 && (sim.scenery === before || T.MAP.id !== home); i++) await wait(25);
    }
    await sim.startMode('free', { aircraft: cfg.aircraft || 'a320', time: 'day', condition: 'clear', windSpeedKts: cfg.windSpeedKts || 0, windDirDeg: cfg.windDirDeg ?? 90, startAt: 'gate' });
    sim.step(1, 1 / 30);
    const M = await HOOK.passengerModule();
    const PX = M.__passenger;
    const from = await PX.here(sim, sim.aircraft.pos.x, sim.aircraft.pos.z);
    const to = (await PX.places()).find((q) => q.id === dest);
    const okStart = !!to && (await HOOK.flyAsPassenger(sim, { from: 'test', pass: PX.passFor(sim, sim.aircraftType, from, to, { seed: 4242 }) }));
    const S = PX.S;
    const logMax = cfg.verbose ? 3000 : 80;
    sim.step(1, 1 / 30);
    M.state().card.querySelector('[data-pax-act="skip"]').click();
    let t = 0;
    let skipped = false;
    // Go-arounds forced on successive approaches, each at its own distance (m) from the touchdown point; the last approach lands.
    const forceAt = cfg.forceAt || [1800, 300];
    // The ways round: the least height over the ground under her, over the highest ground within 500 m, and the least speed (x the stall, flaps as set).
    const repo = { n: 0, minAgl: 1e9, minRing: 1e9, minV: 9, top: 0, notes: [] };
    const ringTop = (x, z) => { let m = T.heightAt(x, z); for (let a = 0; a < 8; a++) m = Math.max(m, T.heightAt(x + Math.cos(a * Math.PI / 4) * 500, z + Math.sin(a * Math.PI / 4) * 500)); return m; };
    let lastPh = '';
    let forced = false;
    let forcedPhaseAt = null;
    let nForced = 0;
    const lowGear = [];
    let secondFinal = false;
    let afterLast = false;
    let stuck = null;
    let stuckDone = false;
    let stuckAgl = null;
    let td = null;
    let crashed = false;
    let crashInfo = '';
    const worst = { gearPos: 1, flaps: 3, gearDownFlag: true, minAgl: 1e9 };
    const phases = [];
    const gearLog = [];
    const trace = [];
    let gearSeen = true;
    sim.renderer.render = () => {};
    try {
      while (t < 6000) {
        if (S.hopping) { await wait(100); continue; }
        sim.step(0.5, 1 / 30);
        t += 0.5;
        const ac = sim.aircraft;
        const cap = S.cap;
        const ph = cap && cap.phase;
        if (cap) cap.logMax = logMax;
        // Nobody else on the runway: the go-arounds here are the test's own (traffic's would come when they liked, and as many as they liked).
        if (cap && !cfg.traffic && !cap.rwQuiet) { cap.rwQuiet = true; cap.runwayBusy = () => false; }
        if (nForced && gearSeen !== ac.gearDown) { gearSeen = ac.gearDown; gearLog.push(`${ac.gearDown ? 'DOWN' : 'UP'}@${ph} agl${Math.round(ac.agl)} ias${Math.round(ac.ias * 1.944)}kt t${t}`); }
        if (nForced && Math.round(t) % 3 === 0) { trace.push(`${ph} t${Math.round(t)} agl${Math.round(ac.agl)} ias${Math.round(ac.ias * 1.944)} vs${ac.vs.toFixed(1)} pit${ac.pitchAngleDeg().toFixed(0)} thr${(ac.controls.throttle||0).toFixed(2)} rpm${(ac.rpm||0).toFixed(2)} ap${cap.ap && cap.ap.engaged ? cap.ap.mode : '-'}`); if (trace.length > 14) trace.shift(); }
        if (ph && phases[phases.length - 1] !== ph) phases.push(ph);
        if (ph === 'reposition' && !ac.crashed) {
          if (lastPh !== 'reposition') repo.n++;
          if (ac.agl < repo.minAgl) repo.low = `${cap.miss ? cap.miss.stage : '?'} ${cap.pt.toFixed(0)} s in, at ${Math.round(ac.pos.x)},${Math.round(ac.pos.y)},${Math.round(ac.pos.z)} hdg ${Math.round(ac.heading)} ${Math.round(ac.ias * 1.944)} kt vs ${ac.vs.toFixed(1)}`;
          repo.minAgl = Math.min(repo.minAgl, ac.agl);
          const ring = ac.pos.y - ringTop(ac.pos.x, ac.pos.z);
          if (ring < repo.minRing) repo.ringAt = `${cap.miss ? cap.miss.stage : '?'} ${cap.pt.toFixed(0)} s in, at ${Math.round(ac.pos.x)},${Math.round(ac.pos.y)},${Math.round(ac.pos.z)} hdg ${Math.round(ac.heading)}`;
          repo.minRing = Math.min(repo.minRing, ring);
          if (cfg.verbose && cap.miss && t % 5 === 0) cap.note(`[r] ${cap.miss.stage} wp ${cap.wp} at ${Math.round(ac.pos.x)},${Math.round(ac.pos.y)},${Math.round(ac.pos.z)} hdg ${Math.round(ac.heading)} agl ${Math.round(ac.agl)} ring ${Math.round(ring)} ${Math.round(ac.ias * 1.944)} kt vs ${ac.vs.toFixed(1)} bank ${ac.bankAngleDeg().toFixed(0)} want ${Math.round(cap.miss.alt)} ap ${cap.ap.engaged ? Math.round(cap.ap.targetAltFt / 3.28084) + (cap.ap.terrainClimb ? ' TERRAIN' : '') : '-'}`);
          repo.minV = Math.min(repo.minV, ac.ias / cap.stallNow());
          repo.top = Math.max(repo.top, ac.pos.y);
        }
        if (lastPh === 'reposition' && ph !== 'reposition' && cap) repo.notes.push(cap.log.filter((l) => /way round|ground ahead/.test(l)).slice(-1)[0] || '');
        if (cfg.verbose && ph !== lastPh && cap) cap.note(`[test] ${lastPh}>${ph} at ${Math.round(ac.pos.x)},${Math.round(ac.pos.y)},${Math.round(ac.pos.z)} agl ${Math.round(ac.agl)} hdg ${Math.round(ac.heading)} ${Math.round(ac.ias * 1.944)} kt vs ${ac.vs.toFixed(1)} flaps ${ac.flapStep()} gear ${ac.gearPos.toFixed(1)}`);
        if (cfg.verbose && cap && (ph === 'go-around' || (ph === 'reposition' && cap.miss && cap.miss.stage === 'climb')) && t % 4 === 0) cap.note(`[t] y ${Math.round(ac.pos.y)} agl ${Math.round(ac.agl)} ${Math.round(ac.ias * 1.944)} kt vs ${ac.vs.toFixed(1)} pitch ${ac.pitchAngleDeg().toFixed(1)} elev ${cap.out.pitch.toFixed(2)} thr ${(ac.controls.throttle || 0).toFixed(2)} rpm ${(ac.rpm || 0).toFixed(2)} flaps ${ac.flapStep()} gear ${ac.gearPos.toFixed(1)} sb ${ac.speedbrake} rev ${ac.reverse} need ${cap.miss && cap.miss.plan ? Math.round(cap.miss.plan.need) : '-'} DBG flapsPos ${ac.flaps} spoil ${ac.spoilerPos} dmg ${JSON.stringify(ac.damage)} hurt ${ac.hurt ? JSON.stringify({ t: ac.hurt.thrust, j: ac.hurt.flapsJam }) : '-'} rx ${ac.rx ? JSON.stringify({ l: ac.rx.liftK, c: ac.rx.cdAdd, t: ac.rx.thrustK }) : '-'} fail ${JSON.stringify(ac.failures)} mass ${Math.round(ac.mass || 0)} fuel ${(ac.fuel || 0).toFixed(2)} alpha ${(ac.alpha * 57.3).toFixed(1)} beta ${(ac.beta * 57.3).toFixed(1)}`);
        lastPh = ph;
        if (ph === 'cruise' && !skipped && cap.pt > 4) { skipped = true; sim.tap('Digit4'); }
        if (ph === 'final' && nForced < forceAt.length && cap.fin && !ac.onGround) {
          const F = cap.landFrame();
          const toGo = (F.td.x - ac.pos.x) * F.f[0] + (F.td.z - ac.pos.z) * F.f[1];
          if (toGo < forceAt[nForced]) { forced = true; nForced++; cap.go('go-around'); forcedPhaseAt = Math.round(toGo); lowGear.push(`#${nForced}@${Math.round(toGo)}m agl${Math.round(ac.agl)} gear${ac.gearPos.toFixed(2)}`); }
        }
        // The lever that will not move, on the approach after the go-around: at 150 ft the crew must go round again, not land.
        if (afterLast && !stuck && ph === 'final' && !ac.onGround && cap.fin) {
          const F = cap.landFrame();
          const toGo = (F.td.x - ac.pos.x) * F.f[0] + (F.td.z - ac.pos.z) * F.f[1];
          if (toGo < 2000) {
            stuck = { toggle: ac.toggleGear, goArounds: cap.goArounds };
            ac.toggleGear = () => false;
            ac.gearDown = false;
            ac.gearPos = 0;
          }
        }
        if (stuck && !stuckDone && ph === 'go-around') {
          stuckDone = true;
          stuckAgl = Math.round(ac.agl);
          ac.toggleGear = stuck.toggle;
        }
        if (nForced >= forceAt.length && ph === 'reposition') afterLast = true;
        if (ph === 'go-around') afterLast = false;
        if (afterLast && (ph === 'final' || ph === 'rollout')) {
          secondFinal = true;
          if (!ac.onGround && ac.agl < 18) {
            worst.gearPos = Math.min(worst.gearPos, ac.gearPos);
            worst.flaps = Math.min(worst.flaps, ac.flapStep());
            worst.gearDownFlag = worst.gearDownFlag && ac.gearDown;
            worst.minAgl = Math.min(worst.minAgl, ac.agl);
          }
        }
        if (secondFinal && ac.onGround && !td) {
          td = { gearPos: ac.gearPos, gearDown: ac.gearDown, flaps: ac.flapStep(), crashed: ac.crashed, reason: ac.crashReason };
          break;
        }
        if (ac.crashed) { crashed = true; crashInfo = `pos ${Math.round(ac.pos.x)},${Math.round(ac.pos.y)},${Math.round(ac.pos.z)} hdg ${Math.round(ac.heading)} ground ahead ${[0,300,600,1000,1500,2500].map((d) => Math.round(T.heightAt(ac.pos.x + Math.sin(ac.heading * Math.PI / 180) * d, ac.pos.z - Math.cos(ac.heading * Math.PI / 180) * d))).join('/')} ${ac.crashReason} in ${ph} agl${Math.round(ac.agl)} gearPos${ac.gearPos.toFixed(2)} gearDown ${ac.gearDown} ias${Math.round(ac.ias * 1.944)} flaps${ac.flapStep()}`; break; }
        if (!M.state().active && !S.hopping) break;
        if (t % 10 === 0) await wait(0);
      }
    } finally {
      sim.renderer.render = realRender;
    }
    const cap = S.cap;
    r.ok(`passenger-goaround: to ${dest}: the trip started and the crew was forced round once`, okStart && nForced === forceAt.length && cap && cap.goArounds >= nForced, `skipped ${skipped}; forced ${nForced}/${forceAt.length} (${lowGear.join(', ')}); goArounds ${cap && cap.goArounds}; t ${t}s; ${crashInfo}; ${crashed ? trace.join(' / ') : ''}; gear ${gearLog.join(' / ')}; phases ${phases.join('>')}`);
    r.ok(`passenger-goaround: to ${dest}: every way round stays 150 m or more over the ground under it, and never slow (1.15 x the stall or more)`, repo.n >= nForced && repo.n > 0 && repo.minAgl >= 150 && repo.minV >= 1.15 && !crashed, `${repo.n} ways round, least ${Math.round(repo.minAgl)} m over the ground (${Math.round(repo.minRing)} m over the highest within 500 m: ${repo.ringAt}), least speed ${repo.minV.toFixed(2)} x stall, highest ${Math.round(repo.top)} m; lowest ${repo.low}; ${repo.notes.join(' | ')}${cfg.verbose && cap ? ' ;; LOG ' + cap.log.join(' | ') : ''}`);
    r.ok(`passenger-goaround: to ${dest}: second approach: gear down and fully extended (locked) from 18 m down to the touchdown, flaps out again`, secondFinal && worst.gearPos === 1 && worst.gearDownFlag && worst.flaps >= 2, `${JSON.stringify(worst)}; ${phases.join('>')}`);
    r.ok(`passenger-goaround: to ${dest}: touched down on its wheels (no belly landing, no crash)`, !!td && td.gearPos === 1 && td.gearDown && !td.crashed && !crashed, JSON.stringify(td) + (crashed ? ' crashed' : ''));
    r.ok(`passenger-goaround: to ${dest}: a lever that will not move (gear still up at 150 ft on the next approach): the crew goes round again instead of landing wheels-up`, !!stuck && stuckDone && stuckAgl < 50, `stuck ${!!stuck}, went round ${stuckDone} at ${stuckAgl} m`);
    M.end(sim, 'left');
  };
  try {
    for (const dest of cfg.to ? [].concat(cfg.to) : ['fjord', 'ember']) await flight(dest);
  } finally {
    sim.renderer.render = realRender;
    sim.autoPauseOnHide = origAuto;
  }
}
