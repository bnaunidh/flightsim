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
