// Runs the real entry point against a minimal DOM stand-in. Layout is not covered here.

import assert from "node:assert/strict";
import test from "node:test";
import { stream } from "../src/core/rng.ts";
import { reel } from "../src/presentation/reel.ts";
import type { Handlers } from "../src/presentation/views.ts";
import { type EpilogueModel, project } from "../src/simulation/project.ts";
import { start } from "../src/simulation/session.ts";
import { world } from "./helpers.ts";

type Listener = (e: object) => unknown;
class Node {
  childNodes: Node[] = [];
  parentNode: Node | null = null;
  get textContent(): string {
    return "";
  }
}
class Text extends Node {
  text: string;
  constructor(t: string) {
    super();
    this.text = t;
  }
  override get textContent() {
    return this.text;
  }
}
class Element extends Node {
  tag: string;
  attrs: Record<string, string> = {};
  on: Record<string, Listener> = {};
  dataset = {};
  style = { setProperty() {} };
  classList = { add() {}, remove() {}, contains: () => false };
  constructor(tag: string) {
    super();
    this.tag = tag;
  }
  setAttribute(k: string, v: unknown) {
    this.attrs[k] = String(v);
  }
  getAttribute(k: string) {
    return this.attrs[k] ?? null;
  }
  addEventListener(k: string, f: Listener) {
    this.on[k] = f;
  }
  append(...l: Node[]) {
    for (const c of l) {
      assert.ok(c instanceof Node, "only nodes are appended");
      this.childNodes.push(c);
      c.parentNode = this;
    }
  }
  replaceChildren(...l: Node[]) {
    this.childNodes = [];
    this.append(...l);
  }
  replaceWith(next: Node) {
    const siblings = this.parentNode?.childNodes ?? [];
    siblings.splice(siblings.indexOf(this), 1, next);
    next.parentNode = this.parentNode;
    this.parentNode = null;
  }
  override get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join("");
  }
  override set textContent(t: string) {
    this.childNodes = [new Text(t)];
  }
  get children(): Element[] {
    return this.childNodes.filter((c) => c instanceof Element);
  }
  *all(): Generator<Element> {
    for (const c of this.children) {
      yield c;
      yield* c.all();
    }
  }
  matches(q: string) {
    return q.startsWith(".")
      ? (this.attrs.class ?? "").split(" ").includes(q.slice(1))
      : this.tag === q;
  }
  querySelector(q: string) {
    return [...this.all()].find((e) => e.matches(q)) ?? null;
  }
  querySelectorAll(q: string) {
    return [...this.all()].filter((e) => e.matches(q));
  }
  closest() {
    return null;
  }
  removeAttribute() {}
  focus() {}
  scrollIntoView() {}
  remove() {}
  getBoundingClientRect() {
    return { width: 0, height: 0 };
  }
}
const app = new Element("div"),
  toast = new Element("div");
Object.assign(globalThis, {
  Node,
  document: {
    getElementById: (id: string) => (id === "app" ? app : toast),
    createElement: (t: string) => new Element(t),
    createElementNS: (_n: string, t: string) => new Element(t),
    createTextNode: (t: string) => new Text(t),
    documentElement: new Element("html"),
    body: new Element("body"),
    activeElement: null,
  },
  location: { hash: "#v=1&w=8&p=5", origin: "http://localhost", pathname: "/" },
  history: {
    replaceState(_a: unknown, _b: string, u: string) {
      globalThis.location.hash = u;
    },
  },
  addEventListener() {},
  innerWidth: 1280,
  innerHeight: 800,
});
const settle = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const buttons = () =>
  app.querySelectorAll("button").filter((b) => !("disabled" in b.attrs));
const press = (b: Element) =>
  b.on.click({ target: b, currentTarget: b, preventDefault() {} });

