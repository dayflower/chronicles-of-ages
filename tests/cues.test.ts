import assert from "node:assert/strict";
import test from "node:test";
import { stream } from "../src/core/rng.ts";
import { MEDIA } from "../src/data/semantics.ts";
import {
  CUE_NAMES,
  type CueWorld,
  cuesOf,
  design,
  kitOf,
  MATERIALS,
  vary,
} from "../src/presentation/cues.ts";
import type { Battle, BattleNote, Definition } from "../src/types.ts";

const world = (worldSeed: number, id: string): CueWorld => ({
  version: 1,
  worldSeed,
  audio: {
    wave: "sine",
    root: 140 + ((worldSeed * 37) % 160),
    scale: [2, 7, 8, 14, 15],
    attack: 0.01,
    release: 0.3,
  },
  frame: { medium: { id } },
});

test("every medium has a material", () => {
  assert.deepEqual(
    Object.keys(MATERIALS).sort(),
    MEDIA.map((m) => m.id).sort(),
  );
});

test("all cues are playable, brief and not too loud in every medium", () => {
  for (const { id } of MEDIA)
    for (let seed = 0; seed < 20; seed++) {
      const kit = kitOf(world(seed, id));
      for (const name of CUE_NAMES)
        for (const weight of [0, 0.5, 9]) {
          const layers = vary(design(kit, name, weight), stream(seed));
          assert.ok(layers.length, name);
          for (const l of layers) {
            for (const n of Object.values(l).flat())
              if (typeof n === "number")
                assert.ok(Number.isFinite(n) && n >= 0);
            // Exponential ramps cannot touch zero.
            assert.ok(l.gain > 0 && l.gain < 0.7 && l.life > 0 && l.hz > 20);
            assert.ok(
              l.at + l.life < (name === "win" || name === "lose" ? 7 : 2.8),
              `${id} ${name}`,
            );
          }
        }
    }
});

test("the same world sounds the same, other worlds do not", () => {
  const sound = (seed: number, id: string) =>
    JSON.stringify(design(kitOf(world(seed, id)), "change"));
  assert.equal(sound(1, "ice"), sound(1, "ice"));
  assert.notEqual(sound(1, "ice"), sound(2, "ice"));
  assert.notEqual(sound(1, "ice"), sound(1, "sea"));
});

const def = {
  statuses: [
    { id: "st0", scope: "foe" },
    { id: "st1", scope: "self" },
  ],
} as Definition;
const battle = (log: BattleNote[], more: Partial<Battle> = {}) => ({
  battle: {
    log,
    hand: [],
    outcome: null,
    hero: { max: 40 },
    foe: { max: 40 },
    ...more,
  } as unknown as Battle,
});
const line = (
  side: "hero" | "foe",
  op: BattleNote["op"],
  more: Partial<BattleNote> = {},
): BattleNote => ({ side, label: "x", op, ...more });
const names = (...args: Parameters<typeof cuesOf>) =>
  cuesOf(...args).map((c) => c.name);
const play = { type: "play", card: "c" } as const,
  endTurn = { type: "endTurn" } as const;

test("a card sounds like its effects, in order", () => {
  const old = [line("hero", "use")];
  const cues = cuesOf(
    def,
    battle(old, { hand: ["c"] }),
    battle(
      [
        ...old,
        line("hero", "use"),
        line("hero", "damage", { n: 4, blocked: 2 }),
        line("hero", "status", { statusId: "st0" }),
        line("hero", "status", { statusId: "st1" }),
      ],
      { hand: ["d"] },
    ),
    play,
    false,
  );
  assert.deepEqual(
    cues.map((c) => c.name),
    ["card", "hit", "parry", "curse", "bless", "draw"],
  );
  assert.equal(cues[1].at, cues[2].at);
  assert.ok(cues[3].at > cues[2].at);
});

test("a turn tells being hurt from holding firm", () => {
  const turn = (n: number, blocked: number) =>
    names(
      def,
      battle([]),
      battle([line("foe", "damage", { n, blocked })]),
      endTurn,
      false,
    );
  assert.deepEqual(turn(5, 0), ["hurt", "deal"]);
  assert.deepEqual(turn(0, 5), ["parry", "deal"]);
  assert.deepEqual(turn(0, 0), ["deal"]);
});

test("new lines are found in a full log", () => {
  const old = Array.from({ length: 40 }, (_, i) =>
      line("hero", "heal", { n: i }),
    ),
    now = [...old, line("hero", "use"), line("hero", "block")].slice(-40);
  assert.deepEqual(
    names(def, battle(old, { hand: ["c"] }), battle(now), play, false),
    ["card", "block"],
  );
});

test("the end of a battle comes last", () => {
  const cues = names(
    def,
    battle([]),
    battle(
      Array.from({ length: 12 }, () => line("hero", "damage", { n: 1 })),
      { outcome: "won" },
    ),
    play,
    false,
  );
  assert.equal(cues.at(-1), "win");
  assert.ok(cues.length <= 9);
});
