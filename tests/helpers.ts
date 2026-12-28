import { type Rng, stream } from "../src/core/rng.ts";
import { applyOp, emptyState } from "../src/core/state.ts";
import { GENERATOR_VERSION } from "../src/core/version.ts";
import { generate } from "../src/generation/generate.ts";
import { type PendingView, project } from "../src/simulation/project.ts";
import { reduce } from "../src/simulation/session.ts";
import type {
  Command,
  Definition,
  Entity,
  EntityKind,
  Person,
  Reduction,
  RelationType,
  Session,
} from "../src/types.ts";

const cache = new Map<number, Definition>();
export function world(seed: number) {
  const known = cache.get(seed);
  if (known) return known;
  const g = generate(GENERATOR_VERSION, seed);
  if (!g.ok) throw new Error(`seed ${seed} failed`);
  cache.set(seed, g.definition);
  return g.definition;
}
// For lookups the test itself guarantees.
export function present<T>(x: T): NonNullable<T> {
  if (x === null || x === undefined) throw new Error("expected a value");
  return x;
}
export function must(def: Definition, ses: Session, cmd: Command) {
  const r = reduce(def, ses, cmd);
  if (r.error) throw new Error(`${JSON.stringify(cmd)}: ${r.error}`);
  return r.session;
}

export const actionsOf = (
  P: Extract<PendingView, { type: "event" | "person" }>,
) =>
  P.type === "event"
    ? P.actions
    : [
        ...P.troubles.flatMap((t) => t.actions),
        ...P.talk,
        ...P.goods.flatMap((g) => g.deals),
        ...P.lessons,
      ];

// Chooses one legal command from the public view; used to walk through many states, not to judge winnability.
export function randomCommand(
  def: Definition,
  ses: Session,
  r: Rng,
): Command | null {
  const vm = project(ses, def);
  if (vm.mode === "battle") {
    if (vm.battle.outcome === "won") return { type: "claim" };
    if (vm.battle.outcome === "lost" || vm.battle.turn > 12)
      return { type: "retreat" };
    const ok = vm.battle.hand.filter((c) => c.ok);
    return ok.length && !vm.battle.loop && r.chance(0.92)
      ? { type: "play", card: r.pick(ok).id }
      : { type: "endTurn" };
  }
  const P = vm.pending,
    open = <T extends { disabled?: string | null }>(l: T[]) =>
      l.filter((x) => !x.disabled);
  if (!P) {
    const list: Command[] = [
      ...[...vm.place.people, ...vm.things]
        .filter((e) => e.count)
        .map((e): Command => ({ type: "open", target: e.id })),
      ...vm.things.flatMap((t): Command[] =>
        t.quick ? [{ type: "act", target: t.id, action: t.quick.id }] : [],
      ),
      ...vm.place.exits
        .filter((x) => x.open)
        .map((x): Command => ({ type: "move", route: x.route })),
    ];
    return list.length ? r.pick(list) : null;
  }
  if (P.type === "event" || P.type === "person") {
    const a = open(actionsOf(P));
    return a.length && r.chance(0.8)
      ? { type: "act", action: r.pick(a).id }
      : { type: "close" };
  }
  if (P.type === "offer") return { type: "offer", accept: r.chance(0.6) };
  if (P.type === "choose")
    return {
      type: "choose",
      card: r.chance(0.5)
        ? null
        : (r.pick(P.cards.filter((c) => !c.max))?.id ?? null),
    };
  if (P.type === "intercept")
    return { type: "respond", option: r.pick(P.options).id };
  if (P.type === "encounter")
    return { type: "encounter", action: r.pick(open(P.options)).id };
  if (P.type === "prepare")
    return { type: r.chance(0.8) ? "fight" : "withdraw" };
  return { type: "close" };
}
export function walk(
  def: Definition,
  ses: Session,
  steps: number,
  key: string,
  visit: (ses: Session, cmd: Command, res: Reduction) => void = () => {},
) {
  const r = stream("test-walk", key);
  for (let i = 0; i < steps && !ses.over; i++) {
    const cmd = randomCommand(def, ses, r);
    if (!cmd) break;
    const res = reduce(def, ses, cmd);
    visit(ses, cmd, res);
    ses = res.session;
    if (res.error)
      ses =
        ses.pending &&
        !ses.battle &&
        ["opening", "event", "report"].includes(ses.pending.type)
          ? must(def, ses, { type: "close" })
          : ses.pending?.type === "choose"
            ? must(def, ses, { type: "choose", card: null })
            : ses;
  }
  return ses;
}

const person = (id: string, extra: Partial<Person> = {}) => ({
  id,
  kind: "person" as const,
  name: id,
  tags: ["will"],
  gender: "none" as const,
  ties: [],
  skills: [],
  caps: [],
  values: [],
  lifeline: null,
  drives: {
    survival: 0.5,
    loyalty: 0.5,
    curiosity: 0.5,
    aggression: 0.2,
    empathy: 0.5,
    profit: 0.5,
    pride: 0.5,
  },
  ...extra,
  props: { alive: true, ailing: false, coin: 0, ...extra.props },
});
// Small hand-made world for the causal contrast tests. Never referenced from src/.
export function fixture({ goal = true, skill = true, detour = false } = {}) {
  const S = emptyState(),
    def = {
      laws: [],
      hero: "hero",
      frame: { coin: null, substances: [], principles: [] },
    } as unknown as Definition; // only what physics and planning read
  const make = (e: {
      id: string;
      kind: EntityKind;
      [field: string]: unknown;
    }) =>
      applyOp(
        S,
        {
          op: "create",
          entity: { tags: [], props: {}, ...e } as unknown as Entity,
        },
        [],
      ),
    link = (type: RelationType, a: string, b: string, value?: number) =>
      applyOp(S, { op: "link", type, from: a, to: b, value }, []);
  for (const p of ["here", "home", "mid"])
    make({ id: p, kind: "place", name: p });
  make({
    id: "bridge",
    kind: "route",
    name: "bridge",
    a: "here",
    b: "home",
    tags: ["structure"],
    props: { broken: true, sealed: false },
  });
  make({
    id: "side1",
    kind: "route",
    name: "side1",
    a: "here",
    b: "mid",
    props: { broken: false, sealed: !detour },
  });
  make({
    id: "side2",
    kind: "route",
    name: "side2",
    a: "mid",
    b: "home",
    props: { broken: false, sealed: false },
  });
  make({
    id: "cell",
    kind: "facility",
    cell: true,
    name: "cell",
    props: { working: false, broken: false, sealed: true },
  });
  make(person("hero", { protagonist: true }));
  make(person("jailer"));
  make(
    person("mason", {
      caps: skill ? [{ op: "mend", filter: { tag: "structure" } }] : [],
      values: goal
        ? [
            {
              id: "v1",
              kind: "home",
              about: "home",
              desired: ["rel", "at", "mason", "home"],
              importance: 60,
              reasons: [{ type: "home" }],
            },
          ]
        : [],
    }),
  );
  for (const x of ["hero", "jailer", "mason", "cell"]) link("at", x, "here");
  link("controlledBy", "cell", "jailer");
  link("confinedIn", "mason", "cell");
  return { S, def, make, link, person };
}
