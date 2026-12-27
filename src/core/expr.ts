// Condition language: JSON tagged trees such as ["and", ["eq", ["prop", id, key], value], ...].
import type {
  AndExpr,
  Comparison,
  Expr,
  MemberFilter,
  OrExpr,
  PropKey,
  RelationType,
  RelExpr,
  Scalar,
  State,
  Term,
} from "../types.ts";
import { canonical, compareIds } from "./rng.ts";
import {
  activePhenomenon,
  alive,
  asPerson,
  ent,
  findPath,
  from,
  isFree,
  ofKind,
  one,
  placeOf,
  prop,
  RELATIONS,
  relId,
  to,
} from "./state.ts";

export const eq = (id: Term, key: PropKey, value: Scalar): Expr => [
  "eq",
  ["prop", id, key],
  ["const", value],
];
export const rel = (type: RelationType, a: Term, b: Term = "*"): RelExpr => [
  "rel",
  type,
  a,
  b,
];
export const not = (e: Expr): Expr => (e[0] === "not" ? e[1] : ["not", e]);
export const and = (...list: Expr[]): Expr =>
  list.length === 1 ? list[0] : ["and", ...list];
export const or = (...list: Expr[]): Expr =>
  list.length === 1 ? list[0] : ["or", ...list];

// Operands of a conjunction or disjunction.
export const parts = (e: AndExpr | OrExpr) => e.slice(1) as Expr[];
export const conjuncts = (e: Expr) => (e[0] === "and" ? parts(e) : [e]);
const isLogic = (e: Expr): e is AndExpr | OrExpr =>
  e[0] === "and" || e[0] === "or";
// The other connective, for pushing a negation inwards.
export const flipped = (e: AndExpr | OrExpr): Expr => [
  e[0] === "and" ? "or" : "and",
  ...parts(e).map(not),
];

type Env = Record<string, string>;
// Ordering is only ever applied to numbers; equality accepts any scalar.
const COMPARE: Record<Comparison, (a: number, b: number) => boolean> = {
  eq: (a, b) => a === b,
  ne: (a, b) => a !== b,
  lt: (a, b) => a < b,
  lte: (a, b) => a <= b,
  gt: (a, b) => a > b,
  gte: (a, b) => a >= b,
};
const resolve = (x: Term, env: Env): string =>
  typeof x === "string" ? x : x[0] === "var" ? env[x[1]] : x[1];

export function members(S: State, filter: MemberFilter) {
  const base = filter.ids
    ? filter.ids.filter((id) => S.ents[id] && !S.ents[id].gone)
    : ofKind(S, filter.kind);
  return base.filter((id) => {
    const e = S.ents[id];
    return (
      (!filter.tag || e.tags.includes(filter.tag)) &&
      (!filter.skill || (e.skills ?? []).includes(filter.skill)) &&
      !(filter.not ?? []).includes(id)
    );
  });
}
function relExists(S: State, type: RelationType, a: string, b: string) {
  if (a !== "*" && b !== "*") return Boolean(S.rels[relId(type, a, b)]);
  if (a !== "*") return from(S, type, a).length > 0;
  return to(S, type, b).length > 0;
}

const truthy = (S: State, e: Expr, env: Env, reads: Set<string> | null) =>
  Boolean(evaluate(S, e, env, reads));
export function evaluate(
  S: State,
  e: Expr,
  env: Env = {},
  reads: Set<string> | null = null,
): Scalar {
  const read = (k: string) => {
    if (reads) reads.add(k);
  };
  switch (e[0]) {
    case "const":
      return e[1];
    case "ref":
      return e[1];
    case "var":
      return env[e[1]];
    case "prop": {
      const id = resolve(e[1], env);
      read(`${id}.${e[2]}`);
      if (!S.ents[id]) throw new Error(`unknown reference ${id}`);
      return prop(S, id, e[2]) ?? false;
    }
    case "rel": {
      const a = resolve(e[2], env),
        b = resolve(e[3], env);
      read(`${e[1]}:${a}>${b}`);
      return relExists(S, e[1], a, b);
    }
    case "relval": {
      const a = resolve(e[2], env),
        b = resolve(e[3], env);
      read(`${e[1]}:${a}>${b}`);
      return S.rels[relId(e[1], a, b)]?.value ?? 0;
    }
    case "known":
      read(`${e[1]}.discovered`);
      return Boolean(prop(S, e[1], "discovered") || prop(S, e[1], "public"));
    case "occurred":
      read(`${e[1]}.happened`);
      return Boolean(prop(S, e[1], "happened"));
    case "reachable": {
      const who = resolve(e[1], env);
      read(`reach:${who}`);
      if (!isFree(S, who)) return false;
      const path = findPath(S, placeOf(S, who), e[2]);
      return Boolean(path && !path.blocked.length);
    }
    case "and":
      return parts(e).every((x) => evaluate(S, x, env, reads));
    case "or":
      return parts(e).some((x) => evaluate(S, x, env, reads));
    case "not":
      return !evaluate(S, e[1], env, reads);
    case "any":
      return members(S, e[2]).some((id) =>
        evaluate(S, e[3], { ...env, [e[1]]: id }, reads),
      );
    case "all":
      return members(S, e[2]).every((id) =>
        evaluate(S, e[3], { ...env, [e[1]]: id }, reads),
      );
    case "count":
      return members(S, e[2]).filter((id) =>
        truthy(S, e[3], { ...env, [e[1]]: id }, reads),
      ).length;
    case "sum":
      return members(S, e[2]).reduce(
        (n, id) =>
          n + Number(evaluate(S, e[3], { ...env, [e[1]]: id }, reads) || 0),
        0,
      );
    default:
      if (COMPARE[e[0]])
        return COMPARE[e[0]](
          evaluate(S, e[1], env, reads) as number,
          evaluate(S, e[2], env, reads) as number,
        );
      throw new Error(`unknown expression ${String(e[0])}`);
  }
}

