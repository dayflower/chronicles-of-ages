// The last lines of the opening, in which the hero sets out.

import assert from "node:assert/strict";
import { test } from "node:test";
import { asPerson } from "../src/core/state.ts";
import { goalText, nameOf } from "../src/language/describe.ts";
import { resolveText } from "../src/simulation/resolve.ts";
import { start } from "../src/simulation/session.ts";
import type { Definition } from "../src/types.ts";
import { present, world } from "./helpers.ts";

const wishOf = (d: Definition) => {
  const id = d.endings.find((e) => e.type === "own")?.goals[0].valueId;
  return present(asPerson(d.initial, d.hero).values.find((v) => v.id === id));
};
const SAMPLE = [0, 1, 2, 3, 4, 7, 8, 13, 15, 16, 19, 22, 24, 26, 27, 105].map(
  world,
);

test("the hero sets out in words of their own for each kind of wish, naming the goal", () => {
  const patterns = new Map<string, Set<string>>();
  for (const d of SAMPLE) {
    const s = start(d, 1),
      v = wishOf(d),
      goal = goalText(s.S, d, v, null),
      text = resolveText(s, d, v);
    assert.match(text, /。$/);
    assert.doesNotMatch(text, /undefined|null|手立て/);
    // A lost office is regained, though the goal elsewhere speaks of keeping it.
    assert.ok(text.includes(v.kind === "office" ? nameOf(s.S, v.about) : goal));
    const pattern = text.replaceAll(goal, "◇");
    for (const [kind, known] of patterns)
      if (kind !== v.kind) assert.ok(!known.has(pattern), pattern);
    patterns.set(v.kind, (patterns.get(v.kind) ?? new Set()).add(pattern));
  }
  assert.ok(patterns.size >= 10);
});

test("a beast that ravages the facility is named first", () => {
  const d = world(15),
    s = start(d, 1);
  assert.match(resolveText(s, d, wishOf(d)), /まず.+をどうにかしなければ/);
  // Nothing is said of a beast the hero does not know of.
  assert.doesNotMatch(
    resolveText({ ...s, seen: [] }, d, wishOf(d)),
    /どうにかしなければ/,
  );
});
