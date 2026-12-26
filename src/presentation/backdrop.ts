// Scenery behind a battle: the medium of the world decides the shapes, the place decides how they fall.
// Drawn only in the colours text is corrected against, so that everything in front stays readable.
import { type Rng, stream } from "../core/rng.ts";
import { elapsed } from "./art.ts";
import { h } from "./dom.ts";

const W = 1200,
  H = 600,
  FLOOR = 370; // where the ground begins; the fighters stand below it
type Air = "fall" | "rise" | "drift" | "twinkle" | "mist";
interface Scenery {
  far: string;
  mid: string;
  marks: string; // thin lines on top of the shapes
  floor: "flat" | "rolling" | "jagged";
  air: Air;
}

export const n = (x: number) => x.toFixed(1);
export const between = (r: Rng, lo: number, hi: number) =>
  lo + r.next() * (hi - lo);
// Calls draw at roughly even steps across the picture, and a little past its sides.
const across = (r: Rng, step: number, draw: (x: number) => string) => {
  let out = "";
  for (let x = -step / 2; x < W + step; x += step * between(r, 0.7, 1.3))
    out += draw(x);
  return out;
};
// A skyline from side to side, closed along the bottom.
function skyline(
  r: Rng,
  base: number,
  height: number,
  step: number,
  round: boolean,
) {
  const at = [];
  for (let x = -step; x <= W + step * 2; x += step)
    at.push([
      x + (round ? 0 : between(r, -step, step) * 0.3),
      base - r.next() * height,
    ]);
  let d = `M${n(at[0][0])} ${H}L${n(at[0][0])} ${n(at[0][1])}`;
  for (let i = 1; i < at.length; i++) {
    const [x, y] = at[i],
      [px, py] = at[i - 1],
      half = (px + x) / 2;
    d += round
      ? `C${n(half)} ${n(py)} ${n(half)} ${n(y)} ${n(x)} ${n(y)}`
      : `L${n(x)} ${n(y)}`;
  }
  return `${d}V${H}Z`;
}
const box = (x: number, y: number, w: number, tall: number) =>
  `M${n(x)} ${n(y)}h${n(w)}v${n(tall)}h${n(-w)}Z`;
export const oval = (x: number, y: number, rx: number, ry: number) =>
  `M${n(x - rx)} ${n(y)}a${n(rx)} ${n(ry)} 0 1 0 ${n(rx * 2)} 0a${n(rx)} ${n(ry)} 0 1 0 ${n(-rx * 2)} 0Z`;
export const spike = (
  x: number,
  y: number,
  wide: number,
  tall: number,
  lean = 0,
) =>
  `M${n(x - wide / 2)} ${n(y)}L${n(x + lean)} ${n(y - tall)}L${n(x + wide / 2)} ${n(y)}Z`;
const cloud = (x: number, y: number, s: number) =>
  oval(x, y, s, s * 0.28) +
  oval(x - s * 0.3, y - s * 0.18, s * 0.42, s * 0.3) +
  oval(x + s * 0.25, y - s * 0.24, s * 0.5, s * 0.38);
// A piece of land hanging in the air.
const islet = (r: Rng, x: number, y: number, s: number) =>
  `M${n(x - s)} ${n(y)}Q${n(x)} ${n(y - s * 0.3)} ${n(x + s)} ${n(y)}L${n(x + s * 0.4)} ${n(y + s * between(r, 0.3, 0.5))}L${n(x + s * between(r, -0.2, 0.2))} ${n(y + s * between(r, 0.7, 1))}L${n(x - s * 0.5)} ${n(y + s * 0.35)}Z`;

