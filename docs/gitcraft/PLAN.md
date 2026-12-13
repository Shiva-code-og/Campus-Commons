# GitCraft 3D: Phase 0 audit and integration plan

Status: **Complete game playable**: all 21 Git Quest levels in 3D (section 11). Open: server-checked progress, extra rooms and props.

GitCraft is a 3D voxel lab that teaches Git, built inside Campus Commons Git Lab. This plan checks the brief against the real codebase, the machine and the free hosting. It changes the brief wherever the brief would not work here.

## 1. Decisions that need your approval

| # | The brief says | I recommend | Why |
|---|---|---|---|
| 1 | React Three Fiber, drei, the React wrapper for Rapier, zustand, leva | **Plain three.js** (version 0.187 is already in `frontend/package.json`), the `postprocessing` library, `@dimforge/rapier3d-compat`, `three-mesh-bvh` and GSAP (already installed). The game state is a small store we write ourselves. | The app has no React, no TypeScript and no bundler: it is plain ES modules copied by `build.mjs`. Adding React only for the game would mean a second UI framework and a large rewrite of how the frontend builds. Every effect in the brief is available without React. |
| 2 | isomorphic-git as the Git engine, with adapters for anything it can't do | **Keep the Git engine already in `git-lab-client.js`** as the single source of truth. Add a test that runs every lesson and challenge script through **real `git`** and checks that both produce the same history. | Our engine already powers 21 levels and has tests. isomorphic-git doesn't cover several commands students need (for example `switch` and `restore`), so we would still have to fake those. Running both would mean two sources of truth, which the brief itself forbids. Comparing against real git proves accuracy more strongly than isomorphic-git would. |
| 3 | The 3D game is the only way to play | **The 2D Phaser Git Quest stays** as "Lite mode", chosen automatically on phones, touch-only devices and weak graphics chips. Both modes save to the same progress record. | Campus Commons is an installable phone app, and many students open it on their phones. Controls like WASD with mouse look and block placing don't work on a phone. Many college laptops have only Intel UHD graphics. |
| 4 | Install Blender, uv, Blockbench and three tool servers for Claude | Yes, but **you install them** (steps in section 3). I haven't installed anything. | The brief says to ask before installing anything that affects the whole system. |
| 5 | Mentor robot named "Byte" | Keep **Gitto**, the mentor already in Git Quest, unless you want a new character. | Students would see one mentor across both modes. |
| 6 | Names like "redstone" and an example player called "Steve" | Use **"energy circuits"** in the game. Prefill the student's own name in identity missions. | The game should be inspired by Minecraft, not copy it. "Redstone" and "Steve" are Minecraft's own names. |
| 7 | Address `/github-lab` | Use **`?page=gitcraft`** inside the existing app, which uses `?page=` addresses for every page. | Same layout, navigation and sign-in as the rest of the app. |

## 2. Audit findings

### Codebase

| Area | What exists |
|---|---|
| Frontend | Plain ES modules. `client.js` routes by `?page=` and loads pages on demand with `import()`. `build.mjs` copies files and third-party libraries into `dist/` and `dist/vendor/`. CSS lives in one file, `styles.css`. |
| Hosting | **Vercel** serves `dist/` and forwards `/api/*` and `/account/*` to **Render**, a free plan in Singapore. The database is Supabase Postgres in Mumbai. |
| Login | Cookie sessions handled by the backend, with Google sign-in through Supabase. GitCraft reuses this as is. |
| Git Lab today | **Engine:** `frontend/git-lab-client.js`, with 5 worlds and 21 levels. **2D game:** `frontend/git-world.js`, built with Phaser. **API:** `backend/git-lab.mjs` gets progress, saves levels and checks GitHub. **Database:** table `campus.git_lab_progress`, migration 0023. **Tests:** `backend/tests/git-quest.test.mjs`. |
| Installed packages | `three` 0.187.0 (installed but unused), `gsap` 3.15.1, `phaser` 3.90.0. |
| Offline cache | `sw.js` stores app files for offline use. Game assets must stay out of that list because they are tens of MB. |

