/**
 * features/cockpit-hero in the real game (tests/features/cockpit-hero.mjs holds
 * it headless). What only a page can show:
 *
 *   - nothing is added until the player sits in the Skylark; then the hero
 *     switchgear arrives and is drawn (one draw), on High and on Low
 *   - the mouse: over a switch it lights up and the cursor is a hand; a click
 *     works it, through the game's own action, and does not capture the
 *     pointer for mouse flying
 *   - a finger: a tap on a switch works it and is neither a look nor the
 *     floating stick; a finger that drags off a switch works nothing; a finger
 *     on the sky still looks round (the flying controls are untouched)
 *   - the switch shows what the aeroplane is doing when it was changed some
 *     other way (the parking brake from the game's own action)
 *   - no console error
 */
export async function check(sim, r, say = () => {}) {
  const THREE = await import('../../src/vendor/three.module.js');
  const errors = [];
  const origError = console.error;
  console.error = (...a) => {
    errors.push(a.map(String).join(' ').slice(0, 200));
    origError.apply(console, a);
  };
  const stub = sim.renderer.render;
  const isStub = /^\(\)=>\{\}$/.test(String(stub).replace(/\s/g, ''));
  const real = (typeof window !== 'undefined' && window.__realRender) || (isStub ? null : stub);
  if (real) sim.renderer.render = real;
  const qWas = sim.settings.quality;
  const settle = async () => {
    sim.step(0.3);
    await import('../../src/features/cockpit-plus/index.js');
    for (let i = 0; i < 20 && !(sim.cockpit.userData.plus && sim.cockpit.userData.plus.night); i++) {
      await new Promise((res) => setTimeout(res, 50));
      sim.step(0.1);
    }
    sim.step(0.05);
    return sim.cockpit.userData.hero;
  };
  const dom = sim.renderer.domElement;
  const screenOf = (s) => {
    const c = s.box.getCenter(new THREE.Vector3());
    c.z = s.box.max.z * 0.5;
    s.frame.updateWorldMatrix(true, false);
    const w = c.applyMatrix4(s.frame.matrixWorld);
    sim.camera.updateMatrixWorld();
    const p = w.project(sim.camera);
    const rc = dom.getBoundingClientRect();
    return { x: rc.left + ((p.x + 1) / 2) * rc.width, y: rc.top + ((1 - p.y) / 2) * rc.height, inView: Math.abs(p.x) < 0.98 && Math.abs(p.y) < 0.98 && p.z < 1 };
  };
  let pid = 40;
  const ac = () => sim.aircraft;
  const fire = (type, x, y, pointerType = 'mouse', id = 1) =>
    dom.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, pointerType, pointerId: id, button: 0, buttons: type === 'pointerup' ? 0 : 1, isPrimary: true }));
  const click = (x, y) => dom.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 }));
  try {
    for (const q of ['high', 'low']) {
      sim.applySetting('quality', q);
      const tag = `skylark (${q})`;
      say(`cockpit hero: ${tag}`);
      await sim.startMode('free', { time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: false, aircraft: 'skylark' });
      // A new room for this tier (the same aeroplane keeps its cockpit across a quality change).
      if (sim.remountCockpit) sim.remountCockpit();
      if (sim.state === 'paused') sim.resume();
      sim.step(0.2);
      r.ok(`cockpit hero: ${tag}: nothing added before you sit in it`, !sim.cockpit.userData.hero);
      sim.applySetting('realisticCockpit', false);
      sim.rig.setMode('cockpit');
      // Look down at the panel, so the switches are in the picture.
      sim.rig.snapTo('panel');
      const made = await settle();
      for (let i = 0; i < 30; i++) sim.step(1 / 30);
      r.ok(`cockpit hero: ${tag}: the switchgear arrives in the seat`, !!made && !!made.mesh && made.clicks && made.clicks.list.length >= 12, made ? `${made.triangles} triangles, ${made.clicks.list.length} switches` : 'none');
      if (!made || !made.mesh) continue;
      const info = sim.renderer.info;
      const draw = () => {
        info.autoReset = false;
        info.reset();
        sim.renderer.render(sim.scene, sim.camera);
        const n = info.render.calls;
        info.autoReset = true;
        return n;
      };
      const withIt = draw();
      made.mesh.visible = false;
      const without = draw();
      made.mesh.visible = true;
      r.ok(`cockpit hero: ${tag}: drawn, one draw`, withIt - without === 1, `${without} -> ${withIt}`);

      const C = made.clicks;
      const get = (id) => C.list.find((s) => s.id === id);
      const ac = sim.aircraft;
      // The mouse: hover, then click the beacon.
      const bcn = get('beacon');
      let p = screenOf(bcn);
      r.ok(`cockpit hero: ${tag}: the beacon switch is in the picture looking at the panel`, p.inView, `${p.x.toFixed(0)},${p.y.toFixed(0)}`);
      fire('pointermove', p.x, p.y, 'mouse');
      sim.step(1 / 30);
      r.ok(`cockpit hero: ${tag}: the mouse over a switch lights it and shows a hand`, C.hover && C.hover.s === bcn && made.parts.lit === 'beacon' && dom.style.cursor === 'pointer', C.hover ? C.hover.s.id : 'none');
      const lightsWas = ac.lights ? ac.lights.beacon : 'auto';
      const litWas = (await import('../../src/features/cockpit-hero/skylark.js')).lampLit(ac, 'beacon');
      fire('pointerdown', p.x, p.y, 'mouse');
      fire('pointerup', p.x, p.y, 'mouse');
      click(p.x, p.y);
      sim.step(1 / 30);
      r.ok(`cockpit hero: ${tag}: a click works the switch (the beacon's own lamp switch)`, ac.lights && ac.lights.beacon === (litWas ? 'off' : 'on'), `${lightsWas} -> ${ac.lights && ac.lights.beacon}`);
      r.ok(`cockpit hero: ${tag}: and does not capture the pointer for mouse flying`, !document.pointerLockElement && !(sim.input.mouse && sim.input.mouse.locked));
      // Moving off: no hover, no hand.
      fire('pointermove', 5, 5, 'mouse');
      sim.step(1 / 30);
      r.ok(`cockpit hero: ${tag}: off the switch, nothing lit`, !C.hover && made.parts.lit === null && dom.style.cursor !== 'pointer');

      // A finger: tap the parking brake.
      const brake = get('brake');
      p = screenOf(brake);
      const brakeWas = !!ac.parkingBrake;
      pid++;
      fire('pointerdown', p.x, p.y, 'touch', pid);
      const look = sim.input._lookFinger;
      fire('pointerup', p.x, p.y, 'touch', pid);
      sim.step(1 / 30);
      r.ok(`cockpit hero: ${tag}: a tap works the parking brake, through the game's own action`, !!ac.parkingBrake !== brakeWas, `${brakeWas} -> ${!!ac.parkingBrake}`);
      r.ok(`cockpit hero: ${tag}: the tap was not a look round`, !look);
      for (let i = 0; i < 20; i++) sim.step(1 / 30);
      const mv = made.parts.movers.find((m) => m.id === 'brake');
      r.ok(`cockpit hero: ${tag}: the handle moved with it`, mv && Math.abs(mv.t - (ac.parkingBrake ? 1 : 0)) < 0.01, mv ? mv.t.toFixed(2) : 'none');
      // Set some other way: the switch follows.
      sim.hudAction('parkingBrake');
      for (let i = 0; i < 20; i++) sim.step(1 / 30);
      r.ok(`cockpit hero: ${tag}: set another way (the game's action), the handle follows`, Math.abs(mv.t - (ac.parkingBrake ? 1 : 0)) < 0.01);
      // A drag that starts on a switch works nothing.
      const pump = get('pump');
      p = screenOf(pump);
      const presses = C.presses;
      pid++;
      fire('pointerdown', p.x, p.y, 'touch', pid);
      fire('pointermove', p.x + 30, p.y - 30, 'touch', pid);
      fire('pointerup', p.x + 30, p.y - 30, 'touch', pid);
      r.ok(`cockpit hero: ${tag}: a finger that drags off a switch works nothing`, C.presses === presses);
      // A finger on the sky still looks round.
      pid++;
      const rc = dom.getBoundingClientRect();
      fire('pointerdown', rc.left + rc.width * 0.8, rc.top + rc.height * 0.1, 'touch', pid);
      const looking = !!sim.input._lookFinger;
      fire('pointerup', rc.left + rc.width * 0.8, rc.top + rc.height * 0.1, 'touch', pid);
      r.ok(`cockpit hero: ${tag}: a finger on the sky still looks round (the flying controls are untouched)`, looking);
      // Flaps from the lever: a step down, a step up.
      const fl = get('flaps');
      const f0 = ac.flapStep();
      const fb = new THREE.Box3().copy(fl.box);
      const lo = { ...fl, box: fb.clone().set(fb.min, new THREE.Vector3(fb.max.x, (fb.min.y + fb.max.y) / 2 - 0.004, fb.max.z)) };
      p = screenOf(lo);
      pid++;
      fire('pointerdown', p.x, p.y, 'touch', pid);
      fire('pointerup', p.x, p.y, 'touch', pid);
      r.ok(`cockpit hero: ${tag}: a tap on the lower half of the flap lever lowers them a step`, ac.flapStep() === Math.min(3, f0 + 1), `${f0} -> ${ac.flapStep()}`);
      ac.setFlaps(f0);
      sim.rig.resetLook();
    }

    /* ---- Round 2: the airliners' FCU / MCP and overhead, the F-22, the Bell 407, clicks blocked by what is in front ---- */
    const sit = async (id, snap = 'panel') => {
      await sim.startMode('free', { time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: false, aircraft: id });
      if (sim.remountCockpit) sim.remountCockpit();
      if (sim.state === 'paused') sim.resume();
      sim.step(0.2);
      sim.applySetting('realisticCockpit', false);
      sim.rig.setMode('cockpit');
      sim.rig.snapTo(snap);
      const m = await settle();
      for (let i = 0; i < 40; i++) sim.step(1 / 30);
      return m;
    };
    /** Aim the view at a switch (the head turned to it), so it is in the picture. */
    const look = (s) => {
      const c = s.box.getCenter(new THREE.Vector3()).applyMatrix4(s.frame.matrixWorld);
      sim.camera.lookAt(c);
      sim.camera.updateMatrixWorld();
    };
    const tapAt = (s, zone, type = 'mouse') => {
      const b = s.box;
      const c = b.getCenter(new THREE.Vector3());
      if (zone === 'inc') c.x = b.max.x - (b.max.x - b.min.x) * 0.12;
      if (zone === 'dec') c.x = b.min.x + (b.max.x - b.min.x) * 0.12;
      c.z = b.max.z * 0.5;
      const w = c.applyMatrix4(s.frame.matrixWorld);
      const p = w.project(sim.camera);
      const rc = dom.getBoundingClientRect();
      const x = rc.left + ((p.x + 1) / 2) * rc.width;
      const y = rc.top + ((1 - p.y) / 2) * rc.height;
      pid++;
      fire('pointerdown', x, y, type, pid);
      fire('pointerup', x, y, type, pid);
      if (type === 'mouse') click(x, y);
      return { x, y };
    };
    sim.applySetting('quality', 'high');
    {
      const made = await sit('a320');
      const C = made && made.clicks;
      r.ok('cockpit hero: a320: the FCU, the overhead and the rest arrive in the seat', !!C && ['hdg', 'ap1', 'athr', 'strobe', 'master'].every((i) => C.list.some((s) => s.id === i)), C ? `${C.list.length} switches` : 'none');
      if (C) {
        const get = (id) => C.list.find((s) => s.id === id);
        const ap = sim.autopilot;
        // The HDG knob's right third, by the mouse: the heading bug turns.
        const hdg = get('hdg');
        look(hdg);
        const h0 = ap.selectedHeadingDeg;
        tapAt(hdg, 'inc');
        sim.step(1 / 30);
        r.ok("cockpit hero: a320: a click on the HDG knob's right side turns the heading bug 5 degrees", ap.selectedHeadingDeg === (h0 + 5) % 360 && !document.pointerLockElement, `${h0} -> ${ap.selectedHeadingDeg}`);
        // A tap on A/THR: the autothrust off, and back.
        const athr = get('athr');
        look(athr);
        tapAt(athr, null, 'touch');
        const off = ap.athr === false;
        tapAt(athr, null, 'touch');
        r.ok('cockpit hero: a320: a tap on A/THR turns the autothrust off and on', off && ap.athr === true);
        // The face shows the dialled heading (painted on the next pass of the screens).
        for (let i = 0; i < 20; i++) sim.step(1 / 30);
        const shown = sim.cockpit.userData.displays.find((d) => /FCU/.test(d.name));
        r.ok('cockpit hero: a320: the FCU is painted crisp, its heading window shows the knob', shown && shown.res >= 1.5 && sim.cockpit.userData.bus.data.shown && sim.cockpit.userData.bus.data.shown.mcp && sim.cockpit.userData.bus.data.shown.mcp.hdg === ap.selectedHeadingDeg, shown ? `${shown.res}x, ${JSON.stringify(sim.cockpit.userData.bus.data.shown && sim.cockpit.userData.bus.data.shown.mcp)}` : 'none');
        // The overhead: STROBE flips and its toggle moves.
        const st = get('strobe');
        look(st);
        const lit0 = (await import('../../src/features/cockpit-hero/skylark.js')).lampLit(ac(), 'strobe');
        tapAt(st, null, 'mouse');
        for (let i = 0; i < 30; i++) {
          sim.step(1 / 30);
          look(st);
        }
        const lit1 = (await import('../../src/features/cockpit-hero/skylark.js')).lampLit(ac(), 'strobe');
        const mv = made.parts.movers.find((m) => m.id === 'strobe');
        r.ok('cockpit hero: a320: the overhead STROBE toggle works the lamp and moves to it', lit1 !== lit0 && mv && Math.abs(mv.t - (lit1 ? 1 : 0)) < 0.01, `${lit0} -> ${lit1}, toggle ${mv ? mv.t.toFixed(2) : 'none'}`);
      }
    }
    // Clicks blocked: a switch the pilot's hand (or a yoke) stands in front of is not worked through it.
    {
      let found = null;
      for (const id of ['b747', 'b737', 'a320']) {
        const made = await sit(id);
        const C = made && made.clicks;
        if (!C) continue;
        sim.rig.resetLook();
        for (let i = 0; i < 30; i++) sim.step(1 / 30);
        for (const s of C.list) {
          const c = s.box.getCenter(new THREE.Vector3()).applyMatrix4(s.frame.matrixWorld);
          const ray = new THREE.Ray(sim.camera.getWorldPosition(new THREE.Vector3()), c.clone().sub(sim.camera.getWorldPosition(new THREE.Vector3())).normalize());
          C.blocked = null;
          if (!C.pickRay(ray) && C.blocked && C.blocked.id === s.id && C.pickRay(ray, false, { through: true })) {
            found = { id, s, by: C.blocked.by, C };
            break;
          }
        }
        if (found) break;
      }
      r.ok('cockpit hero: a switch with the pilot or a control in front of it, from the seat', !!found, found ? `${found.id} ${found.s.id} behind the ${found.by}` : 'none found');
      if (found) {
        const n = found.C.presses;
        const p = tapAt(found.s, null, 'mouse');
        fire('pointermove', p.x, p.y, 'mouse');
        sim.step(1 / 30);
        r.ok('cockpit hero: a click there works nothing and lights nothing (the pick stops at what is in front)', found.C.presses === n && !(found.C.hover && found.C.hover.s === found.s), `${found.id} ${found.s.id} behind the ${found.by}`);
      }
    }
    // The F-22: MASTER ARM.
    {
      const made = await sit('f22');
      const C = made && made.clicks;
      const arm = C && C.list.find((s) => s.id === 'arm');
      r.ok('cockpit hero: f22: MASTER ARM and the gear handle arrive in the seat', !!arm && C.list.some((s) => s.id === 'gear'));
      if (arm) {
        look(arm);
        tapAt(arm, null, 'touch');
        for (let i = 0; i < 30; i++) sim.step(1 / 30);
        const mv = made.parts.movers.find((m) => m.id === 'arm');
        r.ok('cockpit hero: f22: a tap puts MASTER ARM to SAFE and the lever goes down', ac().heroSwitches && ac().heroSwitches.arm === false && mv && mv.t < 0.01);
        const hs = await import('../../src/features/heatseek.js');
        const f = hs.fire(sim, 'test');
        r.ok('cockpit hero: f22: on SAFE the missiles do not fire', f && f.ok === false);
        tapAt(arm, null, 'touch');
        r.ok('cockpit hero: f22: and back to ARM', ac().heroSwitches.arm === true);
      }
    }
    // The Bell 407: HOLD and the collective's head.
    {
      const made = await sit('bell407');
      const C = made && made.clicks;
      r.ok("cockpit hero: bell407: the overhead's switches, the collective's starter and landing light and HOLD arrive", !!C && ['strobe', 'starter', 'hold'].every((i) => C.list.some((s) => s.id === i)), C ? C.list.map((s) => s.id).join(',') : 'none');
      const hold = C && C.list.find((s) => s.id === 'hold');
      if (hold) {
        look(hold);
        const was = !!sim.settings.heliAssist;
        tapAt(hold, null, 'touch');
        r.ok('cockpit hero: bell407: a tap on HOLD is the stability assist switch', !!sim.settings.heliAssist !== was);
        if (!!sim.settings.heliAssist !== was) sim.setHeliAssist(was);
      }
    }
  } finally {
    // Leave no dressed room behind: the next check to fly the Skylark must find it as the game builds it.
    if (sim.rig) sim.rig.setMode('chase');
    if (sim.remountCockpit && sim.cockpit) sim.remountCockpit();
    sim.applySetting('quality', qWas);
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    console.error = origError;
    if (isStub) sim.renderer.render = stub;
  }
  r.ok('cockpit hero: no console error', errors.length === 0, errors.slice(0, 3).join(' | '));
}
