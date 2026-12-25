/** Offline asset update, 2026-09-20: precache 99 -> 100 entries; adds
 * civil-details.js and advances the cache version. All precached files exist;
 * all source JS is listed; final suite reports 85 loaded modules precached.
 * An actual disconnected iPad installation was not tested. */
/**
 * Service worker — offline support.
 *
 * Everything the game needs is a static file, so the strategy is simple and
 * robust: precache the whole app on install, then serve from cache first and
 * fall back to the network. Because all textures and sounds are generated in
 * code, there are no media assets that could go missing offline.
 *
 * Bump CACHE_VERSION when you change any game file.
 */

const CACHE_VERSION = 'island-flight-v83.16';

const PRECACHE = [
  './',
  'index.html',
  // The owner's /devmode/ passcode page (the demo modules behind it are fetched only with its flag, never precached).
  'devmode/index.html',
  'manifest.webmanifest',
  'styles/main.css',
  'styles/festive.css',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',

  'src/main.js',
  'src/core/noise.js',
  'src/core/storage.js',
  'src/core/late.js',
  'src/render/textures.js',

  'src/world/weather.js',
  'src/world/sky.js',
  'src/world/terrain.js',
  'src/world/land-look.js',
  'src/world/maps.js',
  'src/world/water.js',
  'src/world/airport.js',
  'src/world/scenery.js',
  'src/world/clouds.js',
  'src/world/precip.js',

  'src/aircraft/physics.js',
  'src/aircraft/model.js',
  'src/aircraft/model-adapter.js',
  'src/aircraft/cockpit.js',
  'src/aircraft/types.js',
  'src/aircraft/liveries.js',

  // The fleet models. Offline is the whole point of the service worker, and an
  // aeroplane that only exists when the wifi is up is not an aeroplane.
  'src/fleet/aircraft-game-bridge.js',
  'src/fleet/aircraft-fleet.js',
  'src/fleet/aircraft-core.js',
  'src/fleet/aircraft-light.js',
  'src/fleet/aircraft-transport.js',
  'src/fleet/aircraft-combat.js',
  'src/fleet/aircraft-impact.js',
  'src/fleet/aircraft-textures.js',
  'src/fleet/aircraft-upgrades.js',
  'src/fleet/common.js',
  'src/fleet/helicopter.js',
  'src/fleet/physics.js',
  'src/fleet/effects.js',

  'src/flight/input.js',
  'src/flight/controllers.js',
  'src/flight/autopilot.js',
  'src/flight/camera.js',

  'src/audio/index.js',
  'src/audio/mixer.js',
  'src/audio/engine.js',
  'src/audio/ambience.js',
  'src/audio/atc.js',
  'src/audio/alerts.js',
  'src/audio/music.js',

  'src/game/runner.js',
  'src/game/landing-zone.js',
  'src/game/missions.js',
  'src/game/mission-aircraft.js',
  'src/game/tutorial.js',
  'src/game/markers.js',
  'src/game/atc-director.js',
  'src/game/atc-controller.js',
  'src/game/atc-radio.js',
  'src/game/navguide.js',
  'src/game/taxi.js',

  'src/ui/hud.js',
  'src/ui/menus.js',
  'src/ui/controllers-panel.js',
  'src/ui/credits.js',


  /*
   * Seventeen modules were missing from this list — the credits and the
   * military unlock, the minimap, the touch controls, the boat and the car,
   * the disasters and the tornado. The runtime handler caches whatever the
   * game asks for, so they arrived after one online play; install the game
   * and go straight offline, though, and half of it was not there.
   */
  'src/audio/jet.js',
  'src/game/beacon.js',
  'src/game/campaign-b.js',
  'src/game/campaign.js',
  'src/game/disasters.js',
  'src/game/progression.js',
  'src/game/wreck.js',
  'src/ui/icons.js',
  'src/ui/minimap.js',
  'src/ui/touch.js',
  'src/vehicles/models.js',
  'src/vehicles/surface.js',
  'src/world/apron.js',
  'src/world/carrier.js',
  'src/world/carrier-underway.js',
  'src/world/sea-state.js',
  'src/world/tsunami.js',
  'src/features/tsunami.js',
  'src/world/features.js',
  'src/world/tornado.js',

  /*
   * And twenty-one more, which is the second time this list has fallen
   * behind the game. Between them they are the boat, the car, the
   * helicopter and the four-game menu — every HUD but the aeroplane's, the
   * job board, the boat and helicopter missions, the roads, the pads, the
   * seamarks, the vehicle engines and the game switcher itself. Install the
   * game, go offline, pick anything but Flight, and it was not there.
   *
   * The check in tests/selftest.js compares this list against every module
   * the running game actually loaded, so the next twenty-one cannot go
   * missing quietly.
   */
  'src/aircraft/models/skylark.js',
  'src/aircraft/models/civil-details.js',
  'src/aircraft/rotor-assist.js',
  'src/audio/vehicles.js',
  'src/fleet/airport.js',
  'src/fleet/atc.js',
  'src/fleet/ground.js',
  'src/fleet/maritime.js',
  'src/fleet/scenery.js',
  'src/game/jobs.js',
  'src/game/missions-boat.js',
  'src/game/missions-heli.js',
  'src/game/heli-coach.js',
  'src/game/pursuer.js',
  'src/ui/briefing.js',
  'src/ui/game-ui.js',
  'src/ui/hud-boat.js',
  'src/ui/hud-drive.js',
  'src/ui/hud-rotor.js',
  'src/ui/hud-stack.js',
  'src/vehicles/driving.js',
  'src/world/pads.js',
  'src/world/roads.js',
  'src/world/seamarks.js',

  // The plug-in layer and its slots — see src/game/extensions.js.
  'src/aircraft/extra/airliners.js',
  'src/aircraft/extra/fighters.js',
  'src/aircraft/extra/index.js',
  'src/features/index.js',
  'src/fleet/extra/airliners.js',
  'src/fleet/extra/fighters.js',
  'src/fleet/extra/index.js',
  'src/game/extensions.js',
  'src/game/extra/events.js',
  'src/game/extra/index.js',
  'src/game/extra/fire.js',
  'src/game/extra/meteor.js',
  // Added by tools/sync-precache.mjs.
  'src/features/airliners.js',
  'src/features/airport-services.js',
  'src/features/stovl.js',
  'src/features/heli-easy.js',
  'src/features/warnings-rules.js',
  'src/features/warnings.js',
  'src/features/aural.js',
  'src/features/aural/profiles.js',
  'src/world/airport-kit.js',
  'src/world/airport-layout.js',
  'src/world/airport-vehicles.js',
  // Added by tools/sync-precache.mjs.
  'src/features/explosions.js',
  'src/features/meteor.js',
  // Added by tools/sync-precache.mjs.
  'src/features/wildfire.js',
  'src/features/wildfire/audio.js',
  'src/features/wildfire/front.js',
  'src/features/wildfire/fx.js',
  'src/features/wildfire/grid.js',
  'src/features/wildfire/ground.js',
  'src/features/wildfire/hud.js',
  'src/features/wildfire/scenario.js',
  'src/features/wildfire/surface.js',
  'src/features/wildfire/tank.js',
  'src/features/wildfire/textures.js',
  'src/features/wildfire/woods.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/models/civil-build.js',
  'src/aircraft/models/civil-kit.js',
  'src/aircraft/models/courier.js',
  'src/aircraft/models/meridian.js',
  'src/aircraft/models/skyhook.js',
  'src/aircraft/models/tempest.js',
  // Added by tools/sync-precache.mjs.
  'src/features/onfoot.js',
  'src/features/staff.js',
  'src/features/staff/jobs.js',
  'src/features/staff/models.js',
  'src/features/staff/person.js',
  'src/features/staff/ui.js',
  'src/features/staff/vehicles.js',
  'src/features/staff/walk.js',
  // Added by tools/sync-precache.mjs.
  'src/features/maps-retired.js',
  // Added by tools/sync-precache.mjs.
  'src/features/events/bridge.js',
  'src/features/events/common.js',
  'src/features/events/escort.js',
  'src/features/events/hijack.js',
  'src/features/events/sfx.js',
  'src/features/events/ui.js',
  'src/features/events/vehicles.js',
  'src/features/flight-events.js',
  // Added by tools/sync-precache.mjs.
  'src/features/multiplayer.js',
  'src/features/multiplayer/interp.js',
  'src/features/multiplayer/link.js',
  'src/features/multiplayer/protocol.js',
  'src/features/multiplayer/remotes.js',
  'src/features/multiplayer/session.js',
  'src/features/multiplayer/signaling.js',
  'src/features/multiplayer/ui.js',
  // Added by tools/sync-precache.mjs.
  'src/features/traffic.js',
  'src/features/traffic/field.js',
  'src/features/traffic/lod.js',
  'src/features/traffic/path.js',
  'src/features/traffic/planner.js',
  'src/features/traffic/rules.js',
  'src/features/traffic/sound.js',
  'src/features/traffic/world-field.js',
  // Added by tools/sync-precache.mjs.
  'src/features/multiplayer/lobby.js',
  'src/features/multiplayer/lobbyui.js',
  'src/features/multiplayer/joinflow.js',
  // Added by tools/sync-precache.mjs.
  'src/features/breakup.js',
  'src/features/breakup/fx.js',
  'src/game/breakup.js',
  'src/game/breakup-mesh.js',
  'src/game/breakup-body.js',
  'src/aircraft/damage-handling.js',
  'src/features/crashes.js',
  'src/features/crashes/fx.js',
  'src/features/crashes/kinds.js',
  'src/features/crashes/marks.js',
  'src/features/crashes/motion.js',
  'src/features/wildfire-disaster.js',
  'src/game/happenings.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/extra/tpose.js',
  'src/aircraft/models/tpose-harrison.js',
  'src/features/eject.js',
  'src/features/eject/chute.js',
  'src/features/eject/dragchute.js',
  'src/features/eject/profiles.js',
  'src/features/eject/ui.js',
  'src/features/runaway.js',
  'src/features/landing-zones.js',
  'src/features/scp-site.js',
  'src/features/tpose.js',
  'src/features/uniforms.js',
  'src/features/wasted.js',
  // Added by tools/sync-precache.mjs.
  'src/features/fun.js',
  'src/features/fun/fx.js',
  'src/features/fun/save.js',
  'src/features/fun/smoke.js',
  'src/features/fun/ui.js',
  // Added by tools/sync-precache.mjs.
  'src/features/rocket.js',
  'src/features/rocket/audio.js',
  'src/features/rocket/camera.js',
  'src/features/rocket/flights.js',
  'src/features/rocket/hud.js',
  'src/features/rocket/menu.js',
  'src/features/rocket/models.js',
  'src/features/rocket/physics.js',
  'src/features/rocket/site.js',
  'src/features/rocket/space.js',
  // Added by tools/sync-precache.mjs.
  'src/features/multiplayer/events.js',
  // Added by tools/sync-precache.mjs.
  'src/features/multiplayer/admin.js',
  'src/features/multiplayer/p256.js',
  // Added by tools/sync-precache.mjs.
  'src/features/bump.js',
  'src/features/mpplay/shared.js',
  'src/features/bump-math.js',
  'src/features/mpplay/toon.js',
  'src/features/mpplay/sights.js',
  'src/features/mpworld.js',
  'src/features/mplook.js',
  'src/features/pvp.js',
  'src/features/pvp/rules.js',
  'src/features/race.js',
  'src/features/race/rules.js',
  // Added by tools/sync-precache.mjs.
  'src/features/race/courses.js',
  'src/features/race/draw.js',
  'src/features/race/hub.js',
  // Added by tools/sync-precache.mjs.
  'src/features/knockdown.js',
  'src/features/multiplayer/walkers.js',
  'src/features/pilot-mp.js',
  'src/features/ragdoll.js',
  // Added by tools/sync-precache.mjs.
  'src/features/carrier-ops.js',
  'src/features/carrier/deck.js',
  'src/features/carrier/gear.js',
  'src/features/carrier/lso.js',
  'src/features/carrier/ui.js',
  'src/features/carrier/visuals.js',
  'src/features/carrier/who.js',
  'src/features/rocket/spaceport.js',
  'src/features/roles.js',
  'src/features/tpose/moves.js',
  'src/features/tpose/signal.js',
  'src/features/tpose/ui.js',
  'src/game/roles/cast.js',
  'src/game/roles/hijack-lead.js',
  'src/game/roles/npc-flyer.js',
  'src/game/roles/roles.js',
  'src/game/roles/seats.js',
  'src/ui/hangar-showcase-ui.js',
  'src/ui/hangar-showcase.js',
  'src/ui/roles-ui.js',
  'src/world/carrier-berth.js',
  // Added by tools/sync-precache.mjs.
  'src/features/events/afo-combat.js',
  'src/features/events/afo.js',
  'src/game/extra/afo.js',
  'src/game/extra/scp.js',
  'src/game/roles/afo-lead.js',
  // Added by tools/sync-precache.mjs.
  'src/features/sky.js',
  'src/features/events/afo-movie.js',
  'src/game/roles/afo-president.js',
  'src/aircraft/models/airliner-parts.js',
  'src/fleet/extra/airliner-kit.js',
  // Added by tools/sync-precache.mjs.
  'src/render/depth-layers.js',
  'src/render/flash-safety.js',
  'src/render/comic.js',
  // Added by tools/sync-precache.mjs.
  'src/features/achievements/data.js',
  'src/features/achievements/icons.js',
  'src/features/achievements/index.js',
  'src/features/achievements/rules.js',
  'src/features/achievements/store.js',
  'src/features/achievements/ui.js',
  // Added by tools/sync-precache.mjs.
  'src/features/ambient.js',
  'src/features/ambient/boats.js',
  'src/features/ambient/cars.js',
  'src/features/ambient/jams.js',
  'src/features/ambient/flyers.js',
  'src/features/ambient/lanes.js',
  'src/features/emergency-scene.js',
  'src/features/emergency-scene/city.js',
  'src/features/emergency-scene/dispatch.js',
  'src/features/emergency-scene/models.js',
  'src/features/spawns.js',
  'src/features/spawns/ui.js',
  'src/world/ambient.js',
  'src/world/spawns.js',
  // Added by tools/sync-precache.mjs.
  'src/features/heatseek-disaster.js',
  'src/features/atc-disasters.js',
  'src/game/atc-phrases.js',
  'src/world/tornado-damage.js',
  'src/features/heatseek.js',
  'src/features/heatseek/fly.js',
  'src/features/heatseek/hud.js',
  'src/features/heatseek/rules.js',
  'src/features/heatseek/world.js',
  'src/features/multiplayer/owner.js',
  'src/features/owner.js',
  // Added by tools/sync-precache.mjs.
  'src/features/owner/common.js',
  'src/features/owner/disasters.js',
  'src/features/owner/fx.js',
  'src/features/owner/place.js',
  'src/features/owner/teleport.js',
  'src/features/owner/trolls.js',
  'src/story/beats.js',
  'src/story/brands.js',
  'src/story/ch01-the-glint.js',
  'src/story/ch02-fire-line.js',
  'src/story/ch03-range-control.js',
  'src/story/ch04-low-water.js',
  'src/story/ch05-the-bridge.js',
  'src/story/ch06-mayday.js',
  'src/story/chapters.js',
  'src/story/cinema.js',
  'src/story/credits.js',
  'src/story/director.js',
  'src/story/index.js',
  'src/story/lessons.js',
  'src/story/portraits.js',
  'src/story/save.js',
  'src/story/script.js',
  'src/story/sentinel.js',
  'src/story/sets.js',
  'src/story/ui.js',
  // Added by tools/sync-precache.mjs.
  'src/features/gunsight.js',
  'src/features/gunsight/hud.js',
  'src/features/gunsight/rules.js',
  // The map loading screen (its pictures are in OPTIONAL below).
  'src/features/loading-screens.js',
  'src/features/demos-door.js',
  'src/ui/loading-screen.js',
  'src/ui/loading-tips.js',
  'src/ui/loading-focus.js',
  // Added by tools/sync-precache.mjs.
  'src/features/bird-strike.js',
  'src/features/battery-saver.js',
  'src/ui/shown-games.js',
  // Added by tools/sync-precache.mjs.
  'src/render/ocean-material.js',
  // Added by tools/sync-precache.mjs.
  'src/render/paint.js',
  'src/render/post.js',
  'src/render/quality-probe.js',
  // Added by tools/sync-precache.mjs.
  'src/render/dyn-res.js',
  // Added by tools/sync-precache.mjs.
  'src/render/surfaces.js',
  // Added by tools/sync-precache.mjs.
  'src/features/breakup/airframe.js',
  'src/features/breakup/building.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/bay-door-seat.js',
  'src/aircraft/extra/helis.js',
  'src/aircraft/model-quality.js',
  'src/aircraft/models/helis.js',
  'src/fleet/aircraft-realism.js',
  // Added by tools/sync-precache.mjs.
  'src/features/multiplayer/config.js',
  'src/features/multiplayer/transport.js',
  // Added by tools/sync-precache.mjs.
  'src/ui/conditions.js',
  'src/ui/pills.js',
  'src/ui/ribbon.js',
  'src/ui/touchdown.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/cockpit/canopy.js',
  'src/aircraft/cockpit/common.js',
  'src/aircraft/cockpit/families.js',
  'src/aircraft/cockpit/gauges.js',
  'src/aircraft/cockpit/generic.js',
  'src/aircraft/cockpit/light.js',
  'src/aircraft/cockpit/paint.js',
  'src/aircraft/cockpit/panel-canvas.js',
  'src/aircraft/cockpit/space.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/cockpit/deck-skin.js',
  'src/aircraft/cockpit/displays.js',
  'src/aircraft/cockpit/flightdeck.js',
  'src/aircraft/cockpit/heli.js',
  'src/aircraft/cockpit/jet.js',
  'src/aircraft/cockpit/kit.js',
  // Added by tools/sync-precache.mjs.
  'src/ui/hangar-shelves.js',
  // Added by tools/sync-precache.mjs.
  'src/ui/touch-coverage.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/systems.js',
  'src/features/pilot-systems.js',
  'src/features/atc-plus.js',
  'src/features/atc-radio-ui.js',
  'src/features/controllers-hud.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/reheat.js',
  'src/features/speed-feel.js',
  'src/features/ground-wash.js',
  'src/features/ground-wash/fx.js',
  'src/features/ground-wash/model.js',
  'src/features/ground-wash/run.js',
  // Added by tools/sync-precache.mjs.
  'src/ui/chart-palette.js',
  'src/ui/damage-planform.js',
  'src/world/airport-markings.js',
  'src/world/terminal-look.js',
  // Added by tools/sync-precache.mjs.
  'src/ui/speed-bands.js',
  // Added by tools/sync-precache.mjs.
  'src/core/edition.js',
  'src/ui/safety-intro.js',
  'src/render/render-origin.js',
  'src/world/navfield.js',
  'src/world/worldmap/flora.js',
  'src/world/worldmap/horizon.js',
  // Added by tools/sync-precache.mjs.
  'src/core/plane-paint.js',
  // Added by tools/sync-precache.mjs.
  'src/features/life/crowd.js',
  'src/world/vehicle-footprints.js',
  // Added by tools/sync-precache.mjs.
  'src/ui/touch-modes.js',
  // Added by tools/sync-precache.mjs: the live map (src/features/livemap/).
  'src/features/livemap/airspace.js',
  'src/features/livemap/chart.js',
  'src/features/livemap/chart-worker.js',
  'src/features/livemap/geo.js',
  'src/features/livemap/livemap.js',
  'src/features/livemap/nav.js',
  'src/features/livemap/places.js',
  'src/features/livemap/render.js',
  'src/features/livemap/shade.js',
  'src/features/livemap/where.js',
  // Added by tools/sync-precache.mjs.
  'src/features/cockpit-cam.js',
  // Added by the WORLD lane (w18).
  'assets/models/scenery/boulder.glb',
  'assets/models/scenery/pier-section.glb',
  'assets/models/scenery/quiver-tree.glb',
  'assets/models/scenery/rock-face.glb',
  'assets/models/scenery/utility-pole.glb',
  'src/aircraft/takeoff-runs.js',
  'src/world/worldmap/field-look.js',
  'src/world/worldmap/landcover.js',
  'src/world/worldmap/network-look.js',
  'src/world/worldmap/personas.js',
  'src/world/worldmap/props.js',
  'src/world/worldmap/tree-cards.js',
  'src/world/worldmap/waters.js',
  'src/world/worldmap/world-terrain.js',
  // Added by tools/sync-precache.mjs.
  'src/world/wx.js',
  // Added by tools/sync-precache.mjs.
  'src/features/wx-map.js',
  // The weather team: live weather, weather emergencies, the weather radar, the seasons.
  'src/features/weather-live.js',
  'src/features/geese.js',
  'src/features/sea-life.js',
  'src/features/sealife/draw.js',
  'src/features/sealife/models.js',
  'src/features/sealife/plan.js',
  'src/features/sealife/run.js',
  'src/features/skein/plan.js',
  'src/features/skein/run.js',
  'src/features/stir.js',
  'src/features/stir/plan.js',
  'src/features/stir/run.js',
  'src/features/realism.js',
  'src/features/realism/core.js',
  'src/features/realism/rules.js',
  'src/features/realism/vspeed-table.js',
  'src/features/realism/vspeed-ui.js',
  'src/features/realism/cold-dark.js',
  'src/features/realism/cold-dark-card.js',
  'src/features/weather/emergencies.js',
  'src/features/weather/emergency-rules.js',
  'src/features/weather/live-rules.js',
  'src/features/weather/radar-math.js',
  'src/features/weather/radar.js',
  'src/features/weather/season-rules.js',
  'src/features/weather/seasons.js',
  // Added by tools/sync-precache.mjs.
  'src/render/height-fog.js',
  // Added by tools/sync-precache.mjs.
  'src/game/checkpoint.js',
  'src/game/speed-text.js',
  'src/render/shader-warm.js',
  // Added by tools/sync-precache.mjs.
  'src/features/dev-console.js',
  'src/aircraft/cockpit/harrison.js',
  'src/features/achievements/notes.js',
  'src/render/weak-device.js',
  // Added by tools/sync-precache.mjs.
  'src/features/scp-escape.js',
  'src/features/scp-escape-id.js',
  'src/game/extra/scp-escape.js',
  // The Nov 4 demo pass (frame budget, load reliability, touch wording).
  'src/ui/frame-budget.js',
  'src/core/load-retry.js',
  'src/ui/touch-words.js',
  // Added by tools/sync-precache.mjs.
  'src/world/real-scenery.js',
  'src/world/real-trees.js',
  'src/world/woods.js',
  // Added by tools/sync-precache.mjs.
  'src/world/real-buildings.js',
  'src/world/atmos.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/blob-shadow.js',
  'src/aircraft/tyre-smoke.js',
  // Added by tools/sync-precache.mjs.
  'src/world/turbulence.js',
  // Added by tools/sync-precache.mjs.
  'src/features/festive.js',
  'src/features/festive-ui.js',
  'src/features/festive/planes.js',
  'src/features/holiday-notes.js',
  'src/features/holiday/gift.js',
  'src/features/holiday/wrapped-stats.js',
  'src/features/holiday/wrapped-ui.js',
  'src/features/festive/snow.js',
  // Added by tools/sync-precache.mjs.
  'src/features/scp-models.js',
  'src/features/world-traffic.js',
  'src/world/worldmap/traffic-plan.js',
  // Added by tools/sync-precache.mjs.
  'src/features/wm-pin.js',
  'src/world/worldmap/pin.js',
  'src/features/farlands-run.js',
  'src/world/worldmap/farlands-look.js',
  'src/world/worldmap/farlands.js',
  // Added by tools/sync-precache.mjs.
  'src/world/worldmap/pin-far.js',
  'src/features/damage-model.js',
  'src/features/aircraft-power.js',
  'src/features/ground-service.js',
  'src/features/ground-service/crew.js',
  'src/features/ground-service/repair-jobs.js',
  'src/features/systems-panel.js',
  'src/aircraft/power.js',
  'src/features/damage/marks.js',
  'src/features/damage/rules.js',
  'src/features/damage/sounds.js',
  'src/features/ditching.js',
  'src/features/ditching/judge.js',
  'src/features/ditching/scene.js',
  'src/features/ditching/water-fx.js',
  'src/game/extra/ditching.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/extra/floatplane.js',
  'src/aircraft/models/petrel.js',
  'src/features/floatplane.js',
  'src/features/floatplane/hydro.js',
  // Added by tools/sync-precache.mjs.
  'src/world/skyline.js',
  'src/world/worldmap/town-grid.js',
  'src/world/worldmap/town-stream.js',
  'src/fleet/extra/title-slot.js',
  'src/fleet/extra/wordmarks.js',
  // Added by tools/sync-precache.mjs.
  'src/features/fun-missions.js',
  'src/game/fun-kit.js',
  'src/game/more/flight-core.js',
  'src/game/more/flight-fun.js',
  'src/game/more/heli-fun.js',
  'src/game/more/heli.js',
  'src/game/more/index.js',
  'src/game/more/patch.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/extra/secret.js',
  'src/features/airfield-use.js',
  'src/features/interact.js',
  'src/features/interiors/build.js',
  'src/features/interiors/decor.js',
  'src/features/interiors/furniture.js',
  'src/features/interiors/gate.js',
  'src/features/interiors/hook.js',
  'src/features/interiors/materials.js',
  'src/features/interiors/plan.js',
  'src/features/interiors/walk.js',
  'src/features/interiors/window-snow.js',
  'src/features/rides.js',
  'src/features/secrets.js',
  'src/features/secrets/build.js',
  'src/features/secrets/data.js',
  'src/features/secrets/env.js',
  'src/features/secrets/menu.js',
  'src/features/secrets/reveal.js',
  'src/features/secrets/sites.js',
  'src/features/secrets/store.js',
  // Added by tools/sync-precache.mjs.
  'src/features/passengers.js',
  'src/features/passengers/boarding.js',
  'src/features/passengers/cabin.js',
  'src/features/passengers/comfort.js',
  'src/features/passengers/evac.js',
  'src/features/passengers/exits.js',
  'src/features/passengers/jumpers.js',
  'src/features/passengers/layout.js',
  'src/features/passengers/pa.js',
  'src/features/passengers/state.js',
  'src/features/passengers/turnaround.js',
  'src/features/passengers/ui.js',
  'src/features/passengers/walkers.js',
  'src/game/more/passengers.js',
  // Added by tools/sync-precache.mjs.
  'src/features/traffic/priority.js',
  'src/features/traffic/setting.js',
  // Added by tools/sync-precache.mjs.
  'src/features/later.js',
  // Added by tools/sync-precache.mjs.
  'src/features/cloud-layer.js',
  'src/world/cloud-deck.js',
  // THE REAL NIGHT SKY: the code only. Its three files (assets/textures/sky/: the star catalogue, the Milky Way, the
  // moon's face, 310 KB together) are fetched after the menu and kept by the cache-first handler below; without
  // them the dome draws its own stars.
  'src/features/night-sky.js',
  'src/features/night-sky/astro.js',
  // THE GLORY and the aeroplane's shadow on the cloud tops.
  'src/features/glory.js',
  'src/features/glory/optics.js',
  'src/features/contrails.js',
  'src/features/contrails/rules.js',
  'src/features/contrails/liner.js',
  'src/features/life/landside-look.js',
  'src/features/life/landside-plan.js',
  // Added by tools/sync-precache.mjs.
  'src/features/life/doors.js',
  // Added by tools/sync-precache.mjs.
  'src/features/cockpit-dress.js',
  'src/features/cockpit-dress/art.js',
  'src/features/cockpit-deep/bake.js',
  'src/features/cockpit-deep/decks.js',
  'src/features/cockpit-deep/fittings.js',
  'src/features/cockpit-deep/index.js',
  'src/features/cockpit-deep/movers.js',
  'src/features/cockpit-deep/parts.js',
  'src/features/cockpit-deep/rain.js',
  'src/features/cockpit-deep/switchgear.js',
  'src/features/cockpit-hero/airliner.js',
  'src/features/cockpit-hero/ao.js',
  'src/features/cockpit-hero/clickable.js',
  'src/features/cockpit-hero/fcu.js',
  'src/features/cockpit-hero/fighter.js',
  'src/features/cockpit-hero/glass.js',
  'src/features/cockpit-hero/heli.js',
  'src/features/cockpit-hero/index.js',
  'src/features/cockpit-hero/materials.js',
  'src/features/cockpit-hero/parts.js',
  'src/features/cockpit-hero/skylark.js',
  'src/features/cockpit-plus/bezels.js',
  'src/features/cockpit-plus/hand.js',
  'src/features/cockpit-plus/index.js',
  'src/features/cockpit-plus/night.js',
  'src/features/cockpit-plus/pilot.js',
  'src/features/cockpit-rooms/airliner.js',
  'src/features/cockpit-rooms/index.js',
  'src/features/cockpit-rooms/jet.js',
  'src/features/cockpit-rooms/light.js',
  'src/features/cockpit-rooms/liner.js',
  'src/features/cockpit-rooms/surface.js',
  'src/features/cockpit-rooms/wall.js',
  'src/world/worldmap/biome-trees.js',
  'src/world/worldmap/biomes.js',
  'src/features/terminal/activities.js',
  'src/features/apron-models.js',
  'src/world/apron-detail.js',
  'src/features/terminal/atlas.js',
  'src/features/terminal/dress.js',
  'src/features/terminal/festive.js',
  'src/features/terminal/interior.js',
  'src/features/terminal/look.js',
  'src/features/terminal/plan.js',
  'src/features/terminal/wing.js',
  'src/features/walk-in.js',
  // Added by tools/sync-precache.mjs.
  'src/world/worldmap/field-detail.js',
  // Added by tools/sync-precache.mjs.
  'src/features/hud-readouts.js',
  'src/features/stall-speed.js',
  // Added by tools/sync-precache.mjs.
  'src/audio/profile.js',
  'src/features/flight-sound.js',
  'src/features/sound-samples.js',
  'src/features/ocean-ambience.js',
  'src/features/ocean/maths.js',
  'src/features/ocean/sea.js',
  'src/features/soundscape.js',
  'src/features/soundscape/layers.js',
  'src/features/soundscape/maths.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/extra/javelin.js',
  'src/fleet/extra/javelin.js',
  'src/aircraft/extra/spireline.js',
  'src/features/far-glitch.js',
  'src/world/worldmap/void-city-craft.js',
  'src/world/worldmap/void-city-look.js',
  'src/world/worldmap/void-city.js',
  // Added by tools/sync-precache.mjs.
  'src/aircraft/real-detail.js',
  'src/aircraft/plane-depth.js',
  'src/aircraft/real-packed.js',
  'src/vendor/addons/KTX2Loader.js',
  'src/vendor/addons/WorkerPool.js',
  'src/vendor/addons/ktx-parse.module.js',
  'src/vendor/addons/meshopt_decoder.module.js',
  'src/vendor/addons/zstddec.module.js',
  'src/vendor/basis/basis_transcoder.js',
  'src/features/onfoot-grass.js',
  'src/features/street-life.js',
  'src/features/streetlife/highway-look.js',
  'src/features/streetlife/walkers.js',
  'src/world/highway-plan.js',
  // Added by tools/sync-precache.mjs.
  'src/features/ambient/car-models.js',
  'src/world/town-dress.js',
  'src/features/photo-studio.js',
  'src/features/studio/studio-ui.js',
  'src/features/studio/skywrite.js',
  'src/features/studio/studio.js',
  'src/aircraft/real-fit.js',
  'src/aircraft/real-flaps.js',
  'src/aircraft/real-gear.js',
  'src/aircraft/real-light.js',
  // Added by tools/sync-precache.mjs.
  'src/features/airport-chart.js',
  'src/features/airport-chart/draw.js',
  'src/features/airport-chart/model.js',
  'src/features/airport-chart/panel.js',
  'src/features/airport-chart/sources.js',
  'src/features/airport-real.js',
  'src/features/jetway-walk.js',
  'src/features/jetway/board.js',
  'src/features/copilot/hook.js',
  'src/features/copilot/index.js',
  'src/features/copilot/captain.js',
  'src/features/copilot/lines.js',
  'src/features/copilot/ui.js',
  'src/features/passenger/hook.js',
  'src/features/passenger/index.js',
  'src/features/passenger/plan.js',
  'src/features/passenger/cabin.js',
  'src/features/passenger/ui.js',
  'src/features/jetway/shape.js',
  'src/features/jetway/walk.js',
  'src/world/airport-dress.js',
  'src/world/airport-runways.js',
  'src/world/pads-dress.js',
  'src/world/worldmap/field-site.js',
  'src/vendor/three.module.js',
  'src/vendor/three.LICENSE',

  // WORLD MAP — PREVIEW (features/world-preview.js): its own card in the map
  // picker; the ground streams in tiles from a module worker.
  'src/features/world-preview.js',
  'src/world/worldmap/preview.js',
  'src/world/worldmap/preview-data.js',
  'src/world/worldmap/names.js',
  'src/world/worldmap/stream.js',
  'src/world/worldmap/tiles.js',
  'src/world/worldmap/terrain-worker.js',
  'src/world/worldmap/outstation.js',

  // BLENDER MODELS: the helicopter, van and launch (tools/blender/), and
  // the reader that draws them. 2.1 MB, the game's only model files.
  'src/vehicles/glb.js',
  'src/vehicles/blender-models.js',
  'src/vehicles/blender-boat-water.js',
  'assets/models/skyhook.glb',
  'assets/models/courier-van.glb',
  'assets/models/kestrel-launch.glb',
  // Added by tools/sync-precache.mjs.
  'src/features/mpskin.js',

  // new-aircraft: the popular airliners and the giants. (CACHE_VERSION is
  // left for the release to bump.)
  'src/aircraft/extra/jet-shapes.js',
  'src/aircraft/extra/jets.js',
  'src/aircraft/extra/giants.js',
  'src/fleet/extra/jets.js',
  'src/fleet/extra/giants.js',
  'src/features/giants.js',
  // ...and the B-1B Lancer: its numbers, its swing wing, its model, its keys and panel.
  'src/aircraft/extra/lancer.js',
  'src/aircraft/swing-wing.js',
  'src/fleet/extra/lancer.js',
  'src/features/swing-wing.js',
  // ...and the C-17 Globemaster III: its numbers, its model with the cargo ramp, the ramp's key and panel.
  'src/aircraft/extra/c17.js',
  'src/fleet/extra/c17.js',
  'src/aircraft/extra/strategic.js',
  // ...and Santa's sleigh: its numbers, its drawing, its feature.
  'src/aircraft/extra/sleigh.js',
  'src/aircraft/models/sleigh.js',
  'src/features/sleigh.js',
  'src/features/speed-blur.js',
  // ...and the calm ground under it (the made ground's lookups, the lines thinner than a pixel).
  'src/features/ground-calm.js',
  'src/features/motion-calm.js',
  'src/fleet/extra/sr71.js',
  'src/fleet/extra/b52.js',
  'src/features/cargo-ramp.js',
  // ...and the A-10 Thunderbolt II.
  'src/aircraft/extra/attack.js',
  'src/fleet/extra/attack.js',
  // REAL MODELS: the code only. The files themselves (assets/models/real/*.glb,
  // 0.1-1.1 MB each) are NOT in this list on purpose -- one is fetched when that
  // aeroplane is first picked, and the cache-first handler below keeps it, so a
  // type seen once flies in its real skin offline too.
  'src/aircraft/real-models.js',
  // ...and its detail maps' code (real-packed.js, real-detail.js, vendor/addons, vendor/basis's
  // .js) is listed with the rest; vendor/basis/basis_transcoder.wasm (515 KB) is NOT: it is
  // fetched the first time a packed model's maps are decoded and kept by the runtime cache.
  // AIRLINE LETTERING: the OFL faces each airline's name is lettered in
  // (src/render/airline-fonts.js, assets/fonts/FONTS.md), about 300 KB in all.
  // HD TEXTURES: the code only. The photographs themselves (assets/textures/hd/, 2.7 MB on Medium,
  // 5.6 MB on High) are NOT in this list on purpose -- Low never asks for them, and the cache-first
  // handler below keeps each one once it has been fetched, so a quality seen once has them offline.
  'src/features/textures-hd.js',
  'src/features/textures-hd/manifest.js',
  'src/render/airline-fonts.js',
  // ...and the airlines' fin marks, drawn as brand marks (src/fleet/extra/emblems.js).
  'src/fleet/extra/emblems.js',
  // ...the paint shop's drawings, and the paint fitted to the real airframes.
  'src/fleet/extra/livery-art.js',
  'src/fleet/extra/real-paint.js',
  // WORLD LIFE: people on the airfield and the apron's service vehicles on their rounds.
  'src/features/world-life.js',
  'src/features/life/plan.js',
  'src/features/life/people.js',
  'src/features/life/vans.js',
  'assets/fonts/archivo-black-400-normal.woff2',
  'assets/fonts/barlow-condensed-700-normal.woff2',
  'assets/fonts/cinzel-700-normal.woff2',
  'assets/fonts/cormorant-garamond-700-normal.woff2',
  'assets/fonts/exo-2-700-italic.woff2',
  'assets/fonts/jost-400-normal.woff2',
  'assets/fonts/jost-500-normal.woff2',
  'assets/fonts/jost-600-normal.woff2',
  'assets/fonts/jost-700-normal.woff2',
  'assets/fonts/josefin-sans-600-normal.woff2',
  'assets/fonts/kanit-600-normal.woff2',
  'assets/fonts/league-spartan-700-normal.woff2',
  'assets/fonts/lora-600-italic.woff2',
  'assets/fonts/montserrat-700-normal.woff2',
  'assets/fonts/montserrat-800-normal.woff2',
  'assets/fonts/nunito-sans-600-normal.woff2',
  'assets/fonts/oswald-600-normal.woff2',
  'assets/fonts/playfair-display-700-normal.woff2',
  'assets/fonts/rubik-900-normal.woff2',
  'assets/fonts/titillium-web-700-normal.woff2',
  // The crash slide and the sea: spray, slide marks, the view of the wreck, and under the water.
  'src/features/breakup/crash-view.js',
  'src/features/breakup/replay-player.js',
  'src/features/breakup/replay-video.js',
  'src/features/breakup/scars.js',
  'src/features/flight-recorder.js',
  'src/features/flight-recorder/ui.js',
  'src/features/breakup/slide.js',
  'src/features/breakup/water-impact.js',
  'src/features/underwater/index.js',
  'src/features/underwater/seabed.js',
  'src/features/underwater/tint.js',
  'src/features/underwater/water.js',
];

