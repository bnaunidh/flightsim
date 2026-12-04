/**
 * EVERY HELICOPTER MISSION, FLOWN BY DOING WHAT IT SAYS (the Skyhook, the AW139
 * and the H145 since the missions went to fitting aircraft, 2026-10-25).
 *
 * A key-driven pilot that reads the mission's own current step and its own
 * target — the same arrow and beacon a player follows — and does what the
 * step's words tell a player to do: Shift to raise the collective and lift,
 * let go to hover, point the nose with Q/E, hold W towards the beacon, let go
 * or brake with S to stop, tap W A S D to shuffle over the spot, tap Shift or
 * Ctrl until the HEIGHT light is green, hold Ctrl to land. Nothing here
 * touches the flight model or the runner: if a mission cannot be finished
 * this way, a player cannot finish it either.
 *
 * It flies at normal difficulty with the stability assist on, which is what
 * every player gets by default: the collective is a lever, and letting go of
 * it holds the height where the machine can stop (so this pilot lets go
 * early, by the stopping distance, the way a player learns to).
 *
 * Measured on the unmodified build (0db28ca), none of these could be finished
 * by anybody: the pads they named did not exist on the maps they flew on
 * (sim.pads was never set), The Ledge spawned the machine 48 m under the sea,
 * Night Deck on a 20-degree hillside, and the first hover of First Light
 * ended "You came down far too fast".
 *
 * Slow: several minutes of wall clock for all seven, and it hands the page
 * back every thirty frames so it can be watched. Run it alone:
 *
 *   const s = window.__sim; s.renderer.render = () => {};
 *   const r = { checks: [], ok(n, p, d = '') { this.checks.push({ n, p: !!p, d: String(d) }); return !!p; } };
 *   await (await import('/tests/features/heli-missions.browser.js')).check(s, r, console.log);
 */

const KEYS = {
  Shift: ['ShiftLeft', 'Shift'],
  Ctrl: ['ControlLeft', 'Control'],
  W: ['KeyW', 'w'],
  A: ['KeyA', 'a'],
  S: ['KeyS', 's'],
  D: ['KeyD', 'd'],
  Q: ['KeyQ', 'q'],
  E: ['KeyE', 'e'],
};

export const MISSION_IDS = ['firstlight', 'covepickup', 'overboard', 'stackrescue', 'nightdeck', 'lastlight', 'oncall', 'medevac'];

/**
 * A wheel over the edge of a deck. Ctrl held off the middle of Night Deck's 22 m rig in 20 kt drifted the
 * AW139 to the edge as it came down; a wheel went past it, she tipped, and "The helicopter rolled over".
 * Her middle is still on the deck, so she stands on it (physics.js, deckY).
 */
export async function deckEdge(sim, r) {
  const THREE = await import('../../src/vendor/three.module.js');
  const auto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'ControlLeft', key: 'Control', bubbles: true }));
  const DT = 1 / 30;
  if (sim.settings) sim.settings.heliAssist = true;
  if (sim.switchGame) sim.switchGame('heli');
  try {
    for (const [dx, dz, hdg] of [[6, 0, 110], [6, 6, 110], [8, 0, 290], [8, 6, 290], [8, 0, 20]]) {
      await sim.startAnyMission('nightdeck');
      sim.step(DT);
      const ac = sim.aircraft;
      ac.reset({ pos: new THREE.Vector3(-1400 + dx, 0, 4400 + dz), headingDeg: hdg, speed: 0, altAGL: 8, engineOn: true });
      sim.step(DT);
      for (let t = 0; t < 14 && !ac.onGround && !ac.crashed; t += DT) {
        key('keydown');
        sim.step(DT);
      }
      key('keyup');
      for (let t = 0; t < 12 && !ac.crashed; t += DT) sim.step(DT);
      r.ok(`deck edge: Ctrl held ${dx},${dz} m off the middle, heading ${hdg}: no rollover`, !ac.crashed, ac.crashReason || (ac.onGround ? 'down' : 'refused'));
      sim.quitToMenu();
    }
  } finally {
    sim.autoPauseOnHide = auto;
  }
}

/**
 * Beside a deck, under its top. Man Overboard's pilot, home with the swimmer,
 * came down 17 m off the Fleet Hospital Ship's middle with the skids 6.8 m
 * over the sea (the deck is at 10), let go and shuffled towards the H: "The
 * nose struck the ground", 5867, -5803 (heli-missions, 1 run in ~40). The
 * hold's floor only looked at what was under each hard point, so a deck's
 * side was air until the nose was in it. Here: the hold on, the nose, the
 * tail or a side 0.6-2.5 m off the deck's edge and 2-6 m under its top, and
 * taps of W (or S) towards the middle. She must climb over it, not into it.
 */
