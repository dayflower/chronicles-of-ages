// Regression rules: which world changes can establish a wanted condition.
// A writer is either { expand: Expr } or a delta { kind, cap, target, site, ops, pre }.
import type {
  Cap,
  CapHolder,
  ChangeKind,
  Delta,
  Expr,
  Op,
  PropKey,
  RelationType,
  Scalar,
  State,
  Term,
  Writer,
} from "../types.ts";
import {
  and,
  eq,
  evaluate,
  facilityNeeds,
  members,
  not,
  or,
  parts,
  rel,
} from "./expr.ts";
import { ashamed, motiveOf, threatsTo, unsettled } from "./guilt.ts";
import {
  alive,
  asCreature,
  asFacility,
  asInfo,
  asItem,
  asPerson,
  asRoute,
  asSource,
  besetBy,
  controllerPerson,
  ent,
  feels,
  findPath,
  from,
  isEntrusted,
  isMissing,
  ofKind,
  one,
  placeOf,
  prop,
  routeBlockers,
  siteOfPlace,
  to,
  whereaboutsOf,
} from "./state.ts";

export const calm = (x: Term): Expr => [
  "lt",
  ["prop", x, "strength"],
  ["const", 1],
];
// A beast that no longer troubles anybody, whichever way that came about.
export const away = (x: Term): Expr =>
  or(eq(x, "alive", false), eq(x, "left", true));
const cleared = (S: State, blocker: string) =>
  ent(S, blocker).kind === "creature" ? away(blocker) : calm(blocker);
export const subst = <T>(e: T, name: string, id: string): T =>
  Array.isArray(e)
    ? ((e[0] === "var" && e[1] === name
        ? id
        : e.map((x) => subst(x, name, id))) as T)
    : e;

export function siteOf(S: State, id: string): string | null {
  const e = ent(S, id);
  if (e.kind === "route") return e.a;
  if (e.kind === "phenomenon") {
    const b = from(S, "blocks", id)[0];
    return one(S, "at", id) ?? (b ? asRoute(S, b.to).a : null);
  }
  return placeOf(S, id);
}
export const capMatches = (S: State, cap: Cap, op: string, target: string) => {
  if (cap.op !== op) return false;
  const e = ent(S, target),
    f = cap.filter ?? {};
  return (
    (!f.kind || f.kind.includes(e.kind)) && (!f.tag || e.tags.includes(f.tag))
  );
};
// Natural authority: whoever controls a thing may open, close or redistribute it.
const AUTHORITY = ["seal", "unseal", "conduct"];
export function capHolders(S: State, op: string, target: string) {
  const out: CapHolder[] = [];
  for (const p of ofKind(S, "person"))
    if (alive(S, p)) {
      const own = (ent(S, p).caps ?? []).find((c) =>
        capMatches(S, c, op, target),
      );
      if (own) out.push({ who: p, via: own.sourceId ?? p, cap: own });
      for (const r of to(S, "ownedBy", p)) {
        const c = (ent(S, r.from).caps ?? []).find((x) =>
          capMatches(S, x, op, target),
        );
        if (c) out.push({ who: p, via: r.from, cap: c });
      }
    }
  for (const i of ofKind(S, "item"))
    if (!one(S, "ownedBy", i)) {
      const c = (ent(S, i).caps ?? []).find((x) =>
        capMatches(S, x, op, target),
      );
      if (c) out.push({ who: null, via: i, cap: c });
    }
  // Whoever set a beast loose can call it back, which is nobody else's business to know.
  const T = ent(S, target);
  if (op === "leash" && T.kind === "creature" && T.plight === "loosed") {
    const who = T.cause as string;
    if (alive(S, who)) out.push({ who, via: who, cap: { op, natural: true } });
  }
  if (AUTHORITY.includes(op)) {
    const c = controllerPerson(S, target);
    if (c)
      out.push({
        who: c,
        via: one(S, "controlledBy", target) ?? c,
        cap: { op, natural: true },
      });
  }
  return out;
}
const setOp = (id: string, key: PropKey, value: Scalar): Op => ({
  op: "set",
  id,
  key,
  value,
});
const delta = (
  S: State,
  kind: ChangeKind,
  cap: string | null,
  target: string,
  ops: Op[],
  pre: Expr[] = [],
  extra: Partial<Delta> = {},
): Delta => ({
  kind,
  cap,
  target,
  site: siteOf(S, target),
  ops,
  pre,
  ...extra,
});

