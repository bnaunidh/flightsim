/**
 * Browser checks for the glory and the aircraft's shadow on the cloud
 * (src/features/glory.js), on the real renderer (Medium and up):
 *
 *   1. Under the layer, at night and with the feature off: nothing drawn.
 *   2. Over solid cloud with the sun up it is drawn, centred on the eye's
 *      antisolar point; its two programs were compiled with the world, and
 *      the first time it shows links nothing.
 *   3. THE PICTURE: against the same frame without it, the middle is
 *      untouched; on the blue ring the blue is kept and the red taken; on the red ring the
 *      red is kept and the blue taken (blue inside, red outside); 9° out
 *      nothing has changed.
 *   4. Over a hole in the layer nothing is tinted (the sea is not a cloud).
 *   5. The shadow: low over the cloud the aircraft's shadow darkens the cloud
 *      at its own antisolar point; three kilometres up it is gone.
 *   6. NO POP: climbing out of the cloud half a metre a frame, neither the
 *      rings nor the shadow ever jumps; and with the flying stopped (a
 *      replay, the crash camera) and the eye gone elsewhere, neither stays
 *      behind on the cloud.
 */
const G = await import('../../src/features/glory.js');
const O = await import('../../src/features/glory/optics.js');
const THREE = await import('../../src/vendor/three.module.js');

const wait = (ms) => new Promise((f) => setTimeout(f, ms));

function aim(sim, dir, fov) {
  const c = sim.camera;
  c.up.set(0, 1, 0);
  c.lookAt(c.position.clone().add(dir));
  c.fov = fov;
  c.updateProjectionMatrix();
  c.updateMatrixWorld(true);
  sim.renderFrame();
}

