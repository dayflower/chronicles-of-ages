// Session -> ViewModel. The only door to the presentation layer; undiscovered facts never pass.
import { ent, one, to, from, prop, ofKind, alive, placeOf, feels, routeBlockers, otherEnd, routesAt, has } from '../core/state.js';
import { evaluate, explain } from '../core/expr.js';
import { situations, known } from './actions.js';
import { interceptOptions } from './session.js';
import { encounterActions } from './encounters.js';
import { epilogue, historyText, chronicle, disclosure } from './epilogue.js';
import { cardOf, preview, playable } from '../combat/battle.js';
import { upgraded } from '../combat/cards.js';
import { nameOf, infoText, infoTopic, endingText, goalText, leafText, valueReason, capText, changeText, sentence, frameOf } from '../language/describe.js';

export function project(ses, def, viewer = {}) {
  const S = ses.S, hero = def.hero, H = ent(S, hero), here = placeOf(S, hero), n = (id) => nameOf(S, id);
  const seen = new Set(ses.seen);
  if (ses.battle) return { mode: 'battle', ...head(ses, def), battle: battleView(ses, def) };
  const events = ses.over ? [] : situations(ses, def);
  const wants = H.values.filter((v) => !evaluate(S, v.desired) && v.importance >= 25).sort((a, b) => b.importance - a.importance);
  const view = {
    mode: ses.over ? 'epilogue' : 'field', ...head(ses, def), notice: ses.notice,
    hero: { name: H.name, role: H.roleWord, body: def.frame.sapients.find((s) => s.id === H.sapient).word, coin: def.frame.coin ? { name: def.frame.coin, n: prop(S, hero, 'coin') } : null, ailing: Boolean(prop(S, hero, 'ailing')) },
    objective: wants[0] ? goalText(S, def, wants[0], wants[0].kind === 'home' ? null : wants[0].kind === 'relic' ? hero : null) : null,
    place: { id: here, name: n(here), exits: exits(ses, def, here, seen), people: ofKind(S, 'person').filter((p) => p !== hero && alive(S, p) && placeOf(S, p) === here).map((p) => ({ id: p, name: n(p), role: ent(S, p).roleWord, sapient: ent(S, p).sapient, mate: has(S, 'accompanies', p, hero), captive: Boolean(one(S, 'confinedIn', p)), ailing: Boolean(prop(S, p, 'ailing')) })) },
    events: events.map((e) => ({ id: e.id, title: e.title, count: e.actions.filter((a) => !a.disabled).length, topic: e.topic })),
    map: mapView(ses, def, here, seen),
    deck: ses.deck.map((c) => ({ id: c.id, ...cardView(def, S, upgraded(def.cards[c.defId], c.numericUpgrades)), level: c.numericUpgrades, origin: cardOrigin(S, def, def.cards[c.defId]) })),
    items: to(S, 'ownedBy', hero).map((r) => itemView(S, def, r.from)),
    people: ofKind(S, 'person').filter((p) => p !== hero && !ent(S, p).historic && seen.has(p)).map((p) => ({ id: p, name: n(p), role: ent(S, p).roleWord, body: def.frame.sapients.find((s) => s.id === ent(S, p).sapient).word, sapient: ent(S, p).sapient, alive: alive(S, p), place: ses.visited.includes(placeOf(S, p)) || known(S, ofKind(S, 'info').find((i) => ent(S, i).holder === p) ?? '') ? n(placeOf(S, p)) : null, feeling: feelWord(feels(S, p, hero)), ties: from(S, 'kin', p).filter((r) => r.to === hero || seen.has(r.to)).map((r) => `${n(r.to)}の身内`), office: to(S, 'heldBy', p).filter((r) => seen.has(r.from)).map((r) => n(r.from)) })),
    records: ofKind(S, 'info').filter((i) => known(S, i)).map((i) => ({ id: i, topic: infoTopic(S, def, i), text: infoText(S, def, i), evidence: Boolean(prop(S, i, 'evidence')), public: Boolean(prop(S, i, 'public')) })),
    wishes: wants.map((v) => ({ text: goalText(S, def, v, v.kind === 'relic' || v.kind === 'office' ? hero : null), why: valueReason(S, v, n(hero)) })),
    chronicle: chronicle(ses, def), endings: endingViews(ses, def, here, seen), pending: null,
  };
  if (ses.over) return { ...view, epilogue: epilogue(ses, def), disclosure: viewer.disclose ? disclosure(ses, def) : null };
  view.pending = pendingView(ses, def, events);
  return view;
}
const head = (ses, def) => ({ title: def.title, subtitle: def.subtitle, seeds: { v: def.version, w: def.worldSeed, p: ses.playSeed }, stats: ses.stats });
const feelWord = (v) => (v >= 60 ? '深く信頼している' : v >= 30 ? '親しみを感じている' : v >= 10 ? '好ましく思っている' : v > -15 ? '様子を見ている' : v > -45 ? '警戒している' : '敵意を抱いている');

