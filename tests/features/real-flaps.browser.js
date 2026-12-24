/**
 * FLAPS THAT MOVE ON EVERY AEROPLANE THAT HAS THEM (src/aircraft/real-flaps.js), in the real game.
 *
 * The owner, 2026-12: "flaps dont change on model, but they work". A real downloaded wing was whole
 * and the game's own flaps stayed under it, so on 14 aeroplanes nothing moved.
 *
 *   1. Every type: with the flap lever from up to full, something named a flap that is DRAWN moves --
 *      or the type is one with no flaps in life (the list below), and then nothing does.
 *   2. Every type whose real wing is cut (REAL_FLAPS): what moves is part of the real skin; flaps up,
 *      its outline from above and from behind is the whole wing's to the pixel, with the whole wing
 *      drawn and with the cut one put in its place; flaps full, the outline from behind has changed.
 *   3. In flight (A320): flaps up, a frame drawn with the cut wing in place of the whole one is the
 *      same picture; running the flaps out compiles no new shader program.
 *
 * Fails on v83.14: 1 and 2 for the fourteen.
 *
 * `check(sim, r, say)`, as tests/features/index.js expects.
 */

const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

/** No flaps in life: the B-2 (elevons and split rudders), Concorde and the SR-71 (deltas, elevons), the sleigh, T-Pose Harrison. */
const NO_FLAPS = new Set(['nightjar', 'concorde', 'sr71', 'sleigh', 'tpose']);

