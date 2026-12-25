// Figures, effect icons and terrain. Cosmetic randomness uses its own derived stream.

import { stream } from "../core/rng.ts";
import type { MapModel } from "../simulation/project.ts";
import type { Point, Visual } from "../types.ts";
import { type Children, h } from "./dom.ts";
import { css, palette } from "./theme.ts";
import type { MapFrame } from "./views.ts";

const ICONS: Record<string, string> = {
  damage: "M4 20L16 8M13 5l6 6M5 15l4 4",
  block: "M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z",
  heal: "M12 5v14M5 12h14",
  draw: "M6 4h9v14H6zM10 7h9v14h-9",
  energy: "M13 2L5 14h6l-1 8 8-12h-6z",
  status: "M12 3a9 9 0 109 9M12 8a4 4 0 104 4",
};
const ICON_NAMES: Record<string, string> = {
  damage: "攻撃",
  block: "防御",
  heal: "回復",
  draw: "ドロー",
  energy: "エネルギー",
  status: "状態",
};
export const icon = (op: string) =>
  h(
    "svg",
    {
      viewBox: "0 0 24 24",
      role: "img",
      "aria-label": ICON_NAMES[op] ?? "効果",
    },
    h("path", { d: ICONS[op] ?? ICONS.status }),
  );

export function figure(seed: number, sapient: string | null, name: string) {
  const r = stream("figure", seed, name),
    s = {
      stroke: "var(--ink)",
      "stroke-width": 2.5,
      fill: "var(--raise)",
      "stroke-linejoin": "round",
    },
    a = { ...s, fill: "var(--accent)" };
  const wide = 22 + r.int(12),
    parts: Children[] = [];
  if (!sapient || sapient === "blade" || sapient === "spirit") {
    // abstract body
    const n = 5 + r.int(5),
      pts = Array.from({ length: n * 2 }, (_, i) => {
        const t = (i / (n * 2)) * Math.PI * 2,
          q = i % 2 ? 24 + r.next() * 14 : 40 + r.next() * 14;
        return `${60 + Math.cos(t) * q},${85 + Math.sin(t) * q * 1.15}`;
      });
    parts.push(
      sapient === "blade"
        ? h("polygon", { ...s, points: "60,10 72,96 60,112 48,96" })
        : h("polygon", { ...s, points: pts.join(" ") }),
      sapient === "blade"
        ? h("path", { ...a, d: "M36 112h48v8H36zM55 120h10v28H55z" })
        : h("circle", { ...a, cx: 60, cy: 80, r: 8 + r.int(6) }),
      !sapient &&
        h("path", {
          ...s,
          d: "M44 70l10 5M76 70l-10 5M48 102q12 10 24 0",
          fill: "none",
        }),
    );
  } else {
    parts.push(
      h("path", {
        ...s,
        d: `M${60 - wide} 150q${wide * 0.2}-82 ${wide}-86q${wide * 0.8} 4 ${wide} 86z`,
      }),
      h("path", {
        ...a,
        d: `M${60 - wide * 0.5} 78l${wide * 0.5} ${22 + r.int(20)} ${wide * 0.5}-${20}z`,
      }),
    );
    parts.push(
      sapient === "construct"
        ? h("rect", { ...s, x: 42, y: 24, width: 36, height: 34, rx: 5 })
        : h("circle", { ...s, cx: 60, cy: 42, r: 19 }),
    );
    if (sapient === "beastfolk")
      parts.push(h("path", { ...s, d: "M44 32l-4-18 16 9M76 32l4-18-16 9" }));
    if (sapient === "plantfolk")
      parts.push(
        h("path", {
          ...a,
          d: "M60 24q-18-4-16-18 14 0 16 18 2-18 16-18 2 14-16 18z",
        }),
      );
    if (sapient === "shade")
      parts.push(
        h("path", {
          ...s,
          fill: "var(--ink)",
          d: "M40 44q0-28 20-28t20 28q-20-14-40 0z",
        }),
      );
    if (sapient === "human")
      parts.push(
        h("path", {
          ...a,
          d: [
            `M41 40q2-22 19-20 19-1 19 20-12-10-38 0z`,
            `M38 40h44q-4-20-22-20t-22 20z`,
          ][r.int(2)],
        }),
      );
    parts.push(h("path", { ...s, d: "M53 44v3M67 44v3" }));
  }
  return h(
    "svg",
    { viewBox: "0 0 120 160", role: "img", "aria-label": `${name}の姿` },
    parts,
  );
}

