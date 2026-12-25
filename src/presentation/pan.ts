// Drag scrolling and zooming for the field map.

import type { MapModel } from "../simulation/project.ts";
import type { MapFrame } from "./views.ts";

// The offset of the view's centre from the default frame in map units, and the magnification.
export interface Pan {
  x: number;
  y: number;
  zoom: number;
}
interface Point {
  x: number;
  y: number;
}
const MARGIN = 90; // map units the centre may leave the known places by, at the default magnification
const MAX_ZOOM = 4;
const THRESHOLD = 6; // px of movement that turns a press into a drag

export function viewFrame(frame: MapFrame, pan: Pan): MapFrame {
  const w = frame.w / pan.zoom,
    h = frame.h / pan.zoom;
  return {
    ...frame,
    x: frame.x + frame.w / 2 + pan.x - w / 2,
    y: frame.y + frame.h / 2 + pan.y - h / 2,
    w,
    h,
  };
}

type Box = Pick<DOMRect, "x" | "y" | "width" | "height">;
// Extends a frame fitted into the `clear` part of the stage to what the whole stage shows around it.
export function spreadFrame(frame: MapFrame, clear: Box, stage: Box): MapFrame {
  const scale = Math.min(clear.width / frame.w, clear.height / frame.h);
  if (!(scale > 0)) return frame;
  return {
    ...frame,
    x: frame.x + frame.w / 2 - (clear.x + clear.width / 2 - stage.x) / scale,
    y: frame.y + frame.h / 2 - (clear.y + clear.height / 2 - stage.y) / scale,
    w: stage.width / scale,
    h: stage.height / scale,
  };
}

// Limits the offset so that the centre of the view stays around the known places.
export function clampPan(map: MapModel, frame: MapFrame, pan: Pan): Pan {
  const margin = MARGIN / Math.max(1, pan.zoom);
  const limit = (at: number[], centre: number, v: number) =>
    Math.min(
      Math.max(0, Math.max(...at) + margin - centre),
      Math.max(Math.min(0, Math.min(...at) - margin - centre), v),
    );
  return {
    x: limit(
      map.places.map((p) => p.x),
      frame.x + frame.w / 2,
      pan.x,
    ),
    y: limit(
      map.places.map((p) => p.y),
      frame.y + frame.h / 2,
      pan.y,
    ),
    zoom: pan.zoom,
  };
}

// Magnifies by `factor` while the map point at `from` moves to `to`.
// Both are px from the centre of the view, and `scale` is px per map unit at the default magnification.
export function movePan(
  pan: Pan,
  scale: number,
  from: Point,
  to: Point,
  factor: number,
  minZoom: number,
): Pan {
  const zoom = Math.min(MAX_ZOOM, Math.max(minZoom, pan.zoom * factor)),
    before = scale * pan.zoom,
    after = scale * zoom;
  return {
    x: pan.x + from.x / before - to.x / after,
    y: pan.y + from.y / before - to.y / after,
    zoom,
  };
}

// Turns dragging, pinching and the wheel into the view the player asks for.
export function enableGestures(
  svg: SVGSVGElement,
  clear: Element,
  frame: MapFrame,
  minZoom: number,
  current: () => Pan,
  move: (pan: Pan) => void,
) {
  const pointers = new Map<number, Point>();
  let from = { at: { x: 0, y: 0 }, spread: 1, pan: current() },
    dragging = false;
  const measure = () => {
    const box = clear.getBoundingClientRect();
    return {
      scale: Math.min(box.width / frame.w, box.height / frame.h), // same fit as spreadFrame
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    };
  };
  // The middle of the pressed pointers, and the distance between two of them.
  const grip = () => {
    const [a, b = a] = [...pointers.values()],
      centre = measure();
    return {
      at: { x: (a.x + b.x) / 2 - centre.x, y: (a.y + b.y) / 2 - centre.y },
      spread: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    };
  };
  const hold = () => {
    if (pointers.size) from = { ...grip(), pan: current() };
  };
  const startDragging = () => {
    dragging = true;
    for (const id of pointers.keys()) svg.setPointerCapture(id);
    svg.classList.add("dragging");
  };
  const release = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    hold();
    if (pointers.size) return;
    svg.classList.remove("dragging");
    setTimeout(() => {
      if (!pointers.size) dragging = false; // after the click that may follow the release
    });
  };
  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || pointers.size >= 2) return;
    if (!pointers.size) dragging = false;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    hold();
    if (pointers.size === 2) startDragging();
  });
  svg.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId)) return;
    if (!e.buttons) {
      release(e); // released outside the map before the drag began
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const { at, spread } = grip();
    if (!dragging) {
      if (Math.hypot(at.x - from.at.x, at.y - from.at.y) < THRESHOLD) return;
      startDragging();
    }
    const { scale } = measure();
    if (scale > 0)
      move(
        movePan(from.pan, scale, from.at, at, spread / from.spread, minZoom),
      );
  });
  svg.addEventListener("pointerup", release);
  svg.addEventListener("pointercancel", release);
  svg.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const centre = measure();
      if (!(centre.scale > 0)) return;
      // Browsers report a trackpad pinch as a wheel with Ctrl and much smaller steps.
      const step =
          e.deltaY * (e.deltaMode ? 30 : 1) * (e.ctrlKey ? 0.01 : 0.002),
        factor = Math.exp(-Math.max(-0.3, Math.min(0.3, step))),
        at = { x: e.clientX - centre.x, y: e.clientY - centre.y };
      move(movePan(current(), centre.scale, at, at, factor, minZoom));
      hold();
    },
    { passive: false },
  );
  svg.addEventListener(
    "click",
    (e) => {
      if (dragging) e.stopPropagation(); // a drag must not select a place
    },
    { capture: true },
  );
}
