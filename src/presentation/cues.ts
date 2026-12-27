// Designs the cues of a world, and picks the ones that a command calls for.
// Pure: this only lists sounds. audio.ts plays them.
import { type Rng, stream } from "../core/rng.ts";
import { type BattleEvent, battleNews } from "../simulation/project.ts";
import type { Battle, Command, Definition, Session, Voice } from "../types.ts";
import { compose, type Score } from "./score.ts";

export const CUE_NAMES = [
  "tap",
  "move",
  "change",
  "error",
  "deal",
  "card",
  "draw",
  "discard",
  "shuffle",
  "hit",
  "hurt",
  "parry",
  "block",
  "heal",
  "energy",
  "bless",
  "curse",
  "burn",
  "drain",
  "win",
  "lose",
] as const;
export type CueName = (typeof CUE_NAMES)[number];
export interface Cue {
  name: CueName;
  at: number; // seconds from now
  weight: number; // 0 to 1, how heavy a blow is
}

// The sound is that of the music: pulse reeds, a triangle for weight, and gritty noise.
export interface Beep {
  kind: "beep";
  at: number;
  hz: number;
  to: number;
  hold: number; // seconds at full level before it dies away
  life: number;
  gain: number;
  body: boolean; // a plain triangle instead of the reed
  sway: boolean;
  // A thin single reed that moves in steps, like the oldest consoles. Otherwise two reeds, slightly apart.
  chip: boolean;
}
export interface Hiss {
  kind: "hiss";
  at: number;
  rate: number; // how fast the noise is read: low is coarse
  to: number;
  hold: number;
  life: number;
  gain: number;
}
export type Sound = Beep | Hiss;

export type CueWorld = Pick<Definition, "version" | "worldSeed"> & {
  audio: Voice;
  frame: { medium: { id: string } };
};
// What tells one world from another: reed, figures, leaps, grain and pace.
export interface Kit {
  root: number;
  base: number; // Hz of the tone that the figures start from
  tones: number[]; // semitones from the base within one octave
  duty: 0.125 | 0.25 | 0.5; // the share of each period that the reed stays high
  leap: number; // semitones
  figure: number[]; // short phrases, as indexes into the tones
  climb: number[];
  grain: number;
  pace: number;
  score: Score;
}
// These five belong to the key of every song and never rub against each other.
const CALM = [0, 3, 5, 7, 10];
export function kitOf(def: CueWorld): Kit {
  const { audio, frame } = def,
    r = stream(def.version, def.worldSeed, "cue", "kit", frame.medium.id);
  // The scale of the world, without the tones that could clash.
  const own = new Set(audio.scale.map((s) => s % 12)),
    tones = CALM.filter((s) => own.has(s));
  for (const s of [0, 7, 3])
    if (tones.length < 3 && !tones.includes(s)) tones.push(s);
  tones.sort((x, y) => x - y);
  // Whole octaves only: moving by any other interval would leave the key.
  let base = audio.root;
  while (base >= 740) base /= 2;
  while (base < 370) base *= 2;
  return {
    root: audio.root,
    base,
    tones,
    duty: r.pick([0.125, 0.25, 0.5] as const),
    leap: r.pick([5, 7, 12]),
    figure: r.pick([
      [0, 1, 2],
      [0, 2, 3],
      [2, 0, 3],
      [0, 2, 1, 3],
      [1, 2, 0, 3],
      [0, 0, 3],
      [3, 2, 4],
    ]),
    climb: r.pick([
      [0, 1, 2, 3, 4],
      [0, 2, 1, 3, 5],
      [0, 2, 4, 5],
      [0, 3, 1, 4, 3, 6],
    ]),
    grain: 0.65 * 2 ** (r.next() * 1.3),
    pace: 0.85 + r.next() * 0.35,
    score: compose(def),
  };
}

const tone = (k: Kit, i: number) =>
  k.base *
  2 ** (Math.floor(i / k.tones.length) + k.tones[i % k.tones.length] / 12);
