// The first words of people when the hero turns to them.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyOp,
  asPerson,
  feels,
  isFree,
  ofKind,
  one,
} from "../src/core/state.ts";
import { nameOf } from "../src/language/describe.ts";
import { greeting } from "../src/simulation/greeting.ts";
import { start } from "../src/simulation/session.ts";
import type { Change, Definition, Session } from "../src/types.ts";
import { must, world } from "./helpers.ts";

const SAMPLE = [2, 6, 9, 13, 14, 23, 34, 42].map(world);
const folk = (d: Definition) =>
  ofKind(d.initial, "person").filter(
    (p) =>
      p !== d.hero &&
      !d.initial.ents[p].historic &&
      isFree(d.initial, p) &&
      !asPerson(d.initial, p).suspects,
  );
const sway = (s: Session, d: Definition, p: string, to: number) =>
  applyOp(
    s.S,
    { op: "feel", from: p, to: d.hero, delta: to - feels(s.S, p, d.hero) },
    [],
  );
// The hero gives an item to p, or takes it away.
function handOver(
  s: Session,
  d: Definition,
  p: string,
  item: string,
  gained: boolean,
) {
  const [from, to] = gained ? [d.hero, p] : [p, d.hero];
  applyOp(s.S, { op: "move", type: "ownedBy", from: item, to }, []);
  s.history.push({
    id: "test",
    kind: gained ? "give" : "receive",
    means: gained ? "direct" : "force",
    actor: d.hero,
    target: item,
    diff: [
      { key: `ownedBy:${item}>${from}`, before: true, after: null },
      { key: `ownedBy:${item}>${to}`, before: null, after: true },
      {
        key: `feels:${p}>${d.hero}`,
        before: 0,
        after: gained ? 20 : -40,
      },
    ],
  } as unknown as Change);
}

test("people remember a gift and a robbery", () => {
  let checked = 0;
  for (const d of SAMPLE)
    for (const p of folk(d)) {
      const item = ofKind(d.initial, "item").find(
        (i) => one(d.initial, "ownedBy", i) === p,
      );
      if (!item) continue;
      const as = (gained: boolean) => {
        const s = start(d, 1);
        handOver(s, d, p, item, gained);
        sway(s, d, p, gained ? 20 : -40);
        return greeting(s, d, p);
      };
      assert.ok(as(true).includes(`渡した${nameOf(d.initial, item)}`));
      assert.match(as(false), /荷を背に隠した/);
      assert.doesNotMatch(as(false), /「/); // no wish is shared with an enemy
      checked++;
    }
  assert.ok(checked >= 5, String(checked));
});

test("strangers are caught in the middle of their own work", () => {
  const texts = new Set<string>();
  for (const d of SAMPLE)
    for (const p of folk(d)) {
      const s = start(d, 1);
      sway(s, d, p, 0);
      s.S.ents[p].props.ailing = false;
      const [mood] = greeting(s, d, p).split("。");
      texts.add(mood.replace(nameOf(d.initial, p), ""));
    }
  assert.ok(texts.size >= 12, String(texts.size));
});

test("going on with the same talk is not another greeting", () => {
  let checked = 0;
  for (const d of SAMPLE) {
    const s = start(d, 1),
      p = folk(d).find((q) => one(s.S, "at", q) === one(s.S, "at", d.hero));
    if (!p) continue;
    s.pending = null;
    const opened = must(d, s, { type: "open", target: p }),
      back = structuredClone(opened);
    back.focus = p;
    back.commands.push({ type: "close" });
    assert.equal(greeting(back, d, p), "");
    // Turning to them anew is a greeting again, even if the last talk was with them.
    const again = structuredClone(back);
    again.commands.push({ type: "open", target: p });
    assert.ok(greeting(again, d, p).startsWith(nameOf(d.initial, p)));
    // What has just been done to them still shows.
    const item = ofKind(d.initial, "item").find(
      (i) => one(d.initial, "ownedBy", i) === p,
    );
    if (item) {
      sway(back, d, p, 20);
      handOver(back, d, p, item, true);
      assert.match(greeting(back, d, p), /顔をほころばせた。$/);
    }
    checked++;
  }
  assert.ok(checked >= 3, String(checked));
});
