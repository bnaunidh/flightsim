/**
 * The World Map's airports are alive (features/traffic.js at a World Map
 * field, features/traffic/world-field.js for the field you fly to):
 *
 *   node .claude/devtools/briefs/one-check.mjs '<url>?mute=1' ./tests/features/wm-airport-traffic.browser.js check "" 1
 *
 * The owner, 2026-12-08: "sometimes when i wanna become passenger, IM THE ONLY
 * GOD DAMN PLANE". On the World Map — Preview, at Low (the class's iPads):
 *   - Free Flight at a gate at Haven in an A320: within a few seconds at
 *     least three AI aeroplanes live at the field (one on a stand, on the
 *     pavement), and the sky's own traffic (world-traffic.js) is as it was
 *   - "Other aeroplanes" off: none; on again: they are back
 *   - a passenger trip from the gate: the crew has the aeroplane and the field
 *     still has its traffic round you
 *   - fly to another field (Marram, 27 km): the traffic moves there — nobody
 *     appears or vanishes within 3 km of you on the way — and lives on that
 *     field's own pavement: parked on its free stands, taxiing, never NaN;
 *     fly back and it is at Haven again
 *   - a new flight starts back at the loaded airport; put down at another
 *     field by the game (a reset, a skip) its traffic is there at once
 *   - the cost: the traffic's own update, mean ms a frame
 * The map, the quality and the switch are put back afterwards.
 */
export const id = 'wm-airport-traffic';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

