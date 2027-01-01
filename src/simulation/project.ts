// Session -> ViewModel. The only door to the presentation layer; undiscovered facts never pass.

import { cardOf, playable, preview, reduceBattle } from "../combat/battle.ts";
import { upgraded } from "../combat/cards.ts";
import { conjuncts, evaluate } from "../core/expr.ts";
import {
  factBehind,
  penalties,
  pledges,
  threatsTo,
  WHISPERS,
  wrongOf,
} from "../core/guilt.ts";
import { impossible } from "../core/regress.ts";
import {
  alive,
  asCreature,
  asInfo,
  asItem,
  asPerson,
  asRoute,
  besetBy,
  ent,
  feels,
  from,
  has,
  isEntrusted,
  isLost,
  loserOf,
  ofKind,
  one,
  otherEnd,
  placeOf,
  prop,
  routeBlockers,
  routesAt,
  siteOfPlace,
  to,
  whereaboutsOf,
} from "../core/state.ts";
import { outOfTouch } from "../generation/endings.ts";
import {
  bondOf,
  capText,
  changeText,
  endingText,
  frameOf,
  genderWord,
  goalText,
  infoText,
  infoTopic,
  leafText,
  nameOf,
  sentence,
  tieText,
  valueReason,
  withRole,
} from "../language/describe.ts";
import type {
  Action,
  Battle,
  BattleNote,
  Card,
  CardKind,
  Change,
  Definition,
  Effect,
  EffectOp,
  EntityKind,
  Expr,
  Gender,
  Goal,
  Impossibility,
  ReasonType,
  Sapient,
  Session,
  SessionEnding,
  Side,
  Situation,
  State,
  Status,
  Subject,
  Value,
  ValueKind,
} from "../types.ts";
import { choices, facilityState, known, subjects } from "./actions.ts";
import { type Bearings, bearings } from "./bearings.ts";
import { encounterActions } from "./encounters.ts";
import { chronicle, disclosure, epilogue, historyText } from "./epilogue.ts";
import { encounterText, offerText, prepareText } from "./facing.ts";
import { confided, heardWish } from "./greeting.ts";
import { wayHints } from "./hints.ts";
import { promiseScene } from "./promises.ts";
import { resolveText } from "./resolve.ts";
import { interceptOptions } from "./session.ts";

// The three screens of a running game. Everything the presentation layer may know is in here.
export type BattleModel = ReturnType<typeof head> & {
  mode: "battle";
  battle: ReturnType<typeof battleView>;
};
export type FieldModel = Omit<
  ReturnType<typeof fieldModel>,
  "mode" | "pending"
> & { mode: "field"; pending: PendingView | null };
export type EpilogueModel = Omit<
  ReturnType<typeof fieldModel>,
  "mode" | "pending"
> & {
  mode: "epilogue";
  pending: null;
  epilogue: ReturnType<typeof epilogueView>;
  disclosure:
    | (ReturnType<typeof disclosure> & {
        chart: ReturnType<typeof fullChart>;
        whereabouts: WhereaboutsModel[];
      })
    | null;
};
export type ViewModel = BattleModel | FieldModel | EpilogueModel;
export type CardModel = ReturnType<typeof cardView>;
export type MapModel = ReturnType<typeof mapView>;
export type PendingView = NonNullable<ReturnType<typeof pendingView>>;
export type ActionModel = ReturnType<typeof actionView>;
export type EndingModel = ReturnType<typeof endingViews>[number];
export interface BondModel {
  a: string;
  b: string;
  kind: NonNullable<ReturnType<typeof bondOf>>["kind"] | "slain" | "mourned";
  label: string;
  longing: string[];
  strained: boolean;
}
export type DepartedModel = ReturnType<typeof departedViews>[number];
// What the relationship chart needs. Strong feelings between others are told only after the ending.
export type ChartModel = Pick<FieldModel, "seeds" | "departed" | "bonds"> & {
  hero: FieldModel["hero"] & { leanings?: string[] };
  people: (FieldModel["people"][number] & { leanings?: string[] })[];
};
export type WhereaboutsModel = ReturnType<typeof whereaboutsView>[number];
export type ExitModel = ReturnType<typeof exits>[number];

export function project(
  ses: Session,
  def: Definition,
  viewer: { disclose?: boolean } = {},
): ViewModel {
  if (ses.battle)
    return {
      mode: "battle",
      ...head(ses, def),
      battle: battleView(ses, def, ses.battle),
    };
  const events = ses.over ? [] : subjects(ses, def);
  const say = bearings(ses, def);
  const view = fieldModel(ses, def, events, say);
  if (ses.over)
    return {
      ...view,
      mode: "epilogue",
      epilogue: epilogueView(ses, def, say),
      disclosure: viewer.disclose
        ? {
            ...disclosureView(ses, def, say),
            chart: fullChart(ses, def, view.hero),
            whereabouts: whereaboutsView(ses, def),
          }
        : null,
    };
  return {
    ...view,
    mode: "field",
    pending: pendingView(ses, def, events, say),
  };
}
const usable = (s: Subject | undefined) =>
  s ? choices(s).filter((a) => !a.disabled).length : 0;
const KIND: Partial<Record<EntityKind, string>> = {
  info: "痕跡",
  item: "品物",
  facility: "施設",
  route: "道",
  phenomenon: "異変",
  creature: "獣",
};
function thingView(ses: Session, def: Definition, s: Subject) {
  const S = ses.S,
    e = ent(S, s.id),
    list = choices(s),
    only = list.length === 1 ? actionView(ses, def, list[0]) : null;
  const verb = { pick: "拾う", learn: "調べる" }[list[0]?.kind as string];
  return {
    id: s.id,
    kind: KIND[e.kind] ?? null,
    name:
      e.kind === "item"
        ? e.name
        : e.kind === "info" && e.fact !== "route"
          ? infoTopic(S, def, s.id)
          : s.situations[0].title,
    count: usable(s),
    // Done in one press, unless a card comes with it: its text has to be seen first.
    quick:
      only && verb && !only.disabled && !only.battle && !only.card
        ? { id: only.id, verb }
        : null,
  };
}
const chronicleView = (ses: Session, def: Definition, say: Bearings) =>
  chronicle(ses, def).map((c) => ({ ...c, text: say(c.text) }));
