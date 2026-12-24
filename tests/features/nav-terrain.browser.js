/**
 * DIRECT TO over a hill, in the real page: the live map's own route, the game's own loop, the two hard routes of
 * nav-terrain.mjs (Ember's cone, Fjord's wall) in an airliner and the trainer. It clears them, the mode line says
 * TERRAIN on a desktop and a phone, the stick still takes it back, and where nothing can clear the hill the TERRAIN /
 * PULL UP warning is on before it.
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */
export async function check(sim, r, say) {
  const THREE = await import('../../src/vendor/three.module.js');
  const T = await import('../../src/world/terrain.js');
  const FT = 3.28084;
  const KTS = 1.94384;
  const RAD = 180 / Math.PI;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const realRender = sim.renderer.render;
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e));
  window.addEventListener('error', onErr);
  const ground = (x, z) => Math.max(0, T.heightAt(x, z));
  if (sim.featuresReady) await sim.featuresReady;

  const board = async (map, aircraft) => {
    if (T.MAP.id !== map) {
      const before = sim.scenery;
      if (sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
      sim.setMap(map);
      for (let i = 0; i < 1600 && (sim.scenery === before || T.MAP.id !== map); i++) await wait(25);
    }
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    await sim.startMode('free', { loadingScreen: false, airborne: true, aircraft, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90 });
    if (sim.state === 'paused') sim.resume();
    sim.renderer.render = () => {};
    sim.update(1 / 60);
  };
  const place = (x, z, altFt, headingDeg, kts) => {
    const ac = sim.aircraft;
    if (sim.autopilot.engaged) sim.toggleAutopilot(false);
    ac.mode = 'simplified';
    sim.weather.windSpeedKts = 0;
    sim.weather.turbulenceScale = 0;
    ac.reset({ pos: new THREE.Vector3(x, 0, z), headingDeg, engineOn: true, gearDown: false, speed: kts / KTS, altAGL: altFt / FT });
    ac.pos.y = altFt / FT;
    ac.rpm = 0.62;
    sim.input.throttleTarget = 0.62;
    sim.autopilot.setMode('hold');
  };
  const LIT = ['terrainAhead', 'terrain', 'pullup'];
  /** Flies `secs`; what the ground, the mode line and the warnings did. */
  const fly = (secs, until) => {
    const ac = sim.aircraft;
    const o = { min: Infinity, lines: new Set(), warn: new Set(), warnAt: null, t: 0, aside: 0 };
    while (o.t < secs && !ac.crashed && sim.state === 'flying') {
      sim.update(1 / 60);
      o.t += 1 / 60;
      o.min = Math.min(o.min, (ac.pos.y - ground(ac.pos.x, ac.pos.z)) * FT);
      if (sim.autopilot.engaged) o.lines.add(sim.autopilot.status(null).replace(/[\d,]+ ft/, 'n ft'));
      if (sim.autopilot.aside !== null) o.aside += 1 / 60;
      for (const id of LIT) if (sim.warnings && sim.warnings.isActive(id)) {
        o.warn.add(id);
        if (o.warnAt === null) o.warnAt = o.t;
      }
      if (until && until()) break;
    }
    o.crashed = ac.crashed;
    return o;
  };

  try {
    // The two hard routes: 9 km short of the peak, course 200, on to 9 km past it.
    for (const [map, sx, sz, altFt] of [['ember', 3878, -7457, 656], ['fjord', 678, -6057, 1775]]) {
      for (const [id, kts] of [['a320', 155], ['skylark', 105]]) {
        await board(map, id);
        place(sx, sz, altFt, 200, kts);
        const LM = sim.liveMap;
        const wp = { id: `pin:${map}`, name: 'PIN', kind: 'pin', x: sx + Math.sin(200 / RAD) * 18000, z: sz - Math.cos(200 / RAD) * 18000 };
        LM.directTo(wp);
        const nav = sim.autopilot.engaged;
        sim.autopilot.setSelectedSpeed(kts);
        const f = fly(18000 / (kts / KTS));
        r.ok(`DIRECT TO across ${map}'s hills in the ${id}: over or round them, 150 ft clear and more`, nav && !f.crashed && f.min > 150, `NAV ${nav}, crashed ${f.crashed}, closest ${f.min.toFixed(0)} ft, turned aside ${f.aside.toFixed(0)} s, ${f.t.toFixed(0)} s flown`);
        r.ok(`...and the mode line says TERRAIN (${map}, ${id})`, [...f.lines].some((l) => /TERRAIN/.test(l)), [...f.lines].join(' / '));
        if (say) say(`nav-terrain: ${map} ${id} done`);
      }
    }
    // The stick, in the middle of a terrain climb.
    await board('ember', 'a320');
    place(3878, -7457, 656, 200, 155);
    sim.liveMap.directTo({ id: 'pin:s', name: 'PIN', kind: 'pin', x: -2200, z: 9400 });
    fly(20, () => sim.autopilot.terrainClimb);
    const was = sim.autopilot.engaged && sim.autopilot.terrainClimb;
    const took = sim.autopilot.playerTookOver({ pitch: 0.3, roll: 0, yaw: 0 });
    r.ok('in the terrain climb the stick still takes it back', was && took, `climbing ${was}, takes over ${took}`);
    // The longest line it can show: on screen and not cut (run it at a phone's size too).
    sim.autopilot.aside = 1;
    sim.hud.setAutopilot(true, sim.autopilot.status(null), sim.autopilot);
    const el = [...document.querySelectorAll('*')].filter((e) => !e.children.length && /TERRAIN TURN/.test(e.textContent || '')).pop();
    const b = el ? el.getBoundingClientRect() : null;
    r.ok('the mode line fits the screen with TERRAIN TURN on it', !!b && b.width > 0 && b.left >= 0 && b.right <= innerWidth && el.scrollWidth <= el.clientWidth + 1, b ? `${b.left.toFixed(0)}-${b.right.toFixed(0)} of ${innerWidth}: "${el.textContent}"` : 'not on the page');
    sim.autopilot.aside = null;
    // Engaged three seconds from Fjord's wall (from 690 to 1,890 ft in 200 m) at 1,300 ft and 220 kt.
    await board('fjord', 'a320');
    place(678 - 0.342 * 330, -6057 + 0.94 * 330, 1300, 200, 220);
    sim.liveMap.directTo({ id: 'pin:c', name: 'PIN', kind: 'pin', x: -2400, z: 2400 });
    const c = fly(12);
    r.ok('engaged a few seconds from a slope nothing can clear: the TERRAIN / PULL UP warning is on', c.warnAt !== null && c.warnAt < 1.5, `hit ${c.crashed}, warned at ${c.warnAt === null ? 'never' : c.warnAt.toFixed(1) + ' s'} (${[...c.warn].join(', ')}), ${c.crashed ? `hit at ${c.t.toFixed(1)} s` : `missed it by ${c.min.toFixed(0)} ft`}`);
    r.ok('no errors in the page', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    window.removeEventListener('error', onErr);
    sim.renderer.render = realRender;
    sim.autoPauseOnHide = origAuto;
    if (sim.liveMap && sim.liveMap.clearRoute) sim.liveMap.clearRoute();
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
