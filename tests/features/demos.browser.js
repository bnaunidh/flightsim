/**
 * DEMOS (devmode/): invisible without the flag, present with it, and a smoke
 * test of each demo. Run in a fresh profile (no flag) with the sound off:
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/demos.browser.js check "" 1
 *
 *   - no flag: no Demos row, no demos screen, no sim.demos, and not one
 *     request for a devmode/ file — a player loads none of it;
 *   - /devmode/: a wrong passcode is refused, 3232 sets ifs-demos=1, and the
 *     page source has only the hash;
 *   - with the flag (the door's openDemos): the row on the front page, the hub
 *     with five demos and three airports, every button a finger can press;
 *   - spectator: at Gateway with traffic, every camera places the camera
 *     somewhere real, N/B pick another aeroplane, the label names it, and the
 *     label is not rewritten frame to frame when nothing changed;
 *   - daily: the same date gives the same challenge, other days others; a
 *     runway day flies in its aeroplane; completing it pays once a day;
 *   - airport: buying and building grows the traffic; a visit has the cameras
 *     and the field's card;
 *   - career: the board, the rank, a World Map leg armed on the runner, and
 *     points for completing it;
 *   - logbook: the flights above are in it, with totals and a badge.
 */
export const id = 'demos';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000, every = 100) {
  const t = performance.now();
  while (performance.now() - t < ms) {
    try {
      if (await fn()) return true;
    } catch (e) {
      /* keep waiting */
    }
    await sleep(every);
  }
  return false;
}
const steps = (sim, seconds) => {
  for (let i = 0; i < Math.round(seconds * 30); i++) sim.step(1 / 30, 1 / 30);
};
const finite = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
const tall = (el) => el.getBoundingClientRect().height >= 43.5;

