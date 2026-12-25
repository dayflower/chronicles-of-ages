// Gallery of the scenery behind battles, for every medium at once. Makes no world and never touches saves.
import { parseSeed, stream } from "../core/rng.ts";
import { GENERATOR_VERSION } from "../core/version.ts";
import { MEDIA } from "../data/semantics.ts";
import { backdrop } from "../presentation/backdrop.ts";
import { h } from "../presentation/dom.ts";
import { strikeAt } from "../presentation/fight.ts";
import { figure } from "../presentation/figure.ts";
import { strikeOf } from "../presentation/strike.ts";
import { themeVars } from "../presentation/theme.ts";
import type { Medium } from "../types.ts";

const LIGHTS = { dark: "暗い", light: "明るい", both: "両方" } as const;
type Light = keyof typeof LIGHTS;

const app = document.getElementById("app") as HTMLElement,
  query = new URLSearchParams(location.hash.slice(1)),
  asked = query.get("light") ?? "";
let seed = parseSeed(query.get("w") ?? "") ?? 1,
  place = parseSeed(query.get("place") ?? "") ?? 1,
  light: Light = asked in LIGHTS ? (asked as Light) : "dark",
  only = MEDIA.find((m) => m.id === query.get("medium"))?.id ?? "", // one medium, drawn large
  fighters = true;

// Close to what a world of this medium gets, which also shifts the hues a little.
function colours({ id, look }: Medium, bright: boolean) {
  const r = stream("backdrop-gallery", seed, id),
    drift = r.range(-12, 12),
    turn = (hue: number) => (hue + drift + 360) % 360;
  return themeVars({
    hue: turn(look.hue),
    accent: turn(look.hue + 180),
    light: bright,
    glow: r.next(),
    ground: { ...look.ground, hue: turn(look.ground.hue) },
    gap: { ...look.gap, hue: turn(look.gap.hue) },
  });
}
const fighter = (m: Medium, side: "hero" | "foe") => {
  const name = side === "hero" ? "主人公" : m.beasts[0];
  return h(
    "div",
    { class: `fighter ${side}` },
    figure(
      seed,
      side === "hero"
        ? { id: "pe0", sapient: "human", gender: "female", noun: null }
        : { id: "cr0", sapient: null, gender: null, noun: name },
      name,
      side === "hero" ? "right" : "left",
    ),
    h("strong", {}, name),
    h("div", { class: "hp" }, h("i", { style: { width: "70%" } })),
    h("span", {}, "HP 42/60　防御 8"),
  );
};
const tile = (m: Medium, bright: boolean) =>
  h(
    "figure",
    { style: colours(m, bright) },
    h(
      "figcaption",
      {},
      `${m.word}（${m.id}）${bright ? "明" : "暗"}`,
      fighters &&
        h(
          "button",
          {
            onclick: (e: Event) => {
              const box = (e.currentTarget as Element).closest("figure"),
                strike = strikeOf(GENERATOR_VERSION, seed, m.id);
              for (const [by, on, wait] of [
                ["hero", "foe", 0],
                ["foe", "hero", 450],
              ] as const)
                setTimeout(() => {
                  const at = box?.querySelector(`.${on} > svg`);
                  if (at) strikeAt(at, strike, by, 0.5);
                }, wait);
            },
          },
          "攻撃",
        ),
      h(
        "button",
        {
          onclick: () => {
            only = only ? "" : m.id;
            render();
          },
        },
        only ? "一覧へ" : "拡大",
      ),
    ),
    h(
      "div",
      { class: "arena" },
      backdrop(seed, m.id, `pl${place}`),
      fighters && [fighter(m, "hero"), fighter(m, "foe")],
    ),
  );

function render() {
  history.replaceState(
    null,
    "",
    `#${new URLSearchParams({ w: String(seed), place: String(place), light, ...(only && { medium: only }) })}`,
  );
  const number = (label: string, value: number, set: (n: number) => void) =>
    h(
      "span",
      {},
      h(
        "label",
        {},
        label,
        h("input", {
          type: "text",
          inputmode: "numeric",
          value,
          onchange: (e: Event) => {
            const next = parseSeed((e.currentTarget as HTMLInputElement).value);
            if (next !== null) set(next);
            render();
          },
        }),
      ),
      [-1, 1].map((by) =>
        h(
          "button",
          {
            "aria-label": `${label}を${by < 0 ? "戻す" : "進める"}`,
            onclick: () => {
              set((value + by + 2 ** 32) % 2 ** 32);
              render();
            },
          },
          by < 0 ? "前" : "次",
        ),
      ),
    );
  const at = scrollY;
  app.replaceChildren(
    h(
      "main",
      { class: "gallery" },
      h("h1", {}, "戦闘背景の一覧"),
      h(
        "div",
        { class: "picks" },
        number("世界シード ", seed, (n) => {
          seed = n;
        }),
        number("土地の番号 ", place, (n) => {
          place = n;
        }),
        h(
          "span",
          {},
          (Object.keys(LIGHTS) as Light[]).map((k) =>
            h(
              "button",
              {
                "aria-pressed": String(k === light),
                onclick: () => {
                  light = k;
                  render();
                },
              },
              LIGHTS[k],
            ),
          ),
        ),
        h(
          "button",
          {
            "aria-pressed": String(fighters),
            onclick: () => {
              fighters = !fighters;
              render();
            },
          },
          "人物を重ねる",
        ),
      ),
      h(
        "p",
        { class: "small dim" },
        "形は同じシードと土地のゲーム画面と同じ。色はゲームに近いが、同じではない。",
      ),
      h(
        "div",
        { class: `tiles${only ? " one" : ""}` },
        MEDIA.filter((m) => !only || m.id === only).flatMap((m) =>
          (light === "both" ? [false, true] : [light === "light"]).map((b) =>
            tile(m, b),
          ),
        ),
      ),
    ),
  );
  scrollTo(0, at);
}
render();