// Star chart behind the title: a sun, its planets on their orbits, and constellations.
// The seed only picks the picture; the chart says nothing about the world of that seed.
export function starChart(seed: number) {
  const r = stream("star-chart", seed),
    within = (lo: number, hi: number) => lo + r.next() * (hi - lo);
  // The sun sits near one of the four corners; inward points from it to the page.
  const west = r.chance(0.5),
    north = r.chance(0.5),
    across = r.next().toFixed(3),
    down = r.next().toFixed(3),
    inward = Math.atan2(north ? 1 : -1, west ? 1 : -1) / (Math.PI * 2);
  // The orbital plane is seen at a slant: flattened, then turned on the page.
  const flat = within(0.46, 0.68),
    turned = within(-0.1, 0.1) * Math.PI * 2,
    onPlane = (radius: number, turn: number) => {
      const t = turn * Math.PI * 2,
        x = Math.cos(t) * radius,
        y = Math.sin(t) * radius * flat,
        c = Math.cos(turned),
        s = Math.sin(turned);
      return `${(x * c - y * s).toFixed(1)} ${(x * s + y * c).toFixed(1)}`;
    },
    // Closed ellipse with the sun at one focus, starting from its nearest point.
    orbitPath = (size: number, eccentricity: number, nearest: number) =>
      `M${Array.from({ length: 180 }, (_, i) =>
        onPlane(
          (size * (1 - eccentricity ** 2)) /
            (1 + eccentricity * Math.cos((i / 180) * Math.PI * 2)),
          nearest + i / 180,
        ),
      ).join("L")}Z`;
  const polar = (radius: number, turn: number) => {
      const t = turn * Math.PI * 2;
      return [Math.cos(t) * radius, Math.sin(t) * radius].map((n) =>
        n.toFixed(1),
      );
    },
    ticks = (radius: number, count: number, size: (i: number) => number) =>
      Array.from(
        { length: count },
        (_, i) =>
          `M${onPlane(radius, i / count)}L${onPlane(radius + size(i), i / count)}`,
      ).join("");
  const stars = Array.from({ length: 600 }, () => {
    const [cx, cy] = polar(1250 * Math.sqrt(r.next()), r.next());
    return h("circle", {
      cx,
      cy,
      r: (0.5 + r.next() ** 4 * 1.7).toFixed(2),
      opacity: (0.25 + r.next() * 0.6).toFixed(2),
    });
  });
  const constellations = Array.from({ length: 11 }, (_, i) => {
    let x = 0,
      y = 0;
    const [ox, oy] = polar(430 + r.next() * 450, (i + r.next() * 0.6) / 11),
      heading = r.next() * Math.PI * 2,
      points = Array.from({ length: 4 + r.int(3) }, () => {
        const turn = heading + (r.next() - 0.5) * 2.4,
          step = 28 + r.next() * 38;
        x += Math.cos(turn) * step;
        y += Math.sin(turn) * step;
        return [(Number(ox) + x).toFixed(1), (Number(oy) + y).toFixed(1)];
      });
    return h(
      "g",
      { class: "constellation" },
      h("polyline", { points: points.join(" ") }),
      points.map(([cx, cy]) =>
        h("circle", { cx, cy, r: (1.6 + r.next() * 1.4).toFixed(2) }),
      ),
    );
  });
  // Each orbit starts beyond the farthest point of the one inside it, so none cross.
  const orbits: { orbit: number; e: number; near: number }[] = [],
    scales: number[] = [],
    scaleAfter = 3 + r.int(2);
  for (let reach = within(66, 84); ; ) {
    const e = within(0.03, 0.17),
      orbit = reach / (1 - e);
    if (orbit > 760) break;
    orbits.push({ orbit, e, near: r.next() });
    const far = orbit * (1 + e),
      scaled = orbits.length === scaleAfter;
    reach = far * within(1.08, 1.32) + (scaled ? 40 : 8);
    if (scaled) scales.push((far + reach) / 2);
  }
  const last = orbits[orbits.length - 1];
  scales.push(last.orbit * (1 + last.e) + within(25, 60));
  const planets = orbits.map(({ orbit, e, near }) => {
    const size = within(4, orbit < 220 ? 8 : 17),
      ring = size > 8 && r.chance(0.35),
      // Bigger planets may keep more moons, each on its own circle.
      moons = Array.from(
        { length: size > 11 ? r.int(4) : size > 5.5 ? r.int(3) : 0 },
        (_, i) => (ring ? size * 2 : size) + within(8, 11) + i * 9,
      ).map((distance) => ({ distance, spot: polar(distance, r.next()) })),
      // Start on the side of the sun where the page has room.
      at = (inward + within(-0.28, 0.28) - near + 2) % 1,
      period = 90 * (orbit / 96) ** 1.35;
    const d = orbitPath(orbit, e, near);
    return [
      h("path", { class: "orbit", d }),
      h(
        "g",
        {
          class: "planet",
          style: {
            "offset-path": `path("${d}")`,
            "--period": `${period.toFixed(0)}s`,
            "--at": at.toFixed(3),
          },
        },
        h("circle", { r: size }),
        ring && h("ellipse", { class: "orbit", rx: size * 2, ry: size * 0.6 }),
        moons.map(({ distance, spot: [cx, cy] }) => [
          h("circle", { class: "orbit", r: distance.toFixed(1) }),
          h("circle", { class: "moon", cx, cy, r: 2.4 }),
        ]),
      ),
    ];
  });
  return h(
    "svg",
    {
      class: `chart${north ? " north" : ""}${west ? " west" : ""}`,
      viewBox: "-1000 -1000 2000 2000",
      "aria-hidden": "true",
      // Rendering the screen again must not send the planets back to the start.
      style: {
        "--elapsed": `${(performance.now() / 1000).toFixed(2)}s`,
        // How far the sun is from its corner, within the range the styles allow.
        "--across": across,
        "--down": down,
      },
    },
    h("g", { class: "stars" }, stars),
    constellations,
    scales.map((radius) => [
      h("path", {
        class: "scale",
        d: ticks(radius, radius < 500 ? 180 : 360, (i) => (i % 15 ? 5 : 14)),
      }),
      h("path", { class: "scale", d: orbitPath(radius, 0, 0) }),
    ]),
    planets,
    h(
      "g",
      { class: "sun" },
      h(
        "radialGradient",
        { id: "sun-glow" },
        [
          [0.2, 0.5],
          [0.4, 0.2],
          [0.65, 0.06],
          [1, 0],
        ].map(([offset, opacity]) =>
          h("stop", { offset, "stop-opacity": opacity }),
        ),
      ),
      h("circle", { r: 75, fill: "url(#sun-glow)" }),
      h("circle", { r: 15 }),
    ),
  );
}

