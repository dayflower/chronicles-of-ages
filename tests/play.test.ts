import assert from "node:assert/strict";
import test from "node:test";
import { preview, reduceBattle, startBattle } from "../src/combat/battle.ts";
import { upgraded } from "../src/combat/cards.ts";
import { makeEnemy } from "../src/combat/enemies.ts";
import { canonical } from "../src/core/rng.ts";
import {
  applyOp,
  asFacility,
  asItem,
  asPerson,
  feels,
  isFree,
  loserOf,
  ofKind,
  one,
  siteOfPlace,
  to,
} from "../src/core/state.ts";
import { editProperty, inspect } from "../src/debug/inspect.ts";
import { parseSave, SaveError, toSave } from "../src/persistence/storage.ts";
import { cheapestOffer } from "../src/simulation/actions.ts";
import { cardView, project } from "../src/simulation/project.ts";
import { resolveText } from "../src/simulation/resolve.ts";
import {
  manualOffer,
  reduce,
  situations,
  start,
  syncDeck,
} from "../src/simulation/session.ts";
import type { Command, Definition, Session } from "../src/types.ts";
import { actionsOf, must, present, walk, world } from "./helpers.ts";

test("long random walks keep every invariant", () => {
  for (const w of [2, 4]) {
    const d = world(w);
    for (const k of ["a", "b"])
      walk(d, start(d, 5), 140, `${w}${k}`, (_ses, cmd, res) => {
        const S = res.session.S;
        for (const r of Object.values(S.rels))
          assert.ok(S.ents[r.from] && S.ents[r.to]);
        for (const p of ofKind(S, "person")) {
          assert.ok((S.ents[p].props.coin ?? 0) >= 0);
          if (!S.ents[p].props.alive)
            assert.equal(to(S, "accompanies", p).length, 0);
        }
        for (const c of res.session.deck)
          if (d.cards[c.defId].kind === "item")
            assert.ok(S.rels[`ownedBy:${d.cards[c.defId].sourceId}>${d.hero}`]);
        if (cmd.type === "act")
          assert.ok(!res.error, "an enabled choice can always be carried out");
        if (cmd.type === "move" && !res.error)
          assert.ok(res.changes.length === 0, "travel itself changes nothing");
        const acts: Record<string, number> = {};
        for (const c of res.changes)
          if (
            c.actor !== d.hero &&
            !["part", "thanks", "give", "notice"].includes(c.kind)
          ) {
            const q = `${c.intervention}|${c.actor}`;
            acts[q] = (acts[q] ?? 0) + 1;
            assert.equal(acts[q], 1, "one voluntary act per person");
          }
      });
  }
});
// The hero stands next to the lost item, and its loser is somewhere else.
function besideLost(w: number, role?: string) {
  const d = world(w),
    s = start(d, 1),
    S = s.S,
    i = present(
      ofKind(S, "item").find(
        (x) => loserOf(S, x) && (!role || asItem(S, x).role === role),
      ),
    ),
    p = present(loserOf(S, i));
  s.pending = null;
  standAt(s, d, present(one(S, "at", i)));
  return { d, s, i, p };
}
const standAt = (s: Session, d: Definition, place: string) =>
  applyOp(s.S, { op: "move", type: "at", from: d.hero, to: place }, []);
const lostWorld = (role: string) =>
  present(
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].find((w) => {
      const S = world(w).initial;
      return ofKind(S, "item").some(
        (i) => loserOf(S, i) && asItem(S, i).role === role,
      );
    }),
  );
const pickUp = (d: Definition, s: Session, i: string, n: number) => {
  const e = present(situations(s, d).find((x) => x.target === i));
  return must(
    d,
    must(d, s, { type: "act", target: i, action: e.actions[n].id }),
    {
      type: "close",
    },
  );
};
const meet = (d: Definition, s: Session, p: string) => {
  standAt(s, d, siteOfPlace(s.S, p));
  return present(
    situations(s, d, true)
      .filter((x) => x.target === p)
      .flatMap((x) => x.actions)
      .find((a) => a.kind === "give" && loserOf(s.S, a.target as string) === p),
  );
};