function exits(ses, def, here, seen) {
  const S = ses.S;
  return routesAt(S, here).filter((r) => seen.has(r)).map((r) => {
    const R = ent(S, r), b = otherEnd(S, r, here), walls = routeBlockers(S, r).map((w) => ({ broken: '壊れていて渡れない', sealed: '閉ざされている', phenomenon: `${nameOf(S, w.id)}に覆われている` }[w.why]));
    const back = routesAt(S, b).includes(r);
    return { route: r, name: R.name, to: nameOf(S, b), visited: ses.visited.includes(b), open: !walls.length, why: walls.join('、'), danger: R.props.danger, warnings: [...(back ? [] : ['一方通行。この道からは戻れない']), ...(R.props.danger >= 2 ? ['危険が多い道'] : [])] };
  });
}
function mapView(ses, def, here, seen) {
  const S = ses.S;
  const places = ofKind(S, 'place').filter((p) => ses.knownPlaces.includes(p) || ses.over).map((p) => ({ id: p, name: nameOf(S, p), ...def.map.pos[p], visited: ses.visited.includes(p), here: p === here, trouble: ofKind(S, 'facility').some((f) => seen.has(f) && !ent(S, f).cell && placeOf(S, f) === p && !prop(S, f, 'working')), facility: ofKind(S, 'facility').some((f) => seen.has(f) && placeOf(S, f) === p), blight: to(S, 'at', p).some((r) => ent(S, r.from).kind === 'phenomenon' && seen.has(r.from) && prop(S, r.from, 'strength') > 0), mark: ses.endings.some((e) => e.discovered && e.satisfied && e.finalAction.place === p) }));
  const ids = new Set(places.map((p) => p.id));
  const routes = ofKind(S, 'route').filter((r) => { const e = ent(S, r); return !e.props.hidden && (seen.has(r) || ses.over) && ids.has(e.a) && ids.has(e.b); }).map((r) => { const e = ent(S, r), w = routeBlockers(S, r); return { id: r, name: e.name, a: e.a, b: e.b, oneway: e.oneway, span: e.span, blocked: w[0]?.why ?? null, near: e.a === here || (e.b === here && !e.oneway) }; });
  return { width: def.map.width, height: def.map.height, terrain: def.map.terrain, seed: def.worldSeed, places, routes };
}
export function effectText(def, e) {
  const s = e.statusId && def.statuses.find((x) => x.id === e.statusId);
  const main = { damage: `${e.fixedAmount}ダメージ`, block: `防御${e.fixedAmount}`, heal: `HPを${e.fixedAmount}回復`, draw: `${e.fixedAmount}枚引く`, energy: `エネルギー＋${e.fixedAmount}`, lose: `自分のHPを${e.fixedAmount}失う`, status: s ? `${e.target === 'foe' ? '相手に' : ''}「${s.name}」${e.fixedAmount}` : '' }[e.op];
  if (!e.when) return main;
  const w = def.statuses.find((x) => x.id === e.when.statusId);
  return `${e.when.holder === 'foe' ? '相手' : '自分'}に「${w.name}」があれば${e.consume ? `${e.consume}消費し` : ''}さらに${main}`;
}
export const statusText = (s) => ({ burnout: `手番の始めに${s.amount}ダメージを受ける`, weaken: `与えるダメージが${s.amount}減る`, expose: `攻撃を受けるたび${s.amount}多く傷つく`, might: `与えるダメージが${s.amount}増える`, shell: `手番の始めに防御${s.amount}を得る`, insight: `手番の始めに${s.threshold}つ消費し、エネルギー＋${s.amount}と1枚引く` }[s.effect] + (s.decay ? '。毎ターン1減る' : ''));
export function cardView(def, S, c) {
  const g = c.guard && def.statuses.find((s) => s.id === c.guard.statusId);
  return {
    defId: c.id, name: c.name, cost: c.cost, kind: c.kind, passive: c.passive,
    guard: g ? `${c.guard.holder === 'foe' ? '相手' : '自分'}に「${g.name}」があるとき` : null,
    lines: [...c.effects, ...c.drawbacks].map((e) => effectText(def, e)), icon: c.effects[0]?.op ?? 'block', ops: [...new Set(c.effects.map((e) => e.op))],
    uses: c.caps.map((x) => capText(S, def, x)), terms: [...new Set([...c.effects.flatMap((e) => [e.statusId, e.when?.statusId]), c.guard?.statusId].filter(Boolean))].map((id) => { const s = def.statuses.find((x) => x.id === id); return { name: s.name, text: statusText(s) }; }),
  };
}
function cardOrigin(S, def, c) {
  const h = nameOf(S, def.hero);
  if (c.kind === 'item') { const e = S.ents[c.sourceId]; return `${h}が携える${e.name}。`; }
  if (c.kind === 'person') return `旅を共にする${nameOf(S, c.sourceId)}の力。`;
  if (c.kind === 'memory') return '旅の中で身に刻まれた経験。';
  if (c.kind === 'basic') return `${def.frame.sapients.find((s) => s.id === S.ents[def.hero].sapient).word}である${h}の体に備わる動き。`;
  const p = def.frame.principles.find((x) => c.sourceId === `skill:${x.id}`);
  return p ? `この地の${p.word}の技。${p.staff}たちが受け継いできた。` : '身を守るために覚えた術。';
}
function itemView(S, def, i) {
  const e = ent(S, i);
  const why = { core: `${nameOf(S, e.of)}に欠かせない部品。`, key: `${nameOf(S, e.of)}を開けるためのもの。`, relic: e.giver ? `${nameOf(S, e.giver)}ゆかりの品。` : '誰かが大切にしてきた品。', spoil: '几帳面な字で、金と品の出入りが記されている。', goods: '取引に使える品。', gear: '戦いの役に立つ。', tool: '仕事のための道具。' }[e.role];
  return { id: i, name: e.name, battle: Boolean(e.battle), text: why, uses: (e.caps ?? []).map((c) => capText(S, def, c)), worth: e.worth, tradable: ['goods', 'gear', 'relic', 'tool', 'spoil'].includes(e.role) };
}
function endingViews(ses, def, here, seen) {
  const S = ses.S;
  return ses.endings.filter((e) => e.discovered).map((e) => {
    const leaves = (e.condition[0] === 'and' ? e.condition.slice(1) : [e.condition]).filter((x) => !(x[0] === 'eq' && x[1][2] === 'alive'));
    const hidden = (x) => JSON.stringify(x).match(/"((?:pe|fc|so|it|of|ph|rt)\d+)"/g)?.some((q) => !seen.has(q.slice(1, -1)) && q.slice(1, -1) !== def.hero);
    return {
      id: e.id, title: endingText(S, def, e), satisfied: e.satisfied, born: Boolean(e.bornFrom), lost: e.lost ? lostText(S, e.lost) : null,
      reasons: e.goals.map((g) => sentence(goalReason(S, def, g))), leaves: leaves.map((x) => ({ ok: Boolean(evaluate(S, x)), text: hidden(x) ? 'まだ見ぬ何かが整っている' : leafText(S, def, x) })),
      where: nameOf(S, e.finalAction.place), ready: e.satisfied && here === e.finalAction.place && !ses.over,
    };
  });
}
const lostText = (S, l) => ({ dead: `${nameOf(S, l.id)}はもうこの世にいない`, gone: `${nameOf(S, l.id)}は失われた`, exposed: 'すでに知れ渡ってしまった' }[l.why]);
function goalReason(S, def, g) {
  const h = nameOf(S, g.holder), r = g.reasons[0] ?? {};
  const base = valueReason(S, g, h);
  if (base) return base.replace(/。$/, '');
  return { justice: `${r.who ? `${nameOf(S, r.who)}の行い` : '真相'}を、うやむやにはできない`, peace: `恨みを残せば、同じことが繰り返される`, relief: `${nameOf(S, r.who)}が苦しみ続けている`, threat: `放っておけば${nameOf(S, r.who)}が危うい`, lovedNeeds: `${nameOf(S, r.who)}の暮らしがかかっている`, secret: `${h}には隠したいことがある` }[r.type] ?? `${h}がそれを望んでいる`;
}

