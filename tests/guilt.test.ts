// A wish that changes its meaning: somebody dear to the hero turns out to be behind it all.

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/core/expr.ts";
import {
  type Dilemma,
  dilemmas,
  motiveOf,
  releaseOf,
  threatsTo,
  WHISPERS,
} from "../src/core/guilt.ts";
import { disgraced } from "../src/core/physics.ts";
import { impossible } from "../src/core/regress.ts";
import {
  applyOp,
  asCreature,
  asInfo,
  asPerson,
  besetBy,
  controllerPerson,
  feels,
  from,
  isFree,
  ofKind,
  one,
  placeOf,
  prop,
  to,
  whereaboutsOf,
} from "../src/core/state.ts";
import { capHolders } from "../src/core/writers.ts";
import { parseSave, toSave } from "../src/persistence/storage.ts";
import { situations } from "../src/simulation/actions.ts";
import { epilogue } from "../src/simulation/epilogue.ts";
import { project } from "../src/simulation/project.ts";
import { refreshEndings, start } from "../src/simulation/session.ts";
import type {
  Action,
  Definition,
  Op,
  Session,
  ValueKind,
} from "../src/types.ts";
import { must, present, world } from "./helpers.ts";

// Seeds known to hold a dear culprit come first; the rest are there in case generation changes.
const SEEDS = [78, 75, 83, 0, 23, 8, 51, 1, 2, 3, 4, 5, 6, 7, 9, 10];
interface Found {
  d: Definition;
  x: Dilemma;
}
function find(kind: ValueKind): Found {
  for (const w of SEEDS) {
    const d = world(w),
      x = dilemmas(d.initial, d.hero)[0];
    if (x?.wish.kind === kind) return { d, x };
  }
  throw new Error(`no world with a dear culprit behind ${kind}`);
}
const both = () => [find("avenge"), find("peace")];
const apply = (s: Session, ...ops: Op[]) => {
  for (const op of ops) applyOp(s.S, op, []);
};
const walkTo = (s: Session, d: Definition, id: string) =>
  apply(s, {
    op: "move",
    type: "at",
    from: d.hero,
    to: present(placeOf(s.S, id)),
  });
const release = (s: Session, p: string): Op[] =>
  one(s.S, "confinedIn", p)
    ? [{ op: "unlink", type: "confinedIn", from: p, to: "*" }]
    : [];
// The hero faces the culprit, knowing some facts.
function face({ d, x }: Found, ...facts: string[]) {
  const s = start(d, 1);
  s.pending = null;
  apply(
    s,
    ...release(s, x.culprit),
    ...facts.map((id): Op => ({ op: "reveal", id, discovered: true })),
  );
  walkTo(s, d, x.culprit);
  return s;
}
const actionsOn = (s: Session, d: Definition, target: string): Action[] =>
  situations(s, d)
    .filter((e) => e.target === target)
    .flatMap((e) => e.actions);
function act(s: Session, d: Definition, target: string, kind: string) {
  const a = present(actionsOn(s, d, target).find((y) => y.kind === kind));
  const open = must(d, s, { type: "open", target });
  return must(d, open, { type: "act", action: a.id });
}
const shields = (s: Session, d: Definition) =>
  asPerson(s.S, d.hero).values.filter((v) => v.kind === "shield");
const endingOf = (s: Session, type: string) =>
  present(s.endings.find((e) => e.type === type));

test("a dear culprit always leaves the hero a silent way and an honest one, both found out later", () => {
  for (const { d, x } of both()) {
    const s = start(d, 1);
    for (const type of ["silence", "amends"]) {
      const e = endingOf(s, type);
      assert.ok(e.plans?.length);
      assert.ok(!e.discovered);
    }
    const motive = present(motiveOf(d.initial, x.info));
    assert.ok(to(d.initial, "knows", motive).length > 1);
    assert.equal(shields(s, d).length, 0);
  }
});

test("nothing on screen tells who the culprit is before the hero learns it", () => {
  for (const { d, x } of both()) {
    const other = present(
      ofKind(d.initial, "person").find(
        (p) => p !== x.culprit && p !== d.hero && isFree(d.initial, p),
      ),
    );
    // Both worlds lose what the two know themselves, which decides what they can be asked about.
    const plain = structuredClone(d);
    for (const p of [x.culprit, other])
      for (const r of from(plain.initial, "knows", p))
        delete plain.initial.rels[r.id];
    const swapped = structuredClone(plain),
      h = present(
        swapped.past.find((y) => y.id === asInfo(d.initial, x.info).change),
      );
    h.actor = other;
    for (const i of ofKind(swapped.initial, "info")) {
      const e = asInfo(swapped.initial, i);
      if (e.change !== h.id) continue;
      if (e.disgraces) e.disgraces = other;
      e.by = other;
    }
    if (x.wish.kind === "avenge")
      asCreature(swapped.initial, x.wish.about).cause = other;
    assert.deepEqual(
      project(start(swapped, 1), swapped),
      project(start(plain, 1), plain),
    );
  }
});

