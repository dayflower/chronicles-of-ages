// Condition language: JSON tagged trees such as ["and", ["eq", ["prop", id, key], value], ...].
import {
  ent, prop, from, to, one, alive, isFree, ofKind, placeOf, findPath, activePhenomenon, relId, RELATIONS,
} from './state.js';
import { canonical, compareIds } from './rng.js';

export const eq = (id, key, value) => ['eq', ['prop', id, key], ['const', value]];
export const rel = (type, a, b = '*') => ['rel', type, a, b];
export const not = (e) => (e[0] === 'not' ? e[1] : ['not', e]);
export const and = (...list) => (list.length === 1 ? list[0] : ['and', ...list]);
export const or = (...list) => (list.length === 1 ? list[0] : ['or', ...list]);

const COMPARE = {
  eq: (a, b) => a === b, ne: (a, b) => a !== b, lt: (a, b) => a < b, lte: (a, b) => a <= b, gt: (a, b) => a > b, gte: (a, b) => a >= b,
};
const resolve = (x, env) => (Array.isArray(x) && x[0] === 'var' ? env[x[1]] : Array.isArray(x) && x[0] === 'ref' ? x[1] : x);

export function members(S, filter) {
  const base = filter.ids ? filter.ids.filter((id) => S.ents[id] && !S.ents[id].gone) : ofKind(S, filter.kind);
  return base.filter((id) => {
    const e = S.ents[id];
    return (!filter.tag || e.tags.includes(filter.tag)) && (!filter.skill || (e.skills ?? []).includes(filter.skill)) && !(filter.not ?? []).includes(id);
  });
}
function relExists(S, type, a, b) {
  if (a !== '*' && b !== '*') return Boolean(S.rels[relId(type, a, b)]);
  if (a !== '*') return from(S, type, a).length > 0;
  return to(S, type, b).length > 0;
}

export function evaluate(S, e, env = {}, reads = null) {
  const read = (k) => { if (reads) reads.add(k); };
  switch (e[0]) {
    case 'const': return e[1];
    case 'ref': return e[1];
    case 'var': return env[e[1]];
    case 'prop': { const id = resolve(e[1], env); read(`${id}.${e[2]}`); if (!S.ents[id]) throw new Error(`unknown reference ${id}`); return prop(S, id, e[2]) ?? false; }
    case 'rel': { const a = resolve(e[2], env), b = resolve(e[3], env); read(`${e[1]}:${a}>${b}`); return relExists(S, e[1], a, b); }
    case 'relval': { const a = resolve(e[2], env), b = resolve(e[3], env); read(`${e[1]}:${a}>${b}`); return S.rels[relId(e[1], a, b)]?.value ?? 0; }
    case 'known': read(`${e[1]}.discovered`); return Boolean(prop(S, e[1], 'discovered') || prop(S, e[1], 'public'));
    case 'occurred': read(`${e[1]}.happened`); return Boolean(prop(S, e[1], 'happened'));
    case 'reachable': {
      const who = resolve(e[1], env); read(`reach:${who}`);
      if (!isFree(S, who)) return false;
      const path = findPath(S, placeOf(S, who), e[2]);
      return Boolean(path && !path.blocked.length);
    }
    case 'and': return e.slice(1).every((x) => evaluate(S, x, env, reads));
    case 'or': return e.slice(1).some((x) => evaluate(S, x, env, reads));
    case 'not': return !evaluate(S, e[1], env, reads);
    case 'any': return members(S, e[2]).some((id) => evaluate(S, e[3], { ...env, [e[1]]: id }, reads));
    case 'all': return members(S, e[2]).every((id) => evaluate(S, e[3], { ...env, [e[1]]: id }, reads));
    case 'count': return members(S, e[2]).filter((id) => evaluate(S, e[3], { ...env, [e[1]]: id }, reads)).length;
    case 'sum': return members(S, e[2]).reduce((n, id) => n + Number(evaluate(S, e[3], { ...env, [e[1]]: id }, reads) || 0), 0);
    default:
      if (COMPARE[e[0]]) return COMPARE[e[0]](evaluate(S, e[1], env, reads), evaluate(S, e[2], env, reads));
      throw new Error(`unknown expression ${e[0]}`);
  }
}

// Truth value with the state keys that were read and the unmet leaves.
export function explain(S, e) {
  const reads = new Set();
  const ok = Boolean(evaluate(S, e, {}, reads));
  const misses = [];
  const walk = (x, want) => {
    if (Boolean(evaluate(S, x)) === want) return;
    if (x[0] === 'not') walk(x[1], !want);
    else if (x[0] === 'and' || x[0] === 'or') x.slice(1).forEach((y) => walk(y, want));
    else misses.push({ expr: x, want });
  };
  walk(e, true);
  return { ok, keys: [...reads].sort(compareIds), misses };
}

// Requirement of a facility, including its own integrity.
export const facilityNeeds = (S, id) => and(eq(id, 'broken', false), eq(id, 'sealed', false), ...(ent(S, id).req ? [ent(S, id).req] : []));

