// What the epilogue tells of the people who stayed where they were.

import assert from "node:assert/strict";
import { test } from "node:test";
import { evaluate } from "../src/core/expr.ts";
import {
  applyOp,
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
