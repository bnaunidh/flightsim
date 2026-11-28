/**
 * Browser checks for the international airports' runways (airport-layout.js
 * INTERNATIONAL; world/airport-runways.js), flown on Gateway International:
 *
 *   - the module that draws the parallel runway arrives and draws it;
 *   - a real landing on 09R, and one the other way on 27L, is a landing ON A
 *     RUNWAY to the flight model's own grade, near the centreline; the grass
 *     between the two runways is not;
 *   - the aeroplane rolls on tarmac along the parallel, taxiway B, a link and
 *     a rapid exit (the wheels' own isPaved);
 *   - the tower names the runway you are lined up with: zero nine left on the
 *     main one, zero nine right on the parallel;
 *   - the other aeroplanes carry on using the main runway for some minutes
 *     with the parallel there: on the ground none of them is ever on the
 *     parallel, taxiway B or the links, or inside a building, and the field
 *     still works (somebody moves).
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */

export const id = 'intl-runways';

export async function check(sim, r, say) {
  let THREE;
  let T;
  let LAY;
  let TF;
  try {
    THREE = await import('../../src/vendor/three.module.js');
    T = await import('../../src/world/terrain.js');
    LAY = await import('../../src/world/airport-layout.js');
    TF = await import('../../src/features/traffic.js');
  } catch (err) {
    r.ok('intl runways: the modules load', false, String(err && err.message));
    return;
  }
  const ok = (name, pass, detail = '') => r.ok(`intl runways: ${name}`, pass, `${name} — ${detail}`);
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const wasMap = T.MAP.id;
  try {
    say('intl runways: Gateway');
    if (T.MAP.id !== 'gateway') {
      const before = sim.scenery;
      if (sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
      sim.setMap('gateway');
      for (let i = 0; i < 1200 && (sim.scenery === before || T.MAP.id !== 'gateway'); i++) await new Promise((res) => setTimeout(res, 25));
    }
    await sim.startMode('free', { time: 'day', condition: 'clear', windSpeedKts: 3, aircraft: 'skylark' });
    if (sim.state === 'paused') sim.resume();
    sim.step(0.5, 1 / 30);
    const lay = LAY.airportLayout();
    const q = lay.extraRunways[0];
    const R = lay.runway;
    const more = sim.airport && sim.airport.more ? await sim.airport.more : null;
    ok('the parallel runway is drawn once its module arrives', !!q && !!more && !!sim.airport.group.getObjectByName('runway-p1') && more.parent === sim.airport.group,
      q ? `${q.name}, ${more ? more.children.length : 0} meshes` : 'no parallel in the layout');
    if (!q) return;

    const land = ({ x, z, headingDeg = 90, speed = 34, secs = 5 }) => {
      const ac = sim.aircraft;
      ac.reset({ pos: new THREE.Vector3(x, 0, z), headingDeg, speed, altAGL: 3.6, engineOn: true, gearDown: true });
      sim.override = { throttle: 0, pitch: 0, roll: 0, yaw: 0, brakes: 0 };
      const out = { td: null, crashed: false, paved: 0, rolled: 0, x: null };
      const dt = 1 / 30;
      let after = 0;
      try {
        for (let i = 0; i < 30 * (secs + 8); i++) {
          if (!ac.onGround && !out.td) ac.vel.y = Math.max(-1.0, Math.min(ac.vel.y, -0.6));
          sim.step(dt, dt);
          if (ac.crashed) { out.crashed = true; break; }
          if (!out.td && ac.onGround) { out.td = ac.lastTouchdown; out.x = ac.pos.x; }
          if (out.td) {
            after += dt;
            out.rolled++;
            if (T.isPaved(ac.pos.x, ac.pos.z)) out.paved++;
            if (after > secs) break;
          }
        }
      } finally {
        sim.override = null;
      }
      out.gs = ac.groundSpeed;
      return out;
    };
    const fmt = (c) => (c.td ? JSON.stringify({ onRunway: c.td.onRunway, quality: c.td.quality, centreline: c.td.centreline, crashed: c.crashed, paved: `${c.paved}/${c.rolled}` }) : `no touchdown${c.crashed ? ' (crashed)' : ''}`);

    say('intl runways: landing 09R');
    const a = land({ x: q.cx - q.length / 2 + 300, z: q.cz + 3 });
    ok(`a landing on ${q.idents[0]} is a landing on a runway, on tarmac all the way down the roll`, !!a.td && a.td.onRunway === true && !a.crashed && a.paved === a.rolled && a.rolled > 60, fmt(a));
    // The tower, to an aeroplane on the parallel, and to one on the main runway.
    const onPar = sim.atc ? sim.atc.runwayCall : null;
    say('intl runways: landing 27L');
    const b = land({ x: q.cx + q.length / 2 - 300, z: q.cz - 2, headingDeg: 270 });
    ok(`...and the other way, on ${q.idents[1]}`, !!b.td && b.td.onRunway === true && !b.crashed && b.paved === b.rolled, fmt(b));
    const mid = (R.cz + q.cz) / 2;
    const grassZ = mid + (q.cz > R.cz ? 1 : -1) * 38; // between taxiway B and the parallel
    const g = land({ x: q.cx + 300, z: grassZ, speed: 26, secs: 2 });
    ok('the grass between taxiway B and the parallel is not a runway', !!g.td && g.td.onRunway === false && !T.isPaved(q.cx + 300, grassZ), fmt(g));
    const m = land({ x: R.cx - R.length / 2 + 400, z: R.cz + 2 });
    const onMain = sim.atc ? sim.atc.runwayCall : null;
    ok('the main runway is the runway it was', !!m.td && m.td.onRunway === true && !m.crashed, fmt(m));
    const said = lay.suffix[0] === 'L' ? ['zero nine left', 'zero nine right'] : ['zero nine right', 'zero nine left'];
    ok('the tower names the runway you are on: the main one and the parallel by their letters', onMain === said[0] && onPar === said[1], `main "${onMain}", parallel "${onPar}"`);

    /* ---- rolling on the new paving ---- */
    const B = lay.taxiways[1];
    const F = lay.frame;
    const pts = [];
    if (B) for (let u = B.u0 + 5; u <= B.u1 - 5; u += 50) pts.push([F.x(u), F.z(B.w), 'B']);
    for (const l of lay.links) pts.push([F.x(l.u), (l.rect.z0 + l.rect.z1) / 2, l.id]);
    for (const e of lay.rapidExits) pts.push([(e.line[0][0] + e.line[1][0]) / 2, (e.line[0][1] + e.line[1][1]) / 2, e.id]);
    for (const ap of lay.aprons) for (const s of ap.stands) pts.push([s.x, s.z, s.id]);
    const grass = pts.filter(([x, z]) => !T.isPaved(x, z)).map((p) => p[2]);
    ok('taxiway B, every link, every rapid exit and every stand on the other aprons is tarmac under the wheels', pts.length > 20 && grass.length === 0, `${pts.length} places; grass at ${grass.join(' ') || 'none'}`);

    /* ---- the other aeroplanes, for some minutes ---- */
    say('intl runways: the traffic');
    sim.aircraft.reset({ pos: new THREE.Vector3(lay.apron.rect.x1 - 30, 0, (lay.apron.rect.z0 + lay.apron.rect.z1) / 2), headingDeg: 90, speed: 0, altAGL: 0, engineOn: false, gearDown: true });
    sim.override = { throttle: 0, pitch: 0, roll: 0, yaw: 0, brakes: 1 };
    const far = q.cz > R.cz ? 1 : -1;
    const inRect = (rc, x, z, mgn) => x > rc.x0 - mgn && x < rc.x1 + mgn && z > rc.z0 - mgn && z < rc.z1 + mgn;
    let onNew = 0;
    let inBuilding = 0;
    let where = '';
    let moved = 0;
    const seen = new Set();
    const st0 = TF.trafficState();
    const start = new Map(st0.craft.map((c) => [c.id, c.pos.slice()]));
    const MIN = 4;
    for (let s = 0; s < MIN * 60; s++) {
      sim.step(1, 1 / 30);
      for (const c of TF.trafficState().craft) {
        seen.add(c.id);
        const [x, , z] = c.pos;
        if (!c.onGround) continue;
        // Past the main runway's far edge: the parallel, taxiway B and the links are all there.
        if ((z - R.cz) * far > R.halfWidth + 25 && Math.abs(x - R.cx) < R.length / 2) { onNew++; where = where || `${c.callsign} ${c.state} at ${x.toFixed(0)}, ${z.toFixed(0)}`; }
        for (const bd of lay.buildings) if (bd.kind !== 'hangar' && bd.kind !== 'carpark' && inRect(bd.rect, x, z, -2)) { inBuilding++; where = where || `${c.callsign} in the ${bd.kind} at ${x.toFixed(0)}, ${z.toFixed(0)}`; }
      }
      if (s % 20 === 19) await new Promise((res) => setTimeout(res, 0));
    }
    sim.override = null;
    const end = TF.trafficState();
    for (const c of end.craft) {
      const p0 = start.get(c.id);
      if (!p0 || Math.hypot(c.pos[0] - p0[0], c.pos[2] - p0[2]) > 30) moved++;
    }
    ok(`in ${MIN} minutes none of the other aeroplanes is on the ground on the parallel, taxiway B or the links, or inside a building`, st0.on && onNew === 0 && inBuilding === 0, `${seen.size} aeroplanes seen; ${onNew} s on the new paving, ${inBuilding} s in a building${where ? `; first ${where}` : ''}`);
    ok('...and the field still works: the traffic is on and somebody has moved', end.on && moved >= 1, `${moved} of ${end.craft.length} moved; stats ${JSON.stringify(end.stats).slice(0, 160)}`);
  } catch (err) {
    r.ok('intl runways: ran', false, String(err && (err.stack || err.message)).slice(0, 400));
  } finally {
    sim.override = null;
    sim.autoPauseOnHide = origAuto;
    try {
      if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
      if (T.MAP.id !== wasMap) {
        const before = sim.scenery;
        sim.setMap(wasMap);
        for (let i = 0; i < 1200 && (sim.scenery === before || T.MAP.id !== wasMap); i++) await new Promise((res) => setTimeout(res, 25));
      }
    } catch (e) { /* the suite's own tidy-up must not hide a result */ }
  }
}
