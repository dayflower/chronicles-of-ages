import { generate } from '../src/generation/generate.js';
import { reduce } from '../src/simulation/session.js';
import { project } from '../src/simulation/project.js';
import { emptyState, applyOp } from '../src/core/state.js';
import { stream } from '../src/core/rng.js';

const cache = new Map();
export function world(seed) { if (!cache.has(seed)) { const g = generate(1, seed); if (!g.ok) throw new Error(`seed ${seed} failed`); cache.set(seed, g.definition); } return cache.get(seed); }
export function must(def, ses, cmd) { const r = reduce(def, ses, cmd); if (r.error) throw new Error(`${JSON.stringify(cmd)}: ${r.error}`); return r.session; }

// Chooses one legal command from the public view; used to walk through many states, not to judge winnability.
export function randomCommand(def, ses, r) {
  const vm = project(ses, def), P = vm.pending;
  if (vm.mode === 'battle') {
    if (vm.battle.outcome === 'won') return { type: 'claim' };
    if (vm.battle.outcome === 'lost' || vm.battle.turn > 12) return { type: 'retreat' };
    const ok = vm.battle.hand.filter((c) => c.ok);
    return ok.length && !vm.battle.loop && r.chance(0.92) ? { type: 'play', card: r.pick(ok).id } : { type: 'endTurn' };
  }
  const open = (l) => l.filter((x) => !x.disabled);
  if (!P) { const list = [...vm.events.filter((e) => e.count).map((e) => ({ type: 'open', event: e.id })), ...vm.place.exits.filter((x) => x.open).map((x) => ({ type: 'move', route: x.route }))]; return list.length ? r.pick(list) : null; }
  if (P.type === 'event') { const a = open(P.actions); return a.length && r.chance(0.8) ? { type: 'act', action: r.pick(a).id } : { type: 'close' }; }
  if (P.type === 'offer') return { type: 'offer', accept: r.chance(0.6) };
  if (P.type === 'choose') return { type: 'choose', card: r.chance(0.5) ? null : (r.pick(P.cards.filter((c) => !c.max)) ?? {}).id ?? null };
  if (P.type === 'intercept') return { type: 'respond', option: r.pick(P.options).id };
  if (P.type === 'encounter') return { type: 'encounter', action: r.pick(open(P.options)).id };
  if (P.type === 'prepare') return { type: r.chance(0.8) ? 'fight' : 'withdraw' };
  return { type: 'close' };
}
export function walk(def, ses, steps, key, visit = () => {}) {
  const r = stream('test-walk', key);
  for (let i = 0; i < steps && !ses.over; i++) {
    const cmd = randomCommand(def, ses, r); if (!cmd) break;
    const res = reduce(def, ses, cmd);
    visit(ses, cmd, res);
    ses = res.session;
    if (res.error) ses = ses.pending && !ses.battle && ['event', 'report'].includes(ses.pending.type) ? must(def, ses, { type: 'close' }) : ses.pending?.type === 'choose' ? must(def, ses, { type: 'choose', card: null }) : ses;
  }
  return ses;
}

const person = (id, extra = {}) => ({ id, kind: 'person', name: id, tags: ['will'], skills: [], caps: [], values: [], lifeline: null, drives: { survival: 0.5, loyalty: 0.5, curiosity: 0.5, aggression: 0.2, empathy: 0.5, profit: 0.5, pride: 0.5 }, ...extra, props: { alive: true, ailing: false, coin: 0, ...extra.props } });
// Small hand-made world for the causal contrast tests. Never referenced from src/.
export function fixture({ goal = true, skill = true, detour = false } = {}) {
  const S = emptyState(), def = { laws: [], hero: 'hero', frame: { coin: null, substances: [], principles: [] } };
  const make = (e) => applyOp(S, { op: 'create', entity: { tags: [], props: {}, ...e } }, []), link = (type, a, b, value) => applyOp(S, { op: 'link', type, from: a, to: b, value }, []);
  for (const p of ['here', 'home', 'mid']) make({ id: p, kind: 'place', name: p });
  make({ id: 'bridge', kind: 'route', name: 'bridge', a: 'here', b: 'home', tags: ['structure'], props: { broken: true, sealed: false } });
  make({ id: 'side1', kind: 'route', name: 'side1', a: 'here', b: 'mid', props: { broken: false, sealed: !detour } });
  make({ id: 'side2', kind: 'route', name: 'side2', a: 'mid', b: 'home', props: { broken: false, sealed: false } });
  make({ id: 'cell', kind: 'facility', cell: true, name: 'cell', props: { working: false, broken: false, sealed: true } });
  make(person('hero', { protagonist: true })); make(person('jailer')); make(person('mason', { caps: skill ? [{ op: 'mend', filter: { tag: 'structure' } }] : [], values: goal ? [{ id: 'v1', kind: 'home', about: 'home', desired: ['rel', 'at', 'mason', 'home'], importance: 60, reasons: [{ type: 'home' }] }] : [] }));
  for (const x of ['hero', 'jailer', 'mason', 'cell']) link('at', x, 'here');
  link('controlledBy', 'cell', 'jailer'); link('confinedIn', 'mason', 'cell');
  return { S, def, make, link, person };
}
