// Combat state machine. All transitions are deterministic given the battle state.

import { canonical, derive, Rng } from "../core/rng.ts";
import type {
  Battle,
  BattleNote,
  Card,
  CardInstance,
  Command,
  Definition,
  Effect,
  Enemy,
  Side,
  Status,
  StatusCondition,
} from "../types.ts";
import { upgraded } from "./cards.ts";

export const cardOf = (def: Definition, inst: CardInstance) =>
  upgraded(def.cards[inst.defId], inst.numericUpgrades);
const statusOf = (def: Definition, id: string | undefined) =>
  def.statuses.find((s) => s.id === id) as Status;

export function startBattle(
  def: Definition,
  deck: CardInstance[],
  enemy: Enemy,
  battleId: string,
  seeds: { v: number; w: number; p: number },
) {
  const passives = deck.filter((c) => def.cards[c.defId].passive);
  const active = deck.filter((c) => !def.cards[c.defId].passive);
  const b: Battle = {
    id: battleId,
    turn: 0,
    phase: "player",
    outcome: null,
    notice: null,
    rng: derive(seeds.v, seeds.w, seeds.p, "shuffle", battleId),
    hero: {
      hp: def.scale.hp,
      max: def.scale.hp,
      block: 0,
      energy: 0,
      statuses: {},
    },
    foe: {
      hp: enemy.ailing ? Math.round(enemy.hp * 0.75) : enemy.hp,
      max: enemy.hp,
      block: 0,
      statuses: {},
    },
    enemy,
    cards: Object.fromEntries(deck.map((c) => [c.id, c])),
    passives: passives.map((c) => c.id),
    draw: active.map((c) => c.id).sort(),
    hand: [],
    discard: [],
    log: [],
    visits: {},
    fired: 0,
  };
  shuffle(b);
  beginTurn(def, b);
  return b;
}
function shuffle(b: Battle) {
  const r = new Rng(b.rng);
  b.draw = r.shuffle(b.draw);
  b.rng = r.state;
}
function drawCards(b: Battle, n: number) {
  for (let i = 0; i < n; i++) {
    if (!b.draw.length) {
      if (!b.discard.length) return;
      b.draw = b.discard;
      b.discard = [];
      shuffle(b);
    }
    b.hand.push(b.draw.pop() as string);
  }
}
const note = (b: Battle, text: BattleNote) => {
  b.log.push(text);
  if (b.log.length > 40) b.log.shift();
};
const meets = (b: Battle, me: Side, c: StatusCondition) => {
  const h = c.holder === "foe" ? (me === "hero" ? b.foe : b.hero) : b[me];
  return (h.statuses[c.statusId] ?? 0) >= c.min;
};

function hurt(
  def: Definition,
  b: Battle,
  who: Side,
  n: number,
  attack: boolean,
) {
  const t = b[who];
  if (attack)
    for (const s of def.statuses)
      if (s.effect === "expose" && (t.statuses[s.id] ?? 0) >= s.threshold)
        n += s.amount;
  const absorbed = Math.min(t.block, n);
  t.block -= absorbed;
  t.hp = Math.max(0, t.hp - (n - absorbed));
  return n - absorbed;
}
function applyEffect(
  def: Definition,
  b: Battle,
  me: Side,
  e: Effect,
  label: string,
) {
  if (b.outcome) return;
  if (e.when && !meets(b, me, e.when)) return;
  const other = me === "hero" ? "foe" : "hero";
  const who = e.target === "foe" ? other : me;
  if (e.when && e.consume) {
    const h = e.when.holder === "foe" ? b[other] : b[me];
    h.statuses[e.when.statusId] -= e.consume;
  }
  if (e.op === "damage") {
    let n = e.fixedAmount;
    for (const s of def.statuses)
      if ((b[me].statuses[s.id] ?? 0) >= s.threshold) {
        if (s.effect === "might") n += s.amount;
        if (s.effect === "weaken") n = Math.max(0, n - s.amount);
      }
    const guard = b[who].block,
      lost = hurt(def, b, who, n, true);
    note(b, {
      side: me,
      label,
      op: "damage",
      n: lost,
      // Not n - lost, which would miss what being exposed adds.
      blocked: guard - b[who].block,
    });
  } else if (e.op === "block") b[who].block += e.fixedAmount;
  else if (e.op === "heal")
    b[who].hp = Math.min(b[who].max, b[who].hp + e.fixedAmount);
  else if (e.op === "draw") drawCards(b, e.fixedAmount);
  else if (e.op === "energy") b.hero.energy += e.fixedAmount;
  else if (e.op === "lose") b[who].hp = Math.max(0, b[who].hp - e.fixedAmount);
  else if (e.op === "status") {
    const s = statusOf(def, e.statusId);
    b[who].statuses[s.id] = Math.min(
      s.cap,
      (b[who].statuses[s.id] ?? 0) + e.fixedAmount,
    );
  }
  if (e.op !== "damage" && e.op !== "draw")
    note(b, {
      side: me,
      label,
      op: e.op,
      n: e.fixedAmount,
      statusId: e.statusId,
    });
  judge(b);
}
function judge(b: Battle) {
  // a double knockout counts as the hero's defeat
  if (b.hero.hp <= 0) b.outcome = "lost";
  else if (b.foe.hp <= 0) b.outcome = "won";
}
function turnStartStatuses(def: Definition, b: Battle, me: Side) {
  for (const s of def.statuses) {
    if (s.trigger !== "turnStart" || (b[me].statuses[s.id] ?? 0) < s.threshold)
      continue;
    b.fired++;
    if (s.effect === "burnout") {
      const n = hurt(def, b, me, s.amount, false);
      note(b, { side: me, label: s.name, op: "burn", n });
    }
    if (s.effect === "shell") b[me].block += s.amount;
    if (s.effect === "insight" && me === "hero") {
      b.hero.energy += s.amount;
      drawCards(b, 1);
    }
    if (s.consume) b[me].statuses[s.id] -= s.consume;
    judge(b);
  }
}
const decay = (def: Definition, b: Battle, me: Side) => {
  for (const s of def.statuses)
    if (b[me].statuses[s.id])
      b[me].statuses[s.id] = Math.max(0, b[me].statuses[s.id] - s.decay);
};