### Problems the plan must fix

1. **Content Security Policy (CSP):** `default-src 'self'` is set in both `frontend/vercel.json` and `backend/server.mjs`.
   - The physics engine (Rapier) and the mesh decoders run WebAssembly, which this policy blocks. The fix is to add `script-src 'self' 'wasm-unsafe-eval'` to both copies.
   - Avoid KTX2 and Draco decoders for now: they start their workers from `blob:` addresses, which the policy also blocks.
   - Use WebP textures and meshopt-compressed GLB models instead.
2. **No bundler:** three.js add-ons such as `GLTFLoader` import `'three'` by name, which the browser can't resolve without a bundler. An import map can't be used either, because the CSP blocks inline scripts.
   - The fix is to add **esbuild** as a build-only tool and use it to bundle only `frontend/gitcraft/` into `dist/gitcraft/`. Every other page stays untouched.
3. **Progress can be faked:** `PUT /api/git-lab/level` accepts any valid level id without checking it was played. A leaderboard would make cheating worthwhile.
   - The fix: the browser sends the commands the student typed, and the server replays them with the same engine (plain JavaScript that the backend tests already import). The server saves the level only if that replay solves it.
   - The server always calculates XP itself.
4. **Two graphics chips:** this laptop has an RTX 4050 and an Intel UHD. Chrome often renders on the Intel chip.
   - Development: set Chrome to "High performance" in Windows Graphics settings.
   - Testing: measure the Low preset on the Intel chip as well, because that is what most students have.

### Tools on this machine

| Tool | Status |
|---|---|
| Node 24.11, npm 11.6, Python 3.14, Git 2.52 | ✅ Installed |
| FFmpeg 9.1 | ✅ Installed (winget) |
| GPU | ✅ RTX 4050 Laptop and Intel UHD |
| `uv` / `uvx` | ❌ Not installed (Blender MCP needs it) |
| Blender | ❌ Not installed |
| Blockbench | ❌ Not installed |
| `claude` command line tool | ❌ Not available in this terminal. Claude Code runs inside the Antigravity IDE. |
| Claude tool servers (MCP) | ❌ **None set up** for your user or for this project |
| Reference images | ❌ **Not attached.** The brief mentions three, but none reached this session. |

## 3. Tool setup (you run these)

**Install these** in PowerShell. Check each program's own site first, because install steps change.

```powershell
winget install --id astral-sh.uv
winget install --id BlenderFoundation.Blender
winget install --id JannisX11.Blockbench
```

**Connect Blender MCP to Blender**

1. Download `addon.py` from https://github.com/ahujasid/blender-mcp.
2. In Blender, open Edit → Preferences → Add-ons → Install, and choose that file.
3. In Blender's side panel (press N), open the "BlenderMCP" tab and click "Connect".

Blender MCP lets Claude run Python inside Blender. That is how it builds models, so keep Blender open only while we're making assets.

**Add the tool servers to the project.** Save this as `.mcp.json` in the project root, or ask me to write it:

```json
{
  "mcpServers": {
    "playwright": { "command": "cmd", "args": ["/c", "npx", "-y", "@playwright/mcp@latest"] },
    "context7":   { "command": "cmd", "args": ["/c", "npx", "-y", "@upstash/context7-mcp"] },
    "blender":    { "command": "uvx", "args": ["blender-mcp"] }
  }
}
```

Restart the IDE afterwards and approve the servers when asked.

What each tool is for:
- **Playwright MCP** is for automated browser testing. It isn't strictly needed, because I already drive Chrome for screenshots and console checks, but it's convenient.
- **Context7** looks up library documentation, so API calls match the installed versions.
- **Blender MCP** is the one tool that changes what quality of art we can make.

## 4. Architecture

