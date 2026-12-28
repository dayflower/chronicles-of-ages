// Entry point of world generation: up to eight independent candidates, fixed thresholds, explicit failure.

import { combatScale, makeCards, makeStatuses } from "../combat/cards.ts";
import { eq, evaluate, or } from "../core/expr.ts";
import { hypothetical } from "../core/physics.ts";
import { newBudget, solve } from "../core/regress.ts";
import { derive, stream } from "../core/rng.ts";
import {
  asInfo,
  asPerson,
  asPhenomenon,
  cloneState,
  findPath,
  OpError,
  ofKind,
  one,
  placeOf,
  whereaboutsOf,
} from "../core/state.ts";
import { siteOf } from "../core/writers.ts";
import { endingText } from "../language/describe.ts";
import { situations } from "../simulation/actions.ts";
import { start } from "../simulation/session.ts";
import type {
  CandidateFailure,
  Definition,
  Expr,
  Fact,
  Failure,
  GenerationProgress,
  GenerationResult,
  PlanStep,
} from "../types.ts";
import { missingPeople, settleMissing, vanish } from "./absences.ts";
import { eventBeasts } from "./beasts.ts";
import { Builder, GenerationFailure } from "./builder.ts";
import { buildProblems } from "./conflict.ts";
import { layout, look, nameWorld } from "./dress.ts";
import { makeFrame } from "./frame.ts";
import { settleBeasts, wishForVengeance } from "./hunts.ts";
import { assignIdentity } from "./identity.ts";
import { fitBeasts } from "./ordeal.ts";
import { MINIMUM, scoreWorld, validateWorld } from "./quality.ts";
import {
  addBypass,
  addCreatures,
  addGrowth,
  calmStart,
  chooseHero,
  deepen,
  ensureEndings,
  loseItem,
  offerMercy,
  placeKnowledge,
} from "./solution.ts";
import { buildFunctions, buildPeople, buildPlaces } from "./structure.ts";
import {
  buildWishes,
  FORWARD,
  placeMotives,
  placeWitnesses,
  witnesses,
} from "./wishes.ts";

export const CANDIDATES = 8;
const REPAIRS = 3;

