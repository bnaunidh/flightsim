/**
 * TOUCH WORDING (the Nov 4 demo pass, 2026-10-30).
 *
 * The coaching line, the toasts and the objective are written for a
 * keyboard: "Hold <kbd>Shift</kbd> for full power", "Press <kbd>G</kbd>
 * before you land". On a phone or a tablet there is no Shift and no G —
 * there is a throttle slider, a stick, and pads that say GEAR and FLAPS
 * (ui/touch.js) — and the rival study caught "Hold Shift for full power"
 * on a 390 px phone. Hud.words() runs every line through here when the HUD
 * is in its touch layout (.is-touch); on a keyboard the line is as written.
 *
 * Whole phrases first (they read best), then the single keys that are
 * left, then any <kbd> nobody named is dropped with its verb. Plain text in,
 * plain text out: the HUD escapes nothing here and the lines carry no other
 * markup than <kbd> and <b>.
 */

/** [pattern, replacement] in order; the first match of each applies everywhere it occurs. */
export const TOUCH_PHRASES = [
  // A line that already names the touch control ("press 7 (or tap the button)") says only that.
  [/\b(Press|press) <kbd>[^<]{1,12}<\/kbd> \(or tap ([^)]+)\)/g, (m, verb, what) => `${verb === 'Press' ? 'Tap' : 'tap'} ${what}`],
  // "press 6, or tap OPEN RAMP" / "press X (or DROP WATER)": the comma and the bare-label forms of the same thing.
  [/\b(Press|press) <kbd>[^<]{1,12}<\/kbd>,? or tap ([^.,;:!?()\u2014]+?)(?= \u2014|[.,;:!?()]|$)/g, (m, verb, what) => `${verb === 'Press' ? 'Tap' : 'tap'} ${what}`],
  [/\b(Press|press) <kbd>[^<]{1,12}<\/kbd> \(or ([A-Z][A-Z ]+)\)/g, (m, verb, what) => `${verb === 'Press' ? 'Tap' : 'tap'} ${what}`],
  // Lines that name a key the touch layout has a pad for (the audit of every mission line, 2026-11-26).
  [/squawk 7500: press <kbd>7<\/kbd>/g, 'squawk 7500: tap the button on the card'],
  [/squawk 7500 \(press <kbd>7<\/kbd>\)/g, 'squawk 7500 (tap the button on the card)'],
  [/press <kbd>Y<\/kbd> for the ground crew/g, 'tap GROUND for the ground crew'],
  [/of the (ring|circle) and press <kbd>X<\/kbd>/g, 'of the $1 and tap DROP'],
  [/lit ring and press <kbd>X<\/kbd>/g, 'lit ring and tap DROP'],
  [/Shift is power, S pulls the nose up/g, 'The throttle is power, the stick back pulls the nose up'],
  [/Lower the nose with W\b/g, 'Push the stick forward'],
  [/ with F\b(?! [a-z]+ (?:of|is)\b)/g, ' with FLAPS'],
  // The van (vehicles/driving.js: a STEER strip, GO and STOP pedals, a HAND pad).
  [/Hold <kbd>W<\/kbd> \(or Shift\) to pull away, and steer with A and D/g, 'Hold GO to pull away, and steer with the STEER strip'],
  [/Shift goes\. Ctrl is the brake/g, 'GO goes. STOP is the brake'],
  [/Brake with Ctrl, or pull the handbrake with Space/g, 'Brake with STOP, or pull the handbrake with HAND'],
  [/Ctrl is the brake/g, 'STOP is the brake'],
  // The boat (ui/touch.js: a lever with named steps).
  [/The lever steps up with Shift:/g, 'The lever steps up:'],
  // The helicopter (hud-rotor.js TOUCH_SAY: the lever, and letting go holds the height).
  [/Shift raises the collective, Ctrl lowers it, and letting go of both holds the height/g, 'The lever up raises the collective, down lowers it, and letting go holds the height'],
  [/Too high\? Tap <kbd>Ctrl<\/kbd>\. Too low\? Tap <kbd>Shift<\/kbd>\./g, 'Too high? Nudge the lever down. Too low? Nudge it up.'],
  [/Tap <kbd>Shift<\/kbd> or Ctrl until/g, 'Nudge the lever until'],
  [/Shift or Ctrl until/g, 'Nudge the lever until'],
  [/Let go of W A S D/g, 'Let go of the stick'],
  [/Shift to lift off the deck, then W towards/g, 'Lever up to lift off the deck, then stick forward towards'],
  [/Shift off the deck, then W towards/g, 'Lever up off the deck, then stick forward towards'],
  [/then TAP Ctrl \u2014/g, 'then nudge the lever down \u2014'],
  [/Stop over the H, then Ctrl\./g, 'Stop over the H, then lever down.'],
  // Helicopter hints (heli sweep).
  [/Q and E are the pedals\. They spin/g, 'The strip along the bottom is the pedals. It spins'],
  [/on the spot with E\b/g, 'on the spot: slide the bottom strip right'],
  [/let go of W, or S to brake/g, 'let go of the stick, or pull it back to brake'],
  [/[Hh]old <kbd>Ctrl<\/kbd> all the way down/g, 'keep the lever down all the way'],
  [/tap <kbd>(Shift|Ctrl)<\/kbd> to (go up|come down) a/g, (m, k) => `nudge the lever ${k === 'Shift' ? 'up' : 'down'} a`],
  [/Shift lifts, Ctrl lowers/g, 'The lever up lifts, down lowers'],
  [/taps of Shift and Ctrl/g, 'nudges of the lever'],
  [/go of Shift and/g, 'go of the lever and'],
  [/<kbd>W<\/kbd> to tilt forwards and fly, A or D/g, 'the stick forward to tilt forwards and fly, left or right'],
  [/Nose down a little with W/g, 'Push the stick forward a little'],
  // The story's camera (story/ch01-the-glint.js: a PHOTO button on a touchscreen).
  [/(take the photo \u2014|goes gold,|\(400 m\) and) press SPACE\b/g, '$1 tap PHOTO'],
  [/squeeze the brakes with Space/g, 'hold BRAKES'],
  [/(Release|Ease onto) the brakes with Space/g, '$1 the BRAKES pad'],
  [/then brakes with Space/g, 'then hold BRAKES'],
  [/the brakes on with Space/g, 'BRAKES held'],
  [/ with Space\b/g, ' with BRAKES'],
  // The aeroplane's hints, written with bare key names.
  [/Close the throttle fully with Ctrl/g, 'Slide the throttle right down'],
  [/Push the throttle up with Shift/g, 'Slide the throttle all the way up'],
  [/Space is the brakes if you need to stop/g, 'Hold BRAKES if you need to stop'],
  [/The I key is the starter/g, 'The START pad is the starter'],
  [/Ctrl takes power off/g, 'Slide it down to take power off'],
  [/Little taps of Q and E/g, 'Little nudges of the rudder slider'],
  [/Ease back on S\b/g, 'Ease the stick back'],
  [/ with Ctrl\b/g, ' with the throttle'],
  [/ with A or D\b/g, ' with the stick'],
  [/ with Q or E\b/g, ' with the rudder slider'],
  [/ with [ADS]\b(?! [a-z]+ (?:of|is)\b)/g, ' with the stick'],
  [/ with [QE]\b(?! [a-z]+ (?:of|is)\b)/g, ' with the rudder slider'],
  [/ \((?:Ctrl|Space|G|A and D)\)/g, ''],
  [/Hold <kbd>Shift<\/kbd> for full power/g, 'Slide the throttle all the way up for full power'],
  [/Hold Shift for full power/g, 'Slide the throttle all the way up for full power'],
  [/\bwith Shift\b/g, 'with the throttle'],
  [/ \(Shift\)/g, ''],
  [/Hold <kbd>Shift<\/kbd> — you need (\d+) knots to fly/g, 'Throttle all the way up — you need $1 knots to fly'],
  [/Now pull back gently on <kbd>S<\/kbd> to fly!/g, 'Now ease the stick back gently to fly!'],
  [/Keep straight with <kbd>Q<\/kbd> \/ <kbd>E<\/kbd>/g, 'Keep straight with the rudder slider'],
  [/Hold <kbd>Space<\/kbd> to brake/g, 'Hold BRAKES to slow down'],
  [/Press <kbd>I<\/kbd> to start the engine/g, 'Tap START to start the engine'],
  // Flight School's own lines (game/tutorial.js), each named for the control a thumb has.
  [/Press <kbd>C<\/kbd> to change the camera and look around/g, 'Tap the camera button to change the view and look around'],
  [/the rudder: <kbd>Q<\/kbd> nudges the nose left, <kbd>E<\/kbd> nudges it right/g, 'the rudder slider: slide it left or right to nudge the nose'],
  [/pull back gently with <kbd>S<\/kbd>/g, 'ease the stick back gently'],
  [/take a little power off with <kbd>Ctrl<\/kbd>/g, 'take a little power off with the throttle'],
  [/Roll left with <kbd>A<\/kbd>/g, 'Roll left with the stick'],
  [/Power back with <kbd>Ctrl<\/kbd>/g, 'Power back with the throttle'],
  [/Press <kbd>Esc<\/kbd> and choose <b>Restart<\/b>/g, 'Tap the pause button and choose <b>Restart</b>'],
  [/ease the power right off with <kbd>Ctrl<\/kbd>/g, 'slide the throttle right down'],
  [/ease the power off with <kbd>Ctrl<\/kbd>/g, 'slide the throttle down'],
  [/Add power with <kbd>Shift<\/kbd> and lower the nose with <kbd>W<\/kbd>/g, 'Slide the throttle up and push the stick forward'],
  [/add power with <kbd>Shift<\/kbd>/g, 'slide the throttle up'],
  [/Push the nose down with <kbd>W<\/kbd>/g, 'Push the stick forward'],
  [/Landing gear! Press <kbd>G<\/kbd> before you land/g, 'Landing gear! Tap GEAR before you land'],
  [/Press <kbd>F<\/kbd> for flaps/g, 'Tap FLAPS for flaps'],
  [/Ease back on <kbd>S<\/kbd>/g, 'Ease the stick back'],
  // The story's hints (src/story/ch0N, the story QA pass 2026-11-28): bare key letters with no <kbd>.
  [/ease back on S\b/g, 'ease the stick back'],
  [/\b([Gg])ear G, flaps F\b/g, (m, g) => `${g}ear: tap GEAR, flaps: tap FLAPS`],
  [/Shift steps the lever up: Slow, Half, Full\. A and D steer\./g, 'The lever steps up: Slow, Half, Full. Steer with the STEER strip.'],
  [/Ctrl steps the lever down to Astern\./g, 'The lever steps down to Astern.'],
  [/W A S D to run, the mouse or arrows to look\./g, 'The thumb-stick runs; drag the look pad to look.'],
  [/\bO, or the button\b/g, 'tap the button'],
  [/Walk up to her and press <kbd>O<\/kbd>\./g, "Walk up to her and tap the button."],
  [/hold <kbd>E<\/kbd> until the bar fills/g, 'hold the button until the bar fills'],
  // The single keys that are left, as the control that stands in for each.
  [/(?:Hold|hold) <kbd>Shift<\/kbd>/g, 'slide the throttle up'],
  [/(?:Hold|hold) <kbd>Ctrl<\/kbd>/g, 'slide the throttle down'],
  [/(?:Hold|hold) <kbd>Space<\/kbd>/g, 'hold BRAKES'],
  [/(?:Press|press) <kbd>X<\/kbd>/g, 'tap DROP'],
  [/(?:Press|press) <kbd>G<\/kbd>/g, 'tap GEAR'],
  [/(?:Press|press) <kbd>F<\/kbd>/g, 'tap FLAPS'],
  // The pad reads START with the engine off and STOP with it running (ui/touch.js), so a line that is not about starting names both.
  [/(?:Press|press) <kbd>I<\/kbd>/g, 'tap the START / STOP pad'],
  [/(?:Press|press) <kbd>C<\/kbd>/g, 'tap the camera button'],
  [/(?:Press|press) <kbd>M<\/kbd>/g, 'tap MAP'],
  [/(?:Press|press) <kbd>Esc<\/kbd>/g, 'tap the pause button'],
  [/(?:Press|press) <kbd>H<\/kbd>/g, 'tap the help button'],
  [/<kbd>W<\/kbd>/g, 'the stick forward'],
  [/<kbd>S<\/kbd>/g, 'the stick back'],
  [/<kbd>A<\/kbd> \/ <kbd>D<\/kbd>/g, 'the stick left or right'],
  [/<kbd>Q<\/kbd> \/ <kbd>E<\/kbd>/g, 'the rudder slider'],
];

