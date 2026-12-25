// Designs the cues of a world: what its things are made of, and which sounds a command calls for.
// Pure: this only lists layers of sound. audio.ts plays them.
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

export interface Tone {
  kind: "tone";
  at: number;
  hz: number;
  from: number; // the pitch slides from here to hz
  slide: number; // seconds
  wave: OscillatorType;
  fm: [ratio: number, index: number]; // the index dies away with the tone
  attack: number;
  life: number;
  gain: number;
}
export interface Noise {
  kind: "noise";
  at: number;
  hz: number;
  to: number;
  q: number;
  attack: number;
  life: number;
  gain: number;
}
export type Layer = Tone | Noise;

interface Material {
  partials: [ratio: number, level: number, life: number][];
  wave: OscillatorType;
  fm: [ratio: number, index: number];
  attack: number;
  life: number; // seconds
  bend: number; // semitones above the pitch where a tone begins
  strike: [hz: number, q: number, level: number, life: number];
  // Underfoot: noise from one pitch to another, in so many grains.
  ground: [hz: number, to: number, q: number, life: number, grains: number];
  room: [length: number, wet: number]; // seconds until the reverb is gone, and its level
  shift: number; // semitones
}
// Keyed by the ID of the medium. The seed bends these further.
export const MATERIALS: Record<string, Material> = {
  // Glass.
  ice: {
    partials: [
      [1, 1, 1],
      [2.76, 0.5, 0.6],
      [5.4, 0.25, 0.3],
    ],
    wave: "sine",
    fm: [1, 0],
    attack: 0.002,
    life: 0.65,
    bend: 0,
    strike: [7500, 1, 0.25, 0.02],
    ground: [4200, 2600, 2, 0.05, 3],
    room: [0.5, 0.18],
    shift: 12,
  },
  // Falling drops.
  sea: {
    partials: [
      [1, 1, 1],
      [2, 0.2, 0.5],
    ],
    wave: "sine",
    fm: [1, 0],
    attack: 0.006,
    life: 0.3,
    bend: -9,
    strike: [1500, 2, 0.12, 0.04],
    ground: [600, 1700, 2, 0.16, 2],
    room: [0.45, 0.16],
    shift: 5,
  },
  // Breath through a pipe.
  sky: {
    partials: [
      [1, 1, 1],
      [2, 0.3, 0.7],
      [3, 0.12, 0.5],
    ],
    wave: "sine",
    fm: [1, 0],
    attack: 0.03,
    life: 0.42,
    bend: -1,
    strike: [2600, 3, 0.5, 0.16],
    ground: [900, 2400, 1.2, 0.22, 1],
    room: [0.6, 0.18],
    shift: 12,
  },
  // Plucked gut over sand.
  desert: {
    partials: [
      [1, 1, 1],
      [2, 0.45, 0.6],
      [3, 0.35, 0.4],
    ],
    wave: "triangle",
    fm: [1, 2.2],
    attack: 0.002,
    life: 0.3,
    bend: 0.6,
    strike: [3000, 1, 0.3, 0.015],
    ground: [6500, 4200, 0.7, 0.14, 2],
    room: [0.15, 0.1],
    shift: 0,
  },
  // Wooden bars.
  forest: {
    partials: [
      [1, 1, 1],
      [3.93, 0.4, 0.3],
      [9.2, 0.12, 0.12],
    ],
    wave: "sine",
    fm: [1, 0],
    attack: 0.002,
    life: 0.26,
    bend: 0,
    strike: [1700, 1.5, 0.4, 0.02],
    ground: [3200, 2200, 1, 0.045, 5],
    room: [0.2, 0.1],
    shift: 0,
  },
  // Stone, answered from far inside.
  cavern: {
    partials: [
      [1, 1, 1],
      [2.41, 0.5, 0.4],
      [4.1, 0.2, 0.2],
    ],
    wave: "triangle",
    fm: [1, 0],
    attack: 0.002,
    life: 0.2,
    bend: 1.5,
    strike: [950, 2, 0.7, 0.04],
    ground: [700, 450, 2, 0.06, 2],
    room: [0.95, 0.28],
    shift: -5,
  },
  // Nothing solid: tones that swell and hang.
  void: {
    partials: [
      [1, 1, 1],
      [1.007, 0.8, 1],
    ],
    wave: "sine",
    fm: [1.41, 1.6],
    attack: 0.045,
    life: 0.8,
    bend: 0,
    strike: [500, 1, 0.1, 0.1],
    ground: [260, 160, 3, 0.3, 1],
    room: [1, 0.24],
    shift: 0,
  },
  // Bubbles.
  marsh: {
    partials: [
      [1, 1, 1],
      [1.5, 0.35, 0.6],
    ],
    wave: "sine",
    fm: [0.5, 0.8],
    attack: 0.004,
    life: 0.16,
    bend: -14,
    strike: [600, 4, 0.5, 0.06],
    ground: [350, 1000, 4, 0.11, 2],
    room: [0.25, 0.1],
    shift: -5,
  },
  // A small music box among papers.
  archive: {
    partials: [
      [1, 1, 1],
      [4, 0.4, 0.35],
      [6.8, 0.15, 0.2],
    ],
    wave: "triangle",
    fm: [1, 0],
    attack: 0.002,
    life: 0.42,
    bend: 0,
    strike: [4800, 0.7, 0.45, 0.05],
    ground: [2600, 5200, 0.8, 0.09, 2],
    room: [0.18, 0.12],
    shift: 7,
  },
  // Skin and bone.
  beast: {
    partials: [
      [1, 1, 1],
      [1.59, 0.6, 0.6],
      [2.14, 0.4, 0.4],
    ],
    wave: "triangle",
    fm: [1, 0],
    attack: 0.002,
    life: 0.2,
    bend: 9,
    strike: [480, 1, 0.9, 0.05],
    ground: [420, 220, 1, 0.09, 2],
    room: [0.15, 0.08],
    shift: -12,
  },
  // Cracked bells.
  ruin: {
    partials: [
      [0.5, 0.4, 1.2],
      [1, 1, 1],
      [1.19, 0.45, 0.8],
      [2.74, 0.35, 0.4],
    ],
    wave: "sine",
    fm: [1, 0],
    attack: 0.003,
    life: 0.7,
    bend: 0,
    strike: [2100, 3, 0.35, 0.03],
    ground: [1500, 800, 1, 0.07, 3],
    room: [0.7, 0.2],
    shift: 0,
  },
  // Soft keys that never quite settle.
  dream: {
    partials: [
      [1, 1, 1],
      [2.01, 0.3, 0.8],
    ],
    wave: "sine",
    fm: [2, 1.3],
    attack: 0.014,
    life: 0.6,
    bend: 0.7,
    strike: [3000, 1, 0.05, 0.03],
    ground: [1200, 2000, 5, 0.18, 2],
    room: [0.75, 0.2],
    shift: 5,
  },
};

