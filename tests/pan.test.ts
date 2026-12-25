import assert from "node:assert/strict";
import test from "node:test";
import { clampPan, movePan, viewFrame } from "../src/presentation/pan.ts";
import type { MapModel } from "../src/simulation/project.ts";

const map = {
  places: [
    { x: 100, y: 100 },
    { x: 500, y: 300 },
  ],
} as MapModel;

test("dragging keeps the centre of the map view around the known places", () => {
  const frame = { x: 0, y: 0, w: 600, h: 400, font: 14 }; // centred on 300, 200
  assert.deepEqual(clampPan(map, frame, { x: 50, y: -20, zoom: 1 }), {
    x: 50,
    y: -20,
    zoom: 1,
  });
  assert.deepEqual(clampPan(map, frame, { x: 999, y: 999, zoom: 1 }), {
    x: 290,
    y: 190,
    zoom: 1,
  });
  assert.deepEqual(clampPan(map, frame, { x: -999, y: -999, zoom: 1 }), {
    x: -290,
    y: -190,
    zoom: 1,
  });
});

test("zooming keeps the map point under the pointer in place and within limits", () => {
  const frame = { x: 0, y: 0, w: 600, h: 400, font: 14 },
    scale = 2,
    at = { x: 120, y: -80 };
  const under = (pan: Parameters<typeof viewFrame>[1]) => {
    const f = viewFrame(frame, pan);
    return [
      f.x + f.w / 2 + at.x / (scale * pan.zoom),
      f.y + f.h / 2 + at.y / (scale * pan.zoom),
    ];
  };
  const before = { x: 10, y: 20, zoom: 1 },
    after = movePan(before, scale, at, at, 2, 0.5);
  assert.equal(after.zoom, 2);
  assert.deepEqual(under(after), under(before));
  assert.equal(movePan(before, scale, at, at, 100, 0.5).zoom, 4);
  assert.equal(movePan(before, scale, at, at, 0.01, 0.5).zoom, 0.5);
});
