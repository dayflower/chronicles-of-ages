// Stage 4: problems. A held value is broken by a legal past change, and whoever made that change
// must measurably gain from it. When nobody would, the structure that gives a motive is synthesised.

import { and, eq, evaluate, not, rel, satisfaction } from "../core/expr.ts";
import { gain, hypothetical, transact } from "../core/physics.ts";
import type { Rng } from "../core/rng.ts";
import { calm, siteOf } from "../core/writers.ts";
import { NEEDS, SPOILS } from "../data/semantics.ts";
import type {
  ChangeKind,
  EventEntity,
  Op,
  PastChange,
  PlanStep,
  Plight,
  Principle,
  PropKey,
  Reason,
  Scalar,
  State,
  Value,
} from "../types.ts";
import { eventBeasts, makeBeast, plightReason } from "./beasts.ts";
import { type Builder, GenerationFailure } from "./builder.ts";
import {
  addBlight,
  addValue,
  deceased,
  healthy,
  suppliedBy,
} from "./structure.ts";
import {
  alive,
  asCreature,
  asFacility,
  asInfo,
  asItem,
  asPerson,
  asPhenomenon,
  asSource,
  controllerPerson,
  feels,
  findPath,
  from,
  has,
  isFree,
  isMissing,
  ofKind,
  one,
  otherEnd,
  placeOf,
  prop,
  siteOfPlace,
  to,
} from "./support.ts";

const set = (id: string, key: PropKey, value: Scalar): Op => ({
  op: "set",
  id,
  key,
  value,
});
export function getCell(b: Builder) {
  const S = b.S;
  let c = ofKind(S, "facility").find((f) => S.ents[f].cell);
  if (!c) {
    const r = b.rng("cell");
    const office = ofKind(S, "office")[0];
    const holder = office && one(S, "heldBy", office);
    c = b.add(
      "facility",
      {
        cell: true,
        tags: ["cell", "metal"],
        req: null,
        props: { working: false, broken: false, sealed: false },
      },
      "conflict",
      { constraints: ["confinement-needs-a-cell"] },
    );
    b.link(
      "at",
      c,
      holder ? siteOfPlace(S, holder) : r.pick(ofKind(S, "place")),
    );
    if (office) b.link("controlledBy", c, office);
  }
  return c;
}
function cutEdges(S: State, home: string) {
  // routes whose loss separates home from part of the map
  const out: { route: string; far: string[] }[] = [];
  for (const r of ofKind(S, "route")) {
    const e = S.ents[r];
    // A way round that nobody has found yet is no road to lose, and must stay hidden.
    if (e.props.broken || e.props.sealed || e.props.hidden) continue;
    e.props.hidden = true;
    const other = ofKind(S, "place").filter((p) => !findPath(S, p, home));
    delete e.props.hidden;
    if (other.length >= 2) out.push({ route: r, far: other });
  }
  return out;
}

// One way in which a value could have been broken. only: happens by itself, nobody would do it.
interface Violation {
  kind: ChangeKind;
  target: string;
  facility?: string;
  route?: string;
  haunt?: string;
  plight?: Plight; // the target is a beast, which is made only once the violation is tried
  strands?: string;
  natural?: boolean;
  only?: boolean;
  base?: number;
  ops: (culprit: string) => Op[];
  breaks?: ["free", string];
  who?: string;
}
interface Motive {
  value: Value;
  extraOps: Op[];
  reason: Reason;
}
// The parts of a value that a violation needs.
type HurtValue = Pick<Value, "id" | "importance" | "reasons" | "desired">;

