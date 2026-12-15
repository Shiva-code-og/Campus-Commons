# Git Rush

Git Rush is the 3D survival game in Learn (`/?page=git-rush`). It replaced GitCraft in December 2026.

You learn a short Git workflow, then stone walls come at you. Each wall has one passage per lane, and each
passage is labelled with a command. Run through the passage with the right next command before the wall
reaches you.

## How it works

- **The rules** are in `frontend/rush/levels.js`: 8 levels, the modes, judging and scoring. This file has no
  3D code, so the server imports the same file.
- **Judging is real Git.** A passage is correct when running its command on the simulated repository
  (`frontend/git-lab-client.js`) reaches the step's goal. It is never a string match. Other valid commands are
  accepted too: `git checkout` for `git switch`, and `git merge origin/main` for `git pull`. Wrong commands run
  on a copy and never change the repository.
- **Scores are checked on the server.** The browser sends only the passages that were picked.
  `PUT /api/git-rush/run` replays them and works out the score, the stars and per-command mastery itself
  (`backend/git-rush.mjs`, table `git_rush_progress`, migration `0025`).
- **Leaderboard:** `GET /api/git-rush/leaderboard?scope=campus|all`. It respects the Git Lab "show me on the
  leaderboard" setting.
- **The game** is in `frontend/rush/`:

  | File | What it does |
  | --- | --- |
  | `main.js` | Flow, HUD, input, camera |
  | `arena.js` | Causeway, lava, torches, arches, embers |
  | `wall.js` | Approaching walls |
  | `human.js` | The characters and their animations, all in code |
  | `chain.js` | The Verlet chain |
  | `sound.js` | Web Audio sound |
  | `textures.js` | Canvas textures |

  `build.mjs` bundles it to `dist/rush/rush.js`. It downloads only on the Git Rush page.

## Build run (before the walls)

Each level starts with a fast warm-up. Every command is split into its pieces, for example
`git` · `config` · `--global` · `user.name` · `"Asha"` (`piecesOf` in `levels.js`). Each piece has a role and a
symbol: 🛠️ program, ⌨️ or the command's own icon, 🚩 option, ⚙️ setting, 📄 file, 🌿 branch, ☁️ remote name,
🔗 address, 📍 commit, 💬 text.

Rows of glowing tablets (`pieces.js`) rush at the runner. You run through the next piece, and the command
builds up in the panel on the left. The decoys share the right piece's role, so a row can't be solved by its
look alone, and Hard adds a misspelt decoy.

A wrong piece shatters, the right one lights up green, and the same piece comes again. Rows speed up with every
piece you get right.

The server replays the pieces you picked to award the build bonus (`scorePieces`). The run is skipped in
Endless.

## Daily challenge

Every day, by India time, everyone plays the same three levels back to back on Medium.

- **The levels** come from `dailyLevels(day)` in `levels.js`.
- **The walls are the same for everyone:** the seed comes from the date (`hashText`).
- **The server** checks each run by replaying it. It accepts today's run, and yesterday's to cover runs that
  finish just after midnight.
- **Scores:** it keeps your best score of the day in `git_rush_daily` (migration 0027) and works out your streak.
- **`GET /api/git-rush/daily?scope=campus|all`** returns today's levels, your best today, your streak and the
  top 10.
- **Results:** the results screen shows your streak and your rank at your college. **Share** uses the phone's
  share sheet, or copies the text on laptops.

## Online races

**Race a friend** pits two students against each other on the same level and difficulty.

- **Lobby:** the host creates a race and gets a 5-letter code. The friend joins with it, and the host starts.
- **Server** (`backend/rush-rooms.mjs`, attached to the realtime Socket.IO server): it matches the two players,
  starts both at once with a shared seed, and relays live progress. It never decides scores.
- **Fair layouts:** the shuffle for each wall and piece comes from the seed, the step and the try
  (`seededRandom` in `race.js`). Both players see the same layout on their first try.
