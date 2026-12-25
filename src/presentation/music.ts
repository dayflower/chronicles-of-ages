// Background music of the running game: which song belongs to the moment, and the player that keeps it going.
import type { Definition, Session } from "../types.ts";
import { AmbiencePlayer } from "./ambience.ts";
import { Bgm } from "./bgm.ts";
import type { Scene } from "./score.ts";

const TICK = 100, // milliseconds between looks ahead
  LEAD = 0.4; // seconds scheduled in advance

// A world has its songs, a sky (its seed) has the music of the title screen, and nothing is silent.
type Source = Definition | number | null;
let ctx: AudioContext | null = null,
  master: GainNode | null = null,
  player: Bgm | AmbiencePlayer | null = null,
  source: Source = null,
  scene: Scene | null = null,
  volume = 0;

// A decided battle falls silent, so that the cue of victory or defeat stands alone.
export const sceneOf = (
  ses: Pick<Session, "over"> & {
    battle: Pick<NonNullable<Session["battle"]>, "outcome"> | null;
  },
): Scene | null =>
  ses.over
    ? "ending"
    : ses.battle
      ? ses.battle.outcome
        ? null
        : "battle"
      : "explore";

function sync() {
  if (!ctx || !master || source === null) return;
  player ??=
    typeof source === "number"
      ? new AmbiencePlayer(ctx, master, source)
      : new Bgm(ctx, master, source, scene);
  if (player instanceof Bgm) player.setScene(scene);
}
// Called on every render; does nothing while the source and the scene stay the same.
export function playMusic(from: Source, next: Scene | null = null) {
  if (from !== source) {
    player?.end();
    player = null;
  }
  source = from;
  scene = next;
  sync();
}
export function setMusicVolume(v: number) {
  volume = v;
  if (ctx) master?.gain.setTargetAtTime(v, ctx.currentTime, 0.05);
}
// Browsers allow sound only after a gesture. Music asked for before that starts here.
export function startMusic(context: AudioContext) {
  if (ctx) return;
  ctx = context;
  master = ctx.createGain();
  master.gain.value = volume;
  master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
  setInterval(() => player?.advance(context.currentTime + LEAD), TICK);
  // Timers slow down in the background and the music would stumble, so it waits instead.
  document.addEventListener("visibilitychange", () => {
    (document.hidden ? context.suspend() : context.resume()).catch(() => {});
  });
  sync();
}
