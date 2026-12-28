// Wishes that the past leaves open: a death nobody explained, a falling-out over somebody else's deed.
// Nothing here breaks a held value, so fulfilling such a wish does not restore an earlier state.

import { eq } from "../core/expr.ts";
import { ashamed, dilemmas, motiveOf } from "../core/guilt.ts";
import type { PastChange, State, Value, ValueKind } from "../types.ts";
import type { Builder } from "./builder.ts";
import { addValue } from "./structure.ts";
import {
  alive,
  asInfo,
  asPerson,
  feels,
  findPath,
  has,
  isFree,
  isMissing,
  ofKind,
  siteOfPlace,
  to,
} from "./support.ts";

// Wishes for something new or unsettled. Every other kind asks for a lost state to come back.
export const FORWARD: ValueKind[] = [
  "truth",
  "peace",
  "seat",
  "prize",
  "founding",
  "avenge",
  "reunion",
];
// In how many worlds out of a hundred somebody who could be the hero has such a wish open. Rough figures,
// measured on world seeds 0-99. They need not be exact, since only their square root counts.
const PREVALENCE: Partial<Record<ValueKind, number>> = {
  prize: 51,
  lifeline: 50,
  truth: 39,
  peace: 39,
  founding: 33,
  loved: 31,
  duty: 30, // or devotion, once the hero has left the post
  devotion: 30,
  seat: 30,
  free: 25,
  avenge: 22,
  reunion: 22,
  home: 20,
  office: 16,
  relic: 13,
};
// How much a wish counts when the hero and the main goal are chosen. Common kinds yield to rare ones,
// but only by degrees: a pressing common wish still outweighs a faint rare one.
export const appeal = (v: Pick<Value, "kind" | "importance">) =>
  v.importance * Math.sqrt(30 / (PREVALENCE[v.kind] ?? 30));
// Below this, the other person still holds the matter against somebody.
export const FORGIVEN = 20;

// The fact behind a past change. It is shared, whoever asks for it first.
export function causeInfo(b: Builder, h: PastChange) {
  const S = b.S;
  const old = ofKind(S, "info").find(
    (i) => asInfo(S, i).fact === "cause" && asInfo(S, i).change === h.id,
  );
  if (old || !h.actor) return old ?? null;
  const id = b.add(
    "info",
    {
      tags: ["cause"],
      fact: "cause",
      change: h.id,
      disgraces:
        ["break", "take", "usurp", "confine", "infest", "loose"].includes(
          h.kind,
        ) && !h.public
          ? h.actor
          : null,
      by: h.actor,
      props: { discovered: false, public: h.public, evidence: false },
    },
    "knowledge",
    { parents: [h.actor] },
  );
  b.link("knows", h.actor, id);
  return id;
}

export function buildWishes(b: Builder) {
  wishForTruth(b);
  fallOut(b);
}

// Whoever was wronged by a hidden deed, and those close to them, want it out in the open.
function wishForTruth(b: Builder) {
  const S = b.S;
  for (const i of ofKind(S, "info")) {
    const e = asInfo(S, i),
      h = b.def.past.find((x) => x.id === e.change);
    if (e.fact !== "deed" || !e.disgraces || !h?.actor) continue;
    for (const p of ofKind(S, "person")) {
      if (!alive(S, p) || p === h.actor || has(S, "knows", p, i)) continue;
      if (p !== h.victim && feels(S, p, h.victim) < 60) continue;
      const { curiosity, empathy } = asPerson(S, p).drives;
      addValue(
        b,
        p,
        "truth",
        eq(i, "public", true),
        (p === h.victim ? 40 : 25) + (curiosity + empathy) * 22,
        [{ type: "unexplained", who: h.target, deed: h.id, info: i }],
        { about: i },
      );
    }
  }
}

