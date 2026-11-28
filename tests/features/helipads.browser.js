/**
 * Browser checks for the helipads (src/world/pads.js + pads-dress.js), in the
 * real game: "proper helicopter spots aswell" (the owner).
 *
 * On Kestrel (a roof, a sea stack, two on the ground), Ironhead Deep (the
 * rigs' decks) and Meridian (rooftops, and two pads on plinths), for EVERY
 * pad of the map:
 *
 *   - a helicopter started there (`startAt: 'pad:<id>'`, what the Start-at
 *     picker sends) stands on that pad, upright, on the ground, and stays;
 *   - the pad is dressed: paint, edge lights, a windsock, and they are in
 *     the scene.
 *
 * Then, on one pad of each kind, the helicopter is FLOWN: collective up
 * (Shift) to a few metres over the H, collective down (Ctrl) back on to it.
 * It must come to rest on the pad, unhurt, at the height it started from —
 * the deck holds it up — and the landing must be graded as on a pad.
 *
 * And the lights: at night, sampled every frame for six seconds of game
 * time, nothing of a pad's lighting changes (WCAG 2.3.1: steady).
 *
 * Slow (three maps). `check(sim, r, say)` — r.ok(name, pass, detail).
 *   opts.maps  the maps to walk (default all three)
 */

export const id = 'helipads';

const MAPS = { kestrel: ['hospital', 'needle', 'field'], rigs: ['alpha', 'flotel'], meridian: ['plaza', 'tower'] };

