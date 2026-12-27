// Listening room for the background music and the cues. Reads only the seed in the URL and never touches saves.
import { parseSeed } from "../core/rng.ts";
import { GENERATOR_VERSION } from "../core/version.ts";
import { MEDIA } from "../data/semantics.ts";
import { AmbiencePlayer } from "../presentation/ambience.ts";
import { cue, setCueWorld, unlock } from "../presentation/audio.ts";
import { Bgm } from "../presentation/bgm.ts";
import type { CueName } from "../presentation/cues.ts";
import { h } from "../presentation/dom.ts";
import {
  compose,
  PARTS,
  type Part,
  SCENES,
  type Scene,
} from "../presentation/score.ts";
import { applyTheme } from "../presentation/theme.ts";
import type { Definition } from "../types.ts";
import { requestWorld } from "../worker/client.ts";

type Track = Scene | "title";
const SCENE_NAMES: Record<Track, string> = {
  title: "タイトル",
  explore: "探索",
  battle: "戦闘",
  ending: "エンディング",
};
const PART_NAMES: Record<Part, string> = {
  lead: "主旋律",
  second: "ハモリ",
  chord: "伴奏",
  bass: "ベース",
  drum: "ドラム",
};
const CUES: Record<CueName, string> = {
  tap: "タップ",
  move: "移動",
  change: "変化",
  error: "エラー",
  deal: "手札配り",
  card: "カード使用",
  draw: "ドロー",
  discard: "手札を捨てる",
  shuffle: "切り直し",
  hit: "攻撃",
  hurt: "被弾",
  parry: "受け止め",
  block: "防御",
  heal: "回復",
  energy: "気力",
  bless: "強化",
  curse: "弱体",
  burn: "継続ダメージ",
  drain: "代償",
  win: "勝利",
  lose: "敗北",
};

const app = document.getElementById("app") as HTMLElement;
const levels: Record<Part, number> = {
  lead: 1,
  second: 1,
  chord: 1,
  bass: 1,
  drum: 1,
};
let seed = parseSeed(new URLSearchParams(location.hash.slice(1)).get("w")) ?? 1,
  def: Definition | null = null,
  medium = "", // stands in for the medium of the world when set
  scene: Track = "explore",
  volume = 0.21, // as in the game with untouched settings
  status = "",
  playing = false,
  request: ReturnType<typeof requestWorld> | null = null,
  ctx: AudioContext | null = null,
  master: GainNode | null = null,
  bgm: Bgm | AmbiencePlayer | null = null;

// The loaded world, with another medium when one was chosen for comparison.
const heard = (d: Definition) =>
  medium ? { ...d, frame: { ...d.frame, medium: { id: medium } } } : d;
function begin() {
  if (!ctx || !master) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
  }
  if (!document.hidden) ctx.resume();
  bgm?.end();
  bgm = null;
  if (!playing || !def) return;
  if (scene === "title") {
    bgm = new AmbiencePlayer(ctx, master, seed);
    return;
  }
  bgm = new Bgm(ctx, master, heard(def), scene);
  for (const part of PARTS) bgm.setLevel(part, levels[part]);
}
setInterval(() => {
  if (ctx && bgm) bgm.advance(ctx.currentTime + 0.4);
}, 100);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) ctx?.suspend();
  else ctx?.resume();
});

async function load(next: number) {
  seed = next;
  history.replaceState(null, "", `#w=${seed}`);
  request?.cancel();
  const mine = requestWorld(GENERATOR_VERSION, seed, () => {});
  request = mine;
  status = "世界を生成中…";
  render();
  try {
    const result = await mine.promise;
    if (request !== mine) return;
    if (result.ok) {
      def = result.definition;
      status = "";
      setCueWorld(heard(def));
      applyTheme(def.visual);
      if (playing) begin();
    } else status = "このシードの世界は生成できなかった。前の世界のまま。";
  } catch (e) {
    if (request !== mine) return;
    status = `生成に失敗: ${e instanceof Error ? e.message : e}`;
  }
  render();
}
const step = (by: number) => load((seed + by + 2 ** 32) % 2 ** 32);

