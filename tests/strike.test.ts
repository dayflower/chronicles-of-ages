import assert from "node:assert/strict";
import test from "node:test";
import { MEDIA } from "../src/data/semantics.ts";
import { FORMS_OF, strikeOf } from "../src/presentation/strike.ts";

test("a blow belongs to its world", () => {
  assert.deepEqual(Object.keys(FORMS_OF).sort(), MEDIA.map((m) => m.id).sort());
  for (const { id } of MEDIA) {
    const seen = new Set<string>();
    for (let w = 0; w < 20; w++) {
      const s = strikeOf(1, w, id);
      assert.deepEqual(s, strikeOf(1, w, id));
      assert.ok(FORMS_OF[id].includes(s.form));
      assert.match(s.d, /^M/);
      assert.doesNotMatch(s.d, /NaN|undefined|Infinity/);
      assert.notEqual(s.colors.hero, s.colors.foe);
      seen.add(s.d);
    }
    assert.equal(seen.size, 20, id);
  }
});
