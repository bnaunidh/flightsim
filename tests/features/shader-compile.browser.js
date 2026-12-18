/**
 * EVERY SHADER COMPILES (2026-12-18: on ?dev=1 a real airliner's "+detail"
 * paint failed to compile, 'vHdW' : redefinition — the HD detail patched in
 * twice, once through the material it was cloned from).
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1&dev=1' ./tests/features/shader-compile.browser.js check "" 1
 *
 * With the HD detail on (High) and off (Low), an airliner with its baked
 * maps (a320, b777), a fighter (fa18) and a light aeroplane (skylark) on the
 * ground at Kestrel: every program the renderer holds links (read straight
 * from the GL, so it holds without ?dev=1 too), and nothing logged a shader
 * error meanwhile. Leaves the quality and the menu as it found them.
 */
export const id = 'shader-compile';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function check(sim, r) {
  const P = await import('../flicker-probe.js');
  await sim.featuresReady;
  const gl = sim.renderer.getContext();
  const before = { quality: sim.settings.quality, auto: sim.settings.qualityAuto };
  const logged = [];
  const origError = console.error;
  console.error = function (...a) {
    const s = a.map((x) => String(x)).join(' ');
    if (/Shader Error|shader is not compiled|redefinition/i.test(s)) logged.push(s.replace(/\s+/g, ' ').slice(0, 220));
    return origError.apply(this, a);
  };
  /** Programs that did not link (a compile error in either stage stops the link). */
  const broken = () =>
    (sim.renderer.info.programs || [])
      .filter((p) => p.program && !gl.getProgramParameter(p.program, gl.LINK_STATUS))
      .map((p) => p.name || p.cacheKey.slice(-50));
  const quality = async (q) => {
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (sim.settings.quality !== q || sim.settings.qualityAuto) {
      sim.applySetting('quality', q);
      await sleep(500);
    }
  };
  try {
    r.ok('shader-compile: nothing failed before the first flight (the menu)', broken().length === 0 && logged.length === 0, broken().concat(logged).slice(0, 4).join(' | '));
    for (const q of ['high', 'low']) {
      await quality(q);
      for (const ac of ['a320', 'b777', 'fa18', 'skylark']) {
        await P.setupScenario(sim, { map: 'kestrel', altFt: 0, speed: 0, windKts: 0, aircraft: ac });
        sim.override = null;
        // The HD files arrive and the skins get their relief over a few seconds: draw through it.
        const t0 = performance.now();
        while (performance.now() - t0 < (q === 'high' ? 6000 : 2500)) {
          sim.step(1 / 30);
          sim.renderFrame();
          await sleep(40);
        }
        const bad = broken();
        r.ok(`shader-compile: ${q}, ${ac}: every program links and none logged an error`, bad.length === 0 && logged.length === 0, `${(sim.renderer.info.programs || []).length} programs; ` + bad.concat(logged).slice(0, 4).join(' | '));
      }
    }
  } finally {
    console.error = origError;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
    if (sim.settings.quality !== before.quality) sim.applySetting('quality', before.quality);
    if (before.auto) sim.settings.qualityAuto = true;
    await sleep(400);
  }
  return r;
}