// All ways the past could have broken a value.
function violations(b: Builder, r: Rng, p: string, v: Value) {
  const S = b.S,
    out: Violation[] = [],
    wild = b.rng("beasts", v.id);
  // A beast can be set on something, or come by itself because it lost its home or its food.
  const infest = (
    haunt: string,
    extra: Partial<Violation>,
    before: Op[] = [],
  ) => {
    if (eventBeasts(S).length) return; // one is enough for a world
    const natural = wild.pick<Plight>(["driven", "hungry"]);
    for (const plight of ["loosed", natural] as const) {
      const x: Violation = {
        kind: "infest",
        target: "",
        haunt,
        plight,
        ...(plight === "loosed" ? {} : { natural: true, only: true }),
        ...extra,
        ops: () => [
          ...before,
          { op: "link", type: "blocks", from: x.target, to: haunt },
        ],
      };
      out.push(x);
    }
  };
  const facility = (f: string) => {
    const F = asFacility(S, f);
    infest(wild.pick([f, ...to(S, "supplies", f).map((x) => x.from)]), {
      facility: f,
    });
    out.push({
      kind: "break",
      target: f,
      natural: true,
      ops: () => [set(f, "broken", true)],
    });
    out.push({
      kind: "seal",
      target: f,
      ops: (c) => [
        set(f, "sealed", true),
        { op: "move", type: "controlledBy", from: f, to: c },
      ],
    });
    for (const x of to(S, "supplies", f))
      out.push({
        kind: "cut",
        target: x.from,
        facility: f,
        ops: () => [{ op: "unlink", type: "supplies", from: x.from, to: f }],
      });
    for (const x of to(S, "staffs", f))
      if (x.from !== p)
        out.push({
          kind: "confine",
          target: x.from,
          facility: f,
          ops: () => confineOps(b, x.from),
        });
    const core = ofKind(S, "item").find((i) => asItem(S, i).of === f);
    if (core)
      out.push({
        kind: "take",
        target: core,
        facility: f,
        ops: (c) => [{ op: "move", type: "ownedBy", from: core, to: c }],
      });
    for (const x of ofKind(S, "phenomenon"))
      if (JSON.stringify(F.req).includes(`"${x}"`) && !S.ents[x].drive)
        out.push({
          kind: "surge",
          target: x,
          facility: f,
          natural: true,
          only: true,
          base: 2,
          ops: () => [],
        });
  };
  if (v.kind === "lifeline" || v.kind === "duty") facility(v.about);
  if (v.kind === "loved") {
    const q = v.about;
    const life = S.ents[q].lifeline;
    if (life) facility(life);
    out.push({
      kind: "sicken",
      target: q,
      natural: true,
      only: true,
      ops: () => [set(q, "illness", true)],
    });
    out.push({
      kind: "confine",
      target: q,
      ops: () => confineOps(b, q),
      breaks: ["free", q],
    });
  }
  if (v.kind === "relic")
    out.push({
      kind: "take",
      target: v.about,
      ops: (c) => [{ op: "move", type: "ownedBy", from: v.about, to: c }],
    });
  if (v.kind === "office")
    out.push({
      kind: "usurp",
      target: v.about,
      ops: (c) => [{ op: "move", type: "heldBy", from: v.about, to: c }],
    });
  if (v.kind === "home" && !one(S, "staffs", p)) {
    for (const x of r.shuffle(cutEdges(S, v.about)).slice(0, 2)) {
      const away: Op = { op: "move", type: "at", from: p, to: r.pick(x.far) };
      infest(x.route, { strands: p }, [away]);
      out.push({
        kind: "break",
        target: x.route,
        strands: p,
        natural: true,
        ops: () => [away, set(x.route, "broken", true)],
      });
      out.push({
        kind: "seal",
        target: x.route,
        strands: p,
        ops: (c) => [
          away,
          set(x.route, "sealed", true),
          { op: "move", type: "controlledBy", from: x.route, to: c },
        ],
      });
      const X = ofKind(S, "phenomenon").find(
        (y) => !S.ents[y].drive && !asPhenomenon(S, y).base,
      );
      if (X)
        out.push({
          kind: "surge",
          target: X,
          strands: p,
          route: x.route,
          natural: true,
          only: true,
          base: 2,
          ops: () => [
            away,
            { op: "link", type: "blocks", from: X, to: x.route },
          ],
        });
    }
  }
  return out;
}
const confineOps = (b: Builder, q: string): Op[] => {
  const c = getCell(b);
  return [
    set(c, "sealed", true),
    ...(one(b.S, "staffs", q)
      ? [{ op: "unlink" as const, type: "staffs" as const, from: q, to: "*" }]
      : []),
    { op: "move", type: "at", from: q, to: siteOfPlace(b.S, c) },
    { op: "link", type: "confinedIn", from: q, to: c },
  ];
};

