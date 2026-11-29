/**
 * features/cockpit-rooms in the real game (tests/features/cockpit-rooms.mjs
 * holds every room headless). What only a page can show:
 *
 *   - nothing is moulded until the player sits in the cockpit; then the room
 *     arrives with cockpit-deep, once (and again after remountCockpit())
 *   - it is ONE draw on the real renderer, inside its budget, and the printed
 *     strip of padded wall it replaces is no longer drawn (so an airliner's
 *     draw count is what it was)
 *   - it compiles and draws: the frame with it is not black, and hiding it
 *     changes the picture (it is in the view, not behind the walls)
 *   - a room with nothing moulded (a helicopter; a light aeroplane, ROOMS.light) is left alone
 *   - High and Low, no console error
 */
export async function check(sim, r, say = () => {}) {
  const { ROOMS } = await import('../../src/features/cockpit-rooms/index.js');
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
  /** The frame, small: [mean 0..255, the pixels]. */
  const picture = () => {
    sim.renderer.render(sim.scene, sim.camera);
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 54;
    const g = c.getContext('2d');
    g.drawImage(sim.renderer.domElement, 0, 0, 96, 54);
    const d = g.getImageData(0, 0, 96, 54).data;
    let s = 0;
    for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
    return [s / (d.length / 4) / 3, d];
  };
  try {
    for (const [q, ids] of [['high', ['a320', 'b737', 'b747', 'skylark', 'f22']], ['low', ['a320', 'skylark', 'uh60']]]) {
      sim.applySetting('quality', q);
      for (const id of ids) {
        const tag = `${id} (${q})`;
        say(`cockpit rooms: ${tag}`);
        await sim.startMode('free', { time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true, aircraft: id });
        sim.step(0.2);
        r.ok(`cockpit rooms: ${tag}: nothing moulded before you sit in it`, !sim.cockpit.userData.rooms);
        sim.rig.setMode('cockpit');
        const made = await settle();
        const room = made && made.room;
        // The Skylark is a hero room (features/cockpit-hero, HERO.mouldLight): moulded like the airliners.
        const { HERO } = await import('../../src/features/cockpit-hero/index.js');
        const moulded = id !== 'uh60' && (ROOMS.light || HERO.mouldLight || id !== 'skylark');
        if (!moulded) {
          r.ok(`cockpit rooms: ${tag}: a room with nothing moulded is left alone`, !!made && !room);
        } else {
          const mesh = room && room.mesh;
          r.ok(`cockpit rooms: ${tag}: the room arrives moulded in the seat`, !!mesh, room ? `${room.triangles} triangles: ${Object.entries(room.parts).map(([k, v]) => `${k} ${v}`).join(', ')}` : 'none');
          if (mesh) {
            const cap = q === 'low' ? ROOMS.lowTriangles : ROOMS.triangles;
            r.ok(`cockpit rooms: ${tag}: within ${cap} triangles`, room.triangles <= cap, String(room.triangles));
            let strip = null;
            sim.cockpit.traverse((o) => {
              if (o.name === 'padded sidewall') strip = o;
            });
            if (sim.cockpit.userData.family === 'airliner') r.ok(`cockpit rooms: ${tag}: the printed strip of wall it replaces is not drawn`, !strip || !strip.visible);
            if (real) {
              const withIt = draw();
              const [lit, a] = picture();
              mesh.visible = false;
              const without = draw();
              const [, b] = picture();
              mesh.visible = true;
              r.ok(`cockpit rooms: ${tag}: one draw`, withIt - without === 1, `${without} -> ${withIt}`);
              r.ok(`cockpit rooms: ${tag}: the moulded room draws (not black)`, lit > 20, `mean ${lit.toFixed(0)} of 255`);
              let changed = 0;
              for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) changed++;
              // In the default view: at least a fiftieth of the picture is its mouldings.
              // (A fighter's canopy gets detail on the room it has, not a new room: a five-hundredth.)
              const share = sim.cockpit.userData.family === 'jet' ? 0.002 : 0.02;
              r.ok(`cockpit rooms: ${tag}: it is in the default view`, changed > (a.length / 4) * share, `${((changed / (a.length / 4)) * 100).toFixed(1)} % of the picture`);
            }
          }
          if (q === 'high' && id === 'a320') {
            sim.remountCockpit();
            const again = await settle();
            r.ok('cockpit rooms: a cockpit built again in flight is moulded again', !!again && !!again.room && !!again.room.mesh && again !== made);
          }
        }
        sim.rig.setMode('chase');
        sim.quitToMenu('main');
      }
    }
    const mine = errors.filter((e) => /cockpit|room|shader|program|WebGL/i.test(e));
    r.ok('cockpit rooms: no console error', mine.length === 0, mine.slice(0, 3).join(' | '));
  } catch (e) {
    r.ok('cockpit rooms: the checks ran', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    console.error = origError;
    sim.renderer.render = stub;
    sim.applySetting('quality', qWas);
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }
}