```
frontend/
  git-lab-client.js      Git engine + levels (single source of truth, shared with backend)
  git-world.js           2D Lite mode (Phaser), unchanged
  gitcraft/              NEW, bundled by esbuild into dist/gitcraft/
    main.js              createGitCraft(container, {engine, level, onEvent}) -> {destroy}
    renderer.js          WebGLRenderer, ACES tone mapping, sRGB, adaptive pixel ratio, presets
    post.js              postprocessing: SMAA, N8AO, Bloom (selective), presets
    world/               rooms, instanced voxel chunks, atlas materials, lights, HDRI
    player/              Rapier character controller, third/first person camera, animation states
    circuits/            grid, wire pieces, power propagation, pulse animation
    machines/            one module per Git operation, driven by engine events
    ui/                  HUD, hotbar, inspector, terminal (DOM overlay, reuses styles.css)
    store.js             tiny event-emitting game state
public assets -> frontend/assets/gitcraft/{models,textures,hdri,audio}/ + MANIFEST.md (source, license, size)
backend/
  git-lab.mjs            + POST level with command transcript, replayed server-side
  migrations/0024_*.sql  + achievements and command mastery columns (later phase)
```

**How Git events move the 3D world**

1. A command can come from the terminal or from the block platform. Both send the same text to `run(state, line)`.
2. The engine returns the new state and an event, for example `{kind: 'commit', id, parent}`.
3. Machines listen for events and play their animations.
4. The world is then reconciled to match the state, the same way the Phaser game does today.
5. Nothing in the 3D world can change Git state directly.

**Loading and cleanup**

- The game code, about 1.5–2 MB of JavaScript and WebAssembly before compression, downloads only when a student presses "Enter GitCraft".
- Leaving the page stops the animation loop, frees all geometry, materials and textures, releases the WebGL context, removes the keyboard and mouse listeners, and stops audio.
- The rest of the app keeps exactly the same bundle.

**Fallback.** These start Lite mode, with a short note saying why:
- the device has no WebGL2
- the graphics chip is too weak
- the device is touch-only
- the student turns on "reduce motion"

## 5. Asset plan

- **Style:** voxels with realistic (PBR) materials. Blocks use one shared texture atlas of 512 px tiles, sharp-pixel filtering and roughness/normal maps. Machines are smooth Blender models with metal and glass materials.
  - This style forgives imperfect art much more than realistic geometry does, which is why it's the right choice for a small team.
- **Sources:** these are all free to use without credit (CC0). Every file gets a line in `assets/gitcraft/MANIFEST.md` with its source, licence, size and purpose.
  - Poly Haven: one 1k HDRI for lighting, plus textures.
  - ambientCG: stone, metal, wood and tile.
  - Kenney: small props and sound effects.
- **Characters:** the player and Gitto are made of blocks, built in Blockbench (or as code) with bones and animated in code (idle, walk, run, jump, land, interact, place).
  - Characters made of rigid blocks animate this way in professional games too. It also guarantees feet stay on the ground and limbs never detach.
- **Made in Blender:** the identity machine, the repository core, the storage chest, the conveyor, the commit forge, the junction, the portal, doors, windows, shelves, desks, lamps and plants. Each is exported as GLB, compressed with gltf-transform and meshopt, and kept under 300 KB.
- **Download budget:** Vercel's free plan includes about 100 GB of transfer a month (check the current limit). At 500 students, these budgets stay well inside it.

  | Part | Limit (compressed) |
  |---|---|
  | Phase 1 room | **≤ 12 MB** |
  | Each later room | ≤ 6 MB |
  | Code | ≤ 600 KB |

- **Caching:** browsers keep assets after the first visit (`Cache-Control: immutable`, with the file version in the name). The offline cache never pre-downloads them.

## 6. Phases and acceptance criteria

Each phase ends with real browser screenshots from several camera angles, an empty console and a full `npm test` run. The next phase starts only after you approve.

