# GitCraft: plan to make it a great game

Status: **Sprints A–F built, and part of H** (2026-12-13). See section 7. Still to do: G (daily challenge, team mode) and the rest of H (playtests, key remapping).

## The goal in one sentence

A first-year student who has never used Git opens GitCraft, understands what to do within 30 seconds, finishes World 1 in about 15 minutes, and wants to come back tomorrow.

Every task in this plan should move that number. If something doesn't, it waits.

## 1. What's wrong today

The playtester reported: the world feels broken, the textures look bad, the character gets stuck, and the room could be much better. Here's what the code tells us about each.

| Problem | Likely cause in the code | Severity |
|---|---|---|
| **The character gets stuck** | (1) After `git switch` or `merge` in the garden, blocks can appear *inside* the player, and nothing pushes the player back out. (2) Collision resolves one axis at a time against loose boxes, so corners and gaps narrower than the player catch them. (3) Step-up only works on the ground, so a ledge hit in mid-air blocks completely. (4) Teleports (door, gate) don't check whether the landing spot is free. | 🔴 Must fix first |
| **The world looks broken** | The garden ground (flat, at height 0) overlaps the old valley terrain (heights −1 to 5), so blocks float and surfaces flicker. The lab is a box sitting in a field, and its outside walls and roof are plain. There are no paths or fences guiding you from the door to the garden. The sky is a flat gradient. | 🔴 |
| **The textures look bad** | They're drawn in code at 16–32 px as random noise. There's no shared palette or style, so stone, wood and grass don't look like one family. Brick tiles repeat visibly, and the screen-space effects smear the pixel art. | 🟠 |
| **The room isn't great** | Everything is in one room: platform, circuit floor, folder pad, staging pad, screen, station, desk and shelf. It's crowded, there's no clear flow, and the big screen is half-hidden behind the core. | 🟠 |
| **Characters feel stiff** | The bodies are boxes animated in code. There's no proper walk-cycle style, no face expressions, no customization, and Gitto only stands and talks. | 🟠 |
| **It's confusing** | Many controls at once (blocks, wires, lever, terminal, book, screen), and a lot of text. New players don't know where to look. | 🔴 |
| **Small hitches** | A short stutter (about 50 ms) after each command on weak laptops, because the folder and pad blocks are rebuilt and shadows redrawn. | 🟡 |

## 2. Four things that make students want to play

1. **Easy:** one clear thing to do at any moment. You learn by doing, not by reading.
2. **Beautiful:** a cosy, warm, consistent world that looks good in a screenshot and on a laptop. Instagram-worthy.
3. **Alive:** every action has a satisfying reaction (sound, motion, particles), and Git commands visibly change the world.
4. **Social:** friends, your campus, badges and a leaderboard. Something to show off, and someone to play with.

## 3. The plan: 8 sprints

Each sprint is about 1 week of focused work. **Sprints A–D make the game good. E–H make it great.** Each ends with a short playtest.

### Sprint A: solid ground (fix "stuck" and "broken")
- **Rewrite movement and collision.**
  - The player becomes a capsule tested against a voxel grid for blocks, plus boxes for props. Collision slides along walls instead of stopping dead.
  - Step-up works in the air too, and there's a little time after leaving a ledge during which jump still works.
  - If the player is ever inside something (after a reality shift or a teleport), they get pushed up and out. Teleports only land in free space.
- **Camera:** smooth collision, no wall clipping, and an automatic pull-in in tight spots.
- **Fix the world seams.**
  - Remove the old valley under the garden, so the terrain becomes one continuous map: lab plot, garden, hills, river and border trees.
  - Give the lab a proper exterior: roof, chimney, windows from outside, a doorstep and a path to the garden.
- **Performance:** update file blocks one at a time instead of rebuilding them all, which removes the 50 ms hitch.
- **Done when:** a bot walks randomly for 10 minutes and never gets stuck, including through switches and merges in the garden; no flickering or floating surfaces anywhere; 60 FPS on Intel UHD (Low).

