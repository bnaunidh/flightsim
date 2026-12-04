/**
 * ATC PHRASES — "make atc have 20 different responses to every thing u can do
 * to atc. so it feels different" (the owner, 2026-11-27).
 *
 * Every line the controller says has a key, and every key has at least twenty
 * ways of being said here, in ICAO-ish phraseology: who is called first, the
 * order of the wind and the runway, "roger" or not, a sign-off or none. The
 * game's own sentence stays the fallback (no bank, an unknown key, a slot the
 * moment does not have), so nothing ever goes quiet because of this file.
 *
 * Loaded on demand (features/atc-disasters.js), never on the first load.
 * Pure: no DOM, no three.js (tests/features/atc-phrases.mjs runs it in node).
 *
 * TEMPLATES   {slot} is filled from the call's slots (cs, un, field, rw, wind,
 *             hdg, alt, fq ...); a template that needs a slot the call has not
 *             got is skipped. [a|b|c] is one of the three: each template is
 *             expanded once into every combination, so a handful of written
 *             sentences make twenty-odd distinct ones.
 * NO REPEATS  never the same line twice in a row: not for a key, and not on
 *             the frequency at all.
 * PERSONAS    'terse' (the military fields) keeps to the shorter forms,
 *             'chatty' (the small fields) to the longer ones and now and then
 *             a pleasantry; 'standard' uses all of them.
 * PARSING     the words other code listens for ("cleared for take-off",
 *             "cleared to land", "hold short", "line up ... and wait",
 *             "contact X Tower") are in every variant of a key whose fallback
 *             has them, and in none whose fallback has not. The test checks.
 */

/* eslint-disable max-len */

