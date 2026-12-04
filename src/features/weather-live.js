/**
 * THE WEATHER TEAM's door: live weather events, weather emergencies, the
 * cockpit weather radar and the seasons — one feature, in the features
 * bundle (after the menu), so the first load carries none of it but four
 * numbers on the ground (terrain.js SEASON_LOOK).
 *
 *   live weather   ./weather/live-rules.js: fronts, showers, dawn fog over
 *                  the water, wind shifts, gusts building, storm cells, laid
 *                  over the random sky's phases (world/wx.js) every frame,
 *                  smoothly; the tower says what changes ("wind now 2 7 0 at
 *                  18 gusting 28", "visibility reducing in rain")
 *   emergencies    ./weather/emergencies.js (rules: emergency-rules.js)
 *   the radar      ./weather/radar.js, fetched the first time it is wanted
 *   the seasons    ./weather/seasons.js (rules: season-rules.js)
 *
 * Settings → Flying → Weather: Live weather (on / changes slowly / off),
 * Weather emergencies (off / rare / sometimes), Season (auto / spring /
 * summer / autumn / winter), Weather radar on the minimap. The pause menu's
 * World tab has the same as buttons (touch), and the touch SYSTEMS sheet has
 * WX RADAR, its RANGE and ANTI-ICE. Keys: F9 radar, F4 its range, F2
 * anti-ice (Settings → Controls moves them).
 *
 * Off in multiplayer (the host's weather is everybody's), and the fixed
 * skies ("Clear always" …) stay exactly as chosen: live events ride only on
 * the Random sky.
 */
import { registerExtension } from '../game/extensions.js';
import { registerActions, isKey } from '../flight/input.js';
import { provide } from '../core/late.js';
import { WxSystem, finishCond, windWords, visibilityWords, GUST_MAX_KTS, WIND_MAX_KTS } from '../world/wx.js';
import { inGame } from './mpplay/shared.js';
import { LiveWx, LIVE_SETTINGS, LIVE_PACE, liveLine, compassWord } from './weather/live-rules.js';
import { EMERGENCY_SETTINGS } from './weather/emergency-rules.js';
import { SEASON_CHOICES, SEASON_WORDS } from './weather/season-rules.js';
import * as EM from './weather/emergencies.js';
import { SEASON, applySeason, installSeasonBias, seasonSetting, oatAt, freezingLevel } from './weather/seasons.js';
import * as self from './weather-live.js';

const AIR = ['plane', 'heli'];
registerActions({
  wxRadar: { label: 'Weather radar on / off (airliners and jets)', group: 'Flying', ctx: ['plane'], default: ['F9'] },
  wxRadarRange: { label: 'Weather radar range: 10 / 20 / 40 / 80 NM', group: 'Flying', ctx: ['plane'], default: ['F4'] },
  antiIce: { label: 'Anti-ice (carb heat in a piston single) on / off', group: 'Flying', ctx: AIR, default: ['F2'] },
});

export const LIVE = {
  sim: null,
  live: null,
  wxRef: null,
  enabled: false,
  fade: 0,
  setting: 'on',
  lastLineAt: -1e9,
  lastWind: null,
  windCheckT: 0,
  lines: [],
  news: [],
  radar: null,
  radarLoading: null,
  uiBuilt: false,
};

export function liveSetting(sim) {
  const s = sim && sim.settings && sim.settings.liveWeather;
  return LIVE_SETTINGS.includes(s) ? s : 'on';
}
export function emergencySetting(sim) {
  const s = sim && sim.settings && sim.settings.wxEmergencies;
  return EMERGENCY_SETTINGS.includes(s) ? s : 'rare';
}

/* ---------------------------------------------------------- the live layer */

/*
 * Over the random sky's own update: its phases at the setting's pace, then
 * this flight's events laid over the blend, then the derived fields (the fog
 * the renderer draws) worked out again. The Weather reads wx.cond and
 * wx.wind straight after (weather.js update → _applyWxWind).
 */
