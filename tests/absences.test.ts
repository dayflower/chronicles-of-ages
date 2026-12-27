// Missing people: finding out where they are, what the hero makes of it, and how well it is kept secret.

import assert from "node:assert/strict";
import { test } from "node:test";
import { eq, evaluate } from "../src/core/expr.ts";
import { impossible, newBudget, solve } from "../src/core/regress.ts";
import {
  applyOp,
  asInfo,
  asPerson,
  besetBy,
  feels,
  isFree,
  isLost,
  isMissing,
  ofKind,
  one,
  placeOf,
  prop,
  siteOfPlace,
  to,
  whereaboutsOf,
} from "../src/core/state.ts";
import { waitingFor } from "../src/core/writers.ts";
import { missingPeople } from "../src/generation/absences.ts";
import { infoText, nameOf } from "../src/language/describe.ts";
import { parseSave, toSave } from "../src/persistence/storage.ts";
import { situations } from "../src/simulation/actions.ts";
import { startEncounter } from "../src/simulation/encounters.ts";
import { epilogue } from "../src/simulation/epilogue.ts";
import { project } from "../src/simulation/project.ts";
import { bestReaction } from "../src/simulation/reactions.ts";
import { observe, start } from "../src/simulation/session.ts";
import type {
  AbsenceKind,
  Action,
  Definition,
  Op,
  Session,
  State,
} from "../src/types.ts";
import { must, present, walk, world } from "./helpers.ts";

// Seeds known to have somebody missing come first; the rest are there in case generation changes.
const SEEDS = [35, 53, 48, 27, 31, 43, 20, 85, 56, 19, 37, 45, 50, 3, 0, 1, 2];
// Enough of them for what must hold in every world.
const SAMPLE = SEEDS.slice(0, 8);
function find(what: string, test: (d: Definition) => unknown) {
  for (const w of SEEDS) if (test(world(w))) return world(w);
  throw new Error(`no world with ${what}`);
}
const lostOne = (d: Definition) => missingPeople(d.initial)[0];
const absent = (why: AbsenceKind) =>
  find(why, (d) => {
    const m = lostOne(d);
    return m && asPerson(d.initial, m).absence?.why === why;
  });
const wishOf = (S: State, p: string) =>
  asPerson(S, p).values.find((v) => v.kind === "reunion");
const others = (d: Definition, m = lostOne(d)) =>
  waitingFor(d.initial, m).filter((p) => p !== d.hero);
// The hero seeks somebody, and so does another person.
const shared = () =>
  find(
    "a search for somebody whom others miss too",
    (d) => wishOf(d.initial, d.hero) && others(d).length,
  );
const apply = (S: State, ...ops: Op[]) => {
  for (const op of ops) applyOp(S, op, []);
};
const infoOn = (d: Definition, m = lostOne(d)) =>
  present(whereaboutsOf(d.initial, m));
function stand(d: Definition, place: string, facts: string[] = []) {
  const s = start(d, 1);
  s.pending = null;
  for (const id of facts) apply(s.S, { op: "reveal", id, discovered: true });
  apply(s.S, { op: "move", type: "at", from: d.hero, to: place });
  return s;
}
const hideoutOf = (d: Definition, m = lostOne(d)) =>
  present(placeOf(d.initial, m));
const found = (d: Definition) => stand(d, hideoutOf(d), [infoOn(d)]);
const actionsOn = (s: Session, d: Definition, target: string): Action[] =>
  situations(s, d)
    .filter((e) => e.target === target)
    .flatMap((e) => e.actions);
function act(s: Session, d: Definition, target: string, kind: string) {
  const a = present(
    actionsOn(s, d, target).find((x) => x.kind === kind && !x.disabled),
  );
  return must(d, must(d, s, { type: "open", target }), {
    type: "act",
    action: a.id,
  });
}
// Clears every road, so that only the choice itself is in question.
function openRoads(s: Session) {
  for (const r of ofKind(s.S, "route")) {
    for (const x of to(s.S, "blocks", r))
      apply(s.S, { op: "unlink", type: "blocks", from: x.from, to: r });
    for (const key of ["broken", "sealed", "beset"] as const)
      apply(s.S, { op: "set", id: r, key, value: false });
  }
  return s;
}