function epilogueView(ses: Session, def: Definition, say: Bearings) {
  const e = epilogue(ses, def);
  return {
    ...e,
    text: say(e.text),
    people: e.people.map((p) => ({
      ...p,
      text: say(p.text),
      look: lookOf(ses.S, p.id),
    })),
    places: e.places.map((p) => ({ ...p, text: say(p.text) })),
    chronicle: chronicleView(ses, def, say),
  };
}
function disclosureView(ses: Session, def: Definition, say: Bearings) {
  const d = disclosure(ses, def);
  return {
    ...d,
    past: d.past.map((t) => say(t)),
    infos: d.infos.map((t) => say(t)),
  };
}
function fieldModel(
  ses: Session,
  def: Definition,
  events: Subject[],
  say: Bearings,
) {
  const S = ses.S,
    hero = def.hero,
    H = asPerson(S, hero),
    here = siteOfPlace(S, hero),
    n = (id: string | null | undefined) => nameOf(S, id);
  const seen = new Set(ses.seen);
  const scope: Scope = {
    all: false,
    seen: (id) => seen.has(id),
    told: (i) => known(S, i),
  };
  const departed = departedViews(S, def, scope);
  const wants = openWishes(ses, def).filter(
    (v, i) => v.importance >= 25 || i === 0,
  );
  return {
    mode: ses.over ? "epilogue" : "field",
    ...head(ses, def),
    notice: ses.notice,
    hero: {
      id: hero,
      name: H.name,
      role: H.roleWord,
      body: bodyWord(def, H.sapient),
      look: lookOf(S, hero),
      gender: genderWord(S, hero),
      ties: tieTexts(S, hero, hero, scope),
      coin: def.frame.coin
        ? { name: def.frame.coin, n: prop(S, hero, "coin") ?? 0 }
        : null,
      ailing: Boolean(prop(S, hero, "ailing")),
    },
    // Two wishes that pull apart are shown side by side.
    // So is what the hero has promised to others.
    objective:
      [
        ...wants
          .filter((v, i) => i === 0 || v.kind === "shield")
          .map((v) => goalText(S, def, v, v.kind === "relic" ? hero : null)),
        ...pledges(S).map(({ v, by, victim, done }) =>
          done
            ? `${n(victim)}に、${n(by)}が裁きを受けたと知らせる`
            : goalText(S, def, v, victim),
        ),
      ].join("／") || null,
    place: {
      id: here,
      name: n(here),
      exits: exits(ses, def, here, seen),
      people: ofKind(S, "person")
        .filter(
          (p) =>
            p !== hero &&
            alive(S, p) &&
            placeOf(S, p) === here &&
            !isLost(S, p),
        )
        .map((p) => ({
          id: p,
          name: n(p),
          role: asPerson(S, p).roleWord,
          look: lookOf(S, p),
          count: usable(events.find((s) => s.id === p)),
          mate: has(S, "accompanies", p, hero),
          captive: Boolean(one(S, "confinedIn", p)),
          ailing: Boolean(prop(S, p, "ailing")),
        })),
    },
    things: events
      .filter((s) => ent(S, s.id).kind !== "person")
      .map((s) => thingView(ses, def, s)),
    map: mapView(ses, def, here, seen),
    deck: ses.deck.map((c) => ({
      id: c.id,
      ...cardView(def, S, def.cards[c.defId], c.numericUpgrades),
      origin: cardOrigin(S, def, def.cards[c.defId]),
    })),
    items: to(S, "ownedBy", hero).map((r) => {
      const item = itemView(S, def, r.from, seen);
      return { ...item, text: say(item.text) };
    }),
    people: peopleViews(ses, def, scope),
    departed,
    bonds: [
      ...bondViews(S, hero, scope),
      ...deathBonds(S, hero, scope, departed),
    ],
    records: ofKind(S, "info")
      .filter((i) => known(S, i))
      .map((i) => ({
        id: i,
        topic: infoTopic(S, def, i),
        text: say(infoText(S, def, i)),
        evidence: Boolean(prop(S, i, "evidence")),
        public: Boolean(prop(S, i, "public")),
      })),
    wishes: wants.map((v) => ({
      text: goalText(S, def, v, v.kind === "relic" ? hero : null),
      why: say(
        [valueReason(S, def, v, hero), ...rememberedText(def, v)]
          .filter(Boolean)
          .join("。"),
      ),
    })),
    chronicle: chronicleView(ses, def, say),
    endings: endingViews(ses, def, here, seen, say),
    pending: null,
  };
}
const head = (ses: Session, def: Definition) => ({
  title: def.title,
  subtitle: def.subtitle,
  seeds: { v: def.version, w: def.worldSeed, p: ses.playSeed },
  stats: ses.stats,
});
// What an onlooker can tell at a glance, for drawing people and creatures.
export interface Look {
  id: string;
  sapient: string | null;
  gender: Gender | null;
  noun: string | null; // creatures only
}
function lookOf(S: State, id: string): Look {
  const e = ent(S, id);
  return {
    id,
    sapient: e?.sapient ?? null,
    gender: e?.kind === "person" ? e.gender : null,
    noun: e?.kind === "creature" ? e.noun : null,
  };
}
const bodyWord = (def: Definition, id: string) =>
  (def.frame.sapients.find((s) => s.id === id) as Sapient).word;
const feelWord = (v: number) =>
  v >= 60
    ? "あなたを深く信頼している"
    : v >= 30
      ? "あなたに親しみを感じている"
      : v >= 10
        ? "あなたを好ましく思っている"
        : v > -15
          ? "あなたの様子を見ている"
          : v > -45
            ? "あなたを警戒している"
            : "あなたに敵意を抱いている";
const feelTone = (v: number): "good" | "even" | "bad" =>
  v >= 10 ? "good" : v > -15 ? "even" : "bad";
// How much of the world a view may tell: what the hero has seen and learned, or everything after the ending.
interface Scope {
  all: boolean;
  seen(id: string): boolean;
  told(info: string): boolean;
}
const EVERYTHING: Scope = { all: true, seen: () => true, told: () => true };
const tieTexts = (S: State, p: string, hero: string, scope: Scope) =>
  [...new Set(asPerson(S, p).ties.map((t) => t.to))]
    .filter((q) => q === hero || scope.seen(q))
    .map((q) => tieText(S, p, q, q === hero ? "あなた" : nameOf(S, q)));
function heardView(ses: Session, def: Definition, p: string) {
  const h = ses.heard?.[p],
    v = h && heardWish(ses.S, p, h);
  return v && alive(ses.S, p)
    ? { text: goalText(ses.S, def, v, null), done: h.done }
    : null;
}
function peopleViews(ses: Session, def: Definition, scope: Scope) {
  const S = ses.S,
    hero = def.hero,
    n = (id: string | null | undefined) => nameOf(S, id);
  return ofKind(S, "person")
    .filter((p) => p !== hero && !ent(S, p).historic && scope.seen(p))
    .map((p) => ({
      id: p,
      name: n(p),
      role: asPerson(S, p).roleWord,
      body: bodyWord(def, asPerson(S, p).sapient),
      look: lookOf(S, p),
      alive: alive(S, p),
      met: ses.seen.includes(p),
      trader: asPerson(S, p).role === "trader",
      lost: isLost(S, p),
      place: isLost(S, p)
        ? null
        : known(S, whereaboutsOf(S, p) ?? "") ||
            // named by the culprit after the promise
            ofKind(S, "info").some(
              (i) => prop(S, i, "vowed") && threatsTo(S, i).people.includes(p),
            ) ||
            ses.visited.includes(placeOf(S, p) ?? "") ||
            known(
              S,
              ofKind(S, "info").find((i) => asInfo(S, i).holder === p) ?? "",
            )
          ? n(placeOf(S, p))
          : null,
      feeling: feelWord(feels(S, p, hero)),
      // As it was last told, which may be out of date.
      wish: heardView(ses, def, p),
      tone: feelTone(feels(S, p, hero)),
      gender: genderWord(S, p),
      ties: tieTexts(S, p, hero, scope),
      office: to(S, "heldBy", p)
        .filter((r) => scope.seen(r.from))
        .map((r) => n(r.from)),
    }));
}
// Everyone in the world and all that ties them, only on request after the ending.
function fullChart(
  ses: Session,
  def: Definition,
  hero: ReturnType<typeof fieldModel>["hero"],
) {
  const S = ses.S,
    departed = departedViews(S, def, EVERYTHING);
  // What others feel for the hero has a line of its own.
  const leanings = (p: string) =>
    from(S, "feels", p)
      .filter((r) => r.to !== hero.id && Math.abs(r.value ?? 0) >= 45)
      .map(
        (r) => `${nameOf(S, r.to)}に${(r.value ?? 0) > 0 ? "好意" : "反感"}`,
      );
  return {
    seeds: head(ses, def).seeds,
    hero: {
      ...hero,
      ties: tieTexts(S, hero.id, hero.id, EVERYTHING),
      leanings: leanings(hero.id),
    },
    people: peopleViews(ses, def, EVERYTHING).map((p) => ({
      ...p,
      leanings: leanings(p.id),
    })),
    departed,
    bonds: [
      ...bondViews(S, hero.id, EVERYTHING),
      ...deathBonds(S, hero.id, EVERYTHING, departed),
    ],
  };
}
// Where everyone was when the story ended, only on request after the ending. Even the lost are placed.
// Those who died before the story are left out, since where they died is not recorded.
function whereaboutsView(ses: Session, def: Definition) {
  const S = ses.S,
    hero = def.hero;
  return ofKind(S, "person")
    .filter((p) => !asPerson(S, p).historic)
    .map((p) => {
      const living = alive(S, p),
        { missing, sheltered, ailing } = asPerson(S, p).props;
      return {
        id: p,
        name: nameOf(S, p),
        role: asPerson(S, p).roleWord,
        look: lookOf(S, p),
        place: siteOfPlace(S, p),
        hero: p === hero,
        alive: living,
        notes: [
          p === hero && "主人公",
          !living && "ここで命を落とした",
          living && one(S, "accompanies", p) === hero && "同行中",
          living && one(S, "confinedIn", p) && "捕らわれ",
          living &&
            (sheltered
              ? "かくまわれている"
              : isLost(S, p)
                ? "行方知れずのまま"
                : missing && "帰らぬまま"),
          living && ailing && "不調",
          p !== hero && !ses.seen.includes(p) && "出会わなかった",
        ].filter((t) => typeof t === "string"),
      };
    });
}
// Ties between the hero and the people in scope. How others feel about each other is not shown.
function bondViews(S: State, hero: string, scope: Scope) {
  const met = ofKind(S, "person").filter(
    (p) => p === hero || (!ent(S, p).historic && scope.seen(p)),
  );
  return met.flatMap((a, i) =>
    met.slice(i + 1).flatMap((b) => {
      const bond = bondOf(S, a, b);
      return bond ? [{ a, b, ...bond }] : [];
    }),
  );
}

