/**
 * THE FLIGHT RECORDER AS A PLAYER USES IT (the owner, 2026-12-09: "recordings
 * dont work" … "it doesnt save, nothing plays" … "the replay button after
 * crash does nothing" — with flight-recorder, replay-player and replay-qa all
 * green). Those suites call button.click() and step the clock themselves;
 * this one loads the game as a device loads it, leaves its own frame loop
 * running, and uses real input (CDP mouse, key and touch events at the
 * middle of what is on screen), so a button under something else, a click
 * that goes to a captured pointer, or a replay that only moves when a test
 * steps it, FAILS here.
 *
 *   node tests/features/flight-recorder.playtest.mjs [--url=http://127.0.0.1:8947/] [--only=ipad] [--shots=dir]
 *
 * A Mac in Chrome (1280 x 800, mouse and keys) and an iPad (1024 x 768,
 * fingers only):
 *   - Record (L; on the iPad the ⋯ tray's Record flight, tapped in its
 *     middle), the REC indicator, Stop, the card: Save saves, View plays (the
 *     replay clock runs and frames are drawn), Close gives the flight back;
 *   - Pause → More options → Flight → Recordings with a Saved card still up:
 *     the pause card's buttons answer, Watch plays, Close returns to the list;
 *   - recording at a crash: the card and the crash card are both up, and
 *     "Watch the replay" on the crash card plays the crash;
 *   - (Mac) Mouse flying with the pointer captured: the card and the crash
 *     card get the pointer back.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, mkdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:net';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const arg = (k, d = null) => {
  const a = process.argv.find((x) => x === `--${k}` || x.startsWith(`--${k}=`));
  if (!a) return d;
  return a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (s) => console.error(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}${detail !== '' ? ` — ${detail}` : ''}`);
  return !!pass;
};

/* ---- one headless Chrome, in one of the Mac's shared slots ---------------- */
const SLOT_DIR = '/tmp/ifs-chrome-slots';
function slotCount() {
  try {
    const b = JSON.parse(readFileSync(join(ROOT, '.claude', 'devtools', 'chrome-boost.json'), 'utf8'));
    if (Date.now() < b.until) return Number(b.slots) || 2;
  } catch (e) { /* no boost */ }
  return Number(process.env.IFS_CHROME_SLOTS || 2);
}
let slot = null;
async function acquireSlot() {
  mkdirSync(SLOT_DIR, { recursive: true });
  let said = false;
  for (;;) {
    for (let i = 0; i < slotCount(); i++) {
      const d = `${SLOT_DIR}/slot${i}`;
      try { mkdirSync(d); writeFileSync(`${d}/pid`, String(process.pid)); return d; } catch (e) { /* held */ }
      try {
        process.kill(Number(readFileSync(`${d}/pid`, 'utf8')), 0);
      } catch (e) {
        try { if (Date.now() - statSync(d).mtimeMs > 5000) rmSync(d, { recursive: true, force: true }); } catch (e2) { /* raced */ }
      }
    }
    if (!said) { log('all browser slots busy; waiting'); said = true; }
    await sleep(1500);
  }
}
const children = [];
const cleanup = () => {
  for (const c of children) { try { c.kill(); } catch (e) { /* gone */ } }
  if (slot) { try { rmSync(slot, { recursive: true, force: true }); } catch (e) { /* gone */ } slot = null; }
};
process.on('exit', cleanup);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { cleanup(); process.exit(1); });

async function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
    s.on('error', rej);
  });
}
async function serve() {
  if (arg('url')) return arg('url');
  const port = await freePort();
  const child = spawn('python3', [join(ROOT, 'tools', 'lan-server.py'), String(port), '--local'], { stdio: 'ignore' });
  children.push(child);
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(url)).ok) return url; } catch (e) { /* not yet */ }
    await sleep(100);
  }
  throw new Error(`could not serve the game on ${url}`);
}