// Files that are useful but not required for the game to run. If one of these
// fails to cache, offline play still works.
const OPTIONAL = [
  'assets/atc/manifest.json',
  'assets/sounds/manifest.json',
  'tests/selftest.js',
  'README.md',
  // The map loading screens' pictures (src/features/loading-screens.js): 31 JPEGs, under 250 KB each.
  // A map whose picture is missing shows its gradient instead, so these are not required.
  'assets/loading/kestrel.jpg',
  'assets/loading/meadow.jpg',
  'assets/loading/atoll.jpg',
  'assets/loading/fjord.jpg',
  'assets/loading/ember.jpg',
  'assets/loading/airbase.jpg',
  'assets/loading/gateway.jpg',
  'assets/loading/northwatch.jpg',
  'assets/loading/nunatak.jpg',
  'assets/loading/condor.jpg',
  'assets/loading/sennen.jpg',
  'assets/loading/skerries.jpg',
  'assets/loading/longbank.jpg',
  'assets/loading/drovers.jpg',
  'assets/loading/cape.jpg',
  'assets/loading/cullen.jpg',
  'assets/loading/kestrel-port.jpg',
  'assets/loading/stacks.jpg',
  'assets/loading/rigs.jpg',
  'assets/loading/archipelago.jpg',
  'assets/loading/town.jpg',
  'assets/loading/carriergroup.jpg',
  'assets/loading/coastroad.jpg',
  'assets/loading/delta.jpg',
  'assets/loading/firewatch.jpg',
  'assets/loading/harbour.jpg',
  'assets/loading/ravencrag.jpg',
  'assets/loading/lagoon.jpg',
  'assets/loading/meridian.jpg',
  'assets/loading/mountainpass.jpg',
  'assets/loading/stormcoast.jpg',
  // The 747's and the A380's cabin textures (src/features/interiors/materials.js): eight JPEGs, about 250 KB in all.
  // An interior whose texture is missing is the same meshes in their own colours, so these are not required.
  'assets/textures/interiors/carpet-business.jpg',
  'assets/textures/interiors/carpet-first.jpg',
  'assets/textures/interiors/leather.jpg',
  'assets/textures/interiors/metal.jpg',
  'assets/textures/interiors/panel.jpg',
  'assets/textures/interiors/stone.jpg',
  'assets/textures/interiors/vinyl.jpg',
  'assets/textures/interiors/wood.jpg',
];

