/**
 * Node checks for FLY AS PASSENGER (features/passenger). Run from the repo root:
 *
 *   node tests/features/passenger-mode.mjs
 *
 *   1. THE WAY IN. hook.js registers the passenger's keys and nothing else,
 *      fetches ./index.js only when a seat is chosen; the door menu, the
 *      departures board, the walk-up and the SYSTEMS panel go through it;
 *      every key has its button (touch-coverage); every file is precached.
 *   2. WHO HAS SEATS. The airliners; not the freighters, the airlifters,
 *      Air Force One or anything flown by one pilot.
 *   3. THE PASS. A parody airline (never a freighter), the flight, from → to
 *      with three-letter codes, the gate, a seat in the cabin's own letters
 *      (window or aisle as asked), boarding and departure times, and a
 *      QR-ish code with its three finder squares — the same pass from the
 *      same seed.
 *   4. THE ROUTE. Island maps go to another map; a big jet only where the
 *      runway takes it; the World Map's legs are neither next door nor across
 *      the whole sea.
 *   5. THE PHASES. Every phase the captain has maps to a passenger's phase;
 *      a whole trip's run of them is in the one order (a go-around allowed);
 *      the seat belt sign is off only in the cruise; every phase a passenger
 *      notices has an announcement, as words — nothing is spoken.
 *   6. THE NEXT FLIGHTS. A return, the next flight onward, a connecting trip
 *      of two legs; a connection still to fly comes first; a trip history.
 *   7. THE CABIN. A narrowbody (one aisle, six abreast) and a widebody (two
 *      aisles, nine or ten abreast); every other airliner maps to one of the
 *      two; your seat is empty; the galley, the signs and the crew are there.
 *   8. NO RATING CARD. Passenger mode never shows the pilot's passengers
 *      card ("PASSENGERS ★ 4.8 Happy · 34 aboard") and never turns that
 *      feature on.
 */
import { readFileSync } from 'node:fs';

global.document = {
  createElement: () => ({ getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }), width: 0, height: 0, style: {} }),
  body: { appendChild() {} },
};

