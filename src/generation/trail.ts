// Shared by whatever the hero has to look for: distances from the start, and who can give a lead.

import type { Rng } from "../core/rng.ts";
import type { Builder } from "./builder.ts";
import {
  alive,
  asPerson,
  findPath,
  has,
  isFree,
  isMissing,
  ofKind,
  siteOfPlace,
} from "./support.ts";

export function makeTrail(b: Builder, r: Rng) {
  const S = b.S,
    { hero } = b.def,
    start = siteOfPlace(S, hero);
  const steps = (p: string) => findPath(S, start, p)?.routes.length ?? 1,
    within = (p: string) => {
      const x = findPath(S, start, p);
      return Boolean(x && !x.blocked.length);
    };
  // A place some way off, within reach if there is one.
  const pick = (options: string[]) => {
    const near = options.filter(within);
    return r.weighted(near.length ? near : options, (p) => 0.2 + steps(p) ** 2);
  };
  // Lets somebody some way off know a fact, unless somebody does already.
  const tell = (info: string, barred: (string | undefined)[]) => {
    const folk = ofKind(S, "person").filter(
      (p) =>
        alive(S, p) &&
        p !== hero &&
        !isMissing(S, p) &&
        !barred.includes(p) &&
        asPerson(S, p).suspects?.info !== info, // whoever blames the wrong person does not know better
    );
    if (!folk.length || folk.some((p) => has(S, "knows", p, info))) return;
    const free = folk.filter((p) => isFree(S, p) && within(siteOfPlace(S, p)));
    b.link(
      "knows",
      r.weighted(
        free.length ? free : folk,
        (p) => 0.2 + steps(siteOfPlace(S, p)) ** 2,
      ),
      info,
    );
  };
  return { start, within, pick, tell };
}
