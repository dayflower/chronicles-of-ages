// Builds what the hero can do here from observable facts: legal changes x means x price.

import { and, conjuncts, eq, evaluate, explain } from "../core/expr.ts";
import {
  confides,
  demandsOf,
  dilemmas,
  motiveOf,
  outrage,
  type Pledge,
  penalties,
  pledges,
  RESENTMENT,
  threatsTo,
  unsettled,
  wrongOf,
} from "../core/guilt.ts";
import { gain, hypothetical, seeksOffice } from "../core/physics.ts";
import { impossible } from "../core/regress.ts";
import { canonical, derive } from "../core/rng.ts";
import {
  activePhenomenon,
  alive,
  asCreature,
  asFacility,
  asInfo,
  asItem,
  asOffice,
  asPerson,
  asPhenomenon,
  asRoute,
  besetBy,
  controllerPerson,
  ent,
  feels,
  findPath,
  from,
  has,
  isEntrusted,
  isFree,
  isLost,
  isMissing,
  loserOf,
  ofKind,
  one,
  placeOf,
  prop,
  prowls,
  routesAt,
  siteOfPlace,
  to,
  whereaboutsOf,
} from "../core/state.ts";
import {
  away,
  calm,
  capHolders,
  foodFor,
  lockUp,
  readyToReturn,
  stepsToward,
  waitingFor,
} from "../core/writers.ts";
import {
  absenceText,
  destination,
  endingText,
  eventNoun,
  infoTopic,
  nameOf,
  phrase,
  plightText,
  sentence,
  tieWord,
} from "../language/describe.ts";
import type {
  Action,
  ActionDraft,
  Cap,
  CapHolder,
  ChangeDescription,
  Definition,
  Delta,
  Ending,
  Expr,
  Means,
  Op,
  RelationType,
  RelExpr,
  Session,
  Situation,
  State,
  Subject,
  Terms,
} from "../types.ts";
import { greeting } from "./greeting.ts";
import { weigh } from "./losses.ts";

export interface Context {
  S: State;
  def: Definition;
  here: string;
  seen: Set<string>;
  jobs?: Delta[];
}
// What bindMeans needs of a change; steps found by the planner also carry preconditions.
type Doable = ChangeDescription &
  Pick<Delta, "cap" | "ops"> &
  Partial<Pick<Delta, "pre" | "site">>;
export type Payment = { ops: Op[]; text: string; pay?: string } & (
  | { free: true; coin?: undefined; unaffordable?: undefined }
  | {
      free?: undefined;
      coin?: number;
      item?: string;
      info?: string;
      unaffordable?: undefined;
    }
  | { free?: undefined; coin?: undefined; unaffordable: true; need: number }
);

export const known = (S: State, id: string) =>
  Boolean(prop(S, id, "discovered") || prop(S, id, "public"));
const link = (type: RelationType, a: string, b: string): Op => ({
  op: "move",
  type,
  from: a,
  to: b,
});

// --- Valuation -------------------------------------------------------------
export function itemWorth(S: State, item: string, who: string) {
  const e = asItem(S, item),
    p = asPerson(S, who);
  const wants = (p.values ?? []).some((v) =>
    JSON.stringify(v.desired).includes(`"${item}"`),
  );
  return Math.round(
    e.worth * (e.tags.some((t) => p.tags.includes(t)) ? 1.4 : 1) +
      (wants ? 60 : 0),
  );
}
// Traders buy anything; others only what is close to their nature, and for less.
const buysItem = (S: State, who: string, item: string) =>
  asPerson(S, who).role === "trader" ||
  asItem(S, item).tags.some((t) => asPerson(S, who).tags.includes(t));
export function askingPrice(
  S: State,
  def: Definition,
  who: string,
  ops: Op[],
  { labour = 0, item = null }: { labour?: number; item?: string | null } = {},
) {
  const hero = def.hero,
    p = asPerson(S, who),
    g = gain(S, def, who, ops) ?? -999;
  const vital = (p.values ?? []).some(
    (v) =>
      v.importance >= 58 &&
      evaluate(S, v.desired) &&
      hypothetical(S, def, ops, () => !evaluate(S, v.desired)),
  );
  const base =
    Math.max(0, -g) * 1.3 +
    (item ? itemWorth(S, item, who) : 0) +
    labour * (0.4 + p.drives.profit) -
    Math.max(0, g) -
    feels(S, who, hero) * 0.3;
  return {
    refuse: vital || feels(S, who, hero) <= -60,
    price: Math.max(0, Math.round(base)),
    gain: g,
  };
}
// What the hero may freely part with.
const ownItems = (S: State, hero: string) =>
  to(S, "ownedBy", hero)
    .map((r) => r.from)
    .filter((i) => !isEntrusted(S, i));
// The cheapest thing the hero could hand over that this person accepts.
export function cheapestOffer(
  S: State,
  def: Definition,
  who: string,
  price: number,
): Payment {
  const hero = def.hero;
  if (price <= 2) return { free: true, ops: [], text: "" };
  const coin = def.frame.coin,
    purse = prop(S, hero, "coin") ?? 0;
  const items = ownItems(S, hero).filter(
    (i) =>
      ["goods", "gear", "relic", "tool", "spoil"].includes(asItem(S, i).role) &&
      !asPerson(S, hero).values.some((v) => v.about === i) &&
      loserOf(S, i) !== who, // nobody pays for what is theirs
  );
  const options = items
    .map((i) => ({ i, worth: itemWorth(S, i, who) }))
    .filter((x) => x.worth >= price)
    .sort(
      (a, b) =>
        asItem(S, a.i).worth - asItem(S, b.i).worth || (a.i < b.i ? -1 : 1),
    );
  const cost = Math.ceil(price / 5) * 5;
  if (coin && purse >= cost)
    return {
      coin: cost,
      ops: [
        { op: "add", id: hero, key: "coin", delta: -cost },
        { op: "add", id: who, key: "coin", delta: cost },
      ],
      text: `${coin}${cost}枚を払い`,
      pay: `${coin}${cost}枚`,
    };
  if (options.length)
    return {
      item: options[0].i,
      ops: [link("ownedBy", options[0].i, who)],
      text: `${nameOf(S, options[0].i)}と引き換えに`,
      pay: `${nameOf(S, options[0].i)}と交換`,
    };
  const news = ofKind(S, "info").find(
    (n) =>
      known(S, n) &&
      !prop(S, n, "public") &&
      !hushed(S, n) &&
      !has(S, "knows", who, n) &&
      wrongOf(S, def, n)?.victim !== who && // told to their face, not traded
      ["cause", "motive", "means", "law"].includes(asInfo(S, n).fact),
  );
  if (news && price <= 22)
    return {
      info: news,
      ops: [{ op: "link", type: "knows", from: who, to: news }],
      text: `${infoTopic(S, def, news)}を教えて`,
      pay: `${infoTopic(S, def, news)}を教える`,
    };
  return {
    unaffordable: true,
    ops: [],
    text: coin ? `${coin}${cost}枚` : `値打ち${price}相当の品`,
    need: price,
  };
}

const termsOf = (o: Payment, act: string): { terms?: Terms } =>
  o.pay ? { terms: { pay: o.pay, coin: o.coin !== undefined, act } } : {};

// --- Means -----------------------------------------------------------------
const heroCap = (S: State, def: Definition, op: string) =>
  (ent(S, def.hero).caps ?? []).find((c) => c.op === op);
const party = (S: State, hero: string) =>
  to(S, "accompanies", hero).map((r) => r.from);
const heroSide = (S: State, def: Definition) => [
  def.hero,
  ...party(S, def.hero),
];

function objectorsTo(
  S: State,
  def: Definition,
  here: string,
  ops: Op[],
  target: string,
  side: string[],
  executor: string,
) {
  const owner = one(S, "ownedBy", target) ?? controllerPerson(S, target);
  return ofKind(S, "person")
    .filter(
      (p) =>
        isFree(S, p) &&
        !side.includes(p) &&
        p !== executor &&
        placeOf(S, p) === here,
    )
    .map((p) => ({
      p,
      loss: -(gain(S, def, p, ops) ?? 0) + (p === owner ? 6 : 0),
    }))
    .filter(
      (x) =>
        x.loss > 5 &&
        (x.p === owner ||
          asPerson(S, x.p).drives.aggression > 0.35 ||
          x.loss > 25),
    )
    .sort((a, b) => b.loss - a.loss || (a.p < b.p ? -1 : 1));
}
const leverageOn = (S: State, p: string) =>
  ofKind(S, "info").find(
    (n) =>
      known(S, n) &&
      unsettled(S, n) &&
      asInfo(S, n).disgraces === p &&
      (prop(S, n, "evidence") || asInfo(S, n).fact === "deed"),
  );
const authorityOver = (
  S: State,
  side: string[],
  target: string,
  objector: string,
) =>
  ofKind(S, "office").find((o) => {
    const { group } = asOffice(S, o);
    return (
      side.includes(one(S, "heldBy", o) ?? "") &&
      (one(S, "controlledBy", target) === o ||
        (group && has(S, "memberOf", objector, group)))
    );
  });

function forecast(S: State, def: Definition, ops: Op[], seen: Set<string>) {
  // direct, foreseeable effects on things the hero knows about
  const losses = weigh(S, def, seen),
    direct = ops.some((o) => "type" in o && o.type === "heldBy");
  return (
    hypothetical(S, def, ops, (log) => {
      const out: (string | null)[] = [];
      for (const d of log) {
        // An office that changes hands as a consequence, not by the act itself.
        if (d.k === "rel" && !direct && d.before?.type === "heldBy") {
          const { from: o, to: p } = d.before;
          if (
            seen.has(o) &&
            seen.has(p) &&
            alive(S, p) &&
            !has(S, "heldBy", o, p)
          )
            out.unshift(`${nameOf(S, p)}が${nameOf(S, o)}の座を追われる`);
        }
        if (d.k !== "prop") continue;
        if (!seen.has(d.id) || isLost(S, d.id)) continue;
        const n = nameOf(S, d.id),
          after = prop(S, d.id, d.key);
        if (after !== d.after) continue;
        if (d.key === "left" && d.after) out.unshift(`${n}が去る`);
        if (d.key === "working")
          out.push(
            d.after ? `${n}が動く` : d.before === false ? null : `${n}が止まる`,
          );
        if (d.key === "ailing" && d.before !== undefined)
          out.push(d.after ? `${n}が体を損なう` : `${n}が持ち直す`);
        if (d.key === "strength")
          out.push(
            Number(d.after) > Number(d.before ?? 0)
              ? `${n}が強まる`
              : `${n}が弱まる`,
          );
      }
      return {
        effects: [...new Set(out.filter((x) => x !== null))].slice(0, 4),
        // The effects already say who has to leave an office.
        warnings: losses().filter(
          (x) => !out.includes(x.replace(/を失う$/, "を追われる")),
        ),
      };
    }) ?? null
  );
}

