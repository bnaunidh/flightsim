/**
 * SIGNAL ZERO — the interface: the Story card, the Story screen and its
 * children, the briefing card, the debrief, the fail panel, the TO BE
 * CONTINUED card, the pause additions and the objective tracker.
 *
 * Same shape as features/achievements/ui.js: elements added to things
 * main.js and menus.js already built, neither of which knows this exists.
 *
 *   Main menu ──► STORY screen
 *                   ├─ CONTINUE  (only if a save exists; "Chapter 1 · The Glint — checkpoint: On final · saved 2 min ago")
 *                   ├─ CHAPTERS  → the 13 tiles (12 + Epilogue); locked ones are a number and "???"
 *                   ├─ NEW GAME  → difficulty → (confirm if a save exists) → chapter 1
 *                   ├─ EXTRAS    → Kittiwake Files · Cast · Achievements
 *                   └─ BACK
 *
 * The STORY card goes FIRST on every game's front page, the same size as
 * Free Flight (owner decision 6), through ui/game-ui.js's GAME_UI table — a
 * card added only in menus.js never shows (the project's own note).
 */

import { GAME_UI } from '../ui/game-ui.js';
import { MAPS } from '../world/maps.js';
import { CHAPTERS, STORY_CHAPTER_COUNT, chapterLabel, chapterById, TITLE, chapterOffered, devOn, loadModule } from './chapters.js';

/** "New: Chapters 1–6 are out now", from the chapters that have shipped (was a fixed "Chapter 1"). */
function shippedLine() {
  const n = CHAPTERS.filter((c) => c.available && !c.epilogue).length;
  return n > 1 ? `New: Chapters 1–${n} are out now` : 'New: Chapter 1 is out now';
}
import { CAST, FILES } from './script.js';
import { portrait } from './portraits.js';
import * as Save from './save.js';
import { D, newGame, continueGame, replayChapter, setSkipCinematics, setDifficulty, retryFromCheckpoint, restartChapter, quitToStory } from './director.js';
import { extLayer } from '../game/extensions.js';
import { touchWording } from '../ui/touch-words.js';
import { payNote } from './credits.js';
import { formatCredits } from '../game/progression.js';

/** A tablet or a phone: no space bar to hold, and the briefing's lines name the pads (ui/touch-words.js). */
const onTouch = () => typeof document !== 'undefined' && document.documentElement.classList.contains('is-touch-device');
/** The tracker's lines on a tablet name the pads, not the keys ("take the photo (Space)" on an iPad). */
const touchText = (t) => (onTouch() ? touchWording(String(t || '')).replace(/<\/?kbd>/g, '') : t);
const briefCount = (left) => (onTouch() ? `Tap GO · starts on its own in ${left} s` : `Hold SPACE to skip · starts on its own in ${left} s`);

const NEW_RIBBON_DAYS = 7;

