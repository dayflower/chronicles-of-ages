// What a promise to see a deed punished sounds like on the way, and what is left of it in the end.
// Words follow the kind of deed and what the culprit is to the hero.

import { wrongOf } from "../core/guilt.ts";
import { alive, asInfo, asPerson, feels, one, prop } from "../core/state.ts";
import { eventNoun, nameOf, tieWord } from "../language/describe.ts";
import type {
  Change,
  ChangeKind,
  Definition,
  PastChange,
  Session,
  State,
} from "../types.ts";

type Past = Pick<Definition, "past">;
type Theme = "death" | "captivity" | "loss" | "seat" | "harm";
const THEMES: Partial<Record<ChangeKind, Theme>> = {
  slay: "death",
  confine: "captivity",
  take: "loss",
  usurp: "seat",
};
interface Wrong {
  deed: PastChange;
  theme: Theme;
  lost: string; // whom or what the deed was done to
}
export function wrongBehind(S: State, def: Past, info: string): Wrong | null {
  const deed = wrongOf(S, def, info)?.deed;
  return deed
    ? {
        deed,
        theme: THEMES[deed.kind] ?? "harm",
        lost: nameOf(S, deed.target),
      }
    : null;
}
// Somebody the hero would find it hard to punish, called by what they are to the hero; null for anybody else.
function dearName(S: State, hero: string, p: string) {
  const word = tieWord(S, p, hero);
  if (!word && feels(S, hero, p) < 45) return null;
  return `${word ? `${word}の` : ""}${nameOf(S, p)}`;
}
const has = (c: Change, key: string) =>
  c.diff.some((d) => d.key === key && d.after);
// The promise the hero was bound by when they did this to a culprit.
export function promiseBehind(ses: Session, def: Definition, c: Change) {
  if (c.actor !== def.hero || !["confine", "slay"].includes(c.kind))
    return null;
  const before = ses.history.slice(0, ses.history.indexOf(c)),
    pledge = before.findLast(
      (h) =>
        h.kind === "pledge" &&
        asInfo(ses.S, h.target as string).by === c.target &&
        !before.some(
          (x) =>
            has(x, `${h.target}.declined`) || has(x, `${h.target}.redressed`),
        ),
    );
  return pledge
    ? { info: pledge.target as string, victim: pledge.person as string }
    : null;
}

