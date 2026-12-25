// What a blow looks like in a world: the medium offers the forms, the world seed settles on one and shapes it.
import { type Rng, stream } from "../core/rng.ts";

export const FORMS = [
  "slash",
  "claw",
  "bolt",
  "ring",
  "burst",
  "shards",
] as const;
export type Form = (typeof FORMS)[number];
export const FORMS_OF: Record<string, [Form, Form]> = {
  ice: ["shards", "burst"],
  sea: ["ring", "slash"],
  sky: ["slash", "ring"],
  desert: ["slash", "burst"],
  forest: ["claw", "ring"],
  cavern: ["shards", "burst"],
  void: ["bolt", "burst"],
  marsh: ["ring", "claw"],
  archive: ["slash", "shards"],
  beast: ["claw", "burst"],
  ruin: ["bolt", "shards"],
  dream: ["ring", "bolt"],
};
export interface Strike {
  form: Form;
  d: string; // centred on the origin, about 100 in each direction
  tilt: number; // degrees
  colors: { hero: string; foe: string }; // custom properties of the theme
}

const n = (x: number) => x.toFixed(1);
const crescent = (y: number, long: number, bow: number, thick: number) =>
  `M${n(-long)} ${n(y)}Q0 ${n(y - bow - thick)} ${n(long)} ${n(y)}Q0 ${n(y - bow)} ${n(-long)} ${n(y)}Z`;
const polar = (radius: number, turn: number) =>
  `${n(Math.cos(turn * Math.PI * 2) * radius)} ${n(Math.sin(turn * Math.PI * 2) * radius)}`;
// A band between two circles; the inner one runs the other way and so stays open.
const band = (radius: number, thick: number) => {
  const q = radius - thick;
  return `M${n(-radius)} 0a${n(radius)} ${n(radius)} 0 1 1 ${n(radius * 2)} 0a${n(radius)} ${n(radius)} 0 1 1 ${n(-radius * 2)} 0ZM${n(-q)} 0a${n(q)} ${n(q)} 0 1 0 ${n(q * 2)} 0a${n(q)} ${n(q)} 0 1 0 ${n(-q * 2)} 0Z`;
};
const between = (r: Rng, lo: number, hi: number) => lo + r.next() * (hi - lo);
const times = (count: number, draw: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => draw(i)).join("");

const DRAW: Record<Form, (r: Rng) => string> = {
  slash: (r) => {
    const count = r.range(1, 2),
      bow = between(r, 10, 60),
      thick = between(r, 16, 34);
    return times(count, (i) =>
      crescent(i * 34 - (count - 1) * 17 + bow / 2, 98 - i * 18, bow, thick),
    );
  },
  claw: (r) => {
    const count = r.range(3, 4),
      bow = between(r, 8, 34),
      gap = between(r, 26, 36);
    return times(count, (i) =>
      crescent(
        (i - (count - 1) / 2) * gap + bow / 2,
        92 - Math.abs(i - (count - 1) / 2) * 16,
        bow,
        between(r, 10, 16),
      ),
    );
  },
  bolt: (r) =>
    times(r.range(1, 3), (i) => {
      const x = i * 40 - 30,
        knees = [-100, -45, 0, 50, 100].map((y, k) => ({
          x: x + (k % 2 ? 1 : -1) * between(r, 8, 26),
          y,
        }));
      const thick = [2, 13, 15, 11, 0];
      return `M${knees.map((p, k) => `${n(p.x - thick[k])} ${p.y}`).join("L")}L${knees
        .map((p, k) => `${n(p.x + thick[k])} ${p.y}`)
        .reverse()
        .join("L")}Z`;
    }),
  ring: (r) => {
    const gap = between(r, 24, 34),
      thick = between(r, 6, 12);
    return times(r.range(2, 3), (i) => band(96 - i * gap, thick - i * 1.5));
  },
  burst: (r) => {
    const rays = r.range(7, 13),
      core = between(r, 16, 34);
    return `M${times(rays * 2, (i) => `${i ? "L" : ""}${polar(i % 2 ? core : between(r, 62, 100), i / (rays * 2))}`)}Z`;
  },
  shards: (r) => {
    const count = r.range(6, 10);
    return times(count, (i) => {
      const turn = i / count + between(r, -0.03, 0.03),
        near = between(r, 14, 36),
        far = between(r, 68, 100),
        wide = between(r, 0.018, 0.04);
      return `M${polar(near, turn)}L${polar(far * 0.7, turn - wide)}L${polar(far, turn)}L${polar(far * 0.7, turn + wide)}Z`;
    });
  },
};

export function strikeOf(
  version: number,
  world: number,
  medium: string,
): Strike {
  const r = stream(version, world, "strike"),
    form = r.pick(FORMS_OF[medium] ?? FORMS),
    [hero, foe] = r.shuffle(["--accent", "--mark"]);
  return {
    form,
    d: DRAW[form](r),
    tilt: r.range(-50, -15),
    colors: { hero, foe },
  };
}
