// Stage 5-6: make every ending attainable in principle, then bind the hero, knowledge and growth.

import { eq, evaluate } from "../core/expr.ts";
import { motiveOf } from "../core/guilt.ts";
import { gain } from "../core/physics.ts";
import { newBudget, solve } from "../core/regress.ts";
import type { Rng } from "../core/rng.ts";
import { capHolders, siteOf } from "../core/writers.ts";
import {
  GEAR,
  GEAR_MIX,
  GOODS,
  PRINCIPLES,
  SKILL_ARTS,
} from "../data/semantics.ts";
import { bestReaction } from "../simulation/reactions.ts";
import type {
  Cap,
  ChangeKind,
  Ending,
  ItemRole,
  Lean,
  Lesson,
  Op,
  PastChange,
  State,
  Value,
} from "../types.ts";
import { eventBeasts } from "./beasts.ts";
import { type Builder, GenerationFailure } from "./builder.ts";
import { obstructRemedy } from "./conflict.ts";
import { checkEnding, endingCandidates, unmet } from "./endings.ts";
import { addPerson, addValue } from "./structure.ts";
import {
  alive,
  asFacility,
  asInfo,
  asItem,
  asPerson,
  asRoute,
  controllerPerson,
  ent,
  feels,
  findPath,
  from,
  isFree,
  isMissing,
  ofKind,
  one,
  prop,
  siteOfPlace,
  to,
} from "./support.ts";
import { appeal, causeInfo, soughtBy } from "./wishes.ts";

const reachableFrom = (S: State, start: string) =>
  ofKind(S, "place").filter((p) => {
    const x = findPath(S, start, p);
    return x && !x.blocked.length;
  });

const hops = (S: State, hero: string, p: string) =>
  findPath(S, siteOfPlace(S, hero), p)?.routes.length ?? 1;
export function chooseHero(b: Builder) {
  const S = b.S,
    r = b.rng("hero");
  const guilty = new Set([
    ...b.def.past.map((h) => h.actor),
    // Nor whoever somebody missing is running from.
    ...ofKind(S, "person").map((p) => asPerson(S, p).absence?.foe),
  ]);
  const scored = ofKind(S, "person")
    .filter((p) => isFree(S, p) && !S.ents[p].historic && !guilty.has(p))
    .map((p) => {
      const wants = unmet(S, p).filter((v) => v.importance >= 25);
      const near = reachableFrom(S, siteOfPlace(S, p)).length;
      const ties = b.def.past.filter(
        (h) =>
          h.victim === p ||
          (h.actor && Math.abs(feels(S, p, h.actor)) >= 30) ||
          (h.victim && feels(S, p, h.victim) >= 45),
      ).length;
      return {
        p,
        s:
          wants.length && near >= 3
            ? wants.reduce((n, v) => n + appeal(v), 0) / 40 +
              ties -
              (one(S, "staffs", p) ? 1 : 0) -
              (Object.values(S.rels).some(
                (x) => x.type === "heldBy" && x.to === p,
              )
                ? 1
                : 0)
            : 0,
      };
    })
    .filter((x) => x.s > 0);
  if (!scored.length)
    throw new GenerationFailure(
      "hero",
      "nobody has both a reason and room to act",
    );
  const hero = r.weighted(scored, (x) => x.s * x.s).p,
    e = asPerson(S, hero);
  e.protagonist = true;
  const f = one(S, "staffs", hero);
  if (f) {
    // the hero leaves the post; somebody qualified must replace them
    const site = siteOfPlace(S, f);
    b.apply({ op: "unlink", type: "staffs", from: hero, to: f });
    const next = addPerson(
      b,
      r,
      { role: "staff", home: site, skills: [asFacility(S, f).principle] },
      { roles: ["replacement"], parents: [hero] },
    );
    b.link("at", next, site);
    b.link("staffs", next, f);
    if (one(S, "controlledBy", f) === hero)
      b.apply({ op: "move", type: "controlledBy", from: f, to: next });
  }
  for (const v of e.values) if (v.kind === "duty") v.kind = "devotion";
  b.settle();
  b.def.hero = hero;
  return hero;
}

