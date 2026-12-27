// Stage 7: names, coordinates, look and sound. Only presentation data; structure is already fixed.

import {
  GEAR_LOOKS,
  GOODS_LOOKS,
  GROUPS,
  KANJI,
  LOCKABLE,
  NEEDS,
  PRINCIPLES,
  RELIC_LOOKS,
  ROLES,
} from "../data/semantics.ts";
import { Namer } from "../language/naming.ts";
import type {
  EntityKind,
  Item,
  Point,
  Principle,
  Substance,
} from "../types.ts";
import type { Builder } from "./builder.ts";
import {
  asCreature,
  asFacility,
  asItem,
  asOffice,
  asPerson,
  asPhenomenon,
  asRoute,
  asSource,
  ofKind,
  one,
  siteOfPlace,
} from "./support.ts";

// These have to fit beasts without a body as well.
const BEAST_BYNAMES = [
  "年経た",
  "荒ぶる",
  "はぐれ者の",
  "夜歩きの",
  "名うての",
];
export function nameWorld(b: Builder) {
  const S = b.S,
    r = b.rng("names"),
    f = b.def.frame;
  const namer = new Namer(r, f.tags);
  const dialects = f.sapients.map((s) => namer.dialect(s.id));
  const dialect = (p: string) =>
    dialects.find((d) => d.key === S.ents[p].sapient) ?? dialects[0];
  const sub = (id: string) =>
    f.substances.find((s) => s.id === id) as Substance;
  const principleOf = (id: string) =>
    PRINCIPLES.find((x) => x.id === id) as Principle;
  const put = (id: string, name: string) => {
    S.ents[id].name = name;
  };
  const all = (kind: EntityKind) => ofKind(S, kind);
  const nouns = r.shuffle(f.medium.places);
  for (const [i, p] of all("place").entries())
    put(
      p,
      namer.place(
        nouns[i % nouns.length],
        dialects[i % dialects.length],
        f.medium.tags,
      ),
    );
  for (const p of all("person")) {
    const e = asPerson(S, p);
    put(p, namer.person(dialect(p), e.tags, e.gender));
    const post = ofKind(S, "source").find(
      (x) => one(S, "controlledBy", x) === p,
    );
    e.roleWord =
      e.role === "staff"
        ? (PRINCIPLES.find((x) => x.id === e.skills[0])?.staff ?? "見習い")
        : e.role === "keeper" && post
          ? `${sub(asSource(S, post).substance).word}番`
          : r.pick(ROLES[e.role] ?? ROLES.common);
  }
  for (const g of all("faction"))
    put(g, namer.group(r.pick(GROUPS[f.society]), S.ents[g].tags));
  for (const x of all("phenomenon")) put(x, asPhenomenon(S, x).blight.word);
  for (const x of all("source"))
    put(
      x,
      namer.unique(
        (k) =>
          `${k ? namer.root(S.ents[x].tags) : ""}${sub(asSource(S, x).substance).word}の${r.pick(["採り場", "貯め蔵", "湧き口"])}`,
      ),
    );
  for (const x of all("facility")) {
    const e = asFacility(S, x);
    if (e.cell)
      put(
        x,
        namer.unique((k) => `${k ? namer.root() : ""}${r.pick(LOCKABLE)}`),
      );
    else {
      const need =
        f.needs.find((n) => n.id === e.need) ??
        (e.unstarted && e.need ? NEEDS[e.need] : undefined);
      const mod = e.ward
        ? `${asPhenomenon(S, e.ward).blight.mod}除け`
        : need
          ? r.pick(need.mod)
          : null;
      put(
        x,
        namer.unique(
          (k) =>
            `${k ? namer.root(e.tags) : ""}${mod ?? namer.root(e.tags)}の${r.pick(principleOf(e.principle).facility)}`,
        ),
      );
    }
  }
  for (const x of all("route")) {
    const e = asRoute(S, x);
    put(
      x,
      namer.unique(
        (k) =>
          `${namer.root(f.medium.tags)}${k ? namer.root(Object.keys({ wind: 1, stone: 1, light: 1 })) : ""}の${e.bypass ? "抜け道" : r.pick(e.span ? f.medium.spans : f.medium.routes)}`,
      ),
    );
  }
  for (const x of all("office")) {
    const e = asOffice(S, x);
    put(
      x,
      namer.unique(
        (k) =>
          `${e.group ? S.ents[e.group].name : `${S.ents[siteOfPlace(S, x) ?? all("place")[0]].name.split("の")[0]}`}の${k ? "副" : ""}${e.title}`,
      ),
    );
  }
  for (const x of all("creature")) {
    const e = asCreature(S, x);
    if (e.plight) {
      // One of a kind, so that it is never taken for a creature of the road.
      put(
        x,
        namer.unique(() => `${r.pick(BEAST_BYNAMES)}${e.noun}`),
      );
      continue;
    }
    put(
      x,
      namer.unique(
        (k) =>
          `${e.touched ? `${asPhenomenon(S, e.touched).blight.mod}憑きの` : ""}${k ? r.pick(["年老いた", "隻眼の", "群れなす", "痩せた", "大きな"]) : ""}${e.noun}`,
      ),
    );
  }
  // Named after the first part of a place, as in "ナミル製の短剣". A single character such as
  // "錫" would read as a material instead.
  const origins = all("place")
    .map((p) => S.ents[p].name.split("の")[0])
    .filter((n) => n.length > 1);
  // Looks take turns, so that a world does not repeat one while others are unused.
  const turns = (list: string[]) => {
    const order = r.shuffle(list);
    return () => {
      const look = order.shift() as string;
      order.push(look);
      return look;
    };
  };
  const looks = {
    gear: turns(GEAR_LOOKS),
    relic: turns(RELIC_LOOKS),
    goods: turns(GOODS_LOOKS),
  };
  const styled = (e: Item) =>
    namer.unique((k) => {
      const n = r.next(),
        noun = e.noun ?? "";
      if (e.role === "goods") {
        if (n < 0.4 && !k) return noun;
        return n < 0.75 && origins.length
          ? `${r.pick(origins)}渡りの${noun}`
          : `${looks.goods()}${noun}`;
      }
      if (e.role === "gear") {
        if (n < 0.25 && origins.length) return `${r.pick(origins)}製の${noun}`;
        // Nobody wants a worn bandage.
        if (n < 0.5 && e.lean !== "heal") return `${looks.gear()}${noun}`;
      } else if (n < 0.4) return `${looks.relic()}${noun}`;
      return `${namer.root(e.tags)}${k ? namer.root(Object.keys(KANJI)) : ""}の${noun}`;
    });
  for (const x of all("item")) {
    const e = asItem(S, x),
      T = e.of ? S.ents[e.of] : undefined,
      c = e.caps?.[0];
    if (T && e.role === "core")
      put(
        x,
        namer.unique(
          (k) =>
            `${T.name}の${k ? "古い" : ""}${principleOf(asFacility(S, T.id).principle).part}`,
        ),
      );
    else if (T && e.role === "key")
      put(
        x,
        namer.unique((k) => `${T.name}の${k ? "合鍵" : "鍵"}`),
      );
    else if (T && c && e.role === "tool") {
      const p = PRINCIPLES.find((y) => y.id === c.filter?.tag);
      put(
        x,
        namer.unique((k) =>
          c.op === "heal"
            ? `${namer.root(["life", "water"])}${k ? namer.root(["life"]) : ""}の薬`
            : c.op === "quell"
              ? `${k ? "古い" : ""}${asPhenomenon(S, T.id).blight.mod}祓いの香炉`
              : p
                ? `${namer.root(p.tags)}の${r.pick(p.tool)}`
                : c.op === "amplify"
                  ? `${sub(asSource(S, T.id).substance).word}寄せの${k ? "古" : ""}笛`
                  : `${namer.root(["stone", "metal"])}の継ぎ具`,
        ),
      );
    } else
      put(
        x,
        e.role === "spoil"
          ? namer.unique((k) => `${k ? `${namer.root()}の` : ""}古い${e.noun}`)
          : styled(e),
      );
  }
  for (const x of all("info")) put(x, "記録");
  b.def.nameStats = { collisions: namer.collisions, script: namer.script };
}

