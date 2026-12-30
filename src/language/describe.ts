// Turns typed changes, conditions and motives into short Japanese. Never mentions facts the caller did not pass.

import { evaluate, parts } from "../core/expr.ts";
import {
  alive,
  asCreature,
  asFacility,
  asInfo,
  asOffice,
  asPerson,
  asRoute,
  asSource,
  feels,
  isLost,
  isMissing,
  one,
  placeOf,
  prowls,
} from "../core/state.ts";
import { NEEDS } from "../data/semantics.ts";
import type {
  Cap,
  ChangeDescription,
  ChangeKind,
  Definition,
  Ending,
  Expr,
  Gender,
  Info,
  Law,
  Op,
  PastChange,
  PropKey,
  ReasonType,
  RelationType,
  State,
  Succession,
  Term,
  TieKind,
  Value,
  ValueKind,
} from "../types.ts";
import { sentence, V, type VerbForm } from "./grammar.ts";

export const nameOf = (S: State, id: string | null | undefined) =>
  (id ? S.ents[id]?.name : undefined) ?? "何か";
export const withRole = (S: State, id: string) => {
  const e = S.ents[id];
  return e.kind === "person" && e.roleWord && !e.historic
    ? `${e.roleWord}の${e.name}`
    : e.name;
};
const sub = (S: State, def: Definition, source: string) =>
  def.frame.substances.find((s) => s.id === asSource(S, source).substance)
    ?.word ?? "資源";