/**
 * How many precache fetches run at once. The install used to fire every one
 * of the ~600 files in a single Promise.all, each with `cache: 'reload'` —
 * which bypasses the HTTP cache the page has just filled, so a first visit
 * downloaded the whole game twice, all of it at once, while the player was
 * already on the menu loading fonts, skins and the first aeroplane: the
 * "400-file precache competing at first visit" of the Tomm1z pass
 * (.claude/devtools/briefs/tomm1z-video.md). Now a few at a time, and
 * `cache: 'no-cache'` (revalidate: a conditional request, the cached body
 * when the server says it is unchanged), which is the same freshness
 * guarantee without the second download.
 */
const PRECACHE_PARALLEL = 3;

/** Run `fn` over `items`, at most `n` at a time, in order. */
async function eachLimited(items, n, fn) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      // addAll fails the whole install if one file 404s, so add individually
      // and report anything missing to the console instead of breaking install.
      await eachLimited([...PRECACHE, ...OPTIONAL], PRECACHE_PARALLEL, async (url) => {
        try {
          const res = await fetch(new Request(url, { cache: 'no-cache' }));
          if (res.ok) await cache.put(url, res);
          else console.warn('[sw] could not precache', url, res.status);
        } catch (err) {
          console.warn('[sw] could not precache', url, err);
        }
      });
      /*
       * No skipWaiting here (the owner, 2026-10-31: "fix the double loading
       * screen"). Taking over at once made the open page reload for the new
       * version, so you saw the whole loading screen twice. A new version now
       * WAITS: the page offers "Update now" on the menu (main.js), and the
       * next time the game is opened it is switched to in the first instant,
       * before the long load (index.html). A first visit has no old worker,
       * so it is active at once anyway.
       */
    })()
  );
});

