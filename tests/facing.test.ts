// What is told of meetings on the road, of the moment before a fight and of the cards that follow.

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyOp,
  asCreature,
  asRoute,
  ofKind,
  one,
  passable,
} from "../src/core/state.ts";
import { nameOf } from "../src/language/describe.ts";
import { encounterText, prepareText } from "../src/simulation/facing.ts";
import { project } from "../src/simulation/project.ts";
import { reduce, start } from "../src/simulation/session.ts";
import type {
  Command,
  Definition,
  EncounterPending,
  Session,
} from "../src/types.ts";
import { must, present, walk, world } from "./helpers.ts";

const SAMPLE = [2, 6, 9, 13, 14, 23].map(world);
const wild = (d: Definition) =>
  ofKind(d.initial, "creature").filter((c) => !asCreature(d.initial, c).plight);
const meeting = (s: Session, who: string): EncounterPending => ({
  type: "encounter",
  kind: "creature",
  who,
  route: present(one(s.S, "at", who)),
  to: "",
});

test("a beast met again remembers how the hero got past it", () => {
  const d = present(SAMPLE.find((x) => wild(x).length > 1)),
    s = start(d, 1),
    [a, b] = wild(d),
    P = meeting(s, a),
    told = (...commands: Command[]) => encounterText({ ...s, commands }, d, P),
    move: Command = { type: "move", route: P.route },
    by = (action: string): Command => ({ type: "encounter", action });
  const first = told(move);
  assert.ok(first.includes(nameOf(s.S, a)));
  assert.match(told(move, by("feed"), move), /餌/);
  assert.match(told(move, by("slip"), move), /すり抜け/);
  assert.match(told(move, by("fight"), { type: "withdraw" }), /いったん離れた/);
  // What happened on another road is no memory of this one.
  const other: Command = { type: "move", route: meeting(s, b).route };
  assert.equal(told(other, by("feed"), move), first);
});

test("only a fight that was begun teaches the hero something", () => {
  const d = present(SAMPLE.find((x) => wild(x).length)),
    s = start(d, 1),
    back = meeting(s, wild(d)[0]),
    told = (type: "retreat" | "withdraw") => {
      const action = { id: "fight", label: "" };
      return prepareText(
        { ...s, commands: [{ type }, { type: "encounter", action: "fight" }] },
        d,
        {
          type: "prepare",
          foe: back.who,
          battleId: "bt1",
          onWin: { type: "encounter", back, action },
        },
      );
    };
  assert.match(told("retreat"), /手の内/);
  assert.doesNotMatch(told("withdraw"), /手の内/);
});

test("the temper of a beast of the past stays hidden before the fight", () => {
  let some = 0;
  for (const d of SAMPLE)
    for (const foe of ofKind(d.initial, "creature")) {
      if (!asCreature(d.initial, foe).plight) continue;
      const s = start(d, 1),
        texts = (["hungry", "territorial", "wary"] as const).map((temper) => {
          asCreature(s.S, foe).temper = temper;
          return prepareText(s, d, {
            type: "prepare",
            foe,
            battleId: "bt1",
            onWin: { type: "act", target: foe, action: {} as never },
          });
        });
      assert.equal(new Set(texts).size, 1);
      some++;
    }
  assert.ok(some > 0);
});

test("the texts of a random walk are whole sentences", () => {
  const seen = new Set<string>();
  for (const d of SAMPLE.slice(0, 4))
    walk(d, start(d, 5), 120, `facing${d.worldSeed}`, (_, __, r) => {
      const v = project(r.session, d);
      if (v.mode !== "field" || !v.pending) return;
      const P = v.pending;
      if (P.type !== "encounter" && P.type !== "prepare" && P.type !== "offer")
        return;
      assert.match(P.text, /。$/);
      assert.doesNotMatch(P.text, /undefined|null|。。|、、/);
      seen.add(P.type);
    });
  assert.deepEqual([...seen].sort(), ["encounter", "offer", "prepare"]);
});

test("a road is no longer called dangerous once the hero has rid it of its beast", () => {
  const warned = (s: Session, d: Definition, route: string) => {
    const v = project(s, d);
    assert.ok(v.mode === "field");
    return present(
      v.place.exits.find((x) => x.route === route),
    ).warnings.includes("危険が多い道");
  };
  let some = 0;
  for (const d of SAMPLE)
    for (const who of wild(d)) {
      const route = present(one(d.initial, "at", who)),
        R = asRoute(d.initial, route);
      if (R.props.danger < 2 || R.oneway || R.props.hidden) continue;
      if (!passable(d.initial, route)) continue;
      const s = start(d, 1);
      applyOp(s.S, { op: "move", type: "at", from: d.hero, to: R.a }, []);
      s.seen.push(route, R.a, R.b);
      assert.ok(warned(s, d, route));

      // A beast that is merely gone must not show: the hero has no way to know.
      const gone = structuredClone(s);
      applyOp(gone.S, { op: "retire", id: who }, []);
      assert.ok(warned(gone, d, route));

      const met = (): Session => ({
        ...structuredClone(s),
        pending: { ...meeting(s, who), to: R.b },
      });
      const fight = must(d, met(), { type: "encounter", action: "fight" });
      const battle = must(d, fight, { type: "fight" });
      present(battle.battle).outcome = "won";
      assert.ok(!warned(must(d, battle, { type: "claim" }), d, route));

      const calmed = reduce(d, met(), { type: "encounter", action: "calm" });
      if (!calmed.error) assert.ok(!warned(calmed.session, d, route));
      const slipped = reduce(d, met(), { type: "encounter", action: "slip" });
      if (!slipped.error) assert.ok(warned(slipped.session, d, route));
      some++;
    }
  assert.ok(some > 0);
});
