/**
 * REALISTIC MODE's rules, as numbers (src/features/realism/rules.js: pure, so
 * this is plain node):
 *
 *   node tests/features/realism-rules.mjs
 *
 * The air (density altitude, pressure), ground effect, the class and its
 * limits, strain, airframe and carburettor ice, brake heat and fade, runway
 * grip, weight and centre of gravity, fuel flow, the stall's wing drop, the
 * propeller's yaw, Mach, wake, the instruments and the 250 kt rule; then the
 * chips and the card built from a state, and that every mechanic has its
 * line of help; and the take-off: V1 for the runway, the weight and the day,
 * the runway ahead, the calls and their voice slots, the chip and the card.
 * The same rules flown are tests/features/realism-flight.mjs.
 */
globalThis.document = {
  createElement: () => ({
    getContext: () => new Proxy({}, { get: () => () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }) }),
    width: 0, height: 0, style: {}, appendChild() {},
  }),
  body: { appendChild() {} },
  head: { appendChild() {} },
  getElementById: () => null,
  querySelector: () => null,
};
const SRC = new URL('../../src/', import.meta.url).href;
const R = await import(SRC + 'features/realism/rules.js');
const { groundEffectInduced } = await import(SRC + 'world/turbulence.js');
const P = await import(SRC + 'aircraft/physics.js');
const T = await import(SRC + 'aircraft/types.js');

let passed = 0;
let failed = 0;
const ok = (n, p, d = '') => {
  if (p) passed++;
  else failed++;
  console.log(`${p ? 'PASS' : 'FAIL'} ${n}${d !== '' ? ` -- ${d}` : ''}`);
};
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ---- the air ---- */
ok('ISA: 15 C at the sea, 6.5 C less a kilometre, -56.5 from the tropopause', R.isaTempC(0) === 15 && near(R.isaTempC(2000), 2, 1e-9) && R.isaTempC(12000) === -56.5);
ok('density: a standard day is 1', R.densityFactor(15, 0) === 1 && near(R.densityFactor(R.isaTempC(3000), 3000), 1, 1e-12));
ok('density: 35 C at the sea is 6.5% thinner; -5 C is 7.5% thicker', near(R.densityFactor(35, 0), 0.935, 0.002) && near(R.densityFactor(-5, 0), 1.0746, 0.002), `${R.densityFactor(35, 0).toFixed(4)} / ${R.densityFactor(-5, 0).toFixed(4)}`);
ok('density: never outside 0.8 to 1.2 whatever it is handed', R.densityFactor(999, 0) >= 0.8 && R.densityFactor(-999, 0) <= 1.2);
ok('density altitude: +120 ft a degree over standard (30 C at 2,000 ft is about 4,100 ft)', near(R.densityAltitudeFt(2000 / R.FT, 30), 2000 + 118.8 * (30 - R.isaTempC(2000 / R.FT)), 1e-6) && near(R.densityAltitudeFt(2000 / R.FT, 30), 4250, 200), `${Math.round(R.densityAltitudeFt(2000 / R.FT, 30))} ft`);
ok('pressure: high in a clear sky, low in a storm', R.qnhFor({}) === 1022 && R.qnhFor({ cloud: 1, rain: 1, storm: 1 }) === 996 && R.qnhFor({ cloud: 0.5 }) === 1018);
ok('the altimeter over-reads 27 ft for every hPa it is set too high', R.altimeterErrorFt(1013, 1003) === 270 && R.altimeterErrorFt(1003, 1013) === -270 && R.altimeterErrorFt(1013, 1013) === 0);

/* ---- ground effect (the flight model's own, at every difficulty) ---- */
ok('ground effect: none a span up, about half the induced drag at a sixteenth of a span', groundEffectInduced(11, 11) > 0.99 && near(groundEffectInduced(11 / 16, 11), 0.5, 1e-9) && groundEffectInduced(0.3, 11) < 0.2);
ok('ground effect: grows steadily as the wing comes down', [8, 4, 2, 1, 0.5].every((h, i, a) => i === 0 || groundEffectInduced(h, 11) < groundEffectInduced(a[i - 1], 11)));

/* ---- class and limits ---- */
const spec = (id) => { P.applyAircraft(id); return P.SPEC; };
const cls = (id) => R.classOf(spec(id), T.getAircraft(id));
ok('class: the Skylark and the floatplane are light, the A320 an airliner, the 747 a heavy, the Vanguard a fighter, the Q400 a prop, a helicopter a rotor',
  cls('skylark') === 'light' && cls('petrel') === 'light' && cls('a320') === 'airliner' && cls('b747') === 'heavy' && cls('vanguard') === 'fighter' && cls('q400') === 'prop' && cls('harrier') === 'rotor',
  ['skylark', 'petrel', 'a320', 'b747', 'vanguard', 'q400', 'harrier'].map((i) => `${i}:${cls(i)}`).join(' '));