// A shooting star that waits a while, crosses the sky once, and then makes way for
// the next one. It needs no timer, so nothing is left running when the screen goes away.
export function meteor(roll: () => number): HTMLElement {
  const r = stream("meteor", roll()),
    fall = 14 + r.next() * 26,
    leftward = r.chance(0.5),
    start = r.next() * 60;
  return h("span", {
    class: "meteor",
    "aria-hidden": "true",
    style: {
      left: `${(leftward ? 100 - start : start).toFixed(1)}%`,
      top: `${(r.next() * 45).toFixed(1)}%`,
      "--angle": `${(leftward ? 180 - fall : fall).toFixed(1)}deg`,
      "--wait": `${(8 + r.next() * 27).toFixed(1)}s`,
      "--flight": `${(0.8 + r.next() * 0.6).toFixed(2)}s`,
    },
    onanimationend: (e) => e.target.replaceWith(meteor(roll)),
  });
}

// Control point of the curve that draws a route; the terrain follows the same curve.
export function routeBend(id: string, a: Point, b: Point): Point {
  const bend = ((id.charCodeAt(id.length - 1) % 5) - 2) * 9;
  return { x: (a.x + b.x) / 2 + bend, y: (a.y + b.y) / 2 - bend };
}

// Ground under the known places and routes, in the manner of the world's medium.
function paintGround(
  g: CanvasRenderingContext2D,
  map: MapModel,
  visual: Visual,
  colors: ReturnType<typeof palette>,
) {
  const at = new Map(map.places.map((p) => [p.id, p])),
    curves = map.routes.flatMap((r) => {
      const a = at.get(r.a),
        b = at.get(r.b);
      return a && b ? [{ a, b, c: routeBend(r.id, a, b) }] : [];
    });
  const { form } = visual;
  if (form === "land" || form === "haze") {
    const glow = (x: number, y: number, radius: number) => {
      const fade = g.createRadialGradient(x, y, 0, x, y, radius);
      fade.addColorStop(0, css(colors.ground));
      fade.addColorStop(0.5, css(colors.ground, 0.8));
      fade.addColorStop(1, css(colors.ground, 0));
      g.fillStyle = fade;
      g.beginPath();
      g.arc(x, y, radius, 0, Math.PI * 2);
      g.fill();
    };
    for (const p of map.places) glow(p.x, p.y, form === "land" ? 260 : 115);
    if (form === "land")
      for (const { a, b, c } of curves)
        for (const t of [0.25, 0.5, 0.75]) {
          const u = 1 - t;
          glow(
            u * u * a.x + 2 * u * t * c.x + t * t * b.x,
            u * u * a.y + 2 * u * t * c.y + t * t * b.y,
            170,
          );
        }
    return;
  }
  // Drawing every shape slightly larger first outlines their union, not each shape.
  for (const [color, grow] of [
    [css(colors.edge), 2],
    [css(colors.ground), 0],
  ] as const) {
    g.fillStyle = color;
    g.strokeStyle = color;
    if (form !== "isle") {
      g.lineWidth = (form === "block" ? 30 : 38) + grow * 2;
      for (const { a, b, c } of curves) {
        g.beginPath();
        g.moveTo(a.x, a.y);
        g.quadraticCurveTo(c.x, c.y, b.x, b.y);
        g.stroke();
      }
    }
    for (const p of map.places) {
      if (form === "block") {
        const wide = 62 + (p.x % 5) * 6,
          tall = 40 + (p.y % 5) * 4,
          side = p.x % 2 ? 1 : -1;
        for (const [x, y, w, h] of [
          [p.x, p.y, wide, tall],
          [p.x + side * wide * 0.6, p.y + tall * 0.6, wide * 0.6, tall * 0.7],
        ])
          g.fillRect(
            x - w - grow,
            y - h - grow,
            (w + grow) * 2,
            (h + grow) * 2,
          );
        continue;
      }
      g.beginPath();
      for (let i = 0; i < 36; i++) {
        const t = (i / 36) * Math.PI * 2,
          q =
            (form === "hollow" ? 60 : 74) +
            Math.sin(t * 3 + p.x) * 12 +
            Math.sin(t * 7 + p.y) * 9 * visual.rough;
        g.lineTo(
          p.x + Math.cos(t) * (q * 1.25 + grow),
          p.y + Math.sin(t) * (q * 0.85 + grow),
        );
      }
      g.closePath();
      g.fill();
    }
  }
}

