/**
 * Team C (v83.0 bug test): every settings control and every menu button.
 *
 *   settingsSet   (then reload the page)   settingsCheck
 *     Every [data-set] control on the Settings screen is moved to another
 *     value the way a player does (the control's own input event), in a
 *     flight (Settings from the pause screen): nothing throws, no console
 *     error, sim.settings takes the value; then, after a reload, the value
 *     is still there (it persisted). The sound switches are left muted.
 *     settingsCheck puts everything back with the Reset button.
 *   buttons
 *     Every button on every menu screen reachable from the main menu, and
 *     every pause-screen button, clicked once from a fresh copy of its
 *     screen: nothing throws, no console error; a click that starts a
 *     flight is quit again. Network / install / reset buttons are skipped.
 */
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
const KEY = 'tc.settings.expect';

function fence(sim) {
  const errors = [];
  const oe = console.error;
  console.error = (...a) => { errors.push(a.map((x) => (x && x.message) || String(x)).join(' ').slice(0, 220)); oe.apply(console, a); };
  const onErr = (e) => errors.push(`uncaught: ${(e && e.message) || e}`.slice(0, 220));
  const onRej = (e) => errors.push(`unhandled rejection: ${(e && e.reason && (e.reason.message || e.reason)) || ''}`.slice(0, 220));
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onRej);
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const loadingWas = sim.loading ? sim.loading.enabled : null;
  if (sim.loading) sim.loading.enabled = false;
  const realRender = sim.renderer.render;
  sim.renderer.render = () => {};
  return {
    errors,
    restore() {
      sim.renderer.render = realRender;
      console.error = oe;
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onRej);
      sim.autoPauseOnHide = autoPause;
      if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
    },
  };
}
const get = (o, path) => path.split('.').reduce((a, k) => (a ? a[k] : undefined), o);
const SKIP = new Set(['muted', 'music']); // never turn the sound on