interface Executor {
  who: string;
  via: string;
  item?: string;
  cap?: Cap;
}
interface Objector {
  p: string;
  loss: number;
}
export function bindMeans(ctx: Context, d: Doable): ActionDraft[] {
  const { S, def, here, seen } = ctx,
    hero = def.hero,
    side = heroSide(S, def);
  const out: ActionDraft[] = [];
  if (d.pre?.some((x) => !evaluate(S, x))) return out;
  const outlook = forecast(S, def, d.ops, seen);
  if (outlook === null) return out; // not a legal change right now
  const { effects, warnings } = outlook;
  const label = phrase(S, def, d),
    te = phrase(S, def, d, "te");
  const push = (
    means: Means,
    text: string,
    extra: Partial<ActionDraft> = {},
  ) => {
    if (!extra.ops || hypothetical(S, def, extra.ops, () => true))
      out.push({
        kind: d.kind,
        target: d.target,
        delta: { ...d, pre: undefined } as ChangeDescription,
        ops: d.ops,
        means,
        label: text,
        effects,
        ...extra,
        notes: [...warnings, ...(extra.notes ?? [])],
      });
  };
  const subject = d.kind === "staff" || d.kind === "go" ? d.target : null;
  const ownItem = ["give", "install", "seize", "receive"].includes(d.kind)
    ? one(S, "ownedBy", d.target)
    : null;
  let executors: Executor[];
  if (subject) executors = [{ who: subject, via: subject }];
  else if (ownItem && ownItem !== hero)
    executors = [{ who: ownItem, via: ownItem, item: d.target }];
  else if (d.cap && !["force", "depose", "confine", "break"].includes(d.cap))
    executors = capHolders(S, d.cap, d.target).filter(
      (h): h is CapHolder & { who: string } =>
        h.who !== null && isFree(S, h.who) && placeOf(S, h.who) === here,
    );
  else executors = [{ who: hero, via: hero }];
  const own = executors.filter((h) => side.includes(h.who));
  const hired = executors.filter((h) => !side.includes(h.who)).slice(0, 2);
  const how = (h: Executor) =>
    h.who === hero
      ? ent(S, h.via)?.kind === "item"
        ? `${nameOf(S, h.via)}を使って`
        : h.cap?.cardName
          ? `${h.cap.cardName}の技で`
          : ""
      : `${nameOf(S, h.who)}の手を借りて`;
  if (own.length) {
    const h = own[0],
      objectors = objectorsTo(S, def, here, d.ops, d.target, side, h.who);
    if (!objectors.length)
      push({ type: "direct", via: h.via }, `${how(h)}${label}`);
    else obstruct(objectors, `${how(h)}`, h);
  }
  for (const h of hired) {
    const { price, refuse } = askingPrice(S, def, h.who, d.ops, {
      labour: h.item ? 0 : d.cap === "hunt" ? 40 : 10, // a hunt is dangerous
      item: h.item,
    });
    const n = nameOf(S, h.who);
    const favour = h.item
      ? `${n}から${nameOf(S, d.target)}を譲り受ける`
      : subject
        ? `${n}に頼み、${nameOf(S, d.facility ?? destination(d))}へ${d.kind === "staff" ? "就いてもらう" : "向かってもらう"}`
        : `${n}に頼み、${te}もらう`;
    const others = objectorsTo(S, def, here, d.ops, d.target, side, h.who);
    if (others.length) {
      obstruct(others, `${how(h)}、`, h);
      continue;
    } // somebody else here stands in the way
    if (refuse) {
      if (h.item || h.cap?.natural || !h.item)
        pressure(
          h,
          { p: h.who, loss: price },
          h.item ? `${nameOf(S, d.target)}を` : "",
          label,
        );
      continue;
    }
    const o = cheapestOffer(S, def, h.who, price);
    push(
      { type: o.free ? "consent" : "bargain", via: h.via, with: h.who },
      o.unaffordable ? favour : `${o.text ? `${o.text}、` : ""}${favour}`,
      {
        ops: [...o.ops, ...d.ops],
        consent: h.who,
        price,
        ...(o.unaffordable
          ? { disabled: `${n}は${o.text}を求めている`, unaffordable: true }
          : {}),
        tradable: !o.free,
        ...termsOf(o, favour),
      },
    );
    if (price > 2 && (h.item || h.cap?.natural))
      pressure(
        h,
        { p: h.who, loss: price },
        h.item ? `${nameOf(S, d.target)}を` : "",
        label,
      );
  }
  function obstruct(objectors: Objector[], prefix: string, h: Executor) {
    const main = objectors[0],
      n = nameOf(S, main.p);
    const { price, refuse } = askingPrice(S, def, main.p, d.ops, {});
    if (!refuse && objectors.length === 1) {
      const o = cheapestOffer(S, def, main.p, Math.max(5, price));
      push(
        { type: "bargain", with: main.p, via: h.via },
        o.unaffordable
          ? `${n}に話をつけ、${label}`
          : `${o.text}、${n}に納得してもらい、${label}`,
        {
          ops: [...o.ops, ...d.ops],
          consent: main.p,
          price: Math.max(5, price),
          tradable: true,
          ...termsOf(o, `${n}に納得してもらい、${label}`),
          ...(o.unaffordable
            ? { disabled: `${n}は${o.text}を求めている`, unaffordable: true }
            : {}),
        },
      );
    }
    if (heroCap(S, def, "slip") && own.length)
      push(
        { type: "slip", via: "art:slip" },
        `${n}に気づかれぬよう、${prefix}${label}`,
        { hidden: true, evades: main.p },
      );
    pressure(h, main, prefix, label);
  }
  function pressure(h: Executor, o: Objector, prefix: string, text: string) {
    const n = nameOf(S, o.p),
      act = h.item
        ? {
            obj: `${n}から${nameOf(S, d.target)}を`,
            soft: "譲り受ける",
            hard: "奪い取る",
          }
        : h.who === o.p
          ? { obj: "", soft: `${te}もらう`, hard: phrase(S, def, d, "cause") }
          : { obj: prefix, soft: text, hard: text };
    if (heroCap(S, def, "debate") && o.loss <= 55 && feels(S, o.p, hero) > -50)
      push(
        { type: "debate", with: o.p, via: "art:debate" },
        `${n}に理を説き、${act.obj}${act.soft}`,
        { evades: o.p },
      );
    if (
      heroCap(S, def, "calm") &&
      asPerson(S, o.p).drives.aggression >= 0.55 &&
      o.loss <= 70
    )
      push(
        { type: "calm", with: o.p, via: "art:calm" },
        `${n}の怒りを鎮め、${act.obj}${act.soft}`,
        { evades: o.p },
      );
    const secret = leverageOn(S, o.p);
    if (secret)
      push(
        { type: "leverage", with: o.p, via: secret },
        `${infoTopic(S, def, secret)}を突きつけ、${act.obj}${act.soft}`,
        {
          ops: [...d.ops, { op: "feel", from: o.p, to: hero, delta: -30 }],
          evades: o.p,
        },
      );
    const seat = authorityOver(S, side, d.target, o.p);
    if (seat)
      push(
        { type: "authority", with: o.p, via: seat },
        `${nameOf(S, seat)}の権限で、${act.obj}${act.hard}`,
        {
          ops: [...d.ops, { op: "feel", from: o.p, to: hero, delta: -12 }],
          evades: o.p,
        },
      );
    push({ type: "force", with: o.p }, `${n}と戦い、${act.obj}${act.hard}`, {
      battle: o.p,
      ops: [
        ...d.ops,
        { op: "feel", from: o.p, to: hero, delta: -45 },
        { op: "set", id: o.p, key: "illness", value: true },
      ],
      notes: [`勝てば${n}は深手を負う`],
    });
  }
  return out;
}

