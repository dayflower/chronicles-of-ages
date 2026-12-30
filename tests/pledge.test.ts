// Somebody wronged wants a public deed punished, and the hero may promise to see to it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/core/expr.ts";
import { motiveOf, penalties, pledges } from "../src/core/guilt.ts";
import {
  asPerson,
  ent,
  feels,
  ofKind,
  one,
  placeOf,
  prop,
} from "../src/core/state.ts";
import { parseSave, toSave } from "../src/persistence/storage.ts";
import { situations } from "../src/simulation/actions.ts";
import { project } from "../src/simulation/project.ts";
import { bestReaction } from "../src/simulation/reactions.ts";
import { must, present } from "./helpers.ts";
import {
  act,
  actions,
  apply,
  CASES,
  exposed,
  find,
  goTo,
  informed,
  jailed,
  kinds,
  wishes,
} from "./wronged.ts";

test("a death is always resented enough to want it punished, a theft only on top of ill will", () => {
  const death = find(true, true),
    theft = find(false, true);
  assert.equal(wishes(exposed(death), death).length, 1);
  assert.equal(wishes(exposed(theft), theft).length, 0);
  assert.equal(wishes(exposed(theft, -10), theft).length, 1);
});

test("a culprit who spoke of their own accord is not asked to be punished", () => {
  const c = find(false, true),
    s = informed(c);
  // Hated as much as the wish takes, so that only the confession can keep it away.
  apply(
    s,
    { op: "feel", from: c.victim, to: c.by, delta: -90 },
    { op: "feel", from: c.d.hero, to: c.by, delta: 200 },
    { op: "feel", from: c.by, to: c.d.hero, delta: 200 },
  );
  asPerson(s.S, c.d.hero).values.push({
    id: "va-test",
    kind: "truth",
    desired: ["eq", ["prop", c.info, "public"], ["const", true]],
    importance: 60,
    reasons: [{ type: "justice", who: c.by }],
    about: c.info,
  });
  apply(s, {
    op: "reveal",
    id: present(motiveOf(s.S, c.info)),
    discovered: true,
  });
  goTo(s, c.d, c.by);
  const a = present(
    situations(s, c.d)
      .filter((e) => e.target === c.by)
      .flatMap((e) => e.actions)
      .find((x) => x.kind === "atone" && x.target === c.info),
  );
  assert.ok(!a.disabled, a.disabled);
  const open = must(c.d, s, { type: "open", target: c.by }),
    after = must(c.d, open, { type: "act", action: a.id });
  assert.ok(prop(after.S, c.info, "atoned"));
  assert.equal(wishes(after, c).length, 0);
});

test("what a deed can be punished with depends on its weight and on whether there is a cell", () => {
  const open = find(true, false).d.initial,
    closed = find(true, true).d.initial;
  assert.deepEqual(penalties(open, true), ["slay"]);
  assert.deepEqual(penalties(open, false), []);
  assert.deepEqual(penalties(closed, true), ["confine", "slay"]);
  assert.deepEqual(penalties(closed, false), ["confine"]);
  const theft = present(CASES.find((c) => !c.deadly && !jailed(c)));
  assert.equal(wishes(exposed(theft, -60), theft).length, 0);
});

test("either punishment fulfils the wish", () => {
  const c = find(true, true),
    s = exposed(c),
    [{ v }] = wishes(s, c),
    cell = present(ofKind(s.S, "facility").find((f) => ent(s.S, f).cell));
  const dead = structuredClone(s),
    held = structuredClone(s);
  apply(dead, { op: "set", id: c.by, key: "alive", value: false });
  apply(held, { op: "link", type: "confinedIn", from: c.by, to: cell });
  assert.ok(evaluate(dead.S, v.desired) && evaluate(held.S, v.desired));
});

test("the hero can promise, go back on it once, and not promise again", () => {
  const c = find(true, true);
  let s = exposed(c);
  goTo(s, c.d, c.victim);
  const trust = feels(s.S, c.victim, c.d.hero);
  assert.ok(kinds(s, c).includes("pledge"));
  assert.ok(!kinds(s, c).includes("withdraw"));
  s = act(s, c, "pledge");
  assert.equal(pledges(s.S).length, 1);
  assert.equal(feels(s.S, c.victim, c.d.hero), Math.min(100, trust + 15));
  const shown = project(s, c.d);
  assert.ok(shown.mode === "field");
  assert.match(present(shown.objective), /との約束を守り、.*に罪を償わせる/);
  assert.deepEqual(kinds(s, c), ["withdraw"]);
  const kept = feels(s.S, c.victim, c.d.hero);
  s = act(s, c, "withdraw");
  assert.equal(feels(s.S, c.victim, c.d.hero), kept - 40);
  assert.equal(pledges(s.S).length, 0);
  assert.equal(wishes(s, c).length, 1);
  apply(s, { op: "feel", from: c.victim, to: c.d.hero, delta: 100 });
  assert.ok(!kinds(s, c).includes("pledge"));
});

test("talking the victim out of it takes trust or skill, and ends the wish", () => {
  const c = find(true, true);
  const s = exposed(c),
    hero = asPerson(s.S, c.d.hero);
  hero.caps = hero.caps.filter((x) => x.op !== "debate");
  goTo(s, c.d, c.victim);
  apply(s, {
    op: "feel",
    from: c.victim,
    to: c.d.hero,
    delta: -feels(s.S, c.victim, c.d.hero),
  });
  // What cannot be done may be left out where there is much to do.
  const a = actions(s, c).find((x) => x.kind === "dissuade");
  assert.ok(!a || a.disabled);
  apply(s, { op: "feel", from: c.victim, to: c.d.hero, delta: 45 });
  const after = act(s, c, "dissuade");
  assert.equal(wishes(after, c).length, 0);
  assert.equal(feels(after.S, c.victim, c.by), -20);
  assert.ok(
    !after.S.ents[c.victim].values?.some((v) => v.id === `va-r${c.info}`),
  );
});

test("the victim leaves it to the hero, however fierce they are", () => {
  const c = find(true, true),
    s = exposed(c),
    e = asPerson(s.S, c.victim);
  e.drives = { ...e.drives, aggression: 1, empathy: 0 };
  e.values = e.values.filter((v) => v.kind === "justice");
  apply(
    s,
    { op: "feel", from: c.victim, to: c.by, delta: -200 },
    {
      op: "move",
      type: "at",
      from: c.by,
      to: present(placeOf(s.S, c.victim)),
    },
  );
  assert.equal(bestReaction(s.S, c.d, c.victim), null);
  assert.equal(one(s.S, "confinedIn", c.by), null);
});

test("the wish stays unseen until the hero meets the victim, and survives a save", () => {
  const c = find(true, true),
    s = exposed(c);
  s.seen = s.seen.filter((x) => x !== c.victim);
  const away = present(
    ofKind(s.S, "place").find((x) => x !== placeOf(s.S, c.victim)),
  );
  apply(s, { op: "move", type: "at", from: c.d.hero, to: away });
  const bare = structuredClone(s);
  asPerson(bare.S, c.victim).values = asPerson(bare.S, c.victim).values.filter(
    (v) => v.kind !== "justice",
  );
  assert.deepEqual(project(s, c.d), project(bare, c.d));
  const promised = act(s, c, "pledge"),
    loaded = parseSave(JSON.stringify(toSave(c.d, promised))).session;
  assert.deepEqual(pledges(loaded.S), pledges(promised.S));
  assert.deepEqual(project(loaded, c.d), project(promised, c.d));
});