export const BANK = {
  /* ---------------- the director (game/atc-director.js) ---------------- */
  'd.start': [
    '{cs}, {un}, runway {rw}, {wind}. Taxi and hold.',
    '{cs}, {un}, [good morning|good day|hello again], runway {rw} in use, {wind}. Taxi to the holding point.',
    '{cs}, {un}, {wind}, runway {rw}. [Taxi via the parallel|Taxi via the main taxiway], holding point runway {rw}.',
    '{un}, {cs}, runway {rw}, {wind}, [QNH standard|altimeter standard]. Taxi to the holding point, report ready.',
    '{cs}, runway {rw}, {wind}. [Taxi to the holding point|Taxi to holding point] runway {rw}[, report ready|].',
    '{cs}, {un}, [engine start approved|start-up approved], runway {rw}, {wind}. [Taxi when ready|Taxi at your discretion].',
    '{cs}, {un}, departure runway {rw}, {wind}. [Taxi and hold at the holding point|Taxi, holding point runway {rw}].',
    '{cs}, {un}, [read you five|loud and clear], runway {rw}, {wind}. Taxi to the holding point.',
  ],
  'd.takeoff': [
    '{cs}, {un}, {wind}, runway {rw}, cleared for take-off.',
    '{cs}, runway {rw}, {wind}, cleared for take-off[.|, good day.|, have a good flight.]',
    '{cs}, {un}, runway {rw}, cleared for take-off, {wind}[.|. Climb runway heading.]',
    '{un}, {cs}, {wind}, runway {rw} cleared for take-off[.|, no delay.]',
    '{cs}, {wind}, runway {rw}, cleared for take-off[.|. Report airborne.|. Safe flight.]',
    '{cs}, {un}, [traffic is clear, |no traffic, |]runway {rw} cleared for take-off, {wind}.',
    '{cs}, surface {wind}, runway {rw}, cleared for take-off[.|, climb at your discretion.]',
    '{cs}, [after departure fly runway heading|after departure climb straight ahead], {wind}, runway {rw}, cleared for take-off.',
    '{cs}, {un}, [hold nothing, |]runway {rw}, {wind}, [you are cleared for take-off|cleared for take-off, go when ready].',
  ],
  'd.airborne': [
    // Every one says "report your intentions": it is the phrase the radio key's hint teaches (game/atc-director.js howSaid).
    '{cs}, radar contact, climb at your discretion and report your intentions.',
    '{cs}, [radar contact|identified], [climb at your discretion|climb as required]. Report your intentions.',
    '{cs}, {un}, radar contact[, airborne at the hour|, nice departure]. Report your intentions.',
    '{cs}, radar contact[ over the field| just off the field], no reported traffic. Report your intentions.',
    '{cs}, [good afternoon|hello], radar contact. Climb at your discretion, report your intentions when able.',
    '{cs}, {un}, identified[, climb unrestricted|, unrestricted climb]. Report your intentions.',
    '{cs}, radar contact, [maintain VFR|own navigation], report your intentions.',
    '{cs}, radar contact. [Free to climb|Climb at your discretion], [and report your intentions|report your intentions please].',
    '{cs}, {un}, [radar contact|identified], [climb as you wish|altitude your discretion], report your intentions.',
  ],
  'd.handoff': [
    '{cs}, contact {tw} Tower. {nfname}, runway {rw}.',
    '{cs}, contact {tw} Tower[, good day|]. {nfname} landing runway {rw}.',
    '{cs}, [leaving my area, |frequency change, |]contact {tw} Tower. Runway {rw} at {nfname}.',
    '{cs}, contact {tw} Tower now. {nfname} is using runway {rw}[.|, good day.]',
    '{cs}, [for your arrival |for landing |]contact {tw} Tower. {nfname}, runway {rw} in use.',
    '{cs}, contact {tw} Tower[, so long|]. Expect runway {rw} at {nfname}.',
    '{cs}, [you are approaching {nfname}|{nfname} ahead], contact {tw} Tower[, runway {rw}|, they are landing runway {rw}].',
    '{cs}, contact {tw} Tower[, good day| please|, cheers]. Landing runway {rw} at {nfname}.',
  ],
  'd.continue': [
    '{cs}, continue approach runway {rw}, traffic vacating. You\'re number one.',
    '{cs}, continue approach, [number one|you are number one], traffic vacating runway {rw}.',
    '{cs}, {un}, number one, continue[ approach|]. Traffic still on runway {rw}, [vacating|vacating shortly].',
    '{cs}, continue, [expect late landing clearance|expect a late clearance], traffic vacating runway {rw}.',
    '{cs}, number one, continue approach runway {rw}. [One vacating ahead of you|Traffic rolling out ahead].',
    '{cs}, {un}, continue approach runway {rw}[, I will call you|, landing clearance to follow]. Traffic vacating.',
    '{cs}, continue[ approach|], runway {rw} occupied, [vacating now|clearing shortly]. Number one.',
    '{cs}, [hold off on that, |stand by, |]continue approach runway {rw}, [traffic vacating ahead|one more to vacate], number one.',
  ],
  'd.final': [
    '{cs}, cleared to land runway {rw}, {wind}.',
    '{cs}, runway {rw}, cleared to land, {wind}[.|. Welcome back.]',
    '{cs}, {un}, {wind}, runway {rw}, cleared to land[.|. Vacate at the end.]',
    '{cs}, {wind}, runway {rw} cleared to land[.|, number one.]',
    '{cs}, number one, runway {rw}, cleared to land, {wind}.',
    '{cs}, {un}, runway {rw} cleared to land[, the runway is yours|], {wind}.',
    '{cs}, surface {wind}, runway {rw}, cleared to land[.|. Report runway vacated.]',
    '{cs}, [traffic is clear, |no traffic, |]cleared to land runway {rw}, {wind}.',
    '{cs}, {un}, [you are cleared to land|cleared to land] runway {rw}, {wind}[, number one|, welcome back].',
    '{cs}, {wind}, cleared to land runway {rw}[, the runway is yours|, report vacated|, welcome in].',
  ],
  'd.shortfinal.cross': [
    '{cs}, {wind}, crosswind from the {side}. Runway {rw}, continue.',
    '{cs}, [check wind|wind check], {wind}, from the {side}. Runway {rw}, continue.',
    '{cs}, crosswind from the {side}, {wind}[, gusting at times|]. Continue runway {rw}.',
    '{cs}, {wind}, [expect some crosswind|a bit of crosswind] from the {side}. Continue runway {rw}.',
    '{cs}, runway {rw}, continue. {wind}, [left to right|crossing] from the {side}.',
    '{cs}, {wind}, from your {side}. [Continue runway {rw}|Runway {rw}, continue approach].',
    '{cs}, {un}, continue runway {rw}, [crosswind|cross wind component] from the {side}, {wind}.',
    '{cs}, [heads up, |caution, |]crosswind from the {side}, {wind}, [continue runway {rw}|runway {rw}, continue].',
    '{cs}, runway {rw}, continue, [gusts|some gusts] from the {side}, {wind}.',
  ],
  'd.shortfinal': [
    '{cs}, runway {rw}, continue. Looking good.',
    '{cs}, runway {rw}, continue[. Looking good.|, you look good.|.]',
    '{cs}, continue runway {rw}[, on the centreline|, nicely lined up].',
    '{cs}, [continue|continue approach], runway {rw}, [lights are on|runway is clear].',
    '{cs}, {un}, continue runway {rw}[. Nice and steady.|. Looking stable.]',
    '{cs}, runway {rw} continue, [slope looks good|you are on the slope].',
    '{cs}, continue, runway {rw}[, the runway is clear|, nothing in your way].',
    '{cs}, [all clear ahead, |looking fine, |nicely set up, ]continue runway {rw}.',
    '{cs}, {un}, [on slope on centreline|slope and centreline good], continue runway {rw}.',
  ],
  'd.wx.stormy': [
    'All aircraft, {un}. Thunderstorm over the field, severe turbulence and wind shear. Use extreme caution.',
    'All stations, {un}, [thunderstorm overhead|a thunderstorm is over the airfield]. Wind shear and severe turbulence reported, [exercise extreme caution|use caution].',
    'Attention all aircraft, {un}. [Thunderstorm activity|A storm cell] over the field, [severe turbulence|heavy turbulence] and wind shear on the approach.',
    'All aircraft, {un}, [wind shear warning|wind shear alert], thunderstorm over the field. Expect severe turbulence[ below two thousand feet|].',
    'All stations, {un}. Lightning and heavy rain over the field, [wind shear reported on final|wind shear on the approach]. Extreme caution.',
    'All aircraft, {un}, information: thunderstorm overhead the airfield. [Severe turbulence and wind shear|Gusts and wind shear], [use extreme caution|caution advised].',
    'All aircraft, {un}, [heavy thunderstorm|severe thunderstorm] [over the field|on the field], [severe turbulence and wind shear|wind shear and severe turbulence] reported.',
  ],
  'd.wx.rainy': [
    'All aircraft, {un}. Rain moving through, the runway is wet and braking may be poor.',
    'All stations, {un}, [rain over the field|rain moving across the field]. Runway wet, [braking action medium|braking may be poor].',
    'Attention all aircraft, {un}. Showers over the airfield, runway surface wet[, expect reduced braking|].',
    'All aircraft, {un}, [rain has started|rain is falling] on the field. Runway wet, braking [may be poor|reported medium].',
    'All stations, {un}. Moderate rain, runway wet[, standing water possible|, take care on the roll-out].',
    'All aircraft, {un}, information: [rain showers|steady rain] over the field, [the runway is wet|wet runway], braking may be poor.',
    'All aircraft, {un}, [runway wet|wet runway] [in rain|in heavy rain], [braking may be poor|expect poor braking].',
  ],
  'd.wx.cloudy': [
    'All aircraft, {un}. Cloud base is coming down, visibility reducing.',
    'All stations, {un}, [cloud base lowering|the cloud base is lowering], visibility [reducing|dropping].',
    'Attention all aircraft, {un}. Cloud coming down over the field[, expect instrument conditions|, visibility deteriorating].',
    'All aircraft, {un}, information: [lower cloud|low cloud] moving in, visibility [reducing|reducing slowly].',
    'All stations, {un}. Broken cloud lowering, [visibility reducing|visibility going down][, keep an eye on it|].',
    'All aircraft, {un}, the [weather is closing in|cloud is closing in] a little, [cloud base lowering|ceiling lowering], visibility reducing.',
    'All aircraft, {un}, [visibility reducing|reducing visibility] as the cloud base lowers[, plan accordingly|].',
  ],
  'd.wx.clear': [
    'All aircraft, {un}. Weather is clearing nicely, visibility good.',
    'All stations, {un}, [the weather is clearing|weather clearing], visibility [good|improving][, cloud lifting|].',
    'Attention all aircraft, {un}. Skies clearing over the field, visibility [ten kilometres or more|good].',
    'All aircraft, {un}, information: [weather improving|the weather has improved], visibility good[, nothing significant|].',
    'All stations, {un}. [Clearing up nicely|Clearing nicely] over the field, [visibility good|good visibility].',
    'All aircraft, {un}, the [showers have passed|weather has passed through], visibility [good|good in all directions].',
  ],
  'd.incloud': [
    '{cs}, you are entering cloud. Trust your instruments, keep the wings level.',
    '{cs}, [entering cloud|you are going into cloud], [trust the instruments|fly the instruments], wings level.',
    '{cs}, you are in cloud now. [Keep the wings level|Wings level] and [watch your attitude|watch the attitude indicator].',
    '{cs}, {un}, entering cloud[, instrument conditions|]. Trust your instruments.',
    '{cs}, in cloud. [Scan your instruments|Keep scanning], keep the wings level[, I have you on radar|].',
    '{cs}, [cloud ahead and you are in it|you are now in cloud], [steady on the instruments|trust the instruments], keep it level.',
    '{cs}, [instrument conditions now|you are IMC], [wings level|keep it level], [trust your instruments|trust the gauges].',
  ],
  'd.fuel': [
    '{cs}, say your fuel state. If you are low, we can give you a direct approach to runway {rw}.',
    '{cs}, [say fuel state|say your fuel remaining]. [Direct approach runway {rw} available|A direct approach to runway {rw} is available] if you need it.',
    '{cs}, {un}, report fuel state. [If you are short|If fuel is a concern], expect direct runway {rw}.',
    '{cs}, confirm your fuel[ endurance|]. [We can bring you straight in|We can bring you in direct] to runway {rw}.',
    '{cs}, how is your fuel? [Runway {rw} is available direct|Straight in to runway {rw} is available][ if you want it|].',
    '{cs}, say fuel state, [minutes remaining|endurance remaining]. Priority to runway {rw} [available|available on request].',
    '{cs}, {un}, [fuel check|say fuel], [we can give you direct runway {rw}|direct runway {rw} if you need it].',
  ],
  'd.lowalt': [
    '{cs}, low altitude alert. Check your altitude immediately.',
    '{cs}, [low altitude alert|terrain alert], [check your altitude|check altitude] [immediately|now].',
    '{cs}, low altitude alert, [climb immediately|climb now] [if able|], [the ground is close|terrain close].',
    '{cs}, {un}, low altitude warning. Check your altitude, [you appear low|you appear very low].',
    '{cs}, [you are low|you are very low], check altitude [immediately|now]. Low altitude alert.',
    '{cs}, low altitude alert[, low altitude alert|]. Check height[ immediately|], climb if able.',
  ],
  'd.crash': [
    '{cs}, {un}, we have lost sight of you. Emergency services are rolling. Stand by.',
    '{cs}, {un}, [we have lost you|we lost you] [on radar|from view]. [Emergency services are on their way|Emergency services rolling], stand by.',
    '{cs}, [do you read|how do you read]? [Crash crews are rolling|Rescue is rolling] to your last position[, stand by|].',
    '{cs}, {un}, [no contact|radar contact lost]. Emergency services [dispatched|on their way]. Stand by.',
    '{cs}, {un}, [we saw that|we have that]. [Fire and rescue are rolling|Emergency vehicles are rolling]. [Stay where you are|Stand by].',
    '{cs}, {un}, [emergency services alerted|rescue alerted], [we are coming to you|they are on the way]. Stand by.',
  ],
  'd.td.waterFirm': [
    '{cs}, down on the water, a firm one. Say when you are clear of the boats.',
    '{cs}, [firm one on the water|down on the water, bit of a splash]. [Report clear of the boats|Say when clear of the boats].',
    '{cs}, down[, and that was a splash|, firm]. Keep clear of the boats[, report clear|].',
    '{cs}, {un}, on the water[, a firm one|]. [Watch the boats|Mind the moorings], report clear.',
    '{cs}, firm water landing. [Say when you are clear of the boats|Call clear of the boats][, take your time|].',
    '{cs}, [down and floating|down and afloat], firm one. Keep clear of the boats, report clear.',
    '{cs}, [firm touchdown on the water|bit of a bump on the water], [keep clear of the boats|report clear of the boats].',
  ],
  'd.td.water': [
    '{cs}, nicely down on the water. Keep clear of the boats.',
    '{cs}, [nicely down|lovely touch], on the water. [Keep clear of the boats|Mind the boats].',
    '{cs}, [smooth|gentle] water landing. Keep clear of the [boats|moorings][, taxi at your discretion|].',
    '{cs}, {un}, down on the water[, very nice|, nicely done]. Keep clear of the boats.',
    '{cs}, on the water, [smooth one|nice and smooth]. [Taxi clear of the boats|Keep well clear of the boats].',
    '{cs}, [well down|nicely down] on the water[, welcome in|]. Keep clear of the boats.',
  ],
  'd.td.offRunway': [
    '{cs}, that was off the runway. Are you able to taxi? Say your condition.',
    '{cs}, [you are off the runway|you have left the runway]. [Say your condition|Report your condition], are you able to taxi?',
    '{cs}, {un}, you appear to be off the paved surface. [Say condition|Report condition][, do you need assistance|].',
    '{cs}, [off the runway|runway excursion]. Are you able to taxi? [Emergency services standing by|Crews are standing by].',
    '{cs}, [we see you off the runway|you are off the side of the runway]. Say your condition and intentions.',
    '{cs}, off the runway. [Hold position|Stop where you are] and say your condition[, help is available|].',
    '{cs}, {un}, [are you okay?|everyone alright?] You are off the runway. [Say your condition|Report your condition].',
  ],
  'd.td.perfect': [
    '{cs}, beautiful landing. Welcome back to {field}, taxi to the apron.',
    '{cs}, [beautiful|textbook] landing. [Welcome to {field}|Welcome back to {field}], taxi to the apron[ via the first exit|].',
    '{cs}, {un}, [lovely landing|greaser], welcome back. Vacate [left|when able] and taxi to the apron.',
    '{cs}, [that was a beauty|smooth as you like]. Welcome to {field}[, taxi to the apron|, apron is free].',
    '{cs}, [beautiful|very nice] touchdown. Taxi to the apron[, welcome back to {field}|, parking is free].',
    '{cs}, [perfect landing|could not have done it better]. Welcome to {field}, taxi to the apron.',
  ],
  'd.td.good': [
    '{cs}, nice landing. Taxi to the apron when you are ready.',
    '{cs}, [nice landing|nicely done]. [Taxi to the apron|Vacate and taxi to the apron][ when ready|].',
    '{cs}, {un}, good landing[, welcome in|]. Taxi to the apron.',
    '{cs}, [down nicely|nice one]. [Taxi to the apron at your discretion|Apron when you are ready].',
    '{cs}, [good touchdown|nice touchdown], vacate [when able|at the next exit], taxi to the apron.',
    '{cs}, nicely down[, welcome to {field}|]. [Taxi to the apron|Continue to the apron].',
  ],
  'd.td.firm': [
    '{cs}, down safely. Firm one, but the wheels are round. Taxi to the apron.',
    '{cs}, [firm one|bit of a firm one], [but down safely|but you are down]. Taxi to the apron.',
    '{cs}, {un}, [firm arrival|arrival a touch firm]. [All looks fine from here|Everything looks fine]. Taxi to the apron.',
    '{cs}, down[, a bit firm|, firm]. [The wheels are still round|Gear looks fine from here], taxi to the apron.',
    '{cs}, [positive landing|positive touchdown] there. Taxi to the apron[ when ready|].',
    '{cs}, [down safely|safely down], firm one. [Vacate and taxi to the apron|Taxi to the apron when able].',
  ],
  'd.td.rough': [
    '{cs}, that woke everyone up. You are down safely, taxi to the apron.',
    '{cs}, [that woke everyone up|everyone in the tower felt that]. [You are down safely|Down safely], taxi to the apron.',
    '{cs}, {un}, [hard landing|very firm arrival]. Say if you need assistance, [otherwise taxi to the apron|taxi to the apron].',
    '{cs}, [that was a big one|that was a heavy one]. [Down safely|You are down], [taxi to the apron|apron when able].',
    '{cs}, [we felt that up here|the coffee jumped up here]. Down safely, taxi to the apron.',
    '{cs}, hard landing. [Check your aircraft|Have it looked at], taxi to the apron[ when ready|].',
  ],

  /* ---------------- the four requests (aircraft/systems.js atcAnswer) ---------------- */
  'r.pushback.air': [
    '{cs}, {un}, you are airborne. Say again?',
    '{cs}, {un}, [confirm|check] you are airborne? [Say again|Say again your request].',
    '{cs}, [you are airborne|you are in the air], [say again|unable push back].',
    '{cs}, {un}, [negative|unable], you are airborne. Say again your request.',
    '{cs}, [I have you airborne|you show airborne]. [Say again?|Say intentions.]',
    '{cs}, {un}, say again? [You are airborne|You are already flying].',
    '{cs}, [no push back in the air|nothing to push back from up there]. Say again?',
    '{cs}, {un}, [you are airborne|airborne], [say again your request|say again]?',
  ],
  'r.pushback.noStand': [
    '{cs}, {un}, negative, you are not on a stand. Taxi to a stand for a push.',
    '{cs}, {un}, [negative|unable], [you are not on a stand|not on a stand]. [Taxi to a stand for a push|Taxi to a stand first].',
    '{cs}, [unable push|unable push back], you are not on a stand[, taxi to a stand|].',
    '{cs}, {un}, push back not required, you are not on a stand. [Taxi to a stand|Taxi to a gate] if you want a push.',
    '{cs}, [negative|unable], not on a stand. [Taxi to a stand|Find a stand] and call again.',
    '{cs}, {un}, [you are clear of the stands|you are not on a gate]. Push back [not available|unable] here.',
    '{cs}, [negative push|no push from there]. Taxi to a stand[ and call again|].',
  ],
  'r.pushback.ok': [
    '{cs}, {un}, push back approved{face}, expect runway {rw}{windc}. Call for taxi when ready.',
    '{cs}, {un}, push back [approved|and start approved]{face}, expect runway {rw}{windc}.',
    '{cs}, push back approved{face}[, expect runway {rw}|, runway {rw}]{windc}. [Call for taxi|Call ready for taxi].',
    '{cs}, {un}, [push and start approved|start-up and push approved]{face}. Expect runway {rw}{windc}.',
    '{cs}, push back at your discretion{face}, [runway {rw}|expect runway {rw}]{windc}. Call for taxi.',
    '{cs}, {un}, [stand clear behind|tug is on], push back approved{face}, runway {rw}{windc}.',
    '{cs}, approved push{face}, expect runway {rw}{windc}[, call ready to taxi|, report ready to taxi].',
    '{cs}, {un}, [clear behind, |nothing behind, |]push back approved{face}, runway {rw}{windc}[. Call for taxi.|.]',
    '{cs}, push approved{face}, [expect runway {rw}|runway {rw} in use]{windc}[, report ready to taxi|].',
  ],
  'r.taxi.air': [
    '{cs}, {un}, you are airborne. Contact Tower for landing.',
    '{cs}, {un}, [you are airborne|you show airborne], [contact Tower for landing|call the Tower for landing].',
    '{cs}, [you are already airborne|you are in the air], [Tower has you for landing|talk to the Tower for landing].',
    '{cs}, {un}, [unable taxi|negative taxi], you are airborne. Contact Tower[ for landing|].',
    '{cs}, [you are flying|you are off the ground], [contact Tower|call Tower] for landing[ instructions|].',
    '{cs}, {un}, airborne, [no taxi instructions|taxi not applicable]. Contact Tower for landing.',
  ],
  'r.taxi.onRunway': [
    '{cs}, {un}, you are on the runway. Say ready for departure, or vacate.',
    '{cs}, {un}, [you are on the runway|you are already on the runway]. [Say ready for departure|Report ready for departure], [or vacate|or vacate the runway].',
    '{cs}, [you are on the runway|you are lined up on the runway], [say ready|report ready] or vacate[ at the next exit|].',
    '{cs}, {un}, [confirm you are on the runway|I have you on the runway]. [Ready for departure, or vacating?|Say ready or vacate.]',
    '{cs}, you are on the runway. [Vacate|Clear the runway] or say ready for departure.',
    '{cs}, {un}, [on the runway already|you are on the active]. Say ready for departure, or [vacate|vacate when able].',
  ],
  'r.taxi.ok': [
    '{cs}, {un}, runway {rw}{windc}. Taxi to the holding point and hold short.',
    '{cs}, {un}, taxi to holding point runway {rw}, hold short[ of runway {rw}|]{windc}.',
    '{cs}, runway {rw}{windc}, [taxi via the parallel|taxi via the main taxiway], hold short runway {rw}.',
    '{cs}, {un}, taxi [to the holding point|holding point] runway {rw}{windc}, hold short[, report ready|].',
    '{cs}, taxi holding point runway {rw}[, QNH standard|]{windc}. Hold short.',
    '{cs}, {un}, [taxi via the first left|taxi via the apron exit], holding point runway {rw}, hold short{windc}.',
    '{cs}, runway {rw}, [taxi and hold short|taxi to hold short]{windc}[, report ready|].',
    '{cs}, {un}, runway {rw}{windc}, [taxi to the holding point|holding point runway {rw}], hold short[, report ready|, call ready].',
  ],
  'r.takeoff.air': [
    '{cs}, {un}, you are already airborne. Climb at your discretion.',
    '{cs}, {un}, [you are airborne|you are already off], climb at your discretion[, report intentions|].',
    '{cs}, [you are already airborne|already airborne], [climb at your discretion|climb as you like].',
    '{cs}, {un}, [I have you airborne|you show airborne]. [Climb at your discretion|Climb unrestricted].',
    '{cs}, airborne already. [Climb at your discretion|Free to climb][, say intentions|].',
    '{cs}, {un}, [no need|not required], you are airborne. Climb at your discretion.',
    '{cs}, [you are airborne already|already in the air], [climb at your discretion|climb as required][, report intentions|].',
  ],
  'r.takeoff.notRunway': [
    '{cs}, {un}, hold short of runway {rw}. Taxi to the holding point and report ready.',
    '{cs}, {un}, hold short runway {rw}[, report ready at the holding point|, call ready at the holding point].',
    '{cs}, [not on the runway yet|you are not at the runway], hold short runway {rw}[, report ready|].',
    '{cs}, {un}, taxi to the holding point, hold short of runway {rw}. [Report ready|Call ready].',
    '{cs}, hold short of runway {rw}, [taxi to the holding point|continue to the holding point] and report ready.',
    '{cs}, {un}, [unable, |negative, |]hold short runway {rw}. Report ready at the holding point.',
    '{cs}, [taxi to the holding point|continue to the holding point], hold short runway {rw}[, report ready|, call ready|].',
    '{cs}, {un}, [not yet, |unable, |]hold short runway {rw}, report ready[ at the holding point|].',
  ],
  'r.takeoff.notLined': [
    '{cs}, {un}, line up runway {rw} and wait.',
    '{cs}, {un}, line up runway {rw} and wait[, traffic none|, one minute|].',
    '{cs}, line up runway {rw} and wait[.|, report lined up.]',
    '{cs}, {un}, [behind nobody, |no traffic, |]line up runway {rw} and wait.',
    '{cs}, line up runway {rw} and wait, [expect immediate departure|expect departure shortly].',
    '{cs}, {un}, line up runway {rw} and wait[, be ready to go|].',
    '{cs}, [straighten up|get lined up], line up runway {rw} and wait.',
    '{cs}, {un}, [not lined up yet, |when lined up, |straighten up, ]line up runway {rw} and wait.',
    '{cs}, line up runway {rw} and wait[, report lined up|, call when lined up|, I will call you].',
    '{cs}, [okay, |roger, |]line up runway {rw} and wait, [no delay please|be ready to go].',
  ],
  'r.takeoff.ok': [
    '{cs}, {un}{windc}, runway {rw}, cleared for take-off.',
    '{cs}, {un}, runway {rw}, cleared for take-off{windc}[.|, good day.]',
    '{cs}, runway {rw}{windc}, cleared for take-off[.|. Report airborne.]',
    '{cs}, {un}{windc}, runway {rw} cleared for take-off[.|, no delay.]',
    '{cs}, [no traffic, |traffic is clear, |]runway {rw} cleared for take-off{windc}.',
    '{cs}, {un}, [after departure climb straight ahead|after departure fly runway heading], runway {rw}, cleared for take-off{windc}.',
    '{cs}, cleared for take-off runway {rw}{windc}[, have a good flight|].',
    '{cs}, {un}, runway {rw}{windc}, [you are cleared for take-off|cleared for take-off, go when ready|cleared for take-off, report airborne].',
    '{cs}, [runway {rw} is yours, |clear ahead, |]cleared for take-off runway {rw}{windc}.',
    '{cs}, {un}{windc}, cleared for take-off runway {rw}[.|, safe flight.]',
  ],
  'r.landing.ground': [
    '{cs}, {un}, you are on the ground. Taxi to the apron.',
    '{cs}, {un}, [you are on the ground|you are already down]. [Taxi to the apron|Vacate and taxi to the apron].',
    '{cs}, [you are on the ground|you show on the ground], taxi to the apron[ when ready|].',
    '{cs}, {un}, [already down|you have landed]. Taxi to the apron[, welcome in|].',
    '{cs}, on the ground already. [Taxi to the apron|Apron when you are ready].',
    '{cs}, {un}, [negative|unable], you are on the ground. [Taxi to the apron|Continue to the apron].',
    '{cs}, [you are down|you are on the ground already], [taxi to the apron|continue to the apron][, welcome back|].',
  ],
  'r.landing.ok': [
    '{cs}, cleared to land runway {rw}{windc}.',
    '{cs}, runway {rw}, cleared to land{windc}[.|. Welcome back.]',
    '{cs}, {un}{windc}, runway {rw}, cleared to land[.|, number one.]',
    '{cs}, [number one, |no traffic, |]cleared to land runway {rw}{windc}.',
    '{cs}, {un}, runway {rw} cleared to land{windc}[.|. Report runway vacated.]',
    '{cs}, join final, runway {rw}, cleared to land{windc}[.|, the runway is yours.]',
    '{cs}, straight in runway {rw}, cleared to land{windc}.',
    '{cs}, {un}, [number one, |no traffic ahead, |]cleared to land runway {rw}{windc}[.|, welcome back.]',
    '{cs}, runway {rw}{windc}, [you are cleared to land|cleared to land, report vacated|cleared to land, the runway is yours].',
  ],
  'r.sayAgain': [
    '{cs}, {un}, say again?',
    '{cs}, {un}, [say again|say again your request][, you were broken|, you were unreadable|].',
    '{cs}, [say again|repeat|say again please]?',
    '{cs}, {un}, [you were stepped on|blocked transmission], say again.',
    '{cs}, [readability two|you are weak and unreadable], say again.',
    '{cs}, {un}, [I missed that|missed your call], say again?',
    '{cs}, [last transmission garbled|garbled], [say again|repeat].',
  ],

  /* ---------------- the controller (game/atc-controller.js) ---------------- */
  'c.airborneClearance': [
    '{cs}, {un}, you are airborne. Say again?',
    '{cs}, {un}, [you are airborne|you show airborne], [say again|say again your request].',
    '{cs}, [clearance is for the ground|you are already airborne], [say again?|say intentions.]',
    '{cs}, {un}, [negative|unable] clearance, you are airborne. Say again?',
    '{cs}, [I have you in the air|you are flying], say again your request.',
    '{cs}, {un}, [airborne already|already airborne], [say intentions|say again].',
    '{cs}, [no clearance needed up there|clearance not required in the air]. Say again?',
    '{cs}, {un}, [you are airborne already|already airborne], [say again|say again your request].',
  ],
  'c.ifr': [
    '{cs}, {un}, cleared to {dest} via the {field} One departure, runway {rw}. Climb and maintain {init}, expect {exp} after departure. Departure frequency {fqd}, squawk {sqw}.',
    '{cs}, {un}, [cleared to|you are cleared to] {dest}, {field} One departure, runway {rw}, climb {init}, expect {exp}[ ten minutes after departure|]. Departure {fqd}, squawk {sqw}.',
    '{cs}, cleared {dest}, [{field} One departure|the {field} One], runway {rw}, initial climb {init}, expect {exp}. Squawk {sqw}, departure {fqd}.',
    '{cs}, {un}, [I have your clearance|clearance ready], cleared to {dest} via the {field} One, runway {rw}. Maintain {init}, expect {exp}. Departure on {fqd}, squawk {sqw}.',
    '{cs}, {un}, cleared to {dest}[ as filed|], {field} One departure runway {rw}, climb and maintain {init}. Expect {exp}. Departure {fqd}. Squawk {sqw}.',
    '{cs}, cleared to {dest}, runway {rw}, {field} One departure. [Climb and maintain|Maintain] {init}, [expect {exp} after departure|expect {exp} one zero minutes after]. Departure frequency {fqd}, squawk {sqw}.',
    '{cs}, {un}, [clearance, |]cleared to {dest}, runway {rw}, {field} One departure, climb {init}, expect {exp}, squawk {sqw}, [departure frequency {fqd}|departure {fqd}].',
    '{cs}, cleared to {dest} [via the {field} One departure|on the {field} One], runway {rw}, [climb and maintain {init}|initially {init}], expect {exp}. Departure {fqd}, squawk {sqw}.',
  ],
  'c.vfr': [
    '{cs}, {un}, VFR departure approved, runway {rw}. Maintain at or below {top} until clear of the zone. Departure frequency {fqd}, squawk {sqw}.',
    '{cs}, {un}, [VFR approved|VFR departure approved], runway {rw}, [not above {top}|at or below {top}] in the zone. Squawk {sqw}, departure {fqd}.',
    '{cs}, VFR departure runway {rw}, [maintain {top} or below|maintain at or below {top}] until [clear of the zone|zone boundary]. Squawk {sqw}[, departure {fqd}|].',
    '{cs}, {un}, [your VFR is approved|VFR approved], depart runway {rw}, at or below {top}. Departure on {fqd}, squawk {sqw}.',
    '{cs}, {un}, runway {rw}, VFR departure approved[ to the zone boundary|], not above {top}. Squawk {sqw}. Departure frequency {fqd}.',
    '{cs}, VFR, runway {rw}, [remain at or below {top}|stay at or below {top}] in the zone[, report leaving|]. Departure {fqd}, squawk {sqw}.',
  ],
  'c.rbCorrect': [
    '{cs}, readback correct. Call for taxi when ready.',
    '{cs}, readback correct[, call for taxi|, call ready to taxi].',
    '{cs}, [correct|that is correct], call for taxi [when ready|at your discretion].',
    '{cs}, {un}, readback correct. [Taxi when ready, call Ground|Call Ground for taxi].',
    '{cs}, readback [correct|is correct][, good day|]. Call for taxi.',
    '{cs}, [read back correct|readback correct], [report ready to taxi|call ready for taxi][ when you are|].',
    '{cs}, [that is all correct|all correct], call for taxi when ready.',
  ],
  'c.altUnable': [
    '{cs}, {un}, unable. Maintain present altitude.',
    '{cs}, {un}, [unable|unable at this time], [maintain present altitude|maintain altitude].',
    '{cs}, [unable|negative], traffic. [Maintain present level|Maintain present altitude].',
    '{cs}, {un}, unable[ due traffic|]. Maintain altitude[, I will call you back|].',
    '{cs}, [not available|unable] right now, maintain [present altitude|your altitude].',
    '{cs}, {un}, [stand by on that|negative], maintain present altitude.',
    '{cs}, [unable for now|unable at the moment], [maintain|stay at] present altitude.',
  ],
  'c.alt': [
    '{cs}, {un}, {altw}.',
    '{cs}, {un}, [roger, |]{altw}.',
    '{cs}, {altw}[, no restriction|, report reaching|].',
    '{cs}, {un}, [approved, |]{altw}[.|, report level.]',
    '{cs}, {altw}[, traffic none|, no traffic].',
    '{cs}, {un}, [no problem, |when ready, |]{altw}.',
    '{cs}, [roger, |]{altw}, [at your discretion|at your own rate].',
    '{cs}, {un}, [no traffic, |traffic none, |]{altw}[.|, report reaching.]',
  ],
  'c.directGround': [
    '{cs}, {un}, call me when airborne.',
    '{cs}, {un}, [call me when airborne|call when airborne][ for the direct|].',
    '{cs}, [you are on the ground|still on the ground], [call me airborne|call me once airborne].',
    '{cs}, {un}, [I will give you direct|direct to follow] when airborne. [Call me then|Call me when airborne].',
    '{cs}, [once you are airborne|after departure], call me for direct.',
    '{cs}, {un}, [unable direct on the ground|direct is for the air], call me when airborne.',
    '{cs}, [later|airborne first], call me when airborne[, we will sort it out|].',
  ],
  'c.direct': [
    '{cs}, {un}, proceed direct {name}, heading {hdg}.',
    '{cs}, {un}, [cleared direct|proceed direct] {name}, [heading {hdg}|fly heading {hdg}].',
    '{cs}, [roger, |]direct {name} approved, heading {hdg}[ for now|].',
    '{cs}, {un}, turn [onto|on to] heading {hdg}, direct {name}.',
    '{cs}, proceed direct {name}, [heading {hdg} will do it|about heading {hdg}].',
    '{cs}, {un}, [when able, |]proceed direct {name}, heading {hdg}[, no restriction|].',
    '{cs}, [direct {name}|cleared direct {name}], heading {hdg}, [report established|report on course].',
    '{cs}, {un}, [roger, |]direct {name}, [heading {hdg}|turn heading {hdg}][, report overhead|].',
  ],
  'c.following': [
    '{cs}, {un}, squawk {sqw}. Radar contact, {pos} of {field}. Traffic advisories available, maintain VFR.',
    '{cs}, {un}, squawk {sqw}[ and ident|]. [Radar contact|Identified], {pos} of {field}, maintain VFR.',
    '{cs}, squawk {sqw}. Radar contact {pos} of {field}[, traffic advisories available|, advisories available], maintain VFR.',
    '{cs}, {un}, [radar contact|identified] {pos} of {field}, squawk {sqw}. [Flight following approved|Basic service], maintain VFR.',
    '{cs}, squawk {sqw}. [I have you|Identified] {pos} of {field}. Maintain VFR, [traffic information available|I will call traffic].',
    '{cs}, {un}, squawk {sqw}, [radar contact|identified], {pos} of {field}. [Flight following|Traffic service] approved, maintain VFR.',
    '{cs}, squawk {sqw}, [radar contact|identified] {pos} of {field}[, maintain VFR|, VFR], [traffic advisories available|I will call any traffic].',
  ],
  'c.goaround': [
    '{cs}, {un}, roger, {gaw}.',
    '{cs}, {un}, [roger, |go around, |]{gaw}.',
    '{cs}, [going around, roger|roger the go around], {gaw}.',
    '{cs}, {un}, [copy the go around|roger, going around], {gaw}[, expect another approach|].',
    '{cs}, [roger, |]{gaw}[, I will call your turn|, report level].',
    '{cs}, {un}, [no problem, |that is fine, |]{gaw}.',
    '{cs}, go around[ acknowledged|], {gaw}[, expect vectors|].',
    '{cs}, {un}, [roger, |go around acknowledged, ]{gaw}[, report level|].',
  ],
  'c.freqContact': [
    '{cs}, {contact}.',
    '{cs}, [frequency change approved, |]{contact}.',
    '{cs}, {contact}[, good day|, so long].',
    '{cs}, [roger, |]{contact}[.|, good day.]',
    '{cs}, [approved, |as requested, |]{contact}.',
    '{cs}, {contact}[, cheers|, bye now].',
    '{cs}, [yes, |sure, |]{contact}.',
    '{cs}, {un}, [approved, |]{contact}[, good day|].',
    '{cs}, [okay, |no problem, |]{contact}[.|, so long.]',
  ],
  'c.freqRemain': [
    '{cs}, {un}, remain this frequency.',
    '{cs}, {un}, [negative|unable], remain this frequency.',
    '{cs}, [remain this frequency|stay with me][, I will hand you over|].',
    '{cs}, {un}, remain [on this frequency|with me] for now.',
    '{cs}, [negative, |not yet, |]remain this frequency.',
    '{cs}, {un}, [stay on frequency|remain on frequency][, I will call you|].',
    '{cs}, [no change|no frequency change], remain this frequency.',
    '{cs}, {un}, [negative, |unable, |]remain this frequency[, I will call you|].',
  ],
  'c.freqTerminate': [
    '{cs}, radar service terminated, squawk VFR, frequency change approved. Good day.',
    '{cs}, [radar service terminated|service terminated], squawk VFR, [frequency change approved|change approved][. Good day.|.]',
    '{cs}, squawk VFR, radar service terminated, frequency change approved[, so long|, good day].',
    '{cs}, {un}, [radar service terminated|terminating radar service], squawk VFR, [free to change|frequency change approved].',
    '{cs}, [roger, |]radar service terminated. Squawk VFR, frequency change approved.',
    '{cs}, squawk VFR, [service terminated|radar service terminated], [change to your own frequency|frequency change approved][, cheers|].',
  ],
  'c.position': [
    '{cs}, {un}, roger, radar contact{tg}.',
    '{cs}, {un}, [roger|copy], [radar contact|identified]{tg}.',
    '{cs}, [roger, |]radar contact{tg}[, no traffic|].',
    '{cs}, {un}, [I have you|identified], {pos} of {field}{tg}.',
    '{cs}, radar contact {pos} of {field}{tg}.',
    '{cs}, {un}, [roger|thanks], {pos} of {field}{tg}.',
    '{cs}, [copy|roger] your position{tg}[, traffic none|].',
    '{cs}, {un}, [roger, |]radar contact, {pos} of {field}{tg}.',
    '{cs}, [copy your position|position copied]{tg}[, thanks|].',
  ],
  'c.emgGround': [
    '{cs}, {un}, roger, emergency services are on their way to you. Stop where you are.',
    '{cs}, {un}, [roger|copy], [emergency services are on their way|fire and rescue are on their way]. [Stop where you are|Hold position].',
    '{cs}, [emergency vehicles are rolling|crash crews rolling] to you. [Stop|Hold position] [where you are|right there].',
    '{cs}, {un}, [emergency acknowledged|copy your emergency], [stop where you are|hold your position], [help is on the way|rescue on the way].',
    '{cs}, hold position, [emergency services|fire crews] [coming to you|on the way][, shut down if able|].',
    '{cs}, {un}, [roger, |]stop where you are. Emergency services [are on their way|rolling now].',
  ],
  'c.mayday': [
    'MAYDAY acknowledged. {cs}, {un}, you have priority. All traffic is holding and the runway is yours. Emergency services are standing by. Runway {rw}{windc}, cleared to land.',
    '{cs}, {un}, roger MAYDAY. [You have priority|You are number one], [all traffic holding|everyone is holding]. Emergency services standing by. Runway {rw}{windc}, cleared to land.',
    'MAYDAY {cs}, {un}, [roger|copy], you have priority. [The runway is yours|Runway {rw} is clear for you]. [Emergency services are standing by|Crash crews standing by]{windc}, runway {rw} cleared to land.',
    '{cs}, {un}, MAYDAY acknowledged, you have priority, [all traffic is holding|holding all traffic], [emergency services alerted|crews alerted]. Runway {rw}{windc}, cleared to land[, any runway any direction|].',
    'MAYDAY acknowledged, {cs}. [You are priority|You have priority], [take any approach you need|fly whatever you need]. Emergency services standing by, runway {rw}{windc}, cleared to land.',
    '{cs}, {un}, roger your MAYDAY, you are number one. [Nothing ahead of you|No traffic ahead], [emergency services on standby|rescue on standby], cleared to land runway {rw}{windc}.',
  ],
  'c.panpan': [
    'PAN-PAN acknowledged. {cs}, {un}, you have priority. Proceed direct {field}, runway {rw}, emergency services have been alerted. Report on final.',
    '{cs}, {un}, roger PAN-PAN, [you have priority|priority given]. [Proceed direct|Direct] {field}, runway {rw}[, report final|]. Emergency services alerted.',
    'PAN-PAN {cs}, {un}, [copy|roger]. Priority, direct {field}, runway {rw}. [Emergency services informed|Crews alerted], report on final.',
    '{cs}, {un}, PAN-PAN acknowledged, [direct {field}|proceed direct {field}] for runway {rw}. Emergency services alerted, [report final|report on final].',
    'PAN-PAN acknowledged, {cs}. [You are number one|You have priority], direct {field}, runway {rw}[, emergency services standing by|, crews standing by]. Report final.',
    '{cs}, {un}, roger your PAN. Priority, [direct {field}|proceed straight to {field}], runway {rw}. [Emergency services aware|Crews aware], report on final.',
  ],
  'c.cancelNone': [
    '{cs}, {un}, no emergency is declared.',
    '{cs}, {un}, [no emergency is declared|I have no emergency for you][, nothing to cancel|].',
    '{cs}, [nothing to cancel|there is no emergency], [no emergency declared|you have not declared one].',
    '{cs}, {un}, [negative|check], no emergency declared[ on this frequency|].',
    '{cs}, [no emergency on file|no emergency logged] for you[, all normal|].',
    '{cs}, {un}, [copy, |roger, |]no emergency is declared.',
    '{cs}, [there is no emergency to cancel|no emergency declared for you][, all normal|].',
  ],
  'c.cancel': [
    '{cs}, {un}, roger, emergency cancelled. Normal operations resume.',
    '{cs}, {un}, [roger|copy], emergency cancelled[, glad to hear it|]. Normal operations resume.',
    '{cs}, [emergency cancelled|cancelling the emergency], [normal operations resume|back to normal operations].',
    '{cs}, {un}, [good news, |roger, |]emergency cancelled, [stand down emergency services|emergency services standing down]. Normal operations resume.',
    '{cs}, [emergency cancelled|copy the cancel], [resuming normal operations|normal operations]. [Thanks for letting us know|Thank you].',
    '{cs}, {un}, emergency cancelled[ at time now|]. [Normal operations resume|Normal operations].',
  ],
  'c.emgDown': [
    '{cs}, emergency services are with you. Well done, you are down safely.',
    '{cs}, [emergency services are with you|the crews are with you]. [Well done|Nicely done], down safely.',
    '{cs}, [you are down safely|down safely], [emergency services are with you|crews with you now][, well flown|].',
    '{cs}, {un}, [well done|good work], [you are down|down and safe]. [Emergency services are alongside|Crews alongside].',
    '{cs}, [the fire crews are with you|rescue is with you], [well done|very well flown], you are down safely.',
    '{cs}, down safely[, nicely handled|]. [Emergency services with you|Crews are with you] now.',
  ],
  'c.ilsCleared': [
    '{cs}, {un}, {pos} from {field}, maintain {alt} until established on the localiser, cleared ILS approach runway {rw}.',
    '{cs}, {un}, {pos} from {field}, [maintain|descend to] {alt} until established, cleared ILS approach runway {rw}[.|, report established.]',
    '{cs}, [position|you are] {pos} from {field}. Maintain {alt} until established on the localiser, cleared ILS runway {rw}.',
    '{cs}, {un}, {pos} from {field}, cleared ILS approach runway {rw}, [maintain {alt} until established|{alt} until established][ on the localiser|].',
    '{cs}, {pos} from {field}, [cleared ILS approach|cleared for the ILS] runway {rw}, maintain {alt} until established.',
    '{cs}, {un}, [{pos} from {field}|{pos} out of {field}], maintain {alt} until established on the localiser, [cleared ILS approach runway {rw}|cleared ILS runway {rw}].',
    '{cs}, {un}, {pos} from {field}, [maintain {alt}|{alt}] until established, [cleared ILS approach|cleared for the ILS approach] runway {rw}.',
    '{cs}, {pos} from {field}, [cleared ILS runway {rw}|ILS runway {rw} cleared], maintain {alt} until established[, report established|].',
  ],
  'c.ilsVectors': [
    '{cs}, {un}, fly heading {hdg}, {verb} {alt}, vectors ILS approach runway {rw}.',
    '{cs}, {un}, [fly heading|turn onto heading] {hdg}, {verb} {alt}, [vectors ILS approach runway {rw}|vectors for the ILS runway {rw}].',
    '{cs}, heading {hdg}, {verb} {alt}, [vectors ILS runway {rw}|vectoring for ILS runway {rw}][, expect a short delay|].',
    '{cs}, {un}, [roger, |]vectors ILS runway {rw}, fly heading {hdg}, {verb} {alt}.',
    '{cs}, {un}, expect vectors ILS approach runway {rw}. Fly heading {hdg}, {verb} {alt}.',
    '{cs}, [vectors for the ILS|vectoring ILS] runway {rw}, heading {hdg}, {verb} {alt}[, report heading|].',
    '{cs}, {un}, [for the ILS runway {rw}, |for spacing, |]fly heading {hdg}, {verb} {alt}[, vectors ILS approach|, vectors for the ILS].',
    '{cs}, heading {hdg}, {verb} {alt}, [expect the ILS runway {rw}|vectors ILS approach runway {rw}][, report heading|].',
  ],
  'c.ilsDirect': [
    '{cs}, {un}, proceed direct {field}, heading {hdg}, descend and maintain {alt}. Report the field in sight.',
    '{cs}, {un}, [proceed direct|direct] {field}, heading {hdg}, descend [and maintain|to] {alt}. [Report the field in sight|Report field in sight].',
    '{cs}, direct {field}, heading {hdg}, [descend and maintain|descend] {alt}[, report field in sight|, call the field in sight].',
    '{cs}, {un}, heading {hdg} direct {field}, descend and maintain {alt}. Report the field in sight[ for the visual|].',
    '{cs}, [turn onto heading|fly heading] {hdg} for {field}, descend {alt}, report field in sight.',
    '{cs}, {un}, [roger, |]proceed direct {field} heading {hdg}, descend and maintain {alt}, report the field in sight.',
    '{cs}, {un}, direct {field}, [heading {hdg}|fly heading {hdg}], [descend {alt}|descend and maintain {alt}], report field in sight.',
  ],
  'c.visualCleared': [
    '{cs}, {un}, {where}. Cleared visual approach runway {rw}{handc}.',
    '{cs}, {un}, {where}, [cleared visual approach|cleared for the visual] runway {rw}{handc}.',
    '{cs}, {where}. [Cleared visual runway {rw}|Visual approach runway {rw} approved]{handc}.',
    '{cs}, {un}, [the field is|airport is] {where2}. Cleared visual approach runway {rw}{handc}.',
    '{cs}, {where}, cleared visual approach runway {rw}[, report final|]{handc}.',
    '{cs}, {un}, [roger, |]{where}. Cleared visual approach runway {rw}{handc}.',
    '{cs}, {un}, [the field is at|traffic is clear, field at] {where2}. [Cleared visual approach|Cleared for the visual] runway {rw}{handc}.',
    '{cs}, {where}[, report final|, report on final|]. Cleared visual approach runway {rw}{handc}.',
    '{cs}, {un}, {where}, [cleared visual runway {rw}|visual approach runway {rw} approved]{handc}.',
    '{cs}, {un}, {where}[, wind is calm|]. Cleared visual approach runway {rw}{handc}.',
  ],
  'c.intercept': [
    '{cs}, turn {lr} heading {hdg}, maintain {alt} until established on the localiser, cleared ILS approach runway {rw}.',
    '{cs}, turn {lr} heading {hdg}, [maintain {alt} until established|{alt} until established], cleared ILS approach runway {rw}.',
    '{cs}, {un}, turn {lr} heading {hdg} to intercept, maintain {alt} until established, cleared ILS runway {rw}.',
    '{cs}, turn {lr} heading {hdg}, [intercept the localiser|join the localiser], maintain {alt} until established, cleared ILS approach runway {rw}.',
    '{cs}, {un}, [six miles from the localiser, |closing the localiser, |]turn {lr} heading {hdg}, maintain {alt} until established, cleared ILS runway {rw}.',
    '{cs}, turn {lr} heading {hdg}, cleared ILS approach runway {rw}, maintain {alt} until established[ on the localiser|].',
    '{cs}, {un}, turn {lr} heading {hdg}, [maintain {alt} until established|{alt} until established on the localiser], [cleared ILS approach|cleared for the ILS] runway {rw}.',
    '{cs}, [now |]turn {lr} heading {hdg}, maintain {alt}, cleared ILS approach runway {rw}[, report established|].',
    '{cs}, {un}, [intercept heading|turn {lr} heading] {hdg}, maintain {alt} until established, cleared ILS runway {rw}[, report established|].',
  ],
  'c.vector': [
    '{cs}, turn {lr} heading {hdg}, vectors ILS runway {rw}.',
    '{cs}, turn {lr} heading {hdg}[, vectors ILS runway {rw}|, vectoring ILS runway {rw}].',
    '{cs}, {un}, turn {lr} heading {hdg}, [vectors for the ILS|for the ILS] runway {rw}.',
    '{cs}, [now |]turn {lr} heading {hdg}[, base leg|, downwind leg], vectors ILS runway {rw}.',
    '{cs}, {un}, [fly heading|turn {lr} onto heading] {hdg}, vectors ILS runway {rw}.',
    '{cs}, turn {lr} heading {hdg}, [expect the localiser shortly|vectors runway {rw} ILS].',
    '{cs}, turn {lr} heading {hdg}[, vectors ILS runway {rw}|, ILS runway {rw}][, report heading|].',
    '{cs}, {un}, [for spacing, |for the approach, |]turn {lr} heading {hdg}, vectors ILS runway {rw}.',
    '{cs}, [turn {lr}|{lr} turn] heading {hdg}[, vectors for the ILS runway {rw}|, ILS runway {rw}].',
  ],
  'c.established': [
    '{cs}, established on the localiser. Contact {field} Tower, {fqt}.',
    '{cs}, [established on the localiser|localiser established]. Contact {field} Tower, {fqt}[, good day|].',
    '{cs}, {un}, [you are established|established], contact {field} Tower {fqt}.',
    '{cs}, [localiser captured|on the localiser], contact {field} Tower, {fqt}[, so long|].',
    '{cs}, established. Contact {field} Tower, {fqt}[, they have you|].',
    '{cs}, {un}, established on the localiser, contact {field} Tower {fqt}[, good day|].',
    '{cs}, [established on the localiser|localiser captured], contact {field} Tower {fqt}[, good day|, so long|].',
    '{cs}, {un}, [I have you established|established], contact {field} Tower, {fqt}[, cheers|].',
  ],
  'c.reintercept': [
    '{cs}, you have gone through the localiser. Turn {lr} heading {hdg} to re-intercept.',
    '{cs}, [you have gone through the localiser|localiser overshoot]. Turn {lr} heading {hdg}[ to re-intercept|, re-intercept].',
    '{cs}, {un}, [you are through the localiser|you flew through the localiser], turn {lr} heading {hdg} to re-intercept.',
    '{cs}, [correct back|come back] to the localiser, turn {lr} heading {hdg} to re-intercept.',
    '{cs}, through the localiser. Turn {lr} heading {hdg}[, re-intercept and report established|, re-intercept].',
    '{cs}, {un}, [overshoot of the localiser|localiser overshoot], turn {lr} heading {hdg}, re-intercept.',
    '{cs}, {un}, [you have gone through the localiser|through the localiser], [turn {lr} heading {hdg}|turn {lr} now heading {hdg}], [re-intercept|to re-intercept].',
    '{cs}, [gone through the localiser|localiser overshoot], [turn {lr} heading {hdg}|heading {hdg}, turn {lr}], re-intercept and report established.',
  ],
  'c.tooClose': [
    '{cs}, too close for the approach. Fly heading {hdg}, climb and maintain {alt}, vectors for another go.',
    '{cs}, [too close for the approach|too high and close for the approach]. Fly heading {hdg}, climb and maintain {alt}[, vectors for another go|, I will bring you round].',
    '{cs}, {un}, [unable the approach from there|too close in], heading {hdg}, climb {alt}, vectors for another approach.',
    '{cs}, [break off the approach|discontinue the approach], fly heading {hdg}, climb and maintain {alt}, vectors for another go.',
    '{cs}, {un}, too close for the approach, [fly heading|turn heading] {hdg}, [climb and maintain|climb to] {alt}, vectors round again.',
    '{cs}, too close for that one. Heading {hdg}, climb and maintain {alt}[, we will try again|, vectors for another go].',
    '{cs}, {un}, [too close for the approach|too close in], [fly heading {hdg}|heading {hdg}], climb and maintain {alt}, [vectors for another go|vectors for another approach].',
  ],
  'c.readback': [
    '{cs}, please read back.',
    '{cs}, [please read back|read back please][ the instruction|].',
    '{cs}, [I need a readback|readback required], please.',
    '{cs}, {un}, read back [the instruction|my last|that instruction].',
    '{cs}, [did you copy?|confirm you copied.] Read back.',
    '{cs}, [no readback received|I did not get a readback], please read back.',
    '{cs}, read back [please|when able].',
    '{cs}, {un}, [please read back|readback please], [I did not hear you|I missed your readback][, over|].',
    '{cs}, [read back|readback] [please|required][, the instruction|].',
  ],
  'c.stopHold': [
    '{cs}, stop, hold position. You were told to hold short of runway {rw}, traffic on final.',
    '{cs}, stop[ immediately|], hold position. [You were told to hold short of runway {rw}|You were instructed to hold short of runway {rw}], traffic on final.',
    '{cs}, {un}, hold position! [Traffic on final|An arrival on short final]. You were cleared to hold short of runway {rw}.',
    '{cs}, stop, stop, hold position. [Traffic on final for runway {rw}|An aircraft is on final for runway {rw}], you were told to hold short.',
    '{cs}, hold position, [traffic on final|landing traffic]. Your clearance was to hold short of runway {rw}.',
    '{cs}, {un}, stop where you are, hold position. Hold short of runway {rw} was the instruction[, traffic on final|].',
    '{cs}, {un}, [stop immediately|stop now], hold position. [Traffic on final|Landing traffic on final], you were told to hold short of runway {rw}.',
    '{cs}, hold position, hold position. You were told to hold short of runway {rw}[, traffic on final|, landing traffic].',
    '{cs}, {un}, hold position, [you were told to hold short of runway {rw}|the instruction was hold short of runway {rw}], traffic on final[, stay where you are|].',
  ],
  'c.holdShort': [
    '{cs}, {un}, hold short runway {rw}{who}.',
    '{cs}, {un}, hold short runway {rw}{who}[, I will call you|].',
    '{cs}, hold short of runway {rw}{who}[.|, expect a short delay.]',
    '{cs}, {un}, [stop at the holding point, |]hold short runway {rw}{who}.',
    '{cs}, hold short runway {rw}{who}[, number one for departure|, you are next].',
    '{cs}, {un}, [standby, |]hold short of runway {rw}{who}.',
    '{cs}, hold short runway {rw}{who}[, one minute|, it will not be long].',
    '{cs}, {un}, hold short runway {rw}{who}[, report ready|, expect departure shortly|, I will call you].',
    '{cs}, [not yet, |wait please, |]hold short of runway {rw}{who}[.|, number one.]',
    '{cs}, {un}, [stop at the holding point and |please |]hold short of runway {rw}{who}[, number one|].',
  ],
  'c.lineup': [
    '{cs}, {un}, runway {rw}, line up and wait.',
    '{cs}, {un}, runway {rw}, line up and wait[, departure in one minute|, expect immediate take-off|].',
    '{cs}, runway {rw}, line up and wait[.|, report lined up.]',
    '{cs}, {un}, [after the landing traffic, |]runway {rw}, line up and wait.',
    '{cs}, [line up and wait|line up and wait please] runway {rw}.',
    '{cs}, {un}, runway {rw}, line up and wait, [be ready for immediate departure|expect immediate departure].',
    '{cs}, runway {rw}, line up and wait[, landing traffic has vacated|].',
    '{cs}, {un}, [behind the landing traffic, |when ready, |]runway {rw}, line up and wait[, be ready|].',
    '{cs}, runway {rw}, line up and wait[, departure shortly|, I will have your clearance shortly|, expect immediate departure].',
    '{cs}, {un}, [you are number one, |]runway {rw}, line up and wait[, departure in two minutes|].',
  ],
  'c.takeoff': [
    '{cs}, {un}{windc}, runway {rw}, cleared for take-off.',
    '{cs}, {un}, runway {rw}, cleared for take-off{windc}[.|, good day.]',
    '{cs}, runway {rw}{windc}, cleared for take-off[.|, no delay.]',
    '{cs}, {un}{windc}, runway {rw} cleared for take-off[.|. Report airborne.]',
    '{cs}, [traffic is clear, |no traffic, |]runway {rw}, cleared for take-off{windc}.',
    '{cs}, {un}, [after departure climb straight ahead|after departure fly runway heading], runway {rw}, cleared for take-off{windc}.',
    '{cs}, cleared for take-off runway {rw}{windc}[, safe flight|].',
    '{cs}, {un}, runway {rw}{windc}, [you are cleared for take-off|cleared for take-off, report airborne|cleared for take-off, no delay].',
    '{cs}, [runway is yours, |nothing behind you, |]runway {rw}{windc}, cleared for take-off.',
    '{cs}, {un}, cleared for take-off runway {rw}{windc}[.|, good day.]',
  ],
  'c.handoff': [
    '{cs}, contact {nm}, {fq}. Good day.',
    '{cs}, contact {nm}[ on|,] {fq}[. Good day.|.|. So long.]',
    '{cs}, [frequency change, |]contact {nm}, {fq}[, good day|].',
    '{cs}, contact {nm} {fq}[, cheers|, so long].',
    '{cs}, {un}, contact {nm}, {fq}[, good day|].',
    '{cs}, [for further service |for onward clearance |]contact {nm}, {fq}.',
    '{cs}, {un}, [when ready |now |]contact {nm}, {fq}[, good day|, so long|].',
    '{cs}, contact {nm}, {fq}, [they have you|they are expecting you].',
  ],
  'c.departure': [
    '{cs}, {un}, radar contact{climbc}. Report your intentions.',
    '{cs}, {un}, [radar contact|identified]{climbc}. [Report your intentions|Say intentions].',
    '{cs}, [radar contact|identified] [passing through|climbing out]{climbc}. Report intentions.',
    '{cs}, {un}, [good day, |hello, |]radar contact{climbc}, report intentions.',
    '{cs}, {un}, identified{climbc}[, no reported traffic|]. Say intentions.',
    '{cs}, radar contact{climbc}. [What are your intentions?|Report intentions when able.]',
    '{cs}, {un}, [radar contact|identified]{climbc}[, report intentions|, say intentions when able|, what are your intentions].',
    '{cs}, [hello, |good day, |]radar contact{climbc}[, say intentions|, report intentions].',
  ],
  'c.towerContact': [
    '{cs}, contact {field} Tower, {fqt}.',
    '{cs}, contact {field} Tower, {fqt}[, good day|, so long].',
    '{cs}, [for landing |for your arrival |]contact {field} Tower, {fqt}.',
    '{cs}, {un}, contact {field} Tower {fqt}[, good day|].',
    '{cs}, contact {field} Tower now, {fqt}.',
    '{cs}, [frequency change, |]contact {field} Tower, {fqt}[, they are expecting you|].',
    '{cs}, {un}, contact {field} Tower[ for landing|], {fqt}[, good day|, cheers|].',
    '{cs}, contact {field} Tower {fqt}[, they have you in sight|, so long|, report on final].',
  ],
  'c.sequence': [
    '{cs}, number {n}, follow the {type} on final, {lcs}. Continue approach.',
    '{cs}, number {n}, [follow the {type} on final|traffic to follow is a {type} on final], {lcs}. Continue approach.',
    '{cs}, {un}, number {n}, [follow the {type}|behind the {type}], {lcs}, on final. Continue.',
    '{cs}, you are number {n}, [follow the {type} on final|following a {type}], {lcs}. [Continue approach|Continue].',
    '{cs}, number {n}, traffic to follow, {lcs}, a {type} on final. Continue approach[, report it in sight|].',
    '{cs}, {un}, [continue approach, |]number {n} behind the {type}, {lcs}[, report traffic in sight|].',
    '{cs}, number {n}, [you are behind a {type}|follow a {type} on final], {lcs}[, report traffic in sight|, continue approach].',
    '{cs}, {un}, number {n}, {lcs}, a {type}, [is ahead of you on final|is on final ahead], continue approach.',
  ],
  'c.speed': [
    '{cs}, reduce speed to {v} knots, traffic ahead.',
    '{cs}, reduce speed {v} knots[, traffic ahead|, for spacing].',
    '{cs}, {un}, [speed {v} knots|reduce to {v} knots], traffic ahead.',
    '{cs}, [for spacing, |traffic ahead, |]reduce speed to {v} knots.',
    '{cs}, reduce {v} knots, [traffic ahead on final|you are catching the traffic ahead].',
    '{cs}, {un}, [slow down|reduce] to {v} knots[, traffic ahead|, thanks].',
    '{cs}, reduce speed to {v} knots[, I will tell you when to resume|].',
    '{cs}, {un}, reduce speed to {v} knots[, for the traffic ahead|, traffic ahead|, until four miles].',
    '{cs}, [please |]reduce speed to {v} knots[, traffic ahead|, number two|, for spacing on final].',
  ],
  'c.goaroundTower': [
    '{cs}, go around, traffic on the runway. Fly runway heading, climb and maintain {alt}.',
    '{cs}, go around[, I say again, go around|]. Traffic on the runway. Fly runway heading, climb and maintain {alt}.',
    '{cs}, {un}, go around, [runway occupied|traffic on the runway]. [Fly runway heading|Runway heading], climb [and maintain|to] {alt}.',
    '{cs}, go around, go around, [traffic on the runway|runway not clear]. Climb and maintain {alt}, fly runway heading.',
    '{cs}, {un}, [go around immediately|go around now], traffic on the runway, fly runway heading, climb and maintain {alt}.',
    '{cs}, go around, [an aircraft is on the runway|traffic still on the runway]. Runway heading, climb and maintain {alt}[, expect another approach|].',
    '{cs}, {un}, go around, traffic on the runway, [fly runway heading, climb and maintain {alt}|climb and maintain {alt}, runway heading].',
  ],
  'c.traffic': [
    '{cs}, traffic, {clk} o\'clock, {mi} {miles}, {tcs}, a {type}, {rel}{trend}.',
    '{cs}, traffic {clk} o\'clock, {mi} {miles}, a {type}, {tcs}, {rel}{trend}[, report in sight|].',
    '{cs}, {un}, traffic information, {clk} o\'clock, {mi} {miles}, {tcs}, {type}, {rel}{trend}.',
    '{cs}, [traffic alert, |caution, traffic, |]{clk} o\'clock {mi} {miles}, {tcs}, a {type}, {rel}{trend}.',
    '{cs}, [you have traffic|traffic for you] at {clk} o\'clock, {mi} {miles}, {rel}{trend}, a {type}, {tcs}.',
    '{cs}, traffic {clk} o\'clock, {mi} {miles}, {rel}{trend}, {tcs}, type {type}[, report traffic in sight|].',
    '{cs}, {un}, traffic {clk} o\'clock, {mi} {miles}, {tcs}, a {type}, {rel}{trend}[, report in sight|].',
    '{cs}, [traffic|caution traffic], {clk} o\'clock, {mi} {miles}, {rel}{trend}, {tcs}[, a {type}|, type {type}].',
    '{cs}, traffic information, {clk} o\'clock, {mi} {miles}, {rel}{trend}, [a {type}, {tcs}|{tcs}, a {type}][, report in sight|].',
  ],
  'c.check': [
    '{cs}, {what}.',
    '{cs}, [check, |confirm, |]{what}.',
    '{cs}, {un}, {what}.',
    '{cs}, {what}[, please|, thank you].',
    '{cs}, [I show you off, |you appear off, |]{what}.',
    '{cs}, {un}, [reminder, |]{what}.',
    '{cs}, {what}[, when able|].',
    '{cs}, {un}, [check, |please, |]{what}[.|, thank you.]',
    '{cs}, [confirm, |reminder, |]{what}[, please|].',
    '{cs}, {un}, [please |]{what}[, thanks|].',
  ],

  /* ---------------- disasters (features/atc-disasters.js) ---------------- */
  'x.all': [
    'All stations, {un}, {hazard} {nearby}. All airborne traffic leave the area{awayc}. All ground traffic hold position, departures are suspended.',
    'Attention all aircraft, {un}. {hazardC} {nearby}. Airborne aircraft[, divert or hold well clear|, hold well clear or divert]{awayc}. Aircraft on the ground, hold position. No departures.',
    'All aircraft, {un}, [emergency broadcast|safety alert]: {hazard} {nearby}. [All departures stopped|Departures stopped], ground traffic hold position. Airborne traffic[, leave the area|, vacate the area]{awayc}.',
    'All stations, all stations, {un}. {hazardC} {nearby}. [Ground stop in effect|The field is closed to departures], hold position on the ground. [Airborne traffic remain clear|Everyone airborne stay clear]{awayc}.',
    'Attention all traffic, {un}, {hazard} {nearby}. If airborne, [leave the area|turn away and leave the area]{awayc} [or divert|or hold clear]. If on the ground, [stay where you are|hold your position]. Departures suspended.',
    'All aircraft, {un}. Due to {hazard} {nearby}, [the airport is closed|operations are suspended]. [Aircraft in the air|Airborne aircraft], leave the area{awayc}. [Aircraft on the ground|Ground traffic], hold position.',
  ],
  'x.youAir': [
    '{cs}, {un}, {hazard} {nearby}. Turn {lr} heading {hdg}, leave the area{awayc}. Divert to {divert} or hold clear.',
    '{cs}, {un}, [for your safety, |immediately, |]turn {lr} heading {hdg}{awayc}. {hazardC} {nearby}. [Divert to {divert}|Hold well clear or divert to {divert}].',
    '{cs}, [leave the area now|vacate the area now], heading {hdg}{awayc}. [Expect diversion to {divert}|Divert to {divert} if able]. {hazardC} {nearby}.',
    '{cs}, {un}, [I need you out of here|get clear of the area], turn {lr} heading {hdg}{awayc}. [Hold clear|Remain clear] until advised, [or divert to {divert}|or proceed to {divert}].',
    '{cs}, {un}, safety alert, {hazard} {nearby}. Fly heading {hdg}{awayc}, [climb if able|maintain a safe altitude], divert to {divert} or hold clear.',
    '{cs}, turn {lr} immediately heading {hdg}, leave the area{awayc}. {hazardC} {nearby}. [Diversion to {divert} approved|You are cleared to divert to {divert}].',
  ],
  'x.youGround': [
    '{cs}, {un}, {hazard} {nearby}. Hold position. Departures are suspended.',
    '{cs}, {un}, [stop where you are|hold your position]. {hazardC} {nearby}, [all departures are stopped|no departures].',
    '{cs}, hold position[, shut down if able|]. {hazardC} {nearby}, [departures suspended until further notice|ground stop until further notice].',
    '{cs}, {un}, [ground stop|departures suspended], {hazard} {nearby}. [Remain where you are|Hold position] until advised.',
    '{cs}, {un}, [do not taxi|stay put], hold position. {hazardC} {nearby}. [I will call you when it is safe|Expect further instructions].',
    '{cs}, hold position, [the field is closed for departures|no departures for now]. {hazardC} {nearby}[, shelter in place|, stay with the aircraft].',
  ],
  'x.youGo': [
    '{cs}, {un}, {hazard} {nearby}. You are the only departure, [runway {rw}, cleared for immediate take-off|cleared for immediate take-off runway {rw}]. Leave the area{awayc}.',
    '{cs}, {un}, all other traffic holding. [Runway {rw}|Any runway, runway {rw}], cleared for immediate take-off, [get out of here|leave the area]{awayc}.',
    '{cs}, {hazardC} {nearby}. [No delay|Without delay], runway {rw}, cleared for immediate take-off. Everyone else is holding.',
    '{cs}, {un}, priority departure, runway {rw}, cleared for immediate take-off[, no delay|]. Leave the area{awayc}.',
    '{cs}, [you have priority|you are first out], runway {rw}, cleared for immediate take-off. {hazardC} {nearby}.',
    '{cs}, {un}, ground traffic holding for you, runway {rw}, cleared for immediate take-off, [turn away after departure|leave the area after departure]{awayc}.',
    '{cs}, {un}, [all traffic is holding, |everyone else is holding, |]runway {rw}, cleared for immediate take-off, [leave the area|turn away after departure]{awayc}.',
  ],
  'x.remind': [
    '{cs}, {un}, I say again, {hazard} {nearby}. {doNow}',
    '{cs}, [reminder|I say again], {doNow} {hazardC} {nearby}.',
    '{cs}, {un}, [confirm you copied|did you copy?] {doNow}',
    '{cs}, {un}, [still|reminder,] {hazard} {nearby}. {doNow}',
    '{cs}, {doNow} [The area is not safe|It is not safe there]. {hazardC} {nearby}.',
    '{cs}, {un}, [urgent, |immediately, |]{doNow}',
    '{cs}, {un}, [I say again, |again, |]{doNow} {hazardC} {nearby}.',
    '{cs}, [this is urgent|urgent], {doNow}',
    '{cs}, [confirm, |I say again, |]{doNow} [Acknowledge|Read back].',
  ],
  'x.resume': [
    'All stations, {un}, the {hazard} has passed. Normal operations resume. Departures may resume, expect delays.',
    'All aircraft, {un}. [The {hazard} is over|The {hazard} has cleared], [operations resume|the airport is open again]. [Expect delays|Expect some delay].',
    'Attention all traffic, {un}, the {hazard} [has passed|is over]. [Ground stop lifted|Departures resume], airborne traffic [rejoin|return] as instructed.',
    'All stations, {un}. [Operations resume|Normal operations resume], the {hazard} [has ended|is clear of the area]. [Report for clearance|Call for clearance] as normal.',
    'All aircraft, {un}, [all clear|the all clear], the {hazard} has passed. [Departures released|Departures may resume]. [Thank you for your patience|Thanks for holding].',
    'All stations, {un}, the {hazard} [is no longer a threat|has moved away]. [Field open|The field is open], normal operations resume[, expect delays|].',
  ],
  /* ---------------- the aborts and the ATIS (2026-12-01) ---------------- */
  'c.rto': [
    '{cs}, {un}, roger, stop, hold position.',
    '{cs}, [roger, |copy, |]stop, hold position[.|, all traffic holding.]',
    '{cs}, {un}, [stop, stop|stop immediately], hold position[.|, report when stopped.]',
    '{cs}, [roger the abort|copy the rejected take-off], stop, hold position[.|. Emergency services available.]',
    '{cs}, {un}, [take-off cancelled|take-off clearance cancelled], stop, hold position.',
    '{cs}, hold position, [say when stopped|report stopped|call me when stopped].',
  ],
  'c.rtoTaxi': [
    '{cs}, {un}, when able, vacate the runway and taxi back to the holding point runway {rw}. Report ready for departure.',
    '{cs}, [when able|at your convenience], vacate the runway, [taxi back to|back-track to] the holding point runway {rw}[. Report ready.|. Report ready for departure.]',
    '{cs}, {un}, [vacate when able|vacate at the next turn-off], taxi to the holding point runway {rw}[, report ready|, call when ready].',
    '{cs}, [no rush, |take your time, |]vacate the runway, taxi back to the holding point runway {rw}. Report ready for departure.',
    '{cs}, {un}, [do you need assistance|say if you need assistance]? When able, vacate and taxi back to the holding point runway {rw}.',
    '{cs}, [roger, |]vacate the runway when able, holding point runway {rw}[, report ready|].',
  ],
  'c.rtoAirborne': [
    '{cs}, {un}, you are airborne. Say intentions.',
    '{cs}, [you are already airborne|you are off the ground], [say intentions|say your intentions][.|, I have the runway for you.]',
    '{cs}, {un}, [confirm airborne|you are showing airborne], [state intentions|say intentions].',
    '{cs}, [airborne already, |]say intentions[, do you want to return|, return for landing available].',
    '{cs}, {un}, [too late for that|you have rotated], [say intentions|report intentions][.|, the runway is yours if you need it.]',
  ],
  'c.missedContact': [
    '{cs}, contact {nm}, {fq}, for another approach.',
    '{cs}, contact {nm}[ on|,] {fq}[, for another approach| for vectors| for re-sequencing].',
    '{cs}, [after the go around |on the climb |]contact {nm}, {fq}[, they will bring you round.|, for vectors back in.]',
    '{cs}, {un}, contact {nm}, {fq}, [for another approach|for vectors back in].',
    '{cs}, [frequency change, |]contact {nm} {fq}[, expect vectors|, expect another ILS].',
    '{cs}, [go around acknowledged, |missed approach, |]contact {nm}, {fq}[, for vectors|, for another approach].',
  ],
  'c.missedCircuit': [
    '{cs}, after the climb, make right traffic runway {rw}, report downwind for another approach.',
    '{cs}, [after the climb|once level], [make right traffic|join right downwind] runway {rw}[, report downwind|, report downwind for another approach].',
    '{cs}, {un}, [right traffic|right-hand circuit] runway {rw}, [report downwind|call downwind][.|, number one.]',
    '{cs}, [climb to circuit height, |]join the circuit right-hand runway {rw}[, report downwind|, call me downwind].',
    '{cs}, {un}, [you are number one|nothing ahead of you], right traffic runway {rw}, report downwind.',
  ],
  'c.missedRadar': [
    '{cs}, {un}, radar contact. Vectors for another ILS approach runway {rw}.',
    '{cs}, {un}, [identified|radar contact], [vectors for the ILS|vectors for another ILS] runway {rw}[.|, expect a short delay.]',
    '{cs}, [radar contact, |]expect vectors [for another ILS|for the ILS] runway {rw}[.|, number one.|, number two.]',
    '{cs}, {un}, [welcome back|got you], radar contact, vectors ILS runway {rw}.',
    '{cs}, {un}, radar contact[ on the climb|], [expect the ILS|vectors for the ILS] runway {rw}.',
  ],
  'c.cancelHold': [
    '{cs}, {un}, roger, approach cancelled. Hold over {field}, maintain {alt}, right-hand turns. Expect further clearance in five minutes, traffic in the sequence.',
    '{cs}, [roger, |copy, |]approach cancelled, hold over {field} at {alt}[, right-hand turns|, standard turns], [expect further clearance in five minutes|expect onward clearance in five minutes].',
    '{cs}, {un}, approach cancelled, [proceed to|enter] the hold over {field}, maintain {alt}[, traffic in the sequence|, number three for the approach].',
    '{cs}, [roger, |]hold over {field}, maintain {alt}, right turns[. Expect further clearance in five minutes.|. I will call you back.]',
    '{cs}, {un}, [copy the cancel|cancelling your approach], hold over {field} at {alt}, [expect further clearance in five minutes|delay five minutes].',
  ],
  'c.cancelVectors': [
    '{cs}, {un}, roger, approach cancelled. Fly heading {hdg}, maintain {alt}. Report ready for another approach.',
    '{cs}, [roger, |copy, |]approach cancelled, fly heading {hdg}, maintain {alt}[. Report ready for another approach.|. Call when ready.]',
    '{cs}, {un}, approach cancelled, [continue heading|fly heading] {hdg}, [maintain|climb and maintain] {alt}.',
    '{cs}, [roger, |]fly heading {hdg}, maintain {alt}[, vectors for another approach|, I will bring you round|, report ready].',
    '{cs}, {un}, [copy the cancel|no problem], heading {hdg}, {alt}[, report ready for another go|, call me when ready].',
  ],
  'c.cancelRejoin': [
    '{cs}, {un}, roger, approach cancelled. Own navigation, rejoin at your discretion, and call me when you want the approach.',
    '{cs}, [roger, |copy, |]approach cancelled[, own navigation|, resume own navigation], [call me when you want the approach|report when ready for an approach].',
    '{cs}, {un}, approach cancelled, [rejoin at your discretion|rejoin when ready][.|, the runway is yours when you want it.]',
    '{cs}, [no problem, |that is fine, |]approach cancelled, [own navigation|maintain VFR], [call for the approach|call me for the approach].',
    '{cs}, {un}, [copy the cancel|cancelling the approach], [rejoin when you like|rejoin at your discretion][, report inbound|, call inbound].',
  ],
  'c.cancelGround': [
    '{cs}, {un}, roger.',
    '{cs}, [roger|copy|understood][.|, standing by.|, call when ready.]',
    '{cs}, {un}, [copy that|noted][.|, hold your position.|, call when ready.]',
    '{cs}, [roger, |]nothing to cancel on the ground[.|, call when ready.]',
    '{cs}, {un}, [roger, |]standing by[.|, say intentions.|, call when ready.]',
    '{cs}, {un}, [understood|no problem], [say intentions|call when ready].',
  ],
  'c.holdOut': [
    '{cs}, {un}, the traffic is in. Leave the hold, request the ILS or a visual approach when ready.',
    '{cs}, [the traffic is in|the sequence is clear], [leave the hold|exit the hold][, request your approach when ready|, call for the approach].',
    '{cs}, {un}, [you are number one|nothing ahead now], [leave the hold|out of the hold], [request the ILS or a visual|request your approach].',
    '{cs}, [thanks for holding, |sorry for the wait, |]leave the hold, [request the approach when ready|call for the approach when ready].',
    '{cs}, {un}, [hold cancelled|exit the hold], [the traffic is in|traffic has landed], request the approach[ when ready|].',
  ],
  'c.atisAsk': [
    '{cs}, do you have information {letter}?',
    '{cs}, [confirm you have|do you have] information {letter}?',
    '{cs}, {un}, [do you have|confirm] information {letter}?',
    '{cs}, information {letter} is current, [confirm you have it|do you have it]?',
    '{cs}, {un}, information {letter} is current[, confirm you have it|, do you have it]?',
    '{cs}, [can you check you have|have you got|have you copied] information {letter}?',
    '{cs}, {un}, [current ATIS is|the ATIS is] information {letter}, [confirm you have it|do you have it]?',
    '{cs}, [before we go on, |one thing, |]do you have [information|the ATIS,] {letter}?',
  ],
  'c.atisHave': [
    '{cs}, {un}, roger, information {letter} is current.',
    '{cs}, [roger|copy|thank you], information {letter}[ is current| current|].',
    '{cs}, {un}, [information {letter} is correct|{letter} is current][.|, thank you.]',
    '{cs}, [roger, |]information {letter}[, thanks|, correct|, that is current].',
    '{cs}, {un}, [copy|roger] {letter}[, current|, thank you|].',
  ],
};

