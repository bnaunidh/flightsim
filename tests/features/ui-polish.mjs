/**
 * Node checks for the deck — the demo polish of the start screen and the HUD
 * (styles/main.css, "The deck — demo polish"). Run from the repo root:
 *
 *   node tests/features/ui-polish.mjs
 *
 * What it proves, from the files alone (no browser):
 *   1. The tokens exist on :root — glass, radius, spacing, motion — and the
 *      polish section uses them rather than new literals.
 *   2. Every transition and animation the section writes is 150–250 ms.
 *   3. html.fx-low turns every backdrop blur under the interface off (a
 *      blanket !important rule) and gives the glass a solid back; main.js
 *      toggles that class at start-up, from Settings and after the Auto
 *      probe, and the renderer still reads `settings.quality` (no feature
 *      moved).
 *   4. Touch: a coarse-pointer rule puts every tappable control at 44 px.
 *   5. Phones: a portrait rule (max-width) and a landscape rule (max-height)
 *      both reshape the start screen.
 *   6. The screen fade is opacity only (nothing a test measures moves) and
 *      is off under Reduce motion.
 *   7. No markup or keybind changed: menus.js still builds the same six
 *      start-screen cards with the same data-act values.
 */
import { readFileSync } from 'node:fs';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const css = read('styles/main.css');
const mainJs = read('src/main.js');
const menusJs = read('src/ui/menus.js');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};

// The banner, not the :root comment that points at it.
const start = css.lastIndexOf('The deck — demo polish (');
ok('the polish section exists, after everything it overrides', start > css.length / 2, `at ${start} of ${css.length}`);
const deck = start >= 0 ? css.slice(start) : '';
const rootBlock = (css.match(/:root \{[\s\S]*?\n\}/) || [''])[0];

/* ---- 1. tokens ---- */
const tokens = ['--glass', '--glass-strong', '--glass-hud', '--glass-solid', '--glass-line', '--glass-hi', '--r-1', '--r-2', '--r-3',
  '--sp-1', '--sp-2', '--sp-3', '--sp-4', '--sp-5', '--sp-6', '--dur-1', '--dur-2', '--dur-3', '--ease'];
const missing = tokens.filter((t) => !new RegExp(`${t.replace(/-/g, '\\-')}:`).test(rootBlock));
ok('every deck token is defined on :root', missing.length === 0, missing.join(', ') || `${tokens.length} tokens`);
ok('the radius scale is 10 / 14 / 20 and the motion scale 150 / 200 / 250 ms',
  /--r-1: 10px/.test(rootBlock) && /--r-2: 14px/.test(rootBlock) && /--r-3: 20px/.test(rootBlock)
  && /--dur-1: 150ms/.test(rootBlock) && /--dur-2: 200ms/.test(rootBlock) && /--dur-3: 250ms/.test(rootBlock));
const literalRadii = [...deck.matchAll(/border-radius:\s*([^;]+);/g)].map((m) => m[1].trim()).filter((v) => !/var\(--r-[0123]\)|999px/.test(v));
ok('the section sets radii from the scale only (999px pills aside)', literalRadii.length === 0, literalRadii.join(', ') || 'all tokens');
const literalDur = [...deck.matchAll(/transition[^;]*;|animation:[^;]*;/g)].map((m) => m[0]).filter((v) => /\d+m?s\b/.test(v) && !/var\(--dur-[123]\)/.test(v));
ok('every transition and animation in the section takes its time from the motion scale', literalDur.length === 0, literalDur.join(' | ') || 'all tokens');

/* ---- 2. 150–250 ms ---- */
const durs = [...rootBlock.matchAll(/--dur-\d: (\d+)ms/g)].map((m) => +m[1]);
ok('the motion scale sits inside 150–250 ms', durs.length === 3 && durs.every((d) => d >= 150 && d <= 250), durs.join(', '));

/* ---- 3. Low quality ---- */
ok('html.fx-low kills every backdrop blur under the interface, with !important',
  /html\.fx-low \.ui-root \*[\s\S]*?backdrop-filter: none !important;[\s\S]*?-webkit-backdrop-filter: none !important;/.test(deck));
ok('…and gives the glass a solid translucent back instead (by swapping the tokens)',
  /html\.fx-low \{[^}]*--glass: var\(--glass-solid\);[^}]*--glass-hud: var\(--glass-solid\);/.test(deck) && /--glass-solid: rgba\(10, 17, 30, 0\.9/.test(rootBlock));
