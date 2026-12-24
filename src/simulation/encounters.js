// Meetings on the road, assembled from who lives there, what they know and how dangerous the way is.
import { ent, one, from, to, prop, ofKind, isFree, placeOf, otherEnd, feels } from '../core/state.js';
import { stream } from '../core/rng.js';
import { known, cheapestOffer } from './actions.js';
import { infoTopic, nameOf } from '../language/describe.js';

export function startEncounter(ses, def, route) {
  const S = ses.S, r = stream(def.version, def.worldSeed, ses.playSeed, 'encounter', ses.counters.encounter);
  const R = ent(S, route), here = placeOf(S, def.hero), next = otherEnd(S, route, here);
  const repeated = ses.recentRoutes.slice(0, 2).includes(route);
  const options = [];
  for (const c of ofKind(S, 'creature')) if (one(S, 'at', c) === route) options.push({ kind: 'creature', who: c, weight: 3 + R.props.danger });
  for (const p of ofKind(S, 'person')) if (p !== def.hero && isFree(S, p) && !one(S, 'staffs', p) && !one(S, 'accompanies', p) && [here, next].includes(placeOf(S, p)) && from(S, 'knows', p).some((x) => !known(S, x.to) && ent(S, x.to).disgraces !== p)) options.push({ kind: 'person', who: p, weight: 1.5 });
  const rate = Math.min(0.85, 0.2 + R.props.danger * 0.2) * (repeated ? 0.35 : 1);
  if (!options.length || !r.chance(rate)) return null;
  const pick = r.weighted(options, (o) => o.weight);
  return { kind: pick.kind, who: pick.who, to: next };
}
export function encounterActions(ses, def, P) {
  const S = ses.S, hero = def.hero, e = ent(S, P.who), n = nameOf(S, P.who);
  const caps = ent(S, hero).caps, has = (op) => caps.find((c) => c.op === op);
  const out = [];
  if (P.kind === 'creature') {
    const loot = to(S, 'ownedBy', P.who).map((x) => x.from);
    out.push({ id: 'fight', label: `${n}と戦う`, battle: P.who, kind: 'drive', target: P.who, means: { type: 'force' }, ops: [...loot.map((i) => ({ op: 'move', type: 'ownedBy', from: i, to: hero })), { op: 'retire', id: P.who }], notes: loot.length ? [`勝てば${loot.map((i) => nameOf(S, i)).join('や')}を引き取れる`] : ['勝てばこの道は静かになる'] });
    if (has('slip')) out.push({ id: 'slip', label: `「${has('slip').cardName}」ですり抜ける` });
    if (has('calm')) out.push({ id: 'calm', label: `「${has('calm').cardName}」でなだめて通る`, kind: 'soothe', target: P.who, means: { type: 'calm' }, ops: [{ op: 'retire', id: P.who }], notes: ['二度と行く手を塞がなくなる'] });
    const food = to(S, 'ownedBy', hero).map((x) => x.from).find((i) => ent(S, i).role === 'goods' && ent(S, i).tags.includes('life'));
    if (e.temper === 'hungry') out.push(food ? { id: 'feed', label: `${nameOf(S, food)}を投げ与えて通る`, kind: 'feed', target: P.who, means: { type: 'bargain' }, ops: [{ op: 'retire', id: food }] } : { id: 'feed', label: '食べ物を投げ与えて通る', disabled: '与えられる食べ物がない' });
    if (e.temper === 'wary') out.push({ id: 'wait', label: '身を低くし、去るのを待つ' });
    out.push({ id: 'back', label: '引き返す', back: true });
  } else {
    const i = from(S, 'knows', P.who).map((x) => x.to).filter((x) => !known(S, x) && ent(S, x).disgraces !== P.who).sort()[0];
    if (i) {
      const o = cheapestOffer(S, def, P.who, Math.max(0, 10 - feels(S, P.who, hero)));
      out.push({ id: 'listen', label: `${o.text && !o.unaffordable ? `${o.text}、` : ''}${infoTopic(S, def, i)}について聞く`, kind: 'learn', target: i, means: { type: 'consent' }, consent: P.who, ops: [...o.ops, { op: 'reveal', id: i, discovered: true }], ...(o.unaffordable ? { disabled: `${n}は${o.text}を求めている` } : {}) });
    }
    out.push({ id: 'pass', label: '会釈して通り過ぎる' });
  }
  return out;
}
export { prop };