let chrome = null;
async function launch() {
  if (chrome) return chrome;
  const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  slot = await acquireSlot();
  const dir = mkdtempSync(join(tmpdir(), 'ifs-flight-recorder-chrome-'));
  const proc = spawn(CHROME, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check',
    '--disable-extensions', '--disable-sync', '--mute-audio', '--enable-unsafe-swiftshader', '--window-size=1280,800',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank',
  ], { stdio: 'ignore' });
  children.push(proc);
  process.on('exit', () => { try { rmSync(dir, { recursive: true, force: true }); } catch (e) { /* busy */ } });
  const portFile = join(dir, 'DevToolsActivePort');
  for (let i = 0; i < 200 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) throw new Error('Chrome did not start');
  chrome = { proc, dir, port: readFileSync(portFile, 'utf8').split('\n')[0].trim() };
  return chrome;
}

/** A tab that is a `device` (width, height, touch) from before the page loads. */
async function openDevice(url, device, timeoutS = 240) {
  const c = await launch();
  const target = await (await fetch(`http://127.0.0.1:${c.port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const waiting = new Map();
  const logs = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) {
      const { res, rej } = waiting.get(m.id);
      waiting.delete(m.id);
      if (m.error) rej(new Error(m.error.message)); else res(m.result);
    } else if (m.method === 'Runtime.exceptionThrown') logs.push(`[exception] ${m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text}`.slice(0, 500));
    else if (m.method === 'Runtime.consoleAPICalled' && /error/.test(m.params.type)) logs.push(`[${m.params.type}] ${m.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`.slice(0, 400));
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id;
    waiting.set(n, { res, rej });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const raw = async (expression, ms = timeoutS * 1000) => {
    const r = await Promise.race([
      send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }),
      sleep(ms).then(() => { throw new Error(`${device.name}: timed out after ${ms / 1000} s`); }),
    ]);
    if (r.exceptionDetails) throw new Error(`${device.name}: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  };
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: device.w, height: device.h, deviceScaleFactor: 1, mobile: !!device.touch });
  if (device.touch) {
    await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    // The class's iPads: Safari's user agent (the engine here is still Chrome's).
    await send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1', platform: 'MacIntel' });
  }
  // ?dev=1: no service worker, so the page does not reload itself under the test.
  await send('Page.navigate', { url: `${url.replace(/\/?$/, '/')}index.html?dev=1` });
  let origin = null;
  let since = 0;
  for (const tEnd = Date.now() + timeoutS * 1000; ;) {
    const st = await raw(`JSON.stringify([!!window.__sim, performance.timeOrigin, document.readyState])`, 5000).catch(() => null);
    const [has, o, rs] = st ? JSON.parse(st) : [false, null, ''];
    if (has && rs === 'complete' && o === origin) {
      if (Date.now() - since > 2000) break;
    } else { origin = has ? o : null; since = Date.now(); }
    if (Date.now() > tEnd) throw new Error(`${device.name}: the game never settled\n${logs.join('\n')}`);
    await sleep(300);
  }
  return {
    logs,
    send,
    eval: (body, secs = timeoutS) => raw(`(async () => { const sim = window.__sim; ${body}\n})()`, secs * 1000),
    /** A real finger (touchStart, touchEnd) or a real mouse click at CSS pixel (x, y): Chrome decides what is under it. */
    async tap(x, y) {
      if (device.touch) {
        await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, radiusX: 8, radiusY: 8, force: 1 }] });
        await sleep(40);
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
      }
      await sleep(60);
    },
    /** A real key, down and up. */
    async key(code) {
      const key = code.startsWith('Key') ? code.slice(3).toLowerCase() : code;
      const vk = code.startsWith('Key') ? code.charCodeAt(3) : code === 'Escape' ? 27 : 0;
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code, key, windowsVirtualKeyCode: vk });
      await sleep(50);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key, windowsVirtualKeyCode: vk });
      await sleep(60);
    },
    /** Fingers down / moved / up: `points` [{ x, y, id }] (CSS px), Chrome turns them into pointer events. */
    async touch(type, points) {
      await send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p) => ({ x: p.x, y: p.y, id: p.id ?? 0, radiusX: 8, radiusY: 8, force: 1 })) });
      await sleep(30);
    },
    async snap(file) {
      const { data } = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(file, Buffer.from(data, 'base64'));
      return file;
    },
    async close() {
      await fetch(`http://127.0.0.1:${c.port}/json/close/${target.id}`).catch(() => {});
      try { ws.close(); } catch (e) { /* closed */ }
    },
  };
}

