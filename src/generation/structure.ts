// Stage 2-3: functions, their providers and dependencies, then roles and values. Entities are unnamed here.

import { and, eq, rel } from "../core/expr.ts";
import type { Rng } from "../core/rng.ts";
import { calm } from "../core/writers.ts";
import { OFFICE_TITLES, RELICS, SAPIENTS } from "../data/semantics.ts";
import type {
  Blight,
  Drive,
  Expr,
  Person,
  Props,
  Reason,
  Route,
  Substance,
  Value,
  ValueKind,
} from "../types.ts";
import type { Builder } from "./builder.ts";
import { makeLaws } from "./frame.ts";
import {
  asFacility,
  asPerson,
  asRoute,
  feels,
  from,
  ofKind,
  one,
  prop,
  siteOfPlace,
} from "./support.ts";

export const staffedBy = (skill: string, f: string): Expr => [
  "any",
  "w",
  { kind: "person", skill },
  [
    "and",
    rel("staffs", ["var", "w"], f),
    eq(["var", "w"], "ailing", false),
    ["not", rel("confinedIn", ["var", "w"])],
  ],
];
export const suppliedBy = (sub: string, f: string): Expr => [
  "any",
  "s",
  { kind: "source", tag: sub },
  ["and", rel("supplies", ["var", "s"], f), eq(["var", "s"], "broken", false)],
];

export function buildPlaces(b: Builder) {
  const r = b.rng("graph"),
    { params, medium } = b.def.frame;
  const ids: string[] = [];
  for (let i = 0; i < params.places; i++)
    ids.push(
      b.add("place", { tags: [...medium.tags], props: {} }, "map", {
        constraints: ["8<=places<=12"],
      }),
    );
  const degree = Object.fromEntries(ids.map((x) => [x, 0]));
  const edge = (a: string, c: string, extra: Partial<Route> = {}) => {
    const span = r.chance(0.45);
    degree[a]++;
    degree[c]++;
    return b.add(
      "route",
      {
        a,
        b: c,
        oneway: false,
        span,
        tags: [span ? "structure" : "terrain"],
        ...extra,
        props: {
          broken: false,
          sealed: false,
          danger: Math.min(
            3,
            r.weighted([0, 1, 2], (d) => [2, 4, 3][d]) +
              (r.chance(params.danger) ? 1 : 0),
          ),
        },
      },
      "map",
      { parents: [a, c] },
    );
  };
  // A spanning tree guarantees latent connectivity; loops and one-way roads vary the shape.
  for (let i = 1; i < ids.length; i++)
    edge(
      r.weighted(ids.slice(0, i), (x) =>
        params.concentration > 0.5 ? 1 + degree[x] : 1 / (1 + degree[x]),
      ),
      ids[i],
    );
  const linked = (a: string, c: string) =>
    ofKind(b.S, "route").some((x) => {
      const e = asRoute(b.S, x);
      return (e.a === a && e.b === c) || (e.a === c && e.b === a);
    });
  for (let i = 0; i < Math.round(params.loops * ids.length); i++) {
    const [a, c] = r.sample(ids, 2);
    if (!linked(a, c)) edge(a, c, { oneway: r.chance(0.2) });
  }
}

export function addBlight(b: Builder, x: Blight, place: string) {
  const id = b.add(
    "phenomenon",
    {
      tags: ["blight", ...x.tags],
      blight: x,
      base: 0,
      ails: false,
      props: { strength: 0, surge: 0, quelled: false },
    },
    "function",
    { constraints: ["climate"] },
  );
  b.link("at", id, place);
  return id;
}

