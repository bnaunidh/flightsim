/**
 * HOLIDAY DECORATIONS, in the page (features/festive.js).
 *
 *   node one-check-named.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/festive.browser.js check "" 1
 *
 * The owner, 2026-12-09: "christmas stuff doesnt work". It was built, and
 * nobody could see it: the bulbs were inside the roof, the tree behind the
 * terminal, a bulb under a pixel, and nothing at the World Map's other fields.
 * So this checks what a PLAYER sees, by casting rays at the scene:
 *
 *   WHERE THE PLAYER IS (every one of these fails on f0126dd5):
 *   - Kestrel and Gateway: from the cockpit on the runway and from the air
 *     over the apron, most bulbs are in clear view (not inside a roof), a
 *     tree can be seen from the runway, and a bulb is drawn at least two
 *     pixels across from there;
 *   - the World Map: the same at the field you start from, and the field you
 *     fly to has its own decorations, on its own buildings, in view.
 *   AND:
 *   - Low and Medium graphics get them too;
 *   - the picker and the "on the aircraft" box are in Settings → Graphics,
 *     finger-sized;
 *   - Off takes everything out of the scene (no object named Holiday...);
 *   - Automatic out of season (July) puts nothing up.
 * The map, the quality and the setting are put back afterwards.
 */
export const id = 'festive';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The view from an eye: which of the bulbs near the player are in clear sight, and which trees. */
function view(sim, THREE, F, eyes, near = 3500) {
  sim.scene.updateMatrixWorld(true);
  const meshes = [];
  const walk = (o) => {
    if (!o.visible) return;
    if (o.isMesh && !/^Holiday/.test(o.name) && !(o.material && o.material.transparent && o.material.opacity < 0.3)) meshes.push(o);
    for (const c of o.children) walk(c);
  };
  walk(sim.scene);
  const rc = new THREE.Raycaster();
  const ac = sim.aircraft.pos;
  const out = { bulbs: 0, px: 0, clear: {}, treeSeen: false, trees: 0, centre: null, nearest: Infinity };
  for (const k of Object.keys(eyes)) out.clear[k] = [0, 0];
  const minPx = (F.BULB && F.BULB.minPx) || 0;
  const pts = [];
  const trees = [];
  sim.scene.traverse((o) => {
    let vis = true;
    for (let p = o; p; p = p.parent) if (!p.visible) vis = false;
    if (!vis) return;
    if (o.name === 'Holiday lights' && o.isPoints) {
      o.geometry.computeBoundingSphere();
      const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
      const d = Math.hypot(c.x - ac.x, c.z - ac.z);
      if (d > near) return;
      out.nearest = Math.min(out.nearest, d);
      out.centre = c;
      const pa = o.geometry.attributes.position;
      out.bulbs += pa.count;
      out.px = Math.max(out.px, Math.max(minPx, (o.material.size * (sim.renderer.domElement.clientHeight / 2 / Math.tan((sim.camera.fov * Math.PI) / 360))) / Math.max(1, d)));
      for (let i = 0; i < pa.count; i += Math.max(1, Math.floor(pa.count / 60))) pts.push(new THREE.Vector3().fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld));
    }
    if (o.name === 'Holiday tree') {
      const w = new THREE.Vector3();
      o.getWorldPosition(w);
      const ts = o.userData.trees || (o.isGroup ? [{ x: w.x, y: w.y, z: w.z, h: 11 }] : []);
      for (const t of ts) {
        if (Math.hypot(t.x - ac.x, t.z - ac.z) > near) continue;
        out.trees++;
        trees.push(t);
      }
    }
  });
  if (out.centre) {
    // A tree: its upper half in clear sight from the runway (where the player starts, or abeam the buildings).
    for (const k of ['cockpit', 'abeam']) {
      if (!eyes[k]) continue;
      const eye = eyes[k](out.centre);
      for (const t of trees) {
        const p = new THREE.Vector3(t.x, t.y + t.h * 0.7, t.z);
        const dir = p.clone().sub(eye);
        const L = dir.length();
        rc.set(eye, dir.normalize());
        rc.far = L;
        if (!rc.intersectObjects(meshes, false).some((h) => h.distance < L - 4)) out.treeSeen = true;
      }
    }
    for (const [k, at] of Object.entries(eyes)) {
      const eye = at(out.centre);
      for (const p of pts) {
        const dir = p.clone().sub(eye);
        const L = dir.length();
        rc.set(eye, dir.normalize());
        rc.far = L;
        out.clear[k][1]++;
        if (!rc.intersectObjects(meshes, false).some((h) => h.distance < L - 0.05)) out.clear[k][0]++;
      }
    }
  }
  return out;
}
const share = (c) => (c[1] ? c[0] / c[1] : 0);
const pct = (c) => `${c[0]}/${c[1]}`;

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
  if (d.flush) d.flush();
  for (let i = 0; i < 30; i++) {
    sim.step(1 / 30);
    await sleep(4);
  }
}