const baseUpdate = WxSystem.prototype.update;
WxSystem.prototype.update = function updateWithLiveWeather(dt, obs) {
  const sim = LIVE.sim;
  const mine = !!sim && sim.weather && sim.weather.wx === this && (LIVE.enabled || LIVE.fade > 0);
  const rate = mine && LIVE.enabled ? (LIVE_PACE[LIVE.setting] || LIVE_PACE.on).phaseRate : 1;
  const news = baseUpdate.call(this, dt * rate, obs);
  if (mine) {
    try {
      layLive(sim, this, dt);
    } catch (e) {
      LIVE.enabled = false;
      console.error('[weather-live] the live layer threw and is off for this session:', e);
    }
  }
  return news;
};

const CTX = { climate: 'temperate', season: 'summer', hour: 12, sunElevDeg: null, phase: 'fair' };
const APPLY = { gustMax: GUST_MAX_KTS, windMax: WIND_MAX_KTS + 4, sunElevDeg: null, scale: 1 };
function layLive(sim, wx, dt) {
  if (LIVE.wxRef !== wx || !LIVE.live) {
    if (!LIVE.enabled) return;
    LIVE.wxRef = wx;
    LIVE.fade = 1; // a new sky starts with its layer in (it has no events yet)
    LIVE.live = new LiveWx(wx.seed ^ 0x2f6b, { setting: LIVE.setting, cold: SEASON.climate === 'cold' });
    LIVE.lastWind = null;
  }
  const L = LIVE.live;
  L.setSetting(LIVE.setting === 'off' ? 'on' : LIVE.setting);
  const w = sim.weather;
  const sun = w.sun;
  // The layer fades in and out over half a minute (switched off, a disaster's sky, the menu): never a snap.
  LIVE.fade = Math.max(0, Math.min(1, LIVE.fade + (LIVE.enabled ? dt : -dt) / 30));
  // Two objects for the whole flight, refilled each frame: nothing made per frame.
  CTX.climate = SEASON.climate; CTX.season = SEASON.season; CTX.hour = w.hour; CTX.sunElevDeg = sun ? sun.elevDeg : null; CTX.phase = wx.cond.phase;
  const news = LIVE.enabled ? L.update(dt, CTX) : null;
  APPLY.sunElevDeg = w.clockRate > 0 && sun ? sun.elevDeg : null;
  APPLY.scale = LIVE.fade;
  L.apply(wx.cond, wx.wind, APPLY);
  finishCond(wx.cond);
  if (news) onNews(sim, news);
}

function words(sim) {
  const w = sim.weather;
  return {
    wind: windWords(w.windDirDeg, w.windSpeedKts, w.gustKts, { radio: true }),
    windText: windWords(w.windDirDeg, w.windSpeedKts, w.gustKts),
    vis: visibilityWords(w.cond),
    field: (sim.atc && sim.atc.field) || 'Kestrel',
    fromWord: compassWord(w.windDirDeg),
  };
}

function onNews(sim, news) {
  LIVE.news.push({ kind: news.kind, ev: news.ev.kind, at: Math.round(sim.weather.time_s) });
  if (LIVE.news.length > 40) LIVE.news.shift();
  if (sim.state !== 'flying') return;
  const wd = words(sim);
  const line = liveLine(news, wd);
  const short = {
    start: { front: 'A front is moving in — the wind will veer', shower: 'A shower is coming through', dawnFog: 'Fog forming over the water', cell: 'A storm cell is building nearby', gusts: 'Gusts building', windShift: '' },
    peak: { front: `Front passing — ${wd.windText}` },
    end: { front: `Front through — ${wd.windText}`, windShift: `Wind shifted — ${wd.windText}`, shower: 'The shower has passed', dawnFog: 'The fog is lifting', cell: 'The storm cell has moved off', gusts: 'Gusts easing' },
  }[news.kind];
  const toast = short && short[news.ev.kind];
  if (toast && sim.hud) sim.hud.notify(toast, 'info', 4);
  if (line) radio(sim, line, news.ev.kind === 'dawnFog' || news.ev.kind === 'cell' ? 1 : 0);
}

