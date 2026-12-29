// The wishes people have told the hero of, and what may be known of them later.

import assert from "node:assert/strict";
import { test } from "node:test";
import { stream } from "../src/core/rng.ts";
import { asPerson, one } from "../src/core/state.ts";
import { parseSave, SaveError, toSave } from "../src/persistence/storage.ts";
import { heardWish, listen } from "../src/simulation/greeting.ts";
import { project } from "../src/simulation/project.ts";
import { reduce, start } from "../src/simulation/session.ts";
import type { Change, Definition, Session } from "../src/types.ts";
import { must, present, randomCommand, world } from "./helpers.ts";

const SAMPLE = [2, 6, 9, 13, 14, 23].map(world);
const field = (s: Session, d: Definition) => {
  const v = project(s, d);
  assert.ok(v.mode === "field");
  return v;
};
const listed = (s: Session, d: Definition, p: string) =>
  present(field(s, d).people.find((x) => x.id === p)).wish;
// Opens everybody at the starting place in turn until somebody speaks of a wish about a facility.
function told() {
  for (const d of SAMPLE) {
    const s = must(d, start(d, 1), { type: "close" });
    for (const { id } of field(s, d).place.people) {
      const { session: o, error } = reduce(d, s, { type: "open", target: id }),
        h = error ? undefined : o.heard?.[id],
        v = h && heardWish(o.S, id, h);
      if (v && o.S.ents[v.about].kind === "facility") return { d, s, o, id, v };
    }
  }
  throw new Error("nobody speaks of a facility");
}

test("a wish is listed once it was told, and stays in sight during the talk", () => {
  const { d, s, o, id } = told();
  assert.equal(listed(s, d, id), null);
  const P = field(o, d).pending;
  assert.ok(P?.type === "person" && P.wish);
  assert.deepEqual(listed(o, d, id), { text: P.wish, done: false });
});

test("what happens out of sight does not show in the list", () => {
  const { d, o, id, v } = told(),
    s = must(d, o, { type: "close" }),
    { about } = v;
  const after = (part: Partial<Change>, elsewhere: boolean) => {
    const x = structuredClone(s);
    x.S.ents[about].props.working = true;
    if (elsewhere) {
      // The hero is somewhere else than the facility.
      const place = present(
        Object.values(x.S.ents).find(
          (e) => e.kind === "place" && e.id !== one(x.S, "at", about),
        ),
      ).id;
      for (const [key, r] of Object.entries(x.S.rels))
        if (r.type === "at" && r.from === d.hero) delete x.S.rels[key];
      const key = `at:${d.hero}>${place}`;
      x.S.rels[key] = { id: key, type: "at", from: d.hero, to: place };
      x.S = structuredClone(x.S);
    }
    const change = {
      actor: "nobody",
      diff: [{ key: `${about}.working`, before: false, after: true }],
      ...part,
    } as unknown as Change;
    listen(x, d, [change], null);
    return present(x.heard)[id].done;
  };
  assert.equal(after({}, true), false);
  assert.equal(after({ seen: true }, true), true);
  assert.equal(after({ actor: d.hero }, true), true);
  assert.equal(
    after({}, false),
    one(s.S, "at", about) === one(s.S, "at", d.hero),
  );
});

test("told wishes survive saving, and saves without them still load", () => {
  const { d, o, id } = told();
  const text = JSON.stringify(toSave(d, o));
  assert.deepEqual(parseSave(text).session.heard, o.heard);
  const old = JSON.parse(text);
  delete old.session.heard;
  const loaded = parseSave(JSON.stringify(old)).session;
  assert.equal(listed(loaded, d, id), null);
  const again = must(d, must(d, loaded, { type: "close" }), {
    type: "open",
    target: id,
  });
  assert.ok(listed(again, d, id));
  const broken = JSON.parse(text);
  broken.session.heard = { [id]: { wish: 3 } };
  assert.throws(() => parseSave(JSON.stringify(broken)), SaveError);
});

test("along a random walk every listed wish belongs to somebody who was spoken to", () => {
  let some = 0;
  for (const d of SAMPLE.slice(0, 4)) {
    let s = start(d, 3);
    const r = stream("heard", d.worldSeed);
    for (let i = 0; i < 80; i++) {
      const c = randomCommand(d, s, r);
      if (!c) break;
      const x = reduce(d, s, c);
      if (!x.error) s = x.session;
      if (s.over) break;
      const opened = new Set(
        s.commands.map((k) => ("target" in k ? k.target : undefined)),
      );
      for (const p of Object.keys(s.heard ?? {})) {
        assert.ok(opened.has(p));
        assert.ok(
          asPerson(s.S, p).values.some((v) => v.id === s.heard?.[p].wish),
        );
        some++;
      }
    }
  }
  assert.ok(some > 0);
});
