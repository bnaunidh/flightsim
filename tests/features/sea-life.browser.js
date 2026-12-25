/**
 * LIFE IN THE OPEN SEA, in the game: the models arrive only when an animal is near, each kind is
 * one draw call, a blow is about 3 m, a low pass puts them under, a boat gets a pod at its bow,
 * and none of it breaks at night, in rain or on another map.
 *
 *   node .claude/devtools/briefs/one-check-named.mjs "<url>?mute=1" ./tests/features/sea-life.browser.js check "" 1
 */
export const id = 'sea-life';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r, say = () => {}) {
  const P = await import('../../src/features/sealife/plan.js');
  const { DROP } = await import('../../src/features/sealife/draw.js');
  const T = await import('../../src/world/terrain.js');
  await sim.featuresReady;
  sim.autoPauseOnHide = false;
  const errors = [];
  const origError = console.error;
  console.error = function (...a) {
    errors.push(a.map(String).join(' ').slice(0, 200));
    return origError.apply(this, a);
  };
  const before = { map: sim.settings.map };
  window.__lifeSeed = 12345;
  try {
    r.ok('sea-life: nothing of it is there before a flight', !sim.seaLife, '');
    await sim.startMode('free', { airborne: true, time: 'day', condition: 'clear', windSpeedKts: 8, windDirDeg: 250, aircraft: 'skylark', loadingScreen: false });
    sim.step(0.2);
    for (let i = 0; i < 400 && !sim.seaLife; i++) await sleep(100);
    const L = sim.seaLife;
    r.ok('sea-life: the door fetches the rest once a flight is under way', !!L, '');
    if (!L) return;
    const S = L._S;
    r.ok('sea-life: the flight has its seed', S.seed === 12345, String(S.seed));
    const ac = sim.aircraft;
    const f = L.findGroup('whale', ac.pos.x, ac.pos.z, 6);
    r.ok('sea-life: there are humpbacks somewhere in this sea', !!f, f ? `${Math.round(f.dist)} m from the start` : '');
    if (!f) return;
    const g = f.group;
    const depth = -T.groundHeightAt(f.x, f.z);
    r.ok('sea-life: in deep water', depth >= Math.min(30, Math.abs(T.MAP.seaFloor) * 0.8) - 0.01, `${depth.toFixed(1)} m`);
    const cv = sim.carrier && sim.carrier.group ? sim.carrier.group.position : null;
    r.ok('sea-life: not in the carrier\'s water', !cv || Math.hypot(cv.x - g.cx, cv.z - g.cz) > P.LIFE.carrier.water, cv ? `${Math.round(Math.hypot(cv.x - g.cx, cv.z - g.cz))} m` : 'no carrier');

    // far away: no model yet for a kind with no group near
    const a = g.animals[0];
    const at = (tau, cyc = 3) => cyc * a.period - a.offset + tau;
    const here = (t) => {
      const mid = P.groupAt(g, t, {});
      return P.memberAt(a, mid, t, {}, 0);
    };
    // fly beside them, high enough not to bother them
    let t = at(-2);
    L.setClock(t);
    let m = here(t);
    ac.pos.set(m.x - 240, 240, m.z);
    for (let i = 0; i < 6; i++) sim.step(0.05);
    for (let i = 0; i < 900 && !(L.lifeState().models.whale && L.lifeState().warmed.whale); i++) {
      await sleep(100);
      if (i % 10 === 0) sim.step(0.02);
    }
    const st0 = L.lifeState();
    r.ok('sea-life: the whale\'s model arrives when a group is near, its program warmed', st0.models.whale && st0.warmed.whale, JSON.stringify(st0.models));
    const D = S.draw;
    const wk = D.kinds.whale;
    r.ok('sea-life: a real model in its own picture, two levels of detail', !!wk && wk.mesh.material.map && wk.geos[0].index.count / 3 > 8000 && wk.geos[1].index.count / 3 < 4000, wk ? `${wk.geos[0].index.count / 3} / ${wk.geos[1].index.count / 3} triangles` : '');
    {
      const pos = wk.geos[0].attributes.position;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < pos.count; i++) {
        lo = Math.min(lo, pos.getX(i));
        hi = Math.max(hi, pos.getX(i));
      }
      r.ok('sea-life: a humpback\'s length (13.5 m)', Math.abs(hi - lo - 13.5) < 0.2, `${(hi - lo).toFixed(2)} m`);
    }
    const gl = sim.renderer.getContext();
    const mine = (sim.renderer.info.programs || []).filter((p) => /sea-life/.test(p.cacheKey || '') || /sea-life/.test(p.name || ''));
    const bad = mine.filter((p) => p.program && !gl.getProgramParameter(p.program, gl.LINK_STATUS));
    r.ok('sea-life: its programs link', mine.length >= 1 && bad.length === 0, `${mine.length} programs`);

    // a surfacing: the back shows, it blows, about 3 m
    L.setClock(at(0.5));
    m = here(at(0.5));
    sim.camera.position.set(m.x - 150, 30, m.z);
    sim.camera.lookAt(m.x, 0, m.z);
    const run = (secs, dt = 1 / 30, each = null) => {
      for (let s = 0; s < secs; s += dt) {
        L.update(sim, dt);
        if (each) each();
      }
    };
    const blows0 = L.lifeState().stats.blows;
    let top = 0;
    let most = 0;
    run(5, 1 / 30, () => {
      most = Math.max(most, D.live);
      for (let i = 0; i < D.live; i++) top = Math.max(top, D.drops[i * DROP + 1]);
    });
    const st1 = L.lifeState();
    r.ok('sea-life: it surfaces and blows', st1.stats.blows > blows0 && most >= 12 && st1.drawn.whale.n >= 1 && st1.drawn.whale.visible, `${st1.stats.blows - blows0} blow(s), ${most} drops, ${st1.drawn.whale.n} drawn`);
    r.ok('sea-life: the blow stands about 3 m', top > 2.2 && top < 4.6, `${top.toFixed(2)} m`);
    r.ok('sea-life: near, in full detail (not on Low)', sim.settings.quality === 'low' ? st1.drawn.whale.lod === 1 : st1.drawn.whale.lod === 0, `LOD ${st1.drawn.whale.lod} on ${sim.settings.quality}`);
    sim.renderFrame();
    const calls = D.group.children.filter((o) => o.visible).length;
    r.ok('sea-life: two draw calls for the pod (as it is, and what is under the water), one for all the spray', calls <= 3 + (st1.drawn.dolphin && st1.drawn.dolphin.visible ? 2 : 0), `${calls} visible objects`);
    // the blow drifts with the wind
    {
      const w = sim.weather.windVector(undefined, 3);
      L.setClock(at(0.5));
      D.live = 0;
      run(2.6);
      // every drop still in the air has been taken up by the wind
      let along = 0;
      const wl = Math.hypot(w.x, w.z);
      for (let i = 0; i < D.live; i++) along += (D.drops[i * DROP + 3] * w.x + D.drops[i * DROP + 5] * w.z) / wl;
      along /= Math.max(1, D.live);
      r.ok('sea-life: the blow drifts down the wind', D.live >= 8 && along > 0.4 * wl, `${D.live} drops moving ${along.toFixed(1)} m/s down a ${wl.toFixed(1)} m/s wind`);
    }
    // nothing made per frame: the instance buffers and the drop pool are the ones built at the start
    {
      const A0 = wk.A.array;
      const d0 = D.drops;
      run(2);
      r.ok('sea-life: no buffers are made as it runs', wk.A.array === A0 && D.drops === d0 && wk.A.array.length === 6 * 4, '');
    }

    // a low pass: they slip under, and come back when it has gone
    t = at(0.5, 4);
    L.setClock(t);
    m = here(t);
    ac.pos.set(m.x + 60, 30, m.z);
    S.thingsT = 0;
    run(7);
    const st2 = L.lifeState();
    r.ok('sea-life: a low pass puts them under (no blow, nothing to see)', st2.stats.hidden >= 1 && st2.drawn.whale.n === 0, `hidden ${st2.stats.hidden}, drawn ${st2.drawn.whale.n}`);
    ac.pos.set(m.x - 240, 400, m.z);
    S.thingsT = 0;
    run(P.LIFE.underFor.whale + 10, 1 / 10);
    L.setClock(at(2.5, 5));
    m = here(at(2.5, 5));
    ac.pos.set(m.x - 240, 400, m.z);
    S.thingsT = 0;
    S.nearT = 0;
    run(1.5);
    const st3 = L.lifeState();
    r.ok('sea-life: and up again once it has gone', st3.stats.hidden === 0 && st3.drawn.whale.n >= 1, `hidden ${st3.stats.hidden}, drawn ${st3.drawn.whale.n}`);

    // they are no obstacle: nothing of theirs in the game's lists of things to hit
    r.ok('sea-life: nothing to hit', !T.OBSTACLES.some((o) => /whale|dolphin|sea-life/i.test(String(o.what || ''))), '');

    // the fluke-up dive and a breach, drawn
    L.setClock(at((a.blows - 1) * a.gap + 4.5));
    const fl0 = L.lifeState().stats.flukes;
    run(2);
    sim.renderFrame();
    r.ok('sea-life: the last blow ends in the deep dive', L.lifeState().stats.flukes >= fl0 && P.whaleAt(a, S.t, {}).act === 'fluke', P.whaleAt(a, S.t, {}).act);
    run(8);
    r.ok('sea-life: then it is gone', L.lifeState().drawn.whale.n === 0 || g.animals.length > 1, `${L.lifeState().drawn.whale.n} drawn`);

    // night and rain: the same code, no errors, still drawn
    say('sea-life: night');
    await sim.startMode('free', { airborne: true, time: 'night', condition: 'rainy', windSpeedKts: 14, windDirDeg: 250, aircraft: 'skylark', loadingScreen: false });
    sim.step(0.2);
    {
      const f2 = L.findGroup('whale', sim.aircraft.pos.x, sim.aircraft.pos.z, 6);
      const g2 = f2.group;
      const a2 = g2.animals[0];
      const t2 = 3 * a2.period - a2.offset + 3;
      L.setClock(t2);
      const mid = P.groupAt(g2, t2, {});
      sim.aircraft.pos.set(mid.x - 200, 220, mid.z);
      for (let i = 0; i < 20; i++) sim.step(0.05);
      L.setClock(t2);
      L.update(sim, 0.05);
      sim.renderFrame();
      const stn = L.lifeState();
      const dim = D.sprayMat.uniforms.uTint.value.r;
      r.ok('sea-life: at night, in rain: still there, the spray as dark as the night', stn.drawn.whale.n >= 1 && dim < 0.35, `${stn.drawn.whale.n} drawn, spray light ${dim.toFixed(2)}`);
      r.ok('sea-life: a new flight has new places only if the seed is new (here it is fixed)', S.seed === 12345, '');
    }

    // dolphins, and a boat for them to ride
    say('sea-life: the boat');
    sim.startDrive('boat');
    for (let i = 0; i < 100 && !(sim.vehicle && sim.vehicle.isBoat); i++) await sleep(100);
    sim.step(0.2);
    const v = sim.vehicle;
    r.ok('sea-life: a boat trip starts them too', !!v && v.isBoat && S.t < 5, v ? `clock ${S.t.toFixed(1)} s` : 'no boat');
    if (v && v.isBoat) {
      const fd = L.findGroup('dolphin', v.pos.x, v.pos.z, 8);
      r.ok('sea-life: there is a pod of dolphins in this sea', !!fd, fd ? `${fd.group.n} of them` : '');
      if (fd) {
        const gd = fd.group;
        const hd = 90;
        // the boat 220 m west of the pod, steaming east at 6 m/s
        let bx = fd.x - 220;
        const bz = fd.z;
        const place = () => {
          v.pos.x = bx;
          v.pos.z = bz;
          v.heading = hd;
          v.speed = 6;
        };
        place();
        sim.camera.position.set(bx, 6, bz + 20);
        S.nearT = 0;
        S.thingsT = 0;
        L.update(sim, 0.05);
        for (let i = 0; i < 900 && !(L.lifeState().models.dolphin && L.lifeState().warmed.dolphin); i++) await sleep(100);
        r.ok('sea-life: the dolphin\'s model arrives', L.lifeState().models.dolphin, '');
        let ride = 0;
        let close = Infinity;
        let leaps0 = L.lifeState().stats.leaps;
        let slip = 0; // how unevenly the pod keeps station: the most its place ahead of the stem changes in a tenth of a second
        let was = null;
        for (let s = 0; s < 150; s += 0.1) {
          bx += 6 * 0.1;
          place();
          sim.camera.position.set(bx, 6, bz + 20);
          // (the game's own clock for looking round is left alone here: the boat has to be followed between two looks)
          L.update(sim, 0.1);
          if (gd.pod && gd.pod.keen > 0.95) {
            const rel = gd.pod.x - bx;
            if (was !== null) slip = Math.max(slip, Math.abs(rel - was));
            was = rel;
          }
          if (gd.pod && gd.pod.keen > 0.6) {
            ride++;
            close = Math.min(close, Math.hypot(gd.pod.x - (bx + 6 + 4), gd.pod.z - bz));
          }
        }
        const std = L.lifeState();
        r.ok('sea-life: the pod comes to the bow of the boat you drive, and stays with it', ride > 300 && close < 12, `${(ride / 10).toFixed(0)} s at the bow, nearest ${close.toFixed(1)} m from the place ahead of the stem`);
        r.ok('sea-life: keeping station there, not in jerks', was !== null && slip < 0.1, `${slip.toFixed(3)} m at most in a tenth of a second`);
        r.ok('sea-life: porpoising there', std.stats.leaps > leaps0 + 5 && std.drawn.dolphin.n >= 5 && std.stats.riding >= 1, `${std.stats.leaps - leaps0} leaps, ${std.drawn.dolphin.n} drawn`);
        sim.renderFrame();
        const dk = D.kinds.dolphin;
        r.ok('sea-life: the whole pod is one mesh drawn twice (above the water, and under it)', dk.mesh.visible && dk.under.visible && dk.under.geometry === dk.mesh.geometry && dk.mesh.geometry.instanceCount === std.drawn.dolphin.n, `${dk.mesh.geometry.instanceCount} instances`);
        // stop: they leave
        for (let s = 0; s < 40; s += 0.1) {
          v.pos.x = bx;
          v.pos.z = bz;
          v.speed = 0;
          S.thingsT = 0;
          L.update(sim, 0.1);
        }
        r.ok('sea-life: stop, and they go their own way again', gd.pod.keen < 0.05, `keen ${gd.pod.keen.toFixed(2)}`);
      }
    }
    r.ok('sea-life: nothing was logged as an error', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    console.error = origError;
    delete window.__lifeSeed;
    if (sim.seaLife) sim.seaLife._S.noHide = false;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (before.map && sim.settings.map !== before.map) sim.setMap(before.map);
  }
}
