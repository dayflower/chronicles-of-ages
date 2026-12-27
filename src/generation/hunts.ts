// The wish to see a beast dead, and what makes a hunt a journey: a lair, those who know of it, other hands.

import { eq } from "../core/expr.ts";
import type { Rng } from "../core/rng.ts";
import { capHolders, siteOf } from "../core/writers.ts";
import { GOODS } from "../data/semantics.ts";
import type { Plight } from "../types.ts";
import { eventBeasts, makeBeast } from "./beasts.ts";
import type { Builder } from "./builder.ts";
import { recordPast } from "./conflict.ts";
import { addValue, deceased } from "./structure.ts";
import {
  alive,
  asCreature,
  asInfo,
  asItem,
  asPerson,
  asRoute,
  findPath,
  from,
  has,
  isFree,
  ofKind,
  one,
  siteOfPlace,
} from "./support.ts";
import { causeInfo } from "./wishes.ts";

// A beast that already troubles somebody is the likelier killer; otherwise one may come only for this.
const KNOWN_KILLER = 0.55,
  NEW_KILLER = 0.14;

export function wishForVengeance(b: Builder) {
  const r = b.rng("vengeance"),
    known = eventBeasts(b.S);
  if (!r.chance(known.length ? KNOWN_KILLER : NEW_KILLER)) return;
  b.trial(() => {
    const S = b.S,
      guilty = new Set(b.def.past.map((h) => h.actor));
    const folk = ofKind(S, "person").filter(
      (p) => isFree(S, p) && !guilty.has(p),
    );
    if (folk.length < 2) return null;
    const p = r.weighted(folk, (q) => {
      const { loyalty, aggression } = asPerson(S, q).drives;
      return 0.2 + loyalty + aggression;
    });
    const beast = known.length
      ? r.pick(known)
      : newKiller(
          b,
          r,
          folk.filter((q) => q !== p),
          p,
        );
    if (!beast || asCreature(S, beast).cause === p) return null;
    const k = deceased(b, r, p),
      deed = recordPast(b, {
        actor: beast,
        kind: "slay",
        target: k,
        victim: p,
        reason: { type: "nature" },
        public: true,
      });
    b.add(
      "info",
      {
        tags: ["deed"],
        fact: "deed",
        change: deed.id,
        disgraces: null,
        props: { discovered: true, public: true, evidence: false },
      },
      "past",
      { parents: [beast, k] },
    );
    const { loyalty, aggression } = asPerson(S, p).drives;
    return addValue(
      b,
      p,
      "avenge",
      eq(beast, "alive", false),
      34 + (loyalty + aggression) * 24,
      [{ type: "slain", who: k, by: beast, deed: deed.id }],
      { about: beast },
    );
  });
}
function newKiller(b: Builder, r: Rng, others: string[], bereaved: string) {
  const home = asPerson(b.S, bereaved).home;
  for (const plight of r.shuffle<Plight>(["loosed", "driven", "hungry"])) {
    const c = makeBeast(b, r, plight, home);
    if (!c) continue;
    if (plight !== "loosed") return c;
    const culprit = r.weighted(others, (q) => {
      const { aggression, empathy } = asPerson(b.S, q).drives;
      return 0.2 + aggression + (1 - empathy);
    });
    asCreature(b.S, c).cause = culprit;
    const h = recordPast(b, {
        actor: culprit,
        kind: "loose",
        target: c,
        victim: bereaved,
        reason: { type: r.pick(["quarrel", "accident"]) },
      }),
      info = causeInfo(b, h) as string;
    addValue(
      b,
      culprit,
      "secret",
      eq(info, "public", false),
      55 + r.int(30),
      [{ type: "secret", info }],
      { about: info },
    );
    return c;
  }
  return null;
}

