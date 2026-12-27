// Fits the beasts of the past to the deck that the story begins with. How hard the same beast is differs
// widely between worlds, since decks do. This happens once, so a beast never grows along with the hero.

import { playable, reduceBattle, startBattle } from "../combat/battle.ts";
import { makeEnemy } from "../combat/enemies.ts";
import type { CardInstance, Definition } from "../types.ts";
import { eventBeasts } from "./beasts.ts";
import { asCreature } from "./support.ts";

// Stronger than anything on the road, whose danger ends at 3, however weak the deck is.
const LEAST = 3.1,
  MOST = 5.5;
// The share of health that a careless player keeps on average, counting a defeat as none.
const SPARED = 0.3;
const FIGHTS = 12,
  HALVINGS = 5;

// Plays whatever comes first, so it stays well below what a thinking player can do.
export function carelessFight(def: Definition, beast: string, round: number) {
  const deck = def.deck.map(
    (defId, i): CardInstance => ({
      id: `cc${String(i).padStart(2, "0")}`,
      defId,
      numericUpgrades: 0,
      ownedBy: def.hero,
      sourceLink: def.cards[defId].sourceId,
    }),
  );
  let b = startBattle(
    def,
    deck,
    makeEnemy(def, def.initial, beast),
    `ordeal:${beast}`,
    { v: def.version, w: def.worldSeed, p: round },
  );
  while (!b.outcome && b.turn <= 40) {
    // The same situation twice within a turn means that the cards at hand lead nowhere.
    const card = Object.values(b.visits).some((n) => n > 1)
      ? undefined
      : b.hand.find((id) => playable(def, b, id).ok);
    b = reduceBattle(
      def,
      b,
      card ? { type: "play", card } : { type: "endTurn" },
    );
  }
  return { won: b.outcome === "won", spared: b.hero.hp / b.hero.max };
}

export function fitBeasts(def: Definition) {
  for (const c of eventBeasts(def.initial)) {
    const e = asCreature(def.initial, c);
    let low = LEAST,
      high = MOST;
    for (let i = 0; i < HALVINGS; i++) {
      e.danger = (low + high) / 2;
      let spared = 0;
      for (let k = 0; k < FIGHTS; k++) {
        const x = carelessFight(def, c, k);
        spared += x.won ? x.spared : 0;
      }
      if (spared / FIGHTS > SPARED) low = e.danger;
      else high = e.danger;
    }
    e.danger = Math.round(((low + high) / 2) * 100) / 100;
  }
}