function placeHelper(
  b: Builder,
  r: Rng,
  need: { cap: string; target: string; ops: Op[] },
  index: number,
) {
  const S = b.S,
    T = S.ents[need.target];
  const sealed = need.cap === "unseal";
  const lock = sealed ? `lock:${need.target}` : null;
  if (lock && !T.tags.includes(lock)) T.tags.push(lock);
  if (
    T.kind !== "facility" &&
    T.kind !== "source" &&
    T.kind !== "route" &&
    T.kind !== "phenomenon" &&
    T.kind !== "person"
  )
    return false;
  const filter: Cap["filter"] = lock
    ? { tag: lock }
    : T.kind === "facility"
      ? { tag: T.cell ? "cell" : T.principle }
      : T.kind === "route"
        ? { tag: T.tags[0] }
        : T.kind === "person"
          ? { kind: ["person"] }
          : {
              tag:
                T.kind === "source"
                  ? T.substance
                  : T.tags.find((t) => t !== "blight"),
            };
  const cap = { op: need.cap, filter };
  const hero = b.def.hero,
    near = reachableFrom(S, siteOfPlace(S, hero));
  const suitable = ofKind(S, "person").filter(
    (p) =>
      alive(S, p) &&
      !isMissing(S, p) &&
      p !== hero &&
      p !== need.target &&
      !b.def.past.some((h) => h.actor === p && h.target === need.target),
  );
  const asItem = sealed || r.chance(0.5);
  if (!asItem) {
    // The holder must have had a reason not to act already: no stake, or no way to get there.
    const pool = suitable.filter((p) => {
      const g = gain(S, b.def, p, need.ops) ?? 0;
      return g <= 4 || !isFree(S, p);
    });
    const p = pool.length
      ? r.weighted(
          pool,
          (q) =>
            (({
              mender: 4,
              healer: need.cap === "heal" ? 9 : 1,
              teacher: 3,
              scholar: 2,
            })[asPerson(S, q).role] ?? 1) *
            (near.includes(siteOfPlace(S, q))
              ? 1 + hops(S, hero, siteOfPlace(S, q))
              : 2),
        )
      : null;
    if (p) {
      asPerson(S, p).caps.push({ ...cap, sourceId: p });
      return true;
    }
  }
  const owners = suitable.filter(
    (p) => (gain(S, b.def, p, need.ops) ?? 0) <= 4,
  );
  const sealer = sealed && controllerPerson(S, need.target);
  const i = b.add(
    "item",
    {
      role: sealed ? "key" : "tool",
      of: need.target,
      tags: [
        sealed ? "key" : "tool",
        ...T.tags.filter((t) => !t.startsWith("lock:")).slice(0, 2),
      ],
      worth: 25,
      caps: [cap],
      battle: !sealed && r.chance(0.6),
      props: {},
    },
    "solution",
    { parents: [need.target], constraints: [`enables:${need.cap}`] },
  );
  const holder =
    sealed && sealer && index === 0 && sealer !== hero
      ? sealer
      : owners.length && r.chance(0.65)
        ? r.pick(owners)
        : null;
  if (holder) b.link("ownedBy", i, holder);
  else
    b.link(
      "at",
      i,
      r.weighted(
        near.length ? near : ofKind(S, "place"),
        (p) => hops(S, hero, p) ** 2,
      ),
    );
  return true;
}

// Works backwards from the shortest remedy until reaching the main goal takes a real journey.
export function deepen(b: Builder) {
  const r = b.rng("deepen"),
    hero = b.def.hero,
    want = b.def.frame.params.depth + 3;
  for (let i = 0; i < 5; i++) {
    const main = b.def.endings.find((e) => e.type === "own") as Ending;
    const plan = [...main.plans].sort((x, y) => x.length - y.length)[0];
    if (plan.length >= want) break;
    const value = asPerson(b.S, hero).values.find(
      (v) => v.id === main.goals[0].valueId,
    ) as Value;
    const near = reachableFrom(b.S, siteOfPlace(b.S, hero)).length;
    const ok = b.trial(() => {
      if (!obstructRemedy(b, r, hero, value, plan)) return null;
      if (
        !isFree(b.S, hero) ||
        reachableFrom(b.S, siteOfPlace(b.S, hero)).length < Math.min(3, near)
      )
        return null;
      ensureEndings(b, i + 1);
      offerMercy(b, i + 1);
      return b.def.endings.some(
        (e) => e.type === "own" && e.goals[0].valueId === value.id,
      );
    });
    if (!ok) b.notes.push({ stage: "deepen", rejected: i });
  }
}

