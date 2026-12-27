// How wishes, captivity, illness and beasts are spread over worlds.

import assert from "node:assert/strict";
import { test } from "node:test";
import { makeEnemy } from "../src/combat/enemies.ts";
import { concerns, eq, evaluate } from "../src/core/expr.ts";
import {
  applyOp,
  asCreature,
  asItem,
  asPerson,
  asRoute,
  feels,
  ofKind,
} from "../src/core/state.ts";
import { GEAR, GEAR_MIX, SPOILS } from "../src/data/semantics.ts";
import { eventBeasts } from "../src/generation/beasts.ts";
import { carelessFight } from "../src/generation/ordeal.ts";
import { appeal, witnesses } from "../src/generation/wishes.ts";
import { nameOf } from "../src/language/describe.ts";
import { epilogue } from "../src/simulation/epilogue.ts";
import { project } from "../src/simulation/project.ts";
import { start } from "../src/simulation/session.ts";
import type { Change, Definition } from "../src/types.ts";
import { present, world } from "./helpers.ts";

const SAMPLE = [2, 6, 9, 13, 14, 23, 34, 42, 58, 72];
const mainOf = (d: Definition) =>
  present(d.endings.find((e) => e.type === "own"));

test("a rare wish outweighs a common one, but not one that is far more pressing", () => {
  const of = (kind: "lifeline" | "avenge", importance: number) =>
    appeal({ kind, importance });
  assert.ok(of("avenge", 50) > of("lifeline", 50));
  assert.ok(of("lifeline", 90) > of("avenge", 50));
});

test("the main goal is a wish of the hero, and the opening and the subtitle speak of it", () => {
  for (const d of SAMPLE.map(world)) {
    const S = d.initial,
      goal = mainOf(d).goals[0],
      wish = present(
        asPerson(S, d.hero).values.find((v) => v.id === goal.valueId),
      );
    const subject = wish.kind === "truth" ? wish.reasons[0].who : wish.about;
    assert.ok(d.subtitle.startsWith(nameOf(S, subject)), d.subtitle);
    const v = project(start(d, 1), d);
    assert.ok(v.mode === "field" && v.pending && "intro" in v.pending);
    const intro = present(v.pending.intro);
    // Revenge is named after the dead, and everything else after what it is about.
    const named = ["truth", "avenge"].includes(wish.kind)
      ? present(wish.reasons[0].who)
      : wish.about;
    assert.ok(present(v.objective).includes(nameOf(S, named)), d.subtitle);
    if (wish.kind !== "truth") assert.ok(intro.includes(nameOf(S, subject)));
  }
});

test("captivity is an obstacle once at most, and never beside another captive", () => {
  for (const d of SAMPLE.map(world)) {
    const taken = d.past.filter((h) => h.kind === "confine");
    // Whoever is taken out of the hero's way is their own victim in the record.
    if (taken.some((h) => h.victim === h.target)) assert.equal(taken.length, 1);
  }
});

test("the standstill of one facility makes at most one person ill", () => {
  for (const d of SAMPLE.map(world)) {
    const lifelines = ofKind(d.initial, "person").flatMap(
      (p) => asPerson(d.initial, p).lifeline ?? [],
    );
    assert.equal(new Set(lifelines).size, lifelines.length);
  }
});

test("no story consists of a single ending that one step fulfils", () => {
  for (const d of SAMPLE.map(world))
    assert.ok(
      d.endings.length > 1 || d.endings[0].plans.every((p) => p.length > 1),
    );
});

test("ways round a closed road start out hidden, and a misled accuser never knows better", () => {
  for (const d of SAMPLE.map(world)) {
    const S = d.initial;
    for (const r of ofKind(S, "route"))
      if (asRoute(S, r).bypass) assert.equal(S.ents[r].props.hidden, true);
    for (const p of ofKind(S, "person")) {
      const { suspects } = asPerson(S, p);
      if (suspects) assert.ok(!witnesses(S, suspects.info).includes(p));
    }
  }
});

