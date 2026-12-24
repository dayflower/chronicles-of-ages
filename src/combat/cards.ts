// Card and status definitions composed from the semantic tags of what the hero owns, knows and remembers.

import type { Rng } from "../core/rng.ts";
import { asPerson } from "../core/state.ts";
import { KANJI, PRINCIPLES, SAPIENTS, SKILL_ARTS } from "../data/semantics.ts";
import type {
  Cap,
  Card,
  CardKind,
  Definition,
  Frame,
  Lean,
  PrincipleEffect,
  Sapient,
  Scale,
  SkillArt,
  State,
  Status,
  StatusEffect,
} from "../types.ts";

export function combatScale(r: Rng): Scale {
  const hp = r.range(30, 60),
    energy = r.range(2, 5);
  const hand = Math.min(6, Math.max(3, energy + r.range(1, 2)));
  const deck = Math.min(15, Math.max(8, hand * 2 + r.range(0, 3)));
  return {
    hp,
    energy,
    hand,
    deck,
    power: Math.round((hp / 45) * 22 * 10) / 10,
  };
}
const per = (scale: Scale) => scale.power / scale.energy;
const amount = (x: number) => Math.max(1, Math.round(x));

const FOE_EFFECTS: StatusEffect[] = ["burnout", "weaken", "expose"];
const SELF_EFFECTS: StatusEffect[] = ["might", "shell", "insight"];
const TRIGGER: Record<StatusEffect, Status["trigger"]> = {
  burnout: "turnStart",
  weaken: "onAttack",
  expose: "onHurt",
  might: "onAttack",
  shell: "turnStart",
  insight: "turnStart",
};
export function makeStatuses(r: Rng, frame: Frame, scale: Scale) {
  const out: Status[] = [];
  for (let i = 0; i < frame.params.statuses; i++) {
    const foe = i % 2 === 0;
    const effect = r.pick(
      (foe ? FOE_EFFECTS : SELF_EFFECTS).filter(
        (e) => !out.some((o) => o.effect === e),
      ),
    );
    const tag = r.pick(frame.principles[i % 2].tags.filter((t) => KANJI[t]));
    const suffix = {
      burnout: "痕",
      weaken: "鎖",
      expose: "印",
      might: "律",
      shell: "殻",
      insight: "兆",
    }[effect];
    const base = per(scale);
    const threshold = effect === "insight" ? r.range(2, 3) : 1;
    const x: Status = {
      id: `st${i}`,
      name: `${r.pick(KANJI[tag])}${suffix}`,
      scope: foe ? "foe" : "self",
      effect,
      tag,
      threshold,
      trigger: TRIGGER[effect],
      amount:
        effect === "insight"
          ? 1
          : amount(
              base *
                {
                  burnout: 0.6,
                  weaken: 0.4,
                  expose: 0.35,
                  might: 0.35,
                  shell: 0.6,
                }[effect],
            ),
      decay: effect === "insight" ? 0 : 1,
      consume: effect === "insight" ? threshold : 0,
      cap: r.range(4, 8),
    };
    if (!out.some((o) => o.name === x.name)) out.push(x);
  }
  return out;
}
// Status effects never add stacks, so automatic triggers cannot feed each other.
export const statusTerminates = (s: Status) =>
  ["burnout", "weaken", "expose", "might", "shell", "insight"].includes(
    s.effect,
  ) &&
  (s.decay > 0 || s.consume > 0) &&
  s.cap > 0;

export const statusValue = (s: Status, stacks: number) =>
  ({
    burnout: s.amount * stacks * 0.8,
    weaken: s.amount * stacks * 1.1,
    expose: s.amount * stacks * 1.8,
    might: s.amount * stacks * 1.8,
    shell: s.amount * stacks * 0.8,
    insight: 4 * (stacks / s.threshold),
  })[s.effect];