const REMEDY: Partial<Record<ChangeKind, string>> = {
  break: "mend",
  seal: "unseal",
  sicken: "heal",
  surge: "quell",
};
export function ensureEndings(b: Builder, pass = 0) {
  const r = b.rng("solution", "", pass),
    S = b.S,
    { params } = b.def.frame;
  const budget = newBudget();
  budget.nodes = 2000;
  const kept: Omit<Ending, "id">[] = [];
  for (const e of endingCandidates(S, b.def, b.def.hero)) {
    if (kept.length >= 5) break;
    let res = checkEnding(S, b.def, e, budget);
    for (let fix = 0; fix < 3 && !res.ok && res.missing.length; fix++) {
      // local repair, at most three times
      for (const m of res.missing)
        placeHelper(b, r, { ...m, ops: opsFor(m) }, 0);
      res = checkEnding(S, b.def, e, budget);
    }
    if (
      res.ok &&
      !["own", "whole"].includes(e.type) &&
      Math.min(...res.plans.map((p) => p.length)) < 2
    ) {
      b.notes.push({ stage: "endings", rejected: `${e.type}: trivial` });
      continue;
    }
    if (!res.ok) {
      b.notes.push({ stage: "endings", rejected: e.type, budget: budget.used });
      continue;
    }
    // discovery() and buildCandidate() add the two remaining fields.
    kept.push({
      ...e,
      plans: res.plans.map((p) =>
        p.map(({ kind, target, who, via }) => ({ kind, target, who, via })),
      ),
      missing: res.missing,
    } as Omit<Ending, "id">);
    // Offer a second route through some obstacles by adding a different provider.
    for (const m of res.missing)
      if (r.chance(params.spare))
        placeHelper(b, r, { ...m, ops: opsFor(m) }, 1);
  }
  if (!kept.some((e) => e.type === "own" || e.type === "whole"))
    throw new GenerationFailure(
      "endings",
      budget.exhausted
        ? "search budget exhausted"
        : "no attainable ending for the hero",
    );
  // Every sealed or broken thing in the past should have at least one remedy somewhere.
  for (const h of b.def.past)
    if (h.valueId) {
      const op = REMEDY[h.kind];
      const target =
        h.kind === "confine" ? one(S, "confinedIn", h.target) : h.target;
      if (
        (op || h.kind === "confine") &&
        target &&
        !capHolders(S, op ?? "unseal", target).some((x) => !x.cap.natural) &&
        r.chance(params.spare)
      )
        placeHelper(
          b,
          r,
          {
            cap: op ?? "unseal",
            target,
            ops: opsFor({ cap: op ?? "unseal", target }),
          },
          1,
        );
    }
  b.def.searchNodes = (b.def.searchNodes ?? 0) + budget.used;
  b.def.endings = kept.map((e, i) => ({ id: `en${i + 1}`, ...e }));
  return kept;
}
// Every beast can also be made to leave without a fight, whether or not anybody wishes it.
export function offerMercy(b: Builder, pass = 0) {
  const r = b.rng("mercy", "", pass);
  for (const c of eventBeasts(b.S)) {
    const attempt = () => {
      const budget = newBudget(),
        res = solve(b.S, b.def, eq(c, "left", true), budget);
      b.def.searchNodes = (b.def.searchNodes ?? 0) + budget.used;
      return res;
    };
    let res = attempt();
    for (let fix = 0; fix < 3 && !res.ok && res.missing.length; fix++) {
      for (const m of res.missing)
        placeHelper(b, r, { ...m, ops: opsFor(m) }, 0);
      res = attempt();
    }
    if (!res.ok)
      throw new GenerationFailure("endings", "a beast that can only be fought");
  }
}
const opsFor = ({ cap, target }: { cap: string; target: string }): Op[] =>
  (
    ({
      mend: [{ op: "set", id: target, key: "broken", value: false }],
      unseal: [{ op: "set", id: target, key: "sealed", value: false }],
      heal: [{ op: "set", id: target, key: "treated", value: true }],
      quell: [{ op: "set", id: target, key: "quelled", value: true }],
      amplify: [{ op: "add", id: target, key: "capacity", delta: 1 }],
    }) as Record<string, Op[]>
  )[cap] ?? [];