const VERB = {
  mend: V("直す", 5),
  close: V("閉ざす", 5),
  open: V("開ける", 1),
  lift: V("解く", 5),
  break: V("壊す", 5),
  turn: V("回す", 5),
  cut: V("断つ", 5),
  treat: V("手当てする", "s"),
  quell: V("鎮める", 1),
  raise: V("増やす", 5),
  post: V("就く", 5),
  confine: V("閉じ込める", 1),
  slay: V("奪う", 5),
  hand: V("渡す", 5),
  restore: V("戻す", 5),
  fit: V("据え付ける", 1),
  publish: V("明かす", 5),
  appoint: V("就ける", 1),
  depose: V("退ける", 1),
  take: V("持ち去る", 5),
  receive: V("受け取る", 5),
  usurp: V("奪う", 5),
  go: V("向かう", 5),
  find: V("見つける", 1),
  learn: V("知る", 5),
  sick: V("倒れる", 1),
  spread: V("広がる", 5),
  pick: V("拾う", 5),
  join: V("加わる", 5),
  leave: V("離れる", 1),
  reconcile: V("取りなす", 5),
  lose: V("失う", 5),
  hunt: V("討つ", 5),
  loose: V("放つ", 5),
  sic: V("けしかける", 1),
  recall: V("引き取る", 5),
  soothe: V("なだめる", 1),
  feed: V("与える", 1),
  escort: V("連れ帰る", 5),
  keep: V("預かる", 5),
  tell: V("知らせる", 1),
  shelter: V("かくまう", 5),
  bury: V("秘める", 1),
  ask: V("頼む", 5),
  erase: V("消す", 5),
  confess: V("打ち明けさせる", 1),
  promise: V("約束する", "s"),
  dissuade: V("思いとどまらせる", 1),
  withdraw: V("取り下げる", 1),
  report: V("告げる", 1),
};
export const destination = (d: { ops?: Op[] }) => {
  const o = d.ops?.[0];
  return o && "to" in o ? o.to : null;
};
// Case frame of a change: { obj, verb } where obj already carries its particle.
export function frameOf(S: State, def: Definition, d: ChangeDescription) {
  const n = (id: string | null | undefined) => nameOf(S, id),
    T = S.ents[d.target];
  switch (d.kind) {
    case "mend":
      return { obj: `${n(d.target)}を`, verb: VERB.mend };
    case "unseal":
      return T.cell
        ? { obj: `${n(d.target)}の錠を`, verb: VERB.open }
        : { obj: `${n(d.target)}の封鎖を`, verb: VERB.lift };
    case "seal":
      return { obj: `${n(d.target)}を`, verb: VERB.close };
    case "break":
      return { obj: `${n(d.target)}を`, verb: VERB.break };
    case "allot":
      return {
        obj: `${sub(S, def, d.target)}を${n(d.facility)}へ`,
        verb: VERB.turn,
      };
    case "divert":
      return {
        obj: `${d.loser ? `${n(d.loser)}に流れる` : ""}${sub(S, def, d.target)}を${n(d.loser || !d.gainer ? d.facility : d.gainer)}へ`,
        verb: VERB.turn,
      };
    case "cut":
      return {
        obj: `${n(d.facility)}への${sub(S, def, d.target)}を`,
        verb: VERB.cut,
      };
    case "heal":
      return { obj: `${n(d.target)}を`, verb: VERB.treat };
    case "quell":
      return { obj: `${n(d.target)}を`, verb: VERB.quell };
    case "amplify":
      return { obj: `${n(d.target)}の採れ高を`, verb: VERB.raise };
    case "staff":
      return { obj: `${n(d.facility)}の持ち場に`, verb: VERB.post };
    case "confine":
      return { obj: `${n(d.target)}を`, verb: VERB.confine };
    case "infest":
      return { obj: `${n(d.haunt)}に${n(d.target)}を`, verb: VERB.sic };
    case "loose":
      return { obj: `野に${n(d.target)}を`, verb: VERB.loose };
    case "recall":
      return { obj: `${n(d.target)}を`, verb: VERB.recall };
    case "soothe":
      return { obj: `${n(d.target)}を`, verb: VERB.soothe };
    case "feed":
      return { obj: `${n(d.target)}に食べ物を`, verb: VERB.feed };
    case "fetch":
      return {
        obj: `${n(d.target)}を故郷の${n(asPerson(S, d.target).home)}へ`,
        verb: VERB.escort,
      };
    case "entrust":
      return { obj: `${n(d.target)}から無事の便りを`, verb: VERB.keep };
    case "assure":
      return {
        obj: `${n(d.target)}の無事を${n(d.person)}に`,
        verb: VERB.tell,
      };
    case "shelter":
      return { obj: `${n(d.target)}を`, verb: VERB.shelter };
    case "vow":
      return { obj: `${infoTopic(S, def, d.target)}を胸に`, verb: VERB.bury };
    case "hush":
      return { obj: `${n(d.person)}に口止めを`, verb: VERB.ask };
    case "erase":
      return {
        obj: `${infoTopic(S, def, d.target)}を示す痕跡を`,
        verb: VERB.erase,
      };
    case "atone":
      return {
        obj: `${n(d.person)}に、自ら${infoTopic(S, def, d.target)}を`,
        verb: VERB.confess,
      };
    case "pledge":
      return {
        obj: `${n(d.person)}に、${n(asInfo(S, d.target).by)}への裁きを`,
        verb: VERB.promise,
      };
    case "dissuade":
      return {
        obj: `${n(d.person)}に、${n(asInfo(S, d.target).by)}への裁きを`,
        verb: VERB.dissuade,
      };
    case "withdraw":
      return {
        obj: `${n(d.person)}と交わした、${n(asInfo(S, d.target).by)}を裁く約束を`,
        verb: VERB.withdraw,
      };
    case "redress":
      return {
        obj: `${n(d.person)}に、${n(asInfo(S, d.target).by)}が裁きを受けたと`,
        verb: VERB.report,
      };
    case "slay":
      if (T.kind === "creature")
        return { obj: `${n(d.target)}を`, verb: VERB.hunt };
      return { obj: `${n(d.target)}の命を`, verb: VERB.slay };
    case "give":
      return {
        obj: `${n(d.target)}を${d.person ? `${n(d.person)}に` : ""}`,
        verb: VERB.hand,
      };
    case "receive":
      return { obj: `${n(d.target)}を`, verb: VERB.receive };
    case "pick":
      return { obj: `${n(d.target)}を`, verb: VERB.pick };
    case "install":
      return T.kind === "item" && T.of && asFacility(S, T.of).unstarted
        ? { obj: `${n(d.target)}を${n(T.of)}に`, verb: VERB.fit }
        : { obj: `${n(d.target)}を元の場所へ`, verb: VERB.restore };
    case "seize":
    case "take":
      return { obj: `${n(d.target)}を`, verb: VERB.take };
    case "usurp":
      return { obj: `${n(d.target)}の座を`, verb: VERB.usurp };
    case "publish":
      return {
        obj: `${infoTopic(S, def, d.target)}を皆に`,
        verb: VERB.publish,
      };
    case "learn":
      return { obj: `${infoTopic(S, def, d.target)}を`, verb: VERB.learn };
    case "appoint":
      if (d.person === def.hero)
        return { obj: `${n(d.target)}の座に`, verb: VERB.post };
      return {
        obj: `${n(d.person)}を${n(d.target)}の座に`,
        verb: VERB.appoint,
      };
    case "depose":
      return { obj: `${n(d.target)}の座から今の主を`, verb: VERB.depose };
    case "go":
      return { obj: `${n(destination(d))}へ`, verb: VERB.go };
    case "explore":
      return { obj: `${n(d.target)}を`, verb: VERB.find };
    case "sicken":
      return { obj: "病に", verb: VERB.sick };
    case "surge":
      return { obj: "", verb: VERB.spread };
    case "recruit":
      return { obj: `${n(d.hero)}の旅に`, verb: VERB.join };
    case "part":
      return { obj: "旅の列を", verb: VERB.leave };
    case "reconcile":
      if (d.person === def.hero)
        return { obj: `${n(d.target)}との仲を`, verb: VERB.restore };
      return {
        obj: `${n(d.target)}と${n(d.person)}の仲を`,
        verb: VERB.reconcile,
      };
    default:
      return { obj: "", verb: VERB.go };
  }
}
export const phrase = (
  S: State,
  def: Definition,
  d: ChangeDescription,
  form: VerbForm = "dict",
) => {
  const f = frameOf(S, def, d);
  return f.obj + f.verb(form);
};