interface CardSpec {
  id: string;
  sourceId: string;
  name: string;
  kind: CardKind;
  lean: PrincipleEffect[];
  cost?: number;
  rank?: number;
  caps?: Cap[];
  tags?: string[];
  unique?: boolean;
  passive?: boolean;
  use?: string;
  basic?: boolean;
}
export function makeCard(
  r: Rng,
  ctx: { scale: Scale; statuses: Status[] },
  spec: CardSpec,
): Card {
  const { scale, statuses } = ctx;
  const unit = per(scale);
  const cost =
    spec.cost ??
    r.weighted([0, 1, 2, 3], (c) =>
      c > scale.energy ? 0 : [1, 6, 4, scale.energy > 3 ? 2 : 0][c],
    );
  let budget = (cost === 0 ? 0.55 : cost * 1.08) * unit * (spec.rank ?? 1);
  const card: Card = {
    id: spec.id,
    sourceId: spec.sourceId,
    name: spec.name,
    kind: spec.kind,
    cost,
    guard: null,
    effects: [],
    drawbacks: [],
    caps: spec.caps ?? [],
    tags: spec.tags ?? [],
    unique: spec.unique ?? true,
    passive: Boolean(spec.passive),
    use: spec.use ?? null,
  };
  if (spec.passive) {
    // companion that acts every turn without occupying the deck
    const op = r.pick(["block", "damage", "heal"] as const);
    return {
      ...card,
      cost: 0,
      effects: [
        {
          op,
          target: op === "damage" ? "foe" : "self",
          fixedAmount: amount(unit * (op === "heal" ? 0.25 : 0.4)),
        },
      ],
    };
  }
  const plain = spec.basic;
  if (!plain && r.chance(0.18)) {
    const s = r.pick(statuses);
    if (s) {
      card.guard = {
        holder: s.scope === "foe" ? "foe" : "self",
        statusId: s.id,
        min: 1,
      };
      budget *= 1.45;
    }
  }
  if (!plain && cost > 0 && r.chance(0.14)) {
    const loss = amount(scale.hp * 0.05);
    card.drawbacks.push({ op: "lose", target: "self", fixedAmount: loss });
    budget += loss * 1.3;
  }
  const ops: PrincipleEffect[] = plain
    ? [spec.lean[0]]
    : [
        ...new Set([
          r.pick(spec.lean),
          ...(r.chance(0.75) ? [r.pick(spec.lean)] : []),
          ...(r.chance(0.35)
            ? [r.pick<PrincipleEffect>(["damage", "block", "draw", "status"])]
            : []),
        ]),
      ].slice(0, 3);
  if (!plain && ops.every((o): boolean => o === "energy" || o === "draw"))
    ops.push(r.pick<PrincipleEffect>(["damage", "block"]));
  for (const [i, op] of ops.entries()) {
    const part =
      budget * (ops.length === 1 ? 1 : i === 0 ? 0.6 : 0.4 / (ops.length - 1));
    if (op === "draw")
      card.effects.push({
        op,
        target: "self",
        fixedAmount: Math.max(1, Math.min(3, Math.round(part / (unit * 0.62)))),
      });
    else if (op === "energy")
      card.effects.push({
        op,
        target: "self",
        fixedAmount: Math.max(1, Math.min(cost + 1, Math.round(part / unit))),
      });
    else if (op === "status" && statuses.length) {
      const s = r.pick(statuses);
      const n = Math.max(
        1,
        Math.min(4, Math.round(part / Math.max(1, statusValue(s, 1)))),
      );
      card.effects.push({
        op,
        target: s.scope,
        statusId: s.id,
        fixedAmount: n,
      });
    } else if (op === "heal")
      card.effects.push({
        op,
        target: "self",
        fixedAmount: amount(part * 0.7),
      });
    else if (op === "block")
      card.effects.push({
        op,
        target: "self",
        fixedAmount: amount(part * 1.05),
      });
    else {
      card.effects.push({
        op: "damage",
        target: "foe",
        fixedAmount: amount(part),
      });
      const s =
        statuses.length && !plain && r.chance(0.35) ? r.pick(statuses) : null;
      if (s)
        card.effects.push({
          op: "damage",
          target: "foe",
          fixedAmount: amount(part * 0.7),
          when: { holder: s.scope, statusId: s.id, min: 1 },
          consume: r.chance(0.5) ? 1 : 0,
        });
    }
  }
  card.effects = card.effects.slice(0, 3);
  // Refunding the full cost and replacing itself would make a free loop.
  const energy = card.effects.find((e) => e.op === "energy");
  if (energy && card.effects.some((e) => e.op === "draw"))
    energy.fixedAmount = Math.max(1, Math.min(energy.fixedAmount, cost));
  if (
    energy &&
    energy.fixedAmount >= cost &&
    card.effects.some((e) => e.op === "draw")
  )
    card.effects = card.effects.filter((e) => e.op !== "draw");
  return card;
}