/** A pleasantry the small fields' controllers add now and then (never to an urgent line). */
export const CHATTER = [
  'Lovely day for it.', 'Enjoy the view.', 'Nice to hear you again.', 'Have a good one.', 'Mind the gulls.',
  'Kettle is on if you stop by.', 'Quiet one today.', 'Good flying.',
];

/** Keys whose lines are urgent: no pleasantry, ever. */
const URGENT = /^(d\.crash|d\.lowalt|d\.td\.offRunway|d\.wx\.stormy|c\.mayday|c\.panpan|c\.emgGround|c\.stopHold|c\.goaroundTower|c\.rto$|x\.)/;

/* ---------------- expansion ---------------- */

/** Every string a template can be, its [a|b] choices taken every way (nested groups are not used). */
export function expand(t) {
  const m = /\[([^[\]]*)\]/.exec(t);
  if (!m) return [t];
  const out = [];
  for (const alt of m[1].split('|')) {
    for (const rest of expand(t.slice(0, m.index) + alt + t.slice(m.index + m[0].length))) out.push(rest);
  }
  return out;
}

const CACHE = new Map();
/** A key's expanded variants, longest last (the order the personas pick from). */
export function variants(key) {
  if (CACHE.has(key)) return CACHE.get(key);
  const list = BANK[key];
  if (!list) return null;
  const seen = new Set();
  for (const t of list) for (const e of expand(t)) seen.add(e.replace(/\s+/g, ' ').trim());
  const out = [...seen].sort((a, b) => a.length - b.length);
  CACHE.set(key, out);
  return out;
}

