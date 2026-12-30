// Session state machine: start, reduce(command), and everything that follows an intervention.

import { reduceBattle, startBattle } from "../combat/battle.ts";
import { makeEnemy } from "../combat/enemies.ts";
import {
  and,
  conjuncts,
  eq,
  evaluate,
  facilityNeeds,
  members,
  or,
  refsOf,
  rel,
  utility,
} from "../core/expr.ts";
import {
  demand,
  demandsOf,
  dilemmas,
  outrage,
  pledges,
  RESENTMENT,
  releaseOf,
  threatsTo,
  unsettled,
  WHISPERS,
} from "../core/guilt.ts";
import { settle, transact } from "../core/physics.ts";
import { impossible, newBudget, solve } from "../core/regress.ts";
import {
  alive,
  applyOp,
  asCreature,
  asFacility,
  asInfo,
  asItem,
  asPerson,
  besetBy,
  cloneState,
  ent,
  feels,
  has,
  isEntrusted,
  isFree,
  isLost,
  isVeiled,
  loserOf,
  ofKind,
  one,
  otherEnd,
  passable,
  placeOf,
  prop,
  routesAt,
  siteOfPlace,
  to,
} from "../core/state.ts";
import { SCHEMA_VERSION } from "../core/version.ts";
import {
  endingCandidates,
  endingFrom,
  unmet,
  verdict,
} from "../generation/endings.ts";
import type {
  Action,
  BattleGoal,
  Cap,
  Change,
  ChangeDescription,
  ChangeKind,
  Command,
  Definition,
  Diff,
  EncounterAction,
  EncounterPending,
  EndingDraft,
  EndingNews,
  InterceptPending,
  Means,
  MeansType,
  Offer,
  Op,
  Pending,
  PreparePending,
  Reaction,
  ReactionState,
  Reduction,
  Session,
  Special,
  State,
  Value,
} from "../types.ts";
import { choices, itemWorth, known, situations, subjects } from "./actions.ts";
import { encounterActions, startEncounter } from "./encounters.ts";
import { listen } from "./greeting.ts";
import { bestReaction } from "./reactions.ts";

const clone = <T>(x: T): T => structuredClone(x);

export function start(def: Definition, playSeed: number): Session {
  const S = cloneState(def.initial),
    hero = def.hero,
    here = siteOfPlace(S, hero);
  const ses: Session = {
    schemaVersion: SCHEMA_VERSION,
    generatorVersion: def.version,
    worldSeed: def.worldSeed,
    playSeed,
    S,
    deck: def.deck.map((defId, i) => ({
      id: `ci${i + 1}`,
      defId,
      numericUpgrades: 0,
      ownedBy: hero,
      sourceLink: def.cards[defId].sourceId,
    })),
    nextCard: def.deck.length + 1,
    history: [],
    counters: {
      intervention: 0,
      encounter: 0,
      battle: 0,
      change: 0,
      ending: 0,
    },
    endings: def.endings.map((e) => ({
      ...clone(e),
      discovered: false,
      satisfied: false,
      lost: null,
      confirmed: false,
    })),
    seen: [],
    visited: [],
    knownPlaces: [],
    recentRoutes: [],
    prevented: [],
    memories: [],
    heard: {},
    stats: { battlesWon: 0, battlesLost: 0, moves: 0 },
    commands: [],
    notice: null,
    pending: null,
    queue: [],
    battle: null,
    last: [],
    over: null,
  };
  syncDeck(ses, def);
  // What the hero already knows follows from origin and need, not from the solution.
  for (const v of asPerson(S, hero).values)
    if (S.ents[v.about]) {
      see(ses, v.about);
      for (const x of besetBy(S, v.about)) see(ses, x);
      for (const id of inTheWay(S, v)) {
        see(ses, id);
        const p = id && !isVeiled(S, id) && placeOf(S, id);
        if (p) learnPlace(ses, p);
      }
    }
  for (const p of [asPerson(S, hero).home, here]) learnPlace(ses, p);
  observe(ses, def);
  refreshEndings(ses, def, null);
  // Only who the hero is and what they long for. What is going on here is left for the player to pick.
  ses.pending = { type: "opening" };
  return ses;
}
// What can be put aside without deciding anything.
const DISMISSIBLE: Pending["type"][] = [
  "opening",
  "event",
  "report",
  "realize",
];
// Somebody who longs for a thing has long known who has it, or what is still missing.
function inTheWay(S: State, v: Value) {
  if (v.kind === "seat") return [one(S, "heldBy", v.about)];
  if (v.kind === "prize") return [one(S, "ownedBy", v.about)];
  if (v.kind !== "founding") return [];
  return conjuncts(facilityNeeds(S, v.about)).flatMap((e) =>
    e[0] === "any" && e[2].kind === "source"
      ? members(S, e[2])
      : [...refsOf(e)]
          .filter((id) => S.ents[id].kind === "item")
          .flatMap((id) => [id, one(S, "ownedBy", id)]),
  );
}
const see = (ses: Session, id: string | null | undefined) => {
  if (id && !ses.seen.includes(id)) ses.seen.push(id);
};
const learnPlace = (ses: Session, p: string) => {
  if (!ses.knownPlaces.includes(p)) ses.knownPlaces.push(p);
  see(ses, p);
};