export const SCENERY: Record<string, (r: Rng) => Scenery> = {
  ice: (r) => ({
    far: skyline(r, 330, 170, 110, false),
    mid: across(r, 190, (x) => {
      const tall = between(r, 70, 210);
      return (
        spike(x, 400, tall * 0.6, tall, between(r, -20, 20)) +
        spike(x + tall * 0.35, 400, tall * 0.4, tall * 0.55, 12)
      );
    }),
    marks: across(
      r,
      240,
      (x) => `M${n(x)} ${n(between(r, 400, 560))}l46 -9l30 14`,
    ),
    floor: "jagged",
    air: "fall",
  }),
  sea: (r) => ({
    far: across(r, 330, (x) =>
      oval(x, 330, between(r, 70, 170), between(r, 25, 80)),
    ),
    mid: box(-10, 325, W + 20, H),
    marks: Array.from({ length: 26 }, () => {
      const y = between(r, 335, 372),
        s = between(r, 12, 30);
      return `M${n(r.next() * W)} ${n(y)}q${n(s / 2)} -7 ${n(s)} 0t${n(s)} 0`;
    }).join(""),
    floor: "rolling",
    air: "drift",
  }),
  sky: (r) => ({
    far: across(r, 260, (x) =>
      cloud(x, between(r, 90, 330), between(r, 60, 130)),
    ),
    mid: across(r, 340, (x) =>
      islet(r, x, between(r, 130, 290), between(r, 45, 105)),
    ),
    marks: "",
    floor: "rolling",
    air: "drift",
  }),
  desert: (r) => ({
    far: across(r, 420, (x) => {
      const w = between(r, 90, 190),
        y = between(r, 170, 260);
      return `M${n(x)} 420L${n(x + 18)} ${n(y)}h${n(w)}L${n(x + w + 45)} 420Z`;
    }),
    mid: skyline(r, 370, 110, 260, true),
    marks: across(r, 210, (x) => {
      const y = between(r, 400, 570);
      return `M${n(x)} ${n(y)}q45 -16 90 0t90 0`;
    }),
    floor: "rolling",
    air: "drift",
  }),
  forest: (r) => ({
    far:
      across(r, 75, (x) => box(x, 0, between(r, 10, 24), 420)) +
      across(r, 130, (x) => oval(x, between(r, 0, 50), 110, 65)),
    mid:
      across(r, 290, (x) => {
        const w = between(r, 34, 70);
        return `M${n(x)} 0Q${n(x + 8)} 250 ${n(x - w * 0.6)} 420H${n(x + w * 1.6)}Q${n(x + w - 8)} 250 ${n(x + w)} 0Z`;
      }) + across(r, 170, (x) => oval(x, between(r, -25, 10), 130, 60)),
    marks: across(r, 120, (x) => {
      const y = between(r, 385, 570);
      return `M${n(x)} ${n(y)}q-3 -14 -12 -20M${n(x)} ${n(y)}q2 -16 11 -24`;
    }),
    floor: "rolling",
    air: "twinkle",
  }),
  cavern: (r) => ({
    far:
      across(r, 80, (x) =>
        spike(x, 0, between(r, 50, 90), -between(r, 70, 230)),
      ) + skyline(r, 370, 90, 70, false),
    mid:
      across(r, 150, (x) =>
        spike(x, 0, between(r, 50, 110), -between(r, 40, 150)),
      ) +
      across(r, 230, (x) =>
        spike(x, 410, between(r, 50, 100), between(r, 60, 170)),
      ),
    marks: across(
      r,
      260,
      (x) => `M${n(x)} ${n(between(r, 400, 560))}l30 10l38 -7`,
    ),
    floor: "jagged",
    air: "fall",
  }),
  void: (r) => {
    const x = between(r, 380, 820),
      y = between(r, 110, 190),
      s = between(r, 55, 100);
    return {
      far:
        oval(x, y, s, s) +
        Array.from({ length: 70 }, () => {
          const q = between(r, 0.8, 2.6);
          return oval(r.next() * W, r.next() * FLOOR, q, q);
        }).join(""),
      mid: across(r, 270, (at) => {
        const q = between(r, 14, 44),
          top = between(r, 70, 320);
        return `M${n(at - q)} ${n(top)}l${n(q * 0.6)} ${n(-q * 0.8)}l${n(q)} ${n(q * 0.2)}l${n(q * 0.5)} ${n(q * 0.8)}l${n(-q * 0.9)} ${n(q * 0.7)}Z`;
      }),
      marks: `M${n(x - s * 1.7)} ${n(y + s * 0.35)}Q${n(x)} ${n(y + s * 0.75)} ${n(x + s * 1.7)} ${n(y - s * 0.35)}`,
      floor: "jagged",
      air: "twinkle",
    };
  },
  marsh: (r) => ({
    far: skyline(r, 340, 60, 150, true),
    mid:
      skyline(r, 385, 25, 120, true) +
      across(r, 26, (x) => {
        const tall = between(r, 40, 150),
          lean = between(r, -14, 14);
        return (
          spike(x, 400, 6, tall, lean) +
          (r.chance(0.3) ? oval(x + lean, 400 - tall, 4, 15) : "")
        );
      }),
    marks: across(r, 200, (x) => {
      const y = between(r, 400, 570);
      return `M${n(x)} ${n(y)}h60M${n(x + 18)} ${n(y + 8)}h70`;
    }),
    floor: "flat",
    air: "mist",
  }),
  archive: (r) => {
    let books = "";
    const mid = across(r, 250, (x) => {
      const w = between(r, 110, 170),
        top = between(r, -20, 110);
      for (let y = top + 48; y < 390; y += 48) {
        books += `M${n(x + 6)} ${n(y)}h${n(w - 12)}`;
        for (let b = x + 12; b < x + w - 12; b += between(r, 8, 22))
          books += `M${n(b)} ${n(y)}v${n(-between(r, 22, 38))}`;
      }
      return box(x, top, w, 420);
    });
    return {
      far: across(r, 95, (x) =>
        box(x, between(r, 20, 220), between(r, 50, 80), 420),
      ),
      mid,
      marks: books,
      floor: "flat",
      air: "rise",
    };
  },
  beast: (r) => ({
    far: skyline(r, 350, 130, 240, true),
    mid: across(r, 135, (x) => {
      const tall = between(r, 80, 230),
        w = tall * 0.45;
      return `M${n(x - w / 2)} 410Q${n(x)} ${n(410 - tall * 0.7)} ${n(x + w)} ${n(410 - tall)}Q${n(x + w * 0.5)} ${n(410 - tall * 0.4)} ${n(x + w * 0.7)} 410Z`;
    }),
    marks: Array.from({ length: 44 }, () => {
      const s = between(r, 12, 24);
      return `M${n(r.next() * W)} ${n(between(r, 395, 580))}a${n(s)} ${n(s)} 0 0 0 ${n(s * 2)} 0`;
    }).join(""),
    floor: "rolling",
    air: "rise",
  }),
  ruin: (r) => {
    let windows = "";
    const mid = across(r, 230, (x) => {
      const w = between(r, 70, 140),
        top = between(r, 110, 290);
      for (let y = top + 45; y < 370; y += 38)
        for (let at = x + 14; at < x + w - 18; at += 28)
          if (r.chance(0.55)) windows += box(at, y, 11, 17);
      // The top is broken off.
      return `M${n(x)} 420V${n(top + between(r, 0, 40))}L${n(x + w * 0.3)} ${n(top)}L${n(x + w * 0.45)} ${n(top + 28)}L${n(x + w * 0.75)} ${n(top + 12)}L${n(x + w)} ${n(top + between(r, 25, 60))}V420Z`;
    });
    return {
      far: across(r, 85, (x) =>
        box(x, between(r, 130, 310), between(r, 40, 85), 420),
      ),
      mid,
      marks: windows,
      floor: "jagged",
      air: "fall",
    };
  },
  dream: (r) => ({
    far:
      across(r, 300, (x) =>
        cloud(x, between(r, 80, 320), between(r, 70, 140)),
      ) + oval(between(r, 400, 800), 150, 62, 62),
    // Trees that grow down from the sky.
    mid: across(r, 280, (x) => {
      const long = between(r, 70, 180),
        s = between(r, 30, 55);
      return box(x - 5, 0, 10, long) + oval(x, long + s * 0.7, s, s);
    }),
    marks: across(r, 260, (x) => {
      const y = between(r, 410, 560);
      return oval(x, y, 44, 9) + oval(x, y, 22, 4);
    }),
    floor: "rolling",
    air: "rise",
  }),
};

