// Places on the map as small silhouettes: the ground says what kind of land it is, the building
// what facility stands there. Badges tell how things are, so the pictures never change with them.
// Every picture stands on the origin and fits a box about 90 wide and 56 tall.
import { stream } from "../core/rng.ts";
import type { Look } from "../simulation/project.ts";
import { n, oval, spike } from "./backdrop.ts";
import { h } from "./dom.ts";
import { bust, toneOf } from "./figure.ts";
import { LANDS } from "./lands.ts";

// Shapes and openings of a building. It stands in front of the land, a little to the right.
interface Building {
  body: string[];
  gaps?: string[];
  lines?: string[];
}
const BUILDINGS = {
  hearth: {
    body: ["M-16 0V-17Q-16 -30 0 -30Q16 -30 16 -17V0Z", "M4 -26V-42h8v20Z"],
    gaps: ["M-8 0V-9Q-8 -17 0 -17Q8 -17 8 -9V0Z"],
  },
  beacon: {
    body: [
      "M-9 0L-6 -30H6L9 0Z",
      "M-10 -30h20v-3h-20Z",
      "M-10 -43L0 -51L10 -43Z",
    ],
    gaps: ["M-3 0v-7a3 3 0 0 1 6 0v7Z"],
    lines: ["M-7 -33v-10M7 -33v-10M0 -33v-10"],
  },
  gate: {
    body: [
      "M-20 0V-32h7V0Z",
      "M13 0V-32h7V0Z",
      "M-24 -38h48v7h-48Z",
      "M-13 -24h26v12h-26Z",
    ],
    lines: ["M0 -31v8M-10 -8v7M-4 -8v9M3 -8v8M9 -8v9"],
  },
  fountain: {
    body: ["M-20 -9H20L15 0H-15Z", "M-3 -9V-24h6v15Z", "M-10 -26h20l-4 5h-12Z"],
    lines: [
      "M0 -26Q-2 -42 -13 -34T-16 -11M0 -26Q2 -42 13 -34T16 -11M0 -26v-14",
    ],
  },
  bell: {
    body: [
      "M-19 0V-40h4V0Z",
      "M15 0V-40h4V0Z",
      "M-24 -46h48v6h-48Z",
      "M-11 -12Q-7 -16 -7 -26Q-7 -36 0 -36Q7 -36 7 -26Q7 -16 11 -12Z",
      oval(0, -10, 3, 3),
    ],
  },
  pillars: {
    body: [
      "M-20 0L-18 -28L-9 -31L-8 0Z",
      "M-6 0L-5 -46L5 -49L7 0Z",
      "M9 0L10 -24L18 -21L20 0Z",
    ],
  },
  tree: {
    body: [
      "M-10 0Q-4 -8 -4 -24H4Q4 -8 10 0Z",
      oval(0, -38, 15, 12),
      oval(-12, -29, 11, 8),
      oval(12, -29, 11, 8),
    ],
  },
  loom: {
    body: [
      "M-20 0V-42h5V0Z",
      "M15 0V-42h5V0Z",
      "M-23 -42h46v5h-46Z",
      "M-15 -9h30v4h-30Z",
      "M-11 -28h22v11h-22Z",
    ],
    lines: ["M-9 -37v28M-3 -37v28M3 -37v28M9 -37v28"],
  },
  altar: {
    body: [
      "M-22 0v-5h44v5Z",
      "M-17 -5v-5h34v5Z",
      "M-10 -10L-12 -22H12L10 -10Z",
      "M-4 -22V-41L0 -46L4 -41V-22Z",
    ],
  },
  shrine: {
    body: ["M-13 0V-20h26V0Z", "M-22 -19Q-8 -24 0 -40Q8 -24 22 -19Z"],
    gaps: ["M-6 0V-14H6V0Z"],
  },
  orrery: {
    body: ["M-11 0L-3 -10V-16h6v6L11 0Z", oval(0, -30, 7, 7)],
    lines: [oval(0, -30, 16, 16), "M-20 -23Q0 -14 20 -37Q0 -46 -20 -23Z"],
  },
  gears: {
    body: ["M-14 0V-20L-11 -44H11L14 -20V0Z"],
    gaps: [
      // A toothed wheel in the wall
      `M${Array.from({ length: 32 }, (_, i) => {
        const t = (i / 32) * Math.PI * 2,
          q = i % 4 < 2 ? 9.5 : 7;
        return `${n(Math.cos(t) * q)} ${n(-28 + Math.sin(t) * q)}`;
      }).join("L")}Z`,
      "M-4 0v-8h8v8Z",
    ],
  },
  crystal: {
    body: [
      spike(-11, 0, 13, 26, -5),
      "M-6 0L-8 -34L0 -48L8 -34L6 0Z",
      spike(13, 0, 13, 30, 6),
    ],
    lines: ["M0 -46V-2"],
  },
  // Where people are locked up
  cell: {
    body: ["M-20 0V-32H20V0Z", "M-23 -37h46v5h-46Z"],
    gaps: ["M-13 -5V-26H13V-5Z"],
    lines: ["M-8 -26v21M0 -26v21M8 -26v21"],
  },
} satisfies Record<string, Building>;
export const FACILITIES: Record<string, keyof typeof BUILDINGS> = {
  炉: "hearth",
  竈: "hearth",
  大灯: "beacon",
  水門: "gate",
  導管: "gate",
  噴井: "fountain",
  大鐘: "bell",
  共鳴柱: "pillars",
  風琴: "pillars",
  苗床: "tree",
  母樹: "tree",
  菌床: "tree",
  大機: "loom",
  織り台: "loom",
  紡ぎ車: "loom",
  誓約壇: "altar",
  契印台: "altar",
  証石: "pillars",
  演算機: "gears",
  天球儀: "orrery",
  歯車塔: "gears",
  祭壇: "altar",
  祠: "shrine",
  御柱: "pillars",
  晶窟: "crystal",
  晶炉: "hearth",
  集光塔: "beacon",
};

