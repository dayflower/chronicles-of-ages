// Stage 4: problems. A held value is broken by a legal past change, and whoever made that change
// must measurably gain from it. When nobody would, the structure that gives a motive is synthesised.
import { ofKind, ent, prop, one, from, to, feels, has, alive, isFree, siteOfPlace, findPath, controllerPerson, otherEnd } from './support.js';
import { eq, rel, and, not, evaluate } from '../core/expr.js';
import { gain, transact } from '../core/physics.js';
import { calm } from '../core/writers.js';
import { NEEDS } from '../data/semantics.js';
import { addValue, addPerson, addBlight, suppliedBy, healthy } from './structure.js';
import { GenerationFailure } from './builder.js';

const set = (id, key, value) => ({ op: 'set', id, key, value });
export function getCell(b) {
  const S = b.S;
  let c = ofKind(S, 'facility').find((f) => S.ents[f].cell);
  if (!c) {
    const r = b.rng('cell');
    const office = ofKind(S, 'office')[0];
    const holder = office && one(S, 'heldBy', office);
    c = b.add('facility', { cell: true, tags: ['cell', 'metal'], req: null, props: { working: false, broken: false, sealed: false } }, 'conflict', { constraints: ['confinement-needs-a-cell'] });
    b.link('at', c, holder ? siteOfPlace(S, holder) : r.pick(ofKind(S, 'place')));
    if (office) b.link('controlledBy', c, office);
  }
  return c;
}
function cutEdges(S, home) { // routes whose loss separates home from part of the map
  const out = [];
  for (const r of ofKind(S, 'route')) {
    const e = S.ents[r];
    if (e.props.broken || e.props.sealed) continue;
    e.props.hidden = true;
    const other = ofKind(S, 'place').filter((p) => !findPath(S, p, home));
    delete e.props.hidden;
    if (other.length >= 2) out.push({ route: r, far: other });
  }
  return out;
}

// All ways the past could have broken a value.
function violations(b, r, p, v) {
  const S = b.S, out = [];
  const facility = (f) => {
    const F = S.ents[f];
    out.push({ kind: 'break', target: f, natural: true, ops: () => [set(f, 'broken', true)] });
    out.push({ kind: 'seal', target: f, ops: (c) => [set(f, 'sealed', true), { op: 'move', type: 'controlledBy', from: f, to: c }] });
    for (const x of to(S, 'supplies', f)) out.push({ kind: 'cut', target: x.from, facility: f, ops: () => [{ op: 'unlink', type: 'supplies', from: x.from, to: f }] });
    for (const x of to(S, 'staffs', f)) if (x.from !== p) out.push({ kind: 'confine', target: x.from, facility: f, ops: () => confineOps(b, x.from) });
    const core = ofKind(S, 'item').find((i) => S.ents[i].of === f);
    if (core) out.push({ kind: 'take', target: core, facility: f, ops: (c) => [{ op: 'move', type: 'ownedBy', from: core, to: c }] });
    for (const x of ofKind(S, 'phenomenon')) if (JSON.stringify(F.req).includes(`"${x}"`) && !S.ents[x].drive) out.push({ kind: 'surge', target: x, facility: f, natural: true, only: true, base: 2, ops: () => [] });
  };
  if (v.kind === 'lifeline' || v.kind === 'duty') facility(v.about);
  if (v.kind === 'loved') {
    const q = v.about;
    if (S.ents[q].lifeline) facility(S.ents[q].lifeline);
    out.push({ kind: 'sicken', target: q, natural: true, only: true, ops: () => [set(q, 'illness', true)] });
    out.push({ kind: 'confine', target: q, ops: () => confineOps(b, q), breaks: ['free', q] });
  }
  if (v.kind === 'relic') out.push({ kind: 'take', target: v.about, ops: (c) => [{ op: 'move', type: 'ownedBy', from: v.about, to: c }] });
  if (v.kind === 'office') out.push({ kind: 'usurp', target: v.about, ops: (c) => [{ op: 'move', type: 'heldBy', from: v.about, to: c }] });
  if (v.kind === 'home' && !one(S, 'staffs', p)) {
    for (const x of r.shuffle(cutEdges(S, v.about)).slice(0, 2)) {
      const away = { op: 'move', type: 'at', from: p, to: r.pick(x.far) };
      out.push({ kind: 'break', target: x.route, strands: p, natural: true, ops: () => [away, set(x.route, 'broken', true)] });
      out.push({ kind: 'seal', target: x.route, strands: p, ops: (c) => [away, set(x.route, 'sealed', true), { op: 'move', type: 'controlledBy', from: x.route, to: c }] });
      const X = ofKind(S, 'phenomenon').find((y) => !S.ents[y].drive && !S.ents[y].base);
      if (X) out.push({ kind: 'surge', target: X, strands: p, route: x.route, natural: true, only: true, base: 2, ops: () => [away, { op: 'link', type: 'blocks', from: X, to: x.route }] });
    }
  }
  return out;
}
const confineOps = (b, q) => {
  const c = getCell(b);
  return [set(c, 'sealed', true), ...(one(b.S, 'staffs', q) ? [{ op: 'unlink', type: 'staffs', from: q, to: '*' }] : []), { op: 'move', type: 'at', from: q, to: siteOfPlace(b.S, c) }, { op: 'link', type: 'confinedIn', from: q, to: c }];
};

