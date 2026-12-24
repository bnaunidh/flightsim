/**
 * THE HOLIDAYS ON THE AEROPLANES, in the page (features/festive/planes.js).
 *
 *   node one-check-named.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/festive-planes.browser.js check "" 1
 *
 *   - EACH TYPE (a trainer, three airliners, a freighter giant, two fighters, two
 *     helicopters, flown as the player's own, in whatever skin the game gives
 *     it): the livery layer is on it — a snowflake and a title — and it is ON
 *     THE SKIN: every decal vertex has hull under it, 12 mm away (a ray back
 *     down its normal), and lies inside the model's own bounds;
 *   - VISIBLE FROM BEHIND (the owner, 2026-12-14: "planes should have
 *     decorations" — they had them, on the two sides the chase camera never
 *     sees): each airliner wears snowflakes down its spine, a red, gold and
 *     green band over its crown, a line along each shoulder, a billboard
 *     title and snowflakes on the fin itself; and in the chase view the
 *     dress changes thousands of pixels of the picture (drawn with it and
 *     without, read back off the canvas);
 *   - the title reads the right way round on both sides;
 *   - one draw per aeroplane, one material for all of them, nothing animated;
 *   - at the hub: the airport traffic's aeroplanes wear it; the parked
 *     airliners each have a wreath resting on the nose (round its axis, on the
 *     bake it is drawn from) and, after dark only, steady door lights;
 *   - the "on the aircraft" box off takes it all off and leaves the fields'
 *     decorations up; Off takes everything;
 *   - COST on High at the hub with traffic: the draw calls it adds, and the
 *     frame time with it and without;
 *   - FLASH SAFETY with the flicker probe (tests/flicker-probe.js): the hub at
 *     night, parked and flying past, decorated: under the game's own limits,
 *     and no more than the same scene bare.
 */
export const id = 'festive-planes';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const TYPES = ['skylark', 'a320', 'b737', 'b747', 'a380', 'c5', 'f22', 'fa18', 'harrier', 'uh60', 'bell407'];
/** The airliners: each must wear the whole crown dress (what the camera behind it sees). */
export const AIRLINERS = ['a320', 'b737', 'b747', 'a380'];
/** ...and these at least something on the hull's back. */
export const BACKED = ['skylark', 'c5', 'uh60', 'bell407'];

async function fly(sim, opts = {}) {
  await sim.startMode('free', { loadingScreen: false, time: 'day', condition: 'clear', ...opts });
  if (sim.state === 'paused') sim.resume();
  for (let i = 0; i < 20; i++) sim.step(1 / 30);
  await sleep(150);
  for (let i = 0; i < 10; i++) sim.step(1 / 30);
}

async function planesModule(sim, F) {
  for (let i = 0; i < 100; i++) {
    const d = F.festiveDebug();
    if (d.whenReady) await d.whenReady();
    if (d.planes && d.planes.debug) return d.planes;
    sim.step(1 / 30);
    await sleep(30);
  }
  return null;
}

/** Wait for the player's own real skin (if it has one) to arrive, so the fit is of what is drawn. */
async function skinSettled(sim) {
  for (let i = 0; i < 150; i++) {
    const rm = sim.model && sim.model.userData && sim.model.userData.realModel;
    if (!rm || typeof rm !== 'object' || rm.state !== 'loading') break;
    sim.step(1 / 30);
    await sleep(60);
  }
  for (let i = 0; i < 6; i++) sim.step(1 / 30);
}

function named(sim, re) {
  const out = [];
  sim.scene.traverse((o) => re.test(o.name) && out.push(o));
  return out;
}

