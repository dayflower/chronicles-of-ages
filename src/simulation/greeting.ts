// The first words when the hero turns to somebody: how they react, and what they long for.

import { concerns, evaluate } from "../core/expr.ts";
import {
  asFacility,
  asInfo,
  asPerson,
  feels,
  has,
  isVeiled,
  one,
  placeOf,
  prop,
} from "../core/state.ts";
import { NEEDS } from "../data/semantics.ts";
import { outOfTouch } from "../generation/endings.ts";
import { eventNoun, goalText, nameOf, tieWord } from "../language/describe.ts";
import type {
  Change,
  Definition,
  Heard,
  Session,
  State,
  Value,
  ValueKind,
} from "../types.ts";
import { moved, turning } from "./deeds.ts";
import { plea as grievanceOf } from "./promises.ts";

// What people are busy with when somebody walks up to them, by the word for their role or by the role.
const BUSY: Record<string, string> = {
  healer: "薬を量る手を止めた",
  trader: "荷をほどく手を止めた",
  scholar: "書きつけから顔を上げた",
  mender: "道具を置いて、こちらを見た",
  teacher: "稽古の手を休めた",
  hunter: "道具の手入れをやめ、顔を上げた",
  hermit: "物音に、ゆっくりと振り向いた",
  keeper: "見回りの足を止めた",
  運び屋: "担いでいた荷を下ろした",
  仕立屋: "縫いかけの布から目を離した",
  料理人: "火加減を見ながら、こちらに目をやった",
  船頭: "綱を巻く手を止めた",
  掃除人: "掃く手を止め、道をあけた",
  郵便屋: "手紙の束を抱え直した",
  見習い: "慌てて居住まいを正した",
};
// How often the hero has turned to somebody of their own accord, this time included.
export const visits = (ses: Session, q: string) =>
  ses.commands.filter((c) => c.type === "open" && c.target === q).length;
// Still in the same talk, back from the outcome of an act.
const lingering = (ses: Session, q: string) => {
  const last = ses.commands.at(-1);
  return ses.focus === q && !(last?.type === "open" && last.target === q);
};

function remembered(ses: Session, def: Definition, q: string) {
  const S = ses.S,
    like = feels(S, q, def.hero),
    h = turning(ses, def, q, like >= 0 ? 1 : -1),
    x = h?.target;
  if (!h || !x) return null;
  if (like >= 0) {
    if (h.kind === "give" && one(S, "ownedBy", x) === q)
      return `あなたが渡した${nameOf(S, x)}を見せ、顔をほころばせた`;
    if (h.kind === "heal" && x === q && !prop(S, q, "ailing"))
      return "すっかり軽くなった足取りで迎えてくれた";
    if (h.kind === "unseal" || h.kind === "fetch")
      return "あなたを見ると、深く頭を下げた";
    return null;
  }
  if (h.kind === "slay") return "あなたの手を見つめたまま、動かない";
  if (moved(h, x, q, false))
    return h.means === "leverage"
      ? "あなたと目を合わせようとしない"
      : h.means === "force"
        ? "あなたを見るなり、荷を背に隠した"
        : null;
  return h.means === "force" ? "あなたを見るなり、一歩退いた" : null;
}
// How somebody reacts, as the predicate of a sentence about them.
function reaction(ses: Session, def: Definition, q: string) {
  const S = ses.S,
    e = asPerson(S, q),
    like = feels(S, q, def.hero),
    post = one(S, "staffs", q);
  if (one(S, "confinedIn", q)) return "閉ざされた扉の向こうから、こちらを見た";
  const deed = remembered(ses, def, q);
  if (deed) return deed;
  if (has(S, "accompanies", q, def.hero))
    return "隣で、あなたの言葉を待っている";
  if (like <= -30) return "険しい目を向けてくる";
  if (prop(S, q, "ailing")) return "つらそうに体を起こした";
  if (like >= 40)
    return tieWord(S, q, def.hero)
      ? "あなたの顔を見て、表情をゆるめた"
      : "親しげに迎えてくれた";
  if (visits(ses, q) > 1 && visits(ses, q) % 2 === 0)
    return like >= 10
      ? "あなたに気づき、軽くうなずいた"
      : like <= -10
        ? "また来たのかという顔をした"
        : "見覚えのある顔だと気づいたようだ";
  if (post && placeOf(S, post) === placeOf(S, q))
    return prop(S, post, "working")
      ? `${nameOf(S, post)}の様子を見ながら、こちらに目を向けた`
      : `動かない${nameOf(S, post)}の前で、顔を上げた`;
  return BUSY[e.roleWord] ?? BUSY[e.role] ?? "こちらに気づいた";
}

