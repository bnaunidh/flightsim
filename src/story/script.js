/**
 * SIGNAL ZERO — the script.
 *
 * Every spoken line in the story lives here, by id, so the text lint
 * (tests/features/story.mjs), the per-chapter line budget and any future
 * translation all work on one file. The chapter modules refer to lines by id
 * and never carry text of their own.
 *
 * Voice is text and subtitles only (the project's no-TTS rule): a line is
 * shown in the dialogue box with a portrait and a coloured name tag, and the
 * radio ones also go out as the game's own formant chatter, which is the
 * acoustic shape of speech without words.
 *
 * Writing rules (story-bible.md §10, enforced by the lint):
 *   - most lines are 14 words or fewer, and a chapter has 40 lines or fewer;
 *   - no "epic" or "awesome" in dialogue, no exclamation spam;
 *   - humour comes from character, never from mocking the player;
 *   - RANGE CONTROL speaks in capitals, with no contractions;
 *   - no real country, person, brand or politics.
 */

/**
 * The cast. `colour` is the name tag; `voice` is which of the radio's
 * formant voices carries the line (audio/atc.js VOICES); `radio` false means
 * the line is spoken in the room (a cutscene), not over the air.
 *
 * Portraits are painted in code from `look` (story/portraits.js).
 */
export const CAST = {
  lark: {
    name: 'Lark',
    role: 'you · Harbourlight Charter',
    colour: '#eaf1fb',
    voice: 'instructor',
    // The player's face is never shown: a helmet and a visor.
    look: { kind: 'helmet', skin: '#c9a27e', visor: '#2a4b74', suit: '#2d3e55' },
    firstSeen: 1,
  },
  mara: {
    name: 'Mara Voss',
    role: 'Harbourlight Charter',
    colour: '#ffbf47',
    voice: 'ground',
    look: { kind: 'bust', skin: '#d7b08c', hair: '#c9c9c4', hairStyle: 'short', jacket: '#5a4632', shirt: '#7a8a7a', accessory: 'lanyard' },
    firstSeen: 1,
  },
  cole: {
    name: 'Cole Bannerman',
    role: 'freelance · will fly anything',
    colour: '#ff6a5c',
    voice: 'traffic',
    look: { kind: 'bust', skin: '#b98662', hair: '#2b2118', hairStyle: 'messy', jacket: '#7a2d26', shirt: '#e6d9b8', accessory: 'aviators' },
    firstSeen: 1,
  },
  priya: {
    name: 'Priya Castellano',
    role: 'The Islander · reporter',
    colour: '#3fd1c0',
    voice: 'approach',
    look: { kind: 'bust', skin: '#9c6a46', hair: '#1a1410', hairStyle: 'long', jacket: '#1f5a5a', shirt: '#f0ece0', accessory: 'press' },
    firstSeen: 2,
  },
  theo: {
    name: 'Theo Lindqvist',
    role: 'engineer · Thornefield Dynamics',
    colour: '#7ee07e',
    voice: 'instructor',
    look: { kind: 'bust', skin: '#e9c9a8', hair: '#b58b4a', hairStyle: 'curly', jacket: '#3c4a3c', shirt: '#c8d0c0', accessory: 'tablet' },
    firstSeen: 7,
  },
  alvarez: {
    name: 'Col. Marcus Alvarez',
    role: 'Guardian Lead · Ironhead Air Base',
    colour: '#7faadf',
    voice: 'tower',
    look: { kind: 'bust', skin: '#a9774f', hair: '#2d2a28', hairStyle: 'crop', jacket: '#3a4a3a', shirt: '#2a3426', accessory: 'kneeboard' },
    firstSeen: 6,
  },
  esi: {
    name: 'Chief Esi Dumas',
    role: 'Coast Guard',
    colour: '#ff9d3d',
    voice: 'approach',
    look: { kind: 'bust', skin: '#5c3a26', hair: '#141010', hairStyle: 'braids', jacket: '#d9542a', shirt: '#2a3a52', accessory: 'binoculars' },
    firstSeen: 4,
  },
  teague: {
    name: 'Simon Teague',
    role: 'CEO · Thornefield Dynamics',
    colour: '#a7b0bf',
    voice: 'ground',
    look: { kind: 'bust', skin: '#e2c4a6', hair: '#8c8c90', hairStyle: 'side', jacket: '#2c3140', shirt: '#eef0f4', accessory: 'tie' },
    firstSeen: 5,
  },
  president: {
    name: 'The President',
    role: '',
    colour: '#ffffff',
    voice: 'tower',
    look: { kind: 'bust', skin: '#c89a78', hair: '#5a5652', hairStyle: 'side', jacket: '#4a4440', shirt: '#f4f1ea', accessory: 'coat' },
    firstSeen: 8,
  },
  nadia: {
    name: 'Nadia',
    role: 'Kestrel Tower',
    colour: '#c9a6ff',
    voice: 'tower',
    look: { kind: 'bust', skin: '#efcfb0', hair: '#4a2c20', hairStyle: 'bun', jacket: '#2d3e55', shirt: '#dfe6f2', accessory: 'headset' },
    firstSeen: 1,
  },
  observatory: {
    name: 'Condor Observatory',
    role: 'the night watch',
    colour: '#9fd3ff',
    voice: 'village',
    look: { kind: 'bust', skin: '#d8b596', hair: '#6a5a50', hairStyle: 'crop', jacket: '#3b3f55', shirt: '#9fa8bf', accessory: 'headset' },
    firstSeen: 1,
  },
  range: {
    name: 'RANGE CONTROL',
    role: 'unknown frequency',
    colour: '#ff4d4d',
    voice: 'ground',
    look: { kind: 'screen' },
    firstSeen: 3,
  },
  /* Chapter 3: the dry voice of Aurora Field's approach controller. */
  aurora: {
    name: 'Aurora Approach',
    role: 'Aurora Field · radar',
    colour: '#8fb8ff',
    voice: 'approach',
    look: { kind: 'bust', skin: '#f0d2b6', hair: '#9a7a5a', hairStyle: 'short', jacket: '#2a3f5c', shirt: '#e8eef6', accessory: 'headset' },
    firstSeen: 3,
  },
  /* Chapter 2's voices on the ridge. */
  lookout: {
    name: 'Long Scarp Lookout',
    role: 'fire crew · two on the pad',
    colour: '#ffd23f',
    voice: 'village',
    look: { kind: 'bust', skin: '#c08a5e', hair: '#3a2a1e', hairStyle: 'crop', jacket: '#d9a514', shirt: '#4a5236', accessory: 'hardhat' },
    firstSeen: 2,
  },
  firewatch: {
    name: 'Firewatch',
    role: 'fire dispatch · Firewatch Base',
    colour: '#9fd86b',
    voice: 'tower',
    look: { kind: 'bust', skin: '#e0b994', hair: '#6b4a32', hairStyle: 'bun', jacket: '#3d5236', shirt: '#d8d2c0', accessory: 'headset' },
    firstSeen: 2,
  },
  /* Chapter 5: the dispatcher who needs eyes over Airport Way. */
  police: {
    name: 'Gateway Police',
    role: 'dispatch · Harbour City',
    colour: '#6fa8ff',
    voice: 'centre',
    look: { kind: 'bust', skin: '#c79a74', hair: '#2a2420', hairStyle: 'crop', jacket: '#1d2c4a', shirt: '#dfe6f2', accessory: 'headset' },
    firstSeen: 5,
  },
  /* Chapter 6: the base's radar, and the Colonel's wingman. */
  ironhead: {
    name: 'Ironhead Approach',
    role: 'Ironhead Air Base · radar',
    colour: '#c2b48a',
    voice: 'departure',
    look: { kind: 'bust', skin: '#8a5a3c', hair: '#1c1814', hairStyle: 'short', jacket: '#4a4a32', shirt: '#d8d2b8', accessory: 'headset' },
    firstSeen: 6,
  },
  guardian2: {
    name: 'Guardian Two',
    role: 'wingman · Ironhead Air Base',
    colour: '#9fc0e8',
    voice: 'approach',
    look: { kind: 'helmet', skin: '#d9b48e', visor: '#3a3f2a', suit: '#4a5236' },
    firstSeen: 6,
  },
  thornefield: {
    name: 'Thornefield Dynamics',
    role: 'range security contractor',
    colour: '#5fb8b0',
    voice: 'ground',
    look: { kind: 'bust', skin: '#d6b090', hair: '#2a2622', hairStyle: 'crop', jacket: '#1f6f6a', shirt: '#9aa0a6', accessory: 'earpiece' },
    firstSeen: 2,
  },
};

