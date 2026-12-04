# Cockpits — family table and framework API

Stage: COCKPIT FRAMEWORK + LIGHT AIRCRAFT (brief item 2). Branch `cockpit-core` off `dd8f921`.
A copy of this file lives in the repo at `src/aircraft/cockpit/README.md` (kept in step).

## 1. Inventory at dd8f921 (what every aircraft gets today)

There is ONE cockpit (`src/aircraft/cockpit.js`, `createCockpit({ highContrast, type })`). It picks a
"style" from `type.class` in `COCKPIT_STYLES` (trainer / tourer / airliner / fighter / carrier) — which only
changes the stick (yoke or centre stick), the levers (prop trio / 1 / 2 thrust levers), two colours and
the canvas panel layout ('classic' six-pack or 'glass' PFD). The 3D shell (box walls, two posts, a flat
roof, a 1.46 x 0.73 m canvas panel 1 m ahead) is the same box in every aeroplane and ignores the exterior:
classes with no style (Helicopter, Racer) silently get the trainer's (yoke + propeller levers in the
Skyhook and in Air Massimo).

Eye = where main.js seats the camera (`eyeFor(model, S.eye * S.scale)`), metres, model frame (-Z forward).
main.js places the cockpit group so its own `TRAINER_EYE (-0.24, 0.46, 0.06)` lands on that eye, at life
size (scale 1 / shape.scale on the civil models, 1 on fleet-pack models).

| type | name | class | FAMILY | today's cockpit (style / panel / stick) | eye (m) | exterior windscreen — drawn by |
|---|---|---|---|---|---|---|
| skylark | Skylark 172 | Trainer | **light** | trainer / six-pack / yoke + 3 levers | -0.24, 0.46, 0.06 | civil hull `models/skylark.js`: wrap-round windscreen z -0.99..-0.46 (ctr->ws, thin centre strip), 2 door windows a side (roof->belt), rear window behind the wing, roof = wing underside; firewall cap z -1.02 |
| courier | Kestrel Courier | Tourer | **light** | tourer / six-pack / yoke + 3 levers | -0.26, 0.48, -0.05 | civil hull `models/courier.js`: windscreen z -1.28..-0.66 (ctr->ws), 3 side windows a side (roof->belt), metal roof, low wing; firewall cap z -1.3 |
| tempest | Tempest WR-4 | Tourer | **light** (twin turboprop) | tourer / six-pack / yoke + 3 levers | -0.49, 0.74, -1.93 | civil hull `models/tempest.js` (x1.75): windscreen z -1.7..-1.32 (ctr->ws), flight-deck side windows z -1.26..-0.74 (fdTop->fdBot), survey window row behind; radome nose, NO firewall cap |
| meridian | Meridian 220 | Airliner | airliner | airliner / glass PFD / yoke + 2 thrust | -0.62, 0.62, -3.08 | civil hull `models/meridian.js` (x2.05): windscreen z -2.74..-2.44 + 2 flight-deck side windows; (pack when "fleet models" is on: canopy kind 'airliner' z -12.8..-10.25) |
| a320 | Airbus A320 | Airliner | airliner | airliner / glass / yoke + 2 | -0.52, 0.60, -13.35 | fleet pack `fleet/extra/airliners.js` (canopy null; windscreen panels on the nose) |
| b747 | Boeing 747 | Airliner | airliner | airliner / glass / yoke + 2 | -0.55, 3.55, -27.4 | fleet pack (upper deck) |
| a380 | Airbus A380 | Airliner | airliner | airliner / glass / yoke + 2 | -0.60, 0.90, -30.9 | fleet pack |
| vanguard | Vanguard F-1 | Fighter | fighter-jet | fighter / glass / centre stick + 1 | 0, 0.65, -3.1 | fleet pack `aircraft-combat.js`: bubble canopy z -4.55..-1.28, w .56 h .59 base .21 |
| osprey | Osprey CV | Carrier | fighter-jet | carrier / glass / centre stick + 1 | 0, 0.73, -2.85 | fleet pack: bubble z -4.26..-1.42, w .64 h .62 base .25 |
| nightjar | Nightjar B-2 | Fighter | fighter-jet (bomber flight deck) | fighter / glass / centre stick + 1 | -0.37, 0.54, -4.53 | fleet pack flying wing, canopy null (flush cockpit windows) |
| f22 | F-22 Raptor | Fighter | fighter-jet | fighter / glass / centre stick + 1 | 0, 1.02, -6.2 | fleet pack `fleet/extra/fighters.js`: bubble z -7.75..-3.6, w .52 h .78 base .62 |
| f35b | F-35B | Fighter | fighter-jet | fighter / glass / centre stick + 1 | 0, 1.02, -5.45 | fleet pack: bubble z -6.6..-3.6, w .5 h .72 base .62 |
| fa18 | F/A-18 Hornet | Carrier | fighter-jet | carrier / glass / centre stick + 1 | 0, 0.98, -5.9 | fleet pack: bubble z -7.1..-4.0, w .5 h .64 base .55 |
| massimo | Air Massimo | Racer | special (racer) | NO style -> trainer / six-pack / YOKE + prop levers | 0, 0.85, -6.8 | fleet pack: bubble z -8.3..-4.6, w .44 h .5 base .5 |
| harrier | Skyhook H-3 | Helicopter | special (helicopter) | NO style -> trainer / six-pack / YOKE + prop levers | -0.28, 0.50, -1.13 | Blender heli (`vehicles/blender-models.js`), else civil hull `models/skyhook.js`: wrap windscreen z -2.1..-1.0, chin windows, 2 doors a side |
| tpose | T-Pose Harrison | Racer | **excluded** (Harrison builder: view from his head; eject.js hides `sim.cockpit` in the cockpit view) | — | 0, 2.7, -0.34 | none |

Light family = skylark, courier, tempest (this stage). Airliner, fighter-jet and special families keep
today's cockpit (the `generic` builder, unchanged) until their builders replace it.

## 2. Framework (src/aircraft/cockpit/ + the entry point src/aircraft/cockpit.js)

