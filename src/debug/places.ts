// Gallery of the places on the map: every kind of land, the facilities on it, the badges and a
// sample map. Makes no world and never touches saves.
import { parseSeed } from "../core/rng.ts";
import { MEDIA, PRINCIPLES } from "../data/semantics.ts";
import { paintTerrain } from "../presentation/art.ts";
import { h } from "../presentation/dom.ts";
import {
  BADGES,
  type Badge,
  badge,
  badges,
  barrier,
  pin,
  site,
} from "../presentation/places.ts";
import { themeVars } from "../presentation/theme.ts";
import { mapSvg } from "../presentation/views.ts";
import type { MapModel } from "../simulation/project.ts";
import type { Medium } from "../types.ts";
import { tint } from "./tint.ts";

const LIGHTS = { dark: "暗い", light: "明るい", both: "両方" } as const;
type Light = keyof typeof LIGHTS;
const HERO = {
  id: "pe0",
  sapient: "human",
  gender: "female",
  noun: null,
} as const;

const app = document.getElementById("app") as HTMLElement,
  query = new URLSearchParams(location.hash.slice(1)),
  asked = query.get("light") ?? "",
  nouns = PRINCIPLES.flatMap((p) => p.facility);
let seed = parseSeed(query.get("w") ?? "") ?? 1,
  light: Light = asked in LIGHTS ? (asked as Light) : "dark",
  only = MEDIA.find((m) => m.id === query.get("medium"))?.id ?? "",
  facility = nouns.find((n) => n === query.get("facility")) ?? "",
  visited = query.get("visited") !== "0",
  large = query.get("large") === "1",
  here = false;
const shown = new Set<Badge>();

const lands = (m: Medium) =>
  h(
    "div",
    { class: `lands${large ? " large" : ""}` },
    m.places.map((noun, i) =>
      h(
        "svg",
        { viewBox: "-62 -82 124 122", role: "img", "aria-label": noun },
        site(seed, {
          id: `pl${i}`,
          noun,
          facility: facility || null,
          visited,
        }),
        badges([...shown]),
        here &&
          h("g", { transform: "translate(-30 -4)" }, pin(seed, HERO, "主人公")),
        h(
          "text",
          {
            class: `site-name${visited ? "" : " unseen"}`,
            y: 34,
            "font-size": 13,
          },
          noun,
        ),
      ),
    ),
  );

// The map of the game itself, with every state on it once.
const spot = (
  x: number,
  y: number,
  land: number,
  facility: string | null,
  working: boolean | null,
  more: Partial<MapModel["places"][number]> = {},
) => ({
  x,
  y,
  land,
  facility,
  working,
  facilities: facility
    ? [{ id: `fa:${facility}`, name: `糧の${facility}`, working }]
    : [],
  visited: true,
  barrier: null,
  spread: 1,
  here: false,
  blight: false,
  ending: false,
  ...more,
});
const SPOTS = [
  spot(130, 130, 0, "竈", true, { here: true }),
  spot(330, 95, 2, "水門", false, { blight: true }),
  spot(290, 235, 3, null, null, { visited: false }),
  spot(110, 310, 1, null, null),
  spot(480, 200, 0, "祭壇", true, { ending: true }),
  spot(440, 330, 1, "大鐘", false, { visited: false }),
];
const ROADS = [
  { a: 0, b: 1 },
  { a: 0, b: 2 },
  { a: 0, b: 3, blocked: "broken" as const },
  { a: 1, b: 4, oneway: true },
  { a: 2, b: 5, span: true },
  { a: 4, b: 5 },
  { a: 0, b: 3, bypass: 2 },
];
function sample(m: Medium, bright: boolean) {
  const frame = { x: 20, y: 20, w: 580, h: 370, font: 14 },
    canvas = h("canvas");
  const map: MapModel = {
    width: 600,
    height: 400,
    terrain: m.terrain,
    seed,
    hero: { name: "主人公", look: HERO },
    places: SPOTS.map(({ land, ...s }, i) => ({
      ...s,
      id: `pl${i}`,
      name: `${["潮", "雫", "朧", "雫黙", "嵐", "晶"][i]}の${m.places[land]}`,
      noun: m.places[land],
    })),
    routes: ROADS.map((r, i) => ({
      id: `ro${i}`,
      name: "",
      a: `pl${r.a}`,
      b: `pl${r.b}`,
      oneway: Boolean(r.oneway),
      span: Boolean(r.span),
      bypass: r.bypass === undefined ? null : `ro${r.bypass}`,
      // The type of the model takes a blocker for granted, though most roads have none.
      blocked: (r.blocked ?? null) as MapModel["routes"][number]["blocked"],
      near: !r.a,
    })),
  };
  // Calls back once the canvas is on the page, and whenever its size changes.
  new ResizeObserver(() =>
    paintTerrain(canvas, map, tint(seed, m, bright), frame),
  ).observe(canvas);
  return h(
    "div",
    { class: "stage" },
    canvas,
    mapSvg(
      { map, place: { exits: [] } },
      { sheet() {}, ask() {}, far() {} },
      frame,
    ),
  );
}
const symbol = (draw: Element, label: string, view: string) =>
  h(
    "span",
    {},
    h("svg", { viewBox: view, "aria-hidden": "true" }, draw),
    label,
  );
