// One-step voluntary behaviour of people other than the hero.

import { evaluate } from "../core/expr.ts";
import { gain, type Rules } from "../core/physics.ts";
import {
  alive,
  asPerson,
  controllerPerson,
  ent,
  feels,
  findPath,
  isFree,
  isMissing,
  one,
  placeOf,
} from "../core/state.ts";
import { capHolders, readyToReturn, stepsToward } from "../core/writers.ts";
import type { ChangeKind, Delta, Op, Reaction, State } from "../types.ts";

export const SEVERE: ChangeKind[] = [
  "slay",
  "confine",
  "break",
  "seal",
  "cut",
  "depose",
  "seize",
];
const LIMIT = 4;

// Returns the most beneficial act a person could carry out right now, or null.
export function bestReaction(S: State, def: Rules, p: string): Reaction | null {
  const e = asPerson(S, p);
  if (!e || !isFree(S, p) || e.protagonist || one(S, "accompanies", p))
    return null;
  const here = placeOf(S, p);
  const options = new Map<string, Reaction>();
  for (const v of e.values) {
    // Punishing somebody is left to the hero.
    if (v.kind === "justice" || evaluate(S, v.desired)) continue;
    for (const d of stepsToward(S, v.desired)) {
      const key = `${d.kind}|${d.target}|${d.facility ?? d.person ?? ""}|${d.loser ?? ""}`;
      if (options.has(key) || (e.resigned ?? []).includes(key)) continue;
      const via = able(S, p, d);
      if (!via || d.pre.some((x) => !evaluate(S, x))) continue;
      const site = (d.kind === "go" ? here : (d.site ?? here)) as string; // a living person is always somewhere
      const path = findPath(S, here, site);
      if (!path || path.blocked.length || path.routes.length > 1) continue; // a single hand reaches the next place at most
      const ops: Op[] =
        path.routes.length && d.kind !== "staff" && d.kind !== "go"
          ? [{ op: "move", type: "at", from: p, to: site }, ...d.ops]
          : d.ops;
      const burden =
        3 +
        path.routes.length * 4 +
        (SEVERE.includes(d.kind)
          ? 14 * e.drives.empathy + 8 * (1 - e.drives.aggression)
          : 0) +
        (one(S, "staffs", p) && path.routes.length ? 8 : 0);
      const delta = gain(S, def, p, ops);
      if (delta === null) continue;
      options.set(key, {
        key,
        who: p,
        delta: d,
        ops,
        via,
        site,
        valueId: v.id,
        score: Math.round((delta - burden) * 100) / 100,
        severe: SEVERE.includes(d.kind),
      });
    }
  }
  return (
    [...options.values()]
      .filter((o) => o.score > LIMIT)
      .sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1))[0] ?? null
  );
}

// Only a fierce person raises a hand against another, and only out of hatred.
const hostile = (S: State, p: string, { target: q }: Delta) =>
  asPerson(S, p).drives.aggression > 0.75 &&
  feels(S, p, q) <= -50 &&
  q !== p &&
  alive(S, q) &&
  !isMissing(S, q) &&
  !ent(S, q).protagonist
    ? p
    : null;
function able(S: State, p: string, d: Delta) {
  const e = asPerson(S, p);
  switch (d.kind) {
    case "go":
      // Home is where somebody who went into hiding does not want to be yet.
      return d.target === p && readyToReturn(S, p) ? p : null;
    case "staff":
      return d.target === p ? p : null;
    case "give":
    case "install":
      return one(S, "ownedBy", d.target) === p ? p : null;
    case "publish":
      return S.rels[`knows:${p}>${d.target}`] ? p : null;
    case "slay":
      if (ent(S, d.target).kind === "creature")
        return (
          capHolders(S, d.cap ?? "", d.target).find((h) => h.who === p)?.via ??
          null
        );
      return null; // people never take each other's lives
    case "confine":
      return hostile(S, p, d);
    case "break":
      return e.drives.aggression > 0.6 && controllerPerson(S, d.target) !== p
        ? p
        : null;
    case "depose":
    case "seize":
    case "appoint":
    case "learn":
    case "explore":
    case "reconcile":
      return null;
    default:
      return d.cap
        ? (capHolders(S, d.cap, d.target).find((h) => h.who === p)?.via ?? null)
        : null;
  }
}
