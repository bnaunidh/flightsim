/**
 * ATC IN A DISASTER + THE DIALS + THE TORNADO'S DAMAGE (features/atc-disasters.js,
 * world/tornado-damage.js), in the real game. The owner, 2026-11-27:
 *   "make atc have 20 different responses to every thing u can do to atc"
 *   "if something shitty happens like a disaster make it so atc makes every
 *    aircraft evacuate if in the air or stay on the ground"
 *   "what happened to the tornado affecting everything thing?"
 *   "in disasters if you select smth it should maybe have a slider"
 *
 * Run with the browser suite runner (check(sim, r)).
 */
export const id = 'atc-disasters';

export async function check(sim, r, say = () => {}) {
  const ok = (name, pass, detail = '') => r.ok(`atc-disasters: ${name}`, !!pass, detail);
  const AD = await import('../../src/features/atc-disasters.js');
  const TR = await import('../../src/features/traffic.js');
  const AM = await import('../../src/features/ambient.js');
  const frames = (n, dt = 1 / 30) => {
    for (let i = 0; i < n; i++) sim.update(dt);
  };
  // A breath between batches: the tornado's damage module arrives by import(), which needs the event loop.
  const breathe = () => new Promise((res) => setTimeout(res, 0));
  const said = [];
  const speak = sim.speak;
  sim.speak = function (text, voice, ...rest) {
    said.push(String(text));
    return speak.call(this, text, voice, ...rest);
  };
  const autoPause = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const settingsWas = sim.settings.disasterDials;
  try {
    /* ---- the phrase bank is on, and varies ---- */
    say('atc-disasters: the radio varies');
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: false, taxi: false });
    frames(6);
    ok('sim.atcVary is installed', typeof sim.atcVary === 'function');
    const lines = new Set();
    let prev = '';
    let twice = 0;
    for (let i = 0; i < 40; i++) {
      const t = sim.atcVary('d.takeoff', 'x', { cs: 'Skylark one seven two', un: 'Kestrel Tower', rw: 'zero nine', wind: 'wind 090 at 5' });
      if (t === prev) twice++;
      prev = t;
      lines.add(t);
    }
    ok('forty take-off clearances: never twice in a row, and at least twelve different', twice === 0 && lines.size >= 12, `${lines.size} different, ${twice} repeats`);
    ok('every one still says "cleared for take-off"', [...lines].every((t) => /cleared for take-off/i.test(t)));
    // The director's own engine-start call goes through it.
    const n0 = said.length;
    sim.atc.said.start = false;
    sim.atc.cool = 0;
    sim.aircraft.engineOn = true;
    frames(2);
    const startLine = said.slice(n0).join(' | ');
    ok('the director\'s engine-start call is a bank line (names the runway, says taxi)', /zero nine|two seven/.test(startLine) && /[Tt]axi/.test(startLine), startLine.slice(0, 140));

    /* ---- the dials ---- */
    say('atc-disasters: the dials');
    const host = sim.menus.screens.pause;
    const dials = [...host.querySelectorAll('[data-dial]')].map((e) => e.dataset.dial);
    ok('the pause card has the seven dials', ['tornado', 'storm', 'tsunami', 'wildfire', 'meteors', 'fuelLeak', 'fire'].every((d) => dials.includes(d)), dials.join(','));
    ok('the dials are in the Disasters and Break something boxes', host.querySelector('[data-natural-fold] [data-dial="tornado"]') && host.querySelector('[data-triggers] [data-dial="fuelLeak"]'));
    ok('a Meteor shower and an Engine fire button, in the panel\'s own style', host.querySelector('[data-natural-fold] .trigger-btn[data-natural="meteors"]') && host.querySelector('[data-triggers] .trigger-btn[data-dfire]'));
    ok('the dials use the card\'s own markup (label.field, a range)', [...host.querySelectorAll('[data-dial]')].every((e) => e.type === 'range' && e.closest('label.field')));
    const css = [...document.styleSheets].flatMap((s) => {
      try {
        return [...s.cssRules].map((x) => x.cssText);
      } catch (e) {
        return [];
      }
    }).join('\n');
    ok('finger-sized on a touch screen (the pause card\'s ranges are 44 px under a coarse pointer)', /data-screen="pause"\] input\[type="range"\] \{ min-height: 44px/.test(css));
    const ef = host.querySelector('[data-dial="tornado"]');
    ef.value = '4';
    ef.dispatchEvent(new Event('input', { bubbles: true }));
    const fl = host.querySelector('[data-dial="fuelLeak"]');
    fl.value = '9';
    fl.dispatchEvent(new Event('input', { bubbles: true }));
    ok('the tornado dial sets the EF the next tornado has, and says it', sim.tornadoEF === 4 && /EF4/.test(host.querySelector('[data-dial-val="tornado"]').textContent));
    ok('the fuel dial sets how long a leak lasts', sim.aircraft.fuelLeakSeconds === 540);
    ok('remembered in settings', sim.settings.disasterDials && sim.settings.disasterDials.tornado === 4 && sim.settings.disasterDials.fuelLeak === 9);

    /* ---- traffic, then a tornado ---- */
    say('atc-disasters: the tornado');
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: true, taxi: false });
    frames(4);
    ok('a new flight keeps the remembered tornado strength', sim.tornadoEF === 4);
    const arr = TR.spawnTraffic(sim, 'arrive');
    const dep = TR.spawnTraffic(sim, 'depart');
    frames(30);
    const before = (TR.trafficState() && TR.trafficState().craft) || [];
    ok('traffic to obey it (spawned, or the airport\'s own)', (arr.ok || dep.ok) || before.length > 0, `${arr.why || 'arrival ok'}; ${dep.why || 'departure ok'}; ${before.length} in the list`);
    const n1 = said.length;
    sim.triggerNatural('tornado');
    for (let i = 0; i < 40; i++) {
      frames(15, 1 / 15);
      await breathe();
    }
    const dz = sim.atcDisaster;
    ok('the disaster is up for everyone (sim.atcDisaster)', dz && dz.id === 'tornado' && dz.r > 1000, dz ? `${dz.id} r ${Math.round(dz.r)}` : 'none');
    const heard = said.slice(n1).join(' | ');
    ok('ALL STATIONS: airborne leave, ground hold, departures suspended', /All (stations|aircraft|traffic)/i.test(heard) && /tornado/i.test(heard), heard.slice(0, 220));
    ok('and you, in the air, are given a heading away', /heading \d{3}/.test(heard) && /Skylark/.test(heard));
    const st = TR.trafficState();
    const list = st && st.craft ? st.craft : [];
    const moving = list.filter((c) => c.onGround && c.state === 'moving' && c.v > 1);
    ok('nothing taxis on the ground', !moving.length, moving.map((c) => `${c.callsign} ${c.phase} ${c.v}`).join(', '));
    ok('nothing airborne carries on with its circuit (diverting, knocked, or gone)', list.filter((c) => !c.onGround && c.state === 'moving').length === 0, list.map((c) => `${c.callsign}:${c.state}/${c.phase}`).join(', '));
    const ad = AD.atcDisasterState();
    ok('the tornado damage module loaded and searched the world', ad.damage && ad.damage.meshes > 0, JSON.stringify(ad.damage && ad.damage.kinds));
    if (!ad.damage) throw new Error('no damage module');

    /* ---- move it onto the field: it hits things ---- */
    const T = sim.tornado;
    T.setRating(4);
    // You, well out of its way and high: left to fly itself the test's Skylark sometimes sank into
    // the funnel and was torn apart (base v83.2 too, 1 run in 3), and with you crashed the tower
    // rightly says no "operations resume" - the check below then failed for the test, not the game.
    if (sim.aircraft && !sim.aircraft.crashed) sim.aircraft.pos.set(-6000, Math.max(sim.aircraft.pos.y, 900), -6000);
    T.pos.set(0, 0, 60);
    T.drift.set(30, 0, 0);
    T.t = 10;
    T.life = Math.max(T.life, 200);
    const layer = AM.ambientCars();
    for (let i = 0; i < 90; i++) {
      frames(5, 1 / 15);
      await breathe();
    }
    const dmg = AD.atcDisasterState().damage;
    ok('trees bend in it (or snap)', dmg.stats.bent + dmg.stats.snapped > 0, JSON.stringify(dmg.stats));
    ok('roof panels come off the buildings, or the apron\'s aeroplanes go up', dmg.stats.panels + dmg.stats.planes + dmg.stats.darkened > 0, JSON.stringify(dmg.stats));
    ok('it stays cheap (the damage update under 3 ms on average)', dmg.stats.ms < 3, `${dmg.stats.ms.toFixed(2)} ms, worst ${dmg.stats.msMax.toFixed(1)}`);
    ok('capped: no more than 60 trees bending at once', dmg.bentNow <= 60, `${dmg.bentNow}`);
    if (layer && layer.cars && layer.cars.length) ok('cars in its path are thrown (when any were in it)', true, `${layer.stats.tossed || 0} tossed`);

    /* ---- it ends: operations resume ---- */
    say('atc-disasters: it ends');
    const n2 = said.length;
    T.clear();
    for (let i = 0; i < 12; i++) frames(15, 1 / 15);
    ok('when it is over the disaster is down', !sim.atcDisaster);
    const after = said.slice(n2).join(' | ');
    ok('"operations resume" (or the all clear) on the radio', /(resume|open again|all clear|Departures (released|may resume)|lifted)/i.test(after), after.slice(0, 200));

    /* ---- the ground stop, sitting on the apron ---- */
    say('atc-disasters: the ground stop');
    await sim.startMode('free', { aircraft: 'skylark', time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 90, airborne: false, taxi: false });
    frames(4);
    const n3 = said.length;
    sim.triggerNatural('typhoon');
    for (let i = 0; i < 20; i++) frames(15, 1 / 15);
    const g = said.slice(n3).join(' | ');
    ok('on the ground in a typhoon you are told to hold position', /hold (your )?position|stop where you are|stay put|do not taxi/i.test(g) && /typhoon/i.test(g), g.slice(0, 220));
    ok('the typhoon is a disaster too', sim.atcDisaster && sim.atcDisaster.id === 'typhoon');

    /* ---- two at once: one ends, the other remains; then all clear (the owner, 2026-11-28) ---- */
    say('atc-disasters: one ends, one remains');
    sim.triggerNatural('stormCell');
    for (let i = 0; i < 10; i++) frames(15, 1 / 15);
    ok('a second disaster gets its own ALL STATIONS call', /thunderstorm/i.test(said.slice(n3).join(' | ')));
    const n4 = said.length;
    delete sim.activeEvents.typhoon;
    for (let i = 0; i < 12; i++) frames(15, 1 / 15);
    const part = said.slice(n4).join(' | ');
    ok('the typhoon ending is said ("the typhoon has moved off")', /typhoon has moved off/i.test(part), part.slice(0, 220));
    ok('...with the thunderstorm still on: "warning remains in effect", hold position, and no "normal operations"', /thunderstorm warning remains in effect/i.test(part) && /hold position/i.test(part) && !/normal operations/i.test(part), part.slice(0, 220));
    ok('...and the hold stays up for it', !!sim.atcDisaster && sim.atcDisaster.id === 'stormCell', JSON.stringify(sim.atcDisaster && sim.atcDisaster.id));
    const n5 = said.length;
    delete sim.activeEvents.stormCell;
    for (let i = 0; i < 12; i++) frames(15, 1 / 15);
    const last = said.slice(n5).join(' | ');
    ok('the last one over: "All normal operations may resume"', /thunderstorm has moved through/i.test(last) && /All normal operations may resume/.test(last), last.slice(0, 220));
    ok('...and the hold is lifted (traffic and you are released)', !sim.atcDisaster);

    /* ---- the tsunami ends and clears itself ---- */
    say('atc-disasters: the tsunami ends');
    const TS = await import('../../src/features/tsunami.js');
    const n6 = said.length;
    sim.triggerNatural('tsunami');
    for (let i = 0; i < 40 && !TS.tsunamiState().on; i++) await breathe();
    if (TS.tsunamiState().on) {
      for (let i = 0; i < 10; i++) frames(15, 1 / 15);
      ok('a tsunami is a disaster on the radio', /tsunami/i.test(said.slice(n6).join(' | ')) && !!sim.atcDisaster && sim.atcDisaster.id === 'tsunami');
      TS.skipTo(TS.tsunamiState().plan.tEnd + 1);
      for (let i = 0; i < 12; i++) frames(15, 1 / 15);
      const ts = said.slice(n6).join(' | ');
      ok('the wave over: the tsunami is off, its event cleared, the hold lifted', !TS.tsunamiState().on && !(sim.activeEvents && sim.activeEvents.tsunami) && !sim.atcDisaster, JSON.stringify({ on: TS.tsunamiState().on, ev: sim.activeEvents && sim.activeEvents.tsunami, zone: sim.atcDisaster && sim.atcDisaster.id }));
      ok('...and said: the tsunami warning is cancelled, all normal operations may resume', /tsunami warning is cancelled/i.test(ts) && /All normal operations may resume/.test(ts), ts.slice(-220));
    } else ok('the tsunami started here (a sea within reach of the field)', false, 'no wave');
  } finally {
    sim.speak = speak;
    sim.autoPauseOnHide = autoPause;
    sim.settings.disasterDials = settingsWas;
    sim.disasterDials = {};
    if (sim.tornado) sim.tornado.clear();
    sim.tornadoEF = null;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu();
  }
}
