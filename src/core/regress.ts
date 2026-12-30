// Bounded backward search. Finds viable plans, or reports which capability is missing.
import type {
  Budget,
  CapHolder,
  Definition,
  Delta,
  Expr,
  Impossibility,
  Missing,
  PropKey,
  SolvedStep,
  State,
  Term,
} from "../types.ts";
import { eq, evaluate, flipped, normalize, parts } from "./expr.ts";
import { type Rules, transact } from "./physics.ts";
import { canonical } from "./rng.ts";
import {
  alive,
  cloneState,
  findPath,
  isMissing,
  one,
  placeOf,
} from "./state.ts";
import { capHolders, writers } from "./writers.ts";

// depth counts state-changing operations nested along one causal chain.
export const newBudget = (): Budget => ({
  nodes: 2000,
  depth: 6,
  beam: 4,
  used: 0,
});
export interface Solution {
  ok: boolean;
  plans: SolvedStep[][];
  missing: Missing[];
}
interface Branch {
  S: State;
  steps: SolvedStep[];
}
const NEEDS_NO_HOLDER = ["force", "depose", "confine", "break"];

// The hero has to meet whoever helps, and the helper (or the hero carrying the tool) has to get to the spot.
function travel(S: State, hero: string, w: Delta, h: CapHolder | null) {
  if (!hero || !S.ents[hero]) return [];
  const T = S.ents[w.target],
    out: Expr[] = [];
  const open = (who: string, p: string) => {
    const x = findPath(S, placeOf(S, who), p);
    return x && !x.blocked.length;
  };
  const need = (who: string, p: string | null) => {
    if (p && S.ents[p]?.kind === "place" && !open(who, p))
      out.push(["reachable", who, p]);
  };
  const spot = (who: string) =>
    T.kind === "route" && open(who, T.b) ? T.b : w.site;
  const byItem = h?.via && S.ents[h.via]?.kind === "item";
  if (h?.who && h.who !== hero && !byItem) {
    need(hero, placeOf(S, h.who));
    need(h.who, spot(h.who));
  } else {
    if (h && byItem) need(hero, placeOf(S, h.via));
    need(hero, spot(hero));
  }
  return out;
}

export function solve(
  S: State,
  def: Rules & Pick<Definition, "hero">,
  goal: Expr,
  budget: Budget,
  opts: { exclude?: string[] } = {},
): Solution {
  const missing = new Map<string, Missing>();
  const beam = budget.beam;
  function attempt(
    state: State,
    goalExpr: Expr,
    path: string[],
    depth: number,
  ): Branch[] {
    if (budget.used >= budget.nodes) {
      budget.exhausted = true;
      return [];
    }
    budget.used++;
    if (evaluate(state, goalExpr)) return [{ S: state, steps: [] }];
    const key = canonical(normalize(goalExpr));
    if (path.includes(key) || depth > budget.depth) return [];
    const trail = [...path, key];
    if (goalExpr[0] === "and") {
      for (const order of [parts(goalExpr), parts(goalExpr).reverse()]) {
        let sols: Branch[] = [{ S: state, steps: [] }];
        for (const child of order) {
          sols = sols
            .flatMap((s) =>
              attempt(s.S, child, trail, depth).map((t) => ({
                S: t.S,
                steps: [...s.steps, ...t.steps],
              })),
            )
            .slice(0, beam);
          if (!sols.length) break;
        }
        const good = sols.filter((s) => evaluate(s.S, goalExpr)); // later steps must not undo earlier ones
        if (good.length) return good;
      }
      return [];
    }
    if (goalExpr[0] === "or")
      return parts(goalExpr)
        .flatMap((x) => attempt(state, x, trail, depth))
        .slice(0, beam);
    if (
      goalExpr[0] === "not" &&
      (goalExpr[1][0] === "and" || goalExpr[1][0] === "or")
    ) {
      return attempt(state, flipped(goalExpr[1]), trail, depth);
    }
    const found: Branch[] = [];
    for (const w of writers(state, goalExpr)) {
      if (found.length >= beam) break;
      if (w.expand) {
        // an enabling step may only be the first of several, so the goal is tried again after progress
        for (const s of attempt(state, w.expand, trail, depth)) {
          if (evaluate(s.S, goalExpr)) found.push(s);
          else if (s.steps.length)
            found.push(
              ...attempt(s.S, goalExpr, path, depth + 1).map((t) => ({
                S: t.S,
                steps: [...s.steps, ...t.steps],
              })),
            );
        }
        continue;
      }
      let actors: (CapHolder | null)[] = [null];
      if (w.cap && !NEEDS_NO_HOLDER.includes(w.cap)) {
        actors = capHolders(state, w.cap, w.target).filter(
          (h) => !opts.exclude?.includes(h.via),
        );
        if (!actors.length) {
          missing.set(`${w.cap}|${w.target}`, {
            cap: w.cap,
            target: w.target,
            kind: w.kind,
          });
          continue;
        }
      }
      for (const h of actors.slice(0, 3)) {
        const pre: Expr[] = [...w.pre, ...travel(state, def.hero, w, h)];
        if (h?.who && alive(state, h.who) && one(state, "confinedIn", h.who))
          pre.push(["not", ["rel", "confinedIn", h.who, "*"]]);
        if (h?.who && isMissing(state, h.who))
          pre.push(eq(h.who, "missing", false));
        const goalPre: Expr = pre.length > 1 ? ["and", ...pre] : pre[0];
        const before: Branch[] = pre.length
          ? attempt(state, goalPre, trail, depth + 1)
          : [{ S: state, steps: [] }];
        for (const b of before.slice(0, 2)) {
          const next = cloneState(b.S);
          if (!transact(next, def, w.ops).ok) continue;
          const step: SolvedStep = {
            kind: w.kind,
            cap: w.cap,
            target: w.target,
            who: h?.who ?? null,
            via: h?.via ?? null,
            ops: w.ops,
          };
          if (evaluate(next, goalExpr))
            found.push({ S: next, steps: [...b.steps, step] });
          else if (w.kind === "explore")
            found.push(
              ...attempt(next, goalExpr, path, depth + 1).map((t) => ({
                S: t.S,
                steps: [...b.steps, step, ...t.steps],
              })),
            );
        }
      }
    }
    return found.slice(0, beam);
  }
  const plans = attempt(cloneState(S), goal, [], 0);
  return {
    ok: plans.length > 0,
    plans: plans.map((p) => p.steps),
    missing: [...missing.values()],
  };
}

