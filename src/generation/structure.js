// Stage 2-3: functions, their providers and dependencies, then roles and values. Entities are unnamed here.
import { ofKind, ent, prop, one, from, feels, siteOfPlace } from './support.js';
import { eq, rel, and } from '../core/expr.js';
import { calm } from '../core/writers.js';
import { OFFICE_TITLES, RELICS, SAPIENTS } from '../data/semantics.js';
import { makeLaws } from './frame.js';

export const staffedBy = (skill, f) => ['any', 'w', { kind: 'person', skill }, ['and', rel('staffs', ['var', 'w'], f), eq(['var', 'w'], 'ailing', false), ['not', rel('confinedIn', ['var', 'w'])]]];
export const suppliedBy = (sub, f) => ['any', 's', { kind: 'source', tag: sub }, ['and', rel('supplies', ['var', 's'], f), eq(['var', 's'], 'broken', false)]];

export function buildPlaces(b) {
  const r = b.rng('graph'), { params, medium } = b.def.frame;
  const ids = [];
  for (let i = 0; i < params.places; i++) ids.push(b.add('place', { tags: [...medium.tags], props: {} }, 'map', { constraints: ['8<=places<=12'] }));
  const degree = Object.fromEntries(ids.map((x) => [x, 0]));
  const edge = (a, c, extra = {}) => {
    const span = r.chance(0.45);
    degree[a]++; degree[c]++;
    return b.add('route', { a, b: c, oneway: false, span, tags: [span ? 'structure' : 'terrain'], ...extra, props: { broken: false, sealed: false, danger: Math.min(3, r.weighted([0, 1, 2], (d) => [2, 4, 3][d]) + (r.chance(params.danger) ? 1 : 0)) } }, 'map', { parents: [a, c] });
  };
  // A spanning tree guarantees latent connectivity; loops and one-way roads vary the shape.
  for (let i = 1; i < ids.length; i++) edge(r.weighted(ids.slice(0, i), (x) => (params.concentration > 0.5 ? 1 + degree[x] : 1 / (1 + degree[x]))), ids[i]);
  const linked = (a, c) => ofKind(b.S, 'route').some((x) => { const e = ent(b.S, x); return (e.a === a && e.b === c) || (e.a === c && e.b === a); });
  for (let i = 0; i < Math.round(params.loops * ids.length); i++) {
    const [a, c] = r.sample(ids, 2);
    if (!linked(a, c)) edge(a, c, { oneway: r.chance(0.2) });
  }
}

export function addBlight(b, x, place) {
  const id = b.add('phenomenon', { tags: ['blight', ...x.tags], blight: x, base: 0, ails: false, props: { strength: 0, surge: 0, quelled: false } }, 'function', { constraints: ['climate'] });
  b.link('at', id, place);
  return id;
}

export function buildFunctions(b) {
  const r = b.rng('functions'), { needs, principles, substances, blights, params } = b.def.frame;
  const places = r.shuffle(ofKind(b.S, 'place'));
  const spot = () => (params.concentration > 0.6 && r.chance(0.4) ? places[r.int(3)] : places[r.int(places.length)]);
  for (const x of blights.slice(0, r.chance(0.5) ? 2 : 1)) addBlight(b, x, r.pick(places));
  const sources = {};
  const queue = needs.map((need, i) => ({ need, depth: 0, principle: principles[i % principles.length] }));
  while (queue.length) {
    const { need, principle } = queue.shift();
    const f = b.add('facility', { tags: [principle.id, ...principle.tags, ...need.tags], need: need.id, principle: principle.id, props: { working: false, broken: false, sealed: false } }, 'function', { roles: [`provides:${need.id}`], constraints: ['need-provided'] });
    b.link('at', f, places.find((p) => !ofKind(b.S, 'facility').some((g) => g !== f && one(b.S, 'at', g) === p)) ?? spot());
    const kinds = r.sample(['supply', 'supply', 'staff', 'staff', 'core', 'shield'], params.depth + 1);
    const parts = [];
    if (kinds.includes('supply') || !kinds.includes('staff')) {
      const sub = substances.find((s) => s.principle === principle.id);
      if (!sources[sub.id] || r.next() > params.reuse + 0.35) {
        sources[sub.id] = b.add('source', { tags: ['source', sub.id, ...sub.tags], substance: sub.id, props: { capacity: 0, broken: false } }, 'function', { parents: [f], constraints: ['input-available'] });
        b.link('at', sources[sub.id], spot());
      }
      b.apply({ op: 'add', id: sources[sub.id], key: 'capacity', delta: 1 });
      b.link('supplies', sources[sub.id], f);
      parts.push(suppliedBy(sub.id, f));
    }
    if (kinds.includes('staff')) parts.push(staffedBy(principle.id, f));
    if (kinds.includes('core')) {
      const i = b.add('item', { role: 'core', of: f, tags: ['core', principle.id, ...principle.tags], worth: 30, props: {} }, 'function', { parents: [f] });
      b.link('at', i, one(b.S, 'at', f));
      parts.push(rel('at', i, one(b.S, 'at', f)));
    }
    if (kinds.includes('shield')) parts.push(calm(r.pick(ofKind(b.S, 'phenomenon'))));
    b.S.ents[f].req = and(...parts);
  }
  makeLaws(b);
}