// People who died before the story began, once the hero has learned how. Each part appears only
// when a known record tells it: a deed names the killer, a motive of revenge names the mourner.
function departedViews(S: State, def: Definition, scope: Scope) {
  const records = ofKind(S, "info").filter(scope.told);
  const motives = def.past.filter(
    (h) =>
      scope.all ||
      records.some(
        (i) => asInfo(S, i).fact === "motive" && asInfo(S, i).change === h.id,
      ),
  );
  const slain = def.past.flatMap((h) => {
    if (h.kind !== "slay" || !asPerson(S, h.target).historic) return [];
    const deed = records.find(
      (i) => asInfo(S, i).fact === "deed" && asInfo(S, i).change === h.id,
    );
    const mourners = motives.flatMap((m) =>
      m.reason.type === "vengeance" && m.reason.who === h.target && m.actor
        ? [m.actor]
        : [],
    );
    const hidden = motives.some(
      (m) => m.reason.type === "concealment" && m.reason.deed === h.id,
    );
    if (!scope.all && !deed && !mourners.length && !hidden) return [];
    return [
      {
        ...portrait(S, def, h.target),
        account: [
          deed ? infoText(S, def, deed) : sentence(changeText(S, def, h)),
          ...mourners.map((m) =>
            sentence(`${nameOf(S, m)}は、その死を恨みに思っていた`),
          ),
        ].join(""),
        killer: h.actor && ent(S, h.actor).kind === "person" ? h.actor : null,
        mourners,
      },
    ];
  });
  // Those who died of nothing worth telling are remembered by what they meant to leave behind.
  const others = ofKind(S, "person").filter(
    (p) =>
      scope.all && asPerson(S, p).historic && !slain.some((x) => x.id === p),
  );
  return [
    ...slain,
    ...others.map((p) => ({
      ...portrait(S, def, p),
      account: ofKind(S, "person")
        .flatMap((q) =>
          asPerson(S, q)
            .values.filter((v) => v.reasons.some((r) => r.who === p))
            .map((v) =>
              sentence(
                `${nameOf(S, v.about)}を${nameOf(S, q)}に遺すつもりでいた`,
              ),
            ),
        )
        .join(""),
      killer: null,
      mourners: [],
    })),
  ];
}
const portrait = (S: State, def: Definition, p: string) => ({
  id: p,
  name: nameOf(S, p),
  body: bodyWord(def, asPerson(S, p).sapient),
  gender: genderWord(S, p),
  look: lookOf(S, p),
});
function deathBonds(
  S: State,
  hero: string,
  scope: Scope,
  departed: DepartedModel[],
): BondModel[] {
  const shown = (p: string | null): p is string =>
    p !== null && (p === hero || (scope.seen(p) && !asPerson(S, p).historic));
  return departed.flatMap((d) => {
    const bond = (
      a: string,
      kind: "slain" | "mourned",
      label: string,
    ): BondModel => ({ a, b: d.id, kind, label, longing: [], strained: false });
    return [
      ...[d.killer].filter(shown).map((p) => bond(p, "slain", "命を奪った")),
      ...d.mourners.filter(shown).map((p) => bond(p, "mourned", "悼む")),
    ];
  });
}

const WALLS = {
  broken: () => "壊れていて渡れない",
  sealed: () => "閉ざされている",
  phenomenon: (n: string) => `${n}に覆われている`,
  beast: (n: string) => `${n}が出るため通れない`,
};
const wallsOf = (S: State, r: string) =>
  routeBlockers(S, r).map((w) => WALLS[w.why](nameOf(S, w.id)));
// What keeps the hero from a place that every known road to is blocked, and what to do about it.
function barrier(
  ses: Session,
  def: Definition,
  p: string,
  seen: Set<string>,
): string | null {
  const S = ses.S,
    roads = routesAt(S, p).filter((r) => seen.has(r));
  if (ses.visited.includes(p) || !roads.length) return null;
  if (roads.some((r) => !routeBlockers(S, r).length)) return null;
  const r = roads[0];
  return [
    `${nameOf(S, otherEnd(S, r, p))}から延びる${nameOf(S, r)}は、${wallsOf(S, r).join("、")}`,
    ...wayHints(ses, def, r),
  ]
    .map(sentence)
    .join("");
}
// Whether the hero has rid a road of its beast, by force or by calming it. Read from the hero's own
// deeds, so that a road which never had one gives nothing away.
const rid = (ses: Session, def: Definition, route: string) =>
  ses.history.some(
    (h) =>
      h.actor === def.hero &&
      h.ops.some(
        (o) =>
          o.op === "retire" &&
          def.initial.ents[o.id]?.kind === "creature" &&
          one(def.initial, "at", o.id) === route,
      ),
  );
