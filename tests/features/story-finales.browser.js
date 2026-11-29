/**
 * STORY FINALES ON THE PLAYER'S PATH — every chapter's ending, the way a
 * player reaches it. Run with the page opened as `?lazyfeatures=1&mute=1`, so
 * a driven browser takes the player's path (the features after the menu, the
 * second bundle on the menu), as the owner's game does:
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?lazyfeatures=1&mute=1' ./tests/features/story-finales.browser.js check "" 1
 *
 * Why (2026-11-28, the owner, at the end of chapter 3: "so now the planes
 * frozen"): the chapter tests fly each chapter and pass, but chapter 3's apron
 * scene showed none of its own lines — the flight's queued radio was still
 * being read out, and the scene dropped its lines when its time ran out. The
 * player sat behind the bars with the aeroplane held. Here, for chapters 1-6:
 *
 *   - the chapter starts from the front page: the Story card, the hub's
 *     Continue, the briefing's GO (DOM clicks on the real buttons);
 *   - its beats are completed (runner.complete(): the chapter tests fly the
 *     objectives; this file is about the ending), with radio queued on the
 *     way, as a real flight leaves it;
 *   - the finale: the cutscene starts, its camera rail MOVES the camera, EVERY
 *     line of the scene is shown (none dropped), the stale radio is not read
 *     over it, it ends by itself ('ended', not aborted), the aeroplane is let go;
 *   - the debrief card is on screen, centred, with the chapter's title, the
 *     credits line, and its three buttons; nothing went to console.error;
 *   - the Skip key ends a finale at once and still lands on the debrief.
 *
 * It puts the player's own story save back afterwards.
 */
export const id = 'story-finales';

const KEY = 'islandsim.story.v1';
const CH = ['ch01-the-glint', 'ch02-fire-line', 'ch03-range-control', 'ch04-low-water', 'ch05-the-bridge', 'ch06-mayday'];

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 20000, every = 40) {
  const t = performance.now();
  while (performance.now() - t < ms) {
    try {
      if (fn()) return true;
    } catch (e) {
      /* keep waiting */
    }
    await tick(every);
  }
  return false;
}
function visible(el) {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return r.width > 2 && r.height > 2 && !el.closest('[hidden]') && getComputedStyle(el).visibility !== 'hidden';
}
function clickEl(sel, root = document) {
  const el = [...root.querySelectorAll(sel)].find(visible);
  if (!el) return false;
  el.click();
  return true;
}

/** The `line:` beats of the playCutscene whose id is `sceneId`, from the chapter's own file. */
const SRC = {};
async function sceneLinesFromSource(chId, sceneId) {
  const url = new URL(`../../src/story/${chId}.js`, import.meta.url);
  const text = SRC[chId] || (SRC[chId] = await (await fetch(url)).text());
  const at = text.indexOf(`id: '${sceneId}'`);
  if (at < 0) return [];
  const b = text.indexOf('beats: [', at);
  const end = text.indexOf('\n    ],', b);
  if (b < 0 || end < 0) return [];
  return [...text.slice(b, end).matchAll(/line: '([a-z0-9-]+)'/g)].map((m) => m[1]);
}

function saveFor(i, base) {
  const chapters = {};
  for (let k = 0; k < i; k++) chapters[CH[k]] = { done: true, medal: 'silver', score: 70, bestTime: 300, style: [] };
  return {
    ...base,
    v: 1,
    difficulty: 'pilot',
    chapter: CH[i],
    beat: null,
    step: 0,
    checkpoint: null,
    pose: null,
    beatState: null,
    flags: { ...(base.flags || {}), files: [], secrets: [], seat_ch5: null, skipCinematics: false, knowsFlying: true, firstSeen: 1 },
    chapters,
    savedAt: Date.now() - 60000,
  };
}

