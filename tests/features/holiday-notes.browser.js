/**
 * THE HOLIDAY SHELF, in the page (features/holiday-notes.js): the 1,000-credit
 * gift, Flight Sim Wrapped and the cabins note on the front page.
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1&lazyfeatures=1' ./tests/features/holiday-notes.browser.js check "" 1
 *
 *   - the rows come and go with the season (July: nothing; 14 December 2026:
 *     all three; 7 January: gone; next December: no gift), and with Holiday
 *     decorations Off only the gift is left;
 *   - OPEN pays 1,000 once: the bar's pill, the hangar and Rank & records all
 *     say the new balance, `earned` and the rank have not moved, the save has
 *     it, the row is a thank-you, and no day of the season offers it again;
 *   - the cabins note closes and stays closed;
 *   - Wrapped opens full-screen, goes forward and back by tap, by the arrow
 *     keys and by swipe, shows the numbers buildWrapped made, closes by
 *     Escape, by ✕ and by DONE, and opens again from Rank & records;
 *   - a flight is logged: time in the air and distance grow while flying and
 *     not while parked;
 *   - layout(): at the size the window is, the shelf is inside the screen,
 *     lands on no other button of the front page, nothing covers its own
 *     buttons, and every one of them is 44 px or more.
 * The save, the notes, the day and the setting are put back afterwards.
 *
 * `check(sim, r, say)`: r.ok(name, pass, detail) per assertion.
 */
export const id = 'holiday-notes';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));
const box = (n) => n.getBoundingClientRect();
const shown = (n) => !!n && !n.hidden && n.getClientRects().length > 0 && box(n).width > 1 && box(n).height > 1;
const hits = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
const fmt = (b) => `${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)}`;
const click = (n, x, y) => n.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x || 0, clientY: y || 0 }));
const key = (k) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: k, bubbles: true, cancelable: true }));
const ptr = (n, type, x, y) => n.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'touch', isPrimary: true }));

async function until(fn, ms = 8000) {
  const t0 = performance.now();
  for (;;) {
    const v = fn();
    if (v) return v;
    if (performance.now() - t0 > ms) return null;
    await wait(50);
  }
}

/** All three rows up, fresh: 14 December 2026, nothing opened or closed. */
function allUp(sim, D) {
  delete sim.prog.gifts;
  sim.settings.festive = 'auto';
  D.setForced(false);
  D.resetNotes();
  D.setToday(new Date(2026, 11, 14, 12));
}

/**
 * The shelf against the rest of the front page, at whatever size the window is.
 * Exported so a runner can call it at 1024x768, 768x1024, 390x844 and 1440x900.
 */
