// What an act costs other people and the hero, as far as the hero could foresee it.

import { evaluate } from "../core/expr.ts";
import { impossible } from "../core/regress.ts";
import {
  alive,
  asInfo,
  asPerson,
  ent,
  feels,
  isLost,
  isMissing,
  isVeiled,
  ofKind,
  prop,
} from "../core/state.ts";
import { goalText, nameOf } from "../language/describe.ts";
import type { Definition, State, Value, ValueKind } from "../types.ts";

// Nobody speaks of these, so only those who know the story behind them can tell what they are.
const PRIVATE: ValueKind[] = ["secret", "grudge", "claim", "rival", "calm"];
const LIMIT = 3;

type Lines = Partial<Record<ValueKind, (who: string, what: string) => string>>;
const BROKEN: Lines = {
  lifeline: (p, x) => `${p}の暮らしを支える${x}が失われる`,
  duty: (p, x) => `${p}が守ってきた${x}が止まる`,
  devotion: (p, x) => `${p}が守ってきた${x}が止まる`,
  loved: (p, x) => `${p}が、${x}の身を案じることになる`,
  office: (p, x) => `${p}が${x}の座を失う`,
  seat: (p, x) => `${p}が${x}の座を失う`,
  relic: (p, x) => `${p}が大切な${x}を失う`,
  prize: (p, x) => `${p}が大切な${x}を失う`,
  home: (p, x) => `${p}が故郷の${x}を離れることになる`,
  rival: (p, x) => `${p}が必要とする${x}が止まる`,
  calm: (p, x) => `${p}が恐れていた${x}が、力を取り戻す`,
  secret: (p) => `${p}が隠してきたことが、明るみに出る`,
  claim: (p, x) => `${p}が手に入れた${x}を失う`,
  justice: (p, x) => `${x}が自由になり、${p}の望んだ裁きは果たされない`,
  grudge: (p) => `${p}の恨みが、行き場を失う`,
};

interface Held {
  p: string;
  v: Value;
  holds: boolean;
  open: boolean; // may still come true
}
function understood(S: State, def: Definition, v: Value) {
  return def.past.some(
    (h) =>
      h.motiveIds.includes(v.id) &&
      ofKind(S, "info").some(
        (i) =>
          asInfo(S, i).fact === "motive" &&
          asInfo(S, i).change === h.id &&
          (prop(S, i, "discovered") || prop(S, i, "public")),
      ),
  );
}
// Taken before an act; the returned function is called in the world after it.
export function weigh(S: State, def: Definition, seen: Set<string>) {
  const { hero } = def,
    held: Held[] = ofKind(S, "person")
      .filter((p) => alive(S, p) && (p === hero || seen.has(p)))
      .flatMap((p) =>
        asPerson(S, p)
          .values.filter(
            (v) =>
              (!PRIVATE.includes(v.kind) || understood(S, def, v)) &&
              !(v.kind === "loved" && isLost(S, v.about)),
          )
          .map((v) => {
            const holds = Boolean(evaluate(S, v.desired));
            return { p, v, holds, open: !holds && !impossible(S, v.desired) };
          }),
      )
      // Those the hero cares about most come first.
      .sort((a, b) => regard(S, hero, b.p) - regard(S, hero, a.p));
  return () => {
    const broken: string[] = [],
      final: string[] = [];
    for (const { p, v, holds, open } of held) {
      if (!alive(S, p)) continue; // a death speaks for itself
      const who = p === hero ? "自分" : nameOf(S, p);
      // How somebody fares whom nobody can find is anybody's guess.
      if (holds && !isMissing(S, p) && !evaluate(S, v.desired)) {
        const known = seen.has(v.about) && !isVeiled(S, v.about);
        if (known || v.kind === "secret" || v.kind === "grudge")
          broken.push(BROKEN[v.kind]?.(who, nameOf(S, v.about)) ?? "");
      }
      const lost = open ? impossible(S, v.desired) : null;
      if (lost && (lost.why === "left" || !isMissing(S, p)))
        final.push(
          never(S, def, p, v, lost.why === "left", lost.why === "vowed"),
        );
    }
    // What cannot be undone matters most.
    return [...new Set([...final, ...broken].filter(Boolean))].slice(0, LIMIT);
  };
}
const regard = (S: State, hero: string, p: string) =>
  p === hero ? 1000 : feels(S, hero, p);

// A wish that can never come true again.
function never(
  S: State,
  def: Definition,
  p: string,
  v: Value,
  left: boolean, // the beast to be avenged goes away alive
  vowed: boolean, // the hero promised never to tell
) {
  const own = p === def.hero;
  if (left && ent(S, v.about)?.kind === "creature") {
    const n = nameOf(S, v.about),
      dead = nameOf(S, v.reasons[0].who);
    return own
      ? `${n}が去れば、${dead}の仇は二度と討てない`
      : `${n}が去れば、${nameOf(S, p)}は${dead}の仇を討てなくなる`;
  }
  if (vowed)
    return `約束を守る限り、「${goalText(S, def, v, null)}」という${own ? "自分" : nameOf(S, p)}の願いは叶わない`;
  return `「${goalText(S, def, v, null)}」という${own ? "自分" : nameOf(S, p)}の願いは、二度と叶わない`;
}
