// What the hero faces on the road and around a fight, told from who it is and what went before.

import {
  asCreature,
  asPerson,
  asRoute,
  ent,
  feels,
  prop,
  to,
} from "../core/state.ts";
import { nameOf, tieWord, withRole } from "../language/describe.ts";
import type {
  Change,
  Command,
  Definition,
  EncounterPending,
  OfferPending,
  PreparePending,
  Session,
  State,
  Temper,
} from "../types.ts";
import { visits } from "./greeting.ts";

// Returned to the same choice after backing out of the fight.
const backedOut = (c: Command | undefined) =>
  c?.type === "withdraw" || c?.type === "retreat";
// How the hero last got past the beast of a road. Only one beast lives on each.
function gotPast(ses: Session, route: string) {
  for (let i = ses.commands.length - 1; i > 0; i--) {
    const c = ses.commands[i],
      before = ses.commands[i - 1];
    if (
      c.type === "encounter" &&
      ["slip", "feed", "wait", "back"].includes(c.action) &&
      before.type === "move" &&
      before.route === route
    )
      return c.action;
  }
  return null;
}
// Mild beasts first, dangerous ones second.
const MANNER: Record<Temper, [string, string]> = {
  hungry: [
    "荷の中身が気になるのか、そばを離れようとしない。",
    "飢えた目でこちらを見ている。",
  ],
  territorial: [
    "それ以上近づくなと、低い音で脅してくる。",
    "縄張りを譲る気はないようだ。",
  ],
  wary: [
    "逃げ道を探すように、あたりをうかがっている。",
    "間合いを保ち、こちらの出方をうかがっている。",
  ],
};
const manner = (S: State, id: string) => {
  const e = asCreature(S, id);
  return MANNER[e.temper][e.danger >= 2 ? 1 : 0];
};

function beastText(ses: Session, P: EncounterPending) {
  const S = ses.S,
    n = nameOf(S, P.who),
    road = nameOf(S, P.route);
  if (backedOut(ses.commands.at(-1)))
    return `いったん離れたが、${n}はまだ${road}を塞いでいる。${manner(S, P.who)}`;
  const past = gotPast(ses, P.route);
  if (past === "feed")
    return `${road}に、また${n}がいた。前にもらった餌の味を、覚えているようだ。`;
  if (past === "slip")
    return `${road}に、また${n}がいた。前にすり抜けられたせいか、道の真ん中から動かない。`;
  if (past) return `${road}に戻ると、${n}はまだそこにいた。${manner(S, P.who)}`;
  const loot = to(S, "ownedBy", P.who)[0]?.from;
  if (loot)
    return `${road}で${n}が行く手を塞いだ。そのそばに、${nameOf(S, loot)}が転がっている。${manner(S, P.who)}`;
  const { props, span } = asRoute(S, P.route);
  const came = span
    ? `${road}を渡る途中で、向こうから${n}が現れた。`
    : ses.recentRoutes.includes(P.route)
      ? `通い慣れたはずの${road}に、${n}がいた。`
      : props.danger >= 2
        ? `${road}に入ってまもなく、${n}が飛び出してきた。`
        : `${road}で${n}が行く手を塞いだ。`;
  return came + manner(S, P.who);
}
function travellerText(ses: Session, def: Definition, P: EncounterPending) {
  const S = ses.S,
    who = withRole(S, P.who),
    road = nameOf(S, P.route),
    like = feels(S, P.who, def.hero);
  if (like <= -30)
    return `${road}の途中で、${who}と行き合った。目をそらし、道の端へ寄っていく。`;
  if (prop(S, P.who, "ailing"))
    return `${road}の道端に、${who}が座り込んでいた。具合が悪そうだ。`;
  if (like >= (tieWord(S, P.who, def.hero) ? 10 : 40))
    return `${road}の向こうから、${who}が手を振りながらやって来た。`;
  if (visits(ses, P.who) > 0)
    return `${road}の途中で、${who}に呼び止められた。もう知らない仲ではない。`;
  return ses.recentRoutes.includes(P.route)
    ? `${road}で、${who}と道連れになった。`
    : `${road}の途中で、${who}と行き合った。`;
}
export const encounterText = (
  ses: Session,
  def: Definition,
  P: EncounterPending,
) =>
  ent(ses.S, P.who).kind === "creature"
    ? beastText(ses, P)
    : travellerText(ses, def, P);

