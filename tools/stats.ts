// Development batch check over fixed world seeds. Usage: node tools/stats.ts [from] [count] [--json]

import { availableParallelism } from "node:os";
import {
  isMainThread,
  parentPort,
  Worker,
  workerData,
} from "node:worker_threads";
import { normalize } from "../src/core/expr.ts";
import { dilemmas } from "../src/core/guilt.ts";
import { canonical, derive } from "../src/core/rng.ts";
import { GENERATOR_VERSION } from "../src/core/version.ts";
import { generate } from "../src/generation/generate.ts";
import { FORWARD } from "../src/generation/wishes.ts";
import { situations, start } from "../src/simulation/session.ts";
import type { Ending, Expr, Person, State } from "../src/types.ts";

// Replaces IDs by kind plus first-seen order, so repeated references to one object stay visible.
export function abstract(S: State, expr: Expr) {
  const names = new Map<string, string>();
  const label = (id: string) => {
    if (!names.has(id)) names.set(id, `${S.ents[id].kind}#${names.size}`);
    return names.get(id);
  };
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (typeof x === "string" && S.ents[x]) return label(x);
    if (typeof x === "number") return "n";
    if (x && typeof x === "object")
      return { kind: (x as { kind?: unknown }).kind };
    return x;
  };
  return canonical(walk(normalize(expr)));
}
type Row = ReturnType<typeof measure>;
function measure(w: number) {
  const t = performance.now(),
    g = generate(GENERATOR_VERSION, w),
    ms = Math.round(performance.now() - t);
  if (!g.ok)
    return {
      w,
      ok: false as const,
      ms,
      stages: g.failures.map((f) => f.stage),
    };
  const d = g.definition,
    S = d.initial,
    ents = Object.values(S.ents);
  const degree: Record<string, number> = {};
  for (const e of ents)
    if (e.kind === "route") {
      degree[e.a] = (degree[e.a] ?? 0) + 1;
      degree[e.b] = (degree[e.b] ?? 0) + 1;
    }
  const main = d.endings.find((e) => e.type === "own") as Ending,
    goal = main.goals[0],
    hero = S.ents[d.hero] as Person,
    folk = ents.filter(
      (e): e is Person => e.kind === "person" && e.props.alive,
    );
  return {
    w,
    ok: true as const,
    main: `${goal.kind}:${S.ents[goal.about].kind}`,
    restoring: !FORWARD.includes(goal.kind),
    mainSteps: [...main.plans]
      .sort((a, b) => a.length - b.length)[0]
      .map((s) => s.kind),
    aspirants: folk.filter((p) =>
      p.values.some((v) => ["seat", "prize", "founding"].includes(v.kind)),
    ).length,
    ailing: folk.filter((p) => p.props.ailing).length,
    infested: d.past.filter((h) => h.kind === "infest").length,
    avengers: folk.filter((p) => p.values.some((v) => v.kind === "avenge"))
      .length,
    // Beasts that are part of the past, by the reason that brought them.
    beasts: ents.flatMap((e) =>
      e.kind === "creature" && e.plight ? [e.plight] : [],
    ),
    // People missing when the story begins, by what keeps them away.
    absences: ents.flatMap((e) =>
      e.kind === "person" && e.absence ? [e.absence.why] : [],
    ),
    // Whether somebody dear to the hero is behind the main wish, or behind any of them.
    dear: dilemmas(S, d.hero).map((x) =>
      x.wish.id === goal.valueId ? "main" : "other",
    ),
    settlements: d.endings
      .filter((e) => e.type === "silence" || e.type === "amends")
      .map((e) => `${e.type}/${Math.min(...e.plans.map((p) => p.length))}`),
    searches: hero.values.some((v) => v.kind === "reunion"),
    confined: Object.values(S.rels).filter((r) => r.type === "confinedIn")
      .length,
    ms,
    nodes: d.report.nodes,
    passed: d.report.passed.length,
    score: d.quality.score,
    parts: d.quality.parts,
    stages: d.report.failures.map((f) => f.stage),
    medium: d.frame.medium.id,
    principles: d.frame.principles.map((p) => p.id),
    collisions: d.nameStats.collisions,
    endings: d.endings.map((e) => abstract(S, e.condition)),
    causes: d.past
      .filter((h) => h.valueId)
      .map((h) => `${h.kind}/${h.reason.type}`),
    planLength: Math.min(
      ...d.endings
        .filter((e) => e.type === "own")
        .flatMap((e) => e.plans.map((p) => p.length)),
    ),
    graph: ents
      .flatMap((e) =>
        e.kind === "facility" && e.req ? [abstract(S, e.req)] : [],
      )
      .sort()
      .join("|"),
    map: Object.values(degree)
      .sort((a, b) => b - a)
      .join(","),
    actions: [
      ...new Set(
        situations(start(d, 0), d).flatMap((e) =>
          e.actions.map((a) => `${a.kind}/${a.means?.type}`),
        ),
      ),
    ]
      .sort()
      .join(","),
    statuses: d.statuses.map((s) => s.effect).join(","),
    laws: d.laws.map((l) => `${l.trigger}/${l.effect}`),
  };
}