/** A weather line on the radio: never more than one a minute. */
function radio(sim, text, urgency = 0, force = false) {
  const t = sim.weather.time_s;
  if (!force && t - LIVE.lastLineAt < 60) return false;
  LIVE.lastLineAt = t;
  LIVE.lines.push(text);
  if (LIVE.lines.length > 30) LIVE.lines.shift();
  LIVE.lastWind = { dir: sim.weather.windDirDeg, kts: sim.weather.windSpeedKts, gust: sim.weather.gustKts };
  if (sim.atc && typeof sim.atc.say === 'function') {
    try {
      sim.atc.say(text, 'tower', urgency);
    } catch (e) {
      /* the radio is busy elsewhere */
    }
  }
  return true;
}

/** ATIS-like: when the wind has moved on from what was last said (20°, 6 kt, or the gusts by 8), the tower says the new one. */
function windCheck(sim, dt) {
  LIVE.windCheckT += dt;
  if (LIVE.windCheckT < 15) return;
  LIVE.windCheckT = 0;
  const w = sim.weather;
  const now = { dir: w.windDirDeg, kts: w.windSpeedKts, gust: w.gustKts };
  if (!LIVE.lastWind) {
    LIVE.lastWind = now;
    return;
  }
  const d = Math.abs(((now.dir - LIVE.lastWind.dir + 540) % 360) - 180);
  const moved = (d >= 20 && now.kts >= 5) || Math.abs(now.kts - LIVE.lastWind.kts) >= 6 || Math.abs(now.gust - LIVE.lastWind.gust) >= 8;
  if (!moved) return;
  const wd = words(sim);
  radio(sim, `All aircraft, ${wd.field} Tower. ${wd.wind[0].toUpperCase() + wd.wind.slice(1)}${wd.vis ? `, ${wd.vis}` : ''}.`);
}

/* ------------------------------------------------------------- the radar */

function loadRadar() {
  if (LIVE.radar) return Promise.resolve(LIVE.radar);
  if (!LIVE.radarLoading) {
    LIVE.radarLoading = import('./weather/radar.js').then((m) => {
      LIVE.radar = m;
      style(m.RADAR_CSS, 'wxr-style');
      return m;
    });
  }
  return LIVE.radarLoading;
}

export async function toggleRadar(sim, force) {
  const R = await loadRadar();
  const on = R.setOpen(sim, force === undefined ? !R.RADAR.open : !!force);
  if (sim.hud) {
    if (on && !R.radarFitted(sim)) sim.hud.notify('No weather radar in this aircraft — the minimap can show the rain', 'info', 3.5);
    else sim.hud.notify(on ? `Weather radar on — ${R.RADAR.rangeNm} NM` : 'Weather radar off', 'info', 2);
  }
  paintUi(sim);
  return on;
}

export async function radarRange(sim) {
  const R = await loadRadar();
  if (!R.RADAR.open) R.setOpen(sim, true);
  const nm = R.cycleRange();
  if (sim.hud) sim.hud.notify(`Weather radar ${nm} NM`, 'info', 1.8);
  paintUi(sim);
  return nm;
}

async function syncMapOverlay(sim) {
  const want = !!(sim.settings && sim.settings.wxRadarMap);
  if (!want && !LIVE.radar) return;
  const R = await loadRadar();
  R.setMapOverlay(sim, want);
}

/* --------------------------------------------------------------- the UI */

function style(css, id) {
  if (typeof document === 'undefined' || document.getElementById(id)) return;
  const s = document.createElement('style');
  s.id = id;
  s.textContent = css;
  document.head.appendChild(s);
}

const LIVE_WORDS = { on: 'On — the weather changes as you fly', slow: 'Changes slowly', off: 'Off — the Random sky as it was' };
const EMG_WORDS = { off: 'Off', rare: 'Rare (default)', sometimes: 'Sometimes' };

function seasonLabel(sim) {
  const s = seasonSetting(sim);
  return s === 'auto' ? `Auto (${SEASON_WORDS[SEASON.season] || ''})` : SEASON_WORDS[s];
}

