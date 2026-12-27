// Beasts of the past: what they make unusable, how they go, and the wish to see one dead.

import assert from "node:assert/strict";
import { test } from "node:test";
import { eq, evaluate } from "../src/core/expr.ts";
import { settle } from "../src/core/physics.ts";
import { impossible, newBudget, solve } from "../src/core/regress.ts";
import {
  applyOp,
  asCreature,
  asInfo,
  asPerson,
  besetBy,
  has,
  ofKind,
  one,
  passable,
  placeOf,
  prop,
  prowls,
  whereaboutsOf,
} from "../src/core/state.ts";
import { eventBeasts } from "../src/generation/beasts.ts";
import { endingCandidates } from "../src/generation/endings.ts";
import { suppliedBy } from "../src/generation/structure.ts";
import { infoText, nameOf } from "../src/language/describe.ts";
import { parseSave, toSave } from "../src/persistence/storage.ts";
import { situations } from "../src/simulation/actions.ts";
import { startEncounter } from "../src/simulation/encounters.ts";
import { project } from "../src/simulation/project.ts";
import { start } from "../src/simulation/session.ts";
import type {
  Action,
  Definition,
  Law,
  Op,
  Plight,
  Session,
  State,
} from "../src/types.ts";
import { fixture, must, present, world } from "./helpers.ts";

// Seeds known to hold beasts come first; the rest are there in case generation changes.
const SEEDS = [11, 2, 9, 3, 10, 13, 16, 21, 14, 15, 17, 18, 20, 0, 1, 4, 5, 6];
function find(what: string, test: (d: Definition) => unknown) {
  for (const w of SEEDS) if (test(world(w))) return world(w);
  throw new Error(`no world with ${what}`);
}
const withPlight = (plight: Plight) =>
  find(plight, (d) =>
    eventBeasts(d.initial).some(
      (c) => asCreature(d.initial, c).plight === plight,
    ),
  );
const wishOf = (d: Definition, p = d.hero) =>
  asPerson(d.initial, p).values.find((v) => v.kind === "avenge");
const avenging = () => find("a hero who wants revenge", (d) => wishOf(d));
const beastOf = (d: Definition) => present(eventBeasts(d.initial)[0]);
const apply = (S: State, ...ops: Op[]) => {
  for (const op of ops) applyOp(S, op, []);
};
const set = (id: string, key: "alive" | "left", value: boolean): Op => ({
  op: "set",
  id,
  key,
  value,
});
const releaseOf = (S: State, c: string) =>
  ofKind(S, "info").find((i) => asInfo(S, i).beast === c);
// Puts the hero somewhere, knowing some facts.
function stand(d: Definition, place: string, facts: string[] = []) {
  const s = start(d, 1);
  s.pending = null;
  for (const id of facts) apply(s.S, { op: "reveal", id, discovered: true });
  apply(s.S, { op: "move", type: "at", from: d.hero, to: place });
  return s;
}
const atLair = (d: Definition, c: string) =>
  stand(d, present(placeOf(d.initial, c)), [
    present(whereaboutsOf(d.initial, c)),
  ]);
const actionsOn = (s: Session, d: Definition, target: string): Action[] =>
  situations(s, d)
    .filter((e) => e.target === target)
    .flatMap((e) => e.actions);

// A hand-made world in which a beast makes one thing unusable.
function infested(haunt: "side2" | "mill" | "spring", plight: Plight) {
  const f = fixture({ detour: true });
  f.make({
    id: "cold",
    kind: "phenomenon",
    base: 2,
    props: { strength: 2, surge: 0, quelled: false },
  });
  f.make({
    id: "oven",
    kind: "facility",
    props: { working: false, broken: true, sealed: false },
  });
  f.make({
    id: "spring",
    kind: "source",
    substance: "water",
    tags: ["water"],
    props: { capacity: 1, broken: false },
  });
  f.make({
    id: "mill",
    kind: "facility",
    req: suppliedBy("water", "mill"),
    props: { working: true, broken: false, sealed: false },
  });
  f.make({
    id: "beast",
    kind: "creature",
    plight,
    cause: { driven: "cold", hungry: "oven", loosed: "jailer" }[plight],
    props: { alive: true, left: false },
  });
  for (const [x, p] of [
    ["cold", "mid"],
    ["oven", "mid"],
    ["spring", "here"],
    ["mill", "here"],
    ["beast", "mid"],
  ])
    f.link("at", x, p);
  f.link("supplies", "spring", "mill");
  settle(f.S, f.def, []);
  assert.ok(prop(f.S, "mill", "working") && passable(f.S, "side2"));
  f.link("blocks", "beast", haunt);
  settle(f.S, f.def, []);
  return f;
}
const usable = (S: State, haunt: string) =>
  !prop(S, haunt, "beset") &&
  !besetBy(S, haunt).length &&
  passable(S, "side2") &&
  Boolean(prop(S, "mill", "working"));

