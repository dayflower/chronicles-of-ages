// Acts out what a battle command did. The state is already decided; this only delays and decorates its display.
import type { BattleEvent, BattleModel } from "../simulation/project.ts";
import type { Side } from "../types.ts";
import {
  DEAL,
  DISCARD,
  GATHER,
  OPENING,
  type Reshuffle,
  type Scene,
  SHUFFLE,
} from "./cues.ts";
import { h } from "./dom.ts";
import type { Strike } from "./strike.ts";
import { cardBack, inDanger, piles, vitals } from "./views.ts";

type Shown = BattleModel["battle"];
type Vitals = Record<Side, { hp: number; max: number; block: number }>;
export interface Staging {
  app: HTMLElement;
  scene: Scene;
  from: Shown;
  to: Shown;
  card: string | null; // the card being played
  strike: Strike;
  draw: () => void; // draws the new state
  skipped: () => void;
}

// Without a real page there is nothing to animate.
export const canStage = () => typeof matchMedia === "function";
export const calm = () =>
  matchMedia("(prefers-reduced-motion: reduce)").matches;

let timers: ReturnType<typeof setTimeout>[] = [],
  release: (() => void) | null = null,
  layer: HTMLElement | null = null,
  square: (() => void) | null = null; // ends a shuffle at once
const later = (seconds: number, act: () => void) => {
  timers.push(setTimeout(act, Math.max(0, seconds) * 1000));
};
// Forgets the steps still to come. What is already in the air finishes by itself.
export function stopFight() {
  timers.forEach(clearTimeout);
  timers = [];
  release?.();
  release = null;
  square?.();
}

export function stageFight(s: Staging) {
  stopFight();
  layer?.querySelector(".foe-name")?.remove();
  const { app, scene, from, to } = s,
    held = scene.turn > 0,
    shown: Vitals = { hero: pick(from.hero), foe: pick(from.foe) };
  const flown = s.card ? cardNode(app, s.card) : undefined,
    box = flown?.getBoundingClientRect(),
    aim = scene.beats.some((b) => b.event?.target === "foe") ? "foe" : "hero";
  const act = (since: number, until: number) => {
    for (const b of scene.beats) {
      const e = b.event;
      if (!e || b.at < since || b.at >= until) continue;
      if (e.op === "damage")
        later(b.at - since - 0.1, () => lunge(app, e.side));
      later(b.at - since, () => {
        const hp = shown[e.target].hp;
        if (apply(shown, e) !== hp)
          app.querySelector(`.fighter.${e.target} .due`)?.remove();
        put(app, shown);
        show(app, e, shown[e.target].max, s.strike);
      });
    }
  };
  const settle = (since: number) => {
    const last = scene.beats.at(-1)?.at ?? 0;
    later(last - since + 0.05, () =>
      put(app, { hero: pick(to.hero), foe: pick(to.foe) }),
    );
  };
  const due = keepForecast(app),
    spread = keepHand(app);
  if (!held) {
    s.draw();
    put(app, shown);
    due();
    if (flown && box) fly(app, flown, box, aim);
    if (scene.reshuffle) reshuffle(app, scene.reshuffle, 0, to, []);
    later(scene.gather, spread());
    act(0, Number.POSITIVE_INFINITY);
    settle(0);
    return;
  }

  const turn = () => {
    stopFight();
    s.draw();
    if (to.outcome) {
      if (s.card) spread()();
      return;
    }
    // The hero's guard lasts until the next turn begins.
    shown.hero.block = 0;
    put(app, shown);
    const mix = scene.reshuffle,
      ids = to.hand.map((c) => c.id),
      late = mix ? ids.filter((id) => !mix.early.includes(id)) : [];
    deal(
      app,
      ids.filter((id) => !late.includes(id)),
      0,
    );
    if (mix) reshuffle(app, mix, scene.turn, to, late);
    const end = app.querySelector(".hud .end");
    if (end) move(end, [{ opacity: 0 }, {}], 0.24, "backwards");
    act(scene.turn, Number.POSITIVE_INFINITY);
    settle(scene.turn);
  };
  due();
  // Nothing on the old screen may be used any more. A click goes straight to the new one.
  const began = performance.now();
  const block = (e: Event) => {
    e.preventDefault();
    e.stopPropagation();
    if (performance.now() - began < 300) return; // the second half of a double click
    layer?.replaceChildren();
    stopFight();
    s.draw();
    s.skipped();
  };
  addEventListener("click", block, true);
  release = () => removeEventListener("click", block, true);
  // The turn is out of the player's hands. The next screen brings the button back.
  app.querySelector(".hud .end")?.classList.add("away");

  if (flown && box) {
    fly(app, flown, box, aim);
    flown.style.visibility = "hidden";
  } else {
    // The enemy drops its guard as its turn begins.
    shown.foe.block = 0;
    put(app, shown);
    discard(app, from);
  }
  const { call, fall } = scene;
  if (call)
    later(call.at, () => {
      // The forecast has come true, and the call takes its place.
      const forecast = app.querySelector(".intent");
      if (forecast) move(forecast, [{}, { opacity: 0 }], 0.15, "forwards");
      pop(app, "foe", call.text, "call", 0, 0.8);
    });
  if (fall !== null)
    later(fall, () => {
      const el = body(app, to.outcome === "won" ? "foe" : "hero");
      if (el)
        move(
          el,
          [{}, { opacity: 0, transform: "translateY(18%) scale(1, 0.8)" }],
          0.55,
          "forwards",
        );
    });
  act(0, to.outcome ? Number.POSITIVE_INFINITY : scene.turn);
  later(scene.turn, turn);
}

