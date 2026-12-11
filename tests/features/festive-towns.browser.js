/**
 * HOLIDAY DECORATIONS IN THE TOWNS, in the page (features/festive.js buildTown,
 * from world/scenery.js addTown's `fest`).
 *
 *   node one-check-named.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/festive-towns.browser.js check "" 1
 *
 * The owner, 2026-12-10: "add christmas decor to the towns too". Checked the
 * way a player sees it, by casting rays at the town as it is drawn:
 *   - Kestrel's town is dressed: lights on many fronts, wreaths on doors, one tall tree;
 *   - a house's lights are in clear view from the street in front of it, and
 *     sit on the house (a surface within a hand or two), not floating or buried;
 *   - a wreath hangs on its door's face and can be seen from the doorstep;
 *   - the town's tree stands on the ground, off every building, and can be
 *     seen from across the town;
 *   - Low graphics: still lights and the tree (no door wreaths);
 *   - the World Map: the other islands' towns are dressed, each in its own town's group;
 *   - Off takes every town's decorations out of the scene.
 * Fails on v83.3.1 (no town is dressed). The map, quality and setting are put back.
 */
export const id = 'festive-towns';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function fly(sim, opts = {}) {
  await sim.startMode('free', { loadingScreen: false, aircraft: 'skylark', time: 'day', condition: 'clear', ...opts });
  if (sim.state === 'paused') sim.resume();
  for (let i = 0; i < 20; i++) sim.step(1 / 30);
  await sleep(150);
  for (let i = 0; i < 10; i++) sim.step(1 / 30);
}

async function settle(sim, F) {
  const d = F.festiveDebug();
  if (d.whenReady) await d.whenReady();
  // The town's street dressing (town-dress.js) arrives on its own import: let it, so its awnings are in the rays.
  await sleep(400);
  for (let i = 0; i < 30; i++) {
    sim.step(1 / 30);
    await sleep(4);
  }
  if (d.flush) d.flush();
  for (let i = 0; i < 4; i++) sim.step(1 / 30);
}

function townRoots(sim) {
  const out = [];
  sim.scene.traverse((o) => o.name === 'Holiday town decorations' && out.push(o));
  return out;
}

function solids(sim) {
  const meshes = [];
  const walk = (o) => {
    if (!o.visible) return;
    if (o.isMesh && !/^Holiday/.test(o.name) && !(o.material && o.material.transparent && o.material.opacity < 0.3)) meshes.push(o);
    for (const c of o.children) walk(c);
  };
  walk(sim.scene);
  return meshes;
}

/** Look at one dressed town as a player would. */
function inspect(sim, THREE, root, fest) {
  sim.scene.updateMatrixWorld(true);
  const meshes = solids(sim);
  const rc = new THREE.Raycaster();
  const clearFrom = (eye, p, slack = 0.05) => {
    const dir = p.clone().sub(eye);
    const L = dir.length();
    rc.set(eye, dir.normalize());
    rc.far = L;
    return !rc.intersectObjects(meshes, false).some((h) => h.distance < L - slack);
  };
  const doorOf = new Map((fest.doors || []).map((d) => [d.i, d]));
  const lit = root.userData.lit || [];
  const hung = root.userData.hung || [];
  const out = { lit: lit.length, seen: [0, 0], onSkin: [0, 0], wreathOn: [0, 0], wreathSeen: [0, 0], worst: null };
  const T = sim.__terrain;
  const step = Math.max(1, Math.floor(lit.length / 70));
  // Every way out of the bulb (26 directions: the faces, edges and corners of a cube).
  const dirs = [];
  for (const x of [-1, 0, 1]) for (const y of [-1, 0, 1]) for (const z of [-1, 0, 1]) if (x || y || z) dirs.push(new THREE.Vector3(x, y, z).normalize());
  for (let k = 0; k < lit.length; k += step) {
    const L = lit[k];
    const door = doorOf.get(L.i);
    if (!door) continue;
    // Three bulbs along the front: its ends and its middle.
    const P = L.pts;
    const mid = P.length === 3 ? P[1] : P[0].map((v, j) => (v + P[1][j]) / 2);
    for (const q of [P[0], mid, P[P.length - 1]]) {
      const p = new THREE.Vector3(q[0], q[1], q[2]);
      // From the street: 14 m out from the front, eye height over the ground there.
      const ex = p.x + door.nx * 14;
      const ez = p.z + door.nz * 14;
      const gy = T ? T(ex, ez) : p.y - 6;
      const eye = new THREE.Vector3(ex, Math.max(gy + 1.7, p.y - 12), ez);
      out.seen[1]++;
      if (clearFrom(eye, p)) out.seen[0]++;
      else if (!out.worst) out.worst = { kind: L.kind, at: q.map((v) => +v.toFixed(1)) };
      // On the house: a drawn surface within 0.6 m of the bulb.
      out.onSkin[1]++;
      let near = false;
      for (const d of dirs) {
        rc.set(p, d);
        rc.far = 0.6;
        if (rc.intersectObjects(meshes, false).length) {
          near = true;
          break;
        }
      }
      if (near) out.onSkin[0]++;
    }
  }
  const wstep = Math.max(1, Math.floor(hung.length / 50));
  for (let k = 0; k < hung.length; k += wstep) {
    const w = hung[k];
    const c = new THREE.Vector3(w.x, w.y, w.z);
    // Back into the door: its face a ring's thickness behind (0.2 m out, a 0.07 m tube).
    rc.set(c, new THREE.Vector3(-w.nx, 0, -w.nz));
    rc.far = 0.4;
    out.wreathOn[1]++;
    if (rc.intersectObjects(meshes, false).length) out.wreathOn[0]++;
    // From the doorstep, 3 m out at eye height.
    out.wreathSeen[1]++;
    if (clearFrom(new THREE.Vector3(w.x + w.nx * 3, w.y + 0.2, w.z + w.nz * 3), c.clone().add(new THREE.Vector3(w.nx * 0.12, 0, w.nz * 0.12)))) out.wreathSeen[0]++;
  }
  // The tree: on the ground, off every building, its top half seen from across the town.
  const tm = root.children.find((o) => o.name === 'Holiday town tree');
  const t = tm && tm.userData.trees && tm.userData.trees[0];
  out.tree = t || null;
  if (t) {
    out.treeGround = T ? Math.abs(t.y - T(t.x, t.z)) : 0;
    out.treeOff = (fest.foot || []).every((f) => !(Math.abs(t.x - f.x) < f.hx + 2 && Math.abs(t.z - f.z) < f.hz + 2));
    out.treeSeen = false;
    const top = new THREE.Vector3(t.x, t.y + t.h * 0.75, t.z);
    for (let a = 0; a < 16 && !out.treeSeen; a++) {
      for (const r of [40, 80, 140]) {
        const ex = t.x + Math.cos((a / 16) * Math.PI * 2) * r;
        const ez = t.z + Math.sin((a / 16) * Math.PI * 2) * r;
        const eye = new THREE.Vector3(ex, (T ? T(ex, ez) : t.y) + 1.7, ez);
        if (clearFrom(eye, top, 4)) {
          out.treeSeen = true;
          break;
        }
      }
    }
  }
  return out;
}

