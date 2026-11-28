/**
 * Airport charts (the owner, 2026-11-27: "add airport charts you can
 * inspect"). THIS FILE IS ONLY THE DOOR: the panel, its drawing and its
 * model (./airport-chart/) are fetched the first time a chart is opened.
 *
 *   OPEN   the live map: pick an airport, then CHART on its card;
 *          the ATC card (the radio menu): CHART — the field you are at.
 *          sim.airportChart.open(fieldId?) for anything else.
 *   CLOSE  the ✕, a tap outside the sheet, or Esc (the Pause key).
 *
 * No key of its own, so nothing a touchscreen cannot reach. Imported FIRST
 * in features/index.js: while a chart is open its key() answers every key
 * before any other feature and before the aeroplane, so reading a chart
 * never switches a light, drops the gear or rolls the wings.
 */
import { registerExtension } from '../game/extensions.js';
import { icon } from '../ui/icons.js';

const S = { panel: null, loading: null, acc: 1, hooked: false };

function load() {
  if (!S.loading) {
    S.loading = import('./airport-chart/panel.js').then((m) => {
      S.panel = m;
      return m;
    });
    // A failed fetch (offline, a new version mid-flight) may be tried again.
    S.loading.catch(() => {
      S.loading = null;
    });
  }
  return S.loading;
}

/** Open the chart of a live-map airport (`fieldId`), or of the field you are at. Resolves true when it is up. */
export function openChart(sim, fieldId = null) {
  if (!sim || sim.state !== 'flying') return Promise.resolve(false);
  return load().then((m) => m.open(sim, fieldId)).catch((err) => {
    console.warn('[airport-chart] could not open', err);
    if (sim.hud) sim.hud.notify('The chart could not be loaded', 'warn', 3);
    return false;
  });
}

/** The CHART button on the ATC card (features/pilot-systems.js builds the card the first time you sit in a cockpit). */
function hookRadio(sim) {
  const card = document.querySelector('.ps-radio');
  if (!card || card.querySelector('[data-chart]')) return;
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'ps-btn is-wide';
  b.setAttribute('data-chart', '');
  b.setAttribute('aria-label', 'Open the airport chart');
  b.style.cssText = 'min-height:44px;width:100%;box-sizing:border-box;justify-content:center;margin-top:6px';
  b.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px">${icon('map', 14)} CHART</span><small>airport diagram</small>`;
  b.addEventListener('click', (e) => {
    e.preventDefault();
    b.blur();
    openChart(sim);
  });
  const note = card.querySelector('.ps-note');
  if (note) card.insertBefore(b, note);
  else card.appendChild(b);
}

registerExtension({
  id: 'airport-chart',
  install(sim) {
    sim.airportChart = {
      open: (fieldId) => openChart(sim, fieldId),
      close: () => S.panel && S.panel.close(sim),
      isOpen: () => !!(S.panel && S.panel.isOpen()),
      loaded: () => !!S.panel,
      state: () => (S.panel ? S.panel.state() : null),
    };
    // CHART on the live map's card for an airport. The map is a feature like this one, already in the
    // bundle: asked for here rather than imported at the top, so this file stays first in the list.
    import('./livemap/livemap.js').then((L) => {
      if (S.hooked) return;
      S.hooked = true;
      L.addSelectionAction({ id: 'chart', label: 'CHART', order: 4, visible: (s, w) => !!w && w.kind === 'airport', run: (s, w) => openChart(s, w.ref) });
    }).catch(() => {});
    // The two buttons: a full 44 px on the map's card, and folded away with the ATC window's other buttons when it is shrunk to its title.
    if (typeof document !== 'undefined' && !document.getElementById('ac-door')) {
      const st = document.createElement('style');
      st.id = 'ac-door';
      st.textContent = '.lm-side button[data-lm-act="chart"]{min-height:44px;min-width:64px}.ps-radio.is-mini [data-chart]{display:none}';
      document.head.appendChild(st);
    }
  },
  startMode(sim) {
    if (S.panel) S.panel.close(sim);
    S.acc = 1;
  },
  stop(sim) {
    if (S.panel) S.panel.dispose();
  },
  update(sim, dt) {
    if (S.panel && S.panel.isOpen()) S.panel.frame(sim, dt);
    S.acc += dt;
    if (S.acc >= 0.5 && typeof document !== 'undefined') {
      S.acc = 0;
      hookRadio(sim);
    }
  },
  key(sim, code, down, e) {
    return S.panel && S.panel.isOpen() ? S.panel.key(sim, code, down, e) : false;
  },
});

export const __airportChart = { S, load };
