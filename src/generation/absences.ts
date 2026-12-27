// People who have gone missing. Something that already happened keeps each of them away.
// Who it is and why is settled before the hero is chosen, and where they are only afterwards.

import { and, eq, evaluate } from "../core/expr.ts";
import { siteOf } from "../core/writers.ts";
import type { Absence, AbsenceKind, PastChange, State } from "../types.ts";
import { type Builder, GenerationFailure } from "./builder.ts";
import { recordPast } from "./conflict.ts";
import { addValue } from "./structure.ts";
import {
  alive,
  asInfo,
  asItem,
  asPerson,
  asPhenomenon,
  asRoute,
  ent,
  feels,
  findPath,
  has,
  isFree,
  isMissing,
  ofKind,
  one,
  passable,
  to,
  whereaboutsOf,
} from "./support.ts";
import { makeTrail } from "./trail.ts";

// How often somebody is missing, provided that the past gives anybody a reason.
const CHANCE = 0.85;
const DEAR = 45,
  FAMILIAR = 25;

type Cause = Omit<Absence, "hideout">;
export const missingPeople = (S: State) =>
  ofKind(S, "person").filter((p) => isMissing(S, p));

// Somebody whose disappearance stops no facility, empties no office and hides nothing that others are after.
function canVanish(b: Builder, m: string) {
  const S = b.S;
  return (
    isFree(S, m) &&
    !S.ents[m].props.ailing &&
    !asPerson(S, m).suspects &&
    !one(S, "staffs", m) &&
    // Somebody else's wish tells how they live, which nobody could know of a missing person.
    !ofKind(S, "person").some((p) =>
      asPerson(S, p).values.some((v) =>
        v.reasons.some((x) => x.type === "unserved" && x.who === m),
      ),
    ) &&
    !to(S, "heldBy", m).length &&
    !to(S, "controlledBy", m).length &&
    !b.def.past.some(
      (h) => h.actor === m && (h.valueId || h.kind === "loose"),
    ) &&
    !to(S, "ownedBy", m).some(
      ({ from: i }) =>
        ["core", "key", "tool"].includes(asItem(S, i).role) ||
        ofKind(S, "person").some(
          (p) => p !== m && asPerson(S, p).values.some((v) => v.about === i),
        ),
    )
  );
}

// Places from which a closed road keeps somebody from going home.
const cutOff = (S: State, home: string, route: string) =>
  ofKind(S, "place").filter((p) =>
    findPath(S, p, home)?.blocked.includes(route),
  );
const closedRoad = (S: State, h: PastChange) =>
  [h.route, h.haunt, h.target].find(
    (id) => id && ent(S, id)?.kind === "route" && !passable(S, id),
  );

// Everything in the past that could keep this person away.
function causes(b: Builder, m: string): Cause[] {
  const S = b.S,
    out: Cause[] = [],
    { values, home } = asPerson(S, m);
  const isPerson = (id: string | null | undefined): id is string =>
    Boolean(id && ent(S, id).kind === "person" && alive(S, id));
  for (const h of b.def.past) {
    // Nobody runs from somebody who is fond of them.
    if (
      h.valueId &&
      isPerson(h.actor) &&
      h.actor !== m &&
      feels(S, h.actor, m) < 20
    ) {
      if (h.victim === m)
        out.push({
          why: "fled",
          event: h.id,
          foe: h.actor,
          wish: h.valueId,
        });
      else if (h.reason.type === "vengeance" && h.reason.by === m)
        out.push({ why: "fled", event: h.id, foe: h.actor });
    }
    const route = h.valueId ? closedRoad(S, h) : null;
    if (route && cutOff(S, home, route).length)
      out.push({ why: "stranded", event: h.id, route });
  }
  for (const q of ofKind(S, "person")) {
    const { suspects } = asPerson(S, q);
    if (suspects?.who === m && alive(S, q))
      out.push({
        why: "fled",
        event: asInfo(S, suspects.info).change as string,
        foe: q,
      });
  }
  for (const v of values) {
    if (evaluate(S, v.desired)) continue;
    const event = ["truth", "avenge"].includes(v.kind)
      ? v.reasons[0].deed
      : ["relic", "office"].includes(v.kind)
        ? b.def.past.find((h) => h.valueId === v.id)?.id
        : undefined;
    if (event) out.push({ why: "hiding", event, wish: v.id });
  }
  return out;
}

