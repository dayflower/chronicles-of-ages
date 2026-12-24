// Goals are unmet values; endings are normalised combinations of goals that somebody actually holds.
import { ofKind, ent, one, feels, alive, siteOfPlace, prop } from './support.js';
import { and, eq, not, rel, evaluate, normalize, contradictory } from '../core/expr.js';
import { solve, newBudget } from '../core/regress.js';
import { siteOf } from '../core/writers.js';
import { canonical } from '../core/rng.js';

export const unmet = (S, p) => (S.ents[p].values ?? []).filter((v) => !evaluate(S, v.desired));
const strip = (e) => (e[0] === 'and' ? normalize(e) : e);

export function endingFrom(S, parts, type, extra = {}) {
  const condition = strip(and(...parts.map((x) => x.v.desired)));
  const lead = parts[0].v;
  const spot = lead.about && ['person', 'facility', 'source', 'route', 'phenomenon', 'item'].includes(ent(S, lead.about)?.kind) ? siteOf(S, lead.about) : null;
  return {
    type, condition, goals: parts.map((x) => ({ id: `go:${x.v.id}`, holder: x.p, valueId: x.v.id, desired: x.v.desired, kind: x.v.kind, about: x.v.about, reasons: x.v.reasons })),
    weight: parts.reduce((n, x) => n + x.v.importance, 0) / parts.length,
    finalAction: { place: spot && ent(S, spot)?.kind === 'place' ? spot : S.ents[parts[0].p].home, kind: lead.kind, about: lead.about }, ...extra,
  };
}

// Candidate endings from the protagonist's view of the past conflicts.
export function endingCandidates(S, def, hero) {
  const out = [];
  const mine = unmet(S, hero).filter((v) => v.importance >= 20).sort((a, b) => b.importance - a.importance);
  const holder = (id) => { for (const p of ofKind(S, 'person')) { const v = S.ents[p].values.find((x) => x.id === id); if (v) return { p, v }; } return null; };
  for (const v of mine.slice(0, 3)) out.push(endingFrom(S, [{ p: hero, v }], 'own', { cause: causeOf(S, def, v) }));
  if (mine.length > 1 && mine[0].about !== mine[1].about) out.push(endingFrom(S, mine.slice(0, 2).map((v) => ({ p: hero, v })), 'whole', { cause: causeOf(S, def, mine[0]) }));
  for (const h of def.past) {
    if (!h.valueId || !h.actor || !alive(S, h.actor)) continue;
    const loss = holder(h.valueId), motive = h.motiveIds[0] && holder(h.motiveIds[0]);
    if (!loss || evaluate(S, loss.v.desired) || !(loss.p === hero || mine.some((v) => v.about === loss.v.about) || feels(S, hero, loss.p) >= 40)) continue;
    if (motive && motive.p !== hero && !['grudge', 'secret', 'claim'].includes(motive.v.kind)) out.push(endingFrom(S, [loss, motive], 'coexist', { cause: h.id }));
    const peace = { id: `pe:${h.id}`, kind: 'peace', desired: ['gte', ['relval', 'feels', loss.p, h.actor], ['const', 20]], importance: 50, reasons: [{ type: 'peace', who: h.actor }], about: h.actor };
    if (loss.p !== hero && motive) out.push(endingFrom(S, [loss, { p: loss.p, v: peace }], 'reconcile', { cause: h.id }));
    const info = ofKind(S, 'info').find((n) => S.ents[n].change === h.id && S.ents[n].fact === 'cause') ?? ofKind(S, 'info').find((n) => S.ents[n].change === h.reason.deed && S.ents[n].disgraces === h.actor);
    if (info && !prop(S, info, 'public')) {
      const truth = { id: `tr:${h.id}`, kind: 'truth', desired: eq(info, 'public', true), importance: 55, reasons: [{ type: 'justice', who: h.actor }], about: info };
      const office = ofKind(S, 'office').find((o) => one(S, 'heldBy', o) === h.actor);
      out.push(endingFrom(S, [{ p: loss.p, v: truth }, ...(office ? [{ p: loss.p, v: { id: `dp:${h.id}`, kind: 'removal', desired: not(rel('heldBy', office, h.actor)), importance: 50, reasons: [{ type: 'justice', who: h.actor }], about: office } }] : [loss])], 'truth', { cause: h.id }));
    }
    // The other side's wish, together with relief for those it currently harms.
    if (motive && motive.v.kind !== 'grudge') {
      const harmed = ofKind(S, 'person').filter((q) => alive(S, q) && prop(S, q, 'ailing') && q !== h.actor)[0];
      if (harmed) out.push(endingFrom(S, [motive, { p: hero, v: { id: `rl:${h.id}`, kind: 'relief', desired: and(eq(harmed, 'alive', true), eq(harmed, 'ailing', false)), importance: 45, reasons: [{ type: 'relief', who: harmed }], about: harmed } }], 'other', { cause: h.id }));
    }
  }
  const seen = new Set();
  return out.filter((e) => { const k = canonical(normalize(e.condition)); if (seen.has(k) || contradictory(e.condition) || evaluate(S, e.condition)) return false; seen.add(k); e.signature = k; return true; });
}
export const causeOf = (S, def, v) => {
  const hit = def.past.find((h) => h.valueId === v.id) ?? def.past.find((h) => [h.target, h.facility, h.strands].includes(v.about) && h.valueId)
    ?? def.past.find((h) => h.facility && S.ents[v.about]?.lifeline === h.facility);
  return hit?.id ?? null;
};

export function checkEnding(S, def, ending, budget) { return solve(S, def, ending.condition, budget); }
export { newBudget, siteOfPlace };
