// How somebody spent the days after the ending, told from what is true of them rather than from their role alone.

import { concerns, evaluate } from "../core/expr.ts";
import {
  activePhenomenon,
  alive,
  asFacility,
  asInfo,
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
import {
  goalText,
  infoTopic,
  nameOf,
  phrase,
  reasonText,
  tieWord,
  withRole,
} from "../language/describe.ts";
import type {
  ChangeKind,
  Definition,
  MeansType,
  Session,
  State,
  Value,
} from "../types.ts";
import { neverRan } from "./actions.ts";
import { moved, turning } from "./deeds.ts";
import { sentenceOf, visited, wrongBehind } from "./promises.ts";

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
    case "justice":
      return prop(S, v.reasons[0].info as string, "pledged")
        ? `${n}を裁くという${nameOf(S, def.hero)}の約束が果たされる日を待ち続けた`
        : `${n}の罪が償われる日を待ち続けた`;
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
// What going without each need was like.
const WANT: Record<string, string> = {
  breath: "息苦しさが続いた",
  warmth: "凍える夜が続いた",
  coolness: "熱にうなされる夜が続いた",
  water: "渇きが癒えることはなかった",
  food: "飢えをしのぐ日々が続いた",
  light: "目の濁りは晴れなかった",
  sleep: "眠れない夜が続いた",
  memory: "思い出せないことが増えていった",
  name: "名を呼ばれても気づかないことが増えていった",
  footing: "目まいは治まらなかった",
  tuning: "体の軋みは消えなかった",
  brine: "鱗は乾いていく一方だった",
};
// How somebody lived with an ailment that nobody cured, told by its cause.
// `before` is what has been said of them already; null if nothing is left to add.
export function illness(
  ses: Session,
  def: Definition,
  p: string,
  before: string[],
) {
  const S: State = ses.S,
    life = asPerson(S, p).lifeline,
    need = life && !prop(S, life, "working") ? asFacility(S, life).need : null,
    told =
      need !== null &&
      before.some((t) => t.includes(`${NEEDS[need].lack}に耐える`)),
    blight = to(S, "at", placeOf(S, p) ?? "")
      .map((r) => r.from)
      .find((x) => {
        const e = ent(S, x);
        return (
          e.kind === "phenomenon" &&
          e.ails &&
          activePhenomenon(S, x) &&
          ses.seen.includes(x)
        );
      }),
    nurse = ofKind(S, "person").find(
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
    return `${told ? "それでも" : "体の不調は残ったが"}、そばにはいつも${nameOf(S, nurse)}がいた`;
  if (life && need && !told) {
    if (one(S, "staffs", p) === life)
      return before.some((t) => t.includes(KEEPING))
        ? `その間も、${WANT[need]}`
        : `その持ち場は止まったままで、${WANT[need]}`;
    return ses.seen.includes(life)
      ? `${nameOf(S, life)}が止まったままで、${WANT[need]}`
      : `必要なものが手に入らないまま、${WANT[need]}`;
  }
  if (blight) return `${nameOf(S, blight)}に、体を蝕まれ続けた`;
  if (told && !prop(S, p, "illness")) return null;
  if (one(S, "staffs", p) && isFree(S, p))
    return "病を抱えていたが、休もうとはしなかった";
  const far = devoted(ses, def, p);
  return far
    ? `病は癒えず、離れて暮らす${called(S, far, p)}を心配させ続けた`
    : "病は、最後まで癒えなかった";
}

// Somebody free who holds p dear and whose own line does not speak of p already.
function devoted(ses: Session, def: Definition, p: string) {
  const S = ses.S;
  return ofKind(S, "person").find(
    (q) =>
      q !== p &&
      q !== def.hero &&
      ses.seen.includes(q) &&
      isFree(S, q) &&
      !one(S, "accompanies", q) &&
      asPerson(S, q).values.some(
        (v) => ["loved", "free"].includes(v.kind) && v.about === p,
      ) &&
      !afterwards(ses, def, q, false).includes(nameOf(S, p)),
  );
}
const called = (S: State, q: string, p: string) => {
  const word = tieWord(S, q, p);
  return `${word ? `${word}の` : ""}${nameOf(S, q)}`;
};

// How somebody died, as far as the hero knows, and who was left behind.
export function death(ses: Session, def: Definition, p: string) {
  const S = ses.S,
    hero = nameOf(S, def.hero),
    name = withRole(S, p),
    deed = ses.history.findLast((h) =>
      h.diff.some((d) => d.key === `${p}.alive` && !d.after),
    ),
    own = deed?.actor === def.hero,
    lines: string[] = [];
  if (own) lines.push(`${name}は、${hero}の手にかかって命を落とした`);
  else if (deed?.kind === "slay" && (deed.seen || deed.public))
    lines.push(`${name}は、${nameOf(S, deed.actor)}に命を奪われた`);
  else lines.push(`${name}は、この出来事の中で命を落とした`);
  const mourner = devoted(ses, def, p);
  if (mourner) lines.push(`${called(S, mourner, p)}は、その墓に通い続けた`);
  if (tieWord(S, def.hero, p) || feels(S, def.hero, p) >= 45)
    lines.push(
      own
        ? `自らの手で失わせたものの重さを、${hero}は生涯忘れなかった`
        : `${hero}はその名を忘れなかった`,
    );
  return lines;
}
// The life of somebody still locked up at the end.
export function captivity(ses: Session, def: Definition, p: string) {
  const S = ses.S,
    cell = nameOf(S, one(S, "confinedIn", p)),
    waiting = devoted(ses, def, p),
    guilt = sentenceOf(ses, def, p);
  if (guilt)
    return [
      `${cell}で、${guilt}を償う日々を送った`,
      ...(waiting ? [`${called(S, waiting, p)}は、その帰りを待ち続けた`] : []),
      ...(visited(ses, def, p)
        ? [`${nameOf(S, def.hero)}は時折、その扉の前まで足を運んだ`]
        : []),
    ];
  if (waiting)
    return [
      `${cell}に捕らわれたまま、${called(S, waiting, p)}の迎えを待ち続けた`,
    ];
  // Only for the captivity the story began with, and only if the hero found out why.
  const past = ses.history.some((h) => h.kind === "confine" && h.target === p)
      ? undefined
      : def.past.findLast((h) => h.kind === "confine" && h.target === p),
    told =
      past &&
      ofKind(S, "info").some(
        (i) =>
          asInfo(S, i).fact === "motive" &&
          asInfo(S, i).change === past.id &&
          (prop(S, i, "discovered") || prop(S, i, "public")),
      );
  return [
    `${cell}に捕らわれたままその後を過ごした`,
    ...(told
      ? [
          // Whoever acted to hide a deed is only called "oneself" in the reason.
          past.reason.type === "concealment"
            ? `${nameOf(S, past.actor)}が捕らえたのは、${reasonText(S, def, past)}`
            : `捕らわれたのは、${reasonText(S, def, past)}`,
        ]
      : []),
  ];
}

// Deeds that read well as something held against the hero.
const HELD_AGAINST: ChangeKind[] = [
  "slay",
  "publish",
  "appoint",
  "depose",
  "usurp",
  "unseal",
  "seal",
  "break",
  "mend",
  "install",
  "divert",
  "cut",
  "confine",
  "recall",
];
// Without the pressure behind it, a useful deed would hardly be worth a grudge.
const PRESSED: Partial<Record<MeansType, string>> = {
  force: "力ずくで",
  leverage: "秘密を盾に",
};
function resentment(ses: Session, def: Definition, p: string) {
  const S = ses.S,
    hero = nameOf(S, def.hero),
    h = turning(ses, def, p, -1),
    x = h?.target;
  if (h && x) {
    if (moved(h, x, p, false) && one(S, "ownedBy", x) !== p)
      return h.means === "leverage"
        ? `秘密を突きつけられて${nameOf(S, x)}を手放したことを、いつまでも根に持っていた`
        : h.means === "force"
          ? `${hero}に${nameOf(S, x)}を奪われた日のことを、決して許さなかった`
          : `${nameOf(S, x)}を手放したことで、${hero}を恨み続けた`;
    if (h.kind === "confine" && x === p)
      return `自分を捕らえた${hero}を、決して許さなかった`;
    if (h.kind === "withdraw")
      return `一度は約束した${hero}に背を向けられたことを、決して許さなかった`;
    if (HELD_AGAINST.includes(h.kind))
      return `${hero}が${h.kind === "slay" ? "" : (PRESSED[h.means] ?? "")}${phrase(S, def, { ...h, target: x }, "past")}ことを、決して許さなかった`;
    return `${hero}の仕打ちを、決して許さなかった`;
  }
  const blame = asPerson(S, p).suspects;
  if (
    blame?.who === def.hero &&
    !has(S, "knows", p, blame.info) &&
    !prop(S, blame.info, "public") &&
    !prop(S, blame.info, "vowed")
  )
    return `${hero}への疑いを、最後まで解かなかった`;
  return feels(def.initial, p, def.hero) <= -40
    ? `${hero}とは、最後まで打ち解けなかった`
    : `${hero}の名を聞くと、今も顔を背ける`;
}
function fondness(ses: Session, def: Definition, p: string, before: string[]) {
  const S = ses.S,
    hero = nameOf(S, def.hero),
    h = turning(ses, def, p, 1),
    x = h?.target;
  if (sentenceOf(ses, def, p) && one(S, "confinedIn", p))
    return `自分を捕らえた${hero}を、それでも恨まなかった`;
  if (one(S, "confinedIn", p))
    return `${hero}が迎えに来る日を、最後まで信じていた`;
  if (
    h?.kind === "give" &&
    x &&
    one(S, "ownedBy", x) === p &&
    !before.some((t) => t.includes(nameOf(S, x)))
  )
    return `${hero}から受け取った${nameOf(S, x)}を、大切にし続けた`;
  const word = tieWord(S, def.hero, p);
  if (word && word !== "かつての恋人" && !one(S, "accompanies", p))
    return placeOf(S, p) === placeOf(S, def.hero)
      ? `${word}の${hero}と過ごした日々を、何よりも大切にしていた`
      : `${word}の${hero}が顔を見せる日を、いつも心待ちにしていた`;
  return `${hero}の話をするときは、いつも笑っていたという`;
}
// What somebody thought of the hero in the end; null if they had no strong feelings.
export function regard(
  ses: Session,
  def: Definition,
  p: string,
  before: string[], // what has been said of them already
) {
  const v = feels(ses.S, p, def.hero);
  if (v >= 50) return fondness(ses, def, p, before);
  return v <= -40 ? resentment(ses, def, p) : null;
}

// What it meant to somebody that a wish of theirs came true.
function joy(S: State, def: Definition, p: string, v: Value) {
  const x = v.about,
    n = nameOf(S, x);
  switch (v.kind) {
    case "loved":
    case "relief":
      return x === p
        ? "病は癒え、もう床に伏すことはなかった"
        : `${called(S, x, p)}が元気でいることを、誰よりも喜んだ`;
    case "free":
      return x === p
        ? "自由の身になった日のことを、長く忘れなかった"
        : `${called(S, x, p)}が自由の身になった日のことを、幾度も語った`;
    case "lifeline": {
      const need = asFacility(S, x).need;
      return need
        ? `${n}が動き出し、もう${NEEDS[need].lack}に悩まされることはなかった`
        : null;
    }
    case "duty":
    case "devotion":
      return `${n}が再び動き出した日のことを、誇らしげに語った`;
    case "rival":
      return `${n}が動き出し、ようやく胸をなでおろした`;
    case "calm":
      return `${n}が収まり、怯えずに眠れるようになった`;
    case "founding":
      return `${n}が初めて動いた日を、生涯の誇りにした`;
    case "relic":
      return `手元に戻った${n}を、二度と手放さなかった`;
    case "prize":
      return `ようやく手に入れた${n}を、片時も離さなかった`;
    case "home":
      return `故郷の${n}に、再び帰り着くことができた`;
    case "office":
      return `${n}の座に返り咲いた`;
    case "seat":
      return `${n}の座に就いた日のことを、長く誇りにしていた`;
    case "avenge":
      return `${nameOf(S, v.reasons[0].who)}の仇が討たれたことを、墓前に報告した`;
    case "peace":
      return `${n}とのわだかまりは解け、再び言葉を交わすようになった`;
    case "truth":
      return `${infoTopic(S, def, x)}が明らかになり、長く抱えてきた問いに答えを得た`;
    case "justice": {
      const info = v.reasons[0].info as string,
        w = wrongBehind(S, def, info);
      if (prop(S, info, "pledged") && !prop(S, info, "redressed"))
        return `${n}が裁きを受けたことを、ずっと後になって人づてに聞いた`;
      return w?.theme === "death"
        ? `${n}が裁きを受けたことを、${w.lost}の墓前に報告した`
        : `${n}が裁きを受け、ようやく前を向けるようになった`;
    }
    case "reunion":
      return `${n}の無事を知り、もう胸を痛めることはなかった`;
    default:
      return `${goalText(S, def, v, null)}という願いは叶っていた`;
  }
}
// A wish that came true, and what they made of it if they know that it was the hero's doing.
export function fulfilment(
  ses: Session,
  def: Definition,
  p: string,
  v: Value,
  before: string[],
) {
  const S = ses.S,
    hero = nameOf(S, def.hero),
    // Their own release may have been told already.
    text =
      v.kind === "free" &&
      v.about === p &&
      before.some((t) => t.includes("捕らわれていた日々"))
        ? null
        : joy(S, def, p, v),
    deed = ses.history.findLast((h) =>
      h.diff.some((d) => concerns(v.desired, d.key)),
    ),
    aware =
      text !== null &&
      deed?.actor === def.hero &&
      (deed.public || deed.observers?.includes(p)),
    feeling = feels(S, p, def.hero);
  return [
    ...(text ? [text] : []),
    // Strong affection has a line of its own.
    ...(aware && feeling >= 10 && feeling < 50
      ? [`それが${hero}の働きだったことも、忘れなかった`]
      : []),
    ...(aware && feeling <= -15
      ? [`それが${hero}のおかげだとは、認めようとしなかった`]
      : []),
  ];
}