const beep = (
  at: number,
  hz: number,
  to: number,
  hold: number,
  life: number,
  gain = 1,
  more: Partial<Beep> = {},
): Beep => ({
  kind: "beep",
  at,
  hz,
  to,
  hold,
  life,
  gain,
  body: false,
  sway: false,
  chip: false,
  ...more,
});
const hiss = (
  at: number,
  rate: number,
  to: number,
  life: number,
  gain = 1,
): Hiss => ({ kind: "hiss", at, rate, to, hold: 0.01, life, gain });
const note = (at: number, hz: number, hold: number, life: number, gain = 1) =>
  beep(at, hz, hz, hold, life, gain);
// Quick notes, the last of which rings on.
const run = (k: Kit, steps: number[], gap: number, last: number) =>
  steps.map((d, i) =>
    i === steps.length - 1
      ? { ...note(i * gap, tone(k, d), gap, last), sway: true }
      : note(i * gap, tone(k, d), gap * 0.6, gap * 0.5),
  );
// The first notes of a song, on the reed and with a triangle an octave below.
function quote(k: Kit, song: Score[keyof Score], steps: number, step: number) {
  return song.notes
    .filter((n) => n.part === "lead" && n.step < steps)
    .flatMap((n) => {
      const hz = k.root * 2 ** (n.pitch / 12),
        length = Math.min(n.length, steps - n.step) * step;
      return [
        note(n.step * step, hz, length * 0.6, length * 0.5),
        {
          ...note(n.step * step, hz / 2, length * 0.6, length * 0.4, 0.8),
          body: true,
        },
      ];
    });
}

const body = { body: true };
// Each cue with its level, chosen so that all of them sit well beside each other.
const DESIGN: Record<
  CueName,
  [level: number, sounds: (kit: Kit, weight: number) => Sound[]]