export function observe(ses: Session, def: Definition) {
  const S = ses.S,
    here = siteOfPlace(S, def.hero);
  if (!ses.visited.includes(here)) ses.visited.push(here);
  learnPlace(ses, here);
  for (const c of ses.history) if (!c.seen && c.place === here) c.found = true; // traces of what happened while away
  for (const r of routesAt(S, here)) {
    see(ses, r);
    learnPlace(ses, otherEnd(S, r, here));
    for (const b of to(S, "blocks", r)) see(ses, b.from);
  }
  for (const kind of [
    "person",
    "facility",
    "source",
    "item",
    "phenomenon",
    "office",
  ] as const)
    for (const id of ofKind(S, kind))
      if (
        placeOf(S, id) === here &&
        !isVeiled(S, id) && // whoever hides here goes unnoticed, along with all they carry
        (kind !== "office" || one(S, "heldBy", id))
      ) {
        see(ses, id);
        for (const x of besetBy(S, id)) see(ses, x);
      }
  // Why somebody did a thing also tells that they did it.
  for (const i of ofKind(S, "info"))
    if (asInfo(S, i).fact === "motive" && known(S, i))
      for (const x of ofKind(S, "info"))
        if (
          ["cause", "deed"].includes(asInfo(S, x).fact) &&
          asInfo(S, x).change === asInfo(S, i).change &&
          !known(S, x)
        )
          applyOp(S, { op: "reveal", id: x, discovered: true }, []);
  // Once promised silence, the culprit tells who else knows and where traces are left.
  for (const { people, trace } of ofKind(S, "info")
    .filter((i) => prop(S, i, "vowed") && !prop(S, i, "public"))
    .map((i) => threatsTo(S, i))) {
    for (const p of people) {
      see(ses, p);
      learnPlace(ses, siteOfPlace(S, p));
    }
    if (trace) learnPlace(ses, trace);
  }
  // Learning about something also puts it on the hero's mental map.
  for (const i of ofKind(S, "info"))
    if (known(S, i)) {
      const e = asInfo(S, i),
        h = def.past.find((x) => x.id === e.change);
      for (const id of [
        h?.actor,
        h?.target,
        h?.facility,
        h?.gainer,
        h?.haunt,
        h?.reason?.phenomenon &&
        (e.fact === "motive" || h.reason.type === "displaced")
          ? h.reason.phenomenon
          : null,
        h?.reason.type === "famine" ? h.reason.facility : null,
        e.whom,
        plightOf(S, e.whom),
        e.holder,
        e.route,
      ])
        if (id && S.ents[id]) {
          see(ses, id);
          const p = placeOf(S, id);
          // That a beast exists says nothing about where it hides.
          if (
            p &&
            !isVeiled(S, id) &&
            (S.ents[id].kind !== "creature" || id === e.whom)
          )
            learnPlace(ses, p);
        }
    }
  for (const id of ses.seen)
    if (S.ents[id]?.kind === "facility") {
      const p = placeOf(S, id);
      if (p && !ses.knownPlaces.includes(p)) ses.knownPlaces.push(p);
    }
}

// What the lair of a beast betrays about its plight: a calamity or a standstill, but no person.
const plightOf = (S: State, beast: string | undefined) => {
  const c = beast ? asCreature(S, beast) : null;
  return c && c.plight !== "loosed" ? c.cause : null;
};

// Keeps cards and abilities consistent with ownership and companionship.
export function syncDeck(ses: Session, def: Definition) {
  const S = ses.S,
    hero = def.hero;
  const wanted = [
    ...to(S, "ownedBy", hero)
      .map((r) => r.from)
      .filter((i) => ent(S, i).battle && !isEntrusted(S, i))
      .map((i) => `cd:it:${i}`),
    ...to(S, "accompanies", hero).map((r) => `cd:pe:${r.from}`),
  ].filter((c) => def.cards[c]);
  ses.deck = ses.deck.filter(
    (c) =>
      !["item", "person"].includes(def.cards[c.defId].kind) ||
      wanted.includes(c.defId),
  );
  for (const c of wanted)
    if (!ses.deck.some((x) => x.defId === c)) gainCard(ses, def, c);
  const caps: Cap[] = [],
    seen = new Set<string>();
  for (const c of ses.deck) {
    const d = def.cards[c.defId];
    for (const cap of d.caps) {
      const k = JSON.stringify(cap);
      if (!seen.has(k)) {
        seen.add(k);
        caps.push({ ...cap, sourceId: d.sourceId, cardName: d.name });
      }
    }
  }
  ent(S, hero).caps = caps;
}
function gainCard(ses: Session, def: Definition, defId: string) {
  ses.deck.push({
    id: `ci${ses.nextCard++}`,
    defId,
    numericUpgrades: 0,
    ownedBy: def.hero,
    sourceLink: def.cards[defId].sourceId,
  });
}

