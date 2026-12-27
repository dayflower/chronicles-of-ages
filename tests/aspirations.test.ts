// Goals for something nobody has lost: an office, an item, a facility that has never run.

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/core/expr.ts";
import { settle, successors } from "../src/core/physics.ts";
import { applyOp, feels, one, siteOfPlace, to } from "../src/core/state.ts";
import { goalText } from "../src/language/describe.ts";
import { neverRan, situations, voices } from "../src/simulation/actions.ts";
import { project } from "../src/simulation/project.ts";
import { start } from "../src/simulation/session.ts";
import type {
  Action,
  Command,
  Definition,
  Facility,
  Op,
  Person,
  Session,
  ValueKind,
} from "../src/types.ts";
import { actionsOf, must, present, world } from "./helpers.ts";

const KINDS: ValueKind[] = ["seat", "prize", "founding"];
const mainOf = (d: Definition) =>
  present(d.endings.find((e) => e.type === "own"));
// The first world whose main goal is of a kind, so that the tests outlive changes to generation.
const worlds = Array.from({ length: 30 }, (_, i) => i + 3);
const find = (kind: ValueKind) =>
  world(present(worlds.find((w) => mainOf(world(w)).goals[0].kind === kind)));
const apply = (s: Session, ...ops: Op[]) => {
  for (const op of ops) applyOp(s.S, op, []);
};
const actionsIn = (s: Session, d: Definition) =>
  situations(s, d, true).flatMap((e) => e.actions);
const meansOf = (list: Action[]) => new Set(list.map((a) => a.means.type));

// Puts the hero in front of somebody who is free to talk.
function meet(d: Definition, q: string, from: Session = start(d, 1)): Session {
  const s = structuredClone(from);
  s.pending = null;
  if (one(s.S, "confinedIn", q))
    apply(s, { op: "unlink", type: "confinedIn", from: q, to: "*" });
  const to = siteOfPlace(s.S, q);
  apply(s, { op: "move", type: "at", from: d.hero, to });
  return s;
}
function act(d: Definition, s: Session, target: string, label: RegExp) {
  const open = must(d, s, { type: "open", target } as Command),
    v = project(open, d),
    p = v.mode === "field" ? v.pending : null;
  assert.ok(p?.type === "person" || p?.type === "event");
  const a = present(actionsOf(p).find((x) => label.test(x.label)));
  assert.equal(a.disabled, null);
  return must(d, open, { type: "act", action: a.id });
}

test("every world has a few people who long for something new", () => {
  for (const w of worlds.slice(0, 12)) {
    const d = world(w),
      S = d.initial;
    const held = (Object.values(S.ents) as Person[]).flatMap((p) =>
      (p.values ?? [])
        .filter((v) => KINDS.includes(v.kind))
        .map((v) => ({ p, v })),
    );
    assert.ok(held.length >= 2 && held.length <= 4, `world ${w}`);
    assert.equal(new Set(held.map((x) => x.p.id)).size, held.length);
    for (const { p, v } of held) {
      assert.ok(v.importance >= 25);
      // Only somebody who has already acted on the wish can have it fulfilled.
      if (evaluate(S, v.desired))
        assert.ok(d.past.some((h) => h.actor === p.id && h.target === v.about));
      // An unmet wish is no loss: obstacles may refer to the hero's, but nobody else's.
      if (p.id !== d.hero)
        assert.ok(!d.past.some((h) => h.valueId === v.id), `world ${w}`);
    }
    for (const e of Object.values(S.ents))
      if (e.kind === "facility" && e.unstarted) assert.ok(!e.props.working);
  }
});

test("no first act fulfils an ending", () => {
  for (const w of worlds.slice(0, 12)) {
    const d = world(w),
      s = start(d, 1);
    for (const a of actionsIn(s, d)) {
      if (a.disabled) continue;
      const S = structuredClone(s.S);
      for (const op of a.ops ?? []) applyOp(S, op, []);
      settle(S, d, []);
      assert.ok(
        !d.endings.some((e) => evaluate(S, e.condition)),
        `world ${w}: ${a.label}`,
      );
    }
  }
});

test("such a wish is known from the start and is not worded as a loss", () => {
  for (const kind of KINDS) {
    const d = find(kind),
      s = start(d, 1),
      e = mainOf(d);
    assert.ok(s.endings.find((x) => x.id === e.id)?.discovered);
    const v = project(s, d);
    assert.ok(v.mode === "field" && v.pending && "intro" in v.pending);
    const intro = present(v.pending.intro);
    for (const text of [e.title, intro])
      assert.ok(!/取り戻|再び|保つ|追われた|消えた|止まって/.test(text), text);
    const wish = present(
      v.wishes.find((x) => x.text === goalText(s.S, d, e.goals[0], null)),
    );
    assert.ok(wish.why);
  }
});