export const allotments = (S: State, source: string, facility: string) => {
  const used = from(S, "supplies", source);
  const link: Op = { op: "link", type: "supplies", from: source, to: facility };
  if (used.length < (prop(S, source, "capacity") ?? 0))
    return [delta(S, "allot", "conduct", source, [link], [], { facility })];
  return used.map((r) =>
    delta(
      S,
      "divert",
      "conduct",
      source,
      [{ op: "unlink", type: "supplies", from: source, to: r.to }, link],
      [],
      { facility, loser: r.to },
    ),
  );
};
// Nothing can be settled with somebody who is still missing.
const safe = (S: State, p: string): Expr[] =>
  isMissing(S, p) ? [eq(p, "missing", false)] : [];
// Nobody can deal over belongings with somebody who is locked up.
const ownerFree = (S: State, item: string): Expr[] => {
  const owner = one(S, "ownedBy", item);
  if (!owner) return [];
  return [
    ...(one(S, "confinedIn", owner)
      ? [["not", ["rel", "confinedIn", owner, "*"]] satisfies Expr]
      : []),
    ...safe(S, owner),
  ];
};
const isStaffable = (S: State, p: string) =>
  alive(S, p) && !ent(S, p).protagonist;

// Something to eat that the hero has or could come by, nearest at hand first.
export function foodFor(S: State, hero: string | undefined) {
  const rank = (i: string) => {
    const owner = one(S, "ownedBy", i);
    return owner === hero ? 0 : owner ? 2 : 1;
  };
  return ofKind(S, "item")
    .filter(
      (i) =>
        asItem(S, i).role === "goods" &&
        ent(S, i).tags.includes("life") &&
        !isEntrusted(S, i),
    )
    .sort((a, b) => rank(a) - rank(b))[0];
}
// What has to be cleared before a road is open.
const opened = (S: State, routes: string[]) =>
  routes.flatMap((r) =>
    routeBlockers(S, r).map((b) =>
      b.why === "broken" || b.why === "sealed"
        ? eq(r, b.why, false)
        : cleared(S, b.id),
    ),
  );
// Ways to come to terms with a missing person: take word from them, or bring them home.
// Sheltering them is left out, since it only ever settles what the other two settle as well.
export function comeToTerms(S: State, id: string): Delta[] {
  const { home, props } = asPerson(S, id);
  if (!props.missing || props.sheltered) return [];
  const way = findPath(S, placeOf(S, id), home);
  return [
    delta(
      S,
      "entrust",
      null,
      id,
      [setOp(id, "met", true), setOp(id, "word", true)],
      tracked(S, id),
    ),
    ...(way
      ? [
          delta(
            S,
            "fetch",
            null,
            id,
            [
              setOp(id, "met", true),
              { op: "move", type: "at", from: id, to: home },
              setOp(id, "missing", false),
            ],
            [...tracked(S, id), ...opened(S, way.blocked)],
          ),
        ]
      : []),
  ];
}
// Whether what kept a missing person away is over, so that they would go home of their own accord.
export function readyToReturn(S: State, m: string) {
  const { absence, values } = asPerson(S, m);
  if (!absence || absence.why === "stranded") return true;
  const { foe, wish } = absence,
    v = values.find((x) => x.id === wish);
  return Boolean(
    (v && evaluate(S, v.desired)) ||
      (foe &&
        (!alive(S, foe) ||
          one(S, "confinedIn", foe) ||
          feels(S, foe, m) >= 20)),
  );
}
// Those who would be glad to hear of a missing person.
export const waitingFor = (S: State, id: string) =>
  ofKind(S, "person").filter(
    (p) =>
      alive(S, p) &&
      asPerson(S, p).values.some((v) => v.kind === "reunion" && v.about === id),
  );