// The cards stay where they are while the card played takes effect, with a gap in its place. Call this before
// drawing, the result after it, and the result of that to close the gaps and deal what was drawn.
function keepHand(app: HTMLElement) {
  const old = app.querySelector<HTMLElement>(".hand"),
    // Gaps of cards played just before are among them. Cards that were not dealt yet are not.
    row = [...(old?.children ?? [])].filter(
      (c): c is HTMLElement =>
        c instanceof HTMLElement && c.style.display !== "none",
    ),
    scroll = old?.scrollLeft ?? 0;
  return () => {
    const hand = app.querySelector<HTMLElement>(".hand"),
      cards = [...(hand?.children ?? [])] as HTMLElement[],
      fresh = new Set(cards),
      gaps: HTMLElement[] = [];
    let next = cards[0] ?? null;
    for (const was of row) {
      const id = was.dataset.card,
        same = id && cards.find((c) => c.dataset.card === id);
      if (same) {
        fresh.delete(same);
        next = same.nextElementSibling as HTMLElement;
        continue;
      }
      // A copy takes exactly the room of the card.
      const gap = was.cloneNode(true) as HTMLElement;
      delete gap.dataset.card;
      gap.style.visibility = "hidden";
      hand?.insertBefore(gap, next);
      gaps.push(gap);
    }
    for (const c of fresh) c.style.display = "none";
    if (hand) hand.scrollLeft = scroll;
    return () => {
      const stay = cards.filter((c) => !fresh.has(c)),
        before = stay.map((c) => c.getBoundingClientRect());
      for (const g of gaps) g.remove();
      for (const c of fresh) c.style.display = "";
      const after = stay.map((c) => c.getBoundingClientRect());
      stay.forEach((c, i) => {
        const x = before[i].x - after[i].x,
          y = before[i].y - after[i].y;
        if (x || y)
          move(c, [{ transform: `translate(${x}px, ${y}px)` }, {}], GATHER);
      });
      deal(
        app,
        [...fresh].map((c) => c.dataset.card ?? ""),
        GATHER,
      );
    };
  };
}