function exits(ses: Session, def: Definition, here: string, seen: Set<string>) {
  const S = ses.S;
  return routesAt(S, here)
    .filter((r) => seen.has(r))
    .map((r) => {
      const R = asRoute(S, r),
        b = otherEnd(S, r, here),
        walls = wallsOf(S, r);
      const back = routesAt(S, b).includes(r);
      return {
        route: r,
        name: R.name,
        to: nameOf(S, b),
        visited: ses.visited.includes(b),
        open: !walls.length,
        why: walls.join("、"),
        hints: wayHints(ses, def, r),
        danger: R.props.danger,
        warnings: [
          ...(back ? [] : ["一方通行。この道からは戻れない"]),
          ...(R.props.danger >= 2 && !rid(ses, def, r) ? ["危険が多い道"] : []),
        ],
      };
    });
}
// How far the ground of a place may spread, as a multiple of its least size, before it would touch
// that of its nearest neighbour. Unknown neighbours count too, so that discovering one does not
// make the ground shrink.
function spreadOf(def: Definition, place: string): number {
  const { x, y } = def.map.pos[place],
    room = Object.entries(def.map.pos)
      .filter(([id]) => id !== place)
      .map(([, q]) => Math.hypot((q.x - x) / 108, (q.y - y) / 74) / 2);
  return Math.max(1, Math.min(1.6, ...room));
}
// The facilities the player knows of at a place, and which one to draw. One that has stopped goes
// before one that runs, and a cell, which does neither, comes last.
function facilityAt(
  S: State,
  def: Definition,
  place: string,
  seen: Set<string>,
): {
  facility: string | null;
  working: boolean | null;
  facilities: { id: string; name: string; working: boolean | null }[];
} {
  const known = ofKind(S, "facility").filter(
      (f) => seen.has(f) && placeOf(S, f) === place,
    ),
    real = known.filter((f) => !ent(S, f).cell),
    shown = real.find((f) => !prop(S, f, "working")) ?? real[0],
    facilities = known.map((f) => ({
      id: f,
      name: nameOf(S, f),
      working: ent(S, f).cell ? null : Boolean(prop(S, f, "working")),
    }));
  if (!shown)
    return {
      facility: known.length ? "cell" : null,
      working: null,
      facilities,
    };
  return {
    facility:
      def.frame.principles
        .flatMap((p) => p.facility)
        .find((w) => nameOf(S, shown).endsWith(`の${w}`)) ?? "",
    working: Boolean(prop(S, shown, "working")),
    facilities,
  };
}
function mapView(
  ses: Session,
  def: Definition,
  here: string,
  seen: Set<string>,
) {
  const S = ses.S;
  const places = ofKind(S, "place")
    .filter((p) => ses.knownPlaces.includes(p) || ses.over)
    .map((p) => ({
      id: p,
      name: nameOf(S, p),
      ...def.map.pos[p],
      spread: spreadOf(def, p),
      visited: ses.visited.includes(p),
      barrier: ses.over ? null : barrier(ses, def, p, seen),
      here: p === here,
      noun: def.frame.medium.places.find((w) =>
        nameOf(S, p).endsWith(`の${w}`),
      ),
      ...facilityAt(S, def, p, seen),
      blight: to(S, "at", p).some(
        (r) =>
          ent(S, r.from).kind === "phenomenon" &&
          seen.has(r.from) &&
          (prop(S, r.from, "strength") ?? 0) > 0,
      ),
      ending: ses.endings.some(
        (e) => e.discovered && e.satisfied && e.finalAction.place === p,
      ),
    }));
  const ids = new Set(places.map((p) => p.id));
  const routes = ofKind(S, "route")
    .filter((r) => {
      const e = asRoute(S, r);
      return (
        !e.props.hidden &&
        (seen.has(r) || ses.over) &&
        ids.has(e.a) &&
        ids.has(e.b)
      );
    })
    .map((r) => {
      const e = asRoute(S, r),
        w = routeBlockers(S, r);
      return {
        id: r,
        name: e.name,
        a: e.a,
        b: e.b,
        oneway: e.oneway,
        span: e.span,
        bypass: e.bypass ?? null,
        blocked: w[0]?.why ?? null,
        near: e.a === here || (e.b === here && !e.oneway),
      };
    });
  return {
    width: def.map.width,
    height: def.map.height,
    terrain: def.map.terrain,
    seed: def.worldSeed,
    hero: { name: nameOf(S, def.hero), look: lookOf(S, def.hero) },
    places,
    routes,
  };
}
export function effectText(def: Definition, e: Effect): string {
  const s = e.statusId && def.statuses.find((x) => x.id === e.statusId);
  const texts: Record<EffectOp, string> = {
      damage: `${e.fixedAmount}ダメージ`,
      block: `防御${e.fixedAmount}`,
      heal: `HPを${e.fixedAmount}回復`,
      draw: `${e.fixedAmount}枚引く`,
      energy: `エネルギー＋${e.fixedAmount}`,
      lose: `自分のHPを${e.fixedAmount}失う`,
      status: s
        ? `${e.target === "foe" ? "相手に" : ""}「${s.name}」${e.fixedAmount}`
        : "",
    },
    main = texts[e.op];
  if (!e.when) return main;
  const { when } = e,
    w = statusOf(def, when.statusId);
  return `${when.holder === "foe" ? "相手" : "自分"}に「${w.name}」があれば${e.consume ? `${e.consume}消費し` : ""}さらに${main}`;
}
export const statusOf = (def: Definition, id: string) =>
  def.statuses.find((s) => s.id === id) as Status;
export const statusText = (s: Status) =>
  ({
    burnout: `手番の始めに${s.amount}ダメージを受ける`,
    weaken: `与えるダメージが${s.amount}減る`,
    expose: `攻撃を受けるたび${s.amount}多く傷つく`,
    might: `与えるダメージが${s.amount}増える`,
    shell: `手番の始めに防御${s.amount}を得る`,
    insight: `手番の始めに${s.threshold}つ消費し、エネルギー＋${s.amount}と1枚引く`,
  })[s.effect] + (s.decay ? "。毎ターン1減る" : "");
