// World state: entities and typed relations, plus derived indexes.
// Every mutation goes through a primitive that appends an invertible diff to a log.
import { compareIds } from './rng.js';

// single: at most one relation of the type per "from" entity.
export const RELATIONS = {
  at: { single: true, from: ['person', 'facility', 'item', 'source', 'phenomenon', 'info', 'creature'], to: ['place', 'route'] },
  ownedBy: { single: true, from: ['item'], to: ['person', 'creature'] },
  heldBy: { single: true, from: ['office'], to: ['person'] },
  controlledBy: { single: true, from: ['facility', 'source', 'route', 'place'], to: ['person', 'office', 'faction'] },
  confinedIn: { single: true, from: ['person'], to: ['facility'] },
  staffs: { single: true, from: ['person'], to: ['facility'] },
  accompanies: { single: true, from: ['person'], to: ['person'] },
  supplies: { from: ['source'], to: ['facility'] },
  blocks: { from: ['phenomenon'], to: ['route'] },
  feels: { from: ['person'], to: ['person'] },
  kin: { from: ['person'], to: ['person'] },
  memberOf: { from: ['person'], to: ['faction'] },
  knows: { from: ['person'], to: ['info'] },
};

export class OpError extends Error {}

export const emptyState = () => ({ ents: {}, rels: {} });
export const cloneState = (S) => structuredClone(S);
export const relId = (type, from, to) => `${type}:${from}>${to}`;

const indexes = new WeakMap();
function insertSorted(list, id) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid] < id) lo = mid + 1; else hi = mid; }
  list.splice(lo, 0, id);
}
function indexRel(ix, r, add) {
  for (const key of [`${r.type}|f|${r.from}`, `${r.type}|t|${r.to}`]) {
    const list = ix.rel.get(key) ?? [];
    if (add) insertSorted(list, r.id);
    else { const i = list.indexOf(r.id); if (i >= 0) list.splice(i, 1); }
    ix.rel.set(key, list);
  }
}
export function index(S) {
  let ix = indexes.get(S);
  if (!ix) {
    ix = { rel: new Map(), kind: new Map() };
    for (const id of Object.keys(S.rels).sort(compareIds)) indexRel(ix, S.rels[id], true);
    for (const id of Object.keys(S.ents)) {
      const k = S.ents[id].kind;
      if (!ix.kind.has(k)) ix.kind.set(k, []);
      insertSorted(ix.kind.get(k), id);
    }
    indexes.set(S, ix);
  }
  return ix;
}
export const dropIndex = (S) => indexes.delete(S);

// --- Queries ---
export const ent = (S, id) => S.ents[id];
export const prop = (S, id, key) => S.ents[id]?.props[key];
export const from = (S, type, id) => (index(S).rel.get(`${type}|f|${id}`) ?? []).map((r) => S.rels[r]);
export const to = (S, type, id) => (index(S).rel.get(`${type}|t|${id}`) ?? []).map((r) => S.rels[r]);
export const one = (S, type, id) => { const l = index(S).rel.get(`${type}|f|${id}`); return l?.length ? S.rels[l[0]].to : null; };
export const has = (S, type, a, b) => Boolean(S.rels[relId(type, a, b)]);
export const feels = (S, a, b) => S.rels[relId('feels', a, b)]?.value ?? 0;
export const ofKind = (S, kind) => (index(S).kind.get(kind) ?? []).filter((id) => !S.ents[id].gone);
export const alive = (S, id) => Boolean(S.ents[id] && !S.ents[id].gone && S.ents[id].props.alive);
export const people = (S) => ofKind(S, 'person').filter((id) => S.ents[id].props.alive);
export const isFree = (S, id) => alive(S, id) && !one(S, 'confinedIn', id);