export function buildFunctions(b: Builder) {
  const r = b.rng("functions"),
    { needs, principles, substances, blights, params } = b.def.frame;
  const places = r.shuffle(ofKind(b.S, "place"));
  const spot = () =>
    params.concentration > 0.6 && r.chance(0.4)
      ? places[r.int(3)]
      : places[r.int(places.length)];
  for (const x of blights.slice(0, r.chance(0.5) ? 2 : 1))
    addBlight(b, x, r.pick(places));
  const sources: Record<string, string> = {};
  const queue = needs.map((need, i) => ({
    need,
    depth: 0,
    principle: principles[i % principles.length],
  }));
  for (const { need, principle } of queue) {
    const f = b.add(
      "facility",
      {
        tags: [principle.id, ...principle.tags, ...need.tags],
        need: need.id,
        principle: principle.id,
        props: { working: false, broken: false, sealed: false },
      },
      "function",
      { roles: [`provides:${need.id}`], constraints: ["need-provided"] },
    );
    b.link(
      "at",
      f,
      places.find(
        (p) =>
          !ofKind(b.S, "facility").some(
            (g) => g !== f && one(b.S, "at", g) === p,
          ),
      ) ?? spot(),
    );
    const kinds = r.sample(
      ["supply", "supply", "staff", "staff", "core", "shield"],
      params.depth + 1,
    );
    const parts: Expr[] = [];
    if (kinds.includes("supply") || !kinds.includes("staff")) {
      const sub = substances.find(
        (s) => s.principle === principle.id,
      ) as Substance; // makeFrame gives every principle one
      if (!sources[sub.id] || r.next() > params.reuse + 0.35) {
        sources[sub.id] = b.add(
          "source",
          {
            tags: ["source", sub.id, ...sub.tags],
            substance: sub.id,
            props: { capacity: 0, broken: false },
          },
          "function",
          { parents: [f], constraints: ["input-available"] },
        );
        b.link("at", sources[sub.id], spot());
      }
      b.apply({ op: "add", id: sources[sub.id], key: "capacity", delta: 1 });
      b.link("supplies", sources[sub.id], f);
      parts.push(suppliedBy(sub.id, f));
    }
    if (kinds.includes("staff")) parts.push(staffedBy(principle.id, f));
    if (kinds.includes("core")) {
      const i = b.add(
        "item",
        {
          role: "core",
          of: f,
          tags: ["core", principle.id, ...principle.tags],
          worth: 30,
          props: {},
        },
        "function",
        { parents: [f] },
      );
      b.link("at", i, siteOfPlace(b.S, f));
      parts.push(rel("at", i, siteOfPlace(b.S, f)));
    }
    if (kinds.includes("shield"))
      parts.push(calm(r.pick(ofKind(b.S, "phenomenon"))));
    b.S.ents[f].req = and(...parts);
  }
  makeLaws(b);
}

const DRIVES: Drive[] = [
  "survival",
  "loyalty",
  "curiosity",
  "aggression",
  "empathy",
  "profit",
  "pride",
];
export function addPerson(
  b: Builder,
  r: Rng,
  data: Partial<Omit<Person, "props">> & { props?: Props } = {},
  origin: Parameters<Builder["add"]>[3] = {},
) {
  const { sapients } = b.def.frame;
  const sap = SAPIENTS.find((s) => s.id === data.sapient) ?? r.pick(sapients);
  const drives = Object.fromEntries(
    DRIVES.map((d) => [d, Math.round((0.1 + r.next() * 0.9) * 100) / 100]),
  ) as Person["drives"];
  const p = b.add(
    "person",
    {
      sapient: sap.id,
      tags: ["will", ...sap.tags],
      drives,
      skills: [],
      caps: [],
      role: undefined,
      values: [],
      lifeline: null,
      home: undefined,
      ...data,
      props: {
        alive: true,
        ailing: false,
        coin: b.def.frame.coin ? r.range(0, 4) * 5 : 0,
        ...data.props,
      },
    },
    "role",
    origin,
  );
  return p;
}