export function vanish(b: Builder) {
  const r = b.rng("absence");
  if (!r.chance(CHANCE)) return;
  b.trial(() => {
    const S = b.S;
    const cases = ofKind(S, "person")
      .filter((m) => canVanish(b, m))
      .flatMap((m) =>
        causes(b, m).map((cause) => {
          const friends = ofKind(S, "person")
            .filter((q) => q !== m && q !== cause.foe && isFree(S, q))
            .filter(
              (q) =>
                feels(S, q, m) >= (has(S, "kin", q, m) ? FAMILIAR : DEAR - 10),
            )
            .sort((x, y) => feels(S, y, m) - feels(S, x, m))
            .slice(0, 3);
          return { m, cause, friends };
        }),
      )
      .filter((x) => x.friends.length);
    if (!cases.length) return null;
    const kinds = [...new Set(cases.map((x) => x.cause.why))],
      why: AbsenceKind = r.pick(kinds);
    // With several people waiting, what the hero does with the truth matters more.
    const { m, cause, friends } = r.weighted(
      cases.filter((x) => x.cause.why === why),
      (x) => x.friends.length ** 2,
    );
    const gone = recordPast(b, {
      actor: m,
      kind: "vanish",
      target: m,
      victim: friends[0],
      reason: { type: why, who: cause.foe, deed: cause.event },
      public: true,
      causedBy: [cause.event],
    });
    b.add(
      "info",
      {
        tags: ["lead"],
        fact: "whereabouts",
        whom: m,
        props: { discovered: false, public: false, evidence: false },
      },
      "conflict",
      { parents: [m] },
    );
    const e = asPerson(S, m);
    e.absence = { ...cause, hideout: "" }; // settleMissing decides where
    Object.assign(e.props, {
      missing: true,
      met: false,
      word: false,
      sheltered: false,
    });
    for (const q of friends) {
      const { loyalty, empathy } = asPerson(S, q).drives;
      addValue(
        b,
        q,
        "reunion",
        eq(m, "missing", false),
        25 + feels(S, q, m) * 0.2 + (loyalty + empathy) * 20,
        [{ type: "vanished", who: m, deed: gone.id }],
        { about: m },
      );
    }
    b.settle();
    return gone;
  });
}

// Runs once the hero is known, so that finding out takes a journey.
export function settleMissing(b: Builder) {
  const S = b.S,
    { hero } = b.def;
  for (const m of missingPeople(S)) {
    const { start, within, pick, tell } = makeTrail(b, b.rng("hideout", m)),
      e = asPerson(S, m),
      absence = e.absence as Absence,
      info = whereaboutsOf(S, m) as string,
      event = b.def.past.find((h) => h.id === absence.event) as PastChange;
    const harsh = (p: string) =>
      to(S, "at", p).some(({ from: x }) => {
        const y = ent(S, x);
        return (
          y.kind === "creature" ||
          (y.kind === "phenomenon" && asPhenomenon(S, x).ails)
        );
      });
    let options = (
      absence.route ? cutOff(S, e.home, absence.route) : ofKind(S, "place")
    ).filter((p) => p !== start && p !== e.home && !harsh(p));
    if (!options.length)
      throw new GenerationFailure("absence", "nowhere to stay out of sight");
    const seekers = ofKind(S, "person").filter((p) =>
      asPerson(S, p).values.some((v) => v.kind === "reunion" && v.about === m),
    );
    // Better not under the eyes of those concerned, and, unless a road is the very trouble, with a way home.
    for (const fits of [
      (p: string) =>
        ![absence.foe, ...seekers].some((q) => q && siteOf(S, q) === p),
      (p: string) =>
        Boolean(absence.route) || !findPath(S, p, e.home)?.blocked.length,
    ])
      if (options.some(fits)) options = options.filter(fits);
    absence.hideout = pick(options);
    b.apply({ op: "move", type: "at", from: m, to: absence.hideout });
    // The last traces are where it began, at home, or somewhere on the way.
    const road = absence.route ? asRoute(S, absence.route) : null,
      elsewhere = ofKind(S, "place").filter(
        (p) => p !== start && p !== absence.hideout,
      ),
      last = [
        ...(road ? [road.a, road.b] : []),
        siteOf(S, event.haunt ?? event.target),
        e.home,
      ].filter((p) => p !== null && elsewhere.includes(p)) as string[];
    b.link("at", info, last.find(within) ?? last[0] ?? pick(elsewhere));
    const neighbours = to(S, "at", absence.hideout).map((x) => x.from);
    tell(info, [absence.foe, ...seekers, ...neighbours]);
    // The others only want to know them safe, but the hero has to see it for themselves.
    for (const v of asPerson(S, hero).values)
      if (v.kind === "reunion" && v.about === m)
        v.desired = and(["known", info], eq(m, "met", true));
    b.settle();
  }
}