export async function deckSide(sim, r) {
  const THREE = await import('../../src/vendor/three.module.js');
  const TER = await import('../../src/world/terrain.js');
  const auto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const key = (type, k) => window.dispatchEvent(new KeyboardEvent(type, { code: KEYS[k][0], key: KEYS[k][1], bubbles: true }));
  const DT = 1 / 30;
  const rnd = Math.random;
  if (sim.applyDifficulty) sim.applyDifficulty('normal');
  if (sim.settings) sim.settings.heliAssist = true;
  if (sim.switchGame) sim.switchGame('heli');
  // The deck: x 5838..5862, z -5812..-5788, 10 m up (its plant hangs under the +z side).
  // [x, z, heading, key, skids over the sea]; the AW139's nose is 5.48 m ahead, its tail 8.32 m behind.
  const cases = [
    [5862 + 5.48 + 2.5, -5800, 270, 'W', 7],
    [5862 + 8.32 + 2.5, -5800, 90, 'S', 7],
    [5862 + 5.48 + 2.5, -5800, 270, 'W', 3],
    [5862 + 5.48 + 0.6, -5804, 270, 'W', 7],
    [5838 - 5.48 - 2.5, -5805, 90, 'W', 6],
    [5850, -5812 - 5.48 - 2.5, 180, 'W', 7.5],
  ];
  try {
    for (const [x, z, hdg, k, skids] of cases) {
      // The gusts too: the same air every run.
      let seed = 7;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      await sim.startAnyMission('overboard');
      sim.step(DT);
      sim.runner.skipStep();
      sim.runner.skipStep();
      const ac = sim.aircraft;
      ac.reset({ pos: new THREE.Vector3(x, 0, z), headingDeg: hdg, speed: 0, altAGL: skids + 1.9 - TER.heightAt(x, z), engineOn: true });
      for (let t = 0; t < 3 && !ac.crashed; t += DT) sim.step(DT);
      let t = 0;
      for (let n = 0; n < 9 && !ac.crashed; n++) {
        key('keydown', k);
        for (let i = 0; i < 0.4 / DT; i++, t += DT) sim.step(DT);
        key('keyup', k);
        for (let i = 0; i < 2 / DT && !ac.crashed; i++, t += DT) sim.step(DT);
      }
      const over = TER.platformAt(ac.pos.x, ac.pos.z);
      r.ok(
        `deck side: the hold on, ${k} towards the hospital ship's deck, skids ${skids} m over the sea, heading ${hdg}: over it, not into it`,
        !ac.crashed && !!over && ac.pos.y > over.y,
        `${ac.crashed ? ac.crashReason : over ? 'over the deck' : 'beside it'} after ${t.toFixed(1)} s at ${ac.pos.x.toFixed(1)}, ${ac.pos.z.toFixed(1)}, ${ac.pos.y.toFixed(1)} m`
      );
      sim.quitToMenu();
    }
  } finally {
    Math.random = rnd;
    sim.autoPauseOnHide = auto;
  }
}

/**
 * Held up beside the rock. The Ledge's pilot, starting down to the winch band
 * 11 m off Gannet Stack's spot, drifted to 15.5 m north-west of it, outside
 * the 12 m circle, with the tail over the rock and the skids over the drop:
 * the assist held her 38 m up saying CAN'T LAND HERE, and the pilot held
 * Ctrl there until the ten minutes ran out (2026-11-10, one full run in a
 * few). Put there the moment it starts down, the pilot must read the card,
 * go back over the spot and finish the winch — the mission unchanged.
 */
export async function ledgeEdgeStop(sim, r) {
  const THREE = await import('../../src/vendor/three.module.js');
  const step = sim.step;
  let moved = false;
  sim.step = function (dt) {
    const P = sim.__heliMissionProgress || {};
    if (!moved && P.step === 'winch' && /^going to 2/.test(P.doing || '') && sim.hoverBox) {
      moved = true;
      const c = sim.hoverBox.pos;
      sim.aircraft.reset({ pos: new THREE.Vector3(c.x - 7, 0, c.z - 14), headingDeg: 333, speed: 0, altAGL: 41, engineOn: true });
    }
    return step.call(this, dt);
  };
  let res;
  try {
    res = await check(sim, { ok: () => true }, () => {}, { ids: ['stackrescue'] });
  } finally {
    sim.step = step;
  }
  const x = (res && res[0]) || {};
  r.ok('the Ledge: held up beside the rock, the pilot goes back over the spot and winches', moved && x.ok, `${moved ? 'put 15.6 m off the spot, tail over the rock' : 'never started down to the band'}; ${x.status} in ${x.clock} s: ${x.trail}${x.why ? ' — ' + x.why : ''}`);
}

/**
 * Down on the pad straight after another type. The height over the skids was
 * worked out once and kept: after the Skyhook an H145 stopped 14 cm off Night
 * Medevac's pad with Ctrl held and hung there, and nothing in the first flight
 * of a session ever showed it. A player's second helicopter, not the test pilot.
 */
