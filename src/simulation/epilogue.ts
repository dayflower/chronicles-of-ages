// After the ending: what became of people and places, and the chronicle of the hero's deeds.

import { concerns, evaluate } from "../core/expr.ts";
import {
  alive,
  asCreature,
  asFacility,
  asInfo,
  asPerson,
  ent,
  feels,
  has,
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
  infoTopic,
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
  State,
} from "../types.ts";
import { neverRan } from "./actions.ts";
import {
  afterwards,
  captivity,
  death,
  fulfilment,
  illness,
  regard,
} from "./afterwards.ts";
import { promiseBurden, promiseTrace, recordPromise } from "./promises.ts";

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
          text: death(ses, def, p).map(sentence).join(""),
        };
      if (isLost(S, p))
        return {
          ...who,
          text: sentence(`${name}の行方は、最後まで分からなかった`),
        };
      const lines: string[] = [];
      const { met, word, sheltered } = asPerson(S, p).props,
        waits = missedBy(ses, p, hero).map(n).join("と"),
        post = one(S, "staffs", p);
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
      else if (one(S, "confinedIn", p)) {
        const [first, ...rest] = captivity(ses, def, p);
        lines.push(`${name}は、${first}`, ...rest);
      } else if (one(S, "accompanies", p))
        lines.push(`${name}は、その後も${n(hero)}の旅に付き合った`);
      else if (!post && met && word && placeOf(S, p) !== asPerson(S, p).home)
        lines.push(
          `${name}は帰らなかったが、その無事は待つ人のもとへ届いていた`,
        );
      else if (!post && met)
        lines.push(`${name}は、${n(placeOf(S, p))}に帰り、再び人々と暮らした`);
      else
        lines.push(
          `${name}は、${afterwards(
            ses,
            def,
            p,
            affairs(S, hero).some((a) => a.by === p),
          )}`,
        );
      lines.push(...aftermath(ses, def, p), ...promiseTrace(ses, def, p));
      const got = asPerson(S, p)
        .values.filter(
          (v) =>
            evaluate(S, v.desired) &&
            !["secret", "grudge", "claim"].includes(v.kind) &&
            // Only a change in the very thing wished for makes a wish come true, not one in anybody's feelings.
            ses.history.some((h) =>
              h.diff.some((d) => concerns(v.desired, d.key)),
            ),
        )
        .sort((a, b) => b.importance - a.importance)[0];
      if (
        ses.history.some(
          (h) => h.kind === "fetch" && h.target === p && h.means === "force",
        )
      )
        lines.push("無理に連れ戻された日のことを、長く忘れなかった");
      if (got) lines.push(...fulfilment(ses, def, p, got, lines));
      else if (prop(S, p, "ailing")) {
        const ailment = illness(ses, def, p, lines);
        if (ailment) lines.push(ailment);
      }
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
      const feeling = regard(ses, def, p, lines);
      if (feeling) lines.push(feeling);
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
    text: `${n(hero)}は、${endingText(S, def, e, "past")}。${n(placeOf(S, hero))}で、その行方を見届けた。${affairs(
      S,
      hero,
    )
      .map(({ info, by }) => burden(S, def, info, by))
      .concat(promiseBurden(ses, def))
      .map(sentence)
      .join("")}`,
    people,
    places,
    chronicle: chronicle(ses, def),
  };
}
// The deeds of people dear to the hero that the hero has found out about.
const affairs = (S: State, hero: string) =>
  asPerson(S, hero).values.flatMap((v) =>
    v.kind === "shield"
      ? [{ info: v.reasons[0].info as string, by: v.about }]
      : [],
  );
// Somebody who blamed another for the deed and has been told whose it was.
const accuserOf = (S: State, info: string) =>
  ofKind(S, "person").find(
    (q) => asPerson(S, q).suspects?.info === info && has(S, "knows", q, info),
  );