const share = (c) => (c[1] ? c[0] / c[1] : 0);
const pct = (c) => `${c[0]}/${c[1]}`;

export async function check(sim, r, say = () => {}) {
  const THREE = await import('../../src/vendor/three.module.js');
  const F = await import('../../src/features/festive.js');
  const TER = await import('../../src/world/terrain.js');
  sim.__terrain = (x, z) => TER.groundHeightAt(x, z);
  const before = { festive: sim.settings.festive, map: sim.settings.map, quality: sim.settings.quality };
  const set = (v) => {
    sim.settings.festive = v;
    sim.applySetting('festive', v);
    F.festiveDebug().refresh(sim);
  };
  try {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    set('on');

    /* ---- Kestrel's town ---- */
    say('festive-towns: kestrel');
    if (sim.settings.map !== 'kestrel') {
      sim.setMap('kestrel');
      await sleep(300);
    }
    await fly(sim);
    await settle(sim, F);
    const fest = sim.scenery && sim.scenery.town && sim.scenery.town.fest;
    r.ok('festive-towns: addTown recorded the town\'s fronts and doors', !!fest && fest.lines.length > 20 && fest.doors.length > 20, fest ? `${fest.lines.length} fronts, ${fest.doors.length} doors` : 'none');
    const site = (F.festiveDebug().sites || []).find((s) => s.key === 'town:home');
    r.ok('festive-towns: kestrel — the town is dressed: over 300 bulbs, over 20 wreaths, one tree', !!site && site.bulbs > 300 && site.wreaths > 20 && site.trees === 1, site ? `${site.bulbs} bulbs, ${site.wreaths} wreaths, ${site.trees} tree` : 'no town site');
    const roots = townRoots(sim);
    r.ok('festive-towns: kestrel — one set of town decorations in the scene', roots.length === 1, `${roots.length}`);
    if (roots[0] && fest) {
      const v = inspect(sim, THREE, roots[0], fest);
      r.ok('festive-towns: kestrel — a third to two thirds of the fronts are lit (as neighbours do it)', v.lit / fest.lines.length > 0.33 && v.lit / fest.lines.length < 0.75, `${v.lit} of ${fest.lines.length}`);
      r.ok('festive-towns: kestrel — at least 85% of a lit house\'s bulbs are in clear view from the street in front of it', share(v.seen) >= 0.85, `${pct(v.seen)}${v.worst ? `, e.g. a ${v.worst.kind} at ${v.worst.at}` : ''}`);
      r.ok('festive-towns: kestrel — at least 95% of the bulbs are on the building (a drawn surface within 0.6 m), not floating', share(v.onSkin) >= 0.95, pct(v.onSkin));
      r.ok('festive-towns: kestrel — every sampled wreath hangs on its door (the door within 0.4 m behind it)', v.wreathOn[1] > 5 && v.wreathOn[0] === v.wreathOn[1], pct(v.wreathOn));
      r.ok('festive-towns: kestrel — at least 90% of the wreaths are in clear view from the doorstep', share(v.wreathSeen) >= 0.9, pct(v.wreathSeen));
      r.ok('festive-towns: kestrel — the town\'s tree stands on the ground (within 0.5 m), off every building', !!v.tree && v.treeGround < 0.5 && v.treeOff, v.tree ? `${v.treeGround.toFixed(2)} m, off ${v.treeOff}` : 'no tree');
      r.ok('festive-towns: kestrel — the tree can be seen from across the town', !!v.treeSeen);
      const pts = roots[0].children.find((o) => o.isPoints);
      r.ok('festive-towns: kestrel — one Points draw, every position finite', !!pts && !Array.from(pts.geometry.attributes.position.array).some((x) => !Number.isFinite(x)));
    }

    /* ---- Low graphics ---- */
    say('festive-towns: low');
    if (sim.state !== 'menu') sim.quitToMenu();
    sim.applySetting('quality', 'low');
    await sleep(200);
    await fly(sim);
    await settle(sim, F);
    const low = (F.festiveDebug().sites || []).find((s) => s.key === 'town:home');
    r.ok('festive-towns: on Low the town still has its lights and its tree (no door wreaths)', !!low && low.bulbs > 150 && low.trees === 1 && low.wreaths === 0, low ? `${low.bulbs} bulbs, ${low.trees} tree, ${low.wreaths} wreaths` : 'none');
    if (sim.state !== 'menu') sim.quitToMenu();
    sim.applySetting('quality', before.quality);
    await sleep(200);

    /* ---- Off ---- */
    await fly(sim);
    await settle(sim, F);
    set('off');
    for (let i = 0; i < 3; i++) sim.step(1 / 30);
    r.ok('festive-towns: Off takes the town\'s decorations out of the scene', townRoots(sim).length === 0, `${townRoots(sim).length} left`);
    set('on');

    /* ---- The World Map ---- */
    const wp = sim.worldPreview;
    if (wp) {
      say('festive-towns: the World Map');
      if (sim.state !== 'menu') sim.quitToMenu();
      const done = wp.whenBuilt();
      wp.choose('haven');
      await Promise.race([done, sleep(180000)]);
      await sleep(100);
      await fly(sim);
      await settle(sim, F);
      const out = wp.outstations && wp.outstations();
      const towns = (out && out.towns) || [];
      const sites = (F.festiveDebug().sites || []).filter((s) => /^wtown:/.test(s.key));
      const built = towns.filter((t) => t.built && t.built.fest && t.built.fest.lines.length > 5);
      r.ok("festive-towns: World Map — every other island's town is dressed", built.length > 0 && sites.filter((s) => s.bulbs > 50).length >= built.length, `${sites.filter((s) => s.bulbs > 50).length} of ${built.length} towns`);
      // Each in its own town's group: hidden with the town when it is out of reach.
      let inGroup = 0;
      for (const t of built) if (t.group.children.some((c) => c.name === 'Holiday town decorations')) inGroup++;
      r.ok("festive-towns: World Map — each town's decorations ride in that town's own group", inGroup === built.length, `${inGroup}/${built.length}`);
      const home = (F.festiveDebug().sites || []).find((s) => s.key === 'town:home');
      // Haven's downtown is towers alone (no fronts to light): its tree in the plaza.
      r.ok('festive-towns: World Map — the hub\'s own town is dressed too (a downtown of towers: its tree)', !!home && (home.trees === 1 || home.bulbs > 150), home ? `${home.bulbs} bulbs, ${home.trees} tree` : 'none');
      const hubFest = sim.scenery && sim.scenery.town && sim.scenery.town.fest;
      if (hubFest && home && home.trees) {
        const t = { x: home.x, z: home.z };
        const off = hubFest.foot.every((f) => !(Math.abs(t.x - f.x) < f.hx + 2 && Math.abs(t.z - f.z) < f.hz + 2));
        const onStreet = (hubFest.streets || []).some((st) => (st.pts || []).some((p, i, P) => {
          if (!i) return false;
          const [ax, az] = P[i - 1];
          const [bx, bz] = p;
          const dx = bx - ax, dz = bz - az;
          const k = Math.max(0, Math.min(1, ((t.x - ax) * dx + (t.z - az) * dz) / (dx * dx + dz * dz || 1)));
          return Math.hypot(t.x - ax - dx * k, t.z - az - dz * k) < (st.hw || 4);
        }));
        r.ok("festive-towns: World Map — the hub's tree is off every tower and off the streets", off && !onStreet, `off ${off}, on a street ${onStreet}`);
      }
    }
  } finally {
    try {
      if (sim.state !== 'menu') sim.quitToMenu();
      set(before.festive || 'auto');
      if (sim.settings.quality !== before.quality) sim.applySetting('quality', before.quality);
      if (before.map && sim.settings.map !== before.map) sim.setMap(before.map);
    } catch (e) {
      /* put back as far as it goes */
    }
    delete sim.__terrain;
  }
}
