/**
 * The holidays in the UI (the owner, 2026-12-14: "push christmas, ui should
 * also be xmas"): src/features/festive-ui.js + styles/festive.css + the few
 * lines at the top of index.html. Here, the parts that are pure numbers and
 * pure text: the season rule (the same answer as the world's, every day of the
 * year), the stylesheet staying inside its class and off the HUD's meanings,
 * the palette's contrast, the snow's speed and steadiness, the lazy load.
 * What a player SEES is tests/features/festive-ui.browser.js.
 */
import { readFileSync } from 'node:fs';
import { ART, dataUri } from '../../tools/festive-art.mjs';

let n = 0;
let fails = 0;
const ok = (name, pass, detail = '') => { n++; if (!pass) fails++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`); };
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const html = read('index.html');
const css = read('styles/festive.css');
const mainCss = read('styles/main.css');
const js = read('src/features/festive-ui.js');
const fest = read('src/features/festive.js');
const index = read('src/features/index.js');
const sw = read('sw.js');

/* ---- The season: index.html's early answer is the world's answer ---- */
const rules = fest.slice(fest.indexOf('export const SEASON'), fest.indexOf('function forcedByUrl'))
  .replace(/^export const TREE.*$/m, '').replace(/^const BULB_GAP[\s\S]*?^const BULB_COLOURS.*$/m, '').replace(/export /g, '');
const { decorationsOn } = new Function(`${rules}; return { inSeason, decorationsOn };`)();
const earlySrc = html.slice(html.indexOf('w.__festiveEarly = function'), html.indexOf('try {\n        var saved'));
ok('index.html has the early switch, before the game loads', earlySrc.length > 100 && html.indexOf('__festiveEarly') < html.indexOf("import('./src/main.js')"));
const w = {};
new Function('w', earlySrc)(w);
const early = w.__festiveEarly;
{
  const bad = [];
  let days = 0;
  const saves = [[null, 'auto'], ['{}', 'auto'], ['{"festive":"auto"}', 'auto'], ['{"festive":"on"}', 'on'], ['{"festive":"off"}', 'off'], ['not json', 'auto'], ['null', 'auto']];
  const urls = [['', false], ['?mute=1', false], ['?festive=1', true], ['?mute=1&festive=1', true], ['?festive=10', false], ['?xfestive=1', false]];
  for (let t = new Date(2026, 0, 1, 12); t < new Date(2028, 0, 8); t = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1, 12)) {
    days++;
    for (const [saved, setting] of saves) {
      for (const [search, forced] of urls) {
        const a = early(saved, t, search);
        const b = decorationsOn(setting, t, forced);
        if (a !== b && bad.length < 4) bad.push(`${t.toDateString()} ${saved} ${search}: early ${a}, world ${b}`);
      }
    }
  }
  ok('the early switch and decorationsOn() agree on every day of two years, for every setting and address', bad.length === 0 && days > 730, bad.join(' | ') || `${days} days x ${saves.length} saves x ${urls.length} addresses`);
  const d = (m, day) => new Date(2026, m - 1, day, 12);
  ok('auto: up Dec 1 to Jan 6, down on Nov 30 and Jan 7', early(null, d(12, 1), '') && early(null, d(12, 25), '') && early(null, d(1, 6), '') && !early(null, d(11, 30), '') && !early(null, d(1, 7), ''));
  ok('"Off" in Settings keeps the skin off on Christmas Day; "On" puts it up in July', !early('{"festive":"off"}', d(12, 25), '') && early('{"festive":"on"}', d(7, 1), ''));
}
ok('the early switch reads the game\'s own settings save', /localStorage\.getItem\('islandsim\.settings\.v1'\)/.test(html) && /const SETTINGS_KEY = 'islandsim\.settings\.v1'/.test(read('src/core/storage.js')));
ok('the early switch only adds the class and the stylesheet (same id and file as the module)', /classList\.add\('festive'\)/.test(html) && /l\.id = 'festive-css'; l\.rel = 'stylesheet'; l\.href = 'styles\/festive\.css'/.test(html)
  && /export const CSS_ID = 'festive-css'/.test(js) && /export const CSS_HREF = 'styles\/festive\.css'/.test(js) && /export const CLASS = 'festive'/.test(js));
ok('main.css is not touched by the skin: it never names the class', !/\.festive\b/.test(mainCss) && !/festive\.css/.test(mainCss));
ok('index.html links no holiday stylesheet by itself (only the switch adds it)', !/<link[^>]*festive/.test(html));

/* ---- The module: the world's switch, lazy, one frame loop ---- */
ok('the skin follows decorationsOn() from features/festive.js, and the dev panel\'s button', /import \{ decorationsOn, festiveDebug \} from '\.\/festive\.js'/.test(js) && /return decorationsOn\(setting \|\| 'auto', date, forced\)/.test(js) && /festiveDebug\(\)\.forced/.test(js));
ok('lazy: it arrives with the features, straight after the world\'s decorations', /import '\.\/festive\.js';\n\/\/[^\n]*\nimport '\.\/festive-ui\.js';/.test(index) && !/festive-ui/.test(read('src/main.js')));
ok('sw.js precaches the module and the stylesheet', /'src\/features\/festive-ui\.js',/.test(sw) && /'styles\/festive\.css',/.test(sw));
ok('one requestAnimationFrame call in the whole module, no timers that repeat', (js.match(/requestAnimationFrame\(/g) || []).length === 1 && !/setInterval/.test(js));
ok('the snow asks for frames only while it is falling', /function ask\(\) \{\n  if \(S\.raf \|\| !S\.running\) return;/.test(js) && /function frame\(now\) \{\n  S\.raf = 0;\n  if \(!S\.running\) return;/.test(js));
ok('the snow is behind the front page only', /function snowWanted\(sim\) \{\n  if \(!S\.on \|\| !sim \|\| sim\.state !== 'menu'\) return false;/.test(js) && /m\.current === 'main'/.test(js));
ok('still when Reduced motion is on, or the device asks (Reduce flashing lets it fall: slow flakes are not a flash)', /STILL_CLASSES = Object\.freeze\(\['reduce-motion'\]\)/.test(js) && /prefers-reduced-motion: reduce/.test(js)
  && /classList\.toggle\('reduce-motion'/.test(read('src/main.js')) && /reduce-flashing/.test(read('src/main.js') + read('src/render/flash-safety.js')));
ok('off takes the class, the stylesheet and the canvas away', /else \{\n      dropCss\(\);\n      removeCanvas\(\);\n    \}/.test(js));

/* ---- The stylesheet: inside its class, off the HUD's meanings, nothing that moves ---- */
const bare = css.replace(/\/\*[\s\S]*?\*\//g, '');
{
  const outside = [];
  let rulesN = 0;
  for (const block of bare.split('}')) {
    const sel = block.slice(0, block.indexOf('{')).trim();
    if (!sel) continue;
    for (const s of sel.split(',').map((x) => x.trim()).filter(Boolean)) {
      rulesN++;
      if (!/^html\.festive\b/.test(s) && !/\.fest-snow\b/.test(s)) outside.push(s);
    }
  }
  ok('every rule in festive.css sits under html.festive (or is the snow canvas\'s own)', outside.length === 0 && rulesN > 60, outside.slice(0, 4).join(' | ') || `${rulesN} selectors`);
}
ok('no @media, @keyframes or @import to slip a rule out of the class', !/@(media|keyframes|import|supports)/.test(bare));
ok('flash-safe: nothing in the stylesheet animates', !/animation|transition|@keyframes/.test(bare));
ok('the HUD\'s meanings are untouched: no semantic colour is redefined', !/--(amber|red|good|accent-2|danger|danger-fill|attn|go|text|text-dim|ink-[123])\s*:/.test(bare));
{
  const hud = bare.split('}').map((b) => b.trim()).filter((b) => /\.hud\b|\.hud-/.test(b.slice(0, b.indexOf('{'))));
  const props = hud.map((b) => b.slice(b.indexOf('{') + 1).trim());
  ok('in flight the skin sets two headings\' colour, nothing else', hud.length === 1 && props[0] === 'color: var(--fest-snow);', props.join(' / '));
  ok('...and only on the aircraft name and the objective\'s title (never a warning, a number or a status word)', /html\.festive \.hud \.hud-acname,\s*html\.festive \.hud \.hud-objective-title \{/.test(bare) && !/hud-(warn|alert|word|row|chip|toast|bar)/.test(bare));
}
ok('no cartoon: no emoji, no hats, no faces', !/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(css + js) && !/santa|\bhats?\b|reindeer|antler|\belf\b|snowman/i.test(css + js));
ok('the palette is on .festive for the other lanes', ['--fest-green', '--fest-red', '--fest-gold', '--fest-snow'].every((t) => new RegExp(`html\\.festive \\{[^}]*${t}: #[0-9a-f]{6};`).test(bare)));
{
  const stale = Object.entries(ART).filter(([k, fn]) => !css.includes(`  --fest-art-${k}: ${dataUri(fn())};`)).map(([k]) => k);
  ok('the three drawings in festive.css are what tools/festive-art.mjs draws', stale.length === 0, stale.join(', '));
  ok('the drawings are still pictures: no <animate>, no script', Object.values(ART).every((fn) => !/<animate|<script|<set\b|href=/.test(fn())));
  ok('drawn here, not downloaded: no address in the stylesheet but its own data', !/url\((?!"data:image\/svg\+xml,)/.test(bare));
}

/* ---- Contrast (WCAG 2.x): every text colour of the skin on what it sits on, worst case ---- */
const token = (name) => {
  const m = new RegExp(`${name}: (#[0-9a-f]{6}|rgba?\\([^)]*\\));`).exec(bare);
  return m ? m[1] : null;
};
const rgb = (c) => {
  if (c[0] === '#') return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16), 1];
  const p = c.match(/[\d.]+/g).map(Number);
  return [p[0], p[1], p[2], p[3] == null ? 1 : p[3]];
};
const over = (top, under) => { const [r, g, b, a] = rgb(top); const u = rgb(under); return `rgb(${[r, g, b].map((v, i) => Math.round(v * a + u[i] * (1 - a))).join(', ')})`; };
const lum = (c) => { const [r, g, b] = rgb(c).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };
{
  const T = Object.fromEntries(['--fest-green', '--fest-green-ink', '--fest-red-hi', '--fest-red-deep', '--fest-red-ink', '--fest-gold', '--fest-gold-ink', '--fest-snow', '--fest-glass'].map((k) => [k, token(k)]));
  ok('the palette\'s tokens are all there', Object.values(T).every(Boolean), JSON.stringify(T));
  // The glass over the brightest thing that can be behind it: a white cloud.
  const glass = over(T['--fest-glass'], '#ffffff');
  const hudGlass = over(/--glass-hud: (rgba\([^)]*\))/.exec(mainCss)[1], '#ffffff');
  const pairs = [
    ['gold words on the pine glass (over a white cloud)', T['--fest-gold-ink'], glass, 4.5],
    ['the gold accent (icons, chevrons, mission notes) on the pine glass', T['--fest-gold'], glass, 4.5],
    ['pine-ink on the pine glass', T['--fest-green-ink'], glass, 4.5],
    ['cranberry-ink on the pine glass', T['--fest-red-ink'], glass, 4.5],
    ['warm white on the cranberry button, its light end', T['--fest-snow'], T['--fest-red-hi'], 4.5],
    ['warm white on the cranberry button, its dark end', T['--fest-snow'], T['--fest-red-deep'], 4.5],
    ['warm white on a picked (pine) tab', T['--fest-snow'], T['--fest-green'], 4.5],
    ['dark ink on a gold tile', /--on-accent: (#[0-9a-f]{6})/.exec(bare)[1], T['--fest-gold'], 4.5],
    ['the HUD\'s two warm-white headings on the HUD glass (over a white cloud)', T['--fest-snow'], hudGlass, 4.5],
  ];
  for (const [name, fg, bg, min] of pairs) ok(`contrast AA: ${name}`, ratio(fg, bg) >= min, `${ratio(fg, bg).toFixed(2)}:1 (${fg} on ${bg})`);
  const before = ratio(/--accent: (#[0-9a-f]{6})/.exec(mainCss)[1], hudGlass);
  ok('the HUD headings read better than before, not worse', ratio(T['--fest-snow'], hudGlass) >= before, `${before.toFixed(2)}:1 → ${ratio(T['--fest-snow'], hudGlass).toFixed(2)}:1`);
}

/* ---- The snow, in numbers ---- */
const snowSrc = js.slice(js.indexOf('export const SNOW'), js.indexOf('/** Is the UI skin wanted')).replace(/export /g, '');
const { SNOW, flakeCount, makeFlakes, stepFlakes, flakeX } = new Function(`${snowSrc}; return { SNOW, flakeCount, makeFlakes, stepFlakes, flakeX };`)();
ok('snow: under a hundred flakes on any screen, a few dozen on a phone', flakeCount(3840, 2160) === SNOW.max && SNOW.max <= 100 && flakeCount(390, 844) === SNOW.min && flakeCount(1024, 768) >= 40 && flakeCount(1024, 768) <= 70, `${flakeCount(390, 844)} / ${flakeCount(1024, 768)} / ${flakeCount(1440, 900)} / ${flakeCount(3840, 2160)}`);
{
  const a = makeFlakes(1440, 900);
  const b = makeFlakes(1440, 900);
  ok('snow: the same field every time (no Math.random)', JSON.stringify(a) === JSON.stringify(b) && !/Math\.random/.test(js));
  ok('snow: small (under 2.5 px) and low contrast (never over 0.6)', a.every((f) => f.r >= 0.5 && f.r <= 2.5 && f.a > 0.1 && f.a <= 0.6), `r ${Math.min(...a.map((f) => f.r)).toFixed(2)}–${Math.max(...a.map((f) => f.r)).toFixed(2)}, alpha ${Math.min(...a.map((f) => f.a)).toFixed(2)}–${Math.max(...a.map((f) => f.a)).toFixed(2)}`);
  ok('snow: slow — the fastest flake takes over 20 s to cross an iPad', 768 / Math.max(...a.map((f) => f.fall)) > 20 && SNOW.fallMax <= 40, `${(768 / Math.max(...a.map((f) => f.fall))).toFixed(1)} s`);
  ok('snow: the sway is a drift (under 0.25 Hz, far below 3 flashes a second)', SNOW.swayHz <= 0.25 && SNOW.sway <= 20);
  const start = a.map((f) => ({ ...f }));
  let maxStep = 0;
  let out = 0;
  for (let i = 0; i < 3600; i++) { // two minutes at 30 fps
    const prev = a.map((f) => [flakeX(f), f.y]);
    stepFlakes(a, 1 / 30, 1440, 900);
    a.forEach((f, k) => {
      if (f.y > prev[k][1]) maxStep = Math.max(maxStep, Math.hypot(flakeX(f) - prev[k][0], f.y - prev[k][1]));
      if (f.y > 900 + f.r + 2 || f.x < 0 || f.x > 1440) out++;
    });
  }
  ok('snow: flash-safe — after two minutes every flake has the size and the brightness it started with', a.every((f, k) => f.r === start[k].r && f.a === start[k].a && f.fall === start[k].fall));
  ok('snow: no flake moves more than 1.5 px in a frame', maxStep < 1.5, `${maxStep.toFixed(2)} px`);
  ok('snow: a flake that falls off the bottom comes back at the top, inside the screen', out === 0 && a.some((f, k) => f.y < start[k].y), `${out} out of bounds`);
  const c = makeFlakes(800, 600);
  const y0 = c.map((f) => f.y);
  stepFlakes(c, 30, 800, 600); // half a minute with the tab hidden
  ok('snow: a long gap is not a jump', c.every((f, k) => f.y - y0[k] <= SNOW.fallMax * 0.1 + 1e-9 || f.y < y0[k]));
  ok('snow: at most 30 frames a second, at most 1.5x pixels', SNOW.fps === 30 && SNOW.maxDpr <= 1.5 && /if \(gap < 1000 \/ SNOW\.fps - 1\) return;/.test(js));
}

console.log(`\nfestive-ui: ${n - fails}/${n} passed`);
process.exit(fails ? 1 : 0);