const layer = (kind: string, shapes: string[] = []) =>
  shapes.map((d) => h("path", { class: kind, d }));

export interface Site {
  id: string;
  noun: string; // last word of its name, or empty for bare ground
  facility: string | null; // noun of the facility the player knows of, or "cell"
  visited: boolean;
}
// Places not visited yet keep their outline but sink towards the ground and lose their details.
export function site(world: number, { id, noun, facility, visited }: Site) {
  const land = LANDS[noun]?.(stream("site", world, id)) ?? {},
    building: Building | null = facility
      ? BUILDINGS[
          facility === "cell" ? "cell" : (FACILITIES[facility] ?? "shrine")
        ]
      : null;
  return h(
    "g",
    { class: `site${visited ? "" : " unseen"}` },
    h("ellipse", { class: "plot", cx: 0, cy: 3, rx: 49, ry: 15 }),
    // The land makes room for the building, which stands in front of it.
    h(
      "g",
      { transform: building && "translate(-9 0)" },
      layer("pool", land.pool),
      layer("back", land.back),
      layer("front", land.front),
      layer("gaps", land.gaps),
      layer("over", land.over),
      layer("lines", land.lines),
    ),
    building &&
      h(
        "g",
        { class: "building", transform: "translate(22 8)" },
        layer("rim", building.body),
        layer("body", building.body),
        layer("gaps", building.gaps),
        layer("lines", building.lines),
      ),
    layer("veil", land.veil),
  );
}

// Badges, drawn in a box of 24 by 24 centred on the origin.
export const BADGES = {
  working: "施設が動いている",
  stopped: "施設が止まっている",
  blight: "災いがある",
  ending: "結末を迎えられる",
} as const;
export type Badge = keyof typeof BADGES;
const play = () =>
  h("path", { class: "solid", d: "M-4.500 -7.500L8 0L-4.500 7.500Z" });
