// World state: entities and typed relations, plus derived indexes.
// Every mutation goes through a primitive that appends an invertible diff to a log.
import type {
  Creature,
  Diff,
  Entity,
  EntityKind,
  Facility,
  Info,
  Item,
  Office,
  Op,
  Person,
  Phenomenon,
  PropKey,
  Props,
  Relation,
  RelationType,
  Route,
  Scalar,
  Source,
  State,
  Term,
} from "../types.ts";
import { compareIds } from "./rng.ts";

// single: at most one relation of the type per "from" entity.
interface RelationSpec {
  single?: boolean;
  from: EntityKind[];
  to: EntityKind[];
}
export const RELATIONS: Record<RelationType, RelationSpec> = {
  at: {
    single: true,
    from: [
      "person",
      "facility",
      "item",
      "source",
      "phenomenon",
      "info",
      "creature",
    ],
    to: ["place", "route"],
  },
  ownedBy: { single: true, from: ["item"], to: ["person", "creature"] },
  heldBy: { single: true, from: ["office"], to: ["person"] },
  controlledBy: {
    single: true,
    from: ["facility", "source", "route", "place"],
    to: ["person", "office", "faction"],
  },
  confinedIn: { single: true, from: ["person"], to: ["facility"] },
  staffs: { single: true, from: ["person"], to: ["facility"] },
  accompanies: { single: true, from: ["person"], to: ["person"] },
  supplies: { from: ["source"], to: ["facility"] },
  blocks: {
    from: ["phenomenon", "creature"],
    to: ["route", "facility", "source"],
  },
  feels: { from: ["person"], to: ["person"] },
  kin: { from: ["person"], to: ["person"] },
  memberOf: { from: ["person"], to: ["faction"] },
  knows: { from: ["person"], to: ["info"] },
  sworn: { from: ["person"], to: ["info"] },
};

export class OpError extends Error {}

export const emptyState = (): State => ({ ents: {}, rels: {} });
export const cloneState = (S: State) => structuredClone(S);
export const relId = (type: RelationType, from: Term, to: Term) =>
  `${type}:${from}>${to}`;

interface Index {
  rel: Map<string, string[]>;
  kind: Map<EntityKind, string[]>;
}
const indexes = new WeakMap<State, Index>();
function insertSorted(list: string[], id: string) {
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid] < id) lo = mid + 1;
    else hi = mid;
  }
  list.splice(lo, 0, id);
}
function indexRel(ix: Index, r: Relation, add: boolean) {
  for (const key of [`${r.type}|f|${r.from}`, `${r.type}|t|${r.to}`]) {
    const list = ix.rel.get(key) ?? [];
    if (add) insertSorted(list, r.id);
    else {
      const i = list.indexOf(r.id);
      if (i >= 0) list.splice(i, 1);
    }
    ix.rel.set(key, list);
  }
}
function kindList(ix: Index, kind: EntityKind) {
  let list = ix.kind.get(kind);
  if (!list) {
    list = [];
    ix.kind.set(kind, list);
  }
  return list;
}
export function index(S: State): Index {
  let ix = indexes.get(S);
  if (!ix) {
    ix = { rel: new Map(), kind: new Map() };
    for (const id of Object.keys(S.rels).sort(compareIds))
      indexRel(ix, S.rels[id], true);
    for (const id of Object.keys(S.ents)) {
      const k = S.ents[id].kind;
      insertSorted(kindList(ix, k), id);
    }
    indexes.set(S, ix);
  }
  return ix;
}
export const dropIndex = (S: State) => indexes.delete(S);

// --- Queries ---
export const ent = (S: State, id: string): Entity => S.ents[id];
export const prop = <K extends PropKey>(
  S: State,
  id: string,
  key: K,
): Props[K] => S.ents[id]?.props[key];
// Typed views of an entity whose kind the caller has already established.
export const asRoute = (S: State, id: string) => S.ents[id] as Route;
export const asPerson = (S: State, id: string) => S.ents[id] as Person;
export const asFacility = (S: State, id: string) => S.ents[id] as Facility;
export const asSource = (S: State, id: string) => S.ents[id] as Source;
export const asItem = (S: State, id: string) => S.ents[id] as Item;
export const asOffice = (S: State, id: string) => S.ents[id] as Office;
export const asPhenomenon = (S: State, id: string) => S.ents[id] as Phenomenon;
export const asInfo = (S: State, id: string) => S.ents[id] as Info;
export const asCreature = (S: State, id: string) => S.ents[id] as Creature;
export const from = (S: State, type: RelationType, id: Term) =>
  (index(S).rel.get(`${type}|f|${id}`) ?? []).map((r) => S.rels[r]);
