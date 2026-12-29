// What the epilogue tells of the people who stayed where they were.

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/core/expr.ts";
import {
  applyOp,
  asInfo,
  asPerson,
  feels,
  isFree,
  ofKind,
  one,
  placeOf,
} from "../src/core/state.ts";
import { nameOf } from "../src/language/describe.ts";
import { epilogue } from "../src/simulation/epilogue.ts";
import { start } from "../src/simulation/session.ts";
import type { Change, Definition, Session } from "../src/types.ts";
import { present, world } from "./helpers.ts";

const SAMPLE = [2, 6, 9, 13, 14, 23, 34, 42].map(world);
const folk = (d: Definition) =>
  ofKind(d.initial, "person").filter(
    (p) => p !== d.hero && !d.initial.ents[p].historic && isFree(d.initial, p),
  );
// The text about p at the ending, with only `seen` known to the hero.
function tell(
  d: Definition,
  p: string,
  seen: string[],
  prepare: (s: Session) => void = () => {},
) {
  const s = start(d, 1);
  s.seen = [p, ...seen];
  s.over = { ending: s.endings[0].id };
  prepare(s);
  return present(epilogue(s, d).people.find((x) => x.id === p)).text;
}

test("a wish left open is told, and nothing the hero never came across is named", () => {
  let told = 0;
  for (const d of SAMPLE)
    for (const p of folk(d)) {
      const S = d.initial,
        open = asPerson(S, p).values.filter((v) => !evaluate(S, v.desired));
      // These two speak of what somebody is asking everybody about.
      if (open.some((v) => ["reunion", "truth"].includes(v.kind))) continue;
      const around = [placeOf(S, p), one(S, "staffs", p)].map((x) =>
        nameOf(S, x),
      );
      const text = tell(d, p, []),
        all = tell(d, p, Object.keys(S.ents));
      for (const v of open) {
        const n = nameOf(S, v.about);
        if (v.about === d.hero || v.about === p) continue;
        if (around.some((a) => a.includes(n))) continue;
        assert.ok(!text.includes(n), `${n}: ${text}`);
        if (all.includes(n)) told++;
      }
    }
  assert.ok(told >= 10, String(told));
});

test("worry for somebody ill gives way once they are well", () => {
  let checked = 0;
  for (const d of SAMPLE)
    for (const p of folk(d)) {
      const v = asPerson(d.initial, p).values.find(
        (x) =>
          x.kind === "loved" &&
          x.about !== d.hero &&
          isFree(d.initial, x.about),
      );
      if (!v) continue;
      const as = (ailing: boolean) =>
        tell(d, p, [v.about], (s) => {
          // Leave this as the only wish.
          asPerson(s.S, p).values = [structuredClone(v)];
          applyOp(
            s.S,
            { op: "set", id: v.about, key: "ailing", value: ailing },
            [],
          );
        });
      assert.match(as(true), /看病を続けた|身を案じ続けた/);
      assert.doesNotMatch(as(false), /看病|案じ/);
      checked++;
    }
  assert.ok(checked >= 5, String(checked));
});

test("whoever the hero set free remembers it, unless they resent the hero", () => {
  const d = SAMPLE[0],
    p = present(folk(d)[0]);
  const as = (feeling: number) =>
    tell(d, p, [], (s) => {
      asPerson(s.S, p).values = [];
      applyOp(
        s.S,
        {
          op: "feel",
          from: p,
          to: d.hero,
          delta: feeling - feels(s.S, p, d.hero),
        },
        [],
      );
      s.history.push({
        id: "test",
        kind: "unseal",
        actor: d.hero,
        target: "cell",
        diff: [{ key: `confinedIn:${p}>cell`, before: true, after: null }],
        causedBy: [],
        enabledBy: [],
        motiveIds: [],
      } as unknown as Change);
    });
  assert.match(as(20), /捕らわれていた日々/);
  assert.doesNotMatch(as(-20), /捕らわれていた日々/);
});

// One change made by the hero or somebody else, as the session would record it.
const change = (part: Partial<Change>) =>
  ({
    id: "test",
    means: "force",
    ops: [],
    diff: [],
    causedBy: [],
    enabledBy: [],
    motiveIds: [],
    seen: true,
    ...part,
  }) as unknown as Change;
const sway = (s: Session, d: Definition, p: string, to: number) =>
  applyOp(
    s.S,
    { op: "feel", from: p, to: d.hero, delta: to - feels(s.S, p, d.hero) },
    [],
  );

test("a death is told with whose hand it was, unless the hero cannot know", () => {
  const d = SAMPLE[0],
    [p, q] = folk(d),
    hero = nameOf(d.initial, d.hero);
  const as = (actor: string, seen: boolean) =>
    tell(d, p, [q], (s) => {
      s.S.ents[p].props.alive = false;
      s.history.push(
        change({
          kind: "slay",
          actor,
          target: p,
          seen,
          diff: [{ key: `${p}.alive`, before: true, after: false }],
        }),
      );
    });
  assert.ok(as(d.hero, true).includes(`${hero}の手にかかって`));
  assert.ok(as(q, true).includes(`${nameOf(d.initial, q)}に命を奪われた`));
  assert.ok(!as(q, false).includes(nameOf(d.initial, q)));
});