// Degree of fulfilment in [0, 1]; dependency progress is discounted so that enabling steps count.
export function satisfaction(S, e, env = {}, depth = 0) {
  if (depth > 6) return evaluate(S, e, env) ? 1 : 0;
  const next = (x, en = env) => satisfaction(S, x, en, depth + 1);
  switch (e[0]) {
    case 'and': { const l = e.slice(1).map((x) => next(x)); return l.reduce((a, b) => a + b, 0) / l.length; }
    case 'or': return Math.max(...e.slice(1).map((x) => next(x)));
    case 'not': return e[1][0] === 'and' || e[1][0] === 'or'
      ? next([e[1][0] === 'and' ? 'or' : 'and', ...e[1].slice(1).map(not)]) : (evaluate(S, e[1], env) ? 0 : 1);
    case 'any': { const l = members(S, e[2]).map((id) => next(e[3], { ...env, [e[1]]: id })); return l.length ? Math.max(...l) : 0; }
    case 'gte': {
      if (evaluate(S, e, env)) return 1;
      const a = evaluate(S, e[1], env), b = evaluate(S, e[2], env);
      return b > 0 ? Math.max(0, Math.min(0.9, a / b)) : 0;
    }
    case 'eq': {
      if (evaluate(S, e, env)) return 1;
      if (e[1][0] !== 'prop' || e[2][0] !== 'const') return 0;
      const id = resolve(e[1][1], env), key = e[1][2], want = e[2][1];
      if (key === 'working' && want === true) return 0.7 * next(facilityNeeds(S, id));
      if (key === 'ailing' && want === false) {
        const life = ent(S, id).lifeline;
        return life && !prop(S, life, 'working') ? 0.6 * next(eq(life, 'working', true)) : 0;
      }
      return 0;
    }
    case 'reachable': {
      if (evaluate(S, e, env)) return 1;
      const who = resolve(e[1], env);
      if (!alive(S, who)) return 0;
      const path = findPath(S, placeOf(S, who), e[2]);
      if (!path) return 0;
      const walls = path.blocked.length + (one(S, 'confinedIn', who) ? 1 : 0);
      return 0.6 / (1 + walls);
    }
    case 'rel': {
      if (evaluate(S, e, env)) return 1;
      const who = resolve(e[2], env);
      return e[1] === 'at' && S.ents[who]?.kind === 'person' ? 0.6 * next(['reachable', who, e[3]]) : 0;
    }
    default: return evaluate(S, e, env) ? 1 : 0;
  }
}
export const utility = (S, who) => (ent(S, who).values ?? []).reduce((n, v) => n + v.importance * satisfaction(S, v.desired), 0);

// Canonical form: flattened, sorted, de-duplicated and with double negation removed.
export function normalize(e) {
  if (e[0] === 'and' || e[0] === 'or') {
    const flat = e.slice(1).map(normalize).flatMap((x) => (x[0] === e[0] ? x.slice(1) : [x]));
    const uniq = [...new Map(flat.map((x) => [canonical(x), x])).entries()].sort((a, b) => compareIds(a[0], b[0])).map((x) => x[1]);
    return uniq.length === 1 ? uniq[0] : [e[0], ...uniq];
  }
  if (e[0] === 'not') { const x = normalize(e[1]); return x[0] === 'not' ? x[1] : ['not', x]; }
  return e;
}
export function contradictory(e) {
  if (e[0] === 'or') return e.slice(1).every(contradictory);
  if (e[0] !== 'and') return false;
  const keys = new Set(e.slice(1).map(canonical));
  const single = {};
  for (const x of e.slice(1)) {
    if (contradictory(x) || keys.has(canonical(not(x)))) return true;
    if (x[0] === 'eq' && x[1][0] === 'prop') { const k = canonical(x[1]); if (k in single && single[k] !== x[2][1]) return true; single[k] = x[2][1]; }
    if (x[0] === 'rel' && RELATIONS[x[1]].single && x[3] !== '*') { const k = `${x[1]}|${x[2]}`; if (k in single && single[k] !== x[3]) return true; single[k] = x[3]; }
  }
  return false;
}
export const atomsOf = (e) => (['and', 'or', 'not'].includes(e[0]) ? e.slice(1).flatMap(atomsOf) : [e]);
export function refsOf(e, out = new Set()) {
  if (!Array.isArray(e)) return out;
  if (e[0] === 'const') return out;
  if (e[0] === 'prop' || e[0] === 'known' || e[0] === 'occurred') { if (typeof e[1] === 'string') out.add(e[1]); return out; }
  if (e[0] === 'rel' || e[0] === 'relval') { for (const x of e.slice(2)) if (typeof x === 'string' && x !== '*') out.add(x); return out; }
  if (e[0] === 'reachable') { out.add(e[1]); out.add(e[2]); return out; }
  if (['any', 'all', 'count', 'sum'].includes(e[0])) { for (const id of e[2].ids ?? []) out.add(id); return refsOf(e[3], out); }
  for (const x of e.slice(1)) refsOf(x, out);
  return out;
}

const ARITY = { prop: 2, rel: 3, relval: 3, known: 1, occurred: 1, reachable: 2, not: 1, any: 3, all: 3, count: 3, sum: 3, const: 1, ref: 1, var: 1 };
// Structural check used by the loader; rejects unknown tags, bad arity and excessive depth.
export function checkExpr(e, S = null, depth = 0) {
  if (!Array.isArray(e) || depth > 16) throw new Error('invalid expression');
  const tag = e[0];
  if (tag === 'and' || tag === 'or') { if (e.length < 2) throw new Error('empty logic'); e.slice(1).forEach((x) => checkExpr(x, S, depth + 1)); return; }
  if (COMPARE[tag]) { if (e.length !== 3) throw new Error('arity'); checkExpr(e[1], S, depth + 1); checkExpr(e[2], S, depth + 1); return; }
  if (!Object.hasOwn(ARITY, tag) || e.length !== ARITY[tag] + 1) throw new Error(`invalid expression ${String(tag)}`);
  if (tag === 'not') checkExpr(e[1], S, depth + 1);
  if (['any', 'all', 'count', 'sum'].includes(tag)) checkExpr(e[3], S, depth + 1);
  if (tag.startsWith('rel') && !Object.hasOwn(RELATIONS, e[1])) throw new Error('unknown relation');
  if (S && depth === 0) for (const id of refsOf(e)) if (!S.ents[id]) throw new Error(`unknown reference ${id}`);
}
export { activePhenomenon };
