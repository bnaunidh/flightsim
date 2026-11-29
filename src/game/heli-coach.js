/**
 * The helicopter school's coach, and what a sinking helicopter is told — off the first load: First Light
 * imports it at its start (missions-heli.js), main.js on a rotor's STALL event.
 */
/**
 * A helicopter sinking fast, in words that fit it (the aeroplane's "Stall! Lower the nose and add power" was
 * what the toast said, measured on every type in the heli sweep, 2026-11-28). High up: settling into its own
 * downwash — lower the collective a touch, stick forward, fly out of it. Low down there is no room to fly out:
 * lever up and cushion her. On a touch screen it names the lever and the stick, not the keys.
 */
export function rotorSinkLine(heightAbove, touch) {
  if (Number.isFinite(heightAbove) && heightAbove < 25) {
    return touch ? 'Sinking fast! Slide the lever up to cushion her, and level the stick.' : 'Sinking fast! Raise the collective with Shift to cushion her, and level the stick.';
  }
  return touch
    ? 'Settling! Ease the lever down a touch, push the stick forward and fly out of it. Lever up once she is moving.'
    : 'Settling! Ease the collective down a touch, push forward with W and fly out of it. Shift once she is moving.';
}


/**
 * The lesson's coach (the owner, 2026-11-28: "if a stall or a loss of control happens mid-lesson, the
 * instructor should coach the recovery" — Flight School's stallCoach, for a rotor). Three things go wrong in
 * a first hover, and each gets its words once, then a word when it is flying again:
 *   settling   sinking fast into its own downwash (rotor-assist.js R.vrs): lower the collective a touch,
 *              stick forward, fly out of it — or, low down where there is no room, lever up and cushion her;
 *   too fast   coming down fast near the ground: lever up;
 *   too much   the stick held hard over (a big tilt, or a fast roll or pitch): let go, she levels herself.
 * Words for the device: the lever and the stick on a touch screen, the keys on a keyboard.
 */
export const HELI_COACH_GAP = 10;
export function heliCoach(ctx, dt) {
  const ac = ctx.ac;
  const d = ctx.data;
  if (!ac || !(dt > 0) || !ac.readouts) return;
  d.coachGap = Math.max(0, (d.coachGap || 0) - dt);
  const R = ac.rotor || {};
  const h = Number.isFinite(R.heightAbove) ? R.heightAbove : ac.agl;
  const ro = ac.readouts();
  const tilt = Math.max(Math.abs(ro.pitch || 0), Math.abs(ro.bank || 0));
  const rate = ac.omega ? Math.hypot(ac.omega.x, ac.omega.z) : 0;
  const flying = !ac.onGround && !ac.crashed && ac.engineOn;
  const touch = !!(ctx.sim && ctx.sim.touch);
  const assisted = ac.hoverAssist !== false;
  let what = null;
  if (flying) {
    // With the assist on, Ctrl held from high up comes down at 8-9 m/s, which brushes the vortex ring band
    // (measured from 68 m: R.vrs ~0.3): that is the pilot doing what the card says, and the assist eases it
    // off near the ground, so only a deep settle is coached then.
    if ((R.vrs || 0) > (assisted ? 0.55 : 0.25) || (!assisted && ac.vs < -7.5 && h > 25)) what = 'settle';
    // Assisted, Ctrl held from 68 m still passes 15 m at over 4 m/s and the assist cushions it lower down.
    else if (ac.vs < -4 && h < (assisted ? 5 : 15)) what = 'sink';
    else if (tilt > 33 || rate > 1.6) what = 'much';
  }
  if (what && !d.coaching && d.coachGap <= 0) {
    d.coaching = what;
    d.coachOk = 0;
    d.coachTalks = (d.coachTalks || 0) + 1;
    const say = {
      settle: 'Skyhook three, you are settling in your own downwash. Lower the collective a touch, stick forward, and fly out of it.',
      sink: 'Too fast down! Lever up and cushion her.',
      much: assisted ? 'Easy on the stick. Let go and she levels herself. Small movements.' : 'Easy on the stick. Centre it and make small corrections.',
    }[what];
    const card = what === 'much'
      ? touch
        ? assisted ? 'Easy! Let go of the stick and she levels herself. Small nudges only.' : 'Easy! Centre the stick and make small nudges.'
        : assisted ? 'Easy! Let go of W A S D and she levels herself. Small taps only.' : 'Easy! Centre the stick and make small taps.'
      : rotorSinkLine(what === 'sink' ? 0 : h, touch);
    if (ctx.sim && ctx.sim.speak) ctx.sim.speak(say, 'tower', 1);
    if (ctx.sim && ctx.sim.hud && ctx.sim.hud.notify) ctx.sim.hud.notify(card, 'warn', 6);
  }
  if (d.coaching) {
    const calm = flying && (R.vrs || 0) < 0.1 && ac.vs > -2.5 && tilt < 20 && rate < 0.8;
    d.coachOk = calm ? d.coachOk + dt : 0;
    if (d.coachOk > 2 || ac.onGround || ac.crashed) {
      const was = d.coaching;
      d.coaching = null;
      d.coachGap = HELI_COACH_GAP;
      if (!ac.onGround && !ac.crashed && ctx.sim && ctx.sim.speak) ctx.sim.speak(was === 'much' ? 'That is better. Small and smooth.' : 'Nicely recovered. That is how you fly out of it.', 'tower');
    }
  }
}