export function recordPast(
  b: Builder,
  data: Partial<PastChange> &
    Pick<PastChange, "actor" | "kind" | "target" | "victim" | "reason">,
) {
  const h: PastChange = {
    id: b.id("hs"),
    order: b.def.past.length,
    causedBy: [],
    motiveIds: [],
    public: false,
    ...data,
  };
  const e = {
    id: `ev${h.id}`,
    kind: "event",
    tags: [],
    props: { happened: true },
    change: h.id,
  } as unknown as EventEntity; // events have no name
  b.apply({ op: "create", entity: e });
  b.def.past.push(h);
  return h;
}
const lovedOf = (S: State, c: string, except: string[] = []) =>
  from(S, "feels", c)
    .filter(
      (x) =>
        (x.value ?? 0) >= 45 &&
        alive(S, x.to) &&
        !isMissing(S, x.to) &&
        !except.includes(x.to),
    )
    .sort((a, z) => (z.value ?? 0) - (a.value ?? 0))[0]?.to ?? null;

// Structures that make a harmful change worthwhile for someone. Each returns { value, extraOps } or null.
type MotiveBuilder = (
  b: Builder,
  r: Rng,
  c: string,
  x: Violation,
  v: HurtValue,
  p: string,
) => Motive | null;
const MOTIVES: Record<
  "scarcity" | "containment" | "concealment" | "covet" | "vengeance",
  MotiveBuilder