export async function check(sim, r, say = () => {}, opts = {}) {
  const Terrain = await import('../../src/world/terrain.js');
  const P = await import('../../src/world/pads.js');
  const D = await import('../../src/world/pads-dress.js');
  const THREE = await import('../../src/vendor/three.module.js');
  const Spawns = await import('../../src/features/spawns.js');
  const auto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const DT = 1 / 30;
  const run = (s) => sim.step(Math.max(1, Math.round(s / DT)), DT);
  const key = (type, code, k) => window.dispatchEvent(new KeyboardEvent(type, { code, key: k, bubbles: true }));
  const wasGame = sim.game;
  const wasMap = Terrain.MAP.id;
  if (sim.settings) sim.settings.heliAssist = true;

  try {
    for (const map of opts.maps || Object.keys(MAPS)) {
      say(`helipads: ${map}`);
      if (Terrain.MAP.id !== map) {
        const before = sim.scenery;
        if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
        sim.setMap(map);
        for (let i = 0; i < 1200 && (sim.scenery === before || Terrain.MAP.id !== map); i++) await new Promise((res) => setTimeout(res, 25));
      }
      if (sim.switchGame && sim.game !== 'heli') sim.switchGame('heli');
      // The dressing is fetched once the pads stand.
      for (let i = 0; i < 400 && !(sim.scenery && sim.scenery.pads && sim.scenery.pads.dressed); i++) await new Promise((res) => setTimeout(res, 25));
      const built = sim.scenery && sim.scenery.pads;
      const d = built && built.dressed;
      r.ok(`helipads: ${map}: the pads are dressed`, !!d, d ? `${P.PADS.length} pads` : 'pads-dress.js never arrived');
      if (!d) continue;
      const inScene = (o) => { for (let q = o; q; q = q.parent) if (q === sim.scene) return true; return false; };
      r.ok(`helipads: ${map}: lights, windsocks and steelwork are in the scene`, inScene(d.lamps) && inScene(d.socks) && inScene(d.steel) && inScene(d.glow)
        && d.lamps.count === P.PADS.length * D.PAD_LIGHTS && d.socks.count === P.PADS.length, `${d.lamps.count} lights, ${d.socks.count} socks`);
      r.ok(`helipads: ${map}: every pad is painted`, built.marks.every((m) => m.material.map && m.material.map.image && m.material.map.image.width >= 256));

      /* ---- a helicopter starts on every pad ---- */
      const rest = {};
      for (const p of P.PADS.slice()) {
        await sim.startMode('free', { aircraft: 'harrier', startAt: `pad:${p.id}`, loadingScreen: false, traffic: false, time: 'day', condition: 'clear', windSpeedKts: 4 });
        if (sim.state === 'paused') sim.resume();
        run(1.5);
        const ac = sim.aircraft;
        const y0 = ac.pos.y;
        run(1);
        const off = Math.hypot(ac.pos.x - p.pos.x, ac.pos.z - p.pos.z);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(ac.quat || ac.quaternion || sim.model.quaternion);
        rest[p.id] = ac.pos.y - p.pos.y;
        // (The machine's own reference point is a couple of metres ahead of the H and 1.6 m up, skids level.)
        const st = Spawns.spawnsState();
        const why = st.decided && !st.decided.placed ? ` — NOT PLACED: ${st.decided.why}; ${((st.last && st.last.tried) || []).map((t) => t.why).join('; ')}` : '';
        r.ok(`helipads: ${map}: a helicopter starts on ${p.name} (${p.kind})`, !ac.crashed && ac.onGround && off < 4 && off < p.r && Math.abs(ac.pos.y - y0) < 0.03 && rest[p.id] > 0.5 && rest[p.id] < 3 && up.y > 0.99,
          `${off.toFixed(2)} m from the H, ${rest[p.id].toFixed(2)} m over the deck, moved ${(ac.pos.y - y0).toFixed(3)} m in a second, upright ${up.y.toFixed(4)}${ac.crashed ? ', CRASHED' : ''}${why}`);
      }

      /* ---- and lands on one of each kind ---- */
      for (const pid of MAPS[map] || []) {
        const p = P.padById(pid);
        if (!p) { r.ok(`helipads: ${map}: ${pid} exists`, false); continue; }
        await sim.startMode('free', { aircraft: 'harrier', startAt: `pad:${pid}`, loadingScreen: false, traffic: false, time: 'day', condition: 'clear', windSpeedKts: 0 });
        if (sim.state === 'paused') sim.resume();
        run(1.5);
        const ac = sim.aircraft;
        let top = 0;
        key('keydown', 'ShiftLeft', 'Shift');
        for (let i = 0; i < 30 * 25 && ac.pos.y - p.pos.y - rest[pid] < 4; i++) { if (i % 10 === 0) key('keydown', 'ShiftLeft', 'Shift'); sim.step(1, DT); }
        key('keyup', 'ShiftLeft', 'Shift');
        top = ac.pos.y - p.pos.y - rest[pid];
        const flew = top >= 3.5 && !ac.onGround;
        key('keydown', 'ControlLeft', 'Control');
        let secs = 0;
        // Down until it stands where it stood, and has for a second.
        let still = 0;
        for (let i = 0; i < 30 * 40 && still < 1 && !ac.crashed; i++) {
          if (i % 10 === 0) key('keydown', 'ControlLeft', 'Control');
          sim.step(1, DT);
          secs += DT;
          still = Math.abs(ac.pos.y - p.pos.y - rest[pid]) < 0.1 ? still + DT : 0;
        }
        key('keyup', 'ControlLeft', 'Control');
        const off = Math.hypot(ac.pos.x - p.pos.x, ac.pos.z - p.pos.z);
        const dy = ac.pos.y - p.pos.y - rest[pid];
        const g = ac.lastTouchdown || null;
        r.ok(`helipads: ${map}: lifted off ${p.name} and landed back on it (${p.kind}${D.isPlinth(p) ? ', plinth' : ''})`, flew && !ac.crashed && ac.onGround && off < p.r && Math.abs(dy) < 0.12,
          `rose ${top.toFixed(1)} m, down in ${secs.toFixed(1)} s, ${off.toFixed(1)} m from the H (r ${p.r}), ${dy.toFixed(2)} m from where it stood${ac.crashed ? ', CRASHED' : ''}${g && g.onPad != null ? `, graded onPad ${g.onPad}` : ''}`);
        if (g && g.onPad != null) r.ok(`helipads: ${map}: the landing on ${p.name} is graded as on a pad`, g.onPad === true);
      }

      /* ---- steady at night ---- */
      await sim.startMode('free', { aircraft: 'harrier', startAt: `pad:${P.PADS[0].id}`, loadingScreen: false, traffic: false, time: 'night', condition: 'clear', windSpeedKts: 8 });
      if (sim.state === 'paused') sim.resume();
      run(1);
      const seen = new Set();
      const sample = () => [built.lampMat.emissiveIntensity.toFixed(4), built.lampMat.emissive.getHex(), d.glow.visible, d.glow.material.opacity, d.socks.material.emissiveIntensity, ...d.maps.map((m) => m.emissiveIntensity)].join(',');
      for (let i = 0; i < 180; i++) { sim.step(1, DT); seen.add(sample()); }
      r.ok(`helipads: ${map}: six seconds of night and no pad light changes`, seen.size === 1 && sim.weather.isNight, `${seen.size} states: ${[...seen].slice(0, 2).join(' / ')}${sim.weather.isNight ? '' : ' (not night)'}`);
      r.ok(`helipads: ${map}: lit at night — green edge lights, halos, a lit sock and a floodlit H`, built.lampMat.emissiveIntensity > 1 && d.glow.visible && d.socks.material.emissiveIntensity > 0 && d.maps.every((m) => m.emissiveIntensity > 0));
      // The sock streams the way the wind blows.
      const mtx = new THREE.Matrix4();
      d.socks.getMatrixAt(0, mtx);
      const tail = new THREE.Vector3(0, 0, 1).transformDirection(mtx);
      tail.y = 0;
      const wind = sim.weather.windVector(new THREE.Vector3());
      wind.y = 0;
      r.ok(`helipads: ${map}: the windsock streams downwind`, wind.length() > 0.5 && tail.normalize().dot(wind.normalize()) > 0.98, `dot ${tail.dot(wind).toFixed(3)}`);
    }
  } finally {
    for (const [code, k] of [['ShiftLeft', 'Shift'], ['ControlLeft', 'Control']]) key('keyup', code, k);
    sim.autoPauseOnHide = auto;
    try {
      if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
      if (Terrain.MAP.id !== wasMap) {
        const before = sim.scenery;
        sim.setMap(wasMap);
        for (let i = 0; i < 1200 && (sim.scenery === before || Terrain.MAP.id !== wasMap); i++) await new Promise((res) => setTimeout(res, 25));
      }
      if (sim.switchGame && wasGame && sim.game !== wasGame) sim.switchGame(wasGame);
    } catch (e) { /* the page is being thrown away anyway */ }
  }
}

export default check;
