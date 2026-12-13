# GitCraft characters

Both characters are original, built in Blender 5.3 for GitCraft. They are blocky and Minecraft-inspired in proportion only; none of Minecraft's assets are copied.

## How they're built

**Rig and animation**
- Rigid rig with no skinning: every body part is a separate mesh, and each mesh is a child of one bone node.
- In three.js, `AnimationMixer` animates the bone nodes, and the meshes follow.
- Every clip keys every bone. Bones a clip doesn't mention sit at the rest pose, so each clip defines the full pose.

**Units and orientation**
- 1 unit = 1 metre.
- The origin is on the ground.
- The front faces +Z (glTF and three.js).

**Materials and faces**
- Materials are plain PBR with no image textures. Recolour them by material name.
- `Face` (player) and `Screen` (Gitto) are single quads with UVs 0..1, ready for a canvas texture: face, expressions.
- `Emblem` on the backpack is the same: UVs 0..1, upright when seen from behind.

**Sampling:** clips are sampled at 60 fps. Durations are exact, which 30 fps can't give for 0.25 s, 0.35 s and 0.55 s.

## player.glb

- **Size:** 280 KB (49 KB gzipped), 2,572 triangles.
- **Bounds:** X −0.46..0.46, Y 0..2.00 (hair tufts reach 2.0 m; the top of the head is 1.84 m), Z −0.36..0.25.
- **Bone nodes:** `root` → `hips` → `spine` → `head`. `spine` → `arm_L` → `forearm_L` and `spine` → `arm_R` → `forearm_R`. `hips` → `leg_L` and `hips` → `leg_R`.
  - `forearm_L` and `forearm_R` (elbows at y 1.08) are extra bones, added so the Think, Pull and Run poses read well.
- **Joint positions:** hips at 0.78, neck at 1.40, shoulders at 1.36 with x ±0.36, hip joints at x ±0.13. The character's left is +X.
- **Mesh nodes:**
  - Legs: `pants_L/R`, `shoe_L/R`.
  - Body: `belt`, `torso`, `hem`, `pocket`, `zip`, `hood`.
  - Arms: `upper_arm_L/R`, `sleeve_L/R`, `cuff_L/R`, `hand_L/R`.
  - Head: `head_block`, `Face`, `hair_cap`, `hair_back`, `fringe`, `tuft_0..3`.
  - Backpack: `pack`, `pack_top`, `strap_L/R`, `Emblem`.
  - Mesh names never repeat bone names.
- **Materials:** Skin, Hair, Hoodie, HoodieTrim, Pants, Shoes, Pack, Face, Emblem.

**Animations**

| Clip | Length | Loops? |
|---|---|---|
| Idle | 2.0 s | yes |
| Walk | 0.8 s | yes |
| Run | 0.55 s | yes |
| Jump | 0.3 s | no |
| Fall | 0.6 s | yes |
| Land | 0.25 s | no |
| Place | 0.35 s | no |
| Pull | 0.5 s | no |
| Celebrate | 1.2 s | no |
| Think | 2.0 s | yes |

**Notes on the walk and run cycles**
- **Walk:** legs swing ±30° and the `root` drops so the soles touch the ground at every stride. Measured lowest point: 0.000–0.020 m. A ±35° swing with rigid legs would leave the feet floating 14 cm at each contact.
- **Run:** legs swing ±50° with a forward lean of 12°. It has a short airborne moment. Toe corners dip about 1 cm below the ground for a frame.
- Jump and Land also dip the toe about 1.7 cm briefly.
- Celebrate hops by moving `root` up to 0.22 m.

## gitto.glb

- **Size:** 170 KB (31 KB gzipped), 1,762 triangles.
- **Bounds:** X −0.32..0.32, Y 0.22..1.29 (it hovers), Z −0.22..0.23.
- **Bone nodes:** `root` → `body` (pivot 0.5) → `head` (pivot 0.68 at the neck; the brief said 0.95, but the head is lower on this smaller body) → `antenna` (1.08). `body` → `arm_L` and `arm_R` (shoulders at 0.58, x ±0.27).
- **Mesh nodes:**
  - Body: `body_shell`, `waist`, `chest_light`, `neck`, `thruster`, `thruster_ring`.
  - Head: `head_shell`, `visor`, `Screen`, `ear_L/R`.
  - Antenna: `antenna_stem`, `antenna_tip`.
  - Arms: `arm_L/R_shell`, `mitt_L/R`.
- **Materials:**
  - Shell, Trim (metallic 0.6), Visor, Screen.
  - Glow: emission #ff8a1a, strength 4.
  - Thruster: emission #00c8ff, strength 3.

**Animations**

| Clip | Length | Loops? |
|---|---|---|
| Hover | 2.0 s | yes |
| Wave | 1.0 s | no |
| Point | 0.8 s | no; the last frame holds the point |
| Happy | 1.0 s | no; spins 360° and bobs |
| Think | 2.0 s | yes |

## Checks done

- Rest pose and walk, run and think frames were rendered from several angles.
- The lowest vertex was measured per clip.
- Both files were loaded with three.js `GLTFLoader` in Node, and every clip was played through an `AnimationMixer`. No binding warnings.

The build scripts are in the session scratchpad (`char_helpers.py`, `player_actions.py`). In Blender, the characters live in the scene "GitCraft Characters", which is kept separate from the lab scene.
