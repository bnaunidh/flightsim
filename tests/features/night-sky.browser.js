/**
 * Browser checks for the real night sky (src/features/night-sky.js), on the
 * real renderer:
 *
 *   1. It arrives after the menu: the catalogue, the Milky Way (above Low)
 *      and the moon's face; the dome's own stars step aside as the real ones
 *      come in, and come back when the feature is switched off (the fallback).
 *   2. By day nothing of it is drawn; at night the stars are; and going from
 *      day to night links no new shader program (both were compiled with
 *      the world).
 *   3. THE PICTURE IS THE SKY: looking north from 46° N, the brightest thing
 *      in the middle of the screen is Polaris, 46° up; looking at where
 *      Orion's belt should be on a December midnight, three bright points in
 *      a row are there.
 *   4. THE MILKY WAY'S PICTURE is in register: bright through Sagittarius,
 *      Cygnus, Cassiopeia and Carina, dark at the galactic pole and in the
 *      Great Bear, read from the file's own pixels at the places astro.js
 *      gives.
 *   5. A star is steady: turned a quarter of a pixel at a time, a lone
 *      star's light on the screen never changes by 6% from one frame to the next.
 */
const A = await import('../../src/features/night-sky/astro.js');
const NS = await import('../../src/features/night-sky.js');
const THREE = await import('../../src/vendor/three.module.js');

const wait = (ms) => new Promise((f) => setTimeout(f, ms));

function lookAt(sim, azDeg, altDeg, fov) {
  const c = sim.camera;
  const a = azDeg * A.DEG;
  const e = altDeg * A.DEG;
  c.up.set(0, 1, 0);
  c.lookAt(c.position.clone().add(new THREE.Vector3(Math.cos(e) * Math.sin(a), Math.sin(e), -Math.cos(e) * Math.cos(a))));
  if (fov) {
    c.fov = fov;
    c.updateProjectionMatrix();
  }
  c.updateMatrixWorld(true);
  sim.renderFrame();
}

/** The middle of the screen, `half` pixels each way, as brightness 0..255 (row 0 at the bottom). */
function readCentre(sim, half) {
  const gl = sim.renderer.getContext();
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  const W = gl.drawingBufferWidth;
  const H = gl.drawingBufferHeight;
  const n = half * 2 + 1;
  const px = new Uint8Array(n * n * 4);
  gl.readPixels((W >> 1) - half, (H >> 1) - half, n, n, gl.RGBA, gl.UNSIGNED_BYTE, px);
  const lum = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) lum[i] = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
  return { lum, n };
}