// One past or present change as a sentence. Unknown actors yield a passive or state description.
export function changeText(
  S: State,
  def: Definition,
  h: ChangeDescription,
  { actorKnown = true, focus = false } = {},
) {
  if (h.kind === "sicken") return `${nameOf(S, h.target)}が病に倒れた`;
  if (h.kind === "vanish") return `${nameOf(S, h.target)}が姿を消した`;
  if (h.kind === "surge")
    return `${nameOf(S, h.target)}が${h.route ? `${nameOf(S, h.route)}に` : ""}広がった`;
  if (h.kind === "infest" && !h.actor)
    return S.ents[h.haunt as string].kind === "route"
      ? `${nameOf(S, h.haunt)}に${nameOf(S, h.target)}が出るようになった`
      : `${nameOf(S, h.target)}が${nameOf(S, h.haunt)}を荒らすようになった`;
  if (h.kind === "break" && !h.actor) return `${nameOf(S, h.target)}が壊れた`;
  if (h.kind === "explore") return `${nameOf(S, h.target)}が見つかった`;
  const f = frameOf(S, def, h);
  if (h.actor && actorKnown)
    return `${focus ? withRole(S, h.actor) : nameOf(S, h.actor)}が${f.obj}${f.verb("past")}`;
  const passive = f.obj.replace(/を$/, "が");
  return `何者かの手で${passive}${f.verb("passive")}`;
}
const eventOf = (def: Definition, id: string | undefined) =>
  def.past.find((x) => x.id === id) as PastChange;
export function reasonText(S: State, def: Definition, h: PastChange) {
  const r = h.reason,
    n = (id: string | null | undefined) => nameOf(S, id),
    actor = h.actor && n(h.actor);
  if (h.actor && S.ents[h.actor].kind === "creature")
    return "獣に襲われてのことだった";
  switch (r.type) {
    case "scarcity":
      return `${n(r.facility)}が止まれば、${r.who === h.actor ? `${actor}自身` : `${actor}の大切な${n(r.who)}`}が${NEEDS[asFacility(S, r.facility as string).need as string].word}を失うからだった`;
    case "containment":
      return `そのままにしておけば${n(r.phenomenon)}が広がり、${r.who === h.actor ? `${actor}の身` : n(r.who)}に及ぶからだった`;
    case "concealment": {
      const deed = def.past.find((x) => x.id === r.deed) as PastChange;
      return `かつて${changeText(S, def, deed).replace(`${actor}が`, "自分が")}ことを、知られまいとしたからだった`;
    }
    case "vengeance":
      return `${n(r.who)}の死は${n(r.by)}のせいだと、${actor}が恨んでいたからだった`;
    case "greed":
      return `${actor}が、それを自分のものにしたいと望んだからだった`;
    case "reform":
      return `今のままでは立ち行かないと、${actor}が考えたからだった`;
    case "claim":
      return `本来は自分のものだと、${actor}が信じているからだった`;
    case "interest": {
      const v = Object.values(S.ents)
        .flatMap((e) => e.values ?? [])
        .find((x) => x.id === r.value);
      return v
        ? `${actor}には「${goalText(S, def, v, FOR_ONESELF.includes(v.kind) ? null : h.actor, "dict", true)}」という願いがあったからだった`
        : `${actor}に得があったからだった`;
    }
    case "quarrel":
      return "争いの末のことだった";
    case "accident":
      return "過ちから起きたことだった";
    case "displaced":
      return `${n(r.phenomenon)}に住みかを追われてのことだった`;
    case "famine":
      return `${n(r.facility)}が止まり、食べるものを失ってのことだった`;
    case "fled":
      return `${eventNoun(S, eventOf(def, r.deed))}のあと、${n(r.who)}を恐れて逃げたからだった`;
    case "stranded":
      return `${eventNoun(S, eventOf(def, r.deed))}で、帰る道を失ったからだった`;
    case "hiding":
      return `${eventNoun(S, eventOf(def, r.deed))}を放っておけず、人目を避けて動いていたからだった`;
    case "debt":
      return "借りを返せずに追い詰められてのことだった";
    default:
      return "人の仕業ではなかった";
  }
}