export async function check(sim, r, say = () => {}) {
  const THREE = await import('../../src/vendor/three.module.js');
  const F = await import('../../src/features/festive.js');
  const before = { festive: sim.settings.festive, planes: sim.settings.festivePlanes, map: sim.settings.map, quality: sim.settings.quality, aircraft: sim.menus.chosenAircraft };
  const set = (k, v) => {
    sim.settings[k] = v;
    sim.applySetting(k, v);
    F.festiveDebug().refresh(sim);
  };
  try {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    set('festive', 'on');
    set('festivePlanes', true);
    if (sim.settings.map !== 'gateway') {
      sim.setMap('gateway');
      await sleep(300);
    }

    /* ---- each type, as the player's own ---- */
    let PL = null;
    for (const type of TYPES) {
      say(`festive-planes: ${type}`);
      if (sim.state !== 'menu') sim.quitToMenu();
      await fly(sim, { aircraft: type });
      PL = PL || (await planesModule(sim, F));
      if (!PL) {
        r.ok('festive-planes: the aeroplanes\' module loads while the decorations are up', false);
        return;
      }
      await skinSettled(sim);
      PL.flush(sim);
      const T = PL.debug().tracked.find((t) => t.model === sim.model);
      const got = sim.aircraftType && sim.aircraftType.id;
      const roles = T ? T.patches.map((p) => `${p.role}${p.side > 0 ? 'R' : 'L'}`) : [];
      r.ok(`festive-planes: ${type} — the livery layer is on it (a snowflake and a title, at least two decals)`, got === type && !!T && T.dressed && T.patches.length >= 2 && roles.some((x) => /^title/.test(x)) && roles.some((x) => /^flake/.test(x)),
        T ? `flying ${got}; ${roles.join(' ')}; skin ${T.sig}` : `flying ${got}; not tracked`);
      if (!T || !T.dressed) continue;
      const gap = PL.skinGap(sim.model);
      r.ok(`festive-planes: ${type} — every decal vertex has skin under it, within 2 cm of its 12 mm lift (ON the skin, not floating, not sunk)`, !!gap && gap.n > 0 && gap.misses === 0 && gap.maxGap < 0.02,
        gap ? `${gap.n} vertices, ${gap.misses} over nothing, worst ${(gap.maxGap * 1000).toFixed(1)} mm` : 'no measure');
      // NOT ON A PART THAT MOVES: every control hard over, the flaps and the gear run, and the decals are still on the skin.
      {
        const ac = sim.aircraft;
        const drive = (c, flaps, gear, air = false) => {
          const fake = Object.create(ac);
          Object.defineProperties(fake, { controls: { value: { ...ac.controls, ...c } }, flaps: { value: flaps }, gearPos: { value: gear }, gearDown: { value: gear > 0.5 } });
          // Off its wheels (the airframe rides up on its springs: the decals must ride with it).
          if (air) Object.defineProperties(fake, { pos: { value: ac.pos.clone().setY(ac.pos.y + 300) }, onGround: { value: false }, agl: { value: 300 }, alt: { value: (ac.alt || 0) + 300 } });
          for (let i = 0; i < 90; i++) sim.model.userData.update(1 / 30, fake, sim.weather);
        };
        let worst = 0;
        let over = 0;
        let hidden = 0;
        for (const [c, f, g, air] of [[{ pitch: 1, roll: 1, yaw: 1 }, 1, 1, false], [{ pitch: -1, roll: -1, yaw: -1 }, 0, 1, false], [{ pitch: 0.5, roll: 0, yaw: 0 }, 0.3, 1, true]]) {
          drive(c, f, g, air);
          // (Twice: a part found moving is struck off, and the decal laid again clear of it.)
          PL.flush(sim);
          drive(c, f, g, air);
          PL.flush(sim);
          // (The F/A-18's flaps out swap its skin for the cut one: the dress went with it.)
          if (!(PL.lieOn(sim.model) || {}).shown) hidden++;
          const g2 = PL.skinGap(sim.model);
          if (g2) {
            worst = Math.max(worst, g2.maxGap);
            over += g2.misses;
          } else over++;
        }
        drive({ pitch: 0, roll: 0, yaw: 0 }, ac.flaps || 0, 1);
        PL.flush(sim);
        const g3 = PL.skinGap(sim.model);
        const T2 = PL.debug().tracked.find((t) => t.model === sim.model);
        r.ok(`festive-planes: ${type} — with the rudder, the elevator and the ailerons hard over (both ways), the flaps run, and lifted off its wheels, every decal is still on the skin: none lies on a part that moves, and all ride with the airframe, drawn throughout`, over === 0 && hidden === 0 && worst < 0.02 && !!g3 && g3.misses === 0 && g3.maxGap < 0.02 && !!T2 && T2.dressed && T2.patches.length >= 2,
          `worst ${(worst * 1000).toFixed(1)} mm deflected, ${g3 ? (g3.maxGap * 1000).toFixed(1) : '-'} mm back at neutral, ${over} over nothing, hidden ${hidden} of 3 times; ${T2 ? T2.patches.length : 0} decals; struck off: ${PL.debug().avoided.filter((x) => x.startsWith(type + '|')).join('; ') || 'none'}`);
      }
      // WHERE THE CHASE CAMERA LOOKS: the hull's back.
      {
        const crown = T.patches.filter((p) => p.role === 'crown');
        const wraps = T.patches.filter((p) => p.role === 'band' && p.side === 0);
        const lineR = T.patches.filter((p) => p.role === 'band' && p.side > 0);
        const lineL = T.patches.filter((p) => p.role === 'band' && p.side < 0);
        const titleW = Math.max(0, ...T.patches.filter((p) => p.role === 'title').map((p) => p.w));
        const fins = T.patches.filter((p) => p.role === 'flake');
        const finW = Math.max(0, ...fins.map((p) => p.w));
        const what = `${crown.length} snowflakes on the spine (${crown.map((p) => p.w.toFixed(1)).join(', ')} m), ${wraps.length} bands over the crown, shoulder lines ${lineR.length}+${lineL.length} runs (${lineR.concat(lineL).reduce((s, p) => s + p.w, 0).toFixed(0)} m), title ${titleW.toFixed(1)} m, ${fins.length} fin snowflakes (largest ${finW.toFixed(1)} m)`;
        if (AIRLINERS.includes(type)) {
          r.ok(`festive-planes: ${type} — dressed where the chase camera looks: three or more snowflakes down the spine (a metre or more), a band over the crown, a line along each shoulder; a billboard title (4 m or more) and snowflakes ON the fin (1.2 m or more)`,
            crown.length >= 3 && crown.every((p) => p.w >= 1) && wraps.length >= 1 && lineR.length >= 1 && lineL.length >= 1 && titleW >= 4 && finW >= 1.2 && !!T.fin && fins.every((p) => Math.abs(p.at[0]) < 1.2), what);
        } else if (BACKED.includes(type)) {
          r.ok(`festive-planes: ${type} — something of the dress is on its back (a snowflake or a band)`, crown.length + wraps.length >= 1, what);
        } else say(`festive-planes: ${type}: ${what}`);
        if (type === 'a320') {
          // Drawn in the chase view with the dress and without it, read back off the canvas: how much of the picture it changes.
          sim.rig.setMode('chase');
          for (let i = 0; i < 12; i++) sim.step(1 / 30);
          const gl = sim.renderer.getContext();
          const W = gl.drawingBufferWidth;
          const H = gl.drawingBufferHeight;
          const grab = () => {
            if (sim.renderFrame) sim.renderFrame();
            else sim.renderer.render(sim.scene, sim.camera);
            const px = new Uint8Array(W * H * 4);
            gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
            return px;
          };
          const dec = [];
          sim.model.traverse((o) => o.name === 'Holiday dressing' && dec.push(o));
          const withIt = grab();
          for (const o of dec) o.visible = false;
          const bare = grab();
          for (const o of dec) o.visible = true;
          let changed = 0;
          for (let i = 0; i < withIt.length; i += 4) if (Math.abs(withIt[i] - bare[i]) + Math.abs(withIt[i + 1] - bare[i + 1]) + Math.abs(withIt[i + 2] - bare[i + 2]) > 60) changed++;
          r.ok('festive-planes: a320 — IN THE CHASE VIEW the dress is plainly there: it changes 0.05% of the picture or more (it changed none of it before: the decals were on the two sides the camera behind never sees)', dec.length === 1 && changed / (W * H) >= 0.0005,
            `${changed} of ${W * H} pixels (${((changed / (W * H)) * 100).toFixed(3)}%)`);
        }
      }
      const b = T.box;
      const inside = T.patches.every((p) => p.at[0] >= b.min[0] - 0.05 && p.at[0] <= b.max[0] + 0.05 && p.at[1] >= b.min[1] && p.at[1] <= b.max[1] && p.at[2] >= b.min[2] && p.at[2] <= b.max[2]);
      r.ok(`festive-planes: ${type} — every decal is inside the model's own bounds`, inside, T.patches.map((p) => `${p.role}@${p.at.map((v) => v.toFixed(1)).join(',')}`).join(' '));
      // The title on the forward half, the snowflake aft of it; the pair mirrored.
      const tR = T.patches.find((p) => p.role === 'title' && p.side > 0);
      const tL = T.patches.find((p) => p.role === 'title' && p.side < 0);
      const fl = T.patches.find((p) => p.role === 'flake');
      const mid = (b.min[2] + b.max[2]) / 2;
      r.ok(`festive-planes: ${type} — the title is on the forward fuselage, the snowflake aft of it`, !!(tR || tL) && (tR || tL).at[2] < mid && (!fl || fl.at[2] > (tR || tL).at[2]),
        `title z ${(tR || tL) ? (tR || tL).at[2].toFixed(1) : '-'}, snowflake z ${fl ? fl.at[2].toFixed(1) : '-'}, middle ${mid.toFixed(1)}`);
      const meshes = [];
      sim.model.traverse((o) => o.name === 'Holiday livery' && meshes.push(o));
      r.ok(`festive-planes: ${type} — one draw, the shared material, no animation hook`, meshes.length === 1 && meshes[0].material.name === 'Holiday livery' && meshes[0].onBeforeRender === THREE.Object3D.prototype.onBeforeRender && !meshes[0].material.emissiveMap && meshes[0].material.emissiveIntensity * meshes[0].material.emissive.getHex() === 0,
        `${meshes.length} meshes`);
      if (type === 'a320' && meshes[0] && tR && tL) {
        // Read from outside: along the starboard side the text's u runs towards the nose, along the port side towards the tail.
        const g = meshes[0].geometry;
        const dir = (side) => {
          let lo = null;
          let hi = null;
          for (let i = 0; i < g.attributes.position.count; i++) {
            const u = g.attributes.uv.getX(i);
            const x = g.attributes.position.getX(i);
            if (u < 0.25 + 1e-6 || Math.sign(x) !== side) continue; // the titles' part of the atlas
            const z = g.attributes.position.getZ(i);
            if (!lo || u < lo.u) lo = { u, z };
            if (!hi || u > hi.u) hi = { u, z };
          }
          return lo && hi ? Math.sign(hi.z - lo.z) : 0;
        };
        r.ok('festive-planes: the title reads the right way round on both sides', dir(1) === -1 && dir(-1) === 1, `starboard ${dir(1)}, port ${dir(-1)}`);
      }
    }

    /* ---- the hub: traffic and the parked airliners ---- */
    say('festive-planes: the hub');
    if (sim.state !== 'menu') sim.quitToMenu();
    if (sim.settings.quality !== 'high') {
      sim.applySetting('quality', 'high');
      await sleep(300);
    }
    await fly(sim, { aircraft: 'a320', time: 'night' });
    await skinSettled(sim);
    // Let the airport's traffic turn up.
    let traffic = [];
    for (let i = 0; i < 900 && traffic.length < 2; i++) {
      sim.step(1 / 15);
      if (i % 10 === 0) {
        await sleep(5);
        traffic = named(sim, /^traffic:(?!dots$)/);
      }
    }
    // (A type whose downloaded airframe is still on its way is fitted when it lands: wait for it.)
    for (let i = 0; i < 150; i++) {
      const loading = named(sim, /^traffic:(?!dots$)/).some((m) => m.userData.realModel && typeof m.userData.realModel === 'object' && m.userData.realModel.state === 'loading');
      if (!loading) break;
      sim.step(1 / 30);
      await sleep(100);
    }
    PL.flush(sim);
    const D = PL.debug();
    traffic = named(sim, /^traffic:(?!dots$)/);
    const worn = D.tracked.filter((t) => /^traffic:/.test(t.model.name) && t.inScene && t.dressed);
    r.ok('festive-planes: the airport traffic wears the livery layer, every one', traffic.length > 0 && worn.length === traffic.length,
      `${traffic.length} traffic aeroplanes in the scene, ${worn.length} dressed (${[...new Set(worn.map((t) => t.typeId))].join(', ')}); bare: ${D.tracked.filter((t) => /^traffic:/.test(t.model.name) && t.inScene && !t.dressed).map((t) => `${t.typeId} skin ${t.sig || '?'} ${t.patches.length} decals, ${PL.skinMeshes(t.model).length} skin meshes, tracked ${!!t.entry}`).join('; ') || 'none'}${traffic.filter((m) => !D.tracked.some((t) => t.model === m)).map((m) => ` untracked ${m.name}`).join('')}`);
    // Let them taxi and fly a while (rudders, flaps and gear working), then measure.
    for (let i = 0; i < 240; i++) {
      sim.step(1 / 15);
      if (i % 30 === 0) {
        await sleep(5);
        PL.flush(sim);
      }
    }
    PL.flush(sim);
    let worstGap = 0;
    let over = 0;
    const gapNotes = [];
    for (const t of PL.debug().tracked.filter((q) => /^traffic:/.test(q.model.name) && q.inScene && q.dressed).slice(0, 8)) {
      const g = PL.skinGap(t.model);
      if (g) {
        worstGap = Math.max(worstGap, g.maxGap);
        over += g.misses;
        const L = PL.lieOn(t.model);
        gapNotes.push(`${t.typeId} ${(g.maxGap * 1000).toFixed(1)} mm${g.maxGap > 0.01 || g.misses ? ` (${g.worst}; ${g.misses} over nothing; on ${L.parts.join(',')}; moved ${L.moved})` : ''}`);
      }
    }
    r.ok('festive-planes: ...on their skin too, after a minute of taxiing and flying (2 cm)', gapNotes.length > 0 && over === 0 && worstGap < 0.02, gapNotes.join(' | '));
    // The greeting is not laid over the airline's own name or registration.
    const onTitles = PL.debug().tracked.filter((q) => q.dressed).map((q) => PL.lieOn(q.model)).filter((L) => L && L.parts.some((x) => /titl|registration/i.test(x)));
    r.ok('festive-planes: no decal lies on an airline\'s own titles or registration', onTitles.length === 0, onTitles.map((L) => `${L.key}: ${L.parts.join(',')}`).join(' | '));
    const parked = (sim.apron && sim.apron.parked) || [];
    r.ok('festive-planes: every parked aeroplane at the hub has a wreath', parked.length > 0 && D.parked.length === parked.length && D.parked.every((p) => p.wreath), `${D.parked.filter((p) => p.wreath).length} wreaths for ${parked.length} parked`);
    // Resting on the nose: round the nose's own axis, its eight touches within the ring's own tube of its plane, at the front of the aeroplane.
    let rest = true;
    const notes = [];
    for (const p of D.parked) {
      const w = p.wreath;
      if (!w) continue;
      const tg = parked.find((q) => q.key === p.key).tg;
      const info = tg.info;
      const k = Math.cos(w.tilt);
      let float = 0;
      let sunk = 0;
      for (const t of w.touch) {
        // The plane the back of the ring lies in, at this touch's height.
        const plane = w.z + k * w.tube + Math.tan(w.tilt) * (t[1] - (w.y - Math.sin(w.tilt) * w.tube));
        float = Math.max(float, t[2] - plane);
        sunk = Math.max(sunk, plane - t[2]);
      }
      const ok = w.z > info.noseZ - 0.6 && w.z < info.noseZ + Math.max(3.2, info.hw * 2.6) && Math.abs(w.y - info.yc) < info.hw && sunk < 0.02 && float < Math.max(0.2, w.r * 0.6) && w.r <= 0.75;
      if (!ok) rest = false;
      notes.push(`${p.typeId}: r ${w.r.toFixed(2)}, ${(w.z - info.noseZ).toFixed(2)} m behind the nose's tip, floats ${float.toFixed(2)}, sunk ${sunk.toFixed(3)}`);
    }
    r.ok('festive-planes: each wreath rests on its nose (not in it, not off it)', rest && notes.length > 0, [...new Set(notes)].join(' | '));
    const wm = named(sim, /^Holiday wreaths$/);
    r.ok('festive-planes: all the parked wreaths are one draw', wm.length === 1, `${wm.length}`);
    const sill = D.parked.reduce((s, p) => s + p.sill, 0);
    r.ok('festive-planes: after dark the parked airliners\' door lights are on (steady bulbs along the sill\'s garland), one draw', sill >= 5 && !!D.doorLights && D.doorLights.visible, `${sill} bulbs, shown ${D.doorLights && D.doorLights.visible}`);
    const garlands = D.parked.filter((p) => p.sill);
    r.ok('festive-planes: ...and each of those doors has its green garland, by day too (in the wreaths\' one draw)', garlands.length > 0 && garlands.every((p) => (p.garland || 0) >= p.sill - 3), garlands.map((p) => `${p.typeId}: ${p.garland || 0} lengths for ${p.sill} bulbs`).join(' | '));
    if (D.doorLights) {
      // On the skin by the door: each bulb within 25 cm of the published door skin line, at the sill's height.
      let onSill = true;
      const sillNotes = [];
      const pa = D.doorLights.geometry.attributes.position;
      const root = D.parkedRoot;
      for (const p of D.parked) {
        if (!p.sill) continue;
        const tg = parked.find((q) => q.key === p.key && Math.hypot(q.tg.ox - p.at[0], q.tg.oz - p.at[2]) < 0.01).tg;
        let near = 0;
        let nearest = null;
        for (let i = 0; i < pa.count; i++) {
          const x = pa.getX(i) + root.position.x - tg.ox;
          const y = pa.getY(i) + root.position.y - tg.oy;
          const z = pa.getZ(i) + root.position.z - tg.oz;
          const lx = x * tg.rx + z * tg.rz;
          const lz = -(x * tg.fx + z * tg.fz);
          if (Math.abs(lz - tg.info.frontDoorZ) < 0.95 && Math.abs(y - tg.info.sill) < 0.3 && lx > 0 && Math.abs(lx - tg.info.doorX) < 0.6) near++;
          const dd = Math.hypot(lx - tg.info.doorX, y - tg.info.sill, lz - tg.info.frontDoorZ);
          if (!nearest || dd < nearest.dd) nearest = { dd, lx, y, lz };
        }
        if (near < p.sill) {
          onSill = false;
          sillNotes.push(`${p.typeId}: ${near}/${p.sill} at the door (door x ${tg.info.doorX.toFixed(2)}, sill ${tg.info.sill.toFixed(2)}, z ${tg.info.frontDoorZ.toFixed(2)}; nearest bulb x ${nearest.lx.toFixed(2)}, y ${nearest.y.toFixed(2)}, z ${nearest.lz.toFixed(2)})`);
        }
      }
      r.ok('festive-planes: ...each bulb on the hull at the forward starboard door\'s sill', onSill, sillNotes.join(' | '));
    }

    /* ---- cost ---- */
    say('festive-planes: cost');
    const frame = () => {
      const t0 = performance.now();
      sim.step(1 / 60);
      sim.renderer.render(sim.scene, sim.camera);
      return performance.now() - t0;
    };
    const measure = async () => {
      for (let i = 0; i < 20; i++) frame();
      const ts = [];
      let calls = 0;
      for (let i = 0; i < 80; i++) {
        ts.push(frame());
        calls = Math.max(calls, sim.renderer.info.render.calls);
        if (i % 20 === 0) await sleep(0);
      }
      ts.sort((a, b) => a - b);
      return { median: ts[40], p90: ts[72], calls };
    };
    // Decorated and bare, turn about (the machine is shared: one long block each measured its neighbours' load).
    const runs = { on: [], off: [] };
    let nearby = 0;
    for (let round = 0; round < 3; round++) {
      set('festive', 'on');
      for (let i = 0; i < 30; i++) sim.step(1 / 30);
      await sleep(30);
      PL.flush(sim);
      runs.on.push(await measure());
      nearby = Math.max(nearby, PL.debug().tracked.filter((t) => t.shown).length);
      set('festive', 'off');
      for (let i = 0; i < 10; i++) sim.step(1 / 30);
      runs.off.push(await measure());
    }
    set('festive', 'on');
    for (let i = 0; i < 40; i++) sim.step(1 / 30);
    await sleep(50);
    PL.flush(sim);
    const best = (a, k) => Math.min(...a.map((x) => x[k]));
    const on = { median: best(runs.on, 'median'), p90: best(runs.on, 'p90'), calls: Math.max(...runs.on.map((x) => x.calls)) };
    const off = { median: best(runs.off, 'median'), p90: best(runs.off, 'p90'), calls: Math.max(...runs.off.map((x) => x.calls)) };
    r.ok('festive-planes: on High at the hub with traffic it adds at most 5 draws and one per aeroplane within 400 m', on.calls - off.calls <= 5 + nearby + 2, `${on.calls} draws decorated, ${off.calls} bare, ${nearby} aeroplanes dressed in view range`);
    r.ok('festive-planes: ...and the frame is not slower for it (best median of three turns each, within 10% + 0.5 ms)', on.median <= off.median * 1.1 + 0.5,
      `median ${on.median.toFixed(2)} ms decorated (${runs.on.map((x) => x.median.toFixed(1)).join(', ')}) vs ${off.median.toFixed(2)} bare (${runs.off.map((x) => x.median.toFixed(1)).join(', ')}); p90 ${on.p90.toFixed(2)} vs ${off.p90.toFixed(2)}`);
    const st = PL.debug().stats;
    say(`festive-planes: fitted ${st.fitted} types with ${st.rays} rays in ${st.fitMs.toFixed(0)} ms; ${st.cached} kept`);

    /* ---- by day the door lights are off ---- */
    if (sim.state !== 'menu') sim.quitToMenu();
    await fly(sim, { aircraft: 'a320', time: 'day' });
    for (let i = 0; i < 40; i++) sim.step(1 / 30);
    PL.flush(sim);
    const day = PL.debug();
    r.ok('festive-planes: by day the door lights are off, the wreaths still up', !!day.doorLights && !day.doorLights.visible && named(sim, /^Holiday wreaths$/).length === 1, `lights shown ${day.doorLights && day.doorLights.visible}`);

    /* ---- the box, and Off ---- */
    set('festivePlanes', false);
    for (let i = 0; i < 20; i++) sim.step(1 / 30);
    const left = named(sim, /^Holiday (livery|dressing|wreaths|door lights|parked dressing)$/);
    const fields = named(sim, /^Holiday (lights|tree|decorations)$/);
    r.ok('festive-planes: unticking "on the aircraft" takes it off every aeroplane and leaves the airport\'s decorations up', left.length === 0 && fields.length >= 2, `${left.length} left on aircraft, ${fields.length} at the field`);
    set('festivePlanes', true);
    for (let i = 0; i < 40; i++) sim.step(1 / 30);
    PL.flush(sim);
    r.ok('festive-planes: ticking it again puts it back', named(sim, /^Holiday livery$/).length >= 1 && named(sim, /^Holiday wreaths$/).length === 1);
    set('festive', 'off');
    for (let i = 0; i < 20; i++) sim.step(1 / 30);
    const none = named(sim, /^Holiday/);
    r.ok('festive-planes: Off takes everything out of the scene', none.length === 0 || F.festiveDebug().forced, none.map((o) => o.name).slice(0, 6).join(', '));
    if (F.festiveDebug().setToday) {
      set('festive', 'auto');
      F.festiveDebug().setToday(new Date(2026, 6, 1, 12));
      if (sim.state !== 'menu') sim.quitToMenu();
      await fly(sim, { aircraft: 'b747' });
      for (let i = 0; i < 40; i++) sim.step(1 / 30);
      const july = named(sim, /^Holiday/);
      r.ok('festive-planes: Automatic in July: a new aeroplane is built bare', july.length === 0 || F.festiveDebug().forced, july.map((o) => o.name).slice(0, 6).join(', '));
      F.festiveDebug().setToday(null);
    }
  } catch (e) {
    r.ok('festive-planes: the check ran to the end', false, String((e && e.stack) || e).slice(0, 500));
  } finally {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    sim.settings.festive = before.festive || 'auto';
    sim.applySetting('festive', sim.settings.festive);
    sim.settings.festivePlanes = before.planes !== false;
    sim.applySetting('festivePlanes', sim.settings.festivePlanes);
    if (sim.settings.quality !== before.quality) sim.applySetting('quality', before.quality);
    if (sim.settings.map !== before.map) sim.setMap(before.map);
    if (before.aircraft) sim.menus.chosenAircraft = before.aircraft;
    await sleep(400);
    F.festiveDebug().refresh(sim);
  }
}

