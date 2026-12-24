// Stage 5-6: make every ending attainable in principle, then bind the hero, knowledge and growth.
import { ofKind, ent, one, prop, from, to, feels, alive, isFree, siteOfPlace, findPath, controllerPerson } from './support.js';
import { gain } from '../core/physics.js';
import { evaluate } from '../core/expr.js';
import { newBudget } from '../core/regress.js';
import { capHolders, siteOf } from '../core/writers.js';
import { bestReaction } from '../simulation/reactions.js';
import { endingCandidates, checkEnding, unmet } from './endings.js';
import { addPerson } from './structure.js';
import { obstructRemedy } from './conflict.js';
import { GenerationFailure } from './builder.js';
import { GEAR, GOODS, SKILL_ARTS, PRINCIPLES } from '../data/semantics.js';

const reachableFrom = (S, start) => ofKind(S, 'place').filter((p) => { const x = findPath(S, start, p); return x && !x.blocked.length; });

const hops = (S, hero, p) => findPath(S, siteOfPlace(S, hero), p)?.routes.length ?? 1;
export function chooseHero(b) {
  const S = b.S, r = b.rng('hero');
  const guilty = new Set(b.def.past.map((h) => h.actor));
  const scored = ofKind(S, 'person').filter((p) => isFree(S, p) && !S.ents[p].historic && !guilty.has(p)).map((p) => {
    const wants = unmet(S, p).filter((v) => v.importance >= 25);
    const near = reachableFrom(S, siteOfPlace(S, p)).length;
    const ties = b.def.past.filter((h) => h.victim === p || (h.actor && Math.abs(feels(S, p, h.actor)) >= 30) || (h.victim && feels(S, p, h.victim) >= 45)).length;
    return { p, s: wants.length && near >= 3 ? wants.reduce((n, v) => n + v.importance, 0) / 40 + ties - (one(S, 'staffs', p) ? 1 : 0) - (Object.values(S.rels).some((x) => x.type === 'heldBy' && x.to === p) ? 1 : 0) : 0 };
  }).filter((x) => x.s > 0);
  if (!scored.length) throw new GenerationFailure('hero', 'nobody has both a reason and room to act');
  const hero = r.weighted(scored, (x) => x.s * x.s).p, e = S.ents[hero];
  e.protagonist = true;
  if (one(S, 'staffs', hero)) { // the hero leaves the post; somebody qualified must replace them
    const f = one(S, 'staffs', hero), site = siteOfPlace(S, f);
    b.apply({ op: 'unlink', type: 'staffs', from: hero, to: f });
    const next = addPerson(b, r, { role: 'staff', home: site, skills: [S.ents[f].principle] }, { roles: ['replacement'], parents: [hero] });
    b.link('at', next, site); b.link('staffs', next, f);
    if (one(S, 'controlledBy', f) === hero) b.apply({ op: 'move', type: 'controlledBy', from: f, to: next });
  }
  for (const v of e.values) if (v.kind === 'duty') v.kind = 'devotion';
  b.settle();
  b.def.hero = hero;
  return hero;
}

function placeHelper(b, r, need, index) {
  const S = b.S, T = S.ents[need.target];
  const tag = ['facility', 'source', 'route', 'phenomenon', 'person'].includes(T.kind) ? null : undefined;
  const sealed = need.cap === 'unseal';
  const lock = sealed ? `lock:${need.target}` : null;
  if (lock && !T.tags.includes(lock)) T.tags.push(lock);
  const filter = sealed ? { tag: lock } : T.kind === 'facility' ? { tag: T.cell ? 'cell' : T.principle } : T.kind === 'route' ? { tag: T.tags[0] } : T.kind === 'person' ? { kind: ['person'] } : { tag: T.kind === 'source' ? T.substance : T.tags.find((t) => t !== 'blight') };
  const cap = { op: need.cap, filter };
  if (tag === undefined) return false;
  const hero = b.def.hero, near = reachableFrom(S, siteOfPlace(S, hero));
  const suitable = ofKind(S, 'person').filter((p) => alive(S, p) && p !== hero && p !== need.target && !b.def.past.some((h) => h.actor === p && h.target === need.target));
  const asItem = sealed || r.chance(0.5);
  if (!asItem) {
    // The holder must have had a reason not to act already: no stake, or no way to get there.
    const pool = suitable.filter((p) => { const g = gain(S, b.def, p, need.ops) ?? 0; return g <= 4 || !isFree(S, p); });
    const p = pool.length ? r.weighted(pool, (q) => ({ mender: 4, healer: need.cap === 'heal' ? 9 : 1, teacher: 3, scholar: 2 }[S.ents[q].role] ?? 1) * (near.includes(siteOfPlace(S, q)) ? 1 + hops(S, hero, siteOfPlace(S, q)) : 2)) : null;
    if (p) { S.ents[p].caps.push({ ...cap, sourceId: p }); return true; }
  }
  const owners = suitable.filter((p) => (gain(S, b.def, p, need.ops) ?? 0) <= 4);
  const sealer = sealed && controllerPerson(S, need.target);
  const i = b.add('item', { role: sealed ? 'key' : 'tool', of: need.target, tags: [sealed ? 'key' : 'tool', ...T.tags.filter((t) => !t.startsWith('lock:')).slice(0, 2)], worth: 25, caps: [cap], battle: !sealed && r.chance(0.6), props: {} }, 'solution', { parents: [need.target], constraints: [`enables:${need.cap}`] });
  const holder = sealed && sealer && index === 0 && sealer !== hero ? sealer : owners.length && r.chance(0.65) ? r.pick(owners) : null;
  if (holder) b.link('ownedBy', i, holder); else b.link('at', i, r.weighted(near.length ? near : ofKind(S, 'place'), (p) => hops(S, hero, p) ** 2));
  return true;
}

