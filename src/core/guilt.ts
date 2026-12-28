// A hidden deed that one of the hero's own wishes turns on, done by somebody dear to the hero.
// Everything about a wish that changes its meaning on the way starts from here.

import type { State, Value } from "../types.ts";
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