test("a grudge names the item taken, but a death weighs more", () => {
  let checked = 0;
  for (const d of SAMPLE)
    for (const p of folk(d)) {
      const S = d.initial,
        item = ofKind(S, "item").find((i) => one(S, "ownedBy", i) === p),
        dead = folk(d).find((q) => q !== p);
      if (!item || !dead) continue;
      const key = `feels:${p}>${d.hero}`;
      const as = (killed: boolean) =>
        tell(d, p, [], (s) => {
          sway(s, d, p, -60);
          applyOp(
            s.S,
            { op: "unlink", type: "ownedBy", from: item, to: p },
            [],
          );
          s.history.push(
            change({
              kind: "receive",
              actor: d.hero,
              target: item,
              diff: [
                { key: `ownedBy:${item}>${p}`, before: true, after: null },
                { key, before: 0, after: -40 },
              ],
            }),
          );
          if (killed)
            s.history.push(
              change({
                kind: "slay",
                actor: d.hero,
                target: dead,
                diff: [{ key, before: -40, after: -60 }],
              }),
            );
        });
      assert.ok(as(false).includes(`${nameOf(S, item)}を奪われた`));
      assert.ok(as(true).includes(`${nameOf(S, dead)}の命を奪った`));
      checked++;
    }
  assert.ok(checked >= 5, String(checked));
});

test("why somebody was locked up is told only once the hero knows it", () => {
  let checked = 0;
  for (const d of SAMPLE)
    for (const h of d.past) {
      const S = d.initial,
        p = h.target,
        info = ofKind(S, "info").find(
          (i) => asInfo(S, i).fact === "motive" && asInfo(S, i).change === h.id,
        );
      if (h.kind !== "confine" || !info || !one(S, "confinedIn", p)) continue;
      const as = (discovered: boolean) =>
        tell(d, p, [], (s) => {
          Object.assign(s.S.ents[info].props, { discovered, public: false });
        });
      assert.match(as(true), /捕ら(われた|えた)のは、/);
      assert.doesNotMatch(as(false), /捕ら(われた|えた)のは、/);
      checked++;
    }
  assert.ok(checked >= 2, String(checked));
});

test("an ailment is told by its cause, and not twice", () => {
  const kinds = new Set<string>();
  for (const d of SAMPLE)
    for (const p of folk(d)) {
      const { lifeline, values } = asPerson(d.initial, p);
      if (!lifeline || one(d.initial, "staffs", p) === lifeline) continue;
      const wish = values.find(
        (v) => v.kind === "lifeline" && v.about === lifeline,
      );
      if (!wish) continue;
      const as = (wished: boolean, ill: boolean) =>
        tell(d, p, [lifeline], (s) => {
          asPerson(s.S, p).values = wished ? [structuredClone(wish)] : [];
          Object.assign(s.S.ents[lifeline].props, { working: false });
          Object.assign(s.S.ents[p].props, { ailing: true, illness: ill });
          for (const x of ofKind(s.S, "phenomenon"))
            s.S.ents[x].props.strength = 0;
        });
      const suffering = as(true, false);
      if (!suffering.includes("に耐える日々")) continue; // a facility that never ran
      assert.doesNotMatch(suffering, /止まったままで|病は|不調/);
      assert.match(as(true, true), /病/);
      assert.ok(
        as(false, false).includes(
          `${nameOf(d.initial, lifeline)}が止まったままで、`,
        ),
      );
      kinds.add(lifeline);
    }
  assert.ok(kinds.size >= 3, String(kinds.size));
});

test("a wish that came true credits the hero only if its holder knows of the deed", () => {
  let checked = 0;
  for (const d of SAMPLE)
    for (const p of folk(d)) {
      const wish = asPerson(d.initial, p).values.find(
        (v) => v.kind === "relic" && evaluate(d.initial, v.desired),
      );
      if (!wish) continue;
      const as = (feeling: number, known: boolean) =>
        tell(d, p, [wish.about], (s) => {
          asPerson(s.S, p).values = [structuredClone(wish)];
          sway(s, d, p, feeling);
          s.history.push(
            change({
              kind: "give",
              actor: d.hero,
              target: wish.about,
              observers: known ? [p] : [],
              diff: [
                {
                  key: `ownedBy:${wish.about}>${p}`,
                  before: null,
                  after: true,
                },
              ],
            }),
          );
        });
      const back = `手元に戻った${nameOf(d.initial, wish.about)}`;
      for (const [feeling, known] of [
        [20, true],
        [20, false],
        [-20, true],
        [60, true],
      ] as const)
        assert.ok(as(feeling, known).includes(back));
      assert.match(as(20, true), /働きだったこと/);
      assert.doesNotMatch(as(20, false), /働きだったこと|おかげだとは/);
      assert.match(as(-20, true), /おかげだとは、認めよう/);
      // The gift itself is not told a second time.
      assert.doesNotMatch(as(60, true), /から受け取った|働きだったこと/);
      checked++;
    }
  assert.ok(checked >= 5, String(checked));
});