export function recordPast(b, data) {
  const h = { id: b.id('hs'), order: b.def.past.length, causedBy: [], motiveIds: [], reason: null, public: false, ...data };
  const e = { id: `ev${h.id}`, kind: 'event', tags: [], props: { happened: true }, change: h.id };
  b.apply({ op: 'create', entity: e });
  b.def.past.push(h);
  return h;
}
function deceased(b, r, kinOf) {
  const k = addPerson(b, r, { role: 'common', historic: true, home: b.S.ents[kinOf].home, props: { alive: false, buried: true, coin: 0 } }, { roles: ['past'] });
  b.link('at', k, b.S.ents[kinOf].home);
  return k;
}
const lovedOf = (S, c, except = []) => from(S, 'feels', c).filter((x) => x.value >= 45 && alive(S, x.to) && !except.includes(x.to)).sort((a, z) => z.value - a.value)[0]?.to ?? null;

// Structures that make a harmful change worthwhile for someone. Each returns { value, extraOps } or null.
const MOTIVES = {
  scarcity(b, r, c, x) {
    if (x.kind !== 'cut') return null;
    const S = b.S, src = S.ents[x.target], who = lovedOf(S, c) ?? c;
    const need = r.pick(Object.entries(NEEDS).filter(([id]) => id !== S.ents[x.facility].need && b.def.frame.sapients.some((s) => s.needs.includes(id) || b.def.frame.medium.needs.includes(id))));
    if (!need) return null;
    const principle = b.def.frame.principles.find((p) => p.id === S.ents[x.facility].principle);
    const g = b.add('facility', { tags: [principle.id, ...principle.tags, ...need[1].tags], need: need[0], principle: principle.id, props: { working: false, broken: false, sealed: false } }, 'conflict', { parents: [x.target, who], constraints: ['shared-finite-supply'] });
    S.ents[g].req = suppliedBy(src.substance, g);
    b.link('at', g, siteOfPlace(S, who));
    b.link('controlledBy', g, c);
    S.ents[who].lifeline = g;
    b.settle();
    return { value: addValue(b, c, 'rival', eq(g, 'working', true), 60 + r.int(30), [{ type: who === c ? 'lifeline' : 'lovedNeeds', who, need: need[0] }], { about: g }), extraOps: [{ op: 'link', type: 'supplies', from: x.target, to: g }], reason: { type: 'scarcity', who, facility: g } };
  },
  containment(b, r, c, x) {
    const S = b.S, kind = S.ents[x.target].kind;
    const f = kind === 'facility' && !S.ents[x.target].cell ? x.target : x.kind === 'cut' ? x.facility : null;
    if (!['seal', 'break', 'cut'].includes(x.kind) || (!f && kind !== 'route')) return null;
    const req = f ? JSON.stringify(S.ents[f].req) : '';
    let X = ofKind(S, 'phenomenon').find((y) => !S.ents[y].drive && !S.ents[y].base && !req.includes(`"${y}"`));
    if (!X) { const spare = b.def.frame.blights.find((y) => !ofKind(S, 'phenomenon').some((z) => S.ents[z].blight.word === y.word)); if (!spare) return null; X = addBlight(b, spare, S.ents[c].home); }
    const who = lovedOf(S, c) ?? c;
    const active = f ? eq(f, 'working', true) : and(eq(x.target, 'sealed', false), eq(x.target, 'broken', false));
    let filter = null;
    if (r.chance(b.def.frame.params.spare)) {
      const principle = b.def.frame.principles.find((p) => !f || p.id !== S.ents[f].principle) ?? b.def.frame.principles[0];
      filter = b.add('facility', { tags: [principle.id, ...principle.tags, 'ward'], ward: X, need: null, principle: principle.id, req: null, props: { working: false, broken: true, sealed: false } }, 'conflict', { parents: [X], constraints: ['alternative-containment'] });
      b.link('at', filter, r.pick(ofKind(S, 'place')));
    }
    S.ents[X].drive = filter ? and(active, eq(filter, 'working', false)) : active;
    S.ents[X].fedBy = f ?? x.target;
    S.ents[X].ails = true;
    b.apply({ op: 'move', type: 'at', from: X, to: siteOfPlace(S, who) });
    b.settle();
    return { value: addValue(b, c, 'calm', calm(X), 60 + r.int(35), [{ type: 'threat', who, by: X }], { about: X }), extraOps: [], reason: { type: 'containment', who, phenomenon: X, filter } };
  },
  concealment(b, r, c, x) {
    if (!['confine', 'take', 'seal'].includes(x.kind)) return null;
    const S = b.S;
    const site = x.kind === 'take' || x.kind === 'confine' ? x.target : x.target;
    const victimOf = r.pick(ofKind(S, 'person').filter((q) => q !== c && alive(S, q)));
    let deed;
    if (r.chance(0.5)) deed = recordPast(b, { actor: c, kind: 'slay', target: deceased(b, r, victimOf), victim: victimOf, reason: { type: r.pick(['quarrel', 'accident', 'greed']) } });
    else { const i = b.add('item', { role: 'spoil', tags: ['relic'], noun: '帳簿', worth: 15, props: {} }, 'past', { parents: [victimOf] }); b.link('ownedBy', i, c); deed = recordPast(b, { actor: c, kind: 'take', target: i, victim: victimOf, reason: { type: r.pick(['greed', 'debt']) } }); }
    const info = b.add('info', { tags: ['secret'], fact: 'deed', change: deed.id, disgraces: c, props: { discovered: false, public: false, evidence: false } }, 'past', { parents: [c] });
    b.link('knows', c, info);
    const kept = x.kind === 'confine' ? rel('confinedIn', x.target) : x.kind === 'take' ? rel('ownedBy', x.target, c) : eq(x.target, 'sealed', true);
    if (x.kind === 'confine') b.link('knows', x.target, info); else S.ents[x.target].hides = info;
    return { value: addValue(b, c, 'secret', and(eq(info, 'public', false), kept), 65 + r.int(30), [{ type: 'secret', info }], { about: info }), extraOps: [], reason: { type: 'concealment', info, site, deed: deed.id } };
  },
  covet(b, r, c, x) {
    if (!['take', 'usurp'].includes(x.kind)) return null;
    const d = b.S.ents[c].drives, type = x.kind === 'usurp' ? 'heldBy' : 'ownedBy';
    const why = d.profit > d.pride ? 'greed' : x.kind === 'usurp' ? 'reform' : 'claim';
    return { value: addValue(b, c, 'claim', rel(type, x.target, c), 40 + Math.max(d.pride, d.profit) * 45, [{ type: why }], { about: x.target }), extraOps: [], reason: { type: why } };
  },
  vengeance(b, r, c, x, v, p) {
    const S = b.S;
    const blamed = x.kind === 'confine' ? x.target : x.kind === 'usurp' || x.kind === 'take' ? p : controllerPerson(S, x.facility ?? x.target) ?? (r.chance(0.5) ? p : null);
    if (!blamed || blamed === c || S.ents[blamed].historic) return null;
    const k = deceased(b, r, c);
    const f = x.facility ?? (S.ents[x.target].kind === 'facility' ? x.target : null);
    const deed = recordPast(b, { actor: blamed, kind: 'slay', target: k, victim: c, facility: f && !S.ents[f].cell ? f : null, reason: { type: 'accident' } });
    const info = b.add('info', { tags: ['secret'], fact: 'deed', change: deed.id, disgraces: null, props: { discovered: false, public: false, evidence: false } }, 'past', { parents: [blamed, c] });
    b.link('knows', c, info); b.link('knows', blamed, info);
    b.link('feels', c, blamed, -60 - r.int(30));
    const desired = x.kind === 'confine' ? rel('confinedIn', x.target) : x.kind === 'usurp' ? not(rel('heldBy', x.target, p)) : x.kind === 'take' ? not(rel('ownedBy', x.target, p)) : S.ents[x.target].kind === 'route' ? eq(x.target, x.kind === 'seal' ? 'sealed' : 'broken', true) : eq(f, 'working', false);
    return { value: addValue(b, c, 'grudge', desired, 50 + r.int(40), [{ type: 'grief', who: k, by: blamed }], { about: x.target }), extraOps: [], reason: { type: 'vengeance', who: k, by: blamed, deed: deed.id } };
  },
};