```
src/aircraft/cockpit.js          entry: createCockpit({ highContrast, type, model }) + re-exports
src/aircraft/cockpit/families.js FAMILY table, cockpitFamily(type), registerCockpitBuilder(), builderFor()
src/aircraft/cockpit/space.js    cockpitSpace(type, model): eye/scale maths; exteriorGroup(); glazingOf()
src/aircraft/cockpit/canopy.js   THE WINDOW-FRAME HOOK: interior skin/frames/reveals/glass from the exterior glazing
src/aircraft/cockpit/paint.js    shared canvas painting (bezels, dial faces, labels, needles, panel base)
src/aircraft/cockpit/gauges.js   steam gauges as static art + mesh needles/cards (no per-frame canvas uploads)
src/aircraft/cockpit/panel-canvas.js  InstrumentPanel: today's canvas panel (classic + glass PFD), kept as-is
src/aircraft/cockpit/common.js   shared 3D parts + behaviours: materials, warning lamps + master caution,
                                 rain on the glass, yoke / stick / levers / pedals, lighting, blackout
src/aircraft/cockpit/generic.js  today's cockpit, the fallback for every family without a builder
src/aircraft/cockpit/light.js    LIGHT family builder (skylark, courier, tempest)
```

### Choosing a builder
`createCockpit({ highContrast, type, model })` -> `builderFor(type)` -> `builder(ctx)` -> THREE.Group.
`ctx = { type, model, highContrast, family, space, glazing }`. Unknown/failed builder -> `generic` (a throw
in a family builder is caught, logged once, and the generic cockpit is built instead — a new builder can
never take the cockpit view away).

`registerCockpitBuilder(family, fn)` — a family stage adds its file and one import in cockpit.js.
`FAMILY` maps type ids (and classes as fallback) to 'light' | 'airliner' | 'jet' | 'heli' | 'racer' | 'none'.

### The group contract (what main.js, features and tests rely on — unchanged)
- group.name 'cockpit'; main.js positions/scales it so cockpit-local `TRAINER_EYE` is the pilot's eye.
- `userData.update(dt, ac, weather, sim?)` per frame while in the cockpit view (sim = the game; optional).
- `userData.panel` with `.texture` (selftest), `userData.panelFace` (mesh), `userData.warnings` (lamp list
  `{ key, label, mat }`, read by tests/playtest.js), `userData.family`, `userData.builder`.
- `userData.stick` (jets) / `userData.throttle2` as before for the generic builder.

### space.js — the eye/scale maths, once
`cockpitSpace(type, model)` -> `{ k, eye, toLocal(v), exteriorGroup() }`:
k = 1 for fleet-pack models else `shape.scale`; eye in metres in the model frame (same `eyeFor` main.js uses).
`exteriorGroup()` is a Group inside the cockpit whose children are authored in the MODEL's own units
and frame (shape units for civil models), so interior geometry derived from the exterior lands exactly on it.

### canopy.js — the window-frame / canopy hook
`glazingOf(type, model)` describes the exterior glass the cockpit must match, from (in order):
1. the civil hull the exterior was lofted from (`model.userData.cabinHull`, set in model.js buildCivil;
   civil-kit.js hull() now exposes `glazing: { lines, windows, at(name, z) }`), or
2. the fleet pack's `config.canopy` (`{ kind, z0, z1, width, height, baseY }`), or
3. a default box cabin from the shape.
`interiorShell(glazing, opts)` builds, in exterior units: the inner skin (inset `t` from the outside skin,
wound inwards, vertex-coloured headliner / sidewall / carpet), the window OPENINGS cut on exactly the
exterior's window lines (grid aligned to them, so edges are clean), a dark FRAME band round every opening,
the REVEAL (the skin's thickness, inner edge to outer glass edge), front/back bulkheads from the section,
and the inside GLASS panes (rain droplets + a faint sheen) per opening. Returns
`{ group, windscreen: { z0, z1, baseY(x), ... }, sectionAt(z), halfWidthAt(z, y) }` for builders to fit the
panel, glareshield and posts.
Families with canopies (bubble, airliner flight deck) use the same entry point with their own glazing kind.

### Instruments — cheap by construction
- paint.js: static art painted ONCE into a canvas (bezels, faces, ticks, placards, radios).
- gauges.js: per frame only transforms/uniforms — needle meshes rotate, the attitude ball is a disc whose
  texture matrix moves (pitch) and turns (bank), the heading card turns, the slip ball slides. No canvas
  repaint, no texture upload per frame. Small number windows (e.g. altimeter drum) are a tiny canvas
  repainted at most 10 Hz only when the number changes.
- panel-canvas.js: the old 1600x800 canvas panel (30 Hz repaint) stays for the generic builder only.

### Behaviours every builder keeps (common.js)
warning lamps (ENGINE/FUEL/PITCH/ICE/GEAR/BRAKES/ENG ROUGH/TYRE from `ac.failures`, low fuel < 7.5 %) +
flashing MASTER CAUTION; gear / flap indicators; autopilot (AP lamp on the panel when `sim.autopilot.engaged`);
instrument blackout (`sim.instrumentBlackout > 0`, lightning or mayday: needles drop, faces go dark, lamps
off); rain droplets on the glass (`weather.cond.rain`, scroll with airspeed); the cockpit-camera toggle
(C / realistic cockpit — main.js only toggles `visible`); iPad (no hover/pointer dependence; same cost).

## 3. Light family (this stage)
From the pilot's seat, matching each exterior from inside: interior skin with the real window openings,
frames, door posts and centre strip, padded glare-shield sitting on the windscreen's lower edge, a
type-specific panel (six-pack in front of the left seat, radio stack, engine gauges, switches), two yokes,
throttle/mixture plungers (Skylark), throttle/prop/mixture + gear lever (Courier), twin power/condition
quadrant (Tempest), flap lever + indicator, trim wheel, fuel selector, rudder pedals, seats, wet compass,
sun visors, eyeball vents, door handles.

## 4. Proof
First-person shots of every light type (day, dusk, rain) vs dd8f921; cockpit frame time with 4x CPU throttle;
node checks (tests/features/cockpits.mjs) + browser checks (tests/features/cockpits.browser.js in CHECKS);
one full self-test at the end.

## 5. Cockpits v2 (feat/cockpits-v2, 2026-10-16): every family has its own room

The owner, after looking at another game's cockpit: "can you look at their cockpit model and look at it and
make it better for us". Reference shots of that game's F/A-18, F-22 and 777 were taken (looked at, nothing
copied). What makes theirs read well: a strong canopy bow framing the top of the view, the HUD's two posts and
glass standing on a thick padded glareshield, square screens in chunky bezels with push-buttons, real content on
the screens (map, pitch ladder, engine dials), the 777's mode-control panel on the glareshield with live
numbers. Where theirs is weak, and ours now is not: one fighter cockpit shared by every jet (even the bow is
painted the same blue), frames that match no exterior, no sun or shadow inside, flat green-only screens, an
airliner with no overhead, no pedestal, no seats and no sense of size.