// What the hero is left with after deciding, or not deciding, about such a deed.
function burden(S: State, def: Definition, info: string, by: string) {
  const hero = nameOf(S, def.hero),
    name = nameOf(S, by),
    { vowed, kept, atoned, public: told } = asInfo(S, info).props;
  if (vowed && told)
    return `${name}と交わした約束を、${hero}は守りきれなかった。口にしたのは自分ではないと、何度も己に言い聞かせた`;
  if (vowed && !kept)
    return `${name}と交わした約束を、${hero}自身は破らなかった。だが、${infoTopic(S, def, info)}を知る手がかりはまだ残っていて、いつ漏れるとも知れなかった`;
  if (vowed)
    return `${name}と交わした約束を、${hero}は生涯破らなかった。${infoTopic(S, def, info)}は、その胸にしまわれたままになった`;
  if (atoned)
    return `${name}が自ら語り終えるまで、${hero}はそのそばを離れなかった`;
  if (told)
    return `${name}の罪を明かしたのが正しかったのか、${hero}は折にふれて思い返した`;
  const accuser = accuserOf(S, info);
  if (accuser)
    return `${nameOf(S, accuser)}に真相を告げたことを、${hero}は${name}にうまく話せずにいた`;
  return `${infoTopic(S, def, info)}を知っていることを、${hero}はついに${name}に切り出せなかった`;
}
// What such a deed, and the hero's way of dealing with it, left behind in somebody's life.
function aftermath(ses: Session, def: Definition, p: string) {
  const S = ses.S,
    out: string[] = [];
  for (const { info, by } of affairs(S, def.hero)) {
    const { vowed, kept, atoned, public: told } = asInfo(S, info).props,
      topic = infoTopic(S, def, info),
      { suspects, values } = asPerson(S, p);
    if (p === by) {
      const accuser = accuserOf(S, info);
      if (atoned)
        out.push("自らの行いを打ち明けたあと、少しずつ信頼を取り戻していった");
      else if (told) {
        const lost = ses.history
          .flatMap((h) => h.diff)
          .find(
            (d) =>
              d.key.startsWith("heldBy:") &&
              d.key.endsWith(`>${p}`) &&
              !d.after,
          );
        const office = lost?.key.slice("heldBy:".length).split(">")[0];
        out.push(
          office && one(S, "heldBy", office) !== p
            ? `行いが知れ渡り、${nameOf(S, office)}の座を失った`
            : "行いが知れ渡り、それまでと同じようには暮らせなかった",
        );
      } else if (vowed && !kept)
        out.push("いつ行いが知れ渡るかと、怯えながら暮らした");
      else if (vowed)
        out.push("救われたことへの感謝と、消えない負い目を抱え続けた");
      else if (accuser)
        out.push(`${nameOf(S, accuser)}の恨みを、一身に受けることになった`);
    } else if (vowed && !told) {
      if (has(S, "sworn", p, info))
        out.push(`${topic}については、最後まで口をつぐんでいた`);
      if (values.some((v) => v.kind === "truth" && v.about === info))
        out.push(`${topic}を尋ね続けたが、答えを知ることはなかった`);
      if (suspects?.info === info)
        out.push(
          feels(S, p, suspects.who) >= 20
            ? `${nameOf(S, suspects.who)}を許したが、それが濡れ衣だったとは知らないままだった`
            : `${nameOf(S, suspects.who)}への疑いを、最後まで解かなかった`,
        );
    }
  }
  return out;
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
      force: ["slay", "confine"].includes(c.kind)
        ? "戦いの末に、"
        : "力で押し通し、",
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
  else if (c.kind === "murmur")
    t = `${infoTopic(S, def, c.target as string)}が、人の口にのぼり始めた`;
  else if (c.kind === "leak")
    t = c.diff.some((d) => d.key.startsWith("knows:"))
      ? `${n(c.actor)}が残された痕跡に気づき、${infoTopic(S, def, c.target as string)}が知れ渡った`
      : `${n(c.actor)}の口から、${infoTopic(S, def, c.target as string)}が漏れた`;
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
    t = recordPromise(ses, def, c, t);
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
