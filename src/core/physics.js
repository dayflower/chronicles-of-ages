// Necessary consequences: applied until stable after every transaction.
import {
  applyOp, undo, ent, prop, from, to, one, alive, isFree, ofKind, placeOf, feels, activePhenomenon, OpError,
} from './state.js';
import { evaluate, facilityNeeds, utility } from './expr.js';
import { canonical, compareIds } from './rng.js';

// Eligible successors in fixed order; eligibility is separate from the will to take office.
export function successors(S, office, previous) {
  const basis = ent(S, office).succession;
  const score = (p) => {
    if (basis === 'kin') return from(S, 'kin', previous).some((r) => r.to === p) ? 50 + feels(S, previous, p) : -1;
    if (basis === 'contract') return ent(S, office).contract === p ? 100 : -1;
    if (basis === 'skill') return (ent(S, p).skills ?? []).includes(ent(S, office).skill) ? 50 : -1;
    const trust = to(S, 'feels', p).reduce((n, r) => n + (r.value > 0 ? r.value : 0), 0);
    return trust > 40 ? trust : -1;
  };
  return ofKind(S, 'person').filter((p) => p !== previous && alive(S, p) && !ent(S, p).protagonist)
    .map((p) => ({ p, s: score(p) })).filter((x) => x.s >= 0)
    .sort((a, b) => b.s - a.s || compareIds(a.p, b.p)).map((x) => x.p);
}
// Public disgrace bars a person from office; otherwise two disgraced heirs would swap it forever.
export const disgraced = (S, p) => ofKind(S, 'info').some((n) => prop(S, n, 'public') && ent(S, n).disgraces === p);
export const willing = (S, p) => { const d = ent(S, p).drives; return isFree(S, p) && !disgraced(S, p) && d.pride + d.profit + d.loyalty > 1.1; };

function onDeath(S, id, log) {
  for (const type of ['accompanies', 'confinedIn', 'staffs']) if (one(S, type, id)) applyOp(S, { op: 'unlink', type, from: id, to: '*' }, log);
  const here = placeOf(S, id);
  for (const r of to(S, 'heldBy', id)) {
    const next = successors(S, r.from, id).find((p) => willing(S, p));
    applyOp(S, next ? { op: 'move', type: 'heldBy', from: r.from, to: next } : { op: 'unlink', type: 'heldBy', from: r.from, to: id }, log);
  }
  const heir = from(S, 'kin', id).map((r) => r.to).find((p) => alive(S, p) && placeOf(S, p) === here);
  for (const r of to(S, 'ownedBy', id)) {
    if (heir) applyOp(S, { op: 'move', type: 'ownedBy', from: r.from, to: heir }, log);
    else { applyOp(S, { op: 'unlink', type: 'ownedBy', from: r.from, to: id }, log); applyOp(S, { op: 'move', type: 'at', from: r.from, to: here }, log); }
  }
  for (const r of to(S, 'controlledBy', id)) applyOp(S, { op: 'unlink', type: 'controlledBy', from: r.from, to: id }, log);
  applyOp(S, { op: 'set', id, key: 'buried', value: true }, log);
}

const TRIGGERS = {
  death: (S, d) => d.k === 'prop' && d.key === 'alive' && d.after === false && d.id,
  stop: (S, d) => d.k === 'prop' && d.key === 'working' && d.after === false && d.id,
  start: (S, d) => d.k === 'prop' && d.key === 'working' && d.after === true && d.before === false && d.id,
  unseal: (S, d) => d.k === 'prop' && d.key === 'sealed' && d.after === false && d.before === true && d.id,
  mend: (S, d) => d.k === 'prop' && d.key === 'broken' && d.after === false && d.before === true && d.id,
  exposure: (S, d) => d.k === 'prop' && d.key === 'public' && d.after === true && d.id,
  handover: (S, d) => d.k === 'rel' && d.after?.type === 'ownedBy' && S.ents[d.after.to].kind === 'person' && d.after.from,
  usurp: (S, d) => d.k === 'rel' && d.after?.type === 'heldBy' && d.after.from,
};
export const LAW_TRIGGERS = Object.keys(TRIGGERS);