/** The slots a template needs. */
export function slotsOf(t) {
  return [...t.matchAll(/\{([a-zA-Z0-9]+)\}/g)].map((m) => m[1]);
}

/** Fill a template; null if a slot it needs is missing. */
export function fill(t, slots) {
  let missing = false;
  const s = t.replace(/\{([a-zA-Z0-9]+)\}/g, (_, k) => {
    const v = slots[k];
    if (v === undefined || v === null || (v === '' && !OPTIONAL.has(k))) {
      missing = true;
      return '';
    }
    return String(v);
  });
  if (missing) return null;
  // A capital after a full stop, and no doubled punctuation from an empty slot.
  return s.replace(/\s+([,.])/g, '$1').replace(/,\s*,/g, ',').replace(/\.\s*\./g, '.').replace(/([.!?]\s+)([a-z])/g, (_, p, c) => p + c.toUpperCase()).replace(/^([a-z])/, (c) => c.toUpperCase());
}

/** Slots that may be empty strings (they carry their own leading comma when they have a value). */
const OPTIONAL = new Set(['windc', 'face', 'who', 'tg', 'climbc', 'handc', 'awayc', 'trend']);

/* ---------------- the persona ---------------- */

/**
 * Who is on the frequency: 'terse' at a military field, 'chatty' at a small
 * one (a short runway, a strip), 'standard' anywhere else.
 */
