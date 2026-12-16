/**
 * REALISTIC MODE, HARD BUT FAIR, in the real page: a correctly flown take-off,
 * circuit and landing succeeds for a light aeroplane and for an airliner with
 * every one of Realistic's mechanics on (features/realism.js), through the
 * game's own loop — the HUD, the weather, the traffic, every feature running.
 *
 * The pilot is the scripted one the aircraft checks use (./circuit-pilot.js),
 * flown PROPERLY, as a player is asked to: by the reference card's speeds for
 * the weight it is at, the flaps only under their limits, rudder against the
 * slip, and never slower than 1.2 times the stall. It moves only the controls
 * (sim.override) and presses the gear key.
 *
 *   node one-check.mjs 'http://127.0.0.1:PORT/?mute=1' ./tests/features/realism-circuit.browser.js check "" 1
 *
 * The same in node, on a standard day, a hot day, a wet runway and a cold damp
 * one: tests/features/realism-flight.mjs.
 */
export async function check(sim, r, say) {
  const log = (m) => { if (say) say(`realism circuit: ${m}`); };
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const origAuto = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const was = { difficulty: sim.settings.difficulty, wx: sim.settings.wxEmergencies, live: sim.settings.liveWeather };
  const realRender = sim.renderer.render;
  const M = {
    pilot: await import('./circuit-pilot.js'),
    types: await import('../../src/aircraft/types.js'),
    terrain: await import('../../src/world/terrain.js'),
    core: await import('../../src/features/realism/core.js'),
    rules: await import('../../src/features/realism/rules.js'),
  };
  const KT = 1.94384;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const N = 'realism circuit';
  try {
    sim.settings.wxEmergencies = 'off';
    sim.settings.liveWeather = 'off';
    sim.applySetting('difficulty', 'realistic');
    for (const [id, name] of [['skylark', 'a light aeroplane (the Skylark)'], ['a320', 'an airliner (the A320)']]) {
      log(id);
      await sim.startMode('free', { aircraft: id, map: 'kestrel', time: 'noon', condition: 'clear', windSpeedKts: 0, airborne: false, taxi: false });
      sim.step(1.5);
      const ac = sim.aircraft;
      const rx = ac.rx;
      r.ok(`${N}: ${name} is on Realistic with its mechanics attached`, !!rx && sim.settings.difficulty === 'realistic' && ac.mode === 'realistic');
      if (!rx) continue;
      const card = M.core.speedsNow(sim);
      const R = M.terrain.AIRPORT.runway;
      const runway = { x0: R.cx - R.length / 2, z0: R.cz, headingDeg: 90, length: R.length, elev: M.terrain.heightAt(R.cx, R.cz) };
      const perf = { ...M.types.performanceFor(id), stallClean: card.vs1, stallLanding: card.vs0 };
      const pilot = M.pilot.circuitPilot({
        ac, runway, perf, giant: false, heightAt: M.terrain.heightAt,
        gear: (down) => { if (ac.gearDown !== down) sim.tap('KeyG'); },
        flaps: (s) => { if (s <= ac.flapStep() || ac.ias * KT < card.vfe[Math.max(0, s - 1)] - 3) ac.setFlaps(s); },
      });
      const proper = (c) => {
        if (ac.onGround) return c;
        const o = { ...c, yaw: clamp((ac.beta || 0) * 4.5, -1, 1) };
        const floor = ((ac.flaps > 0.5 ? card.vs0 : card.vs1) * 1.2) / KT;
        if (pilot.phase !== 'flare') {
          o.pitch = Math.min(o.pitch, clamp(0.1 + (ac.ias - floor) * 0.04, -0.25, 0.75));
          if (ac.ias < floor) o.throttle = 1;
        }
        return o;
      };
      const out = {};
      const CTRL = {};
      Object.defineProperty(CTRL, 'pitch', { enumerable: true, get() { Object.assign(out, proper(pilot.step(1 / 30))); return out.pitch; } });
      for (const k of ['roll', 'yaw', 'throttle', 'brakes']) Object.defineProperty(CTRL, k, { enumerable: true, get() { return out[k]; } });
      sim.renderer.render = () => {};
      sim.override = CTRL;
      sim.rxLog = [];
      let secs = 0;
      let maxBrake = 0;
      try {
        while (!pilot.done && secs < 900) {
          sim.step(0.5, 1 / 30);
          secs += 0.5;
          clearTimeout(sim._crashDebriefT);
          if (ac.rx) maxBrake = Math.max(maxBrake, ac.rx.brakeC);
          if (ac.crashed) pilot.fail(`crashed: ${ac.crashReason} (${pilot.phase})`);
          if (sim.state !== 'flying' && !ac.crashed) pilot.fail(`left the flight (${sim.state})`);
          if (secs % 30 === 0) await wait(0);
        }
        if (!pilot.done) pilot.fail(`timed out (${pilot.phase})`);
      } finally {
        sim.override = null;
        sim.renderer.render = realRender;
      }
      const S = pilot.state;
      const half = (R.halfWidth || 17) - 2;
      r.ok(`${N}: ${name} takes off, flies the circuit and lands on Realistic, stopping on the runway`,
        pilot.ok && !ac.crashed && S.stopAlong < runway.length && Math.abs(S.stopCross) < half,
        `${Math.round(secs)} s; runway ${ac.rx ? ac.rx.grip : '?'}, ${ac.rx ? Math.round(ac.rx.oatC) : '?'} C; ${pilot.log.filter((l) => /airborne|final|touchdown|stopped|crash|timed|left/.test(l)).join('; ')}`);
      const x = ac.rx;
      r.ok(`${N}: ${name}: nothing broke and the brakes stayed under their fade`,
        !!x && x.flapsJam == null && !x.gearHurt && !x.tyreBurst && x.gStage === 0 && maxBrake < M.rules.BRAKE.fadeFrom,
        `brakes peaked ${Math.round(maxBrake)} C; said: ${(sim.rxLog || []).join(', ') || 'nothing'}`);
    }
  } finally {
    sim.rxLog = null;
    sim.settings.wxEmergencies = was.wx;
    sim.settings.liveWeather = was.live;
    sim.applySetting('difficulty', was.difficulty || 'normal');
    sim.autoPauseOnHide = origAuto;
    try { sim.quitToMenu('main'); } catch (e) { /* already */ }
  }
}
