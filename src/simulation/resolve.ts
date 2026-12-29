// How the opening ends: what the hero sets out to do, from what they want and why.

import { besetBy, ent, one } from "../core/state.ts";
import { NEEDS } from "../data/semantics.ts";
import { goalText, nameOf, tieWord } from "../language/describe.ts";
import type { Definition, Session, Value } from "../types.ts";

// Always names the goal in the words used for it elsewhere, so that the player knows what to look for.
export function resolveText(ses: Session, def: Definition, v: Value) {
  const S = ses.S,
    { hero } = def,
    x = nameOf(S, v.about),
    goal = goalText(S, def, v, null),
    reason = v.reasons[0],
    who = reason?.who && ent(S, reason.who),
    close = who && who.kind === "person" ? tieWord(S, who.id, hero) : null;
  switch (v.kind) {
    case "reunion":
      return close
        ? `無事を祈って待つのは、もうやめた。${goal}。そのための旅だ。`
        : `誰も捜さないのなら、自分が行く。${goal}までは、帰らない。`;
    case "peace":
      return close
        ? `このまま他人になってしまいたくはない。${goal}糸口が、きっとどこかにあるはずだ。`
        : `違う、と言うだけでは届かない。${goal}ために、できることを探すつもりだ。`;
    case "truth":
      return close
        ? `あの日、本当は何があったのか。${goal}と、心に決めた。`
        : `知っている者が、どこかにいるはずだ。${goal}まで、尋ね歩くつもりでいる。`;
    case "avenge":
      return `ほかの誰かに任せるつもりはない。${goal}。まずは、居どころを突き止めることだ。`;
    case "loved":
    case "relief":
      return close
        ? `そばで見守るだけでは、何も変わらない。${goal}ために、できることを探しに行く。`
        : `治せる者か、効く薬か。${goal}ためなら、どこへでも行くつもりだ。`;
    case "free":
      return close
        ? `今ごろ、どんな思いでいるだろう。${goal}。考えるのは、それからだ。`
        : `扉の鍵を握る者が、どこかにいる。${goal}には、まずそれを知ることだ。`;
    case "lifeline": {
      const raider = besetBy(S, v.about).find((b) => ses.seen.includes(b)),
        need = reason?.need && NEEDS[reason.need];
      if (raider)
        return `${goal}には、まず${nameOf(S, raider)}をどうにかしなければならない。`;
      return need
        ? `${need.lack}が暮らしを覆う前に、${goal}。待っていても、誰かが直してくれるとは限らない。`
        : `待っていても、誰かが直してくれるとは限らない。${goal}ために、歩き出した。`;
    }
    case "duty":
    case "devotion":
      return `持ち場を預かる者が、背を向けるわけにはいかない。${goal}日まで、できることをするだけだ。`;
    case "founding":
      return who && who.id !== hero && who.kind === "person"
        ? `${nameOf(S, who.id)}のためにも、${goal}。まだ誰も、やり遂げたことのない仕事だ。`
        : `まだ誰も、やり遂げたことのない仕事だ。それでも、${goal}と決めた。`;
    case "office":
      return `まだ、終わったとは思っていない。${goal}。そのためなら、もう一度はじめからでもかまわない。`;
    case "seat":
      if (!one(S, "heldBy", v.about))
        return `空いたままの座を、ただ眺めているつもりはない。${goal}。そのために動く時だ。`;
      return reason?.type === "heir"
        ? `その声に、応える時が来た。${goal}には、今の主と向き合うことになる。`
        : `思っているだけでは、誰も認めてはくれない。${goal}には、今の主と向き合うことになる。`;
    case "prize":
      return reason?.type === "legacy"
        ? `受け取るはずだったものを、あきらめるつもりはない。${goal}には、持ち主と話をつけることだ。`
        : `眺めるだけでは、もう足りない。${goal}には、持ち主と話をつけることだ。`;
    case "relic":
      return `どこへ消えたのか、誰の手にあるのか。${goal}まで、あきらめはしない。`;
    case "home":
      return `遠回りでもかまわない。故郷の${x}へ帰る道を、見つけ出すつもりだ。`;
    default:
      return `${goal}手立てを、探さなければならない。`;
  }
}