export async function check(sim, r) {
  const hadUi = document.getElementById('ui');
  const ui0 = hadUi ? hadUi.style.visibility : '';
  try {
    await sim.startMode('free', { airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 0, map: 'meadow' });
    sim.step(0.5);
    for (let i = 0; i < 150 && !(NS.nightSkyState().stars && NS.nightSkyState().moon && (NS.nightSkyState().milky || (sim.qualityBuilt || sim.settings.quality) === 'low')); i++) await wait(100);
    sim.step(3);
    const q = sim.settings.performanceMode ? 'low' : sim.qualityBuilt || sim.settings.quality;
    let st = NS.nightSkyState();
    r.ok('night-sky: the catalogue, the moon\'s face and (above Low) the Milky Way arrive after the menu', st.stars === 9096 && st.moon && st.failed.length === 0 && (q === 'low' ? !st.milky : st.milky), `${st.stars} stars, moon ${st.moon}, Milky Way ${st.milky} on ${q}; failed: ${st.failed.join(', ') || 'none'}`);
    r.ok('night-sky: by day nothing of it is drawn', !st.starsDrawn && !st.milkyDrawn && sim.sky.uniforms.uMoon.value < 0.004, `stars ${st.starsDrawn}, Milky Way ${st.milkyDrawn}`);

    // Its two programs were compiled with the world (the late features' warm on the menu, or the boot's): by day, never yet drawn, they exist.
    const progOf = (m) => {
      try {
        return sim.renderer.properties.get(m).currentProgram || null;
      } catch (e) {
        return null;
      }
    };
    for (let i = 0; i < 100 && !NS.nightSkyMaterials().every(progOf); i++) await wait(100);
    const mine0 = NS.nightSkyMaterials().map(progOf);
    const progs0 = new Set(sim.renderer.info.programs);
    sim.weather.setTime('night');
    sim.weather.latitude = 46;
    sim.weather.dayOfYear = 355;
    sim.weather.setHour(24);
    sim.weather.moonPhase = 0;
    // Above the weather: where the day's clouds have drifted to must not decide whether a star is seen.
    sim.aircraft.pos.y = 12500;
    sim.step(1);
    sim.aircraft.pos.y = 12500;
    sim.step(0.05);
    if (hadUi) hadUi.style.visibility = 'hidden';
    lookAt(sim, 0, 46, 30);
    const fresh = sim.renderer.info.programs.filter((p) => !progs0.has(p));
    st = NS.nightSkyState();
    r.ok('night-sky: at night the real stars are drawn and the dome\'s own are off', st.starsDrawn && st.fade === 1 && sim.sky.uniforms.uStars.value === 0 && sim.sky.uniforms.uMoonFace.value === 1 && (q === 'low' || st.milkyDrawn), `fade ${st.fade}, the dome's uStars ${sim.sky.uniforms.uStars.value}, limit ${st.vis.limit.toFixed(2)}`);
    const mine1 = NS.nightSkyMaterials().map(progOf);
    r.ok('night-sky: its programs are compiled before the first night (with the world), and night falling links none for it', mine0.length === (q === 'low' ? 1 : 2) && mine0.every(Boolean) && mine1.every((p, i) => p === mine0[i]) && !fresh.some((p) => mine1.includes(p)), `${mine0.filter(Boolean).length}/${mine0.length} compiled by day; ${fresh.length} programs new at nightfall in all (the night's own lights), none of them the sky's`);

    // 3. Polaris: the brightest point within a couple of degrees of the pole's place, which is 46° up in the north.
    {
      const { lum, n } = readCentre(sim, 40);
      let best = 0;
      let bi = 0;
      let sum = 0;
      for (let i = 0; i < lum.length; i++) {
        sum += lum[i];
        if (lum[i] > best) {
          best = lum[i];
          bi = i;
        }
      }
      const mean = sum / lum.length;
      const dx = (bi % n) - 40;
      const dy = Math.floor(bi / n) - 40;
      // 30° of view over the picture's height: Polaris is 0.74° from the pole.
      const degPerPx = 30 / sim.renderer.getContext().drawingBufferHeight;
      const off = Math.hypot(dx, dy) * degPerPx;
      r.ok('night-sky: looking north, 46° up from 46° N, Polaris is there: a bright point within a degree of the pole', best > mean + 60 && off < 1.2, `brightest ${best.toFixed(0)} against a sky of ${mean.toFixed(0)}, ${off.toFixed(2)}° from the pole`);
    }
    // Orion's belt: Alnitak, Alnilam, Mintaka, where the turn of the sky puts them.
    {
      const m = A.skyMatrix(46, A.siderealTime(355, 24));
      const belt = [[85.19, -1.943], [84.053, -1.202], [83.002, -0.299]].map(([ra, dec]) => A.altAz(A.toWorld(m, A.equatorial(ra, dec))));
      const mid = belt[1];
      lookAt(sim, mid.azDeg, mid.altDeg, 30);
      const gl = sim.renderer.getContext();
      const W = gl.drawingBufferWidth;
      const H = gl.drawingBufferHeight;
      const found = [];
      for (const s of belt) {
        const d = new THREE.Vector3(Math.cos(s.altDeg * A.DEG) * Math.sin(s.azDeg * A.DEG), Math.sin(s.altDeg * A.DEG), -Math.cos(s.altDeg * A.DEG) * Math.cos(s.azDeg * A.DEG));
        const p = sim.camera.position.clone().addScaledVector(d, 1000).project(sim.camera);
        const x = Math.round((p.x * 0.5 + 0.5) * W);
        const y = Math.round((p.y * 0.5 + 0.5) * H);
        const px = new Uint8Array(7 * 7 * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.readPixels(x - 3, y - 3, 7, 7, gl.RGBA, gl.UNSIGNED_BYTE, px);
        let mx = 0;
        for (let i = 0; i < 49; i++) mx = Math.max(mx, px[i * 4 + 1]);
        found.push(mx);
      }
      r.ok('night-sky: Orion\'s belt is where a December midnight puts it: three bright stars in a row, due south and 42° up', found.every((v) => v > 150) && Math.abs(mid.azDeg - 180) < 25 && mid.altDeg > 35, `green at the three places ${found.join(', ')}; Alnilam at azimuth ${mid.azDeg.toFixed(0)}°, ${mid.altDeg.toFixed(0)}° up`);

      // 5. Steady: a lone star's light summed over its spot, as the view turns a quarter of a pixel at a time.
      const lone = A.altAz(A.toWorld(m, A.equatorial(72.46, 6.961))); // pi3 Orionis, magnitude 3.2, nothing bright beside it
      const sums = [];
      const stepDeg = 30 / H / 4;
      for (let k = 0; k < 12; k++) {
        lookAt(sim, lone.azDeg + k * stepDeg, lone.altDeg + k * stepDeg * 0.6, 30);
        // The star's light over the sky's own: the window's rim is the sky (its average, not its darkest pixel: 8 bits step).
        const { lum, n } = readCentre(sim, 8);
        let rim = 0;
        let rims = 0;
        for (let i = 0; i < lum.length; i++) {
          const x = i % n;
          const y = (i / n) | 0;
          if (x === 0 || y === 0 || x === n - 1 || y === n - 1) {
            rim += lum[i];
            rims++;
          }
        }
        rim /= rims;
        let sum = 0;
        for (const v of lum) sum += v - rim;
        sums.push(sum);
      }
      const mean = sums.reduce((a, b) => a + b, 0) / sums.length;
      let jump = 0;
      for (let k = 1; k < sums.length; k++) jump = Math.max(jump, Math.abs(sums[k] - sums[k - 1]) / mean);
      r.ok('night-sky: a star is steady: turned a quarter of a pixel at a time, its light never changes by 6% from one frame to the next', mean > 200 && jump < 0.06, `largest step ${(jump * 100).toFixed(1)}% of ${mean.toFixed(0)}`);
    }

    // 1b. The fallback: switched off, the real stars fade and the dome's own come back; on again, they return.
    NS.NIGHT_SKY.on = false;
    sim.step(3.5);
    const off = { fade: NS.nightSkyState().fade, dome: sim.sky.uniforms.uStars.value, drawn: NS.nightSkyState().starsDrawn };
    NS.NIGHT_SKY.on = true;
    sim.step(3.5);
    r.ok('night-sky: without it the dome draws its own stars again (the fallback), cross-faded both ways', off.fade === 0 && off.dome > 0.5 && !off.drawn && NS.nightSkyState().fade === 1 && sim.sky.uniforms.uStars.value === 0, `off: fade ${off.fade}, the dome's stars ${off.dome.toFixed(2)}; on again: fade ${NS.nightSkyState().fade}`);

    // 2b. A full moon leaves the bright stars only, and no Milky Way; overcast leaves none.
    sim.weather.moonPhase = 1;
    sim.step(0.5);
    const full = NS.nightSkyState();
    sim.weather.moonPhase = 0;
    r.ok('night-sky: a full moon leaves stars to about magnitude 4 and no Milky Way', full.vis.limit > 3.6 && full.vis.limit < 4.5 && !full.milkyDrawn, `limit ${full.vis.limit.toFixed(2)}, Milky Way drawn ${full.milkyDrawn}`);

    // 4. The Milky Way's picture, at the places astro.js gives.
    {
      const img = new Image();
      await new Promise((ok, no) => {
        img.onload = ok;
        img.onerror = no;
        img.src = NS.NIGHT_SKY.dir + 'milkyway.jpg';
      });
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const at = (ra, dec) => {
        const [u, v] = A.milkyWayUV(ra, dec);
        const d = g.getImageData(Math.max(0, Math.round(u * c.width) - 8), Math.max(0, Math.round(v * c.height) - 8), 16, 16).data;
        let s = 0;
        for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
        return s / (d.length / 4) / 3;
      };
      const bright = { Sagittarius: at(270.5, -27.5), Cygnus: at(305, 40), Cassiopeia: at(15, 60), Carina: at(161, -59.7), Scutum: at(281, -7) };
      const dark = { 'the north galactic pole': at(192.9, 27.1), 'the Great Bear': at(165, 56), Sculptor: at(12, -27) };
      const lo = Math.min(...Object.values(bright));
      const hi = Math.max(...Object.values(dark));
      r.ok('night-sky: the Milky Way\'s picture is in register with the stars (bright through Sagittarius, Cygnus, Cassiopeia and Carina; dark at the galactic poles)', c.width === 2048 && c.height === 1024 && lo > 45 && hi < 12 && bright.Sagittarius > bright.Cassiopeia,
        `${Object.entries(bright).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}; ${Object.entries(dark).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}`);
    }
  } finally {
    NS.NIGHT_SKY.on = true;
    if (hadUi) hadUi.style.visibility = ui0;
    sim.camera.fov = 68;
    sim.camera.updateProjectionMatrix();
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
