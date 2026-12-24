# 星霜異聞録 — Chronicles of Ages

A single-player browser RPG. One integer seed produces a whole world: its laws, people, grievances, map, cards, enemies, wording, colours and possible endings. Everything runs in the browser. The source is TypeScript, and the build output is static HTML, CSS and JavaScript. There are no runtime dependencies, no server logic, no external assets and no language model.

The design is specified in [notes/SPEC.md](notes/SPEC.md) (Japanese). What was measured, and what was not, is in [docs/VERIFICATION.md](docs/VERIFICATION.md).

## Run

Requires Node.js 24 or later, which runs the TypeScript tests and tools directly. The game itself needs only a browser that supports ES modules.

```bash
npm install
```

```bash
npm start
```

Open <http://localhost:8080/>. Set `PORT` to use another port. Saves belong to the origin, port included.

- `index.html`: the game
- `debug.html`: the laboratory. It exposes hidden facts, provenance, rejected candidates and NPC reasoning, and edits a copy of the session, never the real save.

Share a starting point with `#v=1&w=<world seed>&p=<play seed>`. Progress is transferred as exported JSON instead.

## Build

```bash
npm run build
```

This type-checks the project and writes the site to `dist/`. All URLs are relative, so `dist/` can be served from any path by any static file server. Opening the files through `file://` does not work, because browsers block modules there. `npm run preview` serves the build locally.

## Check

| Command             | What it does                                   |
| ------------------- | ---------------------------------------------- |
| `npm test`          | Runs the tests with the Node.js test runner    |
| `npm run typecheck` | Type-checks source, tests and tools            |
| `npm run lint`      | Checks formatting, imports and lint with Biome |
| `npm run format`    | Applies Biome formatting and safe fixes        |

```bash
npm run stats
```

`stats` generates world seeds 0–99 and prints timings, failure stages, usage and repetition rates. For another range, use `node tools/stats.ts <from> <count> [--json]`.

## Layout

| Path                                                                 | Responsibility                                                                        |
| -------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `src/core/`                                                          | Random streams, typed state, conditions, physics, regression search. No DOM access    |
| `src/data/`, `src/language/`                                         | Semantic dictionary, conjugation, naming, sentence building                           |
| `src/generation/`                                                    | World generation, conflicts, endings, obstacles, validation, scoring                  |
| `src/simulation/`                                                    | Player actions, NPC reactions, session reducer, encounters, epilogue, view projection |
| `src/combat/`                                                        | Card and enemy definitions, battle state machine                                      |
| `src/presentation/`, `src/persistence/`, `src/worker/`, `src/debug/` | Screens and sound, saves, background generation, laboratory                           |

The entry points are `generate(version, worldSeed)`, `start(definition, playSeed)`, `reduce(session, command)` and `project(session, definition)`. The interface reads only what `project` returns, so unrevealed facts do not reach the normal screens.

## Rules for changes

- Do not use `Math.random`, the clock or locale-dependent ordering in game logic. Draw from a purpose-specific stream in `src/core/rng.ts`.
- Raise the version in `src/core/version.ts` when a change alters generated output. Saves from another version are refused.
- Import local modules with their `.ts` extension and use only erasable TypeScript syntax, so that Node.js can run the files without a build.
- Do not add finished worlds, quests, endings or per-seed branches. Add types, rules and vocabulary.
- Generation may fail. It then stops and reports the reasons; it never lowers the quality threshold or swaps in another seed.

## Limits by design

- Static checks confirm that each ending has a plan from the starting state. They do not guarantee that a playthrough can be won, and choices can close every route.
- NPCs react one step at a time and do not plan ahead.
