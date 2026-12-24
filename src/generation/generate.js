// Entry point of world generation: up to eight independent candidates, fixed thresholds, explicit failure.
import { Builder, GenerationFailure } from './builder.js';
import { makeFrame } from './frame.js';
import { buildPlaces, buildFunctions, buildPeople } from './structure.js';
import { buildProblems } from './conflict.js';
import { chooseHero, addBypass, ensureEndings, deepen, addGrowth, placeKnowledge, addCreatures, calmStart } from './solution.js';
import { nameWorld, layout, look } from './dress.js';
import { validateWorld, scoreWorld, MINIMUM } from './quality.js';
import { makeCards, makeStatuses, combatScale } from '../combat/cards.js';
import { cloneState, OpError, ofKind, placeOf, findPath, one } from '../core/state.js';
import { situations } from '../simulation/actions.js';
import { start } from '../simulation/session.js';
import { stream, derive } from '../core/rng.js';
import { solve, newBudget } from '../core/regress.js';
import { siteOf } from '../core/writers.js';
import { or } from '../core/expr.js';
import { endingText } from '../language/describe.js';

export const CANDIDATES = 8;
const REPAIRS = 3;

function discovery(b) { // endings come into view through what the hero learns, never through a script
  const S = b.S, infos = ofKind(S, 'info');
  for (const e of b.def.endings) {
    const h = b.def.past.find((x) => x.id === e.cause);
    const find = (fact) => infos.find((i) => h && S.ents[i].change === h.id && S.ents[i].fact === fact);
    const keys = (e.type === 'own' || e.type === 'whole' || e.type === 'truth' ? [find('cause')] : [find('motive')]).filter(Boolean);
    const any = keys.length ? keys : infos.filter((i) => S.ents[i].fact === 'means');
    e.discoverWhen = or(...any.map((i) => ['known', i]));
  }
}
export function buildCandidate(version, seed, candidate, attempt = 0) {
  const b = new Builder(version, seed, candidate, attempt);
  Object.assign(b.def, { version, worldSeed: seed, candidate, attempt });
  makeFrame(b); buildPlaces(b); buildFunctions(b); buildPeople(b);
  buildProblems(b);
  chooseHero(b); addBypass(b); ensureEndings(b); deepen(b); addGrowth(b); placeKnowledge(b); addCreatures(b); calmStart(b);
  discovery(b);
  nameWorld(b); layout(b); look(b);
  b.def.scale = combatScale(b.rng('scale'));
  b.def.statuses = makeStatuses(b.rng('status'), b.def.frame, b.def.scale);
  makeCards((id) => b.rng('card', id), b);
  b.def.endings.forEach((e) => { e.title = endingText(b.S, b.def, e); });
  b.settle();
  openingPlace(b);
  b.def.initial = cloneState(b.S);
  validateWorld(b.def);
  b.def.quality = scoreWorld(b.def);
  b.def.notes = b.notes;
  b.def.title = '星霜異聞録';
  b.def.subtitle = subtitle(b);
  return b.def;
}
// The story opens where, within the hero's reach, the matter at hand is most visible.
function openingPlace(b) {
  const S = b.S, hero = b.def.hero, home = placeOf(S, hero);
  // People, items and roads were added since the endings were planned, so every plan is searched again.
  const budget = newBudget();
  b.def.endings = b.def.endings.filter((e) => {
    const res = solve(S, b.def, e.condition, budget);
    e.plans = res.plans.map((p) => p.map(({ kind, target, who, via }) => ({ kind, target, who, via })));
    return res.ok;
  });
  b.def.searchNodes += budget.used;
  const main = b.def.endings.find((e) => e.type === 'own');
  if (!main) throw new GenerationFailure('recheck', 'later additions broke the way to the main ending');
  const siteOfStep = (s) => [s.target, s.who ?? s.via].filter((id) => S.ents[id] && one(S, 'ownedBy', id) !== hero && id !== hero).map((id) => siteOf(S, id));
  const local = (p) => b.def.endings.some((e) => e.plans.some((plan) => plan.flatMap(siteOfStep).every((x) => x === p)));
  const shortest = [...main.plans].sort((x, y) => x.length - y.length)[0];
  const spots = shortest.flatMap(siteOfStep);
  const scored = ofKind(S, 'place').filter((p) => { const x = findPath(S, home, p); return x && !x.blocked.length && x.routes.length <= 3 && !local(p); }).map((p) => {
    b.apply({ op: 'move', type: 'at', from: hero, to: p });
    b.def.initial = S;
    const events = situations(start(b.def, 0), b.def);
    const usable = events.flatMap((e) => e.actions).filter((a) => !a.disabled).length;
    return { p, s: (events.length >= 2 && usable >= 3 ? 1000 : 0) + (events[0]?.score ?? 0) - spots.filter((x) => x === p).length * 70 + usable * 2 + (p === home ? 5 : 0) };
  }).sort((a, z) => z.s - a.s || (a.p < z.p ? -1 : 1));
  if (!scored.length) throw new GenerationFailure('opening', 'an ending could be reached without a journey');
  b.apply({ op: 'move', type: 'at', from: hero, to: scored[0].p });
}
function subtitle(b) { // only publicly visible trouble may appear in the subtitle
  const S = b.S, v = S.ents[b.def.hero].values.filter((x) => S.ents[x.about]).sort((x, y) => y.importance - x.importance)[0];
  const x = ofKind(S, 'phenomenon').find((p) => S.ents[p].props.strength > 0);
  const a = S.ents[v?.about]?.name ?? S.ents[S.ents[b.def.hero].home].name;
  return x && !a.includes(S.ents[x].name) ? `${a}と${S.ents[x].name}` : `${a}をめぐる記`;
}

// Generator form lets the caller slice the work without affecting the result.
export function* generateSteps(version, seed, options = {}) {
  const t = { candidates: 0, nodes: 0 }, failures = [], passed = [];
  const limit = options.minimum ?? MINIMUM;
  for (let c = 0; c < CANDIDATES; c++) {
    t.candidates++;
    let error = null;
    for (let a = 0; a <= REPAIRS; a++) {
      try {
        const def = buildCandidate(version, seed, c, a);
        t.nodes += def.searchNodes;
        if (def.quality.score < limit) { error = { stage: 'quality', reason: `score ${def.quality.score.toFixed(3)} below ${limit}` }; } else { passed.push(def); error = null; }
      } catch (e) {
        if (!(e instanceof GenerationFailure) && !(e instanceof OpError)) throw e;
        error = { stage: e.stage ?? 'consistency', reason: e.reason ?? e.message };
      }
      if (!error) break;
      failures.push({ candidate: c, attempt: a, ...error });
      yield { progress: (c + (a + 1) / (REPAIRS + 1)) / CANDIDATES, candidate: c, stage: error.stage };
    }
    yield { progress: (c + 1) / CANDIDATES, candidate: c, stage: error ? error.stage : 'passed' };
  }
  if (!passed.length) return { ok: false, version, seed, failures, stats: t };
  const pick = stream(version, seed, 'select').weighted(passed, (d) => d.quality.score);
  pick.report = { candidates: t.candidates, passed: passed.map((d) => ({ candidate: d.candidate, score: d.quality.score })), failures, nodes: t.nodes };
  return { ok: true, definition: pick };
}
export function generate(version, seed, options) {
  const it = generateSteps(version, seed, options);
  for (;;) { const s = it.next(); if (s.done) return s.value; }
}
export const defaultPlaySeed = (version, seed) => derive(version, seed, 'play');