// Nobody can seek out a beast or a missing person without knowing where they hide.
const tracked = (S: State, id: string): Expr[] => {
  const info = whereaboutsOf(S, id);
  return info ? [["known", info]] : [];
};
const slayBeast = (S: State, id: string) =>
  ["force", ...(capHolders(S, "hunt", id).length ? ["hunt"] : [])].map((cap) =>
    delta(S, "slay", cap, id, [setOp(id, "alive", false)], tracked(S, id)),
  );
// Ways to make a beast leave: whatever fits its plight, or a gift for calming.
function sendAway(S: State, id: string): Writer[] {
  const { plight, cause } = asCreature(S, id),
    leave = setOp(id, "left", true),
    out: Writer[] = [];
  if (plight === "driven" && cause) out.push({ expand: calm(cause) });
  if (plight === "loosed" && cause) {
    const told = ofKind(S, "info").find((i) => {
      const e = asInfo(S, i);
      return e.fact === "cause" && e.beast === id;
    });
    out.push(
      delta(S, "recall", "leash", id, [leave], told ? [["known", told]] : [], {
        site: null,
      }),
    );
  }
  if (plight === "hungry") {
    const hero = ofKind(S, "person").find((p) => ent(S, p).protagonist),
      food = foodFor(S, hero);
    if (hero && food)
      out.push(
        delta(
          S,
          "feed",
          null,
          id,
          [leave, { op: "retire", id: food }],
          [
            ...tracked(S, id),
            ...(one(S, "ownedBy", food) === hero
              ? []
              : [rel("ownedBy", food, hero)]),
          ],
        ),
      );
    if (cause) out.push({ expand: eq(cause, "working", true) });
  }
  if (capHolders(S, "calm", id).length)
    out.push(delta(S, "soothe", "calm", id, [leave], tracked(S, id)));
  return out;
}

// Ways to deal with a culprit in person: promise never to tell, or move them to tell it themselves.
function settleGuilt(S: State, info: string, key: "vowed" | "atoned") {
  const { by } = asInfo(S, info),
    motive = motiveOf(S, info);
  if (!by || !alive(S, by) || !unsettled(S, info)) return [];
  if (key === "atoned" && !motive) return [];
  const inReach: Expr[] = [
    ...(one(S, "confinedIn", by) ? [not(rel("confinedIn", by))] : []),
    ...safe(S, by),
    ["known", info],
  ];
  const extra = { person: by, site: placeOf(S, by) };
  return key === "vowed"
    ? [delta(S, "vow", null, info, [setOp(info, key, true)], inReach, extra)]
    : [
        delta(
          S,
          "atone",
          null,
          info,
          [
            setOp(info, key, true),
            { op: "reveal", id: info, discovered: true, public: true },
          ],
          [...inReach, ["known", motive as string]],
          extra,
        ),
      ];
}

