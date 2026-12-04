/**
 * Team C (v83.0 bug test): map switching and a long session, for leaks.
 *
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/teamc-leaks.browser.js switching "" 1
 *   node .claude/devtools/briefs/one-check.mjs <url> ./tests/features/teamc-leaks.browser.js longSession "" 1
 *
 * switching: Kestrel -> Gateway -> Ember -> World Map -> Kestrel, five times,
 *   a short flight on each: after each round, back on Kestrel, the scene's
 *   object count, the renderer's geometries / textures / programs, the
 *   window listeners added, the timers running and the JS heap. The last
 *   round must not be above the first by more than a little (a leak grows
 *   every round).
 * longSession: 20 simulated minutes of Free Flight with the traffic on,
 *   rendering a frame every simulated second: draw calls, triangles, scene
 *   objects, geometries, listeners and timers sampled each minute; nothing
 *   may keep growing.
 */
const wait = (ms) => new Promise((f) => setTimeout(f, ms));

/** Counts window/document listeners and live timers, from here on. */
function instrument() {
  if (window.__tcInst) return window.__tcInst;
  const I = { listeners: 0, timeouts: new Set(), intervals: new Set(), rafs: 0 };
  const add = EventTarget.prototype.addEventListener;
  const rem = EventTarget.prototype.removeEventListener;
  const seen = new WeakMap();
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    if (fn && (this === window || this === document || this === document.body)) {
      let m = seen.get(this);
      if (!m) seen.set(this, (m = new Map()));
      const k = type + '|' + (typeof o === 'object' ? !!(o && o.capture) : !!o);
      let s = m.get(k);
      if (!s) m.set(k, (s = new Set()));
      if (!s.has(fn)) { s.add(fn); I.listeners++; }
    }
    return add.call(this, type, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    if (fn && (this === window || this === document || this === document.body)) {
      const m = seen.get(this);
      const k = type + '|' + (typeof o === 'object' ? !!(o && o.capture) : !!o);
      const s = m && m.get(k);
      if (s && s.delete(fn)) I.listeners--;
    }
    return rem.call(this, type, fn, o);
  };
  const st = window.setTimeout, ct = window.clearTimeout, si = window.setInterval, ci = window.clearInterval;
  window.setTimeout = function (f, ms, ...a) { const id = st.call(window, (...b) => { I.timeouts.delete(id); return typeof f === 'function' ? f(...b) : undefined; }, ms, ...a); I.timeouts.add(id); return id; };
  window.clearTimeout = function (id) { I.timeouts.delete(id); return ct.call(window, id); };
  window.setInterval = function (f, ms, ...a) { const id = si.call(window, f, ms, ...a); I.intervals.add(id); return id; };
  window.clearInterval = function (id) { I.intervals.delete(id); return ci.call(window, id); };
  window.__tcInst = I;
  return I;
}

function sample(sim) {
  const I = window.__tcInst;
  let objs = 0;
  let meshes = 0;
  sim.scene.traverse((o) => { objs++; if (o.isMesh || o.isInstancedMesh) meshes++; });
  const info = sim.renderer.info;
  return {
    objs, meshes,
    geo: info.memory.geometries, tex: info.memory.textures, prog: info.programs ? info.programs.length : null,
    calls: info.render.calls, tris: info.render.triangles,
    listeners: I ? I.listeners : null, timeouts: I ? I.timeouts.size : null, intervals: I ? I.intervals.size : null,
    heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
    traffic: (sim.traffic || []).length,
  };
}

async function goTo(sim, T, id) {
  if (id === 'world') {
    const wp = sim.worldPreview;
    if (T.MAP.id === 'world-preview') return true;
    const done = wp.whenBuilt();
    await wp.choose();
    await Promise.race([done, wait(180000)]);
    await wait(100);
    return T.MAP.id === 'world-preview';
  }
  if (T.MAP.id === id && sim.settings.map === id) return true;
  const before = sim.scenery;
  sim.setMap(id);
  for (let i = 0; i < 3000 && (sim.scenery === before || T.MAP.id !== id); i++) await wait(10);
  await wait(60);
  return T.MAP.id === id;
}

const gc = async () => { if (window.gc) window.gc(); for (let i = 0; i < 3; i++) await wait(200); };