export type CueWorld = Pick<Definition, "version" | "worldSeed"> & {
  audio: Voice;
  frame: { medium: { id: string } };
};
export interface Kit {
  material: Material;
  base: number; // Hz of the lowest tone
  root: number;
  tones: number[]; // semitones from the base within one octave
  step: number[]; // short figures, as indexes into the tones
  news: number[];
  hardness: number;
  score: Score;
}
// These five belong to the key of every song and never rub against each other.
const CALM = [0, 3, 5, 7, 10];
export function kitOf(def: CueWorld): Kit {
  const r = stream(def.version, def.worldSeed, "cue", "kit"),
    m = MATERIALS[def.frame.medium.id],
    { audio } = def,
    about = (x: number, by: number) => x * by ** (r.next() * 2 - 1);
  // The scale of the world, without the tones that could clash.
  const own = new Set(audio.scale.map((s) => s % 12));
  const tones = CALM.filter((s) => own.has(s));
  for (const s of [0, 7, 3])
    if (tones.length < 3 && !tones.includes(s)) tones.push(s);
  tones.sort((a, b) => a - b);
  // Overtones move, the ground tone stays in tune.
  const partials = m.partials.map(
    ([ratio, level, life]): (typeof m.partials)[0] => [
      ratio === 1 || Number.isInteger(ratio) ? ratio : about(ratio, 1.09),
      ratio === 1 ? level : about(level, 1.8),
      life,
    ],
  );
  const wave = r.chance(0.35) ? audio.wave : m.wave,
    life = about(m.life, 1.25) * (0.75 + audio.release);
  let base = audio.root;
  while (base >= 392) base /= 2;
  while (base < 196) base *= 2;
  return {
    material: {
      ...m,
      partials,
      wave,
      life,
      fm: [m.fm[0], about(m.fm[1], 1.5)],
      attack: m.attack + audio.attack * 0.2,
      strike: [
        about(m.strike[0], 1.4),
        m.strike[1],
        about(m.strike[2], 1.5),
        m.strike[3],
      ],
      ground: [
        about(m.ground[0], 1.3),
        about(m.ground[1], 1.3),
        m.ground[2],
        about(m.ground[3], 1.3),
        Math.max(1, m.ground[4] + r.range(-1, 1)),
      ],
      room: [about(m.room[0], 1.25), about(m.room[1], 1.3)],
    },
    // Whole octaves and the shift of the material: moving by any other interval would leave the key.
    base: base * 2 ** (Math.round(m.shift / 12) + (r.chance(0.25) ? 1 : 0)),
    root: audio.root,
    tones,
    step: r.pick([
      [0, 1],
      [0, 2],
      [2, 0],
      [1, 2],
      [0, 1, 3],
      [2, 1],
    ]),
    news: r.pick([
      [0, 1, 2],
      [0, 2, 3],
      [2, 1, 3],
      [0, 2, 1, 3],
      [1, 0, 3],
      [3, 2, 4],
    ]),
    hardness: about(1, 1.5),
    score: compose(def),
  };
}