export const to = (S: State, type: RelationType, id: Term) =>
  (index(S).rel.get(`${type}|t|${id}`) ?? []).map((r) => S.rels[r]);
export const one = (S: State, type: RelationType, id: string) => {
  const l = index(S).rel.get(`${type}|f|${id}`);
  return l?.length ? S.rels[l[0]].to : null;
};
export const has = (S: State, type: RelationType, a: string, b: string) =>
  Boolean(S.rels[relId(type, a, b)]);
export const feels = (S: State, a: string, b: string) =>
  S.rels[relId("feels", a, b)]?.value ?? 0;
export const ofKind = (S: State, kind: EntityKind) =>
  (index(S).kind.get(kind) ?? []).filter((id) => !S.ents[id].gone);
export const alive = (S: State, id: string) =>
  Boolean(S.ents[id] && !S.ents[id].gone && S.ents[id].props.alive);
export const people = (S: State) =>
  ofKind(S, "person").filter((id) => S.ents[id].props.alive);
// At large and among others: neither locked up nor missing.
export const isFree = (S: State, id: string) =>
  alive(S, id) && !one(S, "confinedIn", id) && !isMissing(S, id);

export const isMissing = (S: State, id: string) =>
  Boolean(S.ents[id]?.props.missing);
// Missing, and the hero has not learned where. Nothing shown may tell where such a person is or how they fare.
export const isLost = (S: State, id: string) => {
  if (!isMissing(S, id)) return false;
  const info = whereaboutsOf(S, id);
  return !(info && (prop(S, info, "discovered") || prop(S, info, "public")));
};
// Whether telling the place of something would give away where a lost person is.
export function isVeiled(S: State, id: string): boolean {
  const keeper = one(S, "ownedBy", id) ?? one(S, "heldBy", id) ?? id;
  return isLost(S, keeper);
}

// Who still misses an item. With its loser dead it is an ordinary find.
export const loserOf = (S: State, item: string) => {
  const { loser } = asItem(S, item);
  return loser && prop(S, item, "lost") && alive(S, loser) ? loser : null;
};
// Entrusted items are only carried: no card, no payment, no gift.
export const isEntrusted = (S: State, item: string) =>
  Boolean(prop(S, item, "entrusted") && loserOf(S, item));

// Location with containment: carried items follow their owner; companions follow the leader.
export function placeOf(S: State, id: string, depth = 0): string | null {
  const e = S.ents[id];
  if (!e || depth > 4) return null;
  if (e.kind === "place") return id;
  if (e.kind === "route") return e.a;
  const lead = one(S, "accompanies", id);
  if (lead) return placeOf(S, lead, depth + 1);
  const owner = one(S, "ownedBy", id);
  if (owner) return placeOf(S, owner, depth + 1);
  const holder = one(S, "heldBy", id);
  if (holder) return placeOf(S, holder, depth + 1);
  const at = one(S, "at", id);
  const spot = at ? S.ents[at] : undefined;
  return spot?.kind === "route" ? spot.a : at;
}
// For entities that are known to stand somewhere, such as everyone during generation.
export const siteOfPlace = (S: State, id: string) => placeOf(S, id) as string;
export const controllerPerson = (S: State, id: string) => {
  const c = one(S, "controlledBy", id);
  if (!c) return null;
  if (S.ents[c].kind === "office") return one(S, "heldBy", c);
  if (S.ents[c].kind === "faction")
    return (
      to(S, "memberOf", c)
        .map((r) => r.from)
        .find((p) => alive(S, p)) ?? null
    );
  return alive(S, c) ? c : null;
};

export const activePhenomenon = (S: State, id: string) =>
  !S.ents[id].gone && (S.ents[id].props.strength ?? 0) >= 1;
// A beast is around until it is slain or has left. Both stay on record, unlike a creature of the road.
export const prowls = (S: State, id: string) =>
  alive(S, id) && !S.ents[id].props.left;
// What makes a route, facility or source unusable at the moment.
export const besetBy = (S: State, id: string) =>
  to(S, "blocks", id)
    .map((r) => r.from)
    .filter((x) =>
      S.ents[x].kind === "creature" ? prowls(S, x) : activePhenomenon(S, x),
    );