| family | builder | types | the room is cut from |
|---|---|---|---|
| light | light.js | skylark, courier, tempest | the civil hull (canopy.js interiorShell) |
| jet / racer | jet.js | vanguard, osprey, f22, f35b, fa18, massimo; nightjar (two-seat deck) | the pack's canopy ellipsoid (`config.canopy`); the Nightjar's four flat panes |
| airliner | flightdeck.js + deck-skin.js | meridian, a320, b747, a380 | the exterior's hull and its six panes in (z, s) (`userData.flightDeck.hull/quads`, airliner-parts.js glazing) |
| heli | heli.js | harrier | the Skyhook hull (models/skyhook.js `skyhookHull()`, also when the Blender model draws the outside) |
| none | — | tpose | (his own head) |

Shared: `kit.js` (PBR finishes, bezels, seats, sticks, levers, painted switch panels, `mergeStatic` — every part
that never moves merged per material — and `seeThrough`, which hides the exterior's tinted canopy and dummy seat
from a camera inside it, per draw), `displays.js` (PFD, ND, EICAS, systems, MCP/FCU, CDU, jet ADI/HSI, moving
map from the minimap's own chart, engines/fuel/stores, UFC, the racer's screen, the HUD), `DisplayBus` (each
screen ~12 Hz, the one that has waited longest first, at most two a frame; no DOM per frame).

Per type: jets get a bubble canopy with sill rails and (F/A-18, Osprey, F-35) a bow with mirrors, a HUD with
its combiner and posts (the F-35 a helmet-style frameless one), the type's screen layout (hornet / viper /
raptor / panoramic / racer), consoles, a centre or side stick, a throttle, an ejection seat's edges and handle.
Airliners: a glareshield across the windscreens' sills with the MCP/FCU and EFIS panels, six screens
(PFD/ND each side, EICAS and systems centre), the pedestal with one thrust lever per engine, flap and speed
brake levers, CDUs, Boeing trim wheels, yokes (747, Meridian) or side-sticks (A320, A380), two seats, side
consoles with tillers, the overhead panel, the aft bulkhead with the door, breakers and the observer's seat.
The helicopter: chin bubbles at the pilot's feet, a hood over a narrow console, the six, dual tach, torque,
TOT, fuel and a small map, cyclic, collective (rises with the lever), pedals.

Light: the sun's shadow map is pulled in to 16 m round the pilot's eye while the cockpit view is up (sky.js
`setShadowReach`), so frames and the glareshield throw sharp shadows inside. Head look: the mouse with free
look (as before), and a finger dragged across the picture in the cockpit view (input.js `touchLook`).

Checks: tests/features/cockpits.mjs section 7 (every type has its builder; screens read the sim's own
numbers; no geometry within 10 cm of the eye in either view; canopy/panes open and no daylight through the
tub or the walls; the HUD's scale from its distance; the exterior glass hidden from inside only; lamps,
blackout, controls).

### Seen in the game (what the real renderer showed, and the fixes)
- The exteriors run on through the cockpits (a fighter's fuselage bulges up under its canopy; the 747's main
  deck runs under its upper-deck flight deck; the Blender helicopter has a cabin of its own; the Skylark's
  airframe behind the head). `kit.js carveExterior(model, box)`: every exterior mesh reaching into the
  cockpit's box carries six clipping planes (clipIntersection) that are moved onto the box for a camera inside
  it — and for the sun's shadow while it is — and out of the way for every other camera: one shader, no
  per-draw switch. Meshes wholly inside the box are not drawn while the camera is in the seat
  (`userData.viewing(seated)`, called by main.js every frame). main.js sets `renderer.localClippingEnabled`.
- The fleet landing spot sat halfway along the nose (beside the pilot) and floodlit the panel; its beam starts
  at the nose tip now (model-adapter.js addLights). The lamp sprite stays where the model puts it.
- Airliner screens sit low under the big windows, so a cockpit may set `userData.viewPitchDeg` (how far down
  the cockpit view looks; camera.js `cockpitPitchDeg`): the airliners work it out so the realistic view
  holds the screens (A320 about 14), capped at 15 (`VIEW_PITCH_MAX`; at the old cap of 20 the 747's and
  the Q400's horizons sat a fifth of the way down the picture); everything else keeps 8.
- The eye sits where the exterior's config says (`eye` in src/aircraft/extra/*.js, types.js for the civil
  kit): the wave-9 views lane moved the An-225, C-5, C-17, B-1B, Concorde, 737, Q400, Meridian and Courier
  eyes (and widened four giants' windscreen inboard corners) so each has 8+ degrees of clear windscreen
  above the eye line and the nose drops away 8+ degrees below it. tests/features/cockpits.mjs holds the
  bands (`VIEW_BANDS`) and measures them the way the checker did: rays from the eye, 0.5 degrees apart.
  It also holds the captain's PFD in the default view (90 % of it in the cockpit view, 60 % in the
  realistic one): the panel hangs under the sill, so an eye pushed far forward or up for the view over
  the nose loses the screens off the bottom of the picture (the first C-17/737/Q400/Meridian moves did).
- Cost: screens repaint only when what they show changed (a signature of the numbers they draw, at least
  once a second), at their own rates, on 3/4-size canvases; only parts big enough to see cast shadows.


