/**
 * The World Map on the menus BEFORE the features have arrived (the owner,
 * v81.9: "world map button going away"). On the player's path the features
 * (features/index.js, world-preview.js among them) come after the menu, and
 * since v81.8 later than before: until they did, the map picker had no World
 * Map card at all and a remembered World Map read "Kestrel Island" on the
 * front page. Now:
 *
 *   - the picker has the World Map's stand-in card at the top from the first
 *     frame (ui/menus.js buildMaps), and the menus name a remembered World Map
 *     from the first frame (Menus.syncMap, main.js boot);
 *   - its Fly here waits for the features, then presses the real card's;
 *   - once the features are in, the real card has taken its place: one World
 *     Map card, first, and no stand-in left.
 *
 * The "before" is a second Menus built off screen (the menus as the boot builds
 * them, with nothing installed into them), so it runs on either path.
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/world-card-early.browser.js check "" 1
 */
export const id = 'world-card-early';

export async function check(sim, r) {
  const { Menus } = await import('../../src/ui/menus.js');
  const { WORLD_MAP, WORLD_MAP_TITLE } = await import('../../src/core/storage.js');
  const { WORLD_PREVIEW_TITLE } = await import('../../src/world/worldmap/preview.js');
  r.ok('world-card-early: the menus\' name for it is the preview\'s own', WORLD_MAP_TITLE === WORLD_PREVIEW_TITLE, `${WORLD_MAP_TITLE} / ${WORLD_PREVIEW_TITLE}`);

  // Before: a fresh Menus, as boot builds it, nothing installed.
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-99999px;top:0;width:1280px;height:800px;';
  document.body.appendChild(host);
  let release;
  const ready = new Promise((res) => (release = res));
  let chose = null;
  try {
    const m = new Menus(host, { featuresReady: () => ready, chooseMap: (id) => (chose = id), onClick: () => {} });
    const grid = m.screens.maps.querySelector('.map-grid');
    const stub = grid.querySelector('[data-world-preview-stub]');
    r.ok('world-card-early: before the features, the picker has the World Map card, first', !!stub && grid.firstElementChild === stub && stub.querySelector('h3').textContent === WORLD_MAP_TITLE);
    r.ok('world-card-early: the stand-in is not one of the island cards (no data-map-card)', stub && !stub.hasAttribute('data-map-card'));
    m.syncMap(WORLD_MAP);
    const names = [...host.querySelectorAll('[data-map-name]')].map((e) => e.textContent);
    r.ok('world-card-early: a remembered World Map is named on the front page before the features', names.length > 0 && names.every((n) => n === WORLD_MAP_TITLE), names.join(' | '));
    r.ok('world-card-early: the stand-in is marked as your map, no island card is', stub.classList.contains('is-current') && !m.screens.maps.querySelector('[data-map-card].is-current'));
    m.syncMap('kestrel');
    r.ok('world-card-early: another map chosen, the stand-in is not marked', !stub.classList.contains('is-current') && /Kestrel/.test(host.querySelector('[data-map-name]').textContent));

    // Fly here on the stand-in waits for the features, then presses the real card's.
    m.current = 'maps';
    let pressed = 0;
    const real = document.createElement('article');
    real.setAttribute('data-world-preview-card', '');
    real.innerHTML = '<button data-wp-fly>Fly here</button>';
    real.querySelector('button').addEventListener('click', () => pressed++);
    const fly = stub.querySelector('[data-wp-stub-fly]');
    fly.click();
    r.ok('world-card-early: Fly here on the stand-in waits (says Loading…)', fly.disabled && /Loading/.test(fly.textContent) && pressed === 0);
    stub.remove();
    grid.insertBefore(real, grid.firstChild);
    release();
    await new Promise((res) => setTimeout(res, 50));
    r.ok('world-card-early: ...and presses the real card\'s Fly here once they are in', pressed === 1, `pressed ${pressed}, chose ${chose}`);
  } catch (e) {
    r.ok('world-card-early: the off-screen menus were built', false, String((e && e.stack) || e).slice(0, 300));
  } finally {
    host.remove();
  }

  // After: the game's own picker, with the features in.
  await sim.featuresReady;
  if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu('main');
  sim.menus.show('maps');
  const grid = sim.menus.screens.maps.querySelector('.map-grid');
  const cards = grid.querySelectorAll('[data-world-preview-card]');
  r.ok('world-card-early: with the features in, one real World Map card, first, and no stand-in left', cards.length === 1 && grid.firstElementChild === cards[0] && !grid.querySelector('[data-world-preview-stub]'), `${cards.length} cards, stub ${!!grid.querySelector('[data-world-preview-stub]')}`);
  sim.menus.show('main');
}