// --- Interventions ----------------------------------------------------------
interface ChangeSpec
  extends Pick<ChangeDescription, "facility" | "loser">,
    Partial<
      Pick<
        Change,
        "causedBy" | "enabledBy" | "motiveIds" | "public" | "label" | "service"
      >
    > {
  actor: string;
  kind: ChangeKind;
  target?: string;
  ops: Op[];
  site?: string;
  delta?: Partial<ChangeDescription>;
  person?: string;
  means?: Means;
  hidden?: boolean;
  evades?: string;
  consent?: string; // who agreed to it, and whose notice it escapes
}
type Committed = {
  ok: true;
  change: Change;
  shift: Record<string, number>;
  log: Diff[];
};
type CommitResult = Committed | { ok: false; reason: string };
function commitChange(
  ses: Session,
  def: Definition,
  spec: ChangeSpec,
): CommitResult {
  const S = ses.S,
    hero = def.hero,
    here = siteOfPlace(S, hero);
  const folk = ofKind(S, "person").filter((p) => alive(S, p));
  const before = Object.fromEntries(folk.map((p) => [p, utility(S, p)]));
  // Whichever way a deed comes out, those it wronged hear of it.
  const confessed = spec.kind === "atone",
    exposed = spec.ops.flatMap((o) =>
      o.op === "reveal" && o.public && !prop(S, o.id, "public") ? [o.id] : [],
    ),
    angered = exposed.flatMap((i) => outrage(S, def, i, confessed) ?? []);
  const r = transact(S, def, spec.ops);
  if (!r.ok) return { ok: false, reason: r.reason };
  const actor = spec.actor,
    site = spec.site ?? here;
  const witnesses = folk.filter(
    (p) =>
      alive(S, p) &&
      placeOf(S, p) === site &&
      p !== actor &&
      !isLost(S, p) &&
      !(spec.hidden && p === spec.evades),
  );
  const shift = Object.fromEntries(
    folk.filter((p) => alive(S, p)).map((p) => [p, utility(S, p) - before[p]]),
  );
  const feelLog: Diff[] = [];
  // Back with its loser by whatever way, an item is no longer missed.
  for (const i of ofKind(S, "item")) {
    const p = loserOf(S, i);
    if (p && one(S, "ownedBy", i) === p)
      for (const key of ["lost", "entrusted", "taken"] as const)
        applyOp(S, { op: "set", id: i, key, value: false }, feelLog);
  }
  // Only people who can tell who did it change their mind about them.
  for (const p of folk)
    if (
      alive(S, p) &&
      p !== actor &&
      !(spec.kind === "atone" && p === spec.delta?.person) && // it was their own decision
      Math.abs(shift[p]) >= 3 &&
      ((witnesses.includes(p) && !spec.hidden) || spec.consent === p)
    )
      applyOp(
        S,
        {
          op: "feel",
          from: p,
          to: actor,
          delta: Math.max(-40, Math.min(35, Math.round(shift[p] * 0.6))),
        },
        feelLog,
      );
  for (const { victim, by, fall } of angered)
    applyOp(S, { op: "feel", from: victim, to: by, delta: -fall }, feelLog);
  if (!confessed)
    for (const i of exposed) {
      const x = demand(S, def, i);
      if (x) asPerson(S, x.victim).values.push(x.wish);
    }
  // Whoever has made their peace with a culprit no longer asks for punishment.
  for (const p of folk)
    for (const { v, by, info } of demandsOf(S, p)) {
      if (feels(S, p, by) < RESENTMENT.rest) continue;
      const e = asPerson(S, p);
      e.values = e.values.filter((x) => x !== v);
      // That takes the point out of what the hero promised, too.
      if (prop(S, info, "pledged") && !prop(S, info, "redressed"))
        for (const key of ["pledged", "declined"] as const)
          applyOp(
            S,
            { op: "set", id: info, key, value: key === "declined" },
            feelLog,
          );
    }
  settle(S, def, feelLog);
  const c: Change = {
    id: `ch${++ses.counters.change}`,
    intervention: ses.counters.intervention,
    actor,
    kind: spec.kind,
    target: spec.target ?? null,
    facility: spec.delta?.facility ?? null,
    loser: spec.delta?.loser ?? null,
    person: spec.delta?.person ?? spec.person ?? null,
    hero,
    means: spec.means?.type ?? "direct",
    via: spec.means?.via ?? null,
    ops: spec.ops,
    diff: [...r.log, ...feelLog]
      .filter((d) => d.k !== "ent")
      .map((d) =>
        d.k === "prop"
          ? {
              key: `${d.id}.${d.key}`,
              before: d.before ?? null,
              after: d.after ?? null,
            }
          : {
              key: d.id,
              before: d.before ? (d.before.value ?? true) : null,
              after: d.after ? (d.after.value ?? true) : null,
            },
      ),
    causedBy: spec.causedBy ?? [],
    enabledBy: spec.enabledBy ?? [],
    motiveIds: spec.motiveIds ?? [],
    observers: witnesses,
    public: Boolean(spec.public),
    place: site,
    seen: site === here || actor === hero,
    label: spec.label ?? null,
    ...(spec.service ? { service: spec.service } : {}),
  };
  c.enabledBy = [...c.enabledBy, ...enablers(ses, spec)];
  ses.history.push(c);
  syncDeck(ses, def);
  return { ok: true, change: c, shift, log: r.log };
}
// Earlier changes that produced a fact which this one relied upon.
const enablers = (ses: Session, spec: ChangeSpec) => {
  const ids = [
    spec.target,
    spec.actor,
    spec.means?.via,
    spec.delta?.facility,
  ].filter(Boolean);
  return ses.history
    .filter((h) =>
      h.diff.some((d) =>
        ids.some((i) => d.key.startsWith(`${i}.`) || d.key.includes(`:${i}>`)),
      ),
    )
    .slice(-3)
    .map((h) => h.id);
};