// Truth value with the state keys that were read and the unmet leaves.
export function explain(S: State, e: Expr) {
  const reads = new Set<string>();
  const ok = Boolean(evaluate(S, e, {}, reads));
  const misses: { expr: Expr; want: boolean }[] = [];
  const walk = (x: Expr, want: boolean): void => {
    if (Boolean(evaluate(S, x)) === want) return;
    if (x[0] === "not") walk(x[1], !want);
    else if (isLogic(x)) for (const y of parts(x)) walk(y, want);
    else misses.push({ expr: x, want });
  };
  walk(e, true);
  return { ok, keys: [...reads].sort(compareIds), misses };
}

// Requirement of a facility, including its own integrity.
export const facilityNeeds = (S: State, id: string) => {
  const { req } = ent(S, id);
  return and(
    eq(id, "broken", false),
    eq(id, "sealed", false),
    eq(id, "beset", false),
    ...(req ? [req] : []),
  );
};

// Degree of fulfilment in [0, 1]; dependency progress is discounted so that enabling steps count.
export function satisfaction(
  S: State,
  e: Expr,
  env: Env = {},
  depth = 0,
): number {
  if (depth > 6) return evaluate(S, e, env) ? 1 : 0;
  const next = (x: Expr, en: Env = env) => satisfaction(S, x, en, depth + 1);
  switch (e[0]) {
    case "and": {
      const l = parts(e).map((x) => next(x));
      return l.reduce((a, b) => a + b, 0) / l.length;
    }
    case "or":
      return Math.max(...parts(e).map((x) => next(x)));
    case "not":
      return isLogic(e[1])
        ? next(flipped(e[1]))
        : evaluate(S, e[1], env)
          ? 0
          : 1;
    case "any": {
      const l = members(S, e[2]).map((id) =>
        next(e[3], { ...env, [e[1]]: id }),
      );
      return l.length ? Math.max(...l) : 0;
    }
    case "gte": {
      if (evaluate(S, e, env)) return 1;
      const a = Number(evaluate(S, e[1], env)),
        b = Number(evaluate(S, e[2], env));
      return b > 0 ? Math.max(0, Math.min(0.9, a / b)) : 0;
    }
    case "eq": {
      if (evaluate(S, e, env)) return 1;
      if (e[1][0] !== "prop" || e[2][0] !== "const") return 0;
      const id = resolve(e[1][1], env),
        key = e[1][2],
        want = e[2][1];
      if (key === "working" && want === true)
        return 0.7 * next(facilityNeeds(S, id));
      if (key === "ailing" && want === false) {
        const life = asPerson(S, id).lifeline;
        return life && !prop(S, life, "working")
          ? 0.6 * next(eq(life, "working", true))
          : 0;
      }
      return 0;
    }
    case "reachable": {
      if (evaluate(S, e, env)) return 1;
      const who = resolve(e[1], env);
      if (!alive(S, who)) return 0;
      const path = findPath(S, placeOf(S, who), e[2]);
      if (!path) return 0;
      const walls = path.blocked.length + (one(S, "confinedIn", who) ? 1 : 0);
      return 0.6 / (1 + walls);
    }
    case "rel": {
      if (evaluate(S, e, env)) return 1;
      const who = resolve(e[2], env);
      return e[1] === "at" && S.ents[who]?.kind === "person"
        ? 0.6 * next(["reachable", who, resolve(e[3], env)])
        : 0;
    }
    default:
      return evaluate(S, e, env) ? 1 : 0;
  }
}
export const utility = (S: State, who: string) =>
  (ent(S, who).values ?? []).reduce(
    (n, v) => n + v.importance * satisfaction(S, v.desired),
    0,
  );

