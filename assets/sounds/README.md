# Recorded sounds

A slot in `manifest.json` with a file plays that recording; a slot with no file plays the
synthesised sound, so a partial set is always fine, and deleting a slot's line puts its synth
back. What each file is, where it came from and its licence: `LICENSES.md`. How each was cut:
`flightsim-models-inbox/sounds/_build/build_sounds.py` (re-run it to rebuild the set).

Sound starts **off**, and nothing here is fetched until a player turns it on.

    "touchdown.paved": { "file": ["touchdown-1.m4a", "touchdown-2.m4a"], "gain": 0.55, "vary": 0.06 }
    "loop.piston": { "file": "piston-runup.m4a", "loop": true, "start": 0.25, "end": 4.75, "lazy": true,
                     "hz": 79.1, "rpm": [0.82, 1.0], "edge": 0.15 }

- `file`: one name, or a list to pick from at random. Two slots may name one file; it is decoded once.
- `.m4a` (AAC) or `.mp3`, mono, 44.1 kHz. **Not .ogg**: an iPad's Safari may not decode it.
- A loop needs `start` and `end` in seconds. Both formats pad the start of a file by a
  decoder-dependent amount, so the build writes a loop with a quarter-second run-in and run-out
  taken from the loop itself: wherever a decoder puts the start, the join is seamless.
- `lazy`: fetched only when wanted (the engine beds for the aeroplane being flown, the rain
  while it rains, thunder in a storm, the sea near the shore or afloat) and freed when not.
  Everything else loads with the flight. A lazy slot that will not load is tried again 20 s later.
- Engine beds say what they were recorded at, so they play in tune with the synth over them
  (`src/features/flight-sound.js`, `beds()`): `hz` (propeller or rotor blade rate in the
  recording), `n1` (a jet's spool speed), or `fixed` (another type's engine: its own speed);
  `rpm` is where in the lever's travel it is heard, fading over `edge`. Pitch never moves more
  than 25 % from the recording; past that the synth carries on alone. `inside` and `outside`
  scale it by view; `families` lets one recording voice several engine families.
- The sea (`loop.surf`, `loop.lapping`) is played by `src/features/ocean/sea.js`, not by `beds()`:
  through its own low-pass and panner, with the synthesised sea under it.
- Under 200 KB each, 720 KB in all, 40 s decoded at once (20 s on Low: the 12 s surf rarely fits
  there, and its synth plays instead). Past that a file is
  skipped and its slot stays synthesised. The set is checked by `tests/features/sound-assets.mjs`.
- Only CC0, public domain or CC BY, read from the item's own page. Credit goes in
  `src/ui/credits.js` and `LICENSES.md`.
- `sw.js` caches each file the first time it is fetched. Do not add them to the precache.
- Nobody here can hear these. Every one was chosen as data; listen before you trust one.
