// Writes the tunes of a world: chords first, then a theme over them. Pure: the same world always gets the same music.
import { type Rng, stream } from "../core/rng.ts";
import type { Definition, Voice } from "../types.ts";
import { MOODS, type Mood } from "./moods.ts";

export const SCENES = ["explore", "battle", "ending"] as const;
export type Scene = (typeof SCENES)[number];
export const PARTS = ["lead", "second", "chord", "bass", "drum"] as const;
export type Part = (typeof PARTS)[number];

const BEAT = 4; // steps per beat; a step is a sixteenth note
export const DRUMS = { kick: 0, snare: 1, hat: 2 } as const;

export interface Note {
  part: Part;
  step: number; // from the start of the song
  length: number; // in steps
  pitch: number; // semitones from the root of the voice, or one of DRUMS
  gain: number; // 0 to 1
}
export interface Song {
  bpm: number;
  beats: number; // per bar
  steps: number; // the song repeats after this many
  tonic: number; // semitones from the root of the voice
  minor: boolean;
  reed: OscillatorType; // sound of the lead
  chords: number[]; // one per bar, as a degree of the key
  notes: Note[];
}
export type Score = Record<Scene, Song>;

const mod = (n: number, m: number) => ((n % m) + m) % m;
const MAJOR = [0, 2, 4, 5, 7, 9, 11],
  MINOR = [0, 2, 3, 5, 7, 8, 10];

// Degrees count from 0. Every progression is a phrase that leads somewhere.
interface Harmony {
  open: number[][]; // asks: four bars that stop on the way
  close: number[]; // answers: the last two bars
  middle: number[][]; // eight bars that leave home and lead back
}
const BRIGHT: Harmony = {
  open: [
    [0, 3, 0, 4],
    [0, 5, 3, 4],
    [0, 2, 3, 4],
    [0, 4, 5, 4],
    [0, 3, 1, 4],
  ],
  close: [4, 0],
  middle: [
    [3, 4, 2, 5, 3, 1, 4, 4],
    [5, 2, 3, 0, 5, 1, 3, 4],
    [3, 0, 3, 0, 1, 5, 1, 4],
  ],
};
// Still a major key, but most phrases set out from the shade of its relative minor.
const WISTFUL: Harmony = {
  open: [
    [5, 3, 0, 4],
    [5, 1, 3, 4],
    [0, 2, 5, 4],
    [5, 2, 3, 4],
  ],
  close: [4, 0],
  middle: [
    [5, 2, 3, 0, 5, 1, 3, 4],
    [3, 2, 5, 5, 3, 2, 1, 4],
    [1, 5, 3, 0, 1, 5, 4, 4],
  ],
};
const FIERCE: Harmony = {
  open: [
    [0, 5, 6, 4],
    [0, 6, 5, 4],
    [0, 0, 5, 4],
    [0, 3, 6, 4],
  ],
  close: [4, 0],
  middle: [
    [5, 6, 0, 0, 5, 6, 4, 4],
    [3, 6, 2, 5, 3, 0, 4, 4],
    [2, 6, 0, 5, 3, 5, 4, 4],
  ],
};