const gearLean: Record<Lean, PrincipleEffect[]> = {
  damage: ["damage", "damage", "status"],
  block: ["block", "block", "status"],
  heal: ["heal", "block"],
  draw: ["draw", "damage"],
  energy: ["energy", "status", "block"],
};
export const principleOf = (id: string) => PRINCIPLES.find((p) => p.id === id);
export const artOf = (op: SkillArt) => SKILL_ARTS.find((a) => a.op === op);

// Builds every card that this world can offer. Keys are card definition IDs.
export function makeCards(
  rngFor: (id: string) => Rng,
  b: { S: State; def: Definition },
) {
  const { S, def } = b,
    { frame, scale, statuses } = def;
  const ctx = { scale, statuses },
    cards: Record<string, Card> = {};
  const put = (spec: CardSpec) => {
    const c = makeCard(rngFor(spec.id), ctx, spec);
    cards[c.id] = c;
    return c;
  };
  const hero = asPerson(S, def.hero),
    sap = SAPIENTS.find((s) => s.id === hero.sapient) as Sapient;
  put({
    id: "cd:strike",
    sourceId: hero.id,
    name: sap.body[0],
    kind: "basic",
    cost: 1,
    lean: ["damage"],
    basic: true,
    unique: false,
  });
  put({
    id: "cd:guard",
    sourceId: hero.id,
    name: sap.guard,
    kind: "basic",
    cost: 1,
    lean: ["block"],
    basic: true,
    unique: false,
  });
  const brokenNow = Object.values(S.ents)
    .filter((e) => e.kind === "facility")
    .filter((e) => e.props.broken)
    .map((e) => e.principle);
  for (const p of frame.principles) {
    const lean = p.effects;
    const heroKnows = hero.skills.includes(p.id);
    // What the hero could already mend would not be a problem; that lesson must come from elsewhere.
    const caps =
      heroKnows && brokenNow.includes(p.id)
        ? []
        : [{ op: "mend", filter: { tag: p.id } }];
    put({
      id: `cd:sk:${p.id}`,
      sourceId: `skill:${p.id}`,
      name: p.skill,
      kind: "skill",
      lean,
      caps,
      tags: p.tags,
      unique: false,
    });
    put({
      id: `cd:sx:${p.id}`,
      sourceId: `skill:${p.id}`,
      name: p.strike,
      kind: "skill",
      lean: ["damage", "status"],
      tags: p.tags,
      unique: false,
      rank: 1.05,
    });
    put({
      id: `cd:sw:${p.id}`,
      sourceId: `skill:${p.id}`,
      name: p.ward,
      kind: "skill",
      lean: ["block", "status"],
      tags: p.tags,
      unique: false,
      rank: 1.05,
    });
  }
  for (const a of SKILL_ARTS)
    put({
      id: `cd:art:${a.op}`,
      sourceId: `art:${a.op}`,
      name: a.word,
      kind: "skill",
      lean: a.effects,
      caps: [{ op: a.op }],
      use: a.use,
      tags: a.tags,
    });
  for (const e of Object.values(S.ents)) {
    if (e.kind === "item" && e.battle)
      put({
        id: `cd:it:${e.id}`,
        sourceId: e.id,
        name: e.name,
        kind: "item",
        lean: gearLean[e.lean ?? "block"],
        rank: 1.2,
        tags: e.tags,
      });
    if (e.kind === "person" && !e.protagonist && !e.historic) {
      const p = principleOf(e.skills[0]);
      const passive = rngFor(`passive:${e.id}`).chance(0.35);
      put({
        id: `cd:pe:${e.id}`,
        sourceId: e.id,
        name: `${e.name}の${passive ? "支え" : "加勢"}`,
        kind: "person",
        lean: p
          ? p.effects
          : e.drives.aggression > 0.5
            ? ["damage", "status"]
            : ["heal", "block", "draw"],
        rank: 1.25,
        passive,
        tags: e.tags,
      });
    }
  }
  // Experiences: remembered as cards when the hero has actually done such a thing.
  for (const [kind, name, lean] of [
    ["mend", "直した手応え", ["block", "energy"]],
    ["bond", "交わした約束", ["heal", "draw"]],
    ["fight", "修羅場の勘", ["damage", "draw"]],
    ["truth", "暴いた真実", ["status", "damage"]],
    ["loss", "忘れがたい痛み", ["damage", "status"]],
  ] satisfies [string, string, PrincipleEffect[]][])
    put({
      id: `cd:ex:${kind}`,
      sourceId: `memory:${kind}`,
      name,
      kind: "memory",
      lean,
      rank: 1.15,
    });
  // Each status needs somebody who applies it and somebody who exploits it.
  for (const s of statuses) {
    const lists = Object.values(cards).filter(
      (c) => c.kind === "skill" && !c.id.includes("art"),
    );
    if (
      !Object.values(cards).some((c) =>
        c.effects.some((e) => e.statusId === s.id),
      )
    ) {
      const c = lists[statuses.indexOf(s) % lists.length];
      c.effects = [
        ...c.effects.slice(0, 2),
        { op: "status", target: s.scope, statusId: s.id, fixedAmount: 2 },
      ];
    }
  }
  def.cards = cards;
  def.deck = startingDeck(b);
  return cards;
}