/* ---- inside the page ------------------------------------------------------ */
/** window.__rt: what is on screen where, and what the recorder and the replay say. */
const HELP = `
  const FR = await import('./src/features/flight-recorder.js');
  const BU = await import('./src/features/breakup.js');
  await FR.recorderDebug().loadUi();
  const shown = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  window.__rt = {
    /** The first visible match (whose text matches \`text\`), the middle of it, and whether a press there reaches it. */
    at(sel, text) {
      const re = text ? new RegExp(text, 'i') : null;
      const e = [...document.querySelectorAll(sel)].find((x) => shown(x) && (!re || re.test(x.textContent)));
      if (!e) return null;
      e.scrollIntoView({ block: 'nearest' });
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      const top = document.elementFromPoint(x, y);
      return { x, y, hit: !!top && (top === e || e.contains(top)), under: top ? (top.tagName + '.' + String(top.className && top.className.baseVal !== undefined ? top.className.baseVal : top.className)).slice(0, 60) : 'nothing', text: e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 40) };
    },
    /** Every visible button under \`sel\` that a press in its middle would NOT reach. */
    covered(sel) {
      return [...document.querySelectorAll(sel)].filter(shown).map((e) => {
        const r = e.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return top === e || e.contains(top) ? null : e.textContent.replace(/\\s+/g, ' ').trim().slice(0, 24) + ' under ' + (top ? top.tagName + '.' + String(top.className).slice(0, 30) : 'nothing');
      }).filter(Boolean);
    },
    state() {
      const d = FR.recorderDebug();
      const u = d.ui();
      const b = BU.breakupDebug();
      const sheet = document.querySelector('[data-pause-sheet]');
      return {
        state: sim.state, menu: sim.menus.current, on: d.on, t: d.t, n: d.n,
        card: u && u.card ? { shown: u.card.shown, head: u.card.head, saved: u.card.saved, modal: u.card.modal, above: u.card.above } : null,
        saved: u ? u.stats.saves : 0, list: document.querySelectorAll('[data-pause-item="recordings"] [data-rec-id]').length,
        replay: b.replay ? { flight: b.replay.flight, t: b.replay.t, paused: b.replay.paused } : null,
        replayClass: document.documentElement.classList.contains('is-replaying'),
        drawn: sim.framesDrawn || 0, sheet: !!sheet && shown(sheet), crashed: !!(sim.aircraft && sim.aircraft.crashed),
        locked: !!document.pointerLockElement, hud: !!(sim.hud && sim.hud.root && shown(sim.hud.root.querySelector('.hud-buttons'))),
      };
    },
  };
  sim.autoPauseOnHide = false;
  await FR.recorderDebug().ui().clearAll();
  return { touch: !!sim.touch, hidden: document.hidden };
`;
const FLY = (airborne = true) => `
  if (sim.state !== 'menu') sim.quitToMenu();
  await sim.startMode('free', { loadingScreen: false, airborne: ${airborne}, aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90 });
  return sim.state;
`;
/** Hold her nose at the ground from 70 m until she hits: the live game does the rest (the crash, the wreck's shot, the crash card). */
const DIVE = `
  const THREE = await import('./src/vendor/three.module.js');
  const T = await import('./src/world/terrain.js');
  const ac = sim.aircraft;
  ac.pos.y = Math.max(0, T.heightAt(ac.pos.x, ac.pos.z)) + 70;
  const e = new THREE.Euler(-0.9, 0, 0, 'YXZ');
  const iv = setInterval(() => {
    if (sim.aircraft !== ac || ac.crashed || sim.state !== 'flying') return clearInterval(iv);
    ac.quat.setFromEuler(e);
    ac.vel.set(0, -45, -40);
  }, 8);
  return 1;
`;