// Note lengths that fill one bar, for four beats and for three.
const RHYTHMS: Record<Mood["rhythm"], Record<number, number[][]>> = {
  plain: {
    4: [
      [6, 2, 4, 4],
      [4, 4, 6, 2],
      [8, 4, 4],
      [4, 2, 2, 8],
      [6, 2, 8],
      [4, 2, 2, 4, 4],
    ],
    3: [
      [8, 4],
      [6, 2, 4],
      [4, 4, 4],
      [4, 2, 2, 4],
      [8, 2, 2],
    ],
  },
  flowing: {
    4: [
      [2, 2, 2, 2, 4, 4],
      [4, 2, 2, 4, 2, 2],
      [2, 2, 4, 8],
      [6, 2, 2, 2, 4],
      [4, 2, 2, 8],
    ],
    3: [
      [2, 2, 2, 2, 4],
      [4, 2, 2, 2, 2],
      [2, 2, 8],
      [6, 2, 2, 2],
      [4, 2, 2, 4],
    ],
  },
  skipping: {
    4: [
      [3, 1, 4, 3, 1, 4],
      [3, 1, 4, 8],
      [4, 3, 1, 4, 4],
      [4, 4, 3, 1, 4],
      [6, 2, 3, 1, 4],
    ],
    3: [
      [3, 1, 4, 4],
      [3, 1, 3, 1, 4],
      [4, 3, 1, 4],
      [8, 3, 1],
    ],
  },
  long: {
    4: [
      [8, 8],
      [12, 4],
      [8, 4, 4],
      [6, 2, 8],
      [4, 4, 8],
    ],
    3: [
      [8, 4],
      [4, 8],
      [10, 2],
      [6, 2, 4],
    ],
  },
};
const DRIVE_4 = [
  [6, 6, 4],
  [4, 2, 2, 4, 4],
  [6, 2, 2, 2, 4],
  [2, 2, 4, 2, 2, 4],
  [4, 4, 2, 2, 2, 2],
];

interface Figure {
  lengths: number[];
  shape: number[]; // degrees from the first note
}
function figure(r: Rng, rhythms: number[][]): Figure {
  const lengths = r.pick(rhythms),
    shape = [0];
  let way = r.pick([1, 1, -1]);
  for (let i = 1; i < lengths.length; i++) {
    const leap = r.chance(0.25);
    shape.push(shape[i - 1] + way * (leap ? 2 : 1));
    // A leap is filled in from the other side; a run may turn at any time.
    if (leap || r.chance(0.35)) way = -way;
  }
  return { lengths, shape };
}
const inChord = (degree: number, chord: number) =>
  [0, 2, 4].includes(mod(degree - chord, 7));
// Nearest chord tone, looking first in the given direction.
function settle(degree: number, chord: number, way = -1) {
  for (let i = 0; ; i++)
    for (const d of [degree + i * way, degree - i * way])
      if (inChord(d, chord)) return d;
}

interface Melody {
  step: number;
  length: number;
  degree: number;
  bar: number;
}
const LOW = -1,
  HIGH = 10; // the range of a tune, in degrees
// Brings a note back into range, onto the chord when one is given.
function within(degree: number, chord: number | null) {
  let d = Math.min(HIGH, Math.max(LOW, degree));
  const way = d < degree ? -1 : 1;
  if (d !== degree) while (chord !== null && !inChord(d, chord)) d += way;
  return d;
}

function sing(
  bars: { figure: Figure | null; chord: number; height: number }[],
  size: number,
): Melody[] {
  const out: Melody[] = [];
  let before: number | null = null;
  bars.forEach(({ figure: f, chord, height }, bar) => {
    if (!f) {
      // A resting place: one long note, then a breath.
      const near = (before ?? height) - 1;
      const degree: number =
        chord === 0 ? (near > 3 ? 7 : 0) : within(settle(near, chord), chord);
      out.push({ step: bar * size, length: size - BEAT, degree, bar });
      before = null;
      return;
    }
    const aim =
      before === null ? height : Math.round((before * 2 + height) / 3);
    const first = settle(aim, chord, before !== null && before < aim ? 1 : -1);
    let step = 0;
    f.lengths.forEach((length, i) => {
      let degree = first + f.shape[i];
      if (degree > HIGH || degree < LOW) degree = first - f.shape[i];
      // Beats and held notes belong to the chord. Short ones in between may pass through.
      const firm = step % BEAT === 0 || length >= BEAT,
        way = Math.sign(f.shape[i] - (f.shape[i - 1] ?? 0)) || -1;
      if (firm) degree = settle(degree, chord, way);
      if (before !== null) {
        // Settling may undo a move of the figure. Make it anyway, or the tune gets stuck on one note.
        if (i > 0 && degree === before) {
          const on = before + way > HIGH || before + way < LOW ? -way : way;
          degree = before + on;
          while (firm && !inChord(degree, chord)) degree += on;
        }
        // Nobody sings leaps wider than a fifth in the middle of a line.
        const gap = degree - before;
        if (Math.abs(gap) > 4) {
          const on = Math.sign(gap);
          degree = before + on * 4;
          while (firm && !inChord(degree, chord)) degree -= on;
        }
      }
      degree = within(degree, firm ? chord : null);
      out.push({ step: bar * size + step, length, degree, bar });
      before = degree;
      step += length;
    });
  });
  return out;
}