// A plain `html.fx-low .hud-btn { background }` out-ranks .hud-btn.is-on,
// :hover, .hud.is-contrast .hud-panel and .hud.is-touch .hud-bottom — on Low a
// lit button went dark and phones grew a dark bottom bar. Backgrounds under
// fx-low may only come from the tokens or through :where().
{
  const heavy = [];
  for (const m of deck.replace(/^[\s\S]*?\*\//, "").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]*html\.fx-low[^{}]*)\{([^}]*)\}/g)) {
    if (!/(^|[;\s])background(-color)?\s*:/.test(m[2])) continue;
    for (const sel of m[1].split(/,(?![^(]*\))/).map((x) => x.trim()).filter(Boolean)) {
      if (!/^html\.fx-low :where\(/.test(sel) && !/^html\.fx-low \.menu-layer$/.test(sel)) heavy.push(sel);
    }
  }
  ok('Low quality never out-ranks a HUD state rule (no heavy fx-low background selector)', heavy.length === 0, heavy.join(' | '));
}
const fxSites = (mainJs.match(/this\.syncFxTier\(\)/g) || []).length;
ok('main.js toggles html.fx-low at start-up, from Settings and after the Auto probe', fxSites >= 3 && /classList\.toggle\('fx-low', this\.settings\.quality === 'low'\)/.test(mainJs), `${fxSites} call sites`);
ok('the renderer still reads settings.quality as before (the class is a mirror, not a move)', /shadowMap\.enabled = this\.settings\.quality !== 'low'/.test(mainJs));

/* ---- 4. Touch ---- */
const coarse = deck.match(/@media \(pointer: coarse\) \{[\s\S]*?\n\}/);
ok('a coarse-pointer rule puts the tappable controls at 44 px', !!coarse && /min-height: 44px/.test(coarse[0])
  && ['.ghost', 'button.primary', '.tab', '.hud-btn', '.switch-btn', '.card-btn'].every((s) => coarse[0].includes(s)));

/* ---- 5. Phones ---- */
ok('a portrait phone rule (max-width) reshapes the start screen: one column of cards',
  /@media \(max-width: 620px\) \{[\s\S]*?\.screen-main \.main-nav \{ grid-template-columns: 1fr;/.test(deck));
ok('a landscape phone rule (max-height) reshapes it too: two across, the mark gone',
  /@media \(max-height: 460px\) \{[\s\S]*?\.screen-main \.brand-mark \{ display: none; \}[\s\S]*?grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/.test(deck));

/* ---- 6. The screen fade ---- */
const kf = deck.match(/@keyframes screenIn \{([^}]*\}[^}]*)\}/);
ok('the screen fade is opacity only', !!kf && /opacity/.test(kf[1]) && !/transform|translate|scale/.test(kf[1]), kf ? kf[1].trim() : 'no keyframes');
ok('…and off under Reduce motion', /html\.reduce-motion \.menu-layer > \.screen:not\(\[hidden\]\) \{ animation: none; \}/.test(deck));

/* ---- 7. No feature changed ---- */
// The board's rows come from game-ui.js's table (v78): menus.js builds an empty .main-nav, applyGameUi fills it.
const gameUi = read('src/ui/game-ui.js');
const flight = gameUi.slice(gameUi.indexOf('flight: {'), gameUi.indexOf('heli: {'));
const acts = [...flight.matchAll(/\{ to: '([a-z-]+)'/g)].map((m) => m[1]);
ok('the front page keeps every destination, on the board or the one Fly button',
  ['tutorial', 'missions', 'free', 'hangar', 'maps', 'multiplayer', 'more'].every((a) => acts.includes(a))
  && /class="fly-now" data-act="fly-now"/.test(menusJs), acts.join(', '));
ok('the polish is styles only: no new element, class hook or key in menus.js for it', !/fx-low|deck-/.test(menusJs));


/* ---- 8. Clear Air (2026-11-26): the colour roles stay readable, and nothing is under 12 px ---- */
{
  const hex = (name) => { const m = rootBlock.match(new RegExp(`${name.replace(/-/g, '\\-')}: (#[0-9a-f]{6})`, 'i')); return m ? m[1] : null; };
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const L = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a, b) => { const x = L(a), y = L(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  // The HUD glass (rgba(10,17,30,0.8)) over the brightest thing behind it, a cloud.
  const glass = [10, 17, 30].map((c, i) => Math.round(c * 0.8 + [232, 240, 248][i] * 0.2));
  const roles = ['--ink-1', '--ink-2', '--sky-ink', '--go', '--attn', '--danger', '--text-dim', '--red'];
  const low = roles.map((r) => [r, hex(r)]).filter(([, h]) => !h || ratio(rgb(h), glass) < 4.5);
  ok('Clear Air: every text colour role is at least 4.5:1 on the HUD glass over a bright cloud', low.length === 0,
    low.map(([r, h]) => `${r} ${h || 'missing'}`).join(', ') || roles.map((r) => `${r} ${ratio(rgb(hex(r)), glass).toFixed(1)}`).join(' · '));
  ok('Clear Air: text on the sky fill is the dark ink (white on sky would be 1.9:1)', ratio(rgb(hex('--on-sky')), rgb(hex('--sky'))) >= 7);
  const sys = css.slice(css.lastIndexOf('Clear Air — the system layer'));
  const small = [...sys.matchAll(/font-size: (\d+(?:\.\d+)?)px/g)].map((m) => +m[1]).filter((v) => v < 12);
  ok('Clear Air: the system layer sets nothing under 12 px', sys.length > 100 && small.length === 0, small.join(', '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
