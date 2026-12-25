// Gender and personal ties. Decided once the cast is final and read only by descriptions:
// no rule, value or condition may depend on them.

import type { Rng } from "../core/rng.ts";
import { SAPIENTS } from "../data/semantics.ts";
import type { Gender, Person, TieKind } from "../types.ts";
import type { Builder } from "./builder.ts";
import { alive, asPerson, feels, from, has, ofKind } from "./support.ts";

export const FOND = 45;
export const HOSTILE = -20;
const COUNTS = [0, 1, 2];
const COUNT_WEIGHTS = [30, 45, 25];

type Pair = [string, string];

export function assignIdentity(b: Builder) {
  const S = b.S,
    r = b.rng("identity");
  const tie = (p: string, to: string, kind: TieKind) =>
    asPerson(S, p).ties.push({ to, kind });
  for (const p of ofKind(S, "person")) {
    const e = asPerson(S, p);
    e.gender = pickGender(r, e);
    e.ties = [];
  }
  const cast = ofKind(S, "person").filter(
    (p) => alive(S, p) && !asPerson(S, p).historic,
  );

  for (const p of cast)
    for (const { to: q } of from(S, "kin", p)) {
      if (asPerson(S, p).ties.some((t) => t.to === q)) continue;
      const [a, c] = r.shuffle([p, q]);
      const [first, second] = kinship(
        r,
        asPerson(S, a).sapient === asPerson(S, c).sapient,
      );
      tie(a, c, first);
      tie(c, a, second);
    }

  const strangers: Pair[] = [];
  for (const [i, a] of cast.entries())
    for (const c of cast.slice(i + 1))
      if (!has(S, "kin", a, c)) strangers.push([a, c]);
  const count = () => r.weighted(COUNTS, (n) => COUNT_WEIGHTS[n]);

  const loving = new Set<string>();
  let left = count();
  for (const [a, c] of r.shuffle(
    strangers.filter(
      ([a, c]) => feels(S, a, c) >= FOND && feels(S, c, a) >= FOND,
    ),
  )) {
    if (!left) break;
    // Loving two people at once is possible but rare.
    if ((loving.has(a) || loving.has(c)) && !r.chance(0.1)) continue;
    tie(a, c, "loves");
    tie(c, a, "loves");
    loving.add(a).add(c);
    left--;
  }

  const parted = r
    .shuffle(
      strangers.filter(
        ([a, c]) => feels(S, a, c) <= HOSTILE && feels(S, c, a) <= HOSTILE,
      ),
    )
    .slice(0, count());
  for (const [a, c] of parted) {
    tie(a, c, "formerLover");
    tie(c, a, "formerLover");
  }

  // One-way love: a fond heart that is not answered, or one that never let go.
  const fond = strangers
    .flatMap(([a, c]): Pair[] => [
      [a, c],
      [c, a],
    ])
    .filter(([a, c]) => feels(S, a, c) >= FOND);
  const lingering = parted.flatMap(([a, c]): Pair[] => [
    [a, c],
    [c, a],
  ]);
  for (let n = count(); n > 0; n--) {
    const options = [...fond, ...lingering].filter(
      ([a, c]) => !loving.has(a) && !asPerson(S, c).ties.some(isLoveFor(a)),
    );
    if (!options.length) break;
    const [a, c] = r.weighted(options, ([, x]) => (loving.has(x) ? 3 : 1));
    tie(a, c, "loves");
    loving.add(a);
  }
}

const isLoveFor = (p: string) => (t: Person["ties"][number]) =>
  t.kind === "loves" && t.to === p;

function pickGender(r: Rng, e: Person): Gender {
  const weights = SAPIENTS.find((s) => s.id === e.sapient)?.genders;
  return r.weighted<Gender>(
    ["male", "female", "none"],
    (g) => weights?.[g] ?? 1,
  );
}

// What each of the two is to the other. Close blood needs a shared kind of body.
function kinship(r: Rng, sameBody: boolean): [TieKind, TieKind] {
  const roll = sameBody ? r.next() : 1;
  if (roll < 0.4) return ["parent", "child"];
  if (roll < 0.8) return ["elder", "younger"];
  return ["relative", "relative"];
}
