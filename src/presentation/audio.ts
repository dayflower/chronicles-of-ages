// Plays the cues of a world. The context starts only after a user gesture.
import { type Rng, stream } from "../core/rng.ts";
import {
  type Beep,
  type Cue,
  type CueName,
  type CueWorld,
  design,
  type Hiss,
  type Kit,
  kitOf,
  type Sound,
  vary,
} from "./cues.ts";
import { startMusic } from "./music.ts";

const FRAME = 1 / 60; // old chips change pitch and level only once per frame
// Narrow reeds carry less sound at the same peak.
const FILL = { 0.125: 1.8, 0.25: 1.3, 0.5: 0.8 };

// Plays sounds on any audio context, including an offline one.
export class CuePlayer {
  readonly kit: Kit;
  private ctx: BaseAudioContext;
  private out: GainNode;
  private reed: PeriodicWave;
  private grit: AudioBuffer;
  private chance: Rng;

  constructor(ctx: BaseAudioContext, target: AudioNode, world: CueWorld) {
    this.ctx = ctx;
    this.kit = kitOf(world);
    this.chance = stream(world.version, world.worldSeed, "cue", "vary");
    this.out = ctx.createGain();
    this.out.connect(target);
    const size = 32,
      real = new Float32Array(size),
      imag = new Float32Array(size);
    for (let n = 1; n < size; n++)
      real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * this.kit.duty);
    this.reed = ctx.createPeriodicWave(real, imag);
    this.grit = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const r = stream(world.version, world.worldSeed, "cue", "grit"),
      data = this.grit.getChannelData(0);
    // Each value is held for a while, which gives the grain of old noise channels.
    for (let i = 0; i < data.length; i++)
      data[i] = i % 6 ? data[i - 1] : r.next() * 2 - 1;
  }

  // Fades out at once, along with whatever is still to come. The player cannot be used afterwards.
  end() {
    const now = this.ctx.currentTime;
    this.out.gain.setValueAtTime(1, now);
    this.out.gain.linearRampToValueAtTime(0, now + 0.08);
  }

  play(name: CueName, at: number, weight?: number) {
    for (const s of vary(design(this.kit, name, weight), this.chance))
      if (s.kind === "hiss") this.hiss(s, at + s.at);
      else if (s.body || s.chip) this.beep(s, at + s.at, 0, 1);
      // A pair a few cents apart sounds thick.
      else for (const cents of [-6, 6]) this.beep(s, at + s.at, cents, 0.5);
  }

  // Holds the level, then fades. Returns when it is over.
  private fade(
    p: AudioParam,
    s: Sound,
    gain: number,
    t: number,
    chip: boolean,
  ) {
    const from = t + s.hold,
      stop = from + s.life;
    p.setValueAtTime(0, t);
    p.linearRampToValueAtTime(gain, t + 0.001);
    p.setValueAtTime(gain, from);
    if (chip) {
      // In 15 steps, as there were no more.
      for (let x = FRAME; x < s.life; x += FRAME)
        p.setValueAtTime(
          (gain * Math.ceil(15 * (1 - x / s.life))) / 15,
          from + x,
        );
      p.setValueAtTime(0, stop);
    } else {
      p.exponentialRampToValueAtTime(gain / 100, stop);
      p.linearRampToValueAtTime(0, stop + 0.008);
    }
    return stop + 0.01;
  }

  private hiss(s: Hiss, t: number) {
    const { ctx } = this,
      source = ctx.createBufferSource(),
      soft = ctx.createBiquadFilter(),
      g = ctx.createGain(),
      stop = this.fade(g.gain, s, s.gain, t, false);
    source.buffer = this.grit;
    source.loop = true;
    source.playbackRate.setValueAtTime(s.rate, t);
    source.playbackRate.exponentialRampToValueAtTime(s.to, t + s.life);
    soft.type = "lowpass";
    soft.frequency.value = 6500;
    source.connect(soft).connect(g).connect(this.out);
    source.start(t, this.chance.next() * 0.9);
    source.stop(stop);
  }

  private beep(s: Beep, t: number, cents: number, share: number) {
    const { ctx } = this,
      o = ctx.createOscillator(),
      g = ctx.createGain(),
      gain = s.gain * share * (s.body ? 1 : FILL[this.kit.duty]),
      stop = this.fade(g.gain, s, gain, t, s.chip),
      length = s.hold + s.life;
    if (s.body) o.type = "triangle";
    else o.setPeriodicWave(this.reed);
    o.detune.value = cents;
    o.frequency.setValueAtTime(s.hz, t);
    if (s.chip)
      for (let x = FRAME; x < length; x += FRAME)
        o.frequency.setValueAtTime(s.hz * (s.to / s.hz) ** (x / length), t + x);
    else o.frequency.exponentialRampToValueAtTime(s.to, t + length);
    if (s.sway) {
      const sway = ctx.createOscillator(),
        depth = ctx.createGain();
      sway.frequency.value = 7;
      depth.gain.setValueAtTime(0, t);
      depth.gain.linearRampToValueAtTime(18, stop);
      sway.connect(depth).connect(o.detune);
      sway.start(t);
      sway.stop(stop);
    }
    if (s.chip) o.connect(g);
    else {
      // Opens bright and closes, like a sampled horn.
      const soft = ctx.createBiquadFilter();
      soft.type = "lowpass";
      soft.Q.value = 0;
      soft.frequency.setValueAtTime(Math.min(12000, s.hz * 9), t);
      soft.frequency.exponentialRampToValueAtTime(
        Math.min(5000, Math.max(300, s.hz * 2.5)),
        stop,
      );
      o.connect(soft).connect(g);
    }
    g.connect(this.out);
    o.start(t);
    o.stop(stop);
  }
}

let ctx: AudioContext | null = null,
  master: GainNode | null = null,
  world: CueWorld | null = null,
  player: CuePlayer | null = null,
  volume = 1;
export const setCueWorld = (w: CueWorld) => {
  world = w;
  player?.end();
  player = null;
};
export const setCueVolume = (v: number) => {
  volume = v;
  if (master) master.gain.value = v;
};
export function unlock() {
  if (!ctx && "AudioContext" in globalThis) {
    try {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.gain.value = volume;
      master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
      startMusic(ctx);
    } catch {
      ctx = null;
    }
  }
  ctx?.resume?.().catch(() => {});
}
export function playCues(cues: Cue[]) {
  if (!ctx || !master || !world || !volume) return;
  player ??= new CuePlayer(ctx, master, world);
  for (const c of cues) player.play(c.name, ctx.currentTime + c.at, c.weight);
}
// Drops the cues that are still to come.
export const hushCues = () => {
  player?.end();
  player = null;
};
export const cue = (name: CueName) => playCues([{ name, at: 0, weight: 0.5 }]);
