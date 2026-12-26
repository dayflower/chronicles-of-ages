// Relationship chart: the hero in the middle, everyone met so far and the known dead around, and the ties between them.

import type { BondModel, ChartModel } from "../simulation/project.ts";
import { h } from "./dom.ts";
import { bust, CARD, FRAME, toneOf } from "./figure.ts";

interface Point {
  x: number;
  y: number;
}

// Orders people around the circle so that ties are short and seldom cross. Swaps pairs until nothing improves.
export function arrange(ids: string[], ties: [string, string][]): string[] {
  const n = ids.length;
  const cost = (order: string[]) => {
    const at = new Map(order.map((id, i) => [id, i]));
    const spans = ties.map(([a, b]) =>
      [at.get(a) ?? 0, at.get(b) ?? 0].sort((x, y) => x - y),
    );
    let sum = 0;
    spans.forEach(([a, b], i) => {
      sum += (Math.min(b - a, n - b + a) - 1) ** 2;
      for (const [c, d] of spans.slice(0, i))
        if ((a < c && c < b && b < d) || (c < a && a < d && d < b)) sum += 2;
    });
    return sum;
  };
  let best = ids,
    low = cost(ids);
  for (let turn = 0; turn < n; turn++) {
    // Each start moves one more person to the front, to get out of local minima.
    let order = [ids[turn], ...ids.filter((_, i) => i !== turn)],
      now = cost(order);
    for (let better = true; better; ) {
      better = false;
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          const next = [...order];
          [next[i], next[j]] = [next[j], next[i]];
          const c = cost(next);
          if (c < now) {
            order = next;
            now = c;
            better = true;
          }
        }
    }
    if (now < low) {
      best = order;
      low = now;
    }
  }
  return best;
}

const along = (a: Point, c: Point, b: Point, t: number): Point => ({
  x: (1 - t) ** 2 * a.x + 2 * t * (1 - t) * c.x + t * t * b.x,
  y: (1 - t) ** 2 * a.y + 2 * t * (1 - t) * c.y + t * t * b.y,
});
// Middle of the curve between two people on the unit circle. It keeps clear of the hero and of those in between.
function middle(a: Point, b: Point): Point {
  const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    r = Math.hypot(m.x, m.y);
  const want = r > 0.75 ? r : Math.min(0.6, Math.max(0.45, r));
  return r < 0.01
    ? { x: -a.y * want, y: a.x * want }
    : { x: (m.x / r) * want, y: (m.y / r) * want };
}
// `half` is half the width of the name under the person the arrow points at.
function arrowHead(a: Point, c: Point, b: Point, half: number) {
  const covered = (p: Point) =>
    (Math.abs(p.x - b.x) < CARD.w / 2 + 8 &&
      Math.abs(p.y - b.y) < CARD.h / 2 + 8) ||
    (Math.abs(p.x - b.x) < half + 8 &&
      p.y > b.y &&
      p.y < b.y + CARD.h / 2 + 28);
  let t = 1;
  while (t > 0.5 && covered(along(a, c, b, t))) t -= 0.01;
  const p = along(a, c, b, t),
    q = along(a, c, b, t - 0.05);
  const turn = (Math.atan2(p.y - q.y, p.x - q.x) * 180) / Math.PI;
  return h("path", {
    class: "head",
    d: "M-7 -7L7 0L-7 7z",
    transform: `translate(${p.x} ${p.y}) rotate(${turn})`,
  });
}

const tieLabel = (b: BondModel) => `${b.label}${b.strained ? "・不仲" : ""}`;

const HALF_LETTER = 6.5; // half the width of one letter of a name
export interface Seat {
  name: string;
  scale: number;
}
interface Box {
  l: number;
  r: number;
  t: number;
  b: number;
}
// The card and the name below it, for someone at a point of the chart.
function boxes(s: Seat, p: Point, width: number): Box[] {
  const w = (CARD.w / 2) * s.scale,
    v = (CARD.h / 2) * s.scale,
    half = s.name.length * HALF_LETTER,
    x = Math.min(width - half - 2, Math.max(half + 2, p.x));
  return [
    { l: p.x - w, r: p.x + w, t: p.y - v, b: p.y + v },
    { l: x - half, r: x + half, t: p.y + v + 3, b: p.y + v + 18 },
  ];
}
const apart = (a: Box, b: Box) =>
  a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;
