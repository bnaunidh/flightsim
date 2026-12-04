/**
 * Bug team B (2026-11-29): the small details, each held by a cheap check.
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/details-b.browser.js check "" 1
 *
 *   - ATC says the wind the way it says the runway: "wind zero nine zero at
 *     five" (it was "wind 0 9 0 at 5" beside "runway zero nine"), and "wind
 *     calm" under 3 kt;
 *   - the TO BE CONTINUED card's button stands clear of the note above it;
 *   - an open touch sheet hides the action buttons it lies over (FIRE MSL,
 *     FLARES, ZAP, HOOK, LOCK) instead of lifting them onto the objective line;
 *   - the game switcher's icon-only buttons have names;
 *   - the cards' class words: Nightjar B-2 Bomber, SR-71 Recon, A-10 Attack;
 *   - a helicopter's crash card says "Reset on the pad".
 *
 * `check(sim, r, say)` — r.ok(name, pass, detail) per assertion.
 */
export const id = 'details-b';

const rect = (e) => (e && e.getClientRects().length ? e.getBoundingClientRect() : null);

export async function check(sim, r) {
  /* ---- ATC wind words ---- */
  const PS = await import('../../src/features/pilot-systems.js');
  try {
    await sim.startMode('free', { loadingScreen: false, airborne: false, aircraft: 'skylark', condition: 'clear', time: 'day', windSpeedKts: 5, windDirDeg: 90 });
    for (let i = 0; i < 10; i++) sim.step(0.1);
    const w = sim.weather;
    const was = [w.windSpeedKts, w.windDirDeg];
    w.windSpeedKts = 5;
    w.windDirDeg = 90;
    const five = PS.radioContext(sim).wind;
    w.windSpeedKts = 2.4;
    const calm = PS.radioContext(sim).wind;
    [w.windSpeedKts, w.windDirDeg] = was;
    r.ok('details-b: the radio\'s wind is words, like the runway beside it ("wind zero nine zero at five")', five === 'wind zero nine zero at five', five);
    r.ok('details-b: under 3 kt the radio says "wind calm"', calm === 'wind calm', calm);
    const sub = document.querySelector('.hud-subtitle-text');
    const said = sub ? sub.textContent : '';
    r.ok('details-b: no digit-by-digit wind on the subtitles ("wind 0 9 0")', !/wind \d \d \d/.test(said), said.slice(0, 160));
  } finally {
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }

  /* ---- TO BE CONTINUED: the button is not on the line above ---- */
  const Dir = await import('../../src/story/director.js');
  const menus = sim.menus;
  if (Dir.D.ui && Dir.D.ui.showTbc) {
    Dir.D.ui.showTbc({ n: 6, title: 'Mayday' }, { n: 7, title: 'Dark Road' }, { medal: 'bronze', score: 40 });
    await new Promise((res) => setTimeout(res, 60));
    const card = menus.screens['story-tbc'];
    const note = card && card.querySelector('.sz-note');
    const btn = card && card.querySelector('[data-tbc-menu]');
    const gap = rect(note) && rect(btn) ? rect(btn).top - rect(note).bottom : NaN;
    r.ok('details-b: TO BE CONTINUED — the Story menu button stands 12 px or more under the note', gap >= 12, `${Math.round(gap)} px`);
    menus.show('main');
  } else r.ok('details-b: the story UI is installed', false, 'no D.ui');

  /* ---- the front page: Settings / Sound / Credits stay under the Continue card ---- */
  {
    const main = menus.screens.main;
    const here = main.querySelector('[data-start-here]');
    const wasHere = here ? here.hidden : true;
    if (here) here.hidden = false;
    menus.syncResume({ name: 'Skylark 172 over Kestrel Island', where: 'on the ground at Kestrel, 2 minutes ago', kind: 'free', words: { ask: 'Continue your flight?', go: 'Continue your flight', fresh: 'Start fresh' } });
    menus.show('main');
    await new Promise((res) => setTimeout(res, 60));
    const lead = [...main.querySelectorAll('.main-lead > *')].map(rect).filter((b) => b && b.height > 1);
    const leadBottom = Math.max(...lead.map((b) => b.bottom));
    const foot = rect(main.querySelector('.main-foot'));
    r.ok('details-b: front page — the foot links start under the left column (they rode up over the Continue card on an iPad)', foot && foot.top >= leadBottom - 1, `foot top ${foot && Math.round(foot.top)}, column bottom ${Math.round(leadBottom)}`);
    const body = rect(main.querySelector('.resume-body'));
    r.ok('details-b: front page — the Continue card keeps its words in lines, not one word to a line (180 px or more)', body && body.width >= 180, `${body && Math.round(body.width)} px`);
    menus.syncResume(null);
    if (here) here.hidden = wasHere;
  }

  /* ---- an open touch sheet hides what it covers ---- */
  const H = await import('../../src/features/heatseek/hud.js');
  // A touch page has a real touch layer, and liftClearOfTouch measures that one: the stand-in is for a desk page.
  if (document.querySelector('.hud.is-touch .touch-layer')) {
    r.ok('details-b: (sheet cover measured on a desk page; this is a touch page)', true);
  } else {
  const hud = document.createElement('div');
  hud.className = 'hud is-touch';
  Object.assign(hud.style, { position: 'fixed', inset: '0', pointerEvents: 'none' });
  const layer = document.createElement('div');
  layer.className = 'touch-layer';
  const pad = document.createElement('div');
  Object.assign(pad.style, { position: 'fixed', left: '10px', right: '10px', bottom: '10px', height: '120px' });
  const sheet = document.createElement('div');
  sheet.className = 'touch-sheet';
  Object.assign(sheet.style, { position: 'fixed', left: '8px', width: '600px', bottom: '140px', height: '320px' });
  layer.append(pad, sheet);
  hud.appendChild(layer);
  document.body.appendChild(hud);
  // Its spot from a stylesheet, as the real buttons' is (liftClearOfTouch clears an inline bottom before it measures).
  const css = document.createElement('style');
  css.textContent = '.details-b-btn { position: fixed; left: 300px; bottom: 60px; width: 60px; height: 60px; }';
  document.head.appendChild(css);
  const btn = document.createElement('button');
  btn.className = 'details-b-btn';
  document.body.appendChild(btn);
  const html = document.documentElement.classList;
  const hadSheet = html.contains('has-touch-sheet');
  try {
    html.add('has-touch-sheet');
    H.liftClearOfTouch(btn);
    const lifted = rect(btn);
    r.ok('details-b: under an open sheet the button is out of sight, not lifted over it onto the banner',
      btn.style.visibility === 'hidden' && lifted.top > rect(sheet).top, `visibility ${btn.style.visibility || 'visible'}, top ${Math.round(lifted.top)} vs sheet ${Math.round(rect(sheet).top)}`);
    sheet.hidden = true;
    html.remove('has-touch-sheet');
    H.liftClearOfTouch(btn);
    r.ok('details-b: the sheet closed, the button is back, above the pads', btn.style.visibility === '' && rect(btn).bottom <= rect(pad).top, `visibility ${btn.style.visibility || 'visible'}, bottom ${Math.round(rect(btn).bottom)} vs pads ${Math.round(rect(pad).top)}`);
  } finally {
    hud.remove();
    btn.remove();
    css.remove();
    if (hadSheet) html.add('has-touch-sheet');
    else html.remove('has-touch-sheet');
  }
  }

  /* ---- the switcher's names, the cards' class words ---- */
  const sw = [...document.querySelectorAll('.switcher .switch-btn')];
  r.ok('details-b: every game switcher button has a name of its own', sw.length >= 2 && sw.every((b) => (b.getAttribute('aria-label') || '').trim()), sw.map((b) => b.getAttribute('aria-label')).join(','));
  const T = await import('../../src/aircraft/types.js');
  const lab = (id) => { const t = T.getAircraft(id); return t ? t.classLabel || t.class : '?'; };
  r.ok('details-b: Nightjar B-2 Bomber, SR-71 Recon, A-10 Attack on the cards', lab('nightjar') === 'Bomber' && lab('sr71') === 'Recon' && lab('a10') === 'Attack', `${lab('nightjar')} ${lab('sr71')} ${lab('a10')}`);

  /* ---- no passengers card outside the passenger missions (the owner: "why the passenger thing is back") ---- */
  try {
    await sim.startMode('mission', { id: 'both-engines-out' });
    if (sim.state === 'paused') sim.resume();
    for (let i = 0; i < 40; i++) sim.step(0.1);
    const card = document.querySelector('.px-panel');
    const shown = !!card && !card.hidden && card.getClientRects().length > 0;
    r.ok('details-b: an airliner mission that is not a passenger mission shows no PASSENGERS card', sim.aircraftType.id === 'meridian' && !shown, `${sim.aircraftType.id}, card ${shown ? 'shown' : 'hidden'}`);
  } finally {
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }

  /* ---- a broken engine says so (the owner: "if a engine is broken btw it should say broken or smth") ---- */
  try {
    const AP = await import('../../src/features/aircraft-power.js');
    await sim.startMode('free', { loadingScreen: false, airborne: true, aircraft: 'skylark', condition: 'clear', time: 'day', windSpeedKts: 0 });
    if (sim.state === 'paused') sim.resume();
    for (let i = 0; i < 10; i++) sim.step(0.1);
    sim.toggleFailure('engine');
    for (let i = 0; i < 30; i++) sim.step(0.1);
    const one = AP.engineConditions(sim);
    const val = sim.hud && sim.hud.throttleBar ? sim.hud.throttleBar.val.textContent : '';
    r.ok('details-b: an engine failure reads FAILED (systems), and the Power readout says FAILED, not 0%', one[0] === 'FAILED' && AP.powerWord(sim) === 'FAILED' && val === 'FAILED', `${JSON.stringify(one)}, power "${val}"`);
    await AP.openPanel(sim);
    await new Promise((res) => setTimeout(res, 300));
    for (let i = 0; i < 3; i++) sim.step(0.1);
    const row = document.querySelector('.sys-panel [data-act="sysEng1"]') || document.querySelector('.sys-sheet [data-act="sysEng1"]');
    r.ok('details-b: the systems panel\'s engine row says FAILED, in the failed style', !!row && /FAILED/.test(row.textContent) && row.classList.contains('is-failed'), row ? row.textContent : 'no row');
    AP.closePanel();
    // A twin with one engine lost (the story's scripted kind, as Chapter 6's): that engine FAILED, power still there.
    await sim.startMode('free', { loadingScreen: false, airborne: true, aircraft: 'a320', condition: 'clear', time: 'day', windSpeedKts: 0 });
    if (sim.state === 'paused') sim.resume();
    for (let i = 0; i < 5; i++) sim.step(0.1);
    sim.aircraft.lost = { engines: [{ x: -5 }], engineCount: 2, scripted: true };
    for (let i = 0; i < 5; i++) sim.step(0.1);
    const two = AP.engineConditions(sim);
    r.ok('details-b: a twin with its left engine lost: ENG 1 FAILED, ENG 2 fine, Power still a percentage', two[0] === 'FAILED' && !two[1] && AP.powerWord(sim) === null, JSON.stringify(two));
    sim.aircraft.lost = null;
  } finally {
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }

  /* ---- the LIGHTS card can be got rid of (the owner: "how to take away" the card) ---- */
  try {
    const F = await import('../../src/features/pilot-systems.js');
    const SYS = await import('../../src/aircraft/systems.js');
    await sim.startMode('free', { loadingScreen: false, airborne: true, aircraft: 'b737', condition: 'clear', time: 'night', windSpeedKts: 0 });
    if (sim.state === 'paused') sim.resume();
    for (let i = 0; i < 10; i++) sim.step(0.1);
    F.pressLights(sim);
    for (let i = 0; i < 5; i++) sim.step(0.1);
    const card = document.querySelector('.hud-rstack .ps-lights');
    const openNow = !!card && card.classList.contains('is-shown') && !card.classList.contains('rs-chip');
    for (let i = 0; i < 75; i++) sim.step(0.1);
    const folded = !!card && card.classList.contains('rs-chip') && card.querySelector('.ps-grid').getClientRects().length === 0;
    r.ok('details-b: LIGHTS card — open after a change, folded to its chip about 6 s later (lamp buttons out of sight)', openNow && folded, `open ${openNow}, folded ${folded}, ${card ? card.className : 'no card'}`);
    // A tap on the chip opens it; a tap on the open card's header folds it at once.
    card.querySelector('.ps-head').click();
    for (let i = 0; i < 2; i++) sim.step(0.1);
    const reopened = !card.classList.contains('rs-chip');
    card.querySelector('.ps-head').click();
    for (let i = 0; i < 2; i++) sim.step(0.1);
    r.ok('details-b: LIGHTS card — a tap on the chip opens it, a tap on its header folds it at once', reopened && card.classList.contains('rs-chip'), `reopened ${reopened}, ${card.className}`);
    for (let k = 0; k < 8 && SYS.lightPresetOf(sim.aircraft.lights).id !== 'auto'; k++) F.pressLights(sim);
    for (let i = 0; i < 5; i++) sim.step(0.1);
    const gone = !card.classList.contains('is-shown') && !card.classList.contains('rs-card') && card.getClientRects().length === 0;
    r.ok('details-b: LIGHTS card — every lamp back on AUTO, the card leaves the column', SYS.lightPresetOf(sim.aircraft.lights).id === 'auto' && gone, card.className);
    F.pressLights(sim);
    for (let i = 0; i < 5; i++) sim.step(0.1);
    r.ok('details-b: LIGHTS card — off AUTO again, it comes back to the column', card.classList.contains('is-shown') && card.classList.contains('rs-card'), card.className);
  } finally {
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }

  /* ---- a helicopter's crash card ---- */
  try {
    await sim.startMode('free', { loadingScreen: false, airborne: false, aircraft: 'h145', condition: 'clear', time: 'day', windSpeedKts: 0 });
    for (let i = 0; i < 5; i++) sim.step(0.1);
    sim.showCrashDebrief('A test crash.');
    await new Promise((res) => setTimeout(res, 60));
    const words = [...(menus.screens.debrief ? menus.screens.debrief.querySelectorAll('button') : [])].map((b) => b.textContent.trim());
    r.ok('details-b: a helicopter\'s crash card says "Reset on the pad"', words.includes('Reset on the pad') && !words.includes('Reset on the runway'), words.join(' / '));
  } finally {
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }
}