const up = (kit: Kit, i: number) => {
  const n = kit.tones.length;
  return (
    kit.base * 2 ** (Math.floor(i / n) + kit.tones[((i % n) + n) % n] / 12)
  );
};
// One stroke on the material of the world.
function stroke(
  kit: Kit,
  at: number,
  hz: number,
  gain: number,
  length = 1,
  strike = 1,
): Layer[] {
  const { material: m, hardness } = kit,
    sum = m.partials.reduce((n, p) => n + p[1], 0),
    // Rich waves are louder at the same peak.
    loud = { sine: 1, triangle: 1, square: 0.6, sawtooth: 0.8, custom: 1 }[
      m.wave
    ];
  const out: Layer[] = m.partials.map(([ratio, level, life]) => ({
    kind: "tone",
    at,
    hz: hz * ratio,
    from: hz * ratio * 2 ** (m.bend / 12),
    slide: 0.05,
    // Only the ground tone has a colour; the others would turn harsh.
    wave: ratio === 1 ? m.wave : "sine",
    fm: m.fm,
    attack: m.attack,
    life: m.life * life * length,
    gain: (gain * loud * level) / sum,
  }));
  const [n, q, level, life] = m.strike;
  if (strike)
    out.push({
      kind: "noise",
      at,
      hz: n,
      to: n,
      q,
      attack: 0.001,
      life,
      gain: gain * level * hardness * strike,
    });
  return out;
}
const sweep = (
  at: number,
  hz: number,
  to: number,
  life: number,
  gain: number,
  q = 1,
  attack = 0.005,
): Noise => ({ kind: "noise", at, hz, to, q, attack, life, gain });
const glide = (
  at: number,
  from: number,
  hz: number,
  life: number,
  gain: number,
  wave: OscillatorType = "sine",
): Tone => ({
  kind: "tone",
  at,
  hz,
  from,
  slide: life * 0.7,
  wave,
  fm: [1, 0],
  attack: 0.004,
  life,
  gain,
});
function ground(kit: Kit, at: number, gain: number): Noise[] {
  const [hz, to, q, life, grains] = kit.material.ground;
  return Array.from({ length: grains }, (_, i) =>
    sweep(
      at + i * life * 0.6,
      hz * (1 + 0.13 * (i % 2)),
      to,
      life,
      gain * 0.85 ** i,
      q,
    ),
  );
}

// Worlds of high tones have light bodies.
const bulk = (kit: Kit) =>
  Math.min(1.7, Math.max(0.75, (kit.base / 260) ** 0.6));

