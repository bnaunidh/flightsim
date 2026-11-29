/**
 * ZAP and the radio (the owner, 2026-11-28: "zap and atc colliding").
 *
 * Two ways they could collide, both checked here:
 *   - the key: Z is the radio's key AND the Meteor zapper's (flight/input.js
 *     v3 `shares: ['zap']`). In a zap mode one press of Z zaps and the radio
 *     stays shut; outside a zap mode Z opens the radio.
 *   - the screen: on an iPad on its side the radio card in the right-hand
 *     column was 405 px tall in a column with 266 px of room, and ran down
 *     over ZAP (and HOOK and FIRE MSL). It scrolls inside the column now.
 *     Measured at whatever size the check runs; the bug team also measured
 *     it at 1280x800, 1024x768, 820x1180 and 390x844.
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/zap-atc.browser.js check "" 1
 */
import * as THREE from '../../src/vendor/three.module.js';

export const id = 'zap-atc';

const rectOf = (e) => (e && e.getClientRects().length ? e.getBoundingClientRect() : null);
const hits = (a, b) => !!a && !!b && a.width > 2 && b.width > 2 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

export async function check(sim, r) {
  const PS = await import('../../src/features/pilot-systems.js');
  const html = document.documentElement.classList;
  const hadTouch = html.contains('is-touch-device');
  const steps = (s) => { for (let t = 0; t < s; t += 0.1) sim.step(0.1); };
  try {
    await sim.startMode('mission', { id: 'meteor-town' });
    sim.autoPauseOnHide = false;
    steps(1.5);
    const ac = sim.aircraft;
    r.ok('zap-atc: Guard the Town is a zap mode', !!(sim.meteors && sim.meteors.zapping));
    const f = new THREE.Vector3(0, 0, -1).applyQuaternion(ac.quat);
    const target = ac.pos.clone().addScaledVector(f, 800);
    target.y += 20;
    const own = Object.prototype.hasOwnProperty.call(ac, 'update') ? ac.update : null;
    ac.update = function holdSteady(dt) { this.pos.addScaledVector(this.vel, dt); };
    sim.meteors.spawn({ target, az: ac.heading + 180, dive: 8, speed: 20, T: 4, radius: 3, size: 1.5 });
    steps(0.2);
    const z0 = sim.meteors.stats.zapped;
    sim.key('KeyZ', true);
    sim.key('KeyZ', false);
    steps(0.2);
    const radioAfterZ = PS.touchState(sim).radioOpen;
    r.ok('zap-atc: in a zap mode Z zaps the rock ahead...', sim.meteors.stats.zapped === z0 + 1, `zapped ${z0} → ${sim.meteors.stats.zapped}`);
    r.ok('zap-atc: ...and the same press does not open the radio', radioAfterZ === false, `radio ${radioAfterZ}`);
    r.ok('zap-atc: the radio hint does not offer Z while Z zaps', !/\bZ\b/.test(PS.radioKeyName(sim)), PS.radioKeyName(sim));
    r.ok('zap-atc: ...and the radio\'s key hook leaves Z alone while it zaps', PS.handleKey(sim, 'KeyZ', false, null) === false);
    if (own) ac.update = own; else delete ac.update;

    // The screen as this browser has it (a real touchscreen lays the radio in the right-hand column, a desk floats
    // it): open the radio from F8 (the sheet's RADIO does the same) and measure. Adding the touch class to a desk
    // page mixes the two layouts, so it is not done; the bug team measured the touch ones on real touch pages.
    await sim.startMode('mission', { id: 'meteor-town' });
    sim.autoPauseOnHide = false;
    steps(2);
    sim.key('F8', true);
    sim.key('F8', false);
    steps(1);
    const zap = document.querySelector('#meteor-ui .mt-zap');
    const radio = document.querySelector('.ps-radio.is-shown');
    const atc = document.querySelector('.ps-atc-btn.is-shown');
    const zr = zap && !zap.hidden ? rectOf(zap) : null;
    r.ok('zap-atc: the radio card is up (and ZAP, where this screen shows one)', !!rectOf(radio) && (!!zr || !html.contains('is-touch-device')), `zap ${!!zr}, radio ${!!rectOf(radio)}`);
    const clash = [];
    for (const [n, e] of [['radio card', radio], ['ATC button', atc]]) if (hits(zr, rectOf(e))) clash.push(n);
    // What the radio card covers is the radio card's: it must not run over any of the action buttons.
    if (html.contains('is-touch-device')) {
      const acts = [...document.querySelectorAll('.mt-zap, .co-btn.is-on, .gsk-btn, .hsk-btn')].filter((e) => rectOf(e) && rectOf(e).width > 2);
      for (const a of acts) if (hits(rectOf(a), rectOf(radio))) clash.push(`${String(a.className).split(' ').slice(0, 2).join('.')} under the radio`);
    }
    r.ok('zap-atc: ZAP and the action buttons stand clear of the radio card and the ATC button', clash.length === 0, clash.join(', ') || `zap ${zr ? `${Math.round(zr.left)},${Math.round(zr.top)}` : '-'}`);
    // The iPad case itself (the radio card in the right-hand column, 405 px in 266 px of room): in the column the
    // card is capped at the column's room and scrolls, so it never runs down over ZAP / HOOK / FIRE under it.
    const stack = sim.hud && sim.hud.stack && sim.hud.stack.el;
    if (radio && stack) {
      const home = radio.parentNode;
      const next = radio.nextSibling;
      stack.appendChild(radio);
      const cs = getComputedStyle(radio);
      const capped = cs.maxHeight !== 'none' && /auto|scroll/.test(cs.overflowY) && cs.flexShrink === '0';
      r.ok('zap-atc: in the right-hand column the radio card is capped at the column\'s room and scrolls', capped, `max-height ${cs.maxHeight}, overflow ${cs.overflowY}, shrink ${cs.flexShrink}`);
      if (home) home.insertBefore(radio, next);
    }
    sim.quitToMenu('main');

    // Outside a zap mode, Z is the radio's.
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true });
    steps(1);
    // The radio's hook takes Z (it opens the menu, or reads back a waiting instruction) and nothing zaps.
    r.ok('zap-atc: outside a zap mode Z is the radio\'s', !(sim.meteors && sim.meteors.zapping) && PS.handleKey(sim, 'KeyZ', false, null) === true);
  } finally {
    if (hadTouch) html.add('is-touch-device'); else html.remove('is-touch-device');
    if (sim.state !== 'menu') sim.quitToMenu('main');
  }
}
