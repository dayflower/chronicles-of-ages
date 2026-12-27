// After the ending: what became of people and places, and the chronicle of the hero's deeds.

import { evaluate } from "../core/expr.ts";
import {
  alive,
  asCreature,
  asFacility,
  asPerson,
  ent,
  feels,
  isFree,
  isLost,
  isMissing,
  ofKind,
  one,
  placeOf,
  prop,
  to,
  whereaboutsOf,
} from "../core/state.ts";
import { waitingFor } from "../core/writers.ts";
import {
  changeText,
  destination,
  endingText,
  goalText,
  infoText,
  nameOf,
  phrase,
  reasonText,
  sentence,
  withRole,
} from "../language/describe.ts";
import type {
  Change,
  Definition,
  MeansType,
  Session,
  SessionEnding,
} from "../types.ts";
import { neverRan } from "./actions.ts";

export function epilogue(ses: Session, def: Definition) {
  const S = ses.S,
    hero = def.hero,
    e = ses.endings.find((x) => x.id === ses.over?.ending) as SessionEnding;
  const n = (id: string | null | undefined) => nameOf(S, id);
  const people = ofKind(S, "person")
    .filter((p) => p !== hero && !ent(S, p).historic && ses.seen.includes(p))
    .map((p) => {
      const name = withRole(S, p),
        who = {
          id: p,
          name: n(p),
          alive: alive(S, p),
          // How much the two meant to each other, for better or worse.
          bond:
            Math.abs(feels(S, p, hero)) +
            Math.abs(feels(S, hero, p)) +
            (one(S, "accompanies", p) === hero ? 100 : 0),
        };
      if (!who.alive)
        return {
          ...who,
          text: `${name}は、この出来事の中で命を落とした。${n(hero)}はその名を忘れなかった。`,
        };
      if (isLost(S, p))
        return {
          ...who,
          text: sentence(`${name}の行方は、最後まで分からなかった`),
        };
      const lines: string[] = [];
      const { met, word, sheltered } = asPerson(S, p).props,
        waits = missedBy(ses, p, hero).map(n).join("と");
      if (sheltered)
        lines.push(
          `${name}は、${n(placeOf(S, p))}で静かに暮らした。その居場所を知るのは${n(hero)}だけだった`,
          ...(waits ? [`${waits}は、帰らぬ${n(p)}を待ち続けた`] : []),
        );
      else if (isMissing(S, p))
        lines.push(
          word
            ? `${name}の無事を知るのは、${n(hero)}だけだった`
            : `${name}は${n(placeOf(S, p))}にとどまり、帰ることはなかった`,
          ...(waits
            ? [`${waits}のもとに、${n(p)}の便りが届くことはなかった`]
            : []),
        );
      else if (one(S, "confinedIn", p))
        lines.push(
          `${name}は、${n(one(S, "confinedIn", p))}に捕らわれたままその後を過ごした`,
        );
      else if (one(S, "accompanies", p))
        lines.push(`${name}は、その後も${n(hero)}の旅に付き合った`);
      else if (one(S, "staffs", p))
        lines.push(`${name}は、${n(one(S, "staffs", p))}の持ち場を守り続けた`);
      else if (met && word && placeOf(S, p) !== asPerson(S, p).home)
        lines.push(
          `${name}は帰らなかったが、その無事は待つ人のもとへ届いていた`,
        );
      else if (met)
        lines.push(`${name}は、${n(placeOf(S, p))}に帰り、再び人々と暮らした`);
      else lines.push(`${name}は、${n(placeOf(S, p))}で日々を送った`);
      const got = asPerson(S, p)
        .values.filter(
          (v) =>
            evaluate(S, v.desired) &&
            !["secret", "grudge", "claim"].includes(v.kind) &&
            ses.history.some((h) =>
              h.diff.some(
                (d) =>
                  (d.key.startsWith(`${v.about}.`) &&
                    // Finding somebody is not healing them.
                    (v.kind === "reunion" ||
                      !/\.(missing|met|word|sheltered)$/.test(d.key))) ||
                  d.key.includes(`:${v.about}>`),
              ),
            ),
        )
        .sort((a, b) => b.importance - a.importance)[0];
      if (
        ses.history.some(
          (h) => h.kind === "fetch" && h.target === p && h.means === "force",
        )
      )
        lines.push("無理に連れ戻された日のことを、長く忘れなかった");
      if (got?.kind === "reunion")
        lines.push(`${n(got.about)}の無事を知り、もう胸を痛めることはなかった`);
      else if (got)
        lines.push(
          `${goalText(S, def, got, got.kind === "home" ? p : null)}という願いは叶っていた`,
        );
      else if (prop(S, p, "ailing")) lines.push("体の不調は最後まで残った");
      const rival = asPerson(S, p).values.find(
        (v) => v.kind === "seat" && one(S, "heldBy", v.about) === hero,
      );
      if (rival)
        lines.push(
          `${n(rival.about)}の座を望んでいたが、そこに就いたのは${n(hero)}だった`,
        );
      const denied = asPerson(S, p).values.find(
        (v) => v.kind === "avenge" && prop(S, v.about, "left"),
      );
      if (denied)
        lines.push(
          `${n(denied.reasons[0].who)}の仇を討つ機会は、二度と訪れなかった`,
        );
      if (feels(S, p, hero) >= 50)
        lines.push(`${n(hero)}の話をするときは、いつも笑っていたという`);
      else if (feels(S, p, hero) <= -40)
        lines.push(`${n(hero)}の名を聞くと、今も顔を背ける`);
      return { ...who, text: lines.map(sentence).join("") };
    });
  const places = ofKind(S, "place")
    .filter((p) => ses.visited.includes(p))
    .map((p) => {
      const f = ofKind(S, "facility").filter(
          (x) => placeOf(S, x) === p && !asFacility(S, x).cell,
        ),
        x = to(S, "at", p)
          .map((r) => r.from)
          .find(
            (y) =>
              ent(S, y).kind === "phenomenon" &&
              (prop(S, y, "strength") ?? 0) > 0,
          );
      const l = [
        ...f.map(
          (y) =>
            `${n(y)}は${prop(S, y, "working") ? "動き続けた" : neverRan(ses, y) ? "、動き出す日を待ち続けた" : "止まったままだった"}`,
        ),
        ...(x ? [`${n(x)}が去ることはなかった`] : []),
        ...beastLines(ses, p),
      ];
      return {
        name: n(p),
        notable: l.length > 0, // there is something to tell besides the unchanged view
        text: l.length ? l.map(sentence).join("") : "変わらぬ景色が残った。",
      };
    });
  return {
    title: endingText(S, def, e, "past"),
    text: `${n(hero)}は、${endingText(S, def, e, "past")}。${n(placeOf(S, hero))}で、その行方を見届けた。`,
    people,
    places,
    chronicle: chronicle(ses, def),
  };
}
// Those the hero has met who never learned what became of a missing person.
const missedBy = (ses: Session, m: string, hero: string) =>
  waitingFor(ses.S, m).filter(
    (p) => p !== hero && ses.seen.includes(p) && isFree(ses.S, p),
  );