test("a beast closes a road, a facility or a source, and any way of losing it opens them again", () => {
  const ways: [Plight, Op][] = [
    ["driven", set("beast", "alive", false)],
    ["driven", set("beast", "left", true)],
    ["driven", { op: "set", id: "cold", key: "quelled", value: true }],
    ["hungry", { op: "set", id: "oven", key: "broken", value: false }],
  ];
  for (const haunt of ["side2", "mill", "spring"] as const)
    for (const [plight, op] of ways) {
      const { S, def } = infested(haunt, plight);
      assert.ok(prop(S, haunt, "beset"));
      assert.equal(passable(S, "side2"), haunt !== "side2");
      assert.equal(prop(S, "mill", "working"), haunt === "side2");
      apply(S, op);
      settle(S, def, []);
      assert.ok(usable(S, haunt), `${haunt}: ${JSON.stringify(op)}`);
      assert.ok(
        !prowls(S, "beast") && !S.ents.beast.gone,
        "it stays on record",
      );
    }
});

test("planning finds a way to clear what a beast blocks", () => {
  for (const [haunt, goal] of [
    ["side2", ["reachable", "hero", "home"]],
    ["mill", eq("mill", "working", true)],
    ["spring", eq("mill", "working", true)],
  ] as const) {
    const { S, def } = infested(haunt, "loosed");
    // With the bridge gone, the only road home is the one with the beast on it.
    if (haunt === "side2") apply(S, { op: "retire", id: "bridge" });
    const found = solve(S, def, goal as never, newBudget());
    const kinds = new Set(found.plans.flat().map((x) => x.kind));
    assert.ok(found.ok && kinds.has("slay") && kinds.has("recall"), haunt);
  }
});

test("a beast can be slain or let go, but not both", () => {
  const dead = eq("beast", "alive", false);
  const gone = infested("mill", "driven");
  assert.equal(impossible(gone.S, dead), null);
  apply(gone.S, set("beast", "left", true));
  assert.deepEqual(impossible(gone.S, dead), { why: "left", id: "beast" });
  assert.throws(() => apply(gone.S, set("beast", "alive", false)));
  const slain = infested("mill", "driven");
  apply(slain.S, set("beast", "alive", false));
  assert.throws(() => apply(slain.S, set("beast", "left", true)));
});

test("the death of a beast is not the death of a person", () => {
  const { S, def } = infested("mill", "loosed");
  def.laws = [
    {
      id: "lw1",
      trigger: "death",
      effects: [{ op: "add", id: "cold", key: "surge", delta: 1 }],
    } as unknown as Law,
  ];
  const log: Parameters<typeof settle>[2] = [];
  applyOp(S, set("beast", "alive", false), log);
  settle(S, def, log);
  assert.equal(prop(S, "cold", "surge"), 0);
});

test("every beast of the past has a hidden lair, somebody who knows it and a way out without a fight", () => {
  for (const plight of ["driven", "loosed", "hungry"] as const) {
    const d = withPlight(plight),
      S = d.initial;
    for (const c of eventBeasts(S)) {
      const e = asCreature(S, c),
        info = present(whereaboutsOf(S, c));
      assert.ok(prowls(S, c) && e.cause && S.ents[e.cause]);
      assert.ok(!prop(S, info, "discovered") && !prop(S, info, "public"));
      assert.notEqual(placeOf(S, c), placeOf(S, d.hero));
      assert.ok(
        ofKind(S, "person").some(
          (p) => p !== d.hero && has(S, "knows", p, info),
        ),
      );
      assert.ok(one(S, "at", info), "it leaves tracks");
      const mercy = solve(S, d, eq(c, "left", true), newBudget());
      assert.ok(mercy.ok, `${plight}: ${JSON.stringify(mercy.missing)}`);
      // The kill alone is one step, so finding the lair always comes first.
      for (const plan of d.endings.flatMap((x) => x.plans)) {
        const kill = plan.findIndex((x) => x.kind === "slay" && x.target === c);
        if (kill >= 0)
          assert.ok(plan.slice(0, kill).some((x) => x.target === info));
      }
    }
  }
});

