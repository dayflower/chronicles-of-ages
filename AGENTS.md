# AGENTS.md

Guidance for coding agents and contributors. For what the game is and how to run or build it, see [README.md](README.md).

## Documents

- [notes/001.PLAN.md](notes/001.PLAN.md) (Japanese): the specification, and the authority on requirements and acceptance criteria. Read the relevant section before changing behaviour.
- [notes/001.VERIFICATION.md](notes/001.VERIFICATION.md): what was measured, and what was not.

`README.md` is written in Japanese. Keep it that way. This file and code comments are in English.

## Commands

Requires Node.js 24 or later, which runs the TypeScript tests and tools directly.

| Command             | What it does                                                                              |
| ------------------- | ----------------------------------------------------------------------------------------- |
| `npm start`         | Starts the dev server on port 8080, or `PORT`                                             |
| `npm test`          | Runs the tests with the Node.js test runner                                               |
| `npm run typecheck` | Type-checks source, tests and tools                                                       |
| `npm run lint`      | Checks formatting, imports and lint with Biome                                            |
| `npm run format`    | Applies Biome formatting and safe fixes                                                   |
| `npm run build`     | Type-checks, then writes the static site to `dist/`                                       |
| `npm run stats`     | Generates world seeds 0–99 and prints timings, failure stages, usage and repetition rates |

Run one test file with `node --test tests/core.test.ts`. For another seed range, use `node tools/stats.ts <from> <count> [--json]`.

Before finishing a change, run `npm test`, `npm run typecheck` and `npm run lint`. After changing generation, also run `npm run stats` and compare the results with the verification record.

`tests/ui.test.ts` uses a small DOM stand-in. It detects crashes and dead ends, not visual problems, so check visual changes in a browser.

## Layout

| Path                       | Responsibility                                                                                                                                                                          |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/main.ts`              | Game startup, screen transitions, turning input into commands                                                                                                                           |
| `src/types.ts`             | Shared types                                                                                                                                                                            |
| `src/core/`                | Random streams, typed state, conditions, physics, regression search. No DOM access                                                                                                      |
| `src/data/`                | Semantic dictionary                                                                                                                                                                     |
| `src/language/`            | Conjugation, naming, sentence building                                                                                                                                                  |
| `src/generation/`          | World generation, conflicts, endings, obstacles, validation, scoring                                                                                                                    |
| `src/simulation/`          | Player actions, NPC reactions, session reducer, encounters, epilogue, view projection                                                                                                   |
| `src/combat/`              | Card and enemy definitions, battle state machine                                                                                                                                        |
| `src/presentation/`        | Screens, theme and sound                                                                                                                                                                |
| `src/presentation/avatar/` | Silhouette engine, ported from silhouette-lab. Keeps its line layout; Biome skips it                                                                                                    |
| `src/persistence/`         | Saves                                                                                                                                                                                   |
| `src/worker/`              | Background generation; the service worker for offline play (`service.ts`) and its registration and updates (`install.ts`)                                                               |
| `src/debug/`               | Laboratory (`debug.html`), listening room for the music (`bgm.html`), galleries of battle scenery (`backdrop.html`) and of places on the map (`places.html`), all three dev server only |
| `public/`                  | Web app manifest and icons, copied to `dist/` as they are                                                                                                                               |
| `tests/`, `tools/`         | Tests, and the seed statistics tool                                                                                                                                                     |

The entry points are:

- `generate(version, worldSeed)` in `src/generation/generate.ts`
- `start(definition, playSeed)` and `reduce(definition, session, command)` in `src/simulation/session.ts`
- `project(session, definition)` in `src/simulation/project.ts`

## Rules for changes

- The normal screens must read only what `project` returns, so that unrevealed facts never reach the player.
- Do not use `Math.random`, the clock or locale-dependent ordering in game logic. Draw from a purpose-specific stream in `src/core/rng.ts`.
- Raise `GENERATOR_VERSION` in `src/core/version.ts` when the same seed would no longer produce the same world, for example after changing rules, dictionaries or the order of random draws. Saves from another version are refused.
- Import local modules with their `.ts` extension and use only erasable TypeScript syntax, so that Node.js can run the files without a build.
- Do not add runtime dependencies, external assets, or calls to external APIs or language models.
- Keep built URLs relative, so that `dist/` can be served from any path.
- `src/worker/service.ts` must not import anything at run time. Keep `sw.js` at its address and its messages stable, because pages of older builds talk to newer workers.
- The service worker runs only in the built site. After changing it, check installing, playing offline and both kinds of update (same and raised `GENERATOR_VERSION`) in a browser.
- Do not add finished worlds, quests, endings or per-seed branches. Add types, rules and vocabulary.
- Generation may fail. It must then stop and report the reasons. Never lower the quality threshold or swap in another seed.
- The laboratory edits a copy of the session. It must never change the real save.