// --- Situations ------------------------------------------------------------
const cap1 = <T>(list: T[], n: number) => list.slice(0, n);
type Add = (
  target: string,
  topic: string,
  title: string,
  text: string,
  actions: ActionDraft[],
  score: number,
) => void;
// `everyDeal` lifts the limit on dealings over belongings, which a screen can list per item.
export function situations(
  ses: Session,
  def: Definition,
  everyDeal = false,
): Situation[] {
  const S = ses.S,
    hero = def.hero,
    here = siteOfPlace(S, hero),
    seen = new Set(ses.seen);
  const ctx: Context = { S, def, here, seen };
  const events: Situation[] = [];
  const stake = (id: string) =>
    asPerson(S, hero).values.reduce(
      (n, v) =>
        n + (JSON.stringify(v.desired).includes(`"${id}"`) ? v.importance : 0),
      0,
    ) +
    ses.endings.reduce(
      (n, e) =>
        n +
        (e.discovered && JSON.stringify(e.condition).includes(`"${id}"`)
          ? 30
          : 0),
      0,
    );
  const add: Add = (target, topic, title, text, actions, score) => {
    const uniq = new Map<string, Action>();
    for (const a of actions) {
      if (
        !a.delta &&
        !a.disabled &&
        a.ops?.length &&
        !hypothetical(S, def, a.ops, () => true)
      )
        continue; // never offer what cannot happen
      const k = canonical([
        a.ops,
        a.battle ?? 0,
        a.special ?? 0,
        a.means?.type === "direct" ? 0 : (a.means?.type ?? 0),
      ]);
      if (!uniq.has(k))
        uniq.set(k, { ...a, id: `ac${derive(target, topic, k).toString(36)}` });
    }
    let list = [...uniq.values()];
    // Same change by the same person at the same price differs only in wording.
    list.sort(
      (a, b) => Number(Boolean(a.disabled)) - Number(Boolean(b.disabled)),
    );
    const pickBy = (keyOf: (a: Action) => string) => {
      const s = new Set<string>();
      return list.filter((a) => {
        const k = keyOf(a);
        if (s.has(k)) return false;
        s.add(k);
        return true;
      });
    };
    if (list.length > 6 && !(everyDeal && topic === "trade"))
      list = [
        ...new Set([
          ...pickBy((a) => `${a.kind}|${a.target}`),
          ...pickBy((a) => a.means?.type),
          ...list,
        ]),
      ].slice(0, 6);
    if (list.length)
      events.push({
        id: `${target}:${topic}`,
        target,
        topic,
        title,
        text,
        actions: list,
        score: score + stake(target),
      });
  };
  const n = (id: string | null | undefined) => nameOf(S, id);
  const localSteps = (goal: Expr) => {
    const m = new Map<string, Delta>();
    for (const d of stepsToward(S, goal))
      if (
        (d.site === here ||
          (d.kind === "staff" && placeOf(S, d.target) === here)) &&
        ![
          "learn",
          "publish",
          "explore",
          "reconcile",
          "slay",
          "confine",
          "heal",
          "feed",
          "soothe",
          "recall",
          "fetch",
          "entrust",
          "assure",
        ].includes(d.kind)
      )
        m.set(canonical(d.ops), d);
    return [...m.values()];
  };
  const wantsStopped = (f: string) =>
    ses.endings.some(
      (e) =>
        e.discovered &&
        JSON.stringify(e.condition).includes(
          JSON.stringify(eq(f, "working", false)),
        ),
    ) ||
    ofKind(S, "phenomenon").some(
      (x) =>
        asPhenomenon(S, x).fedBy === f && activePhenomenon(S, x) && seen.has(x),
    );

  for (const f of ofKind(S, "facility")) {
    const F = ent(S, f);
    if (F.cell) continue;
    const local = placeOf(S, f) === here;
    const steps = prop(S, f, "working")
      ? local && wantsStopped(f)
        ? localSteps(eq(f, "working", false))
        : []
      : local || seen.has(f)
        ? localSteps(eq(f, "working", true))
        : [];
    if (!steps.length && !local) continue;
    const actions = steps.flatMap((d) => bindMeans(ctx, d));
    if (actions.length)
      add(
        f,
        "matter",
        prop(S, f, "working")
          ? `動き続ける${n(f)}`
          : neverRan(ses, f)
            ? `まだ動いたことのない${n(f)}`
            : `止まった${n(f)}`,
        facilityState(ses, def, f, here),
        actions,
        40,
      );
  }
  for (const x of ofKind(S, "phenomenon"))
    if (
      activePhenomenon(S, x) &&
      (one(S, "at", x) === here ||
        from(S, "blocks", x).some((r) => routesAt(S, here).includes(r.to)))
    )
      add(
        x,
        "matter",
        `${n(x)}`,
        `${n(x)}が辺りを覆い、${asPhenomenon(S, x).blight.harm}。`,
        localSteps(calm(x)).flatMap((d) => bindMeans(ctx, d)),
        45,
      );
  for (const r of ofKind(S, "route")) {
    const R = asRoute(S, r);
    if (
      R.props.hidden ||
      (R.a !== here && R.b !== here) ||
      !(R.props.broken || R.props.sealed)
    )
      continue;
    const steps = stepsToward(
      S,
      and(eq(r, "broken", false), eq(r, "sealed", false)),
    ).map((d) => ({ ...d, site: here }));
    add(
      r,
      "matter",
      R.props.broken ? `渡れない${n(r)}` : `閉ざされた${n(r)}`,
      `${n(r)}は${R.props.broken ? "壊れていて渡れない" : `${controllerPerson(S, r) ? `${n(controllerPerson(S, r))}によって` : ""}閉ざされている`}。先は${n(R.a === here ? R.b : R.a)}へ続く。`,
      steps.flatMap((d) => bindMeans(ctx, d)),
      35,
    );
  }
  for (const i of ofKind(S, "info"))
    if (
      !known(S, i) &&
      (one(S, "at", i) === here || lairOf(S, asInfo(S, i).whom) === here)
    ) {
      const e = asInfo(S, i),
        hidden = e.fact === "route" ? e.route : undefined;
      add(
        i,
        "trace",
        e.fact === "route" ? "見慣れない分かれ道" : "残された痕跡",
        e.fact === "route"
          ? "踏み跡が、地図にない方角へ続いている。"
          : `${infoTopic(S, def, i)}につながりそうな痕跡が残っている。`,
        [
          {
            kind: "learn",
            target: i,
            ops: [
              { op: "reveal", id: i, discovered: true, evidence: true },
              ...(hidden
                ? [
                    {
                      op: "set",
                      id: hidden,
                      key: "hidden",
                      value: false,
                    } satisfies Op,
                  ]
                : []),
            ],
            means: { type: "direct" },
            label:
              e.fact === "route"
                ? "踏み跡をたどって確かめる"
                : "痕跡を詳しく調べる",
            effects: [],
            notes: [],
          },
        ],
        38,
      );
    }
  for (const i of ofKind(S, "info"))
    if (
      prop(S, i, "vowed") &&
      !prop(S, i, "public") &&
      one(S, "at", i) === here
    )
      add(
        i,
        "trace",
        "消し残された痕跡",
        `${infoTopic(S, def, i)}を示す痕跡が、まだ残っている。誰かが気づけば、約束は守れなくなる。`,
        [
          {
            kind: "erase",
            target: i,
            delta: { kind: "erase", target: i },
            ops: [{ op: "unlink", type: "at", from: i, to: "*" }],
            means: { type: "direct" },
            label: "痕跡を消す",
            effects: ["ここから真相が漏れることはなくなる"],
            notes: [],
          },
        ],
        40,
      );
  const isCoreHere = (i: string) => {
    const { role, of } = asItem(S, i);
    return role === "core" && of !== undefined && placeOf(S, of) === here;
  };
  for (const i of ofKind(S, "item"))
    if (one(S, "at", i) === here && !isCoreHere(i))
      add(
        i,
        "matter",
        loserOf(S, i) ? `誰かの落とした${n(i)}` : `置かれた${n(i)}`,
        loserOf(S, i)
          ? `${n(i)}が落ちている。${lostBy(S, i, seen)}。`
          : `${n(i)}が、持ち主のないまま残されている。`,
        findActions(S, hero, i, seen),
        15,
      );
  for (const i of to(S, "ownedBy", hero).map((r) => r.from))
    if (isCoreHere(i))
      add(
        i,
        "matter",
        asFacility(S, asItem(S, i).of as string).unstarted
          ? `据え付けを待つ${n(i)}`
          : `戻ってきた${n(i)}`,
        `${n(i)}は、${n(asItem(S, i).of)}に欠かせない部品だ。`,
        bindMeans(ctx, {
          kind: "install",
          target: i,
          cap: null,
          ops: [{ op: "move", type: "at", from: i, to: here }],
        }),
        60,
      );
  for (const c of ofKind(S, "creature"))
    if (lairOf(S, c) === here && known(S, whereaboutsOf(S, c) as string))
      add(
        c,
        "matter",
        `${n(c)}の巣`,
        `${n(here)}の外れに、${n(c)}が潜んでいる。${plightText(S, c)}。`,
        lairActions(ctx, c),
        55,
      );
  for (const q of ofKind(S, "person"))
    if (q !== hero && alive(S, q) && placeOf(S, q) === here && !isLost(S, q))
      personEvents(ctx, ses, q, add);
  events.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  return events;
}

// Where a beast of the past hides. Creatures of the road have no lair.
export const lairOf = (S: State, id: string | undefined) => {
  const e = id ? ent(S, id) : undefined;
  return e?.kind === "creature" && e.plight && prowls(S, e.id)
    ? placeOf(S, e.id)
    : null;
};
// Facing a beast at its lair: a fight, somebody else's hands, or a way to send it home.
function lairActions(ctx: Context, c: string): ActionDraft[] {
  const { S, def, seen } = ctx,
    n = nameOf(S, c),
    slay: Op = { op: "set", id: c, key: "alive", value: false },
    leave: Op = { op: "set", id: c, key: "left", value: true },
    gentle = heroCap(S, def, "calm");
  const kill = forecast(S, def, [slay], seen);
  const out: ActionDraft[] = [
    {
      kind: "slay",
      target: c,
      delta: { kind: "slay", target: c },
      ops: [slay],
      means: { type: "force", with: c },
      battle: c,
      label: `${n}に戦いを挑む`,
      effects: kill?.effects ?? [],
      notes: ["道中の獣よりも手強い", ...(kill?.warnings ?? [])],
    },
    ...bindMeans(ctx, {
      kind: "slay",
      target: c,
      cap: "hunt",
      ops: [slay],
    }),
  ];
  const { effects, warnings: notes } = forecast(S, def, [leave], seen) ?? {
    effects: [],
    warnings: [],
  };
  if (gentle)
    out.push({
      kind: "soothe",
      target: c,
      delta: { kind: "soothe", target: c },
      ops: [leave],
      means: { type: "calm", with: c, via: "art:calm" },
      label: `「${gentle.cardName}」で${n}をなだめ、立ち去らせる`,
      effects,
      notes,
    });
  if (asCreature(S, c).plight === "hungry") {
    const food = foodFor(S, def.hero),
      mine = food && one(S, "ownedBy", food) === def.hero ? food : null;
    out.push({
      kind: "feed",
      target: c,
      delta: { kind: "feed", target: c },
      ops: [leave, ...(mine ? [{ op: "retire", id: mine } as Op] : [])],
      means: { type: "bargain" },
      label: `${mine ? nameOf(S, mine) : "食べ物"}を与え、${n}を立ち去らせる`,
      effects,
      notes,
      ...(mine ? {} : { disabled: "与えられる食べ物がない" }),
    });
  }
  return out;
}

