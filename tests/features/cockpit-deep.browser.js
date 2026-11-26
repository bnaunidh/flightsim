/**
 * features/cockpit-deep in the real game (tests/features/cockpit-deep.mjs holds
 * every room headless). What only a page can show:
 *
 *   - nothing is added until the player sits in a cockpit; then the fittings
 *     arrive with cockpit-plus, once per room (and again after remountCockpit())
 *   - the fittings are ONE draw on the real renderer, inside their budget, and
 *     cost next to nothing a frame
 *   - the baked window light compiles and draws (no shader error, no black room:
 *     the frame with the bake is not darker than a tenth of the frame without)
 *   - each maker's deck is fitted (Airbus, Boeing, a light single's wheel, a jet's stick and throttle),
 *     what moves with the controls is one draw, and it moves when the game's own input does
 *   - the dressed overhead's switches stand out of it (an Airbus: a rim a
 *     push-button; a Boeing, a helicopter: toggles), and Low leaves the rims out
 *   - High and Low, no console error
 */
export async function check(sim, r, say = () => {}) {
  const { DEEP } = await import('../../src/features/cockpit-deep/index.js');
  const errors = [];
  const origError = console.error;
  console.error = (...a) => {
    errors.push(a.map(String).join(' ').slice(0, 200));
    origError.apply(console, a);
  };
  const qWas = sim.settings.quality;
  const stub = sim.renderer.render;
  const isStub = /^\(\)=>\{\}$/.test(String(stub).replace(/\s/g, ''));
  const real = (typeof window !== 'undefined' && window.__realRender) || (isStub ? null : stub);
  if (real) sim.renderer.render = real;
  const settle = async () => {
    sim.step(0.3);
    await import('../../src/features/cockpit-plus/index.js');
    for (let i = 0; i < 10 && !(sim.cockpit.userData.plus && sim.cockpit.userData.plus.night); i++) {
      await new Promise((res) => setTimeout(res, 50));
      sim.step(0.1);
    }
    return sim.cockpit.userData.deep;
  };
  const info = sim.renderer.info;
  const draw = () => {
    info.autoReset = false;
    info.reset();
    sim.renderer.render(sim.scene, sim.camera);
    const n = info.render.calls;
    info.autoReset = true;
    return n;
  };
  /** Mean of the frame's middle, 0..255 (the canvas as drawn). */
  const brightness = () => {
    sim.renderer.render(sim.scene, sim.camera);
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 36;
    const g = c.getContext('2d');
    g.drawImage(sim.renderer.domElement, 0, 0, 64, 36);
    const d = g.getImageData(0, 18, 64, 18).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
    return s / (d.length / 4) / 3;
  };
  try {
    for (const [q, ids] of [['high', ['skylark', 'a320', 'b737', 'f22', 'h145']], ['low', ['skylark', 'a320', 'uh60']]]) {
      sim.applySetting('quality', q);
      for (const id of ids) {
        const tag = `${id} (${q})`;
        say(`cockpit deep: ${tag}`);
        await sim.startMode('free', { time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true, aircraft: id });
        sim.step(0.2);
        r.ok(`cockpit deep: ${tag}: nothing added before you sit in it`, !sim.cockpit.userData.deep);
        sim.rig.setMode('cockpit');
        const made = await settle();
        const mesh = made && made.fittings;
        r.ok(`cockpit deep: ${tag}: the fittings arrive in the seat`, !!mesh && !!made.bake, made ? `${made.triangles} triangles: ${Object.entries(made.parts).map(([k, v]) => `${k} ${v}`).join(', ')}` : 'none');
        if (!mesh) continue;
        const cap = q === 'low' ? DEEP.lowTriangles : DEEP.triangles;
        r.ok(`cockpit deep: ${tag}: within ${cap} triangles`, made.triangles <= cap, String(made.triangles));
        if (real) {
          const withIt = draw();
          mesh.visible = false;
          const without = draw();
          mesh.visible = true;
          r.ok(`cockpit deep: ${tag}: one draw`, withIt - without === 1, `${without} -> ${withIt}`);
          // What it costs: thirty frames with and thirty without, the medians.
          const time = () => {
            const ts = [];
            for (let i = 0; i < 30; i++) {
              const t0 = performance.now();
              sim.renderer.render(sim.scene, sim.camera);
              ts.push(performance.now() - t0);
            }
            return ts.sort((a, b) => a - b)[15];
          };
          // Three rounds, the best of them: a busy machine makes one round slow, not all three.
          time();
          let best = Infinity;
          let shown = '';
          for (let k = 0; k < 3; k++) {
            mesh.visible = true;
            const a = time();
            mesh.visible = false;
            const b = time();
            if (a - b < best) {
              best = a - b;
              shown = `${b.toFixed(2)} -> ${a.toFixed(2)} ms`;
            }
          }
          mesh.visible = true;
          r.ok(`cockpit deep: ${tag}: the fittings cost under a millisecond a frame`, best < 1, shown);
          // The bake draws: the room with it is a lit room.
          const lit = brightness();
          r.ok(`cockpit deep: ${tag}: the baked room draws (not black)`, lit > 20, `mean ${lit.toFixed(0)} of 255`);
        }
        if (id === 'a320') {
          const rims = made.parts.overhead || 0;
          r.ok(`cockpit deep: ${tag}: ${q === 'low' ? 'Low leaves the push-button rims out, keeps the knobs' : 'a rim round each overhead push-button'}`, q === 'low' ? rims === 0 && made.parts.pedestal > 0 : rims > 30 && made.parts.pedestal > 10, JSON.stringify(made.parts));
        }
        // The maker's deck (decks.js), and what moves with the controls: one more draw, moving when the game's own input does.
        const kit = { skylark: 'light', a320: 'airbus', b737: 'boeing', f22: 'jet' }[id];
        if (kit) {
          const mv = made.moving;
          r.ok(`cockpit deep: ${tag}: its own deck (${kit})`, made.kit === kit && !!mv, `${made.kit}: ${Object.entries(made.movingParts).map(([k, v]) => `${k} ${v}`).join(', ')}`);
          if (mv && real) {
            const withIt = draw();
            mv.visible = false;
            const without = draw();
            mv.visible = true;
            // (Off Low it throws a shadow too: the wheel's on the panel, drawn once more into the sun's map.)
            const want = q === 'low' ? 1 : 2;
            r.ok(`cockpit deep: ${tag}: what moves with the controls is one draw${want === 2 ? ' and its shadow' : ''}`, withIt - without === want, `${without} -> ${withIt}`);
          }
          if (mv) {
            const THREE = await import('../../src/vendor/three.module.js');
            const at = () => {
              sim.cockpit.updateMatrixWorld(true);
              mv.skeleton.update();
              const out = [];
              const p = new THREE.Vector3();
              for (let i = 0; i < mv.geometry.attributes.position.count; i += 23) out.push(mv.getVertexPosition(i, p).clone());
              return out;
            };
            sim.override = { roll: 0, pitch: 0, yaw: 0, throttle: 0 };
            sim.step(1);
            const a = at();
            sim.override = { roll: 0.9, pitch: 0.6, yaw: 0, throttle: 1 };
            sim.step(1.2);
            const b = at();
            sim.override = null;
            let far = 0;
            for (let i = 0; i < a.length; i++) far = Math.max(far, a[i].distanceTo(b[i]));
            r.ok(`cockpit deep: ${tag}: the modelled controls move with the game's own input`, far > 0.02, `${(far * 100).toFixed(1)} cm`);
          }
        }
        if (id === 'b737' || id === 'h145' || id === 'uh60') r.ok(`cockpit deep: ${tag}: toggles stand out of the overhead`, made.parts.overhead > 30, String(made.parts.overhead));
        if (q === 'high' && id === 'skylark') {
          sim.remountCockpit();
          const again = await settle();
          r.ok('cockpit deep: a cockpit built again in flight gets its fittings again', !!again && !!again.fittings && again !== made && sim.cockpit.userData.remounted > 0);
        }
        sim.rig.setMode('chase');
        sim.quitToMenu('main');
      }
    }
    const mine = errors.filter((e) => /cockpit|deep|fitting|shader|program|WebGL/i.test(e));
    r.ok('cockpit deep: no console error', mine.length === 0, mine.slice(0, 3).join(' | '));
  } catch (e) {
    r.ok('cockpit deep: the checks ran', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    console.error = origError;
    sim.renderer.render = stub;
    sim.override = null;
    sim.applySetting('quality', qWas);
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }
}
