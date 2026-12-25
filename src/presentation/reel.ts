// The closing sequence: the ending, then each person, then the places, one fading page at a time.

import type { EpilogueModel } from "../simulation/project.ts";
import { type Children, h } from "./dom.ts";
import { figure } from "./figure.ts";

const FADE = 900, // matches the transition of .reel-page
  PLACES = 5; // the most places on one page, so that it fits a phone

interface Page {
  kind: "ending" | "person" | "places";
  length: number; // characters to read
  body: Children[];
}
export function reelPages(vm: EpilogueModel): Page[] {
  const e = vm.epilogue,
    places = e.places.filter((p) => p.notable),
    size = Math.ceil(places.length / Math.ceil(places.length / PLACES)) || 1;
  return [
    {
      kind: "ending",
      length: e.title.length,
      body: [h("h1", {}, e.title)],
    },
    // Those closest to the hero come last.
    ...[...e.people]
      .sort((a, b) => a.bond - b.bond)
      .map(
        (p): Page => ({
          kind: "person",
          length: p.text.length,
          body: [
            h(
              "div",
              { class: p.alive ? "sitter" : "sitter dead" },
              figure(vm.seeds.w, p.look, p.name),
            ),
            h("p", { class: "prose" }, p.text),
          ],
        }),
      ),
    ...Array.from({ length: Math.ceil(places.length / size) }, (_, i): Page => {
      const group = places.slice(i * size, (i + 1) * size);
      return {
        kind: "places",
        length: group.reduce((n, p) => n + p.name.length + p.text.length, 0),
        body: [
          h("h2", {}, "その後の世界"),
          group.map((p) =>
            h("p", {}, h("strong", {}, p.name), h("span", {}, p.text)),
          ),
        ],
      };
    }),
  ];
}

// Runs by itself and calls `done` once, at the end or when skipped.
// People who asked for less motion turn every page themselves.
export function reel(vm: EpilogueModel, done: () => void) {
  const pages = reelPages(vm),
    still =
      globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
      false,
    stage = h("div", { class: "reel-stage", "aria-live": "polite" });
  let at = -1,
    leaving = false,
    over = false,
    timer: ReturnType<typeof setTimeout> | undefined;
  const finish = () => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    done();
  };
  const show = () => {
    leaving = false;
    const page = pages[++at];
    if (!page) return finish();
    const node = h("div", { class: `reel-page of-${page.kind}` }, page.body);
    stage.replaceChildren(node);
    node.getBoundingClientRect(); // settles the hidden state, so that the page fades in
    node.classList.add("on");
    if (!still) timer = setTimeout(rest, FADE + 1200 + page.length * 90);
  };
  const rest = () => {
    // Nobody is watching a hidden tab, so the page waits there.
    if (document.hidden) timer = setTimeout(rest, 1000);
    else next();
  };
  // Asking again during the fade cuts it short.
  const next = () => {
    if (over) return;
    clearTimeout(timer);
    if (leaving || still) return show();
    leaving = true;
    stage.children[0]?.classList.remove("on");
    timer = setTimeout(show, FADE);
  };
  const root = h(
    "main",
    {
      class: "reel",
      tabindex: "-1",
      "aria-label": "結末",
      onclick: next,
      onkeydown: (e: KeyboardEvent) => {
        if (e.repeat) return;
        if (e.key === "Escape") finish();
        else if (
          ["Enter", " ", "ArrowRight"].includes(e.key) &&
          e.target === root
        ) {
          e.preventDefault();
          next();
        }
      },
    },
    stage,
    h(
      "footer",
      {},
      h("span", { class: "small dim" }, "画面に触れると次へ進む"),
      h(
        "button",
        {
          class: "plain",
          onclick: (e: MouseEvent) => {
            e.stopPropagation();
            finish();
          },
        },
        "スキップ",
      ),
    ),
  );
  show();
  return root;
}
