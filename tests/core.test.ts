import assert from "node:assert/strict";
import test from "node:test";
import { brickRate } from "../src/combat/cards.ts";
import {
  checkExpr,
  contradictory,
  evaluate,
  explain,
  normalize,
} from "../src/core/expr.ts";
import { successors, transact } from "../src/core/physics.ts";
import { impossible, newBudget, solve } from "../src/core/regress.ts";
import { canonical, derive, parseSeed, Rng } from "../src/core/rng.ts";
import {
  applyOp,
  asPerson,
  cloneState,
  one,
  passable,
} from "../src/core/state.ts";
import { conjugate } from "../src/language/grammar.ts";
import { Namer, normalizeName } from "../src/language/naming.ts";
import { contrast, palette } from "../src/presentation/theme.ts";
import { bestReaction } from "../src/simulation/reactions.ts";
import type { Expr, Op } from "../src/types.ts";
import { fixture, present } from "./helpers.ts";

const free: Op[] = [{ op: "set", id: "cell", key: "sealed", value: false }];

test("random contract matches FNV-1a and Mulberry32", () => {
  let h = 2166136261;
  for (const b of new TextEncoder().encode('[1,0,"play"]'))
    h = Math.imul(h ^ b, 16777619) >>> 0;
  assert.equal(derive(1, 0, "play"), h);
  const r = new Rng(0);
  assert.deepEqual(
    [r.next(), r.next()].map((x) => x.toFixed(6)),
    ["0.266429", "0.000330"],
  );
});
test("seeds are normalised or refused", () => {
  assert.equal(parseSeed("0"), 0);
  assert.equal(parseSeed("007"), 7);
  assert.equal(parseSeed("4294967295"), 4294967295);
  for (const x of ["-1", "1.5", "4294967296", "", "abc", "1e3"])
    assert.equal(parseSeed(x), null);
});