test("at most one find is missed by somebody, and never a means to an ending", () => {
  for (const w of [0, 1, 2, 3, 4, 5]) {
    const d = world(w),
      S = d.initial,
      lost = ofKind(S, "item").filter((i) => loserOf(S, i));
    assert.ok(lost.length <= 1);
    for (const i of lost) {
      assert.ok(["gear", "goods"].includes(asItem(S, i).role));
      assert.notEqual(loserOf(S, i), d.hero);
      assert.notEqual(siteOfPlace(S, present(loserOf(S, i))), one(S, "at", i));
    }
  }
});
test("a missed find offers two ways with their price; an ordinary one is simply picked up", () => {
  const { d, s, i, p } = besideLost(lostWorld("gear"));
  s.seen = s.seen.filter((x) => x !== p);
  const e = present(situations(s, d).find((x) => x.target === i));
  assert.equal(e.actions.length, 2);
  for (const a of e.actions) assert.ok(a.notes.length);
  s.pending = { type: "event", target: i };
  const name = asPerson(s.S, p).name;
  assert.ok(
    !JSON.stringify(project(s, d)).includes(name),
    "a stranger stays unnamed",
  );
  s.seen.push(p);
  assert.ok(JSON.stringify(project(s, d)).includes(name));
  s.S.ents[p].props.alive = false;
  const plain = present(situations(s, d).find((x) => x.target === i));
  assert.equal(plain.actions.length, 1);
});
test("an entrusted item is no card and no payment, and brings trust when returned", () => {
  const { d, s: s0, i, p } = besideLost(lostWorld("gear"));
  let s = pickUp(d, s0, i, 0);
  assert.equal(one(s.S, "ownedBy", i), d.hero);
  assert.ok(!s.deck.some((c) => c.defId === `cd:it:${i}`));
  const v = project(s, d),
    item = v.mode === "field" ? v.items.find((x) => x.id === i) : null;
  assert.equal(item?.tradable, false);
  assert.equal(item?.battle, false);
  assert.ok(
    !manualOffer(
      s,
      d,
      { consent: p, tradable: true, price: 0 },
      { coin: 0, items: [i] },
    ).ok,
  );
  const free = structuredClone(s);
  free.S.ents[p].props.alive = false;
  syncDeck(free, d);
  assert.ok(
    free.deck.some((c) => c.defId === `cd:it:${i}`),
    "with its loser dead it can be used",
  );
  const before = feels(s.S, p, d.hero),
    back = meet(d, s, p);
  s = must(d, s, { type: "open", target: p });
  s = must(d, s, { type: "act", action: back.id });
  assert.equal(one(s.S, "ownedBy", i), p);
  assert.equal(loserOf(s.S, i), null);
  assert.equal(feels(s.S, p, d.hero) - before, 37);
});
test("an item kept for oneself works at once, is noticed only once and earns little when returned", () => {
  const { d, s: s0, i, p } = besideLost(lostWorld("gear"));
  let s = pickUp(d, s0, i, 1);
  assert.ok(s.deck.some((c) => c.defId === `cd:it:${i}`));
  const back = meet(d, s, p);
  s.S.ents[d.hero].props.coin = 0;
  assert.ok(
    !JSON.stringify(cheapestOffer(s.S, d, p, 5).ops).includes(`"${i}"`),
    "no payment to its loser",
  );
  assert.ok(
    !manualOffer(
      s,
      d,
      { consent: p, tradable: true, price: 0 },
      { coin: 0, items: [i] },
    ).ok,
  );
  // Returned before anything else happens: only the wish itself counts.
  const quick = must(d, must(d, s, { type: "open", target: p }), {
    type: "act",
    action: back.id,
  });
  assert.equal(feels(quick.S, p, d.hero) - feels(s.S, p, d.hero), 12);
  const notices = (x: Session) =>
    x.history.filter((c) => c.kind === "notice").length;
  s = must(d, s, { type: "open", target: p });
  assert.equal(notices(s), 0, "looking alone changes nothing");
  s = must(d, s, { type: "close" });
  // Any deed in front of the loser reveals it; a planted coarse find serves as one.
  for (const [n, id] of ["it98", "it99"].entries()) {
    const place = siteOfPlace(s.S, p);
    applyOp(
      s.S,
      {
        op: "create",
        entity: {
          id,
          kind: "item",
          role: "goods",
          name: "小石",
          noun: "小石",
          tags: [],
          worth: 1,
          props: {},
        },
      },
      [],
    );
    applyOp(s.S, { op: "link", type: "at", from: id, to: place }, []);
    const was = feels(s.S, p, d.hero);
    s = pickUp(d, s, id, 0);
    assert.equal(notices(s), 1);
    assert.equal(feels(s.S, p, d.hero) - was, n ? 0 : -20);
  }
  assert.ok(parseSave(JSON.stringify(toSave(d, s))));
});
test("the story opens on the reason to move, and leaves what is going on here to be picked", () => {
  for (const w of [2, 4]) {
    const d = world(w),
      s = start(d, 1),
      v = project(s, d);
    assert.ok(v.mode === "field" && v.pending?.type === "opening");
    const wish = present(
      asPerson(s.S, d.hero).values.find(
        (x) =>
          x.id === s.endings.find((e) => e.type === "own")?.goals[0].valueId,
      ),
    );
    assert.ok(v.pending.text.endsWith(resolveText(s, d, wish)));
    assert.ok([...v.place.people, ...v.things].some((x) => x.count));
    assert.equal(must(d, s, { type: "close" }).pending, null);
  }
});
test("one world, two choices, two futures", () => {
  for (const w of [4, 12]) {
    const d = world(w),
      futures = new Set();
    for (const k of ["p", "q", "r", "s"]) {
      const s = walk(d, start(d, 1), 180, k);
      futures.add(
        canonical(s.endings.map((e) => [e.title ?? e.id, e.satisfied, e.lost])),
      );
    }
    assert.ok(futures.size > 1, `world ${w}`);
  }
});
test("keys stay out of the deck; owned arts work before being drawn and vanish with their only source", () => {
  const d = world(4),
    s = start(d, 1);
  applyOp(
    s.S,
    {
      op: "create",
      entity: {
        id: "it99",
        kind: "item",
        role: "key",
        name: "鍵",
        noun: "鍵",
        tags: ["key"],
        worth: 1,
        props: {},
      },
    },
    [],
  );
  const n = s.deck.length;
  applyOp(s.S, { op: "link", type: "ownedBy", from: "it99", to: d.hero }, []);
  syncDeck(s, d);
  assert.equal(s.deck.length, n);
  const art = present(asPerson(d.initial, d.hero).arts)[0],
    has = () => asPerson(s.S, d.hero).caps.some((c) => c.op === art);
  assert.ok(has());
  const copy = {
    ...present(s.deck.find((c) => c.defId === `cd:art:${art}`)),
    id: "ci-x",
  };
  s.deck.push(copy);
  s.deck = s.deck.filter((c) => c.defId !== copy.defId || c.id === "ci-x");
  syncDeck(s, d);
  assert.ok(has(), "another copy keeps the ability");
  s.deck = s.deck.filter((c) => c.id !== "ci-x");
  syncDeck(s, d);
  assert.ok(!has());
});
const foeOf = (d: Definition) =>
  makeEnemy(
    d,
    d.initial,
    present(
      ofKind(d.initial, "person").find(
        (p) => p !== d.hero && d.initial.ents[p].props.alive,
      ),
    ),
  );
