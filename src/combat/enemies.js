// An opponent's strength and fixed cycle come from its body, gear, station and temper.
import { SAPIENTS } from '../data/semantics.js';
import { stream } from '../core/rng.js';
import { one, to, prop } from '../core/state.js';
import { evaluate, rel } from '../core/expr.js';

export function makeEnemy(def, S, id) {
  const e = S.ents[id], r = stream(def.version, def.worldSeed, def.candidate, 'enemy', id);
  const { scale, statuses } = def;
  const person = e.kind === 'person';
  const might = person ? 0.75 + e.drives.aggression * 0.4 + (['guard', 'hunter'].includes(e.role) ? 0.15 : 0) : 0.6 + e.danger * 0.17;
  const hp = Math.round(scale.power * 3 * might * (0.9 + r.next() * 0.2));
  const hit = scale.hp * 0.22 * might;
  const foeStatus = statuses.filter((s) => s.scope === 'foe'), selfStatus = statuses.filter((s) => s.scope === 'self' && s.effect !== 'insight');
  const pattern = [], requirements = [], provenance = [];
  const n = r.range(2, 4), charge = r.chance(0.4) ? r.range(1, n - 1) : -1;
  const strike = (k) => ({ op: 'damage', target: 'foe', fixedAmount: Math.max(1, Math.round(hit * k)) });
  for (let i = 0; i < n; i++) {
    const kind = i === charge ? 'heavy' : i === charge - 1 ? 'ready' : i === 0 ? 'strike' : r.weighted(['strike', 'guard', 'curse', 'boost'], (k) => ({ strike: 4, guard: 2, curse: foeStatus.length ? 2 : 0, boost: selfStatus.length ? 1 : 0 }[k]));
    if (kind === 'strike') pattern.push([strike(0.9 + r.next() * 0.3)]);
    if (kind === 'heavy') pattern.push([strike(1.75)]);
    if (kind === 'ready') pattern.push([{ op: 'block', target: 'self', fixedAmount: Math.round(hit * 0.8) }, strike(0.35)]);
    if (kind === 'guard') pattern.push([strike(0.6), { op: 'block', target: 'self', fixedAmount: Math.round(hit * 0.7) }]);
    if (kind === 'curse') pattern.push([strike(0.55), { op: 'status', target: 'foe', statusId: r.pick(foeStatus).id, fixedAmount: 2 }]);
    if (kind === 'boost') pattern.push([strike(0.5), { op: 'status', target: 'self', statusId: r.pick(selfStatus).id, fixedAmount: 2 }]);
    requirements.push(null); provenance.push(person ? SAPIENTS.find((s) => s.id === e.sapient).body[i % 2] : ['牙', '突進', '咆哮', '爪'][i % 4]);
  }
  // Gear and station strengthen particular moves, and those moves fail when the support is gone.
  const start = def.initial?.rels ?? {};
  const gear = Object.values(start).find((x) => x.type === 'ownedBy' && x.to === id && def.initial.ents[x.from].battle);
  if (gear) { pattern.at(-1).push(strike(0.35)); requirements[n - 1] = rel('ownedBy', gear.from, id); provenance[n - 1] = S.ents[gear.from].name; }
  const office = Object.values(start).find((x) => x.type === 'heldBy' && x.to === id);
  if (office) { pattern[0].push({ op: 'block', target: 'self', fixedAmount: Math.round(hit * 0.5) }); requirements[0] = rel('heldBy', office.from, id); }
  const live = requirements.map((q) => !q || evaluate(S, q));
  return {
    id, name: e.name, hp, provenance, requirements,
    // An unsupported slot keeps only its basic first effect.
    pattern: pattern.map((slot, i) => (live[i] ? slot : slot.slice(0, 1))), weakened: live.some((x) => !x),
    ailing: Boolean(prop(S, id, 'ailing')), confined: Boolean(one(S, 'confinedIn', id)), carries: to(S, 'ownedBy', id).map((x) => x.from),
  };
}