function actionView(ses, def, a) {
  const S = ses.S, d = a.gains && `cd:${a.gains.startsWith('it') ? 'it' : 'pe'}:${a.gains}`, card = a.card ?? (def.cards[d] ? d : null);
  return { id: a.id, label: a.label, effects: a.effects ?? [], notes: a.notes ?? [], disabled: a.disabled ?? null, battle: Boolean(a.battle), means: a.means?.type ?? null, tradable: Boolean(a.tradable), who: a.consent ? nameOf(S, a.consent) : null, card: card ? cardView(def, S, def.cards[card]) : null };
}
function introText(ses, def) {
  const S = ses.S, hero = def.hero, H = ent(S, hero), n = (id) => nameOf(S, id);
  const v = H.values.filter((x) => !evaluate(S, x.desired)).sort((a, b) => b.importance - a.importance)[0];
  const lines = [`${n(placeOf(S, hero))}。${H.roleWord}の${H.name}は、足を止めた。`];
  if (v) {
    const T = S.ents[v.about];
    const state = { facility: `${T?.name}が止まってしまった。`, person: one(S, 'confinedIn', v.about) ? `${T?.name}が捕らわれている。` : `${T?.name}の体が日ごとに弱っている。`, item: `${T?.name}が手元から消えた。`, office: `${T?.name}の座を追われた。`, place: `故郷の${T?.name}へ帰る道が断たれている。`, phenomenon: `${T?.name}が迫っている。` }[T?.kind] ?? '';
    lines.push(state, valueReason(S, v, H.name) ? `${valueReason(S, v, H.name)}。` : '', `${goalText(S, def, v, v.kind === 'relic' ? null : null)}手立てを、探さなければならない。`);
  }
  return lines.join('');
}
function pendingView(ses, def, events) {
  const S = ses.S, P = ses.pending, n = (id) => nameOf(S, id);
  if (!P) return null;
  switch (P.type) {
    case 'event': { const e = events.find((x) => x.id === P.event); return e ? { type: 'event', event: e.id, title: e.title, text: e.text, intro: P.intro ? introText(ses, def) : null, actions: e.actions.map((a) => actionView(ses, def, a)) } : null; }
    case 'report': return { type: 'report', title: '変化', lines: P.changes.map((id) => ses.history.find((h) => h.id === id)).filter((c) => c && (c.seen || c.public)).map((c) => ({ text: historyText(ses, def, c), effects: outcomeLines(ses, def, c) })), endings: (ses.endingNews ?? []).map((x) => { const e = ses.endings.find((y) => y.id === x.id); return { how: x.how, title: endingText(S, def, e), where: n(e.finalAction.place) }; }) };
    case 'offer': return { type: 'offer', title: P.reason === 'thanks' ? `${n(P.from)}からの礼` : '身についたもの', text: P.reason === 'thanks' ? `${n(P.from)}が、${n(P.item)}を差し出した。` : 'この経験を、これからの戦いの糧にするだろうか。', card: P.card ? cardView(def, S, def.cards[P.card]) : null, item: P.item ? n(P.item) : null };
    case 'choose': return { type: 'choose', purpose: P.purpose, title: P.purpose === 'hone' ? 'カードを鍛える' : 'カードを手放す', text: P.purpose === 'hone' ? '効果量が増す。三度目の鍛錬ではコストも下がる。' : '手放した技や仲間、品に支えられていた選択肢も失われる。', cards: ses.deck.map((c) => ({ id: c.id, level: c.numericUpgrades, ...cardView(def, S, upgraded(def.cards[c.defId], c.numericUpgrades)), next: P.purpose === 'hone' && c.numericUpgrades < 3 ? cardView(def, S, upgraded(def.cards[c.defId], c.numericUpgrades + 1)) : null, max: P.purpose === 'hone' && c.numericUpgrades >= 3 })) };
    case 'intercept': { const f = frameOf(S, def, P.act.delta); return { type: 'intercept', title: `${n(P.act.who)}が動く`, text: `${n(P.act.who)}が${f.obj}${f.verb('dict')}つもりだ。今なら止められる。`, options: interceptOptions(ses, def, P) }; }
    case 'encounter': { const e = ent(S, P.who); return { type: 'encounter', title: P.kind === 'creature' ? `行く手の${e.name}` : `${n(P.route)}での出会い`, text: P.kind === 'creature' ? `${n(P.route)}で${e.name}が行く手を塞いだ。${{ hungry: '飢えた目でこちらを見ている。', territorial: '縄張りを譲る気はないようだ。', wary: 'こちらの出方をうかがっている。' }[e.temper]}` : `${n(P.route)}の途中で、${e.roleWord}の${e.name}と行き合った。`, options: encounterActions(ses, def, P).map((a) => ({ id: a.id, label: a.label, disabled: a.disabled, battle: Boolean(a.battle), notes: a.notes ?? [] })) }; }
    case 'prepare': return { type: 'prepare', title: `${n(P.foe)}との戦い`, text: '始まりの手札は決まっている。退いて備え直すこともできる。', deck: ses.deck.length };
    default: return null;
  }
}
function outcomeLines(ses, def, c) {
  const S = ses.S, seen = new Set(ses.seen), out = [];
  for (const d of c.diff) {
    const [id, key] = d.key.split('.'), n = nameOf(S, id);
    if (key && seen.has(id)) {
      if (key === 'working') out.push(d.after ? `${n}が動き出した` : `${n}が止まった`);
      if (key === 'ailing' && d.before !== null && id !== c.target) out.push(d.after ? `${n}が体を損なった` : `${n}が持ち直した`);
      if (key === 'strength') out.push(d.after > (d.before ?? 0) ? `${n}が強まった` : `${n}が弱まった`);
      if (key === 'alive' && c.kind !== 'slay') out.push(`${n}が命を落とした`);
    }
    if (key === 'discovered' && d.after) out.push(infoText(S, def, id));
    const m = d.key.match(/^(heldBy|confinedIn|feels|ownedBy):(\w+)>(\w+)$/);
    if (m && m[1] === 'heldBy' && d.after && c.kind !== 'appoint') out.push(`${nameOf(S, m[3])}が${nameOf(S, m[2])}を継いだ`);
    if (m && m[1] === 'confinedIn' && !d.after) out.push(`${nameOf(S, m[2])}が自由になった`);
    if (m && m[1] === 'feels' && m[3] === def.hero && Math.abs((d.after ?? 0) - (d.before ?? 0)) >= 5) out.push(`${nameOf(S, m[2])}の信頼が${(d.after ?? 0) > (d.before ?? 0) ? '増した' : '揺らいだ'}`);
    if (m && m[1] === 'ownedBy' && m[3] === def.hero && d.after && !['receive', 'pick', 'take'].includes(c.kind)) out.push(`${nameOf(S, m[2])}を手に入れた`);
  }
  return [...new Set(out)].slice(0, 7);
}

