// Beasts that are part of the past. Each is here for one reason, and undoing that reason sends it away.
// Creatures of the road have nothing to do with these; see addCreatures.

import type { Rng } from "../core/rng.ts";
import type { Plight, Reason, State } from "../types.ts";
import type { Builder } from "./builder.ts";
import { addBlight } from "./structure.ts";
import {
  asCreature,
  asFacility,
  asPhenomenon,
  ofKind,
  prop,
} from "./support.ts";

// One step above the worst creature that a road can hold.
export const BEAST_DANGER = 4;
export const eventBeasts = (S: State) =>
  ofKind(S, "creature").filter((c) => asCreature(S, c).plight);

// A calamity that is under way, or one that breaks out where no facility depends on calm.
function calamity(b: Builder, r: Rng) {
  const S = b.S,
    all = ofKind(S, "phenomenon"),
    active = all.filter((x) => asPhenomenon(S, x).props.strength >= 1);
  if (active.length) return r.pick(active);
  const needed = ofKind(S, "facility")
    .map((f) => JSON.stringify(asFacility(S, f).req))
    .join();
  const spare = b.def.frame.blights.find(
    (y) => !all.some((x) => asPhenomenon(S, x).blight.word === y.word),
  );
  const x =
    all.find((y) => {
      const { drive, base } = asPhenomenon(S, y);
      return !drive && !base && !needed.includes(`"${y}"`);
    }) ??
    (spare && addBlight(b, spare, r.pick(ofKind(S, "place"))));
  if (!x) return null;
  asPhenomenon(S, x).base = 2;
  b.settle();
  return prop(S, x, "strength") ? x : null;
}
// Something that used to run and whose standstill left a beast without food.
const lostFood = (b: Builder, r: Rng, haunted: string | undefined) => {
  const stopped = ofKind(b.S, "facility").filter((f) => {
    const { cell, need, unstarted, props } = asFacility(b.S, f);
    return !cell && need && !unstarted && !props.working && f !== haunted;
  });
  return stopped.length ? r.pick(stopped) : null;
};

export function makeBeast(
  b: Builder,
  r: Rng,
  plight: Plight,
  place: string,
  haunted?: string,
) {
  const cause =
    plight === "driven"
      ? calamity(b, r)
      : plight === "hungry"
        ? lostFood(b, r, haunted)
        : undefined; // the culprit is chosen later
  if (cause === null) return null;
  const { medium } = b.def.frame;
  const c = b.add(
    "creature",
    {
      noun: r.pick(medium.beasts),
      touched: null,
      temper: (
        { driven: "territorial", loosed: "wary", hungry: "hungry" } as const
      )[plight],
      tags: ["wild", ...medium.tags],
      danger: BEAST_DANGER,
      plight,
      cause,
      props: { alive: true, left: false },
    },
    "conflict",
    { parents: cause ? [cause] : [], constraints: [`plight:${plight}`] },
  );
  b.link("at", c, place);
  return c;
}
export function plightReason(S: State, c: string): Reason {
  const { plight, cause } = asCreature(S, c);
  if (plight === "driven") return { type: "displaced", phenomenon: cause };
  if (plight === "hungry") return { type: "famine", facility: cause };
  return { type: "nature" };
}