> = {
  // Heard more than any other, so it stays low and brief.
  tap: [
    0.08,
    (k) => {
      const hz = tone(k, 0),
        high = hz * 2 ** (k.leap / 12);
      return [
        beep(0, hz, hz, 0.02, 0.004, 1, { chip: true }),
        beep(0.024, high, high, 0.012, 0.035, 0.8, { chip: true }),
      ];
    },
  ],
  // Two steps, with the first notes of the figure of the world.
  move: [
    0.1,
    (k) =>
      [0, 1].flatMap((i) => [
        hiss(i * 0.15, 0.9 * k.grain, 0.4 * k.grain, 0.07, 1.3),
        note(i * 0.15, tone(k, k.figure[i]) / 2, 0.03, 0.09, 0.8),
      ]),
  ],
  change: [0.125, (k) => run(k, k.figure, 0.085 * k.pace, 0.32)],
  // Two low buzzes, much the same everywhere: this one has to be understood.
  error: [
    0.12,
    (k) => [
      note(0, k.base / 4, 0.05, 0.02),
      note(0.09, k.base / 4, 0.08, 0.05),
    ],
  ],
  deal: [
    0.13,
    (k) => [
      ...[0, 1, 2, 3].map((i) =>
        hiss(i * 0.05, (1.6 + i * 0.35) * k.grain, 2.6 * k.grain, 0.035),
      ),
      note(0.2, tone(k, 0), 0.02, 0.07, 0.6),
    ],
  ],
  card: [0.13, (k) => [hiss(0, 0.8 * k.grain, 2.8 * k.grain, 0.11)]],
  draw: [
    0.13,
    (k) => [0, 0.06].map((at) => hiss(at, 2 * k.grain, 3 * k.grain, 0.04)),
  ],
  // The hand is swept up, falling where dealing rises.
  discard: [
    0.11,
    (k) =>
      [0, 1, 2].map((i) =>
        hiss(i * 0.07, (2.4 - i * 0.4) * k.grain, 1.1 * k.grain, 0.06),
      ),
  ],
  // Two halves riffled into each other, then squared up on the table.
  shuffle: [
    0.12,
    (k) => [
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) =>
        hiss(
          i * 0.05,
          (i % 2 ? 2.4 : 1.7) * k.grain,
          2.8 * k.grain,
          0.03,
          0.7 + i * 0.04,
        ),
      ),
      hiss(0.46, 0.9 * k.grain, 0.5 * k.grain, 0.06, 1.2),
      note(0.46, tone(k, 0) / 2, 0.02, 0.07, 0.6),
    ],
  ],
  hit: [
    0.255,
    (k, w) => [
      hiss(0, 2.6 * k.grain, 0.5 * k.grain, 0.1 + 0.1 * w, 0.8 + 0.4 * w),
      beep(
        0.015,
        k.base * 2 ** (k.leap / 12),
        k.base / 6,
        0.01,
        0.1 + 0.06 * w,
        0.6,
      ),
      beep(0.015, 230 - 40 * w, 48, 0.02, 0.1 + 0.14 * w, 0.8 + w, body),
    ],
  ],
  // Falls in two jolts, as if knocked back twice.
  hurt: [
    0.205,
    (k, w) => [
      beep(0, k.base / 2, k.base / 5, 0.03, 0.09, 0.8),
      beep(0.09, k.base / 2.6, k.base / 9, 0.03, 0.12 + 0.16 * w, 0.8),
      hiss(0, 0.6 * k.grain, 0.15 * k.grain, 0.14 + 0.2 * w, 0.6 + 0.6 * w),
      beep(0, 140 - 20 * w, 42, 0.04, 0.16 + 0.2 * w, 0.9 + 0.8 * w, body),
    ],
  ],
  // A hard edge that rings for a moment.
  parry: [
    0.1,
    (k) => [
      hiss(0, 3.5, 2.5, 0.03, 1.4),
      note(0, k.base * 4, 0.015, 0.03),
      note(0.03, k.base * 4 * 2 ** (k.leap / 12), 0.02, 0.17, 0.8),
    ],
  ],
  block: [
    0.13,
    (k) => [
      hiss(0, 0.4 * k.grain, 1.2 * k.grain, 0.09, 0.8),
      beep(0, k.base / 2, k.base, 0.04, 0.06),
      note(0.09, k.base * 1.5, 0.03, 0.13),
      beep(0, 95, 150, 0.06, 0.09, 1.2, body),
    ],
  ],
  heal: [0.125, (k) => run(k, k.climb, 0.055 * k.pace, 0.26)],
  energy: [
    0.12,
    (k) => [
      beep(0, k.base, k.base * 3, 0.08, 0.05, 0.8),
      note(0.12, k.base * 4, 0.03, 0.14, 0.7),
    ],
  ],
  bless: [
    0.12,
    (k) =>
      [0, 2, 1, 3].map((d, i) =>
        note(i * 0.045, tone(k, d) * 2, 0.03, i === 3 ? 0.2 : 0.02, 0.8),
      ),
  ],
  // Slips down off the key, a little further each time.
  curse: [
    0.12,
    (k) =>
      [0, 1, 2, 3].map((i) => {
        const hz = tone(k, 1) * 2 ** (-i / 4);
        return beep(i * 0.065, hz, hz * 0.9, 0.03, i === 3 ? 0.18 : 0.04);
      }),
  ],
  burn: [
    0.2,
    (k) => [
      ...[0, 0.05, 0.08, 0.15].map((at, i) =>
        hiss(
          at,
          (1.5 - 0.5 * (i % 2)) * k.grain,
          0.5 * k.grain,
          0.05,
          1 - i * 0.12,
        ),
      ),
      beep(0, k.base / 2, k.base / 4, 0.02, 0.16, 0.4),
    ],
  ],
  drain: [
    0.13,
    (k) => [
      beep(0, k.base, k.base / 4, 0.03, 0.24),
      beep(0, k.base / 4, k.base / 10, 0.03, 0.22, 1, body),
    ],
  ],
  // The song of the journey calls out, and comes home.
  win: [
    0.12,
    (k) => {
      const song = k.score.explore,
        steps = song.beats * 4,
        step = 15 / (song.bpm * 1.6),
        home = k.root * 2 ** (song.tonic / 12);
      return [
        ...quote(k, song, steps, step),
        ...[0, 4, 7, 12].map((p, i) => ({
          ...note(steps * step + i * 0.05, home * 2 ** (p / 12), 0.2, 0.8, 0.6),
          sway: i === 3,
        })),
        { ...note(steps * step, home / 2, 0.25, 0.8, 1.2), body: true },
      ];
    },
  ],
  // The song of the battle breaks off and sinks.
  lose: [
    0.13,
    (k) => {
      const song = k.score.battle,
        step = 15 / (song.bpm * 0.75),
        home = k.root * 2 ** (song.tonic / 12);
      return [
        ...quote(k, song, 8, step),
        ...[7, 3, 0].flatMap((p, i) => {
          const at = (8 + i * 3) * step,
            hz = (home / 2) * 2 ** (p / 12),
            life = i === 2 ? 0.9 : 0.15;
          return [
            { ...note(at, hz, 0.14, life), sway: i === 2 },
            { ...note(at, Math.max(55, hz / 2), 0.14, life, 1.2), body: true },
          ];
        }),
      ];
    },
  ],
};
export function design(kit: Kit, name: CueName, weight = 0.5): Sound[] {
  const [level, sounds] = DESIGN[name];
  return sounds(kit, Math.min(1, Math.max(0, weight))).map((s) => ({
    ...s,
    gain: s.gain * level,
  }));
}

