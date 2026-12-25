/**
 * MARKS ON THE WATER, in the game: only at the hour, only in the place, only where the water
 * is moved; gone in seconds; one draw call.
 *
 *   node .claude/devtools/briefs/one-check-named.mjs "<url>?mute=1" ./tests/features/stir.browser.js check "" 1
 */
export const id = 'stir';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r, say = () => {}) {
  const P = await import('../../src/features/stir/plan.js');
  const M = await import('../../src/world/maps.js');
  const T = await import('../../src/world/terrain.js');
  await sim.featuresReady;
  sim.autoPauseOnHide = false;
  const Z = P.STIR;
  const errors = [];
  const origError = console.error;
  console.error = function (...a) {
    errors.push(a.map(String).join(' ').slice(0, 200));
    return origError.apply(this, a);
  };
  const before = { map: sim.settings.map, moon: sim.weather.moonPhase };
  const id = M.MAPS.find((m) => P.here(m.id)).id;
  const boat = async () => {
    sim.startDrive('boat');
    for (let i = 0; i < 100 && !(sim.vehicle && sim.vehicle.isBoat && sim.mode === 'drive'); i++) await sleep(100);
  };
  const toMap = async (want) => {
    if (T.MAP.id === want) return;
    const was = sim.scenery;
    sim.setMap(want);
    for (let i = 0; i < 900 && (sim.scenery === was || T.MAP.id !== want); i++) await sleep(20);
    await sleep(300);
  };
  try {
    // each game keeps its own map: the boat game first, then the map, then the boat again
    await boat();
    await toMap(id);
    await boat();
    const v = sim.vehicle;
    r.ok('stir: a boat, on the map', !!v && v.isBoat && T.MAP.id === id, '');
    for (let i = 0; i < 60; i++) sim.step(0.05);
    await sleep(500);
    r.ok('stir: by day nothing of it is fetched', !sim.stir, `sun ${sim.weather.timeInfo.sunElev.toFixed(1)}`);
    sim.weather.setTime('night');
    sim.weather.moonPhase = 0.08;
    for (let i = 0; i < 300 && !sim.stir; i++) {
      await sleep(100);
      sim.step(0.05);
    }
    const R = sim.stir;
    r.ok('stir: at night, there, the door fetches it', !!R, `sun ${sim.weather.timeInfo.sunElev.toFixed(1)}`);
    if (!R) return;
    const S = R._S;
    const drive = (x0, z0, speed, secs, moon = 0.08) => {
      sim.weather.moonPhase = moon;
      for (let i = 0; i < secs * 30; i++) {
        v.pos.x = x0 + (speed * i) / 30;
        v.pos.z = z0;
        v.heading = 90;
        v.speed = speed;
        R.update(sim, 1 / 30);
      }
    };
    const rest = (secs) => {
      for (let i = 0; i < secs * 30; i++) {
        v.speed = 0;
        R.update(sim, 1 / 30);
      }
    };
    rest(6);
    // still water: only the faint edge
    const st0 = R.stirState();
    r.ok('stir: a boat lying still leaves nothing', st0.stats.hull === 0 && st0.amount === 1, `amount ${st0.amount}, ${st0.live} faint ones at the edge`);
    const hull0 = st0.stats.hull;
    drive(Z.x - 120, Z.z + 40, 8, 5);
    const st1 = R.stirState();
    r.ok('stir: under way through the middle she leaves a trail', st1.stats.hull > hull0 + 30 && st1.live > 60 && st1.visible, `${st1.live} alight`);
    for (let i = 0; i < 300 && !R.stirState().warmed; i++) await sleep(100);
    sim.renderer.render(sim.scene, sim.camera);
    {
      const gl = sim.renderer.getContext();
      const mine = (sim.renderer.info.programs || []).filter((x) => x.name === 'stir');
      r.ok('stir: one draw call, its program links', sim.scene.getObjectsByProperty('name', 'stir').length === 1 && mine.length === 1 && gl.getProgramParameter(mine[0].program, gl.LINK_STATUS), `${mine.length} program(s)`);
    }
    {
      // every mark made is inside the place, on water, and none lasts past 4 s
      const A = S.A.array;
      const B = S.B.array;
      let out = 0;
      let dry = 0;
      let long = 0;
      let n = 0;
      for (let i = 0; i < Z.pool; i++) {
        if (A[i * 4 + 3] < 0) continue;
        n++;
        if (Math.hypot(A[i * 4] - Z.x, A[i * 4 + 2] - Z.z) > Z.r1) out++;
        if (T.groundHeightAt(A[i * 4], A[i * 4 + 2]) > 0) dry++;
        if (B[i * 4 + 2] < 2 || B[i * 4 + 2] > 4.001) long++;
      }
      r.ok('stir: every mark is in the place, on the water, and lasts 2 to 4 s', n > 50 && out === 0 && dry === 0 && long === 0, `${n} marks: ${out} outside, ${dry} on land, ${long} of another length`);
    }
    {
      // faster is brighter
      const k = (speed) => {
        const from = S.next;
        drive(Z.x - 60, Z.z + 40, speed, 1.5);
        let sum = 0;
        let n = 0;
        for (let j = 0; j < 40; j++) {
          const i = (S.next - 1 - j + Z.pool) % Z.pool;
          if (S.C.array[i * 4 + 2] < 1.65 && S.C.array[i * 4 + 2] > 1.55) {
            sum += S.B.array[i * 4 + 1];
            n++;
          }
        }
        return n ? sum / n : 0;
      };
      const slow = k(2.5);
      const fast = k(9);
      r.ok('stir: brighter the faster she goes', fast > slow * 1.5 && slow > 0, `${slow.toFixed(2)} at 2.5 m/s, ${fast.toFixed(2)} at 9 m/s`);
    }
    rest(4.6);
    {
      // what is still alight is the faint edge only: nothing the boat left
      let strong = 0;
      let faint = 0;
      for (let i = 0; i < Z.pool; i++) {
        if (S.t - S.A.array[i * 4 + 3] >= S.B.array[i * 4 + 2]) continue;
        if (S.C.array[i * 4 + 2] < 2.5) strong++; // (the edge's own are laid 2.6 times as long as wide, hers under 1.8)
        else faint++;
      }
      r.ok('stir: stopped, the trail is gone within 4 to 5 s; only the edge, faintly', strong === 0 && faint > 3 && faint < 60, `${strong} of hers, ${faint} at the edge`);
    }
    // a bright moon in a clear sky: nothing; the same moon behind an overcast: there
    const m0 = R.stirState().made;
    drive(Z.x - 120, Z.z + 40, 8, 3, 0.95);
    const stm = R.stirState();
    r.ok('stir: under a bright moon in a clear sky there is none', stm.made === m0 && stm.amount === 0 && !stm.visible, `amount ${stm.amount}`);
    {
      const deck = sim.weather.cond.deck;
      const c = sim.weather.cond;
      let over = P.dark(sim.weather.timeInfo.sunElev, 0.95, 0.94);
      r.ok('stir: the same moon behind an overcast: all of it', over === 1 && P.dark(sim.weather.timeInfo.sunElev, 0.95, deck) === 0, `deck now ${deck}`);
      void c;
    }
    // elsewhere on the same map: nothing
    const m1 = R.stirState().made;
    drive(Z.x + 2500, Z.z + 1500, 8, 3);
    r.ok('stir: elsewhere on the same water there is none', R.stirState().made === m1, `${R.stirState().made - m1} made`);

    // a rotor low over it
    say('stir: the rotor');
    await sim.startMode('free', { airborne: true, time: 'night', condition: 'clear', windSpeedKts: 4, windDirDeg: 250, aircraft: 'uh60', loadingScreen: false });
    sim.weather.moonPhase = 0.08;
    const ac = sim.aircraft;
    const hover = (y, secs) => {
      for (let i = 0; i < secs * 30; i++) {
        ac.pos.set(Z.x - 40, y, Z.z + 20);
        ac.vel.set(0, 0, 0);
        ac.agl = y;
        R.update(sim, 1 / 30);
      }
    };
    const r0 = R.stirState().stats.rotor;
    hover(120, 3);
    const hi = R.stirState().stats.rotor - r0;
    hover(8, 3);
    const lo = R.stirState().stats.rotor - r0 - hi;
    {
      // where the last of them were laid: a ring, outside the disc
      let rs = 0;
      let n = 0;
      for (let j = 0; j < 60; j++) {
        const i = (S.next - 1 - j + Z.pool) % Z.pool;
        if (S.C.array[i * 4 + 2] > 1.75 && S.C.array[i * 4 + 2] < 1.85) {
          rs += Math.hypot(S.A.array[i * 4] - (Z.x - 40), S.A.array[i * 4 + 2] - (Z.z + 20));
          n++;
        }
      }
      const SP = (await import('../../src/aircraft/physics.js')).SPEC;
      r.ok('stir: a helicopter low over it presses a ring into it; high over it, nothing', hi === 0 && lo > 60 && n > 10 && rs / n > SP.rotorRadius * 1.2 && rs / n < SP.rotorRadius * 3, `${lo} marks from 8 m at ${(rs / Math.max(1, n)).toFixed(1)} m (rotor ${SP.rotorRadius} m); ${hi} from 120 m`);
    }
    // an aeroplane run along the water
    say('stir: on the water');
    {
      const p0 = R.stirState().stats.plane;
      for (let i = 0; i < 90; i++) {
        ac.pos.set(Z.x - 80 + (20 * i) / 30, 0.3, Z.z + 40);
        ac.vel.set(20, 0, 0);
        ac.agl = 0.3;
        R.update(sim, 1 / 30);
      }
      r.ok('stir: anything run along the water leaves its track', R.stirState().stats.plane > p0 + 20, `${R.stirState().stats.plane - p0}`);
    }
    r.ok('stir: nothing was logged as an error', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    console.error = origError;
    sim.weather.moonPhase = before.moon;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
