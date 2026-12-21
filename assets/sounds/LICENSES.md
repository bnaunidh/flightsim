# Recorded sounds and their licences

Every file here is cut from the recording named below: trimmed, high-passed, made mono,
levelled and (for a loop) cross-faded into itself, then encoded as AAC. Nothing else was
done to them. The cuts are reproducible: `flightsim-models-inbox/sounds/_build/build_sounds.py`
lists every source and every second, and `BATCH-10-SOUNDS.md` beside it logs each download
(the sea's two loops: `BATCH-11-SEA.md`).

**Nobody working on this game has heard any of them.** They were chosen and checked as data
(spectrograms, levels, a speech-like-modulation check, frames of the source video to see what
was making the sound). Listen before relying on one; a slot whose file is removed from
`manifest.json` goes back to its synthesised sound.

Only CC0, public domain and CC BY. The CC BY ones are credited in the game's Credits screen
(`src/ui/credits.js`) as their licences ask.

| Slot | File(s) | Recording | Licence | Source | Cut (s) | Note |
|---|---|---|---|---|---|---|
| `touchdown.paved` | touchdown-1.m4a, touchdown-2.m4a, touchdown-3.m4a | "Screeching Tires #1, #2, #3", Dorian Clair (BigSoundBank #2368-2370) | CC0 1.0 | https://bigsoundbank.com/screeching-tires-1-s2368.html | 0.0-0.42; 0.0-0.42; 0.0-0.42 | car tyres, not aircraft: the first 0.42 s of each, the chirp |
| `gear.down` | gear-motor.m4a | "Little electric winch", Joseph Sardin (BigSoundBank #0708) | CC0 1.0 | https://bigsoundbank.com/little-electric-winch-s0708.html | 12.0-14.35 | a winch motor standing in for the gear pump; gear.up plays it 6 % faster |
| `gear.up` | gear-motor.m4a | same as `gear.down` | | | | played 6 % faster |
| `flaps` | flaps-motor.m4a | "Electric roof window opening", ezwa (pdsounds.org #118) | Public domain (PD-pdsounds, PD-author) | https://commons.wikimedia.org/wiki/File:Electric_roof_window_opening.ogg | 4.0-5.6 | a window motor standing in for the flap jack |
| `click.switch` | switch-1.m4a, switch-2.m4a, switch-3.m4a | "Switch #5", DavidGreck (BigSoundBank #0321) | CC0 1.0 | https://bigsoundbank.com/switch-5-s0321.html | 0.22-0.36; 0.8-0.94; 1.29-1.43 | three of the five clicks, one played at random |
| `click.lever` | lever.m4a | "Mechanical Sounds" lightclunk1.wav, CG Goldn (OpenGameArt) | CC0 1.0 | https://opengameart.org/content/mechanical-sounds | 0.0-0.35 |  |
| `door` | door.m4a | "Car door #2", Joseph Sardin (BigSoundBank #1276) | CC0 1.0 | https://bigsoundbank.com/car-door-2-s1276.html | 2.98-3.75 | one car-door close; no CC0 aircraft door was found |
| `splash` | splash.m4a | "Splash, Big #1", Joseph Sardin (BigSoundBank #1519) | CC0 1.0 | https://bigsoundbank.com/splash-big-1-s1519.html | 0.2-2.2 |  |
| `thunder.far` | thunder-far.m4a | "Thunder #7", Joseph Sardin & Axeline T. (BigSoundBank #3180) | CC0 1.0 | https://bigsoundbank.com/thunder-7-s3180.html | 0.0-5.0 | a single roll without rain |
| `thunder.near` | thunder-near.m4a | "Thunder #4", Joseph Sardin & Axeline T. (BigSoundBank #3115) | CC0 1.0 | https://bigsoundbank.com/thunder-4-s3115.html | 0.0-5.0 | a single clap without rain |
| `loop.cabin` | cabin.m4a | "Solomon Airlines A320 Landing in Honiara, Solomon Islands", skilled_methodz (YouTube, via Wikimedia Commons) | CC BY 3.0 (YouTube CC BY; not yet reviewed by a Commons licence reviewer) | https://commons.wikimedia.org/wiki/File:Solomon_Airlines_A320_Landing_in_Honiara,_Solomon_Islands.webm | 31.4-35.9 | A320 cabin on the approach, from the audio track |
| `loop.rain` | rain-windscreen.m4a | "Rain on car windshield #2", Joseph Sardin (BigSoundBank #1297) | CC0 1.0 | https://bigsoundbank.com/rain-on-car-windshield-2-s1297.html | 13.28-17.8 | recorded inside the car |
| `loop.turboprop.idle` | turboprop-taxi.m4a | "PC-12 Arrival" b-roll (AFRC-2026-14577-01), NASA Armstrong | Public domain (NASA) | https://images.nasa.gov/details/AFRC-2026-14577-01_PC12%20Arrival | 3.5-8.5 | a PC-12 taxiing toward the camera, PT6 at ground idle; audio from the original video |
| `loop.fighter` | fighter-reheat.m4a | "T-9 Jet Engine Test Cell", U.S. Department of Defense (via Wikimedia Commons) | Public domain (PD-USGov) | https://commons.wikimedia.org/wiki/File:T-9_Jet_Engine_Test_Cell.webm | 25.7-31.2 | a B-1B F101 in reheat in a test cell |
| `loop.fighter.idle` | fighter-taxi.m4a | "NASA's X-59 Quiet Supersonic Aircraft Begins Taxi Tests" b-roll (AFRC_2025_14531), NASA Armstrong | Public domain (NASA) | https://images.nasa.gov/details/AFRC_2025_14531_X59_Taxi_Broll | 17.0-22.0 | the X-59's F414 taxiing; audio from the original video |
| `loop.piston` | piston-runup.m4a | "Cessna 172 takeoff at LJCL (Levec)", Miha Lesjak (YouTube, via Wikimedia Commons) | CC BY 3.0 (licence reviewed 2022-03-08) | https://commons.wikimedia.org/wiki/File:Cessna_172_takeoff_at_LJCL_(Levec).webm | 49.4-54.4 | a C172 at take-off power, heard from beside the field |
| `loop.turboprop` | turboprop-cabin.m4a | "Twin Otter Takeoff - Solomon Airlines - Fera, Solomon Islands", skilled_methodz (YouTube, via Wikimedia Commons) | CC BY 3.0 (YouTube CC BY; not yet reviewed by a Commons licence reviewer) | https://commons.wikimedia.org/wiki/File:Twin_Otter_Takeoff_-_Solomon_Airlines_-_Fera,_Solomon_Islands.webm | 22.5-27.5 | DHC-6 cabin beside the engine, climb power |
| `loop.jet` | jet-takeoff.m4a | "DHL (ABX Air) N775AX 767-200 Takeoff Portland Airport (PDX)", PDX Aviation - HD(ish) Plane Spotting (YouTube, via Wikimedia Commons) | CC BY 3.0 (YouTube review 2020-02-13) | https://commons.wikimedia.org/wiki/File:DHL_(ABX_Air)_N775AX_767-200_Takeoff_Portland_Airport_(PDX).ogv | 4.9-8.9 | a 767 spooling up for take-off, from beside the runway |
| `loop.rotor` | rotor.m4a | "2 helicopters, start and takeoff #2", Joseph Sardin (BigSoundBank #2733) | CC0 1.0 | https://bigsoundbank.com/2-helicopters-start-and-takeoff-2-s2733.html | 178.8-183.8 | an SA342 Gazelle (by its 18.96 Hz blade rate) hovering |
| `loop.surf` | sea-surf.m4a | "Sea Waves", Joseph Sardin (BigSoundBank #0698) | CC0 1.0 | https://bigsoundbank.com/sea-waves-s0698.html | 79.0-92.5 | waves at the edge of the Atlantic between Soulac-sur-Mer and Lacanau; one swell rising and running back, a 12 s loop (1.5 s cross-fade) |
| `loop.lapping` | sea-lapping.m4a | "Pontoon, marina", Joseph Sardin (BigSoundBank #1444) | CC0 1.0 | https://bigsoundbank.com/pontoon-marina-s1444.html | 104.75-111.95 | ripples against a floating pontoon at Deauville, standing in for water against a hull; high-passed at 250 Hz (a harbour's hum sits under it), a 6.6 s loop |

## The cockpit's aural alerts (`aural/`)

`assets/sounds/aural/*.m4a` are **not recordings**: original synthesis by
`tools/sounds/build_aurals.py` (numpy, then macOS `afconvert` to AAC), part of this project under its own
licence. What each one models, its length, level and loop points: `aural/manifest.json` and
`tools/sounds/aurals-report.json`. The game plays them through `src/features/aural.js`.

| Slot | Models |
|---|---|
| `clacker` | Boeing-style overspeed clacker, 8 strokes a second |
| `shaker` | stick shaker: 24 Hz motor and column rattle |
| `stall-horn` | light aircraft reed stall warner, 1050 Hz |
| `gear-horn` | light aircraft gear-up horn, twice a second |
| `crc` | Airbus Continuous Repetitive Chime (master warning, overspeed, fire) |
| `single-chime` | Airbus Single Chime (master caution) |
| `cavalry` | Airbus autopilot-disconnect "cavalry charge" |
| `wailer` | Boeing autopilot-disconnect wailer |
| `fire-bell` | engine fire bell |
| `rotor-horn` | helicopter low rotor RPM horn, 600 Hz steady |
| `fighter-tone` | fast jet overspeed tone, 1600 Hz pulsed |
| `pa-chime` | terminal PA three-note chime (no announcement follows) |

No voice is included. The owner-approved callout voice (calm female, system callouts only, pre-rendered)
has not been made; `src/features/aural.js` `VOICE_LINES` lists every line, and a `voice.<key>` slot in
`aural/manifest.json` plays each one once it exists.

Considered and NOT used: Wikimedia Commons "Sink rate.wav", "Too low gear.wav", "Too low flaps.wav",
"Don't sink.wav" (CC BY 4.0, "unknown author", credited "scratch": clips of a real aircraft's GPWS voice,
whose copyright is the avionics maker's, so the licence cannot be relied on) and
"飛行機のPull upの音声.wav" (CC0 by its uploader, the same doubt, and a different voice from the rest).

## Not used, and why

- Gulls (BigSoundBank #2573 "Gulls on the Harbor", CC0): a fishing port's soundscape, not isolated cries, and a
  harbour's voices could not be ruled out without hearing it. The sea has no gulls.
- BigSoundBank #0915 "Slightly Agitated Sea" (CC0): its own description says "laughter and voices".
- Freesound: needs an account, so none of the BATCH-8 list was fetched.
- Wikimedia's CC BY-SA recordings (many Cessna Citation and airport clips): share-alike is not one of the allowed licences.
- NASA's DC-8 "water salute" taxi: the best real CFM56 idle found, but the recording is clipped (4 % of samples at full scale).
- Anything with speech or a PA in the stretch used was skipped; the cuts were picked where a speech-modulation measure was lowest.