// The effect that a card shows in large figures: the strongest claim on the eye first, never a conditional one.
const HEADLINE: EffectOp[] = [
  "damage",
  "block",
  "heal",
  "energy",
  "draw",
  "status",
];
function headline(def: Definition, c: Card) {
  const e = HEADLINE.map((op) =>
    c.effects.find((x) => x.op === op && !x.when),
  ).find((x) => x !== undefined);
  if (!e) return null;
  const label: Record<EffectOp, string> = {
    damage: "ダメージ",
    block: "防御",
    heal: "HP回復",
    draw: "枚引く",
    energy: "エネルギー",
    lose: "",
    status: e.statusId
      ? `${e.target === "foe" ? "相手に" : "自分に"}「${statusOf(def, e.statusId).name}」`
      : "",
  };
  return { effect: e, op: e.op, n: e.fixedAmount, label: label[e.op] };
}
export function cardView(def: Definition, S: State, base: Card, level = 0) {
  const c = upgraded(base, level),
    head = headline(def, c);
  const g = c.guard && {
    ...c.guard,
    name: statusOf(def, c.guard.statusId).name,
  };
  return {
    defId: c.id,
    name: c.name,
    cost: c.cost,
    kind: c.kind,
    passive: c.passive,
    guard: g
      ? `${g.holder === "foe" ? "相手" : "自分"}に「${g.name}」があるとき`
      : null,
    level,
    lines: [...c.effects, ...c.drawbacks].map((e) => effectText(def, e)),
    head: head && { op: head.op, n: head.n, label: head.label },
    rest: c.effects
      .filter((e) => e !== head?.effect)
      .map((e) => effectText(def, e)),
    drawbacks: c.drawbacks.map((e) => effectText(def, e)),
    icon: c.effects[0]?.op ?? "block",
    ops: [...new Set(c.effects.map((e) => e.op))],
    uses: c.caps.map((x) => capText(S, def, x)),
    terms: [
      ...new Set(
        [
          ...c.effects.flatMap((e) => [e.statusId, e.when?.statusId]),
          c.guard?.statusId,
        ].filter((id) => id !== undefined),
      ),
    ].map((id) => {
      const s = statusOf(def, id);
      return { name: s.name, text: statusText(s) };
    }),
  };
}
function cardOrigin(S: State, def: Definition, c: Card) {
  const h = nameOf(S, def.hero);
  if (c.kind === "item") {
    const e = S.ents[c.sourceId];
    return `${h}が携える${e.name}。`;
  }
  if (c.kind === "person") return `旅を共にする${nameOf(S, c.sourceId)}の力。`;
  if (c.kind === "memory") return "旅の中で身に刻まれた経験。";
  if (c.kind === "basic")
    return `${bodyWord(def, asPerson(S, def.hero).sapient)}である${h}の体に備わる動き。`;
  const p = def.frame.principles.find((x) => c.sourceId === `skill:${x.id}`);
  return p
    ? `この地の${p.word}の技。${p.staff}たちが受け継いできた。`
    : "身を守るために覚えた術。";
}
function itemView(S: State, def: Definition, i: string, seen: Set<string>) {
  const e = asItem(S, i),
    loser = loserOf(S, i),
    entrusted = isEntrusted(S, i),
    whose = loser && (seen.has(loser) ? nameOf(S, loser) : "まだ知らない誰か");
  const why = {
    core: `${nameOf(S, e.of)}に欠かせない部品。`,
    key: `${nameOf(S, e.of)}を開けるためのもの。`,
    relic: e.giver
      ? `${nameOf(S, e.giver)}ゆかりの品。`
      : "誰かが大切にしてきた品。",
    spoil: "几帳面な字で、金と品の出入りが記されている。",
    goods: "取引に使える品。",
    gear: "戦いの役に立つ。",
    tool: "仕事のための道具。",
  }[e.role];
  return {
    id: i,
    name: e.name,
    battle: Boolean(e.battle) && !entrusted,
    text: entrusted
      ? `預かり物。${whose}へ返すまで、使うことも手放すこともできない。`
      : whose
        ? `${why}${whose}の落とし物。`
        : why,
    uses: (e.caps ?? []).map((c) => capText(S, def, c)),
    worth: e.worth,
    tradable:
      !entrusted &&
      ["goods", "gear", "relic", "tool", "spoil"].includes(e.role),
  };
}
// Who else could give a promised secret away, as the culprit tells it.
function othersText(S: State, info: string) {
  const { people, trace } = threatsTo(S, info),
    by = nameOf(S, asInfo(S, info).by),
    n = (id: string) => nameOf(S, id);
  return [
    people.length &&
      `${by}によれば、${people.map((p) => `${n(placeOf(S, p) ?? "")}の${n(p)}`).join("と")}も事情を知っている`,
    trace && `${n(trace)}には、まだ痕跡が残っている`,
  ]
    .filter(Boolean)
    .join("。");
}
// What keeping a secret takes. Before the promise nobody has told the hero who else knows.
function secretLeaves(S: State, def: Definition, info: string) {
  const { vowed, kept } = asInfo(S, info).props,
    { people, trace } = threatsTo(S, info),
    n = (id: string) => nameOf(S, id);
  return [
    {
      ok: Boolean(vowed),
      text: `${infoTopic(S, def, info)}を、誰にも明かさないと約束している`,
    },
    ...(vowed
      ? [
          ...to(S, "sworn", info).map((r) => ({
            ok: true,
            text: `${n(r.from)}が、黙っていると約束している`,
          })),
          ...(kept
            ? []
            : [
                ...people.map((p) => ({
                  ok: false,
                  text: `${n(p)}（${n(placeOf(S, p) ?? "")}）が、黙っていると約束している`,
                })),
                ...(trace
                  ? [{ ok: false, text: `${n(trace)}に残る痕跡が消えている` }]
                  : []),
              ]),
        ]
      : [{ ok: false, text: "ほかに事情を知る者や痕跡が、残っていない" }]),
  ];
}
// What a promise of punishment takes. The victim being alive is left out before this.
function verdictLeaves(S: State, def: Definition, g: Goal, x: Expr) {
  const info = g.reasons[0].info as string,
    told = Boolean(evaluate(S, x)),
    ways = penalties(S, Boolean(wrongOf(S, def, info)?.deadly)),
    culprit = nameOf(S, g.about);
  return [
    {
      ok: told || !alive(S, g.about) || Boolean(one(S, "confinedIn", g.about)),
      text: `${culprit}が${ways.map((w) => (w === "confine" ? "牢に捕らわれている" : "討たれている")).join("か、")}`,
    },
    { ok: told, text: `${nameOf(S, g.holder)}に、そのことを知らせている` },
  ];
}
// How close a promised secret is to getting out.
function dangerText(S: State, info: string) {
  const { vowed, kept, public: told, whispers = 0 } = asInfo(S, info).props;
  if (!vowed || kept || told) return [];
  return [
    whispers >= WHISPERS.leak - 2
      ? "今にも知れ渡りそうだ"
      : whispers >= WHISPERS.murmur
        ? "人の口にのぼり始めている。急がなければならない"
        : "放っておけば、いずれ漏れてしまう",
  ];
}
function endingViews(
  ses: Session,
  def: Definition,
  here: string,
  seen: Set<string>,
  say: Bearings,
) {
  const S = ses.S;
  return ses.endings
    .filter((e) => e.discovered)
    .map((e) => {
      const leaves = conjuncts(e.condition).filter(
        // That somebody lives goes without saying, but a death that is wished for does not.
        (x) =>
          !(
            x[0] === "eq" &&
            x[1][0] === "prop" &&
            x[1][2] === "alive" &&
            x[2][1]
          ),
      );
      const hidden = (x: Expr) =>
        JSON.stringify(x)
          .match(/"((?:pe|fc|so|it|of|ph|rt|cr)\d+)"/g)
          ?.some(
            (q) => !seen.has(q.slice(1, -1)) && q.slice(1, -1) !== def.hero,
          );
      return {
        id: e.id,
        title: endingText(S, def, e),
        satisfied: e.satisfied,
        born: Boolean(e.bornFrom),
        lost: e.lost ? say(lostText(S, e.lost)) : null,
        reasons: [
          ...e.goals.map((g) => say(sentence(goalReason(S, def, g)))),
          ...(e.type === "silence" && !e.lost
            ? dangerText(S, e.goals[0].reasons[0].info as string).map(sentence)
            : []),
        ],
        leaves: leaves.flatMap((x) =>
          e.type === "silence"
            ? secretLeaves(S, def, e.goals[0].reasons[0].info as string)
            : e.type === "verdict"
              ? verdictLeaves(S, def, e.goals[0], x)
              : [
                  {
                    ok: Boolean(evaluate(S, x)),
                    text: hidden(x)
                      ? "まだ見ぬ何かが整っている"
                      : say(leafText(S, def, x)),
                  },
                ],
        ),
        where: nameOf(S, e.finalAction.place),
        ready: e.satisfied && here === e.finalAction.place && !ses.over,
      };
    });
}
const lostText = (S: State, l: Impossibility) =>
  ({
    dead: `${nameOf(S, l.id)}はもうこの世にいない`,
    gone: `${nameOf(S, l.id)}は失われた`,
    left: `${nameOf(S, l.id)}は去り、もう討つことはできない`,
    exposed: "すでに知れ渡ってしまった",
    sheltered: `${nameOf(S, l.id)}の居場所は、誰にも明かさないと約束した`,
    vowed: `${nameOf(S, asInfo(S, l.id).by)}に、誰にも明かさないと約束した`,
    declined: `${nameOf(S, asInfo(S, l.id).by)}を裁く約束は、なくなった`,
  })[l.why];