const lostBy = (S: State, i: string, seen: Set<string>) => {
  const p = loserOf(S, i);
  return p && seen.has(p)
    ? `${nameOf(S, p)}の持ち物だという印がある`
    : "持ち主の印があるが、まだ知らない誰かのものだ";
};
// Something that is missed is either carried back or kept, and which one is settled on the spot.
function findActions(
  S: State,
  hero: string,
  i: string,
  seen: Set<string>,
): ActionDraft[] {
  const p = loserOf(S, i),
    name = nameOf(S, i),
    draft = {
      kind: "pick" as const,
      target: i,
      means: { type: "direct" as const },
      effects: [],
    };
  if (!p)
    return [
      {
        ...draft,
        ops: [link("ownedBy", i, hero)],
        label: `${name}を拾う`,
        notes: [],
        gains: i,
      },
    ];
  const who = seen.has(p) ? nameOf(S, p) : "持ち主",
    pick = (key: "entrusted" | "taken"): Op[] => [
      link("ownedBy", i, hero),
      { op: "set", id: i, key: "entrusted", value: key === "entrusted" },
      { op: "set", id: i, key: "taken", value: key === "taken" },
    ];
  return [
    {
      ...draft,
      ops: pick("entrusted"),
      label: `${name}を預かって届ける`,
      notes: [
        `${who}に返せば、大きな信頼を得る`,
        ent(S, i).battle
          ? "返すまで山札に入らず、取引にも使えない"
          : "返すまで取引にも贈り物にも使えない",
      ],
    },
    {
      ...draft,
      ops: pick("taken"),
      label: `${name}を自分のものにする`,
      notes: [
        "すぐに使える",
        `持ったまま${who}の前で何かをすれば、気づかれて信頼を失う`,
        "後で返しても、信頼はわずかしか増えない",
      ],
      gains: i,
    },
  ];
}

// The same situations gathered by whom or what they concern, most pressing first.
export function subjects(ses: Session, def: Definition): Subject[] {
  const S = ses.S,
    here = siteOfPlace(S, def.hero),
    events = situations(ses, def, true),
    out = new Map<string, Subject>();
  const at = (id: string) => {
    const s = out.get(id) ?? { id, situations: [], help: [] };
    out.set(id, s);
    return s;
  };
  for (const e of events) at(e.target).situations.push(e);
  for (const p of ofKind(S, "person"))
    if (
      p !== def.hero &&
      alive(S, p) &&
      placeOf(S, p) === here &&
      !isLost(S, p)
    )
      at(p).help = events
        .filter((e) => ent(S, e.target).kind !== "person")
        .flatMap((e) => e.actions)
        .filter((a) => a.consent === p);
  return [...out.values()];
}
export const choices = (s: Subject) => [
  ...s.situations.flatMap((e) => e.actions),
  ...s.help,
];

// Whether a facility is still waiting for its very first run.
export const neverRan = (ses: Session, f: string) =>
  Boolean(asFacility(ses.S, f).unstarted) &&
  !prop(ses.S, f, "working") &&
  !ses.history.some((c) =>
    c.diff.some((d) => d.key === `${f}.working` && d.after === true),
  );
export function facilityState(
  ses: Session,
  def: Definition,
  f: string,
  here: string,
) {
  const S = ses.S;
  const { req } = asFacility(S, f);
  const raiders = (x: string) =>
    besetBy(S, x)
      .map((c) => (ses.seen.includes(c) ? nameOf(S, c) : "得体の知れない獣"))
      .join("と");
  const misses = explain(
    S,
    and(
      eq(f, "broken", false),
      eq(f, "sealed", false),
      eq(f, "beset", false),
      ...(req ? conjuncts(req) : []),
    ),
  ).misses;
  const why = misses.map(({ expr: e }) => {
    if (e[0] === "eq" && e[1][0] === "prop" && e[1][2] === "broken")
      return "壊れている";
    if (e[0] === "eq" && e[1][0] === "prop" && e[1][2] === "sealed")
      return "封じられている";
    if (e[0] === "eq" && e[1][0] === "prop" && e[1][2] === "beset")
      return `${raiders(f)}に荒らされている`;
    const spoilt =
      e[0] === "any" &&
      e[2].kind === "source" &&
      to(S, "supplies", f)
        .map((r) => r.from)
        .find((x) => prop(S, x, "beset"));
    if (spoilt)
      return `${nameOf(S, spoilt)}が${raiders(spoilt)}に荒らされている`;
    if (e[0] === "any" && e[2].kind === "source")
      return `${def.frame.substances.find((s) => s.id === e[2].tag)?.word ?? "必要なもの"}が届いていない`;
    if (e[0] === "any")
      return `${def.frame.principles.find((p) => p.id === e[2].skill)?.word ?? ""}を扱える者が持ち場にいない`;
    if (e[0] === "rel" && e[1] === "at")
      return `${nameOf(S, e[2] as string)}がない`;
    if (e[0] === "lt") return `${nameOf(S, e[1][1] as string)}に覆われている`;
    return "何かが足りない";
  });
  const n = nameOf(S, f),
    at = placeOf(S, f) === here ? "" : `${nameOf(S, placeOf(S, f))}にある`;
  return prop(S, f, "working")
    ? `${at}${n}は、休みなく動いている。`
    : `${at}${n}は${neverRan(ses, f) ? "、まだ一度も動いたことがない" : "止まっている"}。${[...new Set(why)].join("うえに、")}ためだ。`;
}