const CSS = /* css */ `
.sz-mark { display: inline-block; vertical-align: middle; }
.card-btn[data-act="story"] { position: relative; overflow: hidden; }
.card-btn[data-act="story"] .sz-prog { display: block; height: 3px; margin-top: 4px; background: rgba(255,255,255,0.14); overflow: hidden; }
.card-btn[data-act="story"] .sz-prog i { display: block; height: 100%; width: 0; background: var(--game-accent); transition: width 0.4s ease; }
.card-btn[data-act="story"] .sz-new { margin-left: 4px; flex: none; background: var(--game-accent); color: #14161a; border-radius: 3px;
  font: 700 12px/1 var(--font); padding: 3px 6px; text-transform: uppercase; order: 2; }

.sz-screen .sz-word { display: flex; align-items: center; gap: 14px; margin: 4px 0 18px; }
.sz-screen .sz-word h2 { margin: 0; font-size: clamp(28px, 5vw, 44px); font-weight: 850; letter-spacing: 0.14em; text-transform: uppercase; text-shadow: 0 2px 18px rgba(0,0,0,0.7); }
.sz-screen .sz-word h2 .sz-o { color: #ffbf47; }
.sz-screen .sz-word p { margin: 2px 0 0; color: var(--text-dim); font-size: 14px; }
.sz-hub { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 12px; }
.sz-hub .sz-big { grid-column: 1 / -1; }
.sz-opt { display: flex; align-items: center; gap: 14px; width: 100%; text-align: left; padding: 16px 18px; border-radius: 16px; cursor: pointer; font: inherit;
  color: var(--text); border: 1px solid var(--panel-line); background: linear-gradient(120deg, rgba(120,150,210,0.16), rgba(40,55,90,0.3)); transition: transform 0.15s ease; }
.sz-opt:hover { transform: translateY(-3px); }
.sz-opt:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.sz-opt.is-primary { background: linear-gradient(120deg, rgba(255,191,71,0.22), rgba(255,122,26,0.18)); border-color: rgba(255,191,71,0.5); }
.sz-opt.is-off { opacity: 0.45; cursor: default; }
.sz-opt .sz-ico { width: 30px; height: 30px; flex: none; color: #ffbf47; display: grid; place-items: center; }
.sz-opt strong { display: block; font-size: 18px; }
.sz-opt em { display: block; font-style: normal; font-size: 13.5px; opacity: 0.85; margin-top: 2px; }
.sz-note { color: var(--text-dim); font-size: 13px; margin: 8px 0 0; }
.sz-warn { color: var(--amber); font-size: 13px; margin: 8px 0 0; }

.sz-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 10px; }
.sz-tile { position: relative; border-radius: 14px; border: 1px solid var(--panel-line); padding: 12px 14px 12px; min-height: 96px; cursor: pointer; text-align: left; font: inherit; color: var(--text);
  background: linear-gradient(160deg, rgba(20,32,52,0.9), rgba(11,18,32,0.9)); }
.sz-tile.is-locked { opacity: 0.55; cursor: default; }
.sz-tile.is-done { border-color: rgba(255,191,71,0.45); }
.sz-tile.is-next { border-color: rgba(126,232,178,0.6); box-shadow: 0 0 0 1px rgba(126,232,178,0.25) inset; }
.sz-tile .sz-n { font: 800 11px/1 var(--font); letter-spacing: 0.22em; color: var(--text-dim); text-transform: uppercase; }
.sz-tile h4 { margin: 4px 0 2px; font-size: 16px; }
.sz-tile p { margin: 0; font-size: 12px; color: var(--text-dim); line-height: 1.35; }
.sz-tile .sz-medal { position: absolute; top: 10px; right: 10px; }
.sz-medal { display: inline-block; width: 18px; height: 18px; border-radius: 50%; border: 2px solid rgba(255,255,255,0.5); vertical-align: middle; }
.sz-medal.is-bronze { background: radial-gradient(circle at 35% 35%, #dd9a5c, #8a4a12); }
.sz-medal.is-silver { background: radial-gradient(circle at 35% 35%, #eef2f6, #8b96a6); }
.sz-medal.is-gold { background: radial-gradient(circle at 35% 35%, #ffdd80, #b9842a); }
.sz-medal.is-big { width: 54px; height: 54px; border-width: 3px; }
.sz-badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font: 700 11px/1 var(--font); letter-spacing: 0.08em; text-transform: uppercase;
  background: rgba(255,191,71,0.16); border: 1px solid rgba(255,191,71,0.45); color: #ffd98a; margin: 2px 4px 2px 0; }

.sz-brief { display: grid; grid-template-columns: minmax(220px, 320px) 1fr; gap: 20px; align-items: start; }
.sz-brief canvas { width: 100%; aspect-ratio: 1; border-radius: 14px; border: 1px solid var(--panel-line); background: #0b1a2c; display: block; }
.sz-brief ul { margin: 12px 0 0; padding-left: 20px; font-size: 15px; line-height: 1.5; }
.sz-brief li { margin-bottom: 8px; }
.sz-brief .sz-meta { font: 700 12px/1.4 var(--font); letter-spacing: 0.18em; text-transform: uppercase; color: #ffbf47; }
.sz-brief h3 { margin: 4px 0 2px; font-size: 26px; letter-spacing: 0.06em; text-transform: uppercase; }
.sz-go { display: flex; align-items: center; gap: 14px; margin-top: 18px; }
.sz-go .sz-count { color: var(--text-dim); font-size: 12.5px; }
@media (max-width: 720px) { .sz-brief { grid-template-columns: 1fr; } }

.sz-debrief .sz-top { display: flex; align-items: center; gap: 16px; margin-bottom: 10px; }
.sz-debrief .sz-score { font-size: 40px; font-weight: 800; }
.sz-debrief .sz-score span { font-size: 16px; color: var(--text-dim); }
.sz-rows { list-style: none; padding: 0; margin: 10px 0; }
.sz-rows li { display: flex; justify-content: space-between; gap: 12px; padding: 6px 0; border-bottom: 1px solid var(--panel-line); font-size: 14px; }
.sz-rows li b { color: #ffd98a; }
/* The credits the chapter paid (story/credits.js), in the missions' debrief colours. */
.sz-rows li.sz-pay { align-items: baseline; }
.sz-rows li.sz-pay b { color: #ffd98a; font-size: 16px; text-align: right; }
.sz-rows li.sz-pay small { display: block; font-size: 11.5px; font-weight: 500; color: var(--text-dim); margin-top: 1px; }
.sz-tbc { text-align: center; padding: 26px 10px; }
.sz-tbc h2 { font-size: clamp(30px, 6vw, 52px); letter-spacing: 0.18em; text-transform: uppercase; margin: 10px 0 6px; font-weight: 850; }
.sz-tbc p { color: var(--text-dim); font-size: 15px; }
/* The note ends with no bottom margin (.sz-note): the button sat on its line. The debrief card's own gap. */
.sz-tbc .pause-actions { margin-top: var(--sp-4, 16px); }

/* ---- The hub, "Cinematic" (mockup A). The front page's tokens; scoped to the hub screen. ---- */
.sz-screen[data-screen="story"] { --szh-hit: 40px; }
html.is-touch-device .sz-screen[data-screen="story"] { --szh-hit: 44px; }
.sz-screen[data-screen="story"] .screen-head { margin-bottom: 12px; grid-template-columns: auto auto 1fr; gap: 18px; }
.szh-word { display: inline-flex; align-items: center; gap: 14px; font: 700 34px/1 var(--font); letter-spacing: .14em; text-transform: uppercase; }
.szh-word .sz-o { color: var(--attn); }
.szh-out { justify-self: end; text-align: right; }
.szh-out strong { display: block; font-size: var(--t-lead); font-weight: 600; }
.szh-out > span { font-size: var(--t-small); color: var(--ink-2); }
.szh-num { font-family: var(--mono); font-weight: 700; }
.szh-out .szh-num { color: var(--go); font-size: 20px; }
.szh { display: flex; flex-direction: column; gap: 16px; }
.sz-screen[data-screen="story"] { padding-bottom: 16px; }
.szh-hero { display: grid; grid-template-columns: 1fr 300px; gap: 18px; }
.szh-cap { font-size: var(--t-cap); font-weight: 600; letter-spacing: .1em; text-transform: uppercase; color: var(--ink-2); display: flex; gap: 10px; align-items: center; }
.szh-chip { display: inline-flex; align-items: center; height: 24px; padding: 0 9px; border-radius: 99px; font-size: 12px; font-weight: 600; letter-spacing: .04em; }
.szh-chip.is-new { background: var(--sky); color: var(--on-sky); }
.szh-chip.is-attn { background: rgba(255,194,71,.16); color: var(--attn); border: 1px solid rgba(255,194,71,.4); }
.szh-now { position: relative; border-radius: var(--r-3); overflow: hidden; border: 1px solid var(--line-2); box-shadow: var(--shadow); display: flex; flex-direction: column; justify-content: flex-end; padding: 24px 32px; min-height: 280px;
  background: linear-gradient(90deg, rgba(7,12,21,.92) 0%, rgba(7,12,21,.72) 42%, rgba(7,12,21,.05) 78%), var(--szh-img) center 60% / cover, #0b1220; }
.szh-now .szh-cap { color: var(--attn); text-shadow: 0 1px 8px rgba(0,0,0,.85); }
.szh-now .szh-chip.is-attn { background: rgba(7,12,21,.6); }
.szh-title { font: 700 64px/1 var(--font); letter-spacing: -.01em; margin: 10px 0 12px; text-shadow: 0 2px 18px rgba(0,0,0,.5); }
.szh-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px 18px; font-size: var(--t-body); color: var(--ink-2); }
.szh-meta b { color: var(--ink-1); font-weight: 600; }
.szh-meta .szh-num { font-size: 18px; color: var(--ink-1); }
.szh-blurb { max-width: 470px; margin: 14px 0 22px; font-size: var(--t-body); line-height: 1.45; color: var(--ink-2); }
.szh-go { display: flex; align-items: center; gap: 22px; flex-wrap: wrap; }
.sz-screen .szh-cta { display: inline-flex; align-items: center; gap: 18px; height: 64px; padding: 0 26px 0 30px; border: 0; border-radius: 16px; background: linear-gradient(180deg, var(--sky-hi), var(--sky-lo)); color: var(--on-sky); font-size: 26px; font-weight: 700; box-shadow: 0 10px 30px rgba(58,168,232,.35); }
.sz-screen .szh-cta:hover { transform: translateY(-2px); }
.szh-cta[aria-busy="true"] { opacity: .7; }
.szh-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.szh-ckpt { min-width: 200px; flex: 1; max-width: 320px; }
.szh-row { display: flex; justify-content: space-between; gap: 10px; font-size: var(--t-small); color: var(--ink-2); margin-bottom: 7px; }
.szh-row b { color: var(--ink-1); font-weight: 600; }
.szh-segs { display: flex; gap: 4px; }
.szh-segs i { flex: 1; height: 6px; border-radius: 99px; background: rgba(255,255,255,.16); }
.szh-segs i.on { background: var(--sky); }
.szh-cpname { margin-top: 6px; font-size: var(--t-small); color: var(--ink-2); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.szh-run { padding: 20px 20px 16px; display: flex; flex-direction: column; gap: 14px; background: var(--glass-sheet); border: 1px solid var(--line); border-radius: var(--r-3); box-shadow: var(--shadow), var(--glass-hi); }
.szh-big { display: flex; align-items: baseline; gap: 8px; margin-top: 8px; }
.szh-big .szh-num { font-size: 52px; line-height: .9; }
.szh-big > span:last-child { color: var(--ink-2); font-size: var(--t-body); }
.szh-track { display: grid; grid-template-columns: repeat(13, 1fr); gap: 3px; }
.szh-track i { height: 8px; border-radius: 3px; background: rgba(255,255,255,.1); }
.szh-track i.d { background: var(--go); } .szh-track i.c { background: var(--sky); } .szh-track i.o { background: rgba(126,232,178,.28); }
.szh-key { display: flex; justify-content: space-between; font-size: var(--t-cap); color: var(--ink-3); margin-top: 6px; }
.szh-stats { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; border-top: 1px solid var(--line); padding-top: 14px; }
.szh-stats > span { display: flex; align-items: center; gap: 8px; font-size: var(--t-small); color: var(--ink-2); }
.szh-stats .szh-num { font-size: 22px; color: var(--ink-1); }
.szh-hook { display: flex; gap: 12px; align-items: flex-start; padding: 12px; border-radius: var(--r-2); background: rgba(255,194,71,.08); border: 1px solid rgba(255,194,71,.28); font-size: var(--t-small); line-height: 1.35; color: var(--ink-2); }
.szh-hook b { display: block; color: var(--ink-1); font-weight: 600; font-size: var(--t-body); }
.szh-hook svg { color: var(--attn); flex: none; margin-top: 2px; }
.szh-hook > span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
@media (max-height: 960px) { .szh-diff { display: none; } }
.szh-diff { font-size: var(--t-small); color: var(--ink-3); margin-top: auto; }
.szh-diff b { color: var(--ink-2); font-weight: 600; }
.szh-strip-head { display: flex; align-items: center; gap: 12px; }
.szh-strip-head h3 { margin: 0; font-size: var(--t-title); font-weight: 600; }
.szh-hint { margin-left: auto; font-size: var(--t-small); color: var(--ink-3); }
.szh-strip { display: flex; gap: 12px; }
.sz-screen .szh-tile { position: relative; flex: 1 1 0; min-width: 0; padding: 0; text-align: left; border-radius: var(--r-2); overflow: hidden; background: var(--glass-sheet); border: 1px solid var(--line); box-shadow: var(--glass-hi); color: var(--ink-1); display: flex; flex-direction: column; }
.sz-screen .szh-tile:not([aria-disabled]):hover { border-color: var(--sky); }
.szh-img { display: block; height: 84px; background-size: cover; background-position: center; }
.szh-body { display: block; padding: 9px 12px 11px; min-height: 64px; }
.szh-n { display: block; font-family: var(--mono); font-weight: 700; font-size: 13px; letter-spacing: .08em; color: var(--ink-3); }
.szh-h { display: block; font-size: 16px; font-weight: 600; margin-top: 1px; }
.szh-sub { display: block; font-size: 12px; color: var(--ink-3); margin-top: 2px; }
.szh-medal { position: absolute; top: 8px; right: 8px; line-height: 0; }
.szh-medal .sz-medal { width: 22px; height: 22px; box-shadow: 0 2px 6px rgba(0,0,0,.5); }
.sz-screen .szh-tile.is-cur { border: 2px solid var(--sky); }
.szh-tag { position: absolute; top: 8px; left: 8px; }
.sz-screen .szh-tile.is-ahead { cursor: default; }
.szh-tile.is-ahead .szh-img { filter: saturate(.25) brightness(.55); }
.szh-tile.is-ahead .szh-h { color: var(--ink-2); }
.szh-lock { position: absolute; top: 25px; left: 50%; transform: translateX(-50%); width: 34px; height: 34px; border-radius: 50%; display: grid; place-items: center; background: rgba(7,12,21,.7); border: 1px solid var(--line-2); }
.szh-tile.is-soon { flex: 0 0 206px; padding: 10px 12px; gap: 7px; background: rgba(10,17,30,.45); border: 1px dashed var(--line-2); box-shadow: none; }
.szh-tile.is-soon .szh-body { padding: 0; min-height: 0; }
.szh-tile.is-soon .szh-h { color: var(--ink-3); font-weight: 500; }
.szh-nums { display: flex; align-items: center; gap: 5px; }
.szh-nums span { width: 30px; height: 26px; border-radius: 7px; display: grid; place-items: center; font-family: var(--mono); font-weight: 700; font-size: 14px; color: var(--ink-3); background: rgba(255,255,255,.05); border: 1px solid var(--line); }
.szh-nums em { font-style: normal; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; font-weight: 600; color: var(--ink-3); width: 72px; white-space: nowrap; }
.szh-nums.is-fin em { color: var(--attn); opacity: .85; } .szh-nums.is-fin span { border-color: rgba(255,194,71,.3); }
.szh-nums.is-first { padding-left: 77px; }
.szh-foot { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.sz-screen .szh-pill { display: inline-flex; align-items: center; gap: 8px; min-height: var(--szh-hit); padding: 0 14px; border-radius: var(--r-1); background: var(--glass-strong); border: 1px solid var(--line); color: var(--ink-1); font-size: 14px; font-weight: 500; white-space: nowrap; }
.szh-pill b { font-family: var(--mono); font-size: 16px; color: var(--sky-ink); }
.szh-pill svg { color: var(--sky-ink); }
.szh-alt { margin-left: auto; }
.sz-screen .szh-all { font-size: 13px; }
.szh-note { margin-top: 10px; }
@media (max-height: 820px) {
  .sz-screen[data-screen="story"] .screen-head { margin-bottom: 12px; }
  .szh { gap: 14px; }
  .szh-now { padding: 22px 24px; min-height: 0; }
  .szh-title { font-size: 48px; margin: 6px 0 8px; }
  .szh-blurb { margin: 8px 0 14px; }
  .sz-screen .szh-cta { height: 56px; font-size: 22px; }
  .szh-big .szh-num { font-size: 42px; }
  .szh-img { height: 72px; } .szh-lock { top: 19px; }
  .szh-hero { grid-template-columns: 1fr 260px; }
  .szh-diff, .szh-hook { display: none; }
  .szh-tile.is-soon { flex-basis: 190px; } .szh-nums span { width: 27px; }
}
@media (max-width: 900px) {
  .sz-screen[data-screen="story"] .screen-head { grid-template-columns: auto 1fr; gap: 8px 14px; }
  .szh-word { font-size: 28px; }
  .szh-out { grid-column: 1 / -1; justify-self: start; text-align: left; }
  .szh-hero { grid-template-columns: 1fr; }
  .szh-now { min-height: 300px; padding: 22px 26px; background: linear-gradient(0deg, rgba(7,12,21,.94) 0%, rgba(7,12,21,.7) 48%, rgba(7,12,21,0) 80%), var(--szh-img) center / cover, #0b1220; }
  .szh-title { font-size: 52px; }
  .szh-run { display: grid; grid-template-columns: auto 1fr; gap: 12px 24px; align-items: center; padding: 16px 20px; }
  .szh-stats { grid-column: 1 / -1; grid-template-columns: repeat(4, auto); justify-content: space-between; }
  .szh-hint, .szh-run .szh-hook, .szh-run .szh-diff { display: none; }
  .szh-strip { display: grid; grid-template-columns: repeat(4, 1fr); }
  .szh-tile.is-soon { grid-column: span 2; flex-direction: row; flex-wrap: wrap; align-items: center; }
  .szh-tile.is-soon .szh-body { flex-basis: 100%; }
  .szh-nums.is-first { padding-left: 0; }
  .szh-nums em { width: auto; margin: 0 2px 0 8px; }
  .szh-img { height: 78px; }
}
/* A phone upright: the hub ran ~30 px past the screen's right edge — the four medal counts in one row, and the
   strip's four columns with the finale's 10 11 12 squeezed into two of them ("12" cut off). Two by two. */
@media (max-width: 560px) {
  .szh-hero { grid-template-columns: minmax(0, 1fr); }
  .szh-run { grid-template-columns: minmax(0, 1fr); }
  .szh-stats { grid-template-columns: 1fr 1fr; }
  .szh-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
/* The story screens' head: Back left, the title truly centred (an empty spacer used to push it right), and the
   result cards centred under it; the fail and debrief cards carry their own title, so the head's is not repeated. */
.sz-screen .screen-head { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; }
.sz-screen .screen-head > :first-child { justify-self: start; }
.sz-screen .sz-body > .debrief-card { margin-left: auto; margin-right: auto; }
.sz-screen[data-screen="story-fail"] .screen-head h2, .sz-screen[data-screen="story-debrief"] .screen-head h2 { visibility: hidden; }
.sz-pause { text-align: left; margin-bottom: 10px; }
.sz-pause[hidden] { display: none; }
.sz-pause .sz-ptitle { font: 700 18px/1.1 var(--mono); text-transform: uppercase; color: var(--game-accent); }
.sz-pause .sz-pline { font-size: 13.5px; color: var(--text-dim); margin: 2px 0 8px; }
.sz-pause .sz-pbtns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.sz-pause .sz-pbtns button { font-size: 14px; min-height: 44px; padding: 8px 10px; }
.sz-pset { display: flex; flex-wrap: wrap; gap: 10px 16px; font-size: 14px; color: var(--text-dim); align-items: center; min-height: 44px; }
.sz-pset select { font: inherit; min-height: 44px; background: var(--panel-solid); color: var(--text); border: 1px solid var(--panel-line); border-radius: 6px; padding: 3px 6px; }
.sz-pset input { width: 22px; height: 22px; }
html.is-touch-device .sz-pset select { font-size: 16px; }
.sz-pmap { margin-top: 10px; display: none; gap: 12px; grid-template-columns: 180px 1fr; align-items: start; }
.sz-pmap.on { display: grid; }
.sz-pmap canvas { width: 180px; height: 180px; border-radius: 10px; border: 1px solid var(--panel-line); display: block; }

#sz-tracker { position: fixed; left: 14px; top: 38%; width: 250px; pointer-events: none; z-index: 29;
  font-family: var(--font); color: #eaf1fb; opacity: 0; transition: opacity 0.4s ease; }
#sz-tracker.on { opacity: 1; }
#sz-tracker .sz-tbox { background: rgba(6,10,18,0.78); border: 1px solid rgba(140,180,230,0.22); border-radius: 12px; padding: 8px 12px 9px;
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
#sz-tracker .sz-ttitle { font: 800 10.5px/1 var(--font); letter-spacing: 0.2em; text-transform: uppercase; color: #ffbf47; margin-bottom: 6px; }
#sz-tracker ol { list-style: none; margin: 0; padding: 0; }
#sz-tracker li { display: flex; gap: 8px; align-items: flex-start; font-size: 12.5px; line-height: 1.3; padding: 3px 0; color: #b9c6d8; }
#sz-tracker li .sz-dot { flex: none; width: 12px; height: 12px; margin-top: 2px; border-radius: 50%; border: 1.5px solid #6f82a0; }
#sz-tracker li.is-done { color: #7a8a9f; text-decoration: line-through; }
#sz-tracker li.is-done .sz-dot { background: #4fd684; border-color: #4fd684; }
#sz-tracker li.is-active { color: #fff; font-weight: 650; }
#sz-tracker li.is-active .sz-dot { border-color: #ffbf47; background: rgba(255,191,71,0.35); }
#sz-tracker li.is-failed { color: #ff8a7a; }
#sz-tracker li.is-failed .sz-dot { border-color: #ff6a5c; background: rgba(255,106,92,0.3); }
#sz-tracker li .sz-meter { display: block; height: 3px; margin-top: 4px; border-radius: 2px; background: rgba(255,255,255,0.12); overflow: hidden; width: 100%; }
#sz-tracker li .sz-meter i { display: block; height: 100%; background: #ffbf47; width: 0; }
#sz-tracker li .sz-note { display: block; font-size: 11px; color: #9fb2cc; font-weight: 500; }
/* In the HUD's right-hand stack it is a card like the others: there only while it is on, and folded to its step. */
.hud-rstack > #sz-tracker:not(.on) { display: none !important; }
.hud-rstack > #sz-tracker { opacity: 1; }
#sz-tracker.rs-chip .sz-ttitle, #sz-tracker.rs-chip li:not(.is-active) { display: none; }
#sz-tracker.rs-chip .sz-tbox { padding: 6px 10px; }
.is-touch-device #sz-tracker { top: 30%; width: 200px; }
@media (max-width: 720px) { #sz-tracker { width: 190px; left: 8px; } #sz-tracker li { font-size: 11.5px; } }
`;

