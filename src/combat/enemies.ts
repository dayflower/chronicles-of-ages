// An opponent's strength and fixed cycle come from its body, gear, station and temper.

import { evaluate, rel } from "../core/expr.ts";
import { stream } from "../core/rng.ts";
import { one, prop, to } from "../core/state.ts";
import { BEAST_MOVES, SAPIENTS, SPECIAL_MOVES } from "../data/semantics.ts";
import type {
  Creature,
  Definition,
  Effect,
  Enemy,
  Expr,
  Person,
  Sapient,
  State,
} from "../types.ts";

// How hard a beast of the past hits per turn on average, relative to a single plain blow.
const EVEN = 0.9;

export function makeEnemy(def: Definition, S: State, id: string): Enemy {
  const e = S.ents[id] as Person | Creature,
    r = stream(def.version, def.worldSeed, def.candidate, "enemy", id);
  const { scale, statuses } = def;
  const person = e.kind === "person" ? e : null;
  const moves = (e.kind === "creature" && SPECIAL_MOVES[e.noun]) || BEAST_MOVES;
  const might =
    e.kind === "person"
      ? 0.75 +
        e.drives.aggression * 0.4 +
        (["guard", "hunter"].includes(e.role) ? 0.15 : 0)
      : 0.6 + e.danger * 0.17;
  const hp = Math.round(scale.power * 3 * might * (0.9 + r.next() * 0.2));
  const hit = scale.hp * 0.22 * might;
  const foeStatus = statuses.filter((s) => s.scope === "foe"),
    selfStatus = statuses.filter(
      (s) => s.scope === "self" && s.effect !== "insight",
    );
  const pattern: Effect[][] = [],
    requirements: (Expr | null)[] = [],
    provenance: string[] = [];
  const n = r.range(2, 4),
    charge = r.chance(0.4) ? r.range(1, n - 1) : -1;
  const strike = (k: number): Effect => ({
    op: "damage",
    target: "foe",
    fixedAmount: Math.max(1, Math.round(hit * k)),
  });
  for (let i = 0; i < n; i++) {
    const kind =
      i === charge
        ? "heavy"
        : i === charge - 1
          ? "ready"
          : i === 0
            ? "strike"
            : r.weighted(
                ["strike", "guard", "curse", "boost"] as const,
                (k) =>
                  ({
                    strike: 4,
                    guard: 2,
                    curse: foeStatus.length ? 2 : 0,
                    boost: selfStatus.length ? 1 : 0,
                  })[k],
              );
    if (kind === "strike") pattern.push([strike(0.9 + r.next() * 0.3)]);
    if (kind === "heavy") pattern.push([strike(1.75)]);
    if (kind === "ready")
      pattern.push([
        { op: "block", target: "self", fixedAmount: Math.round(hit * 0.8) },
        strike(0.35),
      ]);
    if (kind === "guard")
      pattern.push([
        strike(0.6),
        { op: "block", target: "self", fixedAmount: Math.round(hit * 0.7) },
      ]);
    if (kind === "curse")
      pattern.push([
        strike(0.55),
        {
          op: "status",
          target: "foe",
          statusId: r.pick(foeStatus).id,
          fixedAmount: 2,
        },
      ]);
    if (kind === "boost")
      pattern.push([
        strike(0.5),
        {
          op: "status",
          target: "self",
          statusId: r.pick(selfStatus).id,
          fixedAmount: 2,
        },
      ]);
    requirements.push(null);
    provenance.push(
      person
        ? (SAPIENTS.find((s) => s.id === person.sapient) as Sapient).body[i % 2]
        : moves[i % moves.length],
    );
  }
  // The moves drawn above differ a lot in how hard they hit over a whole cycle. That variety suits chance
  // meetings, but would decide by luck alone how hard a hunt is.
  if (e.kind === "creature" && e.plight) {
    const blows = pattern.flat().filter((x) => x.op === "damage"),
      mean = blows.reduce((sum, x) => sum + x.fixedAmount, 0) / n;
    for (const x of blows)
      x.fixedAmount = Math.max(
        1,
        Math.round((x.fixedAmount * hit * EVEN) / mean),
      );
  }
  // Gear and station strengthen particular moves, and those moves fail when the support is gone.
  const start = def.initial?.rels ?? {};
  const gear = Object.values(start).find(
    (x) =>
      x.type === "ownedBy" && x.to === id && def.initial.ents[x.from].battle,
  );
  if (gear) {
    pattern[n - 1].push(strike(0.35));
    requirements[n - 1] = rel("ownedBy", gear.from, id);
    provenance[n - 1] = S.ents[gear.from].name;
  }
  const office = Object.values(start).find(
    (x) => x.type === "heldBy" && x.to === id,
  );
  if (office) {
    pattern[0].push({
      op: "block",
      target: "self",
      fixedAmount: Math.round(hit * 0.5),
    });
    requirements[0] = rel("heldBy", office.from, id);
  }
  const live = requirements.map((q) => !q || evaluate(S, q));
  return {
    id,
    name: e.name,
    hp,
    provenance,
    requirements,
    // An unsupported slot keeps only its basic first effect.
    pattern: pattern.map((slot, i) => (live[i] ? slot : slot.slice(0, 1))),
    weakened: live.some((x) => !x),
    ailing: Boolean(prop(S, id, "ailing")),
    confined: Boolean(one(S, "confinedIn", id)),
    carries: to(S, "ownedBy", id).map((x) => x.from),
  };
}
