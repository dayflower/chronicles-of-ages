// What the hero did to people, as they remember it.

import type { Change, Definition, Session } from "../types.ts";

// The deed of the hero that moved somebody's feelings the most in one direction.
export function turning(
  ses: Session,
  def: Definition,
  p: string,
  sign: 1 | -1,
) {
  const key = `feels:${p}>${def.hero}`;
  return ses.history
    .filter((h) => h.actor === def.hero)
    .map((h) => ({
      h,
      by: h.diff
        .filter((d) => d.key === key)
        .reduce((a, d) => a + Number(d.after ?? 0) - Number(d.before ?? 0), 0),
    }))
    .filter((x) => x.by * sign >= 5)
    .sort(
      (a, b) =>
        // Nothing weighs more than a death.
        Number(b.h.kind === "slay") - Number(a.h.kind === "slay") ||
        Math.abs(b.by) - Math.abs(a.by),
    )[0]?.h;
}
export const moved = (h: Change, item: string, p: string, gained: boolean) =>
  h.diff.some(
    (d) => d.key === `ownedBy:${item}>${p}` && Boolean(d.after) === gained,
  );