const DESIGN: Record<CueName, (kit: Kit, weight: number) => Layer[]> = {
  tap: (k) => stroke(k, 0, up(k, k.step[0]), 0.13, 0.4, 0.7),
  move: (k) => [
    ...ground(k, 0, 0.2),
    ...ground(k, 0.2, 0.16),
    ...k.step.flatMap((d, i) =>
      stroke(k, 0.06 + i * 0.13, up(k, d), 0.11, 0.7, 0.4),
    ),
  ],
  change: (k) =>
    k.news.flatMap((d, i) =>
      stroke(k, i * 0.1, up(k, d), 0.17, i === k.news.length - 1 ? 1.4 : 0.8),
    ),
  // Dull and the same in spirit everywhere: this one has to be understood.
  error: (k) =>
    [0, 0.11].flatMap((at) => [
      glide(at, k.base * 0.55, k.base * 0.5, 0.09, 0.2, "triangle"),
      sweep(at, 400, 250, 0.05, 0.12),
    ]),
  deal: (k) =>
    [0, 1, 2, 3].flatMap((i) => [
      sweep(i * 0.055, 2400 + i * 350, 4200, 0.055, 0.26, 1.2),
      ...(i === 3 ? stroke(k, 0.19, up(k, k.step[0]), 0.09, 0.6, 0.4) : []),
    ]),
  card: (k) => {
    const from = Math.min(3200, Math.max(700, k.material.ground[0]));
    return [
      sweep(0, from, from * 2.4, 0.13, 0.32, 1, 0.03),
      ...stroke(k, 0.04, up(k, k.step[0]), 0.05, 0.4, 0.5),
    ];
  },
  draw: () => [0, 0.06].map((at) => sweep(at, 3000, 4600, 0.06, 0.32, 1.2)),
  // The blade through the air, then what it meets.
  hit: (k, w) => {
    const edge = Math.min(8000, Math.max(1200, k.material.strike[0] * 1.8)),
      size = bulk(k);
    return [
      sweep(0, edge, edge / 5, 0.1 + 0.08 * w, 0.2 + 0.1 * w, 0.9),
      ...ground(k, 0.03, 0.24 + 0.1 * w),
      glide(
        0.03,
        240 * size,
        70 * size,
        0.1 + 0.12 * w,
        0.08 + 0.14 * w,
        "triangle",
      ),
      ...stroke(k, 0.03, up(k, 0), 0.24 + 0.08 * w, 0.7, 1.2),
    ];
  },
  hurt: (k, w) => {
    const size = bulk(k);
    return [
      glide(
        0,
        170 * size,
        60 * size,
        0.18 + 0.2 * w,
        0.16 + 0.14 * w,
        "triangle",
      ),
      sweep(0, 900 * size, 260 * size, 0.13 + 0.12 * w, 0.22 + 0.12 * w, 0.7),
      ...ground(k, 0.02, 0.3),
      ...stroke(k, 0.02, up(k, 0) / 2, 0.32, 0.9, 1),
    ];
  },
  parry: (k) => [
    sweep(0, 3800, 3000, 0.04, 0.3, 2),
    ...stroke(k, 0, up(k, 0) * 2, 0.17, 0.6, 1.5),
    ...[3.47, 5.13].map((ratio, i) =>
      glide(
        0,
        393 * ratio * k.hardness ** 0.3,
        390 * ratio * k.hardness ** 0.3,
        0.2 - i * 0.06,
        0.04,
      ),
    ),
  ],
  block: (k) => [
    sweep(0, 350, 1100, 0.16, 0.2, 1.4, 0.05),
    ...stroke(k, 0.03, up(k, 0), 0.13, 0.5),
    ...stroke(k, 0.09, up(k, 0) * 1.5, 0.13, 0.7),
  ],
  heal: (k) =>
    [0, 1, 2, 4].flatMap((d, i) =>
      stroke(k, i * 0.075, up(k, d + k.tones.length), 0.11, 1.1, 0.1),
    ),
  energy: (k) => [
    glide(0, up(k, 0), up(k, 0) * 4, 0.2, 0.12, "triangle"),
    ...stroke(k, 0.15, up(k, 0) * 4, 0.07, 0.6, 0.3),
  ],
  bless: (k) =>
    [0, 1, 0, 1, 2].flatMap((d, i) =>
      stroke(k, i * 0.05, up(k, d + k.tones.length), 0.09, 0.6, 0.2),
    ),
  // Two tones a hair apart sink together and beat against each other.
  curse: (k) =>
    [1, 1.045].flatMap((d) => [
      glide(0, up(k, 2) * d, up(k, 0) * 0.5 * d, 0.38, 0.07, "sawtooth"),
      ...stroke(k, 0.12, up(k, 0) * 0.5 * d, 0.11, 1, 0.2),
    ]),
  burn: (k) =>
    [0, 0.035, 0.09, 0.12, 0.19].flatMap((at, i) => {
      const hz =
        Math.min(4500, Math.max(900, k.material.strike[0])) *
        (0.7 + ((i * 7) % 5) * 0.16);
      return [
        sweep(at, hz, hz / 2, 0.05, 0.62 - i * 0.06, 1.6, 0.001),
        ...(i % 2 ? [] : stroke(k, at, up(k, 2 - i / 2), 0.06, 0.3, 0)),
      ];
    }),
  drain: (k) => [
    glide(0, up(k, 1), up(k, 0) * 0.4, 0.3, 0.12, "triangle"),
    ...stroke(k, 0.1, up(k, 0) / 2, 0.14, 0.8, 0.6),
  ],
  // The song of the journey calls out, and comes home.
  win: (k) => {
    const { bpm, beats, notes, tonic } = k.score.explore,
      step = 15 / (bpm * 1.6),
      end = beats * 4 * step,
      at = (pitch: number) => k.root * 2 ** (pitch / 12);
    return [
      ...notes
        .filter((n) => n.part === "lead" && n.step < beats * 4)
        .flatMap((n) => stroke(k, n.step * step, at(n.pitch), 0.2, 1)),
      ...[0, 4, 7, 12].flatMap((p, i) =>
        stroke(k, end + i * 0.05, at(tonic + p), 0.13, 2.2),
      ),
    ];
  },
  // The song of the battle breaks off and sinks.
  lose: (k) => {
    const { bpm, notes, tonic } = k.score.battle,
      step = 15 / (bpm * 0.75),
      at = (pitch: number) => k.root * 2 ** (pitch / 12);
    return [
      ...notes
        .filter((n) => n.part === "lead" && n.step < 8)
        .flatMap((n) => stroke(k, n.step * step, at(n.pitch), 0.17, 1.1, 0.4)),
      ...[7, 3, 0].flatMap((p, i) =>
        stroke(k, (8 + i * 3) * step, at(tonic + p - 12), 0.19, 1.6, 0.3),
      ),
      glide(14 * step, 110, 50, 0.7, 0.25, "triangle"),
    ];
  },
};
export const design = (kit: Kit, name: CueName, weight = 0.5) =>
  DESIGN[name](kit, Math.min(1, Math.max(0, weight)));