const DEVICES = [
  { name: 'Mac, Chrome (mouse and keys)', w: 1280, h: 800, touch: false },
  { name: 'iPad (fingers)', w: 1024, h: 768, touch: true },
].filter((d) => !arg('only') || d.name.toLowerCase().includes(String(arg('only')).toLowerCase()));

const url = await serve();
for (const device of DEVICES) {
  const N = device.name;
  log(N);
  const page = await openDevice(url, device);
  const st = () => page.eval('return window.__rt.state();', 20);
  const until = async (fn, ms = 6000) => {
    for (const end = Date.now() + ms; ;) {
      const s = await st();
      if (fn(s) || Date.now() > end) return s;
      await sleep(150);
    }
  };
  /** Press the middle of what is on screen, as a finger or a mouse does. Returns what was there. */
  const press = async (sel, text = '') => {
    const a = await page.eval(`return window.__rt.at(${JSON.stringify(sel)}, ${JSON.stringify(text)});`, 20);
    if (a) await page.tap(a.x, a.y);
    return a;
  };
  const said = (a) => (a ? `${a.text} — a press in its middle lands on ${a.hit ? 'it' : a.under}` : 'not on screen');
  /** Is the replay playing: its clock runs and the picture is drawn. */
  const playing = async () => {
    const a = await until((s) => !!s.replay, 4000);
    await sleep(1200);
    const b = await st();
    return { ok: !!(a.replay && b.replay && b.replay.t > a.replay.t + 0.3 && b.drawn > a.drawn + 5), a, b, why: `clock ${a.replay ? a.replay.t.toFixed(2) : '-'} → ${b.replay ? b.replay.t.toFixed(2) : '-'} s, ${b.drawn - a.drawn} frames drawn` };
  };
  const closeReplay = async () => {
    if (device.touch) await press('[data-replay="close"]');
    else await page.key('Escape');
    return until((s) => !s.replay && !s.replayClass, 4000);
  };
  const record = async () => {
    if (device.touch) {
      await press('.hud-buttons button[aria-label="More controls"], .hud-buttons button[title="More controls"], .hud-buttons button[title="More"]');
      await sleep(350);
      const a = await press('[data-flight-record]');
      return { a, s: await until((s) => s.on, 2500) };
    }
    await page.key('KeyL');
    return { a: null, s: await until((s) => s.on, 2500) };
  };
  const stop = async () => {
    if (device.touch) await press('[data-flight-rec]');
    else await page.key('KeyL');
    return until((s) => !s.on && s.card && s.card.shown, 5000);
  };
  const toCrashCard = async () => {
    await page.eval(DIVE, 30);
    return until((s) => s.state === 'debrief' && s.menu === 'debrief', 60000);
  };
  try {
    const h = await page.eval(HELP, 120);
    ok(`${N}: loaded as that device, the game's own frame loop running`, h.touch === device.touch && !h.hidden, JSON.stringify(h));

    /* ---- record, stop, save, view (on the runway: an iPad's START pad is on screen there) ---- */
    await page.eval(FLY(false), 180);
    await sleep(1500);
    let r = await record();
    ok(`${N}: ${device.touch ? 'the ⋯ tray\'s Record flight, tapped in its middle,' : 'L'} starts a recording`, r.s.on, device.touch ? said(r.a) : JSON.stringify(r.s));
    if (!r.s.on) await page.eval('const FR = await import("./src/features/flight-recorder.js"); return FR.recorderDebug().start();', 20);
    await sleep(2600);
    let s = await stop();
    ok(`${N}: ${device.touch ? 'a tap on the REC button' : 'L again'} stops it and the card comes up`, !s.on && s.card && s.card.shown && /Recording stopped/.test(s.card.head), JSON.stringify(s.card));
    let a = await press('[data-rec-card] [data-rec="save"]');
    s = await until((x) => x.card && x.card.saved != null, 4000);
    ok(`${N}: Save saves it (the card says Saved)`, s.card && s.card.saved != null && s.saved === 1, `${said(a)}; ${JSON.stringify(s.card)}`);
    a = await press('[data-rec-card] [data-rec="view"]');
    let p = await playing();
    ok(`${N}: View plays it: the replay's clock runs and the picture is drawn`, p.ok && p.b.replay.flight, `${said(a)}; ${p.why}`);
    s = await closeReplay();
    ok(`${N}: closing it gives the flight back, with the card`, s.state === 'flying' && !s.replay && s.card && s.card.shown && s.hud, JSON.stringify(s));

    /* ---- Pause → More options → Flight → Recordings, the Saved card still up ---- */
    if (device.touch) await press('.hud-buttons button[aria-label^="Pause"], .hud-buttons button[title^="Pause"]');
    else await page.key('Escape');
    s = await until((x) => x.state === 'paused' && x.menu === 'pause', 4000);
    await sleep(500);
    const cov = await page.eval('return window.__rt.covered(\'[data-screen="pause"] [data-pause-card] button\');', 20);
    a = await press('[data-pause-more]');
    s = await until((x) => x.sheet, 3000);
    ok(`${N}: paused with a Saved card up, "More options" answers (the card had told you to go there)`, s.sheet && cov.length === 0, `${said(a)}; covered: ${cov.join(' | ') || 'none'}`);
    if (!s.sheet) await page.eval('if (window.__sim.state === "paused") { const m = await import("./src/features/flight-recorder.js"); m.recorderDebug().ui().closeCard(); window.__sim.menus.openPauseSheet("flight"); } return 1;', 20);
    if (await page.eval('return !window.__rt.at(\'[data-pause-item="recordings"] [data-rec="watch"]\');', 20)) await press('[data-ptab="flight"]');
    s = await until((x) => x.list > 0, 4000);
    ok(`${N}: Recordings lists the saved flight`, s.list === 1, `${s.list} rows`);
    a = await press('[data-pause-item="recordings"] [data-rec="watch"]');
    p = await playing();
    ok(`${N}: Watch plays it`, p.ok && p.b.replay.flight, `${said(a)}; ${p.why}`);
    s = await closeReplay();
    ok(`${N}: closing it comes back to the list`, s.state === 'paused' && s.menu === 'pause' && s.sheet, JSON.stringify(s));
    await page.eval('window.__sim.menus.closePauseSheet(); window.__sim.resume(); return 1;', 20);

    /* ---- recording at a crash: the card and the crash card ---- */
    await page.eval(FLY(), 180);
    await sleep(1200);
    r = await record();
    if (!r.s.on) await page.eval('const FR = await import("./src/features/flight-recorder.js"); return FR.recorderDebug().start();', 20);
    await sleep(1600);
    s = await toCrashCard();
    s = await until((x) => x.card && x.card.shown, 4000);
    await sleep(400);
    const under = await page.eval('return window.__rt.covered(\'[data-screen="debrief"] button\');', 20);
    ok(`${N}: recording at a crash: the crash card and the recorder's card are both up, and no crash-card button is under the recorder's`, s.state === 'debrief' && s.card && s.card.shown && under.length === 0, `${JSON.stringify(s.card)}; covered: ${under.join(' | ') || 'none'}`);
    if (arg('shots')) await page.snap(join(String(arg('shots')), `crash-card-${device.touch ? 'ipad' : 'mac'}.png`));
    a = await press('[data-screen="debrief"] [data-actions] button', 'Watch the replay');
    p = await playing();
    ok(`${N}: "Watch the replay" on the crash card plays the crash, with the recorder's card still to answer`, p.ok && !p.b.replay.flight, `${said(a)}; ${p.why}`);
    s = await closeReplay();
    s = await until((x) => x.menu === 'debrief' && x.card && x.card.shown, 4000);
    ok(`${N}: ...and afterwards the crash card and the recorder's card are back`, s.state === 'debrief' && s.menu === 'debrief' && s.card && s.card.shown, JSON.stringify(s));
    a = await press('[data-rec-card] [data-rec="save"]');
    s = await until((x) => x.card && x.card.saved != null, 4000);
    ok(`${N}: Save on that card saves the flight that ended in the crash`, s.card && s.card.saved != null && s.saved === 2, `${said(a)}; ${JSON.stringify(s.card)}`);
    a = await press('[data-screen="debrief"] [data-actions] button', 'Reset on the runway');
    s = await until((x) => x.state === 'flying' && !x.card, 6000);
    ok(`${N}: "Reset on the runway" under a Saved card answers, and the card has gone`, s.state === 'flying' && !s.card, `${said(a)}; ${JSON.stringify(s)}`);

    /* ---- a crash, then straight back to the runway: the card is not lost ---- */
    await page.eval(FLY(), 180);
    await sleep(1200);
    r = await record();
    if (!r.s.on) await page.eval('const FR = await import("./src/features/flight-recorder.js"); return FR.recorderDebug().start();', 20);
    await sleep(1600);
    await page.eval(DIVE, 30);
    await until((x) => x.crashed, 20000);
    // Back to the runway inside the wait for the crash card (the tray's and the pause card's "Restart").
    await page.eval('window.__sim.hudAction("restart"); return 1;', 60);
    s = await until((x) => x.state === 'flying' && !x.crashed && x.card && x.card.shown, 8000);
    ok(`${N}: crashed while recording, then Restart before the crash card: the recording's card is offered in the new flight`, s.state === 'flying' && s.card && s.card.shown, JSON.stringify(s));
    await page.eval('const FR = await import("./src/features/flight-recorder.js"); FR.recorderDebug().ui().closeCard(); return 1;', 20);

    /* ---- Mouse flying: the pointer is captured (no cursor, every click the canvas's) ---- */
    if (!device.touch) {
      await page.eval('window.__sim.applySetting("mouseFlying", true); return 1;', 20);
      await page.eval(FLY(), 180);
      await sleep(1200);
      await page.send('Page.bringToFront').catch(() => {});
      await page.tap(260, 430); // a click on the sky captures the pointer
      s = await until((x) => x.locked, 2500);
      if (!s.locked) ok(`${N}: Mouse flying: (this browser would not capture the pointer; nothing to check)`, true);
      else {
        await page.key('KeyL');
        await sleep(2200);
        await page.key('KeyL');
        s = await until((x) => x.card && x.card.shown && !x.locked, 4000);
        ok(`${N}: Mouse flying, pointer captured: the recorder's card gets the pointer back`, s.card && s.card.shown && !s.locked, JSON.stringify(s));
        a = await press('[data-rec-card] [data-rec="save"]');
        s = await until((x) => x.card && x.card.saved != null, 3000);
        ok(`${N}: ...so Save can be clicked`, !!(s.card && s.card.saved != null), `${said(a)}; ${JSON.stringify(s.card)}`);
        await page.eval('const FR = await import("./src/features/flight-recorder.js"); FR.recorderDebug().ui().closeCard(); return 1;', 20);
        await page.tap(260, 430);
        s = await until((x) => x.locked, 2500);
        s = await toCrashCard();
        await sleep(300);
        s = await st();
        ok(`${N}: Mouse flying, pointer captured at a crash: the crash card gets the pointer back`, s.menu === 'debrief' && !s.locked, JSON.stringify(s));
        a = await press('[data-screen="debrief"] [data-actions] button', 'Watch the replay');
        p = await playing();
        ok(`${N}: ...so "Watch the replay" can be clicked, and plays`, p.ok, `${said(a)}; ${p.why}`);
        await closeReplay();
      }
      await page.eval('window.__sim.applySetting("mouseFlying", false); if (document.pointerLockElement) document.exitPointerLock(); return 1;', 20);
    }

    const errs = page.logs.filter((l) => /\[(error|exception)\]/.test(l));
    ok(`${N}: no errors in the console`, errs.length === 0, errs.slice(0, 3).join(' | ') || 'none');
  } catch (e) {
    ok(`${N}: the run finished`, false, String((e && e.message) || e).slice(0, 300));
  } finally {
    await page.close();
  }
}
console.log(`\n${passed}/${passed + failed} passed`);
cleanup();
process.exit(failed ? 1 : 0);