test("an office can be taken from its holder or with somebody's word", () => {
  const d = find("seat"),
    e = mainOf(d),
    office = e.goals[0].about,
    holder = present(one(d.initial, "heldBy", office));
  assert.notEqual(holder, d.hero);

  const facing = actionsIn(meet(d, holder), d).filter(
    (a) => a.kind === "appoint" && a.target === office,
  );
  assert.ok(meansOf(facing).has("force"));

  const q = present(voices(d.initial, d.hero, office)[0]);
  const ask = (like: number, vacant = false) => {
    const s = meet(d, q);
    apply(s, {
      op: "feel",
      from: q,
      to: d.hero,
      delta: like - feels(s.S, q, d.hero),
    });
    if (vacant)
      apply(s, { op: "unlink", type: "heldBy", from: office, to: "*" });
    return s;
  };
  const word = (s: Session) =>
    present(actionsIn(s, d).find((a) => /推挙/.test(a.label)));
  // A stranger's word has a price, a friend's has none.
  assert.equal(word(ask(0)).means.type, "bargain");
  assert.equal(word(ask(60)).means.type, "consent");
  const s = ask(60),
    before = feels(s.S, holder, d.hero),
    after = act(d, s, q, /推挙/);
  assert.equal(one(after.S, "heldBy", office), d.hero);
  assert.ok(feels(after.S, holder, d.hero) < before, "the holder resents it");
  assert.ok(after.endings.find((x) => x.id === e.id)?.satisfied);
  // An empty seat is no dead end.
  const filled = act(d, ask(20, true), q, /推挙/);
  assert.equal(one(filled.S, "heldBy", office), d.hero);
});

test("the hero may succeed to an office only by wanting it", () => {
  const d = find("seat"),
    office = mainOf(d).goals[0].about,
    S = structuredClone(d.initial),
    holder = present(one(S, "heldBy", office)),
    hero = S.ents[d.hero] as Person;
  const o = S.ents[office];
  assert.ok(o.kind === "office");
  o.succession = "contract";
  o.contract = d.hero;
  assert.deepEqual(successors(S, office, holder), [d.hero]);
  hero.values = hero.values.filter((v) => v.kind !== "seat");
  assert.deepEqual(successors(S, office, holder), []);
});

test("an item can be had by a deal or by force, whatever else its owner has", () => {
  const d = find("prize"),
    e = mainOf(d),
    item = e.goals[0].about,
    owner = present(one(d.initial, "ownedBy", item)),
    s = meet(d, owner);
  // Belongings that would come first by their id must not push it off the list.
  for (const i of Object.values(s.S.ents))
    if (i.kind === "item" && i.id !== item && i.role === "gear")
      apply(s, { op: "move", type: "ownedBy", from: i.id, to: owner });
  apply(s, {
    op: "feel",
    from: owner,
    to: d.hero,
    delta: 100 - feels(s.S, owner, d.hero),
  });
  const deals = actionsIn(s, d).filter(
    (a) => a.kind === "receive" && a.target === item,
  );
  assert.ok(deals.some((a) => !a.disabled && !a.battle));
  const cold = meet(d, owner);
  apply(cold, {
    op: "feel",
    from: owner,
    to: d.hero,
    delta: -feels(cold.S, owner, d.hero),
  });
  const means = meansOf(
    actionsIn(cold, d).filter((a) => a.kind === "receive" && a.target === item),
  );
  assert.ok(means.has("force") && means.size >= 2, [...means].join());

  apply(s, { op: "move", type: "ownedBy", from: item, to: d.hero });
  assert.ok(evaluate(s.S, e.condition));
});

test("a facility that never ran is started, not restarted", () => {
  const d = find("founding"),
    e = mainOf(d),
    f = e.goals[0].about,
    F = d.initial.ents[f] as Facility,
    s = start(d, 1);
  assert.ok(F.unstarted && !F.props.working && !F.props.broken);
  assert.ok(neverRan(s, f));
  // Two separate things are missing, and each is asked for by its own condition.
  assert.ok(F.req?.[0] === "and" && F.req.length === 3);
  const view = project(s, d);
  assert.ok(view.mode === "field" && view.pending && "intro" in view.pending);
  assert.match(present(view.pending.intro), /まだ一度も動いたことがない/);

  const core = Object.values(d.initial.ents).find(
    (i) => i.kind === "item" && i.role === "core" && i.of === f,
  );
  if (core) {
    const owner = present(one(s.S, "ownedBy", core.id));
    assert.ok(s.seen.includes(owner), "the hero knows who has the part");
    apply(s, {
      op: "move",
      type: "at",
      from: core.id,
      to: siteOfPlace(s.S, f),
    });
  }
  for (const x of Object.values(s.S.ents))
    if (
      x.kind === "source" &&
      JSON.stringify(F.req).includes(`"tag":"${x.substance}"`)
    ) {
      for (const y of to(s.S, "blocks", x.id)) // a beast may have taken the source over
        apply(s, { op: "unlink", type: "blocks", from: y.from, to: x.id });
      apply(
        s,
        { op: "add", id: x.id, key: "capacity", delta: 1 },
        { op: "link", type: "supplies", from: x.id, to: f },
      );
    }
  if (JSON.stringify(F.req).includes('"staffs"')) {
    const q = present(
      Object.values(s.S.ents).find(
        (x) =>
          x.kind === "person" &&
          x.props.alive &&
          x.id !== d.hero &&
          x.skills.includes(F.principle),
      ),
    );
    if (one(s.S, "confinedIn", q.id))
      apply(s, { op: "unlink", type: "confinedIn", from: q.id, to: "*" });
    apply(
      s,
      { op: "set", id: q.id, key: "treated", value: true },
      { op: "move", type: "staffs", from: q.id, to: f },
    );
  }
  settle(s.S, d, []);
  assert.ok(evaluate(s.S, e.condition));
  assert.ok(!neverRan(s, f));
});