// What somebody adds after naming their wish.
function plea(S: State, v: Value) {
  switch (v.kind) {
    case "loved":
    case "relief":
      return "見ているだけなのは、もうつらい";
    case "lifeline": {
      const need = asFacility(S, v.about).need;
      return need ? `${NEEDS[need].lack}には、もう耐えられない` : null;
    }
    case "duty":
    case "devotion":
      return "あそこを守るのが、自分の役目だ";
    case "founding":
      return "一度でいい、動くところを見てみたい";
    case "relic":
      return "あれだけは、失くしたままにできない";
    case "prize":
      return "ずっと、そればかり考えている";
    case "seat":
      return "自分になら務まるはずだ";
    case "office":
      return "まだ、あきらめてはいない";
    case "home":
      return "もう長いこと帰っていない";
    case "free":
      return "閉じ込められたままで、いいはずがない";
    case "avenge":
      return "忘れた日は、一度もない";
    case "reunion":
      return "無事なのかどうかさえ、分からない";
    case "peace":
      return "どう切り出せばいいのか、分からずにいる";
    case "truth":
      return "知らないままでは、前に進めない";
    case "calm":
      return "怯えて暮らすのは、もうたくさんだ";
    default:
      return null;
  }
}
function wishText(S: State, def: Definition, q: string, v: Value) {
  if (v.about === def.hero) {
    if (v.kind === "loved" || v.kind === "relief")
      return "「早く良くなってほしい。その体が心配だ」";
    if (v.kind === "peace")
      return "「仲直りしたい。どう切り出せばいいのか、分からずにいた」";
  }
  if (v.kind === "justice" && prop(S, v.reasons[0].info as string, "pledged"))
    return `「${nameOf(S, v.about)}のことは、あなたに任せた。知らせを待っている」`;
  const want =
    v.kind === "home"
      ? `故郷の${nameOf(S, v.about)}へ帰りたい`
      : goalText(S, def, v, null, "want");
  return `「${want}。${(v.kind === "justice" ? grievanceOf(S, def, q, v.reasons[0].info as string) : plea(S, v)) ?? "それが願いだ"}」`;
}
// Whoever is hostile, or blames the hero, says nothing of what they long for.
const closed = (S: State, def: Definition, q: string) => {
  const like = feels(S, q, def.hero);
  return (
    like <= -30 || (asPerson(S, q).suspects?.who === def.hero && like < 20)
  );
};
// What somebody tells the hero they long for most, if anything.
export const confided = (S: State, def: Definition, q: string) =>
  closed(S, def, q)
    ? undefined
    : asPerson(S, q)
        .values.filter(
          (v) =>
            !evaluate(S, v.desired) &&
            !["secret", "grudge", "claim"].includes(v.kind) &&
            !outOfTouch(S, v),
        )
        .sort((a, b) => b.importance - a.importance)[0];
export const heardWish = (S: State, q: string, h: Heard) =>
  asPerson(S, q).values.find((v) => v.id === h.wish);

// Wishes that anybody can see fulfilled who stands before what they are about.
const PLAIN: ValueKind[] = [
  "loved",
  "relief",
  "free",
  "lifeline",
  "duty",
  "devotion",
  "founding",
  "calm",
];
// Keeps what the hero has been told up to date, but only with what the hero can know:
// from the talk itself, from changes they made or witnessed, and from what is before their eyes.
export function listen(
  ses: Session,
  def: Definition,
  changes: Change[], // since the last command
  talkingTo: string | null,
) {
  const S = ses.S,
    here = placeOf(S, def.hero);
  ses.heard ??= {};
  const { heard } = ses;
  for (const [q, h] of Object.entries(heard)) {
    const v = heardWish(S, q, h);
    if (!v) continue;
    const last = changes.findLast((c) =>
        c.diff.some((d) => concerns(v.desired, d.key)),
      ),
      witnessed = last && (last.actor === def.hero || last.seen || last.public),
      visible =
        PLAIN.includes(v.kind) &&
        !isVeiled(S, v.about) &&
        placeOf(S, v.about) === here;
    if (witnessed || visible) h.done = evaluate(S, v.desired) === true;
  }
  if (!talkingTo || closed(S, def, talkingTo)) return;
  const wish = confided(S, def, talkingTo),
    old = heard[talkingTo];
  if (wish) heard[talkingTo] = { wish: wish.id, done: false };
  else if (old) {
    const v = heardWish(S, talkingTo, old);
    if (v) old.done = evaluate(S, v.desired) === true;
  }
}
// Empty while a talk goes on and there is nothing new to say.
export function greeting(ses: Session, def: Definition, q: string) {
  const S = ses.S,
    e = asPerson(S, q),
    like = feels(S, q, def.hero),
    say = (reaction: string) => `${nameOf(S, q)}は、${reaction}。`;
  // Nobody greets twice in one talk, but what the hero has just done to them shows.
  if (lingering(ses, q)) {
    const last = ses.history.findLast((h) => h.actor === def.hero),
      deed =
        last && turning(ses, def, q, like >= 0 ? 1 : -1) === last
          ? remembered(ses, def, q)
          : null;
    return deed ? say(deed) : "";
  }
  const mood = say(reaction(ses, def, q));
  if (e.suspects?.who === def.hero && like < 20) {
    const h = def.past.find(
      (x) => x.id === asInfo(S, e.suspects?.info as string).change,
    );
    if (h) return `${mood}「${eventNoun(S, h)}は、おまえのせいだ」`;
  }
  const wish = confided(S, def, q);
  return wish ? mood + wishText(S, def, q, wish) : mood;
}