test("the whole interface can be driven from the title into play, menus and combat", async () => {
  await import("../src/main.ts");
  await settle(5);
  assert.match(app.textContent, /星霜異聞録/);
  const rolls = app.querySelectorAll(".dice");
  assert.equal(rolls.length, 2);
  for (const [i, name] of ["w", "p"].entries()) {
    const chart = app.querySelector(".chart");
    press(rolls[i]);
    // The sky follows the world seed, and only that one.
    assert.equal(app.querySelectorAll(".chart").length, 1);
    assert.equal(app.querySelector(".chart") === chart, name === "p");
    const input = app
      .querySelectorAll("input")
      .find((e) => e.attrs.name === name) as unknown as { value: string };
    assert.match(input.value, /^\d+$/);
    assert.ok(Number(input.value) <= 0xffffffff);
  }
  const submit = (e: object) => {
    const form = app.querySelector("form");
    assert.ok(form);
    form.on.submit(e);
  };
  submit({
    preventDefault() {},
    target: { w: { value: "-3" }, p: { value: "" } },
  });
  assert.match(app.textContent, /0から4294967295/);
  const sky = app.querySelector(".chart");
  submit({
    preventDefault() {},
    target: { w: { value: "8" }, p: { value: "5" } },
  });
  const loading = app.querySelector(".loading");
  assert.ok(loading);
  assert.equal(loading.querySelector(".chart"), sky, "the same sky carries on");
  const bar = loading.querySelector("progress") as unknown as { value: number };
  for (let i = 0; i < 200 && !Number(bar.value); i++) await settle(5);
  assert.ok(Number(bar.value) > 0);
  assert.equal(
    app.querySelector(".loading"),
    loading,
    "progress does not restart the screen",
  );
  for (let i = 0; i < 600 && !app.querySelector(".field"); i++)
    await settle(50);
  assert.ok(
    app.querySelector(".field"),
    "generation without a Worker finished",
  );
  assert.equal(location.hash, "#v=1&w=8&p=5");
  assert.match(app.textContent, /は、足を止めた/);
  const named = (t: string) => {
    const b = buttons().find((x) => x.textContent === t);
    assert.ok(b, t);
    return b;
  };
  const pane = () => app.querySelector(".pane") as Element;
  const portraits = () => pane().querySelectorAll(".portrait");
  assert.equal(portraits().length, 1, "the hero heads the goal tab");
  const hero = portraits()[0].querySelector("path")?.attrs.d;
  press(named("人物"));
  const met = pane().querySelectorAll(".person").length;
  assert.ok(met > 0);
  assert.equal(portraits().length, met);
  const faces = portraits().map((p) => p.querySelector("path")?.attrs.d);
  press(named("相関図"));
  const chart = app.querySelector(".relations");
  assert.ok(chart);
  assert.deepEqual(
    chart
      .querySelectorAll(".portrait")
      .map((p) => p.querySelector("path")?.attrs.d),
    [hero, ...faces],
    "everyone looks the same wherever they appear",
  );
  for (const p of chart.querySelectorAll(".node")) {
    press(p);
    assert.equal(p.attrs["aria-pressed"], "true");
    assert.match(chart.textContent, /／/);
    assert.doesNotMatch(chart.textContent, /undefined|NaN|null/);
    for (const e of chart.all())
      assert.doesNotMatch(Object.values(e.attrs).join(), /undefined|NaN/);
  }
  const close = app
    .querySelectorAll(".dialog")
    .at(-1)
    ?.querySelectorAll("button")
    .find((b) => b.textContent === "✕");
  assert.ok(close);
  press(close);
  assert.equal(app.querySelector(".relations"), null);
  press(named("メニュー"));
  assert.match(app.textContent, /自動保存/, "the menu opens on the saves");
  press(named("設定"));
  assert.equal(app.querySelectorAll(".volume").length, 3);
  press(named("世界"));
  assert.match(app.textContent, /世界シード 8／プレイシード 5/);
  const again = buttons().find((b) => /^最初から/.test(b.textContent));
  assert.ok(again);
  press(again);
  assert.match(app.textContent, /今の進行は失われる/);
  press(named("やめる"));
  assert.ok(
    buttons().some((b) => /^最初から/.test(b.textContent)),
    "declining leads back to the same tab",
  );
  press(named("冒険に戻る"));
  assert.equal(app.querySelector(".menu"), null);
  press(named("目的"));
  const seen = new Set();
  const r = stream("ui-test");
  for (let i = 0; i < 1100; i++) {
    for (const k of ["battle", "dialog", "trade", "epilogue", "sheet", "hand"])
      if (app.querySelector(`.${k}`)) seen.add(k);
    assert.doesNotMatch(
      app.textContent,
      /undefined|NaN|\[object|null/,
      "no leaked values",
    );
    // Places on the map are not buttons, but they alone reopen a closed place sheet.
    const places = app.querySelectorAll(".node").filter((e) => "click" in e.on);
    const list = [...buttons(), ...places].filter(
      (b) =>
        "click" in b.on && // the submit button of a trade has no handler of its own
        !/タイトルへ|検査室|書き出す|別の世界|世界シードだけ|共有URL|シードをコピー|最初からやり直す|運だけ変えて|見届ける|相関図/.test(
          b.textContent,
        ),
    );
    const inBox = app.querySelectorAll(".dialog").at(-1);
    const pool = inBox
      ? list.filter((b) => {
          for (let x: Node | null = b; x; x = x.parentNode)
            if (x === inBox) return true;
          return false;
        })
      : list;
    assert.ok(pool.length, "there is always something to press");
    // Head for the screens not seen yet, and look around in the menus only now and then.
    const wanted = pool.filter(
      (b) =>
        (!seen.has("battle") && /と戦|戦い/.test(b.textContent)) ||
        (!seen.has("trade") && /取引/.test(b.textContent)),
    );
    const story = pool.filter(
      (b) =>
        !/^(目的|山札|持ち物|人物|記録|地図|メニュー)$/.test(b.textContent),
    );
    press(
      r.pick(
        wanted.length && r.chance(0.5)
          ? wanted
          : story.length && r.chance(0.8)
            ? story
            : pool,
      ),
    );
    if (i % 40 === 0) await settle(1);
  }
  for (const k of ["battle", "dialog", "trade", "sheet", "hand"])
    assert.ok(seen.has(k), k);
});

test("the closing sequence turns its pages by itself, on request, and can be skipped", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const person = (name: string, bond: number) => ({
    id: `pe${bond}`,
    name,
    bond,
    alive: bond > 0,
    look: { id: `pe${bond}`, sapient: "human" },
    text: `${name}の話`,
  });
  const vm = {
    seeds: { w: 1, p: 1 },
    epilogue: {
      title: "結びの一文",
      people: [person("親友", 90), person("他人", 0)],
      places: [
        ...Array.from({ length: 6 }, (_, i) => ({
          name: `土地${i}`,
          notable: true,
          text: "話",
        })),
        { name: "静かな土地", notable: false, text: "変わらぬ景色が残った。" },
      ],
    },
  } as unknown as EpilogueModel;
  let ended = 0;
  const open = () =>
    reel(vm, () => {
      ended++;
    }) as unknown as Element;
  const text = (e: Element) => e.querySelector(".reel-stage")?.textContent;
  const tap = (e: Element) => e.on.click({});

  const tapped = open(),
    read = [text(tapped)];
  for (let i = 0; i < 4; i++) {
    tap(tapped);
    tap(tapped); // the second one cuts the fade short
    read.push(text(tapped));
  }
  assert.deepEqual(read, [
    "結びの一文",
    "他人の話",
    "親友の話",
    "その後の世界土地0話土地1話土地2話",
    "その後の世界土地3話土地4話土地5話",
  ]);
  assert.equal(ended, 0);
  tap(tapped);
  tap(tapped);
  assert.equal(ended, 1);
  tap(tapped);
  assert.equal(ended, 1, "it ends only once");

  const left = open();
  for (let i = 0; i < 300; i++) t.mock.timers.tick(100);
  assert.equal(ended, 2, "it plays without any input");
  assert.ok(left);

  const skipped = open(),
    button = skipped.querySelector("button");
  assert.ok(button);
  button.on.click({ stopPropagation() {} });
  assert.equal(ended, 3);
  for (let i = 0; i < 300; i++) t.mock.timers.tick(100);
  assert.equal(ended, 3, "nothing keeps running after a skip");
});