/**
 * FLASH SAFETY, measured (tests/flicker-probe.js): the hub at night, decorated
 * and bare, parked by the terminal and flying past it.
 */
export async function flicker(sim, r, say = () => {}) {
  const F = await import('../../src/features/festive.js');
  const P = await import('../flicker-probe.js');
  const FL = await import('./flicker.browser.js');
  const before = { festive: sim.settings.festive, map: sim.settings.map };
  const pct = (x) => `${(x * 100).toFixed(2)}%`;
  const set = (v) => {
    sim.settings.festive = v;
    sim.applySetting('festive', v);
    F.festiveDebug().refresh(sim);
  };
  try {
    const spots = [
      { name: 'the hub at night, parked, the terminal ahead', map: 'gateway', aircraft: 'a320', altFt: 0, speed: 0, windKts: 0, view: 'chase', look: 'level', time: 'night' },
      { name: 'the hub at night, 400 ft, flying past the terminal', map: 'gateway', aircraft: 'a320', altFt: 400, view: 'chase', look: 'level', time: 'night' },
    ];
    for (const s of spots) {
      say(`festive flicker: ${s.name}`);
      set('off');
      const bare = await P.runScenario(sim, s, { frames: 60, fps: 30, raycast: false });
      set('on');
      // (The decorations and the livery go up in the scenario's own first frames; measured twice, the second with all of it up.)
      await P.runScenario(sim, s, { frames: 20, fps: 30, raycast: false });
      const d = F.festiveDebug();
      if (d.whenReady) await d.whenReady();
      if (d.planes && d.planes.flush) d.planes.flush(sim);
      const lit = await P.runScenario(sim, s, { frames: 60, fps: 30, raycast: false });
      let objs = 0;
      sim.scene.traverse((o) => /^Holiday/.test(o.name) && objs++);
      r.ok(`festive flicker: ${s.name} — decorated (${objs} holiday objects), under ${pct(FL.FLICKER_MAX)} of the screen flickers more than bare`, objs >= 2 && lit.percArea <= bare.percArea + FL.FLICKER_MAX,
        `${pct(lit.percArea)} decorated vs ${pct(bare.percArea)} bare`);
      r.ok(`festive flicker: ${s.name} — WCAG flashing no more than bare + ${pct(FL.WCAG_WINDOW_MAX)} of any 10-degree field`, lit.wcagWindow <= bare.wcagWindow + FL.WCAG_WINDOW_MAX,
        `${pct(lit.wcagWindow)} decorated vs ${pct(bare.wcagWindow)} bare`);
    }
  } catch (e) {
    r.ok('festive flicker: the check ran to the end', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    sim.settings.festive = before.festive || 'auto';
    sim.applySetting('festive', sim.settings.festive);
    if (sim.settings.map !== before.map) sim.setMap(before.map);
    await sleep(300);
    F.festiveDebug().refresh(sim);
  }
}
