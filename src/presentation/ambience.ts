// Music of the title screen: slow bright chords with bells scattered over them, like stars coming out.
import { stream } from "../core/rng.ts";

export interface Tone {
  kind: "pad" | "bell";
  beat: number; // from the start of the piece
  length: number; // in beats
  hz: number;
  gain: number; // 0 to 1
}
export interface Ambience {
  beats: number; // the piece repeats after this many
  tones: Tone[]; // in order of time
}
const BEAT = 1.05, // seconds
  SPAN = 8, // beats per chord
  FADE = 1.5; // seconds
const MAJOR = [0, 2, 4, 5, 7, 9, 11],
  FIVE = [0, 2, 4, 7, 9]; // no semitones, so any of these may ring together
// Progressions without a strong pull home, as degrees of a major key.
const DRIFTS = [
  [0, 3, 0, 5, 3, 1, 3, 4],
  [0, 4, 3, 0, 5, 3, 1, 4],
  [0, 5, 3, 4, 0, 2, 3, 3],
  [3, 0, 3, 5, 1, 3, 0, 4],
];
const mod = (n: number, m: number) => ((n % m) + m) % m;

// Pure: the same sky always sounds the same.
export function writeAmbience(sky: number): Ambience {
  const r = stream("title", sky, "music"),
    tonic = 200 + r.next() * 60,
    chords = r.pick(DRIFTS),
    tones: Tone[] = [];
  const pitch = (scale: number[], i: number) =>
    tonic *
    2 **
      ((scale[mod(i, scale.length)] + 12 * Math.floor(i / scale.length)) / 12);
  const bell = (beat: number, i: number, gain: number) =>
    tones.push({ kind: "bell", beat, length: 4, hz: pitch(FIVE, i + 5), gain });
  // A small figure that comes back, so that the scatter has something to gather around.
  let at = r.range(1, 5);
  const figure = [0, 1, 2, 4].map((beat) => {
    const note = { beat, at };
    at = Math.min(8, Math.max(0, at + r.pick([-2, -1, 1, 1, 2])));
    return note;
  });
  chords.forEach((chord, n) => {
    const from = n * SPAN,
      pad = (degree: number, gain: number) =>
        tones.push({
          kind: "pad",
          beat: from,
          length: SPAN,
          hz: pitch(MAJOR, degree),
          gain,
        });
    pad((chord > 3 ? chord - 7 : chord) - 7, 0.7);
    // The chord in whatever order keeps its voices in the same place.
    for (let d = -1; d < 6; d++)
      if ([0, 2, 4].includes(mod(d - chord, 7))) pad(d, 1);
    if (r.chance(0.6)) pad(7 + r.pick([0, 1, 4]), 0.4);
    if (n % 4 === 0)
      for (const { beat, at } of figure) bell(from + 1 + beat, at, 0.9);
    else
      for (const half of r
        .sample(
          Array.from({ length: SPAN * 2 }, (_, i) => i),
          r.range(2, 5),
        )
        .sort((a, b) => a - b))
        bell(from + half / 2, r.int(9), 0.4 + r.next() * 0.5);
  });
  return {
    beats: chords.length * SPAN,
    tones: tones.sort((a, b) => a.beat - b.beat),
  };
}

export class AmbiencePlayer {
  private ctx: BaseAudioContext;
  private piece: Ambience;
  private out: GainNode;
  private room: AudioNode;
  private start: number; // of the current round
  private index = 0;

  constructor(ctx: BaseAudioContext, target: AudioNode, sky: number) {
    this.ctx = ctx;
    this.piece = writeAmbience(sky);
    this.start = ctx.currentTime + 0.1;
    this.out = ctx.createGain();
    this.out.connect(target);
    // Bells ring on in a long, dull echo.
    const echo = ctx.createDelay(1),
      dull = ctx.createBiquadFilter(),
      back = ctx.createGain(),
      wet = ctx.createGain();
    echo.delayTime.value = BEAT * 0.75;
    dull.type = "lowpass";
    dull.frequency.value = 1800;
    back.gain.value = 0.5;
    wet.gain.value = 0.45;
    echo.connect(dull).connect(back).connect(echo);
    dull.connect(wet).connect(this.out);
    this.room = echo;
  }

  // Schedules everything up to a time. Call it often with a short lead.
  advance(until: number) {
    const { tones, beats } = this.piece;
    for (;;) {
      const t = this.start + tones[this.index].beat * BEAT;
      if (t >= until) return;
      // After a stall, move the whole piece instead of playing the backlog at once.
      const late = this.ctx.currentTime - t;
      if (late > 0.5) this.start += late;
      this.play(tones[this.index], Math.max(t, this.ctx.currentTime));
      if (++this.index === tones.length) {
        this.index = 0;
        this.start += beats * BEAT;
      }
    }
  }

  // Fades out and lets go of the output. The player cannot be used afterwards.
  end() {
    const now = this.ctx.currentTime,
      last = this.ctx.createConstantSource();
    this.out.gain.setValueAtTime(1, now);
    this.out.gain.linearRampToValueAtTime(0, now + FADE);
    last.offset.value = 0;
    last.connect(this.out);
    last.onended = () => this.out.disconnect();
    last.start();
    last.stop(now + FADE + 0.1);
  }

  private play({ kind, length, hz, gain }: Tone, t: number) {
    const { ctx } = this,
      g = ctx.createGain(),
      seconds = length * BEAT;
    const voice = (
      type: OscillatorType,
      ratio: number,
      level: number,
      stop: number,
    ) => {
      const o = ctx.createOscillator(),
        v = ctx.createGain();
      o.type = type;
      o.frequency.value = hz * ratio;
      v.gain.value = level;
      o.connect(v).connect(g);
      o.start(t);
      o.stop(stop);
    };
    g.gain.setValueAtTime(0, t);
    if (kind === "pad") {
      // Neighbouring chords melt into each other.
      const peak = gain * 0.075,
        stop = t + seconds + 3,
        soft = ctx.createBiquadFilter();
      soft.type = "lowpass";
      soft.frequency.value = 1100;
      g.gain.linearRampToValueAtTime(peak, t + 3);
      g.gain.setValueAtTime(peak, t + seconds);
      g.gain.linearRampToValueAtTime(0, stop);
      g.connect(soft).connect(this.out);
      // Two voices slightly apart shimmer against each other.
      voice("triangle", 1.0015, 0.5, stop);
      voice("triangle", 0.9985, 0.5, stop);
    } else {
      const stop = t + seconds;
      g.gain.linearRampToValueAtTime(gain * 0.15, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, stop);
      g.connect(this.out);
      g.connect(this.room);
      voice("sine", 1, 0.8, stop);
      voice("sine", 3, 0.12, stop);
    }
  }
}