// A forecast on show stays on the bar until the blow lands. Without it the health would seem to come back first.
function keepForecast(app: HTMLElement) {
  const kept = (["hero", "foe"] as const).flatMap((side) => {
    const cut = app.querySelector<HTMLElement>(`.fighter.${side} .cut`);
    if (!cut || !Number.parseFloat(cut.style.width)) return [];
    const due = cut.cloneNode() as HTMLElement;
    due.classList.replace("cut", "due");
    cut.style.width = "0";
    const next = app.querySelector(`.fighter.${side} .next`);
    if (next) next.textContent = "";
    return [{ side, due }];
  });
  return () => {
    for (const { side, due } of kept)
      app.querySelector(`.fighter.${side} .hp`)?.append(due);
  };
}
const pick = (f: Vitals[Side]) => ({ hp: f.hp, max: f.max, block: f.block });
export function apply(shown: Vitals, e: BattleEvent) {
  const f = shown[e.target];
  if (e.op === "damage") f.block = Math.max(0, f.block - e.blocked);
  if (e.op === "damage" || e.op === "burn" || e.op === "lose")
    f.hp = Math.max(0, f.hp - e.n);
  if (e.op === "heal") f.hp = Math.min(f.max, f.hp + e.n);
  if (e.op === "block") f.block += e.n;
  return f.hp;
}
function put(app: HTMLElement, v: Vitals) {
  app.querySelector(".battle")?.classList.toggle("danger", inDanger(v.hero));
  for (const side of ["hero", "foe"] as const) {
    const el = app.querySelector(`.fighter.${side}`);
    if (!el) continue;
    for (const bar of el.querySelectorAll<HTMLElement>(".hp > b, .hp > i"))
      bar.style.width = `${(v[side].hp / v[side].max) * 100}%`;
    const text = el.querySelector(".vitals");
    if (text) text.textContent = vitals(v[side]);
  }
}

const body = (app: HTMLElement, side: Side) =>
  app.querySelector(`.fighter.${side} > svg`);
const cardNode = (app: HTMLElement, id: string) =>
  [...app.querySelectorAll<HTMLElement>(".hand .card")].find(
    (c) => c.dataset.card === id,
  );
// Movement is left out for people who asked for less of it; fading stays.
function move(
  el: Element,
  frames: Keyframe[],
  seconds: number,
  fill: FillMode = "none",
  delay = 0,
) {
  return el.animate(
    calm() ? frames.map(({ transform: _, ...rest }) => rest) : frames,
    {
      duration: seconds * 1000,
      delay: delay * 1000,
      fill,
      easing: "ease-out",
    },
  );
}
function lunge(app: HTMLElement, side: Side) {
  const el = body(app, side),
    way = side === "hero" ? 1 : -1;
  if (el)
    move(
      el,
      [
        { transform: "none" },
        { transform: `translateX(${way * 28}%)`, offset: 0.35 },
        { transform: "none" },
      ],
      0.34,
    );
}
function recoil(app: HTMLElement, side: Side, weight: number) {
  const el = body(app, side),
    far = (side === "hero" ? -1 : 1) * (4 + 14 * weight);
  if (!el) return;
  move(
    el,
    [
      { transform: "none" },
      { transform: `translateX(${far}%)`, offset: 0.2 },
      { transform: `translateX(${-far / 2}%)`, offset: 0.5 },
      { transform: `translateX(${far / 4}%)`, offset: 0.75 },
      { transform: "none" },
    ],
    0.36,
  );
  if (!calm())
    move(el, [{ filter: "brightness(2.4)" }, { filter: "none" }], 0.3);
}
function deal(app: HTMLElement, ids: string[], delay: number) {
  ids.forEach((id, i) => {
    const el = cardNode(app, id);
    if (el)
      move(
        el,
        [{ opacity: 0, transform: "translate(60px, 40px) rotate(6deg)" }, {}],
        DEAL.card,
        "backwards",
        delay + i * DEAL.gap,
      );
  });
}