// Works backwards from the shortest remedy until reaching the main goal takes a real journey.
export function deepen(b) {
  const r = b.rng('deepen'), hero = b.def.hero, want = b.def.frame.params.depth + 3;
  for (let i = 0; i < 5; i++) {
    const main = b.def.endings.find((e) => e.type === 'own');
    const plan = [...main.plans].sort((x, y) => x.length - y.length)[0];
    if (plan.length >= want) break;
    const value = b.S.ents[hero].values.find((v) => v.id === main.goals[0].valueId);
    const near = reachableFrom(b.S, siteOfPlace(b.S, hero)).length;
    const ok = b.trial(() => {
      if (!obstructRemedy(b, r, hero, value, plan)) return null;
      if (!isFree(b.S, hero) || reachableFrom(b.S, siteOfPlace(b.S, hero)).length < Math.min(3, near)) return null;
      ensureEndings(b, i + 1);
      return b.def.endings.some((e) => e.type === 'own' && e.goals[0].valueId === value.id);
    });
    if (!ok) b.notes.push({ stage: 'deepen', rejected: i });
  }
}

export function ensureEndings(b, pass = 0) {
  const r = b.rng('solution', '', pass), S = b.S, { params } = b.def.frame;
  const budget = newBudget();
  budget.nodes = 2000;
  const kept = [];
  for (const e of endingCandidates(S, b.def, b.def.hero)) {
    if (kept.length >= 5) break;
    let res = checkEnding(S, b.def, e, budget);
    for (let fix = 0; fix < 3 && !res.ok && res.missing.length; fix++) { // local repair, at most three times
      for (const m of res.missing) placeHelper(b, r, { ...m, ops: opsFor(m) }, 0);
      res = checkEnding(S, b.def, e, budget);
    }
    if (res.ok && !['own', 'whole'].includes(e.type) && Math.min(...res.plans.map((p) => p.length)) < 2) { b.notes.push({ stage: 'endings', rejected: `${e.type}: trivial` }); continue; }
    if (!res.ok) { b.notes.push({ stage: 'endings', rejected: e.type, budget: budget.used }); continue; }
    e.plans = res.plans.map((p) => p.map(({ kind, target, who, via }) => ({ kind, target, who, via })));
    e.missing = res.missing;
    kept.push(e);
    // Offer a second route through some obstacles by adding a different provider.
    for (const m of res.missing) if (r.chance(params.spare)) placeHelper(b, r, { ...m, ops: opsFor(m) }, 1);
  }
  if (!kept.some((e) => e.type === 'own' || e.type === 'whole')) throw new GenerationFailure('endings', budget.exhausted ? 'search budget exhausted' : 'no attainable ending for the hero');
  // Every sealed or broken thing in the past should have at least one remedy somewhere.
  for (const h of b.def.past) if (h.valueId) {
    const op = { break: 'mend', seal: 'unseal', sicken: 'heal', surge: 'quell' }[h.kind];
    const target = h.kind === 'confine' ? one(S, 'confinedIn', h.target) : h.target;
    if ((op || h.kind === 'confine') && target && !capHolders(S, op ?? 'unseal', target).some((x) => !x.cap.natural) && r.chance(params.spare)) placeHelper(b, r, { cap: op ?? 'unseal', target, ops: opsFor({ cap: op ?? 'unseal', target }) }, 1);
  }
  b.def.searchNodes = (b.def.searchNodes ?? 0) + budget.used;
  b.def.endings = kept.map((e, i) => ({ id: `en${i + 1}`, ...e }));
  return kept;
}
const opsFor = ({ cap, target }) => ({ mend: [{ op: 'set', id: target, key: 'broken', value: false }], unseal: [{ op: 'set', id: target, key: 'sealed', value: false }], heal: [{ op: 'set', id: target, key: 'treated', value: true }], quell: [{ op: 'set', id: target, key: 'quelled', value: true }], amplify: [{ op: 'add', id: target, key: 'capacity', delta: 1 }] }[cap] ?? []);