// Putting somebody behind bars, or null where nothing can hold them.
export function lockUp(S: State, p: string): Op[] | null {
  const cell = ofKind(S, "facility").find(
    (f) => asFacility(S, f).cell && !prop(S, f, "broken"),
  );
  return cell
    ? [
        setOp(cell, "sealed", true),
        ...(one(S, "staffs", p)
          ? [{ op: "unlink", type: "staffs", from: p, to: "*" } as const]
          : []),
        { op: "move", type: "at", from: p, to: siteOfPlace(S, cell) },
        { op: "link", type: "confinedIn", from: p, to: cell },
      ]
    : null;
}
// Taking a punishment upon oneself, and bringing word that it is done.
function answerFor(
  S: State,
  info: string,
  key: "pledged" | "redressed",
): Writer[] {
  if (prop(S, info, "declined")) return [];
  for (const p of ofKind(S, "person")) {
    const wish = asPerson(S, p).values.find(
      (v) => v.kind === "justice" && v.reasons[0].info === info,
    );
    if (!wish || !alive(S, p)) continue;
    return [
      delta(
        S,
        key === "pledged" ? "pledge" : "redress",
        null,
        info,
        [setOp(info, key, true)],
        [
          ...safe(S, p),
          ...(key === "redressed"
            ? [eq(info, "pledged", true), wish.desired]
            : []),
        ],
        { person: p, site: placeOf(S, p) },
      ),
    ];
  }
  return [];
}

// Keeping a promise of silence takes more than the promise: whoever knows has to agree, and traces have to go.
function keepSecret(S: State, info: string): Writer[] {
  if (prop(S, info, "public")) return [];
  const { people, trace } = threatsTo(S, info);
  return [
    {
      expand: and(
        eq(info, "vowed", true),
        ...people.map((p) => rel("sworn", p, info)),
        ...(trace ? [not(rel("at", info))] : []),
      ),
    },
  ];
}

