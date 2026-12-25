// Plays the cues of a world. The context starts only after a user gesture.
import { type Rng, stream } from "../core/rng.ts";
import {
  type Cue,
  type CueName,
  type CueWorld,
  design,
  type Kit,
  kitOf,
  type Layer,
  vary,
} from "./cues.ts";
import { startMusic } from "./music.ts";

// Plays layers on any audio context, including an offline one.
export class CuePlayer {
  readonly kit: Kit;
  private ctx: BaseAudioContext;
  private out: GainNode;
  private room: ConvolverNode;
  private hiss: AudioBuffer;
  private chance: Rng;

  constructor(ctx: BaseAudioContext, target: AudioNode, world: CueWorld) {
    this.ctx = ctx;
    this.kit = kitOf(world);
    this.chance = stream(world.version, world.worldSeed, "cue", "vary");
    this.out = ctx.createGain();
    this.out.connect(target);
    this.hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const r = stream(world.version, world.worldSeed, "cue", "hiss"),
      data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = r.next() * 2 - 1;
    // The room: a tail of fading noise, dense enough that no single echo stands out.
    const [length, wet] = this.kit.material.room,
      size = Math.ceil(length * ctx.sampleRate),
      tail = ctx.createBuffer(1, size, ctx.sampleRate),
      fade = tail.getChannelData(0),
      dull = ctx.createBiquadFilter(),
      send = ctx.createGain();
    for (let i = 0; i < size; i++)
      fade[i] = (r.next() * 2 - 1) * (1 - i / size) * 0.003 ** (i / size);
    this.room = ctx.createConvolver();
    this.room.buffer = tail;
    dull.type = "lowpass";
    dull.frequency.value = 3200;
    send.gain.value = wet;
    this.out.connect(send).connect(dull).connect(this.room).connect(target);
  }

  // Lets go of the output. The player cannot be used afterwards.
  end() {
    this.out.disconnect();
    this.room.disconnect();
  }

  play(name: CueName, at: number, weight?: number) {
    for (const l of vary(design(this.kit, name, weight), this.chance))
      this.layer(l, at + l.at);
  }

  private layer(l: Layer, t: number) {
    const { ctx } = this,
      g = ctx.createGain(),
      stop = t + l.attack + l.life,
      hz = (n: number) => Math.min(n, ctx.sampleRate * 0.45);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(l.gain, t + l.attack);
    g.gain.exponentialRampToValueAtTime(l.gain / 1000, stop);
    g.connect(this.out);
    if (l.kind === "noise") {
      const source = ctx.createBufferSource(),
        band = ctx.createBiquadFilter();
      source.buffer = this.hiss;
      source.loop = true;
      band.type = "bandpass";
      band.Q.value = l.q;
      band.frequency.setValueAtTime(hz(l.hz), t);
      band.frequency.exponentialRampToValueAtTime(hz(l.to), stop);
      source.connect(band).connect(g);
      source.start(t, this.chance.next() * 0.9);
      source.stop(stop);
      return;
    }
    const o = ctx.createOscillator();
    o.type = l.wave;
    o.frequency.setValueAtTime(hz(l.from), t);
    o.frequency.exponentialRampToValueAtTime(hz(l.hz), t + l.slide);
    const [ratio, index] = l.fm;
    if (index) {
      const mod = ctx.createOscillator(),
        depth = ctx.createGain(),
        swing = l.hz * ratio * index;
      mod.frequency.value = hz(l.hz * ratio);
      depth.gain.setValueAtTime(swing, t);
      depth.gain.exponentialRampToValueAtTime(swing / 100, stop);
      mod.connect(depth).connect(o.frequency);
      mod.start(t);
      mod.stop(stop);
    }
    o.connect(g);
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