### Second pass (2026-10-17): what the shots and the frame clock found
- **Needles that did not move.** `mergeStatic` took every gauge needle off its pivot into the room's merged
  mesh (the Skyhook's whole panel, the Vanguard's standby three): the pivot turned, the needle stayed
  painted where it was built. Everything in gauges.js that moves is flagged `userData.dynamic`, and a part
  hidden at build time (an OFF flag, a dead screen's cover, a lamp) is never merged. The node check now
  watches what a flight moves and fails on any of it with nothing left to draw.
- **The Tempest's power and condition levers** started with no position, eased to NaN on the first frame
  and were never drawn. The NaN check read last frame's matrices; it refreshes them first now.
- **The guidance rails** (navguide.js) are drawn without the depth test so they glow over hills; from the
  seat that painted two cyan stripes across every panel. In the cockpit view they take the depth test.
- **The Hornet's centre** (F/A-18, Osprey): the bare panel between the DDIs read as a dead screen in the
  sun; it is the up-front keypad now, painted once into the panel (no draw).
- **The Courier's air vent** hung in the side window (its roof is too narrow outboard of the visor); it goes
  inboard there.

#### The cost, made no more than the follow view's
| what | where | draws saved |
|---|---|---|
| merge at all (the light builder never did) | light.js | Skylark 85 -> 62 meshes |
| merge inside every moving part, in its own frame (`keepApart` for seats) | kit.js mergeStatic | 2-6 |
| the panel's hubs and fittings merge with the room | jet, flightdeck, heli | Skyhook 42 -> 36 |
| every needle of a panel is ONE mesh, its vertices moved on the CPU only when a pivot turned | gauges.js `_batch` | 9-13 |
| every moving part (yokes, sticks, levers, pedals) is one SKINNED mesh per material, the parts its bones: the GPU moves each piece by its part's own transform; the originals stay in the tree on layer 31 (no camera, shadow or ray) | kit.js `batchMovers`, cockpit.js | 6-15 |
| the cockpit's solid parts draw first (render order -100, after the sky): the panel fills the depth buffer before the island, so a chip that shades in draw order skips the terrain behind it | cockpit.js `COCKPIT_FIRST` | (GPU) |

#### Measured (2026-10-17, Medium, realistic cockpit view vs the follow view)
Headless Chrome on the M1 Pro (ANGLE/Metal), 1280 x 713, world built at Medium; 8 interleaved blocks of 24
frames per view, each frame `sim.update(1/60)` + draw + a 1-pixel readback (so "frame" includes the GPU).
Medians; the Mac was busy with other builders' browsers, so +-0.3 ms is noise. Scratch script:
`scratchpad/cp2/verify.mjs` (open, shots, then timing in one browser).

| type | draws follow / cockpit | CPU ms follow / cockpit | frame ms follow / cockpit | frame mean follow / cockpit |
|---|---|---|---|---|
| Skylark | 259 / 264 | 4.2 / 4.6 | 9.4 / 9.6 | 12.5 / 10.7 |
| Courier | 261 / 275 | 4.1 / 4.5 | 9.1 / 9.1 | 12.3 / 10.9 |
| Skyhook | 261 / 266 | 4.1 / 4.6 | 9.5 / 10.1 | 10.1 / 10.7 |
| F/A-18 | 311 / 278 | 4.7 / 5.1 | 10.2 / 10.6 | 15.7 / 18.7 |
| F-22 | 305 / 273 | 4.7 / 5.0 | 10.7 / 9.9 | 13.4 / 11.0 |
| 747 | 310 / 270 | 4.7 / 4.8 | 10.8 / 9.9 | 12.5 / 11.9 |
| A320 | 287 / 271 | 4.5 / 4.8 | 10.2 / 9.2 | 12.6 / 11.6 |

Before this pass the Skylark's cockpit was 290 draws and the jets' about 280; the whole frame is now the
follow view's within the noise, and the mean frame is lower in the cockpit for five of the seven. What is
left on the CPU side (0.1-0.5 ms) is the cockpit's own update (its screens, ~0.1 ms) and its shadow
casters; on a chip that shades in draw order the cockpit-first draw order also skips the terrain under
the panel, which the M1 (a tile renderer that already hides it) cannot show.

## 6. Every aircraft, sized by the real one (w8-cockpit, 2026-10-24)

The fleet added after v67 had no row in the family table and fell to the generic box. Now every type
has its family room, cut from its own exterior (`.claude/devtools/briefs/cockpit-refs.md` holds the
reference photographs, licences and the layout notes each room follows):

| types | family | what the photographs added |
|---|---|---|
| b737, a321, b787, a350, b777, q400, concorde, belugaxl, dreamlifter, an225, c5, c17, b1b | airliner (flightdeck.js) | per-type `AIRLINER` character: yoke / side-stick / **centre stick** (C-17, B-1B), one thrust lever per engine (six on the An-225), the Q400's **condition levers**, an **overhead HUD** (787, C-17), screen sizes, map ranges, the maker's colours; the B-1B's exterior (lancer.js) now publishes its deck hull + panes like the airliners |
| a10 | jet (jet.js) | `JET.a10`: Hornet-style MFCDs round the UFC, centre stick, two throttles, grey-green, no bow |
| bell407, r44, h145, aw139, uh60, ch47, ah64 | heli (heli.js) | per-type `HELIS`: **glass** (PFD + map screens in front of the pilot) on the H145/AW139/UH-60/CH-47/AH-64, round dials on the Bell and the R44, the Apache's **tandem** seat (no second seat or pedals; its panel close and low under the divider between the two canopies, its own canopy glass to the top from inside, no overhead strip, the view pitched 20 degrees down to the screens), a panel wide enough to reach the Black Hawk's and Chinook's outboard seats; the UH-60's and CH-47's eyes lowered under their roofs (extra/helis.js) |

Checks (tests/features/cockpits.mjs): every roster type in the table and in the Low budget (≤ 60 draws,
≤ 40k triangles, ≤ 10 screens, two repaints a frame); each airliner's deck width within 45–100 % of the
published fuselage width and ordered regional < narrow < wide; the real controls per type (stick kind,
lever count, condition levers, HUD); gear lever and levers move; chin windows sampled on each hull's own
lines. Browser (cockpits.browser.js): b777, q400, c17, b1b, a10 and uh60 join the game-side check.
Measured on the node build: airliners 48–53 draws / 19–25k triangles, jets 24–33 / 10–12k, helicopters
26–30 / 12–33k (the Chinook's long hull is the biggest room).

## 7. Dressed, and checked moving (cockpits-2, 2026-11-05)

`src/features/cockpit-dress.js` + `cockpit-dress/art.js`, loaded with the features (never in the first-load bundle),
finishes the room the first time the player sits in it. It reads `userData.layout` and `userData.printed`, which the
builders publish. Fill (emissive only, no new program), plates and live dials painted into the panel's canvas
(`panel.faceGlow` keeps them dark at night), the overhead and pedestal reprinted per maker, padded walls and door cards.
2 draws at most on Low, 3 elsewhere.

"COCKPIT DOESNT EVEN UPDATE": `tests/features/cockpit-dress.browser.js` changes the state through the game's own
controls and watches each screen's canvas, its upload and the frame buffer, every part flagged moving and the needle
batches, High and Low, clean and realistic, and after `remountCockpit()`. Across the whole fleet nothing was stuck but
the Skylark's suction needle (fixed); the autopilot panel shows what is SET, so it stands until someone sets it.

## 8. Cockpits plus (feat/cockpits-plus, 2026-11-11): a pilot, bezels, the night

The owner: "improve cockpits a lot". `src/features/cockpit-plus/` is fetched by cockpit-dress.js the first time
anyone sits in a cockpit (never in the first-load bundle) and only touches the cockpit in view.

| part | file | what |
|---|---|---|
| pilot | pilot.js | one skinned, vertex-coloured mesh (one draw): torso and harness, arms, gloved or bare hands, legs, boots. Each frame its bones are posed from the controls the room just moved: a fist round each grip (found from the movers' own geometry — top of a stick or lever, the outer horn of a wheel, the end of a collective, across two thrust levers), the arm reaching it by two-bone IK from a shoulder under the eye (the realistic view's eye when that view is on), boots on the captain's pedals. Light: both hands on the wheel; two-crew decks: left hand on the yoke / side-stick / stick, right on the thrust levers; jets: stick and throttle; helicopters: cyclic and collective. Outfits per family (`OUTFIT`). |
| bezels | bezels.js | every round dial a GaugePanel paints (gauges.js `_dial` records them; the dress's standby dials too) gets a raised bezel with four case screws (instanced, one draw) and, off Low, a cover glass (instanced, additive black glass: only the environment map's reflection and the sun's glint show, so it moves with the head for no texture). |
| night | night.js | under a roof the cabin sees little of the night sky: every surface's colour is turned to `NIGHT.roof` of itself at night (`roofDusk` at sunset), eased; surfaces ahead of the seat below the glareshield take the flood (warm white; cool white in fighters) as emissive. It takes over the dress's fill (same materials, one owner). Lamps and lit buttons keep their own emissive. |

Cost (tests/features/cockpit-plus.mjs, every roster type): High at most 3 draws more, Low at most 2 and under 4,000
triangles more. Per frame: the pilot's ~20 bones (matrix sums), no upload.

## 9. Cockpits, deeper (feat/cockpits-v3, 2026-11-17): window light, fittings, proud switches, sun in the cabin

The owner: "make better cockpits". `src/features/cockpit-deep/` comes with cockpit-plus (its index.js calls
`deep()` first, so the pilot sits in the finished room and the night dims all of it); never in the first-load
bundle; it only touches the cockpit in view.

| part | file | what |
|---|---|---|
| bake | bake.js | Daylight comes in through the room's own panes and falls off: for every vertex of every opaque surface, what it sees of sample points on the glass meshes (a dome over the seat under a bubble canopy), by distance and facing, plus a footwell term under the glareshield; written into vertex colours once. Coarse meshes (a coaming's top) are lit evenly, so no bright wedge. `BAKE.gain`: an airliner's liner was authored light grey and drawn through the dark panel map with no gain, so every flight deck was charcoal; the bake gives it the gain. Nothing a frame, no light, no texture. |
| fittings | fittings.js | Per family, placed by the room itself (pane vertices, a ray to the wall, the printed sheet): airliner standby compass, grab handles, eye-reference beads, MASTER WARN/CAUT caps, air outlets, sliding-window handles, a cup; light door handles, window latches, a headset on the coaming, hand mic, dome light; jet AoA indexer, standby compass, coaming grab rails, canopy handle and lock, mask hose; helicopter overhead levers, compass, door handles. `gaskets()`: a rubber seal along every pane's outline. A part whose place cannot be found is left out. |
| switchgear | switchgear.js | Every printed toggle, knob and push-button on the overhead, pedestal, a fighter's consoles and the EFIS panels gets its solid part where the print has it: `art.js overheadSpots / pedestalSpots` for sheets the dress reprinted (`userData.printed.dressed`), `gridSpots` (kit.js switchPanelMaterial's generator, replayed) for the rest. The test paints each sheet into a recording canvas and holds every spot to the paint. |
| parts | parts.js | All of the above is ONE vertex-coloured mesh: one draw. |
| rain | rain.js | The panes' droplet layer redrawn as water (dark lens edge, glint, the big drops run with a tail). Same material and panes; not on Low. |

Also: `world/sky.js setShadowReach` now draws the shadow DEPTH in round the seat too (`SEAT_DEPTH`). The depth
bias is a fraction of near..far, and -0.0006 of 1,399 m was 84 cm: nothing nearer than that to a surface ever
shaded it, so from the seat nothing cast a shadow on anything (measured: toggling the sun's shadows changed no
pixel of the cockpit). Now the window posts, the roof and the glareshield shade the cabin and the sun comes in
through the panes, and moves as the aeroplane turns. High/Medium/Ultra only (Low has no shadow map, as before).
And cockpit-dress's padded sidewall print was upside down and mirrored on the captain's wall; fixed.

Cost (tests/features/cockpit-deep.mjs, every roster type): one draw; at most `DEEP.triangles` (22,000; an
airliner is ~11,000) on High and `DEEP.lowTriangles` (6,500; push-button rims left out, bar toggles) on Low.
Checks: inside the room, nothing within 12 cm of the eye, nothing in the view ahead or in front of a screen,
switches on the pilot's side of their sheet and right side out, the bake leaves no surface without a colour.

## 10. Each maker's own deck (feat/cockpits-v3 pass 2, 2026-11-18)

From the seat every airliner was the same room in a different colour: one flat glareshield, one strip of an
autopilot panel, one outboard box of knobs, the same wheel under the picture. `cockpit-deep/decks.js` re-models,
over the shared plan and from its numbers (`userData.layout`, `userData.controls`), what makes a deck its maker's
(`makerOf(C)`: airbus / boeing / plain):

| kit | forward view | hands-free view |
|---|---|---|
| airbus (A320, A321, A350, A380, Beluga XL) | pale padded coaming with the raised middle over a framed FCU (each window in its recess, keys, a lip); CHRONO / priority caps by the MASTER WARN/CAUT; a loudspeaker grille outboard, or on the wide decks the information terminal's screen in its frame | disc lever heads with red disconnect buttons, trim wheels either side of the levers, flap and speed-brake gates, a keypad on each CDU, side-stick heads with the take-over button; keyboards on the A350/A380 tables |
| boeing (737, 747, 777, 787, Dreamlifter, AF1, Meridian) | deep dark brow; a tall MCP with its row of mode keys and selector knobs; six-pack annunciators; the outboard clock (running) and nose-wheel placard; the control wheel's horns standing either side of the pilot's two screens | the whole wheel: hub, checklist plate under its clip, grips, trim switches; round lever heads with reverser levers; gates; keypads |
| plain (Q400, Concorde, An-225, C-5, C-17, B-1B) | the coaming and the framed autopilot unit in the maker's colour | quadrant housing and gates |
| light | a full-size control wheel whose grips stand in the view either side of the six-pack; a padded roll and piping along the coaming | the wheel on its shaft |
| jet / racer | (already type-correct: HUD combiner, UFC, MFDs, bow per type) | stick and throttle heads: trim hat, release, trigger, switches; UFC keys |

Rules it keeps:
- **Nothing is driven here.** Every control is the builder's own group, turned by the builder from the sim's
  inputs. `movers.js` binds the new pieces to that group as a bone, all in ONE skinned draw; the builder's own
  pieces under a re-modelled control are folded to a point in its batch (`Movers.retire`). A hidden-layer copy of
  each piece stays under its control so cockpit-plus's pilot finds the new grips. Input and controller code is
  untouched.
- **A control wheel never stands in front of the pilot's screens**: the hub (and its clip) is held under the line
  from the eye to the screens' foot, taken at the hub's far face; the wheel is made wide enough that each horn
  stands outboard of the screen pair as the eye sees it.
- Low: plain boxes for the bevelled blocks, fewer sides, no keys or keypads (`DEEP.lowTriangles`, `DEEP.lowMoving`).
- The outboard panel art per maker is cockpit-dress's (`deckPanel`), which also says where a terminal's screen is
  (`layout.oit`) and asks for the Boeing clocks (`layout.clocks`).

Also fixed: `gaskets()` fitted a seal along every pane edge; where two panes meet with no frame between (the 737's
windscreen and side pane) two black bars stood in the glass. A seal is now only fitted where something solid is
behind the edge. Checks added (cockpit-deep.mjs): per-type deck present; the re-modelled controls move exactly
with their groups under roll / pitch / throttle; the wheel clear of the captain's screens; nothing stray in the
windscreen (a ray grid of the view; every fitting met before the room must have the room right behind it, or be
one that hangs in the view by design); every seal within 9 cm of something solid, with a teeth check that the
unfiltered 737 fails it.

## 11. The pilot's hands (pass 3, 2026-11-18: "please fix hands")

`cockpit-plus/hand.js` replaces the mitt (a ball, four rings, a capsule) with a hand: palm, wrist, four fingers
of three phalanges and a thumb on its mound, a knuckle at each joint, BUILT CLOSED ROUND ITS GRIP: every joint lies
on a circle `CLEAR` outside the grip's radius, so fingers wrap and never enter it. `restHand` is the same hand
open; `forearm` ends its sleeve in a cuff short of a bare (or gloved: jets, helicopters, the racer) wrist.

`pilot.js`, same rig, same frame (hand bone on the grip's axis, wrist joint at z = r + WRIST):
- the palm faces the ELBOW round the grip's axis (three passes of the two-bone IK), so the forearm arrives
  straight into the wrist; a grip out of reach leans the shoulder in, and no bone is ever scaled (no stretch);
- elbows hang down and a little out (`poleArm`); which end of a level grip the forefinger is at is decided
  per hand (inboard under a hand laid across, the far end of a fore-and-aft one);
- where a control says where it is held (`userData.grips[how]`, set by cockpit-deep/decks.js for the modelled
  wheels, stick heads and lever heads) the hand closes round exactly that; otherwise `gripOf`'s geometry guess;
- `update(dt, realistic, resting)`: with the autopilot engaged the hand that flies (wheel, stick, cyclic) comes
  off its control in an arc and lies open on the thigh, eased both ways; the hand on the power stays. One hand
  bone is drawn at a time (the other scaled to a point). Not on Low (one closed hand per arm there).
- skin: no pilot/avatar skin setting exists in the game, so the neutral default per outfit is kept.

Checks (cockpit-plus.mjs): the hand's anatomy and nothing inside the grip for four radii, both sides, both
tiers; the hand exactly on its grip, the forearm's end on the wrist (< 1 mm) and both arm bones unscaled, at
rest and deflected; over seven deflections no arm or hand vertex inside any control's piece (each mesh boxed in
its own frame, merged ones in slabs) or behind the panel's sheet (the Apache's and the Nightjar's panels aside:
their builders put a control at the sheet); the rest pose reached, the wrist still joined, back again, no jump.