// The fact that tells where somebody or something is to be found.
export const whereaboutsOf = (S: State, id: string) =>
  ofKind(S, "info").find((i) => asInfo(S, i).whom === id);
export function routeBlockers(S: State, id: string) {
  const r = S.ents[id],
    out: { why: "broken" | "sealed" | "phenomenon" | "beast"; id: string }[] =
      [];
  if (r.props.broken) out.push({ why: "broken", id });
  if (r.props.sealed) out.push({ why: "sealed", id });
  for (const b of besetBy(S, id))
    out.push({
      why: S.ents[b].kind === "creature" ? "beast" : "phenomenon",
      id: b,
    });
  return out;
}
export const passable = (S: State, id: string) =>
  routeBlockers(S, id).length === 0;
export const routesAt = (S: State, place: string | null) =>
  ofKind(S, "route")
    .filter((r) => {
      const R = asRoute(S, r);
      return R.a === place || (R.b === place && !R.oneway);
    })
    .filter((r) => !S.ents[r].props.hidden);
export const otherEnd = (S: State, route: string, place: string | null) => {
  const R = asRoute(S, route);
  return R.a === place ? R.b : R.a;
};

// Cheapest path by number of blocked routes, then by length. Deterministic by ID order.
export function findPath(S: State, start: string | null, goal: string | null) {
  if (!start || !goal) return null;
  const best: Record<string, { cost: number; routes: string[] }> = {
    [start]: { cost: 0, routes: [] },
  };
  const open = [start];
  for (;;) {
    open.sort((a, b) => best[a].cost - best[b].cost || compareIds(a, b));
    const here = open.shift();
    if (here === undefined) break;
    if (here === goal) break;
    for (const r of routesAt(S, here)) {
      const next = otherEnd(S, r, here);
      const cost = best[here].cost + 1 + (passable(S, r) ? 0 : 1000);
      if (!best[next] || cost < best[next].cost) {
        best[next] = { cost, routes: [...best[here].routes, r] };
        if (!open.includes(next)) open.push(next);
      }
    }
  }
  if (!best[goal]) return null;
  return {
    routes: best[goal].routes,
    blocked: best[goal].routes.filter((r) => !passable(S, r)),
  };
}

// --- Primitives with diff log ---
function putProp(
  S: State,
  id: string,
  key: PropKey,
  value: Scalar | undefined,
  log: Diff[],
) {
  const e = S.ents[id];
  if (!e) throw new OpError(`missing entity ${id}`);
  const before = e.props[key];
  if (before === value) return;
  if (value === undefined) delete e.props[key];
  else (e.props as Record<PropKey, Scalar>)[key] = value;
  log.push({ k: "prop", id, key, before, after: value });
}
function putRel(S: State, id: string, rel: Relation | undefined, log: Diff[]) {
  const before = S.rels[id];
  const ix = index(S);
  if (before) {
    indexRel(ix, before, false);
    delete S.rels[id];
  }
  if (rel) {
    S.rels[id] = rel;
    indexRel(ix, rel, true);
  }
  if (before || rel) log.push({ k: "rel", id, before, after: rel });
}
function putEnt(S: State, id: string, e: Entity | undefined, log: Diff[]) {
  const before = S.ents[id];
  const ix = index(S);
  if (before && !e) {
    const l = kindList(ix, before.kind);
    l.splice(l.indexOf(id), 1);
    delete S.ents[id];
  }
  if (e) {
    if (!before) insertSorted(kindList(ix, e.kind), id);
    S.ents[id] = e;
  }
  log.push({ k: "ent", id, before, after: e });
}
export function undo(S: State, log: Diff[], mark = 0) {
  const sink: Diff[] = [];
  while (log.length > mark) {
    const d = log.pop();
    if (!d) break;
    if (d.k === "prop") putProp(S, d.id, d.key, d.before, sink);
    else if (d.k === "rel") putRel(S, d.id, d.before, sink);
    else putEnt(S, d.id, d.before, sink);
  }
}