function beginTurn(def: Definition, b: Battle) {
  b.turn++;
  b.phase = "player";
  b.visits = {};
  b.hero.block = 0;
  b.hero.energy = def.scale.energy;
  drawCards(b, def.scale.hand);
  turnStartStatuses(def, b, "hero");
  for (const id of b.passives)
    for (const e of cardOf(def, b.cards[id]).effects)
      applyEffect(def, b, "hero", e, cardOf(def, b.cards[id]).name);
}
function enemyPhase(def: Definition, b: Battle) {
  decay(def, b, "hero");
  b.foe.block = 0;
  turnStartStatuses(def, b, "foe");
  const i = (b.turn - 1) % b.enemy.pattern.length;
  for (const e of b.enemy.pattern[i])
    applyEffect(def, b, "foe", e, b.enemy.provenance[i]);
  if (!b.outcome) decay(def, b, "foe");
}
// Runs the enemy's coming action on a copy, exactly as it would resolve if the turn ended now.
export function preview(def: Definition, battle: Battle) {
  const b = structuredClone(battle);
  const hp = b.hero.hp,
    foeHp = b.foe.hp;
  const slot = b.enemy.pattern[(b.turn - 1) % b.enemy.pattern.length];
  b.discard.push(...b.hand);
  b.hand = [];
  enemyPhase(def, b);
  return {
    effects: slot,
    move: b.enemy.provenance[(b.turn - 1) % b.enemy.pattern.length],
    hpLoss: hp - b.hero.hp,
    foeLoss: Math.max(0, foeHp - b.foe.hp),
    foeBlock: b.foe.block,
    lethal: b.outcome === "lost",
    foeFalls: b.outcome === "won",
    after: b,
  };
}
export function playable(
  def: Definition,
  b: Battle,
  id: string,
):
  | { ok: true; card: Card; why?: undefined }
  | { ok: false; why: "not-in-hand" | "energy" | "guard" } {
  if (b.outcome || !b.hand.includes(id))
    return { ok: false, why: "not-in-hand" };
  const c = cardOf(def, b.cards[id]);
  if (c.cost > b.hero.energy) return { ok: false, why: "energy" };
  if (c.guard && !meets(b, "hero", c.guard)) return { ok: false, why: "guard" };
  return { ok: true, card: c };
}
export function reduceBattle(def: Definition, battle: Battle, cmd: Command) {
  const b = structuredClone(battle);
  if (b.outcome) return b;
  if (cmd.type === "play") {
    const p = playable(def, b, cmd.card);
    if (!p.ok) return battle;
    b.notice = null;
    b.hand.splice(b.hand.indexOf(cmd.card), 1);
    b.hero.energy -= p.card.cost;
    note(b, { side: "hero", label: p.card.name, op: "use" });
    for (const e of [...p.card.effects, ...p.card.drawbacks])
      applyEffect(def, b, "hero", e, p.card.name);
    b.discard.push(cmd.card);
    // Same visible situation again within one turn means the manual loop makes no progress.
    const key = String(
      derive(
        canonical([
          b.hero,
          b.foe,
          [...b.hand].sort(),
          [...b.draw].sort(),
          [...b.discard].sort(),
        ]),
      ),
    );
    b.visits[key] = (b.visits[key] ?? 0) + 1;
    if (b.visits[key] > 1) b.notice = "loop";
  } else if (cmd.type === "endTurn") {
    b.discard.push(...b.hand);
    b.hand = [];
    enemyPhase(def, b);
    if (!b.outcome) beginTurn(def, b);
  }
  return b;
}