ok('g limits: 3.8 for a light aeroplane, 2.5 for a transport, 9 for a fighter', R.G_LIMITS.light.pos === 3.8 && R.G_LIMITS.airliner.pos === 2.5 && R.G_LIMITS.heavy.pos === 2.5 && R.G_LIMITS.fighter.pos === 9 && R.G_LIMITS.light.neg < 0);
ok('Mach limit: 0.82 for a narrow body, 0.89 for a heavy, none for a propeller, a helicopter or a supersonic type',
  R.mmoFor(spec('a320'), T.getAircraft('a320')) === 0.82 && R.mmoFor(spec('b747'), T.getAircraft('b747')) === 0.89 && R.mmoFor(spec('skylark'), T.getAircraft('skylark')) === null && R.mmoFor(spec('vanguard'), T.getAircraft('vanguard')) === null && R.mmoFor(spec('concorde'), T.getAircraft('concorde')) === null);
for (const id of T.AIRCRAFT.map((a) => a.id)) {
  const S = spec(id);
  if (S.rotor) continue;
  const perf = T.performanceFor(id);
  const V = R.vSpeeds({ stall: { clean: perf.stallClean, landing: perf.stallLanding }, spec: S, type: T.getAircraft(id) });
  const sane = V.vs0 <= V.vs1 && V.vr > V.vs0 && V.v2 > V.vr && V.vref >= V.vs0 * 1.29 && V.vfe[0] >= V.vfe[1] && V.vfe[1] >= V.vfe[2]
    // The approach (1.3 Vs0, and 15 kt of gusts on top) fits under full flap's limit; the gear's limit is above the flaps'; all under never-exceed.
    && V.vfe[2] >= V.vref + 15 && V.vle >= V.vfe[2] && V.vne > V.vle && V.va < V.vne && V.tyreKt > V.vref * 1.5 && V.tyreKt > V.vr * 1.5;
  if (!sane) ok(`${id}: the card's speeds are in the order a pilot expects`, false, JSON.stringify(V));
}
ok('every aeroplane\'s card is in order: stall < rotate < climb, the approach well inside the flap limit, the gear limit above the flaps\', tyres far above any landing', true, `${T.AIRCRAFT.length} types`);
ok('the flap limit follows the lever: none with them in, then each step\'s', R.vfeAt(0, [100, 90, 80]) === Infinity && R.vfeAt(1 / 3, [100, 90, 80]) === 100 && R.vfeAt(2 / 3, [100, 90, 80]) === 90 && R.vfeAt(1, [100, 90, 80]) === 80);

/* ---- strain ---- */
const until = (over, opts) => { let s = 0; let t = 0; while (s < 1 && t < 600) { s = R.strainStep(s, 0.05, over, opts); t += 0.05; } return t; };
ok('a limit: 5% over takes about 25 s to break, 10% about 7 s, 25% under 2 s', near(until(0.05), 24, 5) && near(until(0.1), 7.2, 1.5) && until(0.25) < 2, `${until(0.05).toFixed(1)} / ${until(0.1).toFixed(1)} / ${until(0.25).toFixed(1)} s`);
ok('inside the limit the strain eases off, to nothing', R.strainStep(0.5, 1, 0) < 0.5 && R.strainStep(0.1, 10, -0.2) === 0);

/* ---- ice ---- */
ok('icing: only in visible moisture between about 0 and -22 C', R.icingRate({ oatC: -5, inCloud: 1 }) === 1 && R.icingRate({ oatC: 5, inCloud: 1 }) === 0 && R.icingRate({ oatC: -30, inCloud: 1 }) === 0 && R.icingRate({ oatC: -5, inCloud: 0 }) === 0 && R.icingRate({ oatC: -5, precip: 1 }) > 0.5);
ok('icing: weaker in the deep cold (the water is already ice)', R.icingRate({ oatC: -18, inCloud: 1 }) < R.icingRate({ oatC: -8, inCloud: 1 }));
{
  let ice = 0;
  for (let t = 0; t < 150; t += 0.1) ice = R.iceStep(ice, 0.1, { rate: 1, oatC: -5 });
  ok('ice: the worst cloud loads the wing fully in two and a half minutes', near(ice, 1, 0.01), ice.toFixed(3));
  let t = 0;
  while (ice > 0 && t < 60) { ice = R.iceStep(ice, 0.1, { rate: 1, antiIce: true, oatC: -5 }); t += 0.1; }
  ok('ice: anti-ice wins against the worst cloud, clearing a full load in 18 s', near(t, 18, 0.5), `${t.toFixed(1)} s`);
  ok('ice: warm clear air sheds it; cold clear air only very slowly', R.iceStep(0.5, 10, { oatC: 10 }) < 0.4 && R.iceStep(0.5, 10, { oatC: -10 }) > 0.48);
}
{
  const e0 = R.iceEffect(0);
  const e1 = R.iceEffect(1);
  ok('ice: nothing at none; a full load takes a fifth of the lift, 4 degrees off the stalling angle, adds drag and weight', e0.liftK === 1 && e0.cdAdd === 0 && e0.aStallCut === 0 && near(e1.liftK, 0.8, 1e-9) && near(e1.aStallCut, 0.075, 1e-9) && e1.cdAdd > 0.02 && e1.massShare > 0);
  ok('ice: smooth from the first trace (no step)', R.iceEffect(0.01).liftK > 0.997);
}
ok('carb ice: worst cool, damp and at low power; none dry, hot, very cold or at full power in dry air',
  R.carbIceRate({ oatC: 8, humidity: 0.95, throttle: 0.2 }) > 0.9 && R.carbIceRate({ oatC: 8, humidity: 0.2, throttle: 0.2 }) === 0 && R.carbIceRate({ oatC: 35, humidity: 0.95, throttle: 0.2 }) === 0 && R.carbIceRate({ oatC: -20, humidity: 0.95, throttle: 0.2 }) === 0
  && R.carbIceRate({ oatC: 8, humidity: 0.95, throttle: 1 }) < R.carbIceRate({ oatC: 8, humidity: 0.95, throttle: 0.2 }) * 0.3);