test("whoever is missing has a cause in the past, is missed, and is found only by a journey", () => {
  const kinds = new Set<string>();
  for (const d of SAMPLE.map(world)) {
    const S = d.initial;
    for (const m of missingPeople(S)) {
      const a = present(asPerson(S, m).absence),
        info = infoOn(d);
      kinds.add(a.why);
      assert.ok(d.past.some((h) => h.id === a.event));
      assert.ok(waitingFor(S, m).length);
      assert.ok(isLost(S, m) && !isFree(S, m));
      const opening = siteOfPlace(S, d.hero);
      assert.notEqual(placeOf(S, m), opening);
      assert.notEqual(one(S, "at", info), opening);
      for (const { from: p } of to(S, "knows", info)) {
        assert.ok(p !== d.hero && !isMissing(S, p));
        assert.ok(!waitingFor(S, m).includes(p) && p !== a.foe);
        // Whoever seeks somebody does not start out next to the one who knows.
        if (wishOf(S, d.hero)) assert.notEqual(siteOfPlace(S, p), opening);
      }
      const plan = solve(S, d, eq(m, "met", true), newBudget());
      assert.ok(plan.ok);
      assert.ok(plan.plans.every((x) => x.some((y) => y.kind === "learn")));
    }
  }
  assert.deepEqual([...kinds].sort(), ["fled", "hiding", "stranded"]);
});

test("nothing on screen depends on where a missing person is until the hero learns it", () => {
  for (const seed of [35, 53, 48, 27]) {
    const d = world(seed),
      m = lostOne(d),
      info = infoOn(d),
      places = ofKind(d.initial, "place").filter((p) => p !== hideoutOf(d));
    // The same world, except that the person hides elsewhere.
    for (const p of places) {
      const twin = structuredClone(d);
      apply(twin.initial, { op: "move", type: "at", from: m, to: p });
      present(asPerson(twin.initial, m).absence).hideout = p;
      assert.deepEqual(project(start(twin, 1), twin), project(start(d, 1), d));
      // Standing on the very spot tells nothing either.
      for (const spot of [p, hideoutOf(d)]) {
        const [a, b] = [d, twin].map((x) => {
          const s = stand(x, spot);
          observe(s, x);
          return project(s, x);
        });
        assert.deepEqual(b, a);
      }
    }
    const twin = structuredClone(d);
    apply(twin.initial, { op: "move", type: "at", from: m, to: places[0] });
    let compared = 0;
    walk(d, start(d, 1), 120, `veil${seed}`, (before) => {
      if (prop(before.S, info, "discovered")) return;
      const x = structuredClone(before);
      apply(x.S, { op: "move", type: "at", from: m, to: places[0] });
      assert.deepEqual(project(x, twin), project(before, d));
      compared++;
    });
    assert.ok(compared > 5);
  }
});

test("a chance visit shows nobody, and nobody missing is met on the road", () => {
  const d = shared(),
    m = lostOne(d),
    s = stand(d, hideoutOf(d));
  assert.deepEqual(actionsOn(s, d, m), []);
  const view = project(s, d);
  assert.ok(view.mode === "field");
  assert.ok(!view.place.people.some((p) => p.id === m));
  const entry = present(view.people.find((p) => p.id === m));
  assert.ok(entry.lost && entry.place === null);
  for (const r of ofKind(s.S, "route"))
    for (let i = 0; i < 40; i++) {
      s.counters.encounter = i;
      assert.notEqual(startEncounter(s, d, r)?.who, m);
    }
  // Once the hero knows, the same place offers the choice.
  apply(s.S, { op: "reveal", id: infoOn(d), discovered: true });
  assert.ok(actionsOn(s, d, m).length >= 3);
  const now = project(s, d);
  assert.ok(now.mode === "field" && now.place.people.some((p) => p.id === m));
});

