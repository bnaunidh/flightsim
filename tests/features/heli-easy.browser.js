/**
 * THE HELICOPTER ASSIST IN THE BROWSER (features/heli-easy.js, v83.1) — the
 * owner: "it is WAY TO HARD TO FLY A HELICOPTER", and "i want the helicopter
 * to move with ur mouse but the mouse is not locked … like it looks the way
 * the mouse is but u control the pitch/yaw with s and w and a and d".
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/heli-easy.browser.js check "" 1
 *
 * In the Skyhook, Free Flight, through keyboard and pointer events and
 * sim.step():
 *   - the mouse never captures the pointer in a helicopter, even with mouse
 *     flying switched on and a click on the sky (an aeroplane still does);
 *   - the pointer's place turns the view and never the helicopter; it keeps
 *     turning at the edge, has a dead zone in the middle, and comes home when
 *     the pointer leaves the window or rests;
 *   - hands off for 30 s it holds its hover;
 *   - the scripted novice (heli-easy.mjs's course, on keys) lifts off, hovers,
 *     flies a kilometre and lands on a spot; the time is printed for the A/B;
 *   - a touch stick and the touch lever fly it the same easy way;
 *   - the setting and the pause card's switch turn it off (the stick a rate
 *     again) and on, and the card and the key line say which.
 *
 * Run against a build without the helicopter assist (the A/B base) the
 * mouse and novice checks fail: that is the measurement, not a broken test.
 */
const KEYS = {
  Shift: ['ShiftLeft', 'Shift'], Ctrl: ['ControlLeft', 'Control'],
  W: ['KeyW', 'w'], A: ['KeyA', 'a'], S: ['KeyS', 's'], D: ['KeyD', 'd'], Q: ['KeyQ', 'q'], E: ['KeyE', 'e'],
};