test("a beast of the past is stronger than the road, yet within reach of the first deck", () => {
  const ROUNDS = 24;
  let beasts = 0;
  for (const d of SAMPLE.map(world)) {
    const S = d.initial,
      mean = (c: string) => {
        const l = Array.from({ length: ROUNDS }, (_, i) =>
          carelessFight(d, c, 100 + i),
        );
        return {
          won: l.filter((x) => x.won).length / ROUNDS,
          spared: l.reduce((n, x) => n + x.spared, 0) / ROUNDS,
        };
      };
    const road = ofKind(S, "creature").filter((c) => !asCreature(S, c).plight);
    for (const c of eventBeasts(S)) {
      beasts++;
      assert.ok(
        road.every((x) => asCreature(S, x).danger < asCreature(S, c).danger),
      );
      const { won, spared } = mean(c);
      assert.ok(won >= 0.25, `world ${d.worldSeed}: ${won}`);
      const usual = road.map((x) => mean(x).spared);
      assert.ok(spared < usual.reduce((a, b) => a + b, 0) / usual.length);
      // Nothing that the hero gains on the way changes the beast.
      const s = start(d, 1);
      s.deck.push(...structuredClone(s.deck));
      assert.deepEqual(makeEnemy(d, s.S, c), makeEnemy(d, S, c));
    }
  }
  assert.ok(beasts >= 5);
});

test("a condition concerns only the facts that it names", () => {
  const healed = eq("pe1", "ailing", false);
  assert.ok(concerns(healed, "pe1.ailing"));
  assert.ok(!concerns(healed, "pe1.treated"));
  assert.ok(!concerns(healed, "feels:pe1>pe2"));
  assert.ok(
    concerns(["not", ["rel", "confinedIn", "pe1", "*"]], "confinedIn:pe1>fc1"),
  );
  assert.ok(!concerns(["rel", "ownedBy", "it1", "pe1"], "ownedBy:it1>pe2"));
});

test("the epilogue does not call a wish fulfilled when only feelings changed", () => {
  let checked = 0;
  for (const d of SAMPLE.map(world)) {
    const S = d.initial;
    for (const p of ofKind(S, "person")) {
      if (p === d.hero || !S.ents[p].props.alive || S.ents[p].props.missing)
        continue;
      const wish = asPerson(S, p).values.find(
        (v) =>
          v.kind === "loved" && v.about !== d.hero && evaluate(S, v.desired),
      );
      if (!wish) continue;
      const tell = (key: string) => {
        const s = start(d, 1);
        s.over = { ending: s.endings[0].id };
        s.seen.push(p);
        const before = feels(s.S, wish.about, d.hero);
        applyOp(
          s.S,
          { op: "feel", from: wish.about, to: d.hero, delta: 5 },
          [],
        );
        s.history.push({
          id: "test",
          kind: "thanks",
          actor: d.hero,
          target: wish.about,
          diff: [{ key, before, after: before + 5 }],
          causedBy: [],
          enabledBy: [],
          motiveIds: [],
        } as unknown as Change);
        return present(epilogue(s, d).people.find((x) => x.id === p)).text;
      };
      assert.doesNotMatch(
        tell(`feels:${wish.about}>${d.hero}`),
        /願いは叶って/,
      );
      assert.match(tell(`${wish.about}.ailing`), /願いは叶って/);
      checked++;
    }
  }
  assert.ok(checked >= 5);
});

test("stolen papers are told apart by a proper phrase", () => {
  const names = SAMPLE.flatMap((w) =>
    ofKind(world(w).initial, "item")
      .filter((i) => asItem(world(w).initial, i).role === "spoil")
      .map((i) => nameOf(world(w).initial, i)),
  );
  assert.ok(new Set(names).size > 1);
  for (const n of names)
    assert.match(n, new RegExp(`^(.+の)?古い(${SPOILS.join("|")})$`));
});

test("gear varies in words, but not in how many pieces serve each purpose", () => {
  const nouns = new Set<string>();
  for (const { initial: S } of SAMPLE.map(world)) {
    const gear = ofKind(S, "item")
      .map((i) => asItem(S, i))
      .filter((e) => e.role === "gear");
    assert.equal(new Set(gear.map((e) => e.noun)).size, gear.length);
    for (const [lean, most] of Object.entries(GEAR_MIX))
      assert.ok(gear.filter((e) => e.lean === lean).length <= most);
    for (const e of gear) {
      nouns.add(present(e.noun));
      // "錫製の短剣" would name a material instead of a place.
      assert.doesNotMatch(present(e.name), /^.製の/);
    }
  }
  assert.ok(nouns.size > GEAR.length / 2);
});
