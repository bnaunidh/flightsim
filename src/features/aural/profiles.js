/**
 * Which cockpit an aircraft has, for what its warnings sound like. Pure.
 *
 *   airbus   CRC for a red warning, single chime for amber, the cavalry charge
 *            when the autopilot lets go, RETARD at twenty feet, "MINIMUM"
 *   boeing   the overspeed clacker, the fire bell, the autopilot wailer,
 *            "MINIMUMS" (and every other airliner and heavy transport: a 737's
 *            sounds are what most people know a cockpit by)
 *   light    a reed stall horn and a gear horn, and no voice: nothing in a
 *            Cessna talks
 *   fighter  "ALTITUDE", "PULL UP", a headset tone for overspeed
 *   heli     the low rotor horn and "ROTOR LOW"
 *
 * Mach limits (Mmo) are the published ones for the real type each roster
 * entry is; a type with no Mach limit worth quoting (a turboprop, a fighter
 * whose limit is its Vne) has none and its overspeed is Vne alone.
 */

const AIRBUS = new Set(['a320', 'a321', 'a350', 'a380', 'belugaxl']);

/** Published maximum operating Mach numbers. */
export const MMO = {
  a320: 0.82,
  a321: 0.82,
  a350: 0.89,
  a380: 0.89,
  belugaxl: 0.86,
  b737: 0.82,
  b747: 0.92,
  af1: 0.92,
  dreamlifter: 0.9,
  b777: 0.89,
  b787: 0.9,
  meridian: 0.82,
  an225: 0.8,
  c5: 0.875,
  c17: 0.825,
  b52: 0.84,
  concorde: 2.04,
};

/** The profile for a roster type (types.js entry), or 'light' when there is nothing to go on. */
export function profileFor(t) {
  if (!t) return 'light';
  const id = String(t.variantOf || t.id || '');
  const p = (t.shape && t.shape.power) || {};
  const cls = String(t.class || '').toLowerCase();
  if (p.rotor || /heli|rotor/.test(cls)) return 'heli';
  if (AIRBUS.has(id)) return 'airbus';
  if (cls === 'airliner') return 'boeing';
  if (cls === 'fighter' || cls === 'carrier' || cls === 'prototype') return 'fighter';
  // The racers: a jet one has a fighter's headset, a propeller one a light aircraft's horn.
  if (p.kind === 'jet') return 'fighter';
  return 'light';
}

export function mmoFor(t) {
  if (!t) return 0;
  return MMO[t.variantOf || t.id] || 0;
}