// Who knows what, and where traces remain. A secret is never its own only source.
export function placeKnowledge(b) {
  const S = b.S, r = b.rng('knowledge'), hero = b.def.hero;
  const near = reachableFrom(S, siteOfPlace(S, hero));
  const others = ofKind(S, 'person').filter((p) => alive(S, p) && p !== hero);
  const spread = (info, avoid, preferred = []) => {
    const pool = others.filter((p) => !avoid.includes(p));
    const first = preferred.find((p) => pool.includes(p) && near.includes(siteOfPlace(S, p)));
    const list = [first, ...r.sample(pool.filter((p) => near.includes(siteOfPlace(S, p))), 1), ...r.sample(pool, 1)].filter(Boolean);
    for (const p of new Set(list.slice(0, 2))) b.link('knows', p, info);
  };
  for (const h of b.def.past.filter((x) => x.valueId)) {
    const targetSite = siteOf(S, h.route ?? h.target);
    if (h.actor) {
      const cause = b.add('info', { tags: ['cause'], fact: 'cause', change: h.id, disgraces: ['break', 'take', 'usurp', 'confine'].includes(h.kind) && !h.public ? h.actor : null, props: { discovered: false, public: h.public, evidence: false } }, 'knowledge', { parents: [h.actor] });
      b.link('knows', h.actor, cause);
      if (!h.public) { spread(cause, [h.actor], [h.victim]); if (targetSite && r.chance(0.7)) b.link('at', cause, targetSite); }
      const motive = b.add('info', { tags: ['motive'], fact: 'motive', change: h.id, props: { discovered: false, public: false, evidence: false } }, 'knowledge', { parents: [h.actor] });
      b.link('knows', h.actor, motive);
      spread(motive, [h.actor], from(S, 'kin', h.actor).map((x) => x.to));
      if (r.chance(0.4)) b.link('at', motive, S.ents[h.actor].home);
    } else {
      b.add('info', { tags: ['cause'], fact: 'cause', change: h.id, disgraces: null, props: { discovered: true, public: true, evidence: false } }, 'knowledge');
    }
  }
  for (const n of ofKind(S, 'info')) if (S.ents[n].fact === 'deed') { spread(n, [b.def.past.find((h) => h.id === S.ents[n].change).actor]); const hidden = Object.values(S.ents).find((e) => e.hides === n); if (hidden && hidden.kind !== 'item') b.link('at', n, siteOf(S, hidden.id)); }
  const knowable = [];
  for (const p of ofKind(S, 'person')) for (const [i, c] of (S.ents[p].caps ?? []).entries()) if (p !== hero && alive(S, p)) knowable.push({ who: p, cap: c, index: i });
  for (const i of ofKind(S, 'item')) for (const c of S.ents[i].caps ?? []) knowable.push({ item: i, cap: c });
  for (const k of knowable) { const n = b.add('info', { tags: ['lead'], fact: 'means', holder: k.who ?? k.item, cap: k.cap, props: { discovered: false, public: false, evidence: false } }, 'knowledge'); spread(n, [k.who].filter(Boolean)); }
  for (const x of ofKind(S, 'route')) if (S.ents[x].props.hidden) { const n = b.add('info', { tags: ['lead'], fact: 'route', route: x, props: { discovered: false, public: false, evidence: false } }, 'knowledge'); spread(n, []); b.link('at', n, S.ents[x].a); }
  for (const l of b.def.laws) { const known = r.chance(0.5); const n = b.add('info', { tags: ['law'], fact: 'law', law: l.id, props: { discovered: known, public: known, evidence: false } }, 'knowledge'); if (!known) spread(n, []); }
}

export function addBypass(b) { // an undiscovered way round some closed routes, found by exploration
  const S = b.S, r = b.rng('bypass');
  for (const x of ofKind(S, 'route')) {
    const e = S.ents[x];
    if (!(e.props.broken || e.props.sealed || to(S, 'blocks', x).length) || !r.chance(b.def.frame.params.spare * 0.7)) continue;
    const id = b.add('route', { a: e.a, b: e.b, oneway: r.chance(0.2), span: false, bypass: x, tags: ['terrain'], props: { broken: false, sealed: false, hidden: true, danger: 2 + r.int(2) } }, 'map', { parents: [x], constraints: ['alternative-route'] });
    b.def.origins[S.ents[id].originId].roleIds.push('bypass');
  }
}