export function summarize(list: Row[]) {
  const ok = list.filter((r) => r.ok);
  const tally = (l: string[]) => {
    const count: Record<string, number> = {};
    for (const x of l) count[x] = (count[x] ?? 0) + 1;
    return Object.fromEntries(
      Object.entries(count).sort((a, b) => b[1] - a[1]),
    );
  };
  const repeat = (l: string[]) =>
      Math.round((1 - new Set(l).size / Math.max(1, l.length)) * 1000) / 1000,
    sorted = [...list.map((r) => r.ms)].sort((a, b) => a - b),
    mean = (l: number[]) =>
      Math.round((l.reduce((a, b) => a + b, 0) / Math.max(1, l.length)) * 100) /
      100;
  return {
    seeds: list.length,
    generated: ok.length,
    failedSeeds: list.filter((r) => !r.ok).map((r) => r.w),
    ms: {
      median: sorted[sorted.length >> 1],
      p95: sorted[Math.floor(sorted.length * 0.95)],
      max: sorted.at(-1),
    },
    meanNodes: mean(ok.map((r) => r.nodes)),
    meanPassed: mean(ok.map((r) => r.passed)),
    meanScore: mean(ok.map((r) => r.score)),
    meanPlanLength: mean(ok.map((r) => r.planLength)),
    meanCollisions: mean(ok.map((r) => r.collisions)),
    meanAspirants: mean(ok.map((r) => r.aspirants)),
    meanAiling: mean(ok.map((r) => r.ailing)),
    meanConfined: mean(ok.map((r) => r.confined)),
    beastWorlds: ok.filter((r) => r.beasts.length).length,
    infestedWorlds: ok.filter((r) => r.infested).length,
    vengeanceWorlds: ok.filter((r) => r.avengers).length,
    missingWorlds: ok.filter((r) => r.absences.length).length,
    dearCulprits: tally(ok.flatMap((r) => [...new Set(r.dear)])),
    dearMainGoals: tally(
      ok.filter((r) => r.dear.includes("main")).map((r) => r.main),
    ),
    settlements: tally(ok.flatMap((r) => r.settlements)),
    // Worlds with one ending only, and those where a single step fulfils it.
    singleEndings: ok.filter((r) => r.endings.length === 1).length,
    singleShort: ok.filter((r) => r.endings.length === 1 && r.planLength < 2)
      .length,
    searchingHeroes: ok.filter((r) => r.searches).length,
    absences: tally(ok.flatMap((r) => r.absences)),
    beastPlights: tally(ok.flatMap((r) => r.beasts)),
    restoringShare: mean(ok.map((r) => Number(r.restoring))),
    mainGoals: tally(ok.map((r) => r.main)),
    // How many steps the shortest way to the main goal takes, for each kind of goal.
    mainLengths: Object.fromEntries(
      [...new Set(ok.map((r) => r.main))].map((k) => [
        k,
        tally(
          ok.filter((r) => r.main === k).map((r) => `${r.mainSteps.length}`),
        ),
      ]),
    ),
    mainSteps: tally(ok.flatMap((r) => r.mainSteps)),
    failureStages: tally(list.flatMap((r) => r.stages)),
    media: tally(ok.map((r) => r.medium)),
    principles: tally(ok.flatMap((r) => r.principles)),
    causes: tally(ok.flatMap((r) => r.causes)),
    laws: tally(ok.flatMap((r) => r.laws)),
    repetition: {
      endingFormulas: repeat(ok.flatMap((r) => r.endings)),
      endingSets: repeat(ok.map((r) => [...r.endings].sort().join("|"))),
      dependencyGraphs: repeat(ok.map((r) => r.graph)),
      causeSets: repeat(ok.map((r) => [...r.causes].sort().join("|"))),
      maps: repeat(ok.map((r) => r.map)),
      openingActions: repeat(ok.map((r) => r.actions)),
      statuses: repeat(ok.map((r) => r.statuses)),
    },
    fingerprint: derive(canonical(ok.map((r) => [r.w, r.endings, r.graph]))),
  };
}

if (!isMainThread) {
  for (const w of workerData as number[]) parentPort?.postMessage(measure(w));
} else {
  const first = Number(process.argv[2] ?? 0),
    count = Number(process.argv[3] ?? 100),
    threads = Math.max(1, Math.min(count, availableParallelism() - 1));
  const rows: Row[] = [];
  await Promise.all(
    Array.from(
      { length: threads },
      (_, i) =>
        new Promise<unknown>((done, fail) => {
          const seeds = Array.from(
            { length: count },
            (_x, k) => first + k,
          ).filter((_x, k) => k % threads === i);
          new Worker(new URL(import.meta.url), { workerData: seeds })
            .on("message", (r) => rows.push(r))
            .on("error", fail)
            .on("exit", done);
        }),
    ),
  );
  rows.sort((a, b) => a.w - b.w);
  console.log(
    JSON.stringify(
      process.argv.includes("--json") ? rows : summarize(rows),
      null,
      1,
    ),
  );
}
