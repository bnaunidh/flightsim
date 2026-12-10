/**
 * The red aviation lights on the city towers (world/skyline.js), in the game:
 *
 *   node .claude/devtools/briefs/one-check-named.mjs '<url>?mute=1' ./tests/features/tower-lamps.browser.js check "" 1
 *
 * The owner, 2026-12-08: "the red lights in the towers in the city are out". On both maps with a
 * downtown (Gateway, Meridian), at night:
 *   - the lamps are there, one a tall tower, lit, and stay lit over five seconds of game time
 *     (never dark: the old ones were out one second in two), burning STEADY while Reduce flashing
 *     is on -- not one frame differs from the last;
 *   - SEEN: from 1.5 km, in the drawn frame, the pixels where the lamps are come out red
 *     (the old 1.4 m cubes were under a pixel there);
 *   - by day they are out and there are no halos.
 */
export const id = 'tower-lamps';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

export async function check(sim, r, say = () => {}) {
  const THREE = await import('../../src/vendor/three.module.js');
  const FS = await import('../../src/render/flash-safety.js');
  const startMap = sim.settings.map;
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e).slice(0, 160));
  window.addEventListener('error', onErr);
  const toMap = async (map) => {
    if (sim.settings.map === map && sim.scenery) return;
    const before = sim.scenery;
    sim.setMap(map);
    for (let i = 0; i < 900 && sim.scenery === before; i++) await wait(10);
  };
  try {
    r.ok('tower lamps: Reduce flashing is on (the default)', FS.FLASH.reduce === true);
    for (const map of ['gateway', 'meridian']) {
      say(`tower lamps: ${map} at night`);
      await toMap(map);
      await sim.startMode('free', { aircraft: 'skylark', time: 'night', condition: 'clear', windSpeedKts: 0, loadingScreen: false, airborne: true });
      for (let i = 0; i < 10; i++) sim.update(1 / 30);
      let lamps = null;
      let glow = null;
      sim.scene.traverse((o) => {
        if (/^skyline-.*-lamps$/.test(o.name)) lamps = o;
        if (/^skyline-.*-lamp-glow$/.test(o.name)) glow = o;
      });
      r.ok(`tower lamps: ${map}: a lamp on every tall tower, each with a halo`, !!lamps && lamps.count >= 5 && !!glow && glow.geometry.attributes.position.count === lamps.count, lamps ? `${lamps.count} lamps` : 'none');
      if (!lamps || !glow) continue;
      // Five seconds of the game's own frames.
      let [lo, hi, step, was, dark] = [Infinity, 0, 0, null, 0];
      for (let f = 0; f < 150; f++) {
        sim.update(1 / 30);
        const e = lamps.material.emissiveIntensity;
        lo = Math.min(lo, e);
        hi = Math.max(hi, e);
        if (was != null) step = Math.max(step, Math.abs(e - was) / 1.5);
        was = e;
        if (!glow.visible || glow.material.opacity < 0.3) dark++;
      }
      r.ok(`tower lamps: ${map}: lit all night, never dark`, lo > 1.2 && dark === 0, `emissive ${lo.toFixed(2)}..${hi.toFixed(2)}, ${dark} dark frames`);
      r.ok(`tower lamps: ${map}: steady, no change between frames (Reduce flashing on)`, step === 0 && hi === lo, `biggest step ${(step * 100).toFixed(1)}%`);

      // Seen from 1.5 km: draw a frame and read the pixels where the lamps are.
      sim.scene.updateMatrixWorld(true);
      const m4 = new THREE.Matrix4();
      const pts = [];
      const c = new THREE.Vector3();
      for (let i = 0; i < lamps.count; i++) {
        lamps.getMatrixAt(i, m4);
        const p = new THREE.Vector3().setFromMatrixPosition(m4.premultiply(lamps.matrixWorld));
        pts.push(p);
        c.add(p);
      }
      c.multiplyScalar(1 / pts.length);
      for (let i = 0; i < 90 && lamps.material.emissiveIntensity < 1.3; i++) sim.update(1 / 30);
      const cam = sim.camera.clone();
      cam.position.set(c.x - 1200, c.y + 60, c.z + 900);
      cam.up.set(0, 1, 0);
      cam.lookAt(c);
      cam.fov = 50;
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld(true);
      const gl = sim.renderer.getContext();
      sim.renderer.setRenderTarget(null);
      sim.renderer.render(sim.scene, cam);
      const [W, H] = [gl.drawingBufferWidth, gl.drawingBufferHeight];
      const px = new Uint8Array(7 * 7 * 4);
      let red = 0;
      let seen = 0;
      const best = [0, 0, 0];
      for (const p of pts) {
        const s = p.clone().project(cam);
        if (Math.abs(s.x) > 0.98 || Math.abs(s.y) > 0.98 || s.z > 1) continue;
        seen++;
        const x = Math.round((s.x * 0.5 + 0.5) * W);
        const y = Math.round((s.y * 0.5 + 0.5) * H);
        gl.readPixels(Math.max(0, x - 3), Math.max(0, y - 3), 7, 7, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let hit = false;
        for (let k = 0; k < px.length; k += 4) {
          if (px[k] > 150 && px[k] > px[k + 1] * 2.2 && px[k] > px[k + 2] * 2.2) hit = true;
          if (px[k] - px[k + 1] > best[0] - best[1]) [best[0], best[1], best[2]] = [px[k], px[k + 1], px[k + 2]];
        }
        if (hit) red++;
      }
      // (a lamp behind a nearer tower is not seen: most of them, not all)
      r.ok(`tower lamps: ${map}: seen red from 1.5 km`, seen >= 3 && red >= Math.ceil(seen * 0.6), `${red} of ${seen} lamps in view drawn red; reddest pixel rgb(${best.join(',')})`);

      say(`tower lamps: ${map} by day`);
      await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, loadingScreen: false, airborne: true });
      for (let i = 0; i < 20; i++) sim.update(1 / 30);
      lamps = glow = null;
      sim.scene.traverse((o) => {
        if (/^skyline-.*-lamps$/.test(o.name)) lamps = o;
        if (/^skyline-.*-lamp-glow$/.test(o.name)) glow = o;
      });
      r.ok(`tower lamps: ${map}: out by day`, !!lamps && !!glow && glow.visible === false && lamps.material.emissiveIntensity < 0.3, lamps ? `emissive ${lamps.material.emissiveIntensity.toFixed(2)}` : 'none');
    }
    r.ok('tower lamps: no errors', errors.length === 0, errors.slice(0, 2).join(' | '));
  } finally {
    window.removeEventListener('error', onErr);
    sim.autoPauseOnHide = autoPause;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (startMap && sim.settings.map !== startMap) await toMap(startMap);
  }
  return r;
}
