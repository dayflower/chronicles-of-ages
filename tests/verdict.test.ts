// Keeping the promise to see a deed punished: the punishment, the report and the ending.

import assert from "node:assert/strict";
import { test } from "node:test";
import { pledges } from "../src/core/guilt.ts";
import { newBudget, solve } from "../src/core/regress.ts";
import {
  asPerson,
  ent,
  feels,
  has,
  isFree,
  ofKind,
  one,
  placeOf,
  prop,
} from "../src/core/state.ts";
import { situations } from "../src/simulation/actions.ts";
import { epilogue } from "../src/simulation/epilogue.ts";
import { project } from "../src/simulation/project.ts";
import type { Session } from "../src/types.ts";
import { must, present } from "./helpers.ts";
import {
  act,
  apply,
  type Case,
  choices,
  ending,
  exposed,
  find,
  goTo,
  kinds,
  meet,
  promised,
  punish,
} from "./wronged.ts";

const view = (s: Session, c: Case) => {
  const vm = project(s, c.d);
  assert.ok(vm.mode === "field");
  return present(vm.endings.find((e) => e.id === ending(s).id));
};

test("a promise opens an ending that can always be reached", () => {
  for (const [deadly, cell] of [
    [true, true],
    [true, false],
    [false, true],
  ] as const) {
    const c = find(deadly, cell),
      s = promised(c, -10),
      e = ending(s);
    assert.ok(e.discovered && !e.satisfied && !e.lost);
    assert.equal(e.finalAction.place, placeOf(s.S, c.victim));
    assert.match(view(s, c).title, /との約束を守り、.*に罪を償わせる/);
    // The fixtures carry the hero past blocked roads, so judge from where the story began.
    apply(s, {
      op: "move",
      type: "at",
      from: c.d.hero,
      to: present(placeOf(c.d.initial, c.d.hero)),
    });
    assert.ok(solve(s.S, c.d, e.condition, newBudget()).ok);
  }
});

test("a promise opens its ending however many there are", () => {
  const c = find(true, true),
    s = exposed(c);
  while (s.endings.length < 9)
    s.endings.push({
      ...structuredClone(s.endings[0]),
      id: `en-x${s.endings.length}`,
    });
  assert.ok(ending(act(s, c, "pledge")));
});

test("what can be done to the culprit follows the weight of the deed and the promise", () => {
  const offered = (deadly: boolean, cell: boolean) => {
    const c = find(deadly, cell);
    return [
      ...new Set(choices(meet(c, promised(c, -10)), c).map((a) => a.kind)),
    ].sort();
  };
  assert.deepEqual(offered(true, true), ["confine", "slay"]);
  assert.deepEqual(offered(true, false), ["slay"]);
  const c = find(false, true);
  assert.ok(offered(false, true).includes("confine"));
  assert.ok(
    !choices(meet(c, exposed(c, -10)), c).some((a) => a.kind === "confine"),
    "nobody is locked up without a promise",
  );
});

test("either punishment and the report keep the promise", () => {
  for (const kind of ["confine", "slay"]) {
    const c = find(true, true);
    let s = punish(meet(c, promised(c)), c, kind);
    if (kind === "slay") assert.ok(!prop(s.S, c.by, "alive"));
    else {
      const cell = present(one(s.S, "confinedIn", c.by));
      assert.ok(ent(s.S, cell).cell && prop(s.S, cell, "sealed"));
      assert.equal(one(s.S, "staffs", c.by), null);
    }
    assert.ok(pledges(s.S)[0].done);
    assert.ok(!ending(s).satisfied, "the victim has not heard yet");
    assert.deepEqual(
      view(s, c).leaves.map((x) => x.ok),
      [true, false],
    );
    const trust = feels(s.S, c.victim, c.d.hero);
    s = act(s, c, "redress");
    assert.equal(feels(s.S, c.victim, c.d.hero), Math.min(100, trust + 30));
    assert.equal(pledges(s.S).length, 0);
    assert.ok(ending(s).satisfied && view(s, c).ready);
    const over = must(c.d, s, { type: "finalize", ending: ending(s).id });
    assert.match(epilogue(over, c.d).title, /約束を守り、.*償わせた/);
  }
});

test("a culprit who gets free undoes the punishment, but not a promise already kept", () => {
  const c = find(true, true),
    held = punish(meet(c, promised(c)), c, "confine"),
    told = act(structuredClone(held), c, "redress");
  const free = (s: Session) =>
    apply(s, { op: "unlink", type: "confinedIn", from: c.by, to: "*" });
  free(held);
  assert.ok(!pledges(held.S)[0].done);
  goTo(held, c.d, c.victim);
  assert.ok(!kinds(held, c).includes("redress"));
  free(told);
  assert.ok(view(told, c).leaves.every((x) => x.ok));
});

test("going back on the promise, or the victim making peace, closes the ending", () => {
  const c = find(true, true),
    s = promised(c);
  const back = act(structuredClone(s), c, "withdraw");
  assert.equal(ending(back).lost?.why, "declined");
  assert.ok(view(back, c).lost);
  // Something else reconciles the two; the next act takes note of it.
  apply(s, { op: "feel", from: c.victim, to: c.by, delta: 200 });
  goTo(s, c.d, c.victim);
  const talk = present(
    situations(s, c.d)
      .flatMap((e) => e.actions.map((a) => ({ a, target: e.target })))
      .find(({ a }) => !a.disabled && !a.battle && !a.special),
  );
  let now = must(c.d, s, { type: "open", target: talk.target });
  now = must(c.d, now, { type: "act", action: talk.a.id });
  assert.equal(pledges(now.S).length, 0);
  assert.equal(ending(now).lost?.why, "declined");
});

test("a companion has to be parted from first", () => {
  const c = find(true, true),
    s = meet(c, promised(c));
  assert.ok(isFree(s.S, c.by));
  apply(s, { op: "link", type: "accompanies", from: c.by, to: c.d.hero });
  assert.ok(has(s.S, "accompanies", c.by, c.d.hero));
  const list = choices(s, c);
  assert.ok(list.length && list.every((a) => a.disabled));
});

test("an office over the culprit's group spares the fight", () => {
  const c = find(true, true),
    s = meet(c, promised(c)),
    office = present(ofKind(s.S, "office")[0]),
    o = ent(s.S, office);
  assert.ok(o.kind === "office");
  const group = present(ofKind(s.S, "faction")[0] ?? o.group);
  o.group = group;
  apply(
    s,
    { op: "move", type: "heldBy", from: office, to: c.d.hero },
    { op: "link", type: "memberOf", from: c.by, to: group },
  );
  const a = present(choices(s, c).find((x) => x.means.type === "authority"));
  assert.equal(a.kind, "confine");
  assert.ok(!a.battle);
  let now = must(c.d, s, { type: "open", target: c.by });
  now = must(c.d, now, { type: "act", action: a.id });
  assert.ok(one(now.S, "confinedIn", c.by));
  assert.ok(asPerson(now.S, c.by).props.alive);
});