function battleView(ses, def) {
  const b = ses.battle, S = ses.S, p = b.outcome ? null : preview(def, b);
  const marks = (side) => def.statuses.filter((s) => b[side].statuses[s.id] > 0).map((s) => ({ name: s.name, n: b[side].statuses[s.id], text: statusText(s) }));
  return {
    turn: b.turn, outcome: b.outcome, loop: b.notice === 'loop', hero: { ...b.hero, name: nameOf(S, def.hero), sapient: ent(S, def.hero).sapient, energyMax: def.scale.energy, marks: marks('hero') },
    foe: { ...b.foe, name: b.enemy.name, sapient: ent(S, b.enemy.id)?.sapient ?? null, marks: marks('foe'), weakened: b.enemy.weakened || b.enemy.ailing },
    intent: p && { move: p.move, lines: p.effects.map((e) => effectText(def, { ...e, target: e.op === 'status' ? (e.target === 'foe' ? 'foe' : 'self') : e.target })).map((x) => x.replace('相手に', 'あなたに')), hpLoss: p.hpLoss, lethal: p.lethal, foeFalls: p.foeFalls, foeLoss: p.foeLoss },
    hand: b.hand.map((id) => { const c = cardOf(def, b.cards[id]), q = playable(def, b, id); return { id, ...cardView(def, S, c), ok: q.ok, why: { energy: 'エネルギー不足', guard: '条件未達' }[q.why] ?? null }; }),
    passives: b.passives.map((id) => cardOf(def, b.cards[id]).name + '：' + cardOf(def, b.cards[id]).effects.map((e) => effectText(def, e)).join('、')), draw: b.draw.length, discard: b.discard.length,
    log: b.log.slice(-6).filter((l) => l.op !== 'use').map((l) => logLine(def, l)),
  };
}
const logLine = (def, l) => ({ damage: `${l.label}：${l.n}ダメージ${l.blocked ? `（防御${l.blocked}）` : ''}`, block: `${l.label}：防御${l.n}`, heal: `${l.label}：${l.n}回復`, energy: `${l.label}：エネルギー＋${l.n}`, burn: `${l.label}：${l.n}ダメージ`, lose: `${l.label}：HP−${l.n}`, status: `${l.label}：「${def.statuses.find((s) => s.id === l.statusId)?.name}」${l.n}` }[l.op] ?? l.label);
export { explain, changeText };
