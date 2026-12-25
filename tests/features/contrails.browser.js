/**
 * Browser checks for the contrails (src/features/contrails.js) on the real renderer:
 *
 *   1. Low down there is none behind you.
 *   2. Up in the cold there is: one line an engine, drawn white behind the
 *      aeroplane (against the same frame without it), from programs compiled
 *      with the world (the first trail links nothing).
 *   3. A frame with no new place uploads nothing, and a trail is one draw call.
 *   4. The high traffic of the day is up where it is cold enough, each with
 *      a trail already behind it as the flight starts.
 *   5. Come down out of the cold and the trail stops but stays where you
 *      left it, then fades at the end of its life and its slot is free again.
 *   6. PUT SOMEWHERE ELSE (the owner's teleport, a restart) it draws no line
 *      across the sky, and starts again where it now is; a loop is round;
 *      in and out of the cold time after time there is always one behind you.
 *   7. FAR OUT ON THE WORLD MAP, where the whole scene is moved for the draw
 *      (render/render-origin.js), the trail is where it is.
 *   8. None from a helicopter or a thing with no engine, nor in the thin
 *      dry air far above every airliner.
 *   9. THE HIGH AIRLINERS near are real ones: the game's own model in a
 *      parody airline's paint, built and compiled before it is drawn, in the
 *      sky's list (the minimap, mid-air bumps) and not in the tower's; hit,
 *      it falls; far off again it is the boxes and out of the list.
 */
const K = await import('../../src/features/contrails.js');
const THREE = await import('../../src/vendor/three.module.js');
const ORIGIN = await import('../../src/render/render-origin.js');
const SKY = await import('../../src/features/sky.js');

/** The longest step between two neighbouring places of any trail, and the sharpest bend in one (degrees). */
function shape(trails) {
  let gap = 0;
  let bend = 0;
  const at = (tr, row, j) => {
    const n = tr.data.length / 12;
    const o = (row * n + ((((tr.head - j) % n) + n) % n)) * 4;
    return new THREE.Vector3(tr.data[o], tr.data[o + 1], tr.data[o + 2]);
  };
  for (const tr of trails) {
    for (let j = 0; j + 1 < tr.count; j++) {
      gap = Math.max(gap, at(tr, 0, j).distanceTo(at(tr, 0, j + 1)));
      bend = Math.max(bend, at(tr, 2, j).angleTo(at(tr, 2, j + 1)) * 57.29578);
    }
  }
  return { gap, bend };
}

const wait = (ms) => new Promise((f) => setTimeout(f, ms));