function goalReason(S: State, def: Definition, g: Goal) {
  const h = nameOf(S, g.holder),
    r = g.reasons[0];
  const base = valueReason(S, def, g, g.holder);
  if (base) return base.replace(/。$/, "");
  if (!r) return `${h}がそれを望んでいる`;
  const lines: Partial<Record<ReasonType, string>> = {
    justice: `${r.who ? `${nameOf(S, r.who)}の行い` : "真相"}を、うやむやにはできない`,
    peace: `恨みを残せば、同じことが繰り返される`,
    relief: `${nameOf(S, r.who)}が苦しみ続けている`,
    threat: `放っておけば${nameOf(S, r.who)}が危うい`,
    lovedNeeds: `${nameOf(S, r.who)}の暮らしがかかっている`,
    secret: `${h}には隠したいことがある`,
  };
  return lines[r.type] ?? `${h}がそれを望んでいる`;
}

function actionView(ses: Session, def: Definition, a: Action) {
  const S = ses.S,
    d = a.gains && `cd:${a.gains.startsWith("it") ? "it" : "pe"}:${a.gains}`,
    card = a.card ?? (d && def.cards[d] ? d : null);
  return {
    id: a.id,
    label: a.label,
    effects: a.effects ?? [],
    notes: a.notes ?? [],
    disabled: a.disabled ?? null,
    battle: Boolean(a.battle),
    means: a.means?.type ?? null,
    tradable: Boolean(a.tradable),
    price: a.tradable ? (a.price ?? 0) : null,
    terms: a.terms ?? null,
    who: a.consent ? nameOf(S, a.consent) : null,
    card: card ? cardView(def, S, def.cards[card]) : null,
  };
}
// How to come by an item, in a word or two. Anything involving a third person is spelled out.
function dealText(a: Action, owner: string) {
  if (a.short) return a.short;
  const other = a.means.with ?? a.evades;
  if (other && other !== owner) return a.label;
  if (a.terms) return a.terms.coin ? `${a.terms.pay}で買う` : a.terms.pay;
  if (a.means.type === "bargain") return "取引する";
  return (
    (
      {
        debate: "説得する",
        calm: "なだめる",
        force: "戦って奪う",
        leverage: "秘密を突きつける",
        authority: "権限で命じる",
      } as Partial<Record<string, string>>
    )[a.means.type] ?? "譲ってもらう"
  );
}
function personView(ses: Session, def: Definition, s: Subject, say: Bearings) {
  const S = ses.S,
    of = (...topics: string[]) =>
      s.situations.filter((e) => topics.includes(e.topic)),
    acts = (list: Situation[]) =>
      list.flatMap((e) => e.actions.map((a) => actionView(ses, def, a)));
  const troubles = of("search", "matter", "beast", "conflict"),
    goods = new Map<string, Action[]>();
  for (const a of of("trade").flatMap((e) => e.actions))
    goods.set(a.target, [...(goods.get(a.target) ?? []), a]);
  const line = of("talk")[0]?.text,
    wish = confided(S, def, s.id);
  return {
    say: line === undefined ? null : say(line),
    // Kept in sight while the talk goes on, after they have spoken of it.
    wish: line !== undefined && wish ? goalText(S, def, wish, null) : null,
    troubles: troubles.map((e) => ({ text: say(e.text), actions: acts([e]) })),
    talk: [
      ...acts(of("talk", "errand")),
      ...s.help.map((a) => actionView(ses, def, a)),
    ],
    goods: [...goods].map(([id, list]) => ({
      id,
      name: nameOf(S, id),
      mine: one(S, "ownedBy", id) === def.hero,
      deals: list.map((a) => ({
        ...actionView(ses, def, a),
        deal: dealText(a, s.id),
      })),
    })),
    lessons: acts(of("growth")),
  };
}
// Who had what an open wish is about when the story began. The hero has known it all along,
// and later changes are left out, because nobody may have told the hero of them.
function rememberedText(def: Definition, v: Value) {
  const S = def.initial;
  return keepersOf(S, v).map(({ of, keeper }) => {
    const who = `${nameOf(S, placeOf(S, keeper))}の${nameOf(S, keeper)}`;
    return of === v.about
      ? v.kind === "seat"
        ? `旅の始めには、${who}がその座にあった`
        : `旅の始めには、${who}の手にあった`
      : `旅の始めには、${nameOf(S, of)}は${who}の手にあった`;
  });
}
function keepersOf(S: State, v: Value) {
  const things =
    v.kind === "seat" || v.kind === "prize"
      ? [v.about]
      : v.kind === "founding"
        ? ofKind(S, "item").filter(
            (i) => asItem(S, i).role === "core" && asItem(S, i).of === v.about,
          )
        : [];
  return things.flatMap((of) => {
    const keeper = one(S, v.kind === "seat" ? "heldBy" : "ownedBy", of);
    return keeper ? [{ of, keeper }] : [];
  });
}
// What the hero still wishes for. The wish that the main ending is about leads, as long as it can come true,
// so that the opening, the current goal and the main ending all speak of the same thing.
function openWishes(ses: Session, def: Definition) {
  const S = ses.S,
    main = ses.endings.find((e) => e.type === "own" && !e.lost)?.goals[0]
      .valueId;
  return asPerson(S, def.hero)
    .values.filter(
      (v) =>
        !evaluate(S, v.desired) &&
        !outOfTouch(S, v) &&
        // Dealing with a culprit settles for good what else could have been done about the deed.
        !["vowed", "exposed"].includes(impossible(S, v.desired)?.why ?? ""),
    )
    .sort(
      (a, b) =>
        Number(b.id === main) - Number(a.id === main) ||
        b.importance - a.importance,
    );
}
function introText(ses: Session, def: Definition) {
  const S = ses.S,
    hero = def.hero,
    H = asPerson(S, hero),
    n = (id: string | null | undefined) => nameOf(S, id);
  const v = openWishes(ses, def)[0];
  const lines = [
    `${n(placeOf(S, hero))}。${H.roleWord}の${H.name}は、足を止めた。`,
  ];
  if (v) {
    const T = S.ents[v.about],
      held = keepersOf(S, v)[0],
      whereabouts = held
        ? `${n(placeOf(S, held.keeper))}の${n(held.keeper)}`
        : "",
      raider = besetBy(S, v.about).find((x) => ses.seen.includes(x));
    const states: Partial<Record<EntityKind, string>> = {
        facility:
          v.kind === "founding"
            ? facilityState(ses, def, v.about, placeOf(S, hero) ?? "") +
              (held ? `${n(held.of)}は今、${whereabouts}の手にある。` : "")
            : raider
              ? `${T?.name}が、${n(raider)}に荒らされて止まってしまった。`
              : `${T?.name}が止まってしまった。`,
        creature: `${T?.name}は、今もどこかに潜んでいる。`,
        person:
          v.kind === "peace"
            ? `${T?.name}は、もう口をきこうともしない。`
            : v.kind === "reunion"
              ? `${T?.name}の行方が、知れなくなって久しい。`
              : one(S, "confinedIn", v.about)
                ? `${T?.name}が捕らわれている。`
                : `${T?.name}の体が日ごとに弱っている。`,
        item:
          v.kind === "prize"
            ? `${T?.name}は今、${whereabouts}の手にある。`
            : `${T?.name}が手元から消えた。`,
        office:
          v.kind === "seat"
            ? held
              ? `今の${T?.name}は、${whereabouts}だ。`
              : `${T?.name}の座は空いている。`
            : `${T?.name}の座を追われた。`,
        place: `故郷の${T?.name}へ帰る道が断たれている。`,
        phenomenon: `${T?.name}が迫っている。`,
      },
      state = T ? (states[T.kind] ?? "") : "";
    lines.push(
      state,
      valueReason(S, def, v, hero) ? `${valueReason(S, def, v, hero)}。` : "",
      resolveText(ses, def, v),
    );
  }
  return lines.join("");
}
// What it means to the hero that somebody dear did it, set against the wish that led here.
function realizeText(ses: Session, def: Definition, info: string) {
  const S = ses.S,
    { hero } = def,
    n = (id: string | null | undefined) => nameOf(S, id),
    { by } = asInfo(S, info),
    shield = asPerson(S, hero).values.find(
      (v) => v.kind === "shield" && v.reasons[0].info === info,
    ),
    wish = asPerson(S, hero).values.find(
      (v) => v.kind !== "shield" && factBehind(S, v) === info,
    );
  if (!shield || !wish) return "";
  const done = evaluate(S, wish.desired),
    want = goalText(S, def, wish, null);
  const turn: Partial<Record<ValueKind, string>> = {
    avenge: done
      ? `仇は討った。だが、本当に向き合うべき相手は、${n(by)}だったのかもしれない。`
      : `${want}。そのために歩いてきた道の先に、${n(by)}がいた。`,
    truth: `${want}。そう願ってきた。だが、明かせば${n(by)}は罪を問われる。`,
    peace: done
      ? `${n(wish.about)}との仲は、もう戻っている。このまま黙っていることもできる。`
      : `このことを告げれば、${n(wish.about)}の疑いは解ける。その代わり、恨みは${n(by)}へ向かう。`,
  };
  return `${valueReason(S, def, shield, hero)}。${turn[wish.kind] ?? ""}明かすのか、胸に秘めるのか、それとも本人に語らせるのか。${n(hero)}は、すぐには答えを出せなかった。`;
}
function pendingView(
  ses: Session,
  def: Definition,
  events: Subject[],
  say: Bearings,
) {
  const S = ses.S,
    P = ses.pending,
    told = new Set<string>(), // one box explains a route once
    n = (id: string | null | undefined) => nameOf(S, id);
  if (!P) return null;
  switch (P.type) {
    case "opening":
      return {
        type: "opening" as const,
        title: def.subtitle,
        text: say(introText(ses, def), told),
      };
    case "realize":
      return {
        type: "realize" as const,
        title: "思いがけない名",
        text: say(realizeText(ses, def, P.info), told),
      };
    case "event": {
      const s = events.find((x) => x.id === P.target);
      if (!s) return null;
      if (ent(S, s.id).kind === "person")
        return {
          type: "person" as const,
          id: s.id,
          title: withRole(S, s.id),
          ...personView(ses, def, s, (t) => say(t, told)),
        };
      return {
        type: "event" as const,
        title: s.situations[0].title,
        text: say(s.situations.map((e) => e.text).join(""), told),
        actions: choices(s).map((a) => actionView(ses, def, a)),
      };
    }
    case "report":
      return {
        type: "report" as const,
        title: "変化",
        lines: P.changes
          .map((id) => ses.history.find((h) => h.id === id))
          .filter((c) => c !== undefined)
          .filter((c) => c.seen || c.public)
          .map((c) => ({
            text: say(
              historyText(ses, def, c) + promiseScene(ses, def, c),
              told,
            ),
            effects: outcomeLines(ses, def, c).map((t) => say(t, told)),
          })),
        endings: (ses.endingNews ?? []).map((x) => {
          const e = ses.endings.find((y) => y.id === x.id) as SessionEnding;
          return {
            how: x.how,
            title: endingText(S, def, e),
            where: n(e.finalAction.place),
          };
        }),
      };
    case "offer":
      return {
        type: "offer" as const,
        title:
          P.reason === "thanks" ? `${n(P.from)}からの礼` : "身についたもの",
        text: offerText(ses, def, P),
        card: P.card ? cardView(def, S, def.cards[P.card]) : null,
        item: P.item ? n(P.item) : null,
      };
    case "choose":
      return {
        type: "choose" as const,
        purpose: P.purpose,
        title: P.purpose === "hone" ? "カードを鍛える" : "カードを手放す",
        text:
          P.purpose === "hone"
            ? "効果量が増す。三度目の鍛錬ではコストも下がる。"
            : "手放した技や仲間、品に支えられていた選択肢も失われる。",
        cards: ses.deck.map((c) => ({
          id: c.id,
          ...cardView(def, S, def.cards[c.defId], c.numericUpgrades),
          next:
            P.purpose === "hone" && c.numericUpgrades < 3
              ? cardView(def, S, def.cards[c.defId], c.numericUpgrades + 1)
              : null,
          max: P.purpose === "hone" && c.numericUpgrades >= 3,
        })),
      };
    case "intercept": {
      const f = frameOf(S, def, P.act.delta);
      return {
        type: "intercept" as const,
        title: `${n(P.act.who)}が動く`,
        text: say(
          `${n(P.act.who)}が${f.obj}${f.verb("dict")}つもりだ。今なら止められる。`,
          told,
        ),
        options: interceptOptions(ses, def, P),
      };
    }
    case "encounter": {
      const e = ent(S, P.who),
        beast = e.kind === "creature" ? e : null;
      return {
        type: "encounter" as const,
        title: beast ? `行く手の${e.name}` : `${n(P.route)}での出会い`,
        text: encounterText(ses, def, P),
        options: encounterActions(ses, def, P).map((a) => ({
          id: a.id,
          label: a.label,
          disabled: a.disabled,
          battle: Boolean(a.battle),
          notes: a.notes ?? [],
        })),
      };
    }
    case "prepare":
      return {
        type: "prepare" as const,
        title: `${n(P.foe)}との戦い`,
        text: prepareText(ses, def, P),
        deck: ses.deck.length,
      };
    default:
      return null;
  }
}
function outcomeLines(ses: Session, def: Definition, c: Change) {
  const S = ses.S,
    seen = new Set(ses.seen),
    exposed = c.diff.some((d) => d.key.endsWith(".public") && d.after),
    out: string[] = [];
  for (const d of c.diff) {
    const [id, key] = d.key.split("."),
      n = nameOf(S, id);
    if (key && seen.has(id) && !isLost(S, id)) {
      if (key === "working")
        out.push(d.after ? `${n}が動き出した` : `${n}が止まった`);
      if (key === "ailing" && d.before !== null && id !== c.target)
        out.push(d.after ? `${n}が体を損なった` : `${n}が持ち直した`);
      if (key === "strength")
        out.push(
          Number(d.after) > Number(d.before ?? 0)
            ? `${n}が強まった`
            : `${n}が弱まった`,
        );
      if (key === "sheltered" && d.after)
        out.push(`${n}の居場所は、この先も誰にも明かされない`);
      if (key === "atoned" && d.after)
        out.push(`${infoTopic(S, def, id)}が、本人の口から皆に伝わった`);
      if (key === "left") out.push(`${n}は去っていった`);
      if (key === "beset" && !d.after) out.push(`${n}が荒らされなくなった`);
      if (key === "alive" && c.kind !== "slay") out.push(`${n}が命を落とした`);
    }
    if (key === "vowed" && d.after && !asInfo(S, id).props.kept)
      out.push(othersText(S, id));
    // Talking them out of it is told as such; a promise can also lose its point on the way.
    if (
      key === "declined" &&
      d.after &&
      !["withdraw", "dissuade"].includes(c.kind)
    )
      out.push(
        `${nameOf(S, asInfo(S, id).by)}への恨みは解け、裁きの約束は要らなくなった`,
      );
    if (key === "kept" && d.after)
      out.push(`${infoTopic(S, def, id)}は、もう誰の口からも漏れない`);
    if (key === "discovered" && d.after) out.push(infoText(S, def, id));
    const m = d.key.match(/^(heldBy|confinedIn|feels|ownedBy):(\w+)>(\w+)$/);
    if (m && m[1] === "heldBy" && d.after && c.kind !== "appoint")
      out.push(`${nameOf(S, m[3])}が${nameOf(S, m[2])}を継いだ`);
    if (
      m &&
      m[1] === "heldBy" &&
      d.before &&
      !d.after &&
      seen.has(m[3]) &&
      alive(S, m[3]) &&
      !["appoint", "depose"].includes(c.kind)
    )
      out.push(`${nameOf(S, m[3])}が${nameOf(S, m[2])}の座を追われた`);
    if (m && m[1] === "confinedIn" && !d.after)
      out.push(`${nameOf(S, m[2])}が自由になった`);
    if (
      m &&
      m[1] === "feels" &&
      m[3] === def.hero &&
      !isLost(S, m[2]) &&
      Math.abs(Number(d.after ?? 0) - Number(d.before ?? 0)) >= 5
    )
      out.push(
        `${nameOf(S, m[2])}の信頼が${Number(d.after ?? 0) > Number(d.before ?? 0) ? "増した" : "揺らいだ"}`,
      );
    // Only the wronged turn against somebody at the moment a deed comes out.
    if (
      m &&
      m[1] === "feels" &&
      m[3] !== def.hero &&
      exposed &&
      seen.has(m[2]) &&
      !isLost(S, m[2]) &&
      Number(d.after ?? 0) < Number(d.before ?? 0)
    )
      out.push(`${nameOf(S, m[2])}の${nameOf(S, m[3])}を見る目が変わった`);
    if (
      m &&
      m[1] === "ownedBy" &&
      m[3] === def.hero &&
      d.after &&
      !["receive", "pick", "take"].includes(c.kind)
    )
      out.push(`${nameOf(S, m[2])}を手に入れた`);
  }
  return [...new Set(out)].slice(0, 7);
}