// Runs once the hero is known. No beast can be met before somebody has found out where it hides.
export function settleBeasts(b: Builder) {
  const S = b.S,
    r = b.rng("lairs"),
    { hero } = b.def,
    start = siteOfPlace(S, hero);
  const steps = (p: string) => findPath(S, start, p)?.routes.length ?? 1,
    within = (p: string) => {
      const x = findPath(S, start, p);
      return Boolean(x && !x.blocked.length);
    };
  const pick = (options: string[]) => {
    const near = options.filter(within);
    return r.weighted(near.length ? near : options, (p) => 0.2 + steps(p) ** 2);
  };
  for (const c of eventBeasts(S)) {
    const { cause, plight } = asCreature(S, c),
      haunt = from(S, "blocks", c)[0]?.to ?? null,
      spot = haunt && siteOf(S, haunt),
      places = ofKind(S, "place");
    const lair = pick(places.filter((p) => p !== start && p !== spot));
    b.apply({ op: "move", type: "at", from: c, to: lair });
    const tell = (info: string) => {
      const folk = ofKind(S, "person").filter(
        (p) => alive(S, p) && p !== hero && p !== cause,
      );
      if (!folk.length || folk.some((p) => has(S, "knows", p, info))) return;
      const free = folk.filter(
        (p) => isFree(S, p) && within(siteOfPlace(S, p)),
      );
      b.link(
        "knows",
        r.weighted(
          free.length ? free : folk,
          (p) => 0.2 + steps(siteOfPlace(S, p)) ** 2,
        ),
        info,
      );
    };
    const info = b.add(
      "info",
      {
        tags: ["lead"],
        fact: "whereabouts",
        whom: c,
        props: { discovered: false, public: false, evidence: false },
      },
      "knowledge",
      { parents: [c] },
    );
    // Its tracks start where it did harm, or somewhere on the way.
    const ends =
      haunt && S.ents[haunt].kind === "route"
        ? [asRoute(S, haunt).a, asRoute(S, haunt).b]
        : [];
    b.link(
      "at",
      info,
      ends.find(within) ??
        spot ??
        pick(places.filter((p) => p !== lair && p !== start)),
    );
    tell(info);
    const h = b.def.past.find((x) => x.target === c && x.actor === cause);
    if (plight === "loosed" && h) {
      const release = causeInfo(b, h) as string;
      asInfo(S, release).beast = c;
      b.link("at", release, lair); // whoever finds the lair sees that somebody kept it
      tell(release);
    }
    if (plight === "hungry") provideFood(b, r, pick);
    provideHunter(b, r, c);
  }
}
function provideFood(b: Builder, r: Rng, pick: (l: string[]) => string) {
  const S = b.S;
  if (
    ofKind(S, "item").some(
      (i) => asItem(S, i).role === "goods" && S.ents[i].tags.includes("life"),
    )
  )
    return;
  const g = r.pick(GOODS.filter((x) => x.tags.includes("life")));
  const i = b.add(
    "item",
    {
      role: "goods",
      noun: g.word,
      tags: ["goods", ...g.tags],
      worth: 12,
      props: {},
    },
    "solution",
  );
  b.link("at", i, pick(ofKind(S, "place")));
}
// Somebody who hunts for others, and who has no cause of their own to have done so already.
function provideHunter(b: Builder, r: Rng, beast: string) {
  const S = b.S;
  if (capHolders(S, "hunt", beast).length) return;
  const folk = ofKind(S, "person").filter(
    (p) =>
      alive(S, p) &&
      p !== b.def.hero &&
      p !== asCreature(S, beast).cause &&
      !asPerson(S, p).values.some(
        (v) =>
          v.about === beast ||
          from(S, "blocks", beast).some((x) => x.to === v.about),
      ),
  );
  if (!folk.length) return;
  const p = r.weighted(
    folk,
    (q) =>
      (asPerson(S, q).role === "hunter" ? 6 : 0.2) +
      asPerson(S, q).drives.aggression * 2 +
      (one(S, "staffs", q) ? 0 : 1),
  );
  asPerson(S, p).caps.push({
    op: "hunt",
    filter: { kind: ["creature"] },
    sourceId: p,
  });
}
