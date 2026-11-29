/**
 * Browser checks for SIGNAL ZERO chapter 6, MAYDAY, in the real game.
 * tests/features/story-ch06.mjs checks the graph, the places, the drill, the
 * engine terms and the medals in node; this is what node cannot see:
 *
 *   - Continue after chapter 5 starts chapter 6 at its briefing, in the air
 *     west of Ironhead in the Meridian 220 at 8,000 ft;
 *   - a SCRIPTED PILOT (chapter 3's control law over sim.override, with the
 *     rudder held against the sideslip) plays it start to finish: the cruise,
 *     RANGE CONTROL, the shapes, the touch — the ENGINE FIRE light and the
 *     flame on the RIGHT engine — the handle on R (the warning panel's own
 *     key), bottle one, the wait, bottle two on SPACE, fire out and still
 *     smoking, one engine (half thrust, the yaw), RUDDER TRIM; the MAYDAY,
 *     Guardian flight joining on both wings, the shape for the Colonel, the
 *     lead down to a steep final for 09 with the emergency services out and
 *     two fire engines rolling, the landing, the runway scene, the debrief;
 *   - no two autosaves more than 75 s of play apart;
 *   - FAIL → RETRY: the handle never pulled — one kind line, nothing saved
 *     while failing, Retry in ≤ 3 s at the fire with it burning again;
 *   - LEAVE AND CONTINUE with the fighters on the wing: the recap, the same
 *     step and pose, the escort back in its slots, number two still dead;
 *   - the FLICKER PROBE on the engine fire, the fighters on the wing, the
 *     touch's glow, the title card and the runway scene (Reduce flashing on).
 *
 * It puts the player's own story save back afterwards.
 */

export const id = 'story-ch06';

const KEY = 'islandsim.story.v1';

async function tick(ms = 40) {
  await new Promise((res) => setTimeout(res, ms));
}

async function waitFor(fn, tries = 200, ms = 40) {
  for (let i = 0; i < tries; i++) {
    if (fn()) return true;
    await tick(ms);
  }
  return !!fn();
}

const key = (code, k = code) => {
  window.dispatchEvent(new KeyboardEvent('keydown', { code, key: k, bubbles: true }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code, key: k, bubbles: true }));
};

/* ====================================================================== */
/* The pilot                                                                */
/* ====================================================================== */