async function playFinale(sim, r, i, { skip = false, retry = false } = {}) {
  const Dir = await import('../../src/story/director.js');
  const Cin = await import('../../src/story/cinema.js');
  const S = () => sim.story.state;
  const C = () => sim.story.cinema;
  const tag = `finale ${i + 1}${retry ? ' (paused, Retry)' : ''}`;
  const errors = [];
  const origErr = console.error;
  console.error = (...a) => {
    errors.push(a.map((x) => (x && x.stack) || String(x)).join(' ').slice(0, 300));
    origErr.apply(console, a);
  };
  try {
    localStorage.setItem(KEY, JSON.stringify(saveFor(i, {})));
    Dir.reloadSave();
    if (sim.state !== 'menu') sim.quitToMenu();
    sim.menus.show('main');
    await tick(60);
    // The front page → the Story card → Continue → the briefing → GO.
    r.ok(`${tag}: the Story card is on the front page`, clickEl('[data-act="story"]'));
    await tick(60);
    r.ok(`${tag}: the hub offers Continue`, await until(() => clickEl('[data-story="continue"]'), 4000));
    const briefed = await until(() => clickEl('[data-go]'), 20000);
    r.ok(`${tag}: the briefing came up and GO started it`, briefed);
    const playing = await until(() => S().phase === 'playing' && (sim.state === 'flying') && S().chapter === CH[i], 60000);
    r.ok(`${tag}: chapter ${i + 1} is being played`, playing, JSON.stringify({ phase: S().phase, state: sim.state, ch: S().chapter }));
    if (!playing) return;
    // Every beat done (the chapter tests fly them), with radio queued on the way, as a real flight leaves it.
    let guard = 0;
    for (;;) {
      if (++guard > 8) break;
      const beat = S().beat;
      const n = (sim.story.director.beats || []).length;
      const last = S().beatIndex === n - 1;
      if (last) {
        // The approach calls a real flight has still queued when it lands.
        Cin.say('c3-aurora-3');
        Cin.say('c3-aurora-2');
        sim.step(1.5);
      }
      sim.runner.complete();
      if (last) break;
      await until(() => (S().phase === 'playing' && S().beat !== beat) || S().phase === 'cutscene' || S().phase === 'debrief', 60000);
      sim.step(0.2);
    }
    // The finale: the scene starts.
    let started = false;
    const seen = [];
    let lines = null;
    let hadCamera = false;
    let cam0 = null;
    let camMoved = 0;
    let sceneSteps = 0;
    let longest = 0;
    let camSeen = false;
    let staleOver = false;
    Cin.clearLog();
    const t0 = performance.now();
    for (let k = 0; k < 900 && performance.now() - t0 < 120000; k++) {
      const c = C();
      if (c.cutscene) {
        if (c.cutscene !== started) {
          started = c.cutscene;
          seen.push(c.cutscene);
          lines = lines || [];
          // The scene's own lines, read from the chapter's source (so this test needs nothing new in the game to see them).
          for (const l of await sceneLinesFromSource(CH[i], c.cutscene)) lines.push(l);
          cam0 = sim.camera.position.clone();
          camSeen = false;
          sceneSteps = 0;
        }
        sceneSteps++;
        longest = Math.max(longest, sceneSteps);
        // The rail owns the camera when the story's camera hook says so (a scene with no rail leaves the game's).
        const Ext = await import('../../src/game/extensions.js');
        if (!camSeen) camSeen = Ext.extCamera(sim, 0) === true;
        hadCamera = hadCamera || camSeen;
        if (cam0) camMoved = Math.max(camMoved, sim.camera.position.distanceTo(cam0));
        if (/^c3-aurora-/.test(c.line || '') && sceneSteps > 5) staleOver = true;
        if (retry && longest === 20) {
          // Paused in the middle of the finale: the chapter is complete, so the
          // pause menu has no Retry from checkpoint, and the retry (the fail
          // card's, a stale button) does not restart the landing under the scene.
          sim.pause();
          await tick(30);
          const btn = document.querySelector('[data-sz-pause] [data-pact="retry"]');
          r.ok(`${tag}: the pause menu offers no Retry from checkpoint during the finale`, sim.state === 'paused' && !!btn && !visible(btn), `state ${sim.state}, retry ${btn ? (visible(btn) ? 'shown' : 'hidden') : 'missing'}`);
          await Dir.retryFromCheckpoint();
          await tick(30);
          r.ok(`${tag}: a retry during the finale resumes the scene, the beat stays done`, sim.state === 'flying' && S().phase === 'cutscene' && sim.runner.status === 'complete' && !!C().cutscene, JSON.stringify({ state: sim.state, phase: S().phase, runner: sim.runner.status, scene: C().cutscene }));
        }
        if (skip && longest > 20) {
          // The Skip key, as a keyboard sends it (the story's key hook, through the window listener).
          const In = await import('../../src/flight/input.js');
          const code = (typeof In.codesFor === 'function' ? In.codesFor('eventSkip', sim)[0] : null) || 'KeyC';
          window.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true }));
          window.dispatchEvent(new KeyboardEvent('keyup', { code, key: code, bubbles: true }));
          sim.step(0.1);
          await tick(20);
          break;
        }
      }
      if (S().phase === 'debrief') break;
      sim.step(0.1);
      await tick(0);
    }
    r.ok(`${tag}: the finale cutscene started`, seen.length > 0, `scenes ${seen.join(', ')}`);
    if (retry) {
      /* the scene's own timing is the other runs' business */
    } else if (!skip) {
      if (hadCamera) r.ok(`${tag}: its camera rail moved the camera (not a still)`, camMoved > 2, `${camMoved.toFixed(1)} m`);
      const log = C().log;
      const shown = new Set(log.filter((e) => e.kind === 'line').map((e) => e.id));
      const missing = (lines || []).filter((l) => !shown.has(l));
      r.ok(`${tag}: every line of the scene was shown (none dropped)`, lines && lines.length > 0 ? missing.length === 0 : true, missing.length ? `missing ${missing.join(', ')}` : `${(lines || []).length} lines`);
      r.ok(`${tag}: the approach radio was not read over the scene`, !staleOver);
      const ends = log.filter((e) => e.kind === 'cutscene-end');
      r.ok(`${tag}: the scene ended by itself`, ends.length > 0 && ends.every((e) => e.how === 'ended'), ends.map((e) => `${e.id}:${e.how}`).join(', '));
      const total = Math.round(longest * 0.1 * 10) / 10;
      r.ok(`${tag}: and each scene stayed in its length (under 30 s of game time)`, total > 2 && total <= 30, `longest ${total} s`);
    } else {
      r.ok(`${tag}: the Skip key ended the scene`, await until(() => !C().cutscene, 3000));
    }
    const debriefed = await until(() => S().phase === 'debrief', 15000);
    r.ok(`${tag}: the debrief came up`, debriefed, JSON.stringify({ phase: S().phase, state: sim.state }));
    r.ok(`${tag}: the aeroplane is let go and the bars are down`, !C().hold && !C().bars && !C().cutscene);
    const scr = document.querySelector('[data-screen="story-debrief"]');
    const card = scr && scr.querySelector('[data-debrief]');
    r.ok(`${tag}: the debrief card is on screen with the chapter's title`, visible(card) && /complete/i.test(card.textContent) && card.textContent.includes(`Chapter ${i + 1}`), card ? card.textContent.slice(0, 60) : 'no card');
    if (card && visible(card)) {
      const b = card.getBoundingClientRect();
      const mid = (b.left + b.right) / 2;
      r.ok(`${tag}: the card is centred`, Math.abs(mid - innerWidth / 2) < 24, `card centre ${mid.toFixed(0)} of ${innerWidth}`);
      r.ok(`${tag}: its three buttons are there`, card.querySelectorAll('[data-dact]').length === 3);
      const cr = card.querySelector('[data-story-credits]');
      r.ok(`${tag}: the credits line is on the card`, visible(cr) && /\+\s?\d+/.test(cr.textContent), cr ? cr.textContent.trim() : 'none');
    }
    r.ok(`${tag}: nothing went to console.error`, errors.length === 0, errors.slice(0, 3).join(' || '));
  } finally {
    console.error = origErr;
    try {
      Dir.quitToStory();
    } catch (e) {
      /* already out */
    }
    if (sim.state !== 'menu') sim.quitToMenu();
    await tick(60);
  }
}

export async function check(sim, r) {
  r.ok('story-finales: the page took the player\'s path (?lazyfeatures=1)', sim.playerPath === true, `playerPath=${sim.playerPath}`);
  await Promise.race([sim.featuresReady, tick(60000)]);
  r.ok('story-finales: the story is installed', !!sim.story);
  if (!sim.story) return;
  const had = localStorage.getItem(KEY);
  const prog = sim.progress ? JSON.stringify(sim.progress) : null;
  try {
    for (let i = 0; i < CH.length; i++) await playFinale(sim, r, i);
    await playFinale(sim, r, 2, { skip: true });
    await playFinale(sim, r, 0, { retry: true });
  } finally {
    if (had == null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, had);
    (await import('../../src/story/director.js')).reloadSave();
    if (prog && sim.progress) {
      // The credits the run paid: put the player's own wallet back.
      const p = JSON.parse(prog);
      for (const k of Object.keys(sim.progress)) if (!(k in p)) delete sim.progress[k];
      Object.assign(sim.progress, p);
      try {
        (await import('../../src/game/progression.js')).saveProgress(sim.progress);
      } catch (e) {
        /* the wallet is in memory */
      }
    }
  }
}