function personEvents(ctx: Context, ses: Session, q: string, add: Add) {
  const { S, def, here } = ctx,
    hero = def.hero,
    e = asPerson(S, q),
    n = (id: string | null | undefined) => nameOf(S, id),
    name = n(q);
  const free = isFree(S, q),
    // Whoever the hero shelters keeps out of sight, but not from the hero.
    open = free || (Boolean(e.props.sheltered) && !one(S, "confinedIn", q)),
    mate = has(S, "accompanies", q, hero),
    like = feels(S, q, hero);
  const cell = one(S, "confinedIn", q);
  const matters: ActionDraft[] = [];
  if (cell)
    matters.push(
      ...stepsToward(S, eq(cell, "sealed", false)).flatMap((d) =>
        bindMeans(ctx, { ...d, kind: "unseal" }),
      ),
    );
  if (prop(S, q, "ailing"))
    matters.push(
      ...stepsToward(S, eq(q, "ailing", false))
        .filter((d) => d.kind === "heal")
        .flatMap((d) => bindMeans(ctx, d)),
    );
  if (matters.length)
    add(
      q,
      "matter",
      cell ? `捕らわれた${name}` : `苦しむ${name}`,
      cell
        ? `${name}は${n(cell)}に閉じ込められている。${prop(S, q, "ailing") ? "体も弱っている。" : ""}`
        : `${name}は体を損ない、思うように動けずにいる。`,
      matters,
      50,
    );

  if (isMissing(S, q) && !e.props.sheltered)
    add(
      q,
      "search",
      `見つかった${name}`,
      absentText(S, def, q),
      searchActions(ctx, q),
      70,
    );

  // Whoever set a beast loose can call it back, once the hero knows who that was.
  for (const c of ofKind(S, "creature"))
    if (free && lairOf(S, c) && asCreature(S, c).cause === q) {
      const calls = stepsToward(S, away(c))
        .filter((d) => d.kind === "recall")
        .flatMap((d) => bindMeans(ctx, d));
      if (calls.length)
        add(
          q,
          "beast",
          `${n(c)}を放った${name}`,
          `${n(c)}を放ったのは${name}だ。${name}の声になら、今も従うだろう。`,
          calls,
          48,
        );
    }

  // Conversation: what this person knows and is willing to share.
  const talk: ActionDraft[] = [];
  const facts = from(S, "knows", q)
    .map((r) => r.to)
    .filter((i) => !known(S, i))
    .sort((a, b) => rank(S, a) - rank(S, b) || (a < b ? -1 : 1));
  for (const i of cap1(facts, 3)) {
    const own =
      asInfo(S, i).disgraces === q ||
      (asInfo(S, i).fact === "motive" &&
        def.past.find((h) => h.id === asInfo(S, i).change)?.actor === q);
    const topic = infoTopic(S, def, i),
      ops: Op[] = [
        {
          op: "reveal",
          id: i,
          discovered: true,
          evidence: !own && asInfo(S, i).fact !== "means",
        },
      ];
    if (!confides(S, q, i)) continue;
    const guard = own ? 25 : Math.round((1 - e.drives.empathy) * 14);
    if (like >= guard)
      talk.push({
        kind: "learn",
        target: i,
        ops,
        means: { type: "consent", with: q },
        label: `${topic}について聞く`,
        effects: [],
        notes: [],
        consent: q,
      });
    else {
      const o = cheapestOffer(
        S,
        def,
        q,
        Math.max(5, Math.round((guard - like) * 0.8)),
      );
      talk.push({
        kind: "learn",
        target: i,
        ops: [...o.ops, ...ops],
        means: { type: "bargain", with: q },
        label: o.unaffordable
          ? `${topic}について聞く`
          : `${o.text}、${topic}について聞く`,
        effects: [],
        notes: [],
        consent: q,
        ...termsOf(o, `${topic}について聞く`),
        ...(o.unaffordable
          ? { disabled: `${name}は口が重い（信頼か、${o.text}が要る）` }
          : {}),
      });
    }
  }
  const wronged =
    free &&
    e.suspects &&
    (e.suspects.who === hero || ctx.seen.has(e.suspects.who)) && // strangers go unnamed
    feels(S, q, e.suspects.who) < 20
      ? e.suspects
      : null;
  if (wronged) talk.push(...clearSuspicion(ctx, q, wronged));
  if (free) talk.push(...demands(ctx, q), ...confront(ctx, q));
  talk.push(...hush(ctx, q));
  for (const i of ofKind(S, "info"))
    if (
      known(S, i) &&
      i !== wronged?.info && // told together with the plea to make up
      unsettled(S, i) &&
      ["cause", "deed"].includes(asInfo(S, i).fact) &&
      !has(S, "knows", q, i) &&
      free
    ) {
      const h = def.past.find((x) => x.id === asInfo(S, i).change);
      if (
        h?.actor &&
        h.actor !== q &&
        (h.victim === q || feels(S, q, h.actor) > 20)
      )
        talk.push({
          kind: "tell",
          target: i,
          ops: [
            { op: "link", type: "knows", from: q, to: i },
            { op: "feel", from: q, to: h.actor, delta: -40 },
            { op: "feel", from: q, to: hero, delta: 8 },
            ...betrayal(S, hero, i, "tell").ops,
          ],
          means: { type: "direct" },
          label: `${name}に${infoTopic(S, def, i)}を伝える`,
          effects: [`${name}の${n(h.actor)}を見る目が変わる`],
          notes: betrayal(S, hero, i, "tell").notes,
        });
    }
  for (const i of ofKind(S, "info"))
    if (
      free &&
      known(S, i) &&
      unsettled(S, i) &&
      ["cause", "deed"].includes(asInfo(S, i).fact) &&
      asInfo(S, i).disgraces &&
      (prop(S, i, "evidence") || like >= 30) &&
      asInfo(S, i).disgraces !== q
    ) {
      const culprit = n(asInfo(S, i).disgraces),
        cost = betrayal(S, hero, i, "publish"),
        ops: Op[] = [
          { op: "reveal", id: i, discovered: true, public: true },
          ...cost.ops,
        ],
        outlook = forecast(S, def, ops, ctx.seen);
      const effects = outlook?.effects ?? [];
      talk.push({
        kind: "publish",
        target: i,
        ops,
        means: { type: "direct" },
        label: `${name}を通じ、${infoTopic(S, def, i)}を公にする`,
        effects: [
          ...(effects.some((x) => x.startsWith(`${culprit}が`))
            ? effects
            : [`${culprit}の立場が危うくなる`, ...effects]),
          ...resentment(ctx, i, false),
        ],
        notes: [...cost.notes, ...(outlook?.warnings ?? [])],
      });
      break;
    }
  const pastOf = (i: string) =>
    def.past.find((h) => h.id === asInfo(S, i).change);
  const isMotive = (i: string) =>
    asInfo(S, i).fact === "motive" && pastOf(i)?.victim === q;
  // One person may have been wronged more than once.
  const first = ofKind(S, "info").find((i) => {
    const by = isMotive(i) && known(S, i) && pastOf(i)?.actor;
    return by && alive(S, by) && feels(S, q, by) < 20 && !hushed(S, i);
  });
  const h = first ? pastOf(first) : undefined;
  if (free && h?.actor) {
    const v = e.values.find((x) => x.id === h.valueId),
      now = feels(S, q, h.actor);
    const eased = !v || evaluate(S, v.desired);
    if (alive(S, h.actor) && now < 20)
      talk.push({
        kind: "reconcile",
        target: q,
        person: h.actor,
        ops: [{ op: "feel", from: q, to: h.actor, delta: 20 - now + 5 }],
        delta: { kind: "reconcile", target: q, person: h.actor },
        means: { type: "direct" },
        label: `${n(h.actor)}の事情を話し、${name}に和解を勧める`,
        effects: [`${name}が${n(h.actor)}を許す`],
        notes: [],
        ...(eased ||
        like >= 45 ||
        (ent(S, hero).caps ?? []).some((c) => c.op === "debate")
          ? {}
          : { disabled: `${name}の失ったものがまだ戻っていない` }),
      });
  }
  if (free && !mate && !one(S, "staffs", q)) {
    const shared = e.values.some(
      (v) =>
        !evaluate(S, v.desired) &&
        !["seat", "prize", "justice"].includes(v.kind) && // not a wish to share
        asPerson(S, hero).values.some((w) => w.about === v.about),
    );
    const ready = like >= 40 || (shared && like >= 0);
    if (ready || like >= 15)
      talk.push({
        kind: "recruit",
        target: q,
        hero,
        delta: { kind: "recruit", target: q, hero },
        ops: [{ op: "link", type: "accompanies", from: q, to: hero }],
        means: { type: "consent", with: q },
        label: `${name}に同行を頼む`,
        effects: [],
        notes: [],
        gains: q,
        ...(ready
          ? {}
          : { disabled: `${name}はまだ、旅を共にするほど心を許していない` }),
      });
  }
  if (free) talk.push(...backing(ctx, ses, q), ...assurances(S, q));
  if (mate)
    talk.push({
      kind: "part",
      target: q,
      delta: { kind: "part", target: q },
      ops: [
        { op: "unlink", type: "accompanies", from: q, to: hero },
        link("at", q, here),
      ],
      means: { type: "direct" },
      label: `${name}とここで別れる`,
      effects: [],
      notes: [`${name}のカードを失う`],
    });
  if (talk.length)
    add(q, "talk", `${e.roleWord}の${name}`, greeting(ses, def, q), talk, 25);

  // Someone with the right ability can be asked to travel to where it is needed.
  if (free && !mate && !one(S, "staffs", q)) {
    const jobs = ctx.jobs ?? remoteJobs(S, ctx.seen);
    ctx.jobs = jobs;
    const errands: ActionDraft[] = [];
    for (const d of jobs) {
      if (
        d.site === here ||
        !d.cap ||
        !capHolders(S, d.cap, d.target).some(
          (x) => x.who === q && !x.cap.natural,
        )
      )
        continue;
      const ends =
        ent(S, d.target).kind === "route"
          ? [asRoute(S, d.target).a, asRoute(S, d.target).b]
          : [d.site];
      const site = ends.find((x) => {
        const p = findPath(S, here, x);
        return p && !p.blocked.length;
      });
      if (!site || site === here) continue;
      const guards = objectorsTo(S, def, site, d.ops, d.target, [hero, q], q);
      for (const a of bindMeans(ctx, {
        ...d,
        site,
        ops: [link("at", q, site), ...d.ops],
      }))
        if (a.means.via === q || a.means.with === q)
          errands.push({
            ...a,
            label: a.label.replace(
              `${name}に頼み、`,
              `${name}に${n(site)}まで出向いてもらい、`,
            ),
            ...(guards.length
              ? {
                  disabled: `現地で${n(guards[0].p)}が立ちはだかる`,
                  unaffordable: false,
                  tradable: false, // no payment gets past them
                }
              : {}),
          });
    }
    if (errands.length)
      add(
        q,
        "errand",
        `${name}の腕を頼る`,
        `${name}なら、離れた土地の困りごとにも手を貸せそうだ。`,
        errands.filter((a) => a.means.type !== "force"),
        30,
      );
  }

  // Belongings, lessons and services.
  const trade: ActionDraft[] = [];
  // Only the first few are shown: what the hero is after, then what opens or runs something.
  const sought = JSON.stringify([
    asPerson(S, hero).values.map((v) => v.desired),
    ses.endings.filter((x) => x.discovered).map((x) => x.condition),
  ]);
  const urgency = (i: string) =>
    sought.includes(`"${i}"`)
      ? 2
      : Number(["core", "key", "tool"].includes(asItem(S, i).role));
  const goods = to(S, "ownedBy", q)
    .map((r) => r.from)
    .sort((a, b) => urgency(b) - urgency(a) || (a < b ? -1 : 1));
  for (const i of cap1(goods, 3))
    if (open)
      for (const a of bindMeans(ctx, {
        kind: "receive",
        target: i,
        cap: null,
        ops: [link("ownedBy", i, hero)],
      }))
        if (
          a.means.type !== "force" ||
          ["core", "key", "relic", "spoil", "tool"].includes(asItem(S, i).role)
        )
          trade.push({ ...a, gains: i });
  let sales = 0;
  for (const i of to(S, "ownedBy", hero).map((r) => r.from)) {
    if (isEntrusted(S, i) && loserOf(S, i) !== q) continue;
    const g = gain(S, def, q, [link("ownedBy", i, q)]) ?? 0;
    const longed = e.values.some((v) => v.kind === "prize" && v.about === i);
    const kept = Boolean(prop(S, i, "taken")) && loserOf(S, i) === q;
    if (g > 5)
      trade.push({
        kind: "give",
        target: i,
        person: q,
        delta: { kind: "give", target: i, person: q },
        ops: [
          link("ownedBy", i, q),
          ...(kept
            ? []
            : [{ op: "feel", from: q, to: hero, delta: 25 } satisfies Op]),
        ],
        means: { type: "direct" },
        label: `${name}に${n(i)}を${longed ? "渡す" : "返す"}`,
        short: longed ? "渡す" : "返す",
        effects: [kept ? `${name}の信頼が少し増す` : `${name}の信頼を得る`],
        notes:
          ent(S, i).battle && !isEntrusted(S, i)
            ? ["対応するカードを失う"]
            : [],
      });
    else if (
      def.frame.coin &&
      ["goods", "gear"].includes(asItem(S, i).role) &&
      free &&
      buysItem(S, q, i)
    ) {
      const c = Math.min(
        prop(S, q, "coin") ?? 0,
        Math.floor(
          (itemWorth(S, i, q) * (e.role === "trader" ? 0.8 : 0.5)) / 5,
        ) * 5,
      );
      if (c > 0 && sales < 5) {
        sales++;
        trade.push({
          kind: "give",
          target: i,
          person: q,
          delta: { kind: "give", target: i, person: q },
          ops: [
            link("ownedBy", i, q),
            { op: "add", id: q, key: "coin", delta: -c },
            { op: "add", id: hero, key: "coin", delta: c },
          ],
          means: { type: "bargain", with: q },
          label: `${n(i)}を${def.frame.coin}${c}枚で売る`,
          short: `${def.frame.coin}${c}枚で売る`,
          effects: [],
          notes: ent(S, i).battle ? ["対応するカードを失う"] : [],
        });
      }
    }
  }
  if (free && !goods.length && trade.length === sales) {
    const i = ownItems(S, hero).find((x) => asItem(S, x).role === "goods");
    if (i)
      trade.push({
        kind: "give",
        target: i,
        person: q,
        delta: { kind: "give", target: i, person: q },
        ops: [
          link("ownedBy", i, q),
          {
            op: "feel",
            from: q,
            to: hero,
            delta: Math.round(itemWorth(S, i, q) * 1.2),
          },
        ],
        means: { type: "direct" },
        label: `${name}に${n(i)}を贈る`,
        short: "贈る",
        effects: [`${name}の信頼が増す`],
        notes: [],
      });
  }
  if (trade.length)
    add(
      q,
      "trade",
      `${name}の持ち物`,
      `${name}が荷を広げ、品を見せてくれた。`.replace(
        "が荷を広げ、品を見せてくれた",
        goods.length
          ? `は${goods.slice(0, 2).map(n).join("や")}を持っている`
          : "は手ぶらでいる",
      ),
      trade,
      12,
    );
  const grow: ActionDraft[] = [];
  if (open && e.teaches) {
    const cardId = e.teaches.principle
      ? `cd:sk:${e.teaches.principle}`
      : `cd:art:${e.teaches.art}`;
    if (!ses.deck.some((c) => c.defId === cardId))
      grow.push(
        paid(S, def, q, 14, {
          kind: "lesson",
          target: q,
          special: { type: "learn", card: cardId },
          label: `「${def.cards[cardId].name}」を習う`,
          card: cardId,
        }),
      );
  }
  if (open) grow.push(...services(S, def, q, q, ses));
  for (const f of ofKind(S, "facility"))
    if (
      free &&
      placeOf(S, f) === here &&
      prop(S, f, "working") &&
      controllerPerson(S, f) === q
    )
      grow.push(...services(S, def, f, q, ses));
  if (grow.length)
    add(
      q,
      "growth",
      `${name}の手ほどき`,
      `${name}には、人に授けられる技がある。`,
      grow,
      14,
    );

  // Office and hostility.
  const hard: ActionDraft[] = [];
  for (const r of to(S, "heldBy", q)) {
    if (
      !free ||
      !ses.endings.some(
        (x) =>
          x.discovered && JSON.stringify(x.condition).includes(`"${r.from}"`),
      )
    )
      continue;
    const heirs = heirsTo(ses.endings, r.from);
    const heir = heirs.includes(hero) ? hero : (heirs[0] ?? null);
    if (heir === q) continue;
    hard.push(
      ...bindMeans(ctx, {
        kind: heir ? "appoint" : "depose",
        target: r.from,
        person: heir,
        cap: "depose",
        ops: [
          heir
            ? link("heldBy", r.from, heir)
            : { op: "unlink", type: "heldBy", from: r.from, to: q },
        ],
      }),
    );
  }
  const guilt = def.past.find(
    (h) =>
      h.actor === q &&
      h.valueId &&
      ofKind(S, "info").some(
        (i) =>
          asInfo(S, i).change === h.id &&
          asInfo(S, i).fact === "cause" &&
          known(S, i),
      ) &&
      (h.victim === hero ||
        ses.endings.some((x) => x.discovered && x.cause === h.id)),
  );
  const promise = pledges(S).find((x) => x.by === q && !x.done);
  if (promise) hard.push(...punishments(ctx, ses, promise));
  if (
    free &&
    !mate &&
    (guilt || like <= -40) &&
    !hard.some((a) => a.kind === "slay")
  )
    hard.push(...slaying(ctx, ses, q));
  if (hard.length)
    add(
      q,
      "conflict",
      `${name}との対立`,
      guilt
        ? `${eventNoun(S, guilt)}に関わった${name}が、目の前にいる。`
        : promise
          ? `${n(promise.victim)}と約束した裁きを受けるべき${name}が、目の前にいる。`
          : `${name}はこちらに敵意を向けている。`,
      hard,
      20,
    );
}
function slaying(
  { S, def, seen }: Context,
  ses: Session,
  q: string,
): ActionDraft[] {
  const ops: Op[] = [{ op: "set", id: q, key: "alive", value: false }],
    outlook = forecast(S, def, ops, seen);
  // Endings that only this person could have brought about.
  const lost =
    hypothetical(S, def, ops, () =>
      ses.endings
        .filter(
          (e) =>
            e.discovered &&
            !e.lost &&
            e.type !== "own" &&
            impossible(S, e.condition),
        )
        .map((e) => `「${endingText(S, def, e)}」ことは、二度とできない`),
    ) ?? [];
  return [
    {
      kind: "slay",
      target: q,
      delta: { kind: "slay", target: q },
      ops,
      means: { type: "force", with: q },
      battle: q,
      label: `${nameOf(S, q)}を討つ`,
      effects: outlook?.effects ?? [],
      notes: [
        "取り返しはつかない",
        ...(outlook?.warnings ?? []),
        ...lost.slice(0, 2),
      ],
    },
  ];
}
// What the hero promised somebody to do to this person.
function punishments(
  ctx: Context,
  ses: Session,
  { by: q, info }: Pledge,
): ActionDraft[] {
  const { S, def, seen } = ctx,
    { hero } = def,
    name = nameOf(S, q);
  if (!isFree(S, q)) return [];
  const ways = penalties(S, Boolean(wrongOf(S, def, info)?.deadly)),
    bars = ways.includes("confine") ? lockUp(S, q) : null,
    out: ActionDraft[] = [];
  if (bars) {
    const outlook = forecast(S, def, bars, seen),
      cell = nameOf(
        S,
        ofKind(S, "facility").find((f) =>
          bars.some((o) => "to" in o && o.to === f),
        ),
      );
    const capture = (
      means: Means,
      label: string,
      grudge: number,
      battle?: string,
    ): ActionDraft => ({
      kind: "confine",
      target: q,
      delta: { kind: "confine", target: q },
      ops: [...bars, { op: "feel", from: q, to: hero, delta: grudge }],
      means,
      label,
      ...(battle ? { battle } : {}),
      effects: outlook?.effects ?? [],
      notes: [`${name}に恨まれる`, ...(outlook?.warnings ?? [])],
    });
    const seat = authorityOver(S, heroSide(S, def), q, q);
    if (outlook) {
      if (seat)
        out.push(
          capture(
            { type: "authority", with: q, via: seat },
            `${nameOf(S, seat)}の権限で、${name}を${cell}に捕らえる`,
            -30,
          ),
        );
      out.push(
        capture(
          { type: "force", with: q },
          `${name}と戦い、${cell}に捕らえる`,
          -45,
          q,
        ),
      );
    }
  }
  if (ways.includes("slay")) out.push(...slaying(ctx, ses, q));
  return has(S, "accompanies", q, hero)
    ? out.map((a) => ({
        ...a,
        disabled: `${name}は今、旅を共にしている。まず別れなければならない`,
      }))
    : out;
}
function absentText(S: State, def: Definition, m: string) {
  const { absence, props, home } = asPerson(S, m),
    name = nameOf(S, m),
    back = nameOf(S, home);
  const mind = {
    stranded: `「${back}へ帰りたい。だが、道が閉ざされていた」`,
    fled: readyToReturn(S, m)
      ? "「もう、恐れることはないのだな」"
      : "「戻れば、また同じ目に遭う。放っておいてくれ」",
    hiding: readyToReturn(S, m)
      ? "「思いは果たされた。もう隠れている理由もない」"
      : "「まだ帰れない。やり残したことがある」",
  }[absence?.why ?? "stranded"];
  return `${sentence(`${name}は、${absenceText(S, def, m)}`)}${mind}${props.word ? `${name}からの便りは、もう預かっている。` : ""}`;
}
// Who learns what from each choice is told beforehand, and strangers go unnamed.
function fates(ctx: Context, m: string, kind: "fetch" | "entrust" | "shelter") {
  const { S, def, seen } = ctx;
  return [
    ...new Set(
      waitingFor(S, m).flatMap((p) => {
        if (p === def.hero)
          return prop(S, m, "met") ? [] : ["捜し出すという自分の願いは叶う"];
        const who = seen.has(p) ? nameOf(S, p) : "帰りを待つ誰か";
        return {
          fetch: `${who}の願いも叶い、信頼を得る`,
          entrust: `${who}の願いは、無事を伝えに行くまで叶わない`,
          shelter: `${who}の願いは、二度と叶わない`,
        }[kind];
      }),
    ),
  ];
}
// Three ways to end a search. Until the hero brings the person home or hides them for good, the choice stays open.
function searchActions(ctx: Context, m: string): ActionDraft[] {
  const { S, def, here } = ctx,
    hero = def.hero,
    name = nameOf(S, m),
    { home, props, absence } = asPerson(S, m),
    ready = readyToReturn(S, m),
    way = findPath(S, here, home),
    met: Op = { op: "set", id: m, key: "met", value: true };
  const back = phrase(S, def, { kind: "fetch", target: m });
  const fetch = (
    means: Means,
    label: string,
    delta: number,
    notes: string[] = [],
  ): ActionDraft => ({
    kind: "fetch",
    target: m,
    delta: { kind: "fetch", target: m },
    ops: [
      met,
      link("at", m, home),
      { op: "set", id: m, key: "missing", value: false },
      ...(delta ? [{ op: "feel", from: m, to: hero, delta } as Op] : []),
      ...waitingFor(S, m)
        .filter((p) => p !== hero)
        .map((p): Op => ({ op: "feel", from: p, to: hero, delta: 20 })),
    ],
    means,
    label,
    effects: [`${name}が${nameOf(S, home)}へ帰る`],
    notes: [...notes, ...fates(ctx, m, "fetch")],
    ...(way && !way.blocked.length
      ? {}
      : { disabled: `${nameOf(S, home)}へ帰る道が断たれている` }),
  });
  const out: ActionDraft[] = [];
  if (ready) out.push(fetch({ type: "direct" }, back, 10));
  else {
    if (feels(S, m, hero) >= 40)
      out.push(
        fetch({ type: "consent", with: m }, `自分を信じるよう頼み、${back}`, 0),
      );
    if (heroCap(S, def, "debate"))
      out.push(
        fetch(
          { type: "debate", with: m, via: "art:debate" },
          `理を説き、${back}`,
          0,
        ),
      );
    out.push(
      fetch(
        { type: "force", with: m },
        `嫌がるのを押し切って、${back}`,
        Math.min(-35, -20 - feels(S, m, hero)),
        [`${name}は帰ることを望んでおらず、深く恨まれる`],
      ),
    );
  }
  if (!props.word)
    out.push({
      kind: "entrust",
      target: m,
      delta: { kind: "entrust", target: m },
      ops: [met, { op: "set", id: m, key: "word", value: true }],
      means: { type: "direct" },
      label: phrase(S, def, { kind: "entrust", target: m }),
      effects: [`${name}はここに残る`],
      notes: fates(ctx, m, "entrust"),
    });
  // Somebody who only lacks a road home has no use for a hiding place.
  if (absence?.why !== "stranded")
    out.push({
      kind: "shelter",
      target: m,
      delta: { kind: "shelter", target: m },
      ops: [
        met,
        { op: "set", id: m, key: "sheltered", value: true },
        { op: "feel", from: m, to: hero, delta: 40 },
      ],
      means: { type: "direct" },
      label: `誰にも明かさないと約束し、${phrase(S, def, { kind: "shelter", target: m })}`,
      effects: [`${name}の深い信頼を得る`],
      notes: ["取り返しはつかない", ...fates(ctx, m, "shelter")],
    });
  return out;
}
// Handing over the word that a missing person is safe.
function assurances(S: State, q: string): ActionDraft[] {
  return asPerson(S, q)
    .values.filter(
      (v) =>
        v.kind === "reunion" &&
        isMissing(S, v.about) &&
        prop(S, v.about, "word") &&
        !prop(S, v.about, "sheltered"),
    )
    .map((v) => ({
      kind: "assure",
      target: v.about,
      person: q,
      delta: { kind: "assure", target: v.about, person: q },
      ops: [{ op: "set", id: v.about, key: "missing", value: false }],
      means: { type: "direct" },
      label: `${nameOf(S, v.about)}の無事を${nameOf(S, q)}に知らせる`,
      effects: [`${nameOf(S, q)}の願いが叶う`],
      notes: [],
    }));
}
// Who the known endings would put in an office.
const heirsTo = (endings: Session["endings"], office: string) =>
  endings
    .filter((x) => x.discovered)
    .flatMap((x): Ending["goals"] => x.goals)
    .filter((g) => g.about === office && g.desired[0] === "rel")
    .map((g) => (g.desired as RelExpr)[3] as string);