const crosses = (a: Point, b: Point, c: Point, d: Point) => {
  const o = (p: Point, q: Point, r: Point) =>
    Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
};
// The map, in units of which the picture of a place takes about 100 by 66, name included.
const MAP = { width: 1600, height: 1120 },
  EDGE = 100,
  ROAD = 250; // length that roads tend to
export function layout(b: Builder) {
  const S = b.S,
    places = ofKind(S, "place"),
    routes = Object.values(S.ents).filter((e) => e.kind === "route");
  let best = { cost: Infinity, pos: {} as Record<string, Point> };
  for (let t = 0; t < 14; t++) {
    const r = b.rng("layout", "", t),
      pos: Record<string, Point> = {};
    for (const p of places)
      pos[p] = {
        x: EDGE + r.next() * (MAP.width - EDGE * 2),
        y: EDGE + r.next() * (MAP.height - EDGE * 2),
      };
    for (let i = 0; i < 160; i++) {
      // spring relaxation in fixed world coordinates
      for (const p of places)
        for (const q of places)
          if (p < q) {
            const dx = pos[q].x - pos[p].x,
              dy = (pos[q].y - pos[p].y) * 1.35,
              d = Math.max(1, Math.hypot(dx, dy)),
              f = Math.min(14, 200000 / (d * d)) * (d < 500 ? 1 : 0.2);
            pos[p].x -= (dx / d) * f;
            pos[q].x += (dx / d) * f;
            pos[p].y -= (dy / d) * f;
            pos[q].y += (dy / d) * f;
          }
      for (const e of routes) {
        const p = pos[e.a],
          q = pos[e.b],
          dx = q.x - p.x,
          dy = q.y - p.y,
          d = Math.max(1, Math.hypot(dx, dy)),
          f = (d - ROAD) * 0.035;
        p.x += (dx / d) * f;
        q.x -= (dx / d) * f;
        p.y += (dy / d) * f;
        q.y -= (dy / d) * f;
      }
      for (const p of places) {
        pos[p].x = Math.min(MAP.width - EDGE, Math.max(EDGE, pos[p].x));
        pos[p].y = Math.min(MAP.height - EDGE, Math.max(EDGE, pos[p].y));
      }
    }
    let cost = 0;
    for (const p of places)
      for (const q of places)
        if (p < q) {
          const dx = Math.abs(pos[p].x - pos[q].x),
            dy = Math.abs(pos[p].y - pos[q].y);
          if (dx < 190 && dy < 120) cost += 3;
          else if (Math.hypot(dx, dy) < 200) cost += 1;
        }
    for (let i = 0; i < routes.length; i++)
      for (let j = i + 1; j < routes.length; j++) {
        const u = routes[i],
          v = routes[j];
        if (
          new Set([u.a, u.b, v.a, v.b]).size === 4 &&
          crosses(pos[u.a], pos[u.b], pos[v.a], pos[v.b])
        )
          cost += 2;
      }
    if (cost < best.cost) best = { cost, pos };
  }
  b.def.map = {
    ...MAP,
    terrain: b.def.frame.medium.terrain,
    pos: Object.fromEntries(
      Object.entries(best.pos).map(([k, p]) => [
        k,
        { x: Math.round(p.x), y: Math.round(p.y) },
      ]),
    ),
  };
}

