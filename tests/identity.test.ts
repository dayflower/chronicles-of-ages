import assert from "node:assert/strict";
import test from "node:test";
import { canonical } from "../src/core/rng.ts";
import {
  applyOp,
  asInfo,
  asPerson,
  cloneState,
  feels,
  from,
  has,
  ofKind,
  placeOf,
} from "../src/core/state.ts";
import { Builder } from "../src/generation/builder.ts";
import { makeFrame } from "../src/generation/frame.ts";
import { assignIdentity, FOND, HOSTILE } from "../src/generation/identity.ts";
import {
  buildFunctions,
  buildPeople,
  buildPlaces,
} from "../src/generation/structure.ts";
import {
  bondOf,
  tieText,
  tieWord,
  valueReason,
} from "../src/language/describe.ts";
import { arrange, seat, wordSpot } from "../src/presentation/relations.ts";
import { project } from "../src/simulation/project.ts";
import { start } from "../src/simulation/session.ts";
import type { Definition, State, TieKind } from "../src/types.ts";
import { fixture, present, world } from "./helpers.ts";

// Only the stages that ties depend on, so that many casts can be checked quickly.
function cast(seed: number) {
  const b = new Builder(1, seed, 0, 0);
  Object.assign(b.def, { version: 1, worldSeed: seed, candidate: 0 });
  makeFrame(b);
  buildPlaces(b);
  buildFunctions(b);
  buildPeople(b);
  return b;
}
const OPPOSITE: Partial<Record<TieKind, TieKind>> = {
  parent: "child",
  child: "parent",
  elder: "younger",
  younger: "elder",
  relative: "relative",
  formerLover: "formerLover",
};
const ties = (S: State, p: string, q: string) =>
  asPerson(S, p)
    .ties.filter((t) => t.to === q)
    .map((t) => t.kind);

test("ties are consistent, varied and leave the rest of the world alone", () => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 200; seed++) {
    const b = cast(seed),
      S = b.S,
      before = cloneState(S);
    assignIdentity(b);
    let lovers = 0,
      former = 0,
      oneWay = 0;
    for (const p of ofKind(S, "person")) {
      const e = asPerson(S, p);
      seen.add(e.gender);
      const kin = from(S, "kin", p).map((r) => r.to);
      for (const q of kin) {
        assert.equal(ties(S, p, q).length, 1, "one word for each relative");
        if (feels(S, p, q) < 0) seen.add("estranged");
      }
      for (const { to: q, kind } of e.ties) {
        assert.notEqual(p, q);
        seen.add(kind);
        const back = ties(S, q, p),
          opposite = OPPOSITE[kind];
        if (opposite) assert.ok(back.includes(opposite), `${kind} is mutual`);
        const blood = kind !== "loves" && kind !== "formerLover";
        assert.equal(has(S, "kin", p, q), blood, "love is never among kin");
        if (blood && kind !== "relative")
          assert.equal(e.sapient, asPerson(S, q).sapient);
        if (kind === "formerLover") {
          former++;
          assert.ok(feels(S, p, q) <= HOSTILE);
        }
        if (kind === "loves") {
          if (back.includes("loves")) lovers++;
          else {
            oneWay++;
            seen.add("one-way");
          }
          assert.ok(
            feels(S, p, q) >= FOND || ties(S, p, q).includes("formerLover"),
          );
        }
      }
    }
    assert.ok(lovers <= 4 && former <= 4 && oneWay <= 2);
    if (lovers) seen.add("lovers");
    for (const p of ofKind(S, "person")) {
      const { gender: _g, ties: _t, ...rest } = asPerson(S, p);
      assert.equal(canonical(rest), canonical(before.ents[p]));
    }
    assert.equal(canonical(S.rels), canonical(before.rels));
  }
  for (const k of [
    ...["male", "female", "none"],
    ...Object.keys(OPPOSITE),
    ...["lovers", "one-way", "estranged"],
  ])
    assert.ok(seen.has(k), `${k} occurs`);
});