// Slightly different each time, so that repeated cues do not sound like a machine.
export function vary(sounds: Sound[], r: Rng): Sound[] {
  const pitch = 2 ** ((r.next() - 0.5) / 60),
    grit = 2 ** ((r.next() - 0.5) / 3),
    gain = 0.92 + r.next() * 0.16;
  return sounds.map((s) =>
    s.kind === "beep"
      ? { ...s, hz: s.hz * pitch, to: s.to * pitch, gain: s.gain * gain }
      : { ...s, rate: s.rate * grit, to: s.to * grit, gain: s.gain * gain },
  );
}

// One step of what a battle command did. Its cues and its picture share the moment.
export interface Beat {
  at: number; // seconds from the command
  cues: Omit<Cue, "at">[];
  event: BattleEvent | null;
}
export interface Scene {
  beats: Beat[];
  // When the new state may be drawn. Until then the old one stays, so that nothing is given away early.
  turn: number;
  call: { at: number; text: string } | null; // the enemy announces its move
  fall: number | null; // when the loser goes down
  gather: number; // when the hand closes the gap of the card played, and takes in what was drawn
  reshuffle: Reshuffle | null;
}
// The draw pile ran out, and the discard pile became the new one.
export interface Reshuffle {
  at: number;
  cards: number; // how many went back
  left: number; // what the draw pile shows until then
  early: string[]; // cards of the new hand that came from the old draw pile
}
// The cards are dealt once the two have come on.
export const OPENING = 0.35;
export const GATHER = 0.2; // how long the hand takes to close up
export const SHUFFLE = 0.55; // from the first card leaving the discard pile to the last one landing
export const DISCARD = 0.45; // for the whole hand, however many cards are left
export const DEAL = { card: 0.24, gap: 0.05 }; // one card, and the time between two
const MOST = 8;
// Nothing but shuffling moves the random stream of a battle, so no mark in the state is needed.
function reshuffled(before: Battle, after: Battle, ending: boolean) {
  if (after.outcome || before.rng === after.rng) return null;
  return {
    cards: before.discard.length + (ending ? before.hand.length : 0),
    left: ending ? 0 : before.draw.length,
    early: ending ? before.draw.filter((id) => after.hand.includes(id)) : [],
  };
}
export function sceneOf(
  def: Pick<Definition, "statuses">,
  before: Battle,
  after: Battle,
  cmd: Command,
): Scene {
  const ending = cmd.type === "endTurn",
    beats: Beat[] = [];
  let t = ending ? 0.1 : 0,
    turn = 0,
    turned = false,
    call: Scene["call"] = null;
  const pass = () => {
    turned = true;
    turn = Math.max(
      t + (beats.length ? 0.25 : 0.15),
      before.hand.length ? DISCARD : 0,
    );
    t = turn + 0.2;
  };
  for (const e of battleNews(def, before, after).slice(0, MOST)) {
    // The enemy acts first; whatever the hero does comes with the next turn.
    if (ending && !turned && e.side === "hero" && !after.outcome) pass();
    if (ending && !call && e.side === "foe" && e.op !== "burn") {
      call = { at: t, text: e.label };
      t += 0.45;
    }
    beats.push({ at: t, cues: soundsOf(e, after), event: e });
    t += ending ? 0.25 : e.op === "use" ? 0.26 : 0.16;
  }
  if (ending && !turned && !after.outcome) pass();
  // The last effect is seen through before the hand moves.
  const last = beats.at(-1)?.at ?? 0,
    mixed = reshuffled(before, after, ending);
  let gather = last + 0.4,
    reshuffle: Reshuffle | null = null;
  if (mixed) {
    const n = mixed.early.length,
      at = ending
        ? turn + (n ? DEAL.card + (n - 1) * DEAL.gap : 0.1)
        : last + 0.2;
    reshuffle = { ...mixed, at };
    if (!ending) gather = at + SHUFFLE;
  }
  // Drawing leaves no line in the log. The card itself has left the hand.
  if (
    cmd.type === "play" &&
    beats.length < MOST &&
    after.hand.length >= before.hand.length
  )
    beats.push({
      at: gather + GATHER,
      cues: [{ name: "draw", weight: 0.5 }],
      event: null,
    });
  let fall: number | null = null;
  if (after.outcome) {
    fall = t + 0.1;
    turn = fall + 0.7;
    // The loser goes down in silence. The cue comes with the dialog that tells the outcome.
    beats.push({
      at: turn,
      cues: [{ name: after.outcome === "won" ? "win" : "lose", weight: 0.5 }],
      event: null,
    });
  } else if (ending && (!reshuffle || reshuffle.early.length))
    beats.push({
      at: turn,
      cues: [{ name: "deal", weight: 0.5 }],
      event: null,
    });
  if (ending && before.hand.length)
    beats.push({
      at: 0,
      cues: [{ name: "discard", weight: 0.5 }],
      event: null,
    });
  if (reshuffle) {
    beats.push({
      at: reshuffle.at,
      cues: [{ name: "shuffle", weight: 0.5 }],
      event: null,
    });
    if (ending)
      beats.push({
        at: reshuffle.at + SHUFFLE,
        cues: [{ name: reshuffle.early.length ? "draw" : "deal", weight: 0.5 }],
        event: null,
      });
  }
  beats.sort((a, b) => a.at - b.at);
  return { beats, turn, call, fall, gather, reshuffle };
}
function soundsOf(e: BattleEvent, after: Battle): Beat["cues"] {
  const one = (name: CueName) => [{ name, weight: 0.5 }];
  if (e.op === "damage") {
    const cues: Beat["cues"] = [];
    // A third of all health in one blow is as heavy as it gets.
    if (e.n)
      cues.push({
        name: e.target === "hero" ? "hurt" : "hit",
        weight: (e.n / after[e.target].max) * 3,
      });
    if (e.blocked) cues.push(...one("parry"));
    return cues;
  }
  if (e.op === "use") return one("card");
  if (e.op === "status") return one(e.target === e.side ? "bless" : "curse");
  if (e.op === "lose") return one("drain");
  return e.op === "draw" ? [] : one(e.op);
}
export const cuesOfScene = (s: Scene): Cue[] =>
  s.beats.flatMap((b) => b.cues.map((c) => ({ ...c, at: b.at })));
// What a command that went through should sound like.
export function cuesOf(
  def: Pick<Definition, "statuses">,
  before: Pick<Session, "battle">,
  after: Pick<Session, "battle">,
  cmd: Command,
  changed: boolean,
): Cue[] {
  const one = (name: CueName): Cue[] => [{ name, at: 0, weight: 0.5 }];
  if (cmd.type === "move") return one("move");
  if (after.battle && (!before.battle || cmd.type === "retry"))
    return [{ name: "deal", at: OPENING, weight: 0.5 }];
  if (
    before.battle &&
    after.battle &&
    (cmd.type === "play" || cmd.type === "endTurn")
  )
    return cuesOfScene(sceneOf(def, before.battle, after.battle, cmd));
  return one(changed ? "change" : "tap");
}
