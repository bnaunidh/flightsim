/**
 * On-foot polish (owner, 2026-11-11), the parts node can check:
 *   - World Map tree cards stay whole up close on foot, and still fade near the eye in flight
 *     (worldmap/tree-cards.js setCardNearFade, switched by features/onfoot.js);
 *   - the runaway plane's prompts point at the PLANE pin and the beam, not "the middle of the map";
 *   - the minimap can follow someone other than the aeroplane (sim.mapCentre) and draws no plane
 *     glyph for a person.
 * The in-game behaviour (map follows you, the pin moves with her, the beam once she is down,
 * grass at your feet) is checked by the GM's browser run; see the commit.
 *
 *   node tests/features/onfoot-polish.mjs
 */
import { readFileSync } from 'node:fs';
let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
const TC = await import('../../src/world/worldmap/tree-cards.js');
const m = TC.mergedCardMaterial(1);
const sh = { uniforms: {}, vertexShader: '#include <common>\n#include <uv_vertex>\n#include <begin_vertex>', fragmentShader: '#include <normal_fragment_begin>\n#include <alphatest_fragment>' };
m.onBeforeCompile(sh);
const u = sh.uniforms.uCardNear;
ok('tree cards: the near fade reads a uniform', !!u && /uniform vec2 uCardNear/.test(sh.fragmentShader) && /smoothstep\(uCardNear\.x, uCardNear\.y/.test(sh.fragmentShader));
ok('tree cards: flying, a card still fades out 26-60 m from the eye', u.value.x === 26 && u.value.y === 60);
TC.setCardNearFade(true);
ok('tree cards: on foot, a tree you walk up to stays whole', u.value.x === 0 && u.value.y < 0.1);
TC.setCardNearFade(false);
ok('tree cards: back in the air, the fade is back', u.value.x === 26 && u.value.y === 60);
const rw = readFileSync(new URL('../../src/features/runaway.js', import.meta.url), 'utf8');
ok('runaway: no prompt sends you to "the middle of the map" any more', !/middle of the map/.test(rw.replace(/\/\*[\s\S]*?\*\//g, '')));
ok('runaway: the map follows you (sim.mapCentre) and she is a PLANE pin; the beam goes with the runaway', /sim\.mapCentre = R\.centre/.test(rw) && /label: 'PLANE'/.test(rw) && /R\.beacon\.visible = false/.test(rw));
const mm = readFileSync(new URL('../../src/ui/minimap.js', import.meta.url), 'utf8');
ok('minimap: follows sim.mapCentre when set, no plane glyph for a person', /sim\.mapCentre \|\|/.test(mm) && /craft\.kind === 'foot'\) return/.test(mm));
const of = readFileSync(new URL('../../src/features/onfoot.js', import.meta.url), 'utf8');
ok('on foot: the card fade is switched off while walking and back on after, grass hidden after', /cardFade\(true\)/.test(of) && /cardFade\(false\)/.test(of) && /hideGrass\(\)/.test(of) && /updateGrass\(sim, S\.walker, dt\)/.test(of));
const G = await import('../../src/features/onfoot-grass.js');
let lo = 0, hi = 0;
for (let x = -2000; x < 2000; x += 7) for (let z = -2000; z < 2000; z += 7) { const m = G.meadowAt(x, z); if (m > 0.8) hi++; else if (m < 0.05) lo++; }
ok('long grass: meadows of it, and plenty of short grass between', hi > 1000 && lo > hi, `${hi} meadow samples, ${lo} short`);
/*
 * Grass growing through the tarmac (owner, 2026-11-27): no clump on made ground, on every map — the
 * runways and their shoulders, every taxiway/apron/lead-in/turn pad, each building's footprint (the
 * terminal's floor is walked on) and the car park — and still grass on the open field beside them.
 */
{
  const Terrain = await import('../../src/world/terrain.js');
  const { MAPS } = await import('../../src/world/maps.js');
  const L = await import('../../src/world/airport-layout.js');
  const bad = [];
  let open = 0;
  for (const mp of MAPS) {
    Terrain.applyMap(mp.id);
    const lay = L.airportLayout();
    const R = Terrain.AIRPORT.runway;
    const pts = [[R.cx, R.cz, 'runway'], [R.cx + R.length / 2 - 5, R.cz + R.halfWidth - 1, 'runway end'], [R.cx, R.cz + R.halfWidth + 4, 'shoulder']];
    for (const r of lay.pavement) pts.push([(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, r.kind], [r.x0 + 0.5, r.z0 + 0.5, r.kind + ' corner']);
    for (const b of lay.buildings || []) if (b.rect) pts.push([(b.rect.x0 + b.rect.x1) / 2, (b.rect.z0 + b.rect.z1) / 2, b.kind]);
    for (const [x, z, what] of pts) if (!G.madeGround(x, z, lay)) bad.push(`${mp.id} ${what}`);
    // Well clear of the field, on the side away from the buildings: grass.
    if (!G.madeGround(R.cx + 37, R.cz - lay.side * (R.halfWidth + 40), lay)) open++;
  }
  ok('grass: none on any runway, taxiway, apron, building floor or car park, on all the maps', bad.length === 0, bad.slice(0, 6).join(', '));
  ok('grass: still grows on the open field beside the runway', open >= MAPS.length - 3, `${open} of ${MAPS.length} maps`);
  const src = readFileSync(new URL('../../src/features/onfoot-grass.js', import.meta.url), 'utf8');
  ok('grass: the layout asks madeGround for every clump', /groundKind\(\) !== 0 \|\| y < 0\.4 \|\| madeGround\(x, z, lay\)/.test(src));
  Terrain.applyMap('kestrel');
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
