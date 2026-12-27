// Goals that do not restore a lost state: the truth about a death or loss, and making up after a false blame.

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/core/expr.ts";
import { applyOp, feels, one, siteOfPlace } from "../src/core/state.ts";
import { soughtBy, witnesses } from "../src/generation/wishes.ts";
import { project } from "../src/simulation/project.ts";
import { refreshEndings, start } from "../src/simulation/session.ts";
import type {
  Command,
  Definition,
  Info,
  Person,
  Session,
  ValueKind,
} from "../src/types.ts";
import { actionsOf, must, present, world } from "./helpers.ts";

const mainOf = (d: Definition) =>
  present(d.endings.find((e) => e.type === "own"));
// The first world whose main goal is of a kind, so that the tests outlive changes to generation.
const worlds = Array.from({ length: 30 }, (_, i) => i + 3);
const find = (kind: ValueKind) =>
  world(present(worlds.find((w) => mainOf(world(w)).goals[0].kind === kind)));

// Puts the hero in front of somebody who is free to talk.
function meet(d: Definition, q: string): Session {
  const s = start(d, 1);
  s.pending = null;
  if (one(s.S, "confinedIn", q))
    applyOp(s.S, { op: "unlink", type: "confinedIn", from: q, to: "*" }, []);
  const to = siteOfPlace(s.S, q) as string;
  applyOp(s.S, { op: "move", type: "at", from: d.hero, to }, []);
  return s;
}
function deals(d: Definition, s: Session, q: string) {
  const open = must(d, s, { type: "open", target: q } as Command),
    v = project(open, d),
    p = v.mode === "field" ? v.pending : null;
  assert.ok(p?.type === "person" || p?.type === "event");
  return { open, list: actionsOf(p) };
}

test("somebody blamed for another's deed is forgiven once the truth is told", () => {
  const d = find("peace"),
    e = mainOf(d),
    q = e.goals[0].about,
    { who, info } = present((d.initial.ents[q] as Person).suspects);
  assert.equal(who, d.hero);
  const h = present(
    d.past.find((x) => x.id === (d.initial.ents[info] as Info).change),
  );
  assert.equal(h.victim, q);
  assert.notEqual(h.actor, d.hero, "the blame is a mistake");
  assert.ok(feels(d.initial, q, d.hero) < 0);
  assert.ok(!witnesses(d.initial, info).includes(q), "the accuser is misled");
  assert.ok(witnesses(d.initial, info).length, "somebody knows better");

  // Before the truth is known, only the accuser's terms are on offer, at a stated price.
  const before = meet(d, q);
  assert.ok(!deals(d, before, q).list.some((a) => /疑いを解く/.test(a.label)));
  const s = meet(d, q);
  applyOp(s.S, { op: "reveal", id: info, discovered: true }, []);
  const { open, list } = deals(d, s, q);
  const told = present(list.find((a) => /疑いを解く/.test(a.label)));
  assert.ok(!told.disabled);
  const after = must(d, open, { type: "act", action: told.id });
  assert.ok(feels(after.S, q, d.hero) >= 20);
  assert.ok(evaluate(after.S, e.condition));
  assert.ok(after.endings.find((x) => x.id === e.id)?.satisfied);
});

test("the truth about a hidden deed can be brought into the open", () => {
  const d = find("truth"),
    e = mainOf(d),
    info = e.goals[0].about,
    culprit = present((d.initial.ents[info] as Info).disgraces);
  assert.notEqual(culprit, d.hero);
  const q = present(
    Object.values(d.initial.ents).find(
      (x) =>
        x.kind === "person" &&
        x.props.alive &&
        x.id !== d.hero &&
        x.id !== culprit,
    ),
  ).id;
  const s = meet(d, q);
  applyOp(
    s.S,
    { op: "reveal", id: info, discovered: true, evidence: true },
    [],
  );
  const { open, list } = deals(d, s, q);
  const publish = present(list.find((a) => /公にする/.test(a.label)));
  const after = must(d, open, { type: "act", action: publish.id });
  assert.ok(evaluate(after.S, e.condition));
});

test("an open question is a known goal, but its answer is not", () => {
  for (const kind of ["truth", "peace"] as const) {
    const d = find(kind),
      s = start(d, 1);
    refreshEndings(s, d, null);
    const e = mainOf(d);
    assert.ok(s.endings.find((x) => x.id === e.id)?.discovered);
    const text = JSON.stringify(project(s, d));
    assert.ok(!text.includes('"suspects"'));
    for (const i of soughtBy(d.initial, d.hero)) {
      const n = s.S.ents[i];
      assert.ok(!n.props.discovered);
      assert.ok(witnesses(d.initial, i).some((p) => p !== d.hero));
    }
  }
});