/** Is there a key named in this line at all? */
export function hasKeyWords(text) {
  // …or a key written bare, the way the hints are ("with Ctrl", "(Space)", "W A S D", "The I key").
  return typeof text === 'string' && /<kbd>|\b(?:Press|press|Hold|hold|Tap|tap) (?:Shift|Ctrl|Space|Esc|Enter|[A-Z0-9])(?![\w'’])|\b(?:Shift|Ctrl)\b|\bSpace is\b|\((?:Space|G|A and D)\)|W A S D|\bpress SPACE\b|\bwith (?:Space|[ADSQEWF])\b|\bS pulls\b|\bThe I key\b|\bQ and E\b|\bA and D\b|\bon S\b|\b[Gg]ear G\b|\bO, or the button\b/.test(text);
}

/**
 * The line as a touch player should read it. A phrase nobody translated
 * loses its "Press <kbd>X</kbd>" / "Hold <kbd>X</kbd>" and keeps its
 * meaning ("Press <kbd>V</kbd> to drop the crate" → "Drop the crate"), so
 * no key name reaches a screen that has none.
 */
export function touchWording(text) {
  if (typeof text !== 'string' || !text || !hasKeyWords(text)) return text;
  /*
   * A toast written in plain text ("Cockpit view — press C to look from
   * outside again", "press Esc to go back", "press I again within 3 s")
   * names its key without a <kbd>: it is wrapped in one first, so the same
   * phrases and the same dropping apply to it (the checker found these on a
   * touchscreen, 2026-10-31).
   */
  let out = text.replace(/\b(Press|press|Hold|hold|Tap|tap) (Shift|Ctrl|Space|Esc|Enter|[A-Z0-9])(?![\w'’<])/g, '$1 <kbd>$2</kbd>');
  for (const [re, rep] of TOUCH_PHRASES) out = out.replace(re, rep);
  // "Press <kbd>X</kbd> to do the thing" → "Do the thing".
  out = out.replace(/\b(?:Press|Hold|Tap) <kbd>[^<]{1,12}<\/kbd> (?:to|and) (\w)([^<.!]*)/g, (m, c, rest) => c.toUpperCase() + rest);
  out = out.replace(/\b(?:press|hold|tap) <kbd>[^<]{1,12}<\/kbd> (?:to|and) /g, '');
  // A key with no verb left: just the word in it is no use; say "the controls".
  out = out.replace(/\(<kbd>[^<]{1,12}<\/kbd>\)/g, '');
  out = out.replace(/<kbd>[^<]{1,12}<\/kbd>/g, 'the controls');
  // Tidy: doubled spaces, a space before punctuation, a sentence that now starts in lower case.
  return out
    .replace(/ {2,}/g, ' ')
    .replace(/ ([,.!?])/g, '$1')
    .trim()
    .replace(/(^|[.!?] )([a-z])/g, (m, p, c) => p + c.toUpperCase());
}