/**
 * The lines. `who` is a CAST key; `radio` false puts the line in the room.
 * Ids are `cN-…` by chapter so the lint can count a chapter's budget.
 */
export const LINES = {
  /* ---- Chapter 1 — The Glint ------------------------------------------ */
  'c1-obs-1': { who: 'observatory', text: 'Harbourlight, Observatory. It’s inbound now: big, green and early. First clean photo gets the fee.' },
  'c1-cole-1': { who: 'cole', text: 'Harbourlight, that’s my fireball. I called it.' },
  'c1-mara-1': { who: 'mara', text: 'Ignore him, Lark. Don’t be brave. Be early.' },
  'c1-lark-1': { who: 'lark', text: 'Copy. Climbing.' },
  'c1-obs-2': { who: 'observatory', text: 'There it is, off your right. It’s coming down fast.' },
  'c1-mara-2': { who: 'mara', text: 'Get alongside and hold it steady. Then take the shot.' },
  'c1-cole-2': { who: 'cole', text: 'Lovely weather for it. Try to keep up, new kid.' },
  'c1-lark-2': { who: 'lark', text: 'Alongside. Holding.' },
  'c1-mara-3': { who: 'mara', text: 'Got it. Harbourlight has the picture. Now turn for home.' },
  'c1-cole-3': { who: 'cole', text: 'Bannerman has the shot. Don’t say it wasn’t pretty.' },
  'c1-cole-4': { who: 'cole', text: 'Fine. Yours. Buy me a coffee with the fee.' },
  'c1-lark-3': { who: 'lark', text: 'That’s not a rock.' },
  'c1-nadia-1': { who: 'nadia', text: 'Harbourlight, Kestrel Tower on relay. Condor is wet, short, and ends in a cliff. Cleared for whatever it is you’re about to do.' },
  'c1-cole-5': { who: 'cole', text: 'Bannerman’s going home to Lowtown. Mind the cliff, Lark.' },
  'c1-mara-4': { who: 'mara', text: 'Short strip, wet. Land on the numbers, not past them.' },
  'c1-mara-5': { who: 'mara', text: 'Down. Good flying. Bring the camera inside.' },
  'c1-mara-6': { who: 'mara', text: 'You missed the gap. Round the squall costs time, not points.' },
  'c1-h-mara-1': { who: 'mara', radio: false, text: 'Who’s the new kid?' },
  'c1-h-cole-1': { who: 'cole', radio: false, text: 'Lark. Flew my checkride without spilling my coffee.' },
  'c1-h-mara-2': { who: 'mara', radio: false, text: 'Let’s see the picture.' },
  'c1-h-cole-2': { who: 'cole', radio: false, text: 'Rocks don’t have fins.' },
  'c1-h-mara-3': { who: 'mara', radio: false, text: '…Where exactly did you take this?' },
  'c1-h-lark-1': { who: 'lark', radio: false, text: 'Over the western sea. It bent, Mara. It steered.' },
  'c1-fail-splash': { who: 'mara', text: 'It splashed before you got the shot. Turn in sooner. It’s slow, but the sea is close.' },
  'c1-fail-crash': { who: 'mara', text: 'Everybody out and everybody fine. That’s the whole job. Again, from the checkpoint.' },
  'c1-secret-light': { who: 'lark', text: 'There’s a light in the west cliff. Nobody lives down there.' },
  'c1-file-1': { who: 'observatory', text: 'Harbourlight, we logged it from the dome. Your copy is in the file.' },

  /* ---- Chapter 2 — Fire Line ------------------------------------------ */
  'c2-fw-1': { who: 'firewatch', text: 'Skyhook three, Firewatch. Something came down burning on the Long Scarp overnight.' },
  'c2-crew-1': { who: 'lookout', text: 'Scarp Lookout. Two of us on the pad. The fire’s coming up the bench.' },
  'c2-mara-1': { who: 'mara', text: 'They’re cut off, Lark. You’re the only way down. Don’t be brave. Be early.' },
  'c2-lark-1': { who: 'lark', text: 'Copy. On my way up.' },
  'c2-crew-2': { who: 'lookout', text: 'We see you. The pad’s clear — come straight in.' },
  'c2-mara-2': { who: 'mara', text: 'Smoke’s nearly on that pad. Now or never.' },
  'c2-crew-3': { who: 'lookout', text: 'You’re down. Coming to you — keep it turning.' },
  'c2-crew-4': { who: 'lookout', text: 'Both in. Go — it’s right behind us.' },
  'c2-lark-2': { who: 'lark', text: 'Lifting.' },
  'c2-fw-2': { who: 'firewatch', text: 'Wind’s swinging west. The back of it is heading for the fire road.' },
  'c2-mara-3': { who: 'mara', text: 'Trucks are on that road. Fill up in the tarn and hold it.' },
  'c2-fw-3': { who: 'firewatch', text: 'Bucket’s full. Hit the end of it nearest the road.' },
  'c2-fw-4': { who: 'firewatch', text: 'Good hit. That stretch is holding.' },
  'c2-fw-5': { who: 'firewatch', text: 'Two down. One more and the trucks can hold the rest.' },
  'c2-fw-6': { who: 'firewatch', text: 'The line holds. Crews have it from the road. Thank you, Skyhook.' },
  'c2-crew-5': { who: 'lookout', text: 'Lark — there’s something in the burn scar. It’s not a plane.' },
  'c2-mara-4': { who: 'mara', text: 'Get a picture of it. Low and slow.' },
  'c2-lark-3': { who: 'lark', text: 'No cockpit. No windows. There’s a stencil — SENTINEL.' },
  'c2-lark-4': { who: 'lark', text: 'Range Safety Unit Four. Kittiwake. Same bird as the photo.' },
  'c2-fw-7': { who: 'firewatch', text: 'Low drop. Right across the treetops.' },
  'c2-lark-5': { who: 'lark', text: 'A survey marker in the scar. Nineteen eighty-six.' },
  'c2-s-tf-1': { who: 'thornefield', radio: false, text: 'Range security contractor. We’ll take it from here.' },
  'c2-s-lark-1': { who: 'lark', text: 'Take it where? It came down on a fire crew.' },
  'c2-s-tf-2': { who: 'thornefield', radio: false, text: 'Nothing to see. Literally — we’re taking it.' },
  'c2-s-priya-1': { who: 'priya', radio: false, text: 'Range security for what range?' },
  'c2-s-priya-2': { who: 'priya', radio: false, text: 'You’re the meteor pilot. Can I buy you a coffee and ruin your week?' },
  'c2-fail-smoke': { who: 'mara', text: 'The smoke closed the pad. They’re safe in the shelter. Go again, earlier.' },
  'c2-fail-road': { who: 'firewatch', text: 'It reached the road. The trucks pulled back, all safe. Go again.' },
  'c2-fail-pad': { who: 'mara', text: 'Too long on that pad. Everyone’s fine. Lift sooner, from the checkpoint.' },
  'c2-fail-crash': { who: 'mara', text: 'Everybody out and everybody fine. Skids first, from the checkpoint.' },

  /* ---- Chapter 3 — Range Control -------------------------------------- */
  'c3-nadia-1': { who: 'nadia', text: 'Harbourlight, Kestrel Tower on relay. Aurora has the fridge open. Smooth and on time.' },
  'c3-mara-1': { who: 'mara', text: 'Insulin for the clinic, Lark. Fly it like it’s eggs. The old corridor is the short way.' },
  'c3-lark-1': { who: 'lark', text: 'Copy. On the corridor, level.' },
  'c3-range-1': { who: 'range', text: 'ATTENTION AIRCRAFT. YOU ARE INSIDE RANGE KITTIWAKE. CLEAR THE DANGER AREA.' },
  'c3-range-2': { who: 'range', text: 'RANGE STATUS: HOT. T-MINUS SEVENTY-ONE HOURS. VERIFY IDENT.' },
  'c3-lark-2': { who: 'lark', text: 'Harbourlight, who is that? Nobody uses this frequency.' },
  'c3-mara-2': { who: 'mara', text: 'Nobody I know. Hold your heading. Don’t answer it.' },
  'c3-lark-3': { who: 'lark', text: 'Harbourlight, unknown traffic, left wing. No lights.' },
  'c3-range-3': { who: 'range', text: 'INTRUDER, YOU ARE BEING ADVISED. FOLLOW THE ESCORT TO THE RANGE BOUNDARY.' },
  'c3-mara-3': { who: 'mara', text: 'It wants you out to sea. You have insulin to deliver. Get down in the fjord.' },
  'c3-lark-4': { who: 'lark', text: 'Going down. Below the ridges.' },
  'c3-range-4': { who: 'range', text: 'INTRUDER IS DEVIATING. ADVISE AND MONITOR.' },
  'c3-range-5': { who: 'range', text: 'CONTACT DEGRADED. HOLDING LAST POSITION.' },
  'c3-range-6': { who: 'range', text: 'RANGE CLEAR. THANK YOU FOR YOUR COOPERATION.' },
  'c3-range-7': { who: 'range', text: 'THE AIRCRAFT WILL COMPLY. RESUMING ESCORT.' },
  'c3-aurora-1': { who: 'aurora', text: 'Harbourlight, Aurora Approach. I have no traffic on radar. Say again?' },
  'c3-lark-5': { who: 'lark', text: 'Aurora, Harbourlight. Never mind. Inbound with the insulin.' },
  'c3-aurora-2': { who: 'aurora', text: 'Harbourlight, cleared to land two seven. The clinic van is on the apron.' },
  'c3-aurora-3': { who: 'aurora', text: 'Harbourlight, Aurora. Straight in, runway two seven. Wind three zero zero at fourteen.' },
  'c3-aurora-4': { who: 'aurora', text: 'Harbourlight, Aurora. No straight-in from there — round over the sea to the west for runway zero nine. Wind three zero zero at fourteen.' },
  'c3-aurora-5': { who: 'aurora', text: 'Harbourlight, cleared to land zero nine. The clinic van is on the apron.' },
  'c3-mara-4': { who: 'mara', text: 'Down and delivered. Good flying. Shut her down and talk to me.' },
  'c3-file-1': { who: 'aurora', text: 'That old dish on the point? Range radar, decommissioned. Your copy of the log is in the file.' },
  'c3-h-mara-1': { who: 'mara', text: 'What did it look like?' },
  'c3-h-lark-1': { who: 'lark', text: 'No lights. No cockpit. It flew formation, Mara.' },
  'c3-h-mara-2': { who: 'mara', text: 'Forty years ago I flew that corridor in a plane called Gannet Two.' },
  'c3-h-mara-3': { who: 'mara', text: 'Something sat on our wing too. The inquiry said it was lightning.' },
  'c3-h-mara-4': { who: 'mara', text: 'Lightning. Get some sleep, Lark. Lowest tide of the year is at six.' },
  'c3-fail-clock': { who: 'mara', text: 'The insulin is past its time. The clinic has a spare day. Go again, and don’t follow it.' },
  'c3-fail-cargo': { who: 'mara', text: 'That cargo is shaken to foam. Nobody hurt. Smoother, from the checkpoint.' },
  'c3-fail-crash': { who: 'mara', text: 'Everybody out and everybody fine. That corridor bites. Again, from the checkpoint.' },

  /* ---- Chapter 4 — Low Water -------------------------------------------- */
  'c4-mara-1': { who: 'mara', text: 'Lowest tide of the year is six twelve. Gannet Two lies on the bar east of the channel.' },
  'c4-cole-1': { who: 'cole', text: 'Harbourlight, Bannerman. Kittiwake salvage pays by the kilo. That wreck is mine.' },
  'c4-lark-1': { who: 'lark', text: 'Copy, Mara. Off the berth.' },
  'c4-cole-2': { who: 'cole', text: 'Channels are for people with time. See you at the mark, Lark.' },
  'c4-mara-2': { who: 'mara', text: 'Straight across the bank. Brave or early, Lark — that one was both.' },
  'c4-cole-3': { who: 'cole', text: 'Bannerman… aground. Don’t say it. Don’t say it wasn’t pretty.' },
  'c4-esi-1': { who: 'esi', text: 'Harbourlight, Coast Guard. I see Bannerman on the putty. Lifeboat launching.' },
  'c4-esi-2': { who: 'esi', text: 'Alongside Bannerman. Line made fast. Noted — time and position.' },
  'c4-mara-4': { who: 'mara', text: 'You’re at the bar first. Nose in gently. Then run.' },
  'c4-lark-2': { who: 'lark', text: 'On the sand. I can see her tail.' },
  'c4-lark-3': { who: 'lark', text: 'Got it. The case is sealed. It’s heavy.' },
  'c4-mara-3': { who: 'mara', text: 'Don’t open it out there. Back to the boat. The sea is coming.' },
  'c4-esi-4': { who: 'esi', text: 'Harbourlight, Coast Guard. The bank is covering. Ninety seconds of channel left.' },
  'c4-mara-5': { who: 'mara', text: 'Astern off the sand, then west. Full ahead and don’t look back.' },
  'c4-esi-3': { who: 'esi', text: 'Harbourlight inside the mouth with the tide. Noted. Time and position. Nicely done.' },
  'c4-file-1': { who: 'lark', text: 'Her tail plate. Gannet Two, and a rescue log signed D. Dumas.' },
  'c4-h-mara-1': { who: 'mara', text: 'Open it. Read me the crew list.' },
  'c4-h-lark-1': { who: 'lark', text: 'Captain Okafor. Engineer Brand. Co-pilot… M. Voss.' },
  'c4-h-mara-2': { who: 'mara', text: 'Forty years they told me I flew into a squall and panicked.' },
  'c4-h-lark-2': { who: 'lark', text: 'The recorder’s last line. “Contact, left wing. It’s not lightning.”' },
  'c4-h-mara-3': { who: 'mara', text: 'Lightning doesn’t fly formation.' },
  'c4-fail-tide': { who: 'esi', text: 'The tide beat you to the channel. Everyone is dry — my boat has you. Go again, earlier.' },
  'c4-fail-hull': { who: 'mara', text: 'Everybody out and everybody fine. She’s a boat, not a plough. Again, from the checkpoint.' },

  /* ---- Chapter 5 — The Bridge ------------------------------------------- */
  'c5-mara-1': { who: 'mara', text: 'The case is at Gateway cargo, Lark. The police and Priya’s paper are waiting.' },
  'c5-priya-1': { who: 'priya', radio: false, text: 'A Thornefield truck signed it out ten minutes ago. “Custody papers.”' },
  'c5-priya-2': { who: 'priya', radio: false, text: 'These papers are fake. Wrong seal, wrong date. It’s on Airport Way.' },
  'c5-lark-1': { who: 'lark', text: 'Copy. Lifting. Priya, seatbelt.' },
  'c5-police-1': { who: 'police', text: 'Harbourlight, Gateway Police. We need eyes on it. Call it at every marked junction.' },
  'c5-priya-3': { who: 'priya', radio: false, text: 'Blue box truck, westbound. And Castellano has a visual.' },
  'c5-lark-call1': { who: 'lark', text: 'Gateway Police, truck passing junction one, westbound.' },
  'c5-police-2': { who: 'police', text: 'Copy junction one. Two units rolling in behind it.' },
  'c5-lark-call2': { who: 'lark', text: 'Truck at the tunnel. It’s going under the runway.' },
  'c5-priya-4': { who: 'priya', radio: false, text: 'Two ways out down there. North for the bridge, west for the ferry.' },
  'c5-priya-5': { who: 'priya', radio: false, text: 'The papers say Harbour City. That’s over the bridge.' },
  'c5-police-3': { who: 'police', text: 'Harbourlight, we’ve lost it in the tunnel. Which way?' },
  'c5-lark-2': { who: 'lark', text: 'Got it. North exit. Still blue.' },
  'c5-priya-6': { who: 'priya', radio: false, text: 'There — it came out the north side. Go.' },
  'c5-lark-call3': { who: 'lark', text: 'Truck on the bridge approach, northbound.' },
  'c5-police-4': { who: 'police', text: 'Copy. Units closing from both ends. Hold over the bridge.' },
  'c5-range-1': { who: 'range', text: 'RANGE STATUS: HOT. T-MINUS FIFTY HOURS. ALL STATIONS ACKNOWLEDGE.' },
  'c5-priya-7': { who: 'priya', radio: false, text: 'Who was that? That wasn’t the police.' },
  'c5-lark-3': { who: 'lark', text: 'Range Control. It’s found the police band.' },
  'c5-police-5': { who: 'police', text: 'Truck stopped. Driver out, hands up. The box is closed.' },
  'c5-priya-8': { who: 'priya', radio: false, text: 'Under the bridge. With a reporter aboard. Comment pending.' },
  'c5-file-1': { who: 'priya', radio: false, text: 'The guard kept a carbon copy. Signed: Head of Range Security.' },
  'c5-s-cole-1': { who: 'cole', radio: false, text: 'They told me it was a legal pickup.' },
  'c5-s-cole-2': { who: 'cole', radio: false, text: 'They also told me not to stop for anybody. In hindsight — red flag.' },
  'c5-s-lark-1': { who: 'lark', radio: false, text: 'Cole. Open the back.' },
  'c5-s-cole-3': { who: 'cole', radio: false, text: 'Your case. The fireball bits. The thing from the fire. All of it.' },
  'c5-s-priya-1': { who: 'priya', radio: false, text: 'The papers say Cape Vessel. Incinerator, bay two.' },
  'c5-s-cole-4': { who: 'cole', radio: false, text: 'Who pays ten grand to burn junk, Lark? Fine. I’m in.' },
  'c5-s-teague-1': { who: 'teague', radio: false, text: 'An unfortunate paperwork error. Thornefield is cooperating fully.' },
  'c5-fail-lost': { who: 'police', text: 'We’ve lost it. Units are searching — nobody hurt. Go again from the checkpoint.' },
  'c5-fail-crash': { who: 'mara', text: 'Everybody out and everybody fine. Skids first, from the checkpoint.' },

  /* ---- Chapter 6 — Mayday ----------------------------------------------- */
  'c6-ironhead-1': { who: 'ironhead', text: 'Harbourlight four two zero, Ironhead Approach. Radar contact. Expect runway zero nine.' },
  'c6-mara-1': { who: 'mara', radio: false, text: 'First time in a cockpit in forty years. Don’t tell anyone I like it.' },
  'c6-cole-1': { who: 'cole', radio: false, text: 'Cabin’s secure. The case has its own seatbelt. I checked twice.' },
  'c6-range-1': { who: 'range', text: 'PHASE TWO: ESCORT. INTRUDER WILL BE ESCORTED FROM THE RANGE.' },
  'c6-range-2': { who: 'range', text: 'T-MINUS FORTY-EIGHT HOURS. THE AIRCRAFT WILL COMPLY.' },
  'c6-lark-1': { who: 'lark', text: 'Two contacts, right side. No lights. Closer than last time.' },
  'c6-mara-2': { who: 'mara', radio: false, text: 'Hold your heading. Don’t give it anything.' },
  'c6-lark-2': { who: 'lark', text: 'It’s in our wake. It’s riding right onto number two.' },
  'c6-mara-3': { who: 'mara', radio: false, text: 'Fire, number two. Fire handle. Pull it.' },
  'c6-mara-4': { who: 'mara', radio: false, text: 'Handle’s out. Bottle one. Discharge.' },
  'c6-mara-5': { who: 'mara', radio: false, text: 'Still burning. Bottle two.' },
  'c6-mara-6': { who: 'mara', radio: false, text: 'Fire’s out. Engine’s dead. Fly the aeroplane, Lark — trim it.' },
  'c6-lark-3': { who: 'lark', text: 'Mayday, mayday, mayday. Harbourlight four two zero, engine fire, number two.' },
  'c6-ironhead-2': { who: 'ironhead', text: 'Harbourlight, Ironhead. Mayday copied. Zero nine is yours. Guardian flight is up.' },
  'c6-priya-1': { who: 'priya', radio: false, text: 'Cabin’s fine. Cole is holding the case like a baby.' },
  'c6-alvarez-1': { who: 'alvarez', text: 'Harbourlight, Guardian Lead. Two of us, joining on your right.' },
  'c6-g2-1': { who: 'guardian2', text: 'Guardian Two. Your number two is trailing smoke. Flames out, still smoking.' },
  'c6-alvarez-2': { who: 'alvarez', text: 'Guardian Two, tighten it up. Close enough to read his tail number.' },
  'c6-alvarez-3': { who: 'alvarez', text: '…What in the world is that?' },
  'c6-g2-2': { who: 'guardian2', text: 'No cockpit. No markings. It’s climbing into the cloud.' },
  'c6-lark-4': { who: 'lark', text: 'That’s what hit us. It’s been on my wing all week.' },
  'c6-alvarez-4': { who: 'alvarez', text: 'Follow me, Harbourlight. I’ll take you down to zero nine.' },
  'c6-ironhead-3': { who: 'ironhead', text: 'Harbourlight, cleared to land zero nine. The trucks are rolling.' },
  'c6-alvarez-5': { who: 'alvarez', text: 'Guardian flight breaking off. She’s all yours, Lark.' },
  'c6-file-1': { who: 'lark', text: 'A sign by the range hut: Kittiwake Range, western boundary. Ironhead sits on it.' },
  'c6-s-alvarez-1': { who: 'alvarez', radio: false, text: 'I don’t believe in ghosts, Lark. I believe in radar.' },
  'c6-s-alvarez-2': { who: 'alvarez', radio: false, text: 'And I had it on radar. Guardian Two’s gun camera has it too.' },
  'c6-s-mara-1': { who: 'mara', radio: false, text: 'Same shape as forty years ago. It isn’t lightning, Colonel.' },
  'c6-s-alvarez-3': { who: 'alvarez', radio: false, text: 'You’ve got a reserve commission gathering dust. Consider it dusted.' },
  'c6-s-lark-1': { who: 'lark', radio: false, text: 'Copy that.' },
  'c6-fail-fire': { who: 'mara', text: 'That fire burned too long. In here, that’s a retry. Faster on the handle.' },
  'c6-fail-crash': { who: 'mara', text: 'Everybody out and everybody fine. One engine is plenty. Again, from the checkpoint.' },
};

