// The words around a promise to see a deed punished, and what the epilogue and the record keep of it.

import assert from "node:assert/strict";
import { test } from "node:test";
import { wrongOf } from "../src/core/guilt.ts";
import { alive, feels } from "../src/core/state.ts";
import { eventNoun, nameOf } from "../src/language/describe.ts";
import { chronicle, epilogue } from "../src/simulation/epilogue.ts";
import { greeting } from "../src/simulation/greeting.ts";
import { project } from "../src/simulation/project.ts";
import { promiseScene } from "../src/simulation/promises.ts";
import type { Session } from "../src/types.ts";
import { must, present } from "./helpers.ts";
import {
  act,
  actions,
  apply,
  type Case,
  ending,
  exposed,
  find,
  goTo,
  meet,
  promised,
  punish,
} from "./wronged.ts";

const names = (c: Case) => {
  const n = (id: string) => nameOf(c.d.initial, id),
    { deed } = present(wrongOf(c.d.initial, c.d, c.info));
  return {
    hero: n(c.d.hero),
    victim: n(c.victim),
    by: n(c.by),
    lost: n(deed.target),
    deed: eventNoun(c.d.initial, deed),
  };
};
const last = (s: Session, kind: string) =>
  present(s.history.findLast((h) => h.kind === kind));
const scene = (s: Session, c: Case, kind: string) =>
  promiseScene(s, c.d, last(s, kind));
// The hero cares for the culprit as for one of their own.
const cherish = (s: Session, c: Case) =>
  apply(s, {
    op: "feel",
    from: c.d.hero,
    to: c.by,
    delta: 60 - feels(s.S, c.d.hero, c.by),
  });
// The end of the story as it stands, whichever ending that is.
function close(s: Session, c: Case) {
  s.seen = [...new Set([...s.seen, c.victim, c.by])];
  s.over = { ending: s.endings[0].id };
  const e = epilogue(s, c.d);
  return {
    hero: e.text,
    of: (p: string) => present(e.people.find((x) => x.id === p)).text,
  };
}

test("words follow what was done and what the culprit is to the hero", () => {
  const c = find(true, true),
    n = names(c),
    s = promised(c);
  assert.match(scene(s, c, "pledge"), new RegExp(`「.*${n.lost}.*」$`));
  const dear = exposed(c);
  cherish(dear, c);
  assert.match(
    scene(act(dear, c, "pledge"), c, "pledge"),
    new RegExp(`${n.hero}の胸に、.*${n.by}の顔が浮かんだ。$`),
  );
  const theft = find(false, true),
    t = promised(theft, -10);
  assert.notEqual(
    scene(t, theft, "pledge").split("「")[1],
    scene(s, c, "pledge").split("「")[1],
  );
});

test("the wronged name what they cannot let rest", () => {
  const c = find(true, true),
    s = exposed(c);
  goTo(s, c.d, c.victim);
  assert.match(
    greeting(s, c.d, c.victim),
    new RegExp(`${names(c).lost}は、もう帰ってこない`),
  );
});

test("the report shows the answer, the record only the act and the deed", () => {
  const c = find(true, true),
    n = names(c),
    s = exposed(c);
  goTo(s, c.d, c.victim);
  const a = present(actions(s, c).find((x) => x.kind === "pledge"));
  let now = must(c.d, s, { type: "open", target: c.victim });
  now = must(c.d, now, { type: "act", action: a.id });
  while (now.pending?.type === "offer")
    now = must(c.d, now, { type: "offer", accept: false });
  const vm = project(now, c.d);
  assert.ok(vm.mode === "field" && vm.pending?.type === "report");
  const shown = JSON.stringify(vm.pending);
  assert.ok(shown.includes(scene(now, c, "pledge").slice(0, 12)));
  const record = chronicle(now, c.d).map((x) => x.text);
  assert.ok(
    record.includes(
      `${n.hero}が${n.victim}に、${n.deed}をめぐる${n.by}への裁きを約束した。`,
    ),
    record.at(-1),
  );
});

test("a punishment is recorded with the promise only while one binds the hero", () => {
  const c = find(true, true),
    n = names(c),
    s = punish(meet(c, promised(c)), c, "confine"),
    text = (x: Session) =>
      present(chronicle(x, c.d).find((h) => h.id === last(x, "confine").id))
        .text;
  assert.ok(text(s).includes(`${n.victim}との約束を果たすため、`), text(s));
  assert.match(scene(s, c, "confine"), /に知らせるだけだ。$/);
  // The same act without the promise before it.
  const bare = structuredClone(s);
  bare.history = bare.history.filter((h) => h.kind !== "pledge");
  assert.ok(!text(bare).includes("約束"));
  assert.equal(scene(bare, c, "confine"), "");
});

test("the epilogue tells how each promise ended", () => {
  const c = find(true, true),
    n = names(c);
  const open = close(promised(c), c);
  assert.match(open.hero, /果たされないまま残った/);

  const held = punish(meet(c, promised(c)), c, "confine"),
    untold = close(structuredClone(held), c);
  assert.match(untold.hero, /告げる日は来なかった/);
  assert.match(untold.of(c.by), new RegExp(`${n.lost}を死なせた罪を償う`));

  const kept = act(held, c, "redress"),
    other = close(structuredClone(kept), c);
  assert.match(other.hero, /守り通した/);
  assert.match(other.of(c.victim), new RegExp(`${n.lost}の墓前に報告した`));
  // Ending on the promise itself says so in the title.
  const own = must(c.d, kept, { type: "finalize", ending: ending(kept).id });
  assert.ok(!epilogue(own, c.d).text.includes("守り通した"));

  const back = close(act(promised(c), c, "withdraw"), c);
  assert.match(back.hero, /取り下げた日のこと/);

  const calm = exposed(c);
  apply(calm, { op: "feel", from: c.victim, to: c.d.hero, delta: 60 });
  const talked = close(act(calm, c, "dissuade"), c);
  assert.match(talked.of(c.victim), /裁きを口にすることは、もうなかった/);
  assert.ok(!talked.hero.includes("約束"));
});

test("punishing somebody dear leaves its mark on the hero", () => {
  const c = find(true, true),
    s = promised(c);
  cherish(s, c);
  const held = punish(meet(c, s), c, "confine");
  assert.match(scene(held, c, "confine"), /まっすぐ見られなかった/);
  const e = close(act(held, c, "redress"), c);
  assert.match(e.hero, /誰にも語らなかった/);
  assert.match(e.of(c.by), /その扉の前まで足を運んだ/);
});

test("a victim who dies takes the promise along", () => {
  const c = find(true, true),
    s = promised(c);
  apply(s, { op: "set", id: c.victim, key: "alive", value: false });
  assert.ok(!alive(s.S, c.victim));
  assert.match(close(s, c).hero, /果たされなかった約束だけが残った/);
});
