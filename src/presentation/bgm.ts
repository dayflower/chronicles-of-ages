// Plays the songs of a world on any audio context, including an offline one. The sound is that of old consoles:
// two pulse voices, plucked chords, a triangle bass and noise for drums.
import { stream } from "../core/rng.ts";
import type { Definition } from "../types.ts";
import {
  compose,
  DRUMS,
  type Note,
  PARTS,
  type Part,
  type Scene,
  type Score,
} from "./score.ts";

const LEVEL: Record<Part, number> = {
  lead: 0.13,
  second: 0.07,
  chord: 0.085,
  bass: 0.16,
  drum: 0.16,
};
// The reed of the lead: the share of each period that a pulse stays high.
const DUTY: Partial<Record<OscillatorType, number>> = {
  triangle: 0.5,
  square: 0.25,
  sawtooth: 0.125,
};

type World = Pick<Definition, "version" | "worldSeed"> & {
  audio: Pick<Definition["audio"], "root" | "wave">;
  frame: { medium: { id: string } };
};

export class Bgm {
  readonly score: Score;
  private ctx: BaseAudioContext;
  private root: number;
  private scene: Scene | null; // null is silence
  private out: GainNode;
  private parts: Record<Part, GainNode>;
  private bus: GainNode[] = []; // one per part, replaced with each scene
  private leadWave: PeriodicWave | null;
  private thinWave: PeriodicWave;
  private hiss: AudioBuffer;
  private step = 0;
  private left = 0; // where the song of the journey was interrupted
  private next: number; // time of the step to be scheduled next

  constructor(
    ctx: BaseAudioContext,
    target: AudioNode,
    def: World,
    scene: Scene | null,
  ) {
    this.ctx = ctx;
    this.root = def.audio.root;
    this.scene = scene;
    this.score = compose(def);
    this.next = ctx.currentTime + 0.1;
    this.out = ctx.createGain();
    this.out.connect(target);
    const part = () => {
      const g = ctx.createGain();
      g.connect(this.out);
      return g;
    };
    this.parts = {
      lead: part(),
      second: part(),
      chord: part(),
      bass: part(),
      drum: part(),
    };
    // A short echo gives the tune some room without blurring it.
    const echo = ctx.createDelay(1),
      back = ctx.createGain(),
      wet = ctx.createGain();
    echo.delayTime.value = 0.27;
    back.gain.value = 0.3;
    wet.gain.value = 0.22;
    this.parts.lead.connect(echo);
    this.parts.chord.connect(echo);
    echo.connect(back).connect(echo);
    echo.connect(wet).connect(this.out);

    const duty = DUTY[this.score.explore.reed]; // the same in all songs
    this.leadWave = duty ? this.pulse(duty) : null;
    this.thinWave = this.pulse(0.25);
    this.hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const r = stream(def.version, def.worldSeed, "bgm", "hiss"),
      data = this.hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = r.next() * 2 - 1;
    this.openBus();
  }

  setLevel(part: Part, level: number) {
    this.parts[part].gain.setTargetAtTime(level, this.ctx.currentTime, 0.05);
  }

  // The old song fades quickly. The journey goes on from the bar where it was left; other songs start from the top.
  setScene(scene: Scene | null) {
    if (scene === this.scene) return;
    if (this.scene === "explore") {
      const { beats } = this.score.explore;
      this.left = this.step - (this.step % (beats * 4));
    }
    this.scene = scene;
    const now = this.ctx.currentTime;
    for (const g of this.bus) {
      g.gain.setValueAtTime(1, now);
      g.gain.linearRampToValueAtTime(0, now + 0.5);
    }
    this.openBus();
    this.step = scene === "explore" ? this.left : 0;
    this.next = Math.max(this.next, now + 0.35);
  }

  // Schedules everything up to a time. Call it often with a short lead.
  advance(until: number) {
    if (!this.scene) return;
    const song = this.score[this.scene],
      seconds = 15 / song.bpm;
    // After a stall, carry on from now instead of playing the backlog at once.
    this.next = Math.max(this.next, this.ctx.currentTime);
    while (this.next < until) {
      for (const n of song.notes)
        if (n.step === this.step) this.play(n, this.next, seconds);
      this.next += seconds;
      this.step = (this.step + 1) % song.steps;
    }
  }

