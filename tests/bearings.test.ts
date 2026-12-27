// Routes in prose: where they run is said, unless the reader has been told or must not know.

import assert from "node:assert/strict";
import { test } from "node:test";
import { applyOp } from "../src/core/state.ts";
import { bearings } from "../src/simulation/bearings.ts";
import type { Session } from "../src/types.ts";
import { fixture } from "./helpers.ts";

// bridge: here - home, side1: here - mid, side2: mid - home
function scene(knownPlaces: string[]) {
  const { S, def } = fixture();
  const ses = { S, knownPlaces, over: null } as unknown as Session;
  return { S, say: bearings(ses, def) };
}

test("a distant route is told by both ends, one at hand by where it leads", () => {
  const { say } = scene(["here", "home", "mid"]);
  assert.equal(say("side2を閉ざした。"), "midとhomeを結ぶside2を閉ざした。");
  assert.equal(say("bridgeを閉ざした。"), "homeへ続くbridgeを閉ざした。");
});
test("a place the hero has not heard of is never named", () => {
  assert.equal(scene(["here", "home"]).say("side2"), "homeから延びるside2");
  assert.equal(scene(["here"]).say("side2"), "side2");
});
test("a hidden route keeps its course to itself", () => {
  const { S, say } = scene(["here", "home", "mid"]);
  applyOp(S, { op: "set", id: "side2", key: "hidden", value: true }, []);
  assert.equal(say("side2"), "side2");
});
test("only the first mention is explained, also across texts read together", () => {
  const { say } = scene(["here", "home", "mid"]),
    told = new Set<string>();
  assert.equal(say("side2とside2", told), "midとhomeを結ぶside2とside2");
  assert.equal(say("side2", told), "side2");
  assert.equal(say("side2"), "midとhomeを結ぶside2");
});
test("a sentence that gives the course itself, and the name of a key, stay as they are", () => {
  const { say } = scene(["here", "home", "mid"]);
  for (const text of [
    "midからhomeへ抜ける、side2という道がある。",
    "bridgeは閉ざされている。先はhomeへ続く。",
    "side2の鍵を拾った。",
  ])
    assert.equal(say(text), text);
});