// Location with containment: carried items follow their owner; companions follow the leader.
export function placeOf(S, id, depth = 0) {
  if (!S.ents[id] || depth > 4) return null;
  if (S.ents[id].kind === 'place') return id;
  if (S.ents[id].kind === 'route') return S.ents[id].a;
  const lead = one(S, 'accompanies', id);
  if (lead) return placeOf(S, lead, depth + 1);
  const owner = one(S, 'ownedBy', id);
  if (owner) return placeOf(S, owner, depth + 1);
  const holder = one(S, 'heldBy', id);
  if (holder) return placeOf(S, holder, depth + 1);
  const at = one(S, 'at', id);
  return at && S.ents[at]?.kind === 'route' ? S.ents[at].a : at;
}
export const controllerPerson = (S, id) => {
  const c = one(S, 'controlledBy', id);
  if (!c) return null;
  if (S.ents[c].kind === 'office') return one(S, 'heldBy', c);
  if (S.ents[c].kind === 'faction') return to(S, 'memberOf', c).map((r) => r.from).find((p) => alive(S, p)) ?? null;
  return alive(S, c) ? c : null;
};

export const activePhenomenon = (S, id) => !S.ents[id].gone && (S.ents[id].props.strength ?? 0) >= 1;
export function routeBlockers(S, id) {
  const r = S.ents[id], out = [];
  if (r.props.broken) out.push({ why: 'broken', id });
  if (r.props.sealed) out.push({ why: 'sealed', id });
  for (const b of to(S, 'blocks', id)) if (activePhenomenon(S, b.from)) out.push({ why: 'phenomenon', id: b.from });
  return out;
}
export const passable = (S, id) => routeBlockers(S, id).length === 0;
export const routesAt = (S, place) => ofKind(S, 'route').filter((r) => S.ents[r].a === place || (S.ents[r].b === place && !S.ents[r].oneway))
  .filter((r) => !S.ents[r].props.hidden);
export const otherEnd = (S, route, place) => (S.ents[route].a === place ? S.ents[route].b : S.ents[route].a);