function commit(b, p, v, x, c, motive) {
  const S = b.S;
  if (x.base) S.ents[x.target].base = x.base;
  const ops = [...x.ops(c), ...(motive?.extraOps ?? [])];
  if (c && motive?.value && !((gain(S, b.def, c, ops) ?? 0) > 4)) return null;
  if (!transact(S, b.def, ops).ok) return null;
  const broken = x.breaks ? Boolean(one(S, 'confinedIn', x.target)) : !evaluate(S, v.desired);
  if (!broken) return null;
  if (x.breaks) addValue(b, p, 'free', and(eq(x.target, 'alive', true), not(rel('confinedIn', x.target))), v.importance, v.reasons, { about: x.target });
  const official = c && ['seal', 'cut', 'confine'].includes(x.kind) && ofKind(S, 'office').some((o) => one(S, 'heldBy', o) === c);
  const h = recordPast(b, {
    actor: c, kind: x.kind === 'cut' && motive?.reason?.type === 'scarcity' ? 'divert' : x.kind, target: x.target, facility: x.facility ?? null, gainer: motive?.reason?.type === 'scarcity' ? motive.reason.facility : null, route: x.route ?? null, strands: x.strands ?? null, victim: p, ops,
    valueId: v.id, motiveIds: motive?.value ? [motive.value.id] : [], reason: motive?.reason ?? { type: 'nature' }, public: Boolean(official) || !c,
    causedBy: motive?.reason?.deed ? [motive.reason.deed] : [],
  });
  if (c) {
    const site = S.ents[x.target].kind === 'route' ? S.ents[x.target].a : siteOfPlace(S, x.target);
    if (site && isFree(S, c) && !one(S, 'staffs', c) && b.rng('guard', h.id).chance(0.85)) b.apply({ op: 'move', type: 'at', from: c, to: site });
    b.settle();
    if (evaluate(S, v.desired) && !x.breaks) return null;
  }
  return h;
}