// The moment before a fight. Leaving is still possible, as the buttons say.
export function prepareText(ses: Session, def: Definition, P: PreparePending) {
  const S = ses.S,
    n = nameOf(S, P.foe),
    e = ent(S, P.foe),
    goal = P.onWin;
  // Only a fight that was really begun teaches anything.
  if (goal.type !== "act" && ses.commands.at(-2)?.type === "retreat")
    return `もう一度、${n}と向き合った。今度は、手の内を少し知っている。`;
  if (e.kind === "creature") {
    // The temper of a beast of the past would tell what drove it here.
    if (e.plight) return `${n}が、ゆっくりと身を起こした。`;
    return {
      hungry: `${n}は、獲物を見る目で間合いを詰めてくる。`,
      territorial: `${n}は体を大きく見せ、少しも引かない。`,
      wary: `${n}は身を沈め、動きを止めた。`,
    }[e.temper];
  }
  const p = asPerson(S, P.foe),
    like = feels(S, P.foe, def.hero);
  if (goal.type === "intercept")
    return `前に立ちはだかると、${n}は足を止めた。どく気がないと見て、身構える。`;
  if (feels(S, def.hero, P.foe) >= 45)
    return `${n}と、こんな形で向き合う日が来るとは思わなかった。`;
  if (like >= 40) return `${n}は、信じられないという顔であなたを見ている。`;
  if (prop(S, P.foe, "ailing"))
    return `${n}は、ふらつく足で立ち上がった。それでも、退くつもりはないようだ。`;
  if (like <= -30) return `${n}は、この時を待っていたように身構えた。`;
  if (["guard", "hunter"].includes(p.role))
    return `${n}は、慣れた身のこなしで構えを取った。`;
  if (p.drives.aggression > 0.5)
    return `${n}は待ちきれないように、先に間合いを詰めてきた。`;
  return p.drives.aggression < 0.3
    ? `${n}は後ずさりしながらも、逃げようとはしない。`
    : `${n}は黙って身構えた。話し合いは、もう終わったらしい。`;
}

const lastDeed = (ses: Session, def: Definition) =>
  ses.history.findLast((h) => h.actor === def.hero);
// What an experience left behind in the hero.
function memoryText(S: State, kind: string, h: Change | undefined) {
  const x = h?.target && ent(S, h.target),
    n = x ? nameOf(S, x.id) : null;
  switch (kind) {
    case "mend":
      if (n && h?.kind === "heal")
        return `${n}が元気を取り戻していくのを見て、確かな手応えを感じた。`;
      if (n && h?.kind === "quell")
        return `${n}が静まっていく。その力の流れを、体が覚えている。`;
      return n
        ? `${n}に触れた手に、まだ感触が残っている。`
        : "直したときの感触が、まだ手に残っている。";
    case "truth":
      return h?.kind === "atone"
        ? "罪を認める声を、最後まで聞き届けた。"
        : h?.kind === "publish"
          ? "真相を明かしたとたん、あたりが静まり返った。あの重さを忘れない。"
          : "真相を告げたときの相手の顔が、目に焼きついている。";
    case "bond":
      return h?.kind === "vow"
        ? "誰にも言わないと誓った。その約束が、背中を支えている。"
        : h?.kind === "reconcile"
          ? "途切れていた縁が、もう一度つながるのを見届けた。"
          : "誰かの力になれた。そのぬくもりが、胸に残っている。";
    case "loss": {
      const dead = h?.diff
        .find((d) => d.key.endsWith(".alive") && d.after === false)
        ?.key.split(".")[0];
      return dead
        ? `${nameOf(S, dead)}を失った痛みが、胸から離れない。`
        : "失った痛みが、胸から離れない。";
    }
    default:
      return x && x.kind === "creature"
        ? `${n}の動きが、まだ目に焼きついている。次は、もっとうまく戦える。`
        : "人と本気で争った。その苦さと引き換えに、覚えたことがある。";
  }
}
// Why somebody gives a present, as far as the hero's last deed explains it.
function thanksFor(h: Change | undefined, p: string) {
  switch (h?.kind) {
    case "heal":
      return h.target === p
        ? "治してもらった礼だと言って"
        : "治してくれた礼だと言って";
    case "give":
      return "もらってばかりではいられないと";
    case "mend":
    case "install":
      return "直してくれた礼だと言って";
    case "unseal":
      return "開けてくれた礼だと言って";
    case "quell":
    case "drive":
    case "soothe":
      return "これで怯えずに暮らせると";
    case "fetch":
      return "連れ帰ってくれた礼だと言って";
    case "reconcile":
    case "assure":
      return "間に立ってくれた礼だと言って";
    case "tell":
    case "publish":
      return "知らせてくれた礼だと言って";
    default:
      return null;
  }
}
export function offerText(ses: Session, def: Definition, P: OfferPending) {
  const S = ses.S,
    h = lastDeed(ses, def);
  if (P.reason === "memory")
    return memoryText(S, P.card?.split(":").at(-1) ?? "", h);
  const why = P.from ? thanksFor(h, P.from) : null;
  return `${nameOf(S, P.from as string)}が${why ? `、${why}` : ""}、${nameOf(S, P.item as string)}を差し出した。`;
}