export async function layout(sim, r, say, label = `${innerWidth}x${innerHeight}`) {
  const HN = await import('../../src/features/holiday-notes.js');
  const D = HN.holidayDebug();
  const keep = snapshot(sim);
  try {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    sim.menus.show('main');
    allUp(sim, D);
    const main = sim.menus.screens.main;
    const shelf = main.querySelector('[data-main-notes]');
    const rows = [...shelf.querySelectorAll('.hn-note')];
    r.ok(`layout ${label}: the gift, Wrapped and the cabins note are up, one shelf`, shown(shelf) && rows.length === 3 && rows.every(shown), `${rows.length} rows, shelf ${fmt(box(shelf))}`);
    const sb = box(shelf);
    r.ok(`layout ${label}: the shelf is inside the screen's width`, sb.left >= 0 && sb.right <= innerWidth + 0.5, fmt(sb));
    const stacked = rows.every((n, i) => i === 0 || box(n).top >= box(rows[i - 1]).bottom - 1);
    r.ok(`layout ${label}: the rows are stacked, none on another`, stacked, rows.map((n) => fmt(box(n))).join(' | '));

    // Everything else a finger can press on the front page, and the bar above it.
    const others = [...main.querySelectorAll('button, a, .stats, .brand'), ...(sim.menus.bar ? sim.menus.bar.querySelectorAll('button') : [])]
      .filter((n) => !shelf.contains(n) && shown(n));
    const on = others.filter((n) => hits(sb, box(n)));
    r.ok(`layout ${label}: the shelf lands on no button of the front page`, others.length >= 6 && on.length === 0, on.length ? on.map((n) => `${(n.textContent || '').trim().slice(0, 24)} @ ${fmt(box(n))}`).join(' | ') : `${others.length} others clear of ${fmt(sb)}`);

    const btns = [...shelf.querySelectorAll('button')];
    const small = btns.filter((b) => box(b).width < 44 || box(b).height < 44);
    r.ok(`layout ${label}: every button on the shelf is 44 px or more`, btns.length === 3 && small.length === 0, btns.map((b) => `${(b.textContent || b.getAttribute('aria-label')).trim()} ${Math.round(box(b).width)}x${Math.round(box(b).height)}`).join(', '));
    const open = shelf.querySelector('[data-gift-open]');
    r.ok(`layout ${label}: OPEN is the big one`, !!open && box(open).height >= 48 && box(open).width >= 64, open ? fmt(box(open)) : 'no button');
    const covered = [];
    for (const b of btns) {
      b.scrollIntoView({ block: 'center' });
      const q = box(b);
      const top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      if (!top || !(top === b || b.contains(top))) covered.push(`${(b.textContent || b.getAttribute('aria-label')).trim()} under ${top ? top.className || top.tagName : 'nothing'}`);
    }
    r.ok(`layout ${label}: nothing covers the shelf's buttons`, covered.length === 0, covered.join(' | ') || 'all on top');
    const clipped = rows.filter((n) => n.scrollWidth > n.clientWidth + 1 || [...n.querySelectorAll('strong, em')].some((t) => t.scrollWidth > t.clientWidth + 1));
    r.ok(`layout ${label}: no words are cut off`, clipped.length === 0, clipped.map((n) => n.dataset.note).join(', ') || 'all whole');
    const layer = sim.menus.layer;
    if (layer) layer.scrollTop = 0;
  } finally {
    restore(sim, D, keep);
  }
}

function snapshot(sim) {
  return {
    prog: JSON.stringify(sim.prog),
    notes: localStorage.getItem('islandsim.holidaynotes.v1'),
    rec: localStorage.getItem('islandsim.wrapped.v1'),
    festive: sim.settings.festive,
  };
}

function restore(sim, D, keep) {
  const was = JSON.parse(keep.prog);
  for (const k of Object.keys(sim.prog)) if (!(k in was)) delete sim.prog[k];
  Object.assign(sim.prog, was);
  try {
    localStorage.setItem('islandsim.progression.v1', JSON.stringify(sim.prog));
    if (keep.notes === null) localStorage.removeItem('islandsim.holidaynotes.v1');
    else localStorage.setItem('islandsim.holidaynotes.v1', keep.notes);
  } catch (e) { /* a private window */ }
  if (sim.menus.syncProgression) sim.menus.syncProgression(sim.prog);
  sim.settings.festive = keep.festive;
  D.resetNotes();
  if (keep.notes !== null) {
    try { localStorage.setItem('islandsim.holidaynotes.v1', keep.notes); } catch (e) { /* as above */ }
  }
  D.setForced(/[?&]festive=1\b/.test(location.search));
  D.setToday(null);
}

