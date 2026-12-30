// Goals are unmet values; endings are normalised combinations of goals that somebody actually holds.

import {
  and,
  contradictory,
  eq,
  evaluate,
  normalize,
  not,
  rel,
} from "../core/expr.ts";
import { dilemmas, type Pledge, unsettled } from "../core/guilt.ts";
import { newBudget, solve } from "../core/regress.ts";
import { canonical } from "../core/rng.ts";
import { siteOf } from "../core/writers.ts";
import type {
  Budget,
  Definition,
  EndingDraft,
  EndingType,
  Expr,
  State,
  Value,
} from "../types.ts";
import {
  alive,
  asCreature,
  asInfo,
  asPerson,
  ent,
  feels,
  isLost,
  isMissing,
  isVeiled,
  ofKind,
  one,
  prop,
  siteOfPlace,
} from "./support.ts";
import { appeal } from "./wishes.ts";

// How somebody fares whom nobody can find is unknown, so nobody can wish them well again yet.
export const unmet = (S: State, p: string) =>
  (S.ents[p].values ?? []).filter(
    (v) => !evaluate(S, v.desired) && !outOfTouch(S, v),
  );
export const outOfTouch = (S: State, v: Value) =>
  v.kind === "loved" && isLost(S, v.about);
const strip = (e: Expr) => (e[0] === "and" ? normalize(e) : e);

// A value together with whoever holds it.
export interface Wish {
  p: string;
  v: Value;
}
export function endingFrom(
  S: State,
  parts: Wish[],
  type: EndingType,
  extra: Pick<EndingDraft, "cause">,
): EndingDraft {
  const condition = strip(and(...parts.map((x) => x.v.desired)));
  const lead = parts[0].v;
  const spot =
    lead.about &&
    lead.kind !== "reunion" &&
    !isVeiled(S, lead.about) && // the place would give a missing person away
    ["person", "facility", "source", "route", "phenomenon", "item"].includes(
      ent(S, lead.about)?.kind,
    )
      ? siteOf(S, lead.about)
      : null;
  return {
    type,
    condition,
    goals: parts.map((x) => ({
      id: `go:${x.v.id}`,
      holder: x.p,
      valueId: x.v.id,
      desired: x.v.desired,
      kind: x.v.kind,
      about: x.v.about,
      reasons: x.v.reasons,
    })),
    weight: parts.reduce((n, x) => n + x.v.importance, 0) / parts.length,
    finalAction: {
      place:
        spot && ent(S, spot)?.kind === "place"
          ? spot
          : asPerson(S, parts[0].p).home,
      kind: lead.kind,
      about: lead.about,
    },
    ...extra,
  };
}

