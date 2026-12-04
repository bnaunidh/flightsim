/**
 * Node checks for the radio's channels, the ATIS and the aborts
 * (src/game/atc-radio.js, src/game/atc-controller.js; the card is
 * src/features/atc-radio-ui.js, checked in tests/features/atc-radio.browser.js).
 *
 *   node tests/features/atc-radio.mjs
 *
 * 1. THE ATIS LETTER: a field's first letter, the same while the weather
 *    holds, the next one once a change has held 20 s (not for a gust), Z → A.
 * 2. THE ATIS WORDS: wind, visibility, cloud, temperature, QNH, the runway in
 *    use (both at a parallel field), the approach, the remarks, "advise on
 *    first contact you have information Bravo"; the card's short lines.
 * 3. PHRASEOLOGY: frequencies in words ("one one eight decimal three").
 * 4. CHANNELS AND ROUTING: every facility of a field, the common traffic
 *    frequency only at a small field, 121.5 everywhere; a call reaches the
 *    controller only on their frequency, a MAYDAY anywhere; a line is heard
 *    on the controller's or the speaker's frequency.
 * 5. HAND-OFFS: a hand-off line names the facility and frequency and waits
 *    for a readback; the go-around's missed approach hands you to approach,
 *    who vectors you round again.
 * 6. THE ABORTS: reject the take-off (only while rolling and speeding up),
 *    stop, taxi back, line up again; cancel the approach (a hold with traffic,
 *    vectors close in, rejoin far out); go-around anywhere on final.
 * 7. THE ATIS ON FIRST CONTACT: asked once, not asked if you had it.
 * 8. THE WIRING: none of it on the first load; the hooks in atc-plus.js and
 *    pilot-systems.js.
 */
import { readFileSync } from 'node:fs';

const C = await import('../../src/game/atc-controller.js');
const A = await import('../../src/game/atc-radio.js');
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

