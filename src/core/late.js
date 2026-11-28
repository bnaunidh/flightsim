/**
 * Modules the first load leaves out, handed over when they arrive.
 *
 * A mission file is in the first load (the picker lists it), but the feature
 * it drives — the wildfire, the evacuation, the attack on Air Force One — is
 * only needed once it is flown, and it arrives with the plug-in features
 * (features/index.js) after the menu. Every flight waits for those
 * (main.js startMode: featuresReady), so by the time a mission's onStart,
 * tick or steps run, the feature has long since said `provide(name, itself)`.
 *
 *   // in the feature (it imports itself for its own namespace):
 *   import * as self from './wildfire.js';
 *   provide('wildfire', self);
 *
 *   // in the mission file, instead of `import * as W from ...wildfire.js`:
 *   const W = lateModule('wildfire');
 *   ... W.setupFire(ctx, scenario) ...      // read when called, not when loaded
 *
 * Reading one before it has arrived throws, by name, rather than quietly
 * doing nothing: a mission must never half-run (v81.8, the lighter first load).
 */

const arrived = new Map();

export function provide(name, ns) {
  arrived.set(name, ns);
}

export function hasArrived(name) {
  return arrived.has(name);
}

/** A stand-in for `import * as X from …` whose properties are read from the module once it has arrived. */
export function lateModule(name) {
  return new Proxy(Object.create(null), {
    get(_, key) {
      const ns = arrived.get(name);
      if (!ns) {
        if (typeof key === 'symbol') return undefined;
        throw new Error(`late.js: ${name} is not loaded yet (asked for ${String(key)}) — it arrives with features/index.js`);
      }
      return ns[key];
    },
    has(_, key) {
      const ns = arrived.get(name);
      return !!ns && key in ns;
    },
  });
}