export function look(b: Builder) {
  const r = b.rng("visual"),
    { medium, tags } = b.def.frame,
    own = tags.filter((t) => !medium.tags.includes(t));
  const hueOf: Record<string, number> = {
    heat: 18,
    light: 48,
    life: 120,
    water: 200,
    cold: 210,
    dream: 285,
    dark: 255,
    metal: 220,
    stone: 32,
    sound: 330,
    silence: 240,
    memory: 268,
    name: 345,
    oath: 5,
    count: 175,
    thread: 310,
    wind: 165,
  };
  // The medium sets the scene; what the world runs on sets the accent.
  const drift = r.range(-12, 12),
    turn = (hue: number) => (hue + drift + 360) % 360,
    hue = turn(medium.look.hue);
  let accent =
    ((hueOf[r.pick(own.length ? own : tags)] ?? 200) + r.range(-10, 10) + 360) %
    360;
  const apart = Math.abs(accent - hue);
  if (Math.min(apart, 360 - apart) < 40)
    accent = (hue + r.pick([150, 180, 210])) % 360;
  b.def.visual = {
    hue,
    accent,
    form: medium.look.form,
    ground: { ...medium.look.ground, hue: turn(medium.look.ground.hue) },
    gap: { ...medium.look.gap, hue: turn(medium.look.gap.hue) },
    light: r.chance(medium.look.light),
    geometry: r.next(),
    rough: r.next(),
    glow: r.next(),
    ornament: r.range(0, 3),
  };
  const a = b.rng("sound");
  b.def.audio = {
    wave: a.pick(["sine", "triangle", "square", "sawtooth"]),
    root: 140 + a.int(160),
    scale: a
      .sample([0, 2, 3, 5, 7, 8, 10, 12, 14, 15], 5)
      .sort((x, y) => x - y),
    attack: 0.004 + a.next() * 0.03,
    release: 0.12 + a.next() * 0.35,
  };
}