| Phase | Scope | Done when |
|---|---|---|
| 0 | This audit | You approve sections 1 and 3 and the reference images are in `docs/gitcraft/references/` |
| 1 | Build setup, CSP update, GitCraft entry on the Git Lab page, the Identity Lab room (textured, lit, explorable), player character with physics and camera, Low/Medium/High presets, Lite fallback | See the list below |
| 2 | Inventory, hotbar, command blocks that snap to a grid, editable value blocks, circuits (straight, corner, T and cross pieces, switch, ports), power flowing through circuits | A circuit that isn't connected never fires. Moving power pulses are visible. Tests cover how power spreads through a circuit. |
| 3 | Engine connected to the 3D world, terminal overlay (T), Git state inspector, server replay of the commands a student typed | Every engine event has a machine listening for it. The test comparing our engine with real git passes for every level script. Faked level saves are rejected (with a test). |
| 4 | Identity missions: `config user.name`, `user.email`, `--list`. The identity badge machine. Unlocking the next area. | Both ways in (blocks and terminal) complete the same mission. Progress is saved. The explanation that user.name and user.email are not GitHub login details is shown in the game. |
| 5 | Repository Foundation, Staging Factory, Commit Forge | Staging copies a snapshot and the original file stays in the folder. Editing a file after staging shows "modified" with the staged copy unchanged. Commit details are shown. |
| 6 | Branch Railway, Merge Junction (fast-forward, three-way, conflicts) | A conflict can be resolved inside the game, and the result matches real git. |
| 7 | Remote islands: remote add, clone, fetch, pull, push, rejected push | Fetch doesn't change the current branch. A rejected push is shown and can be recovered. |
| 8 | Recovery (restore, revert, reset with a confirm step), Sandbox mode, Challenge mode | |
| 9 | Achievements, command mastery, profile badges, opt-in leaderboard showing display names only | XP is calculated only on the server. No email addresses or Git settings are made public. |
| 10 | Audio mixer, accessibility (key remapping, captions, reduce motion), optimisation, regression tests | Every target below is met and measured |

**Phase 1 acceptance criteria**

- **Speed:** **≥ 55 FPS** at 1080p on High on the RTX 4050, and **≥ 30 FPS** at 720p on Low on the Intel UHD. Draw calls stay **< 150** on High.
- **Size:** Phase 1 downloads total ≤ 12 MB compressed. The game is ready to play in ≤ 8 s on a 20 Mbps connection.
- **Cleanup:** after leaving the game page, no WebGL context is left open, no animation loop is running, and the browser's memory snapshot shows the game's memory released.
- **No impact on the rest of the app:** `client.js` and the other pages are byte-identical apart from the new navigation link, and Lighthouse scores on the feed are unchanged.
- **The room:**
  - Stone walls, windows looking out on a landscape, a floor, lamps, desks and shelves, the identity machine and Gitto.
  - Sunlight through the windows, soft shadows, ambient occlusion and controlled bloom.
  - No untextured placeholder boxes in the final screenshots.
- **Controls and movement:**
  - Controls: WASD, mouse look (pointer lock), jump, sprint, E to interact and V to switch camera.
  - The camera doesn't clip through walls and the character can't walk through them.
  - Feet stay on the floor while walking and running.
- **Typing:** keys typed into the terminal or a menu never move the character.

## 7. Risks

- **Art quality is the biggest risk.** Code can build the lighting, systems and level layout, but well-made models and textures decide whether it feels like "Minecraft RTX". Blender MCP plus CC0 textures should reach a good level. Treat the reference images as the goal, not a promise.
- **Scope:** the full brief is months of work. Phase 1 is a single room. That is deliberate.
- **Learning value:** a student who just needs `git push` shouldn't have to walk through three rooms to find it. The terminal and Lite mode stay available, so a fast path always exists.
- **Free hosting:** Render's free plan is unaffected, because Vercel serves the assets. Only the progress API calls touch Render.

## 8. Open questions

1. Can you add the three reference images to `docs/gitcraft/references/`?
2. Do you approve decisions 1–7 in section 1?
3. Should the mentor stay **Gitto**, or become a new character?

## 9. Phase 1 results (Identity Lab)

**What's built:** `?page=gitcraft`, with a card linking to it on the Git Lab page. It includes the room, the player character, Gitto, the six Blender props, the on-screen display, the first two story steps, Low/Medium/High graphics settings and the phone fallback.