test("a trace leads to the hideout, and the record tells place and reason", () => {
  const d = absent("stranded"),
    m = lostOne(d),
    info = infoOn(d);
  let s = stand(d, present(one(d.initial, "at", info)));
  s = act(s, d, info, "learn");
  assert.ok(prop(s.S, info, "discovered") && !isLost(s.S, m));
  assert.ok(s.knownPlaces.includes(hideoutOf(d)));
  const text = infoText(s.S, d, info);
  assert.ok(text.includes(nameOf(s.S, hideoutOf(d))));
  assert.ok(text.includes("帰るに帰れず"));
  // The record never names whom a fugitive fears.
  const f = absent("fled"),
    foe = present(asPerson(f.initial, lostOne(f)).absence?.foe);
  assert.ok(
    !infoText(f.initial, f, infoOn(f)).includes(nameOf(f.initial, foe)),
  );
});

test("each choice states beforehand whose wish it fulfils, and does so", () => {
  const d = shared(),
    m = lostOne(d),
    friends = others(d),
    fulfilled = (s: Session, p: string) =>
      Boolean(evaluate(s.S, present(wishOf(s.S, p)).desired));
  const ready = () => {
    const s = openRoads(found(d));
    s.seen.push(...friends);
    return s;
  };
  const notes = (kind: string) =>
    present(actionsOn(ready(), d, m).find((a) => a.kind === kind)).notes.join();

  const home = act(ready(), d, m, "fetch");
  assert.equal(placeOf(home.S, m), asPerson(d.initial, m).home);
  assert.ok(!isMissing(home.S, m) && isFree(home.S, m));
  for (const p of friends) {
    assert.match(notes("fetch"), new RegExp(`${nameOf(home.S, p)}の願いも叶`));
    assert.ok(fulfilled(home, p));
    assert.ok(feels(home.S, p, d.hero) > feels(d.initial, p, d.hero));
  }

  const word = act(ready(), d, m, "entrust");
  assert.equal(placeOf(word.S, m), hideoutOf(d));
  for (const p of friends) {
    assert.match(notes("entrust"), /無事を伝えに行くまで叶わない/);
    assert.ok(!fulfilled(word, p));
    assert.equal(impossible(word.S, present(wishOf(word.S, p)).desired), null);
  }

  const kept = act(ready(), d, m, "shelter");
  assert.ok(feels(kept.S, m, d.hero) > feels(d.initial, m, d.hero));
  for (const p of friends) {
    assert.match(notes("shelter"), /二度と叶わない/);
    assert.ok(!fulfilled(kept, p));
    assert.deepEqual(impossible(kept.S, present(wishOf(kept.S, p)).desired), {
      why: "sheltered",
      id: m,
    });
  }
  assert.ok(
    !actionsOn(kept, d, m).some((a) =>
      ["fetch", "entrust", "shelter"].includes(a.kind),
    ),
    "a promise is not taken back",
  );
  for (const s of [home, word, kept]) {
    assert.ok(fulfilled(s, d.hero), "the hero has found them either way");
    assert.ok(s.history.some((h) => h.target === m));
  }
});

test("word of a missing person reaches those who wait only when it is delivered", () => {
  const d = shared(),
    m = lostOne(d),
    q = present(others(d).find((p) => isFree(d.initial, p)));
  const at = present(placeOf(d.initial, q)),
    before = stand(d, at, [infoOn(d)]);
  assert.ok(!actionsOn(before, d, q).some((a) => a.kind === "assure"));
  let s = act(found(d), d, m, "entrust");
  s = structuredClone(s);
  s.pending = null;
  s.queue = [];
  const loaded = parseSave(JSON.stringify(toSave(d, s))).session;
  apply(loaded.S, { op: "move", type: "at", from: d.hero, to: at });
  const told = act(loaded, d, q, "assure");
  assert.ok(!isMissing(told.S, m));
  // Still unwilling, they stay where they are.
  assert.equal(placeOf(told.S, m), hideoutOf(d));
  assert.ok(evaluate(told.S, present(wishOf(told.S, q)).desired));
  assert.ok(feels(told.S, q, d.hero) > feels(d.initial, q, d.hero));
});