export function buildProblems(b) {
  const r = b.rng('problems'), { params } = b.def.frame;
  const touched = new Set(), used = new Set(), kinds = new Set();
  let made = 0;
  for (let n = 0; n < params.problems * 8 && made < params.problems; n++) {
    const S = b.S;
    const options = ofKind(S, 'person').filter((p) => alive(S, p)).flatMap((p) => S.ents[p].values.filter((v) => !used.has(v.id) && v.importance >= 25 && evaluate(S, v.desired) && !['rival', 'calm', 'secret', 'claim', 'grudge'].includes(v.kind)).map((v) => ({ p, v })));
    if (!options.length) break;
    const { p, v } = r.weighted(options, ({ p: q, v: w }) => w.importance * (touched.has(q) || touched.has(w.about) ? 1 + 3 * params.relatedness : 1) * (kinds.has(w.kind) ? 0.25 : 1));
    used.add(v.id);
    const done = r.shuffle(violations(b, r, p, v)).sort((x, y) => (x.kind === 'sicken') - (y.kind === 'sicken')).some((x) => b.trial(() => {
      if (!made && x.only) return null; // the first problem always involves somebody's decision
      if (kinds.has(x.kind) && r.chance(0.6)) return null;
      const pool = ofKind(b.S, 'person').filter((c) => c !== p && c !== x.target && isFree(b.S, c) && feels(b.S, c, p) < 60);
      let h = null;
      if (!x.only) {
        // Somebody may already gain from this change without any new structure.
        const ready = pool.map((c) => ({ c, g: gain(b.S, b.def, c, x.ops(c)) ?? 0 })).filter((y) => y.g > 6).sort((a, z) => z.g - a.g)[0];
        if (ready && !kinds.has('ready')) { const own = b.S.ents[ready.c].values.find((w) => !evaluate(b.S, w.desired)); if (own) { h = commit(b, p, v, x, ready.c, { value: own, extraOps: [], reason: { type: 'interest', value: own.id } }); if (h) kinds.add('ready'); } }
        for (const m of h ? [] : r.shuffle(Object.keys(MOTIVES))) {
          if (kinds.has(m) && r.chance(0.7)) continue;
          h = b.trial(() => {
            const c = r.weighted(pool, (q) => (touched.has(q) ? 1 + params.relatedness : 1) * (0.3 + ent(b.S, q).drives.aggression + ent(b.S, q).drives.pride));
            if (!c) return null;
            const motive = MOTIVES[m](b, r, c, x, v, p);
            return motive && commit(b, p, v, x, c, motive);
          });
          if (h) { kinds.add(m); break; }
        }
      }
      if (!h && x.natural && made) h = commit(b, p, v, x, null, null);
      if (!h) return null;
      kinds.add(x.kind); kinds.add(v.kind);
      for (const id of [p, x.target, x.facility, h.actor, h.reason.who, h.reason.facility, h.reason.phenomenon].filter(Boolean)) touched.add(id);
      return h;
    }));
    if (done) made++;
  }
  if (made < 2) throw new GenerationFailure('conflict', 'fewer than two causally grounded problems');
}
// Obstacles on the way to a remedy: whoever or whatever would solve the matter is itself out of reach.
export function obstructRemedy(b, r, hero, value, plan) {
  const S = b.S, options = [];
  const siteFrom = siteOfPlace(S, hero);
  for (const s of plan) {
    const provider = s.who && s.who !== hero ? s.who : S.ents[s.kind === 'staff' ? s.target : '']?.id ?? null;
    if (provider && isFree(S, provider)) options.push({ kind: 'confine', target: provider, ops: () => confineOps(b, provider), breaks: ['free', provider], who: provider });
    if (S.ents[s.via]?.kind === 'item') options.push({ kind: 'take', target: s.via, ops: (c) => [{ op: 'move', type: 'ownedBy', from: s.via, to: c }] });
    const site = provider ? siteOfPlace(S, provider) : s.via && S.ents[s.via] ? siteOfPlace(S, s.via) : siteOfPlace(S, s.target);
    if (site && S.ents[site]?.kind === 'place') for (const x of cutEdges(S, site)) if (x.far.includes(siteFrom)) {
      options.push({ kind: 'break', target: x.route, natural: true, ops: () => [set(x.route, 'broken', true)] }, { kind: 'seal', target: x.route, ops: (c) => [set(x.route, 'sealed', true), { op: 'move', type: 'controlledBy', from: x.route, to: c }] });
      const X = ofKind(S, 'phenomenon').find((y) => !S.ents[y].drive && !S.ents[y].base);
      if (X) options.push({ kind: 'surge', target: X, route: x.route, natural: true, only: true, base: 2, ops: () => [{ op: 'link', type: 'blocks', from: X, to: x.route }] });
    }
  }
  const spent = b.def.past.map((h) => `${h.kind}|${h.target}`);
  const seen = (kind) => b.def.past.filter((h) => h.kind === kind).length;
  for (const x of r.shuffle(options).sort((a, z) => seen(a.kind) - seen(z.kind))) {
    if (x.kind === 'confine' && seen('confine') >= 2) continue;
    if (spent.includes(`${x.kind}|${x.target}`)) continue;
    const ok = b.trial(() => {
      const pool = ofKind(b.S, 'person').filter((c) => c !== hero && c !== x.target && isFree(b.S, c) && !plan.some((s) => s.who === c));
      const victim = x.who ?? hero, v = x.who ? { id: value.id, importance: 60, reasons: [{ type: 'freedom' }], desired: value.desired } : value;
      if (!x.only && pool.length) for (const m of r.shuffle(Object.keys(MOTIVES))) {
        const h = b.trial(() => { const c = r.pick(pool), motive = MOTIVES[m](b, r, c, x, v, victim); return motive && commit(b, victim, v, x, c, motive); });
        if (h) return h;
      }
      return x.natural ? commit(b, victim, v, x, null, null) : null;
    });
    if (ok) return ok;
  }
  return null;
}
export { has, prop, otherEnd };
export { healthy };