// Wishes that are always for whoever holds them, so that their own words leave the holder out.
const FOR_ONESELF: ValueKind[] = ["seat", "prize", "founding", "office"];
type GoalLike = Pick<Value, "kind" | "about" | "reasons">;
export function goalText(
  S: State,
  def: Definition,
  v: GoalLike,
  holder: string | null,
  form: VerbForm = "dict",
  kept = false, // the office was never lost; a wish that is still open is about a lost one
) {
  const n = (id: string | null | undefined) => nameOf(S, id),
    a = v.about,
    k = v.kind;
  const T = S.ents[a];
  const say = (o: string, verb: ReturnType<typeof V>) => o + verb(form);
  if (["loved", "relief"].includes(k))
    return say(`${n(a)}を病から`, V("救う", 5));
  if (["lifeline", "duty", "devotion", "rival"].includes(k))
    return say(`${n(a)}を再び`, V("動かす", 5));
  const own = !holder || holder === def.hero;
  if (k === "seat")
    return own
      ? say(`${n(a)}の座に`, VERB.post)
      : say(`${n(holder)}を${n(a)}の座に`, VERB.appoint);
  if (k === "prize")
    return own
      ? say(`${n(a)}を`, V("手に入れる", 1))
      : say(`${n(a)}を${n(holder)}の手に`, VERB.hand);
  if (k === "avenge")
    return own
      ? say(`${n(v.reasons[0].who)}の仇を`, VERB.hunt)
      : say(`${n(holder)}に${n(v.reasons[0].who)}の仇を`, V("討たせる", 1));
  if (k === "reunion")
    return own
      ? say(`${n(a)}を`, V("捜し出す", 5))
      : say(`${n(a)}の無事を${n(holder)}に`, VERB.tell);
  if (k === "founding") return say(`${n(a)}を初めて`, V("動かす", 5));
  if (k === "relic" || (k === "claim" && T.kind === "item"))
    return say(
      `${n(a)}を${holder ? `${n(holder)}の手に` : ""}`,
      V("取り戻す", 5),
    );
  if (k === "office" || k === "claim")
    return kept
      ? say(`${n(a)}の座を${holder ? `${n(holder)}に` : ""}`, V("保つ", 5))
      : say(
          `${n(a)}の座を${holder ? `${n(holder)}の手に` : ""}`,
          V("取り戻す", 5),
        );
  if (k === "home")
    return say(
      `${holder ? `${n(holder)}を` : ""}故郷の${n(a)}へ`,
      V("帰す", 5),
    );
  if (k === "free") return say(`${n(a)}を`, V("解き放つ", 5));
  if (k === "calm") return say(`${n(a)}を`, V("抑える", 1));
  if (k === "peace" && (!holder || holder === def.hero))
    return say(`${n(a)}と`, V("和解する", "s"));
  if (k === "peace")
    return say(
      `${holder ? `${n(holder)}と` : ""}${n(a)}を`,
      V("和解させる", 1),
    );
  if (k === "truth")
    return say(`${infoTopic(S, def, a)}を皆に`, V("明かす", 5));
  if (k === "removal") return say(`${n(a)}の座から今の主を`, V("退ける", 1));
  if (k === "justice")
    return say(
      `${own ? "" : `${n(holder)}との約束を守り、`}${n(a)}に罪を`,
      V("償わせる", 1),
    );
  if (k === "rule") return say(`${n(a)}として皆の暮らしを`, V("守る", 5));
  if (k === "silence") return say(`${n(a)}の罪を胸に`, VERB.bury);
  if (k === "amends") return say(`${n(a)}に自ら罪を`, VERB.confess);
  if (k === "secret") return say("古い秘密を", V("隠し通す", 5));
  if (k === "grudge")
    return say(`${n(v.reasons[0].who)}の無念を`, V("晴らす", 5));
  return say(`${n(a)}を`, V("守る", 5));
}
// Endings are told from the hero's side, so a goal that concerns the hero must not name them like a stranger.
function heroGoalText(
  S: State,
  def: Definition,
  g: Ending["goals"][number],
  form: VerbForm,
) {
  const { hero } = def;
  if (g.about === hero && ["loved", "relief"].includes(g.kind))
    return `自分の病を${V("治す", 5)(form)}`;
  if (g.about === hero && g.kind === "peace")
    return `${nameOf(S, g.holder)}と${V("和解する", "s")(form)}`;
  if (g.holder === hero && g.kind === "home")
    return `故郷の${nameOf(S, g.about)}へ${V("帰る", 5)(form)}`;
  return null;
}
export const endingText = (
  S: State,
  def: Definition,
  e: Pick<Ending, "goals">,
  form: VerbForm = "dict",
) =>
  e.goals
    .map((g, i) => {
      const f = i === e.goals.length - 1 ? form : "te";
      return (
        heroGoalText(S, def, g, f) ??
        goalText(
          S,
          def,
          g,
          g.holder === def.hero ? null : g.holder,
          f,
          // Only beside another goal can one be fulfilled from the start. The present state must not
          // count, or the title would change once the office is regained.
          e.goals.length > 1 && evaluate(def.initial ?? S, g.desired) === true,
        )
      );
    })
    .join("、");