// Cheapest path by number of blocked routes, then by length. Deterministic by ID order.
export function findPath(S, start, goal) {
  if (!start || !goal) return null;
  const best = { [start]: { cost: 0, routes: [] } };
  const open = [start];
  while (open.length) {
    open.sort((a, b) => best[a].cost - best[b].cost || compareIds(a, b));
    const here = open.shift();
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
  return { routes: best[goal].routes, blocked: best[goal].routes.filter((r) => !passable(S, r)) };
}

// --- Primitives with diff log ---
function putProp(S, id, key, value, log) {
  const e = S.ents[id];
  if (!e) throw new OpError(`missing entity ${id}`);
  const before = e.props[key];
  if (before === value) return;
  if (value === undefined) delete e.props[key]; else e.props[key] = value;
  log.push({ k: 'prop', id, key, before, after: value });
}
function putRel(S, id, rel, log) {
  const before = S.rels[id];
  const ix = index(S);
  if (before) { indexRel(ix, before, false); delete S.rels[id]; }
  if (rel) { S.rels[id] = rel; indexRel(ix, rel, true); }
  if (before || rel) log.push({ k: 'rel', id, before, after: rel });
}
function putEnt(S, id, e, log) {
  const before = S.ents[id];
  const ix = index(S);
  if (before && !e) { const l = ix.kind.get(before.kind); l.splice(l.indexOf(id), 1); delete S.ents[id]; }
  if (e) {
    if (!before) { if (!ix.kind.has(e.kind)) ix.kind.set(e.kind, []); insertSorted(ix.kind.get(e.kind), id); }
    S.ents[id] = e;
  }
  log.push({ k: 'ent', id, before, after: e });
}
export function undo(S, log, mark = 0) {
  const sink = [];
  while (log.length > mark) {
    const d = log.pop();
    if (d.k === 'prop') putProp(S, d.id, d.key, d.before, sink);
    else if (d.k === 'rel') putRel(S, d.id, d.before, sink);
    else putEnt(S, d.id, d.before, sink);
  }
}

// --- Ops: the only vocabulary for changing the world ---
export function applyOp(S, op, log) {
  switch (op.op) {
    case 'set': {
      const e = S.ents[op.id];
      if (!e || e.gone) throw new OpError(`set on missing ${op.id}`);
      if (op.key === 'alive' && op.value === true && e.props.alive === false) throw new OpError('no revival');
      return putProp(S, op.id, op.key, op.value, log);
    }
    case 'add': {
      const cur = prop(S, op.id, op.key) ?? 0;
      const next = cur + op.delta;
      if (op.max === undefined && op.min === undefined && next < 0) throw new OpError(`negative ${op.id}.${op.key}`);
      return putProp(S, op.id, op.key, Math.min(op.max ?? Infinity, Math.max(op.min ?? -Infinity, next)), log);
    }
    case 'link': case 'move': {
      const spec = RELATIONS[op.type];
      const a = S.ents[op.from], b = S.ents[op.to];
      if (!spec || !a || !b || a.gone || b.gone) throw new OpError(`bad link ${op.type} ${op.from} ${op.to}`);
      if (!spec.from.includes(a.kind) || !spec.to.includes(b.kind)) throw new OpError(`type mismatch ${op.type} ${a.kind}>${b.kind}`);
      if (a.kind === 'person' && !a.props.alive && op.type !== 'at' && op.type !== 'kin' && op.type !== 'feels') throw new OpError('dead actor');
      if (op.type === 'supplies' && !has(S, 'supplies', op.from, op.to)
        && from(S, 'supplies', op.from).length >= a.props.capacity) throw new OpError('source exhausted');
      const id = relId(op.type, op.from, op.to);
      if (spec.single) for (const r of from(S, op.type, op.from)) if (r.id !== id) putRel(S, r.id, undefined, log);
      if (op.type === 'ownedBy') for (const r of from(S, 'at', op.from)) putRel(S, r.id, undefined, log);
      if (op.type === 'at') for (const r of from(S, 'ownedBy', op.from)) putRel(S, r.id, undefined, log);
      if (S.rels[id] && S.rels[id].value === op.value) return undefined;
      return putRel(S, id, { id, type: op.type, from: op.from, to: op.to, ...(op.value === undefined ? {} : { value: op.value }) }, log);
    }
    case 'feel': { // adjust a sentiment, clamped to [-100, 100]
      if (op.from === op.to) return undefined;
      const value = Math.max(-100, Math.min(100, feels(S, op.from, op.to) + op.delta));
      const id = relId('feels', op.from, op.to);
      if (S.rels[id]?.value === value) return undefined;
      return putRel(S, id, { id, type: 'feels', from: op.from, to: op.to, value }, log);
    }
    case 'unlink': {
      const list = op.to === '*' ? from(S, op.type, op.from) : [S.rels[relId(op.type, op.from, op.to)]].filter(Boolean);
      if (!list.length) throw new OpError(`no link ${op.type} ${op.from} ${op.to}`);
      for (const r of list) putRel(S, r.id, undefined, log);
      return undefined;
    }
    case 'create': {
      if (S.ents[op.entity.id]) throw new OpError(`duplicate ${op.entity.id}`);
      return putEnt(S, op.entity.id, structuredClone(op.entity), log);
    }
    case 'retire': {
      const e = S.ents[op.id];
      if (!e || e.gone) throw new OpError(`retire ${op.id}`);
      for (const type of Object.keys(RELATIONS)) for (const r of [...from(S, type, op.id), ...to(S, type, op.id)]) if (S.rels[r.id]) putRel(S, r.id, undefined, log);
      return putEnt(S, op.id, { ...e, gone: true }, log);
    }
    case 'reveal': {
      const e = S.ents[op.id];
      if (e?.kind !== 'info') throw new OpError(`reveal ${op.id}`);
      if (op.discovered) putProp(S, op.id, 'discovered', true, log);
      if (op.evidence) putProp(S, op.id, 'evidence', true, log);
      if (op.public) putProp(S, op.id, 'public', true, log);
      return undefined;
    }
    default: throw new OpError(`unknown op ${op.op}`);
  }
}