// Goals never contain bound variables here: quantifiers are expanded by subst first.
export function writers(S: State, e: Expr): Writer[] {
  if (e[0] === "gte" && e[1][0] === "prop" && e[1][2] === "capacity") {
    const id = e[1][1] as string;
    return [
      delta(S, "amplify", "amplify", id, [
        { op: "add", id, key: "capacity", delta: 1 },
        setOp(id, "amplified", true),
      ]),
    ];
  }
  const neg = e[0] === "not";
  const a = neg ? e[1] : e;
  if (a[0] === "any" && !neg)
    return members(S, a[2]).map((id) => ({ expand: subst(a[3], a[1], id) }));
  if (a[0] === "eq" && a[1][0] === "prop") {
    const [, id, key] = a[1] as ["prop", string, PropKey],
      want = neg ? !a[2][1] : a[2][1];
    const life = ent(S, id).lifeline;
    if (key === "working")
      return want
        ? [{ expand: facilityNeeds(S, id) }]
        : [
            delta(S, "break", "break", id, [setOp(id, "broken", true)]),
            delta(S, "seal", "seal", id, [setOp(id, "sealed", true)]),
            ...to(S, "supplies", id).map((r) =>
              delta(
                S,
                "cut",
                "conduct",
                r.from,
                [{ op: "unlink", type: "supplies", from: r.from, to: id }],
                [],
                { facility: id },
              ),
            ),
          ];
    if (key === "broken")
      return [
        want
          ? delta(S, "break", "break", id, [setOp(id, key, true)])
          : delta(S, "mend", "mend", id, [setOp(id, key, false)]),
      ];
    if (key === "sealed")
      return [
        want
          ? delta(S, "seal", "seal", id, [setOp(id, key, true)])
          : delta(S, "unseal", "unseal", id, [setOp(id, key, false)]),
      ];
    if (key === "ailing" && !want)
      return [
        delta(
          S,
          "heal",
          "heal",
          id,
          [setOp(id, "treated", true)],
          isMissing(S, id) ? tracked(S, id) : [],
        ),
        ...(life ? [{ expand: eq(life, "working", true) }] : []),
      ];
    if (key === "alive" && !want && ent(S, id).kind === "creature")
      return slayBeast(S, id);
    if (key === "left" && want) return sendAway(S, id);
    if (key === "beset" && !want)
      return [{ expand: and(...besetBy(S, id).map((x) => cleared(S, x))) }];
    if (key === "alive" && !want)
      return [delta(S, "slay", "force", id, [setOp(id, key, false)])];
    if (key === "met" && want) return comeToTerms(S, id);
    if (key === "word" && want)
      return comeToTerms(S, id).filter((w) => w.kind === "entrust");
    if (key === "missing" && !want) {
      if (prop(S, id, "sheltered")) return [];
      const friend = waitingFor(S, id).find((p) => !ent(S, p).protagonist);
      return [
        ...(friend
          ? [
              delta(
                S,
                "assure",
                null,
                id,
                [setOp(id, "missing", false)],
                [eq(id, "word", true)],
                { person: friend, site: placeOf(S, friend) },
              ),
            ]
          : []),
        ...comeToTerms(S, id).filter((w) => w.kind === "fetch"),
      ];
    }
    if ((key === "vowed" || key === "atoned") && want)
      return settleGuilt(S, id, key);
    if (key === "kept" && want) return keepSecret(S, id);
    if ((key === "pledged" || key === "redressed") && want)
      return answerFor(S, id, key);
    if (key === "public" && want && prop(S, id, "vowed")) return [];
    if (key === "public" && want)
      return [
        delta(
          S,
          "publish",
          null,
          id,
          [{ op: "reveal", id, discovered: true, public: true }],
          [["known", id]],
          { site: null },
        ),
      ];
    return [];
  }
  if (a[0] === "known" && !neg) {
    const id = a[1];
    const knowers = to(S, "knows", id).filter(
        (r) => alive(S, r.from) && !isMissing(S, r.from),
      ),
      willing = knowers.filter((r) => !ashamed(S, r.from, id));
    const near = [
      ...(willing.length ? willing : knowers) // nobody volunteers their own disgrace
        .map((r) => placeOf(S, r.from)),
      one(S, "at", id),
    ].filter((x) => x !== null);
    return near
      .slice(0, 2)
      .map((site) =>
        delta(
          S,
          "learn",
          null,
          id,
          [{ op: "reveal", id, discovered: true }],
          [],
          { site },
        ),
      );
  }
  if (a[0] === "lt" && a[1][0] === "prop" && a[1][2] === "strength" && !neg) {
    const x = a[1][1] as string,
      { drive } = ent(S, x);
    return [
      delta(S, "quell", "quell", x, [setOp(x, "quelled", true)]),
      ...(drive ? [{ expand: not(drive) }] : []),
    ];
  }
  if (a[0] === "gte" && a[1][0] === "relval" && !neg) {
    const [, type, p, q] = a[1] as ["relval", RelationType, string, string];
    const { suspects } = ent(S, p);
    return type === "feels"
      ? [
          delta(
            S,
            "reconcile",
            null,
            p,
            [{ op: "feel", from: p, to: q, delta: 60 }],
            [
              ...(suspects?.who === q
                ? [["known", suspects.info] satisfies Expr]
                : []),
              ...safe(S, p),
            ],
            { person: q },
          ),
        ]
      : [];
  }
  if (a[0] === "reachable" && !neg) {
    const who = a[1] as string;
    const cell = one(S, "confinedIn", who);
    if (cell) return [{ expand: eq(cell, "sealed", false) }];
    if (isMissing(S, who)) return [{ expand: eq(who, "missing", false) }];
    const path = findPath(S, placeOf(S, who), a[2]);
    const out: Writer[] = [];
    if (path?.blocked.length) {
      out.push({
        expand: and(...opened(S, path.blocked)),
      });
    }
    for (const r of ofKind(S, "route"))
      if (prop(S, r, "hidden"))
        out.push(delta(S, "explore", null, r, [setOp(r, "hidden", false)]));
    return out;
  }
  if (a[0] !== "rel") return [];
  const [, type, x, y] = a as ["rel", RelationType, string, string];
  if (neg) {
    if (type === "at" && ent(S, x).kind === "info")
      return [
        delta(
          S,
          "erase",
          null,
          x,
          [{ op: "unlink", type, from: x, to: "*" }],
          [eq(x, "vowed", true)],
          { site: one(S, "at", x) },
        ),
      ];
    if (type === "confinedIn") {
      const c = one(S, "confinedIn", x);
      return c ? [{ expand: eq(c, "sealed", false) }] : [];
    }
    if (type === "heldBy")
      return [
        delta(S, "depose", "depose", x, [
          { op: "unlink", type, from: x, to: y },
        ]),
      ];
    if (type === "ownedBy")
      return [
        delta(S, "seize", null, x, [
          { op: "move", type: "at", from: x, to: siteOfPlace(S, y) },
        ]),
      ];
    if (type === "supplies")
      return [
        delta(
          S,
          "cut",
          "conduct",
          x,
          [{ op: "unlink", type, from: x, to: y }],
          [],
          { facility: y },
        ),
      ];
    return [];
  }
  if (type === "supplies") {
    const { capacity, amplified } = asSource(S, x).props;
    const more =
      from(S, "supplies", x).length >= capacity && !amplified
        ? [
            {
              expand: and(
                ["gte", ["prop", x, "capacity"], ["const", capacity + 1]],
                a,
              ),
            },
          ]
        : [];
    return [...more, ...allotments(S, x, y)];
  }
  if (type === "sworn")
    return [
      delta(
        S,
        "hush",
        null,
        y,
        [{ op: "link", type, from: x, to: y }],
        [eq(y, "vowed", true), ...safe(S, x)],
        { person: x, site: placeOf(S, x) },
      ),
    ];
  if (type === "staffs")
    return isStaffable(S, x)
      ? [
          delta(
            S,
            "staff",
            null,
            x,
            [
              { op: "move", type: "at", from: x, to: siteOfPlace(S, y) },
              { op: "link", type, from: x, to: y },
            ],
            [["reachable", x, siteOfPlace(S, y)]],
            { facility: y },
          ),
        ]
      : [];
  if (type === "at") {
    if (ent(S, x).kind === "person")
      return [
        delta(
          S,
          "go",
          null,
          x,
          [{ op: "move", type: "at", from: x, to: y }],
          [["reachable", x, y]],
        ),
      ];
    return [
      delta(
        S,
        "install",
        null,
        x,
        [{ op: "move", type: "at", from: x, to: y }],
        ownerFree(S, x),
      ),
    ];
  }
  if (type === "ownedBy")
    return [
      delta(
        S,
        "give",
        null,
        x,
        [{ op: "move", type, from: x, to: y }],
        ownerFree(S, x),
      ),
    ];
  if (type === "heldBy")
    return [
      delta(
        S,
        "appoint",
        "depose",
        x,
        [{ op: "move", type, from: x, to: y }],
        [],
        { person: y },
      ),
    ];
  if (type === "confinedIn") {
    const ops = lockUp(S, x);
    return ops ? [delta(S, "confine", "confine", x, ops)] : [];
  }
  return [];
}

// Concrete deltas that would advance a condition from the current state, found by shallow recursion.
export function stepsToward(
  S: State,
  e: Expr,
  depth = 0,
  seen = new Set<string>(),
): Delta[] {
  if (depth > 5 || evaluate(S, e)) return [];
  const key = JSON.stringify(e);
  if (seen.has(key)) return [];
  seen.add(key);
  if (e[0] === "and" || e[0] === "or")
    return parts(e).flatMap((x) => stepsToward(S, x, depth + 1, seen));
  if (e[0] === "not" && (e[1][0] === "and" || e[1][0] === "or"))
    return parts(e[1]).flatMap((x) => stepsToward(S, not(x), depth + 1, seen));
  return writers(S, e).flatMap((w) =>
    w.expand
      ? stepsToward(S, w.expand, depth + 1, seen)
      : [w, ...w.pre.flatMap((p) => stepsToward(S, p, depth + 1, seen))],
  );
}