let passed = 0;
let failed = 0;
const ok = (name, pass, detail = '') => {
  if (pass) passed++;
  else failed++;
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}${detail ? ` -- ${detail}` : ''}`);
};

const field = { name: 'Kestrel', x: -350, z: 0, elev: 0, crs: 90, rw: 'zero nine' };
function snap(o = {}) {
  return {
    t: 0, cs: 'Island 123', field, wind: 'wind zero nine zero at five', onGround: false, onRunway: false, nearRunway: false, lined: false,
    gs: 60, airborneTime: 100, x: -20000, z: 0, altFt: 3000, aglFt: 3000, hdg: 90, kts: 150, vsFpm: 0, cls: 'jet',
    zone: { name: 'KESTREL APPROACH', freq: '119.20' }, dest: null, runwayBusy: false, crashed: false, traffic: [], ...o,
  };
}
const ids = (m) => m.map((r) => r.id);
const texts = (ev) => ev.filter((e) => e.text).map((e) => e.text).join(' | ');
function run(ctl, secs, mk) {
  const out = [];
  for (let t = 0; t < secs; t += 0.25) out.push(...ctl.step(0.25, typeof mk === 'function' ? mk(t) : mk));
  return out;
}

/* ---------------- 1. the ATIS letter ---------------- */
{
  const wx = { windDir: 90, windKts: 5, gustKts: 5, visM: 20000, cloud: 0.2, baseFt: 3000, runway: '09' };
  const book = new A.AtisBook(4);
  const l0 = book.letter('kestrel', A.atisSignature(wx), 0).letter;
  const l1 = book.letter('kestrel', A.atisSignature(wx), 300).letter;
  ok('ATIS: a letter for the field, the same while the weather holds', A.PHONETIC.includes(l0) && l0 === l1, `${l0} ${l1}`);
  const gusty = A.atisSignature({ ...wx, windKts: 6 });
  ok('ATIS: a kt or two of wind is the same report (the signature rounds)', gusty === A.atisSignature(wx));
  const front = A.atisSignature({ ...wx, windDir: 250, windKts: 18, gustKts: 30, visM: 3000, cloud: 0.9, baseFt: 800 });
  const g1 = book.letter('kestrel', front, 301).letter;
  const g2 = book.letter('kestrel', front, 310).letter;
  ok('ATIS: a front coming through is not a new letter at once (it has to hold)', g1 === l0 && g2 === l0, `${g1} ${g2}`);
  const back = book.letter('kestrel', A.atisSignature(wx), 315).letter;
  book.letter('kestrel', front, 316);
  const n = book.letter('kestrel', front, 316 + A.ATIS_HOLD_S + 1);
  ok('ATIS: the weather changed and held: the next letter', back === l0 && n.letter === A.PHONETIC[(A.PHONETIC.indexOf(l0) + 1) % 26], `${l0} -> ${n.letter}`);
  const other = book.letter('gull', A.atisSignature(wx), 0).letter;
  ok('ATIS: every field keeps its own letter', A.PHONETIC.includes(other));
  const b2 = new A.AtisBook(1);
  b2.fields.set('x', { i: 25, sig: 'a', pend: null, since: 0, changedAt: 0 });
  b2.letter('x', 'b', 0);
  ok('ATIS: after Zulu comes Alpha', b2.letter('x', 'b', 30).letter === 'Alpha');
  const sig2 = A.atisSignature({ ...wx, disaster: 'Tornado' });
  ok('ATIS: a disaster closing the field changes the report', sig2 !== A.atisSignature(wx));
}

/* ---------------- 2. the ATIS words ---------------- */
{
  const r = A.atisReport({
    field: 'Kestrel', letter: 'Bravo', hour: 14.4, runways: ['zero nine'], rwyCode: '09', approach: 'visual',
    windDir: 90, windKts: 5, gustKts: 5, visM: 20000, cloud: 0.25, baseFt: 2500, tempC: 18, qnh: 1013,
    remarks: A.atisRemarks({ field: 'Kestrel', letter: 'Bravo', rain: 0.4 }),
  });
  ok('ATIS words: the field, the letter and the time', /^Kestrel information Bravo, time one four two zero\./.test(r.spoken), r.spoken.slice(0, 60));
  ok('ATIS words: runway, approach, wind, visibility, cloud, temperature, QNH', /Runway in use zero nine\. Expect visual approach\. Wind zero nine zero degrees, five knots\. Visibility one zero kilometres or more\. Few clouds two thousand five hundred feet\. Temperature one eight\. QNH one zero one three\./.test(r.spoken), r.spoken);
  ok('ATIS words: the remarks (a wet runway in the rain) and "advise on first contact"', /Runway surface wet\./.test(r.spoken) && /Advise on first contact you have information Bravo\.$/.test(r.spoken));
  ok('ATIS words: the card\'s lines, METAR-short', r.lines[0] === 'KESTREL INFO BRAVO 1420' && r.lines[1] === 'RWY 09 · VISUAL APP' && r.lines[2] === '090/05KT · VIS 10KM+' && r.lines[3] === 'FEW025 · T18 · Q1013', r.lines.join(' / '));
  const p = A.atisReport({ field: 'Meridian', letter: 'Kilo', runways: ['zero nine left', 'zero nine right'], rwyCode: '09L/09R', approach: 'ILS', windDir: 250, windKts: 18, gustKts: 29, visM: 2400, why: 'in rain', cloud: 0.9, baseFt: 700, tempC: -3, qnh: 998, remarks: A.atisRemarks({ field: 'Meridian', letter: 'Kilo', storm: 1, disaster: 'A thunderstorm' }) });
  ok('ATIS words: a parallel field names both runways', /Runways in use zero nine left and zero nine right\. Expect ILS approach\./.test(p.spoken) && /RWY 09L\/09R · ILS APP/.test(p.lines[1]), p.lines[1]);
  ok('ATIS words: a storm\'s gusts, poor visibility, overcast low, below zero', /Wind two five zero degrees, one eight knots, gusting two nine\. Visibility two four zero zero metres in rain\. Overcast seven hundred feet\. Temperature minus three\./.test(p.spoken) && /250\/18G29KT · VIS 2400M/.test(p.lines[2]) && /OVC007 · T-3 · Q998/.test(p.lines[3]), p.spoken.slice(80, 260));
  ok('ATIS words: a disaster and wind shear in the remarks', /A thunderstorm reported, departures suspended, expect delays\./.test(p.spoken) && /Wind shear reported on final\./.test(p.spoken) && /^RMK /.test(p.lines[4]));
  const calm = A.atisReport({ field: 'Gull', letter: 'Alpha', windKts: 1, visM: 12000, cloud: 0 });
  ok('ATIS words: calm, no significant cloud', /Wind calm\./.test(calm.spoken) && /No significant cloud\./.test(calm.spoken) && /CALM/.test(calm.lines[2]) && /NSC/.test(calm.lines[3]));
  ok('ATIS words: QNH lower in a storm than on a clear day', A.qnhOf('Kestrel', { storm: 1, rain: 1, cloud: 1 }) < A.qnhOf('Kestrel', {}) - 15);
  const rem = new Set();
  for (const L of A.PHONETIC) for (const x of A.atisRemarks({ field: 'Kestrel', letter: L })) rem.add(x.split(' ')[0]);
  ok('ATIS words: birds and works come and go with the letter', rem.has('bird') && rem.has('works'), [...rem].join());
}

/* ---------------- 3. phraseology ---------------- */
{
  ok('words: 118.30 is "one one eight decimal three"', A.freqWords('118.30') === 'one one eight decimal three');
  ok('words: 121.75 is "one two one decimal seven five", 121.50 "one two one decimal five"', A.freqWords('121.75') === 'one two one decimal seven five' && A.freqWords('121.50') === 'one two one decimal five');
  const ch = A.channelsFor('Kestrel').find((c) => c.id === 'tower');
  ok('words: a hand-off in words', A.contactWords(ch) === `contact Kestrel Tower, ${A.freqWords(ch.freq)}`, A.contactWords(ch));
  const chat = A.chatterLine(A.channelsFor('Kestrel').find((c) => c.id === 'approach'), 'Kanal 47', () => 0.1);
  ok('words: somebody else\'s call names them and the facility', /^Kanal 47, Kestrel Approach, /.test(chat), chat);
}

/* ---------------- 4. channels and routing ---------------- */
{
  const chs = A.channelsFor('Kestrel', { zoneFreq: '119.20' });
  const fq = C.freqsFor('Kestrel', '119.20');
  const id = (k) => chs.find((c) => c.id === k);
  ok('channels: ATIS, Delivery, Ground, Tower, Departure, Approach, Centre and 121.5', ['atis', 'delivery', 'ground', 'tower', 'departure', 'approach', 'centre', 'guard'].every((k) => id(k)) && !id('ctaf'), chs.map((c) => `${c.short} ${c.freq}`).join(', '));
  ok('channels: the controller\'s own frequencies (freqsFor), the emergency on 121.50', id('tower').freq === fq.tower && id('ground').freq === fq.ground && id('approach').freq === '119.20' && id('guard').freq === '121.50');
  ok('channels: no two facilities share a frequency', new Set(chs.map((c) => c.freq)).size === chs.length);
  const small = A.channelsFor('Sennen', { small: true });
  ok('channels: a small field has a common traffic frequency (122.80)', small.some((c) => c.id === 'ctaf' && c.freq === '122.80' && c.name === 'Sennen Traffic'));
  ok('channels: the approach named for its control zone', A.channelsFor('Kestrel', { zoneWord: 'Haven' }).find((c) => c.id === 'approach').name === 'Haven Approach');
  ok('routing: a call on the controller\'s frequency reaches them', A.reaches(chs, id('tower').freq, 'tower'));
  ok('routing: on another facility\'s frequency, nobody answers', !A.reaches(chs, id('ground').freq, 'tower') && !A.reaches(chs, id('atis').freq, 'tower') && !A.reaches(chs, '121.50', 'tower'));
  ok('routing: a MAYDAY gets through on any frequency', A.reaches(chs, id('atis').freq, 'tower', 'mayday') && A.reaches(chs, '121.50', 'approach', 'panpan'));
  ok('routing: the clearance from Delivery or Ground', A.reaches(chs, id('delivery').freq, 'ground', 'clearance') && A.reaches(chs, id('ground').freq, 'delivery'));
  ok('routing: a line is heard on the controller\'s frequency or the speaker\'s, not elsewhere', A.hears(chs, id('tower').freq, 'tower', 'approach') && A.hears(chs, id('approach').freq, 'tower', 'approach') && !A.hears(chs, id('ground').freq, 'tower', 'approach'));
  ok('routing: an unknown frequency hears nothing', !A.hears(chs, '130.00', 'tower', 'tower') && !A.reaches(chs, '130.00', 'tower'));
}

/* ---------------- 5. hand-offs ---------------- */
{
  const ctl = new C.AtcController();
  run(ctl, 1, snap({ onGround: true, gs: 0, x: -400, z: 150, altFt: 0, aglFt: 0 }));
  const e = ctl.handoffLine(snap({ onGround: true }), 'ground', 'tower');
  const fq = C.freqsFor('Kestrel', '119.20');
  ok('hand-off: "contact Kestrel Tower" on its frequency, from the ground controller', e.text === `Island 123, contact Kestrel Tower, ${fq.tower}.` && e.voice === 'ground', `${e.voice}: ${e.text}`);
  ok('hand-off: an instruction to read back ("Kestrel Tower, 118.x")', ctl.pending().some((i) => i.kind === 'contact' && i.rb === `Kestrel Tower, ${fq.tower}`));
  ok('hand-off: the director\'s parser hears the same words', C.AtcController.prototype.heard.call(new C.AtcController(), e.text, snap()) !== null);

  // Go around on an established ILS: missed approach, contact approach, vectors again.
  const c2 = new C.AtcController();
  c2.st.unit = 'tower';
  c2.st.approach = { kind: 'ils', stage: 'established', t: 0 };
  const fin = snap({ x: -9000, altFt: 2200, aglFt: 2200 });
  ok('go-around: offered all the way down an established final (9 km out, 2,200 ft)', ids(c2.menu(fin)).includes('goaround') && !ids(c2.menu(fin)).includes('cancelapp'), ids(c2.menu(fin)).join());
  const arr = { id: 't1', cs: 'Kanal 47', type: 'Meridian 220', x: -16000, z: 0, altFt: 3000, hdg: 90, vsFpm: -700, kts: 160, phase: 'approach', onGround: false };
  const g = c2.request('goaround', snap({ ...fin, traffic: [arr] }));
  const gt = texts(g.events);
  ok('go-around: runway heading, climb and maintain, and "contact Kestrel Approach for another approach"', /fly runway heading, climb and maintain 2,000/i.test(gt) && new RegExp(`contact Kestrel Approach, ${fq.approach}, for another approach`).test(gt) && c2.st.unit === 'approach', gt);
  ok('go-around: the arrival behind is resequenced to number one', /Kanal 47, Kestrel Tower, continue approach runway zero nine, you are number one/.test(gt));
  ok('go-around: the climb target set (the card, and the autopilot when it is on)', c2.st.tg.alt && c2.st.tg.alt.v === 2000 && c2.st.tg.hdg && c2.st.tg.hdg.v === 90);
  const later = run(c2, 16, (t) => snap({ x: -7000 + t * 80, altFt: 1200 + t * 50, aglFt: 1200 + t * 50 }));
  ok('go-around: not bounced back to the tower; approach takes you and vectors you for another ILS', /radar contact\. Vectors for another ILS approach runway zero nine/.test(texts(later)) && /vectors ILS approach runway zero nine/.test(texts(later)) && c2.st.unit === 'approach' && c2.st.approach && c2.st.approach.kind === 'ils', texts(later));
  const c3 = new C.AtcController();
  c3.st.unit = 'tower';
  const g3 = c3.request('goaround', snap({ x: -3000, altFt: 600, aglFt: 600, zone: null }));
  ok('go-around: a field without an approach unit keeps you in the circuit', /make right traffic runway zero nine, report downwind/.test(texts(g3.events)) && c3.st.unit === 'tower', texts(g3.events));
}

/* ---------------- 6. the aborts ---------------- */
{
  // Reject the take-off.
  const ctl = new C.AtcController();
  const roll = (gs) => snap({ onGround: true, onRunway: true, lined: true, gs, altFt: 0, aglFt: 0, x: -300 + gs * 10, airborneTime: 0 });
  run(ctl, 1, roll(0));
  ctl.heard('Island 123, Kestrel Tower, wind calm, runway zero nine, cleared for take-off.', roll(0));
  ok('abort: not offered while stopped on the runway', !ids(ctl.menu(roll(0))).includes('rto'));
  for (let v = 2; v <= 20; v += 1) ctl.step(0.25, roll(v));
  ok('abort: offered rolling down the runway and speeding up (first on the card)', ids(ctl.menu(roll(20)))[0] === 'rto' || ids(ctl.menu(roll(20)))[1] === 'rto', ids(ctl.menu(roll(20))).join());
  const behind = { id: 'a2', cs: 'Meridian 9', type: 'Meridian 220', x: -5000, z: 0, altFt: 1300, hdg: 90, vsFpm: -600, kts: 140, phase: 'approach', onGround: false };
  const r = ctl.request('rto', { ...roll(20), traffic: [behind] });
  ok('abort: "stopping" — the tower: stop, hold position (urgent), the take-off clearance cancelled', r.you === 'Kestrel Tower, Island 123, stopping' && /roger, stop, hold position/.test(texts(r.events)) && r.events[0].urgency === 1 && r.events[0].voice === 'tower' && !ctl.pending().some((i) => i.kind === 'takeoff'), `${r.you} / ${texts(r.events)}`);
  ok('abort: the arrival behind is sent round; the director\'s own clearance held', /Meridian 9, Kestrel Tower, go around, runway occupied/.test(texts(r.events)) && r.events[0].fx.block.includes('clearance'));
  ok('abort: off the menu once called', !ids(ctl.menu(roll(15))).includes('rto'));
  ctl.readback(roll(10));
  const stop = run(ctl, 6, (t) => roll(Math.max(0, 15 - t * 6)));
  ok('abort: stopped, "vacate the runway and taxi back to the holding point"', /vacate the runway and taxi back to the holding point runway zero nine/.test(texts(stop)) && ctl.st.rto.stage === 'stopped', texts(stop));
  ctl.readback(roll(0));
  run(ctl, 2, snap({ onGround: true, onRunway: false, nearRunway: false, gs: 4, altFt: 0, aglFt: 0, x: -500, z: 80 }));
  ok('abort: off the runway, the tower will line you up again (hold short until then)', !ctl.st.rto && ctl.st.holdShort);
  const again = run(ctl, 8, snap({ onGround: true, nearRunway: true, gs: 0, altFt: 0, aglFt: 0, x: -500, z: 60 }));
  ok('abort: back at the holding point: line up and wait', /line up and wait/.test(texts(again)), texts(again));
  const land = new C.AtcController();
  run(land, 1, snap());
  for (let v = 40; v > 10; v -= 1) land.step(0.25, snap({ onGround: true, onRunway: true, gs: v, altFt: 0, aglFt: 0 }));
  ok('abort: not offered on a landing roll (slowing down)', !ids(land.menu(snap({ onGround: true, onRunway: true, gs: 12, altFt: 0, aglFt: 0 }))).includes('rto'));

  // Cancel the approach.
  const mk = () => {
    const c = new C.AtcController();
    c.st.unit = 'approach';
    c.request('ils', snap({ x: -30000, z: 6000, altFt: 4000, aglFt: 4000 }));
    return c;
  };
  const c1 = mk();
  ok('cancel: offered once on an approach (and not before)', ids(c1.menu(snap({ x: -28000, z: 6000 }))).includes('cancelapp') && !ids(new C.AtcController().menu(snap({ x: -28000 }))).includes('cancelapp'));
  const tr = { id: 't9', cs: 'Kanal 47', type: 'Meridian 220', x: -9000, z: 0, altFt: 2000, hdg: 90, vsFpm: -700, kts: 150, phase: 'approach', onGround: false };
  const h = c1.request('cancelapp', snap({ x: -28000, z: 6000, altFt: 4000, aglFt: 4000, traffic: [tr] }));
  ok('cancel: with traffic in the sequence, a hold over the field (altitude to keep, further clearance)', /approach cancelled\. Hold over Kestrel, maintain 4,000, right-hand turns\. Expect further clearance in five minutes/.test(texts(h.events)) && c1.st.hold && !c1.st.approach && c1.st.tg.alt.v === 4000, texts(h.events));
  ok('cancel: the director will not clear you to land meanwhile; the vectors waiting are cancelled', h.events[0].fx.block.includes('final') && !c1.pending().some((i) => i.kind === 'vector'));
  const out = run(c1, 95, snap({ x: -2000, z: 3000, altFt: 4000, aglFt: 4000, hdg: 0, traffic: [] }));
  ok('cancel: the traffic in, out of the hold to rejoin', /Leave the hold, request the ILS or a visual approach when ready/.test(texts(out)) && !c1.st.hold, texts(out).slice(-160));
  const re = c1.request('ils', snap({ x: -20000, z: 3000, altFt: 4000, aglFt: 4000 }));
  ok('cancel: rejoining with the ILS gives the landing calls back', re.events.some((e) => e.fx && e.fx.unblock && e.fx.unblock.includes('final')) && c1.st.approach);
  const c2 = mk();
  const v = c2.request('cancelapp', snap({ x: -10000, z: 1000, altFt: 3000, aglFt: 3000, hdg: 95 }));
  ok('cancel: close in with nobody about, vectors round ("fly heading, maintain, report ready")', /approach cancelled\. Fly heading 100, maintain 3,000\. Report ready for another approach/.test(texts(v.events)) && c2.st.tg.hdg.v === 100, texts(v.events));
  const c4 = mk();
  const j = c4.request('cancelapp', snap({ x: -40000, z: 9000, altFt: 5000, aglFt: 5000 }));
  ok('cancel: far out, own navigation and rejoin when you like', /Own navigation, rejoin at your discretion/.test(texts(j.events)) && !c4.st.tg.alt, texts(j.events));
}

/* ---------------- 7. the ATIS on first contact ---------------- */
{
  const ctl = new C.AtcController();
  const s = snap({ onGround: true, gs: 0, altFt: 0, aglFt: 0, atis: { letter: 'Bravo', have: '' } });
  const q = ctl.atisCheck(s);
  ok('ATIS: the first call is asked "do you have information Bravo?"', q && q.text === 'Island 123, do you have information Bravo?', q && q.text);
  ok('ATIS: asked once', ctl.atisCheck(s) === null);
  ok('ATIS: then "Have the ATIS" on the card, first', ids(ctl.menu(s))[0] === 'atis' && ctl.menu(s)[0].sub === 'information Bravo');
  const a = ctl.request('atis', s);
  ok('ATIS: "we have information Bravo" — "roger, information Bravo is current", and off the card', a.you === 'Kestrel Ground, Island 123, we have information Bravo' && /information Bravo is current/.test(texts(a.events)) && !ids(ctl.menu(s)).includes('atis'), `${a.you} / ${texts(a.events)}`);
  const c2 = new C.AtcController();
  ok('ATIS: listened to before the call: not asked', c2.atisCheck(snap({ atis: { letter: 'Bravo', have: 'Bravo' } })) === null && c2.st.atisHave === 'Bravo');
  ok('ATIS: no ATIS (out of range): not asked', new C.AtcController().atisCheck(snap({ atis: null })) === null);
}

/* ---------------- 8. the wiring ---------------- */
{
  const main = read('src/main.js');
  ok('wiring: none of it in main.js', !/atc-radio|atc-controller|atc-plus/.test(main));
  const plus = read('src/features/atc-plus.js');
  ok('wiring: the card module comes with the extra radio (atc-plus.js, itself on demand)', /import \* as RADIO from '\.\/atc-radio-ui\.js'/.test(plus) && /import\('\.\/atc-plus\.js'\)/.test(read('src/features/pilot-systems.js')));
  ok('wiring: a line on a frequency you are not on is not heard, and the director\'s call is put back', /RADIO\.hearsLine\(sim/.test(plus) && /this\.said\[k\] = false/.test(plus));
  const ps = read('src/features/pilot-systems.js');
  ok('wiring: the four basic requests are routed (silent on the wrong frequency) and ask the ATIS', /PLUS\.silent\(sim, id, req\.words\)/.test(ps) && /PLUS\.answered\(sim\)/.test(ps) && /PLUS\.youSuffix\(\)/.test(ps));
  const ui = read('src/features/atc-radio-ui.js');
  ok('wiring: no new keys (the card\'s buttons only)', !/registerActions|keydown|e\.key\b/.test(ui));
  ok('wiring: auto-tune on unless turned off, remembered in the settings', /atcAutoTune === false/.test(ui) && /saveSettings\(sim\.settings\)/.test(ui));
  ok('wiring: every tap target on the card at least 44 px tall', /\.ar-chs \.ps-btn, \.ar-bar \.ps-btn \{ min-height: 44px/.test(ui) && /\.ar-atis \.ps-btn \{[^}]*min-height: 44px/.test(ui));
  ok('wiring: the autopilot is only steered when it is on', /if \(!ap \|\| !ap\.engaged/.test(plus));
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) process.exitCode = 1;