const NUMERALS = {
  major: ["I", "IIm", "IIIm", "IV", "V", "VIm"],
  minor: ["Im", "II", "III", "IVm", "V", "VI", "VII"],
};
const REEDS: Partial<Record<OscillatorType, string>> = {
  sine: "笛",
  triangle: "丸い矩形波",
  square: "細い矩形波",
  sawtooth: "鋭い矩形波",
};
function facts(d: Definition) {
  if (scene === "title") return "シードを星空の番号として使う";
  const song = compose(heard(d))[scene],
    names = NUMERALS[song.minor ? "minor" : "major"];
  return [
    `主旋律の音色 ${REEDS[song.reed]}`,
    `${song.minor ? "短調" : "長調"} ${song.beats}拍子`,
    `テンポ ${song.bpm}`,
    `進行 ${song.chords
      .slice(0, 8)
      .map((c) => names[c])
      .join(" ")}`,
  ].join(" / ");
}
const level = (name: string, value: number, set: (v: number) => void) =>
  h(
    "label",
    { class: "level" },
    name,
    h("input", {
      type: "range",
      min: 0,
      max: 1.5,
      step: 0.05,
      value,
      oninput: (e: Event) =>
        set(Number((e.currentTarget as HTMLInputElement).value)),
    }),
  );

function render() {
  const field = h("input", {
    type: "text",
    inputmode: "numeric",
    "aria-label": "世界シード",
    value: seed,
  });
  app.replaceChildren(
    h(
      "main",
      { class: "listen" },
      h("h1", {}, "BGM と効果音の試聴室"),
      h(
        "section",
        {},
        h("h2", {}, "世界"),
        h(
          "form",
          {
            class: "picks",
            onsubmit: (e: Event) => {
              e.preventDefault();
              const n = parseSeed(field.value);
              if (n !== null) load(n);
              else {
                status = "シードは 0〜4294967295 の整数";
                render();
              }
            },
          },
          field,
          h("button", {}, "読み込む"),
          h("button", { type: "button", onclick: () => step(-1) }, "前"),
          h("button", { type: "button", onclick: () => step(1) }, "次"),
          h(
            "button",
            {
              type: "button",
              onclick: () =>
                load(crypto.getRandomValues(new Uint32Array(1))[0]),
            },
            "ランダム",
          ),
        ),
        h("p", { role: "status" }, status || (def?.subtitle ?? "")),
        h(
          "label",
          { class: "level" },
          "Medium の差し替え",
          h(
            "select",
            {
              onchange: (e: Event) => {
                medium = (e.currentTarget as HTMLSelectElement).value;
                if (def) setCueWorld(heard(def));
                if (playing) begin();
                render();
              },
            },
            h(
              "option",
              { value: "", selected: !medium },
              `この世界のまま${def ? `（${def.frame.medium.word}）` : ""}`,
            ),
            MEDIA.map((m) =>
              h("option", { value: m.id, selected: m.id === medium }, m.word),
            ),
          ),
        ),
        def && h("p", { class: "facts" }, facts(def)),
      ),
      h(
        "section",
        {},
        h("h2", {}, "再生"),
        h(
          "div",
          { class: "picks" },
          h(
            "button",
            {
              disabled: !def,
              "aria-pressed": String(playing),
              onclick: () => {
                playing = !playing;
                begin();
                render();
              },
            },
            playing ? "■ 停止" : "▶ 再生",
          ),
          (["title", ...SCENES] as const).map((s) =>
            h(
              "button",
              {
                "aria-pressed": String(s === scene),
                onclick: () => {
                  scene = s;
                  if (s !== "title" && bgm instanceof Bgm) bgm.setScene(s);
                  else begin();
                  render();
                },
              },
              SCENE_NAMES[s],
            ),
          ),
        ),
      ),
      h(
        "section",
        {},
        h("h2", {}, "音量"),
        level("全体", volume, (v) => {
          volume = v;
          if (ctx) master?.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
        }),
        PARTS.map((part) =>
          level(PART_NAMES[part], levels[part], (v) => {
            levels[part] = v;
            if (bgm instanceof Bgm) bgm.setLevel(part, v);
          }),
        ),
      ),
      h(
        "section",
        {},
        h("h2", {}, "効果音"),
        h(
          "div",
          { class: "picks" },
          (Object.entries(CUES) as [CueName, string][]).map(([name, label]) =>
            h(
              "button",
              {
                onclick: () => {
                  unlock();
                  cue(name);
                },
              },
              label,
            ),
          ),
        ),
      ),
    ),
  );
}
load(seed);