function bump(app: HTMLElement, kind: "draw" | "discard") {
  const pile = app.querySelector(`.pile.${kind} svg`);
  if (pile)
    move(pile, [{}, { transform: "scale(1.35)", offset: 0.35 }, {}], 0.26);
}
// What is left of the hand goes to the discard pile, from the left to the right.
function discard(app: HTMLElement, from: Shown) {
  const cards = [...app.querySelectorAll<HTMLElement>(".hand .card")].filter(
      (c) => c.dataset.card,
    ),
    pile = app.querySelector(".pile.discard svg")?.getBoundingClientRect();
  if (!cards.length || !pile) return;
  const flight = 0.3,
    gap = Math.min(0.05, (DISCARD - flight) / Math.max(1, cards.length - 1)),
    boxes = cards.map((c) => c.getBoundingClientRect()),
    copies: HTMLElement[] = [];
  cards.forEach((card, i) => {
    if (calm()) {
      move(card, [{}, { opacity: 0 }], 0.25, "forwards");
      return;
    }
    // The hand cuts off whatever leaves it, so a copy makes the way.
    const box = boxes[i],
      el = card.cloneNode(true) as HTMLElement,
      x = pile.x + pile.width / 2 - box.x - box.width / 2,
      y = pile.y + pile.height / 2 - box.y - box.height / 2;
    el.style.width = `${box.width}px`;
    el.style.height = `${box.height}px`;
    place(el, box.x, box.y);
    copies.push(el);
    card.style.visibility = "hidden";
    move(
      el,
      [
        {},
        {
          opacity: 1,
          transform: `translate(${x * 0.6}px, ${y * 0.75}px) rotate(${x < 0 ? -10 : 10}deg) scale(0.45)`,
          offset: 0.6,
        },
        {
          opacity: 0.3,
          transform: `translate(${x}px, ${y}px) scale(0.1)`,
        },
      ],
      flight,
      "both",
      i * gap,
    ).finished.then(
      () => el.remove(),
      () => el.remove(),
    );
  });
  later(flight + (cards.length - 1) * gap, () => {
    // A page in the background does not report the end of a movement.
    for (const el of copies) el.remove();
    app
      .querySelector(".hud .piles")
      ?.replaceWith(piles(from.draw, from.discard + cards.length));
    bump(app, "discard");
  });
}
// The discard pile goes over to the draw pile. The cards in `late` come from the new pile, so they wait for it,
// keeping their room in the hand. Nothing is blocked meanwhile: the next command ends the show.
function reshuffle(
  app: HTMLElement,
  mix: Reshuffle,
  since: number,
  to: Shown,
  late: string[],
) {
  const stack = (draw: number, discard: number) =>
      app.querySelector(".hud .piles")?.replaceWith(piles(draw, discard)),
    wait = (visibility: string) => {
      for (const id of late) {
        const el = cardNode(app, id);
        if (el) el.style.visibility = visibility;
      }
    };
  stack(mix.left, mix.cards);
  wait("hidden");
  square = () => {
    square = null;
    for (const el of layer?.querySelectorAll(".mix") ?? []) el.remove();
    stack(to.draw, to.discard);
    wait("");
  };
  const start = mix.at - since;
  later(start, () => riffle(app, mix.cards));
  later(start + SHUFFLE, () => {
    // The word may linger; only the cards have landed.
    layer?.querySelector(".said")?.classList.remove("mix");
    square?.();
    bump(app, "draw");
    deal(app, late, 0);
  });
}
const FLIGHT = 0.3;
function riffle(app: HTMLElement, cards: number) {
  const [a, b] = [".pile.discard svg", ".pile.draw svg"].map((s) =>
    app.querySelector(s)?.getBoundingClientRect(),
  );
  if (!a || !b) return;
  const from = { x: a.x + a.width / 2, y: a.y + a.height / 2 },
    x = b.x + b.width / 2 - from.x,
    y = b.y + b.height / 2 - from.y,
    n = calm() ? 0 : Math.min(6, cards);
  for (let i = 0; i < n; i++) {
    const el = h(
        "svg",
        { class: "mix", viewBox: "0 0 20 28", width: 20, height: 28 },
        cardBack(),
      ) as SVGElement,
      // Every other card takes the higher way, so that they seem to interleave.
      rise = i % 2 ? 62 : 38;
    place(el, from.x, from.y);
    el.style.translate = "-50% -50%";
    move(
      el,
      [0, 0.25, 0.5, 0.75, 1].map((t) => {
        const up = Math.sin(t * Math.PI);
        return {
          opacity: 1,
          transform: `translate(${x * t}px, ${y * t - rise * up}px) rotate(${-180 * t}deg) scale(${1 + 0.9 * up})`,
        };
      }),
      FLIGHT,
      "both",
      (i * (SHUFFLE - FLIGHT)) / Math.max(1, n - 1),
    ).finished.then(
      () => el.remove(),
      () => el.remove(),
    );
  }
  const said = h("div", { class: "pop mix said" }, "切り直し");
  place(said, from.x + x / 2, from.y + y / 2 - 30);
  said.style.translate = "-50% -50%";
  move(
    said,
    [
      { opacity: 0, transform: "translateY(8px)" },
      { opacity: 1, transform: "none", offset: 0.2 },
      { opacity: 1, transform: "none", offset: 0.75 },
      { opacity: 0, transform: "translateY(-8px)" },
    ],
    0.8,
    "backwards",
    n ? SHUFFLE - 0.15 : 0, // the cards would fly behind it
  ).finished.then(
    () => said.remove(),
    () => said.remove(),
  );
}