export function buildPeople(b: Builder) {
  const r = b.rng("people"),
    S = b.S,
    { params, principles } = b.def.frame;
  const places = ofKind(S, "place");
  interface Slot {
    role: string;
    facility?: string;
    source?: string;
  }
  const slots: Slot[] = [];
  for (const f of ofKind(S, "facility")) {
    if (JSON.stringify(S.ents[f].req).includes('"staffs"'))
      slots.push({ role: "staff", facility: f });
    slots.push({ role: "dependent", facility: f });
  }
  for (const s of ofKind(S, "source"))
    slots.push({ role: "keeper", source: s });
  slots.push(
    { role: "healer" },
    { role: "trader" },
    { role: "scholar" },
    { role: "mender" },
  );
  if (r.chance(0.6)) slots.push({ role: "teacher" });
  if (r.chance(0.5)) slots.push({ role: "hunter" });
  const cast: { id: string; slots: Slot[] }[] = [];
  for (const slot of slots) {
    const reusable = cast.filter(
      (p) =>
        p.slots.length < 2 &&
        !["staff", "trader"].includes(slot.role) &&
        !p.slots.some((x) => x.role === slot.role),
    );
    let c: (typeof cast)[number] | null =
      cast.length >= params.people ||
      (reusable.length && r.chance(params.reuse * 0.5))
        ? r.pick(reusable.length ? reusable : cast)
        : null;
    if (!c) {
      c = { id: addPerson(b, r, {}, { roles: [slot.role] }), slots: [] };
      cast.push(c);
    }
    c.slots.push(slot);
  }
  while (cast.length < 6)
    cast.push({
      id: addPerson(b, r, {}, { roles: ["common"] }),
      slots: [{ role: "common" }],
    });
  for (const c of cast) {
    const p = asPerson(S, c.id);
    const main = c.slots.find((s) => s.role !== "dependent") ?? c.slots[0];
    p.role = main.role;
    const anchor = main.facility ?? main.source;
    p.home = anchor && r.chance(0.8) ? siteOfPlace(S, anchor) : r.pick(places);
    b.link("at", c.id, p.home);
    for (const s of c.slots) {
      if (s.role === "staff" && s.facility) {
        p.skills.push(asFacility(S, s.facility).principle);
        b.apply({
          op: "move",
          type: "at",
          from: c.id,
          to: siteOfPlace(S, s.facility),
        });
        b.link("staffs", c.id, s.facility);
        if (!one(S, "controlledBy", s.facility))
          b.link("controlledBy", s.facility, c.id);
      }
      if (s.role === "dependent" && s.facility) p.lifeline = s.facility;
      if (s.role === "keeper" && s.source)
        b.link("controlledBy", s.source, c.id);
      if (s.role === "teacher") p.skills.push(r.pick(principles).id);
    }
    p.skills = [...new Set(p.skills)];
  }
  // Someone else who could take over a post is what makes replacement a real option.
  for (const f of ofKind(S, "facility"))
    if (r.chance(params.spare)) {
      const c = r.pick(cast);
      const k = asFacility(S, f).principle;
      if (!asPerson(S, c.id).skills.includes(k))
        asPerson(S, c.id).skills.push(k);
    }
  const ids = cast.map((c) => c.id);
  const bond = (a: string, c: string, v: number) => {
    if (a !== c) {
      b.link("feels", a, c, v);
      b.link(
        "feels",
        c,
        a,
        Math.max(-100, Math.min(100, v + r.range(-15, 10))),
      );
    }
  };
  for (const [a, c] of pairs(r.shuffle(ids)).slice(0, r.range(2, 3))) {
    b.link("kin", a, c);
    b.link("kin", c, a);
    bond(a, c, kinFeeling(r));
    if (S.ents[a].lifeline === null && r.chance(0.5))
      S.ents[a].lifeline = S.ents[c].lifeline;
  }
  for (let i = 0; i < ids.length; i++) {
    const [a, c] = r.sample(ids, 2);
    if (!feels(S, a, c) && !S.rels[`kin:${a}>${c}`])
      bond(a, c, r.chance(0.75) ? r.range(25, 70) : -r.range(20, 50));
  }
  for (let i = 0; i < params.factions; i++) {
    const g = b.add(
      "faction",
      { tags: r.sample(b.def.frame.tags, 2), props: {} },
      "role",
    );
    for (const p of r.sample(ids, r.range(2, 3)))
      if (!from(S, "memberOf", p).length) b.link("memberOf", p, g);
  }
  const offices = params.factions ? r.range(1, 2) : Number(r.chance(0.4));
  for (let i = 0; i < offices; i++) {
    const holder = r.weighted(
      ids,
      (p) => asPerson(S, p).drives.pride + asPerson(S, p).drives.loyalty,
    );
    if (ofKind(S, "office").some((o) => one(S, "heldBy", o) === holder))
      continue;
    const g = from(S, "memberOf", holder)[0]?.to ?? null;
    const o = b.add(
      "office",
      {
        tags: ["office"],
        title: OFFICE_TITLES[r.int(OFFICE_TITLES.length)],
        group: g,
        succession: params.succession,
        skill: r.pick(principles).id,
        contract: r.pick(ids.filter((x) => x !== holder)),
        props: {},
      },
      "role",
      { constraints: ["authority"] },
    );
    b.link("heldBy", o, holder);
    const free = [
      ...ofKind(S, "source"),
      ...ofKind(S, "facility"),
      ...ofKind(S, "route"),
    ].filter((x) => !one(S, "controlledBy", x));
    const target =
      ofKind(S, "source").find((x) => one(S, "controlledBy", x) === holder) ??
      (free.length ? r.pick(free) : null);
    if (target)
      b.apply({ op: "move", type: "controlledBy", from: target, to: o });
  }
  b.settle();
  buildValues(b);
}
// Most relatives are close, some are distant and some have fallen out.
const kinFeeling = (r: Rng) => {
  const roll = r.next();
  if (roll < 0.7) return r.range(65, 95);
  return roll < 0.85 ? r.range(5, 40) : -r.range(20, 50);
};
const pairs = (l: string[]) => {
  const o: [string, string][] = [];
  for (let i = 0; i + 1 < l.length; i += 2) o.push([l[i], l[i + 1]]);
  return o;
};