/** The picture's pixel at a world direction from the eye, averaged over a few pixels: [r, g, b] 0..255. */
function pixelAt(sim, dir, half = 2) {
  const gl = sim.renderer.getContext();
  const W = gl.drawingBufferWidth;
  const H = gl.drawingBufferHeight;
  const p = sim.camera.position.clone().addScaledVector(dir, 1000).project(sim.camera);
  const x = Math.round((p.x * 0.5 + 0.5) * W);
  const y = Math.round((p.y * 0.5 + 0.5) * H);
  const n = half * 2 + 1;
  const px = new Uint8Array(n * n * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(x - half, y - half, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const out = [0, 0, 0];
  for (let i = 0; i < n * n; i++) for (let k = 0; k < 3; k++) out[k] += px[i * 4 + k] / (n * n);
  return out;
}

/** A direction `deg` away from `axis`, toward `side` (any vector not along it). */
function offAxis(axis, side, deg) {
  const perp = side.clone().addScaledVector(axis, -side.dot(axis)).normalize();
  return axis.clone().multiplyScalar(Math.cos(deg * O.DEG)).addScaledVector(perp, Math.sin(deg * O.DEG)).normalize();
}

export async function check(sim, r) {
  const ui = document.getElementById('ui');
  const ui0 = ui ? ui.style.visibility : '';
  try {
    await sim.startMode('free', { airborne: true, time: 'day', condition: 'cloudy', windSpeedKts: 0, windDirDeg: 0, map: 'meadow', aircraft: 'skylark' });
    sim.weather.setHour(14.5);
    sim.step(0.5);
    const q = sim.settings.performanceMode ? 'low' : sim.qualityBuilt || sim.settings.quality;
    const L = sim.clouds.layer;
    if (q === 'low' || !L) {
      r.ok('glory: Low builds none of it', G.gloryMaterials().length === 0 && !G.gloryState().on, `quality ${q}`);
      return;
    }
    if (ui) ui.style.visibility = 'hidden';
    const ac = sim.aircraft;
    const sun = sim.weather.sunDirection().clone();
    const anti = sun.clone().multiplyScalar(-1);
    const progOf = (m) => {
      try {
        return sim.renderer.properties.get(m).currentProgram || null;
      } catch (e) {
        return null;
      }
    };
    for (let i = 0; i < 100 && !G.gloryMaterials().every(progOf); i++) await wait(100);
    const mine0 = G.gloryMaterials().map(progOf);
    /** Whose a program is: the first thing in the scene that has it. */
    const wears = (p) => {
      let who = 'nothing in the scene (a shadow)';
      sim.scene.traverse((o) => {
        if (!/^nothing/.test(who) || ![].concat(o.material || []).some((m) => progOf(m) === p)) return;
        const path = [];
        for (let q = o; q && q !== sim.scene; q = q.parent) if (q.name) path.push(q.name);
        who = path.join(' < ') || o.type;
      });
      return who;
    };

    // 1. Under the layer: nothing.
    ac.pos.y = Math.max(200, L.base - 300);
    sim.step(0.3);
    r.ok('glory: under the cloud layer nothing is drawn', !G.gloryState().on, `eye ${sim.camera.position.y.toFixed(0)} m, base ${L.base.toFixed(0)} m`);

    // A place well inside solid cloud, and one well inside a hole.
    const find = (want) => {
      for (let x = -30000; x <= 30000; x += 1500) {
        for (let z = -30000; z <= 30000; z += 1500) {
          let ok = true;
          for (let dx = -3000; dx <= 3000 && ok; dx += 1000) for (let dz = -3000; dz <= 3000 && ok; dz += 1000) if (Math.abs(L.gapMask(x + dx, z + dz) - want) > 0.01) ok = false;
          if (ok) return [x, z];
        }
      }
      return null;
    };
    const solid = find(1);
    const hole = find(0);
    const hdg = Math.atan2(-sun.x, sun.z);
    const put = (at, over) => {
      ac.pos.x = at[0];
      ac.pos.z = at[1];
      ac.pos.y = 3048 + over;
      ac.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -hdg);
      if (ac.vel) ac.vel.set(Math.sin(hdg) * 55, 0, -Math.cos(hdg) * 55);
      sim.step(1.5);
      ac.pos.y = 3048 + over;
      sim.step(0.05);
    };

    // 2. Over solid cloud, the sun up.
    {
      // What arrives late on a slow machine (the aeroplane's own Christmas paint, its shadow's programs) first: 3 s with nothing new.
      // (In the season its paint is made in the flight's own frames, some hundreds of them in: until it is on.)
      const season = (await import('../../src/features/festive/snow.js')).debug().on;
      // (Flying on meanwhile: what dresses the scene every two seconds, features/textures-hd.js, does it in the flight's own frames.)
      let n = -1;
      for (let i = 0, still = 0; i < 240 && still < 12; i++) {
        for (let j = 0; j < 6; j++) {
          sim.update(1 / 60);
          sim.renderFrame();
        }
        const k = sim.renderer.info.programs.length;
        still = k === n && (!season || sim.model.getObjectByName('Holiday livery')) ? still + 1 : 0;
        n = k;
        await wait(250);
      }
    }
    // The same move once without the glory: what it is the first to draw of the game's own (the aeroplane's detail-map skin,
    // where nothing has warmed it) is not the glory's. After it, the glory may add nothing.
    let offDrawn = true;
    try {
      G.GLORY.on = false;
      offDrawn = false;
      // (Until it twice brings nothing new: a carrier or a town comes into view a second or two after the move.)
      for (let i = 0, clean = 0; i < 12 && clean < 2; i++) {
        const n = new Set(sim.renderer.info.programs);
        put(solid, 260);
        aim(sim, anti, 40);
        sim.renderFrame();
        offDrawn = offDrawn || G.gloryState().on;
        clean = sim.renderer.info.programs.some((p) => !n.has(p)) ? 0 : clean + 1;
        await wait(250);
      }
    } finally {
      G.GLORY.on = true;
    }
    r.ok('glory: switched off, the same move over the cloud draws none', !offDrawn);
    const progs0 = new Set(sim.renderer.info.programs);
    put(solid, 260);
    aim(sim, anti, 40);
    const st = G.gloryState();
    const fresh = sim.renderer.info.programs.filter((p) => !progs0.has(p));
    const mine1 = G.gloryMaterials().map(progOf);
    r.ok('glory: over solid cloud with the sun up it is drawn at full strength', !!solid && st.on && st.strength > 0.9 && st.height > 100, `strength ${st.strength.toFixed(2)}, ${st.height.toFixed(0)} m over the top, ${st.dist.toFixed(0)} m away, sun ${(Math.asin(sun.y) / O.DEG).toFixed(0)}° up`);
    r.ok('glory: its programs were compiled with the world; the first time it shows links nothing', mine0.length === 2 && mine0.every(Boolean) && mine1.every((p, i) => p === mine0[i]) && fresh.length === 0, `${mine0.filter(Boolean).length}/2 compiled before; ${fresh.length} new programs when it showed (${fresh.map((p) => `${String(p.name || p.cacheKey).slice(0, 24)} on ${wears(p)}`).join(', ')})`);
    {
      const eye = sim.camera.position;
      const d = new THREE.Vector3(st.at[0] - eye.x, st.at[1] - eye.y, st.at[2] - eye.z).normalize();
      r.ok('glory: it is centred on the point straight down-sun of the eye', d.dot(anti) > 0.999999, `${(Math.acos(Math.min(1, d.dot(anti))) / O.DEG).toFixed(4)}° off`);
    }

    // 3. The picture, against the same frame without it.
    {
      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(sim.camera.quaternion);
      const dirs = { middle: anti, blue: offAxis(anti, side, O.RING_DEG[2]), red: offAxis(anti, side, O.RING_DEG[0]), outside: offAxis(anti, side, 9) };
      const on = {};
      const off = {};
      for (const k of Object.keys(dirs)) on[k] = pixelAt(sim, dirs[k]);
      G.GLORY.on = false;
      sim.step(0.02);
      aim(sim, anti, 40);
      const hidden = !G.gloryState().on;
      for (const k of Object.keys(dirs)) off[k] = pixelAt(sim, dirs[k]);
      G.GLORY.on = true;
      sim.step(0.02);
      const ratio = (k) => on[k].map((v, i) => v / Math.max(1, off[k][i]));
      const mid = ratio('middle');
      const bl = ratio('blue');
      const rd = ratio('red');
      const out = ratio('outside');
      const f = (a) => a.map((v) => v.toFixed(3)).join(', ');
      r.ok('glory: switched off, it is not drawn', hidden);
      // The middle is where the aircraft's shadow may lie (from the chase view, just beside it): the rings' own tint there is nil.
      r.ok('glory: the picture: on the blue ring the blue is kept and the red taken; on the red ring the red is kept and the blue taken; 9° out nothing has changed', bl[2] > 0.97 && bl[0] < bl[2] - 0.03 && rd[0] > 0.97 && rd[2] < rd[0] - 0.03 && out.every((v) => Math.abs(v - 1) < 0.012) && mid.every((v) => v > 0.6 && v <= 1.012),
        `middle ${f(mid)}; blue ring ${f(bl)}; red ring ${f(rd)}; at 9° ${f(out)} (the cloud there: ${off.red.map((v) => v.toFixed(0)).join(', ')})`);
    }

    // 5. The shadow: low over the cloud, at the aircraft's own antisolar point; gone three kilometres up.
    {
      put(solid, 45);
      aim(sim, anti, 40);
      const low = G.gloryState();
      const eye = sim.camera.position;
      const sd = new THREE.Vector3(low.shadowAt[0] - eye.x, low.shadowAt[1] - eye.y, low.shadowAt[2] - eye.z).normalize();
      aim(sim, sd, 30);
      const withIt = pixelAt(sim, sd, 1);
      G.GLORY.on = false;
      sim.step(0.02);
      aim(sim, sd, 30);
      const without = pixelAt(sim, sd, 1);
      G.GLORY.on = true;
      sim.step(0.02);
      put(solid, 3000);
      const high = G.gloryState();
      const k = withIt.reduce((a, b) => a + b, 0) / Math.max(1, without.reduce((a, b) => a + b, 0));
      r.ok('glory: low over the cloud the aircraft\'s shadow darkens it at its own antisolar point; 3 km up the shadow has gone', low.shadow > 0.3 && k < 0.9 && k > 0.4 && high.shadow < 0.05, `45 m up: shadow ${low.shadow.toFixed(2)}, the cloud there ${(k * 100).toFixed(0)}% as bright; 3,000 m up: ${high.shadow.toFixed(3)}`);
    }

    // 4. Over a hole in the layer: the sea is not a cloud.
    if (hole) {
      put(hole, 260);
      aim(sim, anti, 40);
      const side = new THREE.Vector3(1, 0, 0).applyQuaternion(sim.camera.quaternion);
      const d = offAxis(anti, side, O.RING_DEG[0]);
      const a = pixelAt(sim, d);
      G.GLORY.on = false;
      sim.step(0.02);
      aim(sim, anti, 40);
      const b = pixelAt(sim, d);
      G.GLORY.on = true;
      r.ok('glory: over a hole in the layer nothing is tinted', a.every((v, i) => Math.abs(v - b[i]) < 2.5), `with ${a.map((v) => v.toFixed(0)).join(', ')}; without ${b.map((v) => v.toFixed(0)).join(', ')}`);
    } else r.ok('glory: over a hole in the layer nothing is tinted', true, 'no hole wide enough in this sky: not measured');

    // 6. Up through the tops, half a metre a frame.
    {
      let was = null;
      let dg = 0;
      let ds = 0;
      let most = 0;
      put(solid, -900);
      for (let y = 2300; y < 3300; y += 0.5) {
        ac.pos.set(solid[0], y, solid[1]);
        ac.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -hdg);
        ac.vel.set(Math.sin(hdg) * 55, 0, -Math.cos(hdg) * 55);
        sim.update(1 / 30);
        const g = G.gloryState();
        const now = [g.on ? g.strength : 0, g.on ? g.shadow : 0];
        if (was) {
          dg = Math.max(dg, Math.abs(now[0] - was[0]));
          ds = Math.max(ds, Math.abs(now[1] - was[1]));
        }
        most = Math.max(most, now[1]);
        was = now;
      }
      r.ok('glory: climbing up out of the cloud the rings and the shadow come in a little at a time', was[0] > 0.9 && most > 0.2 && dg < 0.12 && ds < 0.12, `the biggest step from one frame to the next: rings ${dg.toFixed(3)}, shadow ${ds.toFixed(3)}`);
    }
    {
      put(solid, 120);
      const shown = () => {
        sim.renderFrame();
        const g = G.gloryMaterials()[0].uniforms.uGlory.value;
        return [g.y, g.z];
      };
      const live = shown();
      const st0 = sim.state;
      sim.state = 'paused';
      let still;
      let gone;
      try {
        still = shown();
        sim.camera.position.x += 300;
        sim.camera.updateMatrixWorld(true);
        gone = shown();
      } finally {
        sim.camera.position.x -= 300;
        sim.camera.updateMatrixWorld(true);
        sim.state = st0;
      }
      const back = shown();
      // From a window seat (features/passenger, interiors/walk.js: riding the aeroplane itself) and aboard something else.
      const riding0 = sim.riding;
      let seat;
      let other;
      try {
        sim.riding = ac;
        put(solid, 120);
        seat = G.gloryState().shadow;
        sim.riding = {};
        put(solid, 120);
        other = G.gloryState().shadow;
      } finally {
        sim.riding = riding0;
      }
      r.ok('glory: a passenger sees the shadow of the aeroplane from its window; aboard something else, not', seat > 0.1 && other === 0, `shadow ${seat.toFixed(2)} from a seat in it, ${other.toFixed(2)} aboard another`);
      r.ok('glory: paused it stays; seen from elsewhere with the flying stopped (a replay) nothing is left on the cloud', live[0] > 0.9 && live[1] > 0.1 && still[0] === live[0] && still[1] === live[1] && gone[0] === 0 && gone[1] === 0 && back[0] === live[0], `rings and shadow: flying ${live.map((v) => v.toFixed(2)).join('/')}, paused ${still.map((v) => v.toFixed(2)).join('/')}, 300 m away ${gone.join('/')}`);
    }

    // 1b. At night: nothing.
    put(solid, 260);
    sim.weather.setTime('night');
    sim.step(0.5);
    r.ok('glory: at night nothing is drawn', !G.gloryState().on);
  } finally {
    G.GLORY.on = true;
    if (ui) ui.style.visibility = ui0;
    sim.camera.fov = 68;
    sim.camera.updateProjectionMatrix();
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
