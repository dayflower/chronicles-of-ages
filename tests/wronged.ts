// Worlds in which somebody was wronged and nobody else knows, shared by the tests about it.

import assert from "node:assert/strict";
import { demandsOf, outrage, wrongOf } from "../src/core/guilt.ts";
import {
  applyOp,
  ent,
  feels,
  isFree,
  ofKind,
  one,
  placeOf,
} from "../src/core/state.ts";
import { situations } from "../src/simulation/actions.ts";
import { start } from "../src/simulation/session.ts";
import type { Action, Definition, Op, Session } from "../src/types.ts";
import { must, present, world } from "./helpers.ts";

export interface Case {
  d: Definition;
  info: string;
  victim: string;
  by: string;
  deadly: boolean;
}
export const CASES: Case[] = [0, 1, 7, 17].flatMap((seed) => {
  const d = world(seed),
    S = d.initial;
  return ofKind(S, "info").flatMap((info) => {
    const x = outrage(S, d, info, false),
      wrong = wrongOf(S, d, info);
    return x && wrong ? [{ d, info, ...wrong, by: x.by }] : [];
  });
});
export const pick = (deadly: boolean) =>
  present(CASES.find((c) => c.deadly === deadly));
export const apply = (s: Session, ...ops: Op[]) => {
  for (const op of ops) applyOp(s.S, op, []);
};
export const goTo = (s: Session, d: Definition, id: string) =>
  apply(s, {
    op: "move",
    type: "at",
    from: d.hero,
    to: present(placeOf(s.S, id)),
  });
// The hero knows the deed and can prove it.
export function informed({ d, info }: Case) {
  const s = start(d, 1);
  s.pending = null;
  apply(
    s,
    // Only this deed can be made public.
    ...ofKind(s.S, "info")
      .filter((i) => i !== info)
      .map((id): Op => ({ op: "set", id, key: "vowed", value: true })),
    { op: "reveal", id: info, discovered: true, evidence: true },
  );
  return s;
}
// As above, before somebody who can spread it.
export function ready(c: Case) {
  const { d, victim, by } = c,
    s = informed(c);
  s.seen = [...new Set([...s.seen, by])];
  const p = present(
    ofKind(s.S, "person").find((q) => {
      if ([d.hero, victim, by].includes(q) || !isFree(s.S, q)) return false;
      goTo(s, d, q);
      return publishing(s, c, q);
    }),
  );
  s.seen = [...new Set([...s.seen, p])];
  return { s, p };
}
export const publishing = (s: Session, c: Case, p: string) =>
  situations(s, c.d)
    .filter((e) => e.target === p)
    .flatMap((e) => e.actions)
    .find((a) => a.kind === "publish" && a.target === c.info);
export const offered = (s: Session, c: Case, p: string) =>
  present(publishing(s, c, p));
export function publish(s: Session, c: Case, p: string) {
  const a = offered(s, c, p),
    open = must(c.d, s, { type: "open", target: p });
  return must(c.d, open, { type: "act", action: a.id });
}
export const jailed = (c: Case) =>
  ofKind(c.d.initial, "facility").some((f) => ent(c.d.initial, f).cell);
export const find = (deadly: boolean, cell: boolean) =>
  present(
    CASES.find(
      (c) =>
        c.deadly === deadly &&
        jailed(c) === cell &&
        isFree(c.d.initial, c.victim) &&
        feels(c.d.initial, c.victim, c.d.hero) > -30,
    ),
  );
export const settle = (c: Case, session: Session) => {
  let s = session;
  while (s.pending)
    s = must(
      c.d,
      s,
      s.pending.type === "offer"
        ? { type: "offer", accept: false }
        : { type: "close" },
    );
  return s;
};
// The deed has just come out; `before` is what the victim thought of the culprit until then.
export function exposed(c: Case, before = 0) {
  const { s, p } = ready(c);
  apply(s, {
    op: "feel",
    from: c.victim,
    to: c.by,
    delta: before - feels(s.S, c.victim, c.by),
  });
  return settle(c, publish(s, c, p));
}
export const wishes = (s: Session, c: Case) =>
  demandsOf(s.S, c.victim).filter((x) => x.info === c.info);
export const actions = (s: Session, c: Case): Action[] =>
  situations(s, c.d)
    .filter((e) => e.target === c.victim)
    .flatMap((e) => e.actions)
    .filter((a) => a.target === c.info);
export const kinds = (s: Session, c: Case) => actions(s, c).map((a) => a.kind);
export function act(session: Session, c: Case, kind: string) {
  goTo(session, c.d, c.victim);
  const a = present(actions(session, c).find((x) => x.kind === kind));
  assert.ok(!a.disabled, a.disabled);
  const open = must(c.d, session, { type: "open", target: c.victim });
  return settle(c, must(c.d, open, { type: "act", action: a.id }));
}

export const promised = (c: Case, before = 0) =>
  act(exposed(c, before), c, "pledge");
export const ending = (s: Session) =>
  present(s.endings.find((e) => e.type === "verdict"));
// The hero stands before the culprit, who is no enemy of theirs.
export function meet(c: Case, s: Session) {
  apply(
    s,
    ...(one(s.S, "confinedIn", c.by)
      ? [
          {
            op: "unlink",
            type: "confinedIn",
            from: c.by,
            to: "*",
          } as const,
        ]
      : []),
    {
      op: "feel",
      from: c.by,
      to: c.d.hero,
      delta: -feels(s.S, c.by, c.d.hero),
    },
  );
  goTo(s, c.d, c.by);
  return s;
}
export const choices = (s: Session, c: Case) =>
  situations(s, c.d)
    .filter((e) => e.target === c.by)
    .flatMap((e) => e.actions)
    .filter((a) => ["confine", "slay"].includes(a.kind));
export function punish(s: Session, c: Case, kind: string) {
  const a = present(
    choices(s, c).find((x) => x.kind === kind && x.means.type === "force"),
  );
  let now = must(c.d, s, { type: "open", target: c.by });
  now = must(c.d, now, { type: "act", action: a.id });
  now = must(c.d, now, { type: "fight" });
  present(now.battle).outcome = "won";
  return settle(c, must(c.d, now, { type: "claim" }));
}