> = {
  scarcity(b: Builder, r: Rng, c, x) {
    if (x.kind !== "cut" || !x.facility) return null;
    const S = b.S,
      src = asSource(S, x.target),
      broken = asFacility(S, x.facility),
      who = lovedOf(S, c) ?? c;
    const need = r.pick(
      Object.entries(NEEDS).filter(
        ([id]) =>
          id !== broken.need &&
          b.def.frame.sapients.some(
            (s) =>
              s.needs.includes(id) || b.def.frame.medium.needs.includes(id),
          ),
      ),
    );
    if (!need) return null;
    const principle = b.def.frame.principles.find(
      (y) => y.id === broken.principle,
    ) as Principle;
    const g = b.add(
      "facility",
      {
        tags: [principle.id, ...principle.tags, ...need[1].tags],
        need: need[0],
        principle: principle.id,
        props: { working: false, broken: false, sealed: false },
      },
      "conflict",
      { parents: [x.target, who], constraints: ["shared-finite-supply"] },
    );
    asFacility(S, g).req = suppliedBy(src.substance, g);
    b.link("at", g, siteOfPlace(S, who));
    b.link("controlledBy", g, c);
    S.ents[who].lifeline = g;
    b.settle();
    return {
      value: addValue(
        b,
        c,
        "rival",
        eq(g, "working", true),
        60 + r.int(30),
        [{ type: who === c ? "lifeline" : "lovedNeeds", who, need: need[0] }],
        { about: g },
      ),
      extraOps: [{ op: "link", type: "supplies", from: x.target, to: g }],
      reason: { type: "scarcity", who, facility: g },
    };
  },
  containment(b: Builder, r: Rng, c, x) {
    const S = b.S,
      site = x.haunt ?? x.target,
      kind = S.ents[site].kind;
    const f =
      kind === "facility" && !S.ents[site].cell
        ? site
        : ["cut", "infest"].includes(x.kind)
          ? (x.facility ?? null)
          : null;
    if (
      !["seal", "break", "cut", "infest"].includes(x.kind) ||
      (!f && kind !== "route")
    )
      return null;
    const req = f ? JSON.stringify(S.ents[f].req) : "";
    let X = ofKind(S, "phenomenon").find(
      (y) =>
        !S.ents[y].drive && !asPhenomenon(S, y).base && !req.includes(`"${y}"`),
    );
    if (!X) {
      const spare = b.def.frame.blights.find(
        (y) =>
          !ofKind(S, "phenomenon").some(
            (z) => asPhenomenon(S, z).blight.word === y.word,
          ),
      );
      if (!spare) return null;
      X = addBlight(b, spare, asPerson(S, c).home);
    }
    const who = lovedOf(S, c) ?? c;
    const active = f
      ? eq(f, "working", true)
      : and(
          eq(site, "sealed", false),
          eq(site, "broken", false),
          ...(x.haunt ? [eq(site, "beset", false)] : []),
        );
    let filter: string | null = null;
    if (r.chance(b.def.frame.params.spare)) {
      const principle =
        b.def.frame.principles.find(
          (p) => !f || p.id !== asFacility(S, f).principle,
        ) ?? b.def.frame.principles[0];
      filter = b.add(
        "facility",
        {
          tags: [principle.id, ...principle.tags, "ward"],
          ward: X,
          need: null,
          principle: principle.id,
          req: null,
          props: { working: false, broken: true, sealed: false },
        },
        "conflict",
        { parents: [X], constraints: ["alternative-containment"] },
      );
      b.link("at", filter, r.pick(ofKind(S, "place")));
    }
    const threat = asPhenomenon(S, X);
    threat.drive = filter ? and(active, eq(filter, "working", false)) : active;
    threat.fedBy = f ?? site;
    threat.ails = true;
    b.apply({ op: "move", type: "at", from: X, to: siteOfPlace(S, who) });
    b.settle();
    return {
      value: addValue(
        b,
        c,
        "calm",
        calm(X),
        60 + r.int(35),
        [{ type: "threat", who, by: X }],
        { about: X },
      ),
      extraOps: [],
      reason: { type: "containment", who, phenomenon: X, filter },
    };
  },
  concealment(b: Builder, r: Rng, c, x) {
    if (!["confine", "take", "seal", "infest"].includes(x.kind)) return null;
    const S = b.S;
    const site = x.haunt ?? x.target;
    const victimOf = r.pick(
      ofKind(S, "person").filter((q) => q !== c && alive(S, q)),
    );
    let deed: PastChange;
    if (r.chance(0.5))
      deed = recordPast(b, {
        actor: c,
        kind: "slay",
        target: deceased(b, r, victimOf),
        victim: victimOf,
        reason: { type: r.pick(["quarrel", "accident", "greed"]) },
      });
    else {
      const i = b.add(
        "item",
        {
          role: "spoil",
          tags: ["relic"],
          noun: r.pick(SPOILS),
          worth: 15,
          props: {},
        },
        "past",
        { parents: [victimOf] },
      );
      b.link("ownedBy", i, c);
      deed = recordPast(b, {
        actor: c,
        kind: "take",
        target: i,
        victim: victimOf,
        reason: { type: r.pick(["greed", "debt"]) },
      });
    }
    const info = b.add(
      "info",
      {
        tags: ["secret"],
        fact: "deed",
        change: deed.id,
        disgraces: c,
        by: c,
        props: { discovered: false, public: false, evidence: false },
      },
      "past",
      { parents: [c] },
    );
    b.link("knows", c, info);
    const kept =
      x.kind === "confine"
        ? rel("confinedIn", x.target)
        : x.kind === "take"
          ? rel("ownedBy", x.target, c)
          : eq(site, x.haunt ? "beset" : "sealed", true);
    if (x.kind === "confine") b.link("knows", x.target, info);
    else S.ents[site].hides = info;
    return {
      value: addValue(
        b,
        c,
        "secret",
        and(eq(info, "public", false), kept),
        65 + r.int(30),
        [{ type: "secret", info }],
        { about: info },
      ),
      extraOps: [],
      reason: { type: "concealment", info, site, deed: deed.id },
    };
  },
  covet(b, _r, c, x) {
    if (!["take", "usurp"].includes(x.kind)) return null;
    const d = asPerson(b.S, c).drives,
      type = x.kind === "usurp" ? "heldBy" : "ownedBy";
    const why =
      d.profit > d.pride ? "greed" : x.kind === "usurp" ? "reform" : "claim";
    return {
      value: addValue(
        b,
        c,
        "claim",
        rel(type, x.target, c),
        40 + Math.max(d.pride, d.profit) * 45,
        [{ type: why }],
        { about: x.target },
      ),
      extraOps: [],
      reason: { type: why },
    };
  },
  vengeance(b: Builder, r: Rng, c, x, _v, p) {
    const S = b.S,
      site = x.haunt ?? x.target;
    const blamed =
      x.kind === "confine"
        ? x.target
        : x.kind === "usurp" || x.kind === "take"
          ? p
          : (controllerPerson(S, x.facility ?? site) ??
            (r.chance(0.5) ? p : null));
    if (!blamed || blamed === c || S.ents[blamed].historic) return null;
    const k = deceased(b, r, c);
    const f = x.facility ?? (S.ents[site].kind === "facility" ? site : null);
    const deed = recordPast(b, {
      actor: blamed,
      kind: "slay",
      target: k,
      victim: c,
      facility: f && !S.ents[f].cell ? f : null,
      reason: { type: "accident" },
    });
    const info = b.add(
      "info",
      {
        tags: ["secret"],
        fact: "deed",
        change: deed.id,
        disgraces: null,
        props: { discovered: false, public: false, evidence: false },
      },
      "past",
      { parents: [blamed, c] },
    );
    b.link("knows", c, info);
    b.link("knows", blamed, info);
    b.link("feels", c, blamed, -60 - r.int(30));
    const desired =
      x.kind === "confine"
        ? rel("confinedIn", x.target)
        : x.kind === "usurp"
          ? not(rel("heldBy", x.target, p))
          : x.kind === "take"
            ? not(rel("ownedBy", x.target, p))
            : S.ents[site].kind === "route"
              ? eq(
                  site,
                  x.haunt ? "beset" : x.kind === "seal" ? "sealed" : "broken",
                  true,
                )
              : eq(f ?? site, "working", false);
    return {
      value: addValue(
        b,
        c,
        "grudge",
        desired,
        50 + r.int(40),
        [{ type: "grief", who: k, by: blamed }],
        { about: site },
      ),
      extraOps: [],
      reason: { type: "vengeance", who: k, by: blamed, deed: deed.id },
    };
  },
};

