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
