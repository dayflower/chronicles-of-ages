# 星霜異聞録 — Chronicles of Ages

A single-player browser RPG. One integer seed produces a whole world: its laws, people, grievances, map, cards, enemies, wording, colours and possible endings. Everything runs in the browser with plain HTML, CSS and ES modules. There are no dependencies, no server logic, no external assets and no language model.

The design is specified in [notes/SPEC.md](notes/SPEC.md) (Japanese). What was measured, and what was not, is in [docs/VERIFICATION.md](docs/VERIFICATION.md).

## Run

Requires Node.js 20 or later for the development server and the tests. The game itself needs only a browser that supports ES modules.

```bash
npm start
```

Open <http://localhost:8080/>. Set `PORT` to use another port. Any static file server works, but opening the files through `file://` does not, because browsers block modules there.

- `index.html`: the game
- `debug.html`: the laboratory. It exposes hidden facts, provenance, rejected candidates and NPC reasoning, and edits a copy of the session, never the real save.

Share a starting point with `#v=1&w=<world seed>&p=<play seed>`. Progress is transferred as exported JSON instead.

## Test

```bash
npm test
```

```bash
npm run stats
```

`stats` generates world seeds 0–99 and prints timings, failure stages, usage and repetition rates. For another range, use `node tools/stats.mjs <from> <count> [--json]`.

## Layout

| Path | Responsibility |
| - | - |
| `src/core/` | Random streams, typed state, conditions, physics, regression search. No DOM access |
| `src/data/`, `src/language/` | Semantic dictionary, conjugation, naming, sentence building |
| `src/generation/` | World generation, conflicts, endings, obstacles, validation, scoring |
| `src/simulation/` | Player actions, NPC reactions, session reducer, encounters, epilogue, view projection |
| `src/combat/` | Card and enemy definitions, battle state machine |
| `src/presentation/`, `src/persistence/`, `src/worker/`, `src/debug/` | Screens and sound, saves, background generation, laboratory |

The entry points are `generate(version, worldSeed)`, `start(definition, playSeed)`, `reduce(session, command)` and `project(session, definition)`. The interface reads only what `project` returns, so unrevealed facts do not reach the normal screens.

## Rules for changes

- Do not use `Math.random`, the clock or locale-dependent ordering in game logic. Draw from a purpose-specific stream in `src/core/rng.js`.
- Raise the version in `src/core/version.js` when a change alters generated output. Saves from another version are refused.
- Do not add finished worlds, quests, endings or per-seed branches. Add types, rules and vocabulary.
- Generation may fail. It then stops and reports the reasons; it never lowers the quality threshold or swaps in another seed.

## Limits by design

- Static checks confirm that each ending has a plan from the starting state. They do not guarantee that a playthrough can be won, and choices can close every route.
- NPCs react one step at a time and do not plan ahead.