const GENDER_WORDS: Record<Gender, string> = {
  male: "男",
  female: "女",
  none: "無性",
};
export const genderWord = (S: State, p: string) =>
  GENDER_WORDS[asPerson(S, p).gender];
const KIN_WORDS: Record<
  Exclude<TieKind, "formerLover" | "loves">,
  Record<Gender, string>
> = {
  parent: { male: "父", female: "母", none: "親" },
  child: { male: "息子", female: "娘", none: "子" },
  elder: { male: "兄", female: "姉", none: "年上のきょうだい" },
  younger: { male: "弟", female: "妹", none: "年下のきょうだい" },
  relative: { male: "縁者", female: "縁者", none: "縁者" },
};
const tiesTo = (S: State, p: string, q: string) =>
  asPerson(S, p)
    .ties.filter((t) => t.to === q)
    .map((t) => t.kind);
// What p is to q, as a noun. One-way love is left out, because only the one who loves knows of it.
export function tieWord(S: State, p: string, q: string) {
  const kinds = tiesTo(S, p, q);
  for (const k of kinds)
    if (k !== "loves" && k !== "formerLover")
      return KIN_WORDS[k][asPerson(S, p).gender];
  if (kinds.includes("loves") && tiesTo(S, q, p).includes("loves"))
    return "恋人";
  return kinds.includes("formerLover") ? "かつての恋人" : null;
}
// The tie between two people as a whole, for the relationship chart. `longing` lists those whose love is not returned.
export function bondOf(S: State, p: string, q: string) {
  const mine = tiesTo(S, p, q),
    yours = tiesTo(S, q, p),
    both = [...mine, ...yours];
  if (!both.length) return null;
  const lovers = mine.includes("loves") && yours.includes("loves");
  const longing = lovers
    ? []
    : [
        ...(mine.includes("loves") ? [p] : []),
        ...(yours.includes("loves") ? [q] : []),
      ];
  const kin = both.find((k) => k !== "loves" && k !== "formerLover");
  const former = both.includes("formerLover");
  const [kind, label] = kin
    ? ([
        "kin",
        kin === "relative"
          ? "縁者"
          : kin === "parent" || kin === "child"
            ? "親子"
            : "きょうだい",
      ] as const)
    : lovers
      ? (["lovers", "恋人"] as const)
      : former
        ? (["former", "かつての恋人"] as const)
        : (["longing", "片思い"] as const);
  return {
    kind,
    label,
    longing,
    strained:
      (kin !== undefined || lovers) &&
      (feels(S, p, q) < 0 || feels(S, q, p) < 0),
  };
}
// One line about p's side of the tie to q, who is called `other`.
export function tieText(S: State, p: string, q: string, other: string) {
  const word = tieWord(S, p, q),
    now = alive(S, p);
  const longing =
    word !== "恋人" && tiesTo(S, p, q).includes("loves")
      ? `想いを寄せてい${now ? "る" : "た"}`
      : "";
  if (!word) return longing && `${other}に${longing}`;
  if (longing)
    return `${other}の${word}（${now ? "今も" : "最期まで"}${longing}）`;
  const strained = word !== "かつての恋人" && feels(S, p, q) < 0;
  return `${other}の${word}${strained ? `（折り合いは悪${now ? "い" : "かった"}）` : ""}`;
}

