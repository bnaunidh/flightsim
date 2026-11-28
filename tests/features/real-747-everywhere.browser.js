/**
 * EVERY 747 is the real one (src/aircraft/real-models.js REAL_MODELS.b747.all).
 *
 * The owner: "make sure different 747 models don't collide, just use the GOOD one". The good one is
 * the real 747-8i file; the procedural one is the 747-400 it is worn over. Before, only the
 * player's own 747 (and the hangar's) fetched the file: a player in the real one could sit beside a
 * procedural one on the apron, and the Air Force One NPC could be the other model.
 *
 * On Low and on High, flying something that is NOT a 747 (so nothing of the player's fetches the
 * file), with an NPC 747 in the air, a traffic-style 747 in the scene, one built ahead and not yet
 * in the scene, and whatever 747s the airport has parked:
 *   1. the file arrives by itself, a moment after the first 747 is built;
 *   2. every 747 model in the scene wears the skin, its procedural airframe under it (not drawn);
 *   3. the one built ahead dresses when it is first driven;
 *   4. every parked 747 (the apron's instanced bake) is the real skin's parts, none the procedural livery's;
 *   5. a crash hands one back to the procedural model whole (never both), and from the seat likewise;
 *   6. with real models off, every 747 built is the procedural one (and none loads anything).
 * It reports the draw calls and triangles of the scene with them in it.
 *
 *   node .claude/devtools/briefs/one-check.mjs '<url>?mute=1' ./tests/features/real-747-everywhere.browser.js check "" 1
 */
export const id = 'real-747-everywhere';

const sleep = (ms) => new Promise((f) => setTimeout(f, ms));

