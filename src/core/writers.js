// Regression rules: which world changes can establish a wanted condition.
// A writer is either { expand: Expr } or a delta { kind, cap, target, site, ops, pre }.
import { ent, prop, from, to, one, ofKind, alive, placeOf, findPath, routeBlockers, controllerPerson } from './state.js';
import { evaluate, facilityNeeds, eq, not, and, members } from './expr.js';

export const calm = (x) => ['lt', ['prop', x, 'strength'], ['const', 1]];
export const subst = (e, name, id) => (Array.isArray(e) ? (e[0] === 'var' && e[1] === name ? id : e.map((x) => subst(x, name, id))) : e);

export function siteOf(S, id) {
  const e = ent(S, id);
  if (e.kind === 'route') return e.a;
  if (e.kind === 'phenomenon') { const b = from(S, 'blocks', id)[0]; return one(S, 'at', id) ?? (b && ent(S, b.to).a); }
  return placeOf(S, id);
}
export const capMatches = (S, cap, op, target) => {
  if (cap.op !== op) return false;
  const e = ent(S, target), f = cap.filter ?? {};
  return (!f.kind || f.kind.includes(e.kind)) && (!f.tag || e.tags.includes(f.tag));
};
// Natural authority: whoever controls a thing may open, close or redistribute it.
const AUTHORITY = ['seal', 'unseal', 'conduct'];
export function capHolders(S, op, target) {
  const out = [];
  for (const p of ofKind(S, 'person')) if (alive(S, p)) {
    const own = (ent(S, p).caps ?? []).find((c) => capMatches(S, c, op, target));
    if (own) out.push({ who: p, via: own.sourceId ?? p, cap: own });
    for (const r of to(S, 'ownedBy', p)) { const c = (ent(S, r.from).caps ?? []).find((x) => capMatches(S, x, op, target)); if (c) out.push({ who: p, via: r.from, cap: c }); }
  }
  for (const i of ofKind(S, 'item')) if (!one(S, 'ownedBy', i)) { const c = (ent(S, i).caps ?? []).find((x) => capMatches(S, x, op, target)); if (c) out.push({ who: null, via: i, cap: c }); }
  if (AUTHORITY.includes(op)) { const c = controllerPerson(S, target); if (c) out.push({ who: c, via: one(S, 'controlledBy', target), cap: { op, natural: true } }); }
  return out;
}
const setOp = (id, key, value) => ({ op: 'set', id, key, value });
const delta = (S, kind, cap, target, ops, pre = [], extra = {}) => ({ kind, cap, target, site: siteOf(S, target), ops, pre, ...extra });

export const allotments = (S, source, facility) => {
  const used = from(S, 'supplies', source);
  const link = { op: 'link', type: 'supplies', from: source, to: facility };
  if (used.length < prop(S, source, 'capacity')) return [delta(S, 'allot', 'conduct', source, [link], [], { facility })];
  return used.map((r) => delta(S, 'divert', 'conduct', source, [{ op: 'unlink', type: 'supplies', from: source, to: r.to }, link], [], { facility, loser: r.to }));
};
const isStaffable = (S, p) => alive(S, p) && !ent(S, p).protagonist;

