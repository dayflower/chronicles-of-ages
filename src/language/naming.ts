// Names are built from a phonology generated per world and specialised per region.
import type { Rng } from "../core/rng.ts";
import { KANJI } from "../data/semantics.ts";
import type { Gender } from "../types.ts";

type Tone = "soft" | "hard" | "bright";
type Script = "katakana" | "kanji" | "kana" | "number";
export interface Dialect {
  key: string;
  inventory: string[];
  tone: Tone;
}
const ONSETS: Record<Tone, string[]> = {
  soft: [
    "ア",
    "イ",
    "ナ",
    "ミ",
    "ル",
    "レ",
    "ロ",
    "ユ",
    "シ",
    "セ",
    "ラ",
    "リ",
    "マ",
    "ニ",
    "ネ",
    "ノ",
    "フィ",
    "ヨ",
  ],
  hard: [
    "カ",
    "ガ",
    "グ",
    "ド",
    "バ",
    "ザ",
    "ト",
    "ク",
    "ゴ",
    "ダ",
    "ギ",
    "ブ",
    "ケ",
    "ゾ",
    "ヴァ",
  ],
  bright: [
    "エ",
    "ピ",
    "チ",
    "テ",
    "ティ",
    "キ",
    "ソ",
    "ハ",
    "パ",
    "ツ",
    "オ",
    "ウ",
    "ポ",
    "メ",
  ],
};
const CODAS: Record<Tone, string[]> = {
  soft: ["ン", "ル", "ーネ", "ア", "ス", ""],
  hard: ["ック", "ルド", "ム", "ズ", "ト", "ル"],
  bright: ["ット", "ーリ", "カ", "ン", "ピ", ""],
};
// Japanese names follow gender: each has its own sounds, and the shared ones suit anyone.
interface Lexicon {
  own: Record<"male" | "female", string[]>;
  shared: string[];
}
const KANA: Lexicon = {
  own: {
    male: [
      "たけ",
      "げん",
      "そう",
      "しん",
      "こう",
      "りく",
      "いわ",
      "とら",
      "かず",
      "よし",
      "まさ",
      "きよ",
    ],
    female: [
      "あや",
      "いと",
      "うた",
      "かや",
      "こと",
      "さよ",
      "すず",
      "せり",
      "たま",
      "つゆ",
      "ひな",
      "ふき",
      "ほの",
      "まゆ",
      "みを",
      "ゆら",
      "よね",
      "わか",
      "ちか",
      "もえ",
    ],
  },
  shared: [
    "とき",
    "なぎ",
    "はる",
    "しの",
    "そら",
    "あお",
    "ゆき",
    "かぜ",
    "ほし",
    "いろ",
  ],
};
const KANA_END: Record<Gender, string[]> = {
  male: ["た", "すけ", "じ", "と", "ろう", "まる"],
  female: ["", "は", "の", "ね", "り", "み", "え"],
  none: ["", "ね", "は", "ら", "ほ"],
};
const GIVEN: Lexicon = {
  own: {
    male: ["之助", "彦", "丸", "斗", "也", "哉"],
    female: ["子", "江", "乃", "美", "香", "穂"],
  },
  shared: ["葉", "音", "羽", "希", "季", "真"],
};
const suited = (l: Lexicon, g: Gender) =>
  g === "none" ? l.shared : [...l.own[g], ...l.shared];

export const normalizeName = (s: string) =>
  s
    .normalize("NFKC")
    .replace(/[・ー\s]/g, "")
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
function distance(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i): number[] => [
    i,
    ...Array(b.length).fill(0),
  ]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(
        d[i - 1][j] + 1,
        d[i][j - 1] + 1,
        d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
  return d[a.length][b.length];
}

export class Namer {
  rng: Rng;
  tags: string[];
  script: Script;
  tone: Tone;
  length: number;
  used: string[];
  collisions: number;
  inventory: string[];
  constructor(rng: Rng, tags: string[]) {
    this.rng = rng;
    this.tags = tags.filter((t) => KANJI[t]);
    this.script = rng.weighted<Script>(
      ["katakana", "kanji", "kana", "number"],
      (s) => ({ katakana: 5, kanji: 3, kana: 2, number: 1 })[s],
    );
    this.tone = rng.pick(Object.keys(ONSETS) as Tone[]);
    this.length = rng.range(1, 2);
    this.used = [];
    this.collisions = 0;
    this.inventory = rng.sample(ONSETS[this.tone], 10);
  }
  dialect(key: string): Dialect {
    // regional variation keeps most of the shared inventory
    const tone = this.rng.pick(Object.keys(ONSETS) as Tone[]);
    return {
      key,
      inventory: [
        ...this.inventory.slice(0, 7),
        ...this.rng.sample(ONSETS[tone], 5),
      ],
      tone,
    };
  }
  unique(make: (retry: number) => string) {
    for (let i = 0; i < 60; i++) {
      const name = make(i > 20 ? 1 : 0),
        n = normalizeName(name);
      if (
        n.length > 1 &&
        !this.used.some(
          (u) =>
            u === n ||
            (n.length <= 4 && u.length <= 4 && distance(u, n) < 2 && i < 40),
        )
      ) {
        this.used.push(n);
        return name;
      }
      this.collisions++;
    }
    const name = `${make(2)}・${this.used.length}`;
    this.used.push(normalizeName(name));
    return name;
  }
  word(extra = 0, d: Pick<Dialect, "inventory" | "tone"> = this) {
    const r = this.rng;
    let s = "";
    for (let i = 0; i < this.length + extra; i++) s += r.pick(d.inventory);
    s += r.pick(CODAS[d.tone]);
    return s.length < 2 ? s + r.pick(d.inventory) : s;
  }
  root(tags = this.tags) {
    const t = tags.filter((x) => KANJI[x]);
    return this.rng.pick(KANJI[this.rng.pick(t.length ? t : this.tags)]);
  }
  person(d: Dialect, tags: string[], gender: Gender) {
    const r = this.rng;
    return this.unique((x) => {
      if (this.script === "kanji")
        return (
          this.root(r.chance(0.5) ? tags : Object.keys(KANJI)) +
          r.pick(suited(GIVEN, gender))
        );
      if (this.script === "kana")
        return (x ? r.pick(KANA.shared) : "") + this.kana(gender);
      if (this.script === "number")
        return `${this.word(0, d)}${r.range(2, 99)}号`;
      return this.word(x + (this.length === 1 ? 1 : 0), d);
    });
  }
  kana(gender: Gender) {
    const stem = this.rng.pick(suited(KANA, gender));
    // A doubled sound such as "せりり" reads as a slip.
    return (
      stem +
      this.rng.pick(KANA_END[gender].filter((e) => !e || !stem.endsWith(e[0])))
    );
  }
  place(noun: string, d: Dialect, tags: string[]) {
    const r = this.rng;
    return this.unique((x) =>
      this.script === "katakana" && r.chance(0.6)
        ? `${this.word(x, d)}の${noun}`
        : `${this.root(tags)}${r.chance(0.5) || x ? this.root(Object.keys(KANJI)) : ""}の${noun}`,
    );
  }
  group(noun: string, tags: string[]) {
    return this.unique(() =>
      this.script === "katakana"
        ? `${this.word(0)}${noun}`
        : `${this.root(tags)}${this.root()}${noun}`,
    );
  }
  relic(noun: string, tags: string[]) {
    return this.unique(
      (x) =>
        `${this.root(tags)}${x ? this.root(Object.keys(KANJI)) : ""}の${noun}`,
    );
  }
}
