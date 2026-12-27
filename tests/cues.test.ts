import assert from "node:assert/strict";
import test from "node:test";
import { stream } from "../src/core/rng.ts";
import { MEDIA } from "../src/data/semantics.ts";
import {
  CUE_NAMES,
  type CueWorld,
  cuesOf,
  DISCARD,
  design,
  kitOf,
  sceneOf,
  vary,
} from "../src/presentation/cues.ts";
import { endIsNext } from "../src/presentation/views.ts";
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
            assert.ok(l.gain > 0 && l.gain < 0.6 && l.life > 0 && l.to > 0);
            if (l.kind === "beep") assert.ok(l.to > 35 && l.hz < 6000, name);
            assert.ok(
              l.at + l.hold + l.life <
                (name === "win" || name === "lose" ? 5 : 0.9),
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

test("the enemy acts before the new turn is drawn, and the hero after it", () => {
  const after = battle([
    line("foe", "burn", { n: 2 }),
    line("foe", "damage", { n: 5 }),
    line("foe", "damage", { n: 3 }),
    line("hero", "block", { n: 4 }),
  ]).battle;
  const s = sceneOf(def, battle([]).battle, after, endTurn);
  const at = (op: string) =>
    s.beats.filter((b) => b.event?.op === op).map((b) => b.at);
  assert.ok(s.call && s.call.at > at("burn")[0]);
  assert.ok(at("damage")[0] > s.call.at);
  assert.ok(Math.max(...at("damage")) < s.turn);
  assert.ok(at("block")[0] > s.turn);
  assert.equal(s.fall, null);
  assert.ok(s.turn < 2, "nobody waits long");
});

test("a card does not hold the screen unless it ends the battle", () => {
  const scene = (outcome: Battle["outcome"]) =>
    sceneOf(
      def,
      battle([]).battle,
      battle([line("hero", "use"), line("hero", "damage", { n: 9 })], {
        outcome,
      }).battle,
      play,
    );
  assert.equal(scene(null).turn, 0);
  const won = scene("won"),
    hit = won.beats.find((b) => b.event?.op === "damage");
  assert.ok(hit && won.fall && won.fall > hit.at && won.turn > won.fall);
  assert.equal(
    won.beats.find((b) => b.cues.some((c) => c.name === "win"))?.at,
    won.turn,
    "the cue of victory comes with the dialog",
  );
});

test("a new draw pile is shown before the cards that come from it", () => {
  const before = battle([], {
      rng: 1,
      draw: ["a", "b"],
      hand: ["c"],
      discard: ["d", "e"],
    }).battle,
    hand = ["b", "d", "a"],
    turn = sceneOf(def, before, battle([], { rng: 2, hand }).battle, endTurn);
  assert.ok(turn.reshuffle && turn.reshuffle.at > turn.turn);
  assert.deepEqual(turn.reshuffle.early, ["a", "b"]);
  assert.equal(turn.reshuffle.cards, 3, "the old hand goes back as well");
  assert.deepEqual(
    turn.beats.flatMap((b) => b.cues.map((c) => c.name)),
    ["discard", "deal", "shuffle", "draw"],
  );
  assert.ok(turn.turn >= DISCARD, "the old hand is gone before the new one");
  const card = (more: Partial<Battle>) =>
    sceneOf(
      def,
      before,
      battle([line("hero", "use")], { hand, ...more }).battle,
      play,
    );
  const drawn = card({ rng: 2 });
  assert.ok(drawn.reshuffle && drawn.reshuffle.at < drawn.gather);
  assert.equal(drawn.reshuffle.cards, 2);
  assert.equal(drawn.turn, 0, "the player may go on");
  assert.equal(card({ rng: 1 }).reshuffle, null);
  assert.equal(card({ rng: 2, outcome: "won" }).reshuffle, null);
});

test("ending the turn stands out only when it is the natural next step", () => {
  const card = { ok: true },
    dead = { ok: false };
  assert.equal(endIsNext({ hand: [dead, card] }), false);
  assert.equal(endIsNext({ hand: [dead] }), true);
  assert.equal(endIsNext({ hand: [] }), true);
  assert.equal(endIsNext({ hand: [card], intent: { foeFalls: true } }), true);
});