/**
 * "Previously on SIGNAL ZERO…" — one recap per chapter, spoiler-safe up to
 * that point. Shown when you Continue into the NEXT chapter, or back into
 * this one from a checkpoint (three short lines).
 */
export const RECAPS = {
  'ch01-the-glint': [
    'A fireball came down off Condor Rock.',
    'You raced Cole Bannerman through the squall for the photo.',
    'You got the shot. It was not a rock.',
  ],
  'ch02-fire-line': [
    'Something else fell on Firewatch Ridge.',
    'Thornefield took it before anyone could ask what it was.',
    'A reporter called Priya has questions.',
  ],
  'ch03-range-control': [
    'A voice calling itself Range Control told you to leave.',
    'A shape with no lights tried to make you.',
    'Mara knows more than she is saying.',
  ],
  'ch04-low-water': [
    'You pulled Gannet Two’s flight case off Longbank.',
    'Mara was its co-pilot.',
    '"It is not lightning."',
  ],
  'ch05-the-bridge': ['Thornefield tried to take the evidence.', 'Cole was driving.', 'Now he is on your side.'],
  'ch06-mayday': ['It came for your engine.', 'The Colonel saw it too.', 'Your reserve commission is back.'],
  'ch07-dark-road': ['SENTINEL is real, and it is counting down.', 'Phase Three is next.', 'The President lands tomorrow.'],
  'ch08-air-force-one': ['It hit Air Force One.', 'Everyone made it to the bunker.', 'The off switch needs a key. Mara has it.'],
  'ch09-t-minus': ['Your satellite found Blockhouse Zero inside Raven Crag.', 'Tomorrow, the clock hits zero.', ''],
  'ch10-range-is-hot': ['D-Day.', 'The sky over the evacuation held.', ''],
  'ch11-shelter': ['The islands are in their shelters.', 'Mara is waiting on Condor Rock.', ''],
  'ch12-signal-zero': ['You sent Signal Zero.', 'The range is safe.', 'Gannet Two is cleared home.'],
};

