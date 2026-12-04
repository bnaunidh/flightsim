/**
 * Team C (v83.0 bug test): every key in the keybinds list, pressed in a
 * flight of the kind it is for (aeroplane / helicopter / boat / car), and —
 * on a touch load — every touch control the HUD shows, tapped.
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/teamc-keys.browser.js keys "" 1
 *
 * keys: each action's first default key is pressed (held half a second, as
 *   a player would) in a fresh enough flight: nothing throws, no console
 *   error, nothing goes NaN, and — reported, not failed — whether anything
 *   you could see changed (the controls, the camera, the HUD, a setting, the
 *   state). Pause, a crash or the menu is undone before the next key.
 * touch: on a touch load (TC_TOUCH=1 in the team runner), in each kind of
 *   flight, every visible button/pad of the touch layer is tapped (pointer
 *   and touch events at its centre): nothing throws, no console error.
 */
const wait = (ms) => new Promise((f) => setTimeout(f, ms));

function fence(sim) {
  const errors = [];
  const oe = console.error;
  console.error = (...a) => { errors.push(a.map((x) => (x && x.message) || String(x)).join(' ').slice(0, 220)); oe.apply(console, a); };
  const onErr = (e) => errors.push(`uncaught: ${(e && e.message) || e}`.slice(0, 220));
  window.addEventListener('error', onErr);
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
      sim.autoPauseOnHide = autoPause;
      if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
    },
  };
}

const finite = (ac) => [ac.pos.x, ac.pos.y, ac.pos.z, ac.vel.x, ac.vel.y, ac.vel.z].every(Number.isFinite);

function signature(sim) {
  const ac = sim.aircraft;
  const c = ac.controls || {};
  const hud = sim.hud && sim.hud.root;
  let vis = 0;
  let txt = 0;
  if (hud) {
    for (const el of hud.querySelectorAll('*')) if (el.offsetParent !== null) vis++;
    txt = (hud.innerText || '').length;
  }
  return JSON.stringify({
    st: sim.state, mode: sim.mode, cam: sim.rig && sim.rig.mode, ap: sim.autopilot && sim.autopilot.engaged,
    c: [c.pitch, c.roll, c.yaw, c.throttle, c.brakes, c.trim].map((v) => (typeof v === 'number' ? v.toFixed(2) : v)),
    g: ac.gearDown, f: ac.flapStep && ac.flapStep(), e: ac.engineOn, pb: ac.parkingBrake, thr: sim.input && sim.input.throttleTarget,
    set: JSON.stringify(sim.settings).length + ':' + JSON.stringify(sim.settings).split('').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 0),
    body: document.body.className, hudc: hud && hud.className, vis, txt,
    screen: sim.menus && sim.menus.current, smoke: !!sim.smokeOn, look: sim.rig && sim.rig.lookYaw,
  });
}

const KIND_OF = (ctx) => {
  const c = ctx || [];
  if (c.includes('plane')) return 'plane';
  if (c.includes('heli')) return 'heli';
  if (c.includes('boat')) return 'boat';
  if (c.includes('car')) return 'car';
  if (c.includes('rocket')) return 'rocket';
  return 'plane';
};