export async function switching(sim, r, say = () => {}) {
  const T = await import('../../src/world/terrain.js');
  instrument();
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const loadingWas = sim.loading ? sim.loading.enabled : null;
  if (sim.loading) sim.loading.enabled = false;
  const rounds = [];
  try {
    const order = ['kestrel', 'gateway', 'ember', 'world', 'kestrel'];
    for (let round = 0; round < 5; round++) {
      for (const m of order) {
        try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
        if (!(await goTo(sim, T, m))) { r.ok(`switching: ${m} loads (round ${round + 1})`, false, T.MAP.id); continue; }
        await sim.startMode('free', { aircraft: 'a320', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
        if (sim.state === 'paused') sim.resume();
        for (let i = 0; i < 10; i++) sim.step(1);
      }
      sim.quitToMenu();
      sim.step(0.2);
      await gc();
      sim.renderFrame();
      const s = sample(sim);
      rounds.push(s);
      say(`switching round ${round + 1}: ${JSON.stringify(s)}`);
    }
    const a = rounds[1] || rounds[0];
    const z = rounds[rounds.length - 1];
    const grow = (k, slack, pct = 0.05) => z[k] != null && a[k] != null ? z[k] <= a[k] * (1 + pct) + slack : true;
    // Round 2 vs round 5: round 1 includes first-time builds and caches.
    r.ok('switching: scene objects do not grow over the rounds (round 5 vs round 2, 5% + 50)', grow('objs', 50), `${rounds.map((x) => x.objs).join(' > ')}`);
    r.ok('switching: geometries do not grow over the rounds', grow('geo', 30), `${rounds.map((x) => x.geo).join(' > ')}`);
    r.ok('switching: textures do not grow over the rounds', grow('tex', 10), `${rounds.map((x) => x.tex).join(' > ')}`);
    r.ok('switching: window/document listeners do not grow over the rounds', grow('listeners', 3, 0), `${rounds.map((x) => x.listeners).join(' > ')}`);
    r.ok('switching: intervals do not grow over the rounds', grow('intervals', 1, 0), `${rounds.map((x) => x.intervals).join(' > ')}`);
    r.ok('switching: pending timeouts do not grow over the rounds', grow('timeouts', 10, 0.2), `${rounds.map((x) => x.timeouts).join(' > ')}`);
    if (z.heapMB != null) r.ok('switching: the JS heap does not grow over the rounds (round 5 vs round 2, 15% + 20 MB)', z.heapMB <= a.heapMB * 1.15 + 20, `${rounds.map((x) => x.heapMB).join(' > ')} MB`);
  } finally {
    window.__tcSwitch = rounds;
    sim.autoPauseOnHide = autoPause;
    if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
  }
  return rounds;
}

export async function longSession(sim, r, say = () => {}, opts = {}) {
  const T = await import('../../src/world/terrain.js');
  instrument();
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const loadingWas = sim.loading ? sim.loading.enabled : null;
  if (sim.loading) sim.loading.enabled = false;
  const mins = opts.minutes || 20;
  const rows = [];
  try {
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    await goTo(sim, T, opts.map || 'gateway');
    await sim.startMode('free', { aircraft: 'b737', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
    if (sim.state === 'paused') sim.resume();
    const ac = sim.aircraft;
    // A long circle over the field, on the autopilot, the traffic about.
    sim.autopilot.setMode && sim.autopilot.setMode('hold');
    sim.autopilot.setEngaged(true, ac);
    for (let m = 0; m <= mins; m++) {
      for (let s = 0; s < 60 && m > 0; s++) {
        // Turn gently round the field: heading creeps.
        if (s % 10 === 0 && sim.autopilot.setSelectedHeading) sim.autopilot.setSelectedHeading((sim.autopilot.selectedHeadingDeg + 12) % 360);
        sim.step(1);
        if (ac.crashed) break;
      }
      if (ac.crashed) { r.ok('long session: the aeroplane is still flying', false, ac.crashReason + ' at minute ' + m); break; }
      await gc();
      sim.renderFrame();
      const s = sample(sim);
      rows.push(s);
      if (m % 5 === 0) say(`long session minute ${m}: ${JSON.stringify(s)}`);
    }
    if (rows.length > 6) {
      const a = rows[2];
      const z = rows[rows.length - 1];
      const ok = (k, slack, pct = 0.1) => z[k] <= a[k] * (1 + pct) + slack;
      const line = (k) => rows.map((x) => x[k]).join(',');
      r.ok('long session: draw calls do not keep growing (minute 20 vs minute 2, 10% + 40)', ok('calls', 40), line('calls'));
      r.ok('long session: scene objects do not keep growing', ok('objs', 100), line('objs'));
      r.ok('long session: geometries do not keep growing', ok('geo', 40), line('geo'));
      r.ok('long session: textures do not keep growing', ok('tex', 10), line('tex'));
      r.ok('long session: window/document listeners do not keep growing', ok('listeners', 3, 0), line('listeners'));
      r.ok('long session: intervals do not keep growing', ok('intervals', 1, 0), line('intervals'));
      r.ok('long session: pending timeouts do not keep growing', ok('timeouts', 10, 0.25), line('timeouts'));
      if (z.heapMB != null) r.ok('long session: the JS heap does not keep growing (15% + 25 MB)', z.heapMB <= a.heapMB * 1.15 + 25, line('heapMB'));
    }
  } finally {
    window.__tcLong = rows;
    sim.autopilot.setEngaged(false, sim.aircraft);
    try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
    sim.autoPauseOnHide = autoPause;
    if (sim.loading && loadingWas != null) sim.loading.enabled = loadingWas;
  }
  return rows;
}

/**
 * Where the leaked textures / geometries come from: every WebGL texture and buffer created is tagged with the
 * src/ frames of its creation stack; after round 1 of the map switching, the ones still alive at the end of
 * round 4 are grouped by that stack (the top three src/ frames). say() prints the biggest groups.
 */
export async function origins(sim, r, say = () => {}) {
  const T = await import('../../src/world/terrain.js');
  const gl = sim.renderer.getContext();
  const live = { tex: new Map(), buf: new Map() };
  let phase = 0;
  const tag = () => {
    const st = String(new Error().stack || '').split('\n').filter((l) => /\/src\//.test(l) && !/three\.module/.test(l)).slice(0, 3)
      .map((l) => l.replace(/^\s*at\s*/, '').replace(/\(?https?:\/\/[^/]+\/src\//, '').replace(/\)$/, '')).join(' < ');
    return st || '(three internals only)';
  };
  const ct = gl.createTexture.bind(gl), dt = gl.deleteTexture.bind(gl), cb = gl.createBuffer.bind(gl), db = gl.deleteBuffer.bind(gl);
  gl.createTexture = () => { const t = ct(); if (phase === 1) live.tex.set(t, tag()); return t; };
  gl.deleteTexture = (t) => { live.tex.delete(t); return dt(t); };
  gl.createBuffer = () => { const b = cb(); if (phase === 1) live.buf.set(b, tag()); return b; };
  gl.deleteBuffer = (b) => { live.buf.delete(b); return db(b); };
  sim.autoPauseOnHide = false;
  if (sim.loading) sim.loading.enabled = false;
  const order = ['kestrel', 'gateway', 'ember', 'kestrel'];
  const goTo = async (id) => {
    if (T.MAP.id === id && sim.settings.map === id) return;
    const before = sim.scenery;
    sim.setMap(id);
    for (let i = 0; i < 3000 && (sim.scenery === before || T.MAP.id !== id); i++) await new Promise((f) => setTimeout(f, 10));
    await new Promise((f) => setTimeout(f, 60));
  };
  try {
    for (let round = 0; round < 4; round++) {
      if (round === 1) phase = 1;
      for (const m of order) {
        try { if (sim.state !== 'menu') sim.quitToMenu(); } catch (e) {}
        await goTo(m);
        await sim.startMode('free', { aircraft: 'a320', airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, taxi: false });
        if (sim.state === 'paused') sim.resume();
        for (let i = 0; i < 4; i++) sim.step(1);
      }
      sim.quitToMenu();
      sim.step(0.2);
      say(`origins round ${round + 1}: textures ${sim.renderer.info.memory.textures}, geometries ${sim.renderer.info.memory.geometries}, tracked live tex ${live.tex.size} buf ${live.buf.size}`);
    }
    const group = (m) => { const g = new Map(); for (const s of m.values()) g.set(s, (g.get(s) || 0) + 1); return [...g.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12); };
    for (const [s, n] of group(live.tex)) say(`  TEX x${n}: ${s}`);
    for (const [s, n] of group(live.buf)) say(`  BUF x${n}: ${s}`);
    r.ok('origins: grouped the textures and buffers created after round 1 that were never deleted', true, `tex ${live.tex.size}, buf ${live.buf.size}`);
  } finally {
    gl.createTexture = ct; gl.deleteTexture = dt; gl.createBuffer = cb; gl.deleteBuffer = db;
  }
}