/**
 * The Kittiwake Files: one collectible per chapter, written as Priya's
 * research. Read in Story → Extras once found.
 */
export const FILES = {
  f01: {
    chapter: 'ch01-the-glint',
    title: 'File 01 — Observatory log, 23:44',
    where: 'Fly past the observatory’s lit window on The Beak.',
    text: 'CONDOR OBSERVATORY · NIGHT LOG · 23:44\nObject acquired 23:41, mag -9, green. Track steady 248°.\n23:44:06 — the track BENT. Eleven degrees left, then level.\nNote for the paper: rocks do not steer. — P.C.',
  },
  f02: {
    chapter: 'ch02-fire-line',
    title: 'File 02 — A survey marker, 1986',
    where: 'Hover low over the concrete survey marker in the burn scar on the Long Scarp.',
    text: 'BRASS DISC, CONCRETE POST · LONG SCARP BENCH\n“KITTIWAKE RANGE · SURVEY POINT 4 · 1986 · DO NOT DISTURB”\nThe fire took the scrub off it. Nobody has stood here in forty years.\nNote: Kittiwake. That is the bird on your photo. — P.C.',
  },
  f03: {
    chapter: 'ch03-range-control',
    title: 'File 03 — Aurora radar log, 17:58',
    where: 'Fly past the old range radar head on the north point of the fjord mouth.',
    text: 'AURORA FIELD · APPROACH RADAR · EVENING LOG\n17:52 — Harbourlight Courier, primary and secondary, corridor inbound.\n17:58 — Pilot reports traffic on the left wing. One return on the scope: the Courier.\n18:04 — Pilot reports traffic gone. Still one return.\nNote: the sky was empty the whole time. On radar. — P.C.',
  },
  f04: {
    chapter: 'ch04-low-water',
    title: 'File 04 — Gannet Two’s tail plate, and a rescue log',
    where: 'On foot on the bar: walk to the tail plate, 60 m from the cockpit. It costs tide time.',
    text: 'TAIL PLATE · “GANNET TWO · KITTIWAKE RECOVERY · 1986”\nCOAST GUARD RESCUE LOG · 0412\nAircraft ditched Longbank Sands. Three recovered from the water, all walking.\nCo-pilot would not give up a steel key. Noted. Time and position. — D. DUMAS\nNote: D. Dumas. Esi’s mother. — P.C.',
  },
  f05: {
    chapter: 'ch05-the-bridge',
    title: 'File 05 — Cole’s “custody papers”',
    where: 'Before the chase: hover low by the cargo gatehouse at the east end of Airport Way. It costs time.',
    text: 'THORNEFIELD DYNAMICS · CUSTODY TRANSFER · FORM RS-7\nItems: one flight case (sealed), fragments, one recovered unit.\nDestination: Cape Vessel. Incinerator, bay two.\nAuthorised: Head of Range Security.\nNote: there is no range. Not officially. Not since 1986. — P.C.',
  },
  f06: {
    chapter: 'ch06-mayday',
    title: 'File 06 — A boundary sign at Ironhead',
    where: 'On the way in: fly low past the Range Control hut, north-west of the field, under 1,500 ft.',
    text: 'ENAMEL SIGN · IRONHEAD RANGE CONTROL HUT\n“KITTIWAKE RANGE · WESTERN BOUNDARY · 1986 · KEEP CLEAR DURING LAUNCH WINDOWS”\nThe base was built on the old range and nobody took the sign down.\nNote: the launch line runs right across the runway. — P.C.',
  },
};

/** Every CAST key a line may use, for the lint. */
export const CAST_IDS = Object.keys(CAST);

/** A line by id, or null. */
export function line(id) {
  return LINES[id] || null;
}

/** The chapter number a line id belongs to ('c1-…' → 1), or 0. */
export function chapterOfLine(id) {
  const m = /^c(\d+)-/.exec(id);
  return m ? Number(m[1]) : 0;
}
