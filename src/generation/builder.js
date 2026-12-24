// Mutable workspace of one candidate world. Trials can be rolled back.
import { emptyState, cloneState, applyOp, dropIndex } from '../core/state.js';
import { settle } from '../core/physics.js';
import { stream } from '../core/rng.js';

const PREFIX = { place: 'pl', route: 'rt', person: 'pe', faction: 'fa', facility: 'fc', source: 'so', item: 'it', office: 'of', phenomenon: 'ph', info: 'nf', creature: 'cr' };
export class GenerationFailure extends Error {
  constructor(stage, reason) { super(`${stage}: ${reason}`); this.stage = stage; this.reason = reason; }
}

export class Builder {
  constructor(version, seed, candidate, attempt = 0) {
    this.key = [version, seed, candidate, attempt];
    this.S = emptyState();
    this.def = { laws: [], origins: {}, past: [], influences: [] };
    this.counts = {};
    this.notes = [];
  }
  rng(purpose, id = '', local = 0) { return stream(...this.key.slice(0, 3), purpose, id, local + this.key[3] * 1000); }
  id(prefix) { this.counts[prefix] = (this.counts[prefix] ?? 0) + 1; return `${prefix}${this.counts[prefix]}`; }
  origin(stage, { roles = [], parents = [], constraints = [], rules = [] } = {}) {
    const id = this.id('og');
    this.def.origins[id] = { id, stage, roleIds: roles, parentIds: parents, constraintIds: constraints, ruleIds: rules };
    return id;
  }
  add(kind, data, stage, origin = {}) {
    const id = this.id(PREFIX[kind]);
    const { props = {}, tags = [], ...rest } = data;
    this.apply({ op: 'create', entity: { id, kind, tags: [...new Set(tags)], ...rest, props, originId: this.origin(stage, origin) } });
    return id;
  }
  apply(...ops) { for (const op of ops) applyOp(this.S, op, []); }
  link(type, a, b, value) { this.apply({ op: 'link', type, from: a, to: b, ...(value === undefined ? {} : { value }) }); }
  settle() { settle(this.S, this.def, []); }
  snapshot() { return { S: cloneState(this.S), def: structuredClone(this.def), counts: { ...this.counts } }; }
  restore(s) { dropIndex(this.S); this.S = s.S; this.def = s.def; this.counts = s.counts; }
  trial(fn) {
    const saved = this.snapshot();
    let ok = null;
    try { ok = fn(); } catch (e) { if (e.name !== 'Error' && !(e instanceof GenerationFailure) && e.constructor.name !== 'OpError') throw e; }
    if (!ok) this.restore(saved);
    return ok;
  }
}