test("ties read from the right side", () => {
  const { S, person, make, link } = fixture();
  make(
    person("a", {
      gender: "female",
      ties: [
        { to: "b", kind: "child" },
        { to: "c", kind: "loves" },
        { to: "d", kind: "loves" },
        { to: "d", kind: "formerLover" },
      ],
    }),
  );
  make(person("b", { gender: "none", ties: [{ to: "a", kind: "parent" }] }));
  make(person("c", { ties: [{ to: "a", kind: "loves" }] }));
  make(person("d", { ties: [{ to: "a", kind: "formerLover" }] }));
  link("feels", "a", "b", -30);
  assert.equal(tieText(S, "a", "b", "b"), "bの娘（折り合いは悪い）");
  assert.equal(tieText(S, "b", "a", "あなた"), "あなたの親");
  assert.equal(tieText(S, "a", "c", "c"), "cの恋人");
  assert.equal(
    tieText(S, "a", "d", "d"),
    "dのかつての恋人（今も想いを寄せている）",
  );
  assert.equal(tieText(S, "d", "a", "a"), "aのかつての恋人");
  assert.deepEqual(bondOf(S, "b", "a"), {
    kind: "kin",
    label: "親子",
    longing: [],
    strained: true,
  });
  assert.equal(bondOf(S, "a", "c")?.kind, "lovers");
  assert.deepEqual(bondOf(S, "d", "a")?.longing, ["a"]);
  assert.equal(bondOf(S, "b", "c"), null);
  const reason = (type: "kin" | "bond", who: string, holder: string) =>
    valueReason(
      S,
      { past: [] } as unknown as Definition,
      { kind: "loved", about: who, reasons: [{ type, who }] },
      holder,
    );
  assert.equal(reason("kin", "a", "b"), "aはbの娘だ");
  assert.equal(reason("bond", "c", "a"), "cはaの恋人だ");
  // Whoever is loved from afar is not told.
  asPerson(S, "c").ties = [];
  assert.equal(bondOf(S, "c", "a")?.kind, "longing");
  assert.deepEqual(bondOf(S, "c", "a")?.longing, ["a"]);
  assert.equal(tieText(S, "a", "c", "c"), "cに想いを寄せている");
  assert.equal(tieWord(S, "a", "c"), null);
  assert.equal(reason("bond", "a", "c"), "aはcにとって大切な相手だ");
});

test("the view names only people already met", () => {
  const d = world(8),
    s = start(d, 1),
    S = s.S,
    hero = d.hero;
  // Meet each person alone, so that every tie to someone else must stay hidden.
  for (const p of ofKind(S, "person").filter(
    (q) => q !== hero && !asPerson(S, q).historic,
  )) {
    const vm = project({ ...s, seen: [p] }, d);
    assert.ok(vm.mode === "field");
    const met = new Set([hero, ...vm.people.map((x) => x.id)]);
    const view = vm.people.find((x) => x.id === p);
    assert.ok(view?.gender);
    for (const b of vm.bonds) assert.ok(met.has(b.a) && met.has(b.b));
    assert.equal(
      view.ties.length,
      new Set(
        asPerson(S, p)
          .ties.map((t) => t.to)
          .filter((q) => met.has(q)),
      ).size,
    );
  }
});

test("the chart keeps related people next to each other", () => {
  const ids = ["a", "b", "c", "d", "e", "f"];
  const order = arrange(ids, [
    ["a", "d"],
    ["d", "b"],
    ["c", "f"],
  ]);
  assert.deepEqual([...order].sort(), ids);
  const gap = (x: string, y: string) => {
    const g = Math.abs(order.indexOf(x) - order.indexOf(y));
    return Math.min(g, ids.length - g);
  };
  assert.deepEqual([gap("a", "d"), gap("d", "b"), gap("c", "f")], [1, 1, 1]);
  assert.deepEqual(arrange([], []), []);
});

test("cards and names never cover each other in the chart", () => {
  for (const width of [335, 343, 576, 720])
    for (let n = 1; n <= 13; n++) {
      const around = Array.from({ length: n }, (_, i) => ({
        name: "あ".repeat(3 + (i % 3)),
        scale: 1,
      }));
      const plan = seat({ name: "主人公", scale: 1 }, around, width);
      assert.ok(plan.clear, `${n} around at ${width}`);
      assert.ok(plan.height <= 700, `${n} at ${width}: ${plan.height}`);
    }
  assert.equal(seat({ name: "主", scale: 1 }, [], 335).height, 490);
});

test("the word of a tie steps aside for a name, or reports that it cannot", () => {
  const a = { x: 100, y: 50 },
    c = { x: 100, y: 100 },
    b = { x: 100, y: 150 };
  assert.deepEqual(wordSpot(a, c, b, 2, [], 200)?.at, { x: 100, y: 100 });
  const name = { l: 85, r: 115, t: 60, b: 140 },
    box = wordSpot(a, c, b, 2, [name], 200)?.box;
  assert.ok(box && (box.r <= name.l || box.l >= name.r));
  const wall = { l: 0, r: 200, t: 0, b: 200 };
  assert.equal(wordSpot(a, c, b, 2, [wall], 200), null);
});

// A beast is named in the account of a death, but has no place among people.
const byBeast = (d: Definition, actor: string | null) =>
  actor !== null && d.initial.ents[actor].kind === "creature";
