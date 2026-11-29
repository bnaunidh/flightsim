/**
 * DEMOS (devmode/), the static side: a normal player loads none of it.
 *
 *   node tests/features/demos.mjs
 *
 *   - nothing in the first load's static graph (src/main.js down) is in
 *     devmode/, and the only way in is the door's dynamic import;
 *   - the door is in the features bundle and does nothing without the flag;
 *   - the service worker precaches devmode/index.html (the page works offline)
 *     and nothing in devmode/demos/, and serves /devmode/ as that page;
 *   - the passcode is not in any file, only the hash the game's codeHash makes;
 *   - the existing Dev door is untouched (DEV_CODE_HASH still its own);
 *   - no demo registers a key action (touch-coverage has nothing new to map:
 *     every spectator key has a button on its card, which demos.browser.js checks).
 */
import { readFileSync, readdirSync } from 'node:fs';
import { resolve, dirname, relative, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const src = (p) => readFileSync(resolve(ROOT, p), 'utf8');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

const IMPORT_RE = /(?:^|\n)\s*(?:import|export)\s+(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/g;
function staticGraph(entry) {
  const nodes = new Set();
  const walk = (file) => {
    const rel = relative(ROOT, file);
    if (nodes.has(rel)) return;
    let text = '';
    try { text = readFileSync(file, 'utf8'); } catch { return; }
    nodes.add(rel);
    const re = new RegExp(IMPORT_RE.source, 'g');
    let m;
    while ((m = re.exec(text))) if (m[1].startsWith('.')) walk(resolve(dirname(file), m[1]));
  };
  walk(resolve(ROOT, entry));
  return nodes;
}

const first = staticGraph('src/main.js');
ok('demos: nothing from devmode/ in the first load', ![...first].some((f) => f.startsWith('devmode/')));
ok('demos: the door is not in the first load either (it comes with the features)', !first.has('src/features/demos-door.js'));
const features = staticGraph('src/features/index.js');
ok('demos: the door is in the features bundle', features.has('src/features/demos-door.js'));
ok('demos: no file of the features bundle imports devmode/ statically', ![...features].some((f) => f.startsWith('devmode/')));

const door = src('src/features/demos-door.js');
ok('demos: the door fetches the demos only with ifs-demos=1, by a dynamic import', /localStorage\.getItem\(DEMOS_FLAG\) === '1'/.test(door) && /import\('\.\.\/\.\.\/devmode\/demos\/index\.js'\)/.test(door) && /demosOn\(\)\) openDemos\(sim\)/.test(door));
ok('demos: the door is small (under 1 KB)', door.length < 1024, `${door.length} B`);

const sw = src('sw.js');
const pre = sw.slice(sw.indexOf('const PRECACHE = ['), sw.indexOf('];', sw.indexOf('const PRECACHE = [')));
ok('demos: sw.js precaches devmode/index.html and the door', /'devmode\/index\.html',/.test(pre) && /'src\/features\/demos-door\.js',/.test(pre));
ok('demos: sw.js precaches nothing of devmode/demos/', !/devmode\/demos\//.test(pre));
ok('demos: sw.js serves /devmode/ offline as its own page, not the game', /\\\/devmode\\\/\?\$\/\.test\(url\.pathname\)[\s\S]{0,120}cache\.match\('devmode\/index\.html'\)/.test(sw));

const page = src('devmode/index.html');
const all = [page, door, ...readdirSync(join(ROOT, 'devmode/demos')).filter((f) => f.endsWith('.js')).map((f) => src(`devmode/demos/${f}`))];
ok('demos: the passcode is written nowhere — only its hash', !all.some((t) => /\b3232\b/.test(t)) && /const DEMOS_HASH = '[0-9a-f]{64}';/.test(page));
const { codeHash, DEV_CODE_HASH } = await import(resolve(ROOT, 'src/game/progression.js'));
const want = page.match(/const DEMOS_HASH = '([0-9a-f]{64})';/)[1];
ok('demos: the hash is the game\'s own codeHash of the passcode', (await codeHash('3232')) === want);
ok('demos: the Dev door is another word (its passcode unchanged, not 3232)', DEV_CODE_HASH !== want);
ok('demos: the page says it is a convenience gate, not security', /convenience gate, not security/.test(page));

const demoSrc = all.slice(2).join('\n');
ok('demos: no demo registers a key action (nothing for touch-coverage to map)', !/registerActions|actions:\s*\{/.test(demoSrc));
ok('demos: the demos never play a sound', !/audio\.(alerts|play|speak)|new Audio\(|\.speak\(/.test(demoSrc));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