const KIND_ORDER: CardKind[] = ["basic", "skill", "item", "person", "memory"];
// Display order only: copies of a card sit together, while the battle keeps the drawn order.
function handOrder(def: Definition, b: Battle) {
  const cmp = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0);
  return [...b.hand].sort((x, y) => {
    const p = b.cards[x],
      q = b.cards[y],
      c = def.cards[p.defId],
      d = def.cards[q.defId];
    return (
      KIND_ORDER.indexOf(c.kind) - KIND_ORDER.indexOf(d.kind) ||
      c.cost - d.cost ||
      cmp(p.defId, q.defId) ||
      p.numericUpgrades - q.numericUpgrades ||
      cmp(x, y)
    );
  });
}
// What playing a card would change at once. Drawn cards are left out: nobody can know them yet.
function forecast(def: Definition, b: Battle, card: string) {
  const after = reduceBattle(def, b, { type: "play", card }),
    change = (side: Side) => ({
      hp: after[side].hp,
      lost: b[side].hp - after[side].hp,
      block: after[side].block - b[side].block,
    });
  return { hero: change("hero"), foe: change("foe") };
}
function battleView(ses: Session, def: Definition, b: Battle) {
  const S = ses.S,
    p = b.outcome ? null : preview(def, b);
  const marks = (side: Side) =>
    def.statuses
      .filter((s) => b[side].statuses[s.id] > 0)
      .map((s) => ({
        name: s.name,
        n: b[side].statuses[s.id],
        text: statusText(s),
      }));
  return {
    turn: b.turn,
    outcome: b.outcome,
    loop: b.notice === "loop",
    scene: { medium: def.frame.medium.id, place: siteOfPlace(S, def.hero) },
    hero: {
      ...b.hero,
      name: nameOf(S, def.hero),
      look: lookOf(S, def.hero),
      energyMax: def.scale.energy,
      marks: marks("hero"),
    },
    foe: {
      ...b.foe,
      name: b.enemy.name,
      quarry: Boolean(
        S.ents[b.enemy.id].kind === "creature" &&
          asCreature(S, b.enemy.id).plight,
      ), // beaten for good, not just driven off
      look: lookOf(S, b.enemy.id),
      marks: marks("foe"),
      weakened: b.enemy.weakened || b.enemy.ailing,
    },
    intent: p && {
      move: p.move,
      lines: p.effects
        .map((e) =>
          effectText(def, {
            ...e,
            target:
              e.op === "status"
                ? e.target === "foe"
                  ? "foe"
                  : "self"
                : e.target,
          }),
        )
        .map((x) => x.replace("相手に", "あなたに")),
      // What will really happen, with every status counted in.
      signs: battleNews(def, b, p.after)
        .filter((e) => e.side === "foe" && e.op !== "burn")
        .map((e) => ({
          op: e.op,
          n: e.n + e.blocked,
          status: e.status,
        })),
      hpLoss: p.hpLoss,
      lethal: p.lethal,
      foeFalls: p.foeFalls,
      foeLoss: p.foeLoss,
    },
    hand: handOrder(def, b).map((id) => {
      const c = b.cards[id],
        q = playable(def, b, id);
      return {
        id,
        ...cardView(def, S, def.cards[c.defId], c.numericUpgrades),
        ok: q.ok,
        forecast: q.ok ? forecast(def, b, id) : null,
        why:
          q.why === "energy"
            ? "エネルギー不足"
            : q.why === "guard"
              ? "条件未達"
              : null,
      };
    }),
    passives: b.passives.map(
      (id) =>
        cardOf(def, b.cards[id]).name +
        "：" +
        cardOf(def, b.cards[id])
          .effects.map((e) => effectText(def, e))
          .join("、"),
    ),
    draw: b.draw.length,
    discard: b.discard.length,
    log: b.log
      .slice(-6)
      .filter((l) => l.op !== "use")
      .map((l) => logLine(def, l)),
  };
}
const logLine = (def: Definition, l: BattleNote) =>
  (
    ({
      damage: `${l.label}：${l.n}ダメージ${l.blocked ? `（防御${l.blocked}）` : ""}`,
      block: `${l.label}：防御${l.n}`,
      heal: `${l.label}：${l.n}回復`,
      energy: `${l.label}：エネルギー＋${l.n}`,
      burn: `${l.label}：${l.n}ダメージ`,
      lose: `${l.label}：HP−${l.n}`,
      status: `${l.label}：「${def.statuses.find((s) => s.id === l.statusId)?.name}」${l.n}`,
    }) as Partial<Record<BattleNote["op"], string>>
  )[l.op] ?? l.label;