export async function check(sim, r, say = () => {}) {
  const R = await import('../../src/aircraft/real-models.js');
  const T = await import('../../src/aircraft/types.js');
  const A = await import('../../src/aircraft/model-adapter.js');
  const L = await import('../../src/aircraft/liveries.js');
  const N = await import('../../src/game/roles/npc-flyer.js');
  const K = await import('../../src/world/airport-kit.js');
  const THREE = await import('../../src/vendor/three.module.js');
  const MAPS = await import('../../src/world/maps.js');
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const qualityWas = sim.settings.quality;
  const autoWas = sim.settings.qualityAuto;
  sim.settings.qualityAuto = false;
  const type = T.getAircraft('b747');
  const made = [];
  const npcs = [];
  /** Every 747 model in the scene: the fleet's bridge model whose config says so. */
  const all747 = () => {
    const out = [];
    sim.scene.traverse((o) => {
      const ud = o.userData;
      if (ud && ud.fleetBridge && ud.config && ud.config.id === 'b747' && typeof ud.update === 'function') out.push(o);
    });
    return out;
  };
  const drawnProc = (m) => {
    const rm = m.userData.realModel;
    return rm && rm.hidden ? rm.hidden.filter(([o]) => o.layers.isEnabled(0)).length : -1;
  };
  const state = { gearPos: 0, onGround: false, rpm: 0.8, crashed: false };
  let known = null;
  try {
    for (const q of ['low', 'high']) {
      if (sim.qualityBuilt !== q) {
        sim.applySetting('quality', q);
        for (let i = 0; i < 400 && sim.qualityBuilt !== q; i++) await sleep(100);
      }
      if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
      // A map whose airport parks a 747, if any of the first few does.
      let parkedOn = null;
      for (const map of known ? [known] : [MAPS.MAPS.find((m) => m.id === 'gateway'), ...MAPS.MAPS].filter(Boolean)) {
        await sim.startMode('free', { aircraft: 'skylark', map: map.id, taxi: false, time: 'day', condition: 'clear', windSpeedKts: 0, airborne: false });
        for (let i = 0; i < 300 && sim.state !== 'flying'; i++) await sleep(20);
        let has = false;
        sim.scene.traverse((o) => { if (o.isInstancedMesh && /^parked:b747\|/.test(o.name)) has = true; });
        if (has) { parkedOn = map.id; known = map; break; }
      }
      say(`747 everywhere (${q}): flying a Skylark${parkedOn ? `, a 747 parked at ${parkedOn}` : ', none of the maps tried parks a 747'}`);
      const p = sim.aircraft.pos;
      // An NPC in the air (the Air Force One missions' way), a traffic-style model, and one built ahead.
      const npc = new N.NpcFlyer(sim.scene, 'b747', { name: `af1-test-${q}`, livery: L.schemeFor(type, 'potus') });
      npc.place({ pos: new THREE.Vector3(p.x + 300, p.y + 250, p.z - 400), headingDeg: 90, speed: 120, gearDown: false });
      npcs.push(npc);
      const traffic = A.createAircraftModel({ type, livery: L.schemeFor(type, 'house') });
      traffic.position.set(p.x - 120, p.y + 6, p.z - 160);
      sim.scene.add(traffic);
      made.push(traffic);
      const early = !R.realModelReady('b747');
      const ahead = A.createAircraftModel({ type, livery: L.schemeFor(type, 'house') });
      made.push(ahead);
      if (q === 'low') r.ok('747 everywhere: nothing of the start fetched the file (it is asked for when the first 747 is built)', ['idle', 'loading'].includes(R.realModelStatus('b747')) || !!parkedOn, R.realModelStatus('b747'));
      for (let i = 0; i < 400 && R.realModelStatus('b747') !== 'ready' && R.realModelStatus('b747') !== 'failed'; i++) await sleep(50);
      r.ok(`747 everywhere (${q}): the file arrives by itself`, R.realModelStatus('b747') === 'ready', R.realModelStatus('b747'));
      await sleep(50);
      for (const m of all747()) m.userData.update(1 / 60, state, sim.weather || {});
      sim.step(0.2);
      const list = all747();
      const bad = list.filter((m) => !(m.userData.realModel && m.userData.realModel.on && m.userData.realSkin && m.userData.realSkin.visible && drawnProc(m) === 0));
      r.ok(`747 everywhere (${q}): every 747 in the scene wears the real skin, its procedural airframe not drawn`, list.length >= 2 && bad.length === 0,
        `${list.length} in the scene, ${bad.length} not: ${bad.map((m) => `${m.name} ${m.userData.realModel ? m.userData.realModel.state : 'none'} ${drawnProc(m)}`).join(', ')}`);
      if (early) r.ok(`747 everywhere (${q}): one built before the file came, and not in the scene, waits`, !ahead.userData.realSkin);
      sim.scene.add(ahead);
      ahead.position.set(p.x + 150, p.y + 6, p.z - 200);
      ahead.userData.update(1 / 60, state, sim.weather || {});
      r.ok(`747 everywhere (${q}): ...and dresses when it is first driven`, !!ahead.userData.realSkin && ahead.userData.realModel.on && drawnProc(ahead) === 0);
      // Parked.
      const parked = [];
      sim.scene.traverse((o) => { if (o.isInstancedMesh && /^parked:b747\|/.test(o.name)) parked.push(o); });
      if (parked.length) {
        const names = parked.map((o) => o.material.name);
        r.ok(`747 everywhere (${q}): the parked 747s are the real skin (${parked[0].count} at ${parkedOn})`, names.includes('Real_livery') && !names.includes('Airliner_livery'), [...new Set(names)].join(' '));
      }
      {
        // Any bake of one (the apron's, a secret hangar's, the one you leave on foot).
        const b = K.bakeModel(A.createAircraftModel({ type, livery: L.schemeFor(type, 'house') }));
        const names = b.parts.map((q2) => q2.material.name);
        const tris = b.parts.reduce((s, q2) => s + (q2.geometry.index ? q2.geometry.index.count : q2.geometry.attributes.position.count) / 3, 0);
        r.ok(`747 everywhere (${q}): a bake of a 747 is the real skin and the game's gear`, names.includes('Real_livery') && !names.includes('Airliner_livery'), `${b.parts.length} parts, ${tris} triangles`);
        K.disposeBake(b);
      }
      // The cost, with them all in view.
      sim.renderer.info.reset && sim.renderer.info.reset();
      sim.renderer.render(sim.scene, sim.camera);
      const info = sim.renderer.info.render;
      let skinTris = 0;
      traffic.userData.realSkin.traverse((o) => { if (o.isMesh) skinTris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
      let skinMeshes = 0;
      traffic.userData.realSkin.traverse((o) => { if (o.isMesh) skinMeshes++; });
      r.ok(`747 everywhere (${q}): the cost is reported`, true, `${list.length + 1} live 747s + ${parked.length ? parked[0].count : 0} parked: frame ${info.calls} draw calls, ${info.triangles} triangles; one skin ${skinTris} triangles in ${skinMeshes} meshes`);
      // A crash, and the seat: one model or the other, never both.
      if (typeof traffic.userData.beginCrash === 'function' || typeof traffic.userData.damagePart === 'function') {
        try {
          if (traffic.userData.damagePart) traffic.userData.damagePart('leftWing', 0.4, 'bendWing');
          else traffic.userData.beginCrash();
        } catch (e) { /* the hook ran first */ }
        const rm = traffic.userData.realModel;
        r.ok(`747 everywhere (${q}): damage hands one back to the procedural model whole`, !rm.on && !rm.skin.visible && rm.hidden.every(([o]) => o.layers.isEnabled(0)));
      }
      R.realModelInterior(ahead, true);
      r.ok(`747 everywhere (${q}): from the seat the procedural model alone is drawn`, !ahead.userData.realSkin.visible && ahead.userData.realModel.hidden.every(([o]) => o.layers.isEnabled(0)));
      R.realModelInterior(ahead, false);
      r.ok(`747 everywhere (${q}): ...and outside again the skin alone`, ahead.userData.realSkin.visible && drawnProc(ahead) === 0);
      // Off: every 747 the procedural one.
      R.setRealModels(false);
      const off = A.createAircraftModel({ type, livery: L.schemeFor(type, 'house') });
      const offBake = K.bakeModel(off);
      r.ok(`747 everywhere (${q}): with real models off every 747 built is the procedural one, parked too`, !off.userData.realSkin && !off.userData.realModel && !offBake.parts.some((q2) => q2.material.name === 'Real_livery'));
      K.disposeBake(offBake);
      R.setRealModels(true);
      for (const m of made.splice(0)) { sim.scene.remove(m); if (m.userData.dispose) m.userData.dispose(); }
      for (const n of npcs.splice(0)) n.dispose();
    }
  } catch (e) {
    r.ok('747 everywhere: ran', false, String((e && e.stack) || e).slice(0, 300));
  } finally {
    R.setRealModels(true);
    for (const m of made) sim.scene.remove(m);
    for (const n of npcs) { try { n.dispose(); } catch (e) { /* gone */ } }
    sim.settings.qualityAuto = autoWas;
    if (sim.settings.quality !== qualityWas) sim.applySetting('quality', qualityWas);
    sim.autoPauseOnHide = autoPause;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