interface Plan {
  harmony: Harmony;
  open: number[];
  middle: number[];
  theme: [Figure, Figure, Figure];
  bridge: [Figure, Figure];
  height: number;
}
function plan(r: Rng, harmony: Harmony, rhythms: number[][]): Plan {
  return {
    harmony,
    open: r.pick(harmony.open),
    middle: r.pick(harmony.middle),
    theme: [figure(r, rhythms), figure(r, rhythms), figure(r, rhythms)],
    bridge: [figure(r, rhythms), figure(r, rhythms)],
    height: r.pick([2, 4, 4]),
  };
}
// Question and answer over the same opening, so that the ear can hold on to it.
function verse(p: Plan) {
  const [a, b, c] = p.theme,
    h = p.height,
    [one, two, three, four] = p.open;
  return [
    { figure: a, chord: one, height: h },
    { figure: b, chord: two, height: h + 1 },
    { figure: a, chord: three, height: h + 2 },
    { figure: null, chord: four, height: h },
    { figure: a, chord: one, height: h },
    { figure: b, chord: two, height: h + 1 },
    { figure: c, chord: p.harmony.close[0], height: h },
    { figure: null, chord: p.harmony.close[1], height: 0 },
  ];
}
const bridge = (p: Plan) =>
  p.middle.map((chord, i) => ({
    figure: i === 7 ? null : p.bridge[i % 2],
    chord,
    height: 6 + [0, 1, 0, 1, 1, 2, 1, 0][i],
  }));

interface Style {
  bpm: number;
  beats: number;
  minor: boolean;
  key: number;
  reed: OscillatorType;
  form: ("verse" | "bridge")[];
  accompany: (
    add: (
      part: Part,
      step: number,
      length: number,
      degree: number,
      gain: number,
    ) => void,
    hit: (drum: keyof typeof DRUMS, step: number, gain: number) => void,
    at: { chord: number; section: number; bar: number; last: boolean },
  ) => void;
  second: (section: number) => boolean;
}
function arrange(p: Plan, s: Style): Song {
  const size = s.beats * BEAT,
    scale = s.minor ? MINOR : MAJOR,
    notes: Note[] = [],
    chords: number[] = [];
  const pitchOf = (degree: number, chord: number) => {
    const step = mod(degree, 7);
    // The fifth chord of a minor key borrows the leading tone, which pulls it home.
    const lift = s.minor && chord === 4 && step === 6 ? 1 : 0;
    return s.key + scale[step] + lift + 12 * Math.floor(degree / 7);
  };
  s.form.forEach((kind, section) => {
    const bars = kind === "verse" ? verse(p) : bridge(p),
      start = chords.length * size;
    for (const { step, length, degree, bar } of sing(bars, size)) {
      const chord = bars[bar].chord;
      notes.push({
        part: "lead",
        step: start + step,
        length,
        pitch: pitchOf(degree, chord),
        gain: step % size === 0 ? 1 : 0.88,
      });
      // The second voice moves a third or so below, always inside the chord.
      if (s.second(section) && length >= BEAT)
        notes.push({
          part: "second",
          step: start + step,
          length,
          pitch: pitchOf(settle(degree - 2, chord), chord),
          gain: 1,
        });
    }
    bars.forEach(({ chord }, bar) => {
      const from = start + bar * size;
      s.accompany(
        (part, step, length, degree, gain) =>
          notes.push({
            part,
            step: from + step,
            length,
            pitch: pitchOf(degree, chord),
            gain,
          }),
        (drum, step, gain) =>
          notes.push({
            part: "drum",
            step: from + step,
            length: 1,
            pitch: DRUMS[drum],
            gain,
          }),
        { chord, section, bar, last: bar === bars.length - 1 },
      );
    });
    chords.push(...bars.map((b) => b.chord));
  });
  return {
    bpm: s.bpm,
    beats: s.beats,
    steps: chords.length * size,
    tonic: s.key,
    minor: s.minor,
    reed: s.reed,
    chords,
    notes: notes.sort((a, b) => a.step - b.step),
  };
}