const root = new URL('../../', import.meta.url);
const load = (p) => import(new URL(p, root).href);
const src = (p) => readFileSync(new URL(p, root), 'utf8');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} passenger: ${name}${detail ? ` -- ${detail}` : ''}`);
};

/* ---- 1. the way in ---- */
const I = await load('src/flight/input.js');
const HOOK = await load('src/features/passenger/hook.js');
const hookSrc = src('src/features/passenger/hook.js');
const keys = ['paxView', 'paxStand', 'paxForward', 'paxBack', 'paxLookLeft', 'paxLookRight', 'paxSkip'];
ok('the passenger keys are in the one registry (Flying, plane)', keys.every((k) => I.ACTIONS[k] && I.ACTIONS[k].group === 'Flying' && I.ACTIONS[k].ctx.includes('plane') && I.ACTIONS[k].default.length), keys.filter((k) => !I.ACTIONS[k]).join(', ') || keys.length + ' keys');
ok('no passenger key clashes with another default', !Object.keys(I.findConflicts(I.defaultBindings())).some((k) => keys.includes(k)));
ok('hook.js fetches the passenger seat only by import() — no static import of it', /import\('\.\/index\.js'\)/.test(hookSrc) && !/^import .* from '\.\/(index|cabin|ui|plan)\.js'/m.test(hookSrc));
const fx = src('src/features/index.js');
ok('features/index.js brings in only the hook', /import '\.\/passenger\/hook\.js'/.test(fx) && !/passenger\/(index|cabin|ui|plan)\.js/.test(fx));
const board = src('src/features/jetway/board.js');
ok('the door menu: Fly as passenger is live, through the hook, greyed with the reason when it cannot', /data-seat="passenger"\$\{pno \? ' disabled' : ''\}>Fly as passenger/.test(board) && /offerPass\(sim, \{ from: 'door'/.test(board) && !/coming soon/.test(board));
const acts = src('src/features/terminal/activities.js');
ok('the departures board: Fly as passenger on every flight, with its flight and destination on the pass', /data-seat="passenger"\$\{pno \? ' disabled' : ''\}>Fly as passenger/.test(acts) && /\{ flight: r\.flight, to: r\.to \}/.test(acts) && !/coming soon/.test(acts));
const rides = src('src/features/rides.js');
ok('the walk-up: E opens Fly as pilot / co-pilot / passenger', /data-seat="pilot">Fly as pilot/.test(rides) && /data-seat="copilot"/.test(rides) && /data-seat="passenger"/.test(rides) && /offerPass\(sim, \{ from: 'ride'/.test(rides));
ok('the SYSTEMS panel has FLY AS PASSENGER (the Free Flight way in)', /act: 'sysPassenger'/.test(src('src/features/systems-panel.js')));
const sw = src('sw.js');
const files = ['hook', 'index', 'plan', 'cabin', 'ui'];
ok('every passenger file is precached by hand (sw.js)', files.every((f) => sw.includes(`'src/features/passenger/${f}.js'`)), files.filter((f) => !sw.includes(`'src/features/passenger/${f}.js'`)).join(', ') || 'all five');
const cov = await load('src/ui/touch-coverage.js');
const uiSrc = src('src/features/passenger/ui.js');
const noTouch = keys.filter((k) => {
  const row = cov.TOUCH_COVERAGE[k];
  return !row || row.via !== 'feature' || !src(row.file).includes(row.needle);
});
ok('every passenger key has its button on the passenger card (touch-coverage)', noTouch.length === 0, noTouch.join(', ') || 'all seven');

/* ---- 2. who has seats ---- */
const T = await load('src/aircraft/types.js');
const A = T.AIRCRAFT || T.default;
const seats = A.filter((t) => HOOK.hasSeats(t)).map((t) => t.id);
ok('the airliners have seats: A320, 737, A321, 747, 777, 787, A350, A380, Q400, Concorde, Meridian', ['a320', 'b737', 'a321', 'b747', 'b777', 'b787', 'a350', 'a380', 'q400', 'concorde', 'meridian'].every((id) => seats.includes(id)), seats.join(' '));
ok('the freighters, the airlifters and Air Force One have none', ['belugaxl', 'dreamlifter', 'an225', 'c5', 'c17', 'b52', 'af1'].every((id) => !seats.includes(id)) && HOOK.paxWhy(null, T.getAircraft('c17')) === HOOK.NO_CABIN);
ok('a single-pilot type has none, and a mission is not a place for it', HOOK.paxWhy({ mode: 'free' }, T.getAircraft('skylark')) === HOOK.NO_CABIN && HOOK.paxWhy({ mode: 'mission' }, T.getAircraft('a320')) === 'Free Flight only' && HOOK.paxWhy({ mode: 'free' }, T.getAircraft('a320')) === '');

/* ---- 3. the pass ---- */
const P = await load('src/features/passenger/plan.js');
const codes = { 'Kestrel Island': 'KES', 'Harrier Flats': 'HFL', 'Gateway International': 'GAT', 'Ember Isle': 'EMB', 'Coral Atoll': 'CAT', 'Aurora Fjords': 'AFJ' };
const badCodes = Object.entries(codes).filter(([n, c]) => P.airportCode(n) !== c).map(([n]) => `${n}=${P.airportCode(n)}`);
ok('a field\'s three letters from its name (Kestrel Island KES, Harrier Flats HFL, Gateway International GAT)', badCodes.length === 0, badCodes.join(', ') || Object.values(codes).join(' '));
const L = await load('src/aircraft/liveries.js');
const airline = L.AIRLINE_LIVERIES.find((l) => l.id === 'krd');
const kes = { id: 'kestrel', name: 'Kestrel Island', kind: 'map', len: 1100 };
const hfl = { id: 'meadow', name: 'Harrier Flats', kind: 'map', len: 1100 };
const mk = (o = {}) => P.makePass({ seed: 42, airline: { id: airline.id, name: airline.name, brand: L.radioBrand(airline) }, from: kes, to: hfl, type: { id: 'a320', name: 'Airbus A320' }, cabin: { rows: 30, abreast: 6, aisles: 1 }, gate: 3, nowMin: 14 * 60, ...o });
const pass = mk();
const need = ['airline', 'flight', 'code', 'from', 'to', 'gate', 'seat', 'kind', 'boards', 'departs', 'grid'];
ok('the pass has the airline, flight, from → to, gate, seat, boarding and departure times and a code', need.every((k) => pass[k] != null && pass[k] !== '') && pass.from.code === 'KES' && pass.to.code === 'HFL' && pass.gate === '3' && /^\d{1,2}[A-F]$/.test(pass.seat) && pass.boards === '14:00' && pass.departs === '14:20',
  `${pass.flight} ${pass.from.code}→${pass.to.code} gate ${pass.gate} seat ${pass.seat} (${pass.kind}) boards ${pass.boards} departs ${pass.departs}`);
ok('the airline is the game\'s parody one ("Kanal", never renamed)', pass.airline.name === 'Kanal Royal Dutch Air' && /^Kanal \d+$/.test(pass.flight), pass.flight);
const win = mk({ seat: 'window', seed: 7 });
const ais = mk({ seat: 'aisle', seed: 7 });
ok('a window seat is A or F in a 3-3 cabin, an aisle seat C or D', /[AF]$/.test(win.seat) && win.kind === 'window' && /[CD]$/.test(ais.seat) && ais.kind === 'aisle', `${win.seat} ${ais.seat}`);
const wide = mk({ cabin: { rows: 40, abreast: 10, aisles: 2 }, seat: 'aisle', seed: 9 });
ok('a 3-4-3 widebody\'s letters skip I, and its aisle seats are C, D, G or H', P.seatLetters(10).join('') === 'ABCDEFGHJK' && /[CDGH]$/.test(wide.seat), `${P.seatLetters(10).join('')} ${wide.seat}`);
ok('a departures board\'s flight number is kept on the pass', mk({ flight: 'Kanal 512' }).flight === 'Kanal 512');
const g = pass.grid;
const finder = (ox, oy) => [0, 6].every((k) => g[oy][ox + k] === 1 && g[oy + k][ox] === 1) && g[oy + 3][ox + 3] === 1 && g[oy + 1][ox + 1] === 0;
ok('the code: 21 × 21 with its three finder squares, the same from the same pass, different for another', g.length === 21 && g.every((r) => r.length === 21) && finder(0, 0) && finder(14, 0) && finder(0, 14) && JSON.stringify(mk().grid) === JSON.stringify(g) && JSON.stringify(mk({ seed: 43 }).grid) !== JSON.stringify(g));

/* ---- 4. the route ---- */
const M = await load('src/world/maps.js');
const islands = M.MAPS.filter((m) => (!m.game || m.game === 'flight') && !/airbase|nunatak/.test(m.id)).map((m) => ({ id: m.id, name: m.name, kind: 'map', len: (m.airport && m.airport.runway && m.airport.runway.length) || 1100 }));
const to = P.pickDestination(islands[0], islands, { seed: 5 });
ok('an island flight goes to another map', !!to && to.id !== islands[0].id && to.kind === 'map', `${islands[0].id} → ${to && to.id} (${islands.length} maps)`);
ok('a board\'s destination is kept when it can be flown to', P.pickDestination(islands[0], islands, { want: 'Harrier Flats', seed: 1 }).id === 'meadow');
const big = new Set();
for (let s = 1; s < 60; s++) big.add(P.pickDestination(islands[0], islands, { need: 2300, seed: s }).id);
ok('a big jet only to a runway that takes it (Gateway, Northwatch)', [...big].every((id) => islands.find((p) => p.id === id).len >= 2300) && big.size >= 1, [...big].join(' '));
const PV = await load('src/world/worldmap/preview.js');
const fields = PV.AIRPORTS.map((a) => ({ id: a.id, name: a.name, code: a.code, kind: 'field', len: a.length, x: a.x, z: a.z }));
const haven = fields.find((f) => f.id === 'haven');
const legs = [];
for (let s = 1; s < 40; s++) legs.push(P.pickDestination(haven, fields, { need: 1300, seed: s }));
ok('a World Map leg: another field long enough, not next door, not across the whole sea', legs.every((f) => f && f.id !== 'haven' && f.len >= 1300 && P.legOk(haven, f)), [...new Set(legs.map((f) => f.code))].join(' '));

const IDX = src('src/features/passenger/index.js');
const minM = Number((/WORLD_LEG_MIN = (\d+)/.exec(IDX) || [])[1]);
const longs = [];
for (let s = 1; s < 40; s++) longs.push(P.pickDestination(haven, fields, { need: 1300, seed: s, min: minM }));
ok('a World Map passenger flight is a real leg (40 km or more): a climb, a cruise and a descent', minM >= 40000 && longs.every((f) => f && Math.hypot(f.x - haven.x, f.z - haven.z) >= minM), [...new Set(longs.map((f) => `${f.code} ${Math.round(Math.hypot(f.x - haven.x, f.z - haven.z) / 1000)} km`))].join(', '));

/* ---- 5. the phases ---- */
const capSrc = src('src/features/copilot/captain.js');
const capPhases = [...new Set([...capSrc.matchAll(/this\.go\('([a-z-]+)'\)/g)].map((m) => m[1]).concat(['ready', 'checklist']))];
const unmapped = capPhases.filter((p) => !P.PHASES.includes(P.paxPhase(p, { boarded: true })));
ok('every phase the captain has maps to a passenger\'s phase', unmapped.length === 0 && capPhases.length >= 18, `${capPhases.length} captain phases${unmapped.length ? `; unmapped ${unmapped.join(', ')}` : ''}`);
// A whole trip as the captain flies it, frame by frame, through the same mapping the cabin uses.
const capRun = ['ready', 'checklist', 'checklist', 'start', 'started', 'push', 'taxi-out', 'hold-short', 'lineup', 'stabilise', 'takeoff', 'climb', 'cruise', 'cruise', 'approach', 'final', 'go-around', 'reposition', 'approach', 'final', 'rollout', 'taxi-in', 'park', 'shutdown', 'done'];
const seen = [];
capRun.forEach((p, i) => {
  const ph = P.paxPhase(p, { boarded: i > 2, descending: i === 13 });
  if (seen[seen.length - 1] !== ph) seen.push(ph);
});
ok('a whole trip\'s phases come in the one order: boarding, pushback, taxi, take-off, climb, cruise, descent, approach, landing, taxi-in, arrived (a go-around allowed)', P.sequenceProblem(seen) === '' && P.PHASES.every((p) => seen.includes(p)), seen.join(' > '));
ok('a phase out of order is caught', P.sequenceProblem(['boarding', 'taxi', 'pushback']) !== '' && P.sequenceProblem(['cruise', 'climb']) !== '');
const sg = Object.fromEntries(P.PHASES.map((p) => [p, P.signsFor(p)]));
ok('the seat belt sign is off only in the cruise (and at the gate after), no smoking always on', P.PHASES.every((p) => sg[p].smoke) && P.PHASES.filter((p) => !sg[p].belt).join() === 'cruise,arrived');
const quiet = P.PHASES.filter((p) => p !== 'climb' && !(P.announcement(p, pass) || {}).text);
ok('every phase a passenger notices has an announcement, with the pass\'s words in it', quiet.length === 0 && /Harrier Flats/.test(P.announcement('descent', pass).text) && P.announcement('boarding', pass).text.includes(pass.seat), quiet.join(', ') || 'all ten');
const pxSrc = ['index', 'ui', 'plan', 'cabin', 'hook'].map((f) => src(`src/features/passenger/${f}.js`)).join('\n');
ok('nothing is spoken: subtitles only (no speech synthesis, no sim.speak)', !/speechSynthesis|SpeechSynthesisUtterance|\.speak\(/.test(pxSrc));
ok('SKIP: boarding at the gate, and to the descent in the cruise only', P.canSkip('cruise') && !P.canSkip('taxi') && !P.canSkip('approach') && /SKIP BOARDING/.test(pxSrc) && /SKIP TO DESCENT/.test(pxSrc));

/* ---- 6. the next flights ---- */
const opts = P.nextOptions(pass, islands, { seed: 3 });
const kinds = opts.map((o) => o.kind);
ok('at the gate: a return, the next flight onward, and a connecting trip of two legs', kinds.includes('return') && kinds.includes('next') && kinds.includes('connecting')
  && opts.find((o) => o.kind === 'return').legs[0].to.id === 'kestrel' && opts.find((o) => o.kind === 'next').legs[0].to.id !== 'kestrel'
  && opts.find((o) => o.kind === 'connecting').legs.length === 2 && opts.every((o) => o.legs[0].from.id === 'meadow'),
  opts.map((o) => `${o.kind}: ${o.legs.map((l) => `${l.from.id}-${l.to.id}`).join(',')}`).join(' | '));
const conn = mk({ leg: 1, legs: 2, final: { id: 'gateway', name: 'Gateway International' } });
const copts = P.nextOptions(conn, islands, { seed: 3 });
ok('a connection still to fly comes first ("Your connection")', copts[0].kind === 'connection' && copts[0].legs[0].to.id === 'gateway', copts.map((o) => o.kind).join(' '));
const wopts = P.nextOptions({ ...pass, from: { id: 'haven', code: 'XHVN', name: 'Haven' }, to: { id: 'marram', code: 'XMRM', name: 'Longbank Regional' } }, fields, { need: 1300, seed: 2 });
ok('on the World Map too: return, next and connecting, every leg one the captain can fly', ['return', 'next', 'connecting'].every((k) => wopts.some((o) => o.kind === k)) && wopts.every((o) => o.legs.every((l) => l.to.len >= 1300)), wopts.map((o) => `${o.kind}: ${o.legs.map((l) => `${l.from.code}-${l.to.code}`).join(',')}`).join(' | '));
let hist = [];
for (let i = 0; i < 15; i++) hist = P.addTrip(hist, mk({ seed: i }));
ok('a trip history: newest first, twelve at most', hist.length === 12 && hist[0].flight === mk({ seed: 14 }).flight);

/* ---- 7. the cabin ---- */
const CAB = await load('src/features/passenger/cabin.js');
const AL = await load('src/aircraft/extra/airliners.js');
const fam = {};
for (const id of seats) {
  const t = T.getAircraft(id);
  const c = CAB.paxCabin(t, AL.doorsFor(id) || []);
  fam[id] = `${c.family}:${c.abreast}/${c.aisles}`;
}
ok('the A320 / 737 family is the narrowbody: one aisle, six abreast', ['a320', 'b737', 'a321'].every((id) => fam[id] === 'narrow:6/1'), ['a320', 'b737', 'a321'].map((id) => `${id} ${fam[id]}`).join(', '));
ok('the 747 / 777 / 787 / A350 / A380 family is the widebody: two aisles, nine or ten abreast', ['b747', 'b777', 'b787', 'a350', 'a380'].every((id) => /^wide:(9|10)\/2$/.test(fam[id])), ['b747', 'b777', 'b787', 'a350', 'a380'].map((id) => `${id} ${fam[id]}`).join(', '));
ok('every other airliner maps to one of the two (a Q400 or a Concorde: a narrow cabin)', seats.every((id) => /^(narrow|wide):/.test(fam[id])) && /^narrow:/.test(fam.q400) && /^narrow:/.test(fam.concorde), seats.map((id) => `${id} ${fam[id]}`).join(', '));
const cab = new CAB.PaxCabin(T.getAircraft('a320'), AL.doorsFor('a320') || [], { col: 0, rowFrac: 0.5 }, 11);
const st = cab.stats();
ok('the A320\'s cabin: rows of six, your window seat empty, the galley, the signs lit, two crew', st.family === 'narrow' && st.abreast === 6 && st.rows >= 20 && st.seats === st.rows * 6 && st.mySeatEmpty && st.galley && st.signs.belt && st.signs.smoke && st.crew === 2 && cab.windowSide === -1,
  JSON.stringify(st));
ok('the signs change only when the phase does (no redraw for the same state: never a blink)', cab.setSigns(false, true) === true && cab.setSigns(false, true) === false && cab.signs.belt === false);
const wcab = new CAB.PaxCabin(T.getAircraft('b747'), AL.doorsFor('b747') || [], { col: 3, rowFrac: 0.6 }, 12);
const ws = wcab.stats();
ok('the 747\'s cabin: ten abreast, two aisles, hundreds of seats in a few dozen draws', ws.family === 'wide' && ws.abreast === 10 && ws.aisles === 2 && ws.seats >= 300 && ws.draws < 40 && ws.shadesDown > 0 && ws.windows > 100, JSON.stringify(ws));
// Nobody inside a seat: every vertex of a seated person against the seat's own numbers (its leaning back, its cushion).
const SEAT = CAB.SEAT;
const G = CAB.seatedPersonGeometry(false);
const tan = Math.tan(SEAT.tilt);
let into = 0;
let worst = '';
for (const key of ['clothes', 'legs', 'skin', 'hairA', 'hairB']) {
  const P = G[key].attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i);
    const y = P.getY(i);
    const z = P.getZ(i);
    if (Math.abs(x) > 0.2) continue;
    // The back's front face, leaning: z = backZ - backT/2 + (y - pivot) * tan(tilt), from the pan up to the headrest.
    const face = SEAT.backZ - SEAT.backT / 2 + (y - SEAT.pivot.py) * tan;
    const inBack = y > SEAT.panTop && y < 1.14 && z > face + 0.003;
    const inCushion = z > -0.23 && z < 0.22 && y < SEAT.panTop - 0.004 && y > 0.385;
    if (inBack || inCushion) {
      into++;
      if (!worst) worst = `${key} ${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)} ${inBack ? `behind the back face ${face.toFixed(2)}` : 'in the cushion'}`;
    }
  }
}
ok('nobody is inside a seat: every part of a seated person in front of the back and on top of the cushion', into === 0, worst || 'clear');
// The eye: a sitting height, in the cabin, clear of the seat in front, for a window, a middle and an aisle seat.
const eyes = [];
for (const [col, want] of [[0, 'window'], [1, 'middle'], [2, 'aisle']]) {
  const c = new CAB.PaxCabin(T.getAircraft('a320'), AL.doorsFor('a320') || [], { col, rowFrac: 0.5 }, 21);
  const e = c.seatEye();
  // The seat ahead's rear shell at the eye's height (it leans towards you as it rises).
  const ahead = c.zOf(c.row - 1) + SEAT.backZ + 0.075 + (e.y - c.y0 - SEAT.pivot.py) * tan;
  const gap = e.z - ahead;
  const above = e.y - c.y0;
  eyes.push({ col, kind: c.kind, want, gap, above, inside: Math.abs(e.x) < c.W - 0.25 });
  c.dispose();
}
ok('the eye, window / middle / aisle: 1.1-1.25 m over the floor, inside the cabin, at least 30 cm from the seat in front', eyes.every((q) => q.kind === q.want && q.above > 1.1 && q.above < 1.25 && q.gap > 0.3 && q.inside),
  eyes.map((q) => `${q.kind} ${q.above.toFixed(2)} m up, ${q.gap.toFixed(2)} m clear`).join(' · '));
const IDXS = src('src/features/passenger/index.js');
const LK = /LOOK = Object\.freeze\(\{ seatYaw: (\d+), seatUp: (\d+), seatDown: -(\d+)/.exec(IDXS);
ok('the look round, seated, is held short of your own seat back and the floor (yaw ≤ 110°, down ≤ 50°)', !!LK && Number(LK[1]) <= 110 && Number(LK[3]) <= 50, LK ? `±${LK[1]}°, up ${LK[2]}°, down ${LK[3]}°` : 'no LOOK');
const lowCab = new CAB.PaxCabin(T.getAircraft('b747'), AL.doorsFor('b747') || [], { col: 0, rowFrac: 0.5 }, 12, { low: true });
const ls = lowCab.stats();
ok('Low quality: the same cabin, plain boxes and fewer segments (a fraction of the triangles), nothing missing', ls.low && ls.seats === ws.seats && ls.windows === ws.windows && ls.exitSigns === ws.exitSigns && ls.tris < ws.tris * 0.6, `low ${ls.tris} tris vs high ${ws.tris}; ${ls.draws} draws`);
lowCab.setNight(true);
ok('night dims the cabin light (the emissive of every lit material) and keeps the coves', lowCab.night === true && lowCab.setNight(true) === false);
lowCab.dispose();
ok('EXIT signs at both ends (and the over-wing exits), never redrawn: no animation in the cabin', ws.exitSigns >= 4 && !/requestAnimationFrame|setInterval|blink/i.test(src('src/features/passenger/cabin.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')));
// The seat-back screen in front of you is ON the seat ahead's screen: its centre on that screen's glass, facing you.
{
  const c = new CAB.PaxCabin(T.getAircraft('a320'), AL.doorsFor('a320') || [], { col: 2, rowFrac: 0.5 }, 31);
  const m = c.screenMesh;
  const t = SEAT.tilt;
  const py = SEAT.pivot.py;
  const pz = SEAT.pivot.pz;
  // The built-in screen box (seatGeometry): centre y 0.99, z backZ + 0.078, 12 mm thick, leaning with the back.
  const y = 0.99;
  const zGlass = SEAT.backZ + 0.084;
  const wy = c.y0 + (y - py) * Math.cos(t) - (zGlass - pz) * Math.sin(t) + py;
  const wz = c.zOf(c.row - 1) + (y - py) * Math.sin(t) + (zGlass - pz) * Math.cos(t) + pz;
  const off = Math.hypot(m.position.y - wy, m.position.z - wz);
  const geo = m.geometry.parameters;
  ok('the seat-back screen\'s picture sits on the seat ahead\'s screen glass (within 2 mm), the screen\'s own size, leaning with it — nothing floats in the aisle', !!m && off < 0.002 && Math.abs(m.position.x - c.seatX) < 1e-6 && Math.abs(m.rotation.x - t) < 1e-6 && geo.width === 0.17 && geo.height === 0.105,
    m ? `${(off * 1000).toFixed(1)} mm off the glass; ${geo.width} × ${geo.height}` : 'no screen');
  c.dispose();
}
// The pass's row is the cabin's row: the seat on the pass is the seat you sit in.
{
  const c = new CAB.PaxCabin(T.getAircraft('a320'), AL.doorsFor('a320') || [], { col: 5, row: 9, rowFrac: 0.9 }, 41);
  ok('the cabin seats you in the pass\'s own row and column (not a place worked out again)', c.row === 9 && c.col === 5, `row ${c.row}, col ${c.col}`);
  c.dispose();
}
const AP = src('src/features/aircraft-power.js');
const APM = await load('src/features/aircraft-power.js');
ok('engine counts in words: "both engines", "all four engines" — never "all 2 engines"', APM.allEngines(2) === 'both engines' && APM.allEngines(4) === 'all four engines' && APM.allEngines(3) === 'all three engines' && !/all \$\{p\.n\} engines/.test(AP), `${APM.allEngines(2)} / ${APM.allEngines(4)}`);
const idxSrc = src('src/features/passenger/index.js');
ok('while riding, the pilot\'s notices are held back (the HUD\'s notify hushed, the ground crew prompt hidden); the cabin\'s own come through', /function hushNotices/.test(idxSrc) && /S\.paxSay \|\| kind === 'unlock'/.test(idxSrc) && /html\.pax-riding [^{]*\.ap-prompt/.test(uiSrc) && !/sim\.hud\.notify\(/.test(idxSrc));
cab.dispose();
wcab.dispose();

/* ---- 8. no rating card ---- */
const idx = src('src/features/passenger/index.js');
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
ok('passenger mode never shows the passengers rating card: no ★, no rating, no "Happy", no passengers/ui.js', !/★|rating|Happy|passengers\/ui\.js|PassengerPanel/.test(code(uiSrc) + code(idx)));
ok('and never turns the pilot\'s passengers feature on (no `passengers: true` start)', !/passengers:\s*true/.test(idx));
const css = (uiSrc.match(/const CSS = `([\s\S]*?)`/) || [])[1] || '';
ok('nothing on the cards animates or blinks (their CSS has no animation or transition)', css.length > 500 && !/animation|@keyframes|transition/.test(css), `${css.length} chars of CSS`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