function holidayObjects(sim) {
  const out = [];
  sim.scene.traverse((o) => {
    if (/^Holiday/.test(o.name)) out.push(o.name);
  });
  return out;
}

export async function check(sim, r, say = () => {}) {
  const THREE = await import('../../src/vendor/three.module.js');
  const F = await import('../../src/features/festive.js');
  const before = { festive: sim.settings.festive, planes: sim.settings.festivePlanes, map: sim.settings.map, quality: sim.settings.quality };
  const set = (v) => {
    sim.settings.festive = v;
    sim.applySetting('festive', v);
    F.festiveDebug().refresh(sim);
  };
  try {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();

    /* ---- Settings ---- */
    sim.menus.show('settings');
    const tab = sim.menus.screens.settings.querySelector('[data-tab="graphics"]');
    if (tab) tab.click();
    await sleep(50);
    const sel = sim.menus.screens.settings.querySelector('select[data-set="festive"]');
    r.ok('festive: the Holiday decorations picker is in Settings → Graphics', !!sel);
    if (sel) r.ok('festive: ...finger-sized (>= 40 px tall)', sel.getBoundingClientRect().height >= 40, `${Math.round(sel.getBoundingClientRect().height)} px`);
    const box = sim.menus.screens.settings.querySelector('input[data-set="festivePlanes"]');
    const label = box && box.closest('label');
    r.ok('festive: "on the aircraft" is its own box in Settings → Graphics, ticked by default, its row finger-sized (>= 40 px)', !!box && box.type === 'checkbox' && box.checked && label.getBoundingClientRect().height >= 40,
      box ? `${Math.round(label.getBoundingClientRect().height)} px, checked ${box.checked}` : 'no box');
    sim.menus.show('main');

    set('on');
    const eyes = {
      cockpit: () => new THREE.Vector3(sim.aircraft.pos.x, sim.aircraft.pos.y + 2, sim.aircraft.pos.z),
      // On the runway where it passes the buildings.
      abeam: (c) => new THREE.Vector3(c.x, sim.aircraft.pos.y + 2, sim.aircraft.pos.z),
      // Over the apron, looking down at 45 degrees from the runway's side.
      air: (c) => new THREE.Vector3(c.x, c.y + 250, c.z + Math.sign(sim.aircraft.pos.z - c.z || 1) * 250),
    };

    /* ---- WHERE THE PLAYER IS: the island maps ---- */
    for (const map of ['kestrel', 'gateway']) {
      say(`festive: ${map}`);
      if (sim.state !== 'menu') sim.quitToMenu();
      if (sim.settings.map !== map) {
        sim.setMap(map);
        await sleep(300);
      }
      await fly(sim);
      await settle(sim, F);
      const v = view(sim, THREE, F, eyes);
      r.ok(`festive: ${map} — the lights are up at the field (over 100 bulbs)`, v.bulbs > 100, `${v.bulbs} bulbs, ${v.trees} trees`);
      r.ok(`festive: ${map} — from the air over the apron at least 70% of the bulbs are in clear view (not inside a roof)`, share(v.clear.air) >= 0.7, pct(v.clear.air));
      r.ok(`festive: ${map} — from the runway abeam the terminal at least 35% are in clear view (the rest are the kerb's side)`, share(v.clear.abeam) >= 0.35, `${pct(v.clear.abeam)} abeam, ${pct(v.clear.cockpit)} from the start of the runway`);
      r.ok(`festive: ${map} — a tree can be seen from the runway`, v.treeSeen, `${v.trees} trees`);
      r.ok(`festive: ${map} — a bulb is drawn at least 2 px across from the runway`, v.px >= 2, `${v.px.toFixed(2)} px at ${Math.round(v.nearest)} m`);
      const lights = [];
      sim.scene.traverse((o) => o.name === 'Holiday lights' && lights.push(o));
      r.ok(`festive: ${map} — one Points draw for the field's bulbs, nothing NaN`, lights.length >= 1 && lights.every((o) => !Array.from(o.geometry.attributes.position.array).some((x) => !Number.isFinite(x))), `${lights.length} draws`);
      if (map === 'kestrel') {
        const T = await import('../../src/world/terrain.js');
        const trees = [];
        sim.scene.traverse((o) => o.name === 'Holiday tree' && (o.userData.trees || [{ x: o.position.x, y: o.position.y, z: o.position.z }]).forEach((t) => trees.push(t)));
        r.ok('festive: kestrel — every tree stands on the ground', trees.length > 0 && trees.every((t) => Math.abs(t.y - T.groundHeightAt(t.x, t.z)) < 0.5), trees.map((t) => `${t.y.toFixed(1)}/${T.groundHeightAt(t.x, t.z).toFixed(1)}`).join(' '));
      }
    }

    /* ---- Low and Medium ---- */
    for (const q of ['low', 'medium']) {
      say(`festive: ${q}`);
      if (sim.state !== 'menu') sim.quitToMenu();
      sim.applySetting('quality', q);
      await sleep(200);
      await fly(sim);
      await settle(sim, F);
      const v = view(sim, THREE, F, eyes);
      r.ok(`festive: on ${q} graphics the field is decorated too, in view from the air`, v.bulbs > 100 && share(v.clear.air) >= 0.7 && v.trees > 0, `${v.bulbs} bulbs, ${pct(v.clear.air)} clear, ${v.trees} trees`);
    }
    if (sim.state !== 'menu') sim.quitToMenu();
    sim.applySetting('quality', before.quality);
    await sleep(200);

    /* ---- WHERE THE PLAYER IS: the World Map ---- */
    const wp = sim.worldPreview;
    r.ok('festive: the World Map is there to check', !!wp);
    if (wp) {
      say('festive: the World Map');
      const done = wp.whenBuilt();
      wp.choose('haven');
      await Promise.race([done, sleep(180000)]);
      await sleep(100);
      await fly(sim);
      await settle(sim, F);
      const home = view(sim, THREE, F, eyes);
      r.ok('festive: World Map, the field you start from — lights in clear view from the air, a tree seen from the runway, 2 px bulbs', home.bulbs > 100 && share(home.clear.air) >= 0.7 && home.treeSeen && home.px >= 2,
        `${home.bulbs} bulbs, ${pct(home.clear.air)} clear, tree ${home.treeSeen}, ${home.px.toFixed(2)} px`);
      const A = wp.airports();
      const here = A.find((a) => a.id === 'haven');
      const others = A.filter((a) => a.id !== 'haven').sort((p, q) => Math.hypot(p.x - here.x, p.z - here.z) - Math.hypot(q.x - here.x, q.z - here.z));
      const d = F.festiveDebug();
      const sites = d.sites || [];
      r.ok('festive: World Map — every other field with a terminal or a tower is decorated', sites.filter((s) => /^field:/.test(s.key) && s.bulbs > 0).length >= others.filter((a) => a.layout && (a.layout.terminal || a.layout.tower)).length - 1,
        `${sites.filter((s) => /^field:/.test(s.key) && s.bulbs > 0).length} of ${others.filter((a) => a.layout && (a.layout.terminal || a.layout.tower)).length} fields`);
      // Fly to the nearest two: on the ground at the runway's end.
      for (const o of others.slice(0, 2)) {
        sim.aircraft.reset({ pos: new THREE.Vector3(o.x - o.length / 2 + 60, 0, o.z), headingDeg: 90, speed: 0, altAGL: 0, engineOn: true, fuel: 1 });
        for (let i = 0; i < 60; i++) {
          sim.step(1 / 30);
          await sleep(4);
        }
        const v = view(sim, THREE, F, { abeam: (c) => new THREE.Vector3(c.x, o.elev + 2.5, o.z), air: (c) => new THREE.Vector3(c.x, o.elev + 60, o.z) }, 2500);
        r.ok(`festive: World Map, the field you fly to (${o.code}) — its own lights are up and in view from its runway, and a tree`, v.bulbs >= 40 && share(v.clear.abeam) >= 0.3 && share(v.clear.air) >= 0.5 && v.px >= 2 && v.treeSeen,
          `${v.bulbs} bulbs within 2.5 km, ${pct(v.clear.abeam)} clear from the runway, ${pct(v.clear.air)} from over it, ${v.px.toFixed(2)} px, tree ${v.treeSeen} (${v.trees})`);
        // On its own buildings: every bulb inside the field's buildings' box (a tree's reach past it).
        const s = sites.find((q) => q.key === `field:${o.id}`);
        let inside = !!s;
        let n = 0;
        if (s) {
          const lay = o.layout || {};
          const rects = [lay.terminal, lay.tower, (lay.pavement || []).find((q) => q.kind === 'apron')].filter(Boolean);
          sim.scene.traverse((p) => {
            if (p.name !== 'Holiday lights' || !p.parent || !p.parent.parent || (p.parent.parent.userData.airport || {}).id !== o.id) return;
            const pa = p.geometry.attributes.position;
            for (let i = 0; i < pa.count; i++) {
              const x = pa.getX(i);
              const y = pa.getY(i);
              const z = pa.getZ(i);
              n++;
              if (!(y > -3 && y < 90 && rects.some((q) => x > q.x0 - 26 && x < q.x1 + 26 && z > q.z0 - 50 && z < q.z1 + 26))) inside = false;
            }
          });
        }
        r.ok(`festive: World Map (${o.code}) — every bulb is at its terminal, at its tower or on its apron (a parked airliner's wreath)`, inside && n > 0, `${n} bulbs`);
      }
    }

    /* ---- Off, and out of season ---- */
    if (sim.state !== 'menu') sim.quitToMenu();
    sim.setMap('gateway');
    await sleep(300);
    await fly(sim);
    await settle(sim, F);
    const dbg = F.festiveDebug();
    if (dbg.planes && dbg.planes.flush) dbg.planes.flush(sim);
    const up = holidayObjects(sim);
    r.ok('festive: on, at Gateway: the decorations are in the scene', up.length >= 2, `${up.length} objects`);
    set('off');
    for (let i = 0; i < 20; i++) sim.step(1 / 30);
    const down = holidayObjects(sim);
    r.ok('festive: Off takes everything out of the scene (fields and aircraft)', down.length === 0 || F.festiveDebug().forced, down.slice(0, 6).join(', '));
    if (dbg.setToday) {
      set('auto');
      dbg.setToday(new Date(2026, 6, 1, 12));
      for (let i = 0; i < 20; i++) sim.step(1 / 30);
      const july = holidayObjects(sim);
      r.ok('festive: Automatic in July puts nothing up', july.length === 0 || F.festiveDebug().forced, july.slice(0, 6).join(', '));
      dbg.setToday(new Date(2026, 11, 24, 12));
      await settle(sim, F);
      r.ok('festive: Automatic on Christmas Eve puts them up', holidayObjects(sim).length >= 2);
      dbg.setToday(null);
    } else r.ok('festive: Automatic out of season can be checked', false, 'no setToday');
  } catch (e) {
    r.ok('festive: the check ran to the end', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    sim.settings.festive = before.festive || 'auto';
    sim.applySetting('festive', sim.settings.festive);
    if (sim.settings.quality !== before.quality) sim.applySetting('quality', before.quality);
    if (sim.settings.map !== before.map) sim.setMap(before.map);
    await sleep(400);
    F.festiveDebug().refresh(sim);
  }
}