/** "Switch to me now": from the page, at boot (index.html) or from the menu's Update now (main.js). */
self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE_VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache the source ZIP — it is large and only ever downloaded once.
  if (url.pathname.includes('/download/')) return;

  /*
   * And never cache /gpt/, which is a whole second copy of the game.
   *
   * It is the build ChatGPT delivered on 20 September, kept beside this one
   * behind Dev mode so the two can be compared. Four megabytes of modules
   * that nobody plays offline, on the same origin as the game that does, is
   * exactly what the cache should not fill up with.
   */
  if (url.pathname.includes('/gpt/')) return;
  // The side-by-side page loads both copies; it is a tool, not the game.
  if (url.pathname.endsWith('/compare.html')) return;

  /*
   * Code goes to the network first; everything else comes from the cache first.
   *
   * The whole app used to be cache-first with a background refresh, which
   * meant a change only appeared on the *second* load — and with the cache
   * version left at v14 while the game reached v23, it often never appeared at
   * all. Several bugs were reported as "still broken" when they had in fact
   * been fixed; the browser was simply showing code from weeks earlier.
   *
   * Markup, styles and modules are small, so asking the network for them costs
   * little and guarantees the running game is the game as written. If the
   * network does not answer within a moment — or at all, which is the point of
   * an offline game — the cached copy is served exactly as before.
   */
  const isCode = /\.(js|css|html|webmanifest)$/.test(url.pathname) || req.mode === 'navigate';

  /*
   * ...that was the rule until the Chromebook pass (2026-10-30). Network-first
   * code meant a REPEAT visit on a slow connection fetched every one of the
   * ~440 modules again, each racing a 2.5 s timer: on a school Chromebook's
   * wifi the second visit was as slow as the first, and worse, a module that
   * lost its race came from the cache while its neighbour came fresh. The
   * precache belongs to one CACHE_VERSION, activate() deletes every other
   * cache, and deploy.sh refuses a release whose game files changed without a
   * new CACHE_VERSION -- so a cached module IS the current module. Code is
   * cache-first now, like everything else, and the browser's own byte-check of
   * sw.js on every load (register + update) is what brings a new version in.
   * A navigation (the page itself) stays network-first with the timer, so a
   * new release is noticed on the next load and the old shell is still there
   * when the wire is down.
   */
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_VERSION);
        try {
          const fresh = await Promise.race([
            fetch(req),
            new Promise((_, rej) => setTimeout(() => rej(new Error('slow')), 2500)),
          ]);
          if (fresh && fresh.ok && fresh.type === 'basic') await cache.put(req, fresh.clone());
          return fresh;
        } catch (err) {
          const hit = await cache.match(req, { ignoreSearch: true });
          if (hit) return hit;
          // /devmode/ is its own page, not the game's shell.
          if (/\/devmode\/?$/.test(url.pathname)) {
            const dm = await cache.match('devmode/index.html');
            if (dm) return dm;
          }
          if (req.mode === 'navigate') {
            const shell = await cache.match('index.html');
            if (shell) return shell;
          }
          return new Response('Offline and this file is not cached.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain' },
          });
        }
      })()
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_VERSION);
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit && isCode) return hit;       // code is pinned by CACHE_VERSION: no refresh, no second download
      if (hit) {
        // Refresh in the background so updates land on the next visit.
        event.waitUntil(
          (async () => {
            try {
              const fresh = await fetch(req);
              if (fresh.ok) await cache.put(req, fresh.clone());
            } catch (err) {
              /* offline — the cached copy is what we want anyway */
            }
          })()
        );
        return hit;
      }
      try {
        const res = await fetch(req);
        if (res.ok && res.type === 'basic') await cache.put(req, res.clone());
        return res;
      } catch (err) {
        // Offline and not cached: for navigations, hand back the app shell.
        if (req.mode === 'navigate') {
          const shell = await cache.match('index.html');
          if (shell) return shell;
        }
        return new Response('Offline and this file is not cached.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain' },
        });
      }
    })()
  );
});