// A lair without its beast lays open whether somebody kept it there, so nobody takes revenge unknowing.
function tracesAtLair(ses: Session, { kind, target }: Partial<ChangeSpec>) {
  const S = ses.S;
  if (!target || !["slay", "soothe", "feed"].includes(kind ?? "")) return [];
  const info =
    ent(S, target).kind === "creature" && asCreature(S, target).plight
      ? releaseOf(S, target)
      : null;
  return info && !known(S, info)
    ? [{ op: "reveal", id: info, discovered: true, evidence: true } as Op]
    : [];
}
function intervene(
  ses: Session,
  def: Definition,
  action: Omit<ChangeSpec, "actor">,
) {
  ses.counters.intervention++;
  ses.prevented = [];
  const res = commitChange(ses, def, {
    ...action,
    ops: [...action.ops, ...tracesAtLair(ses, action)],
    actor: def.hero,
    motiveIds: asPerson(ses.S, def.hero)
      .values.filter(
        (v) =>
          !evaluate(ses.S, v.desired) &&
          JSON.stringify(v.desired).includes(`"${action.target}"`),
      )
      .map((v) => v.id),
  });
  if (!res.ok) return res;
  ses.last = [res.change.id];
  const affected = Object.keys(res.shift)
    .filter(
      (p) => Math.abs(res.shift[p]) >= 1 || res.change.observers.includes(p),
    )
    .sort();
  yieldTo(ses, def, action);
  thanks(ses, def, res);
  remember(ses, def, action, res);
  runReactions(ses, def, { queue: affected, acted: [], cause: res.change.id });
  return res;
}
// What somebody has been stopped from doing, or beaten over, they do not try again.
function resign(S: State, who: string, key: string) {
  const e = asPerson(S, who);
  if (!e.resigned?.includes(key)) e.resigned = [...(e.resigned ?? []), key];
}
// Somebody who lost a fight over a thing leaves it as the winner wants it.
function yieldTo(
  ses: Session,
  def: Definition,
  { battle, target }: { battle?: string; target?: string | null },
) {
  const S = ses.S;
  if (!battle || ent(S, battle)?.kind !== "person") return;
  for (let k = 0; k < 4; k++) {
    const next = bestReaction(S, def, battle);
    if (!next || next.delta.target !== target) return;
    resign(S, battle, next.key);
  }
}
// People who were greatly helped and saw by whom part with something they do not need.
function thanks(ses: Session, def: Definition, res: Committed) {
  const S = ses.S,
    hero = def.hero;
  if (res.change.kind === "recruit" || res.change.kind === "service") return;
  const p = Object.keys(res.shift)
    .filter(
      (x) =>
        x !== hero &&
        res.shift[x] >= 22 &&
        res.change.observers.includes(x) &&
        isFree(S, x),
    )
    .sort((a, b) => res.shift[b] - res.shift[a])[0];
  if (!p) return;
  const gift = to(S, "ownedBy", p)
    .map((r) => r.from)
    .find(
      (i) =>
        ["goods", "gear"].includes(asItem(S, i).role) &&
        !asPerson(S, p).values.some((v) => v.about === i),
    );
  const coin = Math.min(prop(S, p, "coin") ?? 0, 15);
  if (gift)
    ses.queue.push({
      type: "offer",
      reason: "thanks",
      from: p,
      item: gift,
      ops: [{ op: "move", type: "ownedBy", from: gift, to: hero }],
      card: ent(S, gift).battle ? `cd:it:${gift}` : null,
    });
  else if (coin)
    commitChange(ses, def, {
      actor: p,
      kind: "thanks",
      target: p,
      ops: [
        { op: "add", id: p, key: "coin", delta: -coin },
        { op: "add", id: hero, key: "coin", delta: coin },
      ],
      causedBy: [res.change.id],
    });
}
// Doing something for the first time can become a card, always offered and never forced.
function remember(
  ses: Session,
  def: Definition,
  action: { kind?: ChangeKind; battle?: string },
  res: Committed,
) {
  const key = action.battle
    ? "fight"
    : ["mend", "unseal", "heal", "quell", "install"].includes(action.kind ?? "")
      ? "mend"
      : ["tell", "publish", "atone"].includes(action.kind ?? "")
        ? "truth"
        : [
              "reconcile",
              "give",
              "staff",
              "fetch",
              "assure",
              "redress",
              "shelter",
              "vow",
            ].includes(action.kind ?? "")
          ? "bond"
          : null;
  const lost = res.log.some(
    (d) =>
      d.k === "prop" &&
      d.key === "alive" &&
      d.after === false &&
      feels(ses.S, def.hero, d.id) >= 45,
  );
  for (const k of [key, lost ? "loss" : null])
    if (k && !ses.memories.includes(k)) {
      ses.memories.push(k);
      ses.queue.push({ type: "offer", reason: "memory", card: `cd:ex:${k}` });
    }
}

export function runReactions(
  ses: Session,
  def: Definition,
  state: ReactionState,
) {
  const S = ses.S,
    hero = def.hero;
  for (let guard = 0; state.queue.length && guard < 40; guard++) {
    const best = state.queue
      .filter((p) => !state.acted.includes(p))
      .map((p) => bestReaction(S, def, p))
      .filter((a) => a !== null)
      .filter((a) => !ses.prevented.includes(`${a.who}|${a.key}`))
      .sort((a, b) => b.score - a.score || (a.who < b.who ? -1 : 1))[0];
    if (!best) break;
    const seenHere =
      best.site === placeOf(S, hero) ||
      placeOf(S, best.who) === placeOf(S, hero);
    if (best.severe && seenHere && !state.allowed?.includes(best.who)) {
      ses.pending = { type: "intercept", act: best, resume: state };
      return;
    }
    execute(ses, def, best, state);
  }
  finishIntervention(ses, def);
}
function execute(
  ses: Session,
  def: Definition,
  act: Reaction,
  state: ReactionState,
) {
  state.acted.push(act.who); // at most one voluntary act per person and intervention
  const res = commitChange(ses, def, {
    ...act,
    actor: act.who,
    kind: act.delta.kind,
    target: act.delta.target,
    ops: act.ops,
    motiveIds: [act.valueId],
    causedBy: [state.cause],
  });
  if (!res.ok) return;
  ses.last.push(res.change.id);
  for (const p of Object.keys(res.shift).sort())
    if (Math.abs(res.shift[p]) >= 1 && !state.queue.includes(p))
      state.queue.push(p);
}
// Whoever sees the hero act with something they lost thinks less of them, once for each item.
function noticeKept(ses: Session, def: Definition) {
  const S = ses.S,
    hero = def.hero;
  for (const i of to(S, "ownedBy", hero).map((r) => r.from)) {
    const p = loserOf(S, i);
    if (
      !p ||
      !isFree(S, p) ||
      !prop(S, i, "taken") ||
      prop(S, i, "noticed") ||
      placeOf(S, p) !== placeOf(S, hero)
    )
      continue;
    const res = commitChange(ses, def, {
      actor: p,
      kind: "notice",
      target: i,
      ops: [
        { op: "set", id: i, key: "noticed", value: true },
        { op: "feel", from: p, to: hero, delta: -20 },
      ],
      causedBy: ses.last.slice(0, 1),
    });
    if (res.ok) ses.last.push(res.change.id);
  }
}
// A promised secret that others could still give away gets about in the end.
function whisper(ses: Session, def: Definition) {
  const S = ses.S;
  for (const i of ofKind(S, "info")) {
    if (!prop(S, i, "vowed") || prop(S, i, "kept") || prop(S, i, "public"))
      continue;
    const past = prop(S, i, "whispers"),
      n = past === undefined ? 0 : past + 1, // the promise itself does not count
      { people, trace } = threatsTo(S, i);
    applyOp(S, { op: "set", id: i, key: "whispers", value: n }, []);
    if (n !== WHISPERS.murmur && n < WHISPERS.leak) continue;
    // Those who care least about the hero talk first; without them, somebody comes across the traces.
    const talker = [...people].sort(
      (a, b) =>
        feels(S, a, def.hero) - feels(S, b, def.hero) || (a < b ? -1 : 1),
    )[0];
    const free = ofKind(S, "person").filter(
      (p) =>
        p !== def.hero &&
        p !== asInfo(S, i).by &&
        isFree(S, p) &&
        !has(S, "accompanies", p, def.hero) &&
        !has(S, "sworn", p, i),
    );
    const actor =
      talker ?? free.find((p) => placeOf(S, p) === trace) ?? free[0];
    if (!actor) continue;
    const out = n >= WHISPERS.leak;
    const res = commitChange(ses, def, {
      actor,
      kind: out ? "leak" : "murmur",
      target: i,
      person: asInfo(S, i).by,
      site: placeOf(S, actor) ?? undefined,
      public: true,
      ops: out
        ? [
            ...(talker
              ? []
              : [{ op: "link", type: "knows", from: actor, to: i } as Op]),
            { op: "reveal", id: i, discovered: true, public: true },
          ]
        : [],
      causedBy: ses.last.slice(0, 1),
    });
    if (res.ok) ses.last.push(res.change.id);
  }
}
function finishIntervention(ses: Session, def: Definition) {
  const S = ses.S;
  noticeKept(ses, def);
  whisper(ses, def);
  // Companions keep their own judgement and may walk away.
  for (const r of to(S, "accompanies", def.hero))
    if (feels(S, r.from, def.hero) <= -10) {
      const here = siteOfPlace(S, def.hero);
      const res = commitChange(ses, def, {
        actor: r.from,
        kind: "part",
        target: r.from,
        ops: [
          { op: "unlink", type: "accompanies", from: r.from, to: def.hero },
          { op: "move", type: "at", from: r.from, to: here },
        ],
      });
      if (res.ok) ses.last.push(res.change.id);
    }
  observe(ses, def);
  refreshEndings(ses, def, ses.last[0]);
  advance(ses);
}
function advance(ses: Session) {
  if (ses.pending || ses.over) return;
  for (let next = ses.queue.shift(); next; next = ses.queue.shift()) {
    if (
      next.type === "offer" &&
      next.item &&
      one(ses.S, "ownedBy", next.item) !== next.from
    )
      continue;
    ses.pending = next;
    return;
  }
  if (ses.last.length) ses.pending = { type: "report", changes: ses.last };
}