const AMOUNT: Record<Air, number> = {
  fall: 26,
  rise: 20,
  drift: 16,
  twinkle: 22,
  mist: 5,
};
function motes(r: Rng, air: Air) {
  return Array.from({ length: AMOUNT[air] }, () => {
    const size = between(r, 1.4, 3.6),
      [rx, ry] =
        air === "mist"
          ? [between(r, 220, 380), between(r, 16, 34)]
          : air === "drift"
            ? [size * 7, size * 0.35]
            : [size, size];
    const cy =
      air === "mist"
        ? between(r, 270, 420)
        : air === "drift" || air === "twinkle"
          ? between(r, 30, 400)
          : 0;
    return h("ellipse", {
      class: "mote",
      cx: air === "drift" || air === "mist" ? 0 : n(r.next() * W),
      cy: n(cy),
      rx: n(rx),
      ry: n(ry),
      style: {
        "--period": `${n(air === "mist" ? between(r, 50, 90) : between(r, 9, 22))}s`,
        "--at": r.next().toFixed(3),
        "--sway": `${n(between(r, -90, 90))}px`,
      },
    });
  });
}

export function sceneryOf(world: number, medium: string, place: string) {
  const r = stream("backdrop", world, place),
    s = (SCENERY[medium] ?? SCENERY.desert)(r);
  return {
    ...s,
    floor:
      s.floor === "flat"
        ? box(-10, FLOOR, W + 20, H)
        : skyline(
            r,
            FLOOR + 14,
            24,
            s.floor === "jagged" ? 60 : 200,
            s.floor !== "jagged",
          ),
  };
}
export function backdrop(world: number, medium: string, place: string) {
  const s = sceneryOf(world, medium, place);
  return h(
    "svg",
    {
      class: `backdrop ${s.air}`,
      viewBox: `0 0 ${W} ${H}`,
      preserveAspectRatio: "xMidYMax slice",
      "aria-hidden": "true",
      // Drawn again after every command, the air has to carry on where it was.
      style: { "--elapsed": elapsed() },
    },
    h("path", { class: "far", d: s.far }),
    h("path", { class: "mid", d: s.mid }),
    h("path", { class: "floor", d: s.floor }),
    h("path", { class: "lines", d: s.marks }),
    motes(stream("backdrop", world, place, "air"), s.air),
  );
}
