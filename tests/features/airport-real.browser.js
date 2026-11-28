/**
 * Browser checks for the airports' massing and dressing (world/apron.js,
 * world/airport-dress.js behind features/airport-real.js), on the real game:
 *
 *   - Gateway: the terminal is drawn as a head house and two lower wings; the
 *     dressing arrives by itself once a flight is running, fetched after
 *     apron.js (never with the first load), built in steps none of which is a
 *     hitch, and costs only a few draw calls; its buildings stand on the
 *     ground and are solid; nothing of it is a light or has a material of its
 *     own, by day or by night
 *   - a grass strip gets a strip's things and no more
 *   - a world rebuild drops the old dressing with the old world and brings a
 *     new one
 *
 *   const { check } = await import('./tests/features/airport-real.browser.js');
 */

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function fly(sim, map, time = 'day') {
  if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu('main');
  if (sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
  const Terrain = await import('../../src/world/terrain.js');
  if (Terrain.MAP.id !== map) {
    const before = sim.scenery;
    sim.setMap(map);
    for (let i = 0; i < 800 && (sim.scenery === before || Terrain.MAP.id !== map); i++) await wait(25);
  }
  sim.airportDress = null;
  await sim.startMode('free', { time, condition: 'clear', windSpeedKts: 3, aircraft: 'skylark', loadingScreen: false });
  sim.autoPauseOnHide = false;
  if (sim.state === 'paused') sim.resume();
  for (let i = 0; i < 150 && !sim.airportDress; i++) {
    sim.step(0.2, 1 / 30);
    await wait(100);
  }
  return sim.airportDress;
}

function drawCalls(sim, group, eye, at) {
  const cam = sim.camera;
  const keep = [cam.position.clone(), cam.quaternion.clone()];
  cam.position.set(...eye);
  cam.lookAt(...at);
  cam.updateMatrixWorld(true);
  const count = (on) => {
    group.visible = on;
    sim.renderer.render(sim.scene, cam);
    return sim.renderer.info.render.calls;
  };
  const without = count(false);
  const withIt = count(true);
  cam.position.copy(keep[0]);
  cam.quaternion.copy(keep[1]);
  return { without, withIt };
}

export async function check(sim, r, say = () => {}) {
  const T = await import('../../src/world/terrain.js');
  const quality = sim.qualityBuilt;

  /* ---------------- the hub ---------------- */
  say('airport-real: Gateway');
  const job = await fly(sim, 'gateway');
  const ap = sim.apron;
  const lay = ap.lay;
  const P = ap.parts || [];
  r.ok('airport-real: Gateway\'s terminal is a head house and two lower wings', P.length === 3 && P[0].head && P[0].H === lay.terminal.H && P.slice(1).every((p) => !p.head && p.H < lay.terminal.H * 0.65),
    P.map((p) => `${p.head ? 'head' : 'wing'} ${Math.round(p.w)} x ${p.H}`).join(', '));
  r.ok('airport-real: the dressing arrives by itself once a flight is running', !!job && job.ready, job ? `${job.meshes} meshes, longest step ${job.longest.toFixed(1)} ms` : 'never');
  if (!job) return r;
  // (The resource-timing buffer is long full by now, so the door says when it asked; apron.js is in it when the page is fresh.)
  const apronJs = performance.getEntriesByType('resource').find((e) => e.name.includes('/world/apron.js'));
  const worldUp = apronJs ? apronJs.responseEnd : 0;
  r.ok('airport-real: its module is asked for after the world\'s own are in and a flight is running, not with the first load', job.askedAt > worldUp + 200 && job.askedAt > 1000,
    `apron.js in at ${Math.round(worldUp)} ms, the dressing asked for at ${Math.round(job.askedAt)} ms`);
  r.ok('airport-real: no step of the build is a hitch', job.longest < 30, `${job.longest.toFixed(1)} ms`);
  const group = sim.scene.getObjectByName('ext:airport-real');
  const names = group ? group.children.map((c) => c.name) : [];
  const low = quality === 'low';
  r.ok(`airport-real: on ${quality} it is ${low ? 'the trim only' : 'the trim, the apron\'s furniture and paint, and the buildings'}`,
    !!group && (low ? names.join() === 'dress-trim' : ['dress-trim', 'dress-apron', 'dress-paint', 'dress-buildings', 'dress-walls'].every((n) => names.includes(n)) && names.length === 5), names.join(', '));
  const own = new Set(Object.values(ap.mats));
  let alien = 0;
  let tris = 0;
  group.traverse((o) => {
    if (o === group) return;
    if (!o.isMesh || o.isPoints || o.isLight || !own.has(o.material)) alien++;
    else tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  });
  r.ok('airport-real: every piece is a mesh in the apron\'s own materials: no light, nothing that can flash', alien === 0, `${alien} others`);
  r.ok('airport-real: within its triangle budget', tris < 26000, `${Math.round(tris)}`);
  const Tm = lay.terminal;
  const cx = (Tm.rect.x0 + Tm.rect.x1) / 2;
  const zm = (Tm.rect.z0 + Tm.rect.z1) / 2;
  const dc = drawCalls(sim, group, [cx - 200, lay.elev + 260, zm + lay.frame.side * 520], [cx, lay.elev, zm]);
  // Each mesh is drawn once, and once more in each shadow cascade it falls in.
  r.ok('airport-real: it costs a few draw calls, not hundreds', dc.withIt - dc.without >= 1 && dc.withIt - dc.without <= 5 * 4, `${dc.without} without, ${dc.withIt} with`);
  if (!low) {
    const plan = job.plan;
    const kinds = plan.buildings.map((b) => b.kind).sort().join();
    r.ok('airport-real: the hub has a multi-storey, offices and a GA terminal; a bay on its airliner stands; a hatch under every bridge',
      kinds === 'ga,multistorey,offices' && plan.bays.length >= 12 && plan.hatches.length === lay.stands.filter((s) => s.bridge).length, `${kinds}; ${plan.bays.length} bays, ${plan.hatches.length} hatches`);
    let off = 0;
    let hollow = 0;
    for (const b of plan.buildings) {
      for (const [x, z] of [[b.x0, b.z0], [b.x1, b.z0], [b.x0, b.z1], [b.x1, b.z1], [(b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2]]) if (Math.abs(T.heightAt(x, z) - lay.elev) > 1.3) off++;
      if (!T.obstacleAt((b.x0 + b.x1) / 2, lay.elev + 3, (b.z0 + b.z1) / 2)) hollow++;
    }
    r.ok('airport-real: its buildings stand on level ground at the field\'s height, and are solid', off === 0 && hollow === 0, `${off} corners off, ${hollow} not solid`);
    const mesh = group.getObjectByName('dress-buildings');
    mesh.geometry.computeBoundingBox();
    r.ok('airport-real: nothing of them floats or is buried', mesh.geometry.boundingBox.min.y < lay.elev - 0.5 && mesh.geometry.boundingBox.min.y > lay.elev - 3, `lowest ${(mesh.geometry.boundingBox.min.y - lay.elev).toFixed(1)} m`);
  }
  // By night: the shared materials light (the offices' windows with the terminal's), nothing of the dressing's own does.
  sim.weather.time = 'night';
  sim.step(0.3, 1 / 30);
  r.ok('airport-real: at night its offices light with the terminal\'s, steadily', ap.mats.wall.emissiveIntensity > 0.5 && ap.glassMat.emissiveIntensity > 0.5 && ap.mats.vc.emissiveIntensity !== undefined && !(ap.mats.vc.emissiveMap),
    `walls ${ap.mats.wall.emissiveIntensity}`);
  const e0 = ap.mats.wall.emissiveIntensity;
  sim.step(1.2, 1 / 30);
  r.ok('airport-real: and that light does not change from frame to frame', ap.mats.wall.emissiveIntensity === e0);

  /* ---------------- a strip ---------------- */
  say('airport-real: a grass strip');
  const sj = await fly(sim, 'town');
  const g2 = sim.scene.getObjectByName('ext:airport-real');
  r.ok('airport-real: a world rebuild drops the old dressing and brings a new one', !!sj && sj !== job && !!g2 && g2 !== group && !group.parent, sj ? `${sj.meshes} meshes` : 'none');
  if (sj && !low) {
    const p = sj.plan;
    r.ok('airport-real: a grass strip gets tie-downs, a pump, a picnic table and a landing T, and no bays, hatching or buildings',
      p.ties.length >= 6 && p.small.length >= 2 && !p.bays.length && !p.hatches.length && !p.buildings.length && !g2.getObjectByName('dress-trim'), `${p.ties.length} tie-downs, ${p.small.map((s) => s.kind).join(', ')}`);
    let bad = 0;
    for (const s of p.small) if (s.kind !== 'pump' && Math.abs(T.heightAt(s.x, s.z) - sim.apron.lay.elev) > 1.5) bad++;
    r.ok('airport-real: and they sit on the ground', bad === 0, `${bad} off`);
  }
  if (sim.quitToMenu) sim.quitToMenu('main');
  sim.setMap('kestrel');
  return r;
}
