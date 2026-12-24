// Development batch check over fixed world seeds. Usage: node tools/stats.mjs [from] [count] [--json]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { generate } from '../src/generation/generate.js';
import { normalize } from '../src/core/expr.js';
import { canonical, derive } from '../src/core/rng.js';
import { start, situations } from '../src/simulation/session.js';

// Replaces IDs by kind plus first-seen order, so repeated references to one object stay visible.
export function abstract(S, expr) {
  const names = new Map();
  const walk = (x) => (Array.isArray(x) ? x.map(walk) : typeof x === 'string' && S.ents[x] ? (names.has(x) || names.set(x, `${S.ents[x].kind}#${names.size}`), names.get(x)) : typeof x === 'number' ? 'n' : x && typeof x === 'object' ? { kind: x.kind } : x);
  return canonical(walk(normalize(expr)));
}
function measure(w) {
  const t = performance.now(), g = generate(1, w), ms = Math.round(performance.now() - t);
  if (!g.ok) return { w, ok: false, ms, stages: g.failures.map((f) => f.stage) };
  const d = g.definition, S = d.initial, ents = Object.values(S.ents);
  const degree = {}; for (const e of ents) if (e.kind === 'route') { degree[e.a] = (degree[e.a] ?? 0) + 1; degree[e.b] = (degree[e.b] ?? 0) + 1; }
  return {
    w, ok: true, ms, nodes: d.report.nodes, passed: d.report.passed.length, score: d.quality.score, parts: d.quality.parts, stages: d.report.failures.map((f) => f.stage), medium: d.frame.medium.id, principles: d.frame.principles.map((p) => p.id), collisions: d.nameStats.collisions,
    endings: d.endings.map((e) => abstract(S, e.condition)), causes: d.past.filter((h) => h.valueId).map((h) => `${h.kind}/${h.reason.type}`), planLength: Math.min(...d.endings.filter((e) => e.type === 'own').flatMap((e) => e.plans.map((p) => p.length))),
    graph: ents.filter((e) => e.req).map((e) => abstract(S, e.req)).sort().join('|'), map: Object.values(degree).sort((a, b) => b - a).join(','), actions: [...new Set(situations(start(d, 0), d).flatMap((e) => e.actions.map((a) => `${a.kind}/${a.means?.type}`)))].sort().join(','), statuses: d.statuses.map((s) => s.effect).join(','), laws: d.laws.map((l) => `${l.trigger}/${l.effect}`),
  };
}

export function summarize(list) {
  const ok = list.filter((r) => r.ok), tally = (l) => Object.fromEntries(Object.entries(l.reduce((m, x) => ({ ...m, [x]: (m[x] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]));
  const repeat = (l) => Math.round((1 - new Set(l).size / Math.max(1, l.length)) * 1000) / 1000, sorted = [...list.map((r) => r.ms)].sort((a, b) => a - b), mean = (l) => Math.round(l.reduce((a, b) => a + b, 0) / Math.max(1, l.length) * 100) / 100;
  return {
    seeds: list.length, generated: ok.length, failedSeeds: list.filter((r) => !r.ok).map((r) => r.w), ms: { median: sorted[sorted.length >> 1], p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted.at(-1) }, meanNodes: mean(ok.map((r) => r.nodes)), meanPassed: mean(ok.map((r) => r.passed)), meanScore: mean(ok.map((r) => r.score)), meanPlanLength: mean(ok.map((r) => r.planLength)), meanCollisions: mean(ok.map((r) => r.collisions)),
    failureStages: tally(list.flatMap((r) => r.stages)), media: tally(ok.map((r) => r.medium)), principles: tally(ok.flatMap((r) => r.principles)), causes: tally(ok.flatMap((r) => r.causes)), laws: tally(ok.flatMap((r) => r.laws)),
    repetition: { endingFormulas: repeat(ok.flatMap((r) => r.endings)), endingSets: repeat(ok.map((r) => [...r.endings].sort().join('|'))), dependencyGraphs: repeat(ok.map((r) => r.graph)), causeSets: repeat(ok.map((r) => [...r.causes].sort().join('|'))), maps: repeat(ok.map((r) => r.map)), openingActions: repeat(ok.map((r) => r.actions)), statuses: repeat(ok.map((r) => r.statuses)) },
    fingerprint: derive(canonical(ok.map((r) => [r.w, r.endings, r.graph]))),
  };
}

if (!isMainThread) { for (const w of workerData) parentPort.postMessage(measure(w)); } else {
  const first = Number(process.argv[2] ?? 0), count = Number(process.argv[3] ?? 100), threads = Math.max(1, Math.min(count, availableParallelism() - 1));
  const rows = [];
  await Promise.all(Array.from({ length: threads }, (_, i) => new Promise((done, fail) => {
    const seeds = Array.from({ length: count }, (_x, k) => first + k).filter((_x, k) => k % threads === i);
    new Worker(new URL(import.meta.url), { workerData: seeds }).on('message', (r) => rows.push(r)).on('error', fail).on('exit', done);
  })));
  rows.sort((a, b) => a.w - b.w);
  console.log(JSON.stringify(process.argv.includes('--json') ? rows : summarize(rows), null, 1));
}