/** The Settings → Flying block, the pause menu's buttons and the touch sheet. */
function buildUi(sim) {
  if (typeof document === 'undefined') return;
  const settings = sim.menus && sim.menus.screens && sim.menus.screens.settings;
  if (settings && !settings.querySelector('[data-wx-settings]')) {
    const panel = settings.querySelector('[data-panel="flight"]');
    if (panel) {
      const box = document.createElement('div');
      box.dataset.wxSettings = '';
      box.innerHTML = `<h3 class="fail-heading">Weather</h3>
        <label class="field"><span>Live weather</span><select data-set="liveWeather">${LIVE_SETTINGS.map((k) => `<option value="${k}">${LIVE_WORDS[k]}</option>`).join('')}</select></label>
        <label class="field"><span>Weather emergencies — icing, lightning, windshear, hail, turbulence, gusts (Free Flight)</span><select data-set="wxEmergencies">${EMERGENCY_SETTINGS.map((k) => `<option value="${k}">${EMG_WORDS[k]}</option>`).join('')}</select></label>
        <label class="field"><span>Season</span><select data-set="season">${SEASON_CHOICES.map((k) => `<option value="${k}">${k === 'auto' ? 'Auto — by the real date' : SEASON_WORDS[k]}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" data-set="wxRadarMap"><span>Weather radar on the minimap — rain and storm cells in green, yellow and red</span></label>
        <p class="hint">Live weather rides on the Random sky: fronts move through, showers pass, fog forms over the water at dawn and lifts, the wind shifts and the gusts build, and the tower tells you. The fixed skies stay as you chose them. Emergencies are occasional, only where the weather makes them possible, one at a time, never in a lesson, Flight School or the Story, and never scored. The season changes the ground, the trees, the sun's height and the length of the day, and the kind of weather you get. The airliners and the jets have a weather radar (F9, or SYSTEMS → WX RADAR).</p>`;
      const after = panel.querySelector('[data-set="randomWinds"]');
      const anchor = after && after.closest('label');
      if (anchor && anchor.nextSibling) panel.insertBefore(box, anchor.nextSibling);
      else panel.appendChild(box);
      const s = sim.settings || {};
      box.querySelector('[data-set="liveWeather"]').value = liveSetting(sim);
      box.querySelector('[data-set="wxEmergencies"]').value = emergencySetting(sim);
      box.querySelector('[data-set="season"]').value = seasonSetting(sim);
      box.querySelector('[data-set="wxRadarMap"]').checked = !!s.wxRadarMap;
      // menus.js saves any [data-set] (applySetting); these follow the change at once.
      box.addEventListener('change', () => setTimeout(() => settingsChanged(sim), 0));
    }
  }
  if (sim.menus && sim.menus.addPauseItem && !LIVE.pauseBox) {
    const fold = sim.menus.addPauseItem('weather', { group: 'world', title: 'Weather',
      html: `<button data-wx-p="live"></button><button data-wx-p="emg"></button><button data-wx-p="season"></button><button data-wx-p="radar"></button><button data-wx-p="map"></button>
        <p class="hint tiny">Live weather, emergencies and the season are saved with your settings. The radar is in the airliners and the jets.</p>` });
    if (fold) {
      LIVE.pauseBox = fold;
      fold.addEventListener('click', (e) => {
        const b = e.target.closest('[data-wx-p]');
        if (!b) return;
        e.preventDefault();
        pauseAction(sim, b.dataset.wxP);
      });
    }
  }
  LIVE.uiBuilt = true;
  paintUi(sim);
}

function cycle(list, v) {
  return list[(list.indexOf(v) + 1) % list.length];
}

function saveSetting(sim, key, value) {
  sim.settings = sim.settings || {};
  sim.settings[key] = value;
  try {
    if (typeof sim.applySetting === 'function') sim.applySetting(key, value);
  } catch (e) {
    /* saved below at worst for this session */
  }
  const sel = sim.menus && sim.menus.screens && sim.menus.screens.settings && sim.menus.screens.settings.querySelector(`[data-set="${key}"]`);
  if (sel) {
    if (sel.type === 'checkbox') sel.checked = !!value;
    else sel.value = value;
  }
  settingsChanged(sim);
}