test("everyone appears once the world is laid open, and not before", () => {
  // Seeds 38 and 79 hold the most ties and the most people.
  for (const seed of [2, 8, 38, 79]) {
    const d = world(seed),
      s = start(d, 1),
      S = s.S;
    const over = { ...s, seen: [], over: { ending: s.endings[0].id } };
    const plain = project(over, d),
      open = project(over, d, { disclose: true });
    assert.ok(plain.mode === "epilogue" && open.mode === "epilogue");
    assert.equal(plain.disclosure, null);
    assert.deepEqual([plain.people, open.people], [[], []]);
    const chart = open.disclosure?.chart;
    assert.ok(chart);
    const ids = [chart.hero, ...chart.people, ...chart.departed].map(
      (p) => p.id,
    );
    assert.deepEqual([...ids].sort(), [...ofKind(S, "person")].sort());
    assert.ok(chart.people.every((p) => !p.met));
    const lines = (kind: string) =>
      chart.bonds.filter((b) => b.kind === kind).map((b) => `${b.a} ${b.b}`);
    for (const b of chart.bonds)
      assert.ok(ids.includes(b.a) && ids.includes(b.b));
    const living = ofKind(S, "person").filter((p) => !asPerson(S, p).historic);
    assert.equal(
      chart.bonds.filter((b) => !["slain", "mourned"].includes(b.kind)).length,
      living.flatMap((p, i) =>
        living.slice(i + 1).filter((q) => bondOf(S, p, q)),
      ).length,
    );
    const dead = (id: string) => asPerson(S, id).historic;
    assert.deepEqual(
      lines("slain"),
      d.past
        .filter(
          (h) => h.kind === "slay" && dead(h.target) && !byBeast(d, h.actor),
        )
        .map((h) => `${h.actor} ${h.target}`),
    );
    assert.deepEqual(
      lines("mourned").sort(),
      d.past
        .filter((h) => h.reason.type === "vengeance")
        .map((h) => `${h.actor} ${h.reason.who}`)
        .sort(),
    );
  }
});

test("the final map places everyone of the story once, where they ended up", () => {
  for (const seed of [2, 8, 38, 79]) {
    const d = world(seed),
      s = start(d, 1),
      S = cloneState(s.S),
      cast = ofKind(S, "person").filter((p) => !asPerson(S, p).historic),
      [mate, victim, lost] = cast.filter((p) => p !== d.hero),
      goal = present(ofKind(S, "place").find((p) => p !== placeOf(S, d.hero)));
    const spot = placeOf(S, victim);
    applyOp(S, { op: "link", type: "accompanies", from: mate, to: d.hero }, []);
    applyOp(S, { op: "move", type: "at", from: d.hero, to: goal }, []);
    asPerson(S, victim).props.alive = false;
    asPerson(S, lost).props.missing = true;
    const over = { ...s, S, seen: [mate], over: { ending: s.endings[0].id } },
      vm = project(over, d, { disclose: true });
    assert.ok(vm.mode === "epilogue" && vm.disclosure);
    const list = vm.disclosure.whereabouts,
      of = (id: string) => present(list.find((p) => p.id === id));
    assert.deepEqual(list.map((p) => p.id).sort(), [...cast].sort());
    const drawn = vm.map.places.map((p) => p.id);
    assert.ok(list.every((p) => drawn.includes(p.place)));
    assert.deepEqual(
      list.filter((p) => p.hero).map((p) => [p.id, p.place]),
      [[d.hero, goal]],
    );
    assert.equal(of(mate).place, goal, "companions are with the hero");
    assert.ok(of(mate).notes.includes("同行中"));
    assert.ok(!of(mate).notes.includes("出会わなかった"));
    assert.equal(of(victim).place, spot);
    assert.ok(!of(victim).alive);
    assert.deepEqual(of(victim).notes, [
      "ここで命を落とした",
      "出会わなかった",
    ]);
    assert.equal(of(lost).place, placeOf(S, lost), "even the lost are placed");
  }
});

test("the long dead appear only as far as known records tell", () => {
  const kinds = new Set<string>();
  for (let seed = 0; seed < 12; seed++) {
    const d = world(seed),
      s = start(d, 1);
    const view = (known: string[]) => {
      const S = cloneState(s.S);
      for (const i of ofKind(S, "info")) {
        const e = asInfo(S, i);
        e.props.discovered = known.includes(i);
        e.props.public = false;
      }
      const vm = project({ ...s, S, seen: ofKind(S, "person") }, d);
      assert.ok(vm.mode === "field");
      assert.ok(!vm.people.some((p) => asPerson(S, p.id).historic));
      return vm;
    };
    assert.deepEqual(view([]).departed, []);
    for (const i of ofKind(s.S, "info")) {
      const e = asInfo(s.S, i),
        h = d.past.find((x) => x.id === e.change);
      const vm = view([i]),
        bonds = vm.bonds.filter((b) =>
          vm.departed.some((p) => p.id === b.a || p.id === b.b),
        );
      if (e.fact === "deed" && h?.kind === "slay") {
        kinds.add("deed");
        assert.deepEqual(
          vm.departed.map((p) => p.id),
          [h.target],
        );
        // The deed alone must not hint at who bears a grudge for it.
        assert.deepEqual(
          bonds.map((b) => [b.a, b.kind]),
          byBeast(d, h.actor) ? [] : [[h.actor, "slain"]],
        );
      } else if (e.fact === "motive" && h?.reason.type === "vengeance") {
        kinds.add("motive");
        assert.deepEqual(
          bonds.map((b) => [b.a, b.kind]),
          [
            [h.reason.by, "slain"],
            [h.actor, "mourned"],
          ],
        );
      } else if (!(e.fact === "motive" && h?.reason.type === "concealment"))
        assert.deepEqual(vm.departed, []);
    }
  }
  assert.deepEqual([...kinds].sort(), ["deed", "motive"]);
});