## 12. The rooms, moulded (feat/cockpit-rooms, 2026-11-23: cockpits improved "alot")

Three passes gave the rooms light, fittings, each maker's deck and hands; the rooms themselves were still the
shells they were cut as. From the default view: every window post a flat dark slab, the side wall one tone, the
glareshield's top a bare shelf. `src/features/cockpit-rooms/` moulds them. cockpit-deep's index.js calls it FIRST
(so the fittings that find their place by a ray into the wall land on the moulded wall, and the window light is
baked into the mouldings with the rest); never in the first-load bundle.

| part | file | what |
|---|---|---|
| surface | surface.js | The hull as something to mould on: `at(z, s, t)` is the point `t` metres in from the outside skin at the hull's own (z, s). Everything on a wall is written that way, so it follows the wall round its curve and cannot come through the hull (the A320's padded wall, extended by hand in pass 2, did). `Room`: Parts plus `sheet()`, a smooth surface with a colour per vertex. |
| liner | liner.js | A pane's SURROUND: black sealant at the glass, the liner's edge, a dark welt of piping on the pad's shoulder, the pad, and a joint where two surrounds meet on a post. Swept round any outline in (z, s), each edge with its own width (none where two panes touch with no post: the 737). Thinned over the view ahead (`K`) and near the eye. |
| wall | wall.js | Under the side windows: a padded sill rail, panels in bays (upper and lower rows, a rail between, a rib at each joint). The wall's top carries the sill's HEIGHT across posts and ahead of the first side window, so it runs level. |
| airliner | airliner.js | Surrounds on all six panes (the windscreen's head gets a wide, thin header), the side walls with a mask box, a document pocket and a torch each side, the glareshield's seams and demist outlets (slots: Airbus; round nozzles: Boeing; a grille: the others), and the overhead's BROW: the fairing the overhead ends in, forward, with its dome lights and knobs. `DECKS` / `MAKERS`: colours, how proud, the outlets, and how low the brow's lip comes (737: 12.5 degrees over the eye line; the top of the default view is about 19, so on the 737 it is in the picture. The 747's overhead ends too high for that: brought down into the view it was a blob over the standby compass, so it keeps a shallow lip seen head-up). A post's surround takes half the post's own width at each point along it, so a tapering post is covered whole with one seam down its middle. cockpit-dress's printed strip of padded wall is not drawn where the wall is moulded (one draw back). |
| light | light.js | The same surrounds on the cabin's windows (from `glazing.windows` and its lines), a door card each side: arm rest, panels, a map pocket. **OFF** (`ROOMS.light = false`): looked at beside the shipped cabin in the default view (Skylark, Courier) it was different, not plainly better, so light aeroplanes keep the room they shipped with. The code and its checks stay (the node suite builds it with `force`). |
| jet | jet.js | Not a new room: detail on the one it has. The canopy's seal (from the panel aft) and lock hooks on each sill rail, a forearm pad, the bow's seal, fasteners and shoes. (Piping on the coaming's edges was tried and taken out: two thin lines over the coaming.) |

The builders publish what this needs and nothing else changed in them: `layout.room` (flightdeck.js, light.js:
the hull, the panes, the skin's thickness) and `userData.canopyRoom` (jet.js: the canopy's own functions).
cockpit-deep: `fitFittings` fits no pane seal where the panes are moulded (the surround has its own), and what
hangs on the centre post stands 4 cm further in; `bake.js` reads `userData.bakeWell` (a side wall is lit by its
own window: it takes 0.4 of the footwell's shade).

Cost: ONE mesh, one draw, vertex-coloured, no texture, no shadow cast, nothing a frame. `ROOMS.triangles`
16,000 (an airliner is 5,400-10,200, a jet 1,900-3,200), `ROOMS.lowTriangles` 4,500
(fewer steps, a four-ring section, no piping ring, no torch). Checks (tests/features/cockpit-rooms.mjs, every
roster type, High and Low): one draw, in budget, every vertex a number, what each kind of room has, inside the
room, nothing within 12 cm of the eye or in front of a screen, the clear band straight ahead loses at most 1.5
degrees over or under the eye line, makers differ, no second seal, every surround sits on the room (this stands in for cockpit-deep.mjs's "every pane seal sits in a frame", which has nothing to look at on the 18 airliners whose seals the surrounds replaced: cockpit-deep reports 920 checks where it reported 938). Browser: cockpit-rooms.browser.js.

What it learned the hard way (each is a rule in the code and a check in cockpit-rooms.mjs):
- A surround is laid only where the skin really is (a ray through the wall under the pad): the panes as
  published and the holes as cut differ round the 737's lap. Its runs end square, stubs under 30 cm are left
  out, a header that cannot run the windscreen's whole head is left off, and a post under 9 cm gets none.
  Checks: "nothing moulded stands in open glass" (rays over the view; every part of the mesh but the wall of an
  opening) and "no bead, piping or edge ... stands in open glass" (every 10th vertex the eye can see: thin
  things slip between rays). Both fail on the commits that had the 737's shard and the jets' piping.
- The side wall runs `ahead` of the panel only as far as it is seen past the panel's end (0.8 m on an airliner,
  0.45 m round a blunt transport's nose) and under the glareshield there. Check: no wall moulding on the nose
  above the glareshield without a side window over it (fails on the commit with the C-17's two bars).
- The centre post's pad is thin (`K` 0.3) and the standby compass hangs as low as it must (fittings.js, up to
  16 cm) for the captain's eye to have a line to it. Check: 9+ of 13 points of the compass in sight (the C-5's and
  Concorde's are hidden by their own shipped frames and overhead, 0 of 13 before this lane too).

Honest limits: helicopters, the Nightjar and (by choice) light aeroplanes, the An-225 and the C-5 are not moulded (`ROOMS.light`, `DECKS` `off`: on those two the side window's top surround stopped in mid-air beside the open pane). The A320 and A321 are one deck (they are in life).
The instrument panel itself has no new recesses (its face is a painted sheet the lamps and dials live on). A
fighter's change is detail, not shape. The 737's eyebrow windows are not modelled (the roof there is out of the
default view); its overhead brow is.

## 13. Hero cockpits (team/cockpits, 2026-11-28: "can we PLEASE make cockpits even better")

Instead of a little more on every room, two rooms get a lot more: the Skylark, which is the most-flown aeroplane, and the A320. The trainers built on the Skylark's room (Petrel, Speedster, Storm Petrel) get the same work. All of it lives in `src/features/cockpit-hero/`. cockpit-deep calls it after the fittings and before the window-light bake, so the bake lights the new parts too, and `finish()` bakes the AO afterwards. It comes with cockpit-plus the first time anyone sits in a cockpit, so none of it is in the first-load bundle.

| part | file | what |
|---|---|---|
| panel | skylark.js `paintSkylark` | The panel's own canvas is reworked once. The glareshield's shadow sits deeper under the lip, the ends darken where the walls close in, the avionics stack is its own plate with seams and screws, each instrument casts a soft shadow onto the paint (falling a little low, lit from the windscreen), paint is worn through at the knee edge and there are fine scratches. It also adds a switch plate with labels over light.js's painted row, the magneto key's plate, the flap slot with its detents, a breaker panel and placards. The master switch and key that light.js painted had been off the panel's left edge. |
| switchgear | skylark.js `buildSkylark`, parts.js | Solid parts, ONE vertex-coloured mesh: the split red MASTER (ALT / BAT) and eight rockers in raised bezels (fuel pump, beacon, landing, taxi, nav, strobe, pitot heat, avionics), the ignition key in its lock, the parking-brake T-handle, the flap lever in its slot, a rim round the AP button and 12 circuit breakers. A part that moves (rocker, key, handle, lever) keeps its own geometry. When its state changes, only its few dozen vertices are rewritten and uploaded. Nothing is written in a frame where nothing moves. |
| clickable | clickable.js | Each switch is a box in its part's frame (the panel, the cockpit). **Desktop:** while the pointer is free, one ray goes from the camera through the pointer each frame. The switch under it lights up (its colours are tinted; a builder's batched lever gets a steady halo instead) and the cursor becomes a hand. A click works the switch and does NOT capture the pointer for mouse flying. **iPad:** a finger down on a switch lights it, and lifting within 14 px and 0.7 s works it. That finger is neither the floating stick nor the finger look. A finger that drags off a switch works nothing, and a finger on the sky still looks round. Touch boxes are grown to at least 3 cm. Switches only work in the cockpit view, while flying, with the cockpit drawn. |
| actions | skylark.js `ACTS`, a320.js `ACTS` | Each switch uses the game's own actions: lights set the aeroplane's own lamp switches (`ac.lights`, which the lights card and keys use too), gear is `hudAction('gear')`, flaps are `ac.setFlaps` one step either way, the parking brake is `hudAction('parkingBrake')`, the autopilot is `hudAction('autopilot')` and the key is `hudAction('starter')`. In the air the key needs a second turn within 3 s to stop the engine. The game has no electrical system (the brief's `power.js` does not exist), so MASTER, AVIONICS, FUEL PUMP and PITOT HEAT keep their state on the aeroplane (`ac.heroSwitches`). With the master or the avionics off, the Skylark's radios go dark, the autopilot drops out and refuses to engage, and the engine runs on (magnetos). Every switch SHOWS the aeroplane's state, whichever way it was set. |
| surfaces | materials.js | The cabin trim had a fabric map but no texture coordinates, so it drew one texel: a flat colour per height band. It now gets box-projected coordinates (32 cm repeat) and, off Low, a pebbled-vinyl relief. The glareshield gets a leather relief and the panel face a crinkle-paint relief. The coaming's tan padded roll (decks.js), which was the brightest band in the picture right over the panel, is now black vinyl like the rest of the glareshield. |
| AO | ao.js | Ambient occlusion is baked into the whole room's vertex colours. Every opaque triangle is scattered into a 3 cm voxel grid round the seat. Each vertex then sends a fan of 14 short rays (8 on Low), 22 cm long, into the hemisphere over its normal (turned to face the eye) and darkens by what they meet. Meshes with few triangles take the average, so no dark wedge runs across them. It runs once: about 75 ms for the Skylark and 190 ms for the A320 on the M1. |
| room | cockpit-deep index.js | A hero light aeroplane is moulded by cockpit-rooms (`HERO.mouldLight`: window surrounds, door cards). `ROOMS.light` still keeps the other light aeroplanes as they shipped. |
| A320 | a320.js | Clickable: the gear lever, the AP button, the flap lever on the pedestal (forward half raises a step, aft half lowers one), a new solid PARK BRK handle on the pedestal that turns when set, and, where cockpit-dress printed them, the overhead's EXT LT row (strobe, beacon, wing/taxi, nav, landing), ELEC BAT 1/2 and the FUEL pumps. Those spots are found by replaying `overheadSpots` with section names, and a check holds the replay to the original. |

Cost: one draw (`HERO.triangles` 9,000, Low 3,500; the Skylark is ~2,800 High / ~640 Low, the A320 ~140). The moulded room is one more draw on the hero light aeroplanes. Per frame: one ray against about a dozen boxes while the pointer is on the picture. Checks: tests/features/cockpit-hero.mjs (node) and cockpit-hero.browser.js (real mouse and touch events in the page).

## 14. Hero cockpits, round 2 (team/cockpits2, 2026-11-29)

The A320 brought up to the Skylark's standard, the 737 and the 747 given the same, one fighter (the F-22) and one helicopter (the Bell 407), and clicks that stop at whatever stands in front of a switch. Still all in `src/features/cockpit-hero/`, still lazy (it arrives with cockpit-plus).

| part | file | what |
|---|---|---|
| airliners | airliner.js (was a320.js) | One builder for `airliner:a320`, `airliner:b737`, `airliner:b747` (and so Air Force One, built as a 747). Gear lever, AP lamp, flap lever, the PARK BRK handle as round 1. The overhead's EXT LT (strobe, beacon, wing/taxi, nav, land), ELEC BAT 1 / 2 and both FUEL pumps are now MOVING parts: a toggle throws up when on; an Airbus push-button sits in when on and stands out with its white OFF lit when off (the OFF bar goes behind the sheet when on). cockpit-deep's switchgear leaves exactly those spots to the hero (`cp.userData.heroSkip`, set by cockpit-deep before it fits anything), so each switch is drawn once. Pedestal: brushed side rails with end caps, a stowage box with a checklist card. |
| FCU / MCP | fcu.js | The autopilot panel's canvas is repainted in the real layout (generic legends): windows on top, knobs under them, keys between; Airbus SPD/HDG/ALT/V-S with LOC, AP 1, AP 2, A/THR, APPR, the managed dots and dashes; Boeing IAS/MACH, HEADING, ALTITUDE, VERT SPEED with A/T ARM (a toggle), LVL CHG, SPEED, HDG SEL, LNAV, VOR LOC, APP, ALT HLD, V/S, CMD A. Knobs (skirt, knurled body, index; the Boeing V/S thumbwheel) turn as their number changes; keys get raised rims, their legend and light are the paint seen through. A knob's box is its whole column (window + knob): left third turns down, right third up (hold to keep turning, a step every 0.11 s after 0.42 s), middle pushes, the window (or a shift-click) pulls. SPD 5 kt, HDG 5 deg, ALT 500 ft, V/S 100 ft/min a step, the HUD chips' steps. Pull SPD flies the window's speed, push holds the present one; pull HDG leaves the route for the window's heading, push goes back on the route (livemap `NAV.resume()`) or holds the present heading; pull ALT / V/S is the level change, push levels off here. AP 1 / AP 2 / CMD A toggle the autopilot; A/THR / A/T ARM set `autopilot.athr` (main.js leaves the thrust to the pilot when it is false; every new flight puts it back on); LOC / APPR / VOR LOC / APP select the approach mode, again stand it down. The face is repainted when what it shows changes (`faceKey`), whoever changed it. |
| glass | glass.js | PFD, ND, EICAS, CDU, FCU / MCP (and a jet's MFDs, a helicopter's map) repainted at 1.25x (FCU 1.5x) instead of 0.75x, anisotropy 8, a -0.7 mip bias in the screens' shader (one shared program). Not on Low. The main panel, the overhead and the pedestal top are worn once: the hood's shadow, seams with screws between the units, screws along the edges, paint rubbed through at the knee edge and the corners, fine scratches, placards (gear speeds, NO SMOKING, NO DRINKS ON PEDESTAL). |
| F-22 | fighter.js | The gear handle clickable through its travel (halo), a guarded MASTER ARM toggle on a striped plate right of the gear handle (ARM up by default; SAFE makes `heatseek.fire()` refuse and say why), the A/P lamp. Panel worn and placarded, MFDs crisp. The game has no opening canopy, so no canopy switch. |
| Bell 407 | heli.js | The overhead's EXT LT / BATT / GEN / fuel toggles move and work (the airliners' code, on cockpit-dress's helicopter sheet). The collective gets its head: a switch box at the lever's end ahead of the twist grip with the starter button under a guard ring (the game's starter) and the landing light switch (works the lamp, throws with it), the governor's beep hat and the idle release; the twist grip's knurled rings and idle mark; the friction collar at the hinge. They ride the lever: their vertices are re-placed from the lever's own matrix only while it moves. The HOLD lamp is the stability assist's switch. Panel worn and placarded, the map crisp. |
| in front | clickable.js | The pick stops at the first thing in front of a switch: the pilot's limbs as capsules round its joints (cockpit-plus `pilot.hands` / `legs` bones: cheap, where the skinned mesh's own ray test is not), then every control that moves (the meshes under a dynamic group: the builders' originals and cockpit-deep's measuring copies). Something nearer the eye than the switch's box by more than 4 mm takes the click; hover lights nothing there either. A switch's own lever, inside its box, never blocks it. |
| touch | clickable.js | On a crowded panel the grown touch boxes overlap: there the switch whose middle is nearest the finger's line wins. |
| upload | parts.js | A moving part sends only its own vertex range to the GPU (`addUpdateRange`). |

Cost: still one draw for the hero mesh (`HERO.triangles` 12,000, Low 4,500; A320 ~2,400 High, 737/747 ~2,200, Bell 407 ~1,100, F-22 ~130). Per frame: the pick (a few dozen boxes) and, with a switch under the pointer, the in-front test (a dozen capsules and the moving controls' bounding spheres). Checks: tests/features/cockpit-hero.mjs (320 node checks) and cockpit-hero.browser.js.
