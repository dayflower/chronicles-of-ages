// Stage 1: the outline of a world. Chooses compatible primitives and derives what living there requires.

import {
  BLIGHTS,
  COINS,
  FORMS,
  GROUPS,
  MATTERS,
  MEDIA,
  NEEDS,
  PRINCIPLES,
  QUALITIES,
  SAPIENTS,
} from "../data/semantics.ts";
import type { Law, LawTrigger, Params, Succession } from "../types.ts";
import type { Builder } from "./builder.ts";
import { GenerationFailure } from "./builder.ts";

export const share = (a: string[], b: string[]) => a.some((t) => b.includes(t));

export function makeFrame(b: Builder) {
  const r = b.rng("frame");
  const medium = r.pick(MEDIA);
  const sapients = r.sample(SAPIENTS, r.chance(0.55) ? 2 : 1);
  if (!sapients.some((s) => s.id === "human") && r.chance(0.45))
    sapients[0] = SAPIENTS[0];
  const principles = r.sample(PRINCIPLES, 2);
  const params: Params = {
    reuse: r.next(),
    concentration: r.next(),
    scarcity: r.next(),
    spare: 0.35 + r.next() * 0.6,
    depth: r.range(1, 3),
    intensity: 0.4 + r.next() * 0.6,
    relatedness: 0.4 + r.next() * 0.6,
    problems: r.range(2, 4),
    factions: r.weighted([0, 1, 2, 3, 4], (n) => [1, 2, 3, 2, 1][n]),
    loops: r.next() * 0.5,
    places: r.range(8, 12),
    people: r.range(7, 10),
    money: r.chance(0.65),
    succession: r.pick<Succession>(["kin", "contract", "skill", "trust"]),
    statuses: r.range(1, 3),
    hp: 0,
    danger: r.next(),
  };
  // Demands follow from the environment and from the bodies of those who live in it.
  const demands = [
    ...new Set([...medium.needs, ...sapients.flatMap((s) => s.needs)]),
  ];
  const needs = r
    .sample(demands, Math.min(demands.length, r.range(2, 3)))
    .map((id: string) => ({ id, ...NEEDS[id] }));
  // Substances must be consumable by a principle of this world.
  const substances = principles.map((p, i) => {
    const matter = r.pick(MATTERS.filter((m) => share(m.tags, p.fuels)));
    const quality = r.pick(
      QUALITIES.filter(
        (q) =>
          share(q.tags, [...p.fuels, ...medium.tags]) &&
          !q.word.includes(matter.word),
      ),
    );
    if (!matter || !quality)
      throw new GenerationFailure("frame", `no fuel for ${p.id}`);
    return {
      id: `sub${i}`,
      word: `${quality.word}${matter.word}`,
      tags: [...new Set([...quality.tags, ...matter.tags])],
      principle: p.id,
    };
  });
  const climate = [...medium.tags, ...substances.flatMap((s) => s.tags)];
  const blights = r
    .sample(
      BLIGHTS.filter((x) => share(x.tags, climate)),
      2,
    )
    .map((x) => {
      const form = r.pick(
        FORMS.filter(
          (f) => share(f.tags, [...medium.tags, ...x.tags]) && f.word !== x.mod,
        ) ?? FORMS,
      );
      return {
        word: `${x.mod}の${form.word}`,
        mod: x.mod,
        harm: x.harm,
        tags: [...new Set([...x.tags, ...form.tags])],
      };
    });
  if (!blights.length)
    throw new GenerationFailure("frame", "no phenomenon fits the climate");
  const society = principles[0].tags.find((t) => GROUPS[t]) ?? "other";
  const coin = params.money ? r.pick(COINS) : null;
  b.def.frame = {
    medium: { ...medium },
    sapients,
    principles,
    needs,
    substances,
    blights,
    params,
    society,
    coin,
    tags: [...new Set([...climate, ...principles.flatMap((p) => p.tags)])],
  };
  b.def.influences.push(
    { setting: "medium", value: medium.id, acts: ["movement", "encounter"] },
    {
      setting: "principles",
      value: principles.map((p) => p.id),
      acts: ["event", "combat"],
    },
    { setting: "needs", value: needs.map((n) => n.id), acts: ["event"] },
    { setting: "money", value: coin ?? "barter", acts: ["economy"] },
    { setting: "succession", value: params.succession, acts: ["event"] },
    {
      setting: "blights",
      value: blights.map((x) => x.word),
      acts: ["movement", "event", "combat"],
    },
  );
  return b.def.frame;
}

// Laws tie a kind of happening to a world effect through a shared medium; unmediated pairs are rejected.
const DOMAIN: Record<LawTrigger, string[]> = {
  death: ["life", "memory", "name", "dream", "dark"],
  stop: ["heat", "light", "sound", "silence", "cold"],
  start: ["heat", "light", "sound", "water", "wind"],
  unseal: ["oath", "metal", "stone", "wind"],
  mend: ["metal", "thread", "stone", "life"],
  exposure: ["memory", "name", "sound", "light", "silence"],
  handover: ["oath", "name", "metal"],
  usurp: ["oath", "name", "dark"],
};
export function makeLaws(b: Builder) {
  const r = b.rng("law");
  const count = r.weighted([0, 1, 2], (n) => [1, 4, 2][n]);
  const options: Omit<Law, "id" | "termination" | "originId">[] = [];
  for (const [trigger, tags] of Object.entries(DOMAIN) as [
    LawTrigger,
    string[],
  ][]) {
    for (const x of Object.values(b.S.ents)) {
      const mediator = x.tags.find((t) => tags.includes(t));
      if (!mediator) continue;
      if (x.kind === "phenomenon") {
        options.push({
          trigger,
          mediator,
          subject: x.id,
          effect: "surge",
          effects: [
            { op: "add", id: x.id, key: "surge", delta: 1, min: 0, max: 2 },
          ],
        });
        options.push({
          trigger,
          mediator,
          subject: x.id,
          effect: "wane",
          effects: [
            { op: "add", id: x.id, key: "surge", delta: -1, min: -2, max: 2 },
          ],
        });
      }
      if (x.kind === "source")
        options.push({
          trigger,
          mediator,
          subject: x.id,
          effect: "enrich",
          effects: [
            { op: "add", id: x.id, key: "capacity", delta: 1, min: 0, max: 4 },
          ],
        });
    }
  }
  const picked: typeof options = [];
  for (const o of r.shuffle(options)) {
    if (picked.length >= count) break;
    if (picked.some((p) => p.trigger === o.trigger || p.subject === o.subject))
      continue;
    picked.push(o);
  }
  for (const o of picked) {
    const id = b.id("lw");
    b.def.laws.push({
      id,
      ...o,
      termination: "once-per-source-per-transaction",
      originId: b.origin("law", {
        parents: [o.subject],
        constraints: [`mediator:${o.mediator}`],
      }),
    });
    b.def.influences.push({
      setting: "law",
      value: id,
      acts:
        o.effect === "enrich" ? ["economy", "event"] : ["movement", "event"],
    });
  }
}