type Backing = Style["accompany"];
// Ways to spread the chord of a bar.
const BACKINGS: Record<
  Mood["backing"],
  (
    add: Parameters<Backing>[0],
    base: number,
    size: number,
    roll: number[],
  ) => void
> = {
  roll(add, base, size, roll) {
    for (let i = 0; i < size; i += 2)
      add("chord", i, 2, base + roll[(i / 2) % 4], i % BEAT ? 0.7 : 1);
  },
  // Up and down again within the bar, like a swell.
  wave(add, base, size) {
    const crest = size === 12 ? [0, 2, 4, 7, 4, 2] : [0, 2, 4, 7, 9, 7, 4, 2];
    crest.forEach((d, i) => {
      add("chord", i * 2, 4, base + d, i ? 0.7 : 1);
    });
  },
  sparse(add, base, size) {
    for (let i = 0; i < size; i += BEAT)
      add("chord", i, 6, base + [0, 4, 9, 7][i / BEAT], 1);
  },
  stab(add, base, size) {
    for (let i = 2; i < size; i += BEAT)
      for (const d of [0, 2, 4]) add("chord", i, 1, base + d, 0.6);
  },
  // Bass on the first beat, chords on the others: the old dance and march figure.
  block(add, base, size) {
    for (let i = BEAT; i < size; i += size === 12 ? BEAT : BEAT * 2)
      for (const d of [0, 2, 4]) add("chord", i, 2, base + d, 0.7);
  },
};
function drum(hit: Parameters<Backing>[1], kind: Mood["drums"], size: number) {
  if (kind === "none") return;
  hit("kick", 0, 0.7);
  if (kind === "march" && size === 16) {
    hit("kick", 8, 0.7);
    for (const i of [4, 12]) hit("snare", i, 0.5);
    for (const i of [6, 7, 14, 15]) hit("snare", i, 0.28);
    return;
  }
  const full = kind !== "light" && size === 16;
  for (let i = BEAT; i < size; i += BEAT)
    hit(full && i % 8 ? "snare" : "hat", i, 0.45);
  if (full) for (let i = 2; i < size; i += BEAT) hit("hat", i, 0.35);
}

// Roots stay close together, so that the bass walks instead of jumping.
const low = (chord: number) => (chord > 3 ? chord - 7 : chord) - 7;

