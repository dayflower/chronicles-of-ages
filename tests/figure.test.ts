import assert from "node:assert/strict";
import test from "node:test";
import {
  BEAST_MOVES,
  MEDIA,
  SAPIENTS,
  SPECIAL_MOVES,
} from "../src/data/semantics.ts";
import { generateAvatar } from "../src/presentation/avatar/index.ts";
import { CREATURES, recipeOf } from "../src/presentation/figure.ts";

const look = (id: string, sapient: string | null, noun: string | null = null) =>
  ({ id, sapient, gender: sapient ? "none" : null, noun }) as const;

test("every people has a silhouette, and it is reproducible", () => {
  for (const { id } of SAPIENTS)
    for (let world = 0; world < 40; world++) {
      const recipe = recipeOf(world, look("pe1", id));
      assert.ok(recipe, id);
      assert.deepEqual(recipe, recipeOf(world, look("pe1", id)));
      assert.ok(generateAvatar(recipe).paths.length, id);
    }
});
test("a minority of constructs look human", () => {
  const kinds = Array.from(
    { length: 200 },
    (_, i) => recipeOf(i, look("pe1", "construct"))?.kind,
  );
  const androids = kinds.filter((k) => k === "human").length;
  assert.ok(androids > 20 && androids < 80, String(androids));
  assert.equal(kinds.filter((k) => k === "robot").length, 200 - androids);
});
test("beastfolk of one world share a species but not a face", () => {
  const [a, b] = ["pe1", "pe2"].map((id) => recipeOf(3, look(id, "beastfolk")));
  assert.equal(a?.type, b?.type);
  assert.notEqual(a?.seed, b?.seed);
});
test("every creature of the dictionary has a silhouette, and no other word does", () => {
  const nouns = MEDIA.flatMap((m) => m.beasts);
  assert.deepEqual(Object.keys(CREATURES).sort(), [...nouns].sort());
  for (const noun of nouns)
    for (let world = 0; world < 20; world++) {
      const recipe = recipeOf(world, look("cr1", null, noun));
      assert.ok(recipe && generateAvatar(recipe).paths.length, noun);
    }
  assert.equal(recipeOf(1, look("cr1", null, "大鰻")), null);
});
test("a creature without a body has moves of its own", () => {
  assert.ok(MEDIA.some((m) => m.beasts.includes("鬼火")));
  for (const [noun, moves] of Object.entries(SPECIAL_MOVES)) {
    assert.ok(MEDIA.some((m) => m.beasts.includes(noun)));
    assert.equal(moves.length, 4, "enemies have at most four moves");
    assert.ok(!moves.some((m) => BEAST_MOVES.includes(m)));
  }
});
