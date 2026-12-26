// Colours close to what a world of a medium gets, which also shift a little with the seed.
import { stream } from "../core/rng.ts";
import type { Medium, Visual } from "../types.ts";

export function tint(
  seed: number,
  { id, look }: Medium,
  light: boolean,
): Visual {
  const r = stream("backdrop-gallery", seed, id),
    drift = r.range(-12, 12),
    turn = (hue: number) => (hue + drift + 360) % 360;
  return {
    form: look.form,
    hue: turn(look.hue),
    accent: turn(look.hue + 180),
    light,
    glow: r.next(),
    ground: { ...look.ground, hue: turn(look.ground.hue) },
    gap: { ...look.gap, hue: turn(look.gap.hue) },
    geometry: r.next(),
    rough: r.next(),
    ornament: 0,
  };
}
