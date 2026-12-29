// What the hero is told about roads that are blocked.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyOp,
  asInfo,
  asPerson,
  asRoute,
  from,
  ofKind,
  placeOf,
  prop,
  routeBlockers,
} from "../src/core/state.ts";
import { siteOf } from "../src/core/writers.ts";
import { situations } from "../src/simulation/actions.ts";
import { wayHints } from "../src/simulation/hints.ts";
import { project } from "../src/simulation/project.ts";
import { start } from "../src/simulation/session.ts";
import type { Definition, Session } from "../src/types.ts";
import { present, walk, world } from "./helpers.ts";

const field = (s: Session, d: Definition) => {
  const v = project({ ...s, pending: null }, d);
  assert.ok(v.mode === "field");
  return v;
};
const idOf = (d: Definition, name: string) =>
  present(Object.values(d.initial.ents).find((e) => e.name === name)).id;

test("a blocked road names a helper only after the hero has found them", () => {
  const d = world(75),
    s = start(d, 1),
    helper = idOf(d, "ウウン"),
    home = present(placeOf(s.S, helper)),
    road = idOf(d, "宵の接舷路"),
    beyond = idOf(d, "氷苔の漂流船");
  s.pending = null;
  applyOp(s.S, { op: "move", type: "at", from: d.hero, to: home }, []);
  s.seen.push(road);
  s.knownPlaces.push(beyond);
  const hints = () =>
    present(field(s, d).place.exits.find((x) => x.route === road)).hints;
  assert.equal(hints().length, routeBlockers(s.S, road).length);
  assert.ok(hints().every((t) => /まだ見つかっていない/.test(t)));
  s.seen.push(helper, idOf(d, "キテル"));
  s.visited.push(home);
  assert.match(hints().join(), /ここにいるキテルに.*ここにいるウウンなら/);
  const far = present(field(s, d).map.places.find((p) => p.id === beyond));
  assert.match(present(far.barrier), /閉ざされている.*キテル.*ウウン/);
});

test("hints never name anybody the hero has neither met nor heard of", () => {
  let hinted = 0;
  for (const w of [0, 3, 23, 75]) {
    const d = world(w);
    walk(d, start(d, 1), 50, `hints${w}`, (s) => {
      if (s.over || s.battle) return;
      const v = field(s, d),
        text = [
          ...v.place.exits.flatMap((x) => x.hints),
          ...v.map.places.map((p) => p.barrier ?? ""),
        ].join();
      if (text) hinted++;
      for (const x of v.place.exits) assert.equal(x.open, !x.hints.length);
      const heard = new Set(
        ofKind(s.S, "info")
          .filter((i) => prop(s.S, i, "discovered") || prop(s.S, i, "public"))
          .map((i) => asInfo(s.S, i).holder),
      );
      for (const p of ofKind(s.S, "person"))
        if (p !== d.hero && !s.seen.includes(p) && !heard.has(p))
          assert.ok(!text.includes(present(s.S.ents[p].name)), text);
    });
  }
  assert.ok(hinted > 20);
});

test("a hint about a calamity tells where it can be quelled", () => {
  const d = world(0),
    s = start(d, 1),
    blight = idOf(d, "錆の砂塵"),
    road = from(s.S, "blocks", blight)[0].to,
    site = present(siteOf(s.S, blight)),
    name = present(s.S.ents[site].name),
    end = asRoute(s.S, road).a,
    helper = present(
      ofKind(s.S, "person").find((p) => p !== d.hero && prop(s.S, p, "alive")),
    );
  const go = (to: string) =>
    applyOp(s.S, { op: "move", type: "at", from: d.hero, to }, []);
  const hint = () => wayHints(s, d, road).join("。");
  const offered = () =>
    situations(s, d).some((e) =>
      e.actions.some((a) => a.kind === "quell" && a.target === blight),
    );
  s.pending = null;
  s.seen.push(road, blight, helper);
  s.visited = [end];
  s.knownPlaces = [end];
  applyOp(s.S, { op: "move", type: "at", from: helper, to: end }, []);
  go(end);

  asPerson(s.S, helper).caps.push({ op: "quell" });
  assert.match(hint(), /居場所は、まだわからない/);
  assert.ok(!hint().includes(name));
  s.knownPlaces.push(site);
  assert.ok(hint().includes(`錆の砂塵の居場所は、${name}だ`), hint());

  asPerson(s.S, d.hero).caps.push({ op: "quell" });
  assert.ok(hint().includes(`${name}へ行けば、今の自分たちの手で`), hint());
  assert.ok(!offered());
  s.knownPlaces = s.knownPlaces.filter((p) => p !== site);
  assert.match(hint(), /居場所を突き止めれば、今の自分たちの手で/);
  assert.ok(!hint().includes(name));
  go(site);
  assert.match(hint(), /ここで、今の自分たちの手で/);
  assert.ok(offered());
});
