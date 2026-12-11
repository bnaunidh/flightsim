/**
 * The passenger's ARRIVAL CHIP against the rest of the screen (features/passenger/ui.js collapsePass),
 * in a real page, at whatever size the window is:
 *
 *   node tests/features/passenger-chip.playtest.mjs [--url=http://127.0.0.1:8942/]
 *
 * runs it as an iPad (1024 x 768 and 1180 x 820 on its side, 768 x 1024 upright) with the touch layer
 * on; the browser check alone (one-check.mjs) runs at the window's own size.
 *
 * v83.3 folded the arrival pass to a chip at the top, in the middle of the screen, once you walk off from
 * the gate; nobody had looked at it beside the touch HUD on an iPad. The chip's rectangle is held against
 * every other visible HUD or touch control (buttons, inputs, readouts, minimap and map canvases, the cards
 * and pads), twice: on foot on the apron where the chip first shows, and back in the aeroplane (O beside
 * it), where the pilot's whole HUD is up. Nothing may overlap it, and it must be on the screen.
 */
export const id = 'passenger-chip';

const wait = (ms) => new Promise((res) => setTimeout(res, ms));

/** Every visible thing of the HUD / touch layer that overlaps `chip` (a client rect), by name. */
export function overlaps(chip, mine, game) {
  const out = [];
  const seen = new Set();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const all = document.body.querySelectorAll('*');
  for (const el of all) {
    if (el === mine || mine.contains(el) || el.contains(mine) || el === game) continue;
    if (/^(SCRIPT|STYLE|LINK|META|HEAD|TITLE|BR|SVG|PATH|G|DEFS)$/i.test(el.tagName) && !el.closest('svg')) continue;
    if (el.closest('.pax-pass')) continue;
    let visible = false;
    try {
      visible = el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
    } catch (e) {
      visible = el.getClientRects().length > 0;
    }
    if (!visible) continue;
    const b = el.getBoundingClientRect();
    if (b.width < 4 || b.height < 4) continue;
    // A full-screen layer (the HUD's own wrapper, the page) is a container, not a control: judged by what is in it.
    if (b.width * b.height > vw * vh * 0.45) continue;
    const tag = el.tagName.toLowerCase();
    const interactive = /^(button|a|input|select|textarea|canvas|svg|img)$/.test(tag) || el.hasAttribute('tabindex') || el.getAttribute('role') === 'button';
    const leaf = !el.children.length && (el.textContent || '').trim().length > 0;
    // A panel or tape drawn as a box (the heading tape, the HUD's panels) is a readout too, though its text is in its children.
    const cs = getComputedStyle(el);
    const boxy = (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent') || cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0;
    if (!interactive && !leaf && !boxy) continue;
    // Inside an svg the svg is the control, not its parts.
    if (tag !== 'svg' && el.closest('svg')) continue;
    const ix = Math.min(chip.right, b.right) - Math.max(chip.left, b.left);
    const iy = Math.min(chip.bottom, b.bottom) - Math.max(chip.top, b.top);
    if (ix > 1 && iy > 1) {
      const name = `${tag}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : ''}${leaf ? ` "${el.textContent.trim().slice(0, 24)}"` : ''} [${Math.round(b.left)},${Math.round(b.top)} ${Math.round(b.width)}x${Math.round(b.height)}]`;
      if (!seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
  }
  return out;
}

export async function check(sim, r, say = () => {}) {
  const label = `${window.innerWidth}x${window.innerHeight}${sim.touch ? ' touch' : ''}`;
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const HOOK = await import('../../src/features/passenger/hook.js');
  const OF = (await import('../../src/features/onfoot.js')).onFoot;
  const T = await import('../../src/world/terrain.js');
  const errors = [];
  const onErr = (e) => errors.push(String((e && e.message) || e));
  window.addEventListener('error', onErr);
  const realRender = sim.renderer.render;
  const chip = () => {
    const c = document.querySelector('.pax-chip');
    return c && c.isConnected ? c : null;
  };
  try {
    say(`passenger-chip: ${label}`);
    if (T.MAP.id !== 'kestrel') {
      const before = sim.scenery;
      if (sim.game !== 'flight' && sim.switchGame) sim.switchGame('flight');
      sim.setMap('kestrel');
      for (let i = 0; i < 1600 && (sim.scenery === before || T.MAP.id !== 'kestrel'); i++) await wait(25);
    }
    await sim.startMode('free', { aircraft: 'a320', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, startAt: 'gate' });
    sim.step(1, 1 / 30);
    const M = await HOOK.passengerModule();
    await HOOK.flyAsPassenger(sim, { from: 'test' });
    for (let i = 0; i < 4; i++) sim.step(0.25, 1 / 30);
    // Arrive at the gate with no bridge to go up (the walk-off folds the pass), then walk off across the apron.
    M.__passenger.arrive(sim);
    await wait(700);
    sim.step(0.2, 1 / 30);
    const p0 = OF.active ? { x: OF.walker.x, z: OF.walker.z } : null;
    if (p0) OF.place(p0.x + 30, p0.z + 30, 0);
    await wait(900);
    sim.step(0.3, 1 / 30);
    let c = chip();
    r.ok(`passenger-chip: ${label}: (set-up) off the aeroplane and walked away, the arrival pass is folded to its chip`, OF.active && !!c && !M.state().passShown, c ? `${c.textContent}` : `no chip (on foot ${OF.active}, shown ${M.state().passShown})`);
    const geo = (el) => {
      const b = el.getBoundingClientRect();
      return { x: Math.round(b.left), y: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height) };
    };
    if (c) {
      const check1 = (where) => {
        const el = chip();
        if (!el) return r.ok(`passenger-chip: ${label}: ${where}: the chip is there`, false, 'none');
        const b = el.getBoundingClientRect();
        const hit = overlaps(b, el, sim.renderer.domElement);
        r.ok(`passenger-chip: ${label}: ${where}: the chip is on the screen, a thumb's size, and overlaps no other HUD or touch control`,
          b.left >= 0 && b.right <= window.innerWidth && b.top >= 0 && b.bottom <= window.innerHeight && b.height >= 40 && hit.length === 0,
          `chip ${JSON.stringify(geo(el))} of ${window.innerWidth}x${window.innerHeight}${hit.length ? `; overlaps ${hit.join(' | ')}` : ''}`);
      };
      check1('on foot on the apron');
      // Back in the aeroplane (O beside it): the pilot's whole HUD, the chip still folded.
      OF.place(sim.aircraft.pos.x, sim.aircraft.pos.z, 0);
      sim.step(0.3, 1 / 30);
      sim.tap('KeyO');
      sim.step(0.5, 1 / 30);
      for (let i = 0; i < 6; i++) sim.step(0.1, 1 / 30);
      check1('back in the aeroplane');
    }
    r.ok(`passenger-chip: ${label}: no errors on the page`, errors.length === 0, errors.slice(0, 3).join(' || '));
  } finally {
    sim.renderer.render = realRender;
    window.removeEventListener('error', onErr);
    sim.autoPauseOnHide = origAuto;
    try {
      sim.quitToMenu('main');
    } catch (e) {
      /* already out */
    }
  }
}