export async function flyChapter(sim, { THREE, Ch6, T, maxSeconds = 560, stopWhen = null, drill = true, drillDelay = 1.6 }) {
  const ac = sim.aircraft;
  const ground = (x, z) => Math.max(0, T.heightAt(x, z));
  const K = Ch6.CHAPTER_6._state;
  const P = Ch6.PLACE;
  const out = { steps: [], crashed: false, crashReason: '', saveLog: [], landed: false, seconds: 0, log: [], usedR: false, rightSide: null, maxBeta: 0 };
  let T0 = 0;
  const log = (s) => out.log.push(`${T0.toFixed(0)}s ${s}`);
  const TAN = Math.tan((Ch6.SLOPE_DEG * Math.PI) / 180);
  const B = { hdg: 90, alt: P.start.y, spd: 108, target: null, glide: false, flare: false, I: 0, Is: 0, Ix: 0, out: {}, maxBank: 22, maxSink: 8 };
  const td = P.touchdown;
  const compute = () => {
    const dt = 1 / 30;
    const o = B.out;
    let wantHdg = B.hdg;
    let wantY = B.alt;
    let ffVs = 0;
    if (B.glide) {
      const cross = ac.pos.z - td.z;
      const along = td.x - ac.pos.x;
      B.Ix = Math.max(-8, Math.min(8, B.Ix + cross * dt * 0.004));
      wantHdg = 90 - Math.max(-25, Math.min(25, cross * (along < 3000 ? 0.12 : 0.05) + B.Ix));
      wantY = td.y + Math.max(0, along) * TAN;
      ffVs = -ac.groundSpeed * TAN;
    } else if (B.target) {
      wantHdg = ((Math.atan2(B.target.x - ac.pos.x, -(B.target.z - ac.pos.z)) * 180) / Math.PI + 360) % 360;
    }
    const err = ((wantHdg - ac.heading + 540) % 360) - 180;
    const lim = B.glide && ac.agl < 150 ? 12 : B.maxBank;
    const wantBank = ac.onGround ? 0 : Math.max(-lim, Math.min(lim, err * 0.8));
    const bank = ac.bankAngleDeg();
    o.roll = Math.max(-0.8, Math.min(0.8, (wantBank - bank) * 0.06 - ac.omega.z * 0.6));
    let wantVs = Math.max(-B.maxSink, Math.min(7, (wantY - ac.pos.y) * 0.08 + ffVs));
    if (B.glide && ac.pos.y - td.y < 40) wantVs = Math.max(wantVs, -4.2);
    if (B.flare) wantVs = ac.pos.y - td.y > 2 ? -1.3 : -0.6;
    if (!B.glide && !ac.onGround && ac.pos.y - ground(ac.pos.x, ac.pos.z) < 120) wantVs = Math.max(wantVs, 3);
    B.I = Math.max(-0.4, Math.min(0.5, B.I + (wantVs - ac.vs) * dt * 0.03));
    o.pitch = ac.onGround ? 0 : Math.max(-0.6, Math.min(0.75, B.I + (wantVs - ac.vs) * 0.12 - ac.omega.x * 0.6 + (Math.abs(bank) / 25) * 0.06));
    B.Is = Math.max(-0.4, Math.min(0.6, B.Is + (B.spd - ac.ias) * dt * 0.01));
    o.throttle = B.flare && ac.agl < 6 ? 0 : ac.onGround ? 0 : Math.max(0, Math.min(1, 0.55 + (B.spd - ac.ias) * 0.05 + B.Is + wantVs * 0.02));
    // The rudder against the sideslip: what holds a twin straight with one engine out.
    out.maxBeta = Math.max(out.maxBeta, Math.abs(ac.beta || 0));
    o.yaw = ac.onGround ? Math.max(-1, Math.min(1, err * 0.08)) : Math.max(-1, Math.min(1, (ac.beta || 0) * 3));
    o.brakes = ac.onGround && ac.groundTime > 0.8 ? 1 : 0;
  };
  const CTRL = {};
  Object.defineProperty(CTRL, 'pitch', { enumerable: true, get() { compute(); return B.out.pitch; } });
  for (const k of ['roll', 'yaw', 'throttle', 'brakes']) Object.defineProperty(CTRL, k, { enumerable: true, get() { return B.out[k]; } });

  let lastStep = null;
  let nextPress = 0;
  sim.override = CTRL;
  try {
    while (T0 < maxSeconds) {
      sim.step(0.25, 1 / 30);
      T0 += 0.25;
      await Promise.resolve();
      if (T0 % 1 < 0.25) await tick(0);
      const st = sim.story.state;
      out.saveLog = st.saveLog;
      const stepId = sim.runner.step ? sim.runner.step.id : null;
      if (stepId !== lastStep) {
        if (lastStep === 'land' && !ac.crashed) out.landed = true;
        log(`step ${stepId} at ${ac.pos.x.toFixed(0)},${ac.pos.z.toFixed(0)} y ${ac.pos.y.toFixed(0)} ias ${ac.ias.toFixed(0)}`);
        if (stepId) out.steps.push(stepId);
        lastStep = stepId;
        nextPress = T0 + drillDelay;
      }
      if (ac.crashed) {
        out.crashed = true;
        out.crashReason = ac.crashReason;
        log(`CRASHED ${ac.crashReason}`);
        break;
      }
      if (stopWhen && stopWhen(st, stepId)) break;
      if (st.phase === 'debrief' || sim.state === 'debrief' || !st.active) break;
      if (st.phase === 'cutscene') continue;
      // The drill: R for the handle (the warning panel's own key), SPACE for each item after.
      if (drill && T0 >= nextPress) {
        const n = Ch6.nextItem();
        if (n && n.id === 'handle') {
          key('KeyR', 'r');
          out.usedR = true;
          nextPress = T0 + drillDelay;
        } else if (n && n.id !== 'wait' && !(n.id === 'trim' && Math.abs(ac.bankAngleDeg()) > 20)) {
          key('Space', ' ');
          nextPress = T0 + drillDelay;
        }
      }
      if (K.fire && out.rightSide == null && sim.warnings && sim.warnings.fire) {
        // Where the flame is: the warning panel's smoke puffs, in the aeroplane's frame.
        const fx = sim.scene.getObjectByName('engine-fire-smoke');
        out.rightSide = !!fx;
      }
      const def = sim.runner.def && sim.runner.def.id;
      B.target = null;
      B.glide = false;
      if (def === 'story-ch06-cruise') {
        B.hdg = 90;
        B.alt = P.start.y;
        B.spd = K.engineDead ? 95 : 108;
        B.maxBank = 15;
      } else if (def === 'story-ch06-escort') {
        if (stepId === 'mayday' || stepId === 'join') {
          B.hdg = 90;
          B.alt = 5000 * 0.3048;
          B.spd = 92;
          B.maxSink = 7;
        } else if (stepId === 'vectors') {
          // Towards the final's join, letting down to it.
          const j = P.join;
          B.target = ac.pos.x < j.x - 2500 ? j : new THREE.Vector3(td.x, 0, td.z);
          B.alt = j.y;
          B.spd = 82;
          B.maxSink = 8;
        } else if (stepId === 'final' || stepId === 'land') {
          const along = td.x - ac.pos.x;
          const slopeY = td.y + Math.max(0, along) * TAN;
          if (ac.pos.y > slopeY + 60 && along > 2500) {
            B.target = new THREE.Vector3(td.x, 0, td.z);
            B.alt = slopeY;
            B.maxSink = 9;
          } else B.glide = true;
          B.spd = along < 1500 ? 66 : 74;
          B.maxSink = 9;
          if (!ac.gearDown) sim.tap('KeyG');
          if (ac.flapStep && ac.flapStep() < 2 && along < 7000) ac.setFlaps(ac.flapStep() + 1);
          if (!B.flare && !ac.onGround && ac.pos.y - td.y < Math.max(10, -ac.vs * 2.6) && along < 1800) {
            B.flare = true;
            log('flare');
          }
          if (ac.onGround && !ac.crashed) out.landed = true;
        }
      }
      if (T0 % (stepId === 'final' || stepId === 'land' || stepId === 'vectors' ? 5 : 20) < 0.25) log(`… ${ac.pos.x.toFixed(0)},${ac.pos.z.toFixed(0)} y ${ac.pos.y.toFixed(0)} ias ${ac.ias.toFixed(0)} hdg ${ac.heading.toFixed(0)} beta ${(ac.beta || 0).toFixed(3)} step ${stepId} esc ${K.escorts.map((e) => `${e.mode}${e.formed ? '*' : ''}`).join('/')}`);
    }
  } finally {
    sim.override = null;
  }
  out.seconds = T0;
  return out;
}

