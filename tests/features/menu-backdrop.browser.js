/**
 * The front page's aerial backdrop on the World Map (the owner, v81.9: "the
 * void infection" — big black patches over the islands behind the menu).
 *
 * The backdrop (main.js menuAerialView) is a camera 5.2 km off the middle and
 * 950 m up. The World Map's ground streams round the camera, but only in
 * flight (extUpdate), so after a flight that ended far away the menu showed
 * what that flight left: the fine tiles round the backdrop dropped, the coarse
 * 16 km cover drawn instead, dark and faceted. Now the world follows the
 * menu's camera (the `backdrop` hook, features/world-preview.js).
 *
 * Here: build the World Map, fly, end the flight 60 km away, back to the menu,
 * and look at the backdrop:
 *   - the ground the streamer wants is round the menu's camera, not the end of
 *     the flight;
 *   - the land round the island's middle is drawn by fine tiles (level 0-1),
 *     not the coarse cover;
 *   - THE PICTURE: a luminance histogram over the land in the frame (points on
 *     the island projected to the screen) against the same frame with the
 *     ground rebuilt from scratch round the camera — no more dark pixels over
 *     land than that, and as bright.
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/menu-backdrop.browser.js check "" 1
 */
export const id = 'menu-backdrop';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));
/** Darker than this (0..255 luminance) over land is a hole into the void, not shade. */
const DARK = 28;

export async function check(sim, r, say = () => {}) {
  const wp = sim.worldPreview;
  r.ok('menu-backdrop: the World Map feature is installed', !!wp);
  if (!wp) return;
  const T = await import('../../src/world/terrain.js');
  const before = { map: sim.settings.map, aircraft: sim.menus.chosenAircraft };
  try {
    if (sim.state !== 'menu') sim.quitToMenu();
    const field = wp.airports()[0];
    const built = wp.whenBuilt();
    wp.choose(field.id);
    await Promise.race([built, wait(180000)]);
    await sim.startMode('free', { loadingScreen: false, aircraft: 'skylark', time: 'day', condition: 'clear' });
    if (sim.state === 'paused') sim.resume();
    for (let i = 0; i < 8; i++) {
      sim.step(0.25);
      await wait(20);
    }
    // The flight ends 60 km out: the streamer drops the fine ground round the middle.
    const ac = sim.aircraft;
    ac.reset({ pos: new ac.pos.constructor(field.x + 60000, 0, field.z + 20000), headingDeg: 90, speed: 80, altAGL: 600, engineOn: true, fuel: 1 });
    for (let i = 0; i < 40; i++) {
      sim.step(0.25);
      await wait(30);
    }
    sim.quitToMenu();
    if (sim.menus.current !== 'main') sim.menus.show('main');
    for (let i = 0; i < 40; i++) {
      sim.step(1 / 20);
      await wait(40);
    }
    const st = wp.stream();
    const cam = sim.camera.position;
    const at = st && st.lastAt;
    r.ok('menu-backdrop: the ground is wanted round the menu\'s camera, not where the flight ended', !!at && Math.hypot(at.x - cam.x, at.z - cam.z) < 500,
      at ? `camera (${cam.x.toFixed(0)}, ${cam.z.toFixed(0)}), wanted round (${at.x.toFixed(0)}, ${at.z.toFixed(0)})` : 'no stream');

    // Land points round the middle the backdrop circles (0, 0), and the tile that draws each.
    sim.renderFrame();
    const tiles = [];
    sim.scene.traverseVisible((o) => {
      if (o.isMesh && o.userData.worldTile) {
        const [lv, ix, iz] = o.userData.worldTile.split(':').map(Number);
        const size = 2048 * 2 ** lv;
        tiles.push({ lv, x0: ix * size, z0: iz * size, size });
      }
    });
    const land = [];
    for (let x = -4000; x <= 4000; x += 160) for (let z = -4000; z <= 4000; z += 160) {
      const h = T.groundHeightAt(x, z);
      if (h > 6) land.push({ x, z, h });
    }
    let coarse = 0;
    let bare = 0;
    for (const p of land) {
      const t = tiles.filter((t) => p.x >= t.x0 && p.x < t.x0 + t.size && p.z >= t.z0 && p.z < t.z0 + t.size);
      if (!t.length) bare++;
      else if (Math.min(...t.map((q) => q.lv)) > 1) coarse++;
    }
    r.ok('menu-backdrop: the land round the middle is drawn by fine tiles, not the coarse 16 km cover', land.length > 50 && coarse === 0 && bare === 0,
      `${land.length} land points: ${coarse} under coarse tiles only, ${bare} under none`);

    // The picture: luminance over the land in the frame.
    const W = 320;
    const H = Math.round((W * innerHeight) / innerWidth);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    const V = new sim.camera.position.constructor();
    const measure = () => {
      sim.step(1 / 60);
      g.drawImage(sim.renderer.domElement, 0, 0, W, H);
      const d = g.getImageData(0, 0, W, H).data;
      const lums = [];
      for (const p of land) {
        V.set(p.x, p.h, p.z).project(sim.camera);
        if (V.z > 1 || Math.abs(V.x) > 0.98 || Math.abs(V.y) > 0.98) continue;
        const px = Math.floor((V.x * 0.5 + 0.5) * W);
        const py = Math.floor((-V.y * 0.5 + 0.5) * H);
        const k = (py * W + px) * 4;
        lums.push(0.2126 * d[k] + 0.7152 * d[k + 1] + 0.0722 * d[k + 2]);
      }
      const dark = lums.filter((l) => l < DARK).length / Math.max(1, lums.length);
      const mean = lums.reduce((a, b) => a + b, 0) / Math.max(1, lums.length);
      const hist = [0, 0, 0, 0, 0, 0, 0, 0];
      for (const l of lums) hist[Math.min(7, Math.floor(l / 32))]++;
      return { n: lums.length, dark, mean, hist };
    };
    const now = measure();
    // The reference: the same frame with the ground rebuilt from nothing round the camera.
    for (const t of [...st.tiles.values()]) st.drop(t);
    st.prime(cam.x, cam.y, cam.z, 20000);
    for (let i = 0; i < 4; i++) {
      sim.step(1 / 20);
      await wait(20);
    }
    const ref = measure();
    say(`backdrop over land: now ${JSON.stringify(now)}; rebuilt ${JSON.stringify(ref)}`);
    r.ok('menu-backdrop: no black over the island — no more dark land pixels than the ground rebuilt fresh', now.n > 40 && now.dark <= ref.dark + 0.03 && now.dark < 0.15,
      `${(now.dark * 100).toFixed(1)}% of ${now.n} land pixels under ${DARK}/255 (rebuilt: ${(ref.dark * 100).toFixed(1)}%), histogram ${now.hist.join('/')} vs ${ref.hist.join('/')}`);
    r.ok('menu-backdrop: the island is as bright as the ground rebuilt fresh', now.mean >= ref.mean * 0.9,
      `mean luminance ${now.mean.toFixed(1)} vs ${ref.mean.toFixed(1)}`);
  } finally {
    try {
      if (sim.state !== 'menu') sim.quitToMenu();
      sim.menus.chosenAircraft = before.aircraft;
      if (before.map && before.map !== sim.settings.map) sim.setMap(before.map);
      await wait(2000);
    } catch (e) {
      /* best effort */
    }
  }
}
