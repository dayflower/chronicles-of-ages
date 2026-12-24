// Static checks and candidate scoring. Nothing here lowers a threshold when a world is weak.
import { ofKind, one, siteOfPlace } from './support.js';
import { evaluate, checkExpr, contradictory, refsOf } from '../core/expr.js';
import { RELATIONS } from '../core/state.js';
import { statusTerminates } from '../combat/cards.js';
import { capHolders } from '../core/writers.js';
import { situations } from '../simulation/actions.js';
import { start } from '../simulation/session.js';
import { GenerationFailure } from './builder.js';

export const MINIMUM = 0.5;
export function validateWorld(def) {
  const S = def.initial, bad = (why) => { throw new GenerationFailure('validate', why); };
  const count = (k) => ofKind(S, k).length;
  if (count('place') < 8 || count('place') > 12) bad('place count');
  if (ofKind(S, 'person').filter((p) => S.ents[p].props.alive).length < 5) bad('too few people');
  for (const r of Object.values(S.rels)) if (!S.ents[r.from] || !S.ents[r.to] || !RELATIONS[r.type]) bad(`relation ${r.id}`);
  for (const [t, spec] of Object.entries(RELATIONS)) if (spec.single) { const seen = new Set(); for (const r of Object.values(S.rels)) if (r.type === t) { if (seen.has(r.from)) bad(`cardinality ${t}`); seen.add(r.from); } }
  for (const e of Object.values(S.ents)) {
    if (e.kind !== 'event' && !e.name) bad(`unnamed ${e.id}`);
    if (e.originId && !def.origins[e.originId]) bad(`origin ${e.id}`);
    if (e.req) checkExpr(e.req, S); if (e.drive) checkExpr(e.drive, S);
    for (const v of e.values ?? []) checkExpr(v.desired, S);
  }
  for (const e of def.endings) { checkExpr(e.condition, S); if (contradictory(e.condition)) bad('contradictory ending'); if (evaluate(S, e.condition)) bad('ending holds at the start'); if (!e.discoverWhen) bad('undiscoverable ending'); }
  if (!def.statuses.every(statusTerminates)) bad('endless status');
  if (!def.deck.some((c) => { const d = def.cards[c]; return !d.guard && d.cost <= def.scale.energy && d.effects.some((e) => e.op === 'damage' && !e.when); })) bad('no direct attack');
  if (def.accident > 0.12) bad('opening hands fail too often');
  const services = Object.values(S.ents).flatMap((e) => e.services ?? []);
  if (!services.includes('hone') || !services.includes('relinquish') || !Object.values(S.ents).some((e) => e.teaches)) bad('growth is incomplete');
}
export function scoreWorld(def) {
  const S = def.initial, past = def.past.filter((h) => h.valueId);
  const ses = start(def, 0);
  const events = situations(ses, def);
  const usable = events.flatMap((e) => e.actions).filter((a) => !a.disabled);
  if (events.length < 2 || usable.length < 3) throw new GenerationFailure('validate', 'nothing to intervene in at the start');
  const refs = new Set(def.endings.flatMap((e) => [...refsOf(e.condition)]));
  const important = ofKind(S, 'facility').concat(ofKind(S, 'phenomenon'), ofKind(S, 'office')).filter((x) => !S.ents[x].cell);
  const tied = important.filter((x) => refs.has(x) || past.some((h) => [h.target, h.facility, h.gainer, h.reason.phenomenon, h.reason.filter].includes(x)) || Object.values(S.ents).some((e) => e.values?.some((v) => refsOf(v.desired).has(x))));
  const plans = def.endings.flatMap((e) => e.plans);
  const kinds = new Set(plans.flat().map((s) => s.kind));
  const family = new Set([...kinds].map((k) => ({ mend: 'repair', install: 'repair', unseal: 'access', explore: 'access', go: 'access', allot: 'supply', divert: 'supply', amplify: 'supply', heal: 'care', quell: 'care', staff: 'people', reconcile: 'people', appoint: 'office', depose: 'office', give: 'property', seize: 'property', publish: 'truth', learn: 'truth' }[k] ?? k)));
  const walls = past.filter((h) => ['break', 'seal', 'confine', 'sicken', 'surge'].includes(h.kind));
  const many = walls.filter((h) => { const t = h.kind === 'confine' ? one(S, 'confinedIn', h.target) : h.target; const op = { break: 'mend', seal: 'unseal', confine: 'unseal', sicken: 'heal', surge: 'quell' }[h.kind]; return t && (capHolders(S, op, t).length > 1 || Object.values(S.ents).some((e) => e.bypass === t)); });
  const shapes = def.endings.flatMap((e) => (e.condition[0] === 'and' ? e.condition.slice(1) : [e.condition])).map((e) => JSON.stringify(e));
  const parts = {
    grounded: past.filter((h) => h.actor ? h.motiveIds.length : h.reason.type === 'nature').length / past.length,
    tied: important.length ? tied.length / important.length : 0, variety: Math.min(1, family.size / 4), alternatives: walls.length ? many.length / walls.length : 0,
    conflict: past.some((h) => h.motiveIds.length) ? 1 : 0,
    growth: events.some((e) => e.actions.some((a) => !a.battle && !a.disabled && (a.special || a.kind === 'recruit' || (a.gains && S.ents[a.gains]?.battle)))) ? 1 : 0,
    fresh: shapes.length ? new Set(shapes).size / shapes.length : 0,
  };
  const score = Object.values(parts).reduce((a, b) => a + b, 0) / 7;
  return { score, parts };
}
export { siteOfPlace };
