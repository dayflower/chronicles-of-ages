import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { evaluate, refsOf } from "../src/core/expr.ts";
import { canonical } from "../src/core/rng.ts";
import { GENERATOR_VERSION } from "../src/core/version.ts";
import { replay } from "../src/debug/inspect.ts";
import {
  buildCandidate,
  CANDIDATES,
  generate,
} from "../src/generation/generate.ts";
import { fitBeasts } from "../src/generation/ordeal.ts";
import { project } from "../src/simulation/project.ts";
import { situations, start } from "../src/simulation/session.ts";
import { walk, world } from "./helpers.ts";

test("same version, seeds and commands reproduce state and history", () => {
  const a = world(3),
    again = buildCandidate(GENERATOR_VERSION, 3, a.candidate, a.attempt);
  fitBeasts(again); // done for the chosen candidate only
  assert.equal(
    canonical({ ...again, report: 0 }),
    canonical({ ...a, report: 0 }),
  );
  const end = walk(a, start(a, 11), 60, "repro"),
    twin = replay(a, 11, end.commands);
  assert.equal(canonical(twin.history), canonical(end.history));
  assert.equal(canonical(twin.S), canonical(end.S));
  assert.equal(canonical(twin.battle), canonical(end.battle));
});
test("the play seed changes neither world nor starting state", () => {
  const d = world(3),
    before = canonical(d);
  assert.equal(canonical(start(d, 1).S), canonical(start(d, 2).S));
  assert.equal(canonical(d), before);
});
test("looking has no effect", () => {
  const d = world(3),
    s = start(d, 1),
    b = canonical(s);
  for (let i = 0; i < 4; i++) {
    project(s, d);
    situations(s, d);
  }
  assert.equal(canonical(s), b);
});
test("when every candidate is refused generation stops and explains", () => {
  const g = generate(1, 5, { minimum: 1.01 });
  assert.equal(g.ok, false);
  assert.equal(g.stats.candidates, CANDIDATES);
  assert.ok(
    g.failures.length >= CANDIDATES && g.failures.length <= CANDIDATES * 4,
  );
  assert.ok(g.failures.every((f) => f.stage && f.reason));
});
test("every ending leaf leads back to a holder, a value and an origin", () => {
  for (const w of [3, 8]) {
    const d = world(w),
      S = d.initial;
    for (const e of d.endings) {
      assert.ok(!evaluate(S, e.condition));
      for (const g of e.goals) {
        assert.ok(S.ents[g.holder]);
        assert.ok(g.reasons.length);
        for (const id of refsOf(g.desired))
          assert.ok(d.origins[S.ents[id].originId ?? ""], id);
      }
    }
    for (const h of d.past)
      if (h.actor && h.valueId)
        assert.ok(h.motiveIds.length, `${h.id} has a motive`);
  }
});
test("worlds differ in structure, not only in names", () => {
  const sig = (w: number) => {
    const d = world(w);
    return `${d.past.map((h) => `${h.kind}/${h.reason.type}`)}|${d.endings.map((e) => e.type)}`;
  };
  assert.equal(new Set([3, 5, 8].map(sig)).size, 3);
});
test("production code neither imports fixtures nor branches on a seed", () => {
  const files = readdirSync(new URL("../src", import.meta.url), {
    recursive: true,
    encoding: "utf8",
  }).filter((f) => f.endsWith(".ts"));
  assert.ok(files.length > 30, "the sources were found");
  for (const f of files) {
    const t = readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");
    assert.doesNotMatch(
      t,
      /tests\/|Math\.random|Date\.now|(worldSeed|\bseed)\s*===?\s*\d/,
      f,
    );
  }
});
test("the view never carries secrets", () => {
  const d = world(8),
    s = start(d, 1),
    vm = project(s, d),
    text = JSON.stringify(vm); // names of unseen people and undisclosed motives
  for (const e of Object.values(d.initial.ents))
    if (
      e.kind === "person" &&
      !s.seen.includes(e.id) &&
      e.id !== d.hero &&
      !e.historic
    )
      assert.ok(vm.mode === "field" && !vm.people.some((p) => p.id === e.id));
  assert.ok(
    !text.includes('"values"') &&
      !text.includes("motiveIds") &&
      !text.includes('"reason"'),
  );
});
test("the worker client asks for the requested world and falls back when workers fail", async () => {
  const { requestWorld } = await import("../src/worker/client.ts"),
    had = globalThis.Worker,
    sent: unknown[] = [];
  try {
    const answer = { ok: false, version: GENERATOR_VERSION, failures: [] };
    globalThis.Worker = class {
      onmessage(_e: unknown) {}
      terminate() {}
      postMessage(m: unknown) {
        sent.push(m);
        queueMicrotask(() =>
          this.onmessage({ data: { type: "done", result: answer } }),
        );
      }
    } as unknown as typeof Worker;
    assert.equal(
      await requestWorld(GENERATOR_VERSION, 9, () => {}).promise,
      answer,
    );
    assert.deepEqual(sent, [{ version: GENERATOR_VERSION, seed: 9 }]);
    globalThis.Worker = class {
      onerror(_e: unknown) {}
      terminate() {}
      postMessage() {
        queueMicrotask(() => this.onerror({ message: "no modules" }));
      }
    } as unknown as typeof Worker;
    const r = await requestWorld(GENERATOR_VERSION, 3, () => {}).promise;
    assert.ok(r.ok);
    assert.equal(canonical(r.definition), canonical(world(3)));
  } finally {
    globalThis.Worker = had;
  }
});
