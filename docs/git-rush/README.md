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

Every asset is generated in code at runtime, so there are no downloaded models, textures or sounds:

- **Textures:** stone flagstones, bricks, rock, lava, iron doors and the command signs are drawn on canvases
  (`textures.js`).
- **Characters, chains, walls and the arena** are built from three.js primitives.
- **Sound** is synthesised with Web Audio.
- **three.js** is under the MIT licence (`dist/vendor/three-license.txt`).

## Ideas for later

- An online two-player mode using the existing Socket.IO server. One player handles local changes and the
  other handles the remote. Picks would be shared, with the host deciding the outcome.
- More environments: Mountain Ruins, Floating Islands and Sky Sanctuary. The arena already supports palettes
  (`ENVS`).
- An optional icons-only mode for advanced players.
