// Pure rendering: ViewModel + callbacks -> elements. No game rules live here.

import { parseSeed, stream } from "../core/rng.ts";
import type { SlotName } from "../persistence/storage.ts";
import type {
  ActionModel,
  BattleModel,
  CardModel,
  EndingModel,
  EpilogueModel,
  ExitModel,
  FieldModel,
  MapModel,
  PendingView,
  WhereaboutsModel,
} from "../simulation/project.ts";
import type { Failure, MeansType, Offer } from "../types.ts";
import { elapsed, icon, meteor, routeBend, starChart } from "./art.ts";
import { backdrop } from "./backdrop.ts";
import { type Attrs, type Children, h } from "./dom.ts";
import { figure, portrait } from "./figure.ts";
import {
  BADGES,
  type Badge,
  barrier,
  crowd,
  pin,
  badges as placeBadges,
  site,
} from "./places.ts";
import { relationChart } from "./relations.ts";
import { soundButton } from "./sound.ts";

export type TabName = "goal" | "deck" | "items" | "people" | "log";
export interface UiState {
  tab: TabName;
  side: boolean;
  sheet: boolean;
  trade: string | null;
}
export interface MapFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  font: number;
}
// Everything a screen may ask the program to do.
export interface MapHandlers {
  sheet(): void;
  ask(exit: ExitModel): void;
  far(place: MapModel["places"][number]): void;
}
export interface Handlers extends MapHandlers {
  begin(w: string, p: string): void;
  roll(): number;
  load(slot: SlotName): void;
  saves(): void;
  cancel(): void;
  title(): void;
  another(): void;
  menu(): void;
  sound(): void;
  toast(text: string): void;
  tab(name: TabName | null): void;
  relations(): void;
  open(target: string): void;
  quick(target: string, action: string): void; // acts without opening
  close(): void;
  trade(action: string | null): void;
  act(action: string, offer?: Offer): void;
  offer(accept: boolean): void;
  choose(card: string | null): void;
  respond(option: string): void;
  encounter(action: string): void;
  fight(): void;
  withdraw(): void;
  play(card: string): void;
  endTurn(): void;
  claim(): void;
  retry(): void;
  retreat(): void;
  finalize(ending: EndingModel): void;
  disclose(): void;
  replay(): void;
  update(): void;
}
export interface TitleModel {
  sky: number; // picks the star chart while no world seed is entered
  canResume: boolean;
  w?: string;
  p?: string;
  error?: string | null;
  warning?: string | null;
  update?: boolean; // a newer build of the game is ready
}
export interface LoadingModel {
  w: number;
  progress: number;
  label: string;
}
export interface FailureModel {
  w: number;
  v: number;
  failures: Failure[];
}

export function card(c: CardModel, attrs: Attrs = {}, extra: Children[] = []) {
  const op = c.head?.op ?? c.ops[0] ?? "status",
    kids = [
      h("div", { class: "seal", "aria-hidden": "true" }, icon(op)),
      c.drawbacks.length > 0 && crack(),
      h(
        "header",
        {},
        h("span", { class: "name" }, c.name),
        h(
          "span",
          { class: "cost", "aria-label": `コスト${c.cost}` },
          h("span", {}, c.passive ? "常" : c.cost),
        ),
      ),
      c.level > 0 &&
        h(
          "div",
          { class: "honed", role: "img", "aria-label": `強化${c.level}段階` },
          Array.from({ length: c.level }, () => h("i", { class: "notch" })),
        ),
      c.guard && h("div", { class: "guard" }, c.guard),
      c.head &&
        h(
          "div",
          { class: "main-effect" },
          h("strong", { class: "figure-n" }, c.head.n),
          h("span", { class: "figure-label" }, c.head.label),
        ),
      c.rest.length > 0 &&
        h(
          "ul",
          {},
          c.rest.map((l) => h("li", {}, l)),
        ),
      c.drawbacks.length > 0 &&
        h(
          "div",
          { class: "price" },
          h("b", { class: "price-label" }, "代償"),
          c.drawbacks.join("、"),
        ),
      c.passive && h("div", {}, "毎ターン自動で働く"),
      c.uses.length > 0 &&
        h("div", { class: "use" }, `冒険：${c.uses.join("、")}`),
      ...extra,
    ];
  return h(
    attrs.onclick || attrs.disabled ? "button" : "article",
    {
      ...attrs,
      class: `card op-${op}${c.level ? " upgraded" : ""}${c.drawbacks.length ? " costly" : ""}`,
    },
    kids,
  );
}
// Runs in from the edge of a card that hurts its user.
const crack = () =>
  h(
    "svg",
    { class: "crack", viewBox: "0 0 60 90", "aria-hidden": "true" },
    h("path", { d: "M60 8L43 20 48 33 27 45 33 60 17 84" }),
    h("path", { d: "M43 20L30 17M27 45L12 42M33 60L46 70" }),
  );
const terms = (c: CardModel) =>
  c.terms.map((t) => h("p", { class: "small dim" }, `「${t.name}」${t.text}`));

const dice = () =>
  h(
    "svg",
    { viewBox: "0 0 24 24", "aria-hidden": "true" },
    h("rect", { x: 3, y: 3, width: 18, height: 18, rx: 4 }),
    [
      [8, 8],
      [16, 8],
      [12, 12],
      [8, 16],
      [16, 16],
    ].map(([cx, cy]) => h("circle", { cx, cy, r: 1.6 })),
  );