const legend = () =>
  h(
    "p",
    { class: "legend small" },
    (Object.keys(BADGES) as Badge[]).map((k) =>
      symbol(badge(k), BADGES[k], "-13 -13 26 26"),
    ),
    symbol(barrier(), "道が封鎖されている", "-19 -19 38 38"),
    symbol(pin(seed, HERO, "主人公"), "現在地", "-26 -53 52 55"),
  );
const tile = (m: Medium, bright: boolean) =>
  h(
    "figure",
    { style: themeVars(tint(seed, m, bright)) },
    h(
      "figcaption",
      {},
      `${m.word}（${m.id}）${bright ? "明" : "暗"}`,
      h(
        "button",
        {
          onclick: () => {
            only = only ? "" : m.id;
            render();
          },
        },
        only ? "一覧へ" : "この環境だけ",
      ),
    ),
    lands(m),
    legend(),
    sample(m, bright),
  );
// Every facility in the dictionary, on bare ground.
const buildings = (m: Medium, bright: boolean) =>
  h(
    "figure",
    { style: themeVars(tint(seed, m, bright)) },
    h("figcaption", {}, `施設${nouns.length}種${bright ? "　明" : "　暗"}`),
    h(
      "div",
      { class: "lands buildings" },
      nouns.map((noun) =>
        h(
          "svg",
          { viewBox: "-32 -46 108 88", role: "img", "aria-label": noun },
          site(seed, { id: "pl0", noun: "", facility: noun, visited }),
          h(
            "text",
            { class: "site-name", x: 22, y: 34, "font-size": 13 },
            noun,
          ),
        ),
      ),
    ),
  );

function render() {
  history.replaceState(
    null,
    "",
    `#${new URLSearchParams({ w: String(seed), light, visited: visited ? "1" : "0", large: large ? "1" : "0", ...(only && { medium: only }), ...(facility && { facility }) })}`,
  );
  const toggle = (label: string, on: boolean, set: () => void) =>
    h(
      "button",
      {
        "aria-pressed": String(on),
        onclick: () => {
          set();
          render();
        },
      },
      label,
    );
  const at = scrollY;
  app.replaceChildren(
    h(
      "main",
      { class: "gallery" },
      h("h1", {}, "拠点の一覧"),
      h(
        "div",
        { class: "picks" },
        h(
          "label",
          {},
          "世界シード ",
          h("input", {
            type: "text",
            inputmode: "numeric",
            value: seed,
            onchange: (e: Event) => {
              seed =
                parseSeed((e.currentTarget as HTMLInputElement).value) ?? seed;
              render();
            },
          }),
        ),
        toggle("次のシード", false, () => {
          seed = (seed + 1) % 2 ** 32;
        }),
        h(
          "span",
          {},
          (Object.keys(LIGHTS) as Light[]).map((k) =>
            toggle(LIGHTS[k], k === light, () => {
              light = k;
            }),
          ),
        ),
        h(
          "label",
          {},
          "施設 ",
          h(
            "select",
            {
              onchange: (e: Event) => {
                facility = (e.currentTarget as HTMLSelectElement).value;
                render();
              },
            },
            ["", ...nouns, "cell"].map((n) =>
              h(
                "option",
                { value: n, selected: n === facility },
                n === "cell" ? "牢" : n || "なし",
              ),
            ),
          ),
        ),
        toggle("訪問済み", visited, () => {
          visited = !visited;
        }),
        toggle("現在地", here, () => {
          here = !here;
        }),
        (Object.keys(BADGES) as Badge[]).map((k) =>
          toggle(BADGES[k], shown.has(k), () => {
            if (!shown.delete(k)) shown.add(k);
          }),
        ),
        toggle("大きく見る", large, () => {
          large = !large;
        }),
      ),
      h(
        "p",
        { class: "small dim" },
        "上の切り替えは地形の一覧に効く。地図の見本は、すべての状況を一度に並べたもの。",
      ),
      h(
        "div",
        { class: `tiles sheets${only ? " one" : ""}` },
        MEDIA.filter((m) => !only || m.id === only).flatMap((m) =>
          (light === "both" ? [false, true] : [light === "light"]).map((b) =>
            tile(m, b),
          ),
        ),
        (light === "both" ? [false, true] : [light === "light"]).map((b) =>
          buildings(MEDIA.find((m) => m.id === only) ?? MEDIA[0], b),
        ),
      ),
    ),
  );
  scrollTo(0, at);
}
render();