  // Fades out and lets go of the output. The player cannot be used afterwards.
  end() {
    const now = this.ctx.currentTime,
      last = this.ctx.createConstantSource();
    this.out.gain.setValueAtTime(1, now);
    this.out.gain.linearRampToValueAtTime(0, now + 0.5);
    last.offset.value = 0;
    last.connect(this.out);
    last.onended = () => this.out.disconnect();
    last.start();
    last.stop(now + 0.6);
  }

  private openBus() {
    this.bus = PARTS.map((part) => {
      const g = this.ctx.createGain();
      g.connect(this.parts[part]);
      return g;
    });
  }

  private pulse(duty: number) {
    const size = 24,
      real = new Float32Array(size),
      imag = new Float32Array(size);
    for (let n = 1; n < size; n++)
      real[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * duty);
    return this.ctx.createPeriodicWave(real, imag);
  }

  private play(n: Note, t: number, seconds: number) {
    const bus = this.bus[PARTS.indexOf(n.part)];
    if (n.part === "drum") this.strike(n, t, bus);
    else this.tone(n, t, n.length * seconds, bus);
  }

  private tone(n: Note, t: number, length: number, bus: AudioNode) {
    const { ctx } = this,
      o = ctx.createOscillator(),
      soft = ctx.createBiquadFilter(),
      g = ctx.createGain(),
      peak = n.gain * LEVEL[n.part];
    const wave = n.part === "lead" ? this.leadWave : this.thinWave;
    // Without a reed the lead is a flute. The bass is always a triangle.
    if (n.part === "bass" || !wave) o.type = "triangle";
    else o.setPeriodicWave(wave);
    o.frequency.value = this.root * 2 ** (n.pitch / 12);
    soft.type = "lowpass";
    soft.frequency.value = n.part === "lead" ? 4200 : 2600;
    const plucked = n.part === "chord",
      stop = t + length * 0.94;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    // Plucked notes die away; the others sink a little and hold.
    g.gain.setTargetAtTime(
      peak * (plucked ? 0.15 : 0.7),
      t + 0.008,
      plucked ? 0.09 : 0.12,
    );
    g.gain.setTargetAtTime(0, stop, 0.015);
    if (n.part === "lead" && length > 0.45) {
      // Held notes begin to sway once they have settled.
      const sway = ctx.createOscillator(),
        depth = ctx.createGain();
      sway.frequency.value = 5.5;
      depth.gain.setValueAtTime(0, t + 0.22);
      depth.gain.linearRampToValueAtTime(11, t + 0.5);
      sway.connect(depth).connect(o.detune);
      sway.start(t);
      sway.stop(stop + 0.12);
    }
    o.connect(soft).connect(g).connect(bus);
    o.start(t);
    o.stop(stop + 0.12);
  }

  private strike(n: Note, t: number, bus: AudioNode) {
    const { ctx } = this,
      g = ctx.createGain(),
      kick = n.pitch === DRUMS.kick,
      snare = n.pitch === DRUMS.snare;
    const peak = n.gain * LEVEL.drum * (kick ? 1.6 : snare ? 1 : 0.5),
      fall = kick ? 0.16 : snare ? 0.14 : 0.045;
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + fall);
    g.connect(bus);
    if (kick) {
      const o = ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(190, t);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.1);
      o.connect(g);
      o.start(t);
      o.stop(t + fall);
      return;
    }
    const source = ctx.createBufferSource(),
      band = ctx.createBiquadFilter();
    source.buffer = this.hiss;
    band.type = snare ? "bandpass" : "highpass";
    band.frequency.value = snare ? 1900 : 7000;
    band.Q.value = 0.6;
    source.connect(band).connect(g);
    // Start at different places in the noise, or repeated hits sound like a machine.
    source.start(t, (t * 7.3) % 0.3, fall);
  }
}