// Why somebody may count on an office, by how it is passed on.
const CLAIMS: Record<Succession, (holder: string, office: string) => string> = {
  kin: (p, o) => `${p}は今の主の身内で、いずれ${o}を継ぐ日に備えてきた`,
  contract: (p, o) => `次に${o}となるのは${p}だと、かねて約束されていた`,
  skill: (p, o) => `${p}は、${o}に求められる技を身につけてきた`,
  trust: (p, o) => `${p}を${o}に推す声は、前からあった`,
};
export function valueReason(
  S: State,
  def: Definition,
  v: GoalLike,
  holderId: string | null,
) {
  const r = v.reasons[0],
    n = (id: string | null | undefined) => nameOf(S, id),
    holder = n(holderId);
  const word =
    r?.who && holderId && S.ents[r.who].kind === "person"
      ? tieWord(S, r.who, holderId)
      : null;
  if (!r) return "";
  const lines: Partial<Record<ReasonType, () => string>> = {
    kin: () => `${n(r.who)}は${holder}の${word ?? "身内"}だ`,
    bond: () =>
      word
        ? `${n(r.who)}は${holder}の${word}だ`
        : `${n(r.who)}は${holder}にとって大切な相手だ`,
    lifeline: () =>
      `${holder}の暮らしは、そこから得る${NEEDS[r.need ?? ""]?.word ?? "恵み"}に支えられている`,
    duty: () => `${holder}が長く守ってきた持ち場だ`,
    keepsake: () => (r.who ? `${n(r.who)}から譲られた品だ` : `${holder}の宝だ`),
    treasure: () => `${holder}が片時も離さなかった品だ`,
    lost: () => `${holder}がどこかで失くした品だ`,
    home: () => `${holder}の生まれ育った場所だ`,
    pride: () => `${holder}が誇りとしてきた役目だ`,
    grief: () => `${n(r.who)}を失った痛みが消えない`,
    heir: () => CLAIMS[asOffice(S, v.about).succession](holder, n(v.about)),
    ambition: () =>
      `${holder}は、自分こそ${n(v.about)}にふさわしいと信じている`,
    legacy: () => `亡き${n(r.who)}が、${holder}に遺すはずだった品だ`,
    craft: () =>
      `${def.frame.principles.find((x) => x.id === r.skill)?.word ?? "同じ"}の技を修めた者なら、一度は手にしたいと願う品だ`,
    slain: () => `${holder}の身内の${n(r.who)}は、${n(r.by)}に命を奪われた`,
    unserved: () =>
      `${n(r.who)}は今も、${NEEDS[r.need ?? ""]?.lack ?? "不自由"}に耐えながら暮らしている`,
    unexplained: () =>
      S.ents[r.who as string].kind === "person"
        ? `${word ? `${holder}の${word}の` : ""}${n(r.who)}がなぜ命を落としたのか、${word ? "" : `${holder}は`}今も分かっていない`
        : `${n(r.who)}がどうして失われたのか、${holder}は今も知らない`,
    vanished: () => {
      const gone = eventOf(def, r.deed);
      return `${holder}の${word ?? "親しい"}${word ? "の" : ""}${n(r.who)}は、${eventNoun(S, eventOf(def, gone.reason.deed))}のあと、ふっつりと姿を消した。どこにいるのか、周りの者は誰も知らない`;
    },
    dear: () =>
      `${eventNoun(S, eventOf(def, r.deed))}を招いたのは、${word ? `${holder}の${word}の${n(r.who)}` : `${holder}が大切に思う${n(r.who)}`}だ`,
    suspicion: () =>
      `${n(r.who)}は、${eventNoun(S, def.past.find((x) => x.id === r.deed) as PastChange)}を${holder}のせいだと思い込んでいる`,
    justice: () =>
      r.deed
        ? `${eventNoun(S, eventOf(def, r.deed))}は、${n(r.who)}の仕業だ`
        : "",
  };
  return lines[r.type]?.() ?? "";
}

// Short subject of an information entity, safe to show before its content is known.
// A fact about a past change always refers to one that exists.
const pastOf = (def: Definition, e: Info) =>
  def.past.find((x) => x.id === e.change) as PastChange;