export async function secondType(sim, r) {
  const THREE = await import('../../src/vendor/three.module.js');
  const T = await import('../../src/world/terrain.js');
  const auto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const key = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: 'ControlLeft', key: 'Control', bubbles: true }));
  const DT = 1 / 15;
  if (sim.applyDifficulty) sim.applyDifficulty('normal');
  if (sim.settings) sim.settings.heliAssist = true;
  if (sim.switchGame) sim.switchGame('heli');
  for (const first of ['firstlight', 'covepickup', 'oncall']) {
    await sim.startAnyMission(first);
    const was = sim.aircraftType.id;
    for (let i = 0; i < 30; i++) sim.step(DT);
    sim.quitToMenu();
    await sim.startAnyMission('medevac');
    sim.step(DT);
    const ac = sim.aircraft;
    ac.reset({ pos: new THREE.Vector3(6192, 0, -5204), headingDeg: 104, speed: 0, altAGL: 30, engineOn: true });
    sim.step(DT);
    let t = 0;
    key('keydown');
    for (; t < 30 && !ac.onGround; t += DT) {
      sim.step(DT);
      key('keydown');
    }
    key('keyup');
    r.ok(`second type: an H145 after the ${was} comes down onto the pad with Ctrl held`, sim.aircraftType.id === 'h145' && ac.onGround && t < 15, `${was} then ${sim.aircraftType.id}: ${ac.onGround ? `down in ${t.toFixed(1)} s` : `still ${(ac.rotor ? ac.rotor.heightAbove : 0).toFixed(2)} m up after ${t.toFixed(0)} s`}`);
    sim.quitToMenu();
  }
  sim.autoPauseOnHide = auto;
}