// Who knows what, and where traces remain. A secret is never its own only source.
export function placeKnowledge(b: Builder) {
  const S = b.S,
    r = b.rng("knowledge"),
    hero = b.def.hero,
    sought = new Set(soughtBy(S, hero)); // placeWitnesses has decided who knows these
  const near = reachableFrom(S, siteOfPlace(S, hero));
  const others = ofKind(S, "person").filter(
    (p) => alive(S, p) && !isMissing(S, p) && p !== hero,
  );
  const spread = (info: string, avoid: string[], preferred: string[] = []) => {
    const pool = others.filter((p) => !avoid.includes(p));
    const first = preferred.find(
      (p) => pool.includes(p) && near.includes(siteOfPlace(S, p)),
    );
    const list = [
      first,
      ...r.sample(
        pool.filter((p) => near.includes(siteOfPlace(S, p))),
        1,
      ),
      ...r.sample(pool, 1),
    ].filter((p) => p !== undefined);
    for (const p of new Set(list.slice(0, 2))) b.link("knows", p, info);
  };
  for (const h of b.def.past.filter((x) => x.valueId)) {
    const targetSite = siteOf(S, h.haunt ?? h.route ?? h.target);
    if (h.actor) {
      const cause = causeInfo(b, h) as string;
      if (!h.public && !sought.has(cause)) {
        // Whoever blames the wrong person does not know better.
        const misled = others.filter(
          (p) => asPerson(S, p).suspects?.info === cause,
        );
        spread(cause, [h.actor, ...misled], [h.victim]);
        // The marks of whoever let a beast loose stay at its lair.
        if (targetSite && r.chance(0.7) && !asInfo(S, cause).beast)
          b.link("at", cause, targetSite);
      }
      if (motiveOf(S, cause)) continue; // placeMotives has decided who knows it
      const motive = b.add(
        "info",
        {
          tags: ["motive"],
          fact: "motive",
          change: h.id,
          by: h.actor,
          props: { discovered: false, public: false, evidence: false },
        },
        "knowledge",
        { parents: [h.actor] },
      );
      b.link("knows", h.actor, motive);
      spread(
        motive,
        [h.actor],
        from(S, "kin", h.actor).map((x) => x.to),
      );
      if (r.chance(0.4)) b.link("at", motive, asPerson(S, h.actor).home);
    } else {
      b.add(
        "info",
        {
          tags: ["cause"],
          fact: "cause",
          change: h.id,
          disgraces: null,
          props: { discovered: true, public: true, evidence: false },
        },
        "knowledge",
      );
    }
  }
  for (const n of ofKind(S, "info"))
    if (asInfo(S, n).fact === "deed") {
      const h = b.def.past.find(
        (x) => x.id === asInfo(S, n).change,
      ) as PastChange;
      const asking = others.filter((p) =>
        asPerson(S, p).values.some((v) => v.kind === "truth" && v.about === n),
      );
      if (!sought.has(n)) spread(n, [h.actor as string, ...asking]);
      const hidden = Object.values(S.ents).find((e) => e.hides === n);
      if (hidden && hidden.kind !== "item")
        b.link("at", n, siteOf(S, hidden.id) as string);
    }
  const knowable: { holder: string; keeper: string[]; cap: Cap }[] = [];
  for (const p of ofKind(S, "person"))
    for (const c of asPerson(S, p).caps)
      if (p !== hero && alive(S, p))
        knowable.push({ holder: p, keeper: [p], cap: c });
  for (const i of ofKind(S, "item"))
    for (const c of S.ents[i].caps ?? [])
      knowable.push({ holder: i, keeper: [], cap: c });
  for (const k of knowable) {
    const n = b.add(
      "info",
      {
        tags: ["lead"],
        fact: "means",
        holder: k.holder,
        cap: k.cap,
        props: { discovered: false, public: false, evidence: false },
      },
      "knowledge",
    );
    spread(n, k.keeper);
  }
  for (const x of ofKind(S, "route"))
    if (S.ents[x].props.hidden) {
      const n = b.add(
        "info",
        {
          tags: ["lead"],
          fact: "route",
          route: x,
          props: { discovered: false, public: false, evidence: false },
        },
        "knowledge",
      );
      spread(n, []);
      b.link("at", n, asRoute(S, x).a);
    }
  for (const l of b.def.laws) {
    const known = r.chance(0.5);
    const n = b.add(
      "info",
      {
        tags: ["law"],
        fact: "law",
        law: l.id,
        props: { discovered: known, public: known, evidence: false },
      },
      "knowledge",
    );
    if (!known) spread(n, []);
  }
}

