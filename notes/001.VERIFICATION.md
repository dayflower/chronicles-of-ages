# Verification record

Measured on 2026-12-24 with generator version 1, Node.js 22.13, Linux, 4 logical CPUs.

## Automated tests

`npm test`: 36 tests, all passing (core 15, world 9, play 11, ui 1).

| Specification §10                                               | Covered by                     |
| --------------------------------------------------------------- | ------------------------------ |
| Causal contrast with its three variants                         | `core.test.ts`                 |
| Reproducibility, play seed isolation, looking has no effect     | `world.test.ts`                |
| Bounded failure with reasons                                    | `world.test.ts`                |
| No presets, traceable ending leaves                             | `world.test.ts`                |
| One world, two choices, two futures                             | `play.test.ts`                 |
| Travel, reactions, one act per person                           | `play.test.ts`                 |
| Atomic trades, death, succession, disgrace                      | `core.test.ts`, `play.test.ts` |
| Opening event, owned means, loss of a source                    | `play.test.ts`                 |
| Forecast, retry, retreat                                        | `play.test.ts`                 |
| Pending interception through JSON, refused saves, chosen ending | `play.test.ts`                 |

`ui.test.ts` drives the real screen code through a small DOM stand-in. It detects crashes and dead ends, not visual problems.

## World seeds 0–99

`npm run stats`, three worker threads. Failures would count in the denominator.

| Measure                               | Result                                                           |
| ------------------------------------- | ---------------------------------------------------------------- |
| Generated                             | 100 / 100                                                        |
| Time per world                        | median 3.1 s, p95 6.0 s, max 8.8 s (target: about 30 s)          |
| Search nodes, mean                    | 4,550                                                            |
| Candidates passing, mean              | 8 of 8, after repairs                                            |
| Quality score, mean                   | 0.83 (threshold 0.5)                                             |
| Shortest plan for the main goal, mean | 1.72 steps                                                       |
| Rejected attempts by stage            | hero 55, endings 44, validate 31, growth 8, opening 4, recheck 2 |

Repetition rate (0 means every value differs):

| Signature               | Rate  |
| ----------------------- | ----- |
| Ending formulas, single | 0.896 |
| Ending sets per world   | 0.14  |
| Dependency graphs       | 0.27  |
| Sets of past causes     | 0.04  |
| Map degree sequences    | 0.16  |
| Opening actions         | 0.02  |
| Status effect sets      | 0.76  |

Single ending formulas and status effect sets repeat often. Variety comes mainly from how they combine with causes and obstacles. A different signature does not by itself prove a different experience.

## Playthrough measurements

A throwaway greedy script (not in the repository) played world seeds 0–27, play seed 7, for at most 260 steps. It reads internal state, so these figures say nothing reliable about how a person plays.

| Measure                      | Result                             | Target                                    |
| ---------------------------- | ---------------------------------- | ----------------------------------------- |
| Reached an ending            | 20 / 28                            | none; dead ends are allowed               |
| Battles won in finished runs | mean 3.0; 5 of 20 runs within 6–12 | 6–12: **not met**                         |
| Turns per battle             | mean 5.8; 65% within 4–7           | 4–7                                       |
| Battles lost                 | 0 of 122                           | none set; **combat is probably too easy** |
| Moves in finished runs       | 1–68                               | none set                                  |

Of the eight unfinished runs, one was trapped with no open road. Worlds 6 and 14 were examined: usable routes were still on offer and the script did not pursue them. The remaining five were not examined individually.

This run also exposed a defect, now fixed: publishing a wrongdoing was offered but failed when the heir to the office was disgraced too. A regression test reproduces it, and the random walks now require every enabled choice to succeed.

## Reading the text

Generated Japanese from several worlds was read by the implementer (an AI model), not by a person. Agents, motives and means could be followed. Phrasing patterns repeat between worlds. Whether players understand the causes remains unmeasured.

## Real browser

Checked in headless Chrome 156 on Linux, at 1280x800, 390x844 and 360x640 (the phone sizes are emulated).

| Check                                                            | Result                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------- |
| Generation in the Web Worker, on the PC above                    | 3.0-3.6 s for world 9                                         |
| Autosave, manual slot, resume after leaving the page (IndexedDB) | works                                                         |
| JSON export; import of a valid file; refusal of a broken one     | works                                                         |
| Seeds in the URL fragment, copying the share URL                 | works                                                         |
| Audio                                                            | the context runs and tones are created; nobody listened to it |
| Ending and epilogue, reached from an imported save               | works                                                         |
| Laboratory, all eight tabs                                       | works                                                         |
| About 7,400 random clicks over worlds 19, 21 and 26              | no exceptions, no horizontal overflow                         |

Defects found and fixed here:

- The page never told the Worker to start, so **no world could be generated**. A test now covers the client.
- The place panel hid the current position on the map.
- Map labels were unreadably small on phones, and names outside the close-up piled up at its edge.
- The end-turn button wrapped onto its own line on phones.
- The laboratory printed `[object Object]`, and its page requested a missing icon.

At 360x640 the battle screen scrolls vertically by 50-90 px. The end-turn button stays visible.

## TypeScript migration

Checked on 2026-12-24 with Node.js 26.15 and Chrome 156 (headless, in a container).

| Check                                                                                 | Result                       |
| ------------------------------------------------------------------------------------- | ---------------------------- |
| Definition, 50-step session and view of seeds 0–17, compared with the JavaScript code | identical                    |
| `npm test`                                                                            | 36 of 36 pass                |
| Built site and dev server: Worker generation, 400 clicks, resume after a reload       | works, no exceptions         |
| Laboratory as its own page and inside the game page                                   | works, stylesheet is applied |
| Built site: a battle screen                                                           | opens, no exceptions         |

The other sections were measured before the migration and were not repeated.

## Not verified

- Safari, Firefox and physical phones, including generation time, touch and sound there.
- Hosting on Sites, including whether share URLs survive.
- Real play time, difficulty, strategic variety and long-session density.