export function infoTopic(S: State, def: Definition, id: string) {
  const e = asInfo(S, id),
    h = pastOf(def, e),
    n = (x: string | null | undefined) => nameOf(S, x);
  if (e.fact === "cause") return `${eventNoun(S, h)}の真相`;
  if (e.fact === "motive") return `${eventNoun(S, h)}の事情`;
  if (e.fact === "deed") return `${n(h.target)}をめぐる昔の出来事`;
  if (e.fact === "means") return `${capText(S, def, e.cap as Cap)}手立て`;
  if (e.fact === "route")
    return `${n(asRoute(S, e.route as string).a)}の抜け道`;
  if (e.fact === "law") return "この地の理";
  if (e.fact === "whereabouts") return `${n(e.whom)}の居場所`;
  return "噂";
}
export function eventNoun(S: State, h: ChangeDescription) {
  const n = nameOf(S, h.target);
  const nouns: Partial<Record<ChangeKind, string>> = {
    break: `${n}が壊れた件`,
    seal: `${n}の封鎖`,
    cut: `${nameOf(S, h.facility)}の供給が絶えた件`,
    divert: `${nameOf(S, h.facility)}の供給が絶えた件`,
    confine: `${n}の監禁`,
    take: `${n}の紛失`,
    usurp: `${n}の交代`,
    sicken: `${n}の病`,
    surge: `${n}の広がり`,
    slay: `${n}の死`,
    infest: `${nameOf(S, h.haunt)}が荒らされた件`,
    loose: `${n}が放たれた件`,
    vanish: `${n}の失踪`,
  };
  return nouns[h.kind] ?? "出来事";
}
export function infoText(S: State, def: Definition, id: string) {
  const e = asInfo(S, id),
    h = pastOf(def, e),
    n = (x: string | null | undefined) => nameOf(S, x);
  if (e.fact === "cause" || e.fact === "deed")
    return (
      sentence(changeText(S, def, h, { focus: true })) +
      (((e.fact === "deed" || h.kind === "loose") &&
        ["accident", "quarrel", "debt"].includes(h.reason.type)) ||
      ["displaced", "famine"].includes(h.reason.type)
        ? sentence(reasonText(S, def, h))
        : "")
    );
  if (e.fact === "motive")
    return sentence(`${changeText(S, def, h)}のは、${reasonText(S, def, h)}`);
  if (e.fact === "means") {
    const k = S.ents[e.holder as string];
    return k.kind === "item"
      ? sentence(
          `${k.name}があれば、${capText(S, def, e.cap as Cap)}ことができる。${one(S, "ownedBy", k.id) ? `今は${n(one(S, "ownedBy", k.id))}が持っている` : `${n(placeOf(S, k.id))}にあるらしい`}`,
        )
      : sentence(
          `${isLost(S, k.id) ? "行方の知れない" : `${n(placeOf(S, k.id))}にいる`}${withRole(S, k.id)}は、${capText(S, def, e.cap as Cap)}ことができる`,
        );
  }
  if (e.fact === "route") {
    const r = asRoute(S, e.route as string);
    return sentence(`${n(r.a)}から${n(r.b)}へ抜ける、${r.name}という道がある`);
  }
  if (e.fact === "whereabouts" && S.ents[e.whom as string].kind === "person")
    return (
      sentence(
        `${n(e.whom)}は、${n(asPerson(S, e.whom as string).absence?.hideout)}に${
          isMissing(S, e.whom as string) ? "身を寄せている" : "身を寄せていた"
        }`,
      ) + sentence(absenceText(S, def, e.whom as string))
    );
  if (e.fact === "whereabouts") {
    const c = asCreature(S, e.whom as string);
    if (!prowls(S, c.id))
      return sentence(`${c.name}は、${n(placeOf(S, c.id))}に潜んでいた`);
    return (
      sentence(`${c.name}は、${n(placeOf(S, c.id))}に潜んでいる`) +
      sentence(plightText(S, c.id))
    );
  }
  if (e.fact === "law")
    return sentence(lawText(S, def.laws.find((l) => l.id === e.law) as Law));
  return "";
}
// Why somebody went missing, as those who found out tell it. Whoever they fear is never named here.
export function absenceText(S: State, def: Definition, id: string) {
  const { absence, values } = asPerson(S, id);
  if (!absence) return "";
  const event = eventNoun(S, eventOf(def, absence.event)),
    wish = values.find((v) => v.id === absence.wish);
  if (absence.why === "stranded")
    return `${nameOf(S, absence.route)}が通れなくなり、帰るに帰れずにいたという`;
  if (absence.why === "fled")
    return `${event}のあと、身の危険を感じて逃げてきたらしい`;
  return `「${wish ? goalText(S, def, wish, null, "want") : "果たしたいことがある"}」との思いから、人目を避けて動いていたらしい`;
}
// What the lair of a beast tells about how it came there. A culprit is never named here.
export function plightText(S: State, id: string) {
  const { plight, cause } = asCreature(S, id);
  if (plight === "driven")
    return `${nameOf(S, cause)}に住みかを追われてきたらしい。それが鎮まれば、帰っていくだろう`;
  if (plight === "hungry")
    return `${nameOf(S, cause)}が止まって食べるものを失い、飢えている`;
  return "人に飼われていた跡がある。誰かが放ったに違いない";
}
export function lawText(S: State, l: Law) {
  const when = {
    death: "人が死ぬ",
    stop: "大きな仕掛けが止まる",
    start: "大きな仕掛けが動き出す",
    unseal: "封が解かれる",
    mend: "壊れた物が直る",
    exposure: "秘め事が明るみに出る",
    handover: "物の持ち主が変わる",
    usurp: "地位の主が代わる",
  }[l.trigger];
  const then =
    l.effect === "surge"
      ? `${nameOf(S, l.subject)}が強まる`
      : l.effect === "wane"
        ? `${nameOf(S, l.subject)}が弱まる`
        : `${nameOf(S, l.subject)}の恵みが増える`;
  return `この地では、${when}と${then}`;
}
export function capText(S: State, def: Definition, c: Cap): string {
  const arts: Record<string, string> = {
    slip: "気づかれずに通り抜ける",
    calm: "荒ぶる相手をなだめる",
    debate: "理を説いて譲らせる",
  };
  if (arts[c.op]) return arts[c.op];
  const f = c.filter ?? {};
  const target = f.tag?.startsWith("lock:") ? nameOf(S, f.tag.slice(5)) : null;
  const p = def.frame.principles.find((x) => x.id === f.tag);
  const thing =
    target ??
    (p
      ? `${p.facility.join("や")}`
      : f.tag === "structure"
        ? "橋や架け道"
        : f.tag === "terrain"
          ? "崩れた道"
          : f.tag === "cell"
            ? "牢"
            : f.kind?.includes("person")
              ? "病人"
              : (def.frame.substances.find((s) => s.id === f.tag)?.word ??
                nameOf(
                  S,
                  Object.values(S.ents).find(
                    (e) =>
                      e.kind === "phenomenon" &&
                      f.tag !== undefined &&
                      e.tags.includes(f.tag),
                  )?.id,
                )));
  const uses: Record<string, string> = {
    mend: `${thing}を直す`,
    unseal: `${thing}を開ける`,
    heal: `${thing}を手当てする`,
    quell: `${thing}を鎮める`,
    amplify: `${thing}の採れ高を増やす`,
    conduct: `${thing}の流れを変える`,
    seal: `${thing}を閉ざす`,
    hunt: "獣を狩る",
  };
  return uses[c.op] ?? c.op;
}

