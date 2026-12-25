/**
 * Every feature that plugs in through ../game/extensions.js, imported for its
 * side effect of registering itself. One line per feature, so adding one is
 * a one-line change and removing a broken one is a one-line revert.
 */

// Once in the first load (main.js's static graph, by way of the missions and sky.js), now here and FIRST, in the order they
// registered then, so their hooks still run before every feature below (the lighter first load, v81.8).
import './wildfire.js';
import './explosions.js';
import './scp-escape.js';
import './multiplayer.js';
import './mpplay/shared.js';
import './bump.js';
// No hooks of its own: Air Force One's drones and missiles, for the seats that read it through core/late.js.
import './events/afo-combat.js';
// No hooks either: the boat's and the car's HUDs, for main.js startDrive (core/late.js).
import '../ui/hud-boat.js';
import '../ui/hud-drive.js';

// Airport charts: only the door (the panel is fetched when a chart is first opened). First, so an open chart has the keys before anything else.
import './airport-chart.js';
// The cloud layer to 10,000 ft (world/cloud-deck.js).
import './cloud-layer.js';
// The real night sky: the catalogue's stars, the Milky Way and the moon's face, turning with the hour and the latitude.
import './night-sky.js';
// The glory: rainbow rings round the aeroplane's shadow on the cloud tops, with the sun behind you (after cloud-layer: it reads its field).
import './glory.js';
// Contrails that age: your own and the high traffic's, in air cold enough for them (reads the sky's list of aircraft).
import './contrails.js';
import './airport-services.js';
// The airfield's dressing, fetched after the world (world/airport-dress.js).
import './airport-real.js';
import './airliners.js';
// After airliners: the giants (aircraft/extra/giants.js) say where the long runways are.
import './giants.js';
import './stovl.js';
// The helicopter assist: W/S a speed, Shift/Ctrl a climb rate, the mouse a look (v83.1).
import './heli-easy.js';
// The B-1B Lancer's swing wing and afterburners (aircraft/swing-wing.js): before carrier-ops, whose
// hook and catapult keys ([ and ]) it shares — a Lancer has neither.
import './swing-wing.js';
// The fast jets' sense of speed: faint air streaks past the camera above ~450 kt, High and Ultra only.
import './speed-feel.js';
// The ground reacting to the aircraft: rotor downwash, prop wash / jet blast and wheel dust (only the door; the rest is fetched).
import './ground-wash.js';
// The C-17's cargo ramp (fleet/extra/c17.js userData.cargo): the key, the panel, the speed rule.
import './cargo-ramp.js';
// The pilot's switches: lights, speedbrake/spoilers, reversers, the ATC request menu.
import './pilot-systems.js';
// Sim gear on the HUD: the connect notice, the "move each lever" check, the thrust detents (flight/controllers.js).
import './controllers-hud.js';
// The cockpit view's snap views (numpad), zoom (wheel, pinch, * and /) and the last look per aircraft.
import './cockpit-cam.js';
// What the cockpits are finished with, the first time you sit in one (panels, overhead, walls, a bounced daylight).
import './cockpit-dress.js';
// The sim's clock and the stall speed on the HUD and the panels.
import './hud-readouts.js';
import './warnings.js';
// After warnings: each cockpit's own sound for them (the clacker, the shaker, the chimes, the rotor horn) and the terminal's murmur.
import './aural.js';
// The aeroplane heard from where you are, the switches, the seatbelt chime, the recorded layer.
import './flight-sound.js';
// After flight-sound: richer engines by family, where you hear them from, rain and hail hits, rolling thunder, the others' engines.
import './soundscape.js';
import './bird-strike.js';
import './explosions.js';
import './crashes.js';
import './meteor.js';
import './wildfire.js';
import './explosions.js';
import './wildfire-disaster.js';
// The Petrel on the sea. Before onfoot and after nothing it needs; spawns moves it after this only by asking.
import './floatplane.js';
// Before onfoot: an aeroplane afloat is nobody's to walk away from. The sea, a gentle arrival kept whole.
import './ditching.js';
import './onfoot.js';
// After onfoot: the walker hears keys first, and ejecting hands over to it on landing.
import './eject.js';
import './tpose.js';
// Santa's sleigh: its drawing, its card and its seat (the type itself is in the roster: aircraft/extra/sleigh.js).
import './sleigh.js';
// A light speed blur, only very fast and low (Reduce flashing): 225 m/s and up, under 2,500 ft. Nothing for a light
// aeroplane, an airliner or anything high up.
import './speed-blur.js';
// After onfoot and eject: wasted is the GTA moment, runaway the plane that goes without you.
import './wasted.js';
// After wasted: anything that moves can knock you down now (a ragdoll), and WASTED shows it.
import './knockdown.js';
import './dev-console.js';
// Dev mode's photo studio: only its door (the Dev tab, Alt+U, the hangar button); the studio is fetched when opened.
import './photo-studio.js';
import './runaway.js';
import './staff.js';
// Nunatak Reach's Site and ice (SCP Foundation content, CC BY-SA 3.0 — see LICENSE): the compound, the
// ice sheets, the de-icing truck, and the Class-D transfer's people (staff/person.js figures).
import './scp-site.js';
import './wildfire.js';
import './explosions.js';
import './scp-escape.js';
import './maps-retired.js';
import './flight-events.js';
import './multiplayer.js';
// Before the traffic and every other owner of an aircraft: the one list they all register in,
// which is what the minimap draws and what the player can collide with.
import './sky.js';
import './traffic.js';
// After traffic and sky: the ambient population of every map — cars on the streets, boats on the
// water, helicopters and light aeroplanes in the sky (solid sky bodies, so the minimap draws them),
// and airport traffic asked of traffic.js under its own runway rules.
import './ambient.js';
// After ambient: life on the airfield — ramp crews, passengers at the stairs, the terminal kerb, base guards,
// and service vehicles on an apron loop (life/plan.js), in free flight and missions.
import './world-life.js';
// Into the terminal on foot: a trigger; the building is fetched on the way to the doors (./terminal/).
import './walk-in.js';
// After walk-in: the jet bridges you can walk (only the door; the rest is fetched at a gate).
import './jetway-walk.js';
// The apron's equipment and jet bridges in their detailed shapes, fetched once a world with an apron stands.
import './apron-models.js';
// Fly as co-pilot: the key and the way in; the captain himself is fetched when the seat is chosen.
import './copilot/hook.js';
// Fly as passenger: the keys and the way in; the pass, the cabin and the crew are fetched when a seat is chosen.
import './passenger/hook.js';
// After ambient: the emergency scene (a cordon, crews and helicopters round an incident), raised by
// a mission's `scenes` or by any feature; it thins the ambient population round itself.
import './emergency-scene.js';
import './fun.js';
import './rocket.js';
// Replaces the sticker book fun.js used to carry: achievements, named and
// iconned like a console game's. After fun and rocket: it reads a liftoff,
// a touchdown and a rocket launch, never changes them.
import './achievements/index.js';
// After achievements and meteor (it adapts the photo run and notes its medals):
// STORY MODE — "Signal Zero", the Story card on every front page, save/continue,
// the chapter runner on the mission runner, cutscenes, and chapter 1.
import '../story/index.js';
// List 2, multiplayer part 2: PvP, bumping, the Ring Rally and a world everybody shares.
import './pvp.js';
import './bump.js';
import './race.js';
import './mpworld.js';
// The walking pilot in multiplayer: seen by everybody, knocked down by anybody, and everybody sees the fall.
import './pilot-mp.js';
// What friends see of you that the snapshot does not carry: your smoke, your livery, and "away" while you are paused (scuffs #8-#10).
import './mplook.js';
// Your hangar paint on everybody else's screen: one small versioned event (the skins sweep, finding 4).
import './mpskin.js';
// Carrier ops: the hook, the wires, the meatball, the catapults, and military flights starting on the ship.
import './carrier-ops.js';
// After carrier-ops: where a Free Flight starts by aircraft class — a gate, the GA apron, the flight
// line, a pad, the harbour — with the "Start at" picker that folds the carrier choice in. Its
// startFree wrapper has to be the outermost one, so it is installed after the carrier's.
import './spawns.js';
// Air Force One: the escort and the drones/missiles/flares (the captain's side; the lead fighter's own
// side, src/game/roles/afo-lead.js, loads from the mission list, src/game/extra/afo.js, like every seat does).
import './events/afo.js';
// Air Force One, the third seat: the President, walking a small VIP interior (src/game/roles/afo-lead.js
// already imports this for the roles list; imported again here, explicitly, like every other feature).
import '../game/roles/afo-president.js';
// The seats' other halves: the lead fighter in the hijacks and in Air Force One. The mission list has only
// their cards (src/game/roles/seats.js); these fill them in, before any flight (v83.2, the slimmer first load).
import '../game/roles/hijack-lead.js';
import '../game/roles/afo-lead.js';
// Air Force One's own cinematic tone, every seat, both missions — a letterboxed title card and a few
// short beats, laid on top of the missions above without touching any of their steps.
import './events/afo-movie.js';
// Seats: fly some missions from another aircraft in the story (the lead fighter in the hijacks).
import './roles.js';
// Heat-seeking missiles on the military jets (three, lock-on, flares, pylons you can see) and the
// Heat-Seeker disaster. After pvp (the host judges a missile that hits a player), sky (the drones are
// bodies in its list), eject (the seat that fires for you after a big hit) and the Air Force One drones.
import './heatseek.js';
import './heatseek-disaster.js';
// ATC in a disaster, the phrase bank's twenty ways of saying everything, the disaster dials, the tornado's damage.
import './atc-disasters.js';
// The gunsight and the lock key: a ring and dot, range ticks, a lead pipper and a target box for the guns (and the same box for the missiles). After heatseek, whose lock it steers.
import './gunsight.js';
// The owner's hour: the fan on the main page, the code box and the chip (./owner.js; the pass itself is ./multiplayer/owner.js).
import './owner.js';
// The owner's toys, in the hour: the troll menu, the disaster trolls, teleport on the map and taking aircraft over (./owner/*.js).
import './owner/trolls.js';
import './owner/teleport.js';
// The secret runway boxes every "land on the runway" step counts three seconds in (game/landing-zone.js),
// drawn only for a developer: ?lzdebug, or the Dev panel's "Landing hitboxes".
import './landing-zones.js';
// Crash physics: every model breaks at its own break points, nearest the hit first, the pieces as
// rigid bodies; the slow-motion beat and the instant replay. Last, so every other feature's crash
// handling (./crashes.js's choreography, ./sky.js's knock) has run before it breaks anything.
import './breakup.js';
// After breakup: the damage model — per-part damage, trees, the sea skim, the fuel mist, the diagram's engines.
import './damage-model.js';
// After the damage model: the engines one by one (their switches feed its per-engine thrust), the power and the
// start, the parking brake's switch and the SYSTEMS button (the panel itself is fetched on first open).
import './aircraft-power.js';
// Ground Service: refuel, repack the chute, smoke, flares, repair, ground power — through the airport's own crew.
import './ground-service.js';
// The flight recorder: Record / Stop (a key, the ⋯ tray), a REC chip, then View / Save / Discard; saved
// flights in Pause → More options → Flight. Only the door and the sampler; the rest is fetched (./flight-recorder/ui.js).
import './flight-recorder.js';
// World Map — Preview: its own card in the map picker (one sea, five airports, ground streamed round
// the camera, a world map and a destination). Not on the roster; nothing runs until it is picked.
import './world-preview.js';
// The full-screen live map on every map (5, or tap the minimap): never pauses, a chart by zoom level.
import './livemap/livemap.js';
// DIRECT TO and a flight plan on the live map, flown by the autopilot in NAV. After the preview, so
// its guidance wraps the preview's trip (a DIRECT TO flies over a destination).
import './livemap/nav.js';
// "NOW ENTERING" an island, "WELCOME TO" a field after a flight: a title under the heading tape.
import './livemap/where.js';
// Each field's control zone: ENTERING AIRSPACE · the frequency, the approach controller's hand-off.
import './livemap/airspace.js';
// The World Map's regional weather on the live map: a sun, cloud, rain, storm or fog icon per region.
import './wx-map.js';
// THE WEATHER TEAM: live weather events, weather emergencies, the cockpit weather radar (fetched when opened) and the seasons.
import './weather-live.js';
// After weather-live (it reads the anti-ice switch and the season's air): Realistic mode's own mechanics — thin hot
// air, ice, hot brakes, limits that break things, the wing that drops, wake, the altimeter. Nothing on Easy or Normal.
import './realism.js';
// The map loading screen, about three seconds, in front of every way into a map (Free Flight, a
// mission, a Story chapter, a multiplayer join, a boat or a van). Last, so its wrapper on the
// game's startMode is the outermost one, over everything above that waits to be started.
// The holidays at the home field: a tree, and steady lights on the terminal and the tower (Dec 1 - Jan 6).
import './festive.js';
// ...and in the UI while they are up: the menus' holiday skin, the loading screens, a little snow behind the front page.
import './festive-ui.js';
// The front page's holiday shelf: the 1,000-credit gift, Flight Sim Wrapped (and its small log of flying), the cabins note.
import './holiday-notes.js';
import './loading-screens.js';
// The owner's Demos (devmode/): only a localStorage check here; the demos are fetched only behind the flag.
import './demos-door.js';
// Battery saver (Settings > Graphics) and the menus' idle frames: static screens drawn only when they change, the front
// page's backdrop at 20 Hz (main.js coveredFrameSkipped asks it), 30 fps paced on the display's frames when it is on.
import './battery-saver.js';
// HD textures on Medium, High and Ultra: photographs' detail (CC0, ambientCG) over the drawn runway, apron, island,
// buildings and paint, fetched after the menu; Low and a failed fetch keep the drawn ones (assets/textures/hd/).
import './textures-hd.js';
// The made ground streams under a fast eye instead of sparkling: the apron's, the runway's and the roads' lookups cover the
// ground that passes a pixel in a shutter's time (after textures-hd: its photographs' lookups stream too).
import './ground-calm.js';
// Small things go quiet when they cross the picture fast (Reduce flashing): clutter and lights kept at the share a
// shutter would leave of them, crowded holiday strings at their bulbs' own size, the woods' reach in nearer.
import './motion-calm.js';
