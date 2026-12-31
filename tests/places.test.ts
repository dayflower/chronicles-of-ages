import assert from "node:assert/strict";
import test from "node:test";
import { stream } from "../src/core/rng.ts";
import { placeOf } from "../src/core/state.ts";
import { MEDIA, PRINCIPLES } from "../src/data/semantics.ts";
import { routeBend } from "../src/presentation/art.ts";
import { LANDS } from "../src/presentation/lands.ts";
import { FACILITIES } from "../src/presentation/places.ts";
import { mapFrame } from "../src/presentation/views.ts";
import { project } from "../src/simulation/project.ts";
import { start } from "../src/simulation/session.ts";
import { must, present, randomCommand, world } from "./helpers.ts";

test("every facility in the dictionary has a building", () => {
  assert.deepEqual(
    Object.keys(FACILITIES).sort(),
    PRINCIPLES.flatMap((p) => p.facility).sort(),
  );
});

test("every kind of place in the dictionary has a land of its own", () => {
  assert.deepEqual(
    Object.keys(LANDS).sort(),
    MEDIA.flatMap((m) => m.places).sort(),
  );
  for (const [noun, land] of Object.entries(LANDS)) {
    const draw = (id: string) => JSON.stringify(land(stream("site", 1, id)));
    assert.equal(draw("pl0"), draw("pl0"));
    assert.notEqual(draw("pl0"), draw("pl1"), noun);
    assert.doesNotMatch(draw("pl0"), /NaN|undefined|Infinity/);
  }
});

test("the map names the land and the known facility of every place", () => {
  for (const seed of [3, 8]) {
    const def = world(seed),
      r = stream("map-test", seed);
    let ses = start(def, 1),
      facilities = 0;
    for (let i = 0; i < 40; i++) {
      const vm = project(ses, def);
      if (vm.mode === "field")
        for (const p of vm.map.places) {
          assert.ok(p.noun && p.noun in LANDS, p.name);
          const known = Object.values(ses.S.ents).some(
            (e) =>
              e.kind === "facility" &&
              ses.seen.includes(e.id) &&
              placeOf(ses.S, e.id) === p.id,
          );
          assert.equal(p.facility !== null, known, p.name);
          assert.deepEqual(
            p.facilities.map((f) => f.name),
            Object.values(ses.S.ents)
              .filter(
                (e) =>
                  e.kind === "facility" &&
                  ses.seen.includes(e.id) &&
                  placeOf(ses.S, e.id) === p.id,
              )
              .map((e) => e.name),
          );
          if (p.facility && p.facility !== "cell") {
            assert.ok(p.facility in FACILITIES, p.facility);
            assert.equal(typeof p.working, "boolean");
            facilities++;
          }
        }
      const next = randomCommand(def, ses, r);
      if (!next) break;
      ses = must(def, ses, next);
    }
    assert.ok(facilities > 0);
  }
});

test("places leave each other room for a picture and its name", () => {
  for (const seed of [3, 8]) {
    const { width, height, pos } = world(seed).map,
      all = Object.values(pos);
    for (const p of all) {
      assert.ok(p.x >= 0 && p.x <= width && p.y >= 0 && p.y <= height);
      for (const q of all)
        assert.ok(
          p === q || Math.abs(p.x - q.x) >= 100 || Math.abs(p.y - q.y) >= 66,
          `seed ${seed}`,
        );
    }
  }
});

test("a large map opens around the hero, and can be seen whole", () => {
  const def = world(8),
    ses = start(def, 1);
  ses.pending = null;
  ses.knownPlaces = Object.keys(def.map.pos);
  const vm = project(ses, def);
  assert.ok(vm.mode === "field");
  const here = present(vm.map.places.find((p) => p.here)),
    near = mapFrame(vm.map, true),
    whole = mapFrame(vm.map, false, true),
    holds = (f: typeof near, p: { x: number; y: number }) =>
      p.x >= f.x && p.x <= f.x + f.w && p.y >= f.y && p.y <= f.y + f.h;
  assert.ok(holds(near, here));
  assert.ok(near.w < whole.w);
  assert.ok(vm.map.places.every((p) => holds(whole, p)));
});

test("a way round is drawn apart from the road it avoids, on the other side", () => {
  const a = { x: 192, y: 514 };
  for (let last = 0; last < 10; last++)
    for (let turn = 0; turn < 24; turn++) {
      const angle = (turn * Math.PI) / 12,
        dx = Math.cos(angle),
        dy = Math.sin(angle),
        b = { x: a.x + 272 * dx, y: a.y + 272 * dy };
      // Signed distance between the straight line and the middle of the curve.
      const off = (id: string, bypass: string | null) => {
        const c = routeBend({ id, bypass }, a, b);
        return ((c.y - a.y) * dx - (c.x - a.x) * dy) / 2;
      };
      const road = off(`rt${last}`, null),
        round = off("rt10", `rt${last}`);
      assert.ok(road * round <= 1e-6, `rt${last} at ${turn}`);
      assert.ok(Math.abs(road - round) > 30, `rt${last} at ${turn}`);
    }
});