ok('carb ice: takes three quarters of the power at worst; carb heat costs a tenth while it is on', near(R.carbPower(1, false), 0.25, 1e-9) && R.carbPower(0, false) === 1 && near(R.carbPower(0, true), 0.9, 1e-9));
ok('carb ice: heat clears it far faster than it builds', R.CARB.melt > R.CARB.build * 8 && R.carbIceStep(0.5, 5, { heat: true }) === 0 && R.carbIceStep(0, 10, { rate: 1 }) > 0.08);

/* ---- brakes and the runway ---- */
{
  // A stop from 70 m/s at 3 m/s² on the brakes alone.
  let t = 20;
  let v = 70;
  while (v > 0) { t = R.brakeStep(t, 0.05, { decel: 3, speed: v, big: true }); v -= 3 * 0.05; }
  ok('brakes: an airliner stopped from 136 kt on the brakes alone heats them about 300 C (the energy is half m v squared)', near(t - 20, (0.5 * 70 * 70) / R.BRAKE.capBig, 25), `${Math.round(t)} C`);
  let l = 20;
  v = 25;
  while (v > 0) { l = R.brakeStep(l, 0.05, { decel: 3, speed: v, big: false }); v -= 3 * 0.05; }
  ok('brakes: a light aeroplane stopped from 49 kt warms its little brakes about 120 C', near(l - 20, (0.5 * 25 * 25) / R.BRAKE.capLight, 12), `${Math.round(l)} C`);
  const parked = R.brakeStep(600, 420, {});
  const flying = R.brakeStep(600, 80, { airborne: true, gearDown: true });
  const bay = R.brakeStep(600, 80, { airborne: true, gearDown: false });
  ok('brakes: cool to a third in seven minutes parked, in 80 s in the airflow, and hardly at all in the bay', near(parked, 20 + 580 / Math.E, 3) && near(flying, 20 + 580 / Math.E, 3) && bay > 500, `${Math.round(parked)} / ${Math.round(flying)} / ${Math.round(bay)} C`);
}
ok('brake fade: none to 480 C, a third left by 850 C, never less', R.brakeFade(20) === 1 && R.brakeFade(480) === 1 && near(R.brakeFade(850), 0.35, 1e-9) && R.brakeFade(1400) === 0.35 && R.brakeFade(650) < 0.8 && R.brakeFade(650) > 0.5);
{
  const dry = R.runwayGrip({});
  const wet = R.runwayGrip({ rain: 1 });
  const snow = R.runwayGrip({ snow: 1 });
  ok('runway: dry is all of it; wet takes a third of the braking; snow half, and a third of the cornering', dry.brakeK === 1 && dry.sideK === 1 && dry.word === 'dry' && near(wet.brakeK, 0.68, 1e-9) && wet.sideK === 1 && wet.word === 'wet' && near(snow.brakeK, 0.5, 1e-9) && near(snow.sideK, 0.65, 1e-9) && snow.word === 'snow');
}

/* ---- weight and balance, fuel ---- */
{
  const mid = R.loadOut({ mass: 18000, cls: 'airliner', fuelFrac: 0.5, payloadFrac: 0.5 });
  const full = R.loadOut({ mass: 18000, cls: 'airliner', fuelFrac: 1, payloadFrac: 1 });
  const empty = R.loadOut({ mass: 18000, cls: 'airliner', fuelFrac: 0, payloadFrac: 0 });
  ok('weight: half tanks and half a load is exactly the aeroplane Normal flies (nothing added, the balance where it was)', mid.massAdd === 0 && mid.cgShift === 0);
  ok('weight: full and loaded an airliner is 18% heavier, empty 18% lighter', near(full.massAdd, 18000 * 0.18, 1e-6) && near(empty.massAdd, -18000 * 0.18, 1e-6));
  ok('balance: a full cabin moves the centre of gravity aft, full tanks a little forward; never past 8% of the chord', full.cgShift > 0 && R.loadOut({ mass: 1, fuelFrac: 1, payloadFrac: 0.5 }).cgShift < 0 && Math.abs(R.loadOut({ mass: 1, fuelFrac: 0, payloadFrac: 1 }).cgShift) <= 0.08);
}
ok('fuel: full power on the deck is the type\'s own burn; a jet at a third of the density burns under half; idle a tenth',
  near(R.fuelFlowK({ rpm: 1, sigma: 1, kind: 'jet' }), 1, 1e-9) && R.fuelFlowK({ rpm: 1, sigma: 0.33, kind: 'jet' }) < 0.45 && near(R.fuelFlowK({ rpm: 0, sigma: 1, kind: 'jet' }), 0.1, 1e-9));