// Text for a single unmet or met condition leaf, used by the record screen.
export function leafText(S: State, def: Definition, e: Expr): string {
  const n = (x: Term) => (typeof x === "string" ? nameOf(S, x) : "だれか");
  if (e[0] === "not") {
    const a = e[1];
    if (a[0] === "rel")
      return (
        (
          {
            confinedIn: `${n(a[2])}が自由の身である`,
            heldBy: `${n(a[3])}が${n(a[2])}ではない`,
            ownedBy: `${n(a[3])}が${n(a[2])}を持っていない`,
          } as Partial<Record<RelationType, string>>
        )[a[1]] ?? "関係が断たれている"
      );
    return `次の状態ではない：${leafText(S, def, a)}`;
  }
  if (e[0] === "known") return `${infoTopic(S, def, e[1])}が分かっている`;
  if (e[0] === "eq" && e[1][0] === "prop") {
    const id = e[1][1] as string,
      v = e[2][1];
    if (e[1][2] === "public")
      return v
        ? `${infoTopic(S, def, id)}が知れ渡っている`
        : `${infoTopic(S, def, id)}が伏せられている`;
    if (e[1][2] === "vowed")
      return `${infoTopic(S, def, id)}を、誰にも明かさないと約束している`;
    if (e[1][2] === "kept")
      return `${infoTopic(S, def, id)}が、もう誰の口からも漏れない`;
    if (e[1][2] === "atoned")
      return `${infoTopic(S, def, id)}が、本人の口から語られている`;
    return (
      (
        {
          working: `${n(id)}が${v ? "動いている" : "止まっている"}`,
          broken: `${n(id)}が${v ? "壊れている" : "壊れていない"}`,
          sealed: `${n(id)}が${v ? "閉ざされている" : "開いている"}`,
          alive:
            S.ents[id].kind === "creature" && !v
              ? `${n(id)}が討たれている`
              : `${n(id)}が${v ? "生きている" : "生きていない"}`,
          beset: `${n(id)}が${v ? "荒らされている" : "荒らされていない"}`,
          missing: `${n(id)}の無事が${v ? "知られていない" : "知られている"}`,
          met: `${n(id)}に会えている`,
          ailing: `${n(id)}が${v ? "病んでいる" : "健やかである"}`,
        } as Partial<Record<PropKey, string>>
      )[e[1][2]] ?? "条件が整っている"
    );
  }
  if (e[0] === "lt" && e[1][0] === "prop") return `${n(e[1][1])}が鎮まっている`;
  if (e[0] === "gte" && e[1][0] === "relval")
    return `${n(e[1][2])}が${n(e[1][3])}を許している`;
  if (e[0] === "rel")
    return (
      (
        {
          ownedBy: `${n(e[3])}が${n(e[2])}を持っている`,
          heldBy: `${n(e[3])}が${n(e[2])}である`,
          at: `${n(e[2])}が${n(e[3])}にいる`,
          confinedIn: `${n(e[2])}が捕らわれている`,
          supplies: `${n(e[2])}から${n(e[3])}へ流れている`,
        } as Partial<Record<RelationType, string>>
      )[e[1]] ?? "関係が結ばれている"
    );
  if (e[0] === "or")
    return parts(e)
      .map((x) => leafText(S, def, x))
      .join("、または");
  return "条件が整っている";
}
export { NEEDS, sentence };