export async function check(sim, r, say = () => {}) {
  const press = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { code: KEYS[k][0], key: KEYS[k][1], bubbles: true }));
  const release = (k) => window.dispatchEvent(new KeyboardEvent('keyup', { code: KEYS[k][0], key: KEYS[k][1], bubbles: true }));
  const allUp = () => {
    for (const k in KEYS) release(k);
  };
  const ac = () => sim.aircraft;
  const ro = () => ac().readouts();
  const text = (el) => (el && el.textContent ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const skidH = () => {
    const R = ac().rotor;
    return R && Number.isFinite(R.heightAbove) ? R.heightAbove : ac().agl;
  };
  const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : String(v));
  const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : String(v));
  const DT = 1 / 15;
  const run = (secs, each) => {
    const n = Math.max(1, Math.round(secs / DT));
    for (let i = 0; i < n; i++) {
      if (sim.state === 'paused' && typeof sim.resume === 'function') sim.resume();
      sim.step(DT);
      if (each && each() === true) return true;
    }
    return false;
  };
  const hold = (keys, secs, each) => {
    for (const k of keys) press(k);
    const out = run(secs, each);
    for (const k of keys) release(k);
    return out;
  };
  const mouseAt = (fx, fy) => window.dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: window.innerWidth * fx, clientY: window.innerHeight * fy, bubbles: true }));
  const inp = sim.input;

  const origRender = sim.renderer.render;
  sim.renderer.render = () => {};
  const origAutoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const S0 = sim.settings || {};
  const orig = { difficulty: S0.difficulty || 'normal', heliAssist: S0.heliAssist, heliEasy: S0.heliEasy, mouseFlying: !!S0.mouseFlying, heliMouseLook: S0.heliMouseLook };
  const origUnlocking = sim._unlocking;
  if (sim.audio && !sim.audio.started) sim._unlocking = true;
  const origTouch = inp.touch;
  const dom = inp.dom;
  const origLock = dom.requestPointerLock;
  let lockCalls = 0;
  dom.requestPointerLock = function () {
    lockCalls++;
    return Promise.resolve();
  };
  const THREE = await import('../../src/vendor/three.module.js');
  const { PADS } = await import('../../src/world/pads.js');
  // Loaded in this build? (The A/B base has no helicopter assist: its checks fail, which is the measurement.)
  await import('../../src/features/heli-easy.js').catch(() => null);

  const startHeli = async () => {
    allUp();
    if (typeof sim.applyDifficulty === 'function') sim.applyDifficulty('normal');
    if (sim.settings) sim.settings.heliAssist = true;
    if (typeof sim.applySetting === 'function') sim.applySetting('heliEasy', true);
    if (typeof sim.switchGame === 'function') sim.switchGame('heli');
    await sim.startMode('free', { aircraft: 'harrier', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 250 });
    allUp();
    run(1);
  };
  const liftTo = (h) => {
    hold(['Shift'], 20, () => skidH() + Math.max(0, ac().vs) * 1.2 > h || ac().crashed);
    run(6);
  };

  try {
    /* ---------------- the pointer is never captured ---------------- */
    await startHeli();
    if (typeof sim.applySetting === 'function') sim.applySetting('mouseFlying', true);
    if (typeof sim.applySetting === 'function') sim.applySetting('heliMouseLook', true);
    dom.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true }));
    const direct = inp.lockPointer();
    run(0.5);
    r.ok('heli-easy: no pointer lock in a helicopter, even with mouse flying on and a click on the sky', lockCalls === 0 && direct === false, `${lockCalls} requestPointerLock calls; lockPointer() returned ${direct}`);
    r.ok('heli-easy: the helicopter assist is on by default and flying the keys', ac().heliEasy === true && !!(ac().rotor && ac().rotor.easy), `heliEasy ${ac().heliEasy}, rotor.easy ${ac().rotor && ac().rotor.easy}`);

    /* ---------------- the mouse looks, it does not fly ---------------- */
    liftTo(18);
    const p0 = { pitch: ro().pitch, bank: ro().bank, hdg: ac().heading, pos: ac().pos.clone() };
    mouseAt(0.5, 0.5);
    run(0.3);
    const deadYaw = inp.lookYaw;
    mouseAt(0.56, 0.47);
    run(1);
    const nearMid = inp.lookYaw;
    // Far right, and a flick that mouse flying would have read as a full stick.
    mouseAt(0.99, 0.5);
    window.dispatchEvent(new MouseEvent('mousemove', { movementX: 400, movementY: 200, bubbles: true }));
    let worstTilt = 0;
    run(1.5, () => {
      worstTilt = Math.max(worstTilt, Math.abs(ro().bank - p0.bank), Math.abs(ro().pitch - p0.pitch));
    });
    const yaw15 = inp.lookYaw;
    r.ok('heli-easy: the middle of the screen is a dead zone (the view does not move)', Math.abs(deadYaw) < 0.02 && Math.abs(nearMid) < 0.02, `look ${f2(deadYaw)} rad at the middle, ${f2(nearMid)} rad a little right of it`);
    const cam = sim.camera;
    const cdir = cam.getWorldDirection(new THREE.Vector3());
    const h = (ac().heading * Math.PI) / 180;
    const offDeg = (Math.acos(Math.max(-1, Math.min(1, (cdir.x * Math.sin(h) - cdir.z * Math.cos(h)) / Math.max(1e-6, Math.hypot(cdir.x, cdir.z))))) * 180) / Math.PI;
    r.ok('heli-easy: the pointer at the right edge turns the view right, and the camera with it', yaw15 < -0.6 && offDeg > 15, `look ${f2(yaw15)} rad; the camera ${f1(offDeg)} deg off the nose`);
    r.ok('heli-easy: ...and never the helicopter: no mouse stick, no tilt, no turn, no drift', inp.mouse.x === 0 && inp.mouse.y === 0 && worstTilt < 2 && Math.abs(((ac().heading - p0.hdg + 540) % 360) - 180) < 2 && Math.hypot(ac().pos.x - p0.pos.x, ac().pos.z - p0.pos.z) < 2,
      `mouse stick ${f2(inp.mouse.x)}/${f2(inp.mouse.y)}, ${f1(worstTilt)} deg of tilt, ${f1(Math.abs(((ac().heading - p0.hdg + 540) % 360) - 180))} deg of turn, ${f1(Math.hypot(ac().pos.x - p0.pos.x, ac().pos.z - p0.pos.z))} m moved`);
    run(2);
    r.ok('heli-easy: held at the edge it keeps turning, gently', inp.lookYaw < yaw15 - 0.3 && inp.lookYaw >= -2.4, `${f2(yaw15)} -> ${f2(inp.lookYaw)} rad over 2 s`);
    window.dispatchEvent(new MouseEvent('mouseout', { relatedTarget: null, bubbles: true }));
    run(4);
    r.ok('heli-easy: the pointer leaving the window brings the view home', Math.abs(inp.lookYaw) < 0.08 && Math.abs(inp.lookPitch) < 0.08, `look ${f2(inp.lookYaw)} / ${f2(inp.lookPitch)} rad after 4 s`);
    mouseAt(0.15, 0.2);
    run(1.5);
    const upLeft = { yaw: inp.lookYaw, pitch: inp.lookPitch };
    run(7);
    r.ok('heli-easy: up and left looks up and left; resting there a few seconds, the view comes home', upLeft.yaw > 0.3 && upLeft.pitch > 0.1 && Math.abs(inp.lookYaw) < 0.1, `look ${f2(upLeft.yaw)} / ${f2(upLeft.pitch)} rad, then ${f2(inp.lookYaw)} rad after resting`);

    /* ---------------- hands off ---------------- */
    window.dispatchEvent(new MouseEvent('mouseout', { relatedTarget: null, bubbles: true }));
    const from = ac().pos.clone();
    let drift = 0;
    let dh = 0;
    run(30, () => {
      drift = Math.max(drift, Math.hypot(ac().pos.x - from.x, ac().pos.z - from.z));
      dh = Math.max(dh, Math.abs(ac().pos.y - from.y));
    });
    r.ok('heli-easy: hands off for 30 s it holds its hover (under 3 m of drift, 1 m of height)', !ac().crashed && drift < 3 && dh < 1, `${f1(drift)} m, ${f2(dh)} m of height`);
    const sayHover = text(sim.hud && sim.hud.heliSay);
    const keyLine = text(document.querySelector('.hud-keyhint'));
    r.ok('heli-easy: the card and the key line say how to fly it this way', /by herself|hovers/i.test(sayHover) && /Let go to hover/.test(keyLine) && /Look: mouse/.test(keyLine), `card "${sayHover}"; keys "${keyLine.slice(0, 120)}"`);

    /* ---------------- the novice course ---------------- */
    await startHeli();
    const nov = await noviceCourse(sim, { press, release, run, ac, skidH, ro, PADS });
    say(`novice: ${JSON.stringify(nov)}`);
    r.ok('heli-easy: the novice lifts off, hovers 20 s in a 10 m box, flies 1 km and lands within 8 m of the spot in under 2.5 min',
      nov.landed && nov.box <= 5 && nov.miss < 8 && nov.total < 150,
      `to ${nov.goal}: lift-off ${f1(nov.lift)} s, box ±${f1(nov.box)} m, trip ${f1(nov.trip)} s, ${nov.landed ? `landed ${f1(nov.miss)} m off` : nov.crashed ? 'CRASHED ' + nov.reason : `not down, ${f1(nov.miss)} m off`}, total ${f1(nov.total)} s, tilt ${f1(nov.tilt)} deg, top ${f1(nov.top)} m/s`);

    /* ---------------- touch ---------------- */
    await startHeli();
    liftTo(18);
    inp.touch = { stickHeld: true, pitch: -0.5, roll: 0, rudderHeld: false, yaw: 0, throttle: null, brakes: false };
    run(18);
    const vHalf = ac().groundSpeed;
    let tiltT = 0;
    inp.touch = { stickHeld: false, pitch: 0, roll: 0, rudderHeld: false, yaw: 0, throttle: null, brakes: false };
    run(25, () => {
      tiltT = Math.max(tiltT, Math.abs(ro().pitch));
    });
    r.ok('heli-easy: a touch stick half forward flies at about half speed, and let go she stops by herself', vHalf > 11 && vHalf < 19 && ac().groundSpeed < 0.8 && tiltT < 20, `${f1(vHalf)} m/s, then ${f1(ac().groundSpeed)} m/s, ${f1(tiltT)} deg at most`);
    const R = ac().rotor || {};
    const mark = Number.isFinite(R.hoverPoint) ? (R.hoverPoint - 0.18) / 0.82 : 0.4;
    const y0 = ac().pos.y;
    let vsMax = 0;
    inp.touch = { stickHeld: false, pitch: 0, roll: 0, rudderHeld: false, yaw: 0, throttle: Math.min(1, mark + 0.25), brakes: false };
    run(4, () => {
      vsMax = Math.max(vsMax, ac().vs);
    });
    inp.touch = { stickHeld: false, pitch: 0, roll: 0, rudderHeld: false, yaw: 0, throttle: null, brakes: false };
    const yLet = ac().pos.y;
    run(8);
    r.ok('heli-easy: the touch lever above the hover mark climbs no faster than 10 m/s, and let go it holds the height', vsMax > 1.5 && vsMax < 10.3 && ac().pos.y - y0 > 4 && Math.abs(ac().vs) < 0.4 && ac().pos.y - yLet < 7, `${f1(vsMax)} m/s at most, ${f1(ac().pos.y - y0)} m up, vs ${f2(ac().vs)} after letting go`);
    inp.touch = origTouch;

    /* ---------------- the switch: Settings and the pause card ---------------- */
    if (typeof sim.applySetting === 'function') sim.applySetting('heliEasy', false);
    run(0.5);
    let pitchOff = 0;
    hold(['W'], 3, () => {
      pitchOff = Math.min(pitchOff, ro().pitch);
    });
    run(6);
    r.ok('heli-easy: switched off in Settings it is the old helicopter (W held 3 s tilts past 20 degrees)', ac().heliEasy === false && pitchOff < -20 && !(ac().rotor && ac().rotor.easy), `heliEasy ${ac().heliEasy}, ${f1(pitchOff)} deg`);
    sim.pause();
    // In the pause card's More options, Flight (features/heli-easy.js addPauseItem), shown in a helicopter.
    const more = document.querySelector('[data-pause-more]');
    if (more) more.click();
    const tab = document.querySelector('[data-ptab="flight"]');
    if (tab) tab.click();
    const btn = document.querySelector('[data-heli-easy]');
    const item = btn && btn.closest('.pause-item');
    const shown = !!btn && !(item && item.hidden) && btn.offsetParent !== null;
    const txtOff = text(btn);
    if (btn) btn.click();
    const onAfter = sim.settings.heliEasy !== false;
    const txtOn = text(btn);
    r.ok('heli-easy: the pause card (More options, Flight) has a Helicopter assist switch in the helicopter, and a tap turns it back on', shown && /off/.test(txtOff) && onAfter && /on$/.test(txtOn), `shown ${shown}, "${txtOff}" -> "${txtOn}", setting ${sim.settings.heliEasy}`);
    if (typeof sim.resume === 'function') sim.resume();
    run(0.3);
    r.ok('heli-easy: ...and the helicopter flies it again', ac().heliEasy === true && !!(ac().rotor && ac().rotor.easy), `heliEasy ${ac().heliEasy}`);

    /* ---------------- an aeroplane still captures the pointer ---------------- */
    allUp();
    if (typeof sim.switchGame === 'function') sim.switchGame('plane');
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0 });
    run(0.5);
    const before = lockCalls;
    dom.dispatchEvent(new MouseEvent('click', { button: 0, bubbles: true }));
    r.ok('heli-easy: an aeroplane with mouse flying on still captures the pointer on a click (unchanged)', lockCalls === before + 1, `${lockCalls - before} call(s)`);
  } catch (e) {
    r.ok('heli-easy ran without throwing', false, (e && e.stack) || String(e));
  } finally {
    allUp();
    dom.requestPointerLock = origLock;
    inp.touch = origTouch;
    if (typeof sim.applySetting === 'function') {
      sim.applySetting('mouseFlying', orig.mouseFlying);
      if (orig.heliEasy !== undefined) sim.applySetting('heliEasy', orig.heliEasy);
      if (orig.heliMouseLook !== undefined) sim.applySetting('heliMouseLook', orig.heliMouseLook);
    }
    if (typeof sim.applyDifficulty === 'function') sim.applyDifficulty(orig.difficulty);
    if (sim.settings && orig.heliAssist !== undefined) sim.settings.heliAssist = orig.heliAssist;
    sim.renderer.render = origRender;
    sim.autoPauseOnHide = origAutoPause;
    sim._unlocking = origUnlocking;
  }
}