test("whoever will not go home can be forced at a price, and goes gladly once the cause is gone", () => {
  const d = absent("fled"),
    m = lostOne(d),
    foe = present(asPerson(d.initial, m).absence?.foe),
    s = openRoads(found(d));
  const forced = present(
    actionsOn(s, d, m).find(
      (a) => a.kind === "fetch" && a.means.type === "force",
    ),
  );
  assert.ok(!forced.battle && forced.notes.some((x) => /恨まれる/.test(x)));
  const after = must(d, must(d, s, { type: "open", target: m }), {
    type: "act",
    action: forced.id,
  });
  assert.ok(feels(after.S, m, d.hero) < feels(s.S, m, d.hero));
  apply(s.S, { op: "set", id: foe, key: "alive", value: false });
  const willing = actionsOn(s, d, m).filter((a) => a.kind === "fetch");
  assert.deepEqual(
    willing.map((a) => a.means.type),
    ["direct"],
  );
});

test("a closed road rules out going home, and somebody stranded needs no shelter", () => {
  const d = absent("stranded"),
    list = actionsOn(found(d), d, lostOne(d));
  assert.ok(
    list
      .filter((a) => a.kind === "fetch")
      .every((a) => /断たれ/.test(a.disabled ?? "")),
  );
  assert.ok(list.some((a) => a.kind === "entrust" && !a.disabled));
  assert.ok(!list.some((a) => a.kind === "shelter"));
});

test("nobody missing works, holds office, acts or heals while away", () => {
  for (const d of SAMPLE.map(world))
    for (const m of missingPeople(d.initial)) {
      const S = d.initial;
      assert.equal(one(S, "staffs", m), null);
      assert.equal(to(S, "heldBy", m).length, 0);
      assert.equal(bestReaction(S, d, m), null);
      for (const e of d.endings)
        for (const p of e.plans)
          p.forEach((x, i) => {
            if (x.who === m)
              assert.ok(
                p.slice(0, i).some((y) => ["fetch", "assure"].includes(y.kind)),
              );
          });
      for (const x of Object.values(S.ents))
        assert.ok(!besetBy(S, x.id).includes(m));
      assert.equal(asInfo(S, infoOn(d)).whom, m);
    }
});

test("the epilogue tells what became of a missing person, and stays silent on what is unknown", () => {
  const d = shared(),
    m = lostOne(d),
    tell = (s: Session) => {
      const x = structuredClone(s);
      x.over = { ending: x.endings[0].id };
      x.seen.push(...others(d));
      return present(epilogue(x, d).people.find((p) => p.id === m)).text;
    },
    hideout = nameOf(d.initial, hideoutOf(d));
  const never = tell(start(d, 1));
  assert.match(never, /最後まで分からなかった/);
  assert.ok(!never.includes(hideout));
  assert.match(tell(act(found(d), d, m, "shelter")), /待ち続けた/);
  assert.match(
    tell(act(found(d), d, m, "entrust")),
    /便りが届くことはなかった/,
  );
  assert.match(tell(act(openRoads(found(d)), d, m, "fetch")), /に帰り/);
});

test("a search survives saving and loading at every stage", () => {
  const d = shared(),
    m = lostOne(d);
  const stages = [
    start(d, 1),
    found(d),
    act(found(d), d, m, "entrust"),
    act(found(d), d, m, "shelter"),
    act(openRoads(found(d)), d, m, "fetch"),
  ];
  for (const s of stages) {
    const loaded = parseSave(JSON.stringify(toSave(d, s)));
    assert.deepEqual(loaded.session.S, JSON.parse(JSON.stringify(s.S)));
    assert.deepEqual(project(loaded.session, loaded.definition), project(s, d));
  }
});