export function pauseAction(sim, what) {
  if (what === 'live') saveSetting(sim, 'liveWeather', cycle(LIVE_SETTINGS, liveSetting(sim)));
  else if (what === 'emg') saveSetting(sim, 'wxEmergencies', cycle(EMERGENCY_SETTINGS, emergencySetting(sim)));
  else if (what === 'season') saveSetting(sim, 'season', cycle(SEASON_CHOICES, seasonSetting(sim)));
  else if (what === 'map') saveSetting(sim, 'wxRadarMap', !(sim.settings && sim.settings.wxRadarMap));
  else if (what === 'radar') toggleRadar(sim);
  paintUi(sim);
}

function paintUi(sim) {
  const f = LIVE.pauseBox;
  if (f) {
    const set = (k, t) => {
      const b = f.querySelector(`[data-wx-p="${k}"]`);
      if (b && b.textContent !== t) b.textContent = t;
    };
    const ls = liveSetting(sim);
    set('live', `Live weather: ${ls === 'slow' ? 'changes slowly' : ls}`);
    set('emg', `Weather emergencies: ${emergencySetting(sim)}`);
    set('season', `Season: ${seasonLabel(sim)}`);
    set('radar', `Weather radar: ${LIVE.radar && LIVE.radar.RADAR.open ? 'on' : 'off'}`);
    set('map', `Rain on the minimap: ${sim.settings && sim.settings.wxRadarMap ? 'on' : 'off'}`);
  }
  if (LIVE.sheet) {
    const t = `${EM.antiIceWord(sim)}: ${EM.E.antiIce ? 'ON' : 'OFF'}`;
    if (LIVE.sheet.anti.textContent !== t) LIVE.sheet.anti.textContent = t;
    LIVE.sheet.anti.classList.toggle('is-on', EM.E.antiIce);
    const r = LIVE.radar && LIVE.radar.RADAR.open;
    const rt = r ? `WX RADAR: ON` : 'WX RADAR';
    if (LIVE.sheet.radar.textContent !== rt) LIVE.sheet.radar.textContent = rt;
    LIVE.sheet.radar.classList.toggle('is-on', !!r);
  }
}

/** The touch SYSTEMS sheet: a Weather row (built once a touch layer exists). */
function touchButtons(sim) {
  const tc = sim.touch;
  if (!tc || !tc.sheets || !tc.sheets.systems || typeof tc.sheetButton !== 'function') return;
  if (LIVE.sheet && LIVE.sheet.tc === tc) return;
  const Y = tc.sheets.systems;
  const label = tc.sheetLabel(Y, 'Weather');
  const radar = tc.sheetButton(Y, 'WX RADAR', 'wxRadar');
  const range = tc.sheetButton(Y, 'RADAR RANGE', 'wxRadarRange');
  const anti = tc.sheetButton(Y, 'ANTI-ICE: OFF', 'antiIce', { wide: true });
  LIVE.sheet = { tc, label, radar, range, anti };
  paintUi(sim);
}

export function hudAction(sim, a) {
  if (a === 'wxRadar') {
    toggleRadar(sim);
    return true;
  }
  if (a === 'wxRadarRange') {
    radarRange(sim);
    return true;
  }
  if (a === 'antiIce') {
    EM.toggleAntiIce(sim);
    paintUi(sim);
    return true;
  }
  return false;
}

/* ------------------------------------------------------------- the settings */

function settingsChanged(sim) {
  LIVE.setting = liveSetting(sim);
  applySeason(sim);
  syncMapOverlay(sim);
  paintUi(sim);
}

function enabledFor(sim) {
  const w = sim && sim.weather;
  if (!w || !w.isRandom || w._tempCond) return false;
  if (LIVE.setting === 'off') return false;
  if (sim.state !== 'flying' && sim.state !== 'paused') return false;
  try {
    if (inGame()) return false;
  } catch (e) {
    /* no multiplayer loaded */
  }
  return true;
}

/* ------------------------------------------------------------- the feature */