function discovery(b: Builder) {
  // endings come into view through what the hero learns, never through a script
  const S = b.S,
    infos = ofKind(S, "info");
  for (const e of b.def.endings) {
    if (e.type === "own" && FORWARD.includes(e.goals[0].kind)) {
      e.discoverWhen = ["const", true]; // what the hero longs for is no secret to the hero
      continue;
    }
    if (e.type === "silence" || e.type === "amends") {
      e.discoverWhen = ["known", e.goals[0].reasons[0].info as string];
      continue;
    }
    const h = b.def.past.find((x) => x.id === e.cause);
    const find = (fact: Fact) =>
      infos.find(
        (i) => h && asInfo(S, i).change === h.id && asInfo(S, i).fact === fact,
      );
    const keys = (
      e.type === "own" || e.type === "whole" || e.type === "truth"
        ? [find("cause")]
        : [find("motive")]
    ).filter((i) => i !== undefined);
    const any = keys.length
      ? keys
      : infos.filter((i) => asInfo(S, i).fact === "means");
    e.discoverWhen = or(...any.map((i): Expr => ["known", i]));
  }
}
export function buildCandidate(
  version: number,
  seed: number,
  candidate: number,
  attempt = 0,
) {
  const b = new Builder(version, seed, candidate, attempt);
  Object.assign(b.def, { version, worldSeed: seed, candidate, attempt });
  makeFrame(b);
  buildPlaces(b);
  buildFunctions(b);
  buildPeople(b);
  buildProblems(b);
  buildWishes(b);
  wishForVengeance(b);
  vanish(b);
  chooseHero(b);
  settleBeasts(b);
  settleMissing(b);
  placeWitnesses(b);
  placeMotives(b);
  addBypass(b);
  ensureEndings(b);
  offerMercy(b);
  deepen(b);
  addGrowth(b);
  placeKnowledge(b);
  addCreatures(b);
  loseItem(b);
  calmStart(b);
  discovery(b);
  assignIdentity(b);
  nameWorld(b);
  layout(b);
  look(b);
  b.def.scale = combatScale(b.rng("scale"));
  b.def.statuses = makeStatuses(b.rng("status"), b.def.frame, b.def.scale);
  makeCards((id: string) => b.rng("card", id), b);
  b.def.endings.forEach((e) => {
    e.title = endingText(b.S, b.def, e);
  });
  b.settle();
  openingPlace(b);
  b.def.initial = cloneState(b.S);
  validateWorld(b.def);
  b.def.quality = scoreWorld(b.def);
  b.def.notes = b.notes;
  b.def.title = "星霜異聞録";
  b.def.subtitle = subtitle(b);
  return b.def;
}
// The story opens where, within the hero's reach, the matter at hand is most visible.
function openingPlace(b: Builder) {
  const S = b.S,
    hero = b.def.hero,
    home = placeOf(S, hero);
  // People, items and roads were added since the endings were planned, so every plan is searched again.
  const budget = newBudget();
  b.def.endings = b.def.endings.filter((e) => {
    const res = solve(S, b.def, e.condition, budget);
    e.plans = res.plans.map((p) =>
      p.map(({ kind, target, who, via }) => ({ kind, target, who, via })),
    );
    return res.ok;
  });
  b.def.searchNodes += budget.used;
  const main = b.def.endings.find((e) => e.type === "own");
  if (!main)
    throw new GenerationFailure(
      "recheck",
      "later additions broke the way to the main ending",
    );
  // A short goal is fine beside others, but on its own it would leave neither a journey nor a choice.
  if (b.def.endings.length === 1 && main.plans.some((p) => p.length < 2))
    throw new GenerationFailure("recheck", "one step fulfils the only ending");
  const siteOfStep = (s: PlanStep) =>
    // facts have no place of their own: they are where somebody will speak of them
    (["learn", "publish"].includes(s.kind)
      ? witnesses(S, s.target).slice(0, 1)
      : [s.target, s.who ?? s.via]
    )
      .filter((id) => id !== null)
      .filter(
        (id) => S.ents[id] && one(S, "ownedBy", id) !== hero && id !== hero,
      )
      .map((id) => siteOf(S, id));
  // Neither where something hides nor where it left its traces: finding out would take no journey.
  const lairs = [
    ...eventBeasts(S).map((c) => siteOf(S, c)),
    ...missingPeople(S).flatMap((m) => [
      siteOf(S, m),
      siteOf(S, whereaboutsOf(S, m) as string),
      ...(asPerson(S, hero).values.some((v) => v.kind === "reunion")
        ? witnesses(S, whereaboutsOf(S, m) as string).map((p) => siteOf(S, p))
        : []),
    ]),
  ];
  const local = (p: string) =>
    b.def.endings.some((e) =>
      e.plans.some((plan) => plan.flatMap(siteOfStep).every((x) => x === p)),
    );
  const shortest = [...main.plans].sort((x, y) => x.length - y.length)[0];
  const spots = shortest.flatMap(siteOfStep);
  const scored = ofKind(S, "place")
    .filter((p) => {
      const x = findPath(S, home, p);
      return (
        x &&
        !x.blocked.length &&
        x.routes.length <= 3 &&
        !local(p) &&
        !lairs.includes(p)
      );
    })
    .map((p) => {
      b.apply({ op: "move", type: "at", from: hero, to: p });
      b.def.initial = S;
      const events = situations(start(b.def, 0), b.def);
      const open = events.flatMap((e) => e.actions).filter((a) => !a.disabled),
        usable = open.length;
      return {
        p,
        // A first act that already fulfils an ending would leave nothing to tell.
        rash: open.some((a) =>
          hypothetical(S, b.def, a.ops ?? [], () =>
            b.def.endings.some((e) => evaluate(S, e.condition)),
          ),
        ),
        s:
          (events.length >= 2 && usable >= 3 ? 1000 : 0) +
          (events[0]?.score ?? 0) -
          spots.filter((x) => x === p).length * 70 +
          usable * 2 +
          (p === home ? 5 : 0),
      };
    })
    .filter((x) => !x.rash)
    .sort((a, z) => z.s - a.s || (a.p < z.p ? -1 : 1));
  if (!scored.length)
    throw new GenerationFailure(
      "opening",
      "an ending could be reached without a journey",
    );
  b.apply({ op: "move", type: "at", from: hero, to: scored[0].p });
  // Checked last, since both later additions and the opening place itself can cut the way.
  for (const c of eventBeasts(S))
    if (!solve(S, b.def, eq(c, "left", true), newBudget()).ok)
      throw new GenerationFailure("recheck", "a beast can only be fought");
  for (const m of missingPeople(S))
    if (!solve(S, b.def, eq(m, "met", true), newBudget()).ok)
      throw new GenerationFailure(
        "recheck",
        "a missing person is out of reach",
      );
}
function subtitle(b: Builder) {
  // only publicly visible trouble may appear in the subtitle, next to the wish that the story opens on
  const S = b.S,
    main = b.def.endings.find((e) => e.type === "own")?.goals[0].valueId,
    v = asPerson(S, b.def.hero).values.find((x) => x.id === main);
  const x = ofKind(S, "phenomenon").find(
    (p) => asPhenomenon(S, p).props.strength > 0,
  );
  const about = v?.kind === "truth" ? v.reasons[0].who : v?.about;
  const a =
    (about && S.ents[about]?.name) || S.ents[asPerson(S, b.def.hero).home].name;
  return x && !a.includes(S.ents[x].name)
    ? `${a}と${S.ents[x].name}`
    : `${a}をめぐる記`;
}