export async function check(sim, r, say = () => {}, opts = {}) {
  const ids = opts.ids || MISSION_IDS;
  /*
   * A held key repeats, as a real keyboard's does: if anything clears the
   * game's held-key table (a window blur does), the key is down again within
   * a few frames. Without it this pilot once sat for minutes "holding Ctrl"
   * over Night Deck's hospital while the card said HOVERING.
   */
  const down = new Set();
  const keyEvent = (type, k) => window.dispatchEvent(new KeyboardEvent(type, { code: KEYS[k][0], key: KEYS[k][1], bubbles: true }));
  const press = (k) => {
    down.add(k);
    keyEvent('keydown', k);
  };
  const release = (k) => {
    down.delete(k);
    keyEvent('keyup', k);
  };
  const allUp = () => {
    for (const k in KEYS) release(k);
    down.clear();
  };
  const ac = () => sim.aircraft;
  // The height a child reads off the card: metres of air under the skids.
  const surfaceH = () => {
    const R = ac().rotor;
    return R && Number.isFinite(R.heightAbove) ? R.heightAbove : ac().pos.y - Math.max(0, ac().pos.y - ac().agl) - 1.69;
  };
  const wrap = (d) => ((d + 540) % 360) - 180;
  const DT = 1 / 15;
  let clock = 0; // game seconds flown in this mission
  const progress = (sim.__heliMissionProgress = { id: null, clock: 0, step: null, results: [] });
  let budget = 0;
  let doing = '';
  const running = () => sim.runner && sim.runner.status === 'running';
  const over = () => !running() || ac().crashed || clock > budget;
  /*
   * Hand the page back every few frames, or a four-minute run holds the main
   * thread the whole time and nothing can ask how it is going. A
   * MessageChannel and not setTimeout: a hidden tab throttles timers to one
   * a second, which would make this run for an hour.
   */
  const chan = new MessageChannel();
  let wake = null;
  chan.port1.onmessage = () => {
    const w = wake;
    wake = null;
    if (w) w();
  };
  let sinceYield = 0;
  const yieldNow = () =>
    new Promise((res) => {
      wake = res;
      chan.port2.postMessage(0);
    });
  const tick = async (secs = DT) => {
    const n = Math.max(1, Math.round(secs / DT));
    for (let i = 0; i < n; i++) {
      if (sim.state === 'paused' && sim.resume) sim.resume();
      sim.step(DT);
      clock += DT;
      if (progress.onStep) progress.onStep(stepId());
      if (sinceYield % 8 === 0) for (const k of down) keyEvent('keydown', k);
      if (++sinceYield >= 30) {
        sinceYield = 0;
        progress.clock = Math.round(clock);
        progress.step = stepId();
        progress.doing = doing;
        await yieldNow();
      }
      if (over()) return;
    }
  };
  const holdFor = async (k, secs) => {
    press(k);
    await tick(secs);
    release(k);
  };
  const stepId = () => (sim.runner && sim.runner.step ? sim.runner.step.id : null);
  const target = () => {
    const t = sim.runner && sim.runner.activeTarget ? sim.runner.activeTarget() : null;
    return t ? t.pos : null;
  };

  /* ------------------------------------------------ the pilot's hands */
  /**
   * Q/E until the nose points at (x, z). At speed a player turns with the
   * stick as well (a bank, which the assist coordinates) and lets go of W
   * for a big turn: the pedals alone at 55 m/s, W still held, took this
   * pilot round a 1 km circle for 60 s on Night Deck.
   */
  const face = async (x, z, tol = 8) => {
    for (let i = 0; i < 40 && !over(); i++) {
      const brg = (Math.atan2(x - ac().pos.x, -(z - ac().pos.z)) * 180) / Math.PI;
      const err = wrap(brg - ac().heading);
      if (Math.abs(err) < tol) return;
      const fast = ac().groundSpeed > 15;
      if (fast && Math.abs(err) > 30) release('W');
      const ks = fast ? [err > 0 ? 'E' : 'Q', err > 0 ? 'D' : 'A'] : [err > 0 ? 'E' : 'Q'];
      for (const k of ks) press(k);
      await tick(Math.min(0.5, Math.abs(err) / 45));
      for (const k of ks) release(k);
    }
  };
  /** Where letting go of the lever now would stop it: the hold's 3 m/s^2, and a little lag. */
  const stopsAt = () => {
    const vs = ac().vs;
    return surfaceH() + (vs * Math.abs(vs)) / 6 + vs * 0.3;
  };
  /*
   * Coming down, the card may say CAN'T LAND HERE: the assist is holding her
   * up because a hard point is over something the skids are not. Ctrl held
   * longer changes nothing, so after three seconds of it this lets go and
   * says 'refused', and the caller moves, as the card tells a player to
   * ("move over flatter ground or the middle of the H"). Measured
   * 2026-11-10: The Ledge's pilot started down to the winch band 11 m off
   * Gannet Stack's spot, drifted to 15.5 m north-west of it (outside the 12 m
   * circle) with the tail over the rock and the skids over the drop, and
   * held Ctrl there 38 m up for the rest of the ten minutes (heli-missions,
   * 8/1 on postdemo/all; the same stop is reached on v80.1 when put there).
   */
  const cantLand = () => /CAN.T LAND/.test(sim.hud && sim.hud.heliState ? sim.hud.heliState.textContent : '');
  /**
   * Shift or Ctrl until the height over the surface is about h. `climbOnly`
   * for the climb before a long leg: a cliff falling away under her makes the
   * height over the surface jump, and that is no reason to come down.
   */
  const heightTo = async (h, tol = 1.5, climbOnly = false) => {
    doing = `going to ${Math.round(h)} m`;
    for (let i = 0; i < 60 && !over(); i++) {
      const e = h - surfaceH();
      if (Math.abs(e) < tol || (climbOnly && e < 0)) break;
      const k = e > 0 ? 'Shift' : 'Ctrl';
      press(k);
      let refused = 0;
      // Let go early, by the stopping distance.
      for (let j = 0; j < 400 && !over(); j++) {
        await tick();
        refused = k === 'Ctrl' && cantLand() ? refused + DT : 0;
        if (refused >= 3) break;
        const now = h - stopsAt();
        if (Math.abs(now) < 1 || Math.sign(now) !== Math.sign(e)) break;
      }
      release(k);
      await tick(3);
      if (refused >= 3) return 'refused';
    }
    return 'done';
  };
  /** Point at it, hold W, let go in time to stop; then shuffle over it. */
  /*
   * Before a long leg, get above what is in the way, as a player does who can
   * see the hills: the highest ground or roof within 60 m of the straight
   * line there, plus 30 m. (At 150 m it went over the next mountain as
   * well, 775 m up on Last Light's map, and ran out of time coming down.) The hold's own look-ahead climbs for what is
   * left, but not for a 150 m ridge at 60 m/s.
   */
  let T = null;
  const routeTop = (x, z) => {
    if (!T) return -Infinity;
    const a = ac().pos;
    const d = Math.hypot(x - a.x, z - a.z);
    let top = 0;
    for (let k = 0; k <= Math.ceil(d / 40); k++) {
      const t = Math.min(1, (k * 40) / Math.max(1, d));
      const px = a.x + (x - a.x) * t;
      const pz = a.z + (z - a.z) * t;
      for (const [ox, oz] of [[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]]) top = Math.max(top, T.heightAt(px + ox, pz + oz));
      for (const o of T.OBSTACLES) if (px > o.x0 - 60 && px < o.x1 + 60 && pz > o.z0 - 60 && pz < o.z1 + 60) top = Math.max(top, o.y1);
    }
    return top;
  };
  const flyTo = async (getPos, within = 5, stopOnStep = null, maxLegs = 400) => {
    const startStep = stepId();
    doing = `flying to within ${within} m`;
    for (let leg = 0; leg < maxLegs && !over(); leg++) {
      if (stopOnStep && stepId() !== startStep) break;
      const p = getPos();
      if (!p) break;
      const dx = p.x - ac().pos.x;
      const dz = p.z - ac().pos.z;
      const d = Math.hypot(dx, dz);
      const gs = ac().groundSpeed;
      /*
       * High over the place, near enough is near enough: a player starts down
       * and sorts out the last metres on the way. In 14 kt at 850 m this pilot
       * shuffled for five minutes to stop within 4 m of a pad far below, and
       * Last Light ran out of time on the 'drop' step.
       */
      const high = surfaceH() > 60;
      if (d < (high ? Math.max(within, 10) : within) && gs < (high ? 3 : 1.2)) break;
      // Sitting on the skids nothing turns or moves: lift first.
      if (ac().onGround) {
        await liftOff(30);
        continue;
      }
      // Looked at again every ten legs: the line there moves as the pilot
      // turns and brakes (Man Overboard's pilot, home from the swimmer at
      // 60 m, met CV-11 Resolute's side at 62 m/s).
      /*
       * Off the W while it climbs, as a player would look up from the stick:
       * this pilot held W through the whole climb, at 60 m/s with nobody
       * steering, went past the place and into the next hill (Last Light's
       * 'drop' and Night Medevac's way home, one run in two; 2026-11-04).
       */
      if (d > 300 && leg % 10 === 0 && !ac().onGround) {
        const need = routeTop(p.x, p.z) + 30 - (ac().pos.y - surfaceH());
        if (need > surfaceH() + 3) {
          release('W');
          await heightTo(need, 3, true);
        }
      }
      if (d > 45) {
        await face(p.x, p.z, d > 400 ? 10 : 6);
        // "Slow down over the ring — let go of W, or S to brake."
        const stop = (gs * gs) / (2 * 2.2) + 20;
        // A sensible cruise, not flat out: at 45 m/s the hold's look-ahead
        // can still climb for what comes up; at 70-77 m/s this pilot met a
        // ship's side and a hill before it could.
        if (d > stop && gs > 45) {
          release('W');
          await tick(0.5);
        } else if (d > stop) {
          press('W');
          await tick(0.5);
        } else {
          release('W');
          if (gs > 4) await holdFor('S', 0.5);
          else await tick(1);
        }
      } else {
        release('W');
        if (gs > 2) {
          // Still moving over the place: brake against it in the nose's own
          // frame, as a player stops (coasting, it went 150 m past the deck
          // and back, again and again).
          const hr = (ac().heading * Math.PI) / 180;
          const v = ac().vel;
          const vf = v.x * Math.sin(hr) - v.z * Math.cos(hr);
          const vr = v.x * Math.cos(hr) + v.z * Math.sin(hr);
          if (Math.abs(vf) > 2.5) await holdFor(vf > 0 ? 'S' : 'W', 0.4);
          else if (Math.abs(vr) > 2.5) await holdFor(vr > 0 ? 'A' : 'D', 0.3);
          else await tick(0.5);
          continue;
        }
        // Shuffle: in the nose's own frame, a tap for every few metres off.
        const h = (ac().heading * Math.PI) / 180;
        const fwd = dx * Math.sin(h) - dz * Math.cos(h);
        const right = dx * Math.cos(h) + dz * Math.sin(h);
        if (Math.abs(fwd) > within * 0.5) await holdFor(fwd > 0 ? 'W' : 'S', clampN(Math.abs(fwd) / 25, 0.15, 0.6));
        if (Math.abs(right) > within * 0.5) await holdFor(right > 0 ? 'D' : 'A', clampN(Math.abs(right) / 25, 0.15, 0.6));
        await tick(2);
      }
    }
    release('W');
  };
  const clampN = (v, a, b) => Math.max(a, Math.min(b, v));
  /** Hold Ctrl until the skids are on something. */
  const landHere = async () => {
    // Only over the place: flyTo gives up after its legs wherever it is, and
    // On Call's pilot once held Ctrl 1.2 km short of the hospital.
    const t = target();
    if (t && Math.hypot(t.x - ac().pos.x, t.z - ac().pos.z) > 12) return;
    doing = 'holding Ctrl to land';
    /*
     * This landing is this step's. The mission may take it and move on while
     * the skids are still settling, and then target() is the next place: the
     * retry below flew off towards it and held Ctrl over the sea on the way,
     * and came down short of the runway (Night Medevac, 2026-11-04).
     */
    const landing = stepId();
    const here = () => stepId() === landing;
    // "Can't land here — turn her across or down the slope": when the card
    // says so for three seconds, let go, turn a quarter with E, try again.
    for (let attempt = 0; attempt < 5 && !over() && !ac().onGround && here(); attempt++) {
      press('Ctrl');
      let refused = 0;
      for (let i = 0; i < 900 && !over() && !ac().onGround && refused < 3 && here(); i++) {
        await tick();
        refused = cantLand() ? refused + DT : 0;
      }
      if (ac().onGround || !here()) break;
      release('Ctrl');
      // Drifted off the middle (the card says so at an edge): back over it
      // first, as a player would; on the middle, turn a quarter and retry.
      const tt = target();
      if (tt && Math.hypot(tt.x - ac().pos.x, tt.z - ac().pos.z) > 4) await flyTo(target, 4, null, 30);
      else await holdFor('E', 1.5);
      await tick(1);
    }
    await tick(0.5);
    release('Ctrl');
    await tick(2);
  };
  const liftOff = async (h = 35) => {
    if (ac().onGround) {
      press('Shift');
      for (let i = 0; i < 900 && !over() && stopsAt() < h; i++) await tick();
      release('Shift');
      await tick(3);
    } else await heightTo(h);
  };
  /**
   * A winch: over the spot, into the band, then hands off until it is done.
   * "Done" is the gauge going away — On Call has one step for the whole
   * shift, so the step id never changes, and a pilot that waited for it kept
   * flying winch passes towards the hospital and holding Ctrl over the town.
   */
  const winch = async () => {
    doing = 'winching';
    const active = () => !!sim.hoverBox && !over();
    for (let tries = 0; tries < 6 && active(); tries++) {
      const band = (sim.hoverBox.minAgl + sim.hoverBox.maxAgl) / 2;
      if (surfaceH() < band - 6) await heightTo(band);
      // Into the circle (it is 12 m across), THEN the height: chasing a
      // drifting swimmer to the last metre before touching the height is how
      // this pilot once spent fifteen minutes sixty metres over him.
      await flyTo(() => (sim.hoverBox ? sim.hoverBox.pos : null), 7, null, 60);
      if (!active()) break;
      // Down to the band only over the circle: flyTo gives up after its legs
      // wherever it is, and coming down to sixty feet over the sea beside
      // Gannet Stack and then flying at the ledge put this pilot into the
      // cliff at 23 m/s.
      const hb = sim.hoverBox;
      if (hb && Math.hypot(hb.pos.x - ac().pos.x, hb.pos.z - ac().pos.z) > 12) continue;
      // Held up on the way down (see heightTo): back over the spot and try
      // again; already over its middle, turn a quarter first, as landHere does.
      if ((await heightTo(band, 1.2)) === 'refused') {
        const b = sim.hoverBox;
        if (b && Math.hypot(b.pos.x - ac().pos.x, b.pos.z - ac().pos.z) < 4) await holdFor('E', 1.5);
        continue;
      }
      for (let i = 0; i < 25 / DT && active(); i++) {
        await tick();
        const b = sim.hoverBox;
        if (b && b.inCircle === false && i > 30) break; // drifted off: go round again
      }
    }
  };

  /** Hands off and wait for the assist to stop it over the ground. */
  const brake = async (secs = 15) => {
    allUp();
    for (let i = 0; i < secs / DT && !over() && ac().groundSpeed > 2.5; i++) await tick();
  };
  /**
   * A deck or pad across the water: climb so a 34 m deck is under you and
   * not in front of you, fly to it, land, and give the step a moment to
   * take the landing.
   */
  const flyAndLand = async (sid) => {
    const t = target();
    if (ac().onGround) await liftOff(45);
    if (t && t.y > ac().pos.y - 40) {
      press('Shift');
      for (let i = 0; i < 900 && !over() && ac().pos.y < t.y + 45; i++) await tick();
      release('Shift');
      await tick(2);
    }
    await flyTo(target, 4);
    // A deck in a rising wind: down a little, back over the middle, down a little.
    const deck = target();
    for (let tries = 0; tries < 40 && !over() && stepId() === sid && !ac().onGround && deck && ac().pos.y > deck.y + 8; tries++) {
      await flyTo(target, 3, null, 3);
      await holdFor('Ctrl', 0.5);
      await tick(1.5);
    }
    await flyTo(target, 3, null, 3);
    await landHere();
    for (let i = 0; i < 60 && !over() && stepId() === sid; i++) await tick();
  };
  /**
   * The sling: carry it to the ring and lower it a metre at a time.
   *
   * The load hangs twelve metres under the hook; its bottom touches when
   * the skids are 12.65 m up. So: skids to sixteen, wait for the swing to
   * settle, then taps of Ctrl until the mission says it is on. 
   */
  const carry = async () => {
    const d = sim.runner.data;
    if (d.phase === 'spare') {
      if (sim.hoverBox) await winch();
      else {
        if (ac().onGround) await liftOff(30);
        await flyTo(() => (d.load ? d.load.pos : target()), 6, null, 80);
      }
      return;
    }
    if (surfaceH() < 28) await heightTo(32);
    await flyTo(target, 3);
    if (stepId() !== 'carry') return;
    if (false) {
      press('Ctrl');
      for (let i = 0; i < 20 / DT && !over() && stepId() === 'carry' && d.phase === 'carry' && !(d.load && d.load.onGround); i++) await tick();
      release('Ctrl');
      await tick(3);
      return;
    }
    await heightTo(16, 1.0);
    for (let i = 0; i < 8 / DT && !over(); i++) {
      await tick();
      if (d.load && d.load.vel.length() < 0.35 && ac().groundSpeed < 0.35) break;
    }
    for (let tries = 0; tries < 16 && !over() && stepId() === 'carry' && d.phase === 'carry' && d.load && !d.load.onGround; tries++) {
      await flyTo(target, 3, null, 3);
      await holdFor('Ctrl', 0.3);
      await tick(1.4);
    }
    // Down: a little more, so the line goes slack and the hook comes off.
    for (let tries = 0; tries < 4 && !over() && stepId() === 'carry' && d.phase === 'carry'; tries++) {
      await holdFor('Ctrl', 0.35);
      await tick(2);
    }
    for (let i = 0; i < 4 / DT && !over() && stepId() === 'carry'; i++) await tick();
  };

  const results = [];
  try {
    T = await import('../../src/world/terrain.js');
  } catch (e) {
    T = null;
  }
  const origRender = sim.renderer.render;
  sim.renderer.render = () => {};
  const origAutoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const origDiff = (sim.settings && sim.settings.difficulty) || 'normal';
  const origAssist = sim.settings ? sim.settings.heliAssist : undefined;
  try {
    if (sim.applyDifficulty) sim.applyDifficulty('normal');
    if (sim.settings) sim.settings.heliAssist = true;
    for (const id of ids) {
      say(`heli missions: ${id}`);
      progress.id = id;
      allUp();
      clock = 0;
      // The helicopter assist's missions have 1.4x the time (game/runner.js ASSIST_TIME): Medevac's 900 s is 1,260.
      budget = id === 'oncall' ? 700 : 1300;
      if (sim.switchGame) sim.switchGame('heli');
      // Why it failed, from the runner's own report.
      let failWhy = '';
      const origFail = sim.runner && sim.runner.onFail;
      if (sim.runner) {
        sim.runner.onFail = function (e) {
          failWhy = (e && e.reason) || '';
          return origFail ? origFail.call(this, e) : undefined;
        };
      }
      await sim.startAnyMission(id);
      allUp();
      await tick(1);
      const trail = [];
      let lastStep = null;
      // The trail reads the step every tick: the pilot can spend minutes inside one of its hands.
      progress.onStep = (sid) => {
        if (sid !== lastStep) {
          trail.push(`${sid}@${Math.round(clock)}`);
          lastStep = sid;
        }
      };
      let saved = 0;
      while (!over()) {
        const sid = stepId();
        progress.onStep(sid);
        const t = target();
        if (id === 'oncall') {
          // No steps to read: the radio and the objective panel say what to do.
          const d = sim.runner.data;
          saved = d.saved || 0;
          if (saved >= 1) break;
          if (d.phase === 'wait') {
            await tick(1);
          } else if (d.phase === 'out') {
            await liftOff(40);
            await flyTo(() => d.call && d.call.pos, 60);
          } else if (d.phase === 'winch') {
            await winch();
          } else if (d.phase === 'home') {
            if (ac().onGround) await liftOff(40);
            await flyTo(target, 5);
            await landHere();
          } else await tick(1);
          continue;
        }
        if (sid === 'lift') {
          press('Shift');
          for (let i = 0; i < 200 && !over() && surfaceH() < 3; i++) await tick();
          release('Shift');
          await tick(4);
        } else if (sid === 'hold' || sid === 'winch' || sid === 'first') {
          if (sid === 'first') await liftOff(30);
          await winch();
        } else if (sid === 'turn') {
          await holdFor('E', 0.5);
        } else if (sid === 'down') {
          await flyTo(target, 4);
          await landHere();
          await tick(3);
        } else if (sid === 'hook') {
          // Low hover: stop first, then come down to it, then the box.
          await brake();
          if (surfaceH() > 20) await heightTo(11);
          await winch();
        } else if (sid === 'carry') {
          await carry();
        } else if (sid === 'board1' || sid === 'board2') {
          await tick(1);
        } else if (sid === 'trip1' || sid === 'trip2' || (id === 'rig-evac' && sid === 'back')) {
          await flyAndLand(sid);
        } else if (sid === 'out' || sid === 'choose' || sid === 'go' || sid === 'back') {
          // Night Medevac (the H145's since 2026-10-25): "Lift off and head for Mango Cay", "Take them home".
          if (sid === 'back' && ac().onGround) await liftOff(45);
          // Raven Crag starts in the air: do not come down to forty-five metres.
          if (ac().onGround || id !== 'raven-crag') await liftOff(45);
          // The Ledge's hint: "The top of the stack is two hundred metres up.
          // Hold Shift on the way and arrive above the rock, not beside it."
          if (t && t.y > ac().pos.y - 20) {
            press('Shift');
            for (let i = 0; i < 900 && !over() && ac().pos.y + (stopsAt() - surfaceH()) < t.y + 30; i++) await tick();
            release('Shift');
            await tick(3);
          }
          if (t) await flyTo(target, 60, true);
          else await tick(1);
        } else if (sid === 'land' || sid === 'pickup') {
          if (ac().onGround) await liftOff(30);
          await flyTo(target, 4, true);
          await landHere();
          await tick(3);
        } else if (sid === 'wait') {
          await tick(1);
        } else if (sid === 'home' || sid === 'drop' || sid === 'finish') {
          if (ac().onGround) await liftOff(40);
          await flyTo(target, 4);
          const tp = target();
          if (tp && Math.hypot(tp.x - ac().pos.x, tp.z - ac().pos.z) > 12) continue;
          // Ctrl until the skids are down (turning if the card says it
          // cannot land there, as landHere does), then until the step has
          // taken it.
          await landHere();
          doing = 'holding Ctrl onto the pad';
          press('Ctrl');
          for (let i = 0; i < 60 && !over() && stepId() === sid; i++) await tick();
          release('Ctrl');
        } else if (sid === 'second') {
          // "Go for the second one, or stay on the pad." Go if there is time.
          // This pilot's second call — lift, Gannet Point, winch, home, land
          // on St Brendan — took 378 s measured (207 s out and winching, 171 s
          // home and down; 2026-09-26, headless Chrome, the old easy mode), and whole
          // runs of the mission took 534-581 s. At the old 240 s one
          // full-suite run went anyway and ran out at the 600 s limit.
          // Staying on the pad is one of the mission's own two answers and
          // completes it with one saved.
          // Real seconds left: the helicopter assist's mission clock runs slower (game/runner.js).
          const left = ((sim.runner.def.timeLimit || 600) - sim.runner.elapsed) / (sim.runner.clockRate || 1);
          if (left > 420) {
            await liftOff(45);
            await flyTo(target, 60, true);
            await winch();
          } else await tick(1);
        } else {
          await tick(1);
        }
      }
      allUp();
      const status = sim.runner ? sim.runner.status : '?';
      const ok = id === 'oncall' ? saved >= 1 && !ac().crashed : status === 'complete';
      const where = () => {
        const t = target();
        const card = sim.hud && sim.hud.heliState ? sim.hud.heliState.textContent : '';
        return ` at ${Math.round(ac().pos.x)}, ${Math.round(ac().pos.z)}, ${surfaceH().toFixed(1)} m up, ${ac().groundSpeed.toFixed(1)} m/s${
          t ? `, ${Math.round(Math.hypot(t.x - ac().pos.x, t.z - ac().pos.z))} m from the target` : ''}${ac().onGround ? ', on the ground' : ''}, card "${card}", last ${doing}`;
      };
      const why = ac().crashed
        ? `CRASHED: ${ac().crashReason}${where()}`
        : !ok
          ? `${status === 'failed' ? `failed${failWhy ? ': ' + failWhy : ''}` : status}${where()}`
          : '';
      if (sim.runner) sim.runner.onFail = origFail;
      // The fun kit's record of the run: the twists that fired, the score, and whether the finale took the picture.
      const run = (sim.runner && sim.runner.data) || {};
      const beats = (run._beats || []).map((x) => x.id);
      results.push({ id, ok, status, clock: Math.round(clock), trail: trail.join(' > '), why, beats, score: run.score, finale: !!(opts.fun && opts.fun.finalePlaying()) });
      progress.results = results;
      r.ok(
        `mission ${id} can be finished by doing what it says`,
        ok,
        `${id === 'oncall' ? `${saved} saved` : status} in ${Math.round(clock)} s of flying: ${trail.join(' > ')}${why ? ' — ' + why : ''}`
      );
    }
    /*
     * And what a mission leaves behind. Man Overboard puts a fishing boat
     * and a lit ring in the sea; the flight after it — here the Skylark,
     * reached through the menu and then straight from the mission — must not
     * have them. missions-heli.js clears them through the plug-in hooks now,
     * not from main.js (the review of 30a4007 listed that call as outside the
     * helicopter's branches).
     */
    if (!opts.ids || ids.includes('overboard')) {
      say('heli missions: what Man Overboard leaves behind');
      const planeFree = async () => {
        if (sim.switchGame) sim.switchGame('flight');
        await sim.startMode('free');
        await tick(0.5);
        return sim.scene.children.length;
      };
      sim.quitToMenu();
      const before = await planeFree();
      const got = [];
      for (const how of ['menu', 'straight']) {
        sim.quitToMenu();
        if (sim.switchGame) sim.switchGame('heli');
        await sim.startAnyMission('overboard');
        await tick(1);
        const during = sim.scene.children.length;
        if (how === 'menu') sim.quitToMenu();
        const after = await planeFree();
        got.push({ how, during, after, box: sim.hoverBox == null });
      }
      r.ok(
        'the flight after Man Overboard has none of its props',
        got.every((g) => g.during > before && g.after === before && g.box),
        `scene children: Skylark ${before}; ` + got.map((g) => `${g.how}: mission ${g.during}, Skylark after ${g.after}, gauge gone ${g.box}`).join('; ')
      );
      sim.quitToMenu();
    }
  } catch (e) {
    r.ok('heli missions ran without throwing', false, (e && e.stack) || String(e));
  } finally {
    allUp();
    if (sim.applyDifficulty) sim.applyDifficulty(origDiff);
    if (sim.settings && origAssist !== undefined) sim.settings.heliAssist = origAssist;
    sim.autoPauseOnHide = origAutoPause;
    sim.renderer.render = origRender;
  }
  return results;
}

export default check;