ok('fuel: a propeller leans out a little with height; reheat burns more than three times as much', R.fuelFlowK({ rpm: 1, sigma: 0.5, kind: 'prop' }) > 0.7 && R.fuelFlowK({ rpm: 1, sigma: 1, kind: 'jet', burner: 1 }) > 3);

/* ---- handling ---- */
{
  const none = R.stallAsymmetry({ over: -0.01, yawRate: 1, beta: 0.3 });
  const straight = R.stallAsymmetry({ over: 0.1, yawRate: 0.03, beta: 0.01 });
  const left = R.stallAsymmetry({ over: 0.1, yawRate: 0.5, beta: 0 });
  const right = R.stallAsymmetry({ over: 0.1, yawRate: -0.5, beta: 0 });
  const held = R.stallAsymmetry({ over: 0.1, yawRate: 0, beta: 0, rudder: 0.6 });
  ok('the stall: no wing drops before the stall, nor in a stall held straight', none.Cl === 0 && none.Cn === 0 && straight.Cl === 0 && straight.dir === 0);
  ok('the stall: yawing left drops the left wing and pulls the nose left after it (and right the same)', left.Cl > 0 && left.Cn > 0 && left.dir === 1 && right.Cl === -left.Cl && right.dir === -1);
  ok('the stall: right rudder held drops the right wing; opposite rudder against a yaw eases it', held.dir === -1 && Math.abs(R.stallAsymmetry({ over: 0.1, yawRate: 0.5, rudder: 0.6 }).Cl) < left.Cl);
  ok('the stall: a swept transport wing drops more gently than a straight light one', Math.abs(R.stallAsymmetry({ over: 0.1, yawRate: 0.5, cls: 'airliner' }).Cl) < left.Cl);
}
{
  const climb = R.propYaw({ rpm: 1, alpha: 0.12, ias: 38, thrustMax: 3400, span: 11 });
  const cruise = R.propYaw({ rpm: 0.65, alpha: 0.02, ias: 55, thrustMax: 3400, span: 11 });
  ok('the propeller: yaws the nose left at full power and a high nose, far less in cruise, not at all at idle', climb > 0 && cruise < climb * 0.3 && R.propYaw({ rpm: 0, alpha: 0.2, ias: 30 }) === 0, `${Math.round(climb)} / ${Math.round(cruise)} N m`);
  ok('the propeller: a twin has far less of it', R.propYaw({ rpm: 1, alpha: 0.12, ias: 38, thrustMax: 3400, span: 11, engines: 2 }) < climb * 0.4);
  ok('adverse yaw: most on a long straight wing, least on a fighter, halved by a yaw damper', R.adverseYawK('light', 11) > R.adverseYawK('fighter', 10) && R.adverseYawK('airliner', 36, true) < R.adverseYawK('airliner', 36, false) * 0.5);
}
{
  const under = R.machEffects(0.78, 0.82);
  const at = R.machEffects(0.82, 0.82);
  const over = R.machEffects(0.88, 0.82);
  ok('Mach: nothing below the limit; buffet at it; past it the drag climbs and the nose tucks down', under.buffet === 0 && under.cdAdd === 0 && under.Cm === 0 && at.buffet > 0.1 && over.buffet > at.buffet && over.cdAdd > 0.01 && over.Cm < 0);
  ok('Mach: no limit, no effect (propellers, supersonic types)', R.machEffects(1.4, null).buffet === 0);
}
ok('turbines spool at half the game\'s rate (fighters three quarters); pistons as ever', R.spoolK('airliner', false) === 0.5 && R.spoolK('heavy', false) === 0.5 && R.spoolK('fighter', false) === 0.75 && R.spoolK('light', true) === 1 && R.spoolK('prop', true) === 1);

/* ---- wake ---- */
{
  const gen = { span: 64, speed: 75 };
  const own = { span: 11 };
  const core = 64 * 0.39;
  const hit = R.wakeRoll({ gen, own, behindM: 1500, lateralM: core, belowM: 30 });
  ok('wake: behind and below a heavy, in a vortex, rolls a light aeroplane hard (more than half its ailerons)', hit > 0.03, hit.toFixed(4));
  ok('wake: the other vortex rolls the other way', R.wakeRoll({ gen, own, behindM: 1500, lateralM: -core, belowM: 30 }) === -hit);
  ok('wake: nothing above its path, far to the side, in front of it, or far behind', R.wakeRoll({ gen, own, behindM: 1500, lateralM: core, belowM: -40 }) === 0 && Math.abs(R.wakeRoll({ gen, own, behindM: 1500, lateralM: 200, belowM: 30 })) < 1e-6 && R.wakeRoll({ gen, own, behindM: -100, lateralM: core, belowM: 30 }) === 0 && R.wakeRoll({ gen, own, behindM: 75 * 151, lateralM: core, belowM: 30 }) === 0);
  ok('wake: fades with distance; a small airliner leaves none; a big wing rides it better than a small one',
    R.wakeRoll({ gen, own, behindM: 8000, lateralM: core, belowM: 30 }) < hit && R.wakeRoll({ gen: { span: 28, speed: 70 }, own, behindM: 1500, lateralM: 28 * 0.39, belowM: 30 }) === 0 && R.wakeRoll({ gen, own: { span: 60 }, behindM: 1500, lateralM: core, belowM: 30 }) < hit * 0.6);
}