export function addValue(
  b: Builder,
  p: string,
  kind: ValueKind,
  desired: Expr,
  importance: number,
  reasons: Reason[],
  extra: { about: string },
): Value {
  const e = asPerson(b.S, p);
  const old = e.values.find(
    (v) => JSON.stringify(v.desired) === JSON.stringify(desired),
  );
  if (old) {
    old.importance = Math.max(old.importance, Math.round(importance));
    old.reasons.push(...reasons);
    return old;
  }
  const v = {
    id: b.id("va"),
    kind,
    desired,
    importance: Math.max(1, Math.min(100, Math.round(importance))),
    reasons,
    ...extra,
  };
  e.values.push(v);
  return v;
}
export const healthy = (q: string) =>
  and(eq(q, "alive", true), eq(q, "ailing", false));

// Values come from drives and relationships, never from a chosen story.
export function buildValues(b: Builder) {
  const r = b.rng("values"),
    S = b.S;
  for (const p of ofKind(S, "person")) {
    const e = asPerson(S, p),
      d = e.drives;
    for (const { to: q, value = 0 } of from(S, "feels", p))
      if (value >= 45)
        addValue(
          b,
          p,
          "loved",
          healthy(q),
          value * (0.4 + d.empathy * 0.6),
          [{ type: S.rels[`kin:${p}>${q}`] ? "kin" : "bond", who: q }],
          { about: q },
        );
    if (e.lifeline)
      addValue(
        b,
        p,
        "lifeline",
        eq(e.lifeline, "working", true),
        30 + d.survival * 50,
        [{ type: "lifeline", need: asFacility(S, e.lifeline).need }],
        { about: e.lifeline },
      );
    const post = one(S, "staffs", p);
    if (post)
      addValue(
        b,
        p,
        "duty",
        eq(post, "working", true),
        25 + (d.loyalty + d.pride) * 30,
        [{ type: "duty" }],
        { about: post },
      );
    for (const o of ofKind(S, "office"))
      if (one(S, "heldBy", o) === p)
        addValue(
          b,
          p,
          "office",
          rel("heldBy", o, p),
          20 + d.pride * 55,
          [{ type: "pride" }],
          { about: o },
        );
    if (r.chance(0.35)) {
      const k = r.pick(RELICS);
      const giver = from(S, "kin", p)[0]?.to ?? null;
      const i = b.add(
        "item",
        {
          role: "relic",
          noun: k.word,
          tags: ["relic", ...k.tags],
          worth: 20,
          giver,
          props: {},
        },
        "value",
        { parents: [p] },
      );
      b.link("ownedBy", i, p);
      addValue(
        b,
        p,
        "relic",
        rel("ownedBy", i, p),
        25 + (d.loyalty + d.empathy) * 25,
        [{ type: giver ? "keepsake" : "treasure", who: giver }],
        { about: i },
      );
    }
    if (one(S, "at", p) !== e.home || r.chance(0.4))
      addValue(
        b,
        p,
        "home",
        rel("at", p, e.home),
        20 + d.loyalty * 45,
        [{ type: "home" }],
        { about: e.home },
      );
  }
  for (const p of ofKind(S, "person"))
    if (one(S, "at", p) !== asPerson(S, p).home && prop(S, p, "alive"))
      S.ents[p].values = asPerson(S, p).values.filter((v) => v.kind !== "home");
}