export async function check(sim, r) {
  const ui = document.getElementById('ui');
  const ui0 = ui ? ui.style.visibility : '';
  try {
    await sim.startMode('free', { airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 0, map: 'meadow', aircraft: 'a320' });
    K.contrailDay({ life: 300, spread: 0.3 });
    sim.weather.setHour(13);
    if (ui) ui.style.visibility = 'hidden';
    const ac = sim.aircraft;
    const hdg = 0.6;
    const fly = (secs, alt) => {
      for (let t = 0; t < secs; t += 0.1) {
        ac.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -hdg);
        ac.vel.set(Math.sin(hdg) * 235, 0, -Math.cos(hdg) * 235);
        const x = ac.pos.x + Math.sin(hdg) * 23.5;
        const z = ac.pos.z - Math.cos(hdg) * 23.5;
        ac.pos.set(x, alt, z);
        sim.step(0.1);
        ac.pos.set(x, alt, z);
      }
    };
    const progOf = (m) => {
      try {
        return sim.renderer.properties.get(m).currentProgram || null;
      } catch (e) {
        return null;
      }
    };
    for (let i = 0; i < 100 && !K.contrailMaterials().every(progOf); i++) await wait(100);
    const mine0 = K.contrailMaterials().map(progOf);

    // 1. Low down.
    fly(3, 2500);
    let st = K.contrailState();
    r.ok('contrails: at 2,500 m there is none behind you', st.own === 0 && !st.ownTrail, `strength ${st.own}`);

    // 4. The high traffic, as the flight starts.
    r.ok('contrails: the day\'s high traffic is up where it is cold enough, each with a trail already behind it', st.liners.length >= 1 && st.liners.every((L) => L.y >= st.level && L.str > 0.9 && L.points > 5), `${st.liners.length} at ${st.liners.map((L) => `${L.y} m (${L.points} places)`).join(', ')}; full from ${st.level} m today`);

    // 2. Up in the cold.
    const progs0 = new Set(sim.renderer.info.programs);
    fly(14, 11800);
    sim.renderFrame();
    st = K.contrailState();
    const fresh = sim.renderer.info.programs.filter((p) => !progs0.has(p));
    const mine1 = K.contrailMaterials().map(progOf);
    r.ok('contrails: at 11,800 m every engine draws one (an A320: two lines, wound to the wing\'s vortices)', st.own > 0.99 && !!st.ownTrail && st.ownTrail.lines === 2 && st.ownTrail.eng[0] < -3 && st.ownTrail.eng[1] > 3 && st.ownTrail.count > 3, st.ownTrail ? `${st.ownTrail.lines} lines at ${st.ownTrail.eng.slice(0, 2).map((v) => v.toFixed(1)).join(', ')} m, ${st.ownTrail.count} places over ${st.ownTrail.along.toFixed(0)} m` : 'no trail');
    r.ok('contrails: its programs were compiled with the world; the first trail links none of its own', mine0.length === 2 && mine0.every(Boolean) && mine1.every((p, i) => p === mine0[i]) && fresh.every((p) => !mine1.includes(p)), `${mine0.filter(Boolean).length}/2 compiled before, the same two after; the climb linked ${fresh.length} of the game's own (${fresh.map((p) => String(p.name || p.cacheKey).slice(0, 24)).join(', ')})`);

    // The picture: looking straight up at the trail 800 m behind the aeroplane, from 220 m under it (the sky behind it, whatever the day's cloud and snow below).
    const back = new THREE.Vector3(-Math.sin(hdg), 0, Math.cos(hdg));
    const at = ac.pos.clone().addScaledVector(back, 800);
    // By then (3.4 s) each line is on its way out to the vortex and has sunk a little; the texel under the camera is on one of them.
    const shot = () => {
      const c = sim.camera;
      c.position.set(at.x, at.y - 220, at.z);
      c.up.set(Math.sin(hdg), 0, -Math.cos(hdg));
      c.lookAt(at);
      c.fov = 30;
      c.updateProjectionMatrix();
      c.updateMatrixWorld(true);
      sim.renderFrame();
      const gl = sim.renderer.getContext();
      const W = gl.drawingBufferWidth;
      const H = gl.drawingBufferHeight;
      const w = Math.round(W * 0.16);
      const px = new Uint8Array(w * 5 * 4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(Math.round(W / 2 - w / 2), Math.round(H / 2) - 2, w, 5, gl.RGBA, gl.UNSIGNED_BYTE, px);
      // The brightest and the dimmest of a row across the trail.
      let hi = 0;
      let lo = 765;
      const row = [];
      for (let i = 0; i < w; i++) {
        let s = 0;
        for (let j = 0; j < 5; j++) s += px[(j * w + i) * 4] + px[(j * w + i) * 4 + 1] + px[(j * w + i) * 4 + 2];
        s /= 5;
        hi = Math.max(hi, s);
        row.push(s);
        lo = Math.min(lo, s);
      }
      return { hi, lo, row };
    };
    const withIt = shot();
    K.CONTRAILS.on = false;
    sim.step(0.05);
    const without = shot();
    K.CONTRAILS.on = true;
    sim.step(0.05);
    let gain = 0;
    for (let i = 0; i < withIt.row.length; i++) gain = Math.max(gain, withIt.row[i] - without.row[i]);
    r.ok('contrails: the picture: white lines behind the aeroplane where without them there is only the sky', gain > 90 && withIt.hi > 560, `the brightest gain across the trail ${gain.toFixed(0)} of 765 (to ${withIt.hi.toFixed(0)}); without it the row is ${without.lo.toFixed(0)} to ${without.hi.toFixed(0)}`);
    {
      let meshes = 0;
      sim.scene.traverse((o) => {
        if (o.isMesh && o.name === 'contrail' && o.visible) meshes++;
      });
      r.ok('contrails: a trail is one mesh on the shared ribbon (one draw call)', meshes === st.trails && st.trails >= 2 && K.contrailTrails().every((t) => t.mesh.geometry === K.contrailTrails()[0].mesh.geometry), `${meshes} meshes for ${st.trails} trails`);
    }

    // 3. Frames with no new place upload nothing.
    {
      const own = K.contrailTrails().find((t) => t.src && t.live && t.mat.uniforms.uEng.value.x < -3 && Math.abs(t.mat.uniforms.uNow.value.y - ac.pos.y) < 50);
      const v0 = own ? own.tex.version : -1;
      const n0 = own ? own.mat.uniforms.uNow.value.x : 0;
      for (let i = 0; i < 4; i++) {
        ac.vel.set(Math.sin(hdg) * 235, 0, -Math.cos(hdg) * 235);
        sim.step(1 / 120);
      }
      r.ok('contrails: frames with no new place upload nothing (the newest end moves by uniforms)', !!own && own.tex.version - v0 <= 1 && own.mat.uniforms.uNow.value.x !== n0, own ? `${own.tex.version - v0} texture uploads in 4 frames` : 'own trail not found');
    }

    // 5. Down out of the cold: it stops, stays, then fades.
    const places = st.ownTrail.count;
    fly(2, 4000);
    st = K.contrailState();
    const left = K.contrailTrails().filter((t) => !t.live && t.count > 0);
    r.ok('contrails: come down out of the cold and it stops, but the trail you drew is still there', st.own === 0 && !st.ownTrail && left.length === 1 && left[0].count >= places && left[0].mesh.visible, `${left.length} trail left behind with ${left.length ? left[0].count : 0} places`);
    K.contrailDay({ life: 6, spread: 0.05 });
    fly(8.5, 4000);
    const gone = K.contrailTrails().filter((t) => !t.live && t.count > 0);
    r.ok('contrails: at the end of its life it has gone and its slot is free again', gone.length === 0 && !left[0].mesh.visible);

    // 6. Put somewhere else; a loop; in and out of the cold.
    K.contrailDay({ life: 300, spread: 0.3 });
    fly(8, 11800);
    ac.pos.x += 20000;
    fly(4, 11800);
    {
      const s = shape(K.contrailTrails());
      const now = K.contrailState().ownTrail;
      r.ok('contrails: put 20 km away it draws no line there, leaves the old trail and starts a new one', s.gap < 1600 && !!now && now.count >= 2 && now.along < 1200, `the longest step in any trail ${s.gap.toFixed(0)} m; the new one ${now ? now.along.toFixed(0) : '-'} m long`);
    }
    {
      const R = 1000;
      const c = ac.pos.clone();
      for (let t = 0; t < 27; t += 0.05) {
        const a = (235 * t) / R;
        const p = new THREE.Vector3(c.x, c.y + R * (1 - Math.cos(a)), c.z - R * Math.sin(a));
        ac.pos.copy(p);
        ac.vel.set(0, 235 * Math.sin(a), -235 * Math.cos(a));
        ac.quat.setFromAxisAngle(new THREE.Vector3(1, 0, 0), a);
        sim.step(0.05);
        ac.pos.copy(p);
      }
      const s = shape(K.contrailTrails().filter((t) => t.live));
      // (It joins the loop on another heading than it flew before: that one corner is the test's own.)
      const own = K.contrailTrails().find((t) => t.live && t.src && Math.abs(t.src.pos.y - ac.pos.y) < 60 && t.src.pos.distanceTo(ac.pos) < 100);
      let worst = 0;
      if (own) {
        const n = own.data.length / 12;
        for (let j = 0; j < Math.min(own.count - 2, 30); j++) {
          const o = (2 * n + ((((own.head - j) % n) + n) % n)) * 4;
          const q = (2 * n + ((((own.head - j - 1) % n) + n) % n)) * 4;
          worst = Math.max(worst, new THREE.Vector3(own.data[o], own.data[o + 1], own.data[o + 2]).angleTo(new THREE.Vector3(own.data[q], own.data[q + 1], own.data[q + 2])) * 57.29578);
        }
      }
      r.ok('contrails: a loop is drawn round, not as a polygon', !!own && worst > 2 && worst < 10, `${worst.toFixed(1)}° at most between two places of a 1,000 m loop (longest step ${s.gap.toFixed(0)} m)`);
    }
    for (let i = 0; i < 6; i++) {
      fly(2.5, 4000);
      fly(3, 11800);
    }
    st = K.contrailState();
    r.ok('contrails: in and out of the cold six times and there is still one behind you', !!st.ownTrail && st.own > 0.9, `${st.trails} trails in the sky`);

    // 7. The picture again, with the draw's origin moved to the camera as far out on the World Map.
    {
      ac.pos.x = 60000;
      fly(14, 11800);
      at.copy(ac.pos).addScaledVector(back, 800);
      ORIGIN.setRenderOrigin({ snap: 4096, minDist: 24000 });
      let g2 = 0;
      let hi = 0;
      try {
        const a = shot();
        K.CONTRAILS.on = false;
        sim.step(0.05);
        const b = shot();
        for (let i = 0; i < a.row.length; i++) g2 = Math.max(g2, a.row[i] - b.row[i]);
        hi = a.hi;
      } finally {
        ORIGIN.setRenderOrigin(null);
        K.CONTRAILS.on = true;
        sim.step(0.05);
      }
      r.ok('contrails: 60 km out, with the draw\'s origin moved to the camera, the trail is still behind the aeroplane', g2 > 90, `the brightest gain across it ${g2.toFixed(0)} of 765 (to ${hi.toFixed(0)})`);
    }

    // 8. Too high; and those with nothing to make one.
    fly(3, 26000);
    st = K.contrailState();
    r.ok('contrails: at 26,000 m, in the thin dry air, there is none', st.own === 0 && !st.ownTrail, `strength ${st.own.toFixed(2)}`);
    {
      const got = [];
      for (const id of ['harrier', 'sleigh']) {
        await sim.startMode('free', { airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 0, map: 'meadow', aircraft: id });
        fly(3, 11800);
        got.push(`${sim.aircraftType.id} ${K.contrailState().own.toFixed(2)}`);
      }
      r.ok('contrails: a helicopter and Santa\'s sleigh leave none', got.join() === 'harrier 0.00,sleigh 0.00', got.join(', '));
    }

    // 9. The high airliners, near.
    {
      // (In the fighter: an airliner of your own would have some of its programs made already.)
      await sim.startMode('free', { airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 0, map: 'meadow', aircraft: 'tempest' });
      fly(0.3, 3000);
      const L = K.contrailLiners()[0];
      const beside = (off, n = 1, up = 0) => {
        for (let k = 0; k < n; k++) {
          ac.pos.copy(L.src.pos).addScaledVector(L.src.right, off);
          ac.pos.y += up;
          ac.vel.copy(L.vel);
          ac.quat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(-L.c.dx, -L.c.dz));
          sim.step(1 / 60);
        }
      };
      const now = () => K.contrailState().liners[0];
      const inList = () => SKY.bodies().filter((b) => b === L.body && L.body).length;
      beside(20000, 2);
      const far = now();
      const farBuilt = !!L.slot;
      beside(2100, 3);
      for (let i = 0; i < 900 && !(L.slot && L.slot.ready); i++) {
        await wait(25);
        beside(2100);
      }
      // Its own programs, from the moment it may be drawn: seven seconds beside it (the scene's dressers go round every two), then near.
      const progs = () => {
        const out = new Map();
        L.slot.model.traverse((o) => {
          for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) {
            const p = sim.renderer.properties.get(m).currentProgram;
            if (p) out.set(m, p);
          }
        });
        return out;
      };
      const p0 = progs();
      // (Every program there is: a material on an instanced and on a plain mesh has two, and goes back and forth.)
      const had = new Set(sim.renderer.info.programs);
      for (let i = 0; i < 140; i++) {
        beside(2100);
        if (i % 10 === 0) sim.renderFrame();
        await wait(50);
      }
      beside(400, 10);
      sim.renderFrame();
      const near = now();
      const again = [...progs()].filter(([, p]) => !had.has(p));
      const linked = again.length;
      r.ok('contrails: far off a high airliner is a few boxes with nothing built for it', far.boxes && !far.model && !far.body && !farBuilt);
      r.ok('contrails: near, it is the game\'s own model of a real type in an airline\'s paint, and drawing it links nothing', near.model && !near.boxes && /\|/.test(near.paint) && p0.size > 5 && linked === 0, `${near.name}, ${near.paint}; ${p0.size} of its materials compiled before it was drawn, ${linked} again after (${again.slice(0, 3).map(([m]) => m.name || m.type).join(', ')})`);
      r.ok('contrails: near, it is in the sky\'s list once (the minimap, mid-air bumps) and not in the tower\'s traffic', inList() === 1 && !(sim.traffic || []).some((t) => t === L.body || t.pos === L.src.pos));
      // Another flight's worth of seconds first: nothing is hit in the first three.
      beside(400, 200);
      const y0 = L.src.pos.y;
      L.body.hit(sim, {});
      for (let i = 0; i < 240; i++) {
        ac.pos.set(L.src.pos.x + 900, 11000, L.src.pos.z);
        ac.vel.copy(L.vel);
        ac.vel.y = 0;
        sim.step(1 / 60);
      }
      const down = now();
      r.ok('contrails: hit, it falls and its trail stops', down.down && L.src.pos.y < y0 - 50 && !L.src.trail && Number.isFinite(L.src.pos.y), `${(y0 - L.src.pos.y).toFixed(0)} m down in 4 s`);
      L.src.pos.y = -5;
      sim.step(1 / 60);
      sim.step(1 / 60);
      const after = now();
      r.ok('contrails: and once down it is gone, and another one is on its way far off', !after.down && !after.model && !after.body && after.y >= K.contrailState().level && L.src.pos.distanceTo(ac.pos) > 30000, `${after.name} at ${after.y.toFixed(0)} m, ${(L.src.pos.distanceTo(ac.pos) / 1000).toFixed(0)} km away`);
    }
  } finally {
    K.CONTRAILS.on = true;
    if (ui) ui.style.visibility = ui0;
    sim.camera.fov = 68;
    sim.camera.up.set(0, 1, 0);
    sim.camera.updateProjectionMatrix();
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