// Everything in the layer removes itself when its movement ends.
function place(el: HTMLElement | SVGElement, x: number, y: number) {
  if (!layer) {
    layer = h("div", { class: "fx", "aria-hidden": "true" });
    document.body.append(layer);
  }
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  layer.append(el);
}
function centre(app: HTMLElement, side: Side) {
  const r = body(app, side)?.getBoundingClientRect();
  return r && { x: r.x + r.width / 2, y: r.y + r.height / 2, h: r.height };
}
const SPREAD = [0, -44, 44, -22, 22]; // keeps quick numbers apart
let popped = 0;
function pop(
  app: HTMLElement,
  side: Side,
  text: string,
  cls: string,
  weight = 0,
  seconds = 0.95,
) {
  const c = centre(app, side);
  if (!c) return;
  const el = h("div", { class: `pop ${cls}`, style: { "--weight": weight } });
  el.textContent = text;
  const call = cls === "call";
  place(
    el,
    c.x + (call ? 0 : SPREAD[popped++ % SPREAD.length]),
    c.y - c.h * (call ? 0.4 : 0.15),
  );
  // Long words must not leave a narrow screen.
  const half = el.offsetWidth / 2 + 6;
  el.style.left = `${Math.max(half, Math.min(innerWidth - half, Number.parseFloat(el.style.left)))}px`;
  el.style.translate = "-50% -50%";
  move(
    el,
    [
      { opacity: 0, transform: "scale(0.6)" },
      { opacity: 1, transform: "scale(1.15)", offset: 0.15 },
      { opacity: 1, transform: "translateY(-14px)", offset: 0.7 },
      { opacity: 0, transform: "translateY(-34px)" },
    ],
    seconds,
  ).finished.then(
    () => el.remove(),
    () => el.remove(),
  );
}
function shield(app: HTMLElement, side: Side) {
  const c = centre(app, side);
  if (!c) return;
  const el = h(
    "svg",
    { class: "shield", viewBox: "0 0 100 120", width: c.h * 0.7 },
    h("path", { d: "M50 6 92 20v36c0 28-18 46-42 58C26 102 8 84 8 56V20z" }),
  ) as SVGElement;
  place(el, c.x, c.y);
  el.style.translate = "-50% -50%";
  move(
    el,
    [
      { opacity: 0, transform: "scale(0.8)" },
      { opacity: 0.9, transform: "scale(1)", offset: 0.25 },
      { opacity: 0, transform: "scale(1.12)" },
    ],
    0.5,
  ).finished.then(
    () => el.remove(),
    () => el.remove(),
  );
}
function fly(app: HTMLElement, card: HTMLElement, box: DOMRect, side: Side) {
  const to = centre(app, side);
  if (!to || calm()) return;
  const el = card.cloneNode(true) as HTMLElement;
  el.style.width = `${box.width}px`;
  el.style.height = `${box.height}px`;
  place(el, box.x, box.y);
  const x = to.x - box.x - box.width / 2,
    y = to.y - box.y - box.height / 2;
  move(
    el,
    [
      {},
      { opacity: 0.9, offset: 0.6 },
      { opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.25)` },
    ],
    0.32,
  ).finished.then(
    () => el.remove(),
    () => el.remove(),
  );
}
// The blow itself, in the manner of the world.
export function strikeAt(at: Element, s: Strike, by: Side, weight: number) {
  const box = at.getBoundingClientRect(),
    size = box.height * (0.95 + 0.45 * weight),
    el = h(
      "svg",
      { class: "strike", viewBox: "-104 -104 208 208", width: size },
      h("path", { d: s.d }),
    ) as SVGElement,
    // The two strike in mirrored directions.
    pose = `scale(${by === "hero" ? 1 : -1}, 1) rotate(${s.tilt}deg)`;
  // The place struck may have a palette of its own.
  el.style.color = getComputedStyle(at).getPropertyValue(s.colors[by]);
  place(el, box.x + box.width / 2, box.y + box.height / 2);
  el.style.translate = "-50% -50%";
  const swept = s.form === "slash" || s.form === "claw";
  move(
    el,
    [
      {
        opacity: 0.2,
        transform: `${pose} ${swept ? "translateX(-45%) scale(0.2, 1)" : s.form === "bolt" ? "translateY(-45%) scale(1, 0.2)" : "scale(0.2)"}`,
      },
      { opacity: 1, transform: `${pose} scale(1)`, offset: 0.4 },
      {
        opacity: 0,
        transform: `${pose} ${swept ? "translateX(18%) scale(1.05, 0.6)" : "scale(1.2)"}`,
      },
    ],
    0.42,
  ).finished.then(
    () => el.remove(),
    () => el.remove(),
  );
}
// Both come on from their own side, and the name of the enemy stands between them.
export function openFight(app: HTMLElement, b: Shown) {
  for (const [side, from] of [
    ["hero", "-45vw"],
    ["foe", "45vw"],
  ] as const) {
    const el = app.querySelector(`.fighter.${side}`);
    if (el)
      move(
        el,
        [{ opacity: 0, transform: `translateX(${from})` }, {}],
        0.5,
        "backwards",
      );
  }
  const arena = app.querySelector(".arena")?.getBoundingClientRect();
  if (arena) {
    layer?.querySelector(".foe-name")?.remove();
    const el = h("div", { class: "foe-name" }, b.foe.name);
    place(el, innerWidth / 2, arena.y + arena.height * 0.3);
    el.style.translate = "-50% -50%";
    move(
      el,
      [
        { opacity: 0, transform: "scale(1.5)" },
        { opacity: 1, transform: "none", offset: 0.25 },
        { opacity: 1, transform: "none", offset: 0.75 },
        { opacity: 0, transform: "scale(0.96)" },
      ],
      1.3,
    ).finished.then(
      () => el.remove(),
      () => el.remove(),
    );
  }
  deal(
    app,
    b.hand.map((c) => c.id),
    OPENING,
  );
}
// A status travels from whoever caused it to whoever bears it.
function send(app: HTMLElement, e: BattleEvent) {
  const a = centre(app, e.side),
    b = centre(app, e.target);
  if (!a || !b) return;
  const el = h("div", { class: "pop" });
  el.textContent = `「${e.status}」＋${e.n}`;
  place(el, b.x, b.y + b.h * 0.2);
  el.style.translate = "-50% -50%";
  move(
    el,
    [
      { opacity: 0, transform: `translate(${a.x - b.x}px, -40px) scale(0.7)` },
      { opacity: 1, transform: "none", offset: 0.35 },
      { opacity: 1, transform: "none", offset: 0.75 },
      { opacity: 0, transform: "translateY(40px) scale(0.6)" },
    ],
    1,
  ).finished.then(
    () => el.remove(),
    () => el.remove(),
  );
}
function show(app: HTMLElement, e: BattleEvent, max: number, strike: Strike) {
  const weight = Math.min(1, (e.n / max) * 3), // as heavy as it sounds
    say = (text: string, cls: string, w = 0) =>
      pop(app, e.target, text, cls, w);
  if (e.op === "damage") {
    const at = body(app, e.target);
    if (at && (e.n || e.blocked)) strikeAt(at, strike, e.side, weight);
    if (e.blocked) shield(app, e.target);
    if (e.n) recoil(app, e.target, weight);
    if (e.n) say(`−${e.n}`, "loss", weight);
    else say(e.blocked ? "防いだ" : "0", "");
  } else if (e.op === "burn") {
    if (e.n) recoil(app, e.target, weight);
    say(`${e.label} −${e.n}`, "loss", weight);
  } else if (e.op === "lose") say(`−${e.n}`, "loss", weight);
  else if (e.op === "heal") say(`＋${e.n}`, "gain", weight);
  else if (e.op === "block") {
    shield(app, e.target);
    say(`防御 ＋${e.n}`, "");
  } else if (e.op === "energy") say(`エネルギー ＋${e.n}`, "gain");
  else if (e.op === "status") send(app, e);
}