// The unmet value that a change brings closest to fulfilment.
function furthered(b: Builder, c: string, ops: Op[]) {
  const S = b.S,
    open = asPerson(S, c).values.filter((w) => !evaluate(S, w.desired)),
    degrees = () => open.map((w) => satisfaction(S, w.desired) * w.importance),
    before = degrees(),
    after = hypothetical(S, b.def, ops, degrees) ?? before;
  return open
    .map((w, i) => ({ w, by: after[i] - before[i] }))
    .filter((x) => x.by > 0)
    .sort((x, y) => y.by - x.by)[0]?.w;
}

function commit(
  b: Builder,
  p: string,
  v: HurtValue,
  x: Violation,
  c: string | null,
  motive: Motive | null,
) {
  const S = b.S;
  if (x.base) asPhenomenon(S, x.target).base = x.base;
  if (x.plight === "loosed" && c) asCreature(S, x.target).cause = c;
  const ops = [
    ...x.ops(c ?? ""), // violations without a culprit never use the argument
    ...(motive?.extraOps ?? []),
  ];
  if (c && motive?.value && !((gain(S, b.def, c, ops) ?? 0) > 4)) return null;
  if (!transact(S, b.def, ops).ok) return null;
  const broken = x.breaks
    ? Boolean(one(S, "confinedIn", x.target))
    : !evaluate(S, v.desired);
  if (!broken) return null;
  if (x.breaks)
    addValue(
      b,
      p,
      "free",
      and(eq(x.target, "alive", true), not(rel("confinedIn", x.target))),
      v.importance,
      v.reasons,
      { about: x.target },
    );
  const official =
    c &&
    ["seal", "cut", "confine"].includes(x.kind) &&
    ofKind(S, "office").some((o) => one(S, "heldBy", o) === c);
  const h = recordPast(b, {
    actor: c,
    kind:
      x.kind === "cut" && motive?.reason?.type === "scarcity"
        ? "divert"
        : x.kind,
    target: x.target,
    facility: x.facility ?? null,
    gainer:
      motive?.reason.type === "scarcity"
        ? (motive.reason.facility ?? null)
        : null,
    route: x.route ?? null,
    haunt: x.haunt ?? null,
    strands: x.strands ?? null,
    victim: p,
    ops,
    valueId: v.id,
    motiveIds: motive?.value ? [motive.value.id] : [],
    reason:
      motive?.reason ??
      (x.plight ? plightReason(S, x.target) : { type: "nature" }),
    public: Boolean(official) || !c,
    causedBy: motive?.reason?.deed ? [motive.reason.deed] : [],
  });
  if (c) {
    const T = S.ents[x.target],
      site = T.kind === "route" ? T.a : placeOf(S, x.target);
    if (
      site &&
      isFree(S, c) &&
      !one(S, "staffs", c) &&
      b.rng("guard", h.id).chance(0.85)
    )
      b.apply({ op: "move", type: "at", from: c, to: site });
    b.settle();
    if (evaluate(S, v.desired) && !x.breaks) return null;
  }
  return h;
}

