// How somebody spent the days after the ending, told from what is true of them rather than from their role alone.

import { evaluate } from "../core/expr.ts";
import {
  alive,
  asFacility,
  asPerson,
  ent,
  feels,
  has,
  isFree,
  isLost,
  isMissing,
  isVeiled,
  ofKind,
  one,
  placeOf,
  prop,
  to,
} from "../core/state.ts";
import { NEEDS } from "../data/semantics.ts";
import { infoTopic, nameOf, tieWord } from "../language/describe.ts";
import type { Definition, Session, State, Value } from "../types.ts";
import { neverRan } from "./actions.ts";

// What people of a role do when nothing else about them stands out.
const TRADES: Record<string, string> = {
  healer: "訪れる病人を診続けた",
  trader: "その後も商いを続けた",
  scholar: "この地で起きたことを書き残した",
  mender: "傷んだものを直し続けた",
  teacher: "若い者たちに技を教え続けた",
  hunter: "野に出ては、日々の糧を持ち帰った",
  hermit: "人の輪から離れて静かに暮らした",
};

const KEEPING = "再び動く日を信じて手入れを続けた";

// The wishes of somebody that the ending left unfulfilled, as a predicate; null if there is nothing fit to tell.
function longing(ses: Session, def: Definition, p: string, v: Value) {
  const S = ses.S,
    x = v.about,
    n = nameOf(S, x),
    post = one(S, "staffs", p);
  if (v.kind === "reunion")
    return isLost(S, x) ? `帰らぬ${n}を待ち続けた` : null;
  if (v.kind === "truth")
    return prop(S, x, "public") || prop(S, x, "vowed") || has(S, "knows", p, x)
      ? null
      : `${infoTopic(S, def, x)}を知ろうとし続けた`;
  // Nothing may be named that the hero never came across.
  if ((x !== def.hero && !ses.seen.includes(x)) || isVeiled(S, x)) return null;
  switch (v.kind) {
    case "loved":
    case "relief":
    case "free":
      if (x === p) return null;
      if (!alive(S, x)) return `亡き${n}を悼み続けた`;
      if (isMissing(S, x)) return null;
      if (one(S, "confinedIn", x))
        return v.kind === "free" ? `${n}が解き放たれる日を待ち続けた` : null;
      if (!prop(S, x, "ailing")) return null;
      return x !== def.hero && placeOf(S, x) === placeOf(S, p)
        ? `${n}の看病を続けた`
        : `${n}の身を案じ続けた`;
    case "lifeline": {
      if (post === x) return KEEPING;
      const need = asFacility(S, x).need;
      return need && !neverRan(ses, x)
        ? `${n}が止まったあとの${NEEDS[need].lack}に耐える日々を送った`
        : null;
    }
    case "duty":
    case "devotion":
      return post === x ? KEEPING : `${n}が再び動く日を待ち続けた`;
    case "founding":
      return `${n}を動かす夢を追い続けた`;
    case "relic":
      return `手元に戻らない${n}のことを思い続けた`;
    case "prize":
      return `${n}を手に入れることをあきらめなかった`;
    case "home":
      return `故郷の${n}に帰る日を夢見ながら暮らした`;
    case "office":
      return `失った${n}の座を忘れられずにいた`;
    case "seat":
      // The hero in that seat is told of separately.
      return one(S, "heldBy", x) === def.hero
        ? null
        : `${n}の座をあきらめきれずにいた`;
    case "avenge":
      return prop(S, x, "left")
        ? null
        : `${nameOf(S, v.reasons[0].who)}の仇を忘れることはなかった`;
    case "peace":
      return alive(S, x) ? `${n}と和解できないまま過ごした` : null;
    default:
      return null;
  }
}
// What the hero did for somebody with their own hands.
const helped = (ses: Session, def: Definition, p: string, key: string) =>
  ses.history.some(
    (h) =>
      h.actor === def.hero &&
      h.diff.some((d) => d.key.startsWith(key) && !d.after),
  ) && feels(ses.S, p, def.hero) >= 0;

// Somebody close who lives at the same place. Told once for each pair.
const housemate = (ses: Session, def: Definition, p: string) => {
  const S = ses.S;
  return asPerson(S, p)
    .ties.map((t) => t.to)
    .find(
      (q) =>
        p < q &&
        q !== def.hero &&
        ses.seen.includes(q) &&
        isFree(S, q) &&
        !one(S, "accompanies", q) &&
        placeOf(S, q) === placeOf(S, p) &&
        tieWord(S, q, p) !== null &&
        tieWord(S, q, p) !== "かつての恋人" &&
        feels(S, p, q) > 0 &&
        feels(S, q, p) > 0,
    );
};
// The life of somebody free who stayed where they were. `disgraced` has a line of its own about a lost office.
export function afterwards(
  ses: Session,
  def: Definition,
  p: string,
  disgraced: boolean,
) {
  const S = ses.S,
    e = asPerson(S, p),
    post = one(S, "staffs", p),
    place = nameOf(S, placeOf(S, p)),
    where = post ? `${nameOf(S, post)}の持ち場を守りながら、` : `${place}で、`;
  const wish = e.values
    .filter(
      (v) => !(disgraced && v.kind === "office") && !evaluate(S, v.desired),
    )
    .sort((a, b) => b.importance - a.importance)
    .map((v) => longing(ses, def, p, v))
    .find((t) => t !== null);
  if (wish) return where + wish;
  if (helped(ses, def, p, `confinedIn:${p}>`))
    return `${where}捕らわれていた日々を取り戻すように暮らした`;
  if (!prop(S, p, "ailing") && helped(ses, def, p, `${p}.ailing`))
    return `${where}${nameOf(S, def.hero)}に治してもらった体を大切にして暮らした`;
  const mate = housemate(ses, def, p);
  if (mate)
    return `${where}${tieWord(S, mate, p)}の${nameOf(S, mate)}と寄り添って暮らした`;
  const seat = to(S, "heldBy", p)
    .map((r) => r.from)
    .find((o) => ses.seen.includes(o));
  if (seat) return `${where}${nameOf(S, seat)}の務めを果たし続けた`;
  if (post) return `${nameOf(S, post)}の持ち場を守り続けた`;
  const source = to(S, "controlledBy", p)
    .map((r) => r.from)
    .find((x) => ent(S, x).kind === "source" && ses.seen.includes(x));
  if (source) return `${where}${nameOf(S, source)}を見守り続けた`;
  if (TRADES[e.role]) return where + TRADES[e.role];
  const support = e.lifeline;
  if (support && ses.seen.includes(support) && prop(S, support, "working"))
    return `${where}${nameOf(S, support)}に支えられて暮らした`;
  return `${place}で日々を送った`;
}
// How somebody lived with an illness that nobody cured.
export function illness(ses: Session, def: Definition, p: string) {
  const S: State = ses.S;
  const nurse = ofKind(S, "person").find(
    (q) =>
      q !== p &&
      q !== def.hero &&
      ses.seen.includes(q) &&
      isFree(S, q) &&
      !one(S, "accompanies", q) &&
      placeOf(S, q) === placeOf(S, p) &&
      asPerson(S, q).values.some((v) => v.kind === "loved" && v.about === p),
  );
  if (nurse)
    return `体の不調は残ったが、そばにはいつも${nameOf(S, nurse)}がいた`;
  return one(S, "staffs", p) && isFree(S, p)
    ? "体の不調を抱えていたが、休もうとはしなかった"
    : "体の不調は最後まで残った";
}