// Canonical form: flattened, sorted, de-duplicated and with double negation removed.
export function normalize(e: Expr): Expr {
  if (isLogic(e)) {
    const flat = parts(e)
      .map(normalize)
      .flatMap((x) => (isLogic(x) && x[0] === e[0] ? parts(x) : [x]));
    const uniq = [
      ...new Map(flat.map((x) => [canonical(x), x] as const)).entries(),
    ]
      .sort((a, b) => compareIds(a[0], b[0]))
      .map((x) => x[1]);
    return uniq.length === 1 ? uniq[0] : [e[0], ...uniq];
  }
  if (e[0] === "not") {
    const x = normalize(e[1]);
    return x[0] === "not" ? x[1] : ["not", x];
  }
  return e;
}
export function contradictory(e: Expr): boolean {
  if (e[0] === "or") return parts(e).every(contradictory);
  if (e[0] !== "and") return false;
  const keys = new Set(parts(e).map(canonical));
  const single: Record<string, unknown> = {};
  for (const x of parts(e)) {
    if (contradictory(x) || keys.has(canonical(not(x)))) return true;
    if (x[0] === "eq" && x[1][0] === "prop") {
      const k = canonical(x[1]),
        want = x[2][1];
      if (k in single && single[k] !== want) return true;
      single[k] = want;
    }
    if (x[0] === "rel" && RELATIONS[x[1]].single && x[3] !== "*") {
      const k = `${x[1]}|${x[2]}`;
      if (k in single && single[k] !== x[3]) return true;
      single[k] = x[3];
    }
  }
  return false;
}
export const atomsOf = (e: Expr): Expr[] =>
  isLogic(e) ? parts(e).flatMap(atomsOf) : e[0] === "not" ? atomsOf(e[1]) : [e];
export function refsOf(e: Expr, out = new Set<string>()): Set<string> {
  if (!Array.isArray(e)) return out;
  if (e[0] === "const") return out;
  if (e[0] === "prop" || e[0] === "known" || e[0] === "occurred") {
    if (typeof e[1] === "string") out.add(e[1]);
    return out;
  }
  if (e[0] === "rel" || e[0] === "relval") {
    for (const x of [e[2], e[3]])
      if (typeof x === "string" && x !== "*") out.add(x);
    return out;
  }
  if (e[0] === "reachable") {
    if (typeof e[1] === "string") out.add(e[1]);
    out.add(e[2]);
    return out;
  }
  if (e[0] === "any" || e[0] === "all" || e[0] === "count" || e[0] === "sum") {
    for (const id of e[2].ids ?? []) out.add(id);
    return refsOf(e[3], out);
  }
  for (const x of e.slice(1) as Expr[]) refsOf(x, out);
  return out;
}

// Whether a recorded change (`id.prop` or `type:from>to`) is about one of the very facts a condition names.
export function concerns(e: Expr, key: string): boolean {
  if (!Array.isArray(e)) return false;
  if (e[0] === "prop") return key === `${e[1]}.${e[2]}`;
  if (e[0] === "known")
    return key === `${e[1]}.discovered` || key === `${e[1]}.public`;
  if (e[0] === "rel" || e[0] === "relval") {
    const [, type, a, b] = e;
    return b === "*"
      ? key.startsWith(`${type}:${a}>`)
      : key === `${type}:${a}>${b}`;
  }
  return (e.slice(1) as Expr[]).some((x) => concerns(x, key));
}

const ARITY: Record<string, number> = {
  prop: 2,
  rel: 3,
  relval: 3,
  known: 1,
  occurred: 1,
  reachable: 2,
  not: 1,
  any: 3,
  all: 3,
  count: 3,
  sum: 3,
  const: 1,
  ref: 1,
  var: 1,
};
// Structural check used by the loader; rejects unknown tags, bad arity and excessive depth.
export function checkExpr(
  e: unknown,
  S: State | null = null,
  depth = 0,
): asserts e is Expr {
  if (!Array.isArray(e) || depth > 16) throw new Error("invalid expression");
  const tag: unknown = e[0];
  if (tag === "and" || tag === "or") {
    if (e.length < 2) throw new Error("empty logic");
    for (const x of e.slice(1)) checkExpr(x, S, depth + 1);
    return;
  }
  if (typeof tag !== "string")
    throw new Error(`invalid expression ${String(tag)}`);
  if (Object.hasOwn(COMPARE, tag)) {
    if (e.length !== 3) throw new Error("arity");
    checkExpr(e[1], S, depth + 1);
    checkExpr(e[2], S, depth + 1);
    return;
  }
  if (!Object.hasOwn(ARITY, tag) || e.length !== ARITY[tag] + 1)
    throw new Error(`invalid expression ${tag}`);
  if (tag === "not") checkExpr(e[1], S, depth + 1);
  if (["any", "all", "count", "sum"].includes(tag))
    checkExpr(e[3], S, depth + 1);
  if (tag.startsWith("rel") && !Object.hasOwn(RELATIONS, e[1]))
    throw new Error("unknown relation");
  if (S && depth === 0)
    for (const id of refsOf(e as Expr))
      if (!S.ents[id]) throw new Error(`unknown reference ${id}`);
}
export { activePhenomenon };