export function addBypass(b: Builder) {
  // an undiscovered way round some closed routes, found by exploration
  const S = b.S,
    r = b.rng("bypass");
  for (const x of ofKind(S, "route")) {
    const e = asRoute(S, x);
    if (
      !(e.props.broken || e.props.sealed || to(S, "blocks", x).length) ||
      !r.chance(b.def.frame.params.spare * 0.7)
    )
      continue;
    const id = b.add(
      "route",
      {
        a: e.a,
        b: e.b,
        oneway: r.chance(0.2),
        span: false,
        bypass: x,
        tags: ["terrain"],
        props: {
          broken: false,
          sealed: false,
          hidden: true,
          danger: 2 + r.int(2),
        },
      },
      "map",
      { parents: [x], constraints: ["alternative-route"] },
    );
    b.def.origins[S.ents[id].originId as string].roleIds.push("bypass");
  }
}

export function addGrowth(b: Builder) {
  const S = b.S,
    r = b.rng("growth"),
    hero = b.def.hero,
    { principles, tags } = b.def.frame;
  const near = reachableFrom(S, siteOfPlace(S, hero));
  const folk = ofKind(S, "person").filter((p) => p !== hero && isFree(S, p));
  const close = folk.filter((p) => near.includes(siteOfPlace(S, p)));
  if (!close.length)
    throw new GenerationFailure("growth", "nobody within reach at the start");
  const hosts = () =>
    r.chance(0.35)
      ? ofKind(S, "facility").filter(
          (f) =>
            !S.ents[f].cell &&
            prop(S, f, "working") &&
            near.includes(siteOfPlace(S, f)),
        )
      : [];
  for (const service of ["hone", "relinquish", "hone"] as const) {
    const f = hosts();
    const host = f.length
      ? r.pick(f)
      : r.pick(service === "relinquish" ? close : folk);
    const offered = S.ents[host].services ?? [];
    if (!offered.includes(service)) offered.push(service);
    S.ents[host].services = offered;
  }
  const e = asPerson(S, hero);
  if (!e.skills.length || r.chance(0.5))
    e.skills = [...new Set([...e.skills, r.pick(principles).id])];
  const arts = SKILL_ARTS.filter((a) => a.tags.some((t) => tags.includes(t)));
  const pool = arts.length ? arts : SKILL_ARTS;
  e.arts = [r.pick(pool).op];
  const lessons = r
    .shuffle<Lesson>([
      ...principles.map((p) => ({ principle: p.id })),
      ...SKILL_ARTS.map((a) => ({ art: a.op })),
    ])
    .filter((l) => !l.art || !e.arts.includes(l.art));
  for (const [i, l] of lessons.slice(0, r.range(2, 4)).entries()) {
    const adepts = folk.filter(
      (p) => l.principle && asPerson(S, p).skills.includes(l.principle),
    );
    const t = i === 0 ? r.pick(close) : r.pick(adepts.length ? adepts : folk);
    S.ents[t].teaches ??= l;
  }
  const words = r.shuffle(GEAR);
  const gear = r.shuffle(
    (Object.keys(GEAR_MIX) as Lean[]).flatMap((lean) =>
      words.filter((g) => g.lean === lean).slice(0, GEAR_MIX[lean]),
    ),
  );
  const start = gear.splice(
    gear.findIndex((g) => g.lean === "damage"),
    1,
  )[0];
  const add = (
    g: { word: string; tags: string[]; lean?: Lean },
    role: ItemRole = "gear",
  ) =>
    b.add(
      "item",
      {
        role,
        noun: g.word,
        lean: g.lean,
        battle: role === "gear",
        tags: [role, ...g.tags],
        worth: role === "gear" ? 20 + r.int(4) * 5 : 8 + r.int(3) * 4,
        props: {},
      },
      "economy",
    );
  b.link("ownedBy", add(start), hero);
  for (const g of gear.slice(0, r.range(5, 7))) {
    const i = add(g);
    if (r.chance(0.6))
      b.link(
        "ownedBy",
        i,
        r.weighted(folk, (p) => (asPerson(S, p).role === "trader" ? 4 : 1)),
      );
    else b.link("at", i, r.pick(ofKind(S, "place")));
  }
  for (const g of r.sample(GOODS, r.range(5, 7))) {
    const i = add(g, "goods");
    const n = r.next();
    if (n < 0.3) b.link("ownedBy", i, hero);
    else if (n < 0.65) b.link("ownedBy", i, r.pick(folk));
    else b.link("at", i, r.pick(near));
  }
  if (b.def.frame.coin) {
    S.ents[hero].props.coin = 15 + r.int(4) * 5;
    fundTraders(b, folk);
  }
  asPerson(S, hero).capsBase = [];
}

