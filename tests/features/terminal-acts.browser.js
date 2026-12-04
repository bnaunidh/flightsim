/**
 * Things to do in the terminal (terminal/activities.js), in the page:
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/terminal-acts.browser.js check "" 1
 *
 *   - the doors say they are doors: "Enter the terminal" outside one, and E goes in;
 *   - the hall and the gates are busy (the crowd is bigger than it was: 70 on High);
 *   - a free seat at a gate: Sit down, sat (the body down on the seat), E stands you up;
 *   - the glass: Watch the aeroplanes, through your own eyes, E steps back to the view you had;
 *   - the coffee bar: Buy a coffee, and a cup in your hand;
 *   - a board: Departures opens the menu (the door menu's card), lists the flights on the
 *     stands, closes on E, and Fly as pilot (the 1 key) puts you in that aeroplane at that gate;
 *   - the thumb: every one of those has a button or a tap (the Use button, Stand up, Close).
 */
export const id = 'terminal-acts';

export async function check(sim, r, say = () => {}) {
  const OF = (await import('../../src/features/onfoot.js')).onFoot;
  const PL = await import('../../src/features/terminal/plan.js');
  const IA = await import('../../src/features/interact.js');
  const dt = 1 / 60;
  const run = (n) => {
    for (let i = 0; i < n; i++) sim.update(dt);
  };
  const tick = () => new Promise((res) => setTimeout(res, 0));
  say('terminal-acts: starting');
  await sim.startMode('free', { aircraft: 'skylark', taxi: false });
  run(60);
  sim.tap('KeyO');
  run(40);
  r.ok('terminal-acts: on foot', OF.active);
  const lay = sim.apron.lay;
  const P = PL.planInterior(lay);
  if (!P) {
    r.ok('terminal-acts: Kestrel can be walked into', false);
    return r;
  }
  const W = (u, b) => PL.toWorld(P, u, b);
  const head = (u, b, du, db) => {
    const a = W(u, b);
    const c = W(u + du, b + db);
    return (Math.atan2(c.x - a.x, -(c.z - a.z)) * 180) / Math.PI;
  };
  const d = P.land[0];
  const out = W(d.u, P.D + 3);
  OF.place(out.x, out.z, head(d.u, P.D + 3, 0, -1));
  OF.setCamera(head(d.u, P.D + 3, 0, -1), -6);
  for (let i = 0; i < 900 && !sim.walkIn.state().open; i++) {
    run(1);
    await tick();
  }
  const I = sim.walkIn.inside;
  r.ok('terminal-acts: the building opened', !!(I && I.open));
  if (!I || !I.acts) {
    r.ok('terminal-acts: there are things to do', false, String(!!I));
    return r;
  }
  const A = I.acts;
  const focus = () => IA.focus();
  const use = () => {
    sim.tap('KeyE');
    run(2);
  };
  const at = (u, b, du, db, frames = 6, up = true) => {
    const p = W(u, b);
    const h = head(u, b, du, db);
    OF.place(p.x, p.z, h);
    // Upstairs: onFoot.place finds the lowest floor; the floor under the feet is the one they are on.
    if (up) OF.walker.y = I.e + PL.UP + PL.FLOOR;
    OF.setCamera(h, -8);
    run(frames);
  };

  /* ---- the door ---- */
  at(d.u, P.D + 2.2, 0, -1, 6, false);
  const f0 = focus();
  r.ok('terminal-acts: outside a kerb door, "Enter the terminal"', !!f0 && /Enter the terminal/.test(f0.label), f0 && f0.label);
  use();
  const in0 = PL.fromWorld(P, OF.walker.x, OF.walker.z);
  r.ok('terminal-acts: E goes in', in0.b < P.D - 1 && sim.walkIn.state().indoors, in0.b.toFixed(1));

  /* ---- busy ---- */
  r.ok('terminal-acts: the place is busy (people inside)', I.people.length >= 100, I.people.length);
  r.ok('terminal-acts: queues at check-in and security', I.people.filter((p) => !p.sit && !p.route && p.y < I.e + 1).length >= 30, I.people.filter((p) => !p.sit && !p.route && p.y < I.e + 1).length);

  /* ---- a seat ---- */
  const s = A.seats.find((q) => !q.lounge);
  r.ok('terminal-acts: free seats at the gates', A.seats.length > 20, A.seats.length);
  at(s.au, s.ab + (s.ab > s.b ? 0.3 : -0.3), 0, s.b - s.ab);
  const f1 = focus();
  r.ok('terminal-acts: by a seat, "Sit down"', !!f1 && f1.id === 'terminal:sit', f1 && f1.label);
  use();
  run(30);
  const m = OF.model;
  r.ok('terminal-acts: sat down', A.mode === 'sit' && !!OF.control && OF.control.locked, JSON.stringify(A.state()));
  r.ok('terminal-acts: the body is on the seat, lower', !!m && m.position.y < OF.walker.y - 0.3 && Math.hypot(m.position.x - A.seat.sx, m.position.z - A.seat.sz) < 0.05, m && (OF.walker.y - m.position.y).toFixed(2));
  r.ok('terminal-acts: sitting has a thumb button', !!(OF.control && OF.control.buttons && OF.control.buttons[0].id === 'stand'));
  const x0 = OF.walker.x;
  sim.key('KeyW', true);
  run(20);
  sim.key('KeyW', false);
  r.ok('terminal-acts: no walking off while sat (the first step stands you up)', A.mode === null, String(A.mode));
  r.ok('terminal-acts: ...then you walk', Math.abs(OF.walker.x - x0) + Math.abs(OF.walker.z) > 0);
  at(s.au, s.ab, 0, s.b - s.ab);
  use();
  run(5);
  r.ok('terminal-acts: sat again', A.mode === 'sit');
  use();
  run(5);
  r.ok('terminal-acts: E stands you up', A.mode === null && !OF.control);

  /* ---- the glass ---- */
  const gaps = P.gates.length > 1 ? (P.gates[0].u + P.gates[1].u) / 2 : P.gates[0].u + 6;
  at(gaps, 1.1, 0, -1);
  const f2 = focus();
  r.ok('terminal-acts: at the glass, "Watch the aeroplanes"', !!f2 && f2.id === 'terminal:window', f2 && f2.label);
  const view0 = OF.view;
  use();
  run(10);
  r.ok('terminal-acts: watching, through your own eyes', A.mode === 'watch' && OF.view === 'eyes', OF.view);
  r.ok('terminal-acts: the prompt says what is out there', /gate|quiet/.test(OF.control.prompt), OF.control.prompt);
  use();
  run(5);
  r.ok('terminal-acts: E steps back, the view you had', A.mode === null && OF.view === view0, OF.view);

  /* ---- a coffee ---- */
  const cs = P.shops.find((q) => q.kind === 'coffee');
  at((cs.u0 + cs.u1) / 2, cs.b1 - 3.9, 0, 1);
  const f3 = focus();
  r.ok('terminal-acts: at the coffee bar, "Buy a coffee"', !!f3 && /coffee/i.test(f3.label), f3 && f3.label);
  use();
  r.ok('terminal-acts: a cup in your hand', A.state().cup && A.state().bought === 1, JSON.stringify(A.state()));

  /* ---- departures ---- */
  const e = P.stairs[0];
  at(e.u1 + 4.5, P.walkB0 + 1.5, 0, 1);
  const f4 = focus();
  r.ok('terminal-acts: under a board, "Departures"', !!f4 && f4.id === 'terminal:board', f4 && f4.label);
  use();
  for (let i = 0; i < 40 && !A.menu; i++) {
    await tick();
    run(1);
  }
  r.ok('terminal-acts: the menu opens', !!A.menu && !!A.menu.isConnected, JSON.stringify(A.state()));
  const rows = A.menuRows.length;
  r.ok('terminal-acts: it lists the flights at the gates', rows >= 1, rows);
  const btn = A.menu && A.menu.querySelectorAll('button');
  r.ok('terminal-acts: big buttons (pilot, co-pilot, passenger, close)', !!btn && btn.length >= 2 + rows * 2 && [...btn].every((b) => b.getBoundingClientRect().height >= 44), btn && btn.length);
  r.ok('terminal-acts: Fly as passenger is on every flight (no longer coming soon)', !!A.menu && !/coming soon/.test(A.menu.textContent) && A.menu.querySelectorAll('button[data-seat="passenger"]').length === rows);
  use();
  r.ok('terminal-acts: E closes it', !A.menu && !OF.control);
  // Fly as pilot.
  at(e.u1 + 4.5, P.walkB0 + 1.5, 0, 1);
  use();
  for (let i = 0; i < 40 && !A.menu; i++) {
    await tick();
    run(1);
  }
  const row = A.menuRows[0];
  const type = row && row.stand.parked && row.stand.parked.info.typeId;
  if (row && type) {
    sim.tap('Digit1');
    for (let i = 0; i < 300 && (OF.active || !sim.aircraftType || sim.aircraftType.id !== type); i++) {
      await new Promise((res) => setTimeout(res, 30));
      run(1);
    }
    const ac = sim.aircraft;
    const near = ac && Math.hypot(ac.pos.x - row.stand.x, ac.pos.z - row.stand.z);
    r.ok('terminal-acts: 1 boards the first flight as its pilot', !OF.active && sim.aircraftType && sim.aircraftType.id === type, `${sim.aircraftType && sim.aircraftType.id} / ${type}`);
    r.ok('terminal-acts: ...at its gate', near != null && (near < 40 || !(row.stand.x > -1e9)), near != null ? near.toFixed(1) : '');
  } else {
    r.ok('terminal-acts: (no aeroplane at a gate on this tier: nothing to board)', true);
  }

  /* ---- a terminal that cannot be opened says so at its doors ---- */
  const DO = await import('../../src/features/life/doors.js');
  sim.setMap('sennen');
  await sim.startMode('free', { aircraft: 'skylark', taxi: false });
  run(60);
  sim.tap('KeyO');
  run(40);
  const doors = DO.terminalDoors(sim.apron.lay);
  r.ok('terminal-acts: Sennen Cove (compact) is not walked into, and has doors', !PL.canWalkIn(sim.apron.lay) && doors.length > 0, doors.length);
  const kd = doors.find((q) => q.side === 'land') || doors[0];
  if (kd) {
    OF.place(kd.out.x, kd.out.z, (Math.atan2(kd.x - kd.out.x, -(kd.z - kd.out.z)) * 180) / Math.PI);
    OF.setCamera((Math.atan2(kd.x - kd.out.x, -(kd.z - kd.out.z)) * 180) / Math.PI, -6);
    run(6);
    const f = IA.focus();
    r.ok('terminal-acts: its doors say they are shut, and why', !!f && /Terminal doors/.test(f.label) && /Staff only/.test(f.why || ''), f && `${f.label} / ${f.why}`);
  }
  sim.setMap('kestrel');
  return r;
}
