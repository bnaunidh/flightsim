# Texture files and their licences

## `interiors/` — the cabins of the 747 and the A380

Eight JPGs (about 250 KB in all), fetched only when one of those two
interiors is built (`src/features/interiors/materials.js`), never in the first
load and never on Low quality. All of them are made by
`tools/interiors/make-textures.py`.

### From CC0 PBR sets by ambientCG

Published by ambientCG (Lennart Demes, <https://ambientcg.com>) under
**Creative Commons CC0 1.0 Universal** (public domain,
<https://creativecommons.org/publicdomain/zero/1.0/>). No credit is required;
it is given here and on the in-game Credits screen (`src/ui/credits.js`).

**Changes made for the game:** each 1K colour map is divided by its own
average colour, lit from its normal map and ambient-occlusion map, lowered in
contrast, halved and scaled to 512 px — a DETAIL map the game multiplies by two
and by the furniture's own colours. The carpet's pile is used under patterns
drawn by the script.

| File | Source set | Source |
|---|---|---|
| `interiors/wood.jpg` | "Wood 049" | https://ambientcg.com/a/Wood049 |
| `interiors/leather.jpg` | "Leather 035 D" | https://ambientcg.com/a/Leather035D |
| `interiors/metal.jpg` | "Metal 009" | https://ambientcg.com/a/Metal009 |
| `interiors/panel.jpg` | "Fabric 082 A" | https://ambientcg.com/a/Fabric082A |
| `interiors/stone.jpg` | "Marble 016" | https://ambientcg.com/a/Marble016 |
| `interiors/carpet-first.jpg`, `interiors/carpet-business.jpg` | the pile of "Carpet 012" under a pattern drawn by the script | https://ambientcg.com/a/Carpet012 |

### Made for this game

`interiors/vinyl.jpg` (the galley floor) and the two carpets' patterns are
drawn by `tools/interiors/make-textures.py`. Game licence (`LICENSE`, credit
thankdapro).

## `sky/` — the real night sky

Three files, about 310 KB together, fetched after the menu
(`src/features/night-sky.js`), never in the first load; without them the sky
keeps the stars it draws itself. All three are made by `tools/sky/make-sky.py`
from public sources, none of which is changed in meaning: only cut down.

| File | What | Source | Licence |
|---|---|---|---|
| `sky/stars.bin` | 9,096 stars: right ascension, declination, V magnitude and B-V colour, six bytes each | The Bright Star Catalogue, 5th revised edition (Hoffleit & Warren, Yale University Observatory; CDS V/50), from NASA HEASARC's table `bsc5p`: https://heasarc.gsfc.nasa.gov/W3Browse/star-catalog/bsc5p.html | Public astronomical data; credited |
| `sky/milkyway.jpg` | The Milky Way without the catalogue's stars, 2048 x 1024, celestial coordinates | "Deep Star Maps 2020" (the `milkyway_2020_4k` layer), NASA/Goddard Space Flight Center Scientific Visualization Studio; Gaia DR2: ESA/Gaia/DPAC. https://svs.gsfc.nasa.gov/4851 | Public domain (NASA); credited |
| `sky/moon.jpg` | The moon's near side as it is seen, 512 x 512 | "CGI Moon Kit" (`lroc_color_2k`), NASA's Scientific Visualization Studio, from Lunar Reconnaissance Orbiter Camera data. https://svs.gsfc.nasa.gov/4720 | Public domain (NASA); credited |

**Changes made for the game:** the catalogue is cut to four numbers a star and
sorted by brightness; the Milky Way is halved in size, the sky's even glow is
taken off and its light is square-rooted for eight bits; the moon map is drawn
as the disc seen from the Earth and scaled to an average of one half.

## `hd/` — HD detail for the world and the aircraft (Medium, High and Ultra)

Nine JPGs: `hd/1k/` (Medium) and `hd/2k/` (High and Ultra) hold the three a
player stands on, and `hd/ground-n.jpg`, `hd/built.jpg` and `hd/skin.jpg` are
one 1K file for every quality. About 2.7 MB is fetched on Medium and 5.6 MB on
High, after the menu (`src/features/textures-hd.js`; the list and the budgets
are in `src/features/textures-hd/manifest.js`), never in the first load and
never on Low. All of them are made by `tools/textures-hd/make-textures.py`.

Every one is from CC0 PBR sets by ambientCG (Lennart Demes,
<https://ambientcg.com>), **Creative Commons CC0 1.0 Universal** (public
domain, <https://creativecommons.org/publicdomain/zero/1.0/>). No credit is
required; it is given here and on the in-game Credits screen
(`src/ui/credits.js`).

**Changes made for the game:** each set's colour (or roughness) map is divided
by its own average, lit a little from its normal map and ambient-occlusion
map, set to a chosen contrast and halved — a DETAIL map the game doubles and
multiplies over the texture it already draws. Greyscale details are packed
three to a file, one in each of red, green and blue.

| File | Red | Green | Blue |
|---|---|---|---|
| `hd/{1k,2k}/ground-a.jpg` | "Asphalt 031" (runway, roads) | "Concrete 049" (apron, taxiways) | "Concrete 031" (stains, slab lines) |
| `hd/ground-n.jpg` | "Asphalt 031" normal, x | "Asphalt 031" normal, y | "Asphalt 031" roughness |
| `hd/{1k,2k}/terrain-grass.jpg` | "Grass 004" (colour) | "Grass 004" | "Grass 004" |
| `hd/{1k,2k}/terrain-mix.jpg` | "Ground 054" (sand) | "Rock 030" (rock, cliffs) | "Snow 006" (snow) |
| `hd/built.jpg` | "Concrete 048" (walls, cladding) | "Concrete 034" (roofs) | "Concrete 031" (weather stains) |
| `hd/skin.jpg` | "Metal 027" (paint) | "Painted Metal 004" roughness (scratches) | "Asphalt 010" roughness (an uneven sheen) |

| Source set | Source |
|---|---|
| "Asphalt 031" | https://ambientcg.com/a/Asphalt031 |
| "Asphalt 010" | https://ambientcg.com/a/Asphalt010 |
| "Concrete 031" | https://ambientcg.com/a/Concrete031 |
| "Concrete 034" | https://ambientcg.com/a/Concrete034 |
| "Concrete 048" | https://ambientcg.com/a/Concrete048 |
| "Concrete 049" | https://ambientcg.com/a/Concrete049 |
| "Grass 004" | https://ambientcg.com/a/Grass004 |
| "Ground 054" | https://ambientcg.com/a/Ground054 |
| "Rock 030" | https://ambientcg.com/a/Rock030 |
| "Snow 006" | https://ambientcg.com/a/Snow006 |
| "Metal 027" | https://ambientcg.com/a/Metal027 |
| "Painted Metal 004" | https://ambientcg.com/a/PaintedMetal004 |