// A spot for the word of a tie near its curve, clear of everything in `taken`. Null when there is none.
export function wordSpot(
  a: Point,
  c: Point,
  b: Point,
  letters: number,
  taken: Box[],
  width: number,
): { at: Point; box: Box } | null {
  const half = letters * 6 + 2;
  for (const off of [0, 12, -12, 24, -24, 36, -36, 48, -48])
    for (const t of [0.5, 0.42, 0.58, 0.34, 0.66]) {
      const p = along(a, c, b, t),
        q = along(a, c, b, t + 0.05),
        len = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      const at = {
        x: p.x - ((q.y - p.y) / len) * off,
        y: p.y + ((q.x - p.x) / len) * off,
      };
      const box = {
        l: at.x - half,
        r: at.x + half,
        t: at.y - 8,
        b: at.y + 8,
      };
      if (box.l >= 0 && box.r <= width && taken.every((x) => apart(x, box)))
        return { at, box };
    }
  return null;
}
// Angles that put `n` people at equal steps along the ellipse, starting from the top.
function evenAngles(n: number, rx: number, ry: number): number[] {
  const steps = 720,
    walked = [0];
  for (let i = 1; i <= steps; i++) {
    const t = ((i - 0.5) / steps) * 2 * Math.PI;
    walked.push(walked[i - 1] + Math.hypot(Math.cos(t) * rx, Math.sin(t) * ry));
  }
  return Array.from({ length: n }, (_, i) => {
    const at = walked.findIndex((w) => w >= (i / n) * walked[steps]);
    return (at / steps - 0.25) * 2 * Math.PI;
  });
}
// Seats people around the hero. The chart grows taller only when cards or names would cover each other.
export function seat(hero: Seat, around: Seat[], width: number) {
  const slots = Math.max(3, around.length); // two people must not face each other across the hero
  const plan = (height: number, even: boolean) => {
    const centre = { x: width / 2, y: height / 2 - 8 },
      rx = width / 2 - 52,
      ry = height / 2 - 60;
    const angles = even
      ? evenAngles(slots, rx, ry)
      : Array.from(
          { length: slots },
          (_, i) => ((i / slots) * 2 - 0.5) * Math.PI,
        );
    const units = around.map((_, i) => ({
      x: Math.cos(angles[i]),
      y: Math.sin(angles[i]),
    }));
    const taken = [
      boxes(hero, centre, width),
      ...around.map((s, i) =>
        boxes(
          s,
          { x: centre.x + units[i].x * rx, y: centre.y + units[i].y * ry },
          width,
        ),
      ),
    ];
    const clear = taken.every((mine, i) =>
      taken
        .slice(i + 1)
        .every((yours) => mine.every((a) => yours.every((b) => apart(a, b)))),
    );
    return { height, centre, rx, ry, units, taken, clear };
  };
  const base = width < 480 ? 490 : 510;
  let best = plan(base, false);
  for (let height = base; !best.clear && height <= 900; height += 10)
    best = plan(height, true);
  return best;
}

const DEPARTED = 0.8; // size of the cards of those who died before the story