// --- Ops: the only vocabulary for changing the world ---
export function applyOp(S: State, op: Op, log: Diff[]): void {
  switch (op.op) {
    case "set": {
      const e = S.ents[op.id];
      if (!e || e.gone) throw new OpError(`set on missing ${op.id}`);
      if (op.key === "alive" && op.value === true && e.props.alive === false)
        throw new OpError("no revival");
      if (
        (op.key === "left" && op.value === true && !e.props.alive) ||
        (op.key === "alive" && op.value === false && e.props.left)
      )
        throw new OpError("no longer around");
      putProp(S, op.id, op.key, op.value, log);
      return;
    }
    case "add": {
      const cur = Number(prop(S, op.id, op.key) ?? 0);
      const next = cur + op.delta;
      if (op.max === undefined && op.min === undefined && next < 0)
        throw new OpError(`negative ${op.id}.${op.key}`);
      putProp(
        S,
        op.id,
        op.key,
        Math.min(op.max ?? Infinity, Math.max(op.min ?? -Infinity, next)),
        log,
      );
      return;
    }
    case "link":
    case "move": {
      const spec = RELATIONS[op.type];
      const a = S.ents[op.from],
        b = S.ents[op.to];
      if (!spec || !a || !b || a.gone || b.gone)
        throw new OpError(`bad link ${op.type} ${op.from} ${op.to}`);
      if (!spec.from.includes(a.kind) || !spec.to.includes(b.kind))
        throw new OpError(`type mismatch ${op.type} ${a.kind}>${b.kind}`);
      if (
        a.kind === "person" &&
        !a.props.alive &&
        op.type !== "at" &&
        op.type !== "kin" &&
        op.type !== "feels"
      )
        throw new OpError("dead actor");
      if (
        op.type === "supplies" &&
        !has(S, "supplies", op.from, op.to) &&
        from(S, "supplies", op.from).length >= (a.props.capacity ?? 0)
      )
        throw new OpError("source exhausted");
      const id = relId(op.type, op.from, op.to);
      if (spec.single)
        for (const r of from(S, op.type, op.from))
          if (r.id !== id) putRel(S, r.id, undefined, log);
      if (op.type === "ownedBy")
        for (const r of from(S, "at", op.from)) putRel(S, r.id, undefined, log);
      if (op.type === "at")
        for (const r of from(S, "ownedBy", op.from))
          putRel(S, r.id, undefined, log);
      if (S.rels[id] && S.rels[id].value === op.value) return;
      putRel(
        S,
        id,
        {
          id,
          type: op.type,
          from: op.from,
          to: op.to,
          ...(op.value === undefined ? {} : { value: op.value }),
        },
        log,
      );
      return;
    }
    case "feel": {
      // adjust a sentiment, clamped to [-100, 100]
      if (op.from === op.to) return;
      const value = Math.max(
        -100,
        Math.min(100, feels(S, op.from, op.to) + op.delta),
      );
      const id = relId("feels", op.from, op.to);
      if (S.rels[id]?.value === value) return;
      putRel(
        S,
        id,
        { id, type: "feels", from: op.from, to: op.to, value },
        log,
      );
      return;
    }
    case "unlink": {
      const list =
        op.to === "*"
          ? from(S, op.type, op.from)
          : [S.rels[relId(op.type, op.from, op.to)]].filter(Boolean);
      if (!list.length)
        throw new OpError(`no link ${op.type} ${op.from} ${op.to}`);
      for (const r of list) putRel(S, r.id, undefined, log);
      return;
    }
    case "create": {
      if (S.ents[op.entity.id]) throw new OpError(`duplicate ${op.entity.id}`);
      putEnt(S, op.entity.id, structuredClone(op.entity), log);
      return;
    }
    case "retire": {
      const e = S.ents[op.id];
      if (!e || e.gone) throw new OpError(`retire ${op.id}`);
      for (const type of Object.keys(RELATIONS) as RelationType[])
        for (const r of [...from(S, type, op.id), ...to(S, type, op.id)])
          if (S.rels[r.id]) putRel(S, r.id, undefined, log);
      putEnt(S, op.id, { ...e, gone: true }, log);
      return;
    }
    case "reveal": {
      const e = S.ents[op.id];
      if (e?.kind !== "info") throw new OpError(`reveal ${op.id}`);
      if (op.discovered) putProp(S, op.id, "discovered", true, log);
      if (op.evidence) putProp(S, op.id, "evidence", true, log);
      if (op.public) putProp(S, op.id, "public", true, log);
      return;
    }
    default:
      throw new OpError(`unknown op ${(op as { op: string }).op}`);
  }
}