export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`holiday: ${m}`); };
  const HN = await import('../../src/features/holiday-notes.js').catch(() => null);
  const Prog = await import('../../src/game/progression.js').catch(() => null);
  const W = await import('../../src/features/holiday/wrapped-stats.js').catch(() => null);
  if (!HN || !Prog || !W) {
    r.ok('holiday: the modules load', false, 'holiday-notes / progression / wrapped-stats');
    return;
  }
  const D = HN.holidayDebug();
  if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  sim.menus.show('main');
  const main = sim.menus.screens.main;
  const shelf = main.querySelector('[data-main-notes]');
  r.ok('holiday: the front page has the mount point and the shelf is in it', !!shelf && D.shelf === shelf && shelf.closest('.main-lead') !== null);
  if (!shelf) return;
  const keep = snapshot(sim);
  const rowsNow = () => [...shelf.querySelectorAll('.hn-note')].filter(shown).map((n) => n.dataset.note).join(',');
  const day = (y, m, d) => new Date(y, m - 1, d, 12);

  try {
    /* ---- the season ---- */
    log('season');
    allUp(sim, D);
    r.ok('season: 14 December 2026, the gift, Wrapped and the cabins note, in that order', rowsNow() === 'gift,wrapped,cabins' && shown(shelf), rowsNow());
    r.ok('season: the gift says what it is', /A gift from Island Flight Sim: 1,000 credits/.test(shelf.textContent) && !!shelf.querySelector('[data-gift-open]'), shelf.querySelector('[data-note="gift"]').textContent.replace(/\s+/g, ' ').trim());
    r.ok('season: the cabins note says where the cabins are', /New for the holidays: the real 747 and A380 cabins/.test(shelf.textContent) && /passenger/.test(shelf.textContent) && /SYSTEMS, then WALK THE CABIN, on the ground/.test(shelf.textContent));
    r.ok('season: Wrapped is this year\'s', /Your 2026 Wrapped/.test(shelf.textContent));
    D.setToday(day(2026, 7, 1));
    r.ok('season: in July the shelf is not there at all', rowsNow() === '' && !shown(shelf), rowsNow() || 'hidden');
    D.setToday(day(2026, 11, 30));
    r.ok('season: nor on 30 November', rowsNow() === '' && !shown(shelf));
    D.setToday(day(2027, 1, 6));
    r.ok('season: 6 January 2027 is still the season, and still 2026\'s Wrapped', rowsNow() === 'gift,wrapped,cabins' && /Your 2026 Wrapped/.test(shelf.textContent), rowsNow());
    D.setToday(day(2027, 1, 7));
    r.ok('season: 7 January, down again', rowsNow() === '' && !shown(shelf));
    D.setToday(day(2027, 12, 25));
    r.ok('season: next Christmas has its own Wrapped and no 2026 gift', rowsNow() === 'wrapped,cabins' && /Your 2027 Wrapped/.test(shelf.textContent), rowsNow());
    D.setToday(day(2026, 12, 14));
    sim.settings.festive = 'off';
    D.render();
    r.ok('season: Holiday decorations Off leaves only the gift', rowsNow() === 'gift', rowsNow());
    sim.settings.festive = 'on';
    D.setToday(day(2026, 7, 1));
    r.ok('season: decorations forced On in July do not bring the shelf back (it follows the calendar)', rowsNow() === '', rowsNow() || 'hidden');
    sim.settings.festive = 'auto';
    D.setForced(true);
    r.ok('season: ?festive=1 puts all three up for a test', rowsNow() === 'gift,wrapped,cabins', rowsNow());

    /* ---- the gift ---- */
    log('gift');
    allUp(sim, D);
    sim.prog.credits = 250;
    sim.prog.earned = 380;
    sim.menus.syncProgression(sim.prog);
    const bar = sim.menus.bar.querySelector('[data-bar-credits]');
    const rankBefore = Prog.rankFor(sim.prog).id;
    r.ok('gift: before, the bar says 250', bar.textContent === '250', bar.textContent);
    const open = shelf.querySelector('[data-gift-open]');
    click(open);
    r.ok('gift: OPEN pays 1,000 into the credits', sim.prog.credits === 1250, String(sim.prog.credits));
    r.ok('gift: …and nothing into `earned`, so the rank has not moved', sim.prog.earned === 380 && Prog.rankFor(sim.prog).id === rankBefore, `earned ${sim.prog.earned}, ${Prog.rankFor(sim.prog).id}`);
    const hangar = sim.menus.screens.hangar.querySelector('[data-credits]');
    const more = sim.menus.screens.more.querySelector('[data-more-credits]');
    sim.menus.show('more');
    const moreTxt = more.textContent;
    sim.menus.show('hangar');
    const hangarTxt = hangar.textContent;
    const earnedTxt = sim.menus.screens.hangar.querySelector('[data-earned]').textContent;
    sim.menus.show('main');
    r.ok('gift: the bar, the hangar and Rank & records all say 1,250', bar.textContent === '1,250' && hangarTxt === '1,250' && moreTxt === '1,250', `bar ${bar.textContent}, hangar ${hangarTxt}, records ${moreTxt}`);
    r.ok('gift: "earned all-time" still says 380', earnedTxt === '380', earnedTxt);
    const saved = JSON.parse(localStorage.getItem('islandsim.progression.v1') || '{}');
    r.ok('gift: it is in the save', saved.credits === 1250 && saved.earned === 380 && !!(saved.gifts && saved.gifts['xmas-2026'] && saved.gifts['xmas-2026'].credits === 1000), JSON.stringify(saved.gifts));
    const giftRow = shelf.querySelector('[data-note="gift"]');
    r.ok('gift: the row is a short thank-you, with no OPEN on it', !!giftRow && /Thank you\. 1,000 credits are yours\./.test(giftRow.textContent) && !shelf.querySelector('[data-gift-open]'), giftRow ? giftRow.textContent.replace(/\s+/g, ' ').trim() : 'no row');
    click(open);
    r.ok('gift: the old button, pressed again, pays nothing', sim.prog.credits === 1250, String(sim.prog.credits));
    let offered = 0;
    for (const d of [day(2026, 12, 1), day(2026, 11, 20), day(2026, 12, 31), day(2027, 1, 5), day(2026, 12, 2)]) {
      D.setToday(d);
      if (shelf.querySelector('[data-gift-open]')) offered++;
    }
    D.setToday(day(2026, 12, 14));
    r.ok('gift: the clock wound back and forth does not offer it again', offered === 0 && sim.prog.credits === 1250, `${offered} offers`);
    const toHangar = shelf.querySelector('[data-note-goto="hangar"]');
    click(toHangar);
    r.ok('gift: the thank-you\'s HANGAR button goes to the hangar', sim.menus.current === 'hangar', sim.menus.current);
    sim.menus.show('main');
    click(shelf.querySelector('[data-note-close="thanks"]'));
    r.ok('gift: the thank-you closes', rowsNow() === 'wrapped,cabins', rowsNow());
    // Another tab opened it: this one, still showing OPEN, pays nothing on top.
    delete sim.prog.gifts;
    D.render();
    const stale = shelf.querySelector('[data-gift-open]');
    click(stale);
    r.ok('gift: opened in another tab, this tab\'s OPEN pays nothing more', !!stale && sim.prog.credits === 1250 && !shelf.querySelector('[data-gift-open]'), String(sim.prog.credits));

    /* ---- the cabins note ---- */
    log('cabins');
    const x = shelf.querySelector('[data-note-close="cabins"]');
    click(x);
    D.render();
    r.ok('cabins: the note closes and stays closed', rowsNow() === 'wrapped' && JSON.parse(localStorage.getItem('islandsim.holidaynotes.v1') || '{}').cabins === true, rowsNow());

    /* ---- Wrapped ---- */
    log('wrapped');
    // A known half hour in the log, so one page's number can be read back.
    const rec = D.rec();
    const recKeep = JSON.stringify(rec);
    const flight = {};
    W.noteFlight(rec, day(2026, 12, 14), flight);
    for (let i = 0; i < 3600; i++) W.tick(rec, day(2026, 12, 14), { dt: 0.5, airborne: true, speedMs: 100, altM: 1500, plane: 'skylark', map: 'kestrel' }, flight);
    const cards = D.cards();
    click(shelf.querySelector('[data-wrapped-open]'));
    const dlg = await until(() => document.querySelector('[data-wrapped]'));
    r.ok('wrapped: VIEW opens it', !!dlg);
    if (dlg) {
      const at = () => Number(dlg.dataset.at);
      const q = box(dlg);
      r.ok('wrapped: it fills the screen, over the menu', q.left <= 0 && q.top <= 0 && q.right >= innerWidth - 0.5 && q.bottom >= innerHeight - 0.5 && document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('[data-wrapped]') === dlg, fmt(q));
      const pages = [...dlg.querySelectorAll('.wr-card')];
      r.ok('wrapped: a page for every card, the title first and the summary last', pages.length === cards.length && pages.length >= 4 && pages[0].dataset.card === 'intro' && pages[pages.length - 1].dataset.card === 'summary', pages.map((p) => p.dataset.card).join(','));
      r.ok('wrapped: it starts on the first page, and only that page is showing', at() === 0 && pages.filter((p) => p.classList.contains('is-on')).length === 1 && /Your 2026 Wrapped/.test(pages[0].textContent));
      const hours = pages.find((p) => p.dataset.card === 'hours');
      const hc = cards.find((c) => c.id === 'hours');
      const dist = pages.find((p) => p.dataset.card === 'distance');
      r.ok('wrapped: the hours page says what the log holds (half an hour, or more)', !!hours && !!hc && hours.querySelector('.wr-big').textContent === hc.big && /min|h/.test(hc.big) && /Counted since/.test(hours.textContent), hc ? hc.big : 'no hours card');
      r.ok('wrapped: the distance page too (180 km of it from this test)', !!dist && Number(dist.querySelector('.wr-big').textContent.replace(/,/g, '')) >= 180, dist ? dist.querySelector('.wr-big').textContent : 'no card');
      r.ok('wrapped: no page is empty', pages.every((p) => p.querySelector('.wr-big').textContent.trim().length > 0 && p.querySelector('.wr-kicker').textContent.trim().length > 0));

      const stage = dlg.querySelector('[data-wr-stage]');
      const sq = box(stage);
      click(stage, sq.left + sq.width * 0.75, sq.top + sq.height / 2);
      const t1 = at();
      click(stage, sq.left + sq.width * 0.75, sq.top + sq.height / 2);
      const t2 = at();
      click(stage, sq.left + sq.width * 0.1, sq.top + sq.height / 2);
      const t3 = at();
      r.ok('wrapped: a tap on the right goes on, a tap on the left goes back', t1 === 1 && t2 === 2 && t3 === 1, `${t1},${t2},${t3}`);
      key('ArrowRight');
      const k1 = at();
      key('ArrowRight');
      const k2 = at();
      key('ArrowLeft');
      const k3 = at();
      r.ok('wrapped: the arrow keys do the same', k1 === 2 && k2 === 3 && k3 === 2, `${k1},${k2},${k3}`);
      const y = sq.top + sq.height / 2;
      ptr(stage, 'pointerdown', sq.left + sq.width * 0.7, y);
      ptr(stage, 'pointerup', sq.left + sq.width * 0.7 - 120, y + 8);
      click(stage, sq.left + sq.width * 0.7 - 120, y + 8); // the click a real finger's swipe ends in
      const s1 = at();
      ptr(stage, 'pointerdown', sq.left + sq.width * 0.3, y);
      ptr(stage, 'pointerup', sq.left + sq.width * 0.3 + 120, y - 6);
      click(stage, sq.left + sq.width * 0.3 + 120, y - 6);
      const s2 = at();
      ptr(stage, 'pointerdown', sq.left + sq.width * 0.5, y);
      ptr(stage, 'pointerup', sq.left + sq.width * 0.5 + 10, y + 140);
      const s3 = at();
      r.ok('wrapped: a swipe left goes on, a swipe right goes back, a drag up or down does neither', s1 === 3 && s2 === 2 && s3 === 2, `${s1},${s2},${s3}`);
      click(dlg.querySelector('[data-wr-next]'));
      const b1 = at();
      click(dlg.querySelector('[data-wr-prev]'));
      const b2 = at();
      r.ok('wrapped: the ‹ and › buttons work and are finger-sized', b1 === 3 && b2 === 2 && [dlg.querySelector('[data-wr-next]'), dlg.querySelector('[data-wr-prev]'), dlg.querySelector('.wr-close')].every((b) => box(b).width >= 44 && box(b).height >= 44), `${b1},${b2}`);
      r.ok('wrapped: the bar at the top fills as far as the page you are on', dlg.querySelectorAll('.wr-bars i.is-done').length === at() + 1 && dlg.querySelector('[data-wr-count]').textContent === `${at() + 1} / ${pages.length}`, dlg.querySelector('[data-wr-count]').textContent);
      key('End');
      key('ArrowRight');
      const last = pages[pages.length - 1];
      const done = last.querySelector('.wr-done');
      r.ok('wrapped: the last page is the end (› is off), with DONE on it', at() === pages.length - 1 && dlg.querySelector('[data-wr-next]').disabled && shown(done) && box(done).height >= 44, `page ${at() + 1}`);
      // Each page fits its screen: nothing runs off the bottom or the side.
      const over = [];
      for (let i = 0; i < pages.length; i++) {
        key('Home');
        for (let k = 0; k < i; k++) key('ArrowRight');
        const p = pages[i];
        if (p.scrollHeight > p.clientHeight + 2 || p.scrollWidth > p.clientWidth + 2) over.push(`${p.dataset.card} ${p.scrollWidth}x${p.scrollHeight} in ${p.clientWidth}x${p.clientHeight}`);
      }
      r.ok('wrapped: every page fits the screen', over.length === 0, over.join(' | ') || `${pages.length} pages`);
      r.ok('wrapped: the game is still on the menu behind it (the keys went nowhere else)', sim.state === 'menu' && sim.menus.current === 'main', `${sim.state} / ${sim.menus.current}`);
      key('Escape');
      r.ok('wrapped: Escape closes it', !document.querySelector('[data-wrapped]'));
    }
    sim.menus.show('more');
    const entry = sim.menus.screens.more.querySelector('[data-more-wrapped]');
    r.ok('wrapped: Rank & records has the way back in, all year', shown(entry) && /Your 2026 Wrapped/.test(entry.textContent) && box(entry).height >= 44, entry ? entry.textContent.replace(/\s+/g, ' ').trim() : 'no entry');
    D.setToday(day(2027, 7, 1));
    r.ok('wrapped: in July 2027 the shelf is gone and that entry is still there, for 2027', rowsNow() === '' && shown(entry) && /Your 2027 Wrapped/.test(entry.textContent), entry ? entry.textContent.replace(/\s+/g, ' ').trim() : '');
    D.setToday(day(2026, 12, 14));
    if (entry) {
      click(entry);
      const again = await until(() => document.querySelector('[data-wrapped]'));
      r.ok('wrapped: it opens from there', !!again);
      if (again) {
        click(again.querySelector('.wr-close'));
        r.ok('wrapped: ✕ closes it', !document.querySelector('[data-wrapped]'));
        click(entry);
        const third = await until(() => document.querySelector('[data-wrapped]'));
        key('End');
        if (third) click(third.querySelector('.wr-done'));
        r.ok('wrapped: DONE closes it, and nothing is left behind', !!third && !document.querySelector('[data-wrapped]') && document.querySelectorAll('.wr').length === 0);
      }
    }
    sim.menus.show('main');
    // The test's half hour comes back out of the log.
    const back = W.cleanRec(JSON.parse(recKeep));
    rec.since = back.since;
    rec.years = back.years;

    /* ---- a flight is logged ---- */
    log('log');
    const yr = String(new Date().getFullYear());
    D.setToday(null);
    const before = JSON.parse(JSON.stringify(D.rec().years[yr] || { airS: 0, distM: 0, flights: 0 }));
    await sim.startMode('free', { loadingScreen: false, aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, airborne: false });
    for (let i = 0; i < 60; i++) sim.step(1 / 30);
    const parked = JSON.parse(JSON.stringify(D.rec().years[yr] || { airS: 0, distM: 0, flights: 0 }));
    r.ok('log: starting a flight counts one flight, and sitting on the runway counts no time', parked.flights === before.flights + 1 && Math.abs(parked.airS - before.airS) < 0.01, `flights ${before.flights} → ${parked.flights}, air ${before.airS.toFixed(1)} → ${parked.airS.toFixed(1)}`);
    await sim.startMode('free', { loadingScreen: false, aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, airborne: true });
    for (let i = 0; i < 300; i++) sim.step(1 / 30);
    const flown = D.rec().years[yr];
    const type = sim.aircraftType && sim.aircraftType.id;
    r.ok('log: ten seconds in the air is ten seconds and some distance, against the aircraft and the map', !!flown && flown.airS - parked.airS > 8 && flown.airS - parked.airS < 10.5 && flown.distM - parked.distM > 200 && flown.planes[type] > 8 && flown.maps[sim.settings.map] > 8,
      flown ? `+${(flown.airS - parked.airS).toFixed(1)} s, +${Math.round(flown.distM - parked.distM)} m, ${type} on ${sim.settings.map}` : 'no row');
    sim.quitToMenu('main');
    const stored = JSON.parse(localStorage.getItem('islandsim.wrapped.v1') || '{}');
    r.ok('log: back at the menu it is saved', !!(stored.years && stored.years[yr] && Math.abs(stored.years[yr].airS - flown.airS) < 0.01));
    // The test's own flying is taken back out.
    const clean = W.cleanRec(JSON.parse(recKeep));
    rec.since = clean.since;
    rec.years = clean.years;
    if (keep.rec === null) localStorage.removeItem('islandsim.wrapped.v1');
    else localStorage.setItem('islandsim.wrapped.v1', keep.rec);
  } finally {
    const stray = document.querySelector('[data-wrapped] .wr-close');
    if (stray) click(stray);
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    restore(sim, D, keep);
    sim.menus.show('main');
  }

  /* ---- the layout, at this window's size ---- */
  await layout(sim, r, say);
}