// What became of the beasts whose lair the hero has found at a place.
function beastLines(ses: Session, place: string) {
  const S = ses.S;
  return ofKind(S, "creature")
    .filter((c) => {
      const info = whereaboutsOf(S, c);
      return placeOf(S, c) === place && info && prop(S, info, "discovered");
    })
    .map((c) => {
      const { alive: living, left } = asCreature(S, c).props,
        n = nameOf(S, c);
      if (!living) return `${n}の巣には、もう何の気配もなかった`;
      return left
        ? `${n}は去ったきり、二度と姿を見せなかった`
        : `${n}は、その後もここに潜み続けた`;
    });
}
export function chronicle(ses: Session, def: Definition) {
  return ses.history
    .filter((c) => c.seen || c.public || c.found)
    .map((c) => ({
      id: c.id,
      text: historyText(ses, def, c),
      causes: c.causedBy,
      enabled: c.enabledBy,
    }));
}
export function historyText(ses: Session, def: Definition, c: Change) {
  const S = ses.S,
    n = (id: string | null | undefined) => nameOf(S, id),
    known = c.seen || c.public;
  const own = c.actor === def.hero;
  const manners: Partial<Record<MeansType, string>> = {
      force: c.kind === "slay" ? "戦いの末に、" : "力で押し通し、",
      slip: "人目を忍んで、",
      debate: "理を説いて、",
      calm: "怒りを鎮めて、",
      leverage: "秘密を突きつけて、",
      authority: "地位の力で、",
      bargain: "取引のうえで、",
    },
    how = manners[c.means] ?? "";
  let t: string;
  if (c.kind === "thanks")
    t = `${n(c.actor)}が礼にと、手持ちの${def.frame.coin}を分けてくれた`;
  else if (c.kind === "stop")
    t = `${n(def.hero)}が${n(c.target)}を思いとどまらせた`;
  else if (c.kind === "service" || c.kind === "lesson")
    t = `${n(def.hero)}が${c.label}`;
  else if (c.kind === "notice")
    t = `${n(c.actor)}が、失くした${n(c.target)}を${n(def.hero)}が持っていることに気づいた`;
  else if (
    c.kind === "pick" &&
    c.diff.some((d) => d.key === `${c.target}.entrusted` && d.after)
  )
    t = `${n(def.hero)}が、持ち主に届けようと${n(c.target)}を預かった`;
  else if (c.kind === "tell") t = `${n(def.hero)}が、知り得たことを伝えた`;
  else if (c.kind === "drive") t = `${n(def.hero)}が${n(c.target)}を退けた`;
  else if (
    ["soothe", "feed"].includes(c.kind) &&
    c.diff.some((d) => d.key === `${c.target}.left`)
  )
    t = `${n(def.hero)}が${c.kind === "feed" ? `${n(c.target)}に食べ物を与え` : `${n(c.target)}をなだめ`}、立ち去らせた`;
  else if (own && c.kind === "recall")
    t = `${n(def.hero)}が${how}${n(c.via)}に${n(c.target)}を引き取らせた`;
  else if (
    own &&
    c.kind === "slay" &&
    c.via &&
    c.via !== def.hero &&
    ent(S, c.target as string).kind === "creature"
  )
    t = `${n(def.hero)}が、${n(c.via)}の手を借りて${n(c.target)}を討った`;
  else if (c.kind === "soothe" || c.kind === "feed")
    t = `${n(def.hero)}が${n(c.target)}をなだめ、道を通った`;
  else if (c.kind === "finalize")
    t = `${n(def.hero)}が、${n(c.place)}で事の行方を見届けた`;
  else if (c.kind === "go") t = `${n(c.actor)}が${n(destination(c))}へ向かった`;
  else if (own && c.kind === "learn")
    // What the player learns reads as their own discovery, so the hero is not named.
    t = how + phrase(S, def, { ...c, target: c.target as string }, "past");
  else {
    const doer = { ...c, target: c.target as string };
    if (own && ["staff", "recruit", "part"].includes(c.kind))
      doer.actor = doer.target;
    t = changeText(
      S,
      def,
      {
        ...doer,
        person: c.person ?? (c.kind === "give" ? destination(c) : null),
      },
      { actorKnown: known },
    );
    if (own && how) t = t.replace(`${n(def.hero)}が`, `${n(def.hero)}が${how}`);
  }
  const v =
    !own && known && c.motiveIds.length
      ? S.ents[c.actor]?.values?.find((x) => x.id === c.motiveIds[0])
      : null;
  if (
    v &&
    !["secret", "grudge", "claim"].includes(v.kind) &&
    feels(S, c.actor, def.hero) >= 0
  )
    t += `。「${goalText(S, def, v, null, "want")}」との思いからだった`;
  return sentence(t);
}
export function disclosure(ses: Session, def: Definition) {
  // full truth, only on request after the ending
  const S = ses.S;
  return {
    past: def.past.map(
      (h) => `${changeText(S, def, h)}。${reasonText(S, def, h)}。`,
    ),
    infos: ofKind(S, "info")
      .filter((i) => !prop(S, i, "discovered") && !prop(S, i, "public"))
      .map((i) => infoText(S, def, i)),
    endings: ses.endings.map((e) => endingText(S, def, e)),
  };
}