export function writers(S, e) {
  if (e[0] === 'gte' && e[1][0] === 'prop' && e[1][2] === 'capacity') {
    const id = e[1][1];
    return [delta(S, 'amplify', 'amplify', id, [{ op: 'add', id, key: 'capacity', delta: 1 }, setOp(id, 'amplified', true)])];
  }
  const neg = e[0] === 'not';
  const a = neg ? e[1] : e;
  if (a[0] === 'any' && !neg) return members(S, a[2]).map((id) => ({ expand: subst(a[3], a[1], id) }));
  if (a[0] === 'eq' && a[1][0] === 'prop') {
    const [, id, key] = a[1], want = neg ? !a[2][1] : a[2][1];
    const T = ent(S, id);
    if (key === 'working') return want ? [{ expand: facilityNeeds(S, id) }] : [
      delta(S, 'break', 'break', id, [setOp(id, 'broken', true)]), delta(S, 'seal', 'seal', id, [setOp(id, 'sealed', true)]),
      ...to(S, 'supplies', id).map((r) => delta(S, 'cut', 'conduct', r.from, [{ op: 'unlink', type: 'supplies', from: r.from, to: id }], [], { facility: id }))];
    if (key === 'broken') return [want ? delta(S, 'break', 'break', id, [setOp(id, key, true)]) : delta(S, 'mend', 'mend', id, [setOp(id, key, false)])];
    if (key === 'sealed') return [want ? delta(S, 'seal', 'seal', id, [setOp(id, key, true)]) : delta(S, 'unseal', 'unseal', id, [setOp(id, key, false)])];
    if (key === 'ailing' && !want) return [delta(S, 'heal', 'heal', id, [setOp(id, 'treated', true)]), ...(T.lifeline ? [{ expand: eq(T.lifeline, 'working', true) }] : [])];
    if (key === 'alive' && !want) return [delta(S, 'slay', 'force', id, [setOp(id, key, false)])];
    if (key === 'public' && want) return [delta(S, 'publish', null, id, [{ op: 'reveal', id, discovered: true, public: true }], [['known', id]], { site: null })];
    return [];
  }
  if (a[0] === 'known' && !neg) {
    const id = a[1];
    const near = [...to(S, 'knows', id).filter((r) => alive(S, r.from)).map((r) => placeOf(S, r.from)), one(S, 'at', id)].filter(Boolean);
    return near.slice(0, 2).map((site) => delta(S, 'learn', null, id, [{ op: 'reveal', id, discovered: true }], [], { site }));
  }
  if (a[0] === 'lt' && a[1][0] === 'prop' && a[1][2] === 'strength' && !neg) {
    const x = a[1][1], X = ent(S, x);
    return [delta(S, 'quell', 'quell', x, [setOp(x, 'quelled', true)]), ...(X.drive ? [{ expand: not(X.drive) }] : [])];
  }
  if (a[0] === 'gte' && a[1][0] === 'relval' && !neg) {
    const [, type, p, q] = a[1];
    return type === 'feels' ? [delta(S, 'reconcile', null, p, [{ op: 'feel', from: p, to: q, delta: 60 }])] : [];
  }
  if (a[0] === 'reachable' && !neg) {
    const who = a[1];
    const cell = one(S, 'confinedIn', who);
    if (cell) return [{ expand: eq(cell, 'sealed', false) }];
    const path = findPath(S, placeOf(S, who), a[2]);
    const out = [];
    if (path?.blocked.length) {
      out.push({ expand: and(...path.blocked.flatMap((r) => routeBlockers(S, r).map((b) => (b.why === 'phenomenon' ? calm(b.id) : eq(r, b.why, false))))) });
    }
    for (const r of ofKind(S, 'route')) if (prop(S, r, 'hidden')) out.push(delta(S, 'explore', null, r, [setOp(r, 'hidden', false)]));
    return out;
  }
  if (a[0] !== 'rel') return [];
  const [, type, x, y] = a;
  if (neg) {
    if (type === 'confinedIn') { const c = one(S, 'confinedIn', x); return c ? [{ expand: eq(c, 'sealed', false) }] : []; }
    if (type === 'heldBy') return [delta(S, 'depose', 'depose', x, [{ op: 'unlink', type, from: x, to: y }])];
    if (type === 'ownedBy') return [delta(S, 'seize', null, x, [{ op: 'move', type: 'at', from: x, to: placeOf(S, y) }])];
    if (type === 'supplies') return [delta(S, 'cut', 'conduct', x, [{ op: 'unlink', type, from: x, to: y }], [], { facility: y })];
    return [];
  }
  if (type === 'supplies') {
    const source = ent(S, x);
    const more = from(S, 'supplies', x).length >= source.props.capacity && !source.props.amplified
      ? [{ expand: and(['gte', ['prop', x, 'capacity'], ['const', source.props.capacity + 1]], a) }] : [];
    return [...more, ...allotments(S, x, y)];
  }
  if (type === 'staffs') return isStaffable(S, x) ? [delta(S, 'staff', null, x, [{ op: 'move', type: 'at', from: x, to: placeOf(S, y) }, { op: 'link', type, from: x, to: y }], [['reachable', x, placeOf(S, y)]], { facility: y })] : [];
  if (type === 'at') {
    if (ent(S, x).kind === 'person') return [delta(S, 'go', null, x, [{ op: 'move', type: 'at', from: x, to: y }], [['reachable', x, y]])];
    return [delta(S, 'install', null, x, [{ op: 'move', type: 'at', from: x, to: y }])];
  }
  if (type === 'ownedBy') return [delta(S, 'give', null, x, [{ op: 'move', type, from: x, to: y }])];
  if (type === 'heldBy') return [delta(S, 'appoint', 'depose', x, [{ op: 'move', type, from: x, to: y }], [], { person: y })];
  if (type === 'confinedIn') {
    const cell = ofKind(S, 'facility').find((f) => ent(S, f).cell);
    return cell ? [delta(S, 'confine', 'confine', x, [setOp(cell, 'sealed', true), { op: 'move', type: 'at', from: x, to: placeOf(S, cell) }, { op: 'link', type, from: x, to: cell }])] : [];
  }
  return [];
}

// Concrete deltas that would advance a condition from the current state, found by shallow recursion.
export function stepsToward(S, e, depth = 0, seen = new Set()) {
  if (depth > 5 || evaluate(S, e)) return [];
  const key = JSON.stringify(e);
  if (seen.has(key)) return [];
  seen.add(key);
  if (e[0] === 'and' || e[0] === 'or') return e.slice(1).flatMap((x) => stepsToward(S, x, depth + 1, seen));
  if (e[0] === 'not' && (e[1][0] === 'and' || e[1][0] === 'or')) return e[1].slice(1).flatMap((x) => stepsToward(S, not(x), depth + 1, seen));
  return writers(S, e).flatMap((w) => (w.expand ? stepsToward(S, w.expand, depth + 1, seen)
    : [w, ...w.pre.flatMap((p) => stepsToward(S, p, depth + 1, seen))]));
}