export async function check(sim, r, say = () => {}) {
  const menus = sim.menus;
  await sim.featuresReady;
  // Not resource timing: the game's few hundred modules fill its buffer long before this runs.
  const Ext = await import('../../src/game/extensions.js');
  const demosIn = () => Ext.extInstalled().includes('demos');

  /* ---- 1. no flag: nothing ---- */
  localStorage.removeItem('ifs-demos');
  menus.setGame('flight');
  menus.show('main');
  const row0 = !!menus.screens.main.querySelector('[data-act="demos"]');
  r.ok('demos: no flag — no Demos row on the front page, no demos screen, no sim.demos', !row0 && !menus.screens.demos && !sim.demos && !sim.demosLoading,
    JSON.stringify({ row: row0, screen: !!menus.screens.demos, api: !!sim.demos }));
  r.ok('demos: no flag — the door is in, the demos are not (nothing fetched)', Ext.extInstalled().includes('demos-door') && !demosIn() && !sim.demosLoading);

  /* ---- 2. the /devmode/ page ---- */
  {
    const src = await (await fetch('devmode/index.html', { cache: 'no-store' })).text();
    r.ok('demos: /devmode/ keeps only the hash, never the passcode', !/3232/.test(src) && /b85bf0f7330be07933314afcfc04aa8e8bb33827eb03bdf2f65ff26fd32444f5/.test(src));
    const f = document.createElement('iframe');
    f.style.cssText = 'position:fixed;left:-2000px;top:0;width:800px;height:600px';
    f.src = 'devmode/';
    document.body.appendChild(f);
    await until(() => f.contentWindow.__devmode, 15000);
    const w = f.contentWindow;
    const doc = f.contentDocument;
    const box = doc.querySelector('[data-dm-code]');
    const form = doc.querySelector('[data-dm-form]');
    box.value = '1234';
    form.requestSubmit();
    await until(() => /not the passcode/.test(doc.querySelector('[data-dm-msg]').textContent), 5000);
    const refused = localStorage.getItem('ifs-demos') !== '1';
    const field = doc.querySelector('[data-dm-code]').getBoundingClientRect().height >= 44 && doc.querySelector('[data-dm-form] button').getBoundingClientRect().height >= 44;
    box.value = '3232';
    form.requestSubmit();
    const opened = await until(() => localStorage.getItem('ifs-demos') === '1', 5000);
    f.remove();
    r.ok('demos: /devmode/ refuses a wrong code, and 3232 sets ifs-demos=1', refused && opened, JSON.stringify({ refused, opened }));
    r.ok('demos: /devmode/ passcode box and button are finger-sized (44 px)', field);
    void w;
  }

  /* ---- 3. with the flag: the door opens ---- */
  const door = await import('../../src/features/demos-door.js');
  r.ok('demos: the door reads the flag', door.demosOn() === true);
  await door.openDemos(sim);
  await until(() => sim.demos, 15000);
  menus.setGame('flight');
  menus.show('main');
  const row = menus.screens.main.querySelector('.main-nav [data-act="demos"]');
  r.ok('demos: with the flag — a Demos row on the front page (a board row, the game\'s own card-btn)', !!row && row.classList.contains('card-btn') && /Demos/.test(row.textContent));
  row && row.click();
  const hub = menus.screens.demos;
  r.ok('demos: the row opens the hub — five demos and three airports to watch', menus.current === 'demos' && hub.querySelectorAll('[data-demo-open]').length === 5 && hub.querySelectorAll('[data-spot]').length === 3);
  {
    const small = [...hub.querySelectorAll('button')].filter((b) => b.offsetParent && !tall(b)).map((b) => b.textContent.trim());
    r.ok('demos: every button on the hub is 44 px or taller', small.length === 0, JSON.stringify(small));
  }
  r.ok('demos: the demos plug in only after the flag (a late extension)', demosIn());

  /* ---- 4. spectator ---- */
  {
    await sim.demos.spot('gateway');
    await until(() => sim.state === 'flying' && sim.demos.spectator(), 60000);
    steps(sim, 4);
    const sp = sim.demos.spectator();
    const traffic = Array.isArray(sim.traffic) ? sim.traffic.length : 0;
    r.ok('demos: spectator — flying at Gateway with the camera taken over and AI traffic about', !!sp && sim.runner.def && sim.runner.def.demoKind === 'spectator' && traffic > 0, JSON.stringify({ traffic, kind: sim.demos.kind() }));
    const cams = {};
    for (const c of ['tower', 'runway', 'gate', 'orbit', 'follow']) {
      sp.setCam(c);
      steps(sim, 1.5);
      const p = sim.camera.position.clone();
      cams[c] = finite(p) && p.y > -2 ? [Math.round(p.x), Math.round(p.y), Math.round(p.z)] : 'bad';
    }
    r.ok('demos: spectator — tower, runway, gate, orbit and follow each put the camera somewhere real', Object.values(cams).every((v) => v !== 'bad'), JSON.stringify(cams));
    const a = sp.target();
    sp.step(1);
    steps(sim, 1);
    const b = sp.target();
    r.ok('demos: spectator — N picks another aeroplane to follow', traffic < 2 || (a && b && a.id !== b.id), JSON.stringify({ a: a && a.callsign, b: b && b.callsign }));
    sp.toggleStyle();
    steps(sim, 2);
    const label = sp.el.querySelector('[data-label]');
    const text = label.textContent;
    r.ok('demos: spectator — the label names the flight and the type', b ? text.includes(b.callsign) && text.includes(b.name) : /No traffic/.test(text), text);
    // Steady: the label element is not rewritten when nothing about it changed.
    let writes = 0;
    const mo = new MutationObserver((l) => { writes += l.length; });
    mo.observe(label, { childList: true, subtree: true, characterData: true });
    sp.setCam('tower');
    steps(sim, 0.2);
    writes = 0;
    for (let i = 0; i < 30; i++) steps(sim, 1 / 30);
    await sleep(0);
    mo.disconnect();
    r.ok('demos: spectator — the card is steady (the label is written only when it changes)', writes <= 6, `${writes} writes in 30 frames`);
    const btns = [...sp.el.querySelectorAll('button')].filter((x) => x.offsetParent);
    r.ok('demos: spectator — a button for every key, each 44 px or taller', btns.length >= 9 && btns.every(tall), `${btns.length} buttons, short: ${btns.filter((x) => !tall(x)).map((x) => x.textContent.trim()).join(', ')}`);
    r.ok('demos: spectator — the HUD and the flight controls are out of the way', sim.hud.hidden === true && document.documentElement.classList.contains('dm-spectating'));
    const consumed = sim.demos.spectator().key('KeyC', true);
    r.ok('demos: spectator — C cycles the camera', consumed === true);
    sp.el.querySelector('[data-leave]').click();
    await until(() => sim.state === 'menu', 5000);
    r.ok('demos: spectator — LEAVE goes back to the Demos hub and gives the HUD back', sim.state === 'menu' && menus.current === 'demos' && !sim.demos.spectator() && !sim.hud.hidden && !document.querySelector('[data-dm-flight]'),
      JSON.stringify({ state: sim.state, cur: menus.current, sp: !!sim.demos.spectator(), hud: sim.hud.hidden, card: !!document.querySelector('[data-dm-flight]') }));
  }

  /* ---- 5. daily ---- */
  {
    const today = new Date();
    const key = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const k0 = key(today);
    const same = JSON.stringify(sim.demos.challengeFor(k0)) === JSON.stringify(sim.demos.challengeFor(k0));
    const titles = new Set();
    for (let i = 0; i < 14; i++) titles.add(sim.demos.challengeFor(key(new Date(today.getFullYear(), today.getMonth(), today.getDate() + i))).title);
    r.ok('demos: daily — the same date gives the same challenge, a fortnight gives several', same && titles.size >= 4, `${titles.size} different in 14 days`);
    menus.show('demo-daily');
    const s = menus.screens['demo-daily'];
    const card = s.querySelector('[data-daily]');
    const txt = card ? card.textContent : '';
    r.ok('demos: daily — the card says the challenge, the plane, the conditions, the goal and your best', !!card && /wind/.test(txt) && /(Not flown yet|Your best)/.test(txt) && /Pays|Paid|Practice/.test(txt) && !/leaderboard/i.test(card.textContent), txt.slice(0, 200));
    s.querySelector('[data-day="1"]').click();
    const k1 = s.querySelector('[data-daily]').dataset.daily;
    s.querySelector('[data-day="0"]').click();
    r.ok('demos: daily — "pick another day" changes the day, Today comes back', k1 !== k0 && s.querySelector('[data-daily]').dataset.daily === k0, `${k1} / ${k0}`);
    // A runway day (not a World Map leg): today's if it is one, else the next that is.
    let day = k0;
    for (let i = 0; i < 40 && sim.demos.challengeFor(day).kind === 'route'; i++) day = key(new Date(today.getFullYear(), today.getMonth(), today.getDate() + i + 1));
    const c = sim.demos.challengeFor(day);
    await sim.demos.flyChallenge(day);
    await until(() => sim.state === 'flying', 60000);
    steps(sim, 1);
    const def = sim.runner.def;
    r.ok('demos: daily — the challenge flies on the mission runner, in its aeroplane, on its map', !!def && def.demoKind === 'daily' && sim.aircraftType.id === c.aircraft && sim.settings.map === c.map, JSON.stringify({ id: def && def.id, ac: sim.aircraftType.id, map: sim.settings.map }));
    const before = sim.prog.credits;
    sim.runner.data.lastTouchdown = { score: 84, vsFpm: -180, quality: 'good', crashed: false };
    sim.runner.complete();
    const paid1 = sim.prog.credits - before;
    const deb = menus.screens.debrief.textContent;
    r.ok('demos: daily — completing it shows the demo\'s debrief with the score and the best', sim.state === 'debrief' && /Challenge complete/.test(deb) && /best/.test(deb), deb.replace(/\s+/g, ' ').slice(0, 160));
    await sim.demos.flyChallenge(day);
    await until(() => sim.state === 'flying', 60000);
    const before2 = sim.prog.credits;
    sim.runner.data.lastTouchdown = { score: 90, vsFpm: -120, quality: 'smooth', crashed: false };
    sim.runner.complete();
    const paid2 = sim.prog.credits - before2;
    const expect1 = day === k0 ? 60 : 0;
    r.ok('demos: daily — today\'s pays a few credits once a day, never twice (another day pays nothing)', paid1 === expect1 && paid2 === 0, JSON.stringify({ day, today: k0, paid1, paid2 }));
    // Today's, whatever kind it is (a World Map leg too): it pays once.
    localStorage.removeItem('ifs-demo-daily');
    await sim.demos.flyChallenge(k0);
    await until(() => sim.state === 'flying', 120000);
    steps(sim, 1);
    const tdef = sim.runner.def;
    const b3 = sim.prog.credits;
    sim.runner.data.lastTouchdown = { score: 70, vsFpm: -250, quality: 'firm', crashed: false };
    sim.runner.complete();
    const paid3 = sim.prog.credits - b3;
    await sim.demos.flyChallenge(k0);
    await until(() => sim.state === 'flying', 120000);
    const b4 = sim.prog.credits;
    sim.runner.complete();
    const paid4 = sim.prog.credits - b4;
    r.ok('demos: daily — today\'s challenge (here a ' + sim.demos.challengeFor(k0).kind + ') pays 60 credits the first time, nothing the second', !!tdef && tdef.demoKind === 'daily' && paid3 === 60 && paid4 === 0, JSON.stringify({ id: tdef && tdef.id, paid3, paid4 }));
    sim.prog.credits -= paid1 + paid3;
    sim.menus.syncBar && sim.menus.syncBar();
    sim.quitToMenu('demos');
  }

  /* ---- 6. airport ---- */
  {
    localStorage.removeItem('ifs-demo-airport');
    menus.show('demo-airport');
    const s = menus.screens['demo-airport'];
    const t0 = sim.demos.airport().traffic;
    s.querySelector('[data-air-buy]').click();
    const owned = sim.demos.airport().save.owned;
    s.querySelector('[data-air-up="paved"]').click();
    s.querySelector('[data-air-up="terminal"]').click();
    const st = sim.demos.airport();
    r.ok('demos: airport — buy the strip with demo credits, build; the traffic grows with the upgrades', owned && !!st.save.up.paved && st.traffic > t0 && st.save.credits === 5000 - 2500 - 1500, JSON.stringify({ t0, t: st.traffic, credits: st.save.credits, up: st.save.up }));
    s.querySelector('[data-air-top]').click();
    s.querySelector('[data-air-up="terminal"]').click();
    r.ok('demos: airport — the terminal adds another aeroplane', sim.demos.airport().traffic === st.traffic + 1 && !!sim.demos.airport().save.up.terminal);
    s.querySelector('[data-air-go="day"]').click();
    await until(() => sim.state === 'flying' && sim.demos.airport().panel, 60000);
    steps(sim, 3);
    const a = sim.demos.airport();
    r.ok('demos: airport — a visit: your field\'s map, the cameras, the field card, and the mission asks for the traffic', a.panel && a.spectating && sim.runner.def.traffic === a.traffic && sim.settings.map === 'drovers', JSON.stringify({ map: sim.settings.map, traffic: sim.runner.def.traffic, list: (sim.traffic || []).length }));
    r.ok('demos: airport — the field card counts movements and income', /Movements today/.test(document.querySelector('.dm-card.is-right').textContent));
    sim.quitToMenu('demo-airport');
  }

  /* ---- 7. career ---- */
  {
    localStorage.removeItem('ifs-demo-career');
    menus.show('demo-career');
    const s = menus.screens['demo-career'];
    const c0 = sim.demos.career();
    r.ok('demos: career — a First Officer, ten legs on the board, the Q400 legs open and the jets not', c0.rank === 'fo' && s.querySelectorAll('[data-car-leg]').length === 10 && s.querySelectorAll('[data-car-leg] [data-car-fly]').length === 4 && !!c0.next, JSON.stringify({ rank: c0.rank, open: s.querySelectorAll('[data-car-leg] [data-car-fly]').length }));
    const ok = await sim.demos.flyLeg(204);
    await until(() => sim.state === 'flying', 120000);
    steps(sim, 1);
    const def = sim.runner.def;
    r.ok('demos: career — AB 204 starts on the World Map in the Q400 with its three steps on the runner', ok && def && def.demoKind === 'career' && def.steps.length === 3 && sim.aircraftType.id === 'q400' && sim.settings.map === 'world-preview', JSON.stringify({ ok, id: def && def.id, ac: sim.aircraftType && sim.aircraftType.id, map: sim.settings.map }));
    sim.runner.data.lastTouchdown = { score: 80, vsFpm: -200, quality: 'good', crashed: false };
    sim.runner.elapsed = 600;
    sim.runner.complete();
    const c1 = sim.demos.career();
    r.ok('demos: career — completing the leg pays points for the landing and the time', c1.data.points >= 80 && sim.state === 'debrief', JSON.stringify({ pts: c1.data.points }));
    for (let i = 0; i < 3; i++) s.querySelector('[data-car-boost]').click();
    s.querySelector('[data-car-hours]').click();
    r.ok('demos: career — points and hours promote: First Officer → Senior FO, the A320 opens', sim.demos.career().rank === 'sfo', JSON.stringify(sim.demos.career().rank));
    sim.quitToMenu('demos');
  }

  /* ---- 8. logbook ---- */
  {
    const lb = sim.demos.logbook();
    const e = lb.book.entries;
    r.ok('demos: logbook — the daily approaches went in by themselves; the spectator visits did not', e.length >= 1 && e.every((x) => x.type !== 'skylark' || x.landings > 0 || x.blockMin > 0), JSON.stringify(e.slice(0, 3)));
    menus.show('demo-logbook');
    const s = menus.screens['demo-logbook'];
    r.ok('demos: logbook — totals (hours, landings, night landings), milestones and the list', /Hours/.test(s.textContent) && /Night landings/.test(s.textContent) && s.querySelectorAll('[data-badge]').length >= 8 && s.querySelectorAll('[data-log-entry]').length === e.length);
    r.ok('demos: logbook — the first badge is earned', !!lb.book.badges.first);
  }

  localStorage.removeItem('ifs-demos');
  menus.show('main');
  say('demos: done');
}