export function relationChart(vm: ChartModel, width: number) {
  const { hero } = vm;
  const order = arrange(
    [...vm.people, ...vm.departed].map((p) => p.id),
    vm.bonds
      .filter((b) => b.a !== hero.id && b.b !== hero.id)
      .map((b) => [b.a, b.b]),
  );
  const seats = new Map<string, Seat>([
    ...vm.people.map((p): [string, Seat] => [p.id, { name: p.name, scale: 1 }]),
    ...vm.departed.map((p): [string, Seat] => [
      p.id,
      { name: p.name, scale: DEPARTED },
    ]),
  ]);
  const { height, centre, rx, ry, units, taken } = seat(
    { name: hero.name, scale: 1 },
    order.map((id) => seats.get(id) as Seat),
    width,
  );
  const unit = new Map(order.map((id, i) => [id, units[i]]));
  const place = (p: Point): Point => ({
    x: centre.x + p.x * rx,
    y: centre.y + p.y * ry,
  });
  const at = (id: string) => place(unit.get(id) ?? { x: 0, y: 0 });

  const halfName = (id: string) =>
    ([hero, ...vm.people, ...vm.departed].find((p) => p.id === id)?.name
      .length ?? 0) * HALF_LETTER;

  const feelings = vm.people
    .filter((p) => p.alive && p.met)
    .map((p) => {
      const a = at(p.id);
      return {
        ends: [p.id, hero.id],
        el: h("path", {
          d: `M${a.x} ${a.y}L${centre.x} ${centre.y}`,
        }),
        name: `feeling ${p.tone}`,
        quiet: false,
        label: null,
      };
    });
  const blocked = taken.flat();
  // The legend explains the ties to the dead; their words appear only on request, so the others choose a spot first.
  const spoken = (b: BondModel) => b.kind !== "slain" && b.kind !== "mourned";
  const bonds = [
    ...vm.bonds.filter(spoken),
    ...vm.bonds.filter((b) => !spoken(b)),
  ];
  const ties = bonds.map((bond) => {
    const a = at(bond.a),
      b = at(bond.b);
    const ua = unit.get(bond.a),
      ub = unit.get(bond.b);
    let m: Point;
    if (ua && ub) m = place(middle(ua, ub));
    else {
      // A tie to the hero bends away from the line that shows the feeling.
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      m = {
        x: (a.x + b.x) / 2 - ((b.y - a.y) / len) * 20,
        y: (a.y + b.y) / 2 + ((b.x - a.x) / len) * 20,
      };
    }
    const c = { x: 2 * m.x - (a.x + b.x) / 2, y: 2 * m.y - (a.y + b.y) / 2 };
    const spot = wordSpot(a, c, b, tieLabel(bond).length, blocked, width),
      word = spot?.at ?? m;
    if (spot) blocked.push(spot.box);
    return {
      ends: [bond.a, bond.b],
      quiet: !spoken(bond) || !spot, // a word without a free spot would hide a name
      name: `tie ${bond.kind}${bond.strained ? " strained" : ""}`,
      el: h(
        "g",
        {},
        h("path", { d: `M${a.x} ${a.y}Q${c.x} ${c.y} ${b.x} ${b.y}` }),
        bond.longing.map((id) =>
          id === bond.a
            ? arrowHead(a, c, b, halfName(bond.b))
            : arrowHead(b, c, a, halfName(bond.a)),
        ),
      ),
      label: h(
        "text",
        { x: word.x, y: word.y + 4, "text-anchor": "middle", "font-size": 12 },
        tieLabel(bond),
      ),
    };
  });

  const cast = [
    {
      id: hero.id,
      name: hero.name,
      look: hero.look,
      alive: true,
      scale: 1,
      title: `${hero.role}の${hero.name}（あなた）`,
      facts: [hero.body, hero.gender, ...hero.ties, ...(hero.leanings ?? [])],
      state: "",
    },
    ...vm.people.map((p) => ({
      id: p.id,
      name: p.name,
      look: p.look,
      alive: p.alive,
      scale: 1,
      title: `${p.role}の${p.name}`,
      facts: [p.body, p.gender, ...p.office, ...p.ties, ...(p.leanings ?? [])],
      state: [
        p.met ? "" : "出会うことはなかった",
        p.alive ? (p.met ? p.feeling : "") : "もうこの世にいない",
      ]
        .filter(Boolean)
        .join("。"),
    })),
    ...vm.departed.map((p) => ({
      id: p.id,
      name: p.name,
      look: p.look,
      alive: false,
      scale: DEPARTED,
      title: p.name,
      facts: ["故人", p.body, p.gender],
      state: p.account,
    })),
  ];
  let chosen: string | null = null;
  const detail = h("div", { class: "entry", "aria-live": "polite" });
  const nodes = cast.map((p) => {
    const { x, y } = at(p.id),
      half = halfName(p.id) + 2;
    const tone = toneOf(p.look);
    const press = () => choose(chosen === p.id ? null : p.id);
    const el = h(
      "g",
      {
        tabindex: 0,
        role: "button",
        "aria-label": [p.title, ...p.facts, p.state].filter(Boolean).join("、"),
        transform: `translate(${x} ${y})`,
        onclick: press,
        onkeydown: (e: KeyboardEvent) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            press();
          }
        },
      },
      h(
        "g",
        {
          class: `portrait${tone.class}`,
          style: tone.style,
          transform: `scale(${p.scale})`,
        },
        h("rect", { class: "backing", ...FRAME }),
        h("rect", { class: "card-face", ...FRAME }),
        h(
          "g",
          { "clip-path": "url(#portrait)" },
          bust(vm.seeds.w, p.look, p.name),
        ),
        h("rect", { class: "ring", ...FRAME }),
      ),
      h(
        "text",
        {
          x: Math.min(width - half, Math.max(half, x)) - x,
          y: (CARD.h / 2) * p.scale + 15,
          "text-anchor": "middle",
          "font-size": 13,
        },
        p.name,
      ),
    );
    return { ...p, el };
  });

  function choose(id: string | null) {
    chosen = id;
    const near = new Set([id]);
    for (const l of [...feelings, ...ties]) {
      const mine = id !== null && l.ends.includes(id);
      if (mine) for (const e of l.ends) near.add(e);
      const fade = id !== null && !mine ? " faint" : "";
      l.el.setAttribute("class", `${l.name}${fade}`);
      l.label?.setAttribute(
        "class",
        `label${fade}${l.quiet && !mine ? " quiet" : ""}`,
      );
    }
    for (const n of nodes) {
      n.el.setAttribute(
        "class",
        `node${n.id === hero.id ? " hero" : ""}${n.alive ? "" : " dead"}${n.id === id ? " chosen" : ""}${id === null || near.has(n.id) ? "" : " faint"}`,
      );
      n.el.setAttribute("aria-pressed", String(n.id === id));
    }
    const p = nodes.find((n) => n.id === id);
    detail.replaceChildren(
      ...(p
        ? [
            h("strong", {}, p.title),
            h("span", { class: "small dim" }, p.facts.join("／")),
            ...(p.state ? [h("span", { class: "small" }, p.state)] : []),
          ]
        : [
            h(
              "span",
              { class: "small dim" },
              "人物を選ぶと、その人の縁と気持ちがわかる。",
            ),
          ]),
    );
  }
  choose(null);

  const key = (name: string, text: string) =>
    h(
      "span",
      {},
      h(
        "svg",
        { viewBox: "0 0 28 10", width: 28, height: 10, "aria-hidden": "true" },
        h("g", { class: name }, h("path", { d: "M1 5L27 5" })),
      ),
      text,
    );
  return h(
    "div",
    { class: "relations" },
    h(
      "svg",
      {
        viewBox: `0 0 ${width} ${height}`,
        role: "group",
        "aria-label": "相関図",
      },
      h("clipPath", { id: "portrait" }, h("rect", FRAME)),
      feelings.map((l) => l.el),
      ties.map((l) => l.el),
      nodes.map((n) => n.el),
      ties.map((l) => l.label),
    ),
    detail,
    h(
      "div",
      { class: "legend small dim" },
      h("span", {}, "あなたへの気持ち"),
      key("feeling good", "好意"),
      key("feeling even", "様子見"),
      key("feeling bad", "警戒・敵意"),
    ),
    vm.departed.length > 0 &&
      h(
        "div",
        { class: "legend small dim" },
        h("span", {}, "故人との関わり"),
        key("tie slain", "命を奪った"),
        key("tie mourned", "悼む"),
      ),
  );
}