export async function check(sim, r, say = () => {}) {
  let T;
  let A;
  let R;
  let L;
  let F;
  let THREE;
  try {
    T = await import('../../src/aircraft/types.js');
    A = await import('../../src/aircraft/model-adapter.js');
    R = await import('../../src/aircraft/real-models.js');
    L = await import('../../src/aircraft/liveries.js');
    THREE = await import('../../src/vendor/three.module.js');
  } catch (e) {
    r.ok('real flaps: modules load', false, String(e && e.message));
    return;
  }
  try {
    F = await import('../../src/aircraft/real-flaps.js');
  } catch (e) {
    F = null;
  }
  r.ok('real flaps: real-flaps.js is there', !!F);
  const cut = (F && F.REAL_FLAPS) || {};
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const renderer = sim.renderer;
  const seen = (o) => {
    for (let n = o; n; n = n.parent) if (!n.visible) return false;
    return (o.layers.mask & 1) === 1;
  };

  /* A small studio: the model alone, black on white, from above and from behind. */
  const SIZE = 512;
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE);
  const studio = new THREE.Scene();
  studio.background = new THREE.Color(0xffffff);
  studio.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0x000000 });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 500);
  const px = new Uint8Array(SIZE * SIZE * 4);
  const outline = (model, half, view, side = THREE.FrontSide) => {
    studio.overrideMaterial.side = side;
    cam.left = -half;
    cam.right = half;
    cam.top = half;
    cam.bottom = -half;
    if (view === 'above') {
      cam.position.set(0, 200, 0);
      cam.up.set(0, 0, -1);
    } else {
      cam.position.set(0, 0, 200);
      cam.up.set(0, 1, 0);
    }
    cam.lookAt(0, 0, 0);
    cam.updateProjectionMatrix();
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    renderer.render(studio, cam);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, px);
    renderer.setRenderTarget(was);
    const bits = new Uint8Array(SIZE * SIZE);
    let n = 0;
    for (let i = 0; i < bits.length; i++) if (px[i * 4] < 128) {
      bits[i] = 1;
      n++;
    }
    return { bits, n };
  };
  const differ = (a, b) => {
    let d = 0;
    for (let i = 0; i < a.bits.length; i++) if (a.bits[i] !== b.bits[i]) d++;
    return d;
  };

  try {
    const ids = T.AIRCRAFT.map((t) => t.id);
    for (const id of ids) {
      const type = T.getAircraft(id);
      if (T.isHelicopter(type)) continue;
      say(`real flaps: ${id}`);
      try {
        const real = R.REAL_MODELS[id] && !R.REAL_MODELS[id].off;
        if (real) await R.loadRealModel(id);
        const m = A.createAircraftModel({ type, livery: L.schemeFor(type, 'house'), realModel: true });
        const rm = m.userData.realModel;
        if (real && rm) {
          const t0 = performance.now();
          while (performance.now() - t0 < 15000 && !(rm.state === 'on' || rm.state === 'failed')) await sleep(40);
        }
        const drive = (flaps) => {
          const ac = { flaps, flapsTarget: flaps, gear: 1, gearPos: 1, onGround: false, throttle: 0.5 };
          for (let i = 0; i < 180; i++) m.userData.update(1 / 30, ac, {});
          m.updateMatrixWorld(true);
        };
        const pathOf = (n) => {
          let s = '';
          for (let p = n; p && p !== m; p = p.parent) if (p.name) s = `${p.name}/${s}`;
          return s;
        };
        const snap = () => {
          const inv = m.matrixWorld.clone().invert();
          const out = new Map();
          m.traverse((n) => {
            if (n.isMesh) out.set(n, [seen(n), inv.clone().multiply(n.matrixWorld).elements.slice()]);
          });
          return out;
        };
        drive(0);
        const a = snap();
        drive(1);
        const b = snap();
        const moved = [];
        for (const [n, [v, e]] of b) {
          const p = a.get(n);
          if (!p || !v) continue;
          const d = Math.max(...e.map((x, i) => Math.abs(x - p[1][i])));
          if (d > 0.01 && /flap/i.test(pathOf(n))) moved.push(n);
        }
        const inSkin = (n) => {
          for (let p = n; p; p = p.parent) if (rm && p === rm.skin) return true;
          return false;
        };
        const worn = rm ? `real ${rm.state}${rm.on ? ', drawn' : ''}` : 'built-in';
        if (NO_FLAPS.has(id)) {
          r.ok(`real flaps: ${id} has no flaps in life, and none move`, moved.length === 0, `${moved.length} moved; ${worn}`);
        } else {
          r.ok(`real flaps: ${id}: flaps that are drawn move with the lever`, moved.length > 0, `${moved.length} drawn pieces moved; ${worn}`);
        }
        if (cut[id] || (real && rm && rm.wing)) {
          r.ok(`real flaps: ${id}: they are pieces of the real wing`, !!rm && rm.on && !!rm.wing && moved.length > 0 && moved.every(inSkin), worn);
          if (rm && rm.wing) {
            const rig = rm.wing;
            studio.add(m);
            const box = new THREE.Box3().setFromObject(rm.skin);
            const half = 1.05 * Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z), 1);
            const full = outline(m, half, 'behind');
            drive(0);
            const shapes = () => ({
              above: outline(m, half, 'above'),
              behind: outline(m, half, 'behind'),
              above2: outline(m, half, 'above', THREE.DoubleSide),
              behind2: outline(m, half, 'behind', THREE.DoubleSide),
            });
            const whole = shapes();
            // The cut wing put in the whole one's place, its panels at rest.
            rig.set.visible = true;
            for (const w of rig.wholes) w.visible = false;
            const parts = shapes();
            rig.set.visible = false;
            for (const w of rig.wholes) w.visible = true;
            studio.remove(m);
            // Drawn as the game draws it (one side of each triangle) the cut wing may lose nothing. It does gain a few
            // pixels, inside the outline: a downloaded wing is open at its trailing edge, and from behind the view went
            // through it there; the cove's back wall now stands in the way (the C-5: 15 px). So what sticks OUT of
            // the wing is measured with both sides of every triangle drawn, where that gap is shut in both pictures.
            const lost = (p, q) => p.bits.reduce((n, bit, i) => n + (bit && !q.bits[i] ? 1 : 0), 0);
            const gone = [lost(whole.above, parts.above), lost(whole.behind, parts.behind)];
            const d = [differ(whole.above2, parts.above2), differ(whole.behind2, parts.behind2)];
            r.ok(`real flaps: ${id}: flaps up, the outline is the whole wing's (the cut wing in its place, from above and behind)`, whole.above.n > 500 && Math.max(...gone) <= 1 && Math.max(...d) <= 3, `${gone.join(' and ')} px lost, ${d.join(' and ')} differ, of ${whole.above.n} and ${whole.behind.n}`);
            const dFull = differ(whole.behind, full);
            r.ok(`real flaps: ${id}: flaps full, the outline from behind has changed`, dFull > 60, `${dFull} px`);
          }
        }
        drive(0);
      } catch (e) {
        r.ok(`real flaps: ${id}`, false, `ERR ${e && e.message}`);
      }
    }

    /* 3. in flight */
    say('real flaps: the A320 in flight');
    try {
      await sim.startMode('free', { aircraft: 'a320', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true });
      sim.step(0.2);
      const t0 = performance.now();
      while (performance.now() - t0 < 20000) {
        const rm = sim.model.userData.realModel;
        if (rm && rm.on && !rm.hold) break;
        await sleep(100);
        sim.update(1 / 60);
      }
      const m = sim.model;
      const rm = m.userData.realModel;
      const rig = rm && rm.wing;
      r.ok('real flaps: in flight the A320 wears its real wing with flaps of its own', !!rig, rm ? rm.state : 'no real model');
      if (rig) {
        const gl = renderer.getContext();
        const [w, h] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
        const grab = () => {
          renderer.setRenderTarget(null);
          renderer.render(sim.scene, sim.camera);
          const out = new Uint8Array(w * h * 4);
          gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
          return out;
        };
        const set = (f) => {
          for (let i = 0; i < 150; i++) {
            sim.aircraft.flaps = f;
            sim.aircraft.flapsTarget = f;
            m.userData.update(1 / 30, sim.aircraft, sim.weather || {});
          }
          m.updateMatrixWorld(true);
        };
        set(0);
        grab();
        const programs = renderer.info.programs.length;
        const whole = grab();
        rig.set.visible = true;
        for (const x of rig.wholes) x.visible = false;
        const parts = grab();
        rig.set.visible = false;
        for (const x of rig.wholes) x.visible = true;
        let d = 0;
        let worst = 0;
        for (let i = 0; i < whole.length; i += 4) {
          const e = Math.max(Math.abs(whole[i] - parts[i]), Math.abs(whole[i + 1] - parts[i + 1]), Math.abs(whole[i + 2] - parts[i + 2]));
          if (e > 6) d++;
          worst = Math.max(worst, e);
        }
        r.ok('real flaps: flaps up, the frame with the cut wing in place is the same picture', d <= (w * h) / 20000, `${d} of ${w * h} px differ by more than 6/255 (worst ${worst})`);
        set(1);
        const out = grab();
        let moved = 0;
        for (let i = 0; i < whole.length; i += 4) if (Math.abs(whole[i] - out[i]) + Math.abs(whole[i + 1] - out[i + 1]) + Math.abs(whole[i + 2] - out[i + 2]) > 30) moved++;
        r.ok('real flaps: flaps full, the picture has changed', moved > 50, `${moved} px`);
        r.ok('real flaps: running the flaps out compiles no new shader program', renderer.info.programs.length === programs, `${programs} before, ${renderer.info.programs.length} after`);
        set(0);
      }
    } catch (e) {
      r.ok('real flaps: in flight', false, `ERR ${e && e.message}`);
    }
  } finally {
    target.dispose();
    studio.overrideMaterial.dispose();
    sim.autoPauseOnHide = autoPause;
    try {
      if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    } catch (e) {
      /* already there */
    }
  }
}