registerExtension({
  id: 'weather-live',
  install(sim) {
    LIVE.sim = sim;
    sim.__wxLive = { oatAt: (altM) => oatAt(sim, altM), freezingLevel: () => freezingLevel(sim) };
    style(EM.CUE_CSS, 'wxe-style');
    installSeasonBias();
    LIVE.setting = liveSetting(sim);
    buildUi(sim);
    applySeason(sim);
    syncMapOverlay(sim);
  },
  buildWorld(sim) {
    LIVE.sim = sim;
    // A new world: its trees and its map's climate (the World Map's sun only).
    applySeason(sim);
  },
  startMode(sim) {
    LIVE.sim = sim;
    LIVE.setting = liveSetting(sim);
    LIVE.live = null;
    LIVE.wxRef = null;
    LIVE.lastWind = null;
    LIVE.lastLineAt = -1e9;
    EM.reset(sim, 'stop');
    applySeason(sim);
    buildUi(sim);
    syncMapOverlay(sim);
  },
  stop(sim) {
    EM.reset(sim, 'stop');
    if (LIVE.radar) LIVE.radar.setOpen(sim, false);
    LIVE.enabled = false;
    paintUi(sim);
  },
  update(sim, dt) {
    LIVE.sim = sim;
    LIVE.enabled = enabledFor(sim);
    if (sim.state !== 'flying') return;
    if (!LIVE.uiBuilt) buildUi(sim);
    if (sim.touch) touchButtons(sim);
    if (LIVE.enabled) windCheck(sim, dt);
    if (!inGameSafe()) EM.update(sim, dt);
    if (LIVE.radar) LIVE.radar.tick(sim, dt);
    LIVE.paintT = (LIVE.paintT || 0) + dt;
    if (LIVE.paintT > 0.5) {
      LIVE.paintT = 0;
      paintUi(sim);
    }
  },
  key(sim, code, down, e) {
    if (!down || (e && e.repeat)) return false;
    if (isKey(sim, 'wxRadar', code)) {
      toggleRadar(sim);
      return true;
    }
    if (isKey(sim, 'wxRadarRange', code)) {
      radarRange(sim);
      return true;
    }
    if (isKey(sim, 'antiIce', code)) {
      EM.toggleAntiIce(sim);
      paintUi(sim);
      return true;
    }
    return false;
  },
  hudAction(sim, a) {
    return hudAction(sim, a);
  },
  devActions: [
    { label: 'Weather: a front now', hint: 'Live weather: a front moves through (Random sky)', run: (sim) => forceLive(sim, 'front') },
    { label: 'Weather: a shower now', hint: 'Live weather: a shower passes', run: (sim) => forceLive(sim, 'shower') },
    { label: 'Weather emergency: icing', hint: 'Ice builds now; ANTI-ICE (F2) clears it', run: (sim) => EM.force(sim, 'icing') },
    { label: 'Weather emergency: lightning', hint: 'A strike: avionics out for a few seconds', run: (sim) => EM.force(sim, 'lightning') },
    { label: 'Weather emergency: windshear', hint: 'A microburst now', run: (sim) => EM.force(sim, 'windshear') },
    { label: 'Weather emergency: turbulence', hint: 'Severe turbulence now', run: (sim) => EM.force(sim, 'turbulence') },
  ],
});

function inGameSafe() {
  try {
    return inGame();
  } catch (e) {
    return false;
  }
}

/** Start a live event now (the tests, the Dev panel): returns it, or null when the sky is not the Random one. */
export function forceLive(sim, kind, opts = {}) {
  const w = sim && sim.weather;
  if (!w || !w.isRandom || !w.wx) return null;
  if (LIVE.wxRef !== w.wx || !LIVE.live) {
    LIVE.wxRef = w.wx;
    LIVE.live = new LiveWx(w.wx.seed ^ 0x2f6b, { setting: LIVE.setting, cold: SEASON.climate === 'cold' });
    LIVE.fade = 1;
  }
  return LIVE.live.force(kind, opts);
}

/** For the tests and the console. */
export const __weatherLive = { LIVE, EM: EM.E, SEASON, emergencies: EM, applySeason, loadRadar, forceLive };
provide('weather-live', self);
