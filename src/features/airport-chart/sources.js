/**
 * Where a chart's numbers come from: the data the world itself is built from,
 * read only. Nothing here builds or moves anything.
 *
 *   the field the world is built round   world/airport-layout.js airportLayout() (runways, taxiway,
 *     (every map; on the World Map the     connectors, holds, apron, stands, terminal, tower, hangars,
 *     field you started from)              fire, fuel, car park, windsock), terrain.js AIRPORT (elevation,
 *                                          headings), airport.js designatorFor, pads.js PADS
 *   another World Map field              its record in worldmap/preview-data.js through
 *                                          worldmap/outstation.js fieldPlan(a) and field-look.js standsOf(a)
 *                                          — what outstation.js draws there
 *   a map's outlying strip               the live map's own record of it (livemap/places.js)
 *
 * NAMES AND CODES are the live map's (livemap/places.js collectPlaces): the
 * chart of XKST is the field the map calls XKST.
 *
 * FREQUENCIES are the radio's own: game/atc-controller.js freqsFor(field,
 * zone frequency), the function the ATC card's "KESTREL GROUND 121.75" comes
 * from, asked with the name the tower calls itself and the field's control
 * zone (places.js zones). The game has no ATIS, so that one is
 * model.js atisFor(), a pure function of the map and the field.
 */

import { AIRPORT, MAP, heightAt } from '../../world/terrain.js';
import { airportLayout } from '../../world/airport-layout.js';
import { designatorFor } from '../../world/airport.js';
import { PADS, padsOf } from '../../world/pads.js';
import { navField } from '../../world/navfield.js';
import { freqsFor } from '../../game/atc-controller.js';
import { collectPlaces } from '../livemap/places.js';
import { departure } from '../../world/worldmap/preview.js';
import { chartFromLayout, chartFromField, chartFromStrip, atisFor } from './model.js';

const firstWord = (s) => String(s || '').split(/\s+/)[0] || 'Kestrel';

/** What the tower at a field calls itself — the name the radio's frequencies are made from. */
export function radioName(P, a, sim = null) {
  if (P.isPreview) {
    // world-preview.js names the field you are at (navfield.js): `radio` is its first word.
    const nf = navField();
    if (nf && nf.id === a.id && nf.radio) return nf.radio;
    return firstWord(a.name);
  }
  if (a.id !== 'main') return firstWord(a.name);
  // The director's own answer (a mission can rename the field), else the map's first word, as it does.
  if (sim && sim.atc && typeof sim.atc.field === 'string' && sim.atc.field && !navField()) return sim.atc.field;
  return MAP && MAP.name ? String(MAP.name).replace(/^(The|Task Force|Port) /, '').split(' ')[0] : 'Kestrel';
}

/** The frequencies on a field's chart, in the order they are used on the way out. */
export function freqsOf(P, a, sim = null) {
  const zone = (P.zones || []).find((z) => z.field === a.id);
  const f = freqsFor(radioName(P, a, sim), zone && zone.freq);
  const out = [{ id: 'atis', label: 'ATIS', mhz: atisFor(`${P.mapId}:${a.id}`, Object.values(f)) }];
  const big = a.kind === 'hub' || a.kind === 'remote';
  if (big) out.push({ id: 'delivery', label: 'DELIVERY', mhz: f.delivery });
  out.push({ id: 'ground', label: 'GROUND', mhz: f.ground }, { id: 'tower', label: 'TOWER', mhz: f.tower });
  if (big) out.push({ id: 'departure', label: 'DEPARTURE', mhz: f.departure });
  out.push({ id: 'approach', label: 'APPROACH', mhz: f.approach });
  return out;
}

function kindWord(a, military) {
  if (military || /\bAir (Base|Station)\b/i.test(String(a.name || ''))) return 'Air base';
  return a.kind === 'hub' ? 'International airport' : a.kind === 'regional' ? 'Regional airport' : a.kind === 'remote' ? 'Long-haul outpost' : 'Airstrip';
}

/** The pads on the loaded map: the built ones (PADS, their places resolved), and any the map lists that are not built. */
function padList() {
  const out = PADS.slice();
  const have = new Set(out.map((p) => p.id));
  for (const p of padsOf(MAP)) if (!have.has(p.id)) out.push({ id: p.id, name: p.name, x: p.x, z: p.z, r: p.r });
  return out;
}

/** The fields that have a chart on this map: [{ id, code, name, x, z }], the live map's own list. */
export function fieldsOf(sim, P = collectPlaces(sim)) {
  return P.airports.map((a) => ({ id: a.id, code: a.code, name: a.name, x: a.x, z: a.z }));
}

/** The field a position is at: the one the radio is working on the World Map, else the nearest. */
export function fieldAt(sim, x, z, P = collectPlaces(sim)) {
  const nf = P.isPreview ? navField() : null;
  if (nf && P.airports.some((a) => a.id === nf.id)) return nf.id;
  let best = null;
  let bd = Infinity;
  for (const a of P.airports) {
    const d = Math.hypot(a.x - x, a.z - z);
    if (d < bd) {
      bd = d;
      best = a.id;
    }
  }
  return best;
}

/**
 * The chart model for field `id` on the loaded map (the main field when
 * `id` is not one of them). Async only because a World Map outstation's
 * plan lives in modules the other maps never load.
 */
export async function chartFor(sim, id = null, P = collectPlaces(sim)) {
  let a = P.airports.find((q) => q.id === id) || P.airports[0];
  if (!a) return null;
  // Some maps' "outpost" is the level ground their own airfield stands on (Sennen Cove, the Skerries, Longbank): that is the main field.
  if (!P.isPreview && a.id !== 'main') {
    const main = P.airports[0];
    const r = main.runways[0];
    if (r && Math.abs(a.x - r.cx) < r.length / 2 + 120 && Math.abs(a.z - r.cz) < 260) a = main;
  }
  const pads = padList();
  const dep = P.isPreview ? departure() : null;
  const home = P.isPreview ? !!dep && dep.id === a.id : a.id === 'main';
  const place = { id: a.id, code: a.code, name: a.name, place: a.place || '', elev: a.elev, freqs: freqsOf(P, a, sim), runways: a.runways, surface: a.surface };
  let m;
  if (home) {
    const lay = airportLayout();
    // What the field is built as (a 450 m strip is an airstrip, whatever the map round it is called).
    place.kindWord = lay && lay.cls === 'strip' && !lay.military ? 'Airstrip' : kindWord(lay && lay.cls === 'hub' && a.kind !== 'remote' ? { ...a, kind: 'hub' } : a, !!(lay && lay.military));
    // On the World Map the field's own extras stand at the field you start from too.
    m = chartFromLayout({ lay, airport: AIRPORT, place, pads, desig: designatorFor, extras: dep ? dep.extras : [] });
  } else if (P.isPreview && a.ref && a.ref.layout) {
    const [{ fieldPlan }, { standsOf }] = await Promise.all([import('../../world/worldmap/outstation.js'), import('../../world/worldmap/field-look.js')]);
    place.kindWord = kindWord(a, false);
    m = chartFromField({ a: a.ref, plan: fieldPlan(a.ref), stands: standsOf(a.ref), place, pads, desig: designatorFor });
  } else {
    place.kindWord = 'Airstrip';
    place.surface = a.surface || 'grass';
    // The live map has no height for a strip the map did not give one: the ground's own.
    if (!a.elev) place.elev = Math.max(0, heightAt(a.x, a.z));
    m = chartFromStrip({ place, pads, desig: designatorFor });
  }
  m.mapId = P.mapId;
  m.mapTitle = P.isPreview ? 'World Map' : '';
  return m;
}