function seedField(
  name: "w" | "p",
  label: string,
  placeholder: string,
  value: string | undefined,
  on: Handlers,
  changed?: (text: string) => void,
) {
  const id = `seed-${name}`,
    input = h("input", {
      id,
      type: "text",
      name,
      inputmode: "numeric",
      autocomplete: "off",
      placeholder,
      value: value ?? "",
      oninput: (e) => changed?.(e.target.value),
    });
  return h(
    "div",
    { class: "seed" },
    h("label", { for: id }, label),
    input,
    h(
      "button",
      {
        type: "button",
        class: "dice",
        "aria-label": `${label}をランダムに決める`,
        title: "ランダムに決める",
        onclick: () => {
          input.value = String(on.roll());
          changed?.(input.value);
        },
      },
      dice(),
    ),
  );
}
export function titleView(m: TitleModel, on: Handlers) {
  // A world seed has its own sky; without a valid one, the sky is whatever was drawn.
  const skyOf = (text: string) => parseSeed(text) ?? m.sky;
  let sky = skyOf(m.w ?? ""),
    chart = starChart(sky);
  const follow = (text: string) => {
    const next = skyOf(text);
    if (next === sky) return;
    sky = next;
    const drawn = starChart(sky);
    drawn.classList.add("fresh");
    chart.replaceWith(drawn);
    chart = drawn;
  };
  return h(
    "main",
    { class: "title" },
    chart,
    meteor(on.roll),
    h(
      "div",
      {},
      h(
        "div",
        {},
        h("h1", {}, "星霜異聞録"),
        h(
          "p",
          { class: "dim" },
          "数から生まれる世界で、誰を助け、何を手放すか。",
        ),
      ),
      m.warning && h("p", { class: "warn" }, m.warning),
      m.update &&
        h("button", { onclick: on.update }, "新しい版が届いている。切り替える"),
      m.canResume &&
        h(
          "button",
          { class: "primary", onclick: () => on.load("auto") },
          "続きから",
        ),
      h(
        "form",
        {
          class: "fields",
          onsubmit: (e) => {
            e.preventDefault();
            on.begin(e.target.w.value, e.target.p.value);
          },
        },
        seedField("w", "世界シード", "空欄なら自動で決まる", m.w, on, follow),
        seedField("p", "プレイシード", "空欄なら世界シードから決まる", m.p, on),
        m.error && h("p", { class: "bad", role: "alert" }, m.error),
        h("button", { class: m.canResume ? "" : "primary" }, "新しい世界へ"),
      ),
      h(
        "div",
        { class: "row ends" },
        h("button", { class: "plain", onclick: on.saves }, "保存と読込"),
        soundButton(on.sound),
      ),
    ),
  );
}
// The point of the page the dive heads for: any direction, but never the very middle.
function diveTarget(seed: number) {
  const r = stream("dive", seed),
    turn = r.next() * Math.PI * 2,
    reach = 20 + r.next() * 22;
  return [Math.cos(turn), Math.sin(turn)].map(
    (n) => `${(50 + n * reach).toFixed(1)}%`,
  );
}
// The star chart of the title screen, if handed over, rushes past while the world is made.
export function loadingView(
  m: LoadingModel,
  on: Handlers,
  chart: SVGElement | null,
) {
  if (chart) {
    chart.classList.remove("fresh");
    // Moving the chart restarts its animations; the planets carry on from where they are.
    chart.style.setProperty("--elapsed", elapsed());
  }
  const [left, top] = diveTarget(on.roll());
  return h(
    "main",
    { class: "title loading" },
    chart &&
      h(
        "div",
        {
          class: "dive",
          "aria-hidden": "true",
          style: { "transform-origin": `${left} ${top}` },
        },
        chart,
      ),
    // The planet the dive has been heading for all along, lit from the side of the sun.
    chart &&
      h("div", {
        class: "destination",
        "aria-hidden": "true",
        style: {
          left,
          top,
          "--lit-x": chart.classList.contains("west") ? "28%" : "72%",
          "--lit-y": chart.classList.contains("north") ? "28%" : "72%",
        },
      }),
    h(
      "div",
      {},
      h("h2", {}, "世界を編んでいる"),
      h("p", { class: "dim" }, `世界シード ${m.w}`),
      h("progress", { max: 1, value: m.progress, "aria-label": "生成の進み" }),
      h("p", { class: "small dim step" }, m.label),
      h("button", { onclick: on.cancel }, "やめる"),
    ),
  );
}
// Settles when the dive is over, or at once when there is none. Leaving the screen also ends it.
export const diveEnd = (root: HTMLElement) =>
  Promise.allSettled(
    (root.querySelector(".dive")?.getAnimations?.() ?? []).map(
      (a) => a.finished,
    ),
  );
// Shows the progress in place, because drawing the screen again would restart the dive.
export function updateLoading(root: HTMLElement, m: LoadingModel) {
  const bar = root.querySelector("progress"),
    step = root.querySelector(".step");
  if (bar) bar.value = m.progress;
  if (step) step.textContent = m.label;
}
export function failureView(m: FailureModel, on: Handlers) {
  const count: Record<string, number> = {};
  for (const f of m.failures) {
    const k = `${f.stage}：${f.reason}`;
    count[k] = (count[k] ?? 0) + 1;
  }
  return h(
    "main",
    { class: "title" },
    h(
      "div",
      {},
      h("h2", {}, "この数からは世界が成り立たなかった"),
      h(
        "p",
        {},
        `世界シード ${m.w}／生成器 第${m.v}版。基準を満たす候補がなかったため、生成を終えた。以前の保存はそのまま残っている。`,
      ),
      h(
        "ul",
        { class: "small dim" },
        Object.entries(count).map(([k, n]) => h("li", {}, `${k}（${n}回）`)),
      ),
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "primary", onclick: on.another },
          "別のシードで生成する",
        ),
        h("button", { onclick: on.title }, "タイトルへ"),
      ),
    ),
  );
}

