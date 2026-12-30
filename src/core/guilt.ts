// A hidden deed that one of the hero's own wishes turns on, done by somebody dear to the hero.
// Everything about a wish that changes its meaning on the way starts from here.

import type { Definition, State, Value } from "../types.ts";
import { eq, evaluate, or, rel } from "./expr.ts";
import {
  alive,
  asCreature,
  asInfo,
  asPerson,
  ent,
  feels,
  has,
  isLost,
  ofKind,
  one,
  prop,
  to,
} from "./state.ts";

const DEAR = 45;
// How many acts of the hero a promised secret in danger lasts until people murmur, and until it is out.
export const WHISPERS = { murmur: 6, leak: 12 };

export interface Dilemma {
  wish: Value;
  info: string; // the fact that explains the deed
  culprit: string;
}
// The hidden fact behind a wish, or null for wishes that do not turn on anybody's deed.
export function factBehind(S: State, v: Value): string | null {
  if (v.kind === "truth") return v.about;
  if (v.kind === "peace") return v.reasons[0]?.info ?? null;
  if (v.kind === "avenge" && asCreature(S, v.about).plight === "loosed")
    return releaseOf(S, v.about);
  return null;
}
// The fact that tells who set a beast loose.
export const releaseOf = (S: State, beast: string) =>
  ofKind(S, "info").find(
    (i) => asInfo(S, i).fact === "cause" && asInfo(S, i).beast === beast,
  ) ?? null;

export function dilemmas(S: State, hero: string): Dilemma[] {
  const out: Dilemma[] = [];
  for (const wish of asPerson(S, hero).values) {
    const info = factBehind(S, wish),
      culprit = info && asInfo(S, info).by;
    if (
      info &&
      culprit &&
      culprit !== hero &&
      alive(S, culprit) &&
      feels(S, hero, culprit) >= DEAR &&
      !out.some((x) => x.info === info)
    )
      out.push({ wish, info, culprit });
  }
  return out;
}
export const motiveOf = (S: State, info: string) =>
  ofKind(S, "info").find(
    (i) =>
      asInfo(S, i).fact === "motive" &&
      asInfo(S, i).change === asInfo(S, info).change,
  ) ?? null;
// Whoever and whatever could still give a deed away: people who know of it or of the reason for it and
// have not agreed to keep quiet, and the place where its traces lie.
export function threatsTo(S: State, info: string) {
  const { by } = asInfo(S, info),
    motive = motiveOf(S, info);
  const people = new Set(
    [info, motive]
      .filter((i) => i !== null)
      .flatMap((i) => to(S, "knows", i).map((r) => r.from)),
  );
  return {
    people: [...people]
      .filter(
        (p) =>
          p !== by &&
          !ent(S, p).protagonist &&
          alive(S, p) &&
          !isLost(S, p) &&
          !has(S, "sworn", p, info),
      )
      .sort(),
    trace: one(S, "at", info),
  };
}
export const secure = (S: State, info: string) => {
  const { people, trace } = threatsTo(S, info);
  return !people.length && !trace;
};
// Neither settled in silence nor brought into the open.
export const unsettled = (S: State, info: string) =>
  !prop(S, info, "vowed") && !prop(S, info, "public");
// Nobody volunteers what they did themselves.
export const ashamed = (S: State, p: string, i: string) => {
  const { by, disgraces, fact } = asInfo(S, i);
  return disgraces === p || (by === p && fact !== "motive");
};
// Why they did it, they explain only to those who already know whose deed it was.
export const confides = (S: State, p: string, i: string) => {
  const { by, fact, change } = asInfo(S, i),
    known = (x: string) => prop(S, x, "discovered") || prop(S, x, "public");
  return (
    !ashamed(S, p, i) &&
    (fact !== "motive" ||
      by !== p ||
      ofKind(S, "info").some(
        (x) =>
          ["cause", "deed"].includes(asInfo(S, x).fact) &&
          asInfo(S, x).change === change &&
          known(x),
      ))
  );
};

// How much less somebody thinks of whoever wronged them once it is public.
export const OUTRAGE = { death: 60, other: 30, told: 40 };

