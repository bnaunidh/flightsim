/**
 * What the captain says (features/copilot). Short lines, shown as subtitles
 * in the instructor's style — never text-to-speech. Every key has a few ways
 * of saying it; the same line never comes twice in a row.
 *
 * {slots}: cs (callsign), field, rw (runway words), dest, via (a waypoint's
 * name), alt, name (the captain), stand. A line that needs a slot it was not
 * given keeps the words round it and drops the slot.
 *
 * Pure: no DOM, no three.js (tests/features/copilot.mjs runs it in node).
 */

export const CAPTAINS = ['Reyes', 'Okafor', 'Lindqvist', 'Tanaka', 'Moreau', 'Haddad', 'Novak', 'Brennan', 'Achebe', 'Kowalski', 'Silva', 'Park'];

export const LINES = {
  welcome: [
    'Morning! I\'m Captain {name}. You\'re in the right seat today — I\'ll fly, you help.',
    'Welcome aboard. Captain {name}. Strap in on the right — I\'ll call out what I need.',
    'Hi, I\'m {name}, your captain. Today\'s a short hop to {dest}. You\'re my first officer.',
    'Captain {name}. Good to have you up front. Short trip to {dest} — watch the card for jobs.',
  ],
  plan: [
    'Plan: runway {rw}, out over {via}, then {dest}. About {min} minutes.',
    'We\'ll take {rw}, route via {via} and land at {dest}. {min} minutes or so.',
    'Today\'s route: {rw}, {via}, {dest}. Nice and short.',
  ],
  checklistAsk: [
    'Before we start, read me the checklist, please.',
    'Can you run the before-start checklist? Tap through it on the card.',
    'Checklist time — read it out for me.',
  ],
  checklistDone: ['Checklist complete. Thanks.', 'Lovely, all done.', 'Good. Checklist\'s complete.'],
  start: ['Starting the engines.', 'Engine start — here we go.', 'Starting up. Watch the numbers come up.'],
  started: ['Engines are running.', 'All engines stable.', 'Good start, everything\'s green.'],
  pushReq: ['{field} Ground, {cs}, stand {stand}, ready for pushback.', '{field} Ground, {cs}, request pushback, stand {stand}.', 'Ground, {cs} on stand {stand}, ready to push.'],
  pushDone: ['Tug\'s clear. Let\'s taxi.', 'Pushback done. Taxiing out.', 'Clear of the tug — off we go.'],
  taxi: ['Taxiing to runway {rw}.', 'Off we go to {rw}. Nice and slow.', 'Taxi to the holding point, runway {rw}.'],
  flapsTakeoffAsk: ['Flaps 1 for take-off, please.', 'Set flaps 1 for me.', 'Take-off flap — flaps 1, please.'],
  holdShort: ['Holding short. {field} Tower, {cs}, ready for departure runway {rw}.', 'Tower, {cs}, holding point {rw}, ready.', '{field} Tower, {cs}, ready runway {rw}.'],
  lineup: ['Lining up on {rw}.', 'Onto the runway.', 'Lining up and waiting.'],
  stabilise: ['Thrust stable…', 'Engines stabilising.', 'Brakes on, power up a little…'],
  roll: ['Take-off thrust. Set!', 'Here we go — take-off power.', 'Thrust set. Rolling.'],
  eighty: ['Eighty knots.', 'Eighty.', 'Eighty knots, thrust normal.'],
  rotate: ['Rotate.', 'Rotating.', 'And… rotate.'],
  positive: ['Positive rate.', 'Positive climb.', 'We\'re climbing.'],
  gearUpAsk: ['Gear up, please!', 'Gear up.', 'Positive rate — gear up!'],
  flapsUpAsk: ['Flaps up, please.', 'Flaps up — clean wing.', 'Retract the flaps, please.'],
  apOn: ['Autopilot\'s flying the climb now.', 'Autopilot on. Climbing to {alt}.', 'I\'ll let the autopilot take the climb to {alt}.'],
  cruise: ['Level at {alt}. Lovely view.', 'Cruising at {alt}. Over {via} soon.', 'Level {alt}. Sit back for a minute.'],
  waypoint: ['That\'s {via} below us.', 'Over {via} now — look out the side.', 'There\'s {via}.'],
  radioAsk: ['Can you ask ATC for the approach? Open the RADIO and tap ILS APPROACH.', 'Ask the controller for the ILS, please — RADIO, then ILS APPROACH.', 'Get us an approach from ATC, please. The RADIO card has it.'],
  readbackAsk: ['Tower wants a readback — can you answer them?', 'Read that back to ATC, please.', 'Your radio — read it back.'],
  radioDone: ['Thanks — approach is set up.', 'Nice radio work.', 'Got it, approach it is.'],
  descent: ['Starting down.', 'Descending for the approach.', 'Top of descent. Down we go.'],
  approachChkAsk: ['Approach checklist, please.', 'Read me the approach checklist.', 'Time for the approach checklist.'],
  approach: ['Lining up for runway {rw}.', 'Intercepting the approach for {rw}.', 'Turning onto the approach.'],
  flaps1Ask: ['Flaps 1, please.', 'Speed\'s checked — flaps 1.', 'Flaps 1.'],
  gearDownAsk: ['Gear down, please!', 'Gear down.', 'Landing gear down, please.'],
  flapsMore: ['Flaps 2.', 'Flaps 2 — I\'ve got it.', 'Taking flaps 2.'],
  flapsFull: ['Flaps full.', 'Landing flap.', 'Flaps full, landing checklist done.'],
  established: ['Established. I\'ll hand-fly the landing.', 'On the glide path. Autopilot off.', 'Stable. Landing.'],
  minimums: ['Minimums. Continue.', 'Runway in sight. Landing.', 'Approaching minimums… continue.'],
  flare: ['Flare…', 'Gently…', 'Nice and easy…'],
  touchdown: ['Touchdown. Spoilers, reverse.', 'And we\'re down. Reverse.', 'Down. Spoilers up, brakes.'],
  seventy: ['Seventy knots.', 'Seventy.', 'Seventy knots — manual braking.'],
  vacate: ['Vacating the runway.', 'Off at the next turn.', 'Turning off.'],
  trafficHold: ['Traffic ahead — we\'ll hold here.', 'Holding for the traffic.', 'Let him go first.'],
  runwayBusy: ['Traffic on the runway — we wait.', 'Hold on, somebody\'s on the runway.', 'Runway\'s not clear yet. Holding.'],
  reject: ['Stop! Traffic on the runway!', 'Abort, abort — traffic ahead!', 'Stopping! Runway\'s not clear!'],
  taxiIn: ['Taxiing to the stand.', 'Back to the gate.', 'Taxi in. Nearly there.'],
  parkAsk: ['Set the parking brake, please.', 'Parking brake on, please.', 'Park brake, please.'],
  shutdown: ['Shutting down the engines.', 'Engines off.', 'Shutdown complete.'],
  goodbye: ['Great job today. Thanks for the help!', 'Lovely flying with you.', 'That\'s us. Thanks, first officer!'],
  otherEnd: ['We\'ll land on runway {rw} instead.', 'Change of plan: runway {rw}.', 'Runway {rw} for landing instead.'],
  steep: ['Hills on the way in — a steeper approach than usual.', 'It\'s a steep one into here. Hold on.', 'Steep approach over the hill.'],
  holdWind: ['The wind\'s wrong for landing here. Once round, then we look again.', 'Not in this wind. We\'ll hold for a few minutes.'],
  divertHill: ['I can\'t get us in over those hills. We\'re diverting.', 'No safe way in here for us — hills. Diverting.'],
  divertWind: ['The wind hasn\'t changed. We\'re diverting.', 'Still the wrong wind for it. Diverting.'],
  divertShort: ['That runway\'s too short for us. Diverting.', 'Not enough runway here. We\'re diverting.'],
  goAround: ['Go around! Flaps one.', 'Going around — not happy with that.', 'Go around. We\'ll try again.'],
  missed: ['Never mind, I\'ve done it.', 'I\'ll take care of that.', 'Got it myself — keep an eye on the card.'],
  thanks: ['Thanks.', 'Cheers.', 'Lovely.', 'Thank you.'],
  youHave: ['You have control.', 'Your aeroplane.', 'You have control — I\'m monitoring.'],
  iHave: ['I have control.', 'My aeroplane. Thanks.', 'I have control. Back to the plan.'],
  myControls: ['My controls!', 'I have control!', 'Let me have it — my controls!'],
  recovered: ['Okay, we\'re fine. Back on the plan.', 'All good. Carrying on.', 'Recovered. Let\'s continue.'],
  callSpeed: ['Speed!', 'Watch your speed.', 'Speed, speed!'],
  callFast: ['Too fast — power back.', 'Overspeed — ease off.', 'Speed\'s high!'],
  callSink: ['Sink rate!', 'Sink rate — pull up a bit.', 'You\'re coming down fast.'],
  callBank: ['Bank angle!', 'Too steep — level the wings.', 'Bank angle, bank angle.'],
  callPitch: ['Pitch!', 'Nose is too high.', 'Watch the pitch.'],
  callTerrain: ['Terrain! Climb!', 'Too low — climb!', 'Ground\'s close — pull up!'],
};

/** The before-start and approach checklists: tapped through on the card. */
export const CHECKLISTS = {
  before: { title: 'Before start', items: ['Doors — closed', 'Seat belts sign — on', 'Beacon — on', 'Parking brake — set', 'Fuel — checked'] },
  approach: { title: 'Approach', items: ['Seat belts sign — on', 'Altimeter — set', 'Landing lights — on', 'Approach briefed'] },
};

export function fill(t, slots = {}) {
  return t.replace(/\{(\w+)\}/g, (m, k) => (slots[k] != null && slots[k] !== '' ? String(slots[k]) : '')).replace(/\s+([,.!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}

/** A talker that never repeats a key's last line: say(key, slots) -> text. */
export function makeLines(rand = Math.random) {
  const last = {};
  return (key, slots) => {
    const bank = LINES[key];
    if (!bank || !bank.length) return '';
    let i = Math.floor(rand() * bank.length);
    if (bank.length > 1 && i === last[key]) i = (i + 1) % bank.length;
    last[key] = i;
    return fill(bank[i], slots);
  };
}