// People whose word counts when an office is filled: its own group, or anybody where it has none.
export function voices(S: State, hero: string, office: string) {
  const holder = one(S, "heldBy", office),
    { group } = asOffice(S, office);
  const folk = ofKind(S, "person").filter(
    (p) =>
      alive(S, p) &&
      p !== hero &&
      p !== holder &&
      !seeksOffice(S, p, office) &&
      (!holder || feels(S, p, holder) < 45),
  );
  const members = folk.filter((p) => group && has(S, "memberOf", p, group));
  return members.length ? members : folk;
}
// With somebody's word the hero can take an office without facing its holder, or when it is vacant.
function backing({ S, def }: Context, ses: Session, q: string): ActionDraft[] {
  const hero = def.hero,
    name = nameOf(S, q);
  return ofKind(S, "office")
    .filter(
      (o) =>
        one(S, "heldBy", o) !== hero &&
        heirsTo(ses.endings, o).includes(hero) &&
        voices(S, hero, o).includes(q),
    )
    .map((o) => {
      const holder = one(S, "heldBy", o),
        need = holder ? 45 : 15,
        lack = need - feels(S, q, hero),
        pay = cheapestOffer(S, def, q, lack > 0 ? Math.max(5, lack) : 0),
        change = { kind: "appoint" as const, target: o, person: hero },
        act = `${name}の推挙を受け、${phrase(S, def, change)}`;
      return {
        ...change,
        delta: change,
        ops: [
          ...pay.ops,
          link("heldBy", o, hero),
          ...(holder
            ? [{ op: "feel", from: holder, to: hero, delta: -25 } as Op]
            : []),
        ],
        means: { type: pay.free ? "consent" : "bargain", with: q },
        consent: q,
        label: pay.text && !pay.unaffordable ? `${pay.text}、${act}` : act,
        effects: [],
        notes: holder ? [`座を追われる${nameOf(S, holder)}の恨みを買う`] : [],
        ...termsOf(pay, act),
        ...(pay.unaffordable
          ? {
              disabled: `${name}の後ろ盾を得るには、信頼か、${pay.text}が要る`,
            }
          : {}),
      } satisfies ActionDraft;
    });
}
// Whether a promise keeps the hero from speaking of what a fact is about.
const hushed = (S: State, i: string) =>
  ofKind(S, "info").some(
    (x) => prop(S, x, "vowed") && asInfo(S, x).change === asInfo(S, i).change,
  );
