import test from 'node:test';
import assert from 'node:assert/strict';
import { world, walk, must } from './helpers.mjs';
import { start, reduce, syncDeck, situations, manualOffer } from '../src/simulation/session.js';
import { project } from '../src/simulation/project.js';
import { canonical } from '../src/core/rng.js';
import { applyOp, to, ofKind, placeOf } from '../src/core/state.js';
import { toSave, parseSave, SaveError } from '../src/persistence/storage.js';
import { preview, reduceBattle, startBattle } from '../src/combat/battle.js';
import { makeEnemy } from '../src/combat/enemies.js';
import { inspect, editProperty } from '../src/debug/inspect.js';

test('long random walks keep every invariant', () => {
  for (const w of [2, 4]) { const d = world(w); for (const k of ['a', 'b']) walk(d, start(d, 5), 140, `${w}${k}`, (ses, cmd, res) => {
    const S = res.session.S;
    for (const r of Object.values(S.rels)) assert.ok(S.ents[r.from] && S.ents[r.to]);
    for (const p of ofKind(S, 'person')) { assert.ok((S.ents[p].props.coin ?? 0) >= 0); if (!S.ents[p].props.alive) assert.equal(to(S, 'accompanies', p).length, 0); }
    for (const c of res.session.deck) if (d.cards[c.defId].kind === 'item') assert.ok(S.rels[`ownedBy:${d.cards[c.defId].sourceId}>${d.hero}`]);
    if (cmd.type === 'act') assert.ok(!res.error, 'an enabled choice can always be carried out');
    if (cmd.type === 'move' && !res.error) assert.ok(res.changes.length === 0, 'travel itself changes nothing');
    const acts = {}; for (const c of res.changes) if (c.actor !== d.hero && !['part', 'thanks', 'give'].includes(c.kind)) { const q = `${c.intervention}|${c.actor}`; acts[q] = (acts[q] ?? 0) + 1; assert.equal(acts[q], 1, 'one voluntary act per person'); }
  }); }
});
test('the story opens on an event that states the reason to move', () => { for (const w of [2, 4]) { const d = world(w), p = project(start(d, 1), d).pending; assert.equal(p.type, 'event'); assert.match(p.intro, /手立て/); assert.ok(p.actions.length); } });
test('one world, two choices, two futures', () => {
  for (const w of [2, 4]) {
    const d = world(w), futures = new Set();
    for (const k of ['p', 'q', 'r', 's']) { const s = walk(d, start(d, 1), 180, k); futures.add(canonical(s.endings.map((e) => [e.title ?? e.id, e.satisfied, e.lost]))); }
    assert.ok(futures.size > 1, `world ${w}`);
  }
});
test('keys stay out of the deck; owned arts work before being drawn and vanish with their only source', () => {
  const d = world(4), s = start(d, 1); applyOp(s.S, { op: 'create', entity: { id: 'it99', kind: 'item', role: 'key', name: '鍵', tags: ['key'], worth: 1, props: {} } }, []);
  const n = s.deck.length; applyOp(s.S, { op: 'link', type: 'ownedBy', from: 'it99', to: d.hero }, []); syncDeck(s, d); assert.equal(s.deck.length, n);
  const art = d.initial.ents[d.hero].arts[0], has = () => s.S.ents[d.hero].caps.some((c) => c.op === art); assert.ok(has());
  const copy = { ...s.deck.find((c) => c.defId === `cd:art:${art}`), id: 'ci-x' }; s.deck.push(copy); s.deck = s.deck.filter((c) => c.defId !== copy.defId || c.id === 'ci-x'); syncDeck(s, d); assert.ok(has(), 'another copy keeps the ability');
  s.deck = s.deck.filter((c) => c.id !== 'ci-x'); syncDeck(s, d); assert.ok(!has());
});
const foeOf = (d) => makeEnemy(d, d.initial, ofKind(d.initial, 'person').find((p) => p !== d.hero && d.initial.ents[p].props.alive));
test('forecast equals the resolved enemy turn and follows each card', () => {
  const d = world(2); let b = startBattle(d, start(d, 1).deck, foeOf(d), 'bt1', { v: 1, w: 2, p: 1 }), checked = 0;
  for (let i = 0; i < 60 && !b.outcome; i++) {
    const id = b.hand.find((c) => reduceBattle(d, b, { type: 'play', card: c }) !== b);
    if (id && i % 3) { b = reduceBattle(d, b, { type: 'play', card: id }); continue; }
    const p = preview(d, b), before = b.hero.hp, next = reduceBattle(d, b, { type: 'endTurn' }); if (next.outcome) { assert.equal(p.lethal, next.outcome === 'lost'); } else if (!d.cards[b.cards[b.passives[0]]?.defId] && !next.hero.statuses.st0) { assert.equal(before - next.hero.hp, p.hpLoss); checked++; } b = next;
  }
  assert.ok(checked > 0);
});
function toBattle(d, k) { let hit = null; for (let i = 0; i < 6 && !hit; i++) walk(d, start(d, 5), 160, `${k}${i}`, (ses, cmd) => { if (!hit && cmd.type === 'fight') hit = ses; }); return hit; }
test('retry repeats the same hand, retreat restores the moment before', () => {
  const d = world(4), pre = toBattle(d, 'fight'); assert.ok(pre, 'a fight was found');
  const a = must(d, pre, { type: 'fight' }); let mid = a; for (let i = 0; i < 2 && !mid.battle.outcome; i++) mid = must(d, mid, { type: 'endTurn' });
  if (mid.battle.outcome !== 'won') { const again = must(d, mid, { type: 'retry' }); assert.deepEqual(again.battle.hand, a.battle.hand); assert.deepEqual(again.battle.draw, a.battle.draw); const back = must(d, mid, { type: 'retreat' }); assert.equal(back.battle, null); assert.equal(canonical(back.S), canonical(pre.S)); }
  const r = parseSave(JSON.stringify(toSave(d, mid))); assert.equal(r.session.battle, null); assert.equal(r.session.pending.type, 'prepare'); assert.deepEqual(must(d, r.session, { type: 'fight' }).battle.hand, a.battle.hand);
});
test('a pending interception survives a JSON round trip', () => {
  let hit = null, d;
  for (const w of [4, 2, 3, 8, 5]) { d = world(w); for (let i = 0; i < 6 && !hit; i++) walk(d, start(d, 5), 130, `stop${i}`, (ses, cmd) => { if (!hit && cmd.type === 'respond') hit = ses; }); if (hit) break; }
  assert.ok(hit, 'an interception was found');
  const loaded = parseSave(JSON.stringify(toSave(d, hit)));
  const x = must(d, hit, { type: 'respond', option: 'allow' }), y = must(loaded.definition, loaded.session, { type: 'respond', option: 'allow' });
  assert.equal(canonical(x.S), canonical(y.S)); assert.equal(canonical(x.history), canonical(y.history));
});
test('broken or foreign saves are refused', () => {
  const d = world(2), good = toSave(d, start(d, 1)); parseSave(JSON.stringify(good));
  const spoil = (fn) => { const v = structuredClone(good); fn(v); assert.throws(() => parseSave(JSON.stringify(v)), SaveError); };
  spoil((v) => { v.generatorVersion = 99; }); spoil((v) => { v.session.S.rels['at:x>y'] = { id: 'at:x>y', type: 'at', from: 'x', to: 'y' }; }); spoil((v) => { v.session.deck[0].defId = 'constructor'; }); spoil((v) => { v.session.endings[0].condition = ['eval', 'alert(1)']; }); spoil((v) => { v.session.pending = { type: 'choose', ops: [{ op: 'run' }] }; }); spoil((v) => { v.session.deck.push(v.session.deck[0]); });
  assert.throws(() => parseSave('{'), SaveError);
});
test('several satisfied endings wait for the player, and the chosen one is final', () => {
  const d = world(2); let s = start(d, 1);
  for (const e of s.endings) { e.discovered = true; e.condition = ['eq', ['prop', d.hero, 'alive'], ['const', true]]; e.finalAction.place = placeOf(s.S, d.hero); }
  s = must(d, s, { type: 'close' }); assert.equal(s.over, null);
  const end = must(d, s, { type: 'finalize', ending: s.endings.at(-1).id }); assert.equal(end.over.ending, s.endings.at(-1).id); assert.ok(reduce(d, end, { type: 'close' }).error);
  const v = project(end, d, { disclose: true }); assert.ok(v.epilogue.people.length && v.disclosure.past.length); assert.ok(project(end, d).disclosure === null);
});
test('manual offers use the same acceptance rule', () => { const d = world(2), s = start(d, 1), who = ofKind(s.S, 'person').find((p) => p !== d.hero), a = { consent: who, tradable: true, price: 40 }; assert.equal(manualOffer(s, d, a, { coin: 0, items: [] }).ok, false); assert.equal(manualOffer(s, d, a, { coin: -5 }).ok, false); s.S.ents[d.hero].props.coin = 60; assert.equal(manualOffer(s, d, a, { coin: 40 }).ok, true); });
test('the laboratory edits a copy and re-evaluates dependents', () => { const d = world(2), s = start(d, 1), b = canonical(s), f = ofKind(s.S, 'facility').find((x) => s.S.ents[x].props.working && !s.S.ents[x].cell) ?? ofKind(s.S, 'facility')[0]; const r = editProperty(d, s, f, 'broken', true); assert.equal(canonical(s), b); assert.equal(r.session.S.ents[f].props.working, false); const x = inspect(d, s); assert.ok(x.people.length && x.entities.every((e) => e.kind === 'event' || e.origin)); });
void situations;