test("revenge is a goal only while both the beast and the wish are there", () => {
  const d = avenging(),
    wish = present(wishOf(d));
  const goals = (S: State) =>
    endingCandidates(S, d, d.hero)
      .flatMap((e) => e.goals)
      .filter((g) => g.kind === "avenge" && g.holder === d.hero).length;
  assert.ok(goals(structuredClone(d.initial)));
  const slain = structuredClone(d.initial);
  apply(slain, set(wish.about, "alive", false));
  assert.equal(goals(slain), 0);
  const content = structuredClone(d.initial),
    hero = asPerson(content, d.hero);
  hero.values = hero.values.filter((v) => v !== wish && v.kind !== "avenge");
  assert.equal(goals(content), 0);
});

test("neither the lair nor the culprit shows before it is found out", () => {
  for (const plight of ["driven", "loosed", "hungry"] as const) {
    const d = withPlight(plight),
      S = d.initial,
      s = start(d, 1),
      view = JSON.stringify(project(s, d));
    for (const c of eventBeasts(S)) {
      const release = releaseOf(S, c);
      for (const i of [whereaboutsOf(S, c), release])
        if (i) assert.ok(!view.includes(infoText(S, d, i)));
      // At the lair itself there are only tracks until they have been followed.
      const lair = stand(d, present(placeOf(S, c)));
      assert.deepEqual(actionsOn(lair, d, c), []);
      assert.ok(actionsOn(lair, d, present(whereaboutsOf(S, c))).length);
      const cause = asCreature(S, c).cause as string;
      if (release)
        assert.ok(
          !situations(stand(d, present(placeOf(S, cause))), d).some(
            (e) => e.topic === "beast",
          ),
          "the culprit gives nothing away",
        );
    }
  }
});

test("an ending does not name a beast that the hero has never heard of", () => {
  const d = avenging(),
    s = start(d, 1),
    c = present(wishOf(d)).about;
  const leaves = (seen: string[]) => {
    const v = project({ ...s, seen }, d);
    assert.ok(v.mode === "field");
    return v.endings.flatMap((e) => e.leaves.map((l) => l.text)).join();
  };
  assert.match(leaves(s.seen), new RegExp(nameOf(s.S, c)));
  assert.ok(!leaves(s.seen.filter((x) => x !== c)).includes(nameOf(s.S, c)));
});

test("a beast of the past is never met by chance", () => {
  const d = avenging(),
    s = start(d, 1),
    c = beastOf(d),
    here = present(placeOf(s.S, d.hero));
  const route = present(
    ofKind(s.S, "route").find((r) => {
      const e = s.S.ents[r];
      return e.kind === "route" && (e.a === here || e.b === here);
    }),
  );
  for (const x of ofKind(s.S, "creature"))
    if (x !== c) apply(s.S, { op: "retire", id: x });
  apply(s.S, { op: "move", type: "at", from: c, to: route });
  for (let i = 0; i < 200; i++) {
    s.counters.encounter = i;
    assert.notEqual(startEncounter(s, d, route)?.who, c);
  }
});

test("a beast is challenged at its lair, and the kill settles the wish, also after a reload", () => {
  const d = avenging(),
    wish = present(wishOf(d)),
    c = wish.about;
  let s = atLair(d, c);
  const fight = present(actionsOn(s, d, c).find((a) => a.battle));
  s = must(d, s, { type: "open", target: c });
  s = must(d, s, { type: "act", action: fight.id });
  s = must(d, s, { type: "fight" });
  assert.equal(s.battle?.enemy.id, c);
  // Giving up changes nothing.
  const back = must(d, s, { type: "retreat" });
  assert.ok(prowls(back.S, c));
  const win = (from: Session) => {
    const won = structuredClone(from);
    present(won.battle).outcome = "won";
    return must(d, won, { type: "claim" });
  };
  s = win(s);
  assert.equal(prop(s.S, c, "alive"), false);
  assert.ok(!s.S.ents[c].gone, "it stays on record");
  assert.ok(evaluate(s.S, wish.desired));
  assert.ok(
    s.endings.some((e) => e.satisfied && e.goals[0].valueId === wish.id),
  );
  assert.ok(s.history.some((h) => h.kind === "slay" && h.target === c));

  const loaded = parseSave(JSON.stringify(toSave(d, s)));
  assert.deepEqual(loaded.session.S, JSON.parse(JSON.stringify(s.S)));
  assert.deepEqual(project(loaded.session, loaded.definition), project(s, d));
});

