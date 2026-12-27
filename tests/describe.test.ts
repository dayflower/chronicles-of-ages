// Wording of endings, which speak from the hero's side.

import assert from "node:assert/strict";
import { test } from "node:test";
import { endingText } from "../src/language/describe.ts";
import type { Ending, ValueKind } from "../src/types.ts";
import { fixture } from "./helpers.ts";

const goal = (
  kind: ValueKind,
  about: string,
  holder: string,
): Ending["goals"][number] => ({
  id: `go:${kind}`,
  valueId: kind,
  desired: ["const", true],
  reasons: [],
  kind,
  about,
  holder,
});

test("an ending does not name the hero like a stranger", () => {
  const { S, def } = fixture();
  const text = (...goals: Ending["goals"]) => endingText(S, def, { goals });
  assert.equal(
    text(goal("loved", "hero", "mason"), goal("peace", "jailer", "mason")),
    "自分の病を治して、masonとjailerを和解させる",
  );
  assert.equal(text(goal("relief", "hero", "hero")), "自分の病を治す");
  assert.equal(text(goal("peace", "hero", "mason")), "masonと和解する");
  assert.equal(text(goal("home", "home", "hero")), "故郷のhomeへ帰る");
  assert.equal(text(goal("office", "cell", "hero")), "cellの座を保つ");
  assert.equal(text(goal("relic", "cell", "hero")), "cellを取り戻す");
});

test("an ending still names other people", () => {
  const { S, def } = fixture();
  const text = (...goals: Ending["goals"]) => endingText(S, def, { goals });
  assert.equal(text(goal("loved", "mason", "hero")), "masonを病から救う");
  assert.equal(text(goal("home", "home", "mason")), "masonを故郷のhomeへ帰す");
  assert.equal(
    text(goal("relic", "cell", "mason")),
    "cellをmasonの手に取り戻す",
  );
});