const DRIVES = ['survival', 'loyalty', 'curiosity', 'aggression', 'empathy', 'profit', 'pride'];
export function addPerson(b, r, data = {}, origin = {}) {
  const { sapients } = b.def.frame;
  const sap = data.sapient ? SAPIENTS.find((s) => s.id === data.sapient) : r.pick(sapients);
  const drives = Object.fromEntries(DRIVES.map((d) => [d, Math.round((0.1 + r.next() * 0.9) * 100) / 100]));
  const p = b.add('person', { sapient: sap.id, tags: ['will', ...sap.tags], drives, skills: [], caps: [], role: null, values: [], lifeline: null, home: null, ...data, props: { alive: true, ailing: false, coin: b.def.frame.coin ? r.range(0, 4) * 5 : 0, ...data.props } }, 'role', origin);
  return p;
}

export function buildPeople(b) {
  const r = b.rng('people'), S = b.S, { params, principles } = b.def.frame;
  const places = ofKind(S, 'place');
  const slots = [];
  for (const f of ofKind(S, 'facility')) {
    if (JSON.stringify(S.ents[f].req).includes('"staffs"')) slots.push({ role: 'staff', facility: f });
    slots.push({ role: 'dependent', facility: f });
  }
  for (const s of ofKind(S, 'source')) slots.push({ role: 'keeper', source: s });
  slots.push({ role: 'healer' }, { role: 'trader' }, { role: 'scholar' }, { role: 'mender' });
  if (r.chance(0.6)) slots.push({ role: 'teacher' });
  if (r.chance(0.5)) slots.push({ role: 'hunter' });
  const cast = [];
  for (const slot of slots) {
    const reusable = cast.filter((p) => p.slots.length < 2 && !['staff', 'trader'].includes(slot.role) && !p.slots.some((x) => x.role === slot.role));
    let c = cast.length >= params.people || (reusable.length && r.chance(params.reuse * 0.5)) ? r.pick(reusable.length ? reusable : cast) : null;
    if (!c) { c = { id: addPerson(b, r, {}, { roles: [slot.role] }), slots: [] }; cast.push(c); }
    c.slots.push(slot);
  }
  while (cast.length < 6) cast.push({ id: addPerson(b, r, {}, { roles: ['common'] }), slots: [{ role: 'common' }] });
  for (const c of cast) {
    const p = S.ents[c.id];
    const main = c.slots.find((s) => s.role !== 'dependent') ?? c.slots[0];
    p.role = main.role;
    const anchor = main.facility ?? main.source;
    p.home = anchor && r.chance(0.8) ? siteOfPlace(S, anchor) : r.pick(places);
    b.link('at', c.id, p.home);
    for (const s of c.slots) {
      if (s.role === 'staff') { p.skills.push(S.ents[s.facility].principle); b.apply({ op: 'move', type: 'at', from: c.id, to: siteOfPlace(S, s.facility) }); b.link('staffs', c.id, s.facility); if (!one(S, 'controlledBy', s.facility)) b.link('controlledBy', s.facility, c.id); }
      if (s.role === 'dependent') p.lifeline = s.facility;
      if (s.role === 'keeper') b.link('controlledBy', s.source, c.id);
      if (s.role === 'teacher') p.skills.push(r.pick(principles).id);
    }
    p.skills = [...new Set(p.skills)];
  }
  // Someone else who could take over a post is what makes replacement a real option.
  for (const f of ofKind(S, 'facility')) if (r.chance(params.spare)) { const c = r.pick(cast); const k = S.ents[f].principle; if (!S.ents[c.id].skills.includes(k)) S.ents[c.id].skills.push(k); }
  const ids = cast.map((c) => c.id);
  const bond = (a, c, v) => { if (a !== c) { b.link('feels', a, c, v); b.link('feels', c, a, Math.max(-100, Math.min(100, v + r.range(-15, 10)))); } };
  for (const [a, c] of pairs(r.shuffle(ids)).slice(0, r.range(2, 3))) { b.link('kin', a, c); b.link('kin', c, a); bond(a, c, r.range(65, 95)); if (S.ents[a].lifeline === null && r.chance(0.5)) S.ents[a].lifeline = S.ents[c].lifeline; }
  for (let i = 0; i < ids.length; i++) { const [a, c] = r.sample(ids, 2); if (!feels(S, a, c)) bond(a, c, r.chance(0.75) ? r.range(25, 70) : -r.range(20, 50)); }
  for (let i = 0; i < params.factions; i++) {
    const g = b.add('faction', { tags: r.sample(b.def.frame.tags, 2), props: {} }, 'role');
    for (const p of r.sample(ids, r.range(2, 3))) if (!from(S, 'memberOf', p).length) b.link('memberOf', p, g);
  }
  const offices = params.factions ? r.range(1, 2) : Number(r.chance(0.4));
  for (let i = 0; i < offices; i++) {
    const holder = r.weighted(ids, (p) => S.ents[p].drives.pride + S.ents[p].drives.loyalty);
    if (ofKind(S, 'office').some((o) => one(S, 'heldBy', o) === holder)) continue;
    const g = from(S, 'memberOf', holder)[0]?.to ?? null;
    const o = b.add('office', { tags: ['office'], title: OFFICE_TITLES[r.int(OFFICE_TITLES.length)], group: g, succession: params.succession, skill: r.pick(principles).id, contract: r.pick(ids.filter((x) => x !== holder)), props: {} }, 'role', { constraints: ['authority'] });
    b.link('heldBy', o, holder);
    const free = [...ofKind(S, 'source'), ...ofKind(S, 'facility'), ...ofKind(S, 'route')].filter((x) => !one(S, 'controlledBy', x));
    const target = ofKind(S, 'source').find((x) => one(S, 'controlledBy', x) === holder) ?? (free.length ? r.pick(free) : null);
    if (target) b.apply({ op: 'move', type: 'controlledBy', from: target, to: o });
  }
  b.settle();
  buildValues(b);
}
const pairs = (l) => { const o = []; for (let i = 0; i + 1 < l.length; i += 2) o.push([l[i], l[i + 1]]); return o; };

