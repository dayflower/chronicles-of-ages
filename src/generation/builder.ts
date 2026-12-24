// Mutable workspace of one candidate world. Trials can be rolled back.

import { settle } from "../core/physics.ts";
import { type Rng, stream } from "../core/rng.ts";
import { applyOp, cloneState, dropIndex, emptyState } from "../core/state.ts";
import type {
  Definition,
  Entity,
  EntityKind,
  EntityOf,
  Op,
  RelationType,
  State,
} from "../types.ts";

const PREFIX: Record<Exclude<EntityKind, "event">, string> = {
  place: "pl",
  route: "rt",
  person: "pe",
  faction: "fa",
  facility: "fc",
  source: "so",
  item: "it",
  office: "of",
  phenomenon: "ph",
  info: "nf",
  creature: "cr",
};
export class GenerationFailure extends Error {
  stage: string;
  reason: string;
  constructor(stage: string, reason: string) {
    super(`${stage}: ${reason}`);
    this.stage = stage;
    this.reason = reason;
  }
}

interface OriginSpec {
  roles?: string[];
  parents?: string[];
  constraints?: string[];
  rules?: string[];
}
// Fields that a later stage fills in may be left out when an entity is created.
type EntityData<K extends EntityKind> = Partial<
  Omit<EntityOf<K>, "id" | "kind" | "originId">
>;
interface Snapshot {
  S: State;
  def: Definition;
  counts: Record<string, number>;
}

export class Builder {
  key: [version: number, seed: number, candidate: number, attempt: number];
  S: State;
  def: Definition;
  counts: Record<string, number>;
  notes: Definition["notes"];
  constructor(version: number, seed: number, candidate: number, attempt = 0) {
    this.key = [version, seed, candidate, attempt];
    this.S = emptyState();
    // The stages complete the definition step by step; validateWorld checks the result.
    this.def = {
      laws: [],
      origins: {},
      past: [],
      influences: [],
    } as unknown as Definition;
    this.counts = {};
    this.notes = [];
  }
  rng(purpose: string, id = "", local = 0): Rng {
    return stream(
      ...this.key.slice(0, 3),
      purpose,
      id,
      local + this.key[3] * 1000,
    );
  }
  id(prefix: string) {
    this.counts[prefix] = (this.counts[prefix] ?? 0) + 1;
    return `${prefix}${this.counts[prefix]}`;
  }
  origin(
    stage: string,
    { roles = [], parents = [], constraints = [], rules = [] }: OriginSpec = {},
  ) {
    const id = this.id("og");
    this.def.origins[id] = {
      id,
      stage,
      roleIds: roles,
      parentIds: parents,
      constraintIds: constraints,
      ruleIds: rules,
    };
    return id;
  }
  add<K extends Exclude<EntityKind, "event">>(
    kind: K,
    data: EntityData<K>,
    stage: string,
    origin: OriginSpec = {},
  ) {
    const id = this.id(PREFIX[kind]);
    const { props = {}, tags = [], ...rest } = data;
    this.apply({
      op: "create",
      entity: {
        id,
        kind,
        tags: [...new Set(tags)],
        ...rest,
        props,
        originId: this.origin(stage, origin),
      } as unknown as Entity,
    });
    return id;
  }
  apply(...ops: Op[]) {
    for (const op of ops) applyOp(this.S, op, []);
  }
  link(type: RelationType, a: string, b: string, value?: number) {
    this.apply({
      op: "link",
      type,
      from: a,
      to: b,
      ...(value === undefined ? {} : { value }),
    });
  }
  settle() {
    settle(this.S, this.def, []);
  }
  snapshot(): Snapshot {
    return {
      S: cloneState(this.S),
      def: structuredClone(this.def),
      counts: { ...this.counts },
    };
  }
  restore(s: Snapshot) {
    dropIndex(this.S);
    this.S = s.S;
    this.def = s.def;
    this.counts = s.counts;
  }
  trial<T>(fn: () => T): T | null {
    const saved = this.snapshot();
    let ok: T | null = null;
    try {
      ok = fn();
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      if (
        e.name !== "Error" &&
        !(e instanceof GenerationFailure) &&
        e.constructor.name !== "OpError"
      )
        throw e;
    }
    if (!ok) this.restore(saved);
    return ok;
  }
}