export const TABS: [TabName, string][] = [
  ["goal", "目的"],
  ["deck", "山札"],
  ["items", "持ち物"],
  ["people", "人物"],
  ["log", "記録"],
];
export function fieldView(vm: FieldModel, ui: UiState, on: Handlers) {
  const pane = {
    goal: goalPane,
    deck: deckPane,
    items: itemPane,
    people: peoplePane,
    log: logPane,
  }[ui.tab](vm, on);
  return h(
    "main",
    { class: "field" },
    h(
      "header",
      { class: "bar" },
      h(
        "div",
        { class: "names" },
        h("span", { class: "brand" }, vm.title),
        h("h1", {}, vm.subtitle),
      ),
      h(
        "p",
        { class: "goal" },
        vm.objective
          ? `当面の目的：${vm.objective}`
          : "行く末は、あなたの手に委ねられている",
      ),
      vm.hero.coin &&
        h(
          "button",
          {
            class: "purse",
            title: "手に入れ方を見る",
            onclick: () => on.tab("items"),
          },
          `${vm.hero.coin.name} ${vm.hero.coin.n}`,
        ),
      soundButton(on.sound),
      h("button", { onclick: on.menu }, "メニュー"),
    ),
    h(
      "div",
      { class: `stage${ui.sheet ? " with-sheet" : ""}` },
      h("canvas", { "aria-hidden": "true" }),
      mapSvg(vm, on, mapFrame(vm.map, ui.sheet)),
      h("div", { class: "clear" }),
      ui.sheet && placeSheet(vm, on),
    ),
    h(
      "aside",
      { class: `side${ui.side ? " open" : ""}`, "aria-label": "手元の記録" },
      h(
        "div",
        { class: "tabs", role: "tablist" },
        TABS.map(([k, t]) =>
          h(
            "button",
            {
              role: "tab",
              "data-tab": k,
              "aria-selected": String(ui.tab === k),
              onclick: () => on.tab(k),
            },
            t,
          ),
        ),
      ),
      h("div", { class: "pane" }, pane),
    ),
    h(
      "nav",
      { class: "nav" },
      h(
        "button",
        { "aria-pressed": String(!ui.side), onclick: () => on.tab(null) },
        "地図",
      ),
      TABS.map(([k, t]) =>
        h(
          "button",
          {
            "data-tab": k,
            "aria-pressed": String(ui.side && ui.tab === k),
            onclick: () => on.tab(k),
          },
          t,
        ),
      ),
    ),
  );
}
// Chooses the visible part of the map and a label size that stays readable on the current screen.
// Narrow screens show the surroundings while the place sheet is open. Otherwise the view holds every
// known place, unless that would shrink the pictures too far: then it stays around the hero, and the
// rest can be dragged into view. `whole` asks for every known place at any size.
export function mapFrame(
  map: MapModel,
  sheet: boolean,
  whole = false,
): MapFrame {
  const W = globalThis.innerWidth ?? 1280,
    H = globalThis.innerHeight ?? 800,
    narrow = W <= 860;
  const aw = narrow ? W : W - 380 - (sheet ? 416 : 0),
    ah = narrow ? (H - 147) * (sheet ? 0.44 : 1) : H - 64;
  const here = map.places.find((p) => p.here),
    near = new Set(map.routes.filter((r) => r.near).flatMap((r) => [r.a, r.b]));
  const shown =
    narrow && sheet && here
      ? map.places.filter((p) => p.here || near.has(p.id))
      : map.places;
  const xs = shown.map((p) => p.x),
    ys = shown.map((p) => p.y);
  // Wide screens have room for the ground around the outermost places too.
  const mx = narrow ? 90 : 140,
    my = narrow ? 75 : 105;
  let x = Math.min(...xs) - mx,
    y = Math.min(...ys) - my,
    w = Math.max(...xs) + mx - x,
    h2 = Math.max(...ys) + my - y;
  if (w < 460) {
    x -= (460 - w) / 2;
    w = 460;
  }
  if (h2 < 280) {
    y -= (280 - h2) / 2;
    h2 = 280;
  }
  const least = narrow ? 0.5 : 0.7;
  if (here && !whole && Math.min(aw / w, ah / h2) < least) {
    // Keeps to the known places, so that no room is wasted beyond the outermost ones.
    const part = (from: number, size: number, room: number, at: number) =>
      room >= size
        ? from
        : Math.min(from + size - room, Math.max(from, at - room / 2));
    const wide = Math.min(w, aw / least),
      tall = Math.min(h2, ah / least);
    x = part(x, w, wide, here.x);
    y = part(y, h2, tall, here.y);
    w = wide;
    h2 = tall;
  }
  const scale = Math.max(0.05, Math.min(aw / w, ah / h2));
  return { x, y, w, h: h2, font: Math.max(14, Math.min(40, 14 / scale)) };
}
export function mapSvg(
  vm: { map: MapModel; place: { exits: ExitModel[] } },
  on: MapHandlers,
  frame: MapFrame,
  whereabouts: readonly WhereaboutsModel[] = [], // people to draw at their places
) {
  const at = Object.fromEntries(vm.map.places.map((p) => [p.id, p]));
  const svg = h("svg", {
    viewBox: `${frame.x} ${frame.y} ${frame.w} ${frame.h}`,
    "aria-label": "地図",
    role: "group",
  });
  for (const r of vm.map.routes) {
    const a = at[r.a],
      b = at[r.b],
      { x: mx, y: my } = routeBend(r, a, b);
    const d = `M${a.x} ${a.y}Q${mx} ${my} ${b.x} ${b.y}`,
      cx = (a.x + 2 * mx + b.x) / 4,
      cy = (a.y + 2 * my + b.y) / 4;
    svg.append(
      h(
        "path",
        {
          d,
          fill: "none",
          stroke: r.near ? "var(--accent)" : "var(--dim)",
          "stroke-width": r.near ? 4 : 2.5,
          "stroke-dasharray": r.blocked ? "3 11" : r.span ? "16 5" : null,
          "stroke-linecap": "round",
        },
        h("title", {}, r.name),
      ),
    );
    if (r.blocked)
      svg.append(
        h(
          "g",
          {
            transform: `translate(${cx} ${cy}) scale(${Math.min(1.7, frame.font / 14)})`,
          },
          barrier(),
        ),
      );
    if (r.oneway) {
      const t = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      svg.append(
        h("path", {
          d: "M-9 -9L8 0L-9 9z",
          fill: "var(--ink)",
          transform: `translate(${cx + (r.blocked ? 22 : 0)} ${cy}) rotate(${t})`,
        }),
      );
    }
  }
  // On small screens the map shrinks, so its marks grow against it; pictures only a little,
  // since places lie close together.
  const font = frame.font,
    big = Math.min(1.25, font / 14),
    bold = Math.min(1.7, font / 14),
    small = Math.min(2.2, font / 14) / big, // faces in a crowd, which stand just above the name
    boxes: { x: number; y: number; w: number }[] = [],
    names: Element[] = []; // in front of every picture
  // Nearer places stand in front of farther ones.
  const places = [...vm.map.places].sort((p, q) => p.y - q.y);
  for (const p of places) {
    // Places outside a close-up can be dragged into view, so only labels inside it are kept off its edges.
    const inside =
      p.x >= frame.x &&
      p.x <= frame.x + frame.w &&
      p.y >= frame.y &&
      p.y <= frame.y + frame.h;
    const reach = vm.place.exits.find(
      (e) =>
        e.open &&
        vm.map.routes.some(
          (r) => r.id === e.route && (r.a === p.id || r.b === p.id),
        ) &&
        !p.here,
    );
    const act = () => (p.here ? on.sheet() : reach ? on.ask(reach) : on.far(p));
    const marks: Badge[] = [];
    if (p.working !== null) marks.push(p.working ? "working" : "stopped");
    // Names every known facility, since the picture shows one of them and only its kind.
    const sites = p.facilities.map(facilityText).join("、"),
      titles = { working: sites, stopped: sites };
    if (p.blight) marks.push("blight");
    if (p.ending) marks.push("ending");
    const people = whereabouts.filter((q) => q.place === p.id),
      others = people.filter((q) => !q.hero); // the hero has the pin
    const w = p.name.length * font,
      below = 17 * big + font,
      above = -60 * big;
    const hit = (y: number) =>
      boxes.some(
        (q) =>
          Math.abs(q.x - p.x) < (q.w + w) / 2 &&
          Math.abs(q.y - y) < font * 1.15,
      ) ||
      places.some(
        (q) =>
          q !== p &&
          Math.abs(q.x - p.x) < w / 2 + 40 * big &&
          y > q.y - 46 * big &&
          y - font < q.y + 14 * big,
      );
    const dy = hit(p.y + below) && !hit(p.y + above) ? above : below;
    boxes.push({ x: p.x, y: p.y + dy, w });
    const x = inside
      ? Math.min(frame.x + frame.w - w / 2, Math.max(frame.x + w / 2, p.x)) -
        p.x
      : 0;
    names.push(
      h(
        "text",
        {
          class: `place-name${p.visited ? "" : " unseen"}`,
          "aria-hidden": "true",
          x: p.x + x,
          y: p.y + dy,
          "text-anchor": "middle",
          "font-size": font,
          "font-weight": p.here ? 700 : 400,
          onclick: act,
        },
        p.name,
      ),
    );
    svg.append(
      h(
        "g",
        {
          class: "node",
          "data-place": p.id,
          tabindex: 0,
          role: "button",
          "aria-label": [
            p.name,
            p.here && "（現在地）",
            !p.visited && "（まだ見ぬ地）",
            sites && `（${sites}）`,
            ...marks
              .filter((m) => m !== "working" && m !== "stopped")
              .map((m) => `（${BADGES[m]}）`),
            people.length > 0 && `（${people.map((q) => q.name).join("、")}）`,
          ]
            .filter(Boolean)
            .join(""),
          transform: `translate(${p.x} ${p.y})`,
          onclick: act,
          onkeydown: (e: KeyboardEvent) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              act();
            }
          },
        },
        sites && h("title", {}, sites),
        h(
          "g",
          { transform: `scale(${big})` },
          h("rect", {
            x: -46,
            y: -50,
            width: 92,
            height: 68,
            fill: "transparent",
          }),
          // Where one can go from here, and where one is
          h("ellipse", {
            class: `ring${reach || p.here ? " open" : ""}`,
            cy: 3,
            rx: 50,
            ry: 16,
          }),
          site(vm.map.seed, { ...p, noun: p.noun ?? "" }),
          placeBadges(marks, bold / big, titles),
          p.here &&
            h(
              "g",
              { transform: `translate(-30 -4) scale(${bold / big})` },
              pin(vm.map.seed, vm.map.hero.look, vm.map.hero.name),
            ),
          others.length > 0 &&
            h(
              "g",
              {
                transform: `translate(0 ${17 - 12.5 * small}) scale(${small})`,
              },
              crowd(vm.map.seed, others),
            ),
        ),
      ),
    );
  }
  svg.append(...names);
  return svg;
}
// The whole map after the ending. Choosing a place tells who was there.
function finalMap(vm: EpilogueModel, whereabouts: WhereaboutsModel[]) {
  let chosen: string | null = null;
  const detail = h("div", { class: "present", "aria-live": "polite" });
  const choose = (id: string | null) => {
    chosen = id;
    for (const n of svg.querySelectorAll(".node")) {
      const mine = n.getAttribute("data-place") === id;
      n.setAttribute("class", `node${mine ? " chosen" : ""}`);
      n.setAttribute("aria-pressed", String(mine));
    }
    const place = vm.map.places.find((p) => p.id === id),
      people = whereabouts.filter((p) => p.place === id);
    detail.replaceChildren(
      ...(place
        ? [
            h("h3", {}, place.name),
            ...people.map((p) =>
              h(
                "div",
                { class: "one" },
                portrait(vm.seeds.w, p.look, p.name, !p.alive),
                h(
                  "div",
                  {},
                  h("strong", {}, p.name),
                  h("span", { class: "small dim" }, `　${p.role}`),
                  p.notes.length > 0 &&
                    h("div", { class: "small" }, p.notes.join("／")),
                ),
              ),
            ),
            ...(people.length
              ? []
              : [h("p", { class: "small dim" }, "ここには誰もいなかった。")]),
          ]
        : [
            h(
              "p",
              { class: "small dim" },
              "物語が終わったときの居場所。場所を選ぶと、そこにいた人がわかる。",
            ),
          ]),
    );
  };
  const press = (id: string | undefined) =>
    choose(!id || chosen === id ? null : id);
  const svg = mapSvg(
    { ...vm, place: { exits: [] } },
    {
      sheet: () => press(vm.map.places.find((p) => p.here)?.id),
      ask() {},
      far: (p) => press(p.id),
    },
    mapFrame(vm.map, false, true),
    whereabouts,
  );
  choose(null);
  return [
    h("div", { class: "stage", style: { "aspect-ratio": "10/7" } }, svg),
    detail,
  ];
}
const badges = (p: FieldModel["place"]["people"][number]) =>
  (p.captive || p.ailing || p.mate) &&
  h(
    "span",
    { class: "badges" },
    p.captive && h("span", { class: "tag bad" }, "捕らわれ"),
    p.ailing && h("span", { class: "tag bad" }, "不調"),
    p.mate && h("span", { class: "tag good" }, "同行中"),
  );