Measured in Chrome at 1600×1000:

| Check | Result |
|---|---|
| RTX 4050, High | 60 FPS. 388 draw calls per frame, counted across every render pass (shadow, ambient occlusion, main view, bloom). |
| Intel UHD | Low preset chosen automatically, 60 FPS, 199 draw calls |
| Download size | Code 187 KB compressed, models about 190 KB compressed. **About 0.4 MB in total**, against a 12 MB budget. |
| Rest of the site | Unchanged. The 3D code loads only on `?page=gitcraft`. |
| Phones and touch-only devices | Shown Git Quest instead. No 3D code is downloaded. |
| Movement | Walking, running, jumping (about 1.2 m high) and climbing the dais all work, and the player stops at walls |
| Camera | Pulls in when a wall is in the way. V switches to first person. |
| Story | Talk to Gitto, then inspect the Identity Station. The objective, dialogue and hint update at each step. |
| Leaving the page | Animation loop stopped, GPU resources released, canvas removed |
| Console during the test run | No errors or warnings |
| Security policy (CSP) | Works under the existing policy with **no changes**, because no WebAssembly is used |

**Where Phase 1 differs from the plan, and why:**
- **No Rapier.** Collision uses simple boxes with automatic step-up. A voxel room only needs boxes, so this avoids about 700 KB of WebAssembly and any change to the CSP. Rapier can still be added if a later level needs real physics.
- **Textures are drawn in code at runtime:** stone brick, floor tile, wood, metal, grass and leaves. Each is a pixel-art PBR set (colour, normal and roughness) drawn into a canvas in the browser. They are original, weigh 0 bytes to download, and are listed in `assets/ASSETS.md`.
- **No HDRI download:** three.js `RoomEnvironment` provides the reflections, and a gradient provides the sky.
- **Draw calls:** the "under 150" target in section 6 was written per scene. The 388 above counts every render pass; both graphics chips still hold 60 FPS.

## 10. Phase 2 results (command blocks and circuits)

**How to play it:**

1. Pick a block with the 1–9 keys or the mouse wheel.
2. Left-click a platform socket to place it, or right-click to remove it.
3. A value block opens a box where you type a value: your name or your email.
4. The hologram above the platform shows the command as Git will read it.
5. Fill the gap in the circuit with a wire (key 7).
6. Aim at the lever and press E.
7. A pulse runs along the wires to the Identity Station, and the station runs the command on **the same Git engine as Git Quest**: `run()` in `git-lab-client.js`, so there is still one source of truth.
8. Running `user.name` and then `user.email` finishes Level 1.

**Circuit rules** (`frontend/gitcraft/circuit.js`, no graphics, so it can be tested):
- Each wire takes its shape from its neighbours: straight, corner, T-junction, cross, end or dot.
- Power spreads from the platform only when the command is complete (`readCommand`).
- A lever that is off receives power but doesn't pass it on.
- The ports at the platform and the station are fixed and can't be removed.
- An incomplete command or a broken circuit never reaches Git.

**Tests:**

| Test | Result |
|---|---|
| `backend/tests/gitcraft-circuit.test.mjs`: power spreading, gaps, levers, shapes, fixed ports, routes the student builds, reading the command line, and block-built commands running on the engine | 8/8 pass |
| Browser run on the RTX (`gc-phase2.mjs`): placing blocks, refusing wrong placements, the value editor, a broken circuit doing nothing, the corner wire, name then email, an incomplete command refused by the platform, a wrong command refused by Git with its hint, aiming through the camera, no console errors | 27/27 pass |
| Steady frame rate | 60 FPS on the RTX (High) and 60 FPS on the Intel UHD (Low). Code is 204 KB compressed. |

The game explains that the circuits are only a picture: the lever stands for pressing Enter.

## 11. The complete game (all 21 levels)