/* ---- instruments, procedures ---- */
ok('a needle with lag: two thirds of the way in one time constant; none with no lag', near(R.lag(0, 100, 1.6, 1.6), 63.2, 0.2) && R.lag(0, 100, 0.1, 0) === 100);
ok('the vertical speed lags most in a light aeroplane, least in an airliner', R.vsiTau('light') > R.vsiTau('prop') && R.vsiTau('prop') > R.vsiTau('airliner'));
ok('250 kt below 10,000 ft: broken at 260 kt and 5,000 ft; not at 240 kt; not above 10,000 ft; and it does not flicker at the edge',
  R.speedRestriction({ iasKt: 260, altFt: 5000 }) && !R.speedRestriction({ iasKt: 240, altFt: 5000 }) && !R.speedRestriction({ iasKt: 300, altFt: 12000 })
  && R.speedRestriction({ iasKt: 254, altFt: 5000, was: true }) && !R.speedRestriction({ iasKt: 254, altFt: 5000, was: false }));

/* ---- the chips and the card, from a state ---- */
const F = await import(SRC + 'features/realism.js');
const { flagsFor, cardCells, HELP } = F.__realism;
const state = (over = {}) => ({
  plane: true, cls: 'light', carb: true, ac: { onGround: false, pos: { y: 600 } }, speeds: { vr: 55, v2: 60, vref: 55, vs0: 42, vs1: 51, vfe: [100, 91, 82], vle: 140, va: 98, vne: 159, mmo: null, gPos: 3.8, gNeg: -1.5, xwind: 15, tyreKt: 110 },
  ice: 0, icing: false, antiIce: false, carbIce: 0, brakeC: 20, wake: 0, altState: '', qnh: 1013, qnhSet: 1013, std: false, fast250: false, grip: 'dry', buffet: 0, mach: 0.2,
  gStage: 0, flapsJam: null, gearHurt: false, tyreBurst: false, overG: false, overFlaps: false, overGear: false, oatC: 11, daFt: 2000, massAdd: 55, load: { cgShift: -0.02 }, ...over,
});
{
  const quiet = flagsFor(state(), { keys: { card: 'F7' } });
  ok('chips: with nothing biting there is one, the quiet REALISTIC chip that opens the card', quiet.length === 1 && quiet[0].id === 'mode' && quiet[0].act === 'realismCard' && /F7/.test(quiet[0].text));
  ok('chips: none at all off Realistic', flagsFor(null).length === 0);
  const busy = flagsFor(state({ ice: 0.5, brakeC: 600, altState: 'reset', qnh: 1004, fast250: true, flapsJam: 1, overFlaps: true }), { touch: true });
  ok('chips: at most three and the mode chip, the worst first', busy.length === 4 && busy[0].level === 'bad' && busy[3].id === 'mode' && !/F7/.test(busy[3].text), busy.map((b) => b.id).join(','));
  const ice = flagsFor(state({ ice: 0.3 }), { anti: 'CARB HEAT' }).find((f) => f.id === 'ice');
  ok('chips: the ice chip switches the anti-ice on (and names CARB HEAT in a piston single); once on it opens the card', ice.act === 'antiIce' && /CARB HEAT/.test(ice.text) && flagsFor(state({ ice: 0.3, antiIce: true })).find((f) => f.id === 'ice').act === 'realismCard');
  const alt = flagsFor(state({ altState: 'reset', qnh: 1004.4 })).find((f) => f.id === 'alt');
  ok('chips: the altimeter chip names the pressure and sets it; above the transition it asks for STANDARD', alt.act === 'altimeterSet' && /SET QNH 1004/.test(alt.text) && /STANDARD/.test(flagsFor(state({ altState: 'std' })).find((f) => f.id === 'alt').text));
  ok('chips: hot brakes show their temperature, and say FADING past 480 C', /BRAKES 430 °C$/.test(flagsFor(state({ brakeC: 430 })).find((f) => f.id === 'brakes').text) && /FADING/.test(flagsFor(state({ brakeC: 600 })).find((f) => f.id === 'brakes').text));
  ok('chips: a helicopter gets the altimeter and the mode, never an aeroplane\'s limits', flagsFor(state({ plane: false, overG: true, altState: 'reset' })).map((f) => f.id).join() === 'alt,mode');
}
{
  const C = cardCells(state(), { typeName: 'Skylark 172', anti: 'CARB HEAT' });
  ok('the card: eleven speeds for an aeroplane, named the way a pilot names them', C.speeds.length === 11 && /Skylark/.test(C.title) && ['Vr', 'V2', 'Vref', 'Stall', 'Vfe', 'Vle', 'Va', 'Vne', 'g limits', 'crosswind', 'Tyre'].every((w) => C.speeds.some((c) => c.small.includes(w))));
  ok('the card: the air, the altimeter, the weight, the balance, the brakes, the runway, the ice and (a piston) the carburettor', C.now.length === 9 && /Density altitude/.test(C.now[1].small) && /Carburettor/.test(C.now[8].small));
  ok('the card: an airliner\'s never-exceed is a speed and a Mach number', /M 0\.82/.test(cardCells(state({ speeds: { ...state().speeds, mmo: 0.82 }, carb: false })).speeds[7].big));
  ok('the card: a helicopter gets the air and the altimeter only', cardCells(state({ plane: false })).speeds.length === 0 && cardCells(state({ plane: false })).now.length === 3);
  ok('the card: what is wrong is marked (hot brakes, heavy ice, a mis-set altimeter)', cardCells(state({ brakeC: 700 })).now[5].level === 'bad' && cardCells(state({ ice: 0.6 })).now[7].level === 'bad' && cardCells(state({ altState: 'reset' })).now[2].level === 'warn');
}
ok('help: a line for every mechanic (air, speeds, limits, the stall, feet, ice, brakes, fuel, wake, altimeter, rules, the take-off), each a sentence', HELP.length === 12 && HELP.every(([k, v]) => k.length > 2 && v.length > 60 && v.length < 240) && /V1/.test(HELP[11][1]));

