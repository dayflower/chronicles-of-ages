// Inspection of a copied session. DOM-free, so tools and tests can use it as well.
import { ent, one, ofKind, dropIndex, alive, placeOf, from, to } from '../core/state.js';
import { evaluate, explain, satisfaction, utility } from '../core/expr.js';
import { settle } from '../core/physics.js';
import { capHolders, stepsToward } from '../core/writers.js';
import { bestReaction } from '../simulation/reactions.js';
import { refreshEndings, observe, syncDeck, reduce, start } from '../simulation/session.js';
import { impossible } from '../core/regress.js';
import { known } from '../simulation/actions.js';

export const copySession = (ses) => structuredClone(ses);

// Edits a copy, then rebuilds indexes and every dependent condition.
export function editProperty(def, ses, id, key, value) {
  const next = structuredClone(ses);
  const e = next.S.ents[id];
  if (!e || !Object.hasOwn(e.props, key) || typeof e.props[key] !== typeof value) throw new Error('存在しない項目、または型の違う値です');
  e.props[key] = value;
  return reevaluate(def, next);
}
export function editRelation(def, ses, id, add) {
  const next = structuredClone(ses), m = id.match(/^(\w+):(\w+)>(\w+)$/);
  if (!m || !next.S.ents[m[2]] || !next.S.ents[m[3]]) throw new Error('関係は type:from>to で指定してください');
  if (add) next.S.rels[id] = { id, type: m[1], from: m[2], to: m[3], ...(m[1] === 'feels' ? { value: 50 } : {}) }; else delete next.S.rels[id];
  return reevaluate(def, next);
}
function reevaluate(def, ses) {
  dropIndex(ses.S);
  const log = [];
  settle(ses.S, def, log);
  syncDeck(ses, def); observe(ses, def); refreshEndings(ses, def, null);
  return { session: ses, fired: log.map((d) => ({ key: d.k === 'prop' ? `${d.id}.${d.key}` : d.id, before: d.before?.value ?? d.before, after: d.after?.value ?? d.after })) };
}
export function inspect(def, ses) {
  const S = ses.S;
  const verdict = (e) => { const x = explain(S, e); return { ok: x.ok, degree: Math.round(satisfaction(S, e) * 100) / 100, reads: x.keys, misses: x.misses }; };
  return {
    seeds: { version: def.version, world: def.worldSeed, play: ses.playSeed, candidate: def.candidate, attempt: def.attempt }, params: def.frame.params, frame: { medium: def.frame.medium.id, principles: def.frame.principles.map((p) => p.id), needs: def.frame.needs.map((n) => n.id), substances: def.frame.substances, sapients: def.frame.sapients.map((s) => s.id) },
    quality: def.quality, report: def.report, notes: def.notes, influences: def.influences, accident: def.accident, laws: def.laws,
    entities: Object.values(S.ents).map((e) => ({ id: e.id, kind: e.kind, name: e.name, props: e.props, tags: e.tags, origin: def.origins[e.originId] ?? null, dependsOn: e.req ? { expr: e.req, ...verdict(e.req) } : e.drive ? { expr: e.drive, ...verdict(e.drive) } : null, gone: Boolean(e.gone) })),
    relations: Object.values(S.rels),
    people: ofKind(S, 'person').filter((p) => alive(S, p)).map((p) => ({ id: p, name: ent(S, p).name, place: placeOf(S, p), drives: ent(S, p).drives, utility: Math.round(utility(S, p) * 10) / 10, values: ent(S, p).values.map((v) => ({ ...v, ...verdict(v.desired), steps: stepsToward(S, v.desired).map((d) => `${d.kind}:${d.target}`) })), next: bestReaction(S, def, p) })),
    past: def.past,
    hidden: ofKind(S, 'info').filter((i) => !known(S, i)).map((i) => ({ id: i, fact: ent(S, i).fact, change: ent(S, i).change, at: one(S, 'at', i), knownBy: to(S, 'knows', i).map((r) => r.from) })),
    blockedActions: ofKind(S, 'facility').filter((f) => !ent(S, f).cell && !evaluate(S, ['eq', ['prop', f, 'working'], ['const', true]])).flatMap((f) => stepsToward(S, ['eq', ['prop', f, 'working'], ['const', true]]).map((d) => ({ facility: f, kind: d.kind, target: d.target, site: d.site, holders: d.cap ? capHolders(S, d.cap, d.target).map((h) => h.who ?? h.via) : null, why: d.site !== placeOf(S, def.hero) ? '別の場所での行動' : d.cap && !capHolders(S, d.cap, d.target).length ? '能力の持ち主がいない' : null }))),
    endings: ses.endings.map((e) => ({ id: e.id, type: e.type, condition: e.condition, ...verdict(e.condition), discovered: e.discovered, discoverWhen: e.discoverWhen ?? null, bornFrom: e.bornFrom ?? null, impossible: impossible(S, e.condition), goals: e.goals, plans: e.plans })),
    history: ses.history, random: ses.counters, battle: ses.battle, commands: ses.commands,
  };
}
export const worldDump = (def, ses) => JSON.stringify({ definition: def, session: ses }, null, 1);
export function replay(def, playSeed, commands) {
  let ses = start(def, playSeed);
  for (const [i, c] of commands.entries()) { const r = reduce(def, ses, c); if (r.error) throw new Error(`操作${i}：${r.error}`); ses = r.session; }
  return ses;
}
export { from };