// Stays in view while the rest of its box scrolls.
const boxHead = (title: string, onclose: () => void) =>
  h(
    "div",
    { class: "row box-head" },
    h("h2", { class: "grow" }, title),
    h(
      "button",
      { class: "plain", onclick: onclose, "aria-label": "閉じる" },
      "✕",
    ),
  );
type KnownFacility = MapModel["places"][number]["facilities"][number];
const facilityText = ({ name, working }: KnownFacility) =>
  working === null
    ? `${name}がある`
    : `${name}が${working ? "動いている" : "止まっている"}`;
function placeSheet(vm: FieldModel, on: Handlers) {
  // Facilities with something to do are among the things already.
  const idle = (
    vm.map.places.find((p) => p.id === vm.place.id)?.facilities ?? []
  ).filter((f) => !vm.things.some((t) => t.id === f.id));
  return h(
    "section",
    { class: "sheet", "aria-label": vm.place.name },
    boxHead(vm.place.name, on.sheet),
    vm.endings
      .filter((e) => e.ready)
      .map((e) =>
        h(
          "button",
          { class: "primary", onclick: () => on.finalize(e) },
          `ここで見届ける：${e.title}`,
        ),
      ),
    vm.place.people.length > 0 &&
      h(
        "div",
        { class: "folk" },
        vm.place.people.map((p) =>
          h(
            "button",
            { onclick: () => on.open(p.id) },
            portrait(vm.seeds.w, p.look, p.name),
            h("strong", {}, p.name),
            h("span", { class: "small dim" }, p.role),
            badges(p),
          ),
        ),
      ),
    vm.things.length + idle.length > 0 &&
      h(
        "div",
        { class: "things" },
        vm.things.map((t) => {
          const { quick } = t;
          return h(
            "button",
            {
              class: "thing",
              onclick: () => (quick ? on.quick(t.id, quick.id) : on.open(t.id)),
            },
            t.kind && h("span", { class: "tag" }, t.kind),
            h(
              "span",
              { class: "grow" },
              t.name,
              !t.count &&
                h("span", { class: "small dim" }, "　今はできることがない"),
            ),
            h("span", { class: "go" }, quick ? quick.verb : "›"),
          );
        }),
        idle.map((f) =>
          h(
            "div",
            { class: "thing still" },
            h("span", { class: "tag" }, "施設"),
            h("span", { class: "grow" }, facilityText(f)),
          ),
        ),
      ),
    !vm.place.people.length &&
      !vm.things.length &&
      h("p", { class: "dim" }, "ここには、いま手を出せることがない。"),
    h("h3", {}, "道"),
    h(
      "div",
      { class: "list" },
      vm.place.exits.map((x) =>
        h(
          "button",
          { disabled: !x.open, onclick: () => on.ask(x) },
          h("span", {}, `${x.to}へ`, !x.visited && "（まだ見ぬ地）"),
          h(
            "span",
            { class: "small dim" },
            [x.name, x.why, ...x.warnings].filter(Boolean).join("／"),
          ),
          x.hints.map((t) => h("span", { class: "hint small" }, t)),
        ),
      ),
    ),
  );
}
function goalPane(vm: FieldModel) {
  return [
    h(
      "section",
      {},
      h(
        "div",
        { class: "person" },
        portrait(vm.seeds.w, vm.hero.look, vm.hero.name),
        h(
          "div",
          {},
          h("h2", {}, `${vm.hero.role}の${vm.hero.name}`),
          h(
            "p",
            { class: "dim small" },
            `${vm.hero.body}${vm.hero.ailing ? "。体の具合がよくない" : ""}`,
          ),
        ),
      ),
      vm.wishes.map((w) =>
        h(
          "div",
          { class: "entry" },
          h("strong", {}, w.text),
          h("span", { class: "small dim" }, w.why),
        ),
      ),
    ),
    h(
      "section",
      {},
      h("h2", {}, "見えてきた結末"),
      vm.endings.length
        ? vm.endings.map((e) =>
            h(
              "div",
              { class: "entry" },
              h("strong", {}, e.title),
              e.lost
                ? h("span", { class: "bad small" }, `失われた：${e.lost}`)
                : [
                    e.leaves.map((l) =>
                      h(
                        "span",
                        { class: `leaf small${l.ok ? " ok" : ""}` },
                        l.text,
                      ),
                    ),
                    e.satisfied &&
                      h(
                        "span",
                        { class: "good small" },
                        `${e.where}で見届けられる`,
                      ),
                  ],
              h("span", { class: "small dim" }, e.reasons.join("")),
            ),
          )
        : h(
            "p",
            { class: "dim small" },
            "事情を知れば、目指す先が見えてくる。",
          ),
    ),
  ];
}
const deckPane = (vm: FieldModel) => [
  h("h2", {}, `山札 ${vm.deck.length}枚`),
  h(
    "div",
    { class: "cards" },
    vm.deck.map((c) =>
      card(c, {}, [h("span", { class: "small dim" }, c.origin)]),
    ),
  ),
  h(
    "section",
    {},
    [
      ...new Map(
        vm.deck.flatMap((c) => c.terms).map((t) => [t.name, t]),
      ).values(),
    ].map((t) => h("p", { class: "small" }, `「${t.name}」${t.text}`)),
  ),
];
// Says where money comes from, naming only the traders the hero already knows.
function purseNote(vm: FieldModel) {
  const { coin } = vm.hero;
  if (!coin) return null;
  const traders = vm.people.filter((p) => p.trader && p.alive);
  return h(
    "section",
    { class: "entry" },
    h("strong", {}, `${coin.name} ${coin.n}枚`),
    h(
      "span",
      { class: "small" },
      "交易品や装備を人に売るか、困っている人を大きく助けると手に入る。",
    ),
    h(
      "span",
      { class: "small dim" },
      "行商人のような商いをする人は、何でも高めに買う。ほかの人は、関心のある品だけを安めに買う。",
    ),
    h(
      "span",
      { class: "small" },
      traders.length
        ? `知っている商人：${traders.map((p) => `${p.role}の${p.name}${p.place ? `（${p.place}）` : ""}`).join("、")}`
        : "商いをする人には、まだ出会っていない。",
    ),
  );
}
const itemPane = (vm: FieldModel) => [
  purseNote(vm),
  h("h2", {}, "持ち物"),
  h(
    "div",
    {},
    vm.items.length
      ? vm.items.map((i) =>
          h(
            "div",
            { class: "entry" },
            h("strong", {}, i.name),
            h(
              "span",
              { class: "small dim" },
              `${i.text}${i.battle ? "カードとして山札に入っている。" : ""}`,
            ),
            i.uses.length > 0 &&
              h("span", { class: "small" }, `できること：${i.uses.join("、")}`),
          ),
        )
      : h("p", { class: "dim" }, "手元には何もない。"),
  ),
];
const peoplePane = (vm: FieldModel, on: Handlers) => [
  h(
    "div",
    { class: "row" },
    h("h2", { class: "grow" }, "出会った人々"),
    vm.people.length + vm.departed.length > 0 &&
      h("button", { onclick: on.relations }, "相関図"),
  ),
  h(
    "div",
    {},
    vm.people.map((p) =>
      h(
        "div",
        { class: "entry person" },
        portrait(vm.seeds.w, p.look, p.name, !p.alive),
        h(
          "div",
          {},
          h("strong", {}, `${p.role}の${p.name}`),
          h(
            "span",
            { class: "small dim" },
            [p.body, p.gender, ...p.office, ...p.ties].join("／"),
          ),
          h(
            "span",
            { class: "small" },
            p.alive
              ? `${p.lost ? "行方が知れない。" : ""}${p.feeling}${p.place ? `。最後に知った居場所は${p.place}` : ""}`
              : "もうこの世にいない",
          ),
          p.wish &&
            h(
              "span",
              { class: "small" },
              `聞いた願い：${p.wish.text}${p.wish.done ? "（叶った）" : ""}`,
            ),
        ),
      ),
    ),
  ),
  vm.departed.length > 0 &&
    h(
      "section",
      {},
      h("h2", {}, "故人"),
      vm.departed.map((p) =>
        h(
          "div",
          { class: "entry person" },
          portrait(vm.seeds.w, p.look, p.name, true),
          h(
            "div",
            {},
            h("strong", {}, p.name),
            h(
              "span",
              { class: "small dim" },
              [p.body, p.gender].filter(Boolean).join("／"),
            ),
            h("span", { class: "small" }, p.account),
          ),
        ),
      ),
    ),
];
const logPane = (vm: FieldModel) => [
  h(
    "section",
    {},
    h("h2", {}, "知り得たこと"),
    vm.records.map((r) =>
      h(
        "div",
        { class: "entry" },
        h("strong", {}, r.topic),
        h("span", { class: "small" }, r.text),
        (r.evidence || r.public) &&
          h(
            "span",
            { class: "small dim" },
            r.public ? "広く知られている" : "証しがある",
          ),
      ),
    ),
  ),
  h(
    "section",
    {},
    h("h2", {}, "年代記"),
    vm.chronicle.length
      ? [...vm.chronicle]
          .reverse()
          .map((c) => h("p", { class: "entry small" }, c.text))
      : h("p", { class: "dim small" }, "まだ何も記されていない。"),
  ),
];

