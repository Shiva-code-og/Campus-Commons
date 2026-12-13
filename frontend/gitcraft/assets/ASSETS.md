# GitCraft props (Phase 1)

These props were built in Blender 5.3.1 using MCP for Blender. They are original models, all made from beveled boxes.

## Conventions

- **Units and facing:** 1 unit is 1 metre. The front of each prop faces glTF +Z.
- **Origin:** at the bottom centre of each prop. The hanging lamp is the exception: its origin is the hook at the top.
- **Structure:** each file has a root node named after the file. The root holds `<stem>_body`, which uses several materials, plus any `Screen*` quads. Screen quads have UVs from 0 to 1 covering the face, for canvas textures.
- **Texture mapping:** every body mesh has cube-projected UVs at 1 m = 1 UV unit.
- **Materials:** plain Principled values with no textures. The material names are:
  - Stone, StoneDark
  - Wood, WoodDark
  - DarkMetal, Metal
  - GlowOrange, GlowBlue, GlowRed
  - Screen
  - Book_A to Book_E
- **Size measurements:** bounds are in three.js axes: X is width, Y is height, Z is depth, where +Z is the front.

## Files

| File | Size | Triangles | Bounds X / Y / Z (m) | Nodes |
|---|---|---|---|---|
| identity_station.glb | 250 KB | 3602 | -1.20..1.20 / 0..2.80 / -0.72..0.62 | identity_station > identity_station_body, Screen (1.40 x 0.90 quad, centred at y=2.0) |
| hanging_lamp.glb | 233 KB | 3348 | -0.31..0.31 / -2.02..0 / -0.31..0.31 | hanging_lamp > hanging_lamp_body |
| chest.glb | 109 KB | 1514 | -0.54..0.54 / 0..0.80 / -0.44..0.47 | chest > chest_body, Screen_emblem (0.35 x 0.35, centred at y=0.24) |
| core_pedestal.glb | 192 KB | 2808 | -1.84..1.84 / 0..0.904 / -1.84..1.84 | core_pedestal > core_pedestal_body |
| desk_set.glb | 230 KB | 3242 | -1.00..1.00 / 0..1.57 / -0.45..0.99 | desk_set > desk_set_body, Screen (0.84 x 0.48 monitor, centred at y=1.285) |
| bookshelf.glb | 150 KB | 2076 | -1.00..1.00 / 0..2.60 / -0.26..0.26 | bookshelf > bookshelf_body |

## Materials in each file

- identity_station: DarkMetal, GlowBlue, GlowOrange, Metal, Screen, Stone, StoneDark
- hanging_lamp: DarkMetal, GlowOrange, Metal, Wood
- chest: DarkMetal, GlowOrange, Metal, Screen, Wood, WoodDark
- core_pedestal: DarkMetal, GlowOrange, GlowRed, Stone, StoneDark
- desk_set: Book_B, DarkMetal, GlowBlue, GlowOrange, Metal, Screen, Stone, Wood, WoodDark
- bookshelf: Book_A to Book_E, GlowOrange, Metal, Stone, Wood, WoodDark

## Notes

- **Core pedestal:**
  - Tiers are 3.0, 2.2 and 1.4 m wide and 0.3 m tall each. The top stone surface is at y=0.90.
  - The glowing orange edge strips stand 4 mm above it (y=0.904), so they don't flicker against the stone.
  - The four GlowRed ports (0.25 m cubes on 0.33 m metal bases) sit on the floor at ±1.675 m on X and Z. That makes the footprint 3.68 m.
- **Identity station:** 2.8 m tall including the blue beacon on top. The body itself is 2.62 m.
- **Desk set:** the chair stands at the front (+Z), so the bounds run from -0.45 to 0.99 on Z, off centre.
- **Bookshelf:** books are unbeveled to keep the triangle count down. Every other box is beveled.
- **Compression:** none. The files total about 1.16 MB raw. Running `gltf-transform` with meshopt or quantization should bring that down a lot.

# Block texture pack (`textures/`)

One 16 px pixel-art pack for the voxel world. Sample it with nearest-neighbour filtering at 1 tile = 1 metre.

| File | What it is |
|---|---|
| `atlas.png` | 128 x 48 RGBA, 8 columns x 3 rows of 16 x 16 tiles, row-major |
| `atlas-height.png` | Same layout, 8-bit grayscale height. White is raised (brick faces, boards, stones), black is seams and mortar. Use it to build normal maps. Transparent pixels are 0. |
| `atlas.json` | `{"tileSize":16,"columns":8,"rows":3,"tiles":{name: index}}` |
| `make_atlas.py` | The generator (Pillow). `python make_atlas.py` rewrites the three files. `--preview DIR` also writes preview sheets, a seam report and mock scenes. |

Tile order: grass_top, grass_side, dirt, stone, cobble, stone_brick, lab_brick, lab_brick_dark, lab_floor, oak_planks, dark_planks, log_side, log_top, leaves, glass, sand, snow, water, gravel_path, metal_panel, roof_shingles, lamp, flower, block_frame.

- **Transparency:** `leaves` has 8 fully transparent pixels (use alpha test). `glass` has a solid frame and a see-through middle (alpha 46 to 200), so it needs alpha blending. `flower` is a sprite on alpha 0. `block_frame` has an alpha-0 middle.
- **Tiling:** the natural tiles (grass_top, dirt, stone, sand, snow, water, leaves, gravel_path, cobble, log_side) wrap seamlessly on all four edges. Brick, plank, floor and shingle courses continue across tile edges. Only `grass_side` is meant to be used one block high, with `dirt` underneath. Its bottom edge matches the top of `dirt`.
- **Lighting:** light is baked in softly from the top-left: highlights on top/left edges, shadows on bottom/right.
- **Palette:** hue-shifted ramps around gunmetal #202833, stone #56616B, Git orange #FF8A1A / #FFAA33, energy blue #00C8FF and success green #39E875, plus earthy greens, browns, warm brick, sand and snow. All ramps are listed at the top of `make_atlas.py`.

## Licence and sources

- Every tile is original work, painted in code by `make_atlas.py` for GitCraft.
- No third-party images were used or sampled. That includes no Minecraft textures and no Kenney packs. Kenney's CC0 packs were not downloaded.
- No attribution is owed to anyone. The pack is covered by the same terms as the rest of this repository.