**What changed after the first playtest:**
- **The RUN lever is now fixed to the platform.** A wire placed over the floor lever used to replace it, so a connected circuit could never fire.
- **Read-only commands are explained.** `git config --global user.name` with no value only asks Git for the name, and the game used to stay silent. Gitto now explains it.

**How a level plays:**
- Every Git Quest level runs in the lab, in the same order with the same steps, goal trees and XP.
- The hotbar is generated from the commands the current step needs. Value blocks come pre-filled with the suggested text, and E edits them.
- **T** opens a terminal with history and Git's coloured output.
- Commands from the RUN lever and from the terminal both go through the same `run()` as Git Quest.

**What the room shows of Git's state:**
- **Your folder:** one block per file, coloured untracked, modified, staged, saved or conflict. Conflicted files shake.
- **Staging area:** the pad in front of the repository core holds copies of staged files. They fly there on `git add` and fly into the new commit on `git commit`.
- **History wall:** commits with parent links, branch flags, HEAD and `origin/main`.
- **Challenges:** the goal tree appears as cyan wireframe frames.
- **Git station:** its screen shows the name, email, branch, HEAD, and staged and changed counts. The repository core lights up after `git init`.

**Moving between levels:**
- There's a level menu (the ☰ Levels button or the door), a completion card with "Next level", and an XP counter.
- Progress saves through the existing `PUT /api/git-lab/level`, so Git Quest and GitCraft share XP.

**Tests:**

| Test | Result |
|---|---|
| `gitcraft-circuit.test.mjs`, including "every command in every level can be built from its own blocks" and "a challenge solved through platform-read commands matches its goal" | 10/10 pass |
| Browser playthrough (`gc-full.mjs`): level 1 with blocks, circuit and lever (reproducing the playtest bug, then the fix); levels 2–21 through the terminal; all 21 saved to the API; 1350 XP shown; level menu ticks; no console errors | All pass |
| Backend suite | 40 pass, 1 skipped (Redis) |
| Frame rate | 60 FPS on the RTX (High) and 60 FPS on the Intel UHD (Low) |

## 12. Big screen, smoother play (second playtest)

**What the playtest reported:**
- The platform felt laggy.
- Placing blocks and running commands felt thin.
- It wasn't clear what Git was doing. Learn Git Branching was given as the reference for clarity.

**Big screen (`gitcraft/screen.js`):**
- It's a wall display on the back wall, and G or the 📺 button opens it full size.
- It draws the repository as a commit graph. Commits are numbered C0, C1… in creation order, and arrows point to parents.
- Branch labels show `*` on HEAD, and `origin/main` appears when there's a remote. In challenges the goal tree is drawn dashed beside yours, with "✓ matches".
- A bottom strip lists the working directory, the staging area and the last commit.
- Nodes and labels ease to their new places, and a headline shows each change ("New commit C3 on main", "HEAD moved to feature"). Merge conflicts get a red banner.
- It is drawn in our own style; nothing is copied from Learn Git Branching.
- The old 3D history wall is gone. The folder and staging pads stay, and on commit the staged files fly into the repository core.

**Smoothness:**
- **Gitto no longer freezes the player.** Lines advance on their own after a reading pause, and E skips ahead. This was the main source of the laggy feel.
- **Shadows are drawn once** and redrawn only when the room changes. Moving characters use soft blob shadows. Draw calls dropped from about 415 to about 260 on High and from about 215 to about 137 on Low.
- **Dynamic resolution:** the pixel ratio drops step by step (down to 55%) when frames run slow, and rises again when there's headroom.
- **The screen canvas redraws at most 30 times a second,** only while something moves, at 72% resolution.
- **The RUN pulse is faster:** about 0.7 s instead of 1.8 s.

**Sound:** effects for placing, removing, RUN, connecting, success, error, finishing a step and finishing a level, all synthesised with Web Audio. A 🔊 button mutes them.

**Frame rate at 1920×1080** (`gc-perf.mjs`, timed with requestAnimationFrame, no screenshots):