// Slightly different each time, so that repeated cues do not sound like a machine.
export function vary(layers: Layer[], r: Rng): Layer[] {
  const pitch = 2 ** ((r.next() - 0.5) / 60),
    hiss = 2 ** ((r.next() - 0.5) / 2),
    gain = 0.9 + r.next() * 0.2;
  return layers.map((l) =>
    l.kind === "tone"
      ? { ...l, hz: l.hz * pitch, from: l.from * pitch, gain: l.gain * gain }
      : { ...l, hz: l.hz * hiss, to: l.to * hiss, gain: l.gain * gain },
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
}
// The cards are dealt once the two have come on.
export const OPENING = 0.35;
const MOST = 8;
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
    turn = t + (beats.length ? 0.25 : 0.15);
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
  // Drawing leaves no line in the log. The card itself has left the hand.
  if (
    cmd.type === "play" &&
    beats.length < MOST &&
    after.hand.length >= before.hand.length
  )
    beats.push({ at: t, cues: [{ name: "draw", weight: 0.5 }], event: null });
  let fall: number | null = null;
  if (after.outcome) {
    fall = t + 0.1;
    turn = fall + 0.7;
    beats.push({
      at: fall,
      cues: [{ name: after.outcome === "won" ? "win" : "lose", weight: 0.5 }],
      event: null,
    });
  } else if (ending)
    beats.push({
      at: turn,
      cues: [{ name: "deal", weight: 0.5 }],
      event: null,
    });
  beats.sort((a, b) => a.at - b.at);
  return { beats, turn, call, fall };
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
