// What becoming public does to how the wronged feel about whoever wronged them.

import assert from "node:assert/strict";
import { test } from "node:test";
import { eq } from "../src/core/expr.ts";
import { outrage, wrongOf } from "../src/core/guilt.ts";
import {
  alive,
  applyOp,
  asInfo,
  asPerson,
  feels,
  has,
  isFree,
  ofKind,
  placeOf,
  prop,
} from "../src/core/state.ts";
import { situations } from "../src/simulation/actions.ts";
import { project } from "../src/simulation/project.ts";
import { bestReaction } from "../src/simulation/reactions.ts";
import { start } from "../src/simulation/session.ts";
import type { Definition, Op, Session } from "../src/types.ts";
import { must, present, world } from "./helpers.ts";

interface Case {
  d: Definition;
  info: string;
  victim: string;
  by: string;
  deadly: boolean;
}
const CASES: Case[] = [0, 1, 7, 17].flatMap((seed) => {
  const d = world(seed),
    S = d.initial;
  return ofKind(S, "info").flatMap((info) => {
    const x = outrage(S, d, info, false),
      wrong = wrongOf(S, d, info);
    return x && wrong ? [{ d, info, ...wrong, by: x.by }] : [];
  });
});
const pick = (deadly: boolean) =>
  present(CASES.find((c) => c.deadly === deadly));
const apply = (s: Session, ...ops: Op[]) => {
  for (const op of ops) applyOp(s.S, op, []);
};
const goTo = (s: Session, d: Definition, id: string) =>
  apply(s, {
    op: "move",
    type: "at",
    from: d.hero,
    to: present(placeOf(s.S, id)),
  });
// The hero knows the deed and can prove it.
function informed({ d, info }: Case) {
  const s = start(d, 1);
  s.pending = null;
  apply(
    s,
    // Only this deed can be made public.
    ...ofKind(s.S, "info")
      .filter((i) => i !== info)
      .map((id): Op => ({ op: "set", id, key: "vowed", value: true })),
    { op: "reveal", id: info, discovered: true, evidence: true },
  );
  return s;
}
// As above, before somebody who can spread it.
function ready(c: Case) {
  const { d, victim, by } = c,
    s = informed(c);
  s.seen = [...new Set([...s.seen, by])];
  const p = present(
    ofKind(s.S, "person").find((q) => {
      if ([d.hero, victim, by].includes(q) || !isFree(s.S, q)) return false;
      goTo(s, d, q);
      return publishing(s, c, q);
    }),
  );
  s.seen = [...new Set([...s.seen, p])];
  return { s, p };
}
const publishing = (s: Session, c: Case, p: string) =>
  situations(s, c.d)
    .filter((e) => e.target === p)
    .flatMap((e) => e.actions)
    .find((a) => a.kind === "publish" && a.target === c.info);
const offered = (s: Session, c: Case, p: string) =>
  present(publishing(s, c, p));
function publish(s: Session, c: Case, p: string) {
  const a = offered(s, c, p),
    open = must(c.d, s, { type: "open", target: p });
  return must(c.d, open, { type: "act", action: a.id });
}
const clamp = (n: number) => Math.max(-100, n);

test("the wronged turn against the culprit once a deed is public, most of all over a death", () => {
  for (const [deadly, fall] of [
    [true, 60],
    [false, 30],
  ] as const) {
    const c = pick(deadly),
      { s, p } = ready(c),
      before = feels(s.S, c.victim, c.by);
    const after = publish(s, c, p);
    assert.ok(prop(after.S, c.info, "public"));
    assert.equal(feels(after.S, c.victim, c.by), clamp(before - fall));
  }
});

test("somebody who was told before is not angered twice", () => {
  for (const [deadly, more] of [
    [true, 20],
    [false, 0],
  ] as const) {
    const c = pick(deadly),
      { s, p } = ready(c);
    apply(s, { op: "link", type: "knows", from: c.victim, to: c.info });
    const before = feels(s.S, c.victim, c.by),
      after = publish(s, c, p);
    assert.equal(feels(after.S, c.victim, c.by), clamp(before - more));
  }
});

test("a confession angers half as much, and what is public or known all along not at all", () => {
  const c = pick(true),
    S = structuredClone(c.d.initial);
  assert.equal(outrage(S, c.d, c.info, true)?.fall, 30);
  const old = structuredClone(c.d);
  applyOp(
    old.initial,
    { op: "link", type: "knows", from: c.victim, to: c.info },
    [],
  );
  assert.equal(outrage(old.initial, old, c.info, false), null);
  applyOp(S, { op: "reveal", id: c.info, public: true }, []);
  assert.equal(outrage(S, c.d, c.info, false), null);
});

test("the anger is foretold and reported, without naming a victim the hero has not met", () => {
  const c = pick(true),
    { s, p } = ready(c),
    name = c.d.initial.ents[c.victim].name,
    turns = /を見る目が変わる$/;
  s.seen = s.seen.filter((x) => x !== c.victim);
  const line = (x: Session) =>
    present(offered(x, c, p).effects.find((e) => turns.test(e)));
  assert.match(line(s), /^被害を受けた誰か/);
  s.seen.push(c.victim);
  assert.ok(line(s).startsWith(name));
  let after = publish(s, c, p);
  while (after.pending?.type === "offer")
    after = must(c.d, after, { type: "offer", accept: false });
  const view = JSON.stringify(project(after, c.d));
  assert.ok(view.includes(`${name}の`) && view.includes("見る目が変わった"));
});

test("nobody takes another person's life, however fierce and hateful they are", () => {
  const { d } = pick(true),
    S = structuredClone(d.initial),
    [p, q] = ofKind(S, "person").filter(
      (x) => x !== d.hero && alive(S, x) && isFree(S, x),
    );
  const e = asPerson(S, p);
  e.drives = { ...e.drives, aggression: 1, empathy: 0 };
  e.values = [
    {
      id: "va-test",
      kind: "justice",
      desired: eq(q, "alive", false),
      importance: 100,
      reasons: [{ type: "grief", who: q }],
      about: q,
    },
  ];
  applyOp(S, { op: "feel", from: p, to: q, delta: -200 }, []);
  applyOp(
    S,
    { op: "move", type: "at", from: q, to: present(placeOf(S, p)) },
    [],
  );
  assert.equal(bestReaction(S, d, p), null);
});

test("nobody is paid with the truth about the wrong done to them", () => {
  for (const c of CASES) {
    const s = informed(c);
    if (!isFree(s.S, c.victim)) continue;
    goTo(s, c.d, c.victim);
    for (const a of situations(s, c.d).flatMap((e) => e.actions))
      if (!["tell", "reconcile"].includes(a.kind))
        assert.ok(
          !a.ops.some(
            (o) =>
              o.op === "link" &&
              o.type === "knows" &&
              o.from === c.victim &&
              o.to === c.info,
          ),
          a.label,
        );
    assert.ok(!has(s.S, "knows", c.victim, c.info));
    assert.ok(asInfo(s.S, c.info).by === c.by);
  }
});