interface Options {
  minimum?: number;
}
// Generator form lets the caller slice the work without affecting the result.
export function* generateSteps(
  version: number,
  seed: number,
  options: Options = {},
): Generator<GenerationProgress, GenerationResult, void> {
  const t = { candidates: 0, nodes: 0 },
    failures: CandidateFailure[] = [],
    passed: Definition[] = [];
  const limit = options.minimum ?? MINIMUM;
  for (let c = 0; c < CANDIDATES; c++) {
    t.candidates++;
    let error: Failure | null = null;
    for (let a = 0; a <= REPAIRS; a++) {
      try {
        const def = buildCandidate(version, seed, c, a);
        t.nodes += def.searchNodes;
        if (def.quality.score < limit) {
          error = {
            stage: "quality",
            reason: `score ${def.quality.score.toFixed(3)} below ${limit}`,
          };
        } else {
          passed.push(def);
          error = null;
        }
      } catch (e) {
        if (!(e instanceof GenerationFailure) && !(e instanceof OpError))
          throw e;
        error =
          e instanceof GenerationFailure
            ? { stage: e.stage, reason: e.reason }
            : { stage: "consistency", reason: e.message };
      }
      if (!error) break;
      failures.push({ candidate: c, attempt: a, ...error });
      yield {
        progress: (c + (a + 1) / (REPAIRS + 1)) / CANDIDATES,
        candidate: c,
        stage: error.stage,
      };
    }
    yield {
      progress: (c + 1) / CANDIDATES,
      candidate: c,
      stage: error ? error.stage : "passed",
    };
  }
  if (!passed.length) return { ok: false, version, seed, failures, stats: t };
  const pick = stream(version, seed, "select").weighted(
    passed,
    (d) => d.quality.score,
  );
  pick.report = {
    candidates: t.candidates,
    passed: passed.map((d) => ({
      candidate: d.candidate,
      score: d.quality.score,
    })),
    failures,
    nodes: t.nodes,
  };
  fitBeasts(pick); // only for the world that is told, since trying out fights takes time
  return { ok: true, definition: pick };
}
export function generate(
  version: number,
  seed: number,
  options?: Options,
): GenerationResult {
  const it = generateSteps(version, seed, options);
  for (;;) {
    const s = it.next();
    if (s.done) return s.value;
  }
}
export const defaultPlaySeed = (version: number, seed: number) =>
  derive(version, seed, "play");
