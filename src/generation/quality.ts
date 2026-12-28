// Static checks and candidate scoring. Nothing here lowers a threshold when a world is weak.

import { statusTerminates } from "../combat/cards.ts";
import {
  checkExpr,
  conjuncts,
  contradictory,
  evaluate,
  refsOf,
} from "../core/expr.ts";
import { RELATIONS } from "../core/state.ts";
import { away, capHolders, stepsToward } from "../core/writers.ts";
import { situations } from "../simulation/actions.ts";
import { start } from "../simulation/session.ts";
import type { ChangeKind, Definition, EntityKind } from "../types.ts";
import { missingPeople } from "./absences.ts";
import { eventBeasts } from "./beasts.ts";
import { GenerationFailure } from "./builder.ts";
import { isLost, ofKind, one, prowls, siteOfPlace } from "./support.ts";

export const MINIMUM = 0.5;
export function validateWorld(def: Definition) {
  const S = def.initial,
    bad = (why: string): never => {
      throw new GenerationFailure("validate", why);
    };
  const count = (k: EntityKind) => ofKind(S, k).length;
  if (count("place") < 8 || count("place") > 12) bad("place count");
  if (ofKind(S, "person").filter((p) => S.ents[p].props.alive).length < 5)
    bad("too few people");
  for (const r of Object.values(S.rels))
    if (!S.ents[r.from] || !S.ents[r.to] || !RELATIONS[r.type])
      bad(`relation ${r.id}`);
  for (const [t, spec] of Object.entries(RELATIONS))
    if (spec.single) {
      const seen = new Set<string>();
      for (const r of Object.values(S.rels))
        if (r.type === t) {
          if (seen.has(r.from)) bad(`cardinality ${t}`);
          seen.add(r.from);
        }
    }
  for (const e of Object.values(S.ents)) {
    if (e.kind !== "event" && !e.name) bad(`unnamed ${e.id}`);
    if (e.originId && !def.origins[e.originId]) bad(`origin ${e.id}`);
    if (e.req) checkExpr(e.req, S);
    if (e.drive) checkExpr(e.drive, S);
    for (const v of e.values ?? []) checkExpr(v.desired, S);
  }
  for (const e of def.endings) {
    checkExpr(e.condition, S);
    if (contradictory(e.condition)) bad("contradictory ending");
    if (evaluate(S, e.condition)) bad("ending holds at the start");
    if (!e.discoverWhen) bad("undiscoverable ending");
  }
  for (const c of eventBeasts(S))
    if (!prowls(S, c)) bad("a beast is gone before the story begins");
  for (const m of missingPeople(S))
    if (!isLost(S, m) || siteOfPlace(S, m) === siteOfPlace(S, def.hero))
      bad("a missing person needs no search");
  if (!def.statuses.every(statusTerminates)) bad("endless status");
  if (
    !def.deck.some((c) => {
      const d = def.cards[c];
      return (
        !d.guard &&
        d.cost <= def.scale.energy &&
        d.effects.some((e) => e.op === "damage" && !e.when)
      );
    })
  )
    bad("no direct attack");
  if (def.accident > 0.12) bad("opening hands fail too often");
  const services = Object.values(S.ents).flatMap((e) => e.services ?? []);
  if (
    !services.includes("hone") ||
    !services.includes("relinquish") ||
    !Object.values(S.ents).some((e) => e.teaches)
  )
    bad("growth is incomplete");
}
export function scoreWorld(def: Definition) {
  const S = def.initial,
    past = def.past.filter((h) => h.valueId);
  const ses = start(def, 0);
  const events = situations(ses, def);
  const usable = events.flatMap((e) => e.actions).filter((a) => !a.disabled);
  if (events.length < 2 || usable.length < 3)
    throw new GenerationFailure(
      "validate",
      "nothing to intervene in at the start",
    );
  const refs = new Set(def.endings.flatMap((e) => [...refsOf(e.condition)]));
  const important = ofKind(S, "facility")
    .concat(ofKind(S, "phenomenon"), ofKind(S, "office"))
    .filter((x) => !S.ents[x].cell);
  const tied = important.filter(
    (x) =>
      refs.has(x) ||
      past.some((h) =>
        [
          h.target,
          h.facility,
          h.gainer,
          h.reason.phenomenon,
          h.reason.filter,
        ].includes(x),
      ) ||
      Object.values(S.ents).some((e) =>
        e.values?.some((v) => refsOf(v.desired).has(x)),
      ),
  );
  const plans = def.endings.flatMap((e) => e.plans);
  const kinds = new Set(plans.flat().map((s) => s.kind));
  const FAMILY: Partial<Record<ChangeKind, string>> = {
    mend: "repair",
    install: "repair",
    unseal: "access",
    explore: "access",
    go: "access",
    allot: "supply",
    divert: "supply",
    amplify: "supply",
    heal: "care",
    quell: "care",
    staff: "people",
    reconcile: "people",
    appoint: "office",
    depose: "office",
    give: "property",
    seize: "property",
    slay: "beast",
    feed: "beast",
    soothe: "beast",
    recall: "beast",
    entrust: "search",
    fetch: "search",
    assure: "search",
    publish: "truth",
    vow: "truth",
    hush: "truth",
    erase: "truth",
    atone: "truth",
    learn: "truth",
  };
  const family = new Set([...kinds].map((k) => FAMILY[k] ?? k));
  const REMEDY: Partial<Record<ChangeKind, string>> = {
    break: "mend",
    seal: "unseal",
    confine: "unseal",
    sicken: "heal",
    surge: "quell",
  };
  const walls = past.filter((h) =>
    ["break", "seal", "confine", "sicken", "surge", "infest"].includes(h.kind),
  );
  const many = walls.filter((h) => {
    if (h.kind === "infest")
      return (
        new Set(stepsToward(S, away(h.target)).map((d) => d.kind)).size > 1
      );
    const t = h.kind === "confine" ? one(S, "confinedIn", h.target) : h.target;
    const op = REMEDY[h.kind];
    return (
      t &&
      op &&
      (capHolders(S, op, t).length > 1 ||
        Object.values(S.ents).some((e) => e.bypass === t))
    );
  });
  const shapes = def.endings
    .flatMap((e) => conjuncts(e.condition))
    .map((e) => JSON.stringify(e));
  const parts: Record<string, number> = {
    grounded:
      past.filter((h) =>
        h.actor
          ? h.motiveIds.length
          : ["nature", "displaced", "famine"].includes(h.reason.type),
      ).length / past.length,
    tied: important.length ? tied.length / important.length : 0,
    variety: Math.min(1, family.size / 4),
    alternatives: walls.length ? many.length / walls.length : 0,
    conflict: past.some((h) => h.motiveIds.length) ? 1 : 0,
    growth: events.some((e) =>
      e.actions.some(
        (a) =>
          !a.battle &&
          !a.disabled &&
          (a.special ||
            a.kind === "recruit" ||
            (a.gains && S.ents[a.gains]?.battle)),
      ),
    )
      ? 1
      : 0,
    fresh: shapes.length ? new Set(shapes).size / shapes.length : 0,
  };
  const score = Object.values(parts).reduce((a, b) => a + b, 0) / 7;
  return { score, parts };
}
export { siteOfPlace };
