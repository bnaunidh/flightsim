/**
 * Browser checks for the plug-in features, one file per feature.
 *
 * Each file exports `async function check(sim, r, say)` in the same style as
 * tests/selftest-three-games.js: `r.ok(name, pass, detail)` per assertion.
 * tests/selftest.js calls every one of them at the end of the run, each
 * fenced off so a feature whose check throws reports one failure and does
 * not stop the others.
 */
import { check as aircrew } from './aircrew.browser.js';
import { check as atcPopup } from './atc-popup.browser.js';
import { check as atcPlus } from './atc-plus.browser.js';
import { check as photoMode } from './photo-mode.browser.js';
import { check as worldCardEarly } from './world-card-early.browser.js';
import { check as photoStudio } from './photo-studio.browser.js';
import { check as airFuel } from './air-fuel.browser.js';
import { check as airport } from './airport.browser.js';
import { check as airportLook } from './airport-look.browser.js';
import { check as boatPlaytest } from './boat-playtest.browser.js';
import { check as brace } from './brace.browser.js';
import { secondType, deckEdge, deckSide, ledgeEdgeStop } from './heli-missions.browser.js';
import { check as missionsFunPlaneCore } from './missions-fun-plane-core.browser.js';
import { check as missionsFunHeli } from './missions-fun-heli.browser.js';
import { check as secrets } from './secrets.browser.js';
import { check as javelinReload } from './javelin-reload.browser.js';
import { check as passengers } from './passengers.browser.js';
import { check as carPlaytest } from './car-playtest.browser.js';
import { check as civil } from './civil.browser.js';
import { check as crashes } from './crashes.browser.js';
import { check as breakup } from './breakup.browser.js';
import { check as events } from './events.browser.js';
import { check as airliners } from './airliners.browser.js';
import { check as newAircraft } from './new-aircraft.browser.js';
import { check as lancer } from './lancer.browser.js';
import { check as c17 } from './c17.browser.js';
import { check as afo } from './afo.browser.js';
import { check as afoPresident } from './afo-president.browser.js';
import { check as heatSeekers } from './heat-seekers.browser.js';
import { check as gunsight } from './gunsight.browser.js';
import { check as fighters } from './fighters.browser.js';
import { check as cockpits } from './cockpits.browser.js';
import { check as fire } from './fire.browser.js';
import { check as scpSnow } from './scp-snow.browser.js';
import { check as scpEscape } from './scp-escape.browser.js';
import { check as fun } from './fun.browser.js';
import { check as smokeClouds } from './smoke-clouds.browser.js';
import { check as instruments } from './instruments.browser.js';
import { check as keybinds } from './keybinds.browser.js';
import { check as controllers } from './controllers.browser.js';
import { check as maps } from './maps.browser.js';
import { check as mapLeak } from './map-leak.browser.js';
import { check as menus } from './menus.browser.js';
import { check as hangar } from './hangar.browser.js';
import { check as planePaint } from './plane-paint.browser.js';
import { check as realModels } from './real-models.browser.js';
import { check as realFlaps } from './real-flaps.browser.js';
import { check as planeDepth } from './plane-depth.browser.js';
import { check as realLivery } from './real-livery.browser.js';
import { check as real747Steady } from './real-747-steady.browser.js';
import { check as uiPolish } from './ui-polish.browser.js';
import { check as multiplayer } from './multiplayer.browser.js';
import { check as multiplayerList2 } from './multiplayer-list2.browser.js';
import { check as multiplayerList3 } from './multiplayer-list3.browser.js';
import { check as multiplayerJoin } from './multiplayer-join.browser.js';
import { check as multiplayerPart2 } from './multiplayer-part2.browser.js';
import { check as multiplayerPlane } from './multiplayer-plane.browser.js';
import { check as owner } from './owner.browser.js';
import { check as ownerTrolls } from './owner-trolls.browser.js';
import { check as adminTrolls } from './admin-trolls.browser.js';
import { check as onfoot } from './onfoot.browser.js';
import { check as pilot } from './pilot.browser.js';
import { check as quality } from './quality.browser.js';
import { check as rocket } from './rocket.browser.js';
import { check as sound } from './sound.browser.js';
import { check as races } from './race-all.browser.js';
import { check as racePause } from './race-pause.browser.js';
import { check as bughunt } from './bughunt.browser.js';
import { check as bughuntV80 } from './bughunt-v80.browser.js';
import { check as landingBounce } from './landing-bounce.browser.js';
import { check as streetLife } from './street-life.browser.js';
import { check as betterModels } from './better-models.browser.js';
import { check as traffic } from './traffic.browser.js';
import { check as weapons } from './weapons.browser.js';
import { check as minimapGhosts } from './minimap-ghosts.browser.js';
import { check as sky } from './sky.browser.js';
import { check as missionMaps } from './mission-maps.browser.js';
import { check as flicker } from './flicker.browser.js';
import { check as achievements } from './achievements.browser.js';
import { check as worldScale } from './world-scale.browser.js';
import { check as biomes } from './biomes.browser.js';
import { check as mapsKitB } from './maps-kit-b.browser.js';
import { check as comic } from './comic.browser.js';
import { check as story } from './story.browser.js';
import { check as loadingScreens } from './loading-screens.browser.js';
import { check as skins } from './skins.browser.js';
import { check as crashSweep } from './crash-sweep.browser.js';
import { check as crashFreeze } from './crash-freeze.browser.js';
import { check as crashLag } from './crash-lag.browser.js';
import { check as replayQa } from './replay-qa.browser.js';
import { check as replayPlayer } from './replay-player.browser.js';
import { check as missionAircraft } from './mission-aircraft.browser.js';
import { check as birdStrike } from './bird-strike.browser.js';
import { check as walkAway } from './walk-away.browser.js';
import { check as landingZone } from './landing-zone.browser.js';
import { check as hudStack } from './hud-stack.browser.js';
import { check as hudWins } from './hud-wins.browser.js';
import { check as touchCoverage } from './touch-coverage.browser.js';
import { check as ipadDemo } from './ipad-demo.browser.js';
import { check as batterySaver } from './battery-saver.browser.js';
import { check as ditching } from './ditching.browser.js';
import { check as cityEmergency } from './city-emergency.browser.js';
import { check as waterCrash } from './water-crash.browser.js';
import { check as floatplane } from './floatplane.browser.js';
import { check as carrierWaves } from './carrier-waves.browser.js';
import { check as tsunami } from './tsunami.browser.js';
import { check as edition } from './edition.browser.js';
import { check as cams } from './cams.browser.js';
import { check as tomReady } from './tom-ready.browser.js';
import { check as tomm1zLag } from './tomm1z-lag.browser.js';
import { check as tomm1zSound } from './tomm1z-sound.browser.js';
import { check as soundscape } from './soundscape.browser.js';
import { check as aural } from './aural.browser.js';
import { check as tomm1zThrottle } from './tomm1z-throttle.browser.js';
import { check as tomm1zHeli } from './tomm1z-heli.browser.js';
import { check as tomm1zAtc } from './tomm1z-atc.browser.js';
import { check as tomm1zHints } from './tomm1z-hints.browser.js';
import { check as tomm1zUnload } from './tomm1z-unload.browser.js';
import { check as shake } from './shake.browser.js';
import { check as ownerCalls } from './owner-calls.browser.js';
import { check as livemap } from './livemap.browser.js';
import { check as livemapNav } from './livemap-nav.browser.js';
import { check as where } from './where.browser.js';
import { check as airspace } from './airspace.browser.js';
import { check as cockpitCam } from './cockpit-cam.browser.js';
import { check as cockpitDress } from './cockpit-dress.browser.js';
import { check as cockpitPlus } from './cockpit-plus.browser.js';
import { check as cockpitDeep } from './cockpit-deep.browser.js';
import { check as cockpitHero } from './cockpit-hero.browser.js';
import { check as hudReadouts } from './hud-readouts.browser.js';
import { check as realTime } from './real-time.browser.js';
import { check as give } from './give.browser.js';
import { check as tp } from './tp.browser.js';
import { check as time } from './time.browser.js';
import { check as farGlitch } from './far-glitch.browser.js';
import { check as voidCity } from './void-city.browser.js';
import { check as fieldPapi } from './field-papi.browser.js';
import { check as storyCh02 } from './story-ch02.browser.js';
import { check as storyCh03 } from './story-ch03.browser.js';
import { check as storyCh04 } from './story-ch04.browser.js';