// The victim of a change with a hidden culprit may blame somebody close to them who had no part in it.
function fallOut(b: Builder) {
  const S = b.S,
    r = b.rng("fallout");
  const guilty = new Set(b.def.past.map((h) => h.actor));
  const options = b.def.past
    .filter((h) => h.valueId && h.actor && !h.public && alive(S, h.victim))
    .flatMap((h) =>
      ofKind(S, "person")
        .filter(
          (p) =>
            p !== h.victim &&
            p !== h.target &&
            isFree(S, p) &&
            !guilty.has(p) &&
            (has(S, "kin", p, h.victim) || feels(S, p, h.victim) >= 45),
        )
        .map((p) => ({ h, p })),
    );
  if (!options.length || !r.chance(0.75)) return;
  const { h, p } = r.pick(options),
    q = h.victim,
    info = causeInfo(b, h) as string;
  b.apply(
    {
      op: "feel",
      from: q,
      to: p,
      delta: -r.range(15, 35) - feels(S, q, p),
    },
    // Longing for somebody takes a bond, also between relatives who were never close.
    { op: "feel", from: p, to: q, delta: Math.max(0, 45 - feels(S, p, q)) },
  );
  asPerson(S, q).suspects = { who: p, info };
  // Affection that has just turned to suspicion no longer makes the other's health a wish.
  asPerson(S, q).values = asPerson(S, q).values.filter(
    (v) =>
      v.kind !== "loved" ||
      v.about !== p ||
      b.def.past.some((x) => x.valueId === v.id), // the past still refers to it
  );
  const { loyalty, empathy } = asPerson(S, p).drives;
  addValue(
    b,
    p,
    "peace",
    ["gte", ["relval", "feels", q, p], ["const", FORGIVEN]],
    35 + (loyalty + empathy) * 25,
    [{ type: "suspicion", who: q, deed: h.id, info }],
    { about: q },
  );
}

// The facts that the hero's own wishes turn on.
export const soughtBy = (S: State, hero: string) =>
  asPerson(S, hero)
    .values.filter((v) => ["truth", "peace"].includes(v.kind))
    .flatMap((v) => v.reasons[0].info ?? []);

// Somebody some way off knows what the hero has to find out, so that finding out takes a journey.
export function placeWitnesses(b: Builder) {
  const S = b.S,
    r = b.rng("witness"),
    { hero } = b.def;
  for (const info of new Set(soughtBy(S, hero))) {
    const h = b.def.past.find((x) => x.id === asInfo(S, info).change);
    const pool = ofKind(S, "person").filter(
      (p) =>
        alive(S, p) &&
        !isMissing(S, p) &&
        p !== hero &&
        p !== h?.actor &&
        p !== h?.victim &&
        asPerson(S, p).suspects?.info !== info,
    );
    if (!pool.length || pool.some((p) => has(S, "knows", p, info))) continue;
    const distance = (p: string) =>
      findPath(S, siteOfPlace(S, hero), siteOfPlace(S, p))?.routes.length ?? 1;
    b.link(
      "knows",
      r.weighted(pool, (p) => 0.2 + distance(p) ** 2),
      info,
    );
  }
}

// Why somebody dear did it, which the hero has to understand before talking to them about it.
export function placeMotives(b: Builder) {
  const S = b.S,
    r = b.rng("motive"),
    { hero } = b.def;
  for (const { info, culprit } of dilemmas(S, hero)) {
    if (motiveOf(S, info)) continue;
    const motive = b.add(
      "info",
      {
        tags: ["motive"],
        fact: "motive",
        change: asInfo(S, info).change,
        by: culprit,
        props: { discovered: false, public: false, evidence: false },
      },
      "knowledge",
      { parents: [culprit] },
    );
    b.link("knows", culprit, motive);
    const others = ofKind(S, "person").filter(
      (p) =>
        alive(S, p) &&
        !isMissing(S, p) &&
        p !== hero &&
        p !== culprit &&
        asPerson(S, p).suspects?.info !== info,
    );
    if (others.length) b.link("knows", r.pick(others), motive);
  }
}

// Those who could be asked about a fact: not the one it would disgrace.
export const witnesses = (S: State, info: string) =>
  to(S, "knows", info)
    .map((x) => x.from)
    .filter((p) => alive(S, p) && !isMissing(S, p) && !ashamed(S, p, info));