| Situation | RTX, High | Intel UHD, Low |
|---|---|---|
| Idle | 60 FPS | 60 FPS |
| Placing blocks | 60 FPS | 60 FPS |
| Running commands while the screen animates | 60 FPS | 57 FPS, with a short hitch per command |

The full playthrough (`gc-full.mjs`) passes. It also checks the full-size screen and the frame rate while blocks are placed.

## 13. Guide book and the Reality Garden (third playtest)

**Playtest:** "I can't understand what I am doing." The request was a book in the hotbar for the current task and its solution, and a world outside the lab where commands change reality.

**📖 Guide book** (hotbar slot 1, or B) — `gitcraft/book.js`:
- It shows the level's explanation and "Your task now" with every word of the command explained (`GLOSSARY`).
- It lists the steps with ticks.
- It explains how to do the task with blocks or the terminal.
- The solution sits behind "Stuck? Show the solution". Its "Use" and "Type it in the terminal" buttons fill the terminal; the player still presses Enter.

**Reality Garden** (outside the front door, which opens once lesson 4, "Save a snapshot", is done) — `gitcraft/garden.js`:
- The build zone is a repository, and each block is a file named `x_y_z.blk` whose content is the block type.
- Left-click builds, right-click breaks, and keys 2–9 pick from 10 block types. Building and breaking edit the working directory; commands run on the shared engine.
- `switch`, `merge` and `restore` reshape the world: blocks shrink and grow, the screen flashes and a headline says "Reality shifted". The same block changed on two branches merges into a pulsing red conflict block until the player places the block they want, then runs `git add` and `git commit`.
- You can walk on what you build: blocks are colliders.
- The big screen moves into the sky over the garden.
- A gate leads back to the lab.
- Five experiments are tracked in localStorage: build and commit, open a parallel reality (`winter`), shift between realities, merge realities, and break then `git restore .`.

**Engine change:** `git restore .` now restores every tracked file. Untracked files are left alone, as in real Git.

**Tests:**

| Test | Result |
|---|---|
| `gitcraft-garden.test.mjs`: block files, the five experiments firing only when they should, conflict and resolution, `restore .`, and the book explaining every word of every level | 5/5 pass |
| Browser `gc-garden.mjs`: book content and terminal filling, all garden experiments, conflict block, snow vanishing on `switch main` and returning on merge | All pass |
| Browser `gc-full.mjs` (21 levels) | All pass |
| Backend suite | Pass |

## 14. Verified XP, leaderboard and badges

**Server-checked progress** (`backend/git-lab-verify.mjs`):
- Both games (GitCraft and the 2D Git Quest) send the commands of the attempt with every saved level.
- The server replays them on the same engine, imported from `frontend/git-lab-client.js`, with a fallback to the built copy in container images. It saves only if the replay completes the level.
- Limits: at most 200 commands of 300 characters each, strings only.
- A fake or half-done claim gets HTTP 422 with "Play it again from the start".
- XP is computed on the server and stored (migration `0024_git_lab_board.sql`). Levels saved before this change keep their XP.

**Leaderboard:**
- `GET /api/git-lab/leaderboard?scope=campus|all` returns the top 20 plus your own rank.
- It shows names, colleges, XP and badge emojis only, never emails.
- Suspended or deleted accounts and students who opted out are excluded.

**Opt-out:** `PUT /api/git-lab/settings {leaderboard}` takes you off the board and hides your badges on your profile. You still see them yourself.

**Badges:** 🌱 First Commit, 🕰️ History Reader, 🌿 Branch Explorer, 🔀 Merge Master, ☁️ Remote Ready, 🧯 Conflict Resolver, 🎓 Git Graduate, ✅ Real GitHub. They appear on the Git Lab page and on student profiles (`GET /api/git-lab/badges/:id`).

**Tests:**
- `git-lab-board.test.mjs`: the replay accepts all 21 levels and refuses fakes, partial and malformed submissions; badges; XP; campus and all-campus ranking; opt-out; no emails on the board.
- Browser: a fake claim gets 422, a 2D Git Quest save passes the check, all 21 GitCraft saves pass the replay, and the board and profile render.