// One loose find may be missed by somebody, so that picking it up is a choice between use and trust.
// Keys, tools and parts are left out: they can be needed to reach an ending.
// Runs after creatures have taken their loot, which must not include what somebody misses.
export function loseItem(b: Builder) {
  const S = b.S,
    r = b.rng("lost"),
    hero = b.def.hero,
    near = reachableFrom(S, siteOfPlace(S, hero)),
    folk = ofKind(S, "person").filter(
      (p) => p !== hero && isFree(S, p) && near.includes(siteOfPlace(S, p)),
    );
  const loose = (role: ItemRole) =>
    ofKind(S, "item").filter(
      (i) => asItem(S, i).role === role && one(S, "at", i),
    );
  const pairs = (role: ItemRole) =>
    loose(role).flatMap((i) => {
      const losers = folk.filter((p) => siteOfPlace(S, p) !== one(S, "at", i));
      return losers.length ? [{ i, losers }] : [];
    });
  const gear = pairs("gear"),
    pool = gear.length ? gear : pairs("goods");
  if (!pool.length) return;
  const { i, losers } = r.pick(pool),
    p = r.pick(losers),
    e = asItem(S, i);
  e.loser = p;
  e.props.lost = true;
  addValue(b, p, "relic", ["rel", "ownedBy", i, p], 20, [{ type: "lost" }], {
    about: i,
  });
}

// Where money exists somebody must be able to pay for goods, or it could only ever be spent.
function fundTraders(b: Builder, folk: string[]) {
  const S = b.S,
    r = b.rng("traders"),
    free = folk.filter((p) => isFree(S, p)),
    trades = (p: string) => asPerson(S, p).role === "trader";
  if (!free.some(trades)) {
    const idle = free.filter(
      (p) => !["staff", "keeper"].includes(asPerson(S, p).role ?? ""),
    );
    const pool = idle.length ? idle : free;
    if (pool.length) asPerson(S, r.pick(pool)).role = "trader";
  }
  for (const p of folk.filter(trades))
    S.ents[p].props.coin = 40 + r.int(5) * 10;
}

export function addCreatures(b: Builder) {
  const S = b.S,
    r = b.rng("creatures"),
    { medium } = b.def.frame;
  const wild = ofKind(S, "route").filter((x) => asRoute(S, x).props.danger > 0);
  const loot = ofKind(S, "item").filter(
    (i) => asItem(S, i).role === "gear" && one(S, "at", i),
  );
  for (const x of r.shuffle(wild).slice(0, 10)) {
    const blight = ofKind(S, "phenomenon").find((y) => has2(S, y, x));
    const c = b.add(
      "creature",
      {
        noun: r.pick(medium.beasts),
        touched:
          blight ?? (r.chance(0.35) ? r.pick(ofKind(S, "phenomenon")) : null),
        temper: r.pick(["hungry", "territorial", "wary"]),
        tags: ["wild", ...medium.tags],
        danger: S.ents[x].props.danger,
        props: { alive: true },
      },
      "encounter",
      { parents: [x] },
    );
    b.link("at", c, x);
    if (loot.length && r.chance(0.3))
      b.link("ownedBy", loot.pop() as string, c);
  }
}
const has2 = (S: State, y: string, x: string) =>
  Boolean(S.rels[`blocks:${y}>${x}`]);

// People who would solve everything unprompted make the past implausible; they lose the means, not the wish.
export function calmStart(b: Builder) {
  const S = b.S;
  for (const p of ofKind(S, "person")) {
    if (p === b.def.hero) continue;
    for (let i = 0; i < 4; i++) {
      const act = bestReaction(S, b.def, p);
      if (!act) break;
      const own =
        act.via === p
          ? asPerson(S, p).caps.findIndex((c) => c.op === act.delta.cap)
          : -1;
      if (own >= 0) asPerson(S, p).caps.splice(own, 1);
      else if (S.ents[act.via]?.kind === "item")
        b.apply({
          op: "move",
          type: "at",
          from: act.via,
          to: siteOfPlace(S, p),
        });
      else {
        const { resigned = [] } = asPerson(S, p);
        asPerson(S, p).resigned = [...resigned, act.key];
      }
    }
  }
}
export { ent, evaluate, PRINCIPLES };
