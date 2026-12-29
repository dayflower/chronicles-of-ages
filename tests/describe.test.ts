// Wording of endings, which speak from the hero's side.

import assert from "node:assert/strict";
import { test } from "node:test";
import { applyOp } from "../src/core/state.ts";
import { endingText } from "../src/language/describe.ts";
import { project } from "../src/simulation/project.ts";
import { start } from "../src/simulation/session.ts";
import type { Ending, ValueKind } from "../src/types.ts";
import { fixture, present, world } from "./helpers.ts";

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
  assert.equal(text(goal("office", "cell", "hero")), "cellの座を取り戻す");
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

test("an office is kept only by somebody who never lost it", () => {
  const { S, def } = fixture();
  const lost = goal("office", "cell", "mason"),
    text = (...goals: Ending["goals"]) => endingText(S, def, { goals });
  lost.desired = ["const", false];
  assert.equal(text(lost), "cellの座をmasonの手に取り戻す");
  const cure = goal("loved", "jailer", "hero");
  assert.equal(
    text(cure, lost),
    "jailerを病から救って、cellの座をmasonの手に取り戻す",
  );
  assert.equal(
    text(cure, goal("office", "cell", "mason")),
    "jailerを病から救って、cellの座をmasonに保つ",
  );
});

test("the title of an ending does not change once the office is regained", () => {
  const d = world(2),
    s = start(d, 1),
    e = present(s.endings.find((x) => x.type === "own")),
    { about } = e.goals[0],
    before = endingText(s.S, d, e);
  assert.match(before, /の座を取り戻す$/);
  const v = project(s, d);
  assert.ok(v.mode === "field");
  assert.equal(v.objective, before);
  assert.ok(v.wishes.some((w) => w.text === before));
  applyOp(s.S, { op: "move", type: "heldBy", from: about, to: d.hero }, []);
  assert.equal(endingText(s.S, d, e), before);
});