/**
 * heli-easy.mjs's novice course on real keys: Shift three seconds, hover 20 s
 * hands off, W towards a spot a kilometre along the nose until it looks close
 * (150 m), S to stop, Q/E round if it overshot far, taps over it, Ctrl to land.
 * A quarter-second reaction time.
 */
export async function noviceCourse(sim, { press, release, run, ac, skidH, ro, PADS = [] }) {
  let held = new Set();
  const keys = (...k) => {
    const want = new Set(k);
    for (const x of held) if (!want.has(x)) release(x);
    for (const x of want) if (!held.has(x)) press(x);
    held = want;
  };
  let T = 0;
  let tilt = 0;
  let top = 0;
  const DT = 1 / 15;
  const step = (secs, each) => run(secs, () => {
    T += DT;
    if (!ac().onGround) tilt = Math.max(tilt, Math.abs(ro().pitch), Math.abs(ro().bank));
    top = Math.max(top, ac().groundSpeed);
    return ac().crashed || (each ? each() : false);
  });
  const t0 = T;
  keys('Shift');
  step(3);
  keys();
  step(12, () => skidH() > 2 && Math.abs(ac().vs) < 0.4);
  const lift = T - t0;
  const c = ac().pos.clone();
  let box = 0;
  step(20, () => {
    box = Math.max(box, Math.abs(ac().pos.x - c.x), Math.abs(ac().pos.z - c.z));
  });
  // A real pad on the ground 0.6-1.6 km away (the nearest to 1 km), or a spot 1 km along the nose.
  const h0 = (ac().heading * Math.PI) / 180;
  let goal = { x: c.x + Math.sin(h0) * 1000, z: c.z - Math.cos(h0) * 1000, name: '1 km along the nose' };
  let best = Infinity;
  for (const p of PADS) {
    const d = Math.hypot(p.x - c.x, p.z - c.z);
    if (p.kind === 'ground' && d > 600 && d < 1600 && Math.abs(d - 1000) < best) {
      best = Math.abs(d - 1000);
      goal = { x: p.x, z: p.z, name: `${p.name || p.id} (${Math.round(d)} m)` };
    }
  }
  const t1 = T;
  // Face it first (Q/E on the spot), then go.
  let phase = 'turn';
  let next = 0;
  let landed = false;
  step(300, () => {
    if (T < next) return false;
    next = T + 0.25;
    const dx = goal.x - ac().pos.x;
    const dz = goal.z - ac().pos.z;
    const d = Math.hypot(dx, dz);
    const h = (ac().heading * Math.PI) / 180;
    const fwd = dx * Math.sin(h) - dz * Math.cos(h);
    const right = dx * Math.cos(h) + dz * Math.sin(h);
    const vF = ac().vel.x * Math.sin(h) - ac().vel.z * Math.cos(h);
    const vR = ac().vel.x * Math.cos(h) + ac().vel.z * Math.sin(h);
    const bearing = (Math.atan2(right, fwd) * 180) / Math.PI;
    const k = [];
    if (phase === 'turn') {
      if (ac().groundSpeed > 3) k.push(vF > 0 ? 'S' : 'W');
      else if (Math.abs(bearing) > 12) k.push(bearing > 0 ? 'E' : 'Q');
      else phase = 'cruise';
    }
    if (phase === 'cruise') {
      if (fwd > 150) k.push('W');
      else phase = 'brake';
      if (right > 12) k.push('D');
      else if (right < -12) k.push('A');
    }
    if (phase === 'brake') {
      if (vF > 4 && fwd < vF * 4) k.push('S');
      else if (fwd > 20 && vF < 5) k.push('W');
      else if (fwd < -20 && vF > -4) k.push('S');
      if (right > 8 && vR < 2) k.push('D');
      else if (right < -8 && vR > -2) k.push('A');
      if (d < 25 && ac().groundSpeed < 3) phase = 'settle';
      if (d > 80 && Math.abs(bearing) > 90 && ac().groundSpeed < 8) phase = 'turn';
    }
    if (phase === 'settle') {
      if (fwd > 3 && vF < 1.5) k.push('W');
      else if (fwd < -3 && vF > -1.5) k.push('S');
      if (right > 3 && vR < 1.5) k.push('D');
      else if (right < -3 && vR > -1.5) k.push('A');
      if (d < 6 && ac().groundSpeed < 2) k.push('Ctrl');
      if (d > 40) phase = 'brake';
    }
    keys(...k);
    if (ac().onGround && phase === 'settle') {
      landed = true;
      return true;
    }
    return false;
  });
  keys();
  step(1);
  return {
    goal: goal.name, lift, box, trip: T - t1, total: T - t0, landed: landed && !ac().crashed, crashed: !!ac().crashed, reason: ac().crashReason || '',
    miss: Math.hypot(goal.x - ac().pos.x, goal.z - ac().pos.z), tilt, top,
  };
}