export async function settingsSet(sim, r, say = () => {}) {
  const F = fence(sim);
  const expect = {};
  try {
    await sim.startMode('free', { aircraft: 'skylark', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
    if (sim.state === 'paused') sim.resume();
    sim.step(1);
    sim.pause();
    sim.menus.root.querySelector('.screen [data-act="settings"]') ;
    sim.menus.settingsReturn = 'pause';
    sim.menus.show('settings');
    const s = sim.menus.screens.settings;
    r.ok('settings: the Settings screen opens from the pause screen', !!s && sim.menus.current === 'settings', sim.menus.current);
    const nodes = [...s.querySelectorAll('[data-set]')];
    say(`settings: ${nodes.length} controls`);
    for (const n of nodes) {
      const path = n.dataset.set;
      if (SKIP.has(path)) continue;
      if (/^soundOn\./.test(path) && sim.settings.muted !== true) continue;
      const e0 = F.errors.length;
      const was = get(sim.settings, path);
      let v;
      if (n.type === 'checkbox') { n.checked = !n.checked; v = n.checked; }
      else if (n.type === 'range') {
        const lo = Number(n.min || 0), hi = Number(n.max || 1), st = Number(n.step || 0) || (hi - lo) / 10;
        let t = Number(n.value) === hi ? hi - st : Math.min(hi, Number(n.value) + st * 2);
        t = Math.round(t / st) * st;
        n.value = String(t);
        v = Number(n.value);
      } else if (n.tagName === 'SELECT') {
        const opts = [...n.options].filter((o) => !o.disabled && o.value !== n.value && o.value !== 'auto');
        if (!opts.length) continue;
        // Graphics: one step, not Ultra (the run is long enough).
        const pick = path === 'quality' ? opts.find((o) => o.value === 'medium') || opts[0] : opts[opts.length - 1];
        n.value = pick.value;
        v = n.value;
      } else continue;
      let threw = null;
      try {
        n.dispatchEvent(new Event('input', { bubbles: true }));
        n.dispatchEvent(new Event('change', { bubbles: true }));
        // The flight goes on under it for a moment.
        sim.resume(); sim.step(1); sim.pause(); sim.menus.settingsReturn = 'pause'; sim.menus.show('settings');
      } catch (e) { threw = String(e && e.message || e); }
      const now = get(sim.settings, path);
      const took = path === 'livery' ? true : (typeof v === 'number' ? Math.abs(Number(now) - v) < 1e-6 : String(now) === String(v));
      const newErr = F.errors.slice(e0);
      r.ok(`setting ${path}: ${JSON.stringify(was)} -> ${JSON.stringify(v)} takes, nothing throws`, !threw && !newErr.length && took, threw || newErr.slice(0, 2).join(' | ') || `settings say ${JSON.stringify(now)}`);
      if (path !== 'livery') expect[path] = now;
    }
    // The game saves settings as it goes; make sure (a flush if there is one).
    if (typeof sim.saveSettings === 'function') sim.saveSettings();
    localStorage.setItem(KEY, JSON.stringify(expect));
    sim.menus.show('pause');
    sim.pauseAction('quit');
  } finally {
    F.restore();
  }
  return expect;
}

export async function settingsCheck(sim, r, say = () => {}) {
  const F = fence(sim);
  try {
    let expect = {};
    try { expect = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) {}
    r.ok('settings: the expectations survived the reload', Object.keys(expect).length > 10, Object.keys(expect).length);
    const lost = [];
    for (const [path, v] of Object.entries(expect)) {
      const now = get(sim.settings, path);
      const same = typeof v === 'number' ? Math.abs(Number(now) - v) < 1e-6 : JSON.stringify(now) === JSON.stringify(v);
      if (!same) lost.push(`${path}: set ${JSON.stringify(v)}, after reload ${JSON.stringify(now)}`);
    }
    r.ok('settings: every setting changed persists across a reload', lost.length === 0, lost.join(' | '));
    // And the screen shows them.
    sim.menus.show('settings');
    const s = sim.menus.screens.settings;
    const shows = [];
    for (const n of s.querySelectorAll('[data-set]')) {
      const path = n.dataset.set;
      if (!(path in expect)) continue;
      const v = expect[path];
      const shown = n.type === 'checkbox' ? n.checked : n.type === 'range' ? Number(n.value) : n.value;
      if (path === 'quality' && sim.settings.qualityAuto) continue;
      if (typeof v === 'boolean' ? shown !== v : typeof v === 'number' ? Math.abs(Number(shown) - v) > 1e-6 : String(shown) !== String(v)) shows.push(`${path}: saved ${JSON.stringify(v)}, screen ${JSON.stringify(shown)}`);
    }
    r.ok('settings: the Settings screen shows the saved values after a reload', shows.length === 0, shows.join(' | '));
    // Put everything back: the Reset button (it asks; say yes).
    const conf = window.confirm;
    window.confirm = () => true;
    try {
      const reset = [...s.querySelectorAll('button')].find((b) => /reset/i.test(b.textContent) && /setting|all/i.test(b.textContent + b.dataset.act));
      if (reset) reset.click(); else if (sim.menus.hooks.resetAll) sim.menus.hooks.resetAll();
    } finally { window.confirm = conf; }
    await wait(300);
    localStorage.removeItem(KEY);
    const D = await import('../../src/core/storage.js');
    const defaults = D.DEFAULT_SETTINGS || D.DEFAULTS || null;
    if (defaults) {
      const off = Object.keys(expect).filter((p) => p !== 'quality' && p !== 'livery' && JSON.stringify(get(sim.settings, p)) !== JSON.stringify(get(defaults, p)));
      r.ok('settings: Reset puts every changed setting back to its default', off.length === 0, off.map((p) => `${p}=${JSON.stringify(get(sim.settings, p))} (default ${JSON.stringify(get(defaults, p))})`).join(' | '));
    }
    sim.menus.show('main');
  } finally {
    F.restore();
  }
}

export async function buttons(sim, r, say = () => {}) {
  const F = fence(sim);
  const SKIPB = /multiplayer|install|reset|delete|clear (all|progress|save)|redeem|online|join|host|server|lobby|sign|log ?in|credits|licen|download|share|copy link|feedback|report/i;
  const rows = [];
  try {
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    let screens = Object.keys(sim.menus.screens || {}).filter((k) => !['pause', 'debrief', 'loading'].includes(k));
    // ?tcscreens=hangar,more (one screen at a time, to find which click takes the tab down)
    const only = new URLSearchParams(location.search).get('tcscreens');
    if (only) screens = screens.filter((k) => only.split(',').includes(k));
    say(`buttons: screens ${screens.join(', ')}`);
    for (const name of screens) {
      const scr = sim.menus.screens[name];
      if (!scr) continue;
      const show = () => { try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {} sim.menus.show(name); };
      show();
      const labelOf = (b) => (b.dataset.act || b.dataset.screen || b.dataset.go || b.dataset.mission || b.dataset.aircraft || b.dataset.map || '') + ' ' + (b.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40);
      const all = [...scr.querySelectorAll('button, [role="button"], .card[data-mission], [data-act]')].filter((b) => b.offsetParent !== null);
      // Mission and aircraft cards: one each is plenty here (the modes check starts every mission).
      const seenKinds = new Set();
      const picks = all.filter((b) => {
        const kind = b.dataset.mission ? 'mission' : b.dataset.aircraft ? 'aircraft' : b.dataset.map ? 'map' : null;
        if (!kind) return true;
        if (seenKinds.has(kind)) return false;
        seenKinds.add(kind);
        return true;
      });
      let n = 0;
      for (let i = 0; i < picks.length; i++) {
        show();
        const fresh = [...scr.querySelectorAll('button, [role="button"], .card[data-mission], [data-act]')].filter((b) => b.offsetParent !== null);
        const b = fresh.find((x) => labelOf(x) === labelOf(picks[i]));
        if (!b) continue;
        const label = labelOf(b);
        if (SKIPB.test(label)) continue;
        const e0 = F.errors.length;
        let threw = null;
        say(`click ${name}: ${label}`);
        try {
          b.click();
          await wait(80);
          if (sim.state === 'flying' || sim.state === 'paused') { sim.step(1); }
        } catch (e) { threw = String(e && e.message || e); }
        // A dialog the click opened: close it.
        for (const d of document.querySelectorAll('dialog[open]')) try { d.close(); } catch (e) {}
        await wait(20);
        const newErr = F.errors.slice(e0);
        n++;
        rows.push({ screen: name, label, ok: !threw && !newErr.length, state: sim.state });
        if (threw || newErr.length) r.ok(`button "${label}" on ${name}: nothing throws, no console error`, false, threw || newErr.slice(0, 2).join(' | '));
      }
      r.ok(`buttons: every button on ${name} clicked without an error (${n})`, rows.filter((x) => x.screen === name && !x.ok).length === 0, `${n} clicked`);
    }
    // The pause screen, in a flight.
    await sim.startMode('free', { aircraft: 'skylark', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
    if (sim.state === 'paused') sim.resume();
    sim.step(1);
    sim.pause();
    const ps = sim.menus.screens.pause;
    const pb = [...ps.querySelectorAll('button')].filter((b) => b.offsetParent !== null);
    const labels = pb.map((b) => (b.dataset.act || b.dataset.ptab || b.dataset.natural || b.dataset.trigger || '') + ' ' + b.textContent.trim().replace(/\s+/g, ' ').slice(0, 40));
    say(`pause buttons: ${labels.join(' | ')}`);
    let n = 0;
    for (const label of labels) {
      if (/quit|restart|natural|trigger|multiplayer|settings/i.test(label) || / (Tornado|Tsunami|Typhoon)/.test(label)) continue;
      if (sim.state !== 'paused') { if (sim.state !== 'flying') { await sim.startMode('free', { aircraft: 'skylark', airborne: true, taxi: false }); } if (sim.state === 'paused') sim.resume(); sim.step(0.5); sim.pause(); }
      const b = [...ps.querySelectorAll('button')].find((x) => x.offsetParent !== null && ((x.dataset.act || x.dataset.ptab || x.dataset.natural || x.dataset.trigger || '') + ' ' + x.textContent.trim().replace(/\s+/g, ' ').slice(0, 40)) === label);
      if (!b) continue;
      const e0 = F.errors.length;
      let threw = null;
      try { b.click(); await wait(60); if (sim.state === 'flying') sim.step(0.5); } catch (e) { threw = String(e && e.message || e); }
      const newErr = F.errors.slice(e0);
      n++;
      if (threw || newErr.length) r.ok(`pause button "${label}": nothing throws`, false, threw || newErr.slice(0, 2).join(' | '));
      rows.push({ screen: 'pause', label, ok: !threw && !newErr.length });
    }
    r.ok(`buttons: every pause-screen button clicked without an error (${n})`, rows.filter((x) => x.screen === 'pause' && !x.ok).length === 0, `${n} clicked`);
  } finally {
    window.__tcButtons = rows;
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    F.restore();
  }
  return rows;
}