test("letting a beast go is announced as the end of revenge, and is", () => {
  const d = find("a hungry beast that the hero hunts", (x) => {
      const v = wishOf(x);
      return v && asCreature(x.initial, v.about).plight === "hungry";
    }),
    wish = present(wishOf(d)),
    c = wish.about,
    s = atLair(d, c);
  const food = present(
    ofKind(s.S, "item").find((i) => {
      const e = s.S.ents[i];
      return e.kind === "item" && e.role === "goods" && e.tags.includes("life");
    }),
  );
  apply(
    s.S,
    { op: "move", type: "ownedBy", from: food, to: d.hero },
    { op: "set", id: food, key: "lost", value: false },
  );
  const feed = present(actionsOn(s, d, c).find((a) => a.kind === "feed"));
  assert.ok(!feed.disabled && !feed.battle);
  assert.ok(feed.notes.some((x) => /仇は二度と討てない/.test(x)));
  const after = must(d, must(d, s, { type: "open", target: c }), {
    type: "act",
    action: feed.id,
  });
  assert.ok(prop(after.S, c, "left") && prop(after.S, c, "alive"));
  const own = present(
    after.endings.find(
      (e) => e.type === "own" && e.goals[0].valueId === wish.id,
    ),
  );
  assert.deepEqual(own.lost, { why: "left", id: c });
  const view = project({ ...after, pending: null }, d);
  assert.ok(view.mode === "field");
  assert.ok(
    view.endings.some((e) => /もう討つことはできない/.test(e.lost ?? "")),
  );
});

test("ending a calamity that drove a beast here carries the same warning", () => {
  const d = find("a driven beast that somebody hunts", (x) =>
      eventBeasts(x.initial).some(
        (c) =>
          asCreature(x.initial, c).plight === "driven" &&
          ofKind(x.initial, "person").some((p) => wishOf(x, p)?.about === c),
      ),
    ),
    c = beastOf(d),
    calamity = present(asCreature(d.initial, c).cause),
    avenger = present(
      ofKind(d.initial, "person").find((p) => wishOf(d, p)?.about === c),
    ),
    s = stand(d, present(placeOf(d.initial, calamity)));
  s.seen.push(avenger, c);
  // A companion with the means, so that only the outcome is in question.
  asPerson(s.S, d.hero).caps.push({ op: "quell" });
  const quell = present(
    situations(s, d)
      .flatMap((e) => e.actions)
      .find((a) => a.kind === "quell" && a.target === calamity),
  );
  assert.ok(quell.effects.some((x) => /去る/.test(x)));
  assert.ok(quell.notes.some((x) => /仇/.test(x)));
});

test("whoever set a beast loose can be made to call it back", () => {
  const d = withPlight("loosed"),
    c = present(
      eventBeasts(d.initial).find(
        (x) => asCreature(d.initial, x).plight === "loosed",
      ),
    ),
    culprit = present(asCreature(d.initial, c).cause),
    s = stand(d, present(placeOf(d.initial, culprit)), [
      present(releaseOf(d.initial, c)),
    ]);
  if (one(s.S, "confinedIn", culprit))
    apply(s.S, { op: "unlink", type: "confinedIn", from: culprit, to: "*" });
  const calls = situations(s, d)
    .filter((e) => e.topic === "beast" && e.target === culprit)
    .flatMap((e) => e.actions);
  assert.ok(calls.length && calls.every((a) => a.kind === "recall"));
  const S = structuredClone(s.S);
  apply(S, ...calls[0].ops);
  settle(S, d, []);
  assert.ok(prop(S, c, "left"));
  for (const x of Object.values(S.ents))
    assert.ok(!besetBy(S, x.id).includes(c));
});