export function buildProblems(b: Builder) {
  const r = b.rng("problems"),
    { params } = b.def.frame;
  const touched = new Set<string>(),
    used = new Set<string>(),
    kinds = new Set<string>();
  let made = 0;
  for (let n = 0; n < params.problems * 8 && made < params.problems; n++) {
    const S = b.S;
    const options = ofKind(S, "person")
      .filter((p) => alive(S, p))
      .flatMap((p) =>
        asPerson(S, p)
          .values.filter(
            (v) =>
              !used.has(v.id) &&
              v.importance >= 25 &&
              evaluate(S, v.desired) &&
              !["rival", "calm", "secret", "claim", "grudge"].includes(v.kind),
          )
          .map((v) => ({ p, v })),
      );
    if (!options.length) break;
    // Most people love somebody, which leads to captivity or illness, so numerous kinds count for less each.
    const alike = (kind: Value["kind"]) =>
      options.filter((x) => x.v.kind === kind).length;
    const { p, v } = r.weighted(
      options,
      ({ p: q, v: w }) =>
        (w.importance / alike(w.kind)) *
        (touched.has(q) || touched.has(w.about)
          ? 1 + 3 * params.relatedness
          : 1) *
        (kinds.has(w.kind) ? 0.25 : 1),
    );
    used.add(v.id);
    const done = r
      .shuffle(violations(b, r, p, v))
      .sort((x, y) => Number(x.kind === "sicken") - Number(y.kind === "sicken"))
      .some((x) =>
        b.trial(() => {
          if (!made && x.only) return null; // the first problem always involves somebody's decision
          if (kinds.has(x.kind) && r.chance(0.6)) return null;
          if (x.plight && x.haunt) {
            const beast = makeBeast(
              b,
              b.rng("beasts", x.haunt, n),
              x.plight,
              siteOf(b.S, x.haunt) as string,
              x.facility,
            );
            if (!beast) return null;
            x.target = beast;
          }
          const pool = ofKind(b.S, "person").filter(
            (c) =>
              c !== p &&
              c !== x.target &&
              isFree(b.S, c) &&
              feels(b.S, c, p) < 60,
          );
          let h: PastChange | null = null;
          if (!x.only) {
            // Somebody may already gain from this change without any new structure.
            const ready = pool
              .map((c) => ({ c, g: gain(b.S, b.def, c, x.ops(c)) ?? 0 }))
              .filter((y) => y.g > 6)
              .sort((a, z) => z.g - a.g)[0];
            if (ready && !kinds.has("ready")) {
              const own = furthered(b, ready.c, x.ops(ready.c));
              if (own) {
                h = commit(b, p, v, x, ready.c, {
                  value: own,
                  extraOps: [],
                  reason: { type: "interest", value: own.id },
                });
                if (h) kinds.add("ready");
              }
            }
            for (const m of h
              ? []
              : r.shuffle(Object.keys(MOTIVES) as (keyof typeof MOTIVES)[])) {
              if (kinds.has(m) && r.chance(0.7)) continue;
              h = b.trial(() => {
                const c = r.weighted(
                  pool,
                  (q) =>
                    (touched.has(q) ? 1 + params.relatedness : 1) *
                    (0.3 +
                      asPerson(b.S, q).drives.aggression +
                      asPerson(b.S, q).drives.pride),
                );
                if (!c) return null;
                const motive = MOTIVES[m](b, r, c, x, v, p);
                return motive && commit(b, p, v, x, c, motive);
              });
              if (h) {
                kinds.add(m);
                break;
              }
            }
          }
          if (!h && x.natural && made) h = commit(b, p, v, x, null, null);
          if (!h) return null;
          kinds.add(x.kind);
          kinds.add(v.kind);
          for (const id of [
            p,
            x.target,
            x.facility,
            x.haunt,
            h.actor,
            h.reason.who,
            h.reason.facility,
            h.reason.phenomenon,
          ])
            if (id) touched.add(id);
          return h;
        }),
      );
    if (done) made++;
  }
  if (made < 2)
    throw new GenerationFailure(
      "conflict",
      "fewer than two causally grounded problems",
    );
}
// Obstacles on the way to a remedy: whoever or whatever would solve the matter is itself out of reach.
export function obstructRemedy(
  b: Builder,
  r: Rng,
  hero: string,
  value: Value,
  plan: PlanStep[],
) {
  const S = b.S,
    options: Violation[] = [];
  const siteFrom = siteOfPlace(S, hero);
  for (const s of plan) {
    const provider =
      s.who && s.who !== hero
        ? s.who
        : s.kind === "staff" && S.ents[s.target]
          ? s.target
          : null;
    if (provider && isFree(S, provider))
      options.push({
        kind: "confine",
        target: provider,
        ops: () => confineOps(b, provider),
        breaks: ["free", provider],
        who: provider,
      });
    const { via } = s;
    if (via && S.ents[via]?.kind === "item")
      options.push({
        kind: "take",
        target: via,
        ops: (c) => [{ op: "move", type: "ownedBy", from: via, to: c }],
      });
    const witness =
      s.kind === "learn"
        ? to(S, "knows", s.target).find(
            (y) =>
              alive(S, y.from) &&
              !isMissing(S, y.from) &&
              asInfo(S, s.target).disgraces !== y.from,
          )?.from
        : null;
    const site = witness
      ? siteOfPlace(S, witness)
      : provider
        ? siteOfPlace(S, provider)
        : via && S.ents[via]
          ? siteOfPlace(S, via)
          : siteOfPlace(S, s.target);
    if (site && S.ents[site]?.kind === "place")
      for (const x of cutEdges(S, site))
        if (x.far.includes(siteFrom)) {
          options.push(
            {
              kind: "break",
              target: x.route,
              natural: true,
              ops: () => [set(x.route, "broken", true)],
            },
            {
              kind: "seal",
              target: x.route,
              ops: (c) => [
                set(x.route, "sealed", true),
                { op: "move", type: "controlledBy", from: x.route, to: c },
              ],
            },
          );
          const X = ofKind(S, "phenomenon").find(
            (y) => !S.ents[y].drive && !asPhenomenon(S, y).base,
          );
          if (X)
            options.push({
              kind: "surge",
              target: X,
              route: x.route,
              natural: true,
              only: true,
              base: 2,
              ops: () => [{ op: "link", type: "blocks", from: X, to: x.route }],
            });
        }
  }
  const spent = b.def.past.map((h) => `${h.kind}|${h.target}`);
  const seen = (kind: ChangeKind) =>
    b.def.past.filter((h) => h.kind === kind).length;
  // Taking somebody captive is the last resort, after closed roads and taken items.
  const order = (x: Violation) =>
    x.kind === "confine" ? Number.POSITIVE_INFINITY : seen(x.kind);
  for (const x of r
    .shuffle(options)
    .sort((a, z) => (order(a) < order(z) ? -1 : Number(order(a) > order(z))))) {
    if (x.kind === "confine" && seen("confine")) continue; // one captive is enough for a world
    if (spent.includes(`${x.kind}|${x.target}`)) continue;
    const ok = b.trial(() => {
      const pool = ofKind(b.S, "person").filter(
        (c) =>
          c !== hero &&
          c !== x.target &&
          isFree(b.S, c) &&
          !plan.some((s) => s.who === c),
      );
      const victim = x.who ?? hero,
        v: HurtValue = x.who
          ? {
              id: value.id,
              importance: 60,
              reasons: [{ type: "freedom" }],
              desired: value.desired,
            }
          : value;
      if (!x.only && pool.length)
        for (const m of r.shuffle(
          Object.keys(MOTIVES) as (keyof typeof MOTIVES)[],
        )) {
          const h = b.trial(() => {
            const c = r.pick(pool),
              motive = MOTIVES[m](b, r, c, x, v, victim);
            return motive && commit(b, victim, v, x, c, motive);
          });
          if (h) return h;
        }
      return x.natural ? commit(b, victim, v, x, null, null) : null;
    });
    if (ok) return ok;
  }
  return null;
}
export { has, healthy, otherEnd, prop };