### Sprint B: one style and one texture pack (fix "textures")
- **Pick one art style and stick to it** (decision 1 below). Write a one-page style guide: palette (from the existing six colours plus earth tones), texture size, light direction, outline rules.
- **Texture pack** of 16×16 pixel art, in one atlas: grass top and side, dirt, stone, cobble, brick, oak and dark planks, logs, leaves, glass, sand, snow, water, metal panel, lab tile, lamp and command-block faces.
  - **Source:** start from **Kenney's voxel/pixel packs (CC0, free, OK for commercial use)** for consistency and speed, then recolour them to our palette. Hand-paint the Git-specific ones (command blocks, circuits, staging pad) in Blockbench or Aseprite.
  - Each texture gets a hand-painted height map, so we keep generating normal maps the way we do now.
- **Rendering:** sharp pixel filtering, gentler ambient occlusion, bloom only on glowing parts, and a gradient sky with drifting clouds, sun and moon.
- **Done when:** a side-by-side screenshot with the reference images reads as the same family; the texture pack is 1 MB or less; licences are recorded in `ASSETS.md`.

### Sprint C: rebuild the lab as a hub (fix "the room")
- **Split the one crowded room into a small hub with clear stations**, laid out as a loop you walk through:
  1. **Entrance:** Gitto greets you; the mission board is here.
  2. **Workbench:** the command platform and RUN lever, with the circuit built into the bench so it's no longer a separate floor puzzle. The wire puzzle becomes an optional bonus.
  3. **Your Folder** (left) → **Staging Dock** (centre) → **Repository Vault** (right), arranged left to right in the same order as Git's own flow.
  4. **The big screen** above the vault, never blocked by anything.
- **Lighting:** warm interior; each station gets its own colour (orange for the folder, cyan for staging, purple for the vault).
- **Five world rooms behind doors**, one per Git world, each reusing the hub's systems with a themed look:
  - Workshop (saving)
  - Archive library (history)
  - Railway yard (branches)
  - Sky islands (remotes)
  - Storm room (conflicts)
- **Done when:** a new player can point at each station and say what it does, without reading the book.

### Sprint D: zero-confusion onboarding (fix "I don't understand")
- **A 2-minute first-run tutorial**, played rather than read: walk → look → pick a block → place it → pull RUN → see the screen change. One prompt at a time, with everything else hidden until it's needed.
- **Show one thing at a time.**
  - The HUD shows only the current objective, the hotbar and the prompt. The terminal, controls list and log stay hidden until the player uses them.
  - A floor path or arrow leads to the next station.
- **Gitto guides, not lectures.** He walks to where you need to go, points, and says one short line. Longer explanations stay in the book.
- **The hotbar is smarter:** it shows only the blocks the current step needs, in order, with the next block highlighted.
- **Easy mode** (on by default for World 1): the platform shows faint "ghost blocks" of the expected command. Normal mode hides them.
- **Hints in tiers:** a nudge, then the next block, then the full command. Using hints costs XP; never using them earns a ⭐.
- **Done when:** 5 out of 5 first-time testers finish lesson 1 without help in under 3 minutes.

### Sprint E: characters people like
- **New player model made in Blockbench**, original and Minecraft-inspired but not a copy.
  - Proper rig, with authored animations exported as glTF: idle, walk, run, jump, land, place, use lever, celebrate, think.
  - Animation blending in three.js (`AnimationMixer`).
- **Customization as a reward:** skins (hoodies in college colours, a lab coat, a hacker hoodie), hats and backpack patches unlocked by badges. Saved on the server with progress.
- **Gitto 2.0:** an expressive screen face (happy, thinking, worried, proud), hover animation, and he follows the player between stations.
- **Done when:** testers say they "like" the character; at least 50% customize something in their first session.