// Goes back to the person the hero was dealing with, while there is still something to do.
function resume(ses: Session, def: Definition) {
  const s = subjects(ses, def).find((x) => x.id === ses.focus);
  if (s && choices(s).length) ses.pending = { type: "event", target: s.id };
  else ses.focus = null;
}

// --- Endings ------------------------------------------------------------------
export function refreshEndings(
  ses: Session,
  def: Definition,
  causeId: string | null,
) {
  const S = ses.S,
    hero = def.hero;
  const news: EndingNews[] = [];
  if (causeId) {
    adoptValues(ses, def);
    const born = (e: EndingDraft) => {
      const id = `en-n${++ses.counters.ending}`;
      ses.endings.push({
        ...e,
        id,
        discovered: true,
        satisfied: false,
        lost: null,
        confirmed: false,
        bornFrom: causeId,
        plans: undefined,
      });
      news.push({ id, how: "born" });
    };
    // A promise is always worth an ending, however many there are.
    for (const x of pledges(S))
      if (
        !ses.endings.some(
          (y) => y.type === "verdict" && y.goals[0].reasons[0].info === x.info,
        )
      )
        born(verdict(S, x));
    const found: EndingDraft[] = [];
    for (const p of ofKind(S, "person"))
      if (
        p !== hero &&
        alive(S, p) &&
        !isLost(S, p) &&
        feels(S, p, hero) >= 50 &&
        feels(S, hero, p) >= 0
      ) {
        // a trusted person's wish becomes a shared one
        const v = unmet(S, p)
          .filter(
            (x) =>
              x.importance >= 40 &&
              !["grudge", "secret", "claim", "justice"].includes(x.kind),
          )
          .sort((a, b) => b.importance - a.importance)[0];
        if (v) found.push(endingFrom(S, [{ p, v }], "shared", { cause: null }));
      }
    for (const o of ofKind(S, "office"))
      if (one(S, "heldBy", o) === hero) {
        const f = ofKind(S, "facility").filter(
          (x) =>
            !ent(S, x).cell && asFacility(S, x).need && ses.seen.includes(x),
        );
        if (f.length)
          found.push(
            endingFrom(
              S,
              [
                {
                  p: hero,
                  v: {
                    id: `ru:${o}`,
                    kind: "rule",
                    about: o,
                    importance: 60,
                    reasons: [{ type: "duty" }],
                    desired: and(
                      rel("heldBy", o, hero),
                      ...f.slice(0, 2).map((x) => eq(x, "working", true)),
                    ),
                  },
                },
              ],
              "rule",
              { cause: null },
            ),
          );
      }
    found.push(
      ...endingCandidates(S, def, hero).filter(
        (e) =>
          e.type === "own" ||
          // Finding out was the long part of these.
          (settles(e) && known(S, e.goals[0].reasons[0].info as string)),
      ),
    );
    for (const e of found) {
      if (news.length >= 2 || ses.endings.length >= 9) break;
      const sig = JSON.stringify(e.condition);
      if (
        ses.endings.some((x) => JSON.stringify(x.condition) === sig) ||
        evaluate(S, e.condition)
      )
        continue;
      const budget = { ...newBudget(), nodes: 300 };
      const way = solve(S, def, e.condition, budget);
      if (
        !way.ok ||
        (!settles(e) && Math.min(...way.plans.map((x) => x.length)) < 2)
      )
        continue; // a wish granted by one act is not an ending
      born(e);
    }
  }
  for (const e of ses.endings) {
    const was = {
      discovered: e.discovered,
      lost: Boolean(e.lost),
      satisfied: e.satisfied,
    };
    e.satisfied = Boolean(evaluate(S, e.condition));
    e.lost = impossible(S, e.condition);
    e.discovered ||=
      e.satisfied ||
      (e.discoverWhen ? Boolean(evaluate(S, e.discoverWhen)) : false);
    if (!was.discovered && e.discovered) news.push({ id: e.id, how: "found" });
    if (e.discovered && !was.lost && e.lost)
      news.push({ id: e.id, how: "lost" });
    if (e.discovered && !was.satisfied && e.satisfied)
      news.push({ id: e.id, how: "ready" });
  }
  ses.endingNews = news;
}
const settles = (e: EndingDraft) => e.type === "silence" || e.type === "amends";
function adoptValues(ses: Session, def: Definition) {
  // bonds formed on the road become values of their own
  const S = ses.S,
    hero = def.hero,
    e = asPerson(S, hero);
  for (const p of ofKind(S, "person"))
    if (alive(S, p) && feels(S, p, hero) >= 55 && feels(S, hero, p) < 45) {
      applyOp(
        S,
        { op: "feel", from: hero, to: p, delta: 50 - feels(S, hero, p) },
        [],
      );
      if (!e.values.some((v) => v.about === p))
        e.values.push({
          id: `va-n${p}`,
          kind: "loved",
          desired: and(eq(p, "alive", true), eq(p, "ailing", false)),
          importance: 50,
          reasons: [{ type: "bond", who: p }],
          about: p,
        });
    }
  // Once somebody dear turns out to be behind it all, the hero also wants to stand by them.
  for (const { info, culprit, wish } of dilemmas(S, hero))
    if (
      known(S, info) &&
      unsettled(S, info) &&
      !e.values.some((v) => v.id === `va-g${info}`)
    ) {
      e.values.push({
        id: `va-g${info}`,
        kind: "shield",
        desired: and(
          eq(culprit, "alive", true),
          or(eq(info, "kept", true), eq(info, "atoned", true)),
        ),
        importance: Math.max(50, wish.importance),
        reasons: [
          { type: "dear", who: culprit, info, deed: asInfo(S, info).change },
        ],
        about: culprit,
      });
      ses.queue.unshift({ type: "realize", info });
    }
}

