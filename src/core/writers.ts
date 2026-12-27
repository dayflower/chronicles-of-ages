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
  parts,
} from "./expr.ts";
import {
  alive,
  asFacility,
  asInfo,
  asRoute,
  asSource,
  controllerPerson,
  ent,
  findPath,
  from,
  ofKind,
  one,
  placeOf,
  prop,
  routeBlockers,
  siteOfPlace,
  to,
} from "./state.ts";

export const calm = (x: Term): Expr => [
  "lt",
  ["prop", x, "strength"],
  ["const", 1],
];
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
// Nobody can deal over belongings with somebody who is locked up.
const ownerFree = (S: State, item: string): Expr[] => {
  const owner = one(S, "ownedBy", item);
  return owner && one(S, "confinedIn", owner)
    ? [["not", ["rel", "confinedIn", owner, "*"]]]
    : [];
};
const isStaffable = (S: State, p: string) =>
  alive(S, p) && !ent(S, p).protagonist;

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
        delta(S, "heal", "heal", id, [setOp(id, "treated", true)]),
        ...(life ? [{ expand: eq(life, "working", true) }] : []),
      ];
    if (key === "alive" && !want)
      return [delta(S, "slay", "force", id, [setOp(id, key, false)])];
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
    const knowers = to(S, "knows", id).filter((r) => alive(S, r.from)),
      willing = knowers.filter((r) => asInfo(S, id).disgraces !== r.from);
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
            suspects?.who === q ? [["known", suspects.info]] : [],
            { person: q },
          ),
        ]
      : [];
  }
  if (a[0] === "reachable" && !neg) {
    const who = a[1] as string;
    const cell = one(S, "confinedIn", who);
    if (cell) return [{ expand: eq(cell, "sealed", false) }];
    const path = findPath(S, placeOf(S, who), a[2]);
    const out: Writer[] = [];
    if (path?.blocked.length) {
      out.push({
        expand: and(
          ...path.blocked.flatMap((r) =>
            routeBlockers(S, r).map((b) =>
              b.why === "phenomenon" ? calm(b.id) : eq(r, b.why, false),
            ),
          ),
        ),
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
    const cell = ofKind(S, "facility").find((f) => asFacility(S, f).cell);
    return cell
      ? [
          delta(S, "confine", "confine", x, [
            setOp(cell, "sealed", true),
            { op: "move", type: "at", from: x, to: siteOfPlace(S, cell) },
            { op: "link", type, from: x, to: cell },
          ]),
        ]
      : [];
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