const atStake = (S: State, hero: string, info: string) =>
  dilemmas(S, hero).some((x) => x.info === info);

// Speaking of what somebody dear did costs their trust, more so when everybody hears of it.
function betrayal(
  S: State,
  hero: string,
  info: string,
  how: "publish" | "tell",
): { ops: Op[]; notes: string[] } {
  const { by } = asInfo(S, info);
  if (!by || !atStake(S, hero, info)) return { ops: [], notes: [] };
  return {
    ops: [
      { op: "feel", from: by, to: hero, delta: how === "publish" ? -60 : -30 },
    ],
    notes: [
      how === "publish"
        ? `${nameOf(S, by)}に深く恨まれる`
        : `${nameOf(S, by)}の信頼を損なう`,
    ],
  };
}

// Who will think differently of the culprit once it is out.
function resentment(
  { S, def, seen }: Context,
  info: string,
  confessed: boolean,
): string[] {
  const x = outrage(S, def, info, confessed);
  if (!x) return [];
  const met = seen.has(x.victim) && !isLost(S, x.victim);
  return [
    `${met ? nameOf(S, x.victim) : "被害を受けた誰か"}の${nameOf(S, x.by)}を見る目が変わる`,
  ];
}

// Facing somebody dear with what they did. What becomes of the matter is settled here for good.
function confront(ctx: Context, q: string): ActionDraft[] {
  const { S, def, seen } = ctx,
    { hero } = def,
    name = nameOf(S, q);
  return dilemmas(S, hero)
    .filter((x) => x.culprit === q && known(S, x.info) && unsettled(S, x.info))
    .flatMap(({ info, wish }) => {
      const topic = infoTopic(S, def, info),
        draft = (kind: "vow" | "atone") => ({
          kind,
          target: info,
          delta: { kind, target: info, person: q },
          person: q,
        });
      const waiting = ofKind(S, "person").filter(
        (p) =>
          p !== hero &&
          alive(S, p) &&
          !seen.has(p) && // the others are named by the forecast
          asPerson(S, p).values.some(
            (v) => v.kind === "truth" && v.about === info,
          ),
      );
      const promise: Op[] = [
          { op: "set", id: info, key: "vowed", value: true },
          { op: "feel", from: q, to: hero, delta: 40 },
        ],
        losses = (ops: Op[]) => forecast(S, def, ops, seen);
      const blaming = ofKind(S, "person").filter(
        (p) =>
          alive(S, p) &&
          asPerson(S, p).suspects?.info === info &&
          feels(S, p, asPerson(S, p).suspects?.who as string) < 25,
      );
      const motive = motiveOf(S, info),
        trust = feels(S, q, hero) >= 45,
        debate = heroCap(S, def, "debate");
      const confession: Op[] = [
          { op: "set", id: info, key: "atoned", value: true },
          { op: "reveal", id: info, discovered: true, public: true },
          // Those who blamed somebody else hear it from the one who did it.
          ...blaming.map((p): Op => {
            const who = asPerson(S, p).suspects?.who as string;
            return {
              op: "feel",
              from: p,
              to: who,
              delta: 25 - feels(S, p, who),
            };
          }),
        ],
        outcome = losses(confession);
      const out: ActionDraft[] = [
        {
          ...draft("vow"),
          ops: promise,
          means: { type: "direct" },
          label: `${topic}を、誰にも明かさないと約束する`,
          effects: [`${name}の深い信頼を得る`],
          notes: [
            "取り返しはつかない",
            "ほかに事情を知る者や痕跡があれば、放っておくといずれ漏れる",
            ...(losses(promise)?.warnings ?? []),
            ...(wish.kind === "peace" && !evaluate(S, wish.desired)
              ? ["真相を告げて、自分への疑いを解くことはできなくなる"]
              : []),
            ...blaming.flatMap((p) => {
              const who = asPerson(S, p).suspects?.who as string;
              return who !== hero && seen.has(p) && seen.has(who)
                ? [
                    `${nameOf(S, p)}は、${nameOf(S, who)}の仕業だと思い込んだままになる`,
                  ]
                : [];
            }),
            ...(waiting.length
              ? ["真相を待つ誰かの願いは、二度と叶わない"]
              : []),
          ],
        },
        {
          ...draft("atone"),
          ops: confession,
          means:
            trust || !debate
              ? { type: "consent", with: q }
              : { type: "debate", with: q, via: "art:debate" },
          label: `${name}に、自ら${topic}を打ち明けるよう説く`,
          effects: [
            `${topic}が知れ渡る`,
            ...blaming
              .filter((p) => seen.has(p))
              .map(
                (p) =>
                  `${nameOf(S, p)}が${nameOf(S, asPerson(S, p).suspects?.who)}を許す`,
              ),
            ...(outcome?.effects ?? []),
            ...resentment(ctx, info, true),
          ],
          notes: [
            `自ら語れば、${name}は今の立場を失わずに済む`,
            ...(outcome?.warnings ?? []),
          ],
          ...(!motive || !known(S, motive)
            ? { disabled: `${name}がなぜそうしたのか、まだ分かっていない` }
            : trust || debate
              ? {}
              : { disabled: `${name}はまだ、そこまで心を開いていない` }),
        },
      ];
      return out;
    });
}
// Somebody wronged wants to see a deed punished. The hero can take that upon themselves or not.
function demands({ S, def }: Context, q: string): ActionDraft[] {
  const { hero } = def,
    name = nameOf(S, q),
    like = feels(S, q, hero);
  const reports = pledges(S)
    .filter((x) => x.victim === q && x.done)
    .map(({ info }): ActionDraft => {
      const d = { kind: "redress" as const, target: info, person: q };
      return {
        ...d,
        delta: d,
        ops: [
          { op: "set", id: info, key: "redressed", value: true },
          { op: "feel", from: q, to: hero, delta: 30 },
        ],
        means: { type: "direct" },
        label: phrase(S, def, d),
        effects: [`${name}の信頼が増す`],
        notes: [],
      };
    });
  if (like <= -30) return reports; // they do not speak of it to the hero
  const open = demandsOf(S, q).flatMap(({ info, by }): ActionDraft[] => {
    const culprit = nameOf(S, by),
      base = (kind: "pledge" | "dissuade" | "withdraw") => ({
        kind,
        target: info,
        person: q,
        delta: { kind, target: info, person: q },
        label: phrase(S, def, { kind, target: info, person: q }),
      });
    const feel = (from: string, to: string, delta: number): Op => ({
      op: "feel",
      from,
      to,
      delta,
    });
    if (prop(S, info, "pledged"))
      return [
        {
          ...base("withdraw"),
          ops: [
            { op: "set", id: info, key: "pledged", value: false },
            { op: "set", id: info, key: "declined", value: true },
            feel(q, hero, -40),
          ],
          means: { type: "direct" },
          effects: [],
          notes: [`${name}の信頼を大きく失う`, "同じ約束は、二度とできない"],
        },
      ];
    const ways = penalties(S, Boolean(wrongOf(S, def, info)?.deadly)),
      close = tieWord(S, by, hero),
      trust = like >= 45,
      debate = heroCap(S, def, "debate");
    return [
      ...(prop(S, info, "declined") || !ways.length
        ? []
        : [
            {
              ...base("pledge"),
              ops: [
                { op: "set", id: info, key: "pledged", value: true },
                feel(q, hero, 15),
              ],
              means: { type: "direct" },
              effects: [`${name}の信頼が増す`],
              notes: [
                `${culprit}を${ways.map((w) => (w === "confine" ? "牢に捕らえる" : "討つ")).join("か、")}ことになる`,
                ...(feels(S, hero, by) >= 45
                  ? [
                      close
                        ? `${culprit}は、あなたの${close}だ`
                        : `${culprit}は、あなたにとって大切な相手だ`,
                    ]
                  : []),
              ],
            } satisfies ActionDraft,
          ]),
      {
        ...base("dissuade"),
        ops: [feel(q, by, RESENTMENT.rest - feels(S, q, by))],
        means:
          trust || !debate
            ? { type: "consent", with: q }
            : { type: "debate", with: q, via: "art:debate" },
        effects: [`${name}は、裁きを望まなくなる`],
        notes: [],
        ...(trust || debate
          ? {}
          : { disabled: `${name}はまだ、あなたの言葉に耳を貸さない` }),
      },
    ];
  });
  return [...reports, ...open];
}
// Asking somebody who knows to keep it to themselves, as the hero has promised to.
function hush({ S, def }: Context, q: string): ActionDraft[] {
  const name = nameOf(S, q),
    like = feels(S, q, def.hero);
  return ofKind(S, "info")
    .filter(
      (i) =>
        prop(S, i, "vowed") &&
        !prop(S, i, "public") &&
        threatsTo(S, i).people.includes(q),
    )
    .map((info): ActionDraft => {
      const act = `${infoTopic(S, def, info)}を黙っていてほしいと${name}に頼む`,
        base = {
          kind: "hush" as const,
          target: info,
          person: q,
          delta: { kind: "hush" as const, target: info, person: q },
          effects: [`${name}の口から漏れることはなくなる`],
          notes: [],
          consent: q,
        },
        swear: Op = { op: "link", type: "sworn", from: q, to: info };
      if (like >= 30 || feels(S, q, asInfo(S, info).by as string) >= 45)
        return {
          ...base,
          ops: [swear],
          means: { type: "consent", with: q },
          label: act,
        };
      if (heroCap(S, def, "debate"))
        return {
          ...base,
          ops: [swear],
          means: { type: "debate", with: q, via: "art:debate" },
          label: `理を説いて、${act}`,
        };
      const o = cheapestOffer(
        S,
        def,
        q,
        Math.max(5, Math.round((30 - like) * 0.8)),
      );
      return {
        ...base,
        ops: [...o.ops, swear],
        means: { type: "bargain", with: q },
        label: o.unaffordable ? act : `${o.text}、${act}`,
        ...termsOf(o, act),
        ...(o.unaffordable
          ? {
              disabled: `${name}は黙っている代わりに、信頼か、${o.text}を求めている`,
            }
          : {}),
      };
    });
}
// Ways to make up with somebody who blames the wrong person: the truth, what they lost, or amends.
function clearSuspicion(
  { S, def }: Context,
  q: string,
  { who, info }: { who: string; info: string },
): ActionDraft[] {
  const hero = def.hero,
    name = nameOf(S, q),
    own = who === hero;
  if (!alive(S, who)) return [];
  const h = def.past.find((x) => x.id === asInfo(S, info).change),
    lost = asPerson(S, q).values.find((v) => v.id === h?.valueId),
    settled = Boolean(lost && evaluate(S, lost.desired)),
    now = feels(S, q, who),
    event = h ? eventNoun(S, h) : "";
  const base = {
    kind: "reconcile" as const,
    target: q,
    person: who,
    delta: { kind: "reconcile" as const, target: q, person: who },
    effects: [`${name}が${nameOf(S, who)}を許す`],
    notes: [],
  };
  const forgive: Op = { op: "feel", from: q, to: who, delta: 25 - now };
  const plea = own ? "疑いを解く" : `${nameOf(S, who)}への疑いを解く`;
  const out: ActionDraft[] = [],
    cost = prop(S, info, "public")
      ? { ops: [], notes: [] }
      : betrayal(S, hero, info, "tell");
  if (known(S, info) && !prop(S, info, "vowed"))
    out.push({
      ...base,
      ops: [
        ...(has(S, "knows", q, info)
          ? []
          : [{ op: "link", type: "knows", from: q, to: info } as Op]),
        forgive,
        ...(h?.actor && h.actor !== q
          ? [{ op: "feel", from: q, to: h.actor, delta: -40 } as Op]
          : []),
        ...cost.ops,
      ],
      notes: cost.notes,
      means: { type: "direct" },
      label: `${name}に${infoTopic(S, def, info)}を伝え、${plea}`,
    });
  else if (settled)
    out.push({
      ...base,
      ops: [forgive],
      means: { type: "direct" },
      label: `もう済んだことだと${name}に語りかけ、${own ? "和解する" : `${nameOf(S, who)}との和解を勧める`}`,
    });
  // Bound by a promise, the hero can still put an end to a false suspicion, though not with the truth.
  if (known(S, info) && prop(S, info, "vowed") && !prop(S, info, "public")) {
    const debate = heroCap(S, def, "debate"),
      trusted = feels(S, q, hero) >= 40;
    if (!own)
      out.push({
        ...base,
        ops: [forgive, { op: "feel", from: q, to: hero, delta: -60 }],
        means: { type: "direct" },
        label: `${event}は自分のせいだと${name}に告げ、${plea}`,
        notes: [
          "身に覚えのない罪を、自分のこととして背負う",
          `${name}に深く恨まれる`,
        ],
      });
    out.push({
      ...base,
      ops: [forgive],
      means: trusted
        ? { type: "consent", with: q }
        : { type: "debate", with: q, via: "art:debate" },
      label: `${event}は誰のせいでもなかったと${name}に言い聞かせ、${plea}`,
      notes: [`${name}に嘘をつくことになる`],
      ...(trusted || debate
        ? {}
        : { disabled: `${name}は、あなたの言葉をまだ信じない` }),
    });
  }
  // The blame can also be taken on for the sake of whoever really did it.
  if (own && (!known(S, info) || atStake(S, hero, info))) {
    const o = cheapestOffer(S, def, q, Math.round((25 - now) * 1.2)),
      act = `${event}を詫び、${name}と和解する`;
    out.push({
      ...base,
      ops: [...o.ops, forgive],
      means: { type: "bargain", with: q },
      consent: q,
      label: o.unaffordable ? act : `${o.text}、${act}`,
      notes: [
        "身に覚えのない罪を、自分のこととして背負う",
        ...(known(S, info)
          ? [`${nameOf(S, asInfo(S, info).by)}の名は出さない`]
          : []),
      ],
      ...termsOf(o, act),
      ...(o.unaffordable ? { disabled: `${name}は${o.text}を求めている` } : {}),
    });
  }
  return out;
}
function remoteJobs(S: State, seen: Set<string>) {
  // visible troubles that an ability could settle
  const goals = [...seen]
    .filter((id) => S.ents[id] && !S.ents[id].gone)
    .flatMap((id): Expr[] => {
      switch (S.ents[id].kind) {
        case "facility":
          return S.ents[id].cell
            ? []
            : [eq(id, "broken", false), eq(id, "sealed", false)];
        case "route":
          return [eq(id, "broken", false), eq(id, "sealed", false)];
        case "phenomenon":
          return [calm(id)];
        case "creature":
          return lairOf(S, id) ? [eq(id, "alive", false)] : [];
        case "person":
          return alive(S, id) && !isMissing(S, id)
            ? [eq(id, "ailing", false)]
            : [];
        default:
          return [];
      }
    });
  return goals
    .filter((g) => !evaluate(S, g))
    .flatMap((g) => stepsToward(S, g))
    .filter(
      (d) =>
        (["mend", "unseal", "quell", "heal"].includes(d.kind) ||
          d.cap === "hunt") &&
        seen.has(d.target),
    );
}
const rank = (S: State, i: string) =>
  ({
    cause: 0,
    whereabouts: 0.5,
    motive: 1,
    deed: 2,
    means: 1.5,
    route: 3,
    law: 4,
  })[asInfo(S, i).fact] ?? 5;