function startingDeck(b: { S: State; def: Definition }) {
  const { S, def } = b,
    hero = asPerson(S, def.hero),
    { deck, hand, energy } = def.scale;
  const list = Object.values(S.rels)
    .filter(
      (x) => x.type === "ownedBy" && x.to === hero.id && S.ents[x.from].battle,
    )
    .map((x) => `cd:it:${x.from}`);
  for (const a of hero.arts) list.push(`cd:art:${a}`);
  for (const p of hero.skills.slice(0, 2))
    list.push(`cd:sk:${p}`, `cd:sx:${p}`, `cd:sw:${p}`);
  const cards = list.slice(0, deck - 4);
  while (cards.length < deck)
    cards.push((deck - cards.length) % 5 < 3 ? "cd:strike" : "cd:guard");
  const usable = cards.filter(
    (c) => !def.cards[c].guard && def.cards[c].cost <= energy,
  ).length;
  def.accident = brickRate(cards.length, usable, hand);
  return cards;
}
// Chance that an opening hand holds nothing playable.
export function brickRate(n: number, k: number, h: number) {
  if (n - k < h) return 0;
  let p = 1;
  for (let i = 0; i < h; i++) p *= (n - k - i) / (n - i);
  return p;
}
export function upgraded(card: Card, level = 0): Card {
  if (!level) return card;
  const cheaper = level >= 3 && card.cost > 1;
  return {
    ...card,
    name: `${card.name}＋${level > 1 ? level : ""}`,
    cost: cheaper ? card.cost - 1 : card.cost,
    effects: card.effects.map((e) =>
      ["damage", "block", "heal"].includes(e.op)
        ? {
            ...e,
            fixedAmount: Math.max(
              e.fixedAmount + level,
              Math.round(e.fixedAmount * (1 + 0.25 * level)),
            ),
          }
        : e,
    ),
  };
}