const MEANS: Partial<Record<MeansType, string>> = {
  force: "戦い",
  bargain: "取引",
  slip: "隠密",
  debate: "説得",
  calm: "鎮静",
  leverage: "秘密",
  authority: "権限",
};
type PersonPending = Extract<PendingView, { type: "person" }>;
interface Option {
  label: string;
  battle?: string | boolean;
  disabled?: string;
  notes?: string[];
}
export function dialog(vm: FieldModel, ui: UiState, on: Handlers) {
  const P = vm.pending;
  if (!P) return null;
  const box = (...kids: Children[]) =>
    h(
      "div",
      { class: "veil" },
      h(
        "section",
        {
          class: "dialog",
          role: "dialog",
          "aria-modal": "true",
          "aria-label": P.title,
        },
        P.type === "event" || P.type === "person"
          ? boxHead(P.title, on.close)
          : h("h2", {}, P.title),
        ...kids,
      ),
    );
  const options = <T extends Option>(list: T[], pick: (o: T) => void) =>
    h(
      "div",
      { class: "list" },
      list.map((o) =>
        h(
          "button",
          { disabled: Boolean(o.disabled), onclick: () => pick(o) },
          h(
            "span",
            {},
            o.battle && h("span", { class: "tag" }, "戦い"),
            o.label,
          ),
          o.disabled && h("span", { class: "small" }, o.disabled),
          (o.notes ?? []).map((n) => h("span", { class: "small dim" }, n)),
        ),
      ),
    );
  const row = (a: ActionModel) => actionRow(vm, ui, a, on);
  if (P.type === "opening")
    return box(
      h("p", { class: "prose" }, P.text),
      h("button", { class: "primary", onclick: on.close }, "旅を始める"),
    );
  if (P.type === "realize")
    return box(
      h("p", { class: "prose" }, P.text),
      h("button", { class: "primary", onclick: on.close }, "胸に刻む"),
    );
  if (P.type === "event")
    return box(
      h("p", { class: "prose" }, P.text),
      h("div", { class: "list" }, P.actions.map(row)),
    );
  if (P.type === "person") {
    const who = vm.people.find((p) => p.id === P.id),
      now = vm.place.people.find((p) => p.id === P.id);
    return box(
      who &&
        h(
          "div",
          { class: "person who" },
          portrait(vm.seeds.w, who.look, who.name),
          h(
            "div",
            {},
            now && badges(now),
            h(
              "span",
              { class: "small dim" },
              [who.body, who.gender, ...who.office, ...who.ties].join("／"),
            ),
            h("span", { class: "small" }, who.feeling),
            P.wish && h("span", { class: "small" }, `願い：${P.wish}`),
          ),
        ),
      P.say && h("p", { class: "prose" }, P.say),
      P.troubles.map((t) =>
        h(
          "div",
          { class: "list" },
          h("p", { class: "small" }, t.text),
          t.actions.map(row),
        ),
      ),
      P.talk.length > 0 && h("div", { class: "list" }, P.talk.map(row)),
      P.goods.length > 0 && [
        h("h3", {}, "持ち物"),
        P.goods.map((g) => goodsRow(vm, ui, g, on)),
      ],
      P.lessons.length > 0 && [
        h("h3", {}, "教わる"),
        h("div", { class: "list" }, P.lessons.map(row)),
      ],
      !P.troubles.length &&
        !P.talk.length &&
        !P.goods.length &&
        !P.lessons.length &&
        h("p", { class: "dim" }, "今は用がない。"),
    );
  }
  if (P.type === "report")
    return box(
      P.lines.map((l) =>
        h(
          "div",
          {},
          h("p", { class: "prose" }, l.text),
          l.effects.map((e) => h("p", { class: "small" }, `・${e}`)),
        ),
      ),
      P.endings.map((e) =>
        h(
          "p",
          { class: e.how === "lost" ? "bad" : "good" },
          {
            found: `目指せる結末が見えた：${e.title}`,
            born: `新たな結末が生まれた：${e.title}`,
            lost: `結末が失われた：${e.title}`,
            ready: `「${e.title}」が整った。${e.where}で見届けられる`,
          }[e.how],
        ),
      ),
      h("button", { class: "primary", onclick: on.close }, "先へ"),
    );
  if (P.type === "offer")
    return box(
      h("p", { class: "prose" }, P.text),
      P.card
        ? [h("div", { class: "cards" }, card(P.card)), terms(P.card)]
        : null,
      h(
        "div",
        { class: "row" },
        h(
          "button",
          { class: "primary", onclick: () => on.offer(true) },
          "受け取る",
        ),
        h("button", { onclick: () => on.offer(false) }, "断る"),
      ),
    );
  if (P.type === "choose")
    return box(
      h("p", {}, P.text),
      h(
        "div",
        { class: "cards" },
        P.cards.map((c) =>
          card(c, { onclick: () => on.choose(c.id), disabled: c.max }, [
            c.next &&
              h(
                "span",
                { class: "good small" },
                `→ コスト${c.next.cost}：${c.next.lines.join("・")}`,
              ),
            c.max && h("span", { class: "small" }, "鍛えきっている"),
          ]),
        ),
      ),
      h("button", { class: "plain", onclick: () => on.choose(null) }, "やめる"),
    );
  if (P.type === "intercept")
    return box(
      h("p", { class: "prose" }, P.text),
      options(P.options, (o) => on.respond(o.id)),
    );
  if (P.type === "encounter")
    return box(
      h("p", { class: "prose" }, P.text),
      options(P.options, (o) => on.encounter(o.id)),
    );
  if (P.type === "prepare")
    return box(
      h("p", { class: "prose" }, P.text),
      h("p", { class: "small dim" }, `山札 ${P.deck}枚`),
      h(
        "div",
        { class: "row" },
        h("button", { class: "primary", onclick: on.fight }, "戦いを始める"),
        h("button", { onclick: on.withdraw }, "退く"),
      ),
    );
  return null;
}
const termsButton = (ui: UiState, a: ActionModel, on: Handlers) =>
  h(
    "button",
    {
      onclick: () => on.trade(ui.trade === a.id ? null : a.id),
      "aria-expanded": String(ui.trade === a.id),
    },
    "条件",
  );