// The deed that a fact explains, whoever was wronged by it, and whether somebody died of it.
// A beast let loose makes its keeper answer for those it killed.
export function wrongOf(
  S: State,
  { past }: Pick<Definition, "past">,
  info: string,
) {
  const { fact, change, beast } = asInfo(S, info);
  if (fact !== "cause" && fact !== "deed") return null;
  const first = past.find((h) => h.id === change),
    kill =
      first?.kind === "slay"
        ? first
        : beast && past.find((h) => h.kind === "slay" && h.actor === beast),
    deed = kill || first;
  return deed?.victim
    ? { victim: deed.victim, deadly: Boolean(kill), deed }
    : null;
}
// The same, as long as somebody is left to be angry with somebody.
export function grievance(
  S: State,
  def: Pick<Definition, "past">,
  info: string,
) {
  const { by } = asInfo(S, info),
    wrong = wrongOf(S, def, info);
  if (!by || !wrong || !alive(S, by) || ent(S, by).protagonist) return null;
  const { victim } = wrong;
  return victim === by || ent(S, victim).protagonist || !alive(S, victim)
    ? null
    : { ...wrong, by };
}
// Who turns against the culprit if a fact became public now, and by how much.
export function outrage(
  S: State,
  def: Pick<Definition, "past" | "initial">,
  info: string,
  confessed: boolean,
) {
  const g = grievance(S, def, info);
  // What they knew all along already shows in how they feel.
  if (
    !g ||
    prop(S, info, "public") ||
    has(def.initial, "knows", g.victim, info)
  )
    return null;
  const full = (g.deadly ? OUTRAGE.death : OUTRAGE.other) / (confessed ? 2 : 1),
    fall = full - (has(S, "knows", g.victim, info) ? OUTRAGE.told : 0);
  return fall > 0 ? { victim: g.victim, by: g.by, fall } : null;
}

// How little somebody must think of a culprit to want them punished, and when they let it rest.
export const RESENTMENT = { wish: -40, rest: -20 };
export type Penalty = "confine" | "slay";
// What a deed may be punished with. Only a death is worth a life.
export function penalties(S: State, deadly: boolean): Penalty[] {
  const cell = ofKind(S, "facility").some(
    (f) => ent(S, f).cell && !prop(S, f, "broken"),
  );
  return [
    ...(cell ? (["confine"] as const) : []),
    ...(deadly ? (["slay"] as const) : []),
  ];
}
// What somebody wronged wants once the deed is public, or null if they can live with it.
export function demand(
  S: State,
  def: Pick<Definition, "past">,
  info: string,
): { victim: string; wish: Value } | null {
  const g = grievance(S, def, info);
  if (!g || feels(S, g.victim, g.by) > RESENTMENT.wish) return null;
  const ways = penalties(S, g.deadly),
    dead = eq(g.by, "alive", false);
  if (!ways.length) return null;
  const wish: Value = {
    id: `va-r${info}`,
    kind: "justice",
    // A culprit who has died otherwise leaves nothing to punish.
    desired: ways.includes("confine")
      ? or(rel("confinedIn", g.by), dead)
      : dead,
    importance: g.deadly ? 75 : 55,
    reasons: [
      { type: "justice", who: g.by, info, deed: asInfo(S, info).change },
    ],
    about: g.by,
  };
  return evaluate(S, wish.desired) ? null : { victim: g.victim, wish };
}
// Open wishes for punishment, with the fact each of them rests on.
export const demandsOf = (S: State, p: string) =>
  asPerson(S, p)
    .values.filter((v) => v.kind === "justice" && !evaluate(S, v.desired))
    .map((v) => ({ v, by: v.about, info: v.reasons[0].info as string }));
// What the hero has promised somebody and not yet reported as done.
export interface Pledge {
  victim: string;
  v: Value;
  by: string;
  info: string;
  done: boolean; // the culprit has been punished, for now
}
export const pledges = (S: State): Pledge[] =>
  ofKind(S, "person")
    .filter((p) => alive(S, p))
    .flatMap((victim) =>
      asPerson(S, victim)
        .values.filter((v) => v.kind === "justice")
        .map((v) => ({
          victim,
          v,
          by: v.about,
          info: v.reasons[0].info as string,
          done: evaluate(S, v.desired) === true,
        })),
    )
    .filter(
      ({ info }) => prop(S, info, "pledged") && !prop(S, info, "redressed"),
    );
