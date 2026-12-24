// After the ending: what became of people and places, and the chronicle of the hero's deeds.
import { ent, one, prop, ofKind, alive, placeOf, feels, to } from '../core/state.js';
import { evaluate } from '../core/expr.js';
import { nameOf, withRole, goalText, endingText, changeText, sentence, infoText, reasonText } from '../language/describe.js';

export function epilogue(ses, def) {
  const S = ses.S, hero = def.hero, e = ses.endings.find((x) => x.id === ses.over.ending);
  const n = (id) => nameOf(S, id);
  const people = ofKind(S, 'person').filter((p) => p !== hero && !ent(S, p).historic && ses.seen.includes(p)).map((p) => {
    const name = withRole(S, p);
    if (!alive(S, p)) return { name: n(p), text: `${name}は、この出来事の中で命を落とした。${n(hero)}はその名を忘れなかった。` };
    const lines = [];
    if (one(S, 'confinedIn', p)) lines.push(`${name}は、${n(one(S, 'confinedIn', p))}に捕らわれたままその後を過ごした`);
    else if (one(S, 'accompanies', p)) lines.push(`${name}は、その後も${n(hero)}の旅に付き合った`);
    else if (one(S, 'staffs', p)) lines.push(`${name}は、${n(one(S, 'staffs', p))}の持ち場を守り続けた`);
    else lines.push(`${name}は、${n(placeOf(S, p))}で日々を送った`);
    const got = ent(S, p).values.filter((v) => evaluate(S, v.desired) && !['secret', 'grudge', 'claim'].includes(v.kind) && ses.history.some((h) => h.diff.some((d) => d.key.startsWith(`${v.about}.`)))).sort((a, b) => b.importance - a.importance)[0];
    if (got) lines.push(`${goalText(S, def, got, got.kind === 'home' ? p : null)}という願いは叶っていた`);
    else if (prop(S, p, 'ailing')) lines.push('体の不調は最後まで残った');
    if (feels(S, p, hero) >= 50) lines.push(`${n(hero)}の話をするときは、いつも笑っていたという`);
    else if (feels(S, p, hero) <= -40) lines.push(`${n(hero)}の名を聞くと、今も顔を背ける`);
    return { name: n(p), text: lines.map(sentence).join('') };
  });
  const places = ofKind(S, 'place').filter((p) => ses.visited.includes(p)).map((p) => {
    const f = ofKind(S, 'facility').filter((x) => placeOf(S, x) === p && !ent(S, x).cell), x = to(S, 'at', p).map((r) => r.from).find((y) => ent(S, y).kind === 'phenomenon' && prop(S, y, 'strength') > 0);
    const l = [...f.map((y) => `${n(y)}は${prop(S, y, 'working') ? '動き続けた' : '止まったままだった'}`), ...(x ? [`${n(x)}が去ることはなかった`] : [])];
    return { name: n(p), text: l.length ? l.map(sentence).join('') : '変わらぬ景色が残った。' };
  });
  return { title: endingText(S, def, e, 'past'), text: `${n(hero)}は、${endingText(S, def, e, 'past')}。${n(placeOf(S, hero))}で、その行方を見届けた。`, people, places, chronicle: chronicle(ses, def) };
}
export function chronicle(ses, def) {
  return ses.history.filter((c) => c.seen || c.public || c.found).map((c) => ({ id: c.id, text: historyText(ses, def, c), causes: c.causedBy, enabled: c.enabledBy }));
}
export function historyText(ses, def, c) {
  const S = ses.S, n = (id) => nameOf(S, id), known = c.seen || c.public;
  const own = c.actor === def.hero;
  const how = { force: '力で押し通し、', slip: '人目を忍んで、', debate: '理を説いて、', calm: '怒りを鎮めて、', leverage: '秘密を突きつけて、', authority: '地位の力で、', bargain: '取引のうえで、' }[c.means] ?? '';
  let t;
  if (c.kind === 'thanks') t = `${n(c.actor)}が礼にと、手持ちの${def.frame.coin}を分けてくれた`;
  else if (c.kind === 'stop') t = `${n(def.hero)}が${n(c.target)}を思いとどまらせた`;
  else if (c.kind === 'service' || c.kind === 'lesson') t = `${n(def.hero)}が${c.label}`;
  else if (c.kind === 'tell') t = `${n(def.hero)}が、知り得たことを伝えた`;
  else if (c.kind === 'drive') t = `${n(def.hero)}が${n(c.target)}を退けた`;
  else if (c.kind === 'soothe' || c.kind === 'feed') t = `${n(def.hero)}が${n(c.target)}をなだめ、道を通った`;
  else if (c.kind === 'finalize') t = `${n(def.hero)}が、${n(c.place)}で事の行方を見届けた`;
  else if (c.kind === 'go') t = `${n(c.actor)}が${n(c.ops[0].to)}へ向かった`;
  else {
    const doer = own && ['staff', 'recruit', 'part'].includes(c.kind) ? { ...c, actor: c.target } : c;
    t = (own ? '' : '') + changeText(S, def, { ...doer, person: c.person ?? (c.kind === 'give' ? c.ops[0]?.to : null) }, { actorKnown: known });
    if (own && how) t = t.replace(`${n(def.hero)}が`, `${n(def.hero)}が${how}`);
  }
  const v = !own && known && c.motiveIds.length ? S.ents[c.actor]?.values?.find((x) => x.id === c.motiveIds[0]) : null;
  if (v && !['secret', 'grudge', 'claim'].includes(v.kind) && feels(S, c.actor, def.hero) >= 0) t += `。「${goalText(S, def, v, null, 'want')}」との思いからだった`;
  return sentence(t);
}
export function disclosure(ses, def) { // full truth, only on request after the ending
  const S = ses.S;
  return { past: def.past.map((h) => `${changeText(S, def, h)}。${reasonText(S, def, h)}。`), infos: ofKind(S, 'info').filter((i) => !prop(S, i, 'discovered') && !prop(S, i, 'public')).map((i) => infoText(S, def, i)), endings: ses.endings.map((e) => endingText(S, def, e)), bonds: Object.values(S.rels).filter((r) => r.type === 'feels' && Math.abs(r.value) >= 45).map((r) => `${nameOf(S, r.from)} → ${nameOf(S, r.to)}：${r.value > 0 ? '好意' : '反感'}`) };
}