test("causal contrast: release makes repair worthwhile only with the goal, the skill and no detour", () => {
  const act = (o: Parameters<typeof fixture>[0]) => {
    const { S, def } = fixture(o);
    assert.equal(
      bestReaction(S, def, "mason"),
      null,
      "nobody acts from a cell",
    );
    assert.ok(transact(S, def, free).ok);
    assert.equal(one(S, "confinedIn", "mason"), null);
    return bestReaction(S, def, "mason");
  };
  const base = present(act({}));
  assert.equal(base.delta.kind, "mend");
  assert.equal(base.delta.target, "bridge");
  assert.equal(act({ goal: false }), null);
  assert.notEqual(act({ skill: false })?.delta.kind, "mend");
  assert.equal(present(act({ detour: true })).delta.kind, "go");
});
test("a dead jailer does not unlock the cell", () => {
  const { S, def } = fixture();
  assert.ok(
    transact(S, def, [{ op: "set", id: "jailer", key: "alive", value: false }])
      .ok,
  );
  assert.equal(one(S, "confinedIn", "mason"), "cell");
});
test("inheritance: with and without an eligible successor", () => {
  for (const kin of [true, false]) {
    const { S, def, make, link, person } = fixture();
    make(
      person("heir", {
        drives: {
          survival: 0.5,
          loyalty: 0.9,
          curiosity: 0,
          aggression: 0,
          empathy: 0,
          profit: 0.5,
          pride: 0.9,
        },
      }),
    );
    link("at", "heir", "here");
    if (kin) link("kin", "jailer", "heir");
    make({ id: "office", kind: "office", name: "office", succession: "kin" });
    link("heldBy", "office", "jailer");
    make({ id: "ring", kind: "item", name: "ring", worth: 1 });
    link("ownedBy", "ring", "jailer");
    assert.equal(successors(S, "office", "jailer").length, kin ? 1 : 0);
    transact(S, def, [{ op: "set", id: "jailer", key: "alive", value: false }]);
    assert.equal(one(S, "heldBy", "office"), kin ? "heir" : null);
    assert.equal(one(S, "ownedBy", "ring"), kin ? "heir" : null);
    if (!kin) assert.equal(one(S, "at", "ring"), "here");
  }
});
test("a failed trade leaves nothing behind", () => {
  const { S, def, make, link } = fixture();
  make({ id: "gem", kind: "item", name: "gem", worth: 1 });
  link("ownedBy", "gem", "jailer");
  const before = canonical(cloneState(S));
  const r = transact(S, def, [
    { op: "move", type: "ownedBy", from: "gem", to: "hero" },
    { op: "add", id: "hero", key: "coin", delta: -5 },
  ]);
  assert.equal(r.ok, false);
  assert.equal(canonical(S), before);
});
test("dead people cannot act, types are enforced", () => {
  const { S, def } = fixture();
  transact(S, def, [{ op: "set", id: "jailer", key: "alive", value: false }]);
  assert.equal(
    transact(S, def, [
      { op: "link", type: "accompanies", from: "jailer", to: "hero" },
    ]).ok,
    false,
  );
  assert.throws(() =>
    applyOp(S, { op: "link", type: "heldBy", from: "hero", to: "jailer" }, []),
  );
});
test("regression finds the causal chain and reports missing abilities", () => {
  const goal: Expr = ["rel", "at", "mason", "home"],
    a = fixture(),
    r = solve(a.S, a.def, goal, newBudget());
  assert.ok(r.ok);
  assert.deepEqual(
    present(r.plans.find((p) => p.some((s) => s.kind === "mend"))).map(
      (s) => s.kind,
    ),
    ["unseal", "mend", "go"],
  );
  const b = fixture({ skill: false }),
    q = solve(
      b.S,
      b.def,
      ["not", ["eq", ["prop", "bridge", "broken"], ["const", true]]],
      newBudget(),
    );
  assert.equal(q.ok, false);
  const m = solve(
    b.S,
    b.def,
    ["eq", ["prop", "bridge", "broken"], ["const", false]],
    newBudget(),
  );
  assert.equal(present(m.missing)[0].cap, "mend");
  const tight = { ...newBudget(), nodes: 2 };
  solve(a.S, a.def, goal, tight);
  assert.ok(tight.used <= 2 && tight.exhausted);
});
test("loss needs proof: a blocked road is temporary, a death is not", () => {
  const { S, def } = fixture();
  const goal: Expr = ["rel", "at", "mason", "home"];
  assert.equal(passable(S, "bridge"), false);
  assert.equal(impossible(S, goal), null);
  transact(S, def, [{ op: "set", id: "mason", key: "alive", value: false }]);
  assert.equal(present(impossible(S, goal)).why, "dead");
});
test("condition language", () => {
  const { S } = fixture();
  assert.deepEqual(
    explain(S, ["eq", ["prop", "bridge", "broken"], ["const", false]]).keys,
    ["bridge.broken"],
  );
  assert.throws(() => evaluate(S, ["prop", "nobody", "alive"]));
  assert.throws(() => checkExpr(["eval", "x"]));
  assert.throws(() => checkExpr(["rel", "constructor", "a", "b"]));
  assert.equal(
    canonical(
      normalize([
        "and",
        ["known", "b"],
        ["and", ["known", "a"], ["known", "b"]],
      ]),
    ),
    canonical(["and", ["known", "a"], ["known", "b"]]),
  );
  assert.ok(contradictory(["and", ["known", "a"], ["not", ["known", "a"]]]));
});
test("conjugation", () => {
  const cases: [
    string,
    Parameters<typeof conjugate>[1],
    Parameters<typeof conjugate>[2],
    string,
  ][] = [
    ["直す", 5, "past", "直した"],
    ["解く", 5, "te", "解いて"],
    ["奪う", 5, "past", "奪った"],
    ["閉じ込める", 1, "passive", "閉じ込められた"],
    ["手当てする", "s", "want", "手当てしたい"],
    ["断つ", 5, "passive", "断たれた"],
    ["増やす", 5, "cause", "増やさせる"],
    ["拾う", 5, "neg", "拾わない"],
  ];
  for (const [v, c, f, want] of cases) assert.equal(conjugate(v, c, f), want);
});
test("names stay unique after normalisation", () => {
  for (let i = 0; i < 20; i++) {
    const n = new Namer(new Rng(i), ["heat", "name"]),
      d = n.dialect("x");
    const l = Array.from({ length: 60 }, (_, k) =>
      normalizeName(
        n.person(d, ["life"], (["male", "female", "none"] as const)[k % 3]),
      ),
    );
    assert.equal(new Set(l).size, l.length);
  }
});
test("Japanese names suit the gender", () => {
  const male = /(之助|彦|丸|斗|也|哉|すけ|じ|ろう|まる)$/,
    female = /(子|江|乃|美|香|穂|の|り|み|え)$/;
  for (const script of ["kanji", "kana"] as const)
    for (let i = 0; i < 20; i++) {
      const n = new Namer(new Rng(i), ["heat", "name"]);
      n.script = script;
      const d = n.dialect("x");
      for (let k = 0; k < 10; k++) {
        assert.doesNotMatch(n.person(d, ["life"], "female"), male);
        assert.doesNotMatch(n.person(d, ["life"], "male"), female);
        const plain = n.person(d, ["life"], "none");
        if (script === "kanji") {
          assert.doesNotMatch(plain, male);
          assert.doesNotMatch(plain, female);
        }
      }
    }
});
test("palettes keep readable contrast", () => {
  const r = new Rng(4);
  for (let i = 0; i < 300; i++) {
    const p = palette({
      hue: r.int(360),
      accent: r.int(360),
      light: r.chance(0.5),
      glow: r.next(),
      ground: { hue: r.int(360), sat: r.next() * 0.45 },
      gap: { hue: r.int(360), sat: r.next() * 0.45 },
    });
    for (const bg of ["bg", "panel", "raise", "ground", "gap"] as const)
      for (const c of ["ink", "dim", "accent", "mark", "bad", "good"] as const)
        assert.ok(contrast(p[c], p[bg]) >= 4.5, `${c} on ${bg}`);
    assert.ok(contrast(p["on-accent"], p.accent) >= 4.5);
  }
});
test("opening hand failure rate", () => {
  assert.equal(brickRate(10, 8, 3), 0);
  assert.ok(Math.abs(brickRate(10, 5, 2) - 10 / 45) < 1e-9);
});
test("disgrace never passes an office back and forth between two disgraced people", () => {
  const { S, def, make, link } = fixture();
  make({
    id: "post",
    kind: "office",
    name: "post",
    succession: "skill",
    skill: "rule",
  });
  link("heldBy", "post", "jailer");
  for (const who of ["jailer", "mason"]) {
    Object.assign(S.ents[who], {
      skills: ["rule"],
      drives: { ...asPerson(S, who).drives, pride: 1, profit: 1, loyalty: 1 },
    });
    make({
      id: `shame-${who}`,
      kind: "info",
      disgraces: who,
      props: { discovered: false, public: who === "mason" },
    });
  }
  transact(S, def, [
    { op: "unlink", type: "confinedIn", from: "mason", to: "cell" },
  ]);
  const r = transact(S, def, [
    { op: "reveal", id: "shame-jailer", discovered: true, public: true },
  ]);
  assert.ok(r.ok, r.ok ? "" : r.reason);
  assert.equal(one(S, "heldBy", "post"), null);
});