function paid(
  S: State,
  def: Definition,
  q: string,
  price: number,
  a: Pick<ActionDraft, "kind" | "target" | "special" | "label" | "card">,
  least = 0, // share of the full price that goodwill cannot waive
): ActionDraft {
  const full = price * (0.5 + asPerson(S, q).drives.profit);
  const need = Math.max(
    0,
    Math.round(Math.max(full * least, full - feels(S, q, def.hero) * 0.25)),
  );
  const o = cheapestOffer(S, def, q, need);
  return {
    ops: o.ops,
    means: { type: o.free ? "consent" : "bargain", with: q },
    effects: [],
    notes: [],
    consent: q,
    ...a,
    label: `${o.text && !o.unaffordable ? `${o.text}、` : ""}${a.label}`,
    ...termsOf(o, a.label),
    ...(o.unaffordable
      ? { disabled: `${nameOf(S, q)}は${o.text}を求めている` }
      : {}),
  };
}
function services(
  S: State,
  def: Definition,
  host: string,
  q: string,
  ses: Session,
) {
  const place = host === q ? "" : `${nameOf(S, host)}で`;
  // A friend may hone one card as a favour. After that each request to the same
  // person costs more, and goodwill halves the price at most.
  const honed = ses.history.filter(
    (c) => c.actor === def.hero && c.service === "hone" && c.target === q,
  ).length;
  return (ent(S, host).services ?? [])
    .filter(() => ses.deck.length > 0)
    .map((s) =>
      paid(
        S,
        def,
        q,
        s === "hone" ? 12 + 6 * honed : 6,
        s === "hone"
          ? {
              kind: "service",
              target: host,
              special: { type: "hone" },
              label: `${place}カードを1枚鍛える`,
            }
          : {
              kind: "service",
              target: host,
              special: { type: "relinquish" },
              label: `${place}カードを1枚手放す`,
            },
        s === "hone" && honed ? 0.5 : 0,
      ),
    );
}