// --- On the way ---------------------------------------------------------------
// Why somebody cannot let it rest, in their own words.
export function plea(S: State, def: Past, victim: string, info: string) {
  const w = wrongBehind(S, def, info);
  switch (w?.theme) {
    case "death":
      return `${w.lost}は、もう帰ってこない`;
    case "captivity":
      return w.deed.target === victim
        ? "閉じ込められていた日々は、消えはしない"
        : `${w.lost}を閉じ込めたことを、許せはしない`;
    case "loss":
      return `${w.lost}を失った日のことは、忘れられない`;
    case "seat":
      return `${w.lost}の座を奪われたことは、忘れられない`;
    default:
      return "なかったことには、できない";
  }
}
function promised(w: Wrong, victim: string, culprit: string) {
  return {
    death: `これでようやく、${w.lost}に顔向けができる`,
    captivity:
      w.deed.target === victim
        ? "あの扉の内側がどんなものか、思い知ればいい"
        : `${w.lost}を閉じ込めておいて、平気な顔はさせない`,
    loss: "泣き寝入りをせずに済む。頼んだ",
    seat: `${culprit}が何をしたのか、これで皆が思い知る`,
    harm: "あれでどれだけ苦しんだか。どうか、頼む",
  }[w.theme];
}
function reported(S: State, w: Wrong, victim: string, culprit: string) {
  const dead = !alive(S, culprit);
  if (w.theme === "death")
    return dead
      ? `${w.lost}の墓に、知らせに行ってくる`
      : `${w.lost}は帰ってこない。それでも、これで少しは眠れる`;
  // Nobody asked for a life in return for less than a life.
  if (dead) return "そうか。命まで奪ってほしいとは、言わなかった";
  return {
    captivity: `閉ざされた扉の重さを、これで${nameOf(S, culprit)}も知るだろう`,
    loss:
      one(S, "ownedBy", w.deed.target) === victim
        ? `${w.lost}も手元にある。これで、区切りがつく`
        : `${w.lost}は手元にない。それでも、これで区切りがつく`,
    seat: "これで、胸のつかえが取れた",
    harm: "これで、同じことは起きないだろう",
  }[w.theme];
}
// What follows such an act at once: the answer of whoever was wronged, and how the hero takes it.
export function promiseScene(ses: Session, def: Definition, c: Change) {
  const S = ses.S,
    { hero } = def,
    me = nameOf(S, hero),
    owed = promiseBehind(ses, def, c);
  if (owed) {
    const dear = dearName(S, hero, c.target as string),
      out = !dear
        ? ""
        : c.kind === "slay"
          ? `${me}は、しばらくその場を動けなかった。`
          : `連れて行かれる${dear}の顔を、${me}はまっすぐ見られなかった。`;
    return alive(S, owed.victim)
      ? `${out}あとは、${nameOf(S, owed.victim)}に知らせるだけだ。`
      : out;
  }
  if (!["pledge", "withdraw", "dissuade", "redress"].includes(c.kind))
    return "";
  const info = c.target as string,
    victim = c.person as string,
    by = asInfo(S, info).by as string,
    w = wrongBehind(S, def, info),
    v = nameOf(S, victim),
    dear = dearName(S, hero, by);
  if (!w) return "";
  switch (c.kind) {
    case "pledge":
      return `${v}は深く息をついた。「${promised(w, victim, nameOf(S, by))}」${dear ? `${me}の胸に、${dear}の顔が浮かんだ。` : ""}`;
    case "withdraw":
      return `${v}は目を伏せた。「${
        dear
          ? `やはり、${nameOf(S, by)}をかばうのか`
          : w.theme === "death"
            ? `${w.lost}のことも、そうして忘れられていくのか`
            : "そうか。もう、誰にも頼まない"
      }」`;
    case "dissuade":
      return `${v}は長いあいだ黙っていた。「${
        w.theme === "death"
          ? `裁いたところで、${w.lost}は帰ってこない。それは、わかっている`
          : "恨み続けるのにも、もう疲れた"
      }」`;
    default:
      return `${v}は、しばらく何も言わなかった。「${reported(S, w, victim, by)}」${dear ? `${me}は、返す言葉を見つけられなかった。` : ""}`;
  }
}
// The same acts in the record, with the deed they are about.
export function recordPromise(
  ses: Session,
  def: Definition,
  c: Change,
  text: string,
) {
  const S = ses.S,
    owed = promiseBehind(ses, def, c);
  if (owed)
    return text.replace(
      `${nameOf(S, def.hero)}が`,
      () =>
        `${nameOf(S, def.hero)}が、${nameOf(S, owed.victim)}との約束を果たすため、`,
    );
  if (!["pledge", "withdraw", "dissuade"].includes(c.kind)) return text;
  const w = wrongBehind(S, def, c.target as string),
    by = nameOf(S, asInfo(S, c.target as string).by);
  if (!w) return text;
  const about = `${eventNoun(S, w.deed)}をめぐ`;
  return text
    .replace(`${by}への裁き`, () => `${about}る${by}への裁き`)
    .replace(`${by}を裁く約束`, () => `${about}って${by}を裁く約束`);
}