// What to do about the deed of somebody dear, besides bringing it into the open.
export function settlements(S: State, hero: string): EndingDraft[] {
  return dilemmas(S, hero)
    .filter(({ info }) => unsettled(S, info))
    .slice(0, 1)
    .flatMap(({ info, culprit, wish }) =>
      (["silence", "amends"] as const).map((kind) =>
        endingFrom(
          S,
          [
            {
              p: hero,
              v: {
                id: `${kind === "silence" ? "si" : "am"}:${info}`,
                kind,
                desired: and(
                  eq(culprit, "alive", true),
                  eq(info, kind === "silence" ? "kept" : "atoned", true),
                ),
                importance: wish.importance,
                reasons: [
                  {
                    type: "dear",
                    who: culprit,
                    info,
                    deed: asInfo(S, info).change,
                  },
                ],
                about: culprit,
              },
            },
          ],
          kind,
          { cause: asInfo(S, info).change ?? null },
        ),
      ),
    );
}
// Keeping the promise to see a deed punished, wound up where the one it was made to is.
export function verdict(S: State, { victim, v, info }: Pledge): EndingDraft {
  const e = endingFrom(
    S,
    [
      {
        p: victim,
        v: {
          ...v,
          desired: and(eq(victim, "alive", true), eq(info, "redressed", true)),
        },
      },
    ],
    "verdict",
    { cause: asInfo(S, info).change ?? null },
  );
  return {
    ...e,
    finalAction: { ...e.finalAction, place: siteOfPlace(S, victim) },
  };
}
// Candidate endings from the protagonist's view of the past conflicts.
export function endingCandidates(S: State, def: Definition, hero: string) {
  const out: EndingDraft[] = [];
  const mine = unmet(S, hero)
    .filter((v) => v.importance >= 20 && v.kind !== "shield")
    .sort((a, b) => appeal(b) - appeal(a));
  const holder = (id: string) => {
    for (const p of ofKind(S, "person")) {
      const v = asPerson(S, p).values.find((x) => x.id === id);
      if (v) return { p, v };
    }
    return null;
  };
  const own = mine
    .slice(0, 3)
    .map((v) =>
      endingFrom(S, [{ p: hero, v }], "own", { cause: causeOf(S, def, v) }),
    );
  // Right after the main one, since only a few endings are kept.
  out.push(...own.slice(0, 1), ...settlements(S, hero), ...own.slice(1));
  // A beast that somebody set loose leaves the choice between the beast and whoever is to blame.
  for (const v of mine.filter((x) => x.kind === "avenge")) {
    const { plight, cause } = asCreature(S, v.about),
      info = ofKind(S, "info").find((n) => asInfo(S, n).beast === v.about);
    if (plight !== "loosed" || !cause || !info || prop(S, info, "public"))
      continue;
    const truth: Value = {
      id: `tr:${v.id}`,
      kind: "truth",
      desired: eq(info, "public", true),
      importance: v.importance,
      reasons: [{ type: "justice", who: cause }],
      about: info,
    };
    out.push(
      endingFrom(S, [{ p: hero, v: truth }], "truth", {
        cause: asInfo(S, info).change ?? null,
      }),
    );
  }
  if (mine.length > 1 && mine[0].about !== mine[1].about)
    out.push(
      endingFrom(
        S,
        mine.slice(0, 2).map((v) => ({ p: hero, v })),
        "whole",
        { cause: causeOf(S, def, mine[0]) },
      ),
    );
  for (const h of def.past) {
    if (!h.valueId || !h.actor || !alive(S, h.actor)) continue;
    const loss = holder(h.valueId),
      motive = h.motiveIds[0] && holder(h.motiveIds[0]);
    if (
      !loss ||
      evaluate(S, loss.v.desired) ||
      !(
        loss.p === hero ||
        mine.some((v) => v.about === loss.v.about) ||
        feels(S, hero, loss.p) >= 40
      )
    )
      continue;
    if (
      motive &&
      motive.p !== hero &&
      !["grudge", "secret", "claim"].includes(motive.v.kind)
    )
      out.push(endingFrom(S, [loss, motive], "coexist", { cause: h.id }));
    const peace: Value = {
      id: `pe:${h.id}`,
      kind: "peace",
      desired: ["gte", ["relval", "feels", loss.p, h.actor], ["const", 20]],
      importance: 50,
      reasons: [{ type: "peace", who: h.actor }],
      about: h.actor,
    };
    if (loss.p !== hero && motive)
      out.push(
        endingFrom(S, [loss, { p: loss.p, v: peace }], "reconcile", {
          cause: h.id,
        }),
      );
    const info =
      ofKind(S, "info").find(
        (n) => asInfo(S, n).change === h.id && asInfo(S, n).fact === "cause",
      ) ??
      ofKind(S, "info").find(
        (n) =>
          asInfo(S, n).change === h.reason.deed &&
          asInfo(S, n).disgraces === h.actor,
      );
    if (info && !prop(S, info, "public")) {
      const truth: Value = {
        id: `tr:${h.id}`,
        kind: "truth",
        desired: eq(info, "public", true),
        importance: 55,
        reasons: [{ type: "justice", who: h.actor }],
        about: info,
      };
      const office = ofKind(S, "office").find(
        (o) => one(S, "heldBy", o) === h.actor,
      );
      const second: Wish = office
        ? {
            p: loss.p,
            v: {
              id: `dp:${h.id}`,
              kind: "removal",
              desired: not(rel("heldBy", office, h.actor)),
              importance: 50,
              reasons: [{ type: "justice", who: h.actor }],
              about: office,
            },
          }
        : loss;
      out.push(
        endingFrom(S, [{ p: loss.p, v: truth }, second], "truth", {
          cause: h.id,
        }),
      );
    }
    // The other side's wish, together with relief for those it currently harms.
    if (motive && motive.v.kind !== "grudge") {
      const harmed = ofKind(S, "person").filter(
        (q) =>
          alive(S, q) &&
          prop(S, q, "ailing") &&
          !isMissing(S, q) &&
          q !== h.actor,
      )[0];
      if (harmed)
        out.push(
          endingFrom(
            S,
            [
              motive,
              {
                p: hero,
                v: {
                  id: `rl:${h.id}`,
                  kind: "relief",
                  desired: and(
                    eq(harmed, "alive", true),
                    eq(harmed, "ailing", false),
                  ),
                  importance: 45,
                  reasons: [{ type: "relief", who: harmed }],
                  about: harmed,
                },
              },
            ],
            "other",
            { cause: h.id },
          ),
        );
    }
  }
  const seen = new Set<string>();
  return out.filter((e) => {
    const k = canonical(normalize(e.condition));
    if (seen.has(k) || contradictory(e.condition) || evaluate(S, e.condition))
      return false;
    seen.add(k);
    e.signature = k;
    return true;
  });
}
export const causeOf = (S: State, def: Definition, v: Value) => {
  const { type, deed } = v.reasons[0];
  if (["unexplained", "suspicion", "slain", "vanished"].includes(type) && deed)
    return deed;
  const hit =
    def.past.find((h) => h.valueId === v.id) ??
    def.past.find(
      (h) => [h.target, h.facility, h.strands].includes(v.about) && h.valueId,
    ) ??
    def.past.find(
      (h) => h.facility && S.ents[v.about]?.lifeline === h.facility,
    );
  return hit?.id ?? null;
};

export function checkEnding(
  S: State,
  def: Definition,
  ending: Pick<EndingDraft, "condition">,
  budget: Budget,
) {
  return solve(S, def, ending.condition, budget);
}
export { newBudget, siteOfPlace };