test("learning the name adds a wish and a scene once, also after a reload", () => {
  for (const found of both()) {
    const { d, x } = found;
    const s = face(found, x.info);
    refreshEndings(s, d, "ch0");
    refreshEndings(s, d, "ch0");
    assert.equal(shields(s, d).length, 1);
    assert.equal(s.queue.filter((p) => p.type === "realize").length, 1);
    assert.ok(endingOf(s, "silence").discovered);
    assert.equal(s.endings.filter((e) => e.type === "silence").length, 1);
    s.pending = present(s.queue.shift());
    const loaded = parseSave(JSON.stringify(toSave(d, s))).session,
      v = project(loaded, d);
    assert.ok(v.mode === "field" && v.pending?.type === "realize");
    assert.ok(v.pending.text.includes(d.initial.ents[x.culprit].name));
    assert.match(present(v.objective), /／/);
    assert.equal(must(d, loaded, { type: "close" }).pending, null);
  }
});

test("a promise of silence is final, wins trust and rules out the truth", () => {
  for (const found of both()) {
    const { d, x } = found,
      motive = present(motiveOf(d.initial, x.info));
    const s = face(found, x.info, motive),
      before = feels(s.S, x.culprit, d.hero);
    const vow = present(
      actionsOn(s, d, x.culprit).find((a) => a.kind === "vow"),
    );
    assert.ok(vow.notes.includes("取り返しはつかない"));
    refreshEndings(s, d, "ch0"); // the hero takes in what they have learned
    s.queue = [];
    const after = act(s, d, x.culprit, "vow");
    assert.ok(prop(after.S, x.info, "vowed"));
    assert.ok(feels(after.S, x.culprit, d.hero) > before);
    assert.ok(!endingOf(after, "silence").satisfied, "a promise is a start");
    assert.equal(shields(after, d).length, 1);
    assert.ok(!evaluate(after.S, shields(after, d)[0].desired));
    assert.equal(endingOf(after, "amends").lost?.why, "vowed");
    // Wherever the hero goes, nobody can be told any more.
    for (const p of ofKind(after.S, "person")) {
      if (p === d.hero || !isFree(after.S, p)) continue;
      walkTo(after, d, p);
      for (const a of actionsOn(after, d, p))
        assert.ok(
          !["publish", "tell", "vow", "atone"].includes(a.kind) ||
            a.target !== x.info,
        );
    }
  }
});

test("moving the culprit to speak takes their reasons and trust, and leaves them their standing", () => {
  for (const found of both()) {
    const { d, x } = found,
      motive = present(motiveOf(d.initial, x.info));
    const offer = (s: Session) =>
      present(actionsOn(s, d, x.culprit).find((a) => a.kind === "atone"));
    assert.match(present(offer(face(found, x.info)).disabled), /なぜ/);
    const s = face(found, x.info, motive);
    apply(s, { op: "feel", from: x.culprit, to: d.hero, delta: 200 });
    assert.ok(!offer(s).disabled);
    const after = act(s, d, x.culprit, "atone");
    assert.ok(prop(after.S, x.info, "public"));
    assert.ok(!disgraced(after.S, x.culprit));
    assert.ok(endingOf(after, "amends").satisfied);
    assert.equal(endingOf(after, "silence").lost?.why, "exposed");
    if (x.wish.kind === "peace")
      assert.ok(evaluate(after.S, x.wish.desired), "the accuser hears it too");
  }
});

test("whoever is blamed can still take the blame after promising silence", () => {
  const found = find("peace"),
    { d, x } = found,
    q = x.wish.about;
  const s = face(found, x.info);
  apply(
    s,
    { op: "set", id: x.info, key: "vowed", value: true },
    ...release(s, q),
  );
  walkTo(s, d, q);
  const pleas = actionsOn(s, d, q).filter((a) => a.kind === "reconcile");
  assert.ok(pleas.some((a) => /詫び/.test(a.label)));
  assert.ok(!pleas.some((a) => /真相を伝え/.test(a.label)));
});

test("a beast killed in ignorance still leaves its traces for the hero to find", () => {
  const found = find("avenge"),
    { d, x } = found,
    beast = x.wish.about;
  assert.equal(releaseOf(d.initial, beast), x.info);
  const s = face(found, present(whereaboutsOf(d.initial, beast)));
  walkTo(s, d, beast);
  let now = act(s, d, beast, "slay");
  if (now.pending?.type === "prepare") {
    now = must(d, now, { type: "fight" });
    present(now.battle).outcome = "won";
    now = must(d, now, { type: "claim" });
  }
  assert.ok(!prop(now.S, beast, "alive"));
  assert.ok(prop(now.S, x.info, "discovered"));
  assert.equal(shields(now, d).length, 1);
  assert.ok([now.pending, ...now.queue].some((p) => p?.type === "realize"));
});