// --- Battle glue ----------------------------------------------------------------
function enterBattle(ses: Session, foe: string, onWin: BattleGoal) {
  const id = `bt${++ses.counters.battle}`;
  ses.pending = { type: "prepare", foe, onWin, battleId: id };
}
function beginBattle(
  ses: Session,
  def: Definition,
  { foe, battleId }: PreparePending,
) {
  ses.battle = startBattle(
    def,
    ses.deck,
    makeEnemy(def, ses.S, foe),
    battleId,
    { v: def.version, w: def.worldSeed, p: ses.playSeed },
  );
}

// --- Reducer ----------------------------------------------------------------------
export function reduce(
  def: Definition,
  prev: Session,
  cmd: Command,
): Reduction {
  const ses = clone(prev);
  ses.notice = null;
  ses.commands.push(cmd);
  const fail = (reason: string): Reduction => ({
    session: prev,
    changes: [],
    error: reason,
  });
  const done = (): Reduction => {
    const changes = ses.history.slice(prev.history.length),
      target = ses.pending?.type === "event" ? ses.pending.target : null,
      talk =
        target !== null &&
        ent(ses.S, target)?.kind === "person" &&
        subjects(ses, def)
          .find((s) => s.id === target)
          ?.situations.some((e) => e.topic === "talk");
    listen(ses, def, changes, talk ? target : null);
    return { session: ses, changes, error: null };
  };
  if (ses.over) return fail("この物語はもう結ばれている");
  const S = ses.S,
    hero = def.hero,
    P = ses.pending;

  if (ses.battle && P?.type === "prepare") {
    // a fight always keeps its preparation pending
    if (cmd.type === "play" || cmd.type === "endTurn") {
      const b = reduceBattle(def, ses.battle, cmd);
      if (b === ses.battle) return fail("そのカードは今使えない");
      ses.battle = b;
      return done();
    }
    if (cmd.type === "retry" && ses.battle.outcome !== "won") {
      beginBattle(ses, def, P);
      ses.stats.battlesLost += prev.battle?.outcome === "lost" ? 1 : 0;
      return done();
    }
    if (cmd.type === "retreat" && ses.battle.outcome !== "won") {
      ses.battle = null;
      const o = P.onWin;
      ses.pending =
        o.type === "encounter"
          ? o.back
          : o.type === "intercept"
            ? o.back
            : o.type === "act"
              ? { type: "event", target: o.target }
              : null;
      return done();
    }
    if (cmd.type === "claim" && ses.battle.outcome === "won") {
      ses.battle = null;
      ses.stats.battlesWon++;
      ses.pending = null;
      const o = P.onWin;
      if (o.type === "act") {
        const r = intervene(ses, def, o.action);
        if (!r.ok) return fail("状況が変わり、もう実行できない");
      }
      if (o.type === "encounter") resolveEncounter(ses, def, o.back, o.action);
      if (o.type === "intercept") stopAct(ses, def, o.back, "force");
      return done();
    }
    return fail("戦闘中は選べない");
  }

  switch (cmd.type) {
    case "open": {
      if (P && !DISMISSIBLE.includes(P.type))
        return fail("先に目の前のことを決める必要がある");
      if (!subjects(ses, def).some((s) => s.id === cmd.target))
        return fail("もうここにはない");
      ses.pending = { type: "event", target: cmd.target };
      return done();
    }
    case "close":
      if (!P || !DISMISSIBLE.includes(P.type)) return fail("閉じられない");
      ses.pending = null;
      if (P.type === "report") {
        ses.last = [];
        ses.endingNews = [];
        resume(ses, def);
      } else ses.focus = null;
      return done();
    case "act": {
      // Naming the target acts on it at once, without opening it first.
      const target =
        P?.type === "event" ? P.target : P ? undefined : cmd.target;
      if (!target) return fail("選べる相手が開かれていない");
      const subject = subjects(ses, def).find((s) => s.id === target),
        a = subject && choices(subject).find((x) => x.id === cmd.action);
      if (!a || (a.disabled && !(cmd.offer && a.unaffordable)))
        return fail(a?.disabled ?? "その選択肢は、もう成り立たない");
      let action = a;
      if (cmd.offer) {
        // manual exchange: the same acceptance test is used here as in the proposal
        const o = manualOffer(ses, def, a, cmd.offer);
        if (!o.ok) return fail(o.why);
        action = { ...a, ops: [...o.ops, ...(a.delta?.ops ?? a.ops)] };
      }
      ses.focus = ent(S, target).kind === "person" ? target : null;
      if (a.battle) {
        enterBattle(ses, a.battle, { type: "act", action, target });
        return done();
      }
      if (a.special)
        return special(ses, def, { ...a, special: a.special }, done, fail);
      ses.pending = null;
      const r = intervene(ses, def, action);
      return r.ok ? done() : fail("条件が変わり、実行できなかった");
    }
    case "choose": {
      if (P?.type !== "choose") return fail("選ぶものがない");
      if (!cmd.card) {
        ses.pending = null;
        resume(ses, def);
        return done();
      }
      const i = ses.deck.findIndex((c) => c.id === cmd.card);
      if (i < 0) return fail("そのカードはない");
      const c = ses.deck[i],
        d = def.cards[c.defId];
      if (P.purpose === "hone" && c.numericUpgrades >= 3)
        return fail("これ以上は鍛えられない");
      const ops = [...P.ops];
      if (P.purpose === "relinquish") {
        if (ses.deck.filter((x) => !def.cards[x.defId].passive).length <= 5)
          return fail("これ以上手放すと戦えない");
        if (d.kind === "item")
          ops.push({
            op: "move",
            type: "ownedBy",
            from: d.sourceId,
            to: P.with,
          });
        if (d.kind === "person")
          ops.push(
            { op: "unlink", type: "accompanies", from: d.sourceId, to: hero },
            {
              op: "move",
              type: "at",
              from: d.sourceId,
              to: siteOfPlace(S, hero),
            },
          );
      }
      if (P.purpose === "hone") ses.deck[i].numericUpgrades++;
      else ses.deck.splice(i, 1);
      if (
        P.purpose === "relinquish" &&
        !ses.deck.some(
          (x) =>
            def.cards[x.defId].effects.some((e) => e.op === "damage") &&
            !def.cards[x.defId].guard &&
            def.cards[x.defId].cost <= def.scale.energy,
        )
      )
        return fail("戦う手段が残らない");
      ses.pending = null;
      const r = intervene(ses, def, {
        kind: "service",
        service: P.purpose,
        target: P.with,
        ops,
        means: { type: "bargain" },
        label:
          P.purpose === "hone"
            ? `「${d.name}」を鍛えた`
            : `「${d.name}」を手放した`,
      });
      return r.ok ? done() : fail("支払いができない");
    }
    case "offer": {
      if (P?.type !== "offer") return fail("申し出はない");
      ses.pending = null;
      if (cmd.accept) {
        if (P.ops)
          commitChange(ses, def, {
            actor: P.from as string,
            kind: "give",
            target: P.item,
            person: hero,
            ops: P.ops,
          });
        else if (P.card) gainCard(ses, def, P.card);
        syncDeck(ses, def);
      }
      advance(ses);
      return done();
    }
    case "respond": {
      if (P?.type !== "intercept") return fail("止めるべき行いはない");
      const o = interceptOptions(ses, def, P).find((x) => x.id === cmd.option);
      if (!o || o.disabled) return fail("その手は使えない");
      if (o.id === "force") {
        enterBattle(ses, P.act.who, { type: "intercept", back: P });
        return done();
      }
      ses.pending = null;
      if (o.id === "allow") {
        execute(ses, def, P.act, P.resume);
        runReactions(ses, def, P.resume);
      } else stopAct(ses, def, P, o.id);
      return done();
    }
    case "move": {
      if (P && !DISMISSIBLE.includes(P.type))
        return fail("先に目の前のことを決める必要がある");
      const here = placeOf(S, hero);
      if (!routesAt(S, here).includes(cmd.route))
        return fail("ここからは行けない");
      if (!passable(S, cmd.route)) return fail("道がふさがっている");
      ses.last = [];
      ses.endingNews = [];
      ses.pending = null;
      ses.focus = null;
      ses.counters.encounter++;
      const meet = startEncounter(ses, def, cmd.route);
      if (meet) ses.pending = { type: "encounter", route: cmd.route, ...meet };
      else arrive(ses, def, cmd.route);
      return done();
    }
    case "encounter": {
      if (P?.type !== "encounter") return fail("道中の出来事はない");
      const a = encounterActions(ses, def, P).find((x) => x.id === cmd.action);
      if (!a || a.disabled) return fail("その手は使えない");
      if (a.battle) {
        enterBattle(ses, a.battle, { type: "encounter", back: P, action: a });
        return done();
      }
      ses.pending = null;
      resolveEncounter(ses, def, P, a);
      return done();
    }
    case "fight":
      if (P?.type !== "prepare") return fail("相手がいない");
      beginBattle(ses, def, P);
      return done();
    case "withdraw": {
      if (P?.type !== "prepare") return fail("相手がいない");
      const o = P.onWin;
      ses.pending =
        o.type === "act" ? { type: "event", target: o.target } : o.back;
      return done();
    }
    case "finalize": {
      if (P && !DISMISSIBLE.includes(P.type))
        return fail("先に目の前のことを決める必要がある");
      const e = ses.endings.find((x) => x.id === cmd.ending);
      if (!e?.discovered || !evaluate(S, e.condition))
        return fail("この結末の条件は、まだ満たされていない");
      if (placeOf(S, hero) !== e.finalAction.place)
        return fail("見届ける場所にいない");
      e.confirmed = true;
      e.satisfied = true;
      ses.history.push({
        id: `ch${++ses.counters.change}`,
        intervention: ++ses.counters.intervention,
        actor: hero,
        kind: "finalize",
        target: e.finalAction.about,
        ops: [],
        diff: [],
        causedBy: [],
        enabledBy: ses.history.slice(-1).map((h) => h.id),
        motiveIds: e.goals.map((g) => g.valueId),
        observers: [],
        public: true,
        place: siteOfPlace(S, hero),
        seen: true,
        means: "direct",
      });
      ses.over = { ending: e.id };
      ses.pending = null;
      return done();
    }
    default:
      return fail("不明な操作");
  }
}
function special(
  ses: Session,
  def: Definition,
  a: Action & { special: Special },
  done: () => Reduction,
  fail: (reason: string) => Reduction,
) {
  if (a.special.type === "learn") {
    ses.pending = null;
    gainCard(ses, def, a.special.card);
    const r = intervene(ses, def, {
      ...a,
      label: `「${def.cards[a.special.card].name}」を習った`,
    });
    return r.ok ? done() : fail("支払いができない");
  }
  ses.pending = {
    type: "choose",
    purpose: a.special.type,
    ops: a.ops,
    with: a.means.with as string,
  };
  return done();
}
export function manualOffer(
  ses: Session,
  def: Definition,
  action: Pick<Action, "consent" | "tradable" | "price">,
  offer: Offer,
): { ok: true; ops: Op[] } | { ok: false; why: string } {
  const S = ses.S,
    hero = def.hero,
    who = action.consent,
    coins = Number(offer.coin ?? 0);
  if (
    !who ||
    !action.tradable ||
    !Number.isInteger(coins) ||
    coins < 0 ||
    coins > (prop(S, hero, "coin") ?? 0)
  )
    return { ok: false, why: "差し出せない条件がある" };
  const items = [...new Set(offer.items ?? [])];
  if (items.some((i) => one(S, "ownedBy", i) !== hero))
    return { ok: false, why: "持っていない品がある" };
  if (items.some((i) => isEntrusted(S, i)))
    return { ok: false, why: "預かっている品は差し出せない" };
  if (items.some((i) => loserOf(S, i) === who))
    return { ok: false, why: "相手が失くした品では、取引にならない" };
  const total = coins + items.reduce((n, i) => n + itemWorth(S, i, who), 0);
  if (total < (action.price ?? 0))
    return {
      ok: false,
      why: `${ent(S, who).name}は首を縦に振らない。まだ釣り合わないようだ`,
    };
  return {
    ok: true,
    ops: [
      ...(coins
        ? ([
            { op: "add", id: hero, key: "coin", delta: -coins },
            { op: "add", id: who, key: "coin", delta: coins },
          ] satisfies Op[])
        : []),
      ...items.map(
        (i): Op => ({ op: "move", type: "ownedBy", from: i, to: who }),
      ),
    ],
  };
}
interface InterceptOption {
  id: "trust" | "debate" | "calm" | "force" | "allow";
  label: string;
  battle?: string;
  disabled?: string;
  notes?: string[];
}
export function interceptOptions(
  ses: Session,
  def: Definition,
  P: InterceptPending,
): InterceptOption[] {
  const S = ses.S,
    who = P.act.who,
    caps = asPerson(S, def.hero).caps.map((c) => c.op),
    n = ent(S, who).name;
  return [
    ...(feels(S, who, def.hero) >= 25
      ? [{ id: "trust" as const, label: `${n}に思いとどまるよう頼む` }]
      : []),
    ...(caps.includes("debate")
      ? [{ id: "debate" as const, label: `${n}に理を説いて止める` }]
      : []),
    ...(caps.includes("calm")
      ? [{ id: "calm" as const, label: `${n}の怒りを鎮める` }]
      : []),
    { id: "force", label: `${n}と戦って止める`, battle: who },
    { id: "allow", label: "見過ごす" },
  ];
}
function stopAct(
  ses: Session,
  def: Definition,
  P: InterceptPending,
  how: MeansType,
) {
  ses.prevented.push(`${P.act.who}|${P.act.key}`);
  resign(ses.S, P.act.who, P.act.key);
  P.resume.acted.push(P.act.who);
  ses.pending = null;
  const res = commitChange(ses, def, {
    actor: def.hero,
    kind: "stop",
    target: P.act.who,
    delta: P.act.delta,
    ops:
      how === "force"
        ? [
            { op: "feel", from: P.act.who, to: def.hero, delta: -30 },
            { op: "set", id: P.act.who, key: "illness", value: true },
          ]
        : [{ op: "feel", from: P.act.who, to: def.hero, delta: -5 }],
    means: { type: how },
    causedBy: [P.resume.cause],
    label: "stop",
  });
  if (res.ok) ses.last.push(res.change.id);
  runReactions(ses, def, P.resume);
}
function arrive(ses: Session, def: Definition, route: string) {
  const S = ses.S,
    here = placeOf(S, def.hero);
  if (!passable(S, route)) {
    ses.notice = "道がふさがり、引き返すほかなかった";
    return;
  }
  transact(S, def, [
    { op: "move", type: "at", from: def.hero, to: otherEnd(S, route, here) },
  ]);
  ses.stats.moves++;
  ses.recentRoutes = [route, ...ses.recentRoutes].slice(0, 4);
  observe(ses, def);
  refreshEndings(ses, def, null);
}
function resolveEncounter(
  ses: Session,
  def: Definition,
  P: EncounterPending,
  a: EncounterAction,
) {
  const before = ses.pending;
  if (a.kind && a.ops?.length) {
    ses.counters.intervention++;
    const res = commitChange(ses, def, {
      ...a,
      kind: a.kind,
      ops: a.ops,
      actor: def.hero,
      site: siteOfPlace(ses.S, def.hero),
    });
    if (res.ok) {
      ses.last = [res.change.id];
      remember(ses, def, a, res);
      refreshEndings(ses, def, res.change.id);
    }
  }
  ses.pending = before;
  if (!a.back) arrive(ses, def, P.route);
  advance(ses);
}

export { situations };