- **During the race** you see your friend as a see-through ghost runner in their lane, ahead or behind by how
  far they've got, plus live progress bars.
- **Winner:** finishing the level beats running out of lives, then the higher score wins. Each player's own
  score still goes through `PUT /api/git-rush/run`.
- **One server only:** rooms live in the server's memory. Running several backend instances would need the
  rooms stored in Redis.

## Worlds and feel

- **Worlds:**
  - **Lava Dungeon** (levels 1–3): the base arena.
  - **Stone Fortress** (levels 4–5): war banners on the arches and ruined towers on rock spires.
  - **Iron Works** (levels 6–8): copper pipes, turning gears, smokestacks with smoke, and steam.
- **Feel:**
  - A cinematic intro: letterbox bars, a title card, and the camera swings round behind the runner.
  - A slow-motion beat when you run through a door.
  - Combo and streak callouts.
  - Phones vibrate on hits and pickups.
  - Fireworks and a hero camera when you finish a level.
  - A first-time controls hint.

## Modes

| Mode | What changes |
| --- | --- |
| Training | Walls stop and wait. You press GO to run through. No lives are lost and nothing is scored. |
| Easy | Three passages and slow walls. The task is shown. |
| Medium | Four passages and faster walls. |
| Hard | Four passages, including look-alike commands such as `git comit` and `git add index.htm`. There is no task text, so you read the repository panel and decide. |
| Endless | Every level back to back, getting faster, until you lose all three lives. |

**Two players:** chained together on the same keyboard. Player 1 uses A and D, player 2 uses the arrow keys.
Both players must be in the right passage, and the chain allows at most two lanes between them.

## Assets and licences

All assets are original, made for this project, and nothing is licensed from anyone else.

- **Models (made in Blender)** live in `frontend/rush/assets/`. The source file is
  `docs/git-rush/blender/git-rush-models.blend`, and the game loads them through `rush/assets.js`.
  - `runner.glb`: the runner. A skinned character (19 bones) with these animations: Idle, Run, Jump, Stumble,
    Celebrate and Defeat. It has a short-hair and a long-hair variant, and an iron shackle on the left ankle.
  - `props.glb`: the gate section (one per lane), the wall end, the portcullis door, the bronze sign frame,
    the big arch, the brazier, the wall torch, three curb stones, three rock spires, a boulder, the rock that
    hangs under the bridge, a chain link, and the world props: banner, ruined tower, gear, pipe and
    smokestack. Each stone block has baked ambient occlusion and its own tint in
    the vertex colours.
- **If the models fail to load**, the game falls back to the shapes built in code (`human.js`, plus the
  procedural parts of `arena.js` and `wall.js`).
- **Textures** (stone grain, flagstones, rock, lava, iron and the command signs) are drawn on canvases at
  runtime (`textures.js`).
- **Sound** is synthesised with Web Audio.
- **three.js** is under the MIT licence (`dist/vendor/three-license.txt`).

### Changing a model

1. Open the `.blend` file. The `GR_Character` and `GR_Props` collections hold the source objects, and
   `GR_Showcase` is a preview scene.
2. Before exporting the runner, reset the `Runner` rig to location 0 and rotation 0. The showcase moves it.
3. Export `GR_Props` as GLB with "Vertex Color: Active".
4. Export the runner (`Runner`, `RunnerBody`, `HairLong`) as GLB with animations set to "Actions".

### Performance

Repeated props are drawn as instances (`placeProp` in `arena.js`). A typical frame on Medium is about 180 draw
calls.

## Ideas for later

- An online two-player mode using the existing Socket.IO server. One player handles local changes and the
  other handles the remote. Picks would be shared, with the host deciding the outcome.
- More environments: Mountain Ruins, Floating Islands and Sky Sanctuary. The arena already supports palettes
  (`ENVS`).
- An optional icons-only mode for advanced players.