export function paintTerrain(
  canvas: HTMLCanvasElement,
  map: MapModel,
  visual: Visual,
  frame: MapFrame,
) {
  const box = canvas.getBoundingClientRect(),
    dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  if (!box.width) return;
  canvas.width = box.width * dpr;
  canvas.height = box.height * dpr;
  const g = canvas.getContext("2d");
  if (!g) return;
  const k = Math.min(canvas.width / frame.w, canvas.height / frame.h),
    ox = (canvas.width - frame.w * k) / 2 - frame.x * k,
    oy = (canvas.height - frame.h * k) / 2 - frame.y * k; // same fit as the SVG viewBox
  const r = stream("terrain", map.seed),
    colors = palette(visual),
    land = visual.form === "land";
  g.setTransform(k, 0, 0, k, ox, oy);
  const X0 = -ox / k,
    X1 = (canvas.width - ox) / k,
    Y0 = -oy / k,
    Y1 = (canvas.height - oy) / k;
  g.fillStyle = css(colors.gap);
  g.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
  if (land) paintGround(g, map, visual, colors);
  g.strokeStyle = css(colors.edge);
  g.lineWidth = 1.2;
  g.globalAlpha = 0.5;
  for (let i = 0; i < (land ? 520 : 240); i++) {
    const x = r.next() * 2200 - 600,
      y = r.next() * 1500 - 400,
      s = 5 + r.next() * 11;
    if (
      x < X0 - 30 || // the margin keeps marks from popping at the edge while dragging
      x > X1 + 30 ||
      y < Y0 - 30 ||
      y > Y1 + 30 ||
      map.places.some((p) => Math.hypot(p.x - x, p.y - y) < (land ? 48 : 70))
    )
      continue;
    g.beginPath();
    switch (map.terrain) {
      case "wave":
      case "dune":
        g.moveTo(x - s * 1.6, y);
        g.quadraticCurveTo(x - s * 0.8, y - s, x, y);
        g.quadraticCurveTo(x + s * 0.8, y - s, x + s * 1.6, y);
        break;
      case "star":
        g.arc(x, y, s / 8, 0, 7);
        break;
      case "shard":
        g.moveTo(x, y - s);
        g.lineTo(x + s * 0.5, y + s * 0.5);
        g.lineTo(x - s * 0.6, y + s * 0.3);
        g.closePath();
        break;
      case "leaf":
        g.moveTo(x, y + s);
        g.lineTo(x, y);
        g.arc(x, y - s * 0.4, s * 0.6, 1.57, 7.85);
        break;
      case "reed":
        g.moveTo(x, y);
        g.lineTo(x - s * 0.3, y - s);
        g.moveTo(x + 3, y);
        g.lineTo(x + s * 0.5, y - s * 1.2);
        break;
      case "grid":
        g.rect(x, y, s * (1 + visual.geometry), s * 1.4);
        break;
      case "scale":
        g.arc(x, y, s, 0, Math.PI);
        break;
      case "cloud":
        g.arc(x, y, s * 0.6, 3.14, 0);
        g.arc(x + s, y, s * 0.5, 3.14, 0);
        break;
      default:
        g.moveTo(x - s, y + s * 0.5);
        g.lineTo(x - s * 0.2, y - s * 0.6);
        g.lineTo(x + s, y + s * 0.5);
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  if (!land) paintGround(g, map, visual, colors); // covers the marks, which belong to the gap
}