// The log keeps only its last lines, so once it is full the new ones are found by lining it up with the old one.
function news(before: Battle, after: Battle): BattleNote[] {
  const old = before.log.map((n) => JSON.stringify(n)),
    now = after.log.map((n) => JSON.stringify(n));
  let fresh = now.length - old.length;
  while (
    fresh < now.length &&
    now
      .slice(0, now.length - fresh)
      .some((n, i) => n !== old[old.length - (now.length - fresh) + i])
  )
    fresh++;
  return after.log.slice(after.log.length - fresh);
}
export interface BattleEvent {
  op: BattleNote["op"];
  side: Side; // who acted
  target: Side; // who it happened to
  label: string;
  n: number;
  blocked: number;
  status: string | null;
}
// What a command did, as far as the player can see it.
export const battleNews = (
  def: Pick<Definition, "statuses">,
  before: Battle,
  after: Battle,
): BattleEvent[] =>
  news(before, after).map((l) => {
    const status = def.statuses.find((s) => s.id === l.statusId),
      outward =
        l.op === "damage" || (l.op === "status" && status?.scope !== "self");
    return {
      op: l.op,
      side: l.side,
      target: outward ? (l.side === "hero" ? "foe" : "hero") : l.side,
      label: l.label,
      n: l.n ?? 0,
      blocked: l.blocked ?? 0,
      status: status?.name ?? null,
    };
  });