/* ====================================================================== */
/* The checks                                                               */
/* ====================================================================== */

export async function check(sim, r, say = () => {}) {
  let saved = null;
  try {
    saved = localStorage.getItem(KEY);
  } catch (e) {
    saved = null;
  }
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render.bind(sim.renderer);
  sim.renderer.render = () => {};
  const origReduce = sim.settings.reduceFlashing;
  let Dir;
  let Ch;
  let Ch6;
  let T;
  let THREE;
  let Save;
  let Script;
  try {
    Dir = await import('../../src/story/director.js');
    Ch = await import('../../src/story/chapters.js');
    Ch6 = await import('../../src/story/ch06-mayday.js');
    T = await import('../../src/world/terrain.js');
    THREE = await import('../../src/vendor/three.module.js');
    Save = await import('../../src/story/save.js');
    Script = await import('../../src/story/script.js');
  } catch (err) {
    r.ok('ch6: the modules load', false, String(err && err.message));
    return;
  }
  const menus = sim.menus;
  const S = () => sim.story.state;
  const K = Ch6.CHAPTER_6._state;
  const P = Ch6.PLACE;
  const ac = () => sim.aircraft;
  const stepId = () => (sim.runner.step ? sim.runner.step.id : null);

  try {
    if (sim.applyDifficulty) sim.applyDifficulty('normal');
    sim.settings.reduceFlashing = true;
    try {
      localStorage.removeItem(KEY);
    } catch (e) {
      /* fine */
    }
    if (sim.state !== 'menu') sim.quitToMenu('main');
    if (sim.prog) sim.prog.devUnlocked = false;
    const data = Save.blank();
    for (const cid of ['ch01-the-glint', 'ch02-fire-line', 'ch03-range-control', 'ch04-low-water', 'ch05-the-bridge']) Save.recordChapter(data, cid, { medal: 'silver', score: 80, time: 400 });
    data.chapter = 'ch06-mayday';
    data.flags.knowsFlying = true;
    data.flags.firstSeen = Date.now() - 864e5;
    Save.save(data);
    Dir.reloadSave();

    /* ---- 1. continue → briefing → the air west of Ironhead ---------------- */
    say('ch6: continue into chapter 6');
    menus.show('story');
    const cont = menus.screens.story.querySelector('[data-story="continue"]');
    r.ok('ch6: after chapter 5 the hub offers Continue into chapter 6 (Dev mode off)', !!cont && /Mayday|Chapter 6/.test(cont.textContent), cont && cont.textContent.replace(/\s+/g, ' ').trim());
    cont.click();
    await waitFor(() => menus.current === 'story-briefing', 150);
    const brief = menus.screens['story-briefing'];
    r.ok('ch6: the briefing — Mayday, three bullets, a route picture, GO', menus.current === 'story-briefing' && /Mayday/.test(brief.textContent) && brief.querySelectorAll('[data-brief-bullets] li').length === 3 && !!brief.querySelector('[data-go]'));
    brief.querySelector('[data-go]').click();
    const started = await waitFor(() => sim.state === 'flying' && sim.runner.def && sim.runner.def.id === 'story-ch06-cruise', 600, 50);
    for (let i = 0; i < 15; i++) sim.step(1 / 30);
    r.ok('ch6: it opens in the air west of Ironhead, in the Meridian 220, at 8,000 ft heading east', started && sim.settings.map === 'airbase' && sim.aircraftType.id === 'meridian' && !ac().onGround && Math.abs(ac().pos.x - P.start.x) < 400 && Math.abs(ac().pos.y - P.start.y) < 60 && Math.abs(ac().heading - 90) < 10,
      `${sim.settings.map} ${sim.aircraftType && sim.aircraftType.id} at ${Math.round(ac().pos.x)}, y ${Math.round(ac().pos.y)}, hdg ${Math.round(ac().heading)}`);
    r.ok('ch6: both engines running, nothing lost, no fire, the objective line and the arrow', !ac().lost && !(sim.warnings && sim.warnings.fire) && /Ironhead/.test(sim.hud.objectiveText.textContent) && !!sim.runner.activeTarget(), sim.hud.objectiveText.textContent);

    /* ---- 2. the robot plays it to the end ---------------------------------- */
    say('ch6: the robot plays it');
    let sawFire = false;
    let sawLost = null;
    let sawSmokeAfter = false;
    let thrustOk = null;
    const play = await flyChapter(sim, { THREE, Ch6, T, maxSeconds: 600, stopWhen: () => {
      if (sim.warnings && sim.warnings.fire) sawFire = true;
      if (K.engineDead && ac().lost && !sawLost) sawLost = JSON.parse(JSON.stringify(ac().lost));
      if (K.fireOut && !K.trimmed) {
        const fx = sim.scene.getObjectByName('engine-fire-smoke');
        if (fx && fx.visible !== undefined) sawSmokeAfter = true;
      }
      return false;
    } });
    await waitFor(() => menus.current === 'story-debrief', 30, 40);
    for (let i = 0; i < 160 && menus.current !== 'story-debrief'; i++) {
      sim.step(0.25, 1 / 30);
      await Promise.resolve();
      if (i % 4 === 0) await tick(0);
    }
    await waitFor(() => menus.current === 'story-debrief', 100, 40);
    const trail = play.steps.join(' → ');
    r.ok('ch6 robot: every step in order', trail === 'cruise → shapes → handle → bottle1 → bottle2 → trim → mayday → join → vectors → final → land', `${trail}; ${play.log.slice(-6).join(' | ')}`);
    r.ok('ch6 robot: the ENGINE FIRE light came on, and R on the warning panel pulled the handle', sawFire && play.usedR && K.handle);
    r.ok('ch6 robot: the drill in order — bell, handle, bottle one, a wait, bottle two, fire out — and inside 40 s (silver\'s line)', K.fireAt != null && K.handleAt > K.fireAt && K.bottle1At > K.handleAt && K.bottle2At - K.bottle1At >= K.diff.secondBottleAfter - 0.01 && K.fireOut && K.bottle2At - K.fireAt <= Ch6.SILVER_DRILL_S,
      `fire ${K.fireAt && K.fireAt.toFixed(1)} handle ${K.handleAt && K.handleAt.toFixed(1)} b1 ${K.bottle1At && K.bottle1At.toFixed(1)} b2 ${K.bottle2At && K.bottle2At.toFixed(1)}`);
    r.ok('ch6 robot: number two shut down through the flight model\'s lost-engine terms (the right engine), then trimmed', !!sawLost && sawLost.engines[0].x > 0 && K.trimmed && Math.abs(ac().lost ? ac().lost.engines[0].x : 0) < Ch6.ENGINE_X * 0.5, JSON.stringify(sawLost));
    r.ok('ch6 robot: still smoking after the fire was out', sawSmokeAfter);
    r.ok('ch6 robot: the rudder held it straight on one engine (sideslip stayed under 0.2 rad)', play.maxBeta < 0.2, play.maxBeta.toFixed(3));
    r.ok('ch6 robot: Guardian flight joined on both wings, the Colonel saw the shape, and they broke off on final', K.joinedAt != null && K.shapeSeenAt != null && K.broke, `joined ${K.joinedAt} shape ${K.shapeSeenAt} broke ${K.broke}`);
    r.ok('ch6 robot: landed on runway 09, no crash', play.landed && !play.crashed && K.landing != null, `${play.crashed ? `CRASHED ${play.crashReason}` : 'intact'}; ${play.log.slice(-4).join(' | ')}`);
    const scenes = sim.story.cinema.log.filter((e) => e.kind === 'cutscene-end').map((e) => e.id);
    r.ok('ch6 robot: the fighters\' camera cut and the runway scene played and ended', scenes.includes('ch06-fighters') && scenes.includes('ch06-runway'), scenes.join(','));
    r.ok('ch6 robot: the title card came up (MAYDAY, thin bars)', sim.story.cinema.log.some((e) => e.kind === 'card' && e.main === 'MAYDAY'));
    const whos = new Set(sim.story.cinema.log.filter((e) => e.kind === 'line').map((e) => e.who));
    r.ok('ch6 robot: lines with portraits — Ironhead Approach, Mara, Cole, RANGE CONTROL, Lark, Priya, the Colonel, Guardian Two', ['ironhead', 'mara', 'cole', 'range', 'lark', 'priya', 'alvarez', 'guardian2'].every((w) => whos.has(w)), [...whos].join(','));
    r.ok('ch6 robot: the emergency services were out beside the runway, and two fire engines rolled', !!(sim.scene.getObjectByName('story:tender')) && K.tenders.length === 2);
    r.ok('ch6 robot: the debrief, a medal and a score', menus.current === 'story-debrief' && !!menus.screens['story-debrief'].querySelector('.sz-medal') && /\/100/.test(menus.screens['story-debrief'].textContent), menus.current);
    const rec = S().data.chapters['ch06-mayday'];
    r.ok('ch6 robot: the save has chapter 6 done with its medal, and the pointer on chapter 7', !!(rec && rec.done && rec.medal) && S().data.chapter === 'ch07-dark-road', JSON.stringify({ rec, ch: S().data.chapter }));
    const gaps = [];
    for (let i = 1; i < play.saveLog.length; i++) gaps.push(+(play.saveLog[i].t - play.saveLog[i - 1].t).toFixed(1));
    r.ok('ch6 robot: no two autosaves more than 75 s of play apart', gaps.length >= 5 && Math.max(...gaps) <= 75, `gaps ${gaps.join(',')} s; ${play.saveLog.map((e) => e.id).join(',')}`);
    r.ok('ch6 robot: 6-8 minutes of play, as the tile says', S().playT >= 360 && S().playT <= 480, `${Math.round(S().playT)} s`);
    r.ok('ch6 robot: Reduce flashing stayed on', sim.settings.reduceFlashing === true);
    menus.screens['story-debrief'].querySelector('[data-dact="next"]').click();
    await waitFor(() => menus.current === 'story-tbc' || menus.current === 'story-briefing', 150);
    r.ok('ch6: Next chapter → TO BE CONTINUED, naming Dark Road (chapter 7 has not shipped)', menus.current === 'story-tbc' && /Dark Road/.test(menus.screens['story-tbc'].textContent), menus.current);
    await waitFor(() => !S().active, 50);
    r.ok('ch6: nothing of the chapter left afterwards — no escorts, no shapes, no tenders, no lost engine, no fire', !sim.scene.getObjectByName('story:shape') && !sim.scene.getObjectByName('story:tender') && !sim.scene.getObjectByName('escort-left') && !(sim.aircraft && sim.aircraft.lost) && !(sim.warnings && sim.warnings.fire) && !S().active);

    /* ---- 3. fail (the handle never pulled), retry ---------------------------- */
    say('ch6: fail — the fire burns too long');
    if (sim.state !== 'menu') sim.quitToMenu('main');
    await Dir.startChapter(Ch.chapterById('ch06-mayday'), { fresh: true, replay: true, skipBriefing: true });
    await waitFor(() => sim.state === 'flying' && sim.runner.def && sim.runner.def.id === 'story-ch06-cruise', 400, 40);
    await flyChapter(sim, { THREE, Ch6, T, maxSeconds: 120, drill: false, stopWhen: (st, sid) => sid === 'handle' && K.fire });
    const cpA = Dir.D.checkpoint;
    r.ok('ch6 fail: the fire checkpoint, with the fire in its state', !!cpA && cpA.label === 'The fire' && cpA.beatState && cpA.beatState.fire === true && cpA.beatState.handle === false, JSON.stringify(cpA && { label: cpA.label, fire: cpA.beatState && cpA.beatState.fire }));
    K.fireAt = K.t - K.diff.fireLimit + 0.5;
    let failed = false;
    for (let t = 0; t < 10 && !failed; t += 0.25) {
      sim.step(0.25, 1 / 30);
      await Promise.resolve();
      failed = S().phase === 'failed';
    }
    await waitFor(() => menus.current === 'story-fail', 80);
    const failScr = menus.screens['story-fail'];
    r.ok('ch6 fail: too long on fire — one kind line, Retry / Restart / Quit', failed && menus.current === 'story-fail' && failScr.textContent.includes(Script.LINES['c6-fail-fire'].text.slice(0, 20)) && !!failScr.querySelector('[data-fact="retry"]'), failScr.textContent.replace(/\s+/g, ' ').trim().slice(0, 140));
    const savesA = S().saveLog.length;
    await tick(100);
    r.ok('ch6 fail: nothing saved while failing', S().saveLog.length === savesA);
    const t0 = performance.now();
    failScr.querySelector('[data-fact="retry"]').click();
    const back = await waitFor(() => sim.state === 'flying' && S().active && S().phase !== 'failed' && sim.runner.step, 150, 20);
    const took = (performance.now() - t0) / 1000;
    for (let i = 0; i < 5; i++) sim.step(1 / 30);
    r.ok('ch6 retry: back in ≤ 3 s at the handle step and pose, the fire burning again, the clock given back', back && took <= 3 && stepId() === 'handle' && ac().pos.distanceTo(new THREE.Vector3(...cpA.pose.pos)) < 60 && K.fire && !!(sim.warnings && sim.warnings.fire) && K.t - K.fireAt < K.diff.fireLimit - 5,
      `${took.toFixed(2)} s; ${stepId()}; ${Math.round(ac().pos.distanceTo(new THREE.Vector3(...cpA.pose.pos)))} m; fire ${K.fire}/${sim.warnings && sim.warnings.fire}`);

    /* ---- 4. leave and continue with the fighters on the wing ------------------ */
    say('ch6: leave and continue');
    await flyChapter(sim, { THREE, Ch6, T, maxSeconds: 260, stopWhen: (st, sid) => sid === 'vectors' });
    const hadEscorts = K.escorts.length === 2;
    Dir.D.replay = false;
    Dir.saveCheckpoint('escort-test', 'Fighters joined');
    const savedPose = S().data.pose;
    sim.step(1, 1 / 30);
    sim.quitToMenu('main');
    menus.show('story');
    const cont2 = menus.screens.story.querySelector('[data-story="continue"]');
    r.ok('ch6 continue: the hub offers Continue at "Fighters joined"', !!cont2 && /Fighters joined/.test(cont2.textContent) && hadEscorts, cont2 && cont2.textContent.replace(/\s+/g, ' ').trim());
    cont2.click();
    await waitFor(() => sim.state === 'flying' && S().active, 400, 40);
    for (let i = 0; i < 15; i++) sim.step(1 / 30);
    r.ok('ch6 continue: the recap, the same step near the saved pose, both fighters back beside you, number two still out', sim.story.cinema.cardKind === 'recap' && stepId() === 'vectors' && ac().pos.distanceTo(new THREE.Vector3(...savedPose.pos)) < 60 && K.escorts.length === 2 && K.escorts.every((e) => e.pos.distanceTo(ac().pos) < 400) && !!(ac().lost && ac().lost.engines[0].x > 0),
      `${sim.story.cinema.cardKind} ${stepId()} ${Math.round(ac().pos.distanceTo(new THREE.Vector3(...savedPose.pos)))} m; ${K.escorts.map((e) => Math.round(e.pos.distanceTo(ac().pos))).join('/')} m; lost ${JSON.stringify(ac().lost)}`);
    sim.tap('KeyC');
    sim.step(0.5, 1 / 30);
    sim.tap('KeyC');
    sim.step(2, 1 / 30);

    /* ---- 5. the flicker probe ---------------------------------------------- */
    say('ch6: flicker probe');
    /*
     * The cloud layer (world/cloud-deck.js) is a function of the WALL CLOCK
     * (a slow drift every player shares), so what lay under the smoke trail
     * at the touch was whatever the hour of the run had put there: a gap over
     * the dark sea, the bright tops, or the inside of a cloud. Measured
     * unpinned, the touch read 0.15% one hour and 6% the next. Both
     * pictures are pinned here, the two that were worst for the fire before
     * Reduce flashing calmed its smoke (features/warnings.js tickFx): the
     * trail over the sunlit tops (6.4% of the screen, 49% of a WCAG window)
     * and inside the cloud (4.2%, 36%). With the smoke hidden both read
     * 0.3% or less. (Some other hours the deck's own sheets shimmer at the
     * horizon, about 1.3%, fire or no fire: a cloud-deck matter, not this
     * scene's.)
     */
    const DECK_AT = [
      { label: 'over the cloud tops', ms: 1800012600000 },
      { label: 'inside the cloud', ms: 1800009000000 },
    ];
    const toTouch = async (ms) => {
      sim.quitToMenu('main');
      await Dir.startChapter(Ch.chapterById('ch06-mayday'), { fresh: true, replay: true, skipBriefing: true });
      await waitFor(() => sim.state === 'flying' && sim.runner.def && sim.runner.def.id === 'story-ch06-cruise', 400, 40);
      if (sim.clouds && sim.clouds.layer) sim.clouds.layer.now = () => ms;
      await flyChapter(sim, { THREE, Ch6, T, maxSeconds: 120, drill: false, stopWhen: (st, sid) => sid === 'handle' && K.fire && K.t - K.fireAt > 0.2 });
    };
    const C = await import('../../src/story/cinema.js');
    try {
      const Probe = await import('../flicker-probe.js');
      const FB = await import('./flicker.browser.js');
      // The touch's glow and the fire starting, in the chase view, under each sky.
      const m0s = [];
      for (const at of DECK_AT) {
        sim.renderer.render = () => {};
        await toTouch(at.ms);
        sim.renderer.render = realRender;
        sim.rig.initialised = false;
        m0s.push({ at, m: await Probe.measure(sim, { frames: 75, fps: 30, warm: 0, raycast: false }) });
      }
      r.ok(
        `ch6 flicker: the touch — the glow and the fire catching — flickers over under ${(FB.FLICKER_MAX * 100).toFixed(1)}% of the screen (Reduce flashing on)`,
        m0s.every(({ m }) => m.meanLum.max > 0.01 && m.percArea <= FB.FLICKER_MAX && m.wcagWindow <= FB.WCAG_WINDOW_MAX),
        m0s.map(({ at, m }) => `${at.label}: perc ${(m.percArea * 100).toFixed(2)}%, WCAG window ${(m.wcagWindow * 100).toFixed(2)}%`).join('; ')
      );
      C.holdStill(true);
      const m1 = await Probe.measure(sim, { frames: 60, fps: 30, warm: 1, raycast: false });
      r.ok('ch6 flicker: the engine fire burning, flame and smoke trail, flickers under the line', m1.meanLum.max > 0.01 && m1.percArea <= FB.FLICKER_MAX && m1.wcagWindow <= FB.WCAG_WINDOW_MAX && !!(sim.warnings && sim.warnings.fire), `perc ${(m1.percArea * 100).toFixed(2)}%, WCAG window ${(m1.wcagWindow * 100).toFixed(2)}%; ${m1.stepMs} ms a frame`);
      C.titleCard({ over: 'Chapter 6', main: 'MAYDAY', sub: 'WEST OF IRONHEAD · 16:30', dur: 4, bars: 'thin' });
      const m2 = await Probe.measure(sim, { frames: 45, fps: 30, warm: 0, raycast: false });
      r.ok('ch6 flicker: the title card leaves the picture under the line', m2.percArea <= FB.FLICKER_MAX && m2.wcagWindow <= FB.WCAG_WINDOW_MAX, `perc ${(m2.percArea * 100).toFixed(2)}%`);
      C.holdStill(false);
    } catch (e) {
      r.ok('ch6 flicker: the probe ran (fire)', false, String((e && e.stack) || e).slice(0, 300));
    } finally {
      sim.renderer.render = () => {};
    }
    // The fighters on the wing: drill done, into the escort.
    await flyChapter(sim, { THREE, Ch6, T, maxSeconds: 200, stopWhen: (st, sid) => sid === 'join' && K.joinedAt != null && K.t - K.joinedAt > 4 });
    sim.renderer.render = realRender;
    try {
      const Probe = await import('../flicker-probe.js');
      const FB = await import('./flicker.browser.js');
      C.holdStill(true);
      sim.rig.initialised = false;
      const m3 = await Probe.measure(sim, { frames: 60, fps: 30, warm: 1, raycast: false });
      r.ok('ch6 flicker: Guardian flight on both wings, engines lit, with the smoke trail, flickers under the line', m3.meanLum.max > 0.01 && m3.percArea <= FB.FLICKER_MAX && m3.wcagWindow <= FB.WCAG_WINDOW_MAX && K.escorts.length === 2, `perc ${(m3.percArea * 100).toFixed(2)}%, WCAG window ${(m3.wcagWindow * 100).toFixed(2)}%`);
      C.holdStill(false);
      // The runway scene, with the aeroplane put on 09's centreline and the tenders out.
      const td = P.touchdown;
      ac().pos.set(td.x + 900, td.y + 2, td.z);
      ac().vel.set(0, 0, 0);
      const scene = Ch6.CHAPTER_6.finale(Dir.D.api);
      const m4 = await Probe.measure(sim, { frames: 120, fps: 30, warm: 0, raycast: false });
      r.ok('ch6 flicker: the runway scene, fire-engine beacons and all, flickers under the line (Reduce flashing on)', m4.meanLum.max > 0.01 && m4.percArea <= FB.FLICKER_MAX && m4.wcagWindow <= FB.WCAG_WINDOW_MAX, `perc ${(m4.percArea * 100).toFixed(2)}%, WCAG window ${(m4.wcagWindow * 100).toFixed(2)}%`);
      C.skip();
      await scene;
    } catch (e) {
      r.ok('ch6 flicker: the probe ran (escort, runway)', false, String((e && e.stack) || e).slice(0, 300));
    } finally {
      sim.renderer.render = () => {};
    }
    sim.quitToMenu('main');
    r.ok('ch6: quitting leaves nothing of the chapter behind', !S().active && !sim.scene.getObjectByName('story:shape') && !sim.scene.getObjectByName('story:tender') && !(sim.aircraft && sim.aircraft.lost));
  } catch (err) {
    r.ok('ch6: the check ran to the end', false, String((err && err.stack) || err).slice(0, 500));
  } finally {
    try {
      if (sim.state !== 'menu') sim.quitToMenu('main');
    } catch (e) {
      /* fine */
    }
    try {
      if (saved == null) localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, saved);
    } catch (e) {
      /* fine */
    }
    try {
      Dir.reloadSave();
    } catch (e) {
      /* fine */
    }
    sim.renderer.render = realRender;
    if (sim.clouds && sim.clouds.layer) sim.clouds.layer.now = () => Date.now();
    sim.settings.reduceFlashing = origReduce;
    sim.autoPauseOnHide = origAuto;
  }
}