/* ---- the take-off: V1, rotate, V2 (the owner, 2026-12-16: "can we add v1 etc stuff") ---- */
const TB = await import(SRC + 'features/realism/vspeed-table.js');
const CORE = await import(SRC + 'features/realism/core.js');
const { stallKnots } = await import(SRC + 'features/stall-speed.js');
/** The take-off's numbers for a roster type on `runwayM` of runway, as the game works them out (a standard day, the weight it is measured at). */
const takeoff = (id, runwayM, over = {}) => {
  const sp = spec(id);
  const type = T.getAircraft(id);
  const V = R.vSpeeds({ stall: { clean: stallKnots(sp, { flaps: 0 }), landing: stallKnots(sp, { flaps: 1 }) }, spec: sp, type });
  const run = TB.runFor(type);
  return R.takeoffData({ vrKt: V.vr, v2Kt: V.v2, cls: V.cls, run, massKg: run ? run[1] : sp.mass, runwayM, ...over });
};
const fixed = T.AIRCRAFT.filter((t) => t.class !== 'Helicopter' && t.aero && t.aero.thrustMax);
{
  const missing = fixed.filter((t) => !TB.runFor(t)).map((t) => t.id);
  ok('V-speeds: every fixed-wing type on the roster has its measured row (tools/vspeed-runs.mjs --write)', missing.length === 0 && fixed.length >= 30, missing.join(', ') || `${fixed.length} types`);
  const bad = [];
  for (const t of fixed) {
    for (const L of [450, 700, 1100, 2000, 3800]) {
      const d = takeoff(t.id, L);
      const light = d.cls === 'light';
      if (light ? d.v1 !== null : !(d.v1 <= d.vr && d.v1 >= 0)) bad.push(`${t.id}@${L}: V1 ${d.v1} VR ${d.vr}`);
      if (!(d.vr < d.v2)) bad.push(`${t.id}@${L}: VR ${d.vr} V2 ${d.v2}`);
    }
  }
  ok('V-speeds: V1 <= VR < V2 for every aeroplane on every length of runway; a light single has no V1 at all', bad.length === 0, bad.slice(0, 4).join('; '));
  ok('V-speeds: the Skylark, the Courier and the floatplane have no V1 (they fly by VR alone)', takeoff('skylark', 1100).v1 === null && takeoff('courier', 1100).v1 === null && takeoff('petrel', 1100).v1 === null);
  const a = [1100, 800, 650, 500].map((L) => takeoff('a320', L).v1);
  ok('V-speeds: V1 falls as the runway gets shorter (an A320: 1,100 / 800 / 650 / 500 m)', a[0] > a[1] && a[1] > a[2] && a[2] > a[3], a.join(' / '));
  const long = takeoff('a320', 3800);
  ok('V-speeds: with room to stop from any speed, V1 is VR and nothing is limited', long.v1 === long.vr && !long.limited && !long.short, `V1 ${long.v1} VR ${long.vr}, needs ${long.needM} m`);
  const m0 = TB.runFor(T.getAircraft('a320'))[1];
  const light = takeoff('a320', 800, { massKg: m0 * 0.9 });
  const heavy = takeoff('a320', 800, { massKg: m0 * 1.1 });
  ok('V-speeds: on a runway that limits it, V1 falls as the weight goes up (and the runway needed grows)', heavy.v1 < light.v1 && heavy.needM > light.needM, `V1 ${light.v1} light, ${heavy.v1} heavy; needs ${light.needM} / ${heavy.needM} m`);
  const dry = takeoff('a320', 900);
  const wet = takeoff('a320', 900, { brakeK: 1 - R.WET_BRAKE * 0.8 });
  const hot = takeoff('a320', 900, { thrustK: 0.9, tasK: 1 / Math.sqrt(0.9) });
  const wind = takeoff('a320', 900, { headwindKt: 10 });
  const tail = takeoff('a320', 900, { headwindKt: -10 });
  ok('V-speeds: a wet runway, thin hot air and a tailwind each bring V1 down; a headwind lets it up', wet.v1 < dry.v1 && hot.v1 < dry.v1 && tail.v1 < dry.v1 && wind.v1 >= dry.v1, `dry ${dry.v1}, wet ${wet.v1}, hot ${hot.v1}, tail ${tail.v1}, head ${wind.v1}`);
  const short = takeoff('a320', 420);
  ok('V-speeds: 420 m is too short for an A320 at this weight, and it says how much it needs', short.short === true && short.needM > 420 && short.v1 < short.vr * R.V1_MIN_SHARE, `V1 ${short.v1}, needs ${short.needM} m`);
  ok('V-speeds: a light single on a strip it cannot get off is too short too; on Kestrel it is not', takeoff('skylark', 150).short === true && takeoff('skylark', 1020).short === false, `needs ${takeoff('skylark', 150).needM} m`);
  ok('V-speeds: with no runway known there is no warning, and V1 is VR', takeoff('a320', null).short === false && takeoff('a320', null).v1 === takeoff('a320', null).vr);
  const fighter = takeoff('vanguard', 700);
  ok('V-speeds: a fighter has a V1 too (its refusal speed): held down on a short runway', fighter.v1 !== null && fighter.v1 < fighter.vr && fighter.limited, `V1 ${fighter.v1} VR ${fighter.vr}`);
  // The sums the number stands on.
  const row = TB.runFor(T.getAircraft('a320'));
  ok('V-speeds: the stop from V1 fits the runway ahead (accelerate, a second to decide with the engines still pushing, brake)', a.every((v1, i) => R.accelDistM(v1 / R.KT, row) + R.stopDistM(v1 / R.KT, row) <= [1100, 800, 650, 500][i]));
  ok('V-speeds: a type nobody measured still gets sane numbers (roughRun)', (() => { const d = R.takeoffData({ vrKt: 90, v2Kt: 100, cls: 'airliner', run: R.roughRun({ mass: 18000, thrustMax: 63500 }, 90), runwayM: 700 }); return d.v1 > 40 && d.v1 < 90 && d.needM > 300; })());
}
{
  const rw = [{ cx: 0, cz: 0, length: 1100, halfWidth: 17, headingDeg: 90, idents: ['09', '27'] }, { cx: 200, cz: 100, length: 900, halfWidth: 15, headingDeg: 180, idents: ['18', '36'] }];
  const e = R.runwayAhead(-470, 0, 90, rw);
  const w = R.runwayAhead(-470, 0, 270, rw);
  const mid = R.runwayAhead(100, 3, 92, rw);
  const s = R.runwayAhead(200, -250, 180, rw);
  ok('the runway ahead: from the start of 09 it is the length less where you are; the other way it is what is behind', e.aheadM === 1020 && e.name === '09' && w.aheadM === 80 && w.name === '27', `${e.aheadM} m of ${e.name}, ${w.aheadM} m of ${w.name}`);
  ok('the runway ahead: from an intersection there is less of it', mid.aheadM === 450 && mid.lengthM === 1100);
  ok('the runway ahead: the crosswind runway by its own heading (18 southbound)', s && s.name === '18' && s.aheadM === 800, s ? `${s.aheadM} m of ${s.name}` : 'none');
  ok('the runway ahead: across a runway, or off it, is no runway', R.runwayAhead(0, 0, 0, [rw[0]]) === null && R.runwayAhead(0, 60, 90, [rw[0]]) === null && R.runwayAhead(0, 0, 130, [rw[0]]) === null);
}
{
  const to = { v1: 132, vr: 138, v2: 145 };
  const ids = (list) => list.map((c) => c.id).join(',');
  const boeing = R.takeoffCalls(to, { cls: 'airliner', profile: 'boeing' });
  const airbus = R.takeoffCalls(to, { cls: 'airliner', profile: 'airbus' });
  ok('the calls: a Boeing crew says "eighty knots", V1, rotate, positive rate, V2 — in that order', ids(boeing) === 'v80kt,v1,rotate,positiveRate,v2' && boeing[0].at === 80 && boeing[1].at === 132 && boeing[2].at === 138 && boeing[3].at === 'air' && boeing[4].at === 145);
  ok('the calls: an Airbus crew says "one hundred knots" and "positive climb"', ids(airbus) === 'v100kt,v1,rotate,positiveClimb,v2' && airbus[0].at === 100 && /CLIMB/.test(airbus[3].text));
  ok('the calls: the game\'s A320 is at V1 before a hundred, so its speed check is the eighty-knot one; with V1 under 84 there is none', ids(R.takeoffCalls({ v1: 92, vr: 92, v2: 105 }, { cls: 'airliner', profile: 'airbus' })) === 'v80kt,v1,rotate,positiveClimb,v2' && ids(R.takeoffCalls({ v1: 70, vr: 92, v2: 105 }, { cls: 'airliner', profile: 'boeing' })) === 'v1,rotate,positiveRate,v2');
  ok('the calls: a fighter gets V1 and rotate; a light single only "rotate"', ids(R.takeoffCalls({ v1: 80, vr: 89, v2: 97 }, { cls: 'fighter', profile: 'fighter' })) === 'v1,rotate' && ids(R.takeoffCalls({ v1: null, vr: 52, v2: 57 }, { cls: 'light', profile: 'light' })) === 'rotate');
  ok('the take-off line reads the way a crew briefs it', R.takeoffLine(to) === 'V1 132 · VR 138 · V2 145 · flaps 1' && R.takeoffLine({ v1: null, vr: 52, v2: 57 }) === 'VR 52 · V2 57 · flaps 1' && R.takeoffLine(null) === '');
  // The voice: a slot for each call (the clips come later; the lines are the script), and nothing talks in a light aeroplane.
  const A = await import(SRC + 'features/aural.js');
  const every = [...boeing, ...airbus];
  ok('the voice: every call has its line in the callout voice\'s script (v80kt, v100kt, v1, rotate, v2, positiveRate, positiveClimb)', every.every((c) => typeof A.VOICE_LINES[c.voice] === 'string' && A.voiceKey({ sound: 'callout', id: c.voice }, 'boeing') === c.voice) && A.VOICE_LINES.v1 === 'V one' && A.VOICE_LINES.rotate === 'Rotate' && A.VOICE_LINES.v80kt === 'Eighty knots' && A.VOICE_LINES.positiveClimb === 'Positive climb');
}
{
  // The chip before the roll and the card's take-off section, from a state.
  const to = { v1: 88, vr: 92, v2: 105, needM: 607, runwayM: 1020, short: false, limited: true, planned: false, name: '09', grip: 'dry', line: 'V1 88 · VR 92 · V2 105 · flaps 1' };
  const onGround = (over = {}) => state({ cls: 'airliner', carb: false, ac: { onGround: true, pos: { y: 14 } }, to, roll: null, rto: null, wasAir: false, ...over });
  const chip = flagsFor(onGround()).find((f) => f.id === 'to');
  ok('chips: on the ground before the roll, the take-off line for this runway and weight (a button that opens the card)', !!chip && chip.text === 'V1 88 · VR 92 · V2 105 · flaps 1' && chip.act === 'realismCard' && chip.level === 'info');
  const shortChip = flagsFor(onGround({ to: { ...to, short: true, needM: 1240 } })).find((f) => f.id === 'to');
  ok('chips: lined up on a runway too short at this weight, it says so, in red, with what it needs', shortChip.level === 'bad' && shortChip.text === 'TOO SHORT FOR TAKE-OFF · 1,240 m needed');
  ok('chips: no take-off line in the air, during the roll, on a landing\'s roll-out or with the engines shut down', !flagsFor(state({ to })).some((f) => f.id === 'to') && !flagsFor(onGround({ roll: {} })).some((f) => f.id === 'to') && !flagsFor(onGround({ wasAir: true })).some((f) => f.id === 'to')
    && !flagsFor(onGround({ ac: { onGround: true, engineOn: false, pos: { y: 14 } } })).some((f) => f.id === 'to'));
  const rto = flagsFor(onGround({ rto: { above: true, v1: 88 } })).find((f) => f.id === 'rto');
  ok('chips: a take-off rejected above V1 says so (steady, red); below it, plainly', rto.level === 'bad' && /ABOVE V1/.test(rto.text) && flagsFor(onGround({ rto: { above: false } })).find((f) => f.id === 'rto').level === 'info');
  const C = cardCells(onGround(), { typeName: 'A320' });
  ok('the card: the take-off for this runway — V1, VR, V2, the flap and the runway needed — with the runway named', C.takeoff.cells.length === 5 && C.takeoff.cells[0].big === '88' && /V1/.test(C.takeoff.cells[0].small) && C.takeoff.cells[1].big === '92' && C.takeoff.cells[2].big === '105' && /runway 09 · 1,020 m ahead/.test(C.takeoff.title) && /held down to 88 kt/.test(C.takeoff.note), C.takeoff.title);
  const S = cardCells(onGround({ to: { ...to, short: true, needM: 1240 } }));
  ok('the card: "Runway too short at this weight", with what it needs and what there is', /^Runway too short at this weight: 1,240 m needed, 1,020 m ahead/.test(S.takeoff.note) && S.takeoff.level === 'bad' && S.takeoff.cells[4].level === 'bad');
  ok('the card: a light single shows no V1 and says why', cardCells(onGround({ cls: 'light', to: { ...to, v1: null, limited: false } })).takeoff.cells[0].big === '—' && /no V1/.test(cardCells(onGround({ cls: 'light', to: { ...to, v1: null, limited: false } })).takeoff.note));
  ok('the card: a helicopter has no take-off section', cardCells(state({ plane: false, to })).takeoff.cells.length === 0);
}
{
  // The table is the flight model's: three types measured again, as the tool does.
  const TOOL = await import(new URL('../../tools/vspeed-runs.mjs', import.meta.url).href);
  const M = await TOOL.modules();
  const prev = M.TER.MAP && M.TER.MAP.id;
  M.TER.applyMap('gateway');
  const drift = [];
  for (const id of ['skylark', 'a320', 'vanguard']) {
    const now = await TOOL.measureRow(M, id);
    const was = TB.VSPEED_RUNS[id];
    // What matters is the distance to go and to stop from the rotate speed, not each coefficient.
    const acc = (r) => R.accelDistM(r[0], r);
    const stp = (r) => R.stopDistM(r[0], r, { reactS: 0 });
    if (!now || Math.abs(acc(now) / acc(was) - 1) > 0.1 || Math.abs(stp(now) / stp(was) - 1) > 0.1) drift.push(`${id}: ${JSON.stringify(now)} against ${JSON.stringify(was)}`);
  }
  if (prev) M.TER.applyMap(prev);
  ok('V-speeds: the measured table has not drifted from the flight model (within 10%; node tools/vspeed-runs.mjs --write)', drift.length === 0, drift.join('; '));
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
