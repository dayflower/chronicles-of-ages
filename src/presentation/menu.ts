// The menu of a running game and the list of saves. What the buttons do is decided by the caller.
import {
  type listSlots,
  SLOTS,
  type SlotName,
} from "../persistence/storage.ts";
import { type Children, h } from "./dom.ts";
import { modal } from "./views.ts";

export type MenuTab = "saves" | "world" | "settings";
const TABS: [MenuTab, string][] = [
  ["saves", "保存"],
  ["world", "世界"],
  ["settings", "設定"],
];
const SLOT_LABEL: Record<SlotName, string> = {
  auto: "自動保存",
  slot1: "保存1",
  slot2: "保存2",
  slot3: "保存3",
};
export type Slots = Awaited<ReturnType<typeof listSlots>>;

export interface SavesModel {
  slots: Slots;
  storageOk: boolean;
  playing: boolean;
  fighting: boolean;
}
export interface SavesHandlers {
  save(slot: SlotName): void;
  load(slot: SlotName): void;
  exportFile(): void;
  importFile(e: Event): void;
}
export interface MenuModel extends SavesModel {
  tab: MenuTab;
  subtitle: string;
  w: number;
  p: number;
  over: boolean;
  shareable: boolean; // whether a URL can carry the seeds
}
export interface MenuHandlers extends SavesHandlers {
  tab(name: MenuTab): void;
  close(): void;
  title(): void;
  copyLink(): void;
  copySeeds(): void;
  restart(): void;
  reroll(): void;
  otherWorld(): void;
  laboratory(): void;
}

export const slotText = (slots: Slots, name: SlotName) => {
  const s = slots[name];
  return s
    ? `${s.subtitle}／移動${s.moves}回${s.over ? "／完結" : ""}`
    : "空き";
};
export const slotLabel = (name: SlotName) => SLOT_LABEL[name];

export const savesPane = (m: SavesModel, on: SavesHandlers): Children[] => [
  !m.storageOk &&
    h(
      "p",
      { class: "warn" },
      "この環境では端末に保存できない。ファイルへの書き出しを使ってほしい。",
    ),
  m.fighting &&
    h(
      "p",
      { class: "small" },
      "戦闘中の保存と書き出しは、戦いが始まる直前の状態になる。",
    ),
  h(
    "div",
    {},
    SLOTS.map((k) =>
      h(
        "div",
        { class: "slot" },
        h(
          "div",
          {},
          h("strong", {}, SLOT_LABEL[k]),
          h("div", { class: "small dim" }, slotText(m.slots, k)),
        ),
        k !== "auto" &&
          m.playing &&
          h(
            "button",
            { disabled: !m.storageOk, onclick: () => on.save(k) },
            "保存",
          ),
        m.slots[k] && h("button", { onclick: () => on.load(k) }, "読込"),
      ),
    ),
  ),
  h(
    "div",
    { class: "row" },
    m.playing && h("button", { onclick: on.exportFile }, "ファイルに書き出す"),
    h(
      "label",
      { class: "grow" },
      h("span", { class: "small" }, "ファイルから読み込む"),
      h("input", {
        type: "file",
        accept: "application/json,.json",
        onchange: on.importFile,
      }),
    ),
  ),
];

const choice = (name: string, text: string, onclick: () => void) =>
  h(
    "button",
    { onclick },
    h("strong", {}, name),
    h("span", { class: "small dim" }, text),
  );
const worldPane = (m: MenuModel, on: MenuHandlers): Children[] => [
  h("p", { class: "prose" }, m.subtitle),
  h("h3", {}, "この世界を人に渡す"),
  h(
    "div",
    { class: "row" },
    m.shareable && h("button", { onclick: on.copyLink }, "共有URLをコピー"),
    h("button", { onclick: on.copySeeds }, "シードをコピー"),
  ),
  h(
    "p",
    { class: "small dim" },
    `世界シード ${m.w}／プレイシード ${m.p}`,
    h("br"),
    `${m.shareable ? "" : "ここでは共有URLを使えない。"}渡るのは始まりの条件だけ。途中の進み具合は、「保存」から書き出したファイルで渡せる。`,
  ),
  h("h3", {}, "始め直す"),
  h(
    "div",
    { class: "list" },
    choice("最初からやり直す", "同じ世界を、同じ運で", on.restart),
    choice(
      "運だけ変えてやり直す",
      "世界は同じまま、遭遇や戦いの引きが変わる",
      on.reroll,
    ),
    choice("別の世界で始める", "土地も人も物語も新しくなる", on.otherWorld),
  ),
];
const settingsPane = (sound: Children, on: MenuHandlers): Children[] => [
  h("h3", {}, "音量"),
  sound,
  h("h3", {}, "開発者向け"),
  h(
    "div",
    { class: "list" },
    choice("検査室を開く", "物語の秘密が見える", on.laboratory),
  ),
];

export function menuView(
  m: MenuModel,
  sound: () => Children,
  on: MenuHandlers,
) {
  const box = modal(
    "メニュー",
    [
      h(
        "div",
        { class: "switch", role: "tablist" },
        TABS.map(([k, t]) =>
          h(
            "button",
            {
              role: "tab",
              "aria-selected": String(m.tab === k),
              onclick: () => on.tab(k),
            },
            t,
          ),
        ),
      ),
      h(
        "div",
        { class: "menu-body", role: "tabpanel", "data-tab": m.tab },
        m.tab === "saves"
          ? savesPane(m, on)
          : m.tab === "world"
            ? worldPane(m, on)
            : settingsPane(sound(), on),
      ),
      h(
        "div",
        { class: "row menu-foot" },
        h(
          "button",
          { class: "primary", onclick: on.close },
          m.over ? "結末に戻る" : "冒険に戻る",
        ),
        h(
          "span",
          { class: "small dim grow" },
          !m.storageOk
            ? "自動保存ができていない"
            : m.fighting
              ? "続きは戦いの直前からになる"
              : "進行は自動保存されている",
        ),
        h("button", { onclick: on.title }, "タイトルへ戻る"),
      ),
    ],
    on.close,
  );
  box.setAttribute("class", "veil menu");
  return box;
}