const KITTIWAKE = (size = 24) => `<svg class="sz-mark" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12.5c3.2-3.4 6.4-4.2 9.5-1.1 3.1-3.1 6.3-2.3 9.5 1.1"/><path d="M12 11.4c-.6 2.6-1.6 4.9-3.1 7"/><path d="M12 11.4c.6 2.6 1.6 4.9 3.1 7"/><circle cx="12" cy="9.2" r="0.6" fill="currentColor"/></svg>`;

const FILE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 4h11l5 5v11H4z"/><path d="M15 4v5h5"/></svg>';
const CAST_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.4 0 4 1.5 4.5 4"/></svg>';
const ACH_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="9" r="5.5"/><path d="M8.5 13.5L7 21l5-2.5 5 2.5-1.5-7.5"/></svg>';
const LOCK_ICON = '<svg width="14" height="16" viewBox="0 0 14 16" fill="none" stroke="#b6c6dc" stroke-width="1.8" aria-hidden="true"><rect x="1.5" y="7" width="11" height="8" rx="2"/><path d="M4 7V5a3 3 0 0 1 6 0v2"/></svg>';

function h(html) {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function medalHtml(m, big = false) {
  return m ? `<span class="sz-medal is-${m}${big ? ' is-big' : ''}" title="${m}"></span>` : '';
}

function injectStyle() {
  if (typeof document === 'undefined' || document.getElementById('sz-ui-style')) return;
  const s = document.createElement('style');
  s.id = 'sz-ui-style';
  s.textContent = CSS;
  document.head.appendChild(s);
}

/* ====================================================================== */

export function installStoryUi(sim) {
  injectStyle();
  const menus = sim.menus;
  const U = {
    sim,
    menus,
    tracker: null,
    trackerItems: [],
    trackerTitle: '',
    trackerT: 0,
    trackerKey: '',
    pauseBlock: null,
    briefTimer: null,
    briefKey: null,
    chapterOpen: null,
  };

  /* ---- the Story card, first on every game's front page ---------------- */
  // The rocket's page is in the table too by now (rocket/menu.js installs before this).
  for (const g of ['flight', 'heli', 'boat', 'car', 'rocket']) {
    const def = GAME_UI[g];
    if (!def || !def.cards || def.cards.some((c) => c.to === 'story')) continue;
    def.cards.unshift({ to: 'story', icon: 'target', title: 'Story — Signal Zero', sub: `${shippedLine().replace(/^New: /, '')}, more on the way` });
  }
  const applyGameUi = menus.applyGameUi;
  menus.applyGameUi = function storyApplyGameUi() {
    applyGameUi.call(menus);
    refreshCard();
  };
  const show = menus.show.bind(menus);
  menus.show = function storyShow(name) {
    show(name);
    if (name === 'main') refreshCard();
    if (name === 'story') renderHub();
    if (name === 'story-chapters') renderChapters();
    if (name === 'story-extras') renderExtras();
    if (name !== 'story-briefing') clearBriefing();
    // The briefing and the result cards belong to the chapter, as cards over the flight, like the game's own debrief (menus.js show): no game
    // switcher one tap from leaving the chapter mid-debrief.
    if ((name === 'story-debrief' || name === 'story-fail' || name === 'story-briefing') && menus.bar) menus.bar.hidden = true;
  };
  if (menus.screens.main && !menus._storyActBound) {
    menus._storyActBound = true;
    menus.screens.main.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act="story"]');
      if (!btn) return;
      menus.show('story');
    });
  }

  function refreshCard() {
    const main = menus.screens.main;
    if (!main) return;
    for (const btn of main.querySelectorAll('[data-act="story"]')) {
      const ico = btn.querySelector('.card-icon');
      if (ico && !ico.querySelector('.sz-mark')) ico.innerHTML = KITTIWAKE(26);
      const em = btn.querySelector('em');
      if (!em) continue;
      const data = D.data || Save.blank();
      const done = CHAPTERS.filter((c) => !c.epilogue && data.chapters[c.id] && data.chapters[c.id].done).length;
      let line;
      if (data.chapter) {
        const ch = chapterById(data.chapter);
        line = ch ? (chapterOffered(ch) ? chapterLabel(ch) : `${done} of ${STORY_CHAPTER_COUNT} chapters done · more coming`) : 'Continue your story';
      } else {
        line = shippedLine();
      }
      const pct = Math.round((done / STORY_CHAPTER_COUNT) * 100);
      em.innerHTML = `${esc(line)}<span class="sz-prog"><i style="width:${pct}%"></i></span>`;
      const fresh = !data.chapter && Date.now() - (data.flags.firstSeen || Date.now()) < NEW_RIBBON_DAYS * 86400e3;
      let rib = btn.querySelector('.sz-new');
      if (fresh && !rib) btn.appendChild(h('<span class="sz-new">New</span>'));
      else if (!fresh && rib) rib.remove();
    }
  }

  /* ---- screens ------------------------------------------------------- */
  function screen(id, title, bodyHtml, back = 'story') {
    const s = h(`
      <section class="screen screen-list sz-screen" data-screen="${id}" hidden>
        <header class="screen-head">
          <button class="ghost" data-back>← Back</button>
          <h2>${esc(title)}</h2>
          <span></span>
        </header>
        <div class="sz-body">${bodyHtml}</div>
      </section>`);
    s.addEventListener('click', (e) => {
      if (!e.target.closest('[data-back]')) return;
      const to = typeof back === 'function' ? back() : back;
      if (to) menus.show(to);
    });
    menus.layer.appendChild(s);
    menus.screens[id] = s;
    return s;
  }

  // The hub.
  /*
   * The hub, "Cinematic" (the owner picked mockup A, 2026-11-28: "i like cinema
   * lol"): the chapter you are on as a poster over its own map still, a "Your
   * story" card, a strip of chapter tiles and small buttons for the rest. Built
   * from the save on every show (renderHub); the stills are the loading
   * screens' (assets/loading), already in the offline copy.
   */
  const hub = screen('story', 'Story', `<div class="szh" data-hub></div><p class="sz-note szh-note" data-hub-note></p>`, 'main');
  {
    const head = hub.querySelector('.screen-head');
    head.querySelector('h2').innerHTML = `<span class="szh-word">${KITTIWAKE(40)}<span>SIGNAL ZER<span class="sz-o">O</span></span></span>`;
    head.lastElementChild.className = 'szh-out';
    head.lastElementChild.setAttribute('data-hub-out', '');
  }
  hub.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-hub-tile]');
    if (tile) {
      // A tile opens that chapter's card, on the Chapters screen as before.
      if (tile.getAttribute('aria-disabled') === 'true') return;
      U.chapterOpen = tile.dataset.hubTile;
      menus.show('story-chapters');
      return;
    }
    if (e.target.closest('[data-open-ach]')) {
      if (menus.screens.achievements) menus.show('achievements');
      return;
    }
    const b = e.target.closest('[data-story]');
    if (!b) return;
    const act = b.dataset.story;
    if (act === 'continue') {
      if (busy(b)) return;
      continueGame().finally(() => unbusy(b));
    }
    else if (act === 'chapters') menus.show('story-chapters');
    else if (act === 'new') menus.show('story-new');
    else if (act === 'extras') menus.show('story-extras');
  });

  /*
   * A chapter loads on demand (chapters.js loadModule), so on school wifi a tap
   * on Continue did nothing you could see for a few seconds: the fade it plays
   * is under the menu. The button says it is loading, and a second tap does
   * not start the chapter twice. Back as it was once the briefing (or an
   * error) is up.
   */
  function busy(btn) {
    if (btn.getAttribute('aria-busy') === 'true') return true;
    btn.setAttribute('aria-busy', 'true');
    const em = btn.querySelector('em');
    if (em) {
      btn.dataset.was = em.innerHTML;
      em.textContent = 'Loading the chapter…';
    } else {
      btn.dataset.was = btn.innerHTML;
      btn.textContent = 'Loading the chapter…';
    }
    return false;
  }
  function unbusy(btn) {
    if (btn.getAttribute('aria-busy') !== 'true') return;
    btn.removeAttribute('aria-busy');
    const em = btn.querySelector('em');
    if (btn.dataset.was != null) {
      if (em) em.innerHTML = btn.dataset.was;
      else btn.innerHTML = btn.dataset.was;
    }
    delete btn.dataset.was;
  }

  function renderHub() {
    const data = D.data || Save.blank();
    const host = hub.querySelector('[data-hub]');
    const plan = Save.resumePlan(data, CHAPTERS);
    const story = CHAPTERS.filter((c) => !c.epilogue);
    const shipped = CHAPTERS.filter((c) => chapterOffered(c));
    const lastShipped = shipped.length ? shipped[shipped.length - 1].n : 1;
    const isDone = (c) => !!(data.chapters[c.id] && data.chapters[c.id].done);
    const reached = data.chapter ? (chapterById(data.chapter) || { n: 1 }).n : 1;
    const doneN = shipped.filter(isDone).length;
    const resumable = plan.kind === 'resume' || plan.kind === 'start' || plan.kind === 'tbc';
    // The poster: the chapter you are on; a new player's is chapter 1; past the last shipped one, the last one played.
    const cur = (data.chapter && chapterById(data.chapter)) || CHAPTERS[0];
    const posterCh = plan.kind === 'tbc' ? chapterById(plan.last) || cur : cur;
    const img = (c) => `assets/loading/${c.map}.jpg`;
    const gameWord = { flight: 'aeroplane', heli: 'helicopter', boat: 'boat', car: 'van', rocket: 'rocket' };
    // Its checkpoints (the module is fetched in the background if it is not in yet: Continue wants it anyway).
    const cps = [];
    if (posterCh.module) {
      (posterCh.module.beats || []).forEach((b, bi) => (b.steps || []).forEach((st, si) => {
        if (typeof st.checkpoint === 'string') cps.push({ bi, si, label: st.checkpoint });
      }));
    } else if (chapterOffered(posterCh)) {
      loadModule(posterCh).then(() => {
        if (menus.current === 'story') renderHub();
      }).catch(() => {});
    }
    let cpAt = 0;
    if (plan.kind === 'resume' && cps.length) {
      const bi = plan.beatIndex;
      cpAt = cps.filter((c) => c.bi < bi || (c.bi === bi && c.si <= plan.step)).length;
    }
    const where = plan.kind === 'resume' ? 'Where you left off' : plan.kind === 'tbc' ? 'Up to date' : resumable ? 'Up next' : 'Start here';
    const ctaWord = !resumable ? 'Start the story' : plan.kind === 'tbc' ? 'What’s next' : plan.kind === 'resume' ? 'Continue' : 'Start chapter';
    const ctaAct = resumable ? 'continue' : 'new';
    const ckpt = cps.length && plan.kind !== 'tbc' && resumable
      ? `<div class="szh-ckpt"><div class="szh-row"><span>Checkpoint <b>${cpAt} of ${cps.length}</b></span><span>${esc(plan.kind === 'resume' ? Save.agoLabel(data.savedAt) : 'not started')}</span></div><div class="szh-segs">${cps.map((_, i) => `<i${i < cpAt ? ' class="on"' : ''}></i>`).join('')}</div>${plan.kind === 'resume' && data.checkpoint ? `<div class="szh-cpname">${esc(data.checkpoint)}</div>` : ''}</div>`
      : plan.kind === 'tbc' ? `<div class="szh-ckpt"><div class="szh-row"><span>Chapter <b>${lastShipped + 1}</b> arrives in an update</span></div></div>` : '';
    // What a screen reader (and the old hub's Continue) says: the chapter, the checkpoint and when it was saved.
    const label = `${posterCh.epilogue ? posterCh.title : `Chapter ${posterCh.n} · ${posterCh.title}`}${plan.kind === 'resume' ? `, checkpoint: ${data.checkpoint || 'where you left off'}, ${Save.agoLabel(data.savedAt)}` : ''}`;
    const now = `
      <article class="szh-now" style="--szh-img:url('${img(posterCh)}')">
        <div class="szh-cap">${posterCh.epilogue ? 'Epilogue' : `Chapter ${posterCh.n} of ${STORY_CHAPTER_COUNT}`} <span class="szh-chip is-attn">${where}</span></div>
        <h3 class="szh-title">${esc(posterCh.title)}</h3>
        <div class="szh-meta"><b>${esc(posterCh.place)}</b><span class="szh-num">${esc(posterCh.when)}</span><span>${esc(posterCh.vehicle)} · ${gameWord[posterCh.game] || 'aeroplane'}</span><span>about <span class="szh-num">${posterCh.minutes}</span> min</span></div>
        <p class="szh-blurb">${esc(posterCh.blurb)}</p>
        <div class="szh-go">
          <button class="szh-cta" data-story="${ctaAct}">${ctaWord}<span class="szh-sr"> — ${esc(label)}</span><svg viewBox="0 0 12 20" width="12" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 2l8 8-8 8"/></svg></button>
          ${ckpt}
        </div>
      </article>`;
    // "Your story": the track, the medals, the next File.
    const track = CHAPTERS.map((c) => {
      const cls = isDone(c) ? 'd' : c.id === data.chapter && chapterOffered(c) ? 'c' : chapterOffered(c) ? 'o' : '';
      return `<i${cls ? ` class="${cls}"` : ''} title="${c.epilogue ? 'Epilogue' : `Chapter ${c.n}`}"></i>`;
    }).join('');
    const medals = { gold: 0, silver: 0, bronze: 0 };
    for (const c of CHAPTERS) if (isDone(c) && medals[data.chapters[c.id].medal] != null) medals[data.chapters[c.id].medal]++;
    const fileIds = Object.keys(FILES);
    const got = fileIds.filter((id) => data.flags.files.includes(id)).length;
    const nextFile = fileIds.find((id) => !data.flags.files.includes(id) && chapterOffered(chapterById(FILES[id].chapter)) && chapterById(FILES[id].chapter).n <= Math.max(1, reached));
    const nf = nextFile ? FILES[nextFile] : null;
    const nfCh = nf ? chapterById(nf.chapter) : null;
    const hook = nf
      ? `<div class="szh-hook">${FILE_ICON}<span><b>File ${nextFile.slice(1)} is out there · ${esc(nfCh.title)}</b>${esc(nf.where)}</span></div>`
      : got ? `<div class="szh-hook">${FILE_ICON}<span><b>${got === fileIds.length ? 'Every File found' : 'Files found so far: ' + got}</b>${got === fileIds.length ? 'The whole case, in Extras.' : 'The next one is in a chapter you have not reached.'}</span></div>` : '';
    const diffName = { story: 'Story', pilot: 'Pilot', ace: 'Ace' }[data.difficulty] || 'Pilot';
    const run = `
      <aside class="szh-run">
        <div><div class="szh-cap">Your story</div><div class="szh-big"><span class="szh-num">${doneN}</span><span>of ${shipped.length} chapters done</span></div></div>
        <div><div class="szh-track">${track}</div><div class="szh-key"><span>1</span><span>out now · ${lastShipped}</span><span>${CHAPTERS[CHAPTERS.length - 1].epilogue ? '✦' : CHAPTERS.length}</span></div></div>
        <div class="szh-stats">
          <span>${medalHtml('gold')}<span class="szh-num">${medals.gold}</span> gold</span>
          <span>${medalHtml('silver')}<span class="szh-num">${medals.silver}</span> silver</span>
          <span>${medalHtml('bronze')}<span class="szh-num">${medals.bronze}</span> bronze</span>
          <span><span class="szh-num">${got}/${fileIds.length}</span> files</span>
        </div>
        ${hook}
        <div class="szh-diff">Difficulty <b>${diffName}</b> · gold on every chapter for the full set</div>
      </aside>`;
    // The strip: the shipped chapters, then 7-13 folded into one "Coming soon".
    const tiles = shipped.map((c) => {
      const st = data.chapters[c.id];
      const done = !!(st && st.done);
      const open = done || c.n <= Math.max(1, reached) || devOn();
      const isCur = c.id === data.chapter && !done && resumable;
      const sub = isCur && plan.kind === 'resume' && cps.length && c.id === posterCh.id ? `Checkpoint ${cpAt} of ${cps.length}` : open ? c.place : `Out · finish ${c.n - 1} first`;
      return `<button class="szh-tile${isCur ? ' is-cur' : ''}${open ? '' : ' is-ahead'}" data-hub-tile="${c.id}"${open ? '' : ' aria-disabled="true"'}>
        <span class="szh-img" style="background-image:url('${img(c)}')"></span>
        ${done ? `<span class="szh-medal">${medalHtml(st.medal || 'bronze')}</span>` : ''}${isCur ? '<span class="szh-chip is-new szh-tag">NOW</span>' : ''}${open ? '' : `<span class="szh-lock">${LOCK_ICON}</span>`}
        <span class="szh-body"><span class="szh-n">${String(c.n).padStart(2, '0')} · ${esc(c.when)}</span><span class="szh-h">${esc(c.title)}</span><span class="szh-sub">${esc(sub)}</span></span>
      </button>`;
    }).join('');
    const soon = CHAPTERS.filter((c) => !chapterOffered(c));
    // "07 – 12" (+ the epilogue's ✦), not "07 – 13": the epilogue is not a thirteenth chapter ("Chapter 1 of 12" above).
    const soonRange = (list) => {
      const ch = list.filter((c) => !c.epilogue);
      const two = (c) => String(c.n).padStart(2, '0');
      if (!ch.length) return '✦';
      return `${two(ch[0])}${ch.length > 1 ? ` – ${two(ch[ch.length - 1])}` : ''}${ch.length < list.length ? ' · ✦' : ''}`;
    };
    const nums = (list) => list.map((c) => `<span>${c.epilogue ? '✦' : String(c.n).padStart(2, '0')}</span>`).join('');
    const early = soon.filter((c) => !c.epilogue && c.n < 10);
    const finale = soon.filter((c) => !c.epilogue && c.n >= 10);
    const epi = soon.filter((c) => c.epilogue);
    const soonTile = soon.length ? `<div class="szh-tile is-soon">
        <span class="szh-body"><span class="szh-n">${soonRange(soon)}</span><span class="szh-h">Coming soon</span></span>
        ${early.length ? `<span class="szh-nums is-first">${nums(early)}</span>` : ''}${finale.length ? `<span class="szh-nums is-fin"><em>The finale</em>${nums(finale)}</span>` : ''}${epi.length ? `<span class="szh-nums"><em>Epilogue</em>${nums(epi)}</span>` : ''}
      </div>` : '';
    const castSeen = Object.values(CAST).filter((c) => c.firstSeen <= Math.max(1, data.chapter ? reached : 0) || Object.keys(data.chapters).length >= c.firstSeen).length;
    host.innerHTML = `
      <section class="szh-hero">${now}${run}</section>
      <div class="szh-strip-head"><h3>Chapters</h3><span class="szh-chip is-new">1–${lastShipped} OUT</span><span class="szh-hint">Replays keep your place · medals and files still count</span><button class="szh-pill szh-all" data-story="chapters">All chapters</button></div>
      <div class="szh-strip">${tiles}${soonTile}</div>
      <footer class="szh-foot">
        <button class="szh-pill" data-story="extras">${FILE_ICON}Kittiwake Files <b>${got}/${fileIds.length}</b></button>
        <button class="szh-pill" data-story="extras">${CAST_ICON}Cast <b>${castSeen}/${Object.keys(CAST).length}</b></button>
        <button class="szh-pill" data-open-ach>${ACH_ICON}Achievements</button>
        <button class="szh-pill szh-alt" data-story="new">${resumable ? 'New game' : 'Pick a difficulty'}</button>
      </footer>`;
    const out = hub.querySelector('[data-hub-out]');
    if (out) {
      const later = CHAPTERS.filter((c) => !chapterOffered(c));
      out.innerHTML = `<strong>${esc(shippedLine().replace(/^New: /, '')).replace(/(\d+–\d+|\d+)/, '<span class="szh-num">$1</span>')}</strong><span>${later.length ? `${later[0].n}–${later[later.length - 2] ? later[later.length - 2].n : later[0].n} and the epilogue are on the way · ` : ''}saves at every checkpoint</span>`;
    }
    hub.querySelector('[data-hub-note]').textContent = D.storageOk
      ? 'Voices are text and subtitles. Cutscenes are short and skippable. Reduce flashing is respected.'
      : 'Progress cannot be saved on this device (storage is blocked). The story still plays.';
  }

  // Chapters.
  const chaptersScreen = screen('story-chapters', 'Chapters', `<div class="sz-grid" data-tiles></div><div data-chapter-card></div>`);
  chaptersScreen.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tile]');
    if (t && !t.classList.contains('is-locked')) {
      U.chapterOpen = t.dataset.tile;
      renderChapters();
      return;
    }
    const play = e.target.closest('[data-play]');
    if (play) {
      if (busy(play)) return;
      Promise.resolve(replayChapter(play.dataset.play)).finally(() => unbusy(play));
      return;
    }
    if (e.target.closest('[data-close-card]')) {
      U.chapterOpen = null;
      renderChapters();
    }
  });

  function renderChapters() {
    const data = D.data || Save.blank();
    const host = chaptersScreen.querySelector('[data-tiles]');
    const reached = data.chapter ? (chapterById(data.chapter) || { n: 1 }).n : 0;
    host.innerHTML = CHAPTERS.map((c) => {
      const st = data.chapters[c.id];
      const done = !!(st && st.done);
      const offered = chapterOffered(c);
      // In Dev mode a dev-only chapter is selectable whatever the save's pointer says: the owner tests each on its own.
      // Dev mode (the owner's workbench) opens every shipped chapter, whatever the save says; players unlock them in order.
      const open = offered && (done || c.n <= Math.max(1, reached) || devOn());
      const locked = !open;
      const cls = locked ? 'is-locked' : done ? 'is-done' : 'is-next';
      const n = c.epilogue ? 'Epilogue' : `Chapter ${c.n}`;
      const title = locked ? '???' : c.title;
      const sub = locked ? (offered ? 'Locked — play the chapters before it' : 'Coming soon') : done
        ? `${st.medal ? st.medal[0].toUpperCase() + st.medal.slice(1) : 'Done'} · best ${st.score} · ${FILES && Object.values(FILES).some((f) => f.chapter === c.id) ? `files ${data.flags.files.filter((f) => FILES[f] && FILES[f].chapter === c.id).length}/${Object.values(FILES).filter((f) => f.chapter === c.id).length}` : 'no files'}${st.bestTime ? ` · ${fmtTime(st.bestTime)}` : ''}`
        : `${c.place} · ${c.vehicle} · about ${c.minutes} min`;
      return `<button class="sz-tile ${cls}" data-tile="${c.id}" ${locked ? 'aria-disabled="true"' : ''}><span class="sz-n">${n}</span><h4>${esc(title)}</h4><p>${esc(sub)}</p>${done ? `<span class="sz-medal is-${st.medal || 'bronze'}"></span>` : ''}</button>`;
    }).join('');
    const card = chaptersScreen.querySelector('[data-chapter-card]');
    const c = U.chapterOpen ? chapterById(U.chapterOpen) : null;
    if (!c) {
      card.innerHTML = '';
      return;
    }
    const st = data.chapters[c.id];
    card.innerHTML = `
      <div class="pause-card debrief-card" style="margin-top:14px">
        <h2>${esc(c.epilogue ? c.title : `Chapter ${c.n} — ${c.title}`)}</h2>
        <p class="sz-note">${esc(c.place)} · ${esc(c.when)} · ${esc(c.vehicle)} · about ${c.minutes} min</p>
        <p>${esc(c.blurb)}</p>
        ${st && st.done ? `<p class="sz-note">Best: ${medalHtml(st.medal)} ${esc((st.medal || 'done').toUpperCase())} · ${st.score}/100${st.style && st.style.length ? ' · ' + st.style.map((s) => `<span class="sz-badge">${esc(s.replace(/-/g, ' '))}</span>`).join('') : ''}</p>` : ''}
        <div class="pause-actions">
          <button class="primary" data-play="${c.id}">${st && st.done ? 'Replay (medals and files count; your place in the story is kept)' : 'Play'}</button>
          <button data-close-card>Close</button>
        </div>
      </div>`;
  }

  // New game.
  const newScreen = screen('story-new', 'New game', `
    <p class="sz-note">Pick how it plays. You can change it any time from the pause menu.</p>
    <div class="sz-hub" data-diffs>
      <button class="sz-opt" data-diff="story"><span class="sz-ico">○</span><span><strong>Story</strong><em>Timers +40%, Cole takes his time, assists on. For the story.</em></span></button>
      <button class="sz-opt is-primary" data-diff="pilot"><span class="sz-ico">◎</span><span><strong>Pilot</strong><em>The way it is meant to be flown.</em></span></button>
      <button class="sz-opt" data-diff="ace"><span class="sz-ico">◉</span><span><strong>Ace</strong><em>Tight timers, a quick rival, no help. An ACE ribbon on your medals.</em></span></button>
    </div>
    <div data-confirm hidden>
      <p class="sz-warn">This replaces your story progress. Medals, files and achievements stay.</p>
      <div class="pause-actions"><button class="primary" data-start-over>Start over</button><button data-keep>Keep my progress</button></div>
    </div>`);
  let chosenDiff = 'pilot';
  newScreen.addEventListener('click', (e) => {
    const d = e.target.closest('[data-diff]');
    if (d) {
      chosenDiff = d.dataset.diff;
      for (const b of newScreen.querySelectorAll('[data-diff]')) b.classList.toggle('is-primary', b === d);
      if (Save.hasProgress(D.data)) newScreen.querySelector('[data-confirm]').hidden = false;
      else newGame(chosenDiff);
      return;
    }
    if (e.target.closest('[data-start-over]')) newGame(chosenDiff);
    if (e.target.closest('[data-keep]')) menus.show('story');
  });

  // Extras.
  const extras = screen('story-extras', 'Extras', `<div data-extras></div>`);
  extras.addEventListener('click', (e) => {
    if (e.target.closest('[data-open-ach]') && menus.screens.achievements) menus.show('achievements');
  });
  function renderExtras() {
    const data = D.data || Save.blank();
    const reached = data.chapter ? (chapterById(data.chapter) || { n: 1 }).n : 0;
    const files = Object.entries(FILES).map(([id, f]) => {
      const got = data.flags.files.includes(id);
      const ch = chapterById(f.chapter);
      return `<div class="sz-tile ${got ? 'is-done' : 'is-locked'}" style="cursor:default"><span class="sz-n">${esc(got ? f.title : `File ${id.slice(1)} · Chapter ${ch ? ch.n : '?'}`)}</span>${got ? `<p style="white-space:pre-line;color:#eaf1fb">${esc(f.text)}</p>` : `<p>${esc(reached >= (ch ? ch.n : 99) ? f.where : 'Not found yet.')}</p>`}</div>`;
    }).join('');
    const cast = Object.entries(CAST).map(([id, c]) => {
      const seen = c.firstSeen <= Math.max(1, reached) || (data.chapters && Object.keys(data.chapters).length >= c.firstSeen);
      const por = seen ? portrait(id, 120).toDataURL('image/png') : null;
      return `<div class="sz-tile is-${seen ? 'done' : 'locked'}" style="cursor:default;display:flex;gap:12px;align-items:center">${por ? `<img src="${por}" width="56" height="56" style="border-radius:50%;flex:none" alt="">` : '<span class="sz-medal is-big" style="opacity:.3;flex:none"></span>'}<span><span class="sz-n" style="color:${seen ? c.colour : 'inherit'}">${esc(seen ? c.name : '???')}</span><p>${esc(seen ? c.role || ' ' : 'Not met yet')}</p></span></div>`;
    }).join('');
    extras.querySelector('[data-extras]').innerHTML = `
      <h3 class="fail-heading">Kittiwake Files</h3>
      <div class="sz-grid">${files}</div>
      <h3 class="fail-heading">Cast</h3>
      <div class="sz-grid">${cast}</div>
      <h3 class="fail-heading">Achievements</h3>
      <button class="sz-opt" data-open-ach><span class="sz-ico">★</span><span><strong>Achievements</strong><em>The story's own are under "Story — Signal Zero"</em></span></button>`;
  }

  // The briefing card: title, the route, three bullets, GO.
  const brief = screen('story-briefing', 'Briefing', `
    <div class="sz-brief">
      <canvas data-brief-map width="320" height="320"></canvas>
      <div>
        <div class="sz-meta" data-brief-meta></div>
        <h3 data-brief-title></h3>
        <p class="sz-note" data-brief-line></p>
        <ul data-brief-bullets></ul>
        <div class="sz-go"><button class="primary big" data-go style="width:auto;margin:0">GO</button><span class="sz-count" data-brief-count>Hold SPACE to skip · starts on its own in 20 s</span></div>
      </div>
    </div>`, () => {
    // Back out of the briefing: the chapter is stood down, not left half-started.
    const back = briefBack;
    clearBriefing();
    if (back) back();
    return 'story';
  });
  let briefGo = null;
  let briefBack = null;
  brief.addEventListener('click', (e) => {
    if (e.target.closest('[data-go]')) fireGo();
  });
  function fireGo() {
    const go = briefGo;
    clearBriefing();
    if (go) {
      menus.hide();
      go();
    }
  }
  function clearBriefing() {
    if (U.briefTimer) clearTimeout(U.briefTimer);
    U.briefTimer = null;
    if (U.briefKey) window.removeEventListener('keydown', U.briefKey, true);
    U.briefKey = null;
    briefGo = null;
    briefBack = null;
  }
  function showBriefing(ch, mod, { onGo, onBack = null }) {
    briefBack = onBack;
    const b = mod.briefing || {};
    brief.querySelector('[data-brief-meta]').textContent = `Chapter ${ch.n} of ${STORY_CHAPTER_COUNT} · ${ch.place} · ${ch.when}`;
    brief.querySelector('[data-brief-title]').textContent = ch.title;
    brief.querySelector('[data-brief-line]').textContent = b.line || ch.blurb;
    brief.querySelector('[data-brief-bullets]').innerHTML = (b.bullets || []).map((t) => `<li>${esc(onTouch() ? touchWording(t) : t)}</li>`).join('');
    drawRouteMap(brief.querySelector('[data-brief-map]'), ch, b.route || [], null);
    briefGo = onGo;
    menus.show('story-briefing');
    const started = Date.now();
    const count = brief.querySelector('[data-brief-count]');
    count.textContent = briefCount(20);
    const tick = () => {
      const left = Math.max(0, 20 - Math.round((Date.now() - started) / 1000));
      count.textContent = briefCount(left);
      if (left <= 0) fireGo();
      else U.briefTimer = setTimeout(tick, 1000);
    };
    U.briefTimer = setTimeout(tick, 1000);
    // The briefing is a dialog, not the game: its own Enter (and the space bar
    // the card names) are the form's keys, like every "press Enter" box in menus.js.
    U.briefKey = (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        fireGo();
      }
    };
    window.addEventListener('keydown', U.briefKey, true);
  }

  // The debrief.
  // Back on a result card is its "Story menu" / "Quit to Story menu": it went to the hub with the chapter
  // still running underneath (the flight, the runner, the save's pointer half-moved).
  const debrief = screen('story-debrief', 'Debrief', `<div class="pause-card debrief-card sz-debrief" data-debrief></div>`, () => {
    if (debriefActs && debriefActs.menu) debriefActs.menu();
    return null;
  });
  let debriefActs = null;
  debrief.addEventListener('click', (e) => {
    const b = e.target.closest('[data-dact]');
    if (!b || !debriefActs) return;
    const fn = debriefActs[b.dataset.dact];
    if (fn) fn();
  });
  function showDebrief(ch, verdict, best, acts) {
    debriefActs = acts;
    const next = Save.nextChapter(ch.id, CHAPTERS);
    const rows = (verdict.breakdown || []).map((r) => `<li><span>${esc(r.label)}</span><b>${esc(r.value)}</b></li>`).join('');
    const style = (verdict.style || []).map((s) => `<span class="sz-badge">${esc(s.replace(/-/g, ' '))}</span>`).join('');
    const files = Object.entries(FILES).filter(([, f]) => f.chapter === ch.id);
    const gotFiles = files.filter(([id]) => (D.data.flags.files || []).includes(id)).length;
    debrief.querySelector('[data-debrief]').innerHTML = `
      <h2 class="debrief-title is-good">Chapter ${ch.n} complete — ${esc(ch.title)}</h2>
      <div class="sz-top">${medalHtml(verdict.medal, true)}<div><div class="sz-score">${verdict.score}<span>/100</span></div><div class="sz-note">${esc(String(verdict.medal || '').toUpperCase())} medal${D.data.difficulty === 'ace' ? ' · ACE' : ''}${best && best.medal && best.medal !== verdict.medal ? ` · best ${esc(best.medal)}` : ''}</div></div></div>
      <ul class="sz-rows">${rows}<li><span>Time</span><b>${fmtTime(verdict.time)}</b></li>${files.length ? `<li><span>Kittiwake File</span><b>${gotFiles}/${files.length}${gotFiles < files.length ? ' — still out there' : ''}</b></li>` : ''}${verdict.paid && verdict.paid.credits > 0 ? `<li class="sz-pay" data-story-credits><span>Credits</span><b>+${formatCredits(verdict.paid.credits)}<small>${esc(payNote(verdict.paid, verdict.medal))}</small></b></li>` : ''}</ul>
      ${style ? `<p>${style}</p>` : ''}
      <p class="sz-note">${esc(verdict.note || '')}</p>
      <div class="pause-actions">
        <button class="primary" data-dact="next">${chapterOffered(next) ? `Next chapter — ${esc(next.title)}` : 'Continue'}</button>
        <button data-dact="replay">Replay chapter</button>
        <button data-dact="menu">Story menu</button>
      </div>`;
    menus.show('story-debrief');
  }

  // Failed: a kind line, then Retry from checkpoint.
  const fail = screen('story-fail', 'Not this time', `<div class="pause-card debrief-card" data-fail></div>`, () => {
    if (failActs && failActs.quit) failActs.quit();
    return null;
  });
  let failActs = null;
  fail.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fact]');
    if (!b || !failActs) return;
    const fn = failActs[b.dataset.fact];
    if (fn) fn();
  });
  function showFail(reason, cp, acts) {
    failActs = acts;
    fail.querySelector('[data-fail]').innerHTML = `
      <h2 class="debrief-title is-bad">Not this time</h2>
      <p class="debrief-reason">${esc(reason)}</p>
      <p>Everybody walks away in this simulator. Checkpoint: <b>${esc(cp ? cp.label : 'chapter start')}</b>.</p>
      <div class="pause-actions">
        <button class="primary" data-fact="retry">Retry from checkpoint</button>
        <button data-fact="restart">Restart chapter</button>
        <button data-fact="quit">Quit to Story menu</button>
      </div>`;
    menus.show('story-fail');
  }

  // TO BE CONTINUED.
  const tbc = screen('story-tbc', 'Signal Zero', `<div class="sz-tbc" data-tbc></div>`);
  tbc.addEventListener('click', (e) => {
    if (e.target.closest('[data-tbc-menu]')) menus.show('story');
  });
  function showTbc(last, next, best) {
    tbc.querySelector('[data-tbc]').innerHTML = `
      ${KITTIWAKE(48)}
      <h2>To be continued</h2>
      <p>${next ? `${esc(next.epilogue ? next.title : `Chapter ${next.n} — ${next.title}`)} arrives in the next update.` : 'That is the whole story for now.'}</p>
      ${best && best.medal ? `<p>${medalHtml(best.medal, true)}<br>${esc(`Chapter ${last.n} — ${last.title}`)}: ${esc(best.medal.toUpperCase())} · ${best.score}/100</p>` : ''}
      <p class="sz-note">Your place is saved. Replay any finished chapter from Chapters for gold and the Files.</p>
      <div class="pause-actions" style="justify-content:center"><button class="primary" data-tbc-menu>Story menu</button></div>`;
    menus.show('story-tbc');
  }

  /* ---- the pause menu's story block ------------------------------------ */
  const pauseCard = menus.screens.pause && menus.screens.pause.querySelector('.pause-card');
  if (pauseCard && !pauseCard.querySelector('.sz-pause')) {
    const block = h(`
      <div class="sz-pause" hidden data-sz-pause>
        <div class="sz-ptitle">Signal Zero</div>
        <div class="sz-pline" data-pline></div>
        <div class="sz-pbtns">
          <button data-pact="map">Objectives &amp; map</button>
          <button data-pact="retry">Retry from checkpoint</button>
          <button data-pact="restart">Restart chapter</button>
          <button data-pact="quit">Save &amp; quit</button>
        </div>
        <div class="sz-pmap" data-pmap><canvas width="180" height="180" data-pmap-canvas></canvas><ol data-pmap-list style="margin:0;padding-left:18px;font-size:13px;line-height:1.5"></ol></div>
      </div>`);
    // Skip cinematics and the difficulty are settings, not what you paused for: under More options.
    const opts = menus.addPauseItem('story', { group: 'flight', title: 'Signal Zero', html: `<div class="sz-pset">
      <label><input type="checkbox" data-pskip> Skip cinematics</label>
      <label>Difficulty <select data-pdiff><option value="story">Story</option><option value="pilot">Pilot</option><option value="ace">Ace</option></select></label>
    </div>` });
    opts.hidden = true;
    U.pauseOpts = opts;
    const title = pauseCard.querySelector('h2');
    if (title && title.nextSibling) pauseCard.insertBefore(block, title.nextSibling);
    else pauseCard.appendChild(block);
    block.addEventListener('click', (e) => {
      const b = e.target.closest('[data-pact]');
      if (!b) return;
      e.stopPropagation();
      const a = b.dataset.pact;
      if (a === 'map') {
        const m = block.querySelector('[data-pmap]');
        m.classList.toggle('on');
        if (m.classList.contains('on')) {
          const ch = D.chapter;
          const route = (D.mod && D.mod.briefing && D.mod.briefing.route) || [];
          drawRouteMap(block.querySelector('[data-pmap-canvas]'), ch, route, sim.aircraft ? sim.aircraft.pos : null);
          block.querySelector('[data-pmap-list]').innerHTML = U.trackerItems.map((it) => `<li class="${it.state === 'done' ? 'is-done' : ''}" style="${it.state === 'done' ? 'opacity:.55;text-decoration:line-through' : it.state === 'active' ? 'color:#fff;font-weight:650' : ''}">${esc(touchText(it.text))}</li>`).join('');
        }
      } else if (a === 'retry') {
        sim.wakeAudio && sim.wakeAudio();
        retryFromCheckpoint();
      } else if (a === 'restart') {
        sim.wakeAudio && sim.wakeAudio();
        restartChapter();
      } else if (a === 'quit') {
        sim.wakeAudio && sim.wakeAudio();
        quitToStory();
      }
    });
    opts.querySelector('[data-pskip]').addEventListener('change', (e) => setSkipCinematics(e.target.checked));
    opts.querySelector('[data-pdiff]').addEventListener('change', (e) => setDifficulty(e.target.value));
    U.pauseBlock = block;
  }
  function showPauseBlock(on, info) {
    const b = U.pauseBlock;
    if (!b) return;
    b.hidden = !on;
    U.pauseOpts.hidden = !on;
    if (!on) return;
    b.querySelector('[data-pline]').textContent = info.finale
      ? `${info.chapter} · Chapter complete`
      : `${info.chapter} · Saved at: ${info.checkpoint}${info.storageOk ? '' : ' (this device will not keep saves)'}`;
    // The finale: the chapter is done, there is no checkpoint to go back to (Replay is on the debrief).
    const retry = b.querySelector('[data-pact="retry"]');
    if (retry) retry.hidden = !!info.finale;
    b.querySelector('[data-pmap]').classList.remove('on');
    U.pauseOpts.querySelector('[data-pskip]').checked = !!(D.data && D.data.flags.skipCinematics);
    U.pauseOpts.querySelector('[data-pdiff]').value = D.data ? D.data.difficulty : 'pilot';
  }

  /* ---- the objective tracker ------------------------------------------ */
  function tracker() {
    if (U.tracker) return U.tracker;
    const el = h(`<div id="sz-tracker"><div class="sz-tbox"><div class="sz-ttitle" data-ttitle></div><ol data-tlist></ol></div></div>`);
    /*
     * A card in the HUD's right-hand stack (ui/hud-stack.js), with the
     * mission's other panels: on the left at 38% it ran into the smoke chip,
     * the helicopter's card and the missile panel, and on a phone the story's
     * own coach. Information: in the Clean HUD it folds to the step you are on
     * a few seconds after a step changes (.rs-chip, below).
     */
    const stack = sim.hud && sim.hud.stack;
    if (stack && typeof stack.add === 'function') stack.add(el, { prio: 1.6, id: 'story', info: true });
    else extLayer().appendChild(el);
    U.tracker = el;
    return el;
  }
  function setTracker(items, title) {
    U.trackerItems = items || [];
    if (title != null) U.trackerTitle = title;
    renderTracker();
  }
  function renderTracker() {
    const el = tracker();
    // A step changed (not just a meter moving): the whole list for a few
    // seconds, then (in the Clean HUD) only the step you are on.
    const key = `${U.trackerTitle}|${U.trackerItems.map((it) => `${it.state}:${it.text}`).join('|')}`;
    if (key !== U.trackerKey) {
      U.trackerKey = key;
      const stack = sim.hud && sim.hud.stack;
      if (stack && el.parentNode === stack.el) stack.poke(el);
    }
    el.querySelector('[data-ttitle]').textContent = U.trackerTitle || (D.chapter ? `Chapter ${D.chapter.n} · ${D.chapter.title}` : '');
    el.querySelector('[data-tlist]').innerHTML = U.trackerItems.map((it) => `<li class="is-${it.state || 'todo'}"><span class="sz-dot"></span><span style="flex:1;min-width:0">${esc(touchText(it.text))}${it.note ? `<span class="sz-note">${esc(it.note)}</span>` : ''}${it.meter != null ? `<span class="sz-meter"><i style="width:${Math.round(Math.max(0, Math.min(1, it.meter)) * 100)}%"></i></span>` : ''}</span></li>`).join('');
  }
  function showTracker(on) {
    const el = tracker();
    el.classList.toggle('on', !!on && U.trackerItems.length > 0);
  }
  function refreshTracker() {
    renderTracker();
  }
  function tickTracker() {
    const el = U.tracker;
    if (!el) return;
    // Hidden with the rest of the interface (U), and never over a menu.
    const hud = sim.hud;
    const want = D.active && sim.state === 'flying' && !(hud && hud.hidden) && U.trackerItems.length > 0 && D.phase !== 'cutscene';
    el.classList.toggle('on', want);
  }

  /* ---- the route picture ------------------------------------------------ */
  function drawRouteMap(canvas, ch, route, you) {
    if (!canvas || !ch) return;
    const map = MAPS.find((m) => m.id === ch.map);
    const g = canvas.getContext('2d');
    if (!g) return;
    const W = canvas.width;
    const H = canvas.height;
    g.fillStyle = '#0b1a2c';
    g.fillRect(0, 0, W, H);
    if (!map) return;
    const islands = map.islands || [];
    const pts = [...islands.map((i) => [i.cx, i.cz, i.radius]), ...route.map((p) => [p[0], p[1], 0]), ...(you ? [[you.x, you.z, 0]] : [])];
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const [x, z, r] of pts) {
      minX = Math.min(minX, x - r);
      maxX = Math.max(maxX, x + r);
      minZ = Math.min(minZ, z - r);
      maxZ = Math.max(maxZ, z + r);
    }
    const span = Math.max(maxX - minX, maxZ - minZ) * 1.12 || 1;
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const px = (x) => W / 2 + ((x - cx) / span) * W;
    const pz = (z) => H / 2 + ((z - cz) / span) * H;
    const s = (r) => (r / span) * W;
    // Sea, then islands as soft discs (a chart, not a photograph).
    for (const i of islands) {
      const rr = s(i.radius);
      const grad = g.createRadialGradient(px(i.cx), pz(i.cz), rr * 0.2, px(i.cx), pz(i.cz), rr);
      grad.addColorStop(0, i.peak > 150 ? '#6b6a58' : '#4f7a46');
      grad.addColorStop(0.75, '#3b5a3a');
      grad.addColorStop(1, 'rgba(60,90,70,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(px(i.cx), pz(i.cz), rr, 0, Math.PI * 2);
      g.fill();
    }
    // The runway.
    const ap = map.airport;
    if (ap && ap.runway) {
      const r = ap.runway;
      const hdg = ((ap.headingDeg ?? 90) * Math.PI) / 180;
      const dx = Math.sin(hdg) * r.length * 0.5;
      const dz = -Math.cos(hdg) * r.length * 0.5;
      g.strokeStyle = '#e8eef7';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(px(r.cx - dx), pz(r.cz - dz));
      g.lineTo(px(r.cx + dx), pz(r.cz + dz));
      g.stroke();
    }
    // The route: a dashed amber line with numbered marks.
    if (route.length) {
      g.strokeStyle = '#ffbf47';
      g.lineWidth = 2;
      g.setLineDash([6, 5]);
      g.beginPath();
      route.forEach((p, i) => (i ? g.lineTo(px(p[0]), pz(p[1])) : g.moveTo(px(p[0]), pz(p[1]))));
      g.stroke();
      g.setLineDash([]);
      // The labels: kept inside the chart and off one another (chapter 3's "runway 27" sat on "the fjord",
      // and "air start" ran off the right edge as "ai"). Each tries right, left, above and below its mark.
      const placed = route.map((p) => ({ x: px(p[0]) - 8, y: pz(p[1]) - 8, w: 16, h: 16 }));
      const hits = (r) => placed.some((q) => r.x < q.x + q.w && r.x + r.w > q.x && r.y < q.y + q.h && r.y + r.h > q.y);
      g.font = '600 10px "Jost", Arial, sans-serif';
      const labelAt = route.map((p) => {
        if (!p[2]) return null;
        const x = px(p[0]);
        const y = pz(p[1]);
        const w = Math.ceil(g.measureText(p[2]).width) + 2;
        const tries = [[x + 10, y - 6], [x - 10 - w, y - 6], [x - w / 2, y - 22], [x - w / 2, y + 10], [x + 8, y - 20], [x + 8, y + 8], [x - 8 - w, y - 20], [x - 8 - w, y + 8]];
        const inside = (r) => r.x >= 4 && r.y >= 4 && r.x + r.w <= W - 4 && r.y + r.h <= H - 18;
        let best = null;
        for (const [tx, ty] of tries) {
          const r = { x: tx, y: ty, w, h: 12 };
          if (inside(r) && !hits(r)) {
            best = r;
            break;
          }
          if (!best && inside(r)) best = { ...r, fallback: true };
        }
        if (!best) best = { x: Math.max(4, Math.min(W - 4 - w, x + 10)), y: Math.max(4, Math.min(H - 30, y - 6)), w, h: 12 };
        delete best.fallback;
        placed.push(best);
        return best;
      });
      route.forEach((p, i) => {
        g.fillStyle = '#ffbf47';
        g.beginPath();
        g.arc(px(p[0]), pz(p[1]), 7, 0, Math.PI * 2);
        g.fill();
        g.fillStyle = '#0b1220';
        g.font = '700 10px "Jost", Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(i + 1), px(p[0]), pz(p[1]) + 0.5);
        const at = labelAt[i];
        if (p[2] && at) {
          g.font = '600 10px "Jost", Arial, sans-serif';
          g.textAlign = 'left';
          g.textBaseline = 'middle';
          // A dark backing so a label over an island still reads.
          g.fillStyle = 'rgba(11,26,44,0.72)';
          g.fillRect(at.x - 2, at.y, at.w + 2, at.h);
          g.fillStyle = '#eaf1fb';
          g.fillText(p[2], at.x, at.y + at.h / 2 + 0.5);
        }
      });
    }
    if (you) {
      g.fillStyle = '#7ee8b2';
      g.beginPath();
      g.arc(px(you.x), pz(you.z), 5, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = 'rgba(234,241,251,0.7)';
    g.font = '700 10px "Jost", Arial, sans-serif';
    g.textAlign = 'left';
    g.fillText(map.name.toUpperCase(), 8, H - 8);
  }

  const api = { refreshCard, showBriefing, showDebrief, showFail, showTbc, showPauseBlock, setTracker, showTracker, refreshTracker, tickTracker, drawRouteMap, renderHub };
  // Repaint the front page now that the Story card is in the table.
  menus.applyGameUi();
  return api;
}

function fmtTime(s) {
  const v = Math.max(0, Math.round(s || 0));
  return `${Math.floor(v / 60)}m ${String(v % 60).padStart(2, '0')}s`;
}

export { TITLE };