export function personaFor({ military = false, name = '', runwayM = 2000 } = {}) {
  if (military || /\b(base|air station|naval|airbase|range)\b/i.test(String(name))) return 'terse';
  if (runwayM > 0 && runwayM < 1600) return 'chatty';
  return 'standard';
}

/* ---------------- the picker ---------------- */

/**
 * A picker with its own memory: vary(key, fallback, slots, persona) → the line.
 * `rand` is injectable for the tests.
 */
export function makeVary({ rand = Math.random } = {}) {
  const lastByKey = new Map();
  let lastText = '';
  function vary(key, fallback, slots = {}, persona = 'standard') {
    const all = variants(key);
    if (!all || !all.length) return remember(fallback);
    const filled = [];
    for (let i = 0; i < all.length; i++) {
      const t = fill(all[i], slots);
      if (t) filled.push(t);
    }
    if (!filled.length) return remember(fallback);
    // The personas: the shorter or the longer 60% (all of them when there are few).
    let pool = filled;
    if (filled.length >= 8 && persona !== 'standard') {
      const n = Math.ceil(filled.length * 0.6);
      pool = persona === 'terse' ? filled.slice(0, n) : filled.slice(filled.length - n);
    }
    const prev = lastByKey.get(key);
    let pick = null;
    for (let tries = 0; tries < 12 && !pick; tries++) {
      const c = pool[Math.floor(rand() * pool.length)];
      if (c !== prev && c !== lastText) pick = c;
    }
    if (!pick) pick = pool.find((c) => c !== prev && c !== lastText) || filled.find((c) => c !== prev && c !== lastText) || pool[0];
    lastByKey.set(key, pick);
    if (persona === 'chatty' && !URGENT.test(key) && rand() < 0.3) {
      const extra = CHATTER[Math.floor(rand() * CHATTER.length)];
      return remember(`${pick} ${extra}`, pick);
    }
    return remember(pick);
  }
  function remember(text, base = text) {
    lastText = base;
    return text;
  }
  vary.reset = () => {
    lastByKey.clear();
    lastText = '';
  };
  return vary;
}

/* ---------------- what other code listens for ---------------- */

/** The words a line is parsed for elsewhere (atc-controller.js heard(), features/atc-plus.js). */
export function parseSignature(text) {
  const t = String(text);
  return [
    /cleared for (?:immediate )?take-off/i.test(t) ? 'T' : '',
    /cleared to land/i.test(t) ? 'L' : '',
    /hold short/i.test(t) ? 'H' : '',
    /line up (?:runway [a-z ]+ )?and wait/i.test(t) ? 'U' : '',
    /contact ([A-Z][A-Za-z]*(?: [A-Z][A-Za-z]*)?) (Tower|Approach|Departure|Centre|Ground)/.test(t) ? 'C' : '',
  ].join('');
}