// Everybody who knows is asked to keep quiet, and the traces are removed.
function settleAll({ d, x }: Found, promised: Session) {
  let s = promised;
  const { people, trace } = threatsTo(s.S, x.info);
  const ready = () => {
    s.pending = null;
    s.queue = [];
  };
  for (const p of people) {
    ready();
    walkTo(s, d, p);
    apply(s, { op: "feel", from: p, to: d.hero, delta: 200 });
    s = act(s, d, p, "hush");
  }
  if (trace) {
    ready();
    apply(s, { op: "move", type: "at", from: d.hero, to: trace });
    s = act(s, d, x.info, "erase");
  }
  return s;
}

test("a promise is kept only once nobody is left to give it away", () => {
  for (const found of both()) {
    const { d, x } = found;
    const before = face(found, x.info);
    refreshEndings(before, d, "ch0");
    before.queue = [];
    const s = act(before, d, x.culprit, "vow"),
      { people, trace } = threatsTo(s.S, x.info);
    assert.ok(people.length);
    for (const p of people) assert.ok(s.seen.includes(p), "named by them");
    if (trace) assert.ok(s.knownPlaces.includes(trace));
    const leaves = (y: Session) => {
      const v = project({ ...y, pending: null }, d);
      assert.ok(v.mode === "field");
      const id = endingOf(y, "silence").id;
      return present(v.endings.find((e) => e.id === id)).leaves;
    };
    assert.equal(
      leaves(s).filter((l) => !l.ok).length,
      people.length + (trace ? 1 : 0),
    );
    const done = settleAll(found, s);
    assert.ok(prop(done.S, x.info, "kept"));
    assert.ok(endingOf(done, "silence").satisfied);
    assert.ok(leaves(done).every((l) => l.ok));
    assert.ok(evaluate(done.S, shields(done, d)[0].desired));
  }
});

test("a neglected secret gets about, with a warning, and a safe one never does", () => {
  for (const found of both()) {
    const { d, x } = found,
      promise = () => act(face(found, x.info), d, x.culprit, "vow");
    // Something harmless to do over and over.
    const pass = (from: Session, n: number) => {
      let s = from;
      for (let k = 0; k < n; k++) {
        s.pending = null;
        s.queue = [];
        const item = present(
          to(s.S, "ownedBy", d.hero)
            .map((r) => r.from)
            .concat(ofKind(s.S, "item"))[0],
        );
        apply(s, {
          op: "move",
          type: "at",
          from: item,
          to: present(placeOf(s.S, d.hero)),
        });
        const a = situations(s, d)
          .flatMap((e) => e.actions.map((y) => ({ e, y })))
          .find(({ y }) => ["pick", "take"].includes(y.kind) && !y.disabled);
        const { e, y } = present(a);
        s = must(d, s, { type: "open", target: e.target });
        s = must(d, s, { type: "act", action: y.id });
      }
      return s;
    };
    const early = pass(promise(), WHISPERS.leak - 1);
    assert.equal(early.history.filter((h) => h.kind === "murmur").length, 1);
    assert.ok(!prop(early.S, x.info, "public"));
    const late = pass(early, 1);
    assert.ok(late.history.some((h) => h.kind === "leak"));
    assert.ok(prop(late.S, x.info, "public"));
    assert.equal(endingOf(late, "silence").lost?.why, "exposed");
    const safe = pass(settleAll(found, promise()), WHISPERS.leak + 1);
    assert.ok(!prop(safe.S, x.info, "public"));
  }
});

// Somebody through whom the hero can make the deed known.
function publishing(found: Found) {
  const { d, x } = found,
    s = face(found, x.info);
  apply(s, { op: "reveal", id: x.info, evidence: true });
  s.seen.push(x.culprit);
  refreshEndings(s, d, "ch0");
  s.queue = [];
  for (const p of ofKind(s.S, "person")) {
    if (p === d.hero || p === x.culprit || !isFree(s.S, p)) continue;
    walkTo(s, d, p);
    const a = actionsOn(s, d, p).find(
      (y) => y.kind === "publish" && y.target === x.info,
    );
    if (a) return { s, a, p };
  }
  throw new Error("nobody to tell");
}

