/**
 * THE HOLIDAYS IN THE UI, in the page (features/festive-ui.js, styles/festive.css).
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/festive-ui.browser.js check "" 1
 *
 * Run it at 1440x900 and at 1024x768 with touch (the class iPad): the overlap
 * and the finger-size checks read the screen they are given and say its size.
 * (The numbers and the text rules are tests/features/festive-ui.mjs.)
 *
 * What it holds:
 *   - on with the setting 'on', off with 'off' — and off means the class, the
 *     stylesheet and the snow canvas are all gone and the buttons are the blue
 *     they always were;
 *   - the picker in Settings turns it on and off there and then;
 *   - 'auto' follows the date (July: off, December: on);
 *   - the snow: behind the front page only, a still picture when motion is
 *     reduced, no frames asked for on another screen, in a flight or on pause;
 *   - nothing of it can be tapped, nothing of it covers a button, no button
 *     got smaller;
 *   - in flight: two headings change colour, every warning colour is the same,
 *     and every themed text is AA on what it sits on.
 */
export const id = 'festive-ui';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const rgba = (s) => {
  const m = /rgba?\(([^)]+)\)/.exec(s || '');
  if (!m) return null;
  const p = m[1].split(/[,/ ]+/).filter(Boolean).map(Number);
  return [p[0], p[1], p[2], p[3] == null ? 1 : p[3]];
};
const allRgba = (s) => [...String(s || '').matchAll(/rgba?\([^)]+\)/g)].map((m) => rgba(m[0]));
const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
const lum = (c) => {
  const [r, g, b] = c.slice(0, 3).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

/**
 * What an element's text sits on, worst case: every background up the tree
 * laid over white (a bright cloud behind the glass). A gradient gives each of
 * its colours; the answer is the list of backdrops the text can be on.
 */
function backdrops(el) {
  const layers = [];
  // Up to the UI's root and no further: behind that is the 3D view, taken here as white.
  for (let p = el; p && p.nodeType === 1 && p.id !== 'ui' && p !== document.body; p = p.parentElement) {
    const cs = getComputedStyle(p);
    const grad = cs.backgroundImage && cs.backgroundImage.includes('gradient') ? allRgba(cs.backgroundImage) : [];
    const flat = rgba(cs.backgroundColor);
    layers.push(grad.length ? grad : flat && flat[3] > 0 ? [flat] : []);
    if ((grad.length && grad.every((c) => c[3] === 1)) || (flat && flat[3] === 1 && !grad.length)) break;
  }
  let outs = [[255, 255, 255, 1]];
  for (const layer of layers.reverse()) {
    if (!layer.length) continue;
    const next = [];
    for (const under of outs) for (const c of layer) next.push(over(c, under));
    outs = next.slice(0, 16);
  }
  return outs;
}
function worstContrast(el, pseudo) {
  const fg = rgba(getComputedStyle(el, pseudo || null).color);
  if (!fg) return 0;
  return Math.min(...backdrops(el).map((bg) => ratio(over(fg, bg), bg)));
}

export async function check(sim, r, say = () => {}) {
  const U = await import('../../src/features/festive-ui.js');
  if (sim.featuresReady) await sim.featuresReady;
  const D = U.festiveUiDebug();
  const html = document.documentElement;
  const ui = document.getElementById('ui');
  const size = `${innerWidth}x${innerHeight}${html.classList.contains('is-touch-device') || navigator.maxTouchPoints > 0 ? ' touch' : ''}`;
  const forcedByUrl = /[?&]festive=1\b/.test(location.search);
  const before = { festive: sim.settings.festive, flash: html.classList.contains('reduce-flashing'), motion: html.classList.contains('reduce-motion') };
  const realRaf = window.requestAnimationFrame;
  // Counted for the record only (the game's own loop asks for frames too when it is live): the skin's own count is snow.asked.
  let rafCalls = 0;
  window.requestAnimationFrame = (f) => { rafCalls++; return realRaf.call(window, f); };

  const set = (v) => { sim.settings.festive = v; sim.applySetting('festive', v); return D.sync(sim); };
  const cssReady = async () => {
    for (let i = 0; i < 60; i++) {
      const l = document.getElementById('festive-css');
      if (l && l.sheet && getComputedStyle(html).getPropertyValue('--fest-gold').trim()) return true;
      await sleep(50);
    }
    return false;
  };
  const snowEl = () => ui.querySelector('canvas.fest-snow');
  const snowSeen = () => { const c = snowEl(); return !!c && c.getClientRects().length > 0; };
  const main = () => sim.menus.screens.main;
  const look = () => {
    const s = main();
    const cs = (q, pseudo) => getComputedStyle(s.querySelector(q), pseudo || null);
    return {
      fly: cs('.fly-now').backgroundImage,
      tagline: cs('.tagline').color,
      greet: cs('.brand h1', '::before').content,
      wreath: cs('.brand-mark', '::after').backgroundImage,
      bulbs: cs('.main-board', '::before').backgroundImage,
      accent: getComputedStyle(sim.menus.layer).getPropertyValue('--accent').trim(),
    };
  };
  const targets = () => [...main().querySelectorAll('button, [role="button"], a[href], select, input')].filter((b) => b.getClientRects().length && !b.disabled);
  const sizes = () => targets().map((b) => { const q = b.getBoundingClientRect(); return [Math.round(q.width), Math.round(q.height)]; });

  try {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    sim.menus.show('main');
    D.setToday(null);
    D.setStill(null);

    /* ---- Off: today's game ---- */
    say('festive-ui: off');
    set('off');
    await sleep(60);
    if (forcedByUrl) {
      r.ok('festive-ui: ?festive=1 puts the skin up even with the setting off', html.classList.contains('festive'), location.search);
    } else {
      const L = look();
      r.ok('festive-ui: off — no class, no stylesheet, no snow canvas', !html.classList.contains('festive') && !document.getElementById('festive-css') && !snowEl() && !U.festiveUiOn());
      r.ok('festive-ui: off — the front page is the blue it always was: Fly, the tagline, no greeting, no wreath, no bulbs',
        /88, 198, 255/.test(L.fly) && /88, 198, 255/.test(L.tagline) && L.greet === 'none' && L.wreath === 'none' && L.bulbs === 'none' && /^#58c6ff$/i.test(L.accent), JSON.stringify(L).slice(0, 220));
      r.ok('festive-ui: off — no holiday token is defined anywhere', !getComputedStyle(html).getPropertyValue('--fest-gold').trim() && !getComputedStyle(sim.menus.layer).getPropertyValue('--fest-red').trim());
    }
    const offSizes = sizes();

    /* ---- On ---- */
    say('festive-ui: on');
    set('on');
    const ready = await cssReady();
    r.ok('festive-ui: on — the class is on <html> and the stylesheet has loaded', html.classList.contains('festive') && ready && U.festiveUiOn(), `class ${html.classList.contains('festive')}, css ${ready}`);
    const tok = (k) => getComputedStyle(html).getPropertyValue(k).trim();
    r.ok('festive-ui: the palette is there for everyone: --fest-green, --fest-red, --fest-gold, --fest-snow', ['--fest-green', '--fest-red', '--fest-gold', '--fest-snow'].every((k) => /^#[0-9a-f]{6}$/i.test(tok(k))), ['--fest-green', '--fest-red', '--fest-gold', '--fest-snow'].map(tok).join(' '));
    {
      const L = look();
      r.ok('festive-ui: the front page says "Happy holidays" over the name', /Happy holidays/.test(L.greet), L.greet);
      r.ok('festive-ui: a wreath round the mark and a string of bulbs on the board, both drawn here (data: pictures)', /^url\("data:image\/svg\+xml/.test(L.wreath) && /^url\("data:image\/svg\+xml/.test(L.bulbs));
      r.ok('festive-ui: Fly is cranberry, the accent is gold', /200, 48, 63/.test(L.fly) && /140, 22, 34/.test(L.fly) && !/88, 198, 255/.test(L.fly) && /var\(--fest-gold\)|#e9bd62/i.test(L.accent), `${L.fly.slice(0, 80)} · ${L.accent}`);
      const anim = [...main().querySelectorAll('*')].filter((e) => getComputedStyle(e, '::before').animationName !== 'none' || getComputedStyle(e, '::after').animationName !== 'none');
      r.ok('festive-ui: flash-safe — none of the decorations is animated', anim.length === 0, anim.slice(0, 3).map((e) => e.className).join(', '));
    }

    /* ---- Nothing covers a button; no button got smaller; nothing new to tap ---- */
    {
      const s = main();
      const pe = ['.brand-mark::after', '.main-board::before'].map((q) => { const [sel, p] = q.split('::'); return getComputedStyle(s.querySelector(sel), `::${p}`).pointerEvents; });
      r.ok('festive-ui: the wreath and the bulbs cannot be tapped (pointer-events: none)', pe.every((v) => v === 'none'), pe.join(', '));
      const covered = [];
      for (const b of targets()) {
        const q = b.getBoundingClientRect();
        const x = q.left + q.width / 2;
        const y = q.top + q.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue; // scrolled off this screen
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(b === hit || b.contains(hit) || hit.contains(b))) covered.push(`${b.className || b.tagName} ← ${hit && (hit.className || hit.tagName)}`);
      }
      r.ok(`festive-ui: every button on the front page still takes its own tap (${size})`, covered.length === 0, covered.slice(0, 3).join(' | ') || `${targets().length} targets`);
      const onSizes = sizes();
      const smaller = onSizes.filter((q, i) => offSizes[i] && (q[1] < offSizes[i][1] || q[0] < offSizes[i][0] - 1));
      r.ok(`festive-ui: no button is smaller with the skin on (${size})`, forcedByUrl || (onSizes.length === offSizes.length && smaller.length === 0), `${onSizes.length} targets, ${smaller.length} smaller`);
      const mine = [...document.querySelectorAll('[class*="fest-"]')].filter((e) => e !== snowEl());
      r.ok('festive-ui: the skin adds nothing you can tap (one canvas, deaf to the pointer, hidden from screen readers)', mine.length === 0 && !!snowEl() && getComputedStyle(snowEl()).pointerEvents === 'none' && snowEl().getAttribute('aria-hidden') === 'true');
      // The bottom-centre of the front page is the notes' (another lane's): nothing of this skin is drawn there.
      const foot = document.elementFromPoint(innerWidth / 2, innerHeight - 24);
      r.ok('festive-ui: the bottom-centre of the front page is left alone', !foot || !/fest-/.test(String(foot.className)), foot && String(foot.className).slice(0, 40));
      const bh = s.querySelector('.board-head').getBoundingClientRect();
      const bulbsH = parseFloat(getComputedStyle(s.querySelector('.main-board'), '::before').height) || 0;
      const title = s.querySelector('.board-head > span');
      const tq = title.getBoundingClientRect();
      r.ok('festive-ui: the bulbs hang above the board\'s title, not over it', tq.top >= s.querySelector('.main-board').getBoundingClientRect().top + bulbsH - 1, `title at ${Math.round(tq.top - bh.top)} px, bulbs ${bulbsH} px`);
    }

    /* ---- The picker in Settings, live ---- */
    say('festive-ui: the picker');
    if (!forcedByUrl) {
      const sel = sim.menus.screens.settings.querySelector('select[data-set="festive"]');
      const pick = async (v) => { sel.value = v; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); await sleep(80); }; // input, then change: what a real pick fires
      sim.menus.show('settings');
      await pick('off');
      const wentOff = !html.classList.contains('festive') && !document.getElementById('festive-css') && sim.settings.festive === 'off';
      await pick('on');
      const cameOn = html.classList.contains('festive') && (await cssReady());
      await sleep(350); // the buttons' own colour transitions
      r.ok('festive-ui: Settings → Holiday decorations turns the skin off and on there and then (no reload)', wentOff && cameOn, `off ${wentOff}, on ${cameOn}`);
      r.ok('festive-ui: Settings wears it: the picked tab is pine, the title has holly', /31, 90, 60/.test(getComputedStyle(sim.menus.screens.settings.querySelector('.tab.is-on')).backgroundColor)
        && /^url\("data:image\/svg\+xml/.test(getComputedStyle(sim.menus.screens.settings.querySelector('.screen-head h2'), '::after').backgroundImage));
      sim.menus.show('main');
      /* ---- auto: the date ---- */
      set('auto');
      D.setToday(new Date(2026, 6, 1, 12));
      const july = html.classList.contains('festive');
      D.setToday(new Date(2026, 11, 14, 12));
      const dec = html.classList.contains('festive');
      D.setToday(new Date(2027, 0, 7, 12));
      const jan7 = html.classList.contains('festive');
      D.setToday(null);
      r.ok('festive-ui: auto — off in July, on on December 14th, off again on January 7th', !july && dec && !jan7, `Jul ${july}, Dec ${dec}, Jan 7 ${jan7}`);
    }
    set('on');
    await cssReady();
    sim.menus.show('main');
    await sleep(350);

    /* ---- The snow ---- */
    say('festive-ui: the snow');
    {
      D.setStill(false);
      let S = U.festiveUiDebug().snow; // (a snapshot: asked for again after each step)
      const c = snowEl();
      r.ok('festive-ui: snow falls behind the front page: one canvas, first in the UI, under every menu', !!c && snowSeen() && ui.firstElementChild === c && S.mode === 'falling' && S.running && S.asked >= 1, `mode ${S.mode}, running ${S.running}, ${S.flakes} flakes`);
      r.ok('festive-ui: a few dozen flakes, never a hundred', S.flakes >= 36 && S.flakes <= 96, `${S.flakes} on ${size}`);
      const y0 = S.list().map((f) => f.y);
      const f0 = S.frames;
      let drew = 0;
      for (let i = 0; i < 30; i++) if (D.frame(40)) drew++;
      S = U.festiveUiDebug().snow;
      const moved = S.list().filter((f, i) => f.y > y0[i]).length;
      const fell = Math.max(...S.list().map((f, i) => f.y - y0[i]));
      r.ok('festive-ui: it falls, slowly (30 frames = 1.2 s: under 45 px)', drew === 30 && S.frames === f0 + 30 && moved > S.flakes * 0.8 && fell > 5 && fell < 45, `${moved}/${S.flakes} moved, most ${fell.toFixed(1)} px`);
      r.ok('festive-ui: a frame that comes too soon is skipped (30 a second at most)', D.frame(5) === false);
      const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      let lit = 0;
      let maxA = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i]) { lit++; if (px[i] > maxA) maxA = px[i]; }
      r.ok('festive-ui: the flakes are drawn, small and soft (under 1% of the screen, none brighter than 60%)', lit > 20 && lit / (px.length / 4) < 0.01 && maxA <= 0.6 * 255 + 2, `${lit} px lit (${((lit / (px.length / 4)) * 100).toFixed(2)}%), max alpha ${(maxA / 255).toFixed(2)}`);

      // Reduced motion: a still picture, no frames.
      D.setStill(true);
      S = U.festiveUiDebug().snow;
      const asked0 = S.asked;
      rafCalls = 0;
      for (let i = 0; i < 5; i++) D.sync(sim);
      await sleep(120);
      S = U.festiveUiDebug().snow;
      r.ok('festive-ui: reduced motion — a still picture: drawn once, no frame asked for', S.mode === 'still' && !S.running && !S.pending && S.asked === asked0 && S.stills === 1 && snowSeen(), `mode ${S.mode}, stills ${S.stills}, rAF ${rafCalls}`);
      // The real switches: the game's Reduce flashing and Reduced motion, each by itself.
      D.setStill(null);
      const reads = {};
      for (const [name, cls] of [['flashing', 'reduce-flashing'], ['motion', 'reduce-motion']]) {
        html.classList.remove('reduce-flashing', 'reduce-motion');
        html.classList.add(cls);
        D.sync(sim);
        reads[name] = U.festiveUiDebug().snow.mode;
      }
      html.classList.remove('reduce-flashing', 'reduce-motion');
      D.sync(sim);
      reads.neither = U.festiveUiDebug().snow.mode;
      // ...or the device asks for less motion, or the game is saving the device's effort (Performance mode, the battery saver).
      const osReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches || !!sim.settings.performanceMode || sim.settings.batterySaver === 'on';
      html.classList.toggle('reduce-flashing', before.flash);
      html.classList.toggle('reduce-motion', before.motion);
      D.sync(sim);
      r.ok('festive-ui: Reduce flashing → it still falls (slow flakes are not a flash); Reduced motion → still; neither → it falls (unless the device asks for less motion, or Performance mode / the battery saver is on)',
        reads.flashing === (osReduced ? 'still' : 'falling') && reads.motion === 'still' && reads.neither === (osReduced ? 'still' : 'falling'), `${JSON.stringify(reads)} performanceMode ${sim.settings.performanceMode} batterySaver ${sim.settings.batterySaver}`);
      r.ok('festive-ui: with the game\'s default (Reduce flashing on) the snow falls (unless the device asks for less motion or effort)', before.motion || U.festiveUiDebug().snow.mode === (osReduced ? 'still' : 'falling'), U.festiveUiDebug().snow.mode);

      // Another screen: not drawn, no frames.
      D.setStill(false);
      sim.menus.show('settings');
      D.sync(sim);
      S = U.festiveUiDebug().snow;
      r.ok('festive-ui: off the front page (Settings) the snow is not drawn and asks for no frames', !snowSeen() && !S.running && !S.pending, `seen ${snowSeen()}, running ${S.running}`);
      sim.menus.show('main');
      D.sync(sim);
      r.ok('festive-ui: ...and falls again back on the front page', snowSeen() && U.festiveUiDebug().snow.running);
    }

    /* ---- In a flight ---- */
    say('festive-ui: in flight');
    {
      await sim.startMode('free', {});
      for (let i = 0; i < 10; i++) sim.step(0.05);
      D.sync(sim);
      let S = U.festiveUiDebug().snow;
      const asked0 = S.asked;
      const frames0 = S.frames;
      rafCalls = 0;
      for (let i = 0; i < 20; i++) sim.step(0.05);
      for (let i = 0; i < 5; i++) D.sync(sim);
      await sleep(150);
      S = U.festiveUiDebug().snow;
      r.ok('festive-ui: in a flight the snow is gone: not drawn, not running, not one frame asked for', sim.state === 'flying' && !snowSeen() && !S.running && !S.pending && S.asked === asked0 && S.frames === frames0 && D.frame(40) === false,
        `state ${sim.state}, seen ${snowSeen()}, asked +${S.asked - asked0}, page rAF ${rafCalls}`);
      const hud = document.querySelector('.hud');
      const hs = getComputedStyle(hud);
      const sem = { amber: hs.getPropertyValue('--amber').trim(), red: hs.getPropertyValue('--red').trim(), good: hs.getPropertyValue('--good').trim(), accent: hs.getPropertyValue('--accent').trim(), accent2: hs.getPropertyValue('--accent-2').trim() };
      r.ok('festive-ui: the HUD\'s meanings are the same: --amber, --red, --good and its own accent', sem.amber === '#ffc247' && sem.red === '#ff6a5a' && sem.good === '#4fd684' && sem.accent === '#58c6ff' && sem.accent2 === '#7ee8b2', JSON.stringify(sem));
      const heads = ['.hud-acname', '.hud-objective-title'].map((q) => hud.querySelector(q)).filter((e) => e && e.getClientRects().length);
      r.ok('festive-ui: the aircraft\'s name and the objective\'s title are warm white', heads.length >= 1 && heads.every((e) => /255, 247, 234/.test(getComputedStyle(e).color)), heads.map((e) => getComputedStyle(e).color).join(' '));
      const cr = heads.map((e) => worstContrast(e));
      r.ok('festive-ui: contrast AA on the HUD\'s themed headings, over a white cloud', cr.length >= 1 && cr.every((v) => v >= 4.5), cr.map((v) => `${v.toFixed(2)}:1`).join(' '));
      const words = [...hud.querySelectorAll('.hud-word')].filter((e) => e.getClientRects().length);
      r.ok('festive-ui: the HUD\'s status words keep their own colour', words.length === 0 || words.every((e) => !/255, 247, 234|233, 189, 98/.test(getComputedStyle(e).color)), `${words.length} words`);
      // Nothing of the skin is on the screen with the HUD: every HUD control takes its own tap.
      const ctl = [...document.querySelectorAll('.hud button, .hud [role="button"], .touch-layer button, .touch-layer [data-pad], .minimap')].filter((b) => b.getClientRects().length);
      const blocked = [];
      for (const b of ctl) {
        const q = b.getBoundingClientRect();
        const x = q.left + q.width / 2;
        const y = q.top + q.height / 2;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const hit = document.elementFromPoint(x, y);
        if (hit && (/fest-/.test(String(hit.className)) || hit === snowEl())) blocked.push(String(b.className));
      }
      const pseudo = [...document.querySelectorAll('.hud, .hud *')].filter((e) => /svg\+xml/.test(getComputedStyle(e, '::before').backgroundImage + getComputedStyle(e, '::after').backgroundImage)).length;
      r.ok(`festive-ui: nothing of the skin overlaps a HUD control (${size})`, ctl.length > 0 && blocked.length === 0 && pseudo === 0, `${ctl.length} controls, ${blocked.length} covered, ${pseudo} decorations in the HUD`);

      /* ---- Pause ---- */
      sim.pause();
      D.sync(sim);
      await sleep(30);
      const card = sim.menus.screens.pause.querySelector('.pause-card');
      const resume = sim.menus.screens.pause.querySelector('.primary');
      S = U.festiveUiDebug().snow;
      r.ok('festive-ui: the pause card wears it (bulbs along the top, a cranberry Resume) and there is no snow over the flight',
        sim.state === 'paused' && /^url\("data:image\/svg\+xml/.test(getComputedStyle(card, '::before').backgroundImage) && /200, 48, 63/.test(getComputedStyle(resume).backgroundImage) && !snowSeen() && !S.running,
        `state ${sim.state}, seen ${snowSeen()}`);
      const rq = resume.getBoundingClientRect();
      const hit = document.elementFromPoint(rq.left + rq.width / 2, rq.top + rq.height / 2);
      r.ok('festive-ui: Resume takes its tap and is finger-sized (>= 40 px)', (hit === resume || resume.contains(hit)) && rq.height >= 40, `${Math.round(rq.height)} px`);
      const pc = [worstContrast(resume), worstContrast(card.querySelector('h2')), ...[...card.querySelectorAll('.pause-actions button:not(.primary)')].slice(0, 2).map((e) => worstContrast(e))];
      r.ok('festive-ui: contrast AA on the pause card (Resume, the title, the buttons)', pc.every((v) => v >= 4.5), pc.map((v) => `${v.toFixed(2)}:1`).join(' '));
      sim.resume && sim.resume();
      sim.quitToMenu();
      await sleep(30);
      sim.menus.show('main');
      D.sync(sim);
      r.ok('festive-ui: back on the front page the snow is back', sim.state === 'menu' && snowSeen() && U.festiveUiDebug().snow.running);
    }

    /* ---- Contrast on the menus (computed, each on its own glass over a white cloud) ---- */
    say('festive-ui: contrast');
    {
      const low = [];
      let pairs = 0;
      const want = (name, el, pseudo) => {
        if (!el || !el.getClientRects().length) return;
        pairs++;
        const v = worstContrast(el, pseudo);
        if (v < 4.5) low.push(`${name} ${v.toFixed(2)}:1`);
      };
      const s = main();
      want('Fly', s.querySelector('.fly-now strong'));
      want('Fly\'s line', s.querySelector('.fly-now em'));
      want('the board\'s title', s.querySelector('.board-head > span'));
      for (const b of [...s.querySelectorAll('.card-btn')].slice(0, 4)) { want('a row\'s name', b.querySelector('strong')); want('a row\'s line', b.querySelector('em')); want('a row\'s icon', b.querySelector('.card-icon')); }
      want('the picked game', sim.menus.bar.querySelector('.switch-btn.is-on'));
      for (const g of s.querySelectorAll('.main-foot .ghost')) want('a foot button', g);
      sim.menus.show('settings');
      const st = sim.menus.screens.settings;
      want('Settings: the picked tab', st.querySelector('.tab.is-on'));
      want('Settings: a field\'s label', st.querySelector('.tab-body:not([hidden]) .field > span'));
      want('Settings: a tick\'s words', st.querySelector('.tab-body:not([hidden]) .check span'));
      sim.menus.show('missions');
      const ms = sim.menus.screens.missions;
      want('Missions: what a mission teaches', ms.querySelector('.mission-learn'));
      want('Missions: Fly this mission', ms.querySelector('button.primary'));
      want('Missions: the picked chip', ms.querySelector('.cat-chip.is-on'));
      sim.menus.show('hangar');
      await sleep(60);
      const hg = sim.menus.screens.hangar;
      want('Hangar: Fly this', hg.querySelector('.hs-fly'));
      want('Hangar: the picked filter', hg.querySelector('.hs-filter.is-on'));
      want('Hangar: the aircraft\'s name', hg.querySelector('.hs-card h3, .hs-card h2, .hs-name'));
      sim.menus.show('main');
      r.ok('festive-ui: contrast AA on every themed text of the menus (each on its glass, over a white cloud)', pairs >= 18 && low.length === 0, low.join(' | ') || `${pairs} pairs`);
      // Over the scenery itself (no glass): no dimmer than the blue it replaces.
      const gold = rgba(getComputedStyle(main().querySelector('.tagline')).color);
      const greet = rgba(getComputedStyle(main().querySelector('.brand h1'), '::before').color);
      r.ok('festive-ui: the tagline and the greeting, over the scenery, are no dimmer than the blue tagline was', lum(gold) >= lum([88, 198, 255, 1]) && lum(greet) >= lum([88, 198, 255, 1]), `${lum(gold).toFixed(2)} / ${lum(greet).toFixed(2)} against ${lum([88, 198, 255, 1]).toFixed(2)}`);
    }
  } finally {
    window.requestAnimationFrame = realRaf;
    html.classList.toggle('reduce-flashing', before.flash);
    html.classList.toggle('reduce-motion', before.motion);
    D.setToday(null);
    D.setStill(null);
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    sim.menus.show('main');
    set(before.festive);
  }
}