test("forecast equals the resolved enemy turn and follows each card", () => {
  const d = world(2);
  let b = startBattle(d, start(d, 1).deck, foeOf(d), "bt1", {
      v: 1,
      w: 2,
      p: 1,
    }),
    checked = 0;
  for (let i = 0; i < 60 && !b.outcome; i++) {
    const id = b.hand.find(
      (c) => reduceBattle(d, b, { type: "play", card: c }) !== b,
    );
    if (id && i % 3) {
      b = reduceBattle(d, b, { type: "play", card: id });
      continue;
    }
    const p = preview(d, b),
      before = b.hero.hp,
      next = reduceBattle(d, b, { type: "endTurn" });
    if (next.outcome) {
      assert.equal(p.lethal, next.outcome === "lost");
    } else if (
      !d.cards[b.cards[b.passives[0]]?.defId] &&
      !next.hero.statuses.st0
    ) {
      assert.equal(before - next.hero.hp, p.hpLoss);
      checked++;
    }
    b = next;
  }
  assert.ok(checked > 0);
});
// The session just before the first command of this type on any of a few random walks.
function before(
  d: Definition,
  type: Command["type"],
  steps: number,
  k: string,
) {
  const hits: Session[] = [];
  for (let i = 0; i < 6 && !hits.length; i++)
    walk(d, start(d, 5), steps, `${k}${i}`, (ses, cmd) => {
      if (cmd.type === type) hits.push(ses);
    });
  return hits[0] ?? null;
}
test("retry repeats the same hand, retreat restores the moment before", () => {
  const d = world(4),
    pre = before(d, "fight", 160, "fight");
  assert.ok(pre, "a fight was found");
  const a = must(d, pre, { type: "fight" }),
    fight = present(a.battle);
  let mid = a;
  for (let i = 0; i < 2 && !mid.battle?.outcome; i++)
    mid = must(d, mid, { type: "endTurn" });
  if (mid.battle?.outcome !== "won") {
    const again = must(d, mid, { type: "retry" });
    assert.deepEqual(again.battle?.hand, fight.hand);
    assert.deepEqual(again.battle?.draw, fight.draw);
    const back = must(d, mid, { type: "retreat" });
    assert.equal(back.battle, null);
    assert.equal(canonical(back.S), canonical(pre.S));
  }
  const r = parseSave(JSON.stringify(toSave(d, mid)));
  assert.equal(r.session.battle, null);
  assert.equal(r.session.pending?.type, "prepare");
  assert.deepEqual(
    must(d, r.session, { type: "fight" }).battle?.hand,
    fight.hand,
  );
});
test("the shown hand groups copies and leaves the drawn order alone", () => {
  let split = 0;
  for (const w of [2, 4]) {
    const d = world(w),
      pre = before(d, "fight", 160, "fight");
    if (!pre) continue;
    let ses = must(d, pre, { type: "fight" });
    for (let i = 0; i < 4 && !ses.battle?.outcome; i++) {
      const b = present(ses.battle),
        drawn = [...b.hand],
        vm = project(ses, d);
      assert.ok(vm.mode === "battle");
      const shown = vm.battle.hand.map((c) => c.id),
        runs = (ids: string[]) =>
          ids.filter(
            (id, n) => !n || b.cards[id].defId !== b.cards[ids[n - 1]].defId,
          ).length,
        kinds = new Set(drawn.map((id) => b.cards[id].defId)).size;
      assert.deepEqual([...shown].sort(), [...drawn].sort());
      assert.equal(runs(shown), kinds);
      assert.deepEqual(b.hand, drawn);
      if (runs(drawn) > kinds) split++;
      ses = must(d, ses, { type: "endTurn" });
    }
  }
  assert.ok(split > 0, "a drawn hand with separated copies was found");
});
test("the forecasts of cards and of the enemy's move come true", () => {
  let cards = 0,
    blows = 0;
  for (const w of [2, 4]) {
    const d = world(w),
      pre = before(d, "fight", 160, "fight");
    if (!pre) continue;
    let ses = must(d, pre, { type: "fight" });
    for (let i = 0; i < 12 && !ses.battle?.outcome; i++) {
      const vm = project(ses, d);
      assert.ok(vm.mode === "battle");
      for (const c of vm.battle.hand) {
        assert.equal(Boolean(c.forecast), c.ok);
        if (!c.forecast) continue;
        const after = present(
          must(d, ses, { type: "play", card: c.id }).battle,
        );
        assert.equal(c.forecast.foe.hp, after.foe.hp);
        assert.equal(c.forecast.hero.hp, after.hero.hp);
        cards++;
      }
      const card = vm.battle.hand.find((c) => c.ok);
      if (card && i % 2) {
        ses = must(d, ses, { type: "play", card: card.id });
        continue;
      }
      const guard = vm.battle.hero.block,
        blow = present(vm.battle.intent)
          .signs.filter((s) => s.op === "damage")
          .reduce((sum, s) => sum + s.n, 0);
      if (blow) {
        assert.equal(
          present(vm.battle.intent).hpLoss,
          Math.min(vm.battle.hero.hp, Math.max(0, blow - guard)),
        );
        blows++;
      }
      ses = must(d, ses, { type: "endTurn" });
    }
  }
  assert.ok(cards > 0 && blows > 0);
});
test("a pending interception survives a JSON round trip", () => {
  let hit: Session | null = null,
    d = world(7);
  for (const w of [7, 10, 21, 23, 24]) {
    d = world(w);
    hit = before(d, "respond", 130, "stop");
    if (hit) break;
  }
  assert.ok(hit, "an interception was found");
  const loaded = parseSave(JSON.stringify(toSave(d, hit)));
  const x = must(d, hit, { type: "respond", option: "allow" }),
    y = must(loaded.definition, loaded.session, {
      type: "respond",
      option: "allow",
    });
  assert.equal(canonical(x.S), canonical(y.S));
  assert.equal(canonical(x.history), canonical(y.history));
});
test("broken or foreign saves are refused", () => {
  const d = world(2),
    good = toSave(d, start(d, 1));
  parseSave(JSON.stringify(good));
  // biome-ignore lint/suspicious/noExplicitAny: these edits break the type on purpose
  const spoil = (fn: (v: any) => void) => {
    const v = structuredClone(good);
    fn(v);
    assert.throws(() => parseSave(JSON.stringify(v)), SaveError);
  };
  spoil((v) => {
    v.generatorVersion = 99;
  });
  spoil((v) => {
    v.session.S.rels["at:x>y"] = {
      id: "at:x>y",
      type: "at",
      from: "x",
      to: "y",
    };
  });
  spoil((v) => {
    v.session.deck[0].defId = "constructor";
  });
  spoil((v) => {
    v.session.endings[0].condition = ["eval", "alert(1)"];
  });
  spoil((v) => {
    v.session.pending = { type: "choose", ops: [{ op: "run" }] };
  });
  spoil((v) => {
    v.session.deck.push(v.session.deck[0]);
  });
  assert.throws(() => parseSave("{"), SaveError);
});
test("several satisfied endings wait for the player, and the chosen one is final", () => {
  const d = world(2);
  let s = start(d, 1);
  for (const e of s.endings) {
    e.discovered = true;
    e.condition = ["eq", ["prop", d.hero, "alive"], ["const", true]];
    e.finalAction.place = siteOfPlace(s.S, d.hero);
  }
  s = must(d, s, { type: "close" });
  assert.equal(s.over, null);
  const last = present(s.endings.at(-1)).id,
    end = must(d, s, { type: "finalize", ending: last });
  assert.equal(end.over?.ending, last);
  assert.ok(reduce(d, end, { type: "close" }).error);
  const v = project(end, d, { disclose: true }),
    plain = project(end, d);
  assert.ok(v.mode === "epilogue" && plain.mode === "epilogue");
  assert.ok(v.epilogue.people.length && v.disclosure?.past.length);
  for (const p of v.epilogue.people) {
    assert.equal(p.look.id, p.id);
    assert.ok(Number.isFinite(p.bond));
  }
  assert.ok(plain.disclosure === null);
});
test("manual offers use the same acceptance rule", () => {
  const d = world(2),
    s = start(d, 1),
    who = ofKind(s.S, "person").find((p) => p !== d.hero),
    a = { consent: who, tradable: true, price: 40 };
  assert.equal(manualOffer(s, d, a, { coin: 0, items: [] }).ok, false);
  assert.equal(manualOffer(s, d, a, { coin: -5, items: [] }).ok, false);
  s.S.ents[d.hero].props.coin = 60;
  assert.equal(manualOffer(s, d, a, { coin: 40, items: [] }).ok, true);
});
test("coin and goods together buy what neither could alone", () => {
  let tried = 0;
  for (const w of [1, 2, 3, 4, 5, 6]) {
    const d = world(w);
    walk(d, start(d, 1), 120, `offer${w}`, (ses) => {
      if (ses.battle || (ses.pending && ses.pending.type !== "event")) return;
      const coin = ses.S.ents[d.hero].props.coin ?? 0,
        items = to(ses.S, "ownedBy", d.hero).map((r) => r.from);
      for (const { target, actions } of situations(ses, d))
        for (const a of actions) {
          if (!a.unaffordable) continue;
          const opened: Session = {
              ...ses,
              pending: { type: "event", target },
            },
            act: Command = { type: "act", action: a.id };
          assert.ok(reduce(d, opened, act).error, "no deal without an offer");
          assert.ok(
            reduce(d, opened, { ...act, offer: { coin: 0, items: [] } }).error,
          );
          const offer = { coin, items };
          if (!manualOffer(ses, d, a, offer).ok) continue;
          const r = reduce(d, opened, { ...act, offer });
          assert.ok(!r.error, r.error ?? "");
          assert.equal(
            r.session.S.ents[present(a.consent)].props.coin,
            (ses.S.ents[present(a.consent)].props.coin ?? 0) + coin,
          );
          tried++;
        }
    });
  }
  assert.ok(tried > 0, "the walks reach such a deal");
});
test("where money exists, a trader with a purse buys what the hero carries", () => {
  let sold = 0;
  for (let w = 1; w <= 12; w++) {
    const d = world(w);
    if (!d.frame.coin) continue;
    const s = start(d, 1),
      q = present(
        ofKind(s.S, "person").find(
          (p) =>
            p !== d.hero &&
            isFree(s.S, p) &&
            asPerson(s.S, p).role === "trader",
        ),
      );
    assert.ok((s.S.ents[q].props.coin ?? 0) >= 40);
    s.pending = null;
    s.queue = [];
    applyOp(
      s.S,
      { op: "move", type: "at", from: q, to: siteOfPlace(s.S, d.hero) },
      [],
    );
    const purse = (S: Session["S"], p: string) => S.ents[p].props.coin ?? 0,
      total = purse(s.S, q) + purse(s.S, d.hero);
    for (const e of situations(s, d))
      for (const a of e.actions) {
        if (e.target !== q || !/で売る$/.test(a.label)) continue;
        const r = reduce(
          d,
          { ...s, pending: { type: "event", target: q } },
          { type: "act", action: a.id },
        );
        assert.ok(!r.error, r.error ?? "");
        assert.ok(purse(r.session.S, d.hero) > purse(s.S, d.hero));
        assert.equal(
          purse(r.session.S, q) + purse(r.session.S, d.hero),
          total,
          "money changes hands and is never made",
        );
        sold++;
      }
  }
  assert.ok(sold > 0);
});
test("a friend hones one card as a favour, then always asks a rising price", () => {
  const d = world(3);
  let s = start(d, 1);
  const here = siteOfPlace(s.S, d.hero),
    q = present(
      ofKind(s.S, "person").find((p) => p !== d.hero && isFree(s.S, p)),
    );
  s.S.ents[q].services = ["hone"];
  assert.ok(d.frame.coin);
  asPerson(s.S, q).drives.profit = 0.1;
  applyOp(s.S, { op: "move", type: "at", from: q, to: here }, []);
  applyOp(s.S, { op: "feel", from: q, to: d.hero, delta: 200 }, []);
  s.pending = null;
  s.queue = [];
  s.S.ents[d.hero].props.coin = 500;
  const offer = (ses: Session) => {
    for (const event of situations(ses, d))
      for (const a of event.actions)
        if (a.special?.type === "hone" && a.means.with === q)
          return { target: event.target, action: a };
    throw new Error("nobody offers to hone");
  };
  const costs: number[] = [];
  for (let i = 0; i < 4; i++) {
    const { target, action } = offer(s),
      before = s.S.ents[d.hero].props.coin ?? 0;
    s = must(d, s, { type: "open", target });
    s = must(d, s, { type: "act", action: action.id });
    // Backing out of the choice must not use up the favour.
    if (!i) {
      s = must(d, s, { type: "choose", card: null });
      assert.deepEqual(s.pending, { type: "event", target });
      s = must(d, s, { type: "open", target });
      s = must(d, s, { type: "act", action: action.id });
    }
    s = must(d, s, { type: "choose", card: s.deck[i].id });
    s = parseSave(JSON.stringify(toSave(d, s))).session;
    costs.push(before - (s.S.ents[d.hero].props.coin ?? 0));
  }
  assert.equal(costs[0], 0);
  assert.ok(costs[1] > 0);
  assert.ok(costs[2] >= costs[1] && costs[3] > costs[1]);
  s.S.ents[d.hero].props.coin = 0;
  const { action } = offer(s);
  assert.ok(action.disabled || action.ops.length, "never free again");
});
test("each person and thing at hand is listed once, with every action kept", () => {
  for (const w of [0, 1, 4, 13]) {
    const d = world(w),
      s = start(d, 1);
    s.pending = null;
    const field = project(s, d);
    assert.ok(field.mode === "field");
    const listed = [...field.place.people, ...field.things].map((x) => x.id);
    assert.equal(new Set(listed).size, listed.length);
    const all = situations(s, d);
    for (const e of all) assert.ok(listed.includes(e.target));
    for (const target of listed) {
      const v = project(must(d, s, { type: "open", target }), d);
      const p = v.mode === "field" ? v.pending : null;
      assert.ok(p?.type === "event" || p?.type === "person");
      const shown = actionsOf(p).map((a) => a.id);
      for (const e of all)
        if (e.target === target)
          for (const a of e.actions) assert.ok(shown.includes(a.id), a.label);
    }
  }
});
test("dealing with a person returns to them after the report, and leaving does not", () => {
  const d = world(1);
  let s = start(d, 1);
  s.pending = null;
  const talk = present(situations(s, d).find((e) => e.topic === "talk")),
    { target } = talk;
  s = must(d, s, { type: "open", target });
  s = must(d, s, { type: "act", action: talk.actions[0].id });
  for (let i = 0; i < 20 && s.pending && s.pending.type !== "event"; i++)
    s = must(
      d,
      s,
      s.pending.type === "offer"
        ? { type: "offer", accept: false }
        : s.pending.type === "intercept"
          ? { type: "respond", option: "allow" }
          : { type: "close" },
    );
  assert.deepEqual(s.pending, { type: "event", target });
  s = must(d, s, { type: "close" });
  assert.equal(s.pending, null);
});
test("a thing with a single plain action is dealt with in one press", () => {
  const d = world(1),
    s = start(d, 1);
  s.pending = null;
  const v = project(s, d);
  assert.ok(v.mode === "field");
  const t = present(v.things.find((x) => x.quick)),
    act = { type: "act", action: present(t.quick).id } as const;
  assert.ok(reduce(d, s, act).error, "the target has to be known");
  const next = must(d, s, { ...act, target: t.id });
  assert.ok(next.history.length > s.history.length);
  // An item that brings a card shows it first.
  for (const w of [0, 1, 4, 13]) {
    const x = start(world(w), 1);
    x.pending = null;
    const f = project(x, world(w));
    assert.ok(f.mode === "field");
    for (const y of f.things)
      if (x.S.ents[y.id].kind === "item" && world(w).cards[`cd:it:${y.id}`])
        assert.equal(y.quick, null);
  }
});
test("the laboratory edits a copy and re-evaluates dependents", () => {
  const d = world(2),
    s = start(d, 1),
    b = canonical(s),
    f =
      ofKind(s.S, "facility").find(
        (x) => s.S.ents[x].props.working && !asFacility(s.S, x).cell,
      ) ?? ofKind(s.S, "facility")[0];
  const r = editProperty(d, s, f, "broken", true);
  assert.equal(canonical(s), b);
  assert.equal(r.session.S.ents[f].props.working, false);
  const x = inspect(d, s);
  assert.ok(
    x.people.length && x.entities.every((e) => e.kind === "event" || e.origin),
  );
});

test("a card leads with one unconditional effect and drops none of the others", () => {
  for (let w = 0; w < 5; w++) {
    const d = world(w),
      S = start(d, 1).S;
    for (const c of Object.values(d.cards))
      for (const level of [0, 3]) {
        const v = cardView(d, S, c, level),
          full = upgraded(c, level);
        assert.equal(v.level, level);
        assert.equal(v.name, full.name);
        assert.equal(v.drawbacks.length, c.drawbacks.length);
        const { head } = v;
        assert.ok(head?.label);
        assert.ok(
          full.effects.some(
            (e) => e.op === head.op && e.fixedAmount === head.n && !e.when,
          ),
        );
        assert.equal(v.rest.length, full.effects.length - 1);
      }
  }
});