const cardDetails = (c: CardModel) =>
  h(
    "details",
    { class: "small" },
    h("summary", {}, "手に入るカードを見る"),
    h("div", { class: "cards" }, card(c)),
    terms(c),
  );
function actionRow(vm: FieldModel, ui: UiState, a: ActionModel, on: Handlers) {
  return h(
    "div",
    {},
    h(
      "div",
      { class: "option" },
      h(
        "button",
        { disabled: Boolean(a.disabled), onclick: () => on.act(a.id) },
        h(
          "span",
          { class: "deal" },
          h(
            "span",
            { class: "grow" },
            a.means &&
              MEANS[a.means] &&
              h(
                "span",
                { class: "tag" },
                a.means === "force" && !a.battle ? "無理強い" : MEANS[a.means],
              ),
            a.terms?.act ?? a.label,
          ),
          a.terms && h("span", { class: "pay" }, a.terms.pay),
        ),
        a.disabled && h("span", { class: "small" }, a.disabled),
        a.effects.length > 0 &&
          h("span", { class: "small dim" }, `見込み：${a.effects.join("、")}`),
        a.notes.map((n) => h("span", { class: "small dim" }, n)),
      ),
      a.tradable && termsButton(ui, a, on),
    ),
    ui.trade === a.id && tradeForm(vm, a, on),
    a.card && cardDetails(a.card),
  );
}
// One item with every way to come by it, or to part with it.
function goodsRow(
  vm: FieldModel,
  ui: UiState,
  g: PersonPending["goods"][number],
  on: Handlers,
) {
  const open = g.deals.find((a) => a.tradable),
    gained = g.deals.find((a) => a.card)?.card;
  return h(
    "div",
    { class: "goods" },
    h(
      "strong",
      {},
      g.name,
      g.mine && h("span", { class: "small dim" }, "　あなたの品"),
    ),
    h(
      "div",
      { class: "deals" },
      g.deals.map((a) =>
        h(
          "button",
          {
            class: a.battle ? "bad" : "",
            disabled: Boolean(a.disabled),
            onclick: () => on.act(a.id),
          },
          a.deal,
        ),
      ),
      open && termsButton(ui, open, on),
    ),
    [
      ...new Set(
        g.deals.flatMap((a) => [
          a.disabled,
          a.effects.length > 0 && `見込み：${a.effects.join("、")}`,
          ...a.notes,
        ]),
      ),
    ].map((t) => t && h("span", { class: "small dim" }, t)),
    open && ui.trade === open.id && tradeForm(vm, open, on),
    gained && cardDetails(gained),
  );
}
function tradeForm(vm: FieldModel, a: ActionModel, on: Handlers) {
  const f: HTMLFormElement = h(
    "form",
    {
      class: "trade",
      onsubmit: (e: Event) => {
        e.preventDefault();
        const d = new FormData(f);
        on.act(a.id, {
          coin: Number(d.get("coin") || 0),
          items: d.getAll("item").map(String),
        });
      },
    },
    h(
      "p",
      { class: "small" },
      `${a.who}に差し出すものを選ぶ。合わせて${a.price}の値打ちが要る`,
    ),
    h(
      "p",
      { class: "small dim" },
      "品の値打ちは目安。相手によっては、もっと高く買ってくれる",
    ),
    vm.hero.coin &&
      h(
        "label",
        {},
        `${vm.hero.coin.name}（所持 ${vm.hero.coin.n}）`,
        h("input", {
          type: "number",
          name: "coin",
          min: 0,
          max: vm.hero.coin.n,
          step: 1,
          value: 0,
        }),
      ),
    vm.items
      .filter((i) => i.tradable)
      .map((i) =>
        h(
          "label",
          { class: "check" },
          h("input", { type: "checkbox", name: "item", value: i.id }),
          `${i.name}（値打ち ${i.worth}）`,
        ),
      ),
    h("button", {}, "この条件で持ちかける"),
  );
  return f;
}