export function settle(S, def, log, start = 0) {
  const fired = new Set();
  const seen = new Set();
  let cursor = start;
  for (let round = 0; round < 40; round++) {
    const mark = log.length;
    const set = (id, key, value) => applyOp(S, { op: 'set', id, key, value }, log);
    for (const id of ofKind(S, 'person')) if (!prop(S, id, 'alive') && !prop(S, id, 'buried')) onDeath(S, id, log);
    for (const id of ofKind(S, 'person')) { const c = one(S, 'confinedIn', id); if (c && (!prop(S, c, 'sealed') || prop(S, c, 'broken'))) applyOp(S, { op: 'unlink', type: 'confinedIn', from: id, to: c }, log); }
    for (const id of ofKind(S, 'office')) { // proven wrongdoing disqualifies an office holder
      const holder = one(S, 'heldBy', id);
      const taint = holder && disgraced(S, holder);
      if (taint) {
        const next = successors(S, id, holder).find((p) => willing(S, p));
        applyOp(S, next ? { op: 'move', type: 'heldBy', from: id, to: next } : { op: 'unlink', type: 'heldBy', from: id, to: holder }, log);
      }
    }
    for (const id of ofKind(S, 'facility')) if (!ent(S, id).cell) { const w = Boolean(evaluate(S, facilityNeeds(S, id))); if (prop(S, id, 'working') !== w) set(id, 'working', w); }
    for (const id of ofKind(S, 'phenomenon')) {
      const e = ent(S, id);
      const want = e.props.quelled ? 0 : Math.min(3, (e.drive ? (evaluate(S, e.drive) ? 2 : 0) : (e.base ?? 0)) + (e.props.surge ?? 0));
      if (e.props.strength !== want) set(id, 'strength', want);
    }
    for (const id of ofKind(S, 'person')) if (prop(S, id, 'alive')) {
      const life = ent(S, id).lifeline;
      const sick = !prop(S, id, 'treated') && Boolean((life && !prop(S, life, 'working'))
        || to(S, 'at', placeOf(S, id)).some((r) => ent(S, r.from).kind === 'phenomenon' && ent(S, r.from).ails && activePhenomenon(S, r.from))
        || prop(S, id, 'illness'));
      if (prop(S, id, 'ailing') !== sick) set(id, 'ailing', sick);
    }
    const end = log.length;
    for (; cursor < end; cursor++) for (const law of def.laws ?? []) {
      const hit = TRIGGERS[law.trigger](S, log[cursor]);
      if (!hit || fired.has(`${law.id}|${hit}`)) continue;
      if (law.filter?.tag && !ent(S, hit).tags.includes(law.filter.tag)) continue;
      fired.add(`${law.id}|${hit}`); // each law fires at most once per source within one transaction
      if (law.guard && !evaluate(S, law.guard)) continue;
      const lawMark = log.length;
      try { for (const op of law.effects) applyOp(S, op, log); } catch (e) { if (!(e instanceof OpError)) throw e; undo(S, log, lawMark); }
    }
    if (log.length === mark) return log;
    if (round < 5) continue; // repetition is only worth hashing for long cascades
    const sig = canonical([S.ents, S.rels]);
    if (seen.has(sig)) throw new OpError('unstable consequences');
    seen.add(sig);
  }
  throw new OpError('consequences did not settle');
}

// Applies all ops and consequences, or nothing.
export function transact(S, def, ops) {
  const log = [];
  try {
    for (const op of ops) applyOp(S, op, log);
    settle(S, def, log);
    return { ok: true, log };
  } catch (e) {
    undo(S, log);
    if (e instanceof OpError) return { ok: false, reason: e.message };
    throw e;
  }
}
// Evaluates fn in the world where ops have been applied, then restores the state.
export function hypothetical(S, def, ops, fn) {
  const r = transact(S, def, ops);
  if (!r.ok) return null;
  const mark = [...r.log];
  try { return fn(r.log); } finally { undo(S, mark); }
}
export const gain = (S, def, who, ops) => { const u = utility(S, who); return hypothetical(S, def, ops, () => utility(S, who) - u); };
