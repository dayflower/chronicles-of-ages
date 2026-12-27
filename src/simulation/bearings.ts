// Says where a route runs when prose mentions it, since its name alone does not tell.

import {
  asRoute,
  ofKind,
  otherEnd,
  routesAt,
  siteOfPlace,
} from "../core/state.ts";
import { nameOf } from "../language/describe.ts";
import type { Definition, Session } from "../types.ts";

// Adds the ends of a route to the first mention of its name. Texts that share `told` are read
// together, in the order of the calls, so that a route is explained only once among them.
export type Bearings = (text: string, told?: Set<string>) => string;

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function bearings(
  ses: Session,
  def: Definition,
  all = Boolean(ses.over), // whether places the hero never heard of may be named
): Bearings {
  const S = ses.S,
    here = siteOfPlace(S, def.hero),
    byName = new Map(ofKind(S, "route").map((r) => [nameOf(S, r), r]));
  if (!byName.size) return (text) => text;
  // The longest name first, because one name may begin with another. A key is named after its
  // route, and its name stays whole.
  const names = new RegExp(
    `(?:${[...byName.keys()]
      .sort((a, b) => b.length - a.length)
      .map(escaped)
      .join("|")})(?!の鍵)`,
    "g",
  );
  const near = new Set(ses.over ? [] : routesAt(S, here));
  const course = (r: string, text: string) => {
    const { a, b, props } = asRoute(S, r);
    if (props.hidden && !all) return "";
    const known = [a, b]
      .filter((p) => all || ses.knownPlaces.includes(p))
      .map((p) => nameOf(S, p));
    // The sentence itself may say where the route leads.
    if (text.includes(`${nameOf(S, a)}から${nameOf(S, b)}へ`)) return "";
    if (near.has(r)) {
      const to = nameOf(S, otherEnd(S, r, here));
      return text.includes(`${to}へ続く`) ? "" : `${to}へ続く`;
    }
    if (known.length === 2) return `${known[0]}と${known[1]}を結ぶ`;
    return known.length ? `${known[0]}から延びる` : "";
  };
  return (text, told = new Set()) =>
    text.replace(names, (name) => {
      const r = byName.get(name) as string;
      if (told.has(r)) return name;
      told.add(r);
      return course(r, text) + name;
    });
}