export const vitals = (f: { hp: number; max: number; block: number }) =>
  `HP ${f.hp}/${f.max}　防御 ${f.block}`;
export const inDanger = (f: { hp: number; max: number }) =>
  f.hp > 0 && f.hp <= f.max * 0.3;
type Forecast = BattleModel["battle"]["hand"][number]["forecast"];
// Marks on both bars what a card would do; without a forecast it wipes the marks.
function foresee(card: Element, forecast: Forecast) {
  const battle = card.closest(".battle");
  for (const side of ["hero", "foe"] as const) {
    const el = battle?.querySelector(`.fighter.${side}`),
      cut = el?.querySelector<HTMLElement>(".cut"),
      next = el?.querySelector(".next"),
      f = forecast?.[side];
    if (!cut || !next) continue;
    const max = Number(el?.querySelector(".hp")?.getAttribute("aria-valuemax")),
      words = f
        ? [
            f.lost > 0 && `−${f.lost}`,
            f.lost < 0 && `＋${-f.lost}`,
            f.hp <= 0 && "倒れる",
            f.block > 0 && `防御 ＋${f.block}`,
            f.block < 0 && `防御 −${-f.block}`,
          ].filter(Boolean)
        : [];
    cut.className = `cut${f && f.lost < 0 ? " gain" : ""}`;
    cut.style.left = f
      ? `${(Math.min(f.hp, f.hp + f.lost) / max) * 100}%`
      : "0";
    cut.style.width = f ? `${(Math.abs(f.lost) / max) * 100}%` : "0";
    next.textContent = words.join("　");
  }
}
// A finger has to rest on a card for its forecast. A card looked at like this is not played.
const HOLD = 300; // ms
let holding: ReturnType<typeof setTimeout> | undefined,
  looked = false;
const leave = (e: Event) => {
  clearTimeout(holding);
  foresee(e.currentTarget as Element, null);
};
// Ending the turn stands out only when no card is left to play, or when it wins the battle.
export const endIsNext = (b: {
  hand: { ok: boolean }[];
  intent?: { foeFalls: boolean } | null;
}) => Boolean(b.intent?.foeFalls) || !b.hand.some((c) => c.ok);
// The back of a card, small enough for the bar below the arena.
export const cardBack = () =>
  h(
    "g",
    { class: "back" },
    h("rect", { x: 1, y: 1, width: 18, height: 26, rx: 2.5 }),
    h("path", { d: "M10 8l4.5 6-4.5 6-4.5-6z" }),
  );
