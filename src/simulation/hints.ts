// How a blocked road could be opened, as far as the hero knows who or what could do it.

import {
  asInfo,
  has,
  isFree,
  isLost,
  isMissing,
  ofKind,
  placeOf,
  routeBlockers,
  siteOfPlace,
  whereaboutsOf,
} from "../core/state.ts";
import { capHolders, capMatches } from "../core/writers.ts";
import { nameOf } from "../language/describe.ts";
import type { Cap, CapHolder, Definition, Session } from "../types.ts";
import { known, lairOf } from "./actions.ts";

const REMEDY = {
  broken: { op: "mend", can: "直せる" },
  sealed: { op: "unseal", can: "開けられる" },
  phenomenon: { op: "quell", can: "鎮められる" },
};
const LIMIT = 2;

export function wayHints(ses: Session, def: Definition, route: string) {
  return routeBlockers(ses.S, route).map(({ why, id }) =>
    why === "beast"
      ? beastHint(ses, id)
      : remedyHint(ses, def, REMEDY[why], id),
  );
}
function beastHint({ S }: Session, id: string) {
  const n = nameOf(S, id),
    info = whereaboutsOf(S, id);
  if (info && !known(S, info))
    return `${n}の居場所を突き止め、討つか立ち去らせればよい`;
  const lair = lairOf(S, id);
  return `${lair ? `${nameOf(S, lair)}にいる` : ""}${n}を、討つか立ち去らせればよい`;
}
function remedyHint(
  ses: Session,
  def: Definition,
  { op, can }: { op: string; can: string },
  target: string,
) {
  const S = ses.S,
    { hero } = def,
    here = siteOfPlace(S, hero),
    n = (id: string | null) => nameOf(S, id),
    what = n(target);
  // The hero has been where they are and seen them.
  const found = (id: string) =>
    ses.seen.includes(id) &&
    !isLost(S, id) &&
    ses.visited.includes(placeOf(S, id) ?? "");
  const told = (h: CapHolder) =>
    ofKind(S, "info").some((i) => {
      const { fact, holder, cap } = asInfo(S, i);
      return (
        fact === "means" &&
        known(S, i) &&
        (holder === h.who || holder === h.via) &&
        capMatches(S, cap as Cap, op, target)
      );
    });
  const holders = capHolders(S, op, target);
  if (
    holders.some(
      ({ who }) => who === hero || (who && has(S, "accompanies", who, hero)),
    )
  )
    return `${what}は、今の自分たちの手で${can}`;
  const lines = holders
    .filter((h) => found(h.who ?? h.via) || told(h))
    .map((h) => {
      const id = h.who ?? h.via,
        place = placeOf(S, id),
        where = isMissing(S, id)
          ? "行方の知れない"
          : place === here
            ? "ここにいる"
            : `${n(place)}の`;
      if (!h.who)
        return `${place === here ? "ここ" : n(place)}にある${n(id)}を使えば、${what}を${can}`;
      const bound =
        isFree(S, id) || isMissing(S, id) ? "" : "。ただし、今は動けない";
      return h.cap.natural
        ? `${where}${n(id)}に、${what}の封鎖を解かせればよい${bound}`
        : `${where}${n(id)}なら、${what}を${can}${bound}`;
    });
  return lines.length
    ? [...new Set(lines)].slice(0, LIMIT).join("。")
    : `${what}を${can}者は、まだ見つかっていない`;
}