export function addGrowth(b) {
  const S = b.S, r = b.rng('growth'), hero = b.def.hero, { principles, tags } = b.def.frame;
  const near = reachableFrom(S, siteOfPlace(S, hero));
  const folk = ofKind(S, 'person').filter((p) => p !== hero && isFree(S, p));
  const close = folk.filter((p) => near.includes(siteOfPlace(S, p)));
  if (!close.length) throw new GenerationFailure('growth', 'nobody within reach at the start');
  const hosts = () => (r.chance(0.35) ? ofKind(S, 'facility').filter((f) => !S.ents[f].cell && prop(S, f, 'working') && near.includes(siteOfPlace(S, f))) : []);
  for (const service of ['hone', 'relinquish', 'hone']) { const f = hosts(); const host = f.length ? r.pick(f) : r.pick(service === 'relinquish' ? close : folk); (S.ents[host].services ??= []).includes(service) || S.ents[host].services.push(service); }
  const e = S.ents[hero];
  if (!e.skills.length || r.chance(0.5)) e.skills = [...new Set([...e.skills, r.pick(principles).id])];
  const arts = SKILL_ARTS.filter((a) => a.tags.some((t) => tags.includes(t)));
  const pool = arts.length ? arts : SKILL_ARTS;
  e.arts = [r.pick(pool).op];
  const lessons = r.shuffle([...principles.map((p) => ({ principle: p.id })), ...SKILL_ARTS.map((a) => ({ art: a.op }))]).filter((l) => !e.arts.includes(l.art));
  for (const [i, l] of lessons.slice(0, r.range(2, 4)).entries()) {
    const t = i === 0 ? r.pick(close) : l.principle && folk.some((p) => S.ents[p].skills.includes(l.principle)) ? r.pick(folk.filter((p) => S.ents[p].skills.includes(l.principle))) : r.pick(folk);
    S.ents[t].teaches ??= l;
  }
  const gear = r.shuffle(GEAR);
  const start = gear.splice(gear.findIndex((g) => g.lean === 'damage'), 1)[0];
  const add = (g, role = 'gear') => b.add('item', { role, noun: g.word, lean: g.lean, battle: role === 'gear', tags: [role, ...g.tags], worth: role === 'gear' ? 20 + r.int(4) * 5 : 8 + r.int(3) * 4, props: {} }, 'economy');
  b.link('ownedBy', add(start), hero);
  for (const g of gear.slice(0, r.range(5, 7))) { const i = add(g); if (r.chance(0.6)) b.link('ownedBy', i, r.weighted(folk, (p) => (S.ents[p].role === 'trader' ? 4 : 1))); else b.link('at', i, r.pick(ofKind(S, 'place'))); }
  for (const g of r.sample(GOODS, r.range(5, 7))) { const i = add(g, 'goods'); const n = r.next(); if (n < 0.3) b.link('ownedBy', i, hero); else if (n < 0.65) b.link('ownedBy', i, r.pick(folk)); else b.link('at', i, r.pick(near)); }
  if (b.def.frame.coin) S.ents[hero].props.coin = 15 + r.int(4) * 5;
  S.ents[hero].capsBase = [];
}

export function addCreatures(b) {
  const S = b.S, r = b.rng('creatures'), { medium } = b.def.frame;
  const wild = ofKind(S, 'route').filter((x) => S.ents[x].props.danger > 0);
  const loot = ofKind(S, 'item').filter((i) => S.ents[i].role === 'gear' && one(S, 'at', i));
  for (const x of r.shuffle(wild).slice(0, 10)) {
    const blight = ofKind(S, 'phenomenon').find((y) => has2(S, y, x));
    const c = b.add('creature', { noun: r.pick(medium.beasts), touched: blight ?? (r.chance(0.35) ? r.pick(ofKind(S, 'phenomenon')) : null), temper: r.pick(['hungry', 'territorial', 'wary']), tags: ['wild', ...medium.tags], danger: S.ents[x].props.danger, props: { alive: true } }, 'encounter', { parents: [x] });
    b.link('at', c, x);
    if (loot.length && r.chance(0.3)) b.link('ownedBy', loot.pop(), c);
  }
}
const has2 = (S, y, x) => Boolean(S.rels[`blocks:${y}>${x}`]);

// People who would solve everything unprompted make the past implausible; they lose the means, not the wish.
export function calmStart(b) {
  const S = b.S;
  for (const p of ofKind(S, 'person')) {
    if (p === b.def.hero) continue;
    for (let i = 0; i < 4; i++) {
      const act = bestReaction(S, b.def, p);
      if (!act) break;
      const own = act.via === p ? S.ents[p].caps.findIndex((c) => c.op === act.delta.cap) : -1;
      if (own >= 0) S.ents[p].caps.splice(own, 1);
      else if (S.ents[act.via]?.kind === 'item') b.apply({ op: 'move', type: 'at', from: act.via, to: siteOfPlace(S, p) });
      else { (S.ents[p].resigned ??= []).push(act.key); }
    }
  }
}
export { PRINCIPLES, evaluate, ent };
