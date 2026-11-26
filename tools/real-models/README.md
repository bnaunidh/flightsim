# Real models

Downloaded CC BY 4.0 models, turned into files the game can wear over its own
aeroplanes and vehicles (`src/aircraft/real-models.js`). Credits: in-game
Credits screen and `assets/models/LICENSES.md`.

The downloads live in `~/Desktop/flightsim-models-inbox/<folder>/` (vetted,
not committed). Nothing here runs code from them: `gltfio.py` reads model and
image data only.

    node tools/real-models/ref.mjs <id> ...        # the game's airframe of that type -> ref/<id>.json
    python3 tools/real-models/process.py <id> ...  # -> assets/models/real/<id>.glb
    python3 tools/real-models/process.py <id> --view /tmp/x_%.png   # draw the roles, side/top/front
    python3 tools/real-models/vehicles.py          # -> assets/models/real/vehicles.glb
    python3 tools/real-models/helis.py [id ...]    # -> assets/models/real/{uh60,ch47,ah64,vh3d}.glb
    python3 tools/real-models/scenery.py [id ...]  # -> assets/models/real/scenery/<id>.glb (trees, buildings, scenery)
    python3 tools/real-models/lightplanes.py [id ...]  # -> assets/models/real/skylark.glb (the light aeroplanes)
    node tests/features/real-models.mjs            # hold the files to their rules

`models.py` says, per type, where the download is, how to turn it to the
game's axes, what to leave out, which source materials are what, and how to
fit it (`fit: 'wing'` keeps the fuselage round and stretches only the wings to
the span; `plugs` lengthens the cabin ahead of and behind the wing, as a
stretched airliner is built; `bodyZFrom` keeps a shortened one's wing and
engines at the length the download was drawn at -- the A320 from the A321neo).
A source drawn with its control surfaces deflected or its own pylons on has
`hinges` / `wedges` / `bends` and `dropPieces` (the A-10; a wedge's
`teBelowLe` keeps its trailing edge in line with the flaps'), and
`coreEnvelope` keeps a tapering nacelle's outside out of its dark core.
`noseD` keeps a flight deck that stands proud of the game's from being sorted
as wing (the A320/A321neo). What the sort cannot mend is drawn both sides at
run time (`real-models.js`: `cowlBothSides`, `skinBothSides`). No file carries a
colour map: the airliners are painted at run time with the game's own parody
liveries.

### Detail maps (`detail` in models.py; detail.py)

A type with `detail` is written with surface detail under the paint, and packed:

- **Kept from the source:** `normalTexture`, `metallicRoughnessTexture`,
  `occlusionTexture`, each on the source's own UVs (written as `TEXCOORD_1`),
  when `check_map()` finds no lettering in it (a run of glyph-sized marks of one
  height, side by side). Source material groups stay separate primitives inside
  each role node wherever their maps differ, so UVs and maps stay paired.
- **Always dropped:** `baseColorTexture` (the real airline's and maker's
  livery), `emissiveTexture`, anything inside a material extension, any map
  `check_map()` flags.
- **Baked** (`bakeAO`): ambient occlusion from the processed airframe's shape
  alone, in Blender (`bake_ao_blender.py`, headless Cycles, no ground), on a
  fresh atlas (`TEXCOORD_2`). Needs `/Applications/Blender.app`.
- **Packed:** KTX2 (UASTC for normal maps, ETC1S for the rest) and meshopt, by
  gltf-transform and KTX-Software's `toktx` (looked for under
  `.claude/devtools/gltf/` in the main checkout, or `GLTF_TRANSFORM` / `KTX_BIN`
  / `KTX_LIB`). Budget: 2-3 MB an airliner.
- **Logged:** `detail-log/<id>.json` lists every source material's kept and
  dropped maps and the sizes; `detail-log/<id>-maps.png` is a contact sheet of
  everything kept or baked, for a person to look at before it ships.