async function startKind(sim, kind) {
  try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
  if (kind === 'boat' || kind === 'car') {
    if (sim.settings.map !== 'kestrel') { const b = sim.scenery; sim.setMap('kestrel'); for (let i = 0; i < 2000 && sim.scenery === b; i++) await wait(10); }
    sim.startDrive(kind);
  } else if (kind === 'rocket') {
    return false;
  } else {
    await sim.startMode('free', { aircraft: kind === 'heli' ? 'h145' : 'fa18', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
  }
  if (sim.state === 'paused') sim.resume();
  sim.step(1);
  return sim.state === 'flying';
}

export async function keys(sim, r, say = () => {}, opts = {}) {
  const I = await import('../../src/flight/input.js');
  const F = fence(sim);
  const rows = [];
  const noEffect = [];
  try {
    const all = Object.entries(I.ACTIONS);
    const byKind = {};
    for (const [id, a] of all) (byKind[KIND_OF(a.ctx)] ||= []).push([id, a]);
    for (const kind of Object.keys(byKind)) {
      if (!(await startKind(sim, kind))) { r.ok(`keys: a ${kind} flight starts for its keys`, kind === 'rocket', sim.state); if (kind !== 'rocket') continue; say(`keys: rocket keys (${byKind[kind].length}) not pressed: no free rocket flight`); continue; }
      for (const [id, a] of byKind[kind]) {
        const bound = (sim.input && sim.input.bindings && sim.input.bindings[id]) || a.default || [];
        const code = bound[0];
        const e0 = F.errors.length;
        if (!code) { rows.push({ id, kind, code: null }); continue; }
        if (sim.state !== 'flying' || sim.aircraft.crashed) await startKind(sim, kind);
        const before = signature(sim);
        let threw = null;
        try {
          sim.key(code, true);
          sim.step(0.5);
          const mid = signature(sim);
          sim.key(code, false);
          sim.step(0.3);
          const after = signature(sim);
          const changed = mid !== before || after !== before;
          if (!changed) noEffect.push(`${id} (${code}, ${kind})`);
          rows.push({ id, kind, code, changed, state: sim.state });
        } catch (e) { threw = String(e && e.message || e); }
        const newErr = F.errors.slice(e0);
        const ok = !threw && !newErr.length && finite(sim.aircraft);
        r.ok(`key ${id} (${code}) in a ${kind} flight: no throw, no console error, nothing NaN`, ok, threw || newErr.slice(0, 2).join(' | '));
        // Undo whatever it did that stops the next key.
        if (sim.state === 'paused') sim.resume();
        if (sim.menus && sim.menus.current && sim.state === 'flying' && sim.menus.current !== 'main' && sim.menus.current !== 'pause') { /* an overlay screen */ }
        await wait(0);
      }
    }
    say(`keys: ${rows.length} actions; no visible effect from: ${noEffect.join(', ')}`);
    window.__tcKeys = { rows, noEffect };
  } finally {
    for (const code of ['ShiftLeft', 'ControlLeft', 'KeyW', 'KeyS', 'KeyA', 'KeyD', 'Space']) sim.key(code, false);
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    F.restore();
  }
  return { rows, noEffect };
}

function tapEl(el) {
  const b = el.getBoundingClientRect();
  const x = b.left + b.width / 2;
  const y = b.top + b.height / 2;
  const opt = { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 7, pointerType: 'touch', isPrimary: true };
  el.dispatchEvent(new PointerEvent('pointerdown', opt));
  try {
    const t = new Touch({ identifier: 7, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, cancelable: true, touches: [t], targetTouches: [t], changedTouches: [t] }));
    el.dispatchEvent(new TouchEvent('touchend', { bubbles: true, cancelable: true, touches: [], targetTouches: [], changedTouches: [t] }));
  } catch (e) { /* no Touch constructor */ }
  el.dispatchEvent(new PointerEvent('pointerup', opt));
  el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
}

export async function touch(sim, r, say = () => {}) {
  const F = fence(sim);
  const isTouch = navigator.maxTouchPoints > 1 || 'ontouchstart' in window;
  r.ok('touch: the page is a touch load', isTouch, `maxTouchPoints ${navigator.maxTouchPoints}`);
  const rows = [];
  try {
    for (const kind of ['plane', 'heli', 'boat', 'car']) {
      for (const where of kind === 'plane' ? ['ground', 'air'] : ['air']) {
        if (kind === 'plane') {
          try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
          await sim.startMode('free', { aircraft: 'a320', airborne: where === 'air', startAt: where === 'ground' ? 'gate' : undefined, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
          if (sim.state === 'paused') sim.resume();
          sim.step(1);
        } else if (!(await startKind(sim, kind))) { r.ok(`touch: a ${kind} flight starts`, false, sim.state); continue; }
        const layer = document.querySelector('.touch-layer, #touch, .touch') || document.body;
        const seen = new Set();
        const list = () => [...document.querySelectorAll('.touch-layer button, .touch-layer [data-touch], .tc-btn, .touch button, [class*="touch"] button, .hud button')]
          .filter((el) => el.offsetParent !== null && el.getBoundingClientRect().width > 0);
        let n = 0;
        for (let pass = 0; pass < 2; pass++) {
          for (const el of list()) {
            const key = (el.dataset && (el.dataset.act || el.dataset.touch || el.dataset.hud)) || el.textContent.trim().slice(0, 30) || el.className;
            if (seen.has(key)) continue;
            if (/quit|exit|menu|pause|eject|self.?destruct|restart|multiplayer|leave/i.test(key + ' ' + el.getAttribute('aria-label'))) { seen.add(key); continue; }
            seen.add(key);
            const e0 = F.errors.length;
            let threw = null;
            try { tapEl(el); sim.step(0.4); tapEl(el); sim.step(0.2); } catch (e) { threw = String(e && e.message || e); }
            if (sim.state === 'paused') sim.resume();
            const newErr = F.errors.slice(e0);
            const ok = !threw && !newErr.length && finite(sim.aircraft);
            n++;
            rows.push({ kind, where, key, ok });
            if (!ok) r.ok(`touch ${kind}/${where}: tapping "${key}" throws nothing`, false, threw || newErr.slice(0, 2).join(' | '));
            if (sim.state !== 'flying') { try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {} break; }
          }
          if (sim.state !== 'flying') break;
        }
        r.ok(`touch ${kind}/${where}: tapped every touch control without an error (${n})`, n > 0 && rows.filter((x) => x.kind === kind && x.where === where && !x.ok).length === 0, `${n} tapped`);
        say(`touch ${kind}/${where}: ${n} controls tapped: ${rows.filter((x) => x.kind === kind && x.where === where).map((x) => x.key).join(', ')}`);
      }
    }
  } finally {
    window.__tcTouch = rows;
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    F.restore();
  }
  return rows;
}
