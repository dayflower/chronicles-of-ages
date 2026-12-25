// Figures, effect icons and terrain. Cosmetic randomness uses its own derived stream.

import { stream } from "../core/rng.ts";
import type { MapModel } from "../simulation/project.ts";
import type { Visual } from "../types.ts";
import { type Children, h } from "./dom.ts";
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
    css = getComputedStyle(document.documentElement);
  g.setTransform(k, 0, 0, k, ox, oy);
  const X0 = -ox / k,
    X1 = (canvas.width - ox) / k,
    Y0 = -oy / k,
    Y1 = (canvas.height - oy) / k;
  g.strokeStyle = css.getPropertyValue("--line");
  g.fillStyle = css.getPropertyValue("--panel");
  g.lineWidth = 1.2;
  for (const p of map.places) {
    // land around every known place
    g.beginPath();
    for (let i = 0; i <= 18; i++) {
      const t = ((i % 18) / 18) * Math.PI * 2,
        q =
          74 +
          Math.sin(t * 3 + p.x) * 12 +
          Math.sin(t * 7 + p.y) * 9 * visual.rough;
      g[i ? "lineTo" : "moveTo"](
        p.x + Math.cos(t) * q * 1.25,
        p.y + Math.sin(t) * q * 0.85,
      );
    }
    g.closePath();
    g.globalAlpha = 0.85;
    g.fill();
    g.globalAlpha = 0.45;
    g.stroke();
  }
  g.globalAlpha = 0.3;
  for (let i = 0; i < 240; i++) {
    const x = r.next() * 2200 - 600,
      y = r.next() * 1500 - 400,
      s = 5 + r.next() * 11;
    if (
      x < X0 - 30 || // the margin keeps marks from popping at the edge while dragging
      x > X1 + 30 ||
      y < Y0 - 30 ||
      y > Y1 + 30 ||
      map.places.some((p) => Math.hypot(p.x - x, p.y - y) < 70)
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
}