There is no `TEXCOORD_0` in such a file: that is the livery's, made at run time
(`fleet/extra/real-paint.js`). The game reads a packed file through
`src/aircraft/real-packed.js` (meshopt decoded, positions un-quantized, maps
decoded by `real-detail.js` with three's KTX2Loader); on Low it skips the maps
and looks as it always did. A type without `detail` is written exactly as
before (byte for byte).

Pilot (2026-11-11): the 737 only. Its source's three images are all Lion Air
paint, so nothing of its own is kept; the AO is baked.

Not shipped, and why:
- Concorde: the download has an airline's titles and tail stripes modelled
  into the geometry. Looked at again 2026-11-17: the titles and stripes are faces set INTO the
  skin (`M_0102_RoyalBlue`, `Color_A01`), so keeping them as skin and fin closes the fin and
  paints them away (models.py `keep`). Still not shipped, for another reason: in the game it is
  worse than the game's own Concorde -- 9,600 triangles of flat-faced SketchUp, a wavy fin, a
  faceted wing, the cabin windows open holes you see the grass through
  (~/Desktop/irl-models-review/REJECTED-concorde-old-vs-download.png).
- F-16: no type in the roster it would stand for.
- Cessna 172 (the Skylark): turned down for v75 (one material, no glazing, no plumbing in the
  civil builder's aeroplane). SHIPPED 2026-11-17: see "The light aeroplanes" below, which is
  what it took to mend each of those.
- ATR 72: no ATR in the roster (the Q400 is the turboprop).

Batch 3 (2026-10-31): the fighters and the helicopters.
- F-22, F-35B, F/A-18: `fit: 'uniform'` -- ONE scale from the real span, nose
  on the game's nose. Their fleet models are drawn 2-4 m longer than the real
  aeroplanes; fitting each axis to them flattened and stretched the real
  shapes. The procedural afterburner flames and heat haze stay in view and
  move to the real tail while the skin is on (`real-models.js` `keep`,
  `shiftNodes`). The sources' own gear, pylons and boarding ladders go as
  pieces (`dropPieces`); the F/A-18's nozzles are given (`engines`), the
  sort could not find two in its one-piece tail. The F-22's mirrored half is
  wound inside out: drawn both sides.
- C-5 Galaxy: an airliner like the others (livery-painted, fitted to the
  fleet model's fuselage).
- UH-60, CH-47, AH-64 and Marine One (the VH-3D, worn as the AW101 Merlin):
  `helis.py`. The game keeps its own rotors (blades, blur discs, spool-up),
  moved onto the real mast and tail-rotor hub (the file's `extras.hubs`).
  Painted in the file in the game's colour for the type, the texture's
  shading kept as a ratio: no insignia or serial survives. The AW101's
  'ROYAL AIR FORCE' letters and roundels are geometry: the letters are left
  out, the roundels painted as the airframe round them.
- NOT shipped: the AV-8B Harrier II download. The game's 'harrier' is the
  Skyhook H-3, a civil HELICOPTER (rotor flight model, rotor disc, hoist,
  its own Blender model); a jump jet worn over it would show a jet under a
  spinning rotor. It stays the Skyhook. (C-17: not downloaded, 218k tris;
  the game's own has the cargo ramp Last Flight Out uses.)

Batches 4-5 (2026-10-31): trees, buildings and scenery (`scenery.py`, settings
in `scenery_models.py`; run time in `src/world/real-scenery.js`,
`real-trees.js`, `real-buildings.js` -- all fetched only at Medium and up,
after the menu; Low keeps the game's own).
- Trees: palm, pine, birch, oak, unit height, drawn close to the camera in
  place of the game's own instanced trees (real-trees.js); the World Map's
  distant cards were drawn from them (tree-cards.webp).
- Airport fire station (airport.js `isolate`: its own batches, hidden when the
  real one stands in its footprint), the fuel truck (in vehicles.glb, swapped
  into the apron's instanced trucks), the air base's guard posts, garage and
  watchtowers (one pack, added by the radar), country houses (a third of a
  town's ordinary houses, scenery.js addTown `realHouses`), sailboats (the
  yachts at sea and on the moorings), farm wind pumps (features.js fields;
  the wheel turns about its own hub).
- NOT shipped: the control tower (a plain square shaft under a box cab --
  plainer than the game's own -- and its tiled textures came out black), the
  hangar (a closed shell; the game's hangars open their doors and park
  aeroplanes inside), the lighthouse (a storybook scene, not a realistic
  lighthouse).

Batch 6 (2026-11-01): the SCP Foundation models for Last Flight Out (`scp.py`,
settings and credits in `scp_models.py`; run time in `src/features/scp-models.js`,
imported by `src/features/scp-escape.js` only when a run of the mission is built,
files fetched then and never precached).

    python3 tools/real-models/scp.py [id ...]     # -> assets/models/real/scp/<id>.glb
    python3 tools/real-models/scp.py <id> --view /tmp/x_%.png
    node tests/features/scp-models.mjs

- The five SCPs breach as their sectors go dark (682 A, 939 B, 106 C, 096 E,
  173 F; D shows nothing) and are at the ends of their routes when the breach
  reaches the strip; they stand still whenever anybody is near, and the
  mission's rules and timings are untouched (the test runs a seed with and
  without them). 173 moves only off screen; 096 sits, head bowed over its
  knees, its back to the strip (`calm` in scp_models.py turns its red streaks
  to grey: nothing reads as blood); 106 rises out of the yard, sinks and rises further on;
  682 (unrigged) sways down its length as it crawls.
- Rigs (`skin.py`): 096, 106 and 939 keep their skin. The file carries the
  joints' matrices per clip frame (game frame x joint, 16-bit), so the game
  plays them with three.js's SkinnedMesh and no glTF loader. Clips are in
  place; a walk's own speed is measured from the foot on the ground and the
  game plays it at the speed it moves (no sliding feet).
- The guard (rig, no clips, T-pose) is baked static at ease; it and the hazmat
  suit (unrigged) are the POSTED figures at the ramp and the gate. The boarders
  stay the game's own walking figures; the Site staff among them carry the
  clipboard, and the sealed cart carries the containment case.
- The gunship orbits the Site (not solid, never fires) with the game's own
  rotor (blur disc, anti-strobe cap) on the download's hubs, and leaves when
  the breach reaches the strip.
- Left out of the batch on purpose (BATCH-6-SCP.md): anything ripped from other
  games, gore, and the heavy containment chambers and keycards.

Batch 9 (2026-11-17): the light aeroplanes (`lightplanes.py`; run time in
`src/aircraft/real-light.js`, loaded only when the file arrives).

    python3 tools/real-models/lightplanes.py skylark            # bake (Blender) and pack
    python3 tools/real-models/lightplanes.py skylark --plain    # no Blender: no AO, not packed
    python3 tools/real-models/lightplanes.py skylark --view /tmp/x_%.png

- The Skylark 172 wears the inbox's "Cessna 172 (WIP)" (the Speedster too: it is drawn as a
  Skylark in its own paint). What was wrong with the download, and what was done:
  - ONE MATERIAL: sorted by shape instead -- fuselage left/right, wing (wings, tailplane,
    struts), fin (cut along the line of the tail cone's top, so a scheme's tail colour ends on a
    straight edge). No paint in the file. At run time it wears the built-in Skylark's OWN
    materials, taken off the model it is worn over, so every scheme the hangar offers (stripes,
    tail colour, registration, the glass that follows the paint) carries over with no new paint
    code: the fuselage is mapped as civil-kit.js hull() maps its own (u along the body, v round
    it from one straight middle line), everything else on the texture's plain band.
  - NO GLAZING: the airframe is a closed thick-walled shell with an inner hull. The inner hull,
    its firewall face and the aft bulkhead are removed; each window is then an open edge loop at
    the back of its frame, closed with a pane (side windows flat; the windscreen and the rear
    window ruled between their upper and lower edges). The cabin furniture goes: the game's glass
    is opaque from outside.
  - NO PLUMBING: `REAL_MODELS.skylark.light`; real-models.js hands it to real-light.js with its
    own hooks (damage, the seat, the hold while programs compile), so the cockpit view, a crash,
    the hangar, Low and a failed fetch behave as for every other real model.
  - The game keeps what moves: its propeller (moved to the real nose), its undercarriage (the
    file is scaled 0.95 and placed so the source's wheels are on the flight model's contact
    points; the source's legs and spats are cut out and the holes capped) and its lamps (moved
    to the real tips, tail and fin). The source's own ailerons, flaps, elevators and rudder are
    separate pieces: each ships as its own node with its hinge line in `extras.light.surfaces`,
    and turns by the built-in surface's angle.
  - AO: `IFS_UV_ANGLE` (bake_ao_blender.py, default 60 as before) is 82 for it. At 60 this
    faceted mesh unwrapped into hundreds of thumbnail islands whose shade bled into each other
    at a distance (grey blotches on the wing and tail). The registration's patches are left out
    of the bake (they cast a grey box under the letters).
  - THE WINGS REACH THE FLIGHT MODEL'S WING-STRIKE POINTS (`wingFit`, 2026-11-17). At a 172's own
    span the file was 10.4 m across and the strike points (types.js pointsFor: x 6.14, y 0.95)
    were a metre outside each tip: a wing would have hit a tree through thin air. Outboard of
    the cabin's side the wing, its struts, flaps and ailerons are stretched along the span
    (x1.20) to 12.28 m and raised 0.19 m at the tip; hinges and lamp places are worked out
    after the stretch, so they follow. The tips' undersides are 0.29 m under the strike points
    (all the way up was 6.5 degrees of dihedral). The fuselage, cabin and tail are unstretched.
  - Its tail ends 0.8 m aft of the built-in drawing's, and lower: the drawn tail would touch at
    about 12 degrees nose-up on the wheels, the flight model's tail-strike point at 21.
    Measured in the game with the stick held fully back through a take-off: the aeroplane
    reaches 11.4 degrees on the ground and the drawn tail clears the runway by 0.11 m. The
    strike point was left alone (moving it would make the trainer easier to crash).
- Source maps awaiting a person's approval by digest: none. The Cessna download has no images.
- Not shipped (looked at for this batch; BATCH-9.md in the inbox has the list and the reasons):
  the ATR 72 and F-16 (no such type in the roster), the Harrier (the roster's 'harrier' is a
  helicopter), and everything found on the account-free sources (Smithsonian, NASA, Poly Pizza,
  OpenGameArt): toys, CC BY 3.0, or no type to stand for.