### Sprint F: juice — make every action feel good
- **A machine animation for each command:**
  - `git add`: a conveyor carries the file to the dock.
  - `git commit`: the vault stamps and seals a crystal.
  - `git switch`: rails swap.
  - `git merge`: two streams join.
  - `git push`: a portal launches a light beam.
  - `git pull`: a package drops in.
- **Particles** for block place and break, sparks on the lever, a shimmer when reality shifts in the garden, and confetti for level complete.
- **Audio:** a soft lo-fi music loop in the hub and an ambient track in the garden, with separate volume sliders. Sounds should be CC0 (Kenney, freesound CC0) or synthesised.
- **Camera moments:** a short zoom to the big screen when the graph changes, with an option to turn this off.
- **Done when:** testers smile and laugh. Watch them play.

### Sprint G: reasons to come back
- **Streaks and a daily challenge:** one small puzzle a day, such as "make this tree in 4 commands".
- **Reality Garden building goals:** build-off weekends ("best winter world"), screenshots shared on the Campus Commons feed, and campus voting.
- **Team mode:** 2–4 friends share one garden over the existing realtime connection. One pushes, the other gets a real rejected push, pulls, and resolves a real conflict together.
- **Campus events:** "Git Week". Clubs see their members' progress (opt-in).
- **Done when:** 30% of players come back within 7 days in a campus pilot.

### Sprint H: playtest loop and polish
- Run playtests every sprint with 5–10 students from your college: watch silently, note where they get stuck, fix those first.
- **Measure the funnel, without personal data:** opened game → finished tutorial → finished lesson 1 → World 1 → World 2… The biggest drop gets fixed next.
- **Accessibility:** key remapping, a colourblind-safe file-status palette (shape plus colour), captions for sounds, reduced motion, and text size options.
- **Done when:** at least 60% of players who start finish World 1.

## 4. Keeping it feasible (₹0 and lightweight)

- **Tools, all free:** Blender (already connected), Blockbench, Aseprite or LibreSprite, Kenney CC0 assets, Web Audio. Nothing paid, and no new servers.
- **Budgets:** first download 4 MB or less, everything 12 MB or less, 60 FPS on Intel UHD at Low, and a 2-minute tutorial.
- **Reuse:** the Git engine, the levels, the big screen, the book, the verification and the leaderboard all stay. This plan changes how the game looks, feels and teaches, not what it teaches.
- **Phones:** they keep the 2D Git Quest. Touch controls for GitCraft can be considered after Sprint H.
- **Biggest risk: art time.** That's why Sprint B starts from Kenney CC0 instead of painting everything, and why every sprint has one clear "done when".

## 5. Decisions needed from you before Sprint A

1. **Art style.**
   - (a) **Classic pixel voxel:** 16 px, Minecraft-like, cosy. The fastest, and matches the reference images. *(Recommended.)*
   - (b) Smooth toon voxel: soft colours and no pixel textures. Looks modern, but needs more custom art.
2. **Playtesters:** can you get 5–10 students who don't know Git for a 20-minute session each sprint?
3. **Artists:** is anyone from your college interested in skins and textures? Credit them in the game and on Campus Commons.
4. **Order:** I recommend **A → D → B → C → E → F → G → H**. Fixing being stuck and the confusion comes first, because a beautiful game that people quit in 2 minutes doesn't help.

## 6. Rough timeline

| Week | Sprint | What players notice |
|---|---|---|
| 1 | A: solid ground | It never gets stuck, and the world looks whole |
| 2 | D: onboarding | "I know what to do" |
| 3 | B: textures and style | It looks good in screenshots |
| 4 | C: hub and world rooms | Each Git world is a place |
| 5 | E: characters | My character, my style |
| 6 | F: juice | Every command feels satisfying |
| 7 | G: come back and team mode | Play with friends, daily challenge |
| 8 | H: playtest and polish | Smooth for everyone |

## 7. What was built (2026-12-13)