export async function check(sim, r, say) {
  say && say('wm-airport-traffic: aeroplanes at the World Map\'s airports');
  const wp = sim.worldPreview;
  if (!wp) {
    r.ok('wm-airport-traffic: the World Map preview is installed', false, 'sim.worldPreview missing');
    return;
  }
  const before = { quality: sim.settings.quality, traffic: sim.settings.traffic };
  const errors = [];
  const oe = console.error;
  console.error = (...a) => {
    errors.push(a.map(String).join(' ').slice(0, 300));
    oe.apply(console, a);
  };
  sim.autoPauseOnHide = false;
  const run = (s, dt = 1 / 30) => {
    const n = Math.max(1, Math.round(s / dt));
    for (let i = 0; i < n; i++) sim.step(dt);
  };
  const TR = await import('../../src/features/traffic.js');
  const PV = await import('../../src/world/worldmap/preview.js');
  const T = await import('../../src/world/terrain.js');
  const list = () => (Array.isArray(sim.traffic) ? sim.traffic : []);
  const near = (a, m) => list().filter((c) => Math.hypot(c.pos.x - a.x, c.pos.z - a.z) < m);
  const finiteAll = () => list().every((c) => [c.pos.x, c.pos.y, c.pos.z, c.heading, c.speed].every(Number.isFinite));
  try {
    sim.settings.quality = 'low';
    sim.settings.traffic = true;
    let done = wp.whenBuilt();
    wp.choose('haven');
    await Promise.race([done, wait(180000)]);
    if (sim.qualityBuilt !== 'low') {
      done = wp.whenBuilt();
      sim.applyQualityNow('low');
      await Promise.race([done, wait(180000)]);
    }
    const haven = PV.airportById('haven');
    const marram = PV.airportById('marram');
    const start = async () => {
      await sim.startMode('free', { aircraft: 'a320', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, startAt: 'gate', loadingScreen: false });
      if (sim.state === 'paused') sim.resume();
    };

    /* ---- at the gate ---- */
    await start();
    run(4);
    let st = TR.trafficState();
    const me = sim.aircraft.pos;
    const atField = near(haven, 20000);
    const parked = st.craft.filter((c) => c.onGround && T.isPaved(c.pos[0], c.pos[2]));
    r.ok('wm-airport-traffic: Free Flight at a gate at Haven in an A320: at least 3 AI aeroplanes at the field within a few seconds',
      st.on && atField.length >= 3 && list().length >= 3,
      `${list().length} published, ${atField.length} within 20 km of Haven (${st.why}): ${st.craft.map((c) => `${c.callsign} ${c.type} ${c.phase} ${Math.round(Math.hypot(c.pos[0] - me.x, c.pos[2] - me.z))} m`).join('; ')}`);
    r.ok('wm-airport-traffic: one of them is on the ground, on the field\'s pavement, and none is a NaN', parked.length >= 1 && finiteAll(), `${parked.length} on the pavement`);
    r.ok('wm-airport-traffic: it is the loaded airport\'s own traffic (not moved anywhere), and it may follow you', st.home === null && st.roam === true, JSON.stringify({ home: st.home, roam: st.roam }));
    {
      const WT = await Promise.race([wp.whenTraffic(), wait(30000).then(() => null)]);
      const TP = await import('../../src/world/worldmap/traffic-plan.js');
      const n = WT ? WT.state().n : -1;
      r.ok('wm-airport-traffic: the sky\'s own traffic is as it was (the tier\'s 8 at Low)', n === TP.TIERS.low.n, `${n} flying`);
    }

    /* ---- the switch ---- */
    sim.settings.traffic = false;
    const off = TR.applyTrafficSwitch(sim);
    run(3);
    r.ok('wm-airport-traffic: "Other aeroplanes" off: none', off === 0 && list().length === 0 && !TR.trafficState().on, `${list().length} left`);
    sim.settings.traffic = true;
    const on = TR.applyTrafficSwitch(sim);
    run(2);
    r.ok('wm-airport-traffic: on again: they are back', on >= 3 && list().length >= 3, `${list().length}`);
    sim.settings.traffic = false;
    await start();
    run(4);
    r.ok('wm-airport-traffic: a flight started with the switch off has none', list().length === 0, `${list().length}`);
    sim.settings.traffic = true;

    /* ---- a passenger trip ---- */
    await start();
    run(2);
    {
      const HOOK = await import('../../src/features/passenger/hook.js');
      const okP = await HOOK.flyAsPassenger(sim, { from: 'test' });
      const M = await HOOK.passengerModule();
      for (let i = 0; i < 20; i++) {
        run(0.5);
        await wait(20);
      }
      const ps = M && M.state();
      const here = near(haven, 20000);
      r.ok('wm-airport-traffic: a passenger trip from a World Map gate: the crew has the aeroplane and the field has its traffic (3 or more)',
        !!okP && !!ps && ps.active && here.length >= 3, `passenger ${okP ? 'aboard' : 'not aboard'} (${ps ? ps.phase : '-'}), ${here.length} at Haven: ${here.map((c) => `${c.typeId} ${c.phase}`).join('; ')}`);
      if (M) M.end(sim, 'test');
    }

    /* ---- flying to another field ---- */
    await sim.startMode('free', { aircraft: 'a320', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true, loadingScreen: false });
    if (sim.state === 'paused') sim.resume();
    const ac = sim.aircraft;
    let pop = Infinity;
    let popWhat = '';
    let ids = new Map();
    const watchPops = () => {
      const now = new Map();
      for (const c of list()) now.set(c.id, Math.hypot(c.pos.x - ac.pos.x, c.pos.z - ac.pos.z, c.pos.y - ac.pos.y));
      for (const [k, d] of now) if (!ids.has(k) && d < pop) { pop = d; popWhat = `${k} appeared at ${Math.round(d)} m`; }
      for (const [k, d] of ids) if (!now.has(k) && d < pop) { pop = d; popWhat = `${k} went at ${Math.round(d)} m`; }
      ids = now;
    };
    const flyTo = (from, to, stopShort = 0, speed = 240) => {
      const dist = Math.hypot(to.x - from.x, to.z - from.z);
      const ux = (to.x - from.x) / dist;
      const uz = (to.z - from.z) / dist;
      const dt = 1 / 15;
      const n = Math.ceil((dist - stopShort) / speed / dt);
      const hdg = (Math.atan2(ux, -uz) * 180) / Math.PI;
      ac.reset({ pos: new ac.pos.constructor(from.x, 0, from.z), headingDeg: hdg, speed: 120, altAGL: 2500, engineOn: true, fuel: 1 });
      for (let i = 0; i <= n; i++) {
        ac.pos.set(from.x + ux * speed * dt * i, 2500, from.z + uz * speed * dt * i);
        ac.vel.set(ux * 120, 0, uz * 120);
        sim.step(dt);
        watchPops();
      }
    };
    run(1);
    ids = new Map(list().map((c) => [c.id, 1e9]));
    // Off to the side of Haven first, so the start is not over its apron.
    flyTo({ x: haven.x, z: haven.z + 6000 }, { x: marram.x, z: marram.z + 5000 }, 0);
    st = TR.trafficState();
    const atM = near(marram, 20000);
    r.ok('wm-airport-traffic: fly to Marram: the traffic has moved there (2 or more aeroplanes live at it)', st.home === 'marram' && st.on && atM.length >= 2 && near(haven, 6000).length === 0,
      `home ${st.home}, ${atM.length} at Marram, ${near(haven, 6000).length} left at Haven; field ${st.field && st.field.ok ? `${st.field.slots.length} stands` : st.field && st.field.why}; moved in ${(st.stats.moveMs || 0).toFixed(1)} ms`);
    r.ok('wm-airport-traffic: nobody appeared or vanished within 3 km of you on the way', pop >= 3000, popWhat || 'no one came or went');
    {
      // Five minutes at Marram, watched from 5 km: on the ground they are on its pavement, they move, nobody is a NaN.
      let offPave = 0;
      let moved = 0;
      let worst = '';
      const p0 = new Map(st.craft.map((c) => [c.id, c.pos.slice()]));
      for (let i = 0; i < 300 * 15; i++) {
        ac.pos.set(marram.x, 2500, marram.z + 5000);
        ac.vel.set(0, 0, 0);
        sim.step(1 / 15);
        if (i % 15 === 0) {
          for (const c of TR.trafficState().craft) {
            if (c.onGround && !T.isPaved(c.pos[0], c.pos[2])) {
              const onRw = Math.abs(c.pos[2] - marram.z) <= marram.halfWidth + 2 && Math.abs(c.pos[0] - marram.x) <= marram.length / 2 + 80;
              if (!onRw) {
                offPave++;
                worst = `${c.callsign} ${c.phase} at ${Math.round(c.pos[0] - marram.x)}, ${Math.round(c.pos[2] - marram.z)}`;
              }
            }
          }
        }
      }
      const st2 = TR.trafficState();
      for (const c of st2.craft) {
        const p = p0.get(c.id);
        if (!p || Math.hypot(c.pos[0] - p[0], c.pos[2] - p[2]) > 30) moved++;
      }
      r.ok('wm-airport-traffic: five minutes at Marram: on the ground they are on its pavement or its runway, they move, nobody is a NaN',
        offPave === 0 && moved >= 1 && finiteAll() && st2.craft.length >= 2, `${st2.craft.length} aeroplanes, ${moved} moved, ${offPave} off the pavement ${worst}; ${st2.craft.map((c) => `${c.type} ${c.phase}`).join('; ')}`);
      r.ok('wm-airport-traffic: the cost at an away field: the update under 0.3 ms a frame (mean)', st2.stats.ms < 0.3, `${st2.stats.ms.toFixed(3)} ms mean, ${st2.stats.msMax.toFixed(2)} ms worst`);
    }
    pop = Infinity;
    popWhat = '';
    ids = new Map(list().map((c) => [c.id, 1e9]));
    flyTo({ x: marram.x, z: marram.z + 5000 }, { x: haven.x, z: haven.z + 5000 }, 0);
    st = TR.trafficState();
    r.ok('wm-airport-traffic: fly back: the traffic is at Haven again (3 or more), and nobody popped within 3 km', st.home === null && near(haven, 20000).length >= 3 && pop >= 3000,
      `home ${st.home}, ${near(haven, 20000).length} at Haven; ${popWhat || 'no one came or went near'}`);

    /* ---- a new flight ---- */
    flyTo({ x: haven.x, z: haven.z + 6000 }, { x: marram.x, z: marram.z + 5000 }, 0);
    const away = TR.trafficState().home;
    await start();
    run(3);
    st = TR.trafficState();
    const ac2 = sim.aircraft;
    r.ok('wm-airport-traffic: a new flight starts with the traffic back at the loaded airport', away === 'marram' && st.home === null && near(haven, 20000).length >= 3, `was at ${away}; now ${st.home}, ${near(haven, 20000).length} at Haven`);
    {
      // Put somewhere else by the game (a reset, a skip, a teleport): the traffic is there at once, not after a lap.
      ac2.reset({ pos: new ac2.pos.constructor(marram.x - 400, 0, marram.z), headingDeg: 90, speed: 0, altAGL: 0, engineOn: true, fuel: 1 });
      run(2.5);
      const s2 = TR.trafficState();
      r.ok('wm-airport-traffic: put down at another field by the game (a reset, a skip): its traffic is there at once', s2.home === 'marram' && near(marram, 20000).length >= 2, `home ${s2.home}, ${near(marram, 20000).length} at Marram`);
    }
    r.ok('wm-airport-traffic: no errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  } finally {
    console.error = oe;
    sim.settings.traffic = before.traffic;
    sim.settings.quality = before.quality;
    try {
      if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    } catch (e) {
      /* the next check starts its own flight */
    }
  }
}