// --- In the end ---------------------------------------------------------------
interface Outcome {
  info: string;
  victim: string;
  by: string;
  end: "kept" | "untold" | "open" | "withdrawn" | "lapsed";
}
export function outcomes(ses: Session): Outcome[] {
  const S = ses.S;
  return ses.history
    .filter((h) => h.kind === "pledge")
    .map((h) => {
      const info = h.target as string,
        by = asInfo(S, info).by as string,
        punished = !alive(S, by) || Boolean(one(S, "confinedIn", by));
      return {
        info,
        by,
        victim: h.person as string,
        end: prop(S, info, "redressed")
          ? "kept"
          : ses.history.some((x) => x.kind === "withdraw" && x.target === info)
            ? "withdrawn"
            : prop(S, info, "declined")
              ? "lapsed"
              : punished
                ? "untold"
                : "open",
      };
    });
}
// What the hero is left with of each promise.
export function promiseBurden(ses: Session, def: Definition) {
  const S = ses.S,
    me = nameOf(S, def.hero);
  return outcomes(ses).flatMap(({ info, victim, by, end }) => {
    const v = nameOf(S, victim),
      dear = dearName(S, def.hero, by),
      ending = ses.endings.find((e) => e.id === ses.over?.ending);
    switch (end) {
      case "kept":
        // The death of somebody dear is told with them.
        if (dear && alive(S, by))
          return [
            `${v}との約束は守った。だが、${dear}を捕らえた日のことを、${me}は誰にも語らなかった`,
          ];
        return ending?.type === "verdict" &&
          ending.goals[0].reasons[0].info === info
          ? []
          : [`${v}と交わした約束を、${me}は守り通した`];
      case "untold":
        return alive(S, victim)
          ? [
              `${nameOf(S, by)}が裁かれたことを、${me}が自ら${v}に告げる日は来なかった`,
            ]
          : [`約束の行方を知らせる前に、${v}はこの世を去った`];
      case "open":
        return [
          alive(S, victim)
            ? `${v}と交わした約束は、果たされないまま残った`
            : `${v}はこの世を去り、果たされなかった約束だけが残った`,
        ];
      case "withdrawn":
        return [
          dear
            ? `${dear}を裁くことは、${me}にはできなかった。${v}に背を向けた日のことを、折にふれて思い返した`
            : `${v}との約束を取り下げた日のことを、${me}は折にふれて思い返した`,
        ];
      default:
        return [];
    }
  });
}
// What talking somebody out of it, or going back on a promise, left in their own life.
export function promiseTrace(ses: Session, def: Definition, p: string) {
  const S = ses.S,
    out: string[] = [];
  for (const h of ses.history) {
    if (h.person !== p || !["dissuade", "withdraw"].includes(h.kind)) continue;
    const by = asInfo(S, h.target as string).by as string,
      open = asPerson(S, p).values.some(
        (v) => v.kind === "justice" && v.reasons[0].info === h.target,
      );
    if (h.kind === "dissuade")
      out.push(
        alive(S, by)
          ? `${nameOf(S, by)}を許したわけではなかったが、裁きを口にすることは、もうなかった`
          : `${nameOf(S, by)}への恨みを口にすることは、もうなかった`,
      );
    // Lasting anger about it has a line of its own.
    else if (open && feels(S, p, def.hero) > -40)
      out.push(
        "約束を取り下げられてからは、誰かの言葉をあてにすることはなかった",
      );
  }
  return [...new Set(out)];
}
// The guilt that somebody the hero locked up for a promise has to answer for.
export function sentenceOf(ses: Session, def: Definition, p: string) {
  const c = ses.history.findLast((h) => h.kind === "confine" && h.target === p),
    owed = c && promiseBehind(ses, def, c),
    w = owed && wrongBehind(ses.S, def, owed.info);
  if (!w) return null;
  return {
    death: `${w.lost}を死なせた罪`,
    captivity: `${w.lost}を閉じ込めた罪`,
    loss: `${w.lost}を奪った罪`,
    seat: `${w.lost}の座を奪った罪`,
    harm: `${eventNoun(ses.S, w.deed)}を引き起こした罪`,
  }[w.theme];
}
// The door the hero could not stay away from.
export const visited = (ses: Session, def: Definition, p: string) =>
  dearName(ses.S, def.hero, p) !== null;