// Proof that a condition can never become true again, or null.
export function impossible(S: State, e: Expr): Impossibility | null {
  if (evaluate(S, e)) return null;
  if (e[0] === "and") {
    for (const x of parts(e)) {
      const p = impossible(S, x);
      if (p) return p;
    }
    return null;
  }
  if (e[0] === "or") {
    const l = parts(e).map((x) => impossible(S, x));
    return l.every(Boolean) ? l[0] : null;
  }
  if (e[0] === "not") {
    const a = e[1];
    if (a[0] !== "eq" || a[1][0] !== "prop" || a[1][2] !== "public")
      return null;
    const id = a[1][1] as string;
    return S.ents[id].props.public ? { why: "exposed", id } : null;
  }
  if (e[0] === "eq" && e[1][0] === "prop") {
    const [, id, key] = e[1] as ["prop", string, PropKey];
    if (S.ents[id].gone) return { why: "gone", id };
    if (
      ["alive", "ailing", "missing", "met"].includes(key) &&
      S.ents[id].kind === "person" &&
      !alive(S, id)
    )
      return { why: "dead", id };
    if (key === "alive" && e[2][1] === false && S.ents[id].props.left)
      return { why: "left", id };
    if (key === "missing" && !e[2][1] && S.ents[id].props.sheltered)
      return { why: "sheltered", id };
    if (["public", "atoned"].includes(key) && e[2][1] && S.ents[id].props.vowed)
      return { why: "vowed", id };
    if (["pledged", "redressed"].includes(key) && S.ents[id].props.declined)
      return { why: "declined", id };
    if (key === "kept" && S.ents[id].props.atoned)
      return { why: "exposed", id };
    if (["vowed", "kept", "atoned"].includes(key) && S.ents[id].props.public)
      return { why: "exposed", id };
  }
  const who: Term[] =
    e[0] === "rel"
      ? [e[2], e[3]]
      : e[0] === "reachable"
        ? [e[1]]
        : e[0] === "gte" && e[1][0] === "relval"
          ? [e[1][2], e[1][3]]
          : [];
  for (const id of who)
    if (
      typeof id === "string" &&
      S.ents[id]?.kind === "person" &&
      !alive(S, id)
    )
      return { why: "dead", id };
  return null;
}
