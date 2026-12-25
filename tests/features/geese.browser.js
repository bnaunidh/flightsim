/**
 * GEESE AT DAWN AND DUSK, in the game: nothing by day or at night, a skein on its line at
 * sunset, every bird one card in one draw call, south in autumn and north in spring, out of an
 * aeroplane's way, and no part in a bird strike.
 *
 *   node .claude/devtools/briefs/one-check-named.mjs "<url>?mute=1" ./tests/features/geese.browser.js check "" 1
 */
export const id = 'geese';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r, say = () => {}) {
  const P = await import('../../src/features/skein/plan.js');
  await sim.featuresReady;
  sim.autoPauseOnHide = false;
  const errors = [];
  const origError = console.error;
  console.error = function (...a) {
    errors.push(a.map(String).join(' ').slice(0, 200));
    return origError.apply(this, a);
  };
  window.__gooseSeed = 4242;
  try {
    // by day: nothing of it is even fetched
    await sim.startMode('free', { airborne: true, time: 'day', condition: 'clear', windSpeedKts: 6, windDirDeg: 250, aircraft: 'skylark', loadingScreen: false });
    for (let i = 0; i < 40; i++) sim.step(0.05);
    await sleep(600);
    r.ok('geese: by day nothing of them is fetched', !sim.geese, `sun ${sim.weather.timeInfo.sunElev.toFixed(1)} deg`);

    await sim.startMode('free', { airborne: true, time: 'sunset', condition: 'clear', windSpeedKts: 6, windDirDeg: 250, aircraft: 'skylark', loadingScreen: false });
    for (let i = 0; i < 20; i++) sim.step(0.05);
    for (let i = 0; i < 300 && !sim.geese; i++) {
      await sleep(100);
      sim.step(0.02);
    }
    const G = sim.geese;
    r.ok('geese: at sunset the door fetches them', !!G, `sun ${sim.weather.timeInfo.sunElev.toFixed(1)} deg`);
    if (!G) return;
    G.setMonth(10);
    G.begin(sim);
    for (let i = 0; i < 300 && !G.gooseState().warmed; i++) {
      await sleep(100);
      sim.step(0.02);
    }
    const S = G._S;
    const st = G.gooseState();
    r.ok('geese: the picture is in and its program warmed', st.ready && st.warmed, '');
    r.ok('geese: a line is plotted along the coast, clear of the runways', !!st.route && st.route.clear && st.route.length > 25000, st.route ? `${Math.round(st.route.length)} m, ${st.route.side > 0 ? 'east' : 'west'} side, pushed ${st.route.push} m` : '');
    {
      const T = await import('../../src/world/terrain.js');
      const rw = [];
      for (const x of [T.AIRPORT.runway, T.AIRPORT.runway2, ...(T.AIRPORT.runways || [])]) if (x) rw.push({ cx: x.cx, cz: x.cz, length: x.length, headingDeg: x.headingDeg ?? 90 }); // (the main strip says nothing: it is 09/27)
      let bad = 0;
      const o = {};
      for (let s = 0; s < S.route.length; s += 100) {
        P.routeAt(S.route, s, o);
        if (P.inFlightPath(o.x, o.z, rw)) bad++;
      }
      r.ok('geese: no part of the line is in this airport\'s flight paths', bad === 0 && rw.length >= 1, `${bad} of ${Math.round(S.route.length / 100)} points, ${rw.length} runway(s)`);
    }
    // the skein nearest the middle
    const pick = () => {
      let best = -1;
      let bd = Infinity;
      const o = {};
      for (let i = 0; i < G.gooseState().skeins; i++) {
        const p = G.skeinNow(i, o);
        if (!p || p.edge < 1) continue;
        const d = Math.hypot(p.x - S.routeAt.x, p.z - S.routeAt.z);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      return best;
    };
    // every skein of the line, not one of them: each goes the season's way (the line bends round the airport, so not each due south), most of them plainly
    const ways = (sign) => {
      const o = {};
      let least = Infinity;
      let sum = 0;
      const n = G.gooseState().skeins;
      for (let i = 0; i < n; i++) {
        const w = G.skeinNow(i, o).fz * sign;
        least = Math.min(least, w);
        sum += w;
      }
      return { ok: least > 0 && sum / n > 0.6, words: `${n} skeins: least ${least.toFixed(2)}, mean ${(sum / n).toFixed(2)} of their way` };
    };
    const cam = sim.camera;
    const ac = sim.aircraft;
    let k = pick();
    let p = G.skeinNow(k, {});
    r.ok('geese: 15 to 40 birds at 150 to 600 m, heading south in November', p.n >= 15 && p.n <= 40 && p.y >= 150 && p.y <= 600 + 1 && ways(1).ok, `${ways(1).words}; ${p.n} birds (${p.shape}) at ${Math.round(p.y)} m, way (${p.fx.toFixed(2)}, ${p.fz.toFixed(2)})`);
    const look = (back, side, up) => {
      const q = G.skeinNow(k, {});
      cam.position.set(q.x - q.fx * back - q.fz * side, q.y + up, q.z - q.fz * back + q.fx * side);
      cam.lookAt(q.x, q.y, q.z);
      cam.updateMatrixWorld(true);
      return q;
    };
    // the aeroplane well away; the eye 200 m to one side
    ac.pos.set(p.x + 4000, p.y + 1200, p.z);
    ac.vel.set(0, 0, 40);
    const P0 = S.mesh.userData.P.array;
    for (let i = 0; i < 30; i++) {
      look(20, 200, -40);
      G.update(sim, 1 / 30);
    }
    sim.renderer.render(sim.scene, cam);
    let st2 = G.gooseState();
    r.ok('geese: the skein is drawn, every bird a card, all in one draw call', st2.drawn >= p.n && S.mesh.visible && S.mesh.geometry.instanceCount === st2.drawn && sim.scene.getObjectsByProperty('name', 'geese').length === 1, `${st2.drawn} cards, ${st2.inSight} skein(s) in sight`);
    r.ok('geese: no buffers are made as they fly', S.mesh.userData.P.array === P0 && P0.length === G.CARDS * 4, '');
    {
      const gl = sim.renderer.getContext();
      const mine = (sim.renderer.info.programs || []).filter((x) => x.name === 'geese');
      r.ok('geese: its one program links', mine.length === 1 && gl.getProgramParameter(mine[0].program, gl.LINK_STATUS), `${mine.length}`);
    }
    {
      // they move: a second on, each bird about 16.5 m further south, wings at another moment
      const a0 = Array.from(P0.subarray(0, 8));
      for (let i = 0; i < 30; i++) G.update(sim, 1 / 30);
      const moved = Math.hypot(P0[0] - a0[0], P0[2] - a0[2]);
      r.ok('geese: flying at a goose\'s pace, wings beating', moved > 13 && moved < 20 && Math.abs(P0[3] - a0[3]) > 1e-3 && Math.abs(P0[3] - P0[7]) > 1e-3, `${moved.toFixed(1)} m in a second; beats ${P0[3].toFixed(2)}, ${P0[7].toFixed(2)}`);
    }

    // an aeroplane flown straight at them
    say('geese: giving way');
    {
      p = G.skeinNow(k, {});
      const gave0 = G.gooseState().stats.gaveWay;
      ac.pos.set(p.x + p.fx * 1800, p.y, p.z + p.fz * 1800);
      ac.vel.set(-p.fx * 60, 0, -p.fz * 60);
      let min = Infinity;
      for (let i = 0; i < 30 * 40; i++) {
        ac.pos.x += ac.vel.x / 30;
        ac.pos.z += ac.vel.z / 30;
        look(20, 200, -40);
        G.update(sim, 1 / 30);
        const n = S.mesh.geometry.instanceCount;
        for (let b = 0; b < n; b++) min = Math.min(min, Math.hypot(P0[b * 4] + S.mesh.position.x - ac.pos.x, P0[b * 4 + 1] - ac.pos.y, P0[b * 4 + 2] + S.mesh.position.z - ac.pos.z));
      }
      r.ok('geese: they give way to an aeroplane flown straight at them', min > 120 && G.gooseState().stats.gaveWay > gave0, `nearest bird ${min.toFixed(0)} m`);
      r.ok('geese: the aeroplane is unharmed and no strike was started by them', !ac.crashed && !(sim.birdStrike && sim.birdStrike.active), '');
    }

    // spring: north
    G.setMonth(3);
    G.begin(sim);
    for (let i = 0; i < 5; i++) {
      G.update(sim, 1 / 30);
    }
    k = pick();
    p = G.skeinNow(k, {});
    r.ok('geese: in April they go north', ways(-1).ok, ways(-1).words);
    G.setMonth(null);

    // night: none
    say('geese: night');
    await sim.startMode('free', { airborne: true, time: 'night', condition: 'clear', windSpeedKts: 6, windDirDeg: 250, aircraft: 'skylark', loadingScreen: false });
    for (let i = 0; i < 20; i++) sim.step(0.05);
    const stn = G.gooseState();
    r.ok('geese: at night there are none', stn.strength === 0 && stn.drawn === 0 && !S.mesh.visible, `sun ${sim.weather.timeInfo.sunElev.toFixed(1)} deg`);
    r.ok('geese: nothing was logged as an error', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    console.error = origError;
    delete window.__gooseSeed;
    if (sim.geese) sim.geese.setMonth(null);
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