// A tidy pile to draw from and a loose one beside it. They grow with what is in them.
export function piles(draw: number, discard: number) {
  const pile = (kind: "draw" | "discard", name: string, n: number) =>
    h(
      "span",
      { class: `pile ${kind}` },
      h(
        "svg",
        { viewBox: "-5 -5 30 38", "aria-hidden": "true" },
        n
          ? Array.from({ length: Math.min(3, Math.ceil(n / 3)) }, (_, i) =>
              h(
                "g",
                {
                  transform:
                    kind === "draw"
                      ? `translate(${i * 2 - 2} ${2 - i * 2})`
                      : `rotate(${[-9, 8, -2][i]} 10 14)`,
                },
                cardBack(),
              ),
            )
          : h("rect", {
              class: "none",
              x: 1,
              y: 1,
              width: 18,
              height: 26,
              rx: 2.5,
            }),
      ),
      `${name} ${n}`,
    );
  return h(
    "span",
    { class: "piles small dim" },
    pile("draw", "山札", draw),
    pile("discard", "捨て札", discard),
  );
}
export function battleView(vm: BattleModel, on: Handlers) {
  const b = vm.battle;
  const intent = b.intent,
    detail = intent
      ? `次の手「${intent.move}」：${intent.lines.join("・")}`
      : "";
  const side = (
    f: BattleModel["battle"]["hero"] | BattleModel["battle"]["foe"],
    cls: string,
  ) =>
    h(
      "div",
      { class: `fighter ${cls}` },
      // The two face each other.
      figure(vm.seeds.w, f.look, f.name, cls === "foe" ? "left" : "right"),
      h("strong", {}, f.name),
      h(
        "div",
        { class: "gauge" },
        h("span", { class: "next" }),
        h(
          "div",
          {
            class: "hp",
            role: "meter",
            "aria-valuenow": f.hp,
            "aria-valuemax": f.max,
            "aria-label": `${f.name}のHP`,
          },
          // The lower bar trails behind, so that a loss can be seen.
          h("b", { style: { width: `${(f.hp / f.max) * 100}%` } }),
          h("i", { style: { width: `${(f.hp / f.max) * 100}%` } }),
          h("span", { class: "cut", style: { width: 0 } }),
        ),
      ),
      h("span", { class: "vitals" }, vitals(f)),
      h(
        "div",
        { class: "marks" },
        f.marks.map((m) =>
          h(
            "button",
            {
              onclick: () => on.toast(`${m.name}：${m.text}`),
              "aria-label": `${m.name} ${m.n}。${m.text}`,
            },
            `${m.name} ${m.n}`,
          ),
        ),
      ),
    );
  return h(
    "main",
    { class: `battle${inDanger(b.hero) ? " danger" : ""}` },
    h(
      "header",
      { class: "bar" },
      h("h1", {}, `${b.foe.name}との戦い`),
      h(
        "span",
        { class: "goal" },
        `${b.turn}ターン目${b.foe.weakened ? "　相手は本調子ではない" : ""}`,
      ),
      soundButton(on.sound),
      h("button", { onclick: on.menu }, "メニュー"),
    ),
    h(
      "div",
      { class: "arena" },
      backdrop(vm.seeds.w, b.scene.medium, b.scene.place),
      side(b.hero, b.outcome === "lost" ? "hero fallen" : "hero"),
      h(
        "div",
        { class: `fighter foe${b.outcome === "won" ? " fallen" : ""}` },
        intent &&
          h(
            "button",
            {
              class: `intent${intent.lethal ? " lethal" : ""}`,
              title: detail,
              onclick: () => on.toast(detail),
            },
            h(
              "span",
              { class: "signs" },
              intent.signs.map((s) =>
                h(
                  "span",
                  {},
                  icon(s.op),
                  s.status ? `${s.status} ${s.n}` : s.n,
                ),
              ),
            ),
            h(
              "strong",
              { class: intent.lethal ? "bad" : "" },
              intent.foeFalls
                ? "今終えれば相手が倒れる"
                : `今終えると HP−${intent.hpLoss}${intent.lethal ? "（倒れる）" : ""}`,
            ),
          ),
        [...side(b.foe, "foe").children],
      ),
    ),
    h(
      "div",
      { class: "hud" },
      h(
        "span",
        { class: "energy" },
        `エネルギー ${b.hero.energy}/${b.hero.energyMax}`,
      ),
      piles(b.draw, b.discard),
      b.passives.map((p) => h("span", { class: "small" }, p)),
      b.loop && h("span", { class: "bad small" }, "同じ状態を繰り返している"),
      h(
        "span",
        { class: "small dim", "aria-live": "polite" },
        b.log.slice(-2).join("　"),
      ),
      h(
        "button",
        {
          class: `end${endIsNext(b) ? " primary" : ""}${b.outcome ? " away" : ""}`,
          onclick: on.endTurn,
        },
        "ターンを終える",
      ),
    ),
    h(
      "div",
      { class: "hand" },
      b.hand.map((c) =>
        card(
          c,
          {
            onclick: (e: PointerEvent) => {
              clearTimeout(holding);
              if (e.pointerType === "touch" && looked) return;
              on.play(c.id);
            },
            onpointerdown: (e: PointerEvent) => {
              const el = e.currentTarget as Element;
              clearTimeout(holding);
              looked = false;
              if (e.pointerType === "touch")
                holding = setTimeout(() => {
                  looked = true;
                  foresee(el, c.forecast);
                }, HOLD);
            },
            onpointerenter: (e: PointerEvent) => {
              if (e.pointerType !== "touch")
                foresee(e.currentTarget as Element, c.forecast);
            },
            onpointerleave: leave,
            onpointercancel: leave,
            onfocus: (e: Event) => {
              // A tap also brings focus, but not the visible kind.
              const el = e.currentTarget as Element;
              if (el.matches(":focus-visible")) foresee(el, c.forecast);
            },
            onblur: leave,
            disabled: !c.ok,
            "data-card": c.id,
          },
          [c.why && h("span", { class: "bad small" }, c.why)],
        ),
      ),
    ),
    b.outcome &&
      h(
        "div",
        { class: "veil" },
        h(
          "section",
          { class: "dialog", role: "dialog", "aria-modal": "true" },
          b.outcome === "won"
            ? [
                h("h2", {}, "勝利"),
                h(
                  "p",
                  { class: "prose" },
                  `${b.foe.name}を${b.foe.quarry ? "討ち取った" : "退けた"}。傷は癒え、物語は先へ進む。`,
                ),
                h("button", { class: "primary", onclick: on.claim }, "先へ"),
              ]
            : [
                h("h2", {}, "力尽きた"),
                h(
                  "p",
                  { class: "prose" },
                  "まだ終わりではない。このまま挑めば、札の巡りは同じ。出直せば、巡りも変わる。",
                ),
                h(
                  "div",
                  { class: "row" },
                  h(
                    "button",
                    { class: "primary", onclick: on.retry },
                    "もう一度挑む",
                  ),
                  h("button", { onclick: on.retreat }, "戦う前に戻る"),
                ),
              ],
        ),
      ),
  );
}
export function epilogueView(vm: EpilogueModel, on: Handlers) {
  const e = vm.epilogue,
    d = vm.disclosure;
  return h(
    "main",
    { class: "epilogue" },
    h(
      "header",
      {},
      h("p", { class: "dim" }, `星霜異聞録　${vm.subtitle}`),
      h("h1", {}, e.title),
    ),
    h("p", { class: "prose" }, e.text),
    h(
      "section",
      {},
      h("h2", {}, "人々のその後"),
      e.people.map((p) =>
        h(
          "div",
          { class: "person" },
          portrait(vm.seeds.w, p.look, p.name, !p.alive),
          h("p", { class: "prose" }, p.text),
        ),
      ),
    ),
    h(
      "section",
      {},
      h("h2", {}, "その後の世界"),
      e.places.map((p) => h("p", {}, h("strong", {}, p.name), `　${p.text}`)),
    ),
    h(
      "section",
      {},
      h("h2", {}, "年代記"),
      h(
        "ol",
        {},
        e.chronicle.map((c) => h("li", {}, c.text)),
      ),
    ),
    d
      ? [
          h(
            "section",
            {},
            h("h2", {}, "隠されていた過去"),
            d.past.map((t) => h("p", {}, t)),
          ),
          h(
            "section",
            {},
            h("h2", {}, "知られざる事柄"),
            d.infos.map((t) => h("p", { class: "small" }, t)),
          ),
          h(
            "section",
            {},
            h("h2", {}, "ほかにあり得た結末"),
            d.endings.map((t) => h("p", {}, t)),
          ),
          h(
            "section",
            {},
            h("h2", {}, "すべての人々"),
            relationChart(d.chart, Math.min(720, innerWidth - 40)),
          ),
          h("section", {}, h("h2", {}, "全図"), finalMap(vm, d.whereabouts)),
        ]
      : h("button", { onclick: on.disclose }, "世界のすべてを明かす"),
    h(
      "div",
      { class: "row" },
      h("button", { class: "primary", onclick: on.title }, "タイトルへ"),
      h("button", { onclick: on.replay }, "結末をもう一度見る"),
      h("button", { onclick: on.menu }, "メニュー"),
      soundButton(on.sound),
    ),
  );
}
export function modal(title: string, kids: Children[], onclose: () => void) {
  return h(
    "div",
    {
      class: "veil",
      style: { "z-index": 60 },
      onclick: (e: MouseEvent) => {
        if (e.target === e.currentTarget) onclose();
      },
    },
    h(
      "section",
      {
        class: "dialog",
        role: "dialog",
        "aria-modal": "true",
        "aria-label": title,
      },
      boxHead(title, onclose),
      ...kids,
    ),
  );
}
const DROP = 360, // width of a dropped panel
  GAP = 8; // from the button and the edges of the window
// A small panel hanging from a button, right edges in line. It slides over when the window is too narrow
// and opens upwards when the button sits low.
export function dropdown(
  title: string,
  kids: Children[],
  from: Element | null,
  onclose: () => void,
) {
  const box = modal(title, kids, onclose),
    at = from?.getBoundingClientRect();
  if (!at) return box;
  const width = document.documentElement.clientWidth,
    head = from?.closest(".bar")?.getBoundingClientRect(),
    up = at.top > innerHeight * 0.6;
  box.setAttribute("class", `veil drop${up ? " up" : ""}`);
  box.style.setProperty("--width", `${DROP}px`);
  box.style.setProperty(
    "--right",
    `${Math.max(GAP, Math.min(width - at.right, width - DROP - GAP))}px`,
  );
  box.style.setProperty(
    "--edge",
    `${GAP + (up ? innerHeight - at.top : (head ?? at).bottom)}px`,
  );
  return box;
}