export function compose(
  def: Pick<Definition, "version" | "worldSeed"> & {
    audio: Pick<Voice, "root" | "wave">;
    frame: { medium: { id: string } };
  },
): Score {
  const r = stream(def.version, def.worldSeed, "bgm", "song"),
    f = stream(def.version, def.worldSeed, "bgm", "battle");
  const mood = MOODS[def.frame.medium.id];
  // Mostly what suits the medium, now and then anything at all. Always draws the same number of times.
  const lean = <T extends string>(suited: T, others: readonly NoInfer<T>[]) => {
    const other = r.pick(others);
    return r.chance(0.8) ? suited : other;
  };
  // Voices draw their scales from the minor key on their root. Its relative major shares every tone,
  // so the cues of the interface stay in tune with all songs. Octaves keep tunes in a singing register.
  const place = (key: number, floor: number) => {
    const hz = def.audio.root * 2 ** (key / 12);
    return key + (hz > floor * 2 ? -12 : hz < floor ? 12 : 0);
  };
  const home = place(
      3,
      { deep: 104, low: 165, middle: 196, high: 247 }[mood.register],
    ),
    dark = place(0, mood.register === "deep" ? 110 : 196);
  const beats = r.chance(mood.triple) ? 3 : 4,
    size = beats * BEAT,
    rhythm = lean(mood.rhythm, ["plain", "flowing", "skipping", "long"]),
    backing = lean(mood.backing, ["roll", "wave", "sparse", "stab", "block"]),
    drums = lean(mood.drums, ["none", "light", "full"]),
    reed = lean(mood.reed, [def.audio.wave]),
    harmony = r.chance(mood.wistful) ? WISTFUL : BRIGHT;
  const song = plan(r, harmony, RHYTHMS[rhythm][beats]),
    roll = r.pick([
      [0, 2, 4, 2],
      [0, 4, 2, 4],
      [0, 2, 4, 7],
    ]);

  const explore = arrange(song, {
    bpm: mood.pace + r.range(beats === 3 ? 116 : 102, beats === 3 ? 136 : 120),
    beats,
    minor: false,
    key: home,
    reed,
    form: ["verse", "verse", "bridge", "verse"],
    second: (section) => section > 0,
    accompany(add, hit, { chord, section, bar, last }) {
      BACKINGS[backing](add, settle(0, chord), size, roll);
      if (beats === 3) {
        add("bass", 0, 8, low(chord), 1);
        add("bass", 8, 4, low(chord) + 4, 0.8);
      } else {
        add("bass", 0, 6, low(chord), 1);
        add("bass", 6, 2, low(chord), 0.7);
        add("bass", 8, last ? 8 : 6, low(chord) + 4, 0.85);
        if (!last) add("bass", 14, 2, low(chord) + 2, 0.7);
      }
      if (section === 0 && bar < 4) return;
      drum(hit, drums, size);
    },
  });

  const battle = arrange(plan(f, FIERCE, DRIVE_4), {
    bpm: f.range(150, 170) + Math.round(mood.pace / 2),
    beats: 4,
    minor: true,
    key: dark,
    reed,
    form: ["verse", "verse", "bridge"],
    second: (section) => section > 0,
    accompany(add, hit, { chord, last }) {
      for (let i = 0; i < 16; i += 2)
        add("bass", i, 2, low(chord) + (i % 4 ? 7 : 0), i % 4 ? 0.8 : 1);
      // Off-beat stabs of the whole chord.
      for (const i of [2, 6, 10, 14])
        for (const d of [0, 2, 4])
          add("chord", i, 1.5, settle(0, chord) + d, 0.6);
      hit("kick", 0, 1);
      hit("kick", 8, 0.9);
      if (mood.drums !== "none") hit("kick", 10, 0.7);
      if (mood.drums === "march")
        for (const i of [6, 7, 14, 15]) hit("snare", i, 0.4);
      hit("snare", 4, 0.9);
      hit("snare", 12, 0.9);
      for (let i = 2; i < 16; i += 4) hit("hat", i, 0.5);
      if (last)
        for (const i of [13, 14, 15]) hit("snare", i, 0.5 + (i - 13) * 0.15);
    },
  });

  // The song of the journey again, slower and in full voice.
  const ending = arrange(song, {
    bpm: r.range(78, 88) + (beats === 3 ? 12 : 0) + Math.round(mood.pace / 2),
    beats,
    minor: false,
    key: home,
    reed,
    form: ["verse", "bridge", "verse"],
    second: () => true,
    accompany(add, hit, { chord, section, last }) {
      const base = settle(0, chord);
      for (let i = 0; i < size; i += 2)
        add(
          "chord",
          i,
          4,
          base + [0, 2, 4, 7, 4, 2, 4, 2][i / 2],
          i === 0 ? 1 : 0.75,
        );
      add("bass", 0, last || beats === 3 ? size : 8, low(chord), 1);
      if (!last && beats === 4) add("bass", 8, 8, low(chord) + 4, 0.8);
      if (section === 0) return;
      if (drums === "none") return;
      hit("kick", 0, 0.5);
      hit("hat", (beats - 1) * BEAT, 0.35);
    },
  });
  // Deep songs would push the bass below what speakers carry, so its lowest notes move up an octave.
  for (const { notes } of [explore, battle, ending])
    for (const n of notes)
      if (n.part === "bass" && def.audio.root * 2 ** (n.pitch / 12) < 58)
        n.pitch += 12;
  return { explore, battle, ending };
}
