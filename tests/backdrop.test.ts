import assert from "node:assert/strict";
import test from "node:test";
import { MEDIA } from "../src/data/semantics.ts";
import { SCENERY, sceneryOf } from "../src/presentation/backdrop.ts";

test("every medium has scenery of its own", () => {
  assert.deepEqual(Object.keys(SCENERY).sort(), MEDIA.map((m) => m.id).sort());
});

test("scenery belongs to a place and is sound", () => {
  for (const { id } of MEDIA) {
    const draw = (world: number, place: string) =>
      JSON.stringify(sceneryOf(world, id, place));
    assert.equal(draw(1, "pl0"), draw(1, "pl0"));
    assert.notEqual(draw(1, "pl0"), draw(1, "pl1"), id);
    assert.notEqual(draw(1, "pl0"), draw(2, "pl0"), id);
    assert.doesNotMatch(draw(1, "pl0"), /NaN|undefined|Infinity/);
  }
});