export const CHECKS = [
  // The missions' fun pass, flown (slow): medals, twists, finales, Try again from.
  { id: 'missions-fun-plane-core', check: missionsFunPlaneCore },
  { id: 'missions-fun-heli', check: missionsFunHeli },
  { id: 'secrets', check: secrets },
  { id: 'javelin-reload', check: javelinReload },
  { id: 'passengers', check: passengers },
  { id: 'airport', check: airport },
  { id: 'airport-look', check: airportLook },
  { id: 'boat-playtest', check: boatPlaytest },
  { id: 'brace', check: brace },
  { id: 'heli-second-type', check: secondType },
  { id: 'heli-deck-edge', check: deckEdge },
  { id: 'heli-deck-side', check: deckSide },
  { id: 'heli-ledge-edge-stop', check: ledgeEdgeStop },
  { id: 'car-playtest', check: carPlaytest },
  { id: 'civil', check: civil },
  { id: 'crashes', check: crashes },
  // After crashes: the break points, the pieces, the replay and the slow sinking at sea.
  { id: 'breakup', check: breakup },
  // After breakup: the crash sweep's findings on the real game — every crash under the flicker probe, sea debris, a wreck on land, the replay after a teleport.
  { id: 'crash-sweep', check: crashSweep },
  // After the sweep: the crash FRAME itself — no shader recompiles, the zone survey built ahead, under 50 ms.
  { id: 'crash-freeze', check: crashFreeze },
  { id: 'crash-lag', check: crashLag },
  // After crash-freeze: the instant replay attacked — every way of crashing, flown in, on six types, and its bar on this screen.
  { id: 'replay-qa', check: replayQa },
  // After replay-qa: the replay's player — the bar, the speeds, the five cameras (each under the flicker probe), hiding the controls, and a video of it saved.
  { id: 'replay-player', check: replayPlayer },
  // The bird strike's flock: in first, the hit under half a second later, once.
  { id: 'bird-strike', check: birdStrike },
  // Out on foot, the empty aeroplane's crash is news, not a reset.
  { id: 'walk-away', check: walkAway },
  { id: 'airliners', check: airliners },
  // After airliners: the ten added by new-aircraft, each flown round a circuit on its own map.
  { id: 'new-aircraft', check: newAircraft },
  // The B-1B Lancer: its swing wing, its keys and panel, a circuit on Kestrel, Mach 1 at 40,000 ft.
  { id: 'lancer', check: lancer },
  // The C-17 Globemaster III: its cargo ramp (key, panel, the speed rule) and a circuit on Kestrel.
  { id: 'c17', check: c17 },
  { id: 'fighters', check: fighters },
  // After fighters: every type's Follow, Orbit, Wing and Tower views — the whole airframe on screen, the lens outside it.
  { id: 'cams', check: cams },
  // After fighters: every family's cockpit on the model the game draws — screens live, shadows in, a finger to look round.
  { id: 'cockpits', check: cockpits },
  { id: 'events', check: events },
  // After events: Air Force One is the same mission-roles/afo-combat shape, driven the same way.
  { id: 'afo', check: afo },
  // After afo: the third seat (the President), walking its own small cabin.
  { id: 'afo-president', check: afoPresident },
  // After afo: three heat-seekers on the military jets (the escort seat's drones are targets), and the Heat-Seeker disaster.
  { id: 'heat-seekers', check: heatSeekers },
  // After heat-seekers: the gunsight and the lock key (the same box, the same targets), and the meteor zapper that needs a plane with guns.
  { id: 'gunsight', check: gunsight },
  { id: 'fire', check: fire },
  { id: 'fun', check: fun },
  // After fun: the smoke turned into a cloud that wears off, and the tank that makes it "every so often".
  { id: 'smoke-clouds', check: smokeClouds },
  { id: 'instruments', check: instruments },
  { id: 'maps', check: maps },
  // Five rounds of Kestrel > Gateway > Ember > Kestrel: the GPU's textures and geometries stay flat (the sea's shader textures used to leak).
  { id: 'map-leak', check: mapLeak },
  // After maps: the missions spread over them — each moved one starts on its island, three flown to the end.
  { id: 'mission-maps', check: missionMaps },
  // After mission-maps: each mission in the aircraft it is written for, and the card that says which.
  { id: 'mission-aircraft', check: missionAircraft },
  { id: 'menus', check: menus },
  // After menus: the organised hangar — shelves, search, sort, filters, favourites, recently flown, New.
  { id: 'hangar', check: hangar },
  // Paint per plane (wave 18): a swatch paints the plane on show, no other; the wire sends the flown plane's.
  { id: 'plane-paint', check: planePaint },
  // After the hangar: the real airliner models — worn when picked, off from the seat and in a crash, on the podium, offline, Low's cost.
  { id: 'real-models', check: realModels },
  { id: 'real-flaps', check: realFlaps },
  // The shade and the small parts on the aeroplanes the game draws itself (Medium up).
  { id: 'plane-depth', check: planeDepth },
  // Every real model wears a livery, not a white shell (wave 18: "the 747 real model is plain white").
  { id: 'real-livery', check: realLivery },
  { id: 'real-747-steady', check: real747Steady },
  // After menus: the deck — the start screen's and the HUD's glass, radius, motion and touch sizes, and html.fx-low on Low.
  { id: 'ui-polish', check: uiPolish },
  // After menus: every way of turning sound off, and that it stays off (nothing played out loud).
  { id: 'sound', check: sound },
  { id: 'onfoot', check: onfoot },
  { id: 'quality', check: quality },
  // After quality: how big things are — a house beside the aeroplane and the altitude line's height over the ground (the owner's "200 ft houses").
  { id: 'world-scale', check: worldScale },
  { id: 'biomes', check: biomes },
  // After quality (it builds every aeroplane in every paint): the skins sweep's findings — the pack's tails and numbers, the civil models' lettering, who is handed which paint.
  { id: 'skins', check: skins },
  { id: 'traffic', check: traffic },
  // After traffic: every aircraft in one list — collisions with all of them, and all of them on the minimap.
  { id: 'sky', check: sky },
  { id: 'weapons', check: weapons },
  // After weapons (it drives the meteor missions too): nothing of meteor mode on, or left on, the minimap.
  { id: 'minimap-ghosts', check: minimapGhosts },
  { id: 'multiplayer', check: multiplayer },
  { id: 'multiplayer-list2', check: multiplayerList2 },
  { id: 'multiplayer-list3', check: multiplayerList3 },
  { id: 'multiplayer-join', check: multiplayerJoin },
  // After list3: the plane picked in the Hangar is the one flown in a lobby, over a ride saved on the lobby screen (v56).
  { id: 'multiplayer-plane', check: multiplayerPlane },
  { id: 'aircrew', check: aircrew },
  { id: 'atc-popup', check: atcPopup },
  // More ATC: clearance to landing with readbacks, ILS vectors, MAYDAY holding the traffic, the touch buttons.
  { id: 'atc-plus', check: atcPlus },
  { id: 'photo-mode', check: photoMode },
  { id: 'world-card-early', check: worldCardEarly },
  { id: 'photo-studio', check: photoStudio },
  // After aircrew: the walking pilot knocked down by anything that moves (the pilot brief).
  { id: 'pilot', check: pilot },
  { id: 'rocket', check: rocket },
  { id: 'multiplayer-part2', check: multiplayerPart2 },
  { id: 'owner', check: owner },
  // After owner: the owner's toys — the troll menu, the disaster trolls, teleport and take over (a private match in this tab).
  { id: 'owner-trolls', check: ownerTrolls },
  // "troll thing for admin": the same toys for an admin, never on the owner or another admin.
  { id: 'admin-trolls', check: adminTrolls },
  { id: 'races', check: races },
  // A race alone: its clock (and the grid's count) held while paused or in another tab.
  { id: 'race-pause', check: racePause },
  { id: 'air-fuel', check: airFuel },
  // The owner's "graphic errors that can cause seziure": the screen measured at the worst places, and Reduce flashing.
  { id: 'flicker', check: flicker },
  // The owner's "remove the comic stuff, put it in settings and default off": the default settings, and the switch.
  { id: 'comic', check: comic },
  // Replaces the sticker book fun.js used to carry.
  { id: 'achievements', check: achievements },
  // After achievements (it notes the story's medals): STORY MODE — the Story card, chapter 1
  // played to the end by a scripted pilot, and leave-then-Continue at a checkpoint.
  { id: 'story', check: story },
  // Chapter 2, Fire Line, played by a key-driven robot (pass, and fail → retry in both beats),
  // continue from a checkpoint, and the flicker probe on its fire and cutscene.
  { id: 'story-ch02', check: storyCh02 },
  // Chapter 3, Range Control, flown by a scripted pilot (pass, fail → retry, continue with
  // the shape back on the wing), and the flicker probe on the shape at dusk and the apron cutscene.
  { id: 'story-ch03', check: storyCh03 },
  // Chapter 4, Low Water: the boat game started by the story (hidden from the menus, still
  // running), a key-driven skipper across the bank, out on foot for the case, and home.
  { id: 'story-ch04', check: storyCh04 },
  // After story (it plays chapter 1's landing from its own clean save, which this puts back): the secret
  // runway box — three seconds down in it is a landing, in the story, a mission and a delivery; the grass is not.
  { id: 'landing-zone', check: landingZone },
  // After story: the HUD's right-hand stack, its centre lane, the Clean HUD and chapter 1's ring
  // (the owner's 2026-10-16 screenshot of four cards on top of each other).
  { id: 'hud-stack', check: hudStack },
  // After hud-stack: the HUD quick wins — the touchdown card, the state pills, the
  // destination ribbon and beacon, the conditions chip and Full / Clean / Photo.
  { id: 'hud-wins', check: hudWins },
  { id: 'touch-coverage', check: touchCoverage },
  // After touch-coverage: the iPad class demo — Safari's zoom into small inputs, the long-press callout, 44 px targets, the weak-device answer for an iPad.
  { id: 'ipad-demo', check: ipadDemo },
  // Battery saver: 30 fps paced on the display (60 and 120 Hz), nothing drawn hidden or paused, the backdrop rates, muted audio asleep.
  { id: 'battery-saver', check: batterySaver },
  { id: 'ditching', check: ditching },
  { id: 'city-emergency', check: cityEmergency },
  { id: 'water-crash', check: waterCrash },
  { id: 'floatplane', check: floatplane },
  // The moving sea and the carrier under way: the drawn swell is the one that is answered, the deck carries what is on it.
  { id: 'carrier-waves', check: carrierWaves },
  // After carrier-waves: the tsunami is a wave on that same sea, and the carrier rides it.
  { id: 'tsunami', check: tsunami },
  // The two editions (core/edition.js): on thankdapro no screen shows T-Pose Harrison or Air Massimo; elsewhere both are there.
  { id: 'edition', check: edition },
  // After everything that flies: KIT-B — where a Free Flight starts (the picker), the ambient
  // population and the emergency scene, on Gateway and The Big Burn.
  { id: 'maps-kit-b', check: mapsKitB },
  // After maps-kit-b (it borrows a map too, and puts it back): the snow lane — Nunatak Reach, the
  // ice under the wheels, the Site and the Class-D transfer, flown start to finish.
  { id: 'scp-snow', check: scpSnow },
  // After scp-snow (the same borrowed map): Last Flight Out — the containment-breach evacuation,
  // boarding, the ramp closed, the warhead behind you, the landing at Caribou, its own debrief.
  { id: 'scp-escape', check: scpEscape },
  // The map loading screen, about three seconds, in front of every way into a map. It switches
  // itself on for its own checks (the suite runs with it off) and puts the map back.
  { id: 'loading-screens', check: loadingScreens },
  // Real sim gear: a fake TCA sidestick + quadrant + pedals (flight/controllers.js).
  { id: 'controllers', check: controllers },
  // After controllers: the Tom-ready pass — an A321 at Gateway's gate, the crew, the push, the brakes, the replay (puts the map back).
  { id: 'tom-ready', check: tomReady },
  // After tom-ready: the Tomm1z video pass (.claude/devtools/briefs/tomm1z-video.md) — the lag, the menu's sound, a quadrant lever on an engine start.
  { id: 'tomm1z-lag', check: tomm1zLag },
  { id: 'tomm1z-sound', check: tomm1zSound },
  // The soundscape (features/soundscape*): each family's engine layers, the space, rain and hail, thunder, others' engines. Rendered offline, muted.
  { id: 'soundscape', check: soundscape },
  // The cockpit's aural alerts (features/aural.js): each clip as data, the wind's naturalness, the triggers in game. Rendered offline, muted.
  { id: 'aural', check: aural },
  { id: 'tomm1z-throttle', check: tomm1zThrottle },
  { id: 'tomm1z-heli', check: tomm1zHeli },
  { id: 'tomm1z-atc', check: tomm1zAtc },
  { id: 'tomm1z-hints', check: tomm1zHints },
  // The mission checkpoint and the leave-page guard (puts the map back).
  { id: 'tomm1z-unload', check: tomm1zUnload },
  // The owner's "the harrison shaking is gonna cause someone a seizure": Harrison at 549 kt on uneven
  // frames, the Tower view 44 km out on the World Map — Preview, and the first-run seizure warning (puts the map back).
  { id: 'shake', check: shake },
  // After tom-ready: the owner's w17 calls — the radio's Z and fn F8, an A380 at a Gateway gate, the
  // minimap stepping aside on a small screen, Butter (puts the map back).
  { id: 'owner-calls', check: ownerCalls },
  // The full-screen live map (5, or tap the minimap): it never pauses; the chart, its level of detail.
  { id: 'livemap', check: livemap },
  // After livemap: DIRECT TO, the flight plan and NAV — a pin, a fix by name, a typed position, the approach offered.
  { id: 'livemap-nav', check: livemapNav },
  // The heading tape in every flight and NOW ENTERING an island (Kestrel → Mango Cay), not in the Photo HUD.
  { id: 'where', check: where },
  // The control zones: leaving Kestrel's, entering Mango Strip's — the banner, the check-in, the radio card's frequency.
  { id: 'airspace', check: airspace },
  // The cockpit camera: numpad snaps, the wheel's zoom, a TCA sidestick's hat looking round, the look remembered per aircraft.
  { id: 'cockpit-cam', check: cockpitCam },
  { id: 'cockpit-dress', check: cockpitDress },
  { id: 'cockpit-plus', check: cockpitPlus },
  { id: 'cockpit-deep', check: cockpitDeep },
  { id: 'cockpit-hero', check: cockpitHero },
  { id: 'hud-readouts', check: hudReadouts },
  { id: 'real-time', check: realTime },
  { id: 'give', check: give },
  { id: 'tp', check: tp },
  { id: 'time', check: time },
  // The instruments giving out deep in the Farlands (World Map, Low): honest, wandering, wrong, frozen, honest again. Leaves the map on Kestrel.
  { id: 'far-glitch', check: farGlitch },
  // Nullspire: the hidden city 100 km out in the void, its field, the dev teleport, the endless void (puts the map back).
  { id: 'void-city', check: voidCity },
  // The World Map fields' PAPI, rendered from the approach: lit, and white over red by the glide angle.
  { id: 'field-papi', check: fieldPapi },
  // The demo bug hunt (2026-11-02): the boat's rudder bar, pause card and restarts; a pause straight after a crash.
  { id: 'bughunt', check: bughunt },
  // The v80 bug hunt (2026-11-09): G on the runway, and the rest found playing every mode.
  { id: 'bughunt-v80', check: bughuntV80 },
  // The touchdown bounce: a big aeroplane put down hard hops and settles, and it is one landing.
  { id: 'landing-bounce', check: landingBounce },
  // Highways (the barrier, lane lines, a flyover on every link), the cars on them and people in town (World Map, High and Low; Kestrel). Puts the map back.
  { id: 'street-life', check: streetLife },
  // Better cars, street clothes, shopfronts and balconies at High; at Low what was there before (World Map). Puts the quality back.
  { id: 'better-models', check: betterModels },
  // Last: it rebinds keys through Settings (and puts the player's back after).
  { id: 'keybinds', check: keybinds },
];
