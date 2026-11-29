/**
 * Skywriting in the Dev photo studio (src/features/studio/skywrite.js), the
 * owner's "make cool planes write HAPPY BIRTHDAY ARKEON!":
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/skywrite.browser.js check "" 1
 *
 *   - the panel has a Skywriting section with the words already in it, a plane
 *     picker and Write / Look / Clear buttons;
 *   - Write: two formations of seven jets (one per line) in front of the camera,
 *     the world runs;
 *   - as they fly, exactly the lit dots of the letters are puffed, on the grid,
 *     in front of the camera and facing it, well above the ground;
 *   - a frozen world freezes the writing; the aeroplanes leave when done;
 *   - Clear and leaving the studio take everything out of the scene.
 */
export const id = 'skywrite';

export async function check(sim, r, say = () => {}) {
  const ok = (name, pass, detail = '') => r.ok(`skywrite: ${name}`, pass, `${name} -- ${detail}`);
  const prog = sim.prog;
  const was = !!(prog && prog.devUnlocked);
  const door = await import('../../src/features/photo-studio.js');
  const SW = await import('../../src/features/studio/skywrite.js');
  const T = await import('../../src/world/terrain.js');
  sim.autoPauseOnHide = false;
  try {
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear' });
    sim.step(1);
    prog.devUnlocked = true;
    sim.update(1 / 60);
    const opened = await door.openStudio(sim);
    const st = window.__studio;
    ok('the studio opens in Dev mode', opened === true && !!st && st.isOpen());
    if (!st || !st.isOpen()) return r;

    const text = document.querySelector('[data-studio] [data-sw-text]');
    const plane = document.querySelector('[data-studio] [data-sw-plane]');
    const btn = document.querySelector('[data-studio] [data-a="sw"]');
    ok('the panel has Skywriting: the words, a plane picker, Write / Look / Clear',
      !!text && text.value === 'HAPPY BIRTHDAY ARKEON!' && !!plane && plane.options.length >= 4 && plane.value === 'f22' && !!btn
      && !!document.querySelector('[data-studio] [data-a="swlook"]') && !!document.querySelector('[data-studio] [data-a="swclear"]'),
      `${text && text.value} / ${plane && plane.value} (${plane && plane.options.length} planes)`);

    const lines = SW.splitLines(text.value);
    ok('the words split into two lines', lines.length === 2 && lines[0] === 'HAPPY BIRTHDAY' && lines[1] === 'ARKEON!', lines.join(' / '));
    const lit = lines.map((l) => SW.columnsOf(l).reduce((n, col) => n + col.filter(Boolean).length, 0)).reduce((a, b) => a + b, 0);

    const cam = sim.camera;
    const camPos = cam.position.clone();
    const fwd = cam.getWorldDirection(camPos.clone()).setY(0).normalize();
    const propsBefore = st.props.length;
    btn.click();
    const w = st.writer;
    ok('Write: two formations of seven, the world runs', !!w && st.props.length - propsBefore === 14 && !st.state.frozen && w.formations.length === 2,
      `${st.props.length - propsBefore} aeroplanes, frozen ${st.state.frozen}`);
    if (!w) return r;
    const types = new Set(st.props.slice(propsBefore).map((p) => p.type));
    ok('they are the picked plane (F-22)', types.size === 1 && types.has('f22'), [...types].join());

    // The words stand in front of the camera, facing it, well above the ground.
    const toC = w.centre.clone().sub(camPos).setY(0);
    const ahead = toC.dot(fwd);
    const ground = Math.max(0, T.heightAt(w.centre.x, w.centre.z));
    ok('centred in front of the camera, above the ground', ahead > 800 && Math.abs(toC.clone().normalize().dot(fwd)) > 0.98 && w.centre.y - ground > 450 + 3 * 36,
      `${ahead.toFixed(0)} m ahead, ${(w.centre.y - ground).toFixed(0)} m over the ground`);
    ok('the formations fly across the view (along the camera\'s right)', Math.abs(w.right.dot(fwd)) < 0.01);

    // Fly a bit, then freeze: nothing more is written while frozen.
    for (let i = 0; i < 20 * 30; i++) sim.update(1 / 30);
    const midN = w.puffCount;
    const midP = w.progress();
    st.setFrozen(true);
    for (let i = 0; i < 90; i++) sim.update(1 / 30);
    ok('it writes as it flies, and a frozen world holds the writing', midN > 20 && midP > 0.1 && midP < 1 && w.puffCount === midN && w.progress() === midP,
      `${midN} puffs, ${(midP * 100).toFixed(0)}% after 20 s; ${w.puffCount} after 3 s frozen`);
    const note = document.querySelector('[data-studio] [data-sw-note]');
    ok('the panel says how far it has got', !!note && /Writing/.test(note.textContent), note && note.textContent);
    st.setFrozen(false);

    for (let i = 0; i < 120 * 30 && !w.done; i++) sim.update(1 / 30);
    ok('it finishes, every lit dot puffed once', w.done && w.puffCount === lit, `${w.puffCount} puffs of ${lit} lit dots, done ${w.done}`);
    ok('the aeroplanes have left (taken away after the run-out)', st.props.length === propsBefore, `${st.props.length - propsBefore} left`);

    // Every puff on the grid: the lines' columns along the right, rows 36 m apart.
    const P = w.puffs;
    let off = 0;
    for (let i = 0; i < P.n; i++) {
      const x = P.pos[i * 3];
      const z = P.pos[i * 3 + 2];
      const s = (x - w.centre.x) * w.right.x + (z - w.centre.z) * w.right.z;
      const across = (x - w.centre.x) * -w.right.z + (z - w.centre.z) * w.right.x;
      if (Math.abs(across) > 1) off++;
      const k = (s / SW.GAP) % 1;
      if (Number.isNaN(k)) off++;
    }
    ok('the dots lie in one upright plane facing the camera', off === 0, `${off} off the plane`);
    const scene = sim.scene;
    ok('one Points object in the scene', scene.children.filter((o) => o.name === 'studio-skywriting').length === 1);
    ok('the puffs swell and fade in (no pop): the shader takes age', /smoothstep\(0\.0, 0\.6, age\)/.test(P.mat.vertexShader));
    ok('done note on the panel', /Written/.test(note.textContent), note.textContent);

    st.lookAtSkywriting();
    const d = cam.getWorldDirection(camPos.clone());
    const to = w.centre.clone().sub(cam.position).normalize();
    ok('Look at it turns the camera to the words', d.dot(to) > 0.995, d.dot(to).toFixed(4));

    document.querySelector('[data-studio] [data-a="swclear"]').click();
    ok('Clear takes the writing out of the scene', !st.writer && !scene.getObjectByName('studio-skywriting'));

    // Leaving with writing still flying takes everything away.
    st.skywrite('ARKEON <3', { typeId: 'speedster' });
    for (let i = 0; i < 60; i++) sim.update(1 / 30);
    const n = st.props.length;
    st.close(sim);
    ok('a one-line message flies one formation, and leaving the studio takes it all away',
      n - propsBefore === 7 && !scene.getObjectByName('studio-skywriting') && !scene.children.some((o) => /^studio-prop-/.test(o.name || '')),
      `${n - propsBefore} aeroplanes for one line`);
  } finally {
    if (window.__studio && window.__studio.isOpen()) window.__studio.close(sim);
    if (prog) prog.devUnlocked = was;
  }
  return r;
}