// Two and a quarter turns outwards from the centre
const spiral = Array.from({ length: 55 }, (_, i) => {
  const t = (i / 24) * Math.PI * 2,
    q = 0.6 + (i / 54) * 7;
  return `${n(Math.cos(t) * q)} ${n(Math.sin(t) * q)}`;
}).join("L");
const SYMBOLS: Record<Badge, () => (Element | Element[])[]> = {
  // Both states of a facility share the sign of a play button; a stroke through it means still.
  working: () => [play()],
  stopped: () => [play(), h("path", { class: "stroke", d: "M-8 8L8 -8" })],
  blight: () => [h("path", { class: "stroke", d: `M${spiral}` })],
  ending: () => [
    h("path", {
      class: "solid",
      d: "M0 -8.500L2.300 -2.300L8.500 0L2.300 2.300L0 8.500L-2.300 2.300L-8.500 0L-2.300 -2.300Z",
    }),
  ],
};
export const badge = (kind: Badge, title: string = BADGES[kind]) =>
  h(
    "g",
    { class: `badge ${kind}` },
    h("title", {}, title),
    h("circle", { r: 11.5 }),
    SYMBOLS[kind](),
  );
// Badges of one place, stacked down its right side from the top.
export const badges = (
  kinds: readonly Badge[],
  size = 1,
  titles: Partial<Record<Badge, string>> = {},
) =>
  kinds.map((kind, i) =>
    h(
      "g",
      { transform: `translate(49 ${-40 + i * 25 * size}) scale(${size})` },
      badge(kind, titles[kind]),
    ),
  );
// A cross on a closed road, centred on the origin.
export const barrier = () =>
  h(
    "g",
    { class: "barrier" },
    h("title", {}, "道が封鎖されている"),
    ["rim", "cross"].map((kind) =>
      h("path", { class: kind, d: "M-8 -8L8 8M8 -8L-8 8" }),
    ),
  );
// The hero's face on a pin whose point touches the origin. The clip has the same shape on
// every pin, so several of them can share one id.
export const pin = (world: number, look: Look, name: string) => {
  const tone = toneOf(look),
    face = bust(world, look, name);
  // The stage stretches every svg inside it, and only an inline style outranks that.
  for (const k of ["width", "height"])
    face.style.setProperty(k, `${face.getAttribute(k)}px`);
  return h(
    "g",
    { class: `pin${tone.class}`, style: tone.style },
    h("title", {}, "現在地"),
    h("clipPath", { id: "pin-face" }, h("circle", { cy: -31, r: 17 })),
    h("path", {
      class: "body",
      d: "M0 0L-12 -15.500A19.500 19.500 0 1 1 12 -15.500Z",
    }),
    h("circle", { class: "card-face", cy: -31, r: 17 }),
    h(
      "g",
      { "clip-path": "url(#pin-face)" },
      h("g", { transform: "translate(0 -31) scale(0.68)" }, face),
    ),
  );
};
// Small faces of the people at a place, side by side and centred on the origin. Beyond three,
// the rest are only counted.
const FACES = 3,
  STEP = 21;
export const crowd = (
  world: number,
  people: readonly { look: Look; name: string; alive: boolean }[],
) => {
  const rest = people.length - FACES,
    spots = Math.min(people.length, FACES + 1),
    at = (i: number) => `translate(${(i - (spots - 1) / 2) * STEP} 0)`;
  return h(
    "g",
    { class: "crowd" },
    h("clipPath", { id: "crowd-face" }, h("circle", { r: 11 })),
    people.slice(0, FACES).map(({ look, name, alive }, i) => {
      const tone = toneOf(look),
        face = bust(world, look, name);
      // As on the pin, against the rule that stretches every svg on the stage
      for (const k of ["width", "height"])
        face.style.setProperty(k, `${face.getAttribute(k)}px`);
      return h(
        "g",
        {
          class: `face${tone.class}${alive ? "" : " dead"}`,
          style: tone.style,
          transform: at(i),
        },
        h("circle", { class: "rim", r: 12.5 }),
        h("circle", { class: "card-face", r: 11 }),
        h(
          "g",
          { class: "bust", "clip-path": "url(#crowd-face)" },
          h("g", { transform: "scale(0.44)" }, face),
        ),
      );
    }),
    rest > 0 &&
      h(
        "g",
        { class: "rest", transform: at(FACES) },
        h("circle", { class: "rim", r: 12.5 }),
        h(
          "text",
          { y: 4.5, "text-anchor": "middle", "font-size": 13 },
          `+${rest}`,
        ),
      ),
  );
};
