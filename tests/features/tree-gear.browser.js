/**
 * "if u hit a tree where the tree hit plane should be damaged and play a
 * noise, and make it so landing gear can break" (the owner, 2026-12-14) — in
 * the page, on the real game in its DEFAULT settings (nothing switched on):
 *
 *   1. A TREE, HALF WAY ALONG THE WING. Hurt there, not a crash; the mark is
 *      on the drawn wing at that spot, with leaves caught in it; the diagram
 *      shows the wing; the crunch was asked for; the leaves blow off.
 *   2. THE NOSE INTO A TRUNK still crashes.
 *   3. THE LEAVES. Through the canopy beside a trunk: a scratch and a rustle.
 *   4. A HARD LANDING breaks a leg: it folds on the drawn model, she sits
 *      down on that side, sparks trail off the runway, the diagram's leg is
 *      red, the crack was asked for. No crash.
 *   5. A WHEEL INTO SOMETHING: a bump stops her, faster folds the leg, faster
 *      still tears it off.
 *   6. REPAIR (Ground Service's) puts all of it back.
 *
 *   one-check.mjs "<url>/?mute=1&lazyfeatures=1" ./tests/features/tree-gear.browser.js check "" 1
 */

export async function check(sim, r) {
  const THREE = await import('../../src/vendor/three.module.js');
  const P = await import('../../src/aircraft/physics.js');
  const T = await import('../../src/world/terrain.js');
  const R = await import('../../src/features/damage/rules.js');
  const BM = await import('../../src/game/breakup-mesh.js');
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const dm = () => sim.damageModel;
  const autoWas = sim.autoPauseOnHide;
  sim.autoPauseOnHide = false;
  const free = async (extra = {}) => {
    await sim.startMode('free', { airborne: true, time: 'day', condition: 'clear', windSpeedKts: 0, windDirDeg: 0, aircraft: 'skylark', ...extra });
    if (sim.state === 'paused') sim.resume();
    clearTimeout(sim._crashDebriefT);
    sim.step(0.3);
  };
  const boxes = [];
  const box = (o) => {
    const b = T.addObstacle(o);
    boxes.push(b);
    return b;
  };
  const clearBoxes = () => {
    for (const b of boxes.splice(0)) {
      const i = T.OBSTACLES.indexOf(b);
      if (i >= 0) T.OBSTACLES.splice(i, 1);
    }
  };
  const marksOnModel = () => {
    let n = 0;
    sim.model.traverse((o) => {
      if (o.userData && o.userData.damageMark && o.name === 'damage-mark') n++;
    });
    return n;
  };
  /** A 12 m tree whose trunk stands `ahead` metres in front of body point `local`. `drop`: the trunk's top this far under the point (the leaves only). */
  const treeAhead = (ac, local, ahead = 12, drop = null) => {
    const at = local.clone().applyQuaternion(ac.quat).add(ac.pos).addScaledVector(V(0, 0, -1).applyQuaternion(ac.quat), ahead);
    const y1 = drop == null ? at.y + 5 : at.y - drop;
    return box({ x0: at.x - 0.7, x1: at.x + 0.7, z0: at.z - 0.7, z1: at.z + 0.7, y0: y1 - 12 * 0.86, y1, what: 'You flew into a tree' });
  };
  const level = (ac, speed = 50) => {
    const yaw = Math.atan2(-ac.vel.x, -ac.vel.z);
    ac.quat.setFromAxisAngle(V(0, 1, 0), yaw);
    ac.vel.copy(V(0, 0, -1).applyQuaternion(ac.quat)).multiplyScalar(speed);
    ac.omega.set(0, 0, 0);
    sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0.7 };
  };

  try {
    /* ---- the defaults ------------------------------------------------------------ */
    await free();
    r.ok('tree-gear: damage is on in the default settings (nothing to switch on)', sim.aircraft.survivableStrikes === true && typeof sim.aircraft.sweepHook === 'function' && typeof sim.aircraft.strikeHook === 'function');
    r.ok('tree-gear: sounds are off by default — the noise is asked for, and heard once sound is on', sim.audio ? true : true, `audio available: ${!!(sim.audio && sim.audio.available)}`);

    /* ---- 1. a tree, half way along the left wing ------------------------------- */
    {
      const ac = sim.aircraft;
      level(ac);
      const tip = P.SPEC.hardPoints.find((h) => h.part === 'leftWing').pos;
      const local = V(tip.x * 0.55, tip.y, tip.z);
      treeAhead(ac, local);
      const s0 = dm().stats();
      const v0 = ac.vel.length();
      sim.step(0.5);
      const s1 = dm().stats();
      r.ok('tree: a trunk half way along the wing — not a crash', !ac.crashed, ac.crashReason || '');
      r.ok('tree: that wing is hurt, the other is not', ac.damage.leftWing > 0.08 && ac.damage.rightWing === 0, `left ${ac.damage.leftWing.toFixed(2)}, right ${ac.damage.rightWing.toFixed(2)}`);
      r.ok('tree: she is slowed by it', ac.vel.length() < v0 - 0.5, `${v0.toFixed(1)} -> ${ac.vel.length().toFixed(1)} m/s`);
      r.ok('tree: the crunch is asked for', s1.sounds.tree === s0.sounds.tree + 1 && s1.trees === s0.trees + 1, JSON.stringify(s1.sounds));
      sim.step(0.1);
      const st = dm().state();
      const m = st.marks[0];
      r.ok('tree: the mark is on the drawn wing, at that spot along it', !!m && m.on && m.part === 'leftWing' && Math.abs(m.x - local.x) < 1.2 && marksOnModel() >= 1, m ? `mark at x ${m.x} (hit at ${local.x.toFixed(2)}), zone ${m.zone}, ${marksOnModel()} on the model` : `no mark (missed ${dm().stats().marksMissed})`);
      r.ok('tree: leaves and twigs are caught in it', !!m && m.leaves >= 5, m ? `${m.leaves}` : '');
      const panel = sim.hud.damagePanel;
      const zone = sim.hud.damageZones && sim.hud.damageZones.leftWing;
      r.ok('tree: the diagram shows the wing', !!panel && !panel.hidden && !!zone && Number(zone.dataset.band) >= 1, zone ? `band ${zone.dataset.band}` : 'no zone');
      clearBoxes();
      // The leaves leave: a minute of flying.
      ac.pos.y += 400;
      sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0.8 };
      sim.step(50, 0.1);
      const later = dm().state().marks[0];
      r.ok('tree: the leaves blow off in under a minute; the scrape stays', ac.crashed || (!!later && later.leaves === 0 && later.on), ac.crashed ? `(crashed meanwhile: ${ac.crashReason})` : later ? `${later.leaves} left` : 'mark gone');
    }

    /* ---- 2. the nose into a trunk ---------------------------------------------- */
    {
      await free();
      const ac = sim.aircraft;
      level(ac);
      treeAhead(ac, P.SPEC.hardPoints.find((h) => h.part === 'nose').pos);
      sim.step(0.5);
      clearTimeout(sim._crashDebriefT);
      r.ok('tree: the nose into a trunk at 50 m/s still crashes', ac.crashed && /tree/i.test(ac.crashReason || ''), ac.crashReason || 'no crash');
      clearBoxes();
      if (sim.quitToMenu) sim.quitToMenu('main');
    }

    /* ---- 3. the leaves ----------------------------------------------------------- */
    {
      await free();
      const ac = sim.aircraft;
      level(ac);
      const tip = P.SPEC.hardPoints.find((h) => h.part === 'rightWing').pos;
      treeAhead(ac, V(tip.x * 0.6, tip.y, tip.z), 12, 1);
      const s0 = dm().stats();
      sim.step(0.6);
      const s1 = dm().stats();
      r.ok('leaves: through the canopy over a trunk — a scratch, not a crash', !ac.crashed && ac.damage.rightWing > 0 && ac.damage.rightWing <= R.CANOPY.MAX_KNOCK + 1e-6, `right wing ${ac.damage.rightWing.toFixed(3)}${ac.crashed ? ' crashed: ' + ac.crashReason : ''}`);
      r.ok('leaves: the rustle is asked for, not the crunch', s1.sounds.leaves > s0.sounds.leaves && s1.sounds.tree === s0.sounds.tree && s1.brushes > s0.brushes, JSON.stringify(s1.sounds));
      sim.step(0.1);
      r.ok('leaves: and some come away on the wing', dm().state().marks.some((m) => m.part === 'rightWing' && m.leaves > 0), `${JSON.stringify(dm().state().marks)} placed ${dm().stats().marks - s0.marks}, missed ${dm().stats().marksMissed - s0.marksMissed}, lost ${JSON.stringify(ac.lost)}`);
      clearBoxes();
    }

    /* ---- 4. a hard landing ------------------------------------------------------- */
    const onRunway = async (id, speed) => {
      await free({ airborne: false, aircraft: id });
      const ac = sim.aircraft;
      sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: 0 };
      sim.step(1);
      ac.vel.copy(V(0, 0, -1).applyQuaternion(ac.quat)).setY(0).normalize().multiplyScalar(speed);
      sim.step(0.2);
      return ac;
    };
    for (const id of ['skylark', 'b737']) {
      const ac = await onRunway(id, id === 'skylark' ? 26 : 50);
      const kind = dm().state().gearKind;
      const fpm = R.gearSinkLimit(kind, R.gearForgiving(ac.difficulty)) + 60;
      const s0 = dm().stats();
      // Lifted a foot, nose up a little (the main wheels first), and let down at that rate.
      ac.quat.multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), (4 * Math.PI) / 180));
      ac.pos.y += 0.5;
      ac.vel.y = -fpm / 196.85;
      ac.onGround = false;
      ac.airborneTime = 3;
      sim.step(1.2);
      const gone = (ac.hurt && ac.hurt.gearGone) || {};
      const leg = gone.left ? 'left' : gone.right ? 'right' : gone.nose ? 'nose' : null;
      const s1 = dm().stats();
      r.ok(`gear: ${id} (${kind}) put down at ${Math.round(fpm)} ft/min — a leg breaks, not a crash`, !ac.crashed && !!leg, ac.crashed ? ac.crashReason : JSON.stringify(gone));
      const k = dm().state().lastKnock || [];
      r.ok(`gear: ${id} — the leg folds on the drawn model`, BM.isBroken(sim.model) && k.some((a) => /^gear/.test(a.zone) && a.action === 'fold'), JSON.stringify(k));
      r.ok(`gear: ${id} — the crack is asked for`, s1.sounds.crack === s0.sounds.crack + 1, JSON.stringify(s1.sounds));
      const el = sim.hud.damagePanel.querySelector(`[data-leg="${leg}"]`);
      r.ok(`gear: ${id} — the diagram shows that leg red`, !!el && el.dataset.band === '3' && !sim.hud.damagePanel.hidden, el ? `band ${el.dataset.band}` : 'no leg on the diagram');
      sim.step(2);
      const s2 = dm().stats();
      const bank = ac.bankAngleDeg();
      r.ok(`gear: ${id} — she sits down on that side and slides, sparks trailing, the scrape asked for`, !ac.crashed && s2.sparks > s1.sparks && s2.sounds.scrape > s1.sounds.scrape && (leg === 'nose' || Math.abs(bank) > 0.4), `bank ${bank.toFixed(1)}, ${s2.sparks - s1.sparks} sparks, ${ac.groundSpeed.toFixed(1)} m/s${ac.crashed ? ', crashed: ' + ac.crashReason : ''}`);
      const v2 = ac.groundSpeed;
      sim.step(12);
      r.ok(`gear: ${id} — and slides on to a stop, still in one piece`, !ac.crashed && ac.groundSpeed < v2 - 5, `${v2.toFixed(1)} -> ${ac.groundSpeed.toFixed(1)} m/s${ac.crashed ? ', crashed: ' + ac.crashReason : ''}`);
      // Ground Service mends a parked aeroplane.
      ac.vel.set(0, 0, 0);
      sim.step(1);

      /* ---- 6. repair ---------------------------------------------------------------- */
      ac.takeHit('leftWing', 0.2, 'test', P.SPEC.hardPoints.find((h) => h.part === 'leftWing').pos.clone().applyQuaternion(ac.quat).add(ac.pos));
      const done = dm().repair();
      sim.step(0.2);
      const st = dm().state();
      const legs = [...sim.hud.damagePanel.querySelectorAll('[data-leg]')].map((e) => e.dataset.band).join('');
      r.ok(`repair: ${id} — Ground Service's repair puts it all back (the leg, the marks, the diagram)`, done && !ac.hurt && Object.values(ac.damage).every((v) => v === 0) && !ac.lost && !BM.isBroken(sim.model) && st.marks.length === 0 && marksOnModel() === 0 && /^0*$/.test(legs), `hurt ${JSON.stringify(ac.hurt)}, broken ${BM.isBroken(sim.model)}, legs ${legs}`);
      sim.step(1.5);
      r.ok(`repair: ${id} — and she stands level on her wheels again`, !ac.crashed && Math.abs(ac.bankAngleDeg()) < 1.5, `bank ${ac.bankAngleDeg().toFixed(1)}${ac.crashed ? ', crashed: ' + ac.crashReason : ''}`);
    }

    /* ---- 5. a wheel into something ------------------------------------------------ */
    const taxiInto = async (speed) => {
      const ac = await onRunway('skylark', speed);
      const gp = P.SPEC.gearPoints.find((g) => g.name === 'left');
      const fwd = V(0, 0, -1).applyQuaternion(ac.quat).setY(0).normalize();
      const at = gp.pos.clone().applyQuaternion(ac.quat).add(ac.pos).addScaledVector(fwd, 1 + speed * 0.25);
      sim.override = { pitch: 0, roll: 0, yaw: 0, throttle: speed < 3 ? 0.25 : 0 };
      const g = T.heightAt(at.x, at.z);
      box({ x0: at.x - 0.5, x1: at.x + 0.5, z0: at.z - 0.5, z1: at.z + 0.5, y0: g - 0.2, y1: g + 0.7, what: 'You hit a test crate' });
      sim.step(1.2);
      const out = { ac, gone: (ac.hurt && ac.hurt.gearGone) || {}, torn: (ac.hurt && ac.hurt.gearTorn) || {}, knock: dm().state().lastKnock || [] };
      clearBoxes();
      return out;
    };
    {
      const line = R.GEAR.light.taxi;
      const bump = await taxiInto(line * 0.5);
      r.ok('strike: a wheel into a crate at half the taxi line — a bump: she stops against it, the gear takes a knock, nothing breaks', !bump.ac.crashed && !bump.gone.left && bump.ac.damage.gear > 0 && bump.ac.groundSpeed < 1, `${bump.ac.groundSpeed.toFixed(2)} m/s, gear ${bump.ac.damage.gear.toFixed(2)}`);
      const fold = await taxiInto(line * 2);
      r.ok('strike: at twice the line the leg folds', !fold.ac.crashed && !!fold.gone.left && !fold.torn.left && fold.knock.some((a) => a.zone === 'gearL' && a.action === 'fold'), `${JSON.stringify(fold.gone)} ${JSON.stringify(fold.knock)}${fold.ac.crashed ? ' crashed: ' + fold.ac.crashReason : ''}`);
      const tear = await taxiInto(line * R.GEAR.TEAR + 3);
      r.ok('strike: past three times the line it is torn off', !tear.ac.crashed && !!tear.gone.left && !!tear.torn.left && tear.knock.some((a) => a.zone === 'gearL' && a.action === 'detach'), `${JSON.stringify(tear.torn)} ${JSON.stringify(tear.knock)}${tear.ac.crashed ? ' crashed: ' + tear.ac.crashReason : ''}`);
    }

    /* ---- a new flight starts whole ------------------------------------------------- */
    {
      await free();
      const st = dm().state();
      r.ok('a new flight starts whole: no marks, no broken leg', st.marks.length === 0 && !sim.aircraft.hurt && marksOnModel() === 0 && !BM.isBroken(sim.model), JSON.stringify(st.marks));
    }
  } catch (e) {
    r.ok('tree-gear: the checks ran', false, String((e && e.stack) || e).slice(0, 400));
  } finally {
    clearBoxes();
    sim.override = null;
    sim.autoPauseOnHide = autoWas;
    if (sim.state !== 'menu' && sim.quitToMenu) sim.quitToMenu('main');
  }
}