export function addValue(b, p, kind, desired, importance, reasons, extra = {}) {
  const e = b.S.ents[p];
  const old = e.values.find((v) => JSON.stringify(v.desired) === JSON.stringify(desired));
  if (old) { old.importance = Math.max(old.importance, Math.round(importance)); old.reasons.push(...reasons); return old; }
  const v = { id: b.id('va'), kind, desired, importance: Math.max(1, Math.min(100, Math.round(importance))), reasons, ...extra };
  e.values.push(v);
  return v;
}
export const healthy = (q) => and(eq(q, 'alive', true), eq(q, 'ailing', false));

// Values come from drives and relationships, never from a chosen story.
export function buildValues(b) {
  const r = b.rng('values'), S = b.S;
  for (const p of ofKind(S, 'person')) {
    const e = S.ents[p], d = e.drives;
    for (const l of from(S, 'feels', p)) if (l.value >= 45) addValue(b, p, 'loved', healthy(l.to), l.value * (0.4 + d.empathy * 0.6), [{ type: S.rels[`kin:${p}>${l.to}`] ? 'kin' : 'bond', who: l.to }], { about: l.to });
    if (e.lifeline) addValue(b, p, 'lifeline', eq(e.lifeline, 'working', true), 30 + d.survival * 50, [{ type: 'lifeline', need: S.ents[e.lifeline].need }], { about: e.lifeline });
    const post = one(S, 'staffs', p);
    if (post) addValue(b, p, 'duty', eq(post, 'working', true), 25 + (d.loyalty + d.pride) * 30, [{ type: 'duty' }], { about: post });
    for (const o of ofKind(S, 'office')) if (one(S, 'heldBy', o) === p) addValue(b, p, 'office', rel('heldBy', o, p), 20 + d.pride * 55, [{ type: 'pride' }], { about: o });
    if (r.chance(0.35)) {
      const k = r.pick(RELICS);
      const giver = from(S, 'kin', p)[0]?.to ?? null;
      const i = b.add('item', { role: 'relic', noun: k.word, tags: ['relic', ...k.tags], worth: 20, giver, props: {} }, 'value', { parents: [p] });
      b.link('ownedBy', i, p);
      addValue(b, p, 'relic', rel('ownedBy', i, p), 25 + (d.loyalty + d.empathy) * 25, [{ type: giver ? 'keepsake' : 'treasure', who: giver }], { about: i });
    }
    if (one(S, 'at', p) !== e.home || r.chance(0.4)) addValue(b, p, 'home', rel('at', p, e.home), 20 + d.loyalty * 45, [{ type: 'home' }], { about: e.home });
  }
  for (const p of ofKind(S, 'person')) if (one(S, 'at', p) !== S.ents[p].home && prop(S, p, 'alive')) S.ents[p].values = S.ents[p].values.filter((v) => v.kind !== 'home');
}