test("making the deed known says beforehand what it costs, and costs it", () => {
  for (const found of both()) {
    const { d, x } = found,
      name = d.initial.ents[x.culprit].name;
    const { s, a, p } = publishing(found);
    assert.ok(a.notes.some((n) => n.includes(name) && /恨まれる/.test(n)));
    assert.ok(
      a.notes.some((n) => n.includes(name) && /自分の願いは、二度と/.test(n)),
    );
    const before = feels(s.S, x.culprit, d.hero),
      held = ofKind(s.S, "office").filter(
        (o) => one(s.S, "heldBy", o) === x.culprit && s.seen.includes(o),
      ),
      after = act(s, d, p, "publish");
    assert.ok(feels(after.S, x.culprit, d.hero) <= Math.max(-100, before - 60));
    for (const o of held) {
      assert.notEqual(one(after.S, "heldBy", o), x.culprit);
      assert.ok(a.effects.some((e) => /座を追われる/.test(e)));
    }
    const shield = present(shields(after, d)[0]);
    assert.ok(impossible(after.S, shield.desired));
  }
});

test("what is foretold never touches on what the hero does not know", () => {
  for (const { d } of both()) {
    const s = start(d, 1),
      seen = new Set(s.seen);
    for (const e of situations(s, d))
      for (const a of e.actions)
        for (const q of ofKind(s.S, "person"))
          if (!seen.has(q) && q !== d.hero && isFree(s.S, q))
            assert.ok(
              !a.notes.some((n) => n.includes(d.initial.ents[q].name)),
              `${a.label}: ${a.notes}`,
            );
  }
});

test("the epilogue remembers how the hero dealt with the deed", () => {
  const { d, x } = find("avenge"),
    motive = present(motiveOf(d.initial, x.info));
  const tell = (s: Session) => {
    s.over = { ending: s.endings[0].id };
    const e = epilogue(s, d);
    return `${e.text}\n${present(e.people.find((p) => p.id === x.culprit)).text}`;
  };
  const ready = () => {
    const s = face({ d, x }, x.info, motive);
    s.seen.push(x.culprit);
    apply(s, { op: "feel", from: x.culprit, to: d.hero, delta: 200 });
    refreshEndings(s, d, "ch0");
    s.queue = [];
    return s;
  };
  const texts = [
    tell(ready()),
    tell(act(ready(), d, x.culprit, "vow")),
    tell(settleAll({ d, x }, act(ready(), d, x.culprit, "vow"))),
    tell(act(ready(), d, x.culprit, "atone")),
    (() => {
      const { s, p } = publishing({ d, x });
      return tell(act(s, d, p, "publish"));
    })(),
  ];
  for (const [i, t] of [
    /切り出せなかった/,
    /いつ漏れる.*怯え/s,
    /約束を.*負い目/s,
    /自ら語り終える.*信頼を取り戻し/s,
    /正しかったのか.*知れ渡り/s,
  ].entries())
    assert.match(texts[i], t);
});

test("a culprit who means nothing to the hero changes nothing", () => {
  const d = present(
    [9, 6, 10].map(world).find((y) => !dilemmas(y.initial, y.hero).length),
  );
  const s = start(d, 1);
  for (const id of ofKind(s.S, "info"))
    apply(s, { op: "reveal", id, discovered: true });
  refreshEndings(s, d, "ch0");
  assert.equal(shields(s, d).length, 0);
  assert.ok(!s.endings.some((e) => ["silence", "amends"].includes(e.type)));
});

test("the traces behind a closed road can be reached and removed in time", () => {
  const d = world(75),
    x = present(dilemmas(d.initial, d.hero)[0]);
  const S = d.initial,
    trace = present(threatsTo(S, x.info).trace),
    road = present(ofKind(S, "route").find((r) => prop(S, r, "sealed"))),
    keeper = present(controllerPerson(S, road)),
    blight = present(besetBy(S, road)[0]),
    helper = present(capHolders(S, "quell", blight)[0].who);
  let s = act(face({ d, x }, x.info), d, x.culprit, "vow");
  const clear = () => {
    s.pending = null;
    s.queue = [];
  };
  for (const p of threatsTo(s.S, x.info).people) {
    clear();
    walkTo(s, d, p);
    s = act(s, d, p, "hush");
  }
  clear();
  walkTo(s, d, keeper);
  s = act(s, d, road, "unseal");
  if (s.pending?.type === "prepare") {
    s = must(d, s, { type: "fight" });
    present(s.battle).outcome = "won";
    s = must(d, s, { type: "claim" });
  }
  assert.notEqual(s.pending?.type, "intercept", "beaten, they leave it open");
  clear();
  s = act(s, d, helper, "quell");
  assert.notEqual(s.pending?.type, "intercept");
  clear();
  assert.ok(!prop(s.S, road, "sealed") && !prop(s.S, road, "beset"));
  s = must(d, s, { type: "move", route: road });
  if (s.pending?.type === "encounter") {
    clear();
    apply(s, { op: "move", type: "at", from: d.hero, to: trace });
  }
  assert.equal(placeOf(s.S, d.hero), trace);
  s = act(s, d, x.info, "erase");
  assert.ok(prop(s.S, x.info, "kept"));
  assert.ok(!prop(s.S, x.info, "public"));
});
