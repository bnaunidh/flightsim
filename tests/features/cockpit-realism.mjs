/**
 * The cockpit's own instruments on Realistic (2026-12-18): the panel
 * altimeter and VSI — the glass screens (aircraft/cockpit/displays.js
 * readFlight) and the round gauges (aircraft/cockpit/gauges.js) — read as the
 * HUD does (features/realism/core.js rx.inst): the altimeter as set, so a
 * mis-set QNH shows its error, and the vertical speed needle's lag. On Normal
 * (no ac.rx) both read the aeroplane exactly as before.
 *
 *   node tests/features/cockpit-realism.mjs
 */
globalThis.document = globalThis.document || {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0,
    height: 0,
    style: {},
  }),
  createElementNS: () => ({ style: {} }),
  body: { appendChild() {} },
  documentElement: { classList: { toggle() {}, contains: () => false, add() {}, remove() {} } },
};
if (typeof globalThis.localStorage === 'undefined') {
  const mem = new Map();
  globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
}

const root = new URL('../../', import.meta.url);
const imp = (p) => import(new URL(p, root).href);
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} cockpit-realism: ${name}${detail ? ` -- ${detail}` : ''}`);
};
const near = (a, b, t) => Math.abs(a - b) <= t;

const { readFlight } = await imp('src/aircraft/cockpit/displays.js');
const { GaugePanel } = await imp('src/aircraft/cockpit/gauges.js');
const { UNITS } = await imp('src/aircraft/physics.js');
const R = await imp('src/features/realism/rules.js');
const { FT, FPM } = UNITS;

const plane = (rx) => ({ ias: 60, airspeed: 62, alt: 1000 / FT, agl: 1000 / FT, vs: 1500 / FPM, heading: 90, controls: {}, rx });

/* ---- the glass ---- */
const n = readFlight(plane(null), null, {});
ok('Normal: the screens read the true altitude and vertical speed', near(n.alt, 1000, 0.01) && near(n.vs, 1500, 0.01), `${n.alt.toFixed(1)} ft, ${n.vs.toFixed(0)} fpm`);
const err = R.altimeterErrorFt(1013, 1003);
ok('the rule: an altimeter left on 1013 in 1003 hPa air reads high', err > 200 && err < 320, `${err.toFixed(0)} ft`);
const rx = { altErrFt: err, vsShown: 420 };
const g = readFlight(plane(rx), null, {});
ok('Realistic: the screens read the altimeter as set (its error added)', near(g.alt, 1000 + err, 0.01), `${g.alt.toFixed(0)} ft`);
ok("Realistic: the screens' VSI is the lagging needle, not the true climb", near(g.vs, 420, 0.01), `${g.vs.toFixed(0)} fpm`);
ok('Realistic: the radio height (AGL) stays the true one', near(g.agl, 1000, 0.01));
ok('Realistic set right (no error, no lag yet): the same as Normal', (() => {
  const s = readFlight(plane({ altErrFt: 0, vsShown: 1500 }), null, {});
  return near(s.alt, 1000, 0.01) && near(s.vs, 1500, 0.01);
})());

/* ---- the round gauges (GaugePanel.update on a bare panel: only the numbers it smooths) ---- */
const bare = () => ({ smooth: { ias: 0, alt: 0, vs: 0, hdg: 0, pitch: 0, bank: 0, slip: 0, turn: 0 }, flags: [], lcds: [], faceMat: {}, needleMat: {}, symbolMat: {}, lampFns: [], live: [], _f: { y: 0 } });
const run = (p, secs = 3) => {
  const panel = bare();
  for (let t = 0; t < secs; t += 1 / 30) GaugePanel.prototype.update.call(panel, 1 / 30, p, {});
  return panel.smooth;
};
const gn = run(plane(null));
ok('Normal: the round altimeter and VSI settle on the true numbers', near(gn.alt, 1000, 1) && near(gn.vs, 1500, 5), `${gn.alt.toFixed(0)} ft, ${gn.vs.toFixed(0)} fpm`);
const gr = run(plane({ altErrFt: err, vsShown: 420 }));
ok('Realistic: the round altimeter reads as set', near(gr.alt, 1000 + err, 1), `${gr.alt.toFixed(0)} ft`);
ok('Realistic: the round VSI is the lagging needle', near(gr.vs, 420, 0.5), `${gr.vs.toFixed(0)} fpm`);

/* ---- the lag itself (core.js steps rx.vsShown with the class's time constant) ---- */
let shown = 0;
for (let t = 0; t < 1.6; t += 1 / 60) shown = R.lag(shown, 1000, 1 / 60, R.vsiTau('light'));
let shownJet = 0;
for (let t = 0; t < 0.35; t += 1 / 60) shownJet = R.lag(shownJet, 1000, 1 / 60, R.vsiTau('airliner'));
ok('the needle a panel now shows lags: ~63% of a step after its time constant (light 1.6 s, airliner 0.35 s)', near(shown, 632, 60) && near(shownJet, 632, 80), `${shown.toFixed(0)} / ${shownJet.toFixed(0)} of 1000`);

/* ---- V-speed marks: the fighter HUD (displays.js paintHUD) and a round ASI's bugs (gauges.js asi) ---- */
const { paintHUD } = await imp('src/aircraft/cockpit/displays.js');
const fakeG = () => {
  const said = [];
  return new Proxy({ said }, { get: (t, k) => (k === 'said' ? said : k === 'fillText' ? (s) => said.push(String(s)) : k === 'measureText' ? () => ({ width: 10 }) : typeof k === 'string' && /Style|Width|Cap|font|textAlign|textBaseline|globalAlpha/.test(k) ? '' : () => {}), set: () => true });
};
const bugsTo = { mode: 'to', list: [{ id: 'v1', kt: 138, label: '1' }, { id: 'vr', kt: 142, label: 'R' }, { id: 'v2', kt: 150, label: '2' }], sig: 'to11381R1422150' };
const hudAt = (ias, vbugs) => {
  const d = readFlight({ ...plane(null), ias: ias / UNITS.KTS }, null, {});
  d.vbugs = vbugs;
  const g = fakeG();
  paintHUD(g, 512, 512, d, {});
  return { shown: d.shown.hud, said: g.said };
};
const hn = hudAt(130, null);
ok('Normal: the fighter HUD has no V-speed marks', hn.shown.bugs === null && !hn.said.includes('R'));
const hr = hudAt(130, bugsTo);
ok('Realistic on the roll: the fighter HUD marks V1, VR and V2 beside its speed box', hr.shown.bugs === '1138 R142 2150' && ['1', 'R', '2'].every((l) => hr.said.includes(l)), hr.shown.bugs);
const far = hudAt(40, bugsTo);
ok('...only the marks within reach of the speed (40 kt: none yet)', far.shown.bugs === null);
const hApp = hudAt(150, { mode: 'app', list: [{ id: 'vref', kt: 132, label: 'REF' }], sig: 'appREF132' });
ok('Realistic on the approach: REF', hApp.shown.bugs === 'REF132' && hApp.said.includes('REF'));

let panel = null;
try {
  panel = new GaugePanel({ width: 0.6, height: 0.3, maxPx: 256 });
  panel.asi({ u: 0, v: 0, R: 0.06, min: 40, max: 170, white: [45, 85], green: [50, 125], yellow: [125, 160] });
} catch (e) {
  ok('a light panel builds in node', false, String(e && e.message));
}
if (panel) {
  const tick = (rx) => {
    for (let i = 0; i < 3; i++) panel.update(1 / 30, { ...plane(rx), ias: 30 }, {});
  };
  tick(null);
  ok('Normal: the round ASI builds no bugs', !panel.bugState && !panel.group.getObjectByName('ASI speed bug'));
  const light = { mode: 'to', list: [{ id: 'vr', kt: 55, label: 'R' }, { id: 'v2', kt: 64, label: '2' }], sig: 'toR552 64' };
  tick({ altErrFt: 0, vsShown: 0, bugs: light });
  const bugsOn = panel.group.children.filter((c) => c.name === 'ASI speed bug' && c.visible);
  ok('Realistic on the roll: the light ASI shows VR and V2 bugs on its rim, turned to their speeds', panel.bugState && panel.bugState.shown === 'R55 264' && bugsOn.length === 2 && bugsOn[0].rotation.z !== bugsOn[1].rotation.z && bugsOn.every((b) => b.userData.dynamic), panel.bugState && panel.bugState.shown);
  tick({ altErrFt: 0, vsShown: 0, bugs: { mode: 'app', list: [{ id: 'vref', kt: 61, label: 'REF' }], sig: 'appREF61' } });
  ok('...on the approach only REF', panel.group.children.filter((c) => c.name === 'ASI speed bug' && c.visible).length === 1 && panel.bugState.shown === 'REF61');
  tick({ altErrFt: 0, vsShown: 0, bugs: null });
  ok('...and none once Realistic has no marks to give', panel.group.children.filter((c) => c.name === 'ASI speed bug' && c.visible).length === 0);
}

// A dial whose rim runs under the cabin wall (the Skylark's ASI, light.js): a bug there comes in to the ticks, on the face.
{
  const clipped = new GaugePanel({ width: 0.4, height: 0.3, maxPx: 256, outline: [[-0.03, -0.15], [0.2, -0.15], [0.2, 0.15], [-0.03, 0.15]] });
  clipped.asi({ u: 0, v: 0, R: 0.05, min: 40, max: 170 });
  for (let i = 0; i < 2; i++) clipped.update(1 / 30, { ...plane({ altErrFt: 0, vsShown: 0, bugs: { mode: 'to', list: [{ id: 'vr', kt: 52, label: 'R' }, { id: 'v2', kt: 120, label: '2' }], sig: 'x' } }), ias: 30 }, {});
  const [low, high] = clipped.group.children.filter((c) => c.name === 'ASI speed bug');
  ok("a bug whose spot on the rim is off the panel's face comes in; one on the face stays on the rim", low.visible && high.visible && low.children[0].scale.x < 0.8 && high.children[0].scale.x === 1, `${low.children[0].scale.x} / ${high.children[0].scale.x}`);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