| Sprint | Built | Checked by |
|---|---|---|
| **A: solid ground** | See below | `backend/tests/gitcraft-physics.test.mjs`, plus browser bot runs inside and outside (4 minutes each): **0 frames stuck** |
| **B: one style** | A 24-tile, 16-px pixel-art pack painted in code (`assets/textures/make_atlas.py`, original, 4.5 KB), loaded as per-tile repeating textures with normal maps (`textures.loadPack`). Pixel filtering. | Screenshots |
| **C: the hub** | See below | Screenshots |
| **D: onboarding** | See below | `gc-tutorial.mjs` |
| **E: characters** | See below | Screenshots, `gc-tutorial.mjs` |
| **F: juice** | See below | Screenshots |
| **H (part)** | Reduced motion (follows the OS setting, or a toggle), larger text, ghost-block toggle. File blocks show their status as a word as well as a colour. | — |

**Sprint A, solid ground:**
- New `physics.js`: the player slides along walls, steps up ledges (mid-air too), and gets coyote time and buffered jumps.
- The body is always pushed out of anything it ends up inside, teleports only land in free space, and falling out of the world returns you to the last safe spot.
- A collider grid means physics and the camera only test what's nearby.
- One continuous terrain mesh, drawing visible faces only: hills, the garden plain, a pond, a gravel path, trees, mountains and drifting clouds.
- The lab has an exterior: a stepped roof, gables, a chimney, corner pillars, and a walkable door that slides open once lesson 4 is done.

**Sprint C, the hub:**
- The big screen fills the back wall.
- In front of it is a stage row: 1 · Your folder → 2 · Staging area → 3 · Repository vault, with moving conveyor belts between them.
- The workbench sits in front, with a RUN lever. It's wired to the Git station, so the circuit puzzle is gone.
- The hologram sits low, so it never covers the screen.
- The five themed world rooms are not built.

**Sprint D, onboarding:**
- A 7-step first-visit tutorial, played rather than read, with a ring to walk to and a progress card. Other HUD parts stay hidden until they're needed.
- Ghost blocks on the bench (easy mode) show where each block goes; the next one pulses, and the hotbar glows on it.
- The hotbar shows only the blocks the current step needs, in order, with the book last.
- Hints come in three tiers (H): what the step is for, the next block, then the whole command (it's put into the terminal). A ⭐ marks a level finished without hints.
- Gitto never freezes the player.

**Sprint E, characters:**
- `player.glb` (10 animations: Idle, Walk, Run, Jump, Fall, Land, Place, Pull, Celebrate, Think) runs through an AnimationMixer, with the walk speed matched to the ground speed.
- `gitto.glb` (5 animations) has a face drawn on the visor: happy, thinking, worried and proud, with blinking. He glides to where the action is and follows you outdoors.
- The wardrobe (👕, or the chest) has hoodie, hair, skin and pants colours, plus hats. The beanie unlocks with the First Commit badge and the graduation cap with Git Graduate.

**Sprint F, juice:**
- Particles when blocks are placed or broken, confetti when a level is done, a burst and pulse from the vault core on commit, and light beams on push and pull.
- Conveyors speed up on add and commit, and conflicts glow red.
- Synthesised lo-fi music, with birdsong outdoors, and separate music and effects volumes (⚙).

**Performance:**
- Shaders are compiled during loading, and materials and shapes are cached rather than deleted. Deleting them forced the browser to recompile shaders on every block placed, which was the 350 ms Intel stutter.
- Dynamic resolution only reacts when slowness lasts.

| Situation | Intel UHD, Low | RTX, High |
|---|---|---|
| Idle | 60 FPS | 60 FPS |
| Placing blocks | 60 FPS | 60 FPS |
| Commands animating | ≈50 FPS | ≈58 FPS |

**Tests:**

| Run | Result |
|---|---|
| Browser: 21 levels (`gc-full.mjs`) | Pass |
| Browser: Reality Garden (`gc-garden.mjs`) | Pass |
| Browser: tutorial, hints, wardrobe and settings (`gc-tutorial.mjs`) | Pass |
| Backend | 54 pass, 1 skipped (Redis) |