test("the final map shows faces and tells who was at the chosen place", async () => {
  const { epilogueView } = await import("../src/presentation/views.ts"),
    d = world(8),
    s = start(d, 1);
  const vm = project({ ...s, over: { ending: s.endings[0].id } }, d, {
    disclose: true,
  });
  assert.ok(vm.mode === "epilogue" && vm.disclosure);
  const on = new Proxy({}, { get: () => () => {} }) as Handlers,
    page = epilogueView(vm, on) as unknown as Element,
    stage = page.querySelector(".stage"),
    detail = page.querySelector(".present");
  assert.ok(stage && detail);
  const hint = detail.textContent,
    folk = vm.disclosure.whereabouts;
  const nodes = stage.querySelectorAll(".node");
  assert.equal(nodes.length, vm.map.places.length);
  for (const node of nodes) {
    const here = folk.filter((p) => p.place === node.attrs["data-place"]),
      others = here.filter((p) => !p.hero).length;
    assert.equal(
      node.querySelectorAll(".face").length,
      Math.min(3, others),
      "the hero has the pin instead",
    );
    assert.equal(node.querySelectorAll(".rest").length, others > 3 ? 1 : 0);
    press(node);
    assert.equal(node.attrs["aria-pressed"], "true");
    for (const p of folk)
      assert.equal(detail.textContent.includes(p.name), here.includes(p));
    if (!here.length) assert.match(detail.textContent, /誰もいなかった/);
    press(node);
    assert.equal(detail.textContent, hint, "a second press lets go");
  }
  const crowded = vm.map.places[0].id,
    packed = epilogueView(
      {
        ...vm,
        disclosure: {
          ...vm.disclosure,
          whereabouts: folk.map((p) => ({ ...p, place: crowded })),
        },
      },
      on,
    ) as unknown as Element;
  assert.equal(packed.querySelectorAll(".face").length, 3);
  assert.equal(
    packed.querySelector(".rest")?.textContent,
    `+${folk.length - 4}`,
  );
});
