// Laboratory page. Works on a copy; the player's saves are only read.
import { h } from '../presentation/dom.js';
import { readSlot, parseSave, parseShare } from '../persistence/storage.js';
import { GENERATOR_VERSION } from '../core/version.js';
import { parseSeed } from '../core/rng.js';
import { requestWorld } from '../worker/client.js';
import { defaultPlaySeed } from '../generation/generate.js';
import { start } from '../simulation/session.js';
import { saveFile } from '../presentation/host.js';
import { inspect, editProperty, editRelation, worldDump } from './inspect.js';

const app = document.getElementById('app');
let def = null, ses = null, tab = '概要', fired = [], message = '', back = null;
const TABS = ['概要', '実体', '関係', '人物', '過去と秘密', '行動', '結末', '履歴'];
// Every ID in a value becomes a link to its row.
function linked(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value) ?? '';
  return h('code', {}, text.split(/\b((?:pl|rt|pe|fa|fc|so|it|of|ph|nf|cr|og|hs|va|lw|en|ch)\d+)\b/).map((s, i) => (i % 2 ? h('a', { href: `#${s}`, title: ses.S.ents[s]?.name ?? '', onclick: (e) => { e.preventDefault(); jump(s); } }, ses.S.ents[s]?.name ? `${s}(${ses.S.ents[s].name})` : s) : s)));
}
function jump(id) {
  const p = id.slice(0, 2);
  tab = p === 'va' ? '人物' : p === 'hs' ? '過去と秘密' : p === 'en' ? '結末' : p === 'ch' ? '履歴' : p === 'lw' ? '概要' : '実体';
  render(); document.getElementById(id)?.scrollIntoView({ block: 'center' });
}
const table = (head, rows) => h('div', { class: 'scroll' }, h('table', {}, h('tr', {}, head.map((x) => h('th', {}, x))), rows.map((r) => h('tr', { id: r.id }, r.cells.map((c) => h('td', {}, c instanceof Node || (Array.isArray(c) && c.every((x) => x instanceof Node)) ? c : linked(c)))))));
function apply(fn) { try { const r = fn(); ses = r.session; fired = r.fired; message = `再評価で${fired.length}件の変化が続いた`; } catch (e) { message = e.message; } render(); }
function editor(e) {
  return Object.entries(e.props).map(([k, v]) => h('div', {}, `${k}: `, typeof v === 'boolean' ? h('button', { onclick: () => apply(() => editProperty(def, ses, e.id, k, !v)) }, String(v)) : typeof v === 'number' ? h('input', { type: 'number', value: v, 'aria-label': k, onchange: (x) => apply(() => editProperty(def, ses, e.id, k, Number(x.target.value))) }) : linked(v)));
}
const save = async (name, text) => { if (!(await saveFile(name, text))) { message = '書き出せなかった'; render(); } };
function render() {
  if (!def) { app.replaceChildren(h('main', { class: 'lab' }, h('h1', {}, '検査室'), back && h('button', { onclick: back }, 'ゲームへ戻る'), h('p', {}, message || '読み込んでいる'), h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); make(e.target.w.value); } }, h('input', { type: 'text', name: 'w', 'aria-label': '世界シード', placeholder: '世界シード' }), h('button', {}, '生成して調べる')))); return; }
  const x = inspect(def, ses);
  const body = {
    概要: () => [table(['項目', '値'], Object.entries({ シード: x.seeds, 生成パラメータ: x.params, 枠組み: x.frame, 評価: x.quality, 候補と棄却理由: x.report, 不採用の記録: x.notes, 初手の事故率: x.accident, 設定の作用先: x.influences }).map(([k, v]) => ({ cells: [h('strong', {}, k), v] }))), table(['法則', '内容'], x.laws.map((l) => ({ id: l.id, cells: [l.id, l] })))],
    実体: () => table(['ID', '名前・種別', '属性（編集可）', '依存と判定', '由来'], x.entities.filter((e) => e.kind !== 'event').map((e) => ({ id: e.id, cells: [e.id, h('span', {}, `${e.name ?? ''}／${e.kind}`), editor(e), e.dependsOn ?? '', e.origin ?? ''] }))),
    関係: () => [h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); const v = e.target.r.value; apply(() => editRelation(def, ses, v, true)); } }, h('input', { type: 'text', name: 'r', placeholder: 'type:from>to', 'aria-label': '追加する関係' }), h('button', {}, '関係を足す')), table(['関係', '値', ''], x.relations.map((r) => ({ cells: [r.id, r.value ?? '', h('button', { onclick: () => apply(() => editRelation(def, ses, r.id, false)) }, '消す')] })))],
    人物: () => table(['人物', '効用と気質', '価値', '次に採る行動'], x.people.map((p) => ({ cells: [p.id, { utility: p.utility, drives: p.drives }, p.values.map((v) => h('div', { id: v.id }, linked(v))), p.next ?? 'なし'] }))),
    過去と秘密: () => [table(['ID', '過去の変化'], x.past.map((p) => ({ id: p.id, cells: [p.id, p] }))), table(['未公開の情報', '内容'], x.hidden.map((p) => ({ id: p.id, cells: [p.id, p] })))],
    行動: () => table(['施設', '手段', '出ない理由'], x.blockedActions.map((a) => ({ cells: [a.facility, a, a.why ?? '現在地で提示できる'] }))),
    結末: () => table(['ID', '条件と判定', '発見・由来・喪失', '想定手順'], x.endings.map((e) => ({ id: e.id, cells: [`${e.id} ${e.type}`, { condition: e.condition, ok: e.ok, misses: e.misses, reads: e.reads }, { discovered: e.discovered, discoverWhen: e.discoverWhen, bornFrom: e.bornFrom, impossible: e.impossible }, e.plans ?? ''] }))),
    履歴: () => [table(['直近の連鎖', '前', '後'], fired.map((f) => ({ cells: [f.key, f.before ?? '', f.after ?? ''] }))), table(['ID', '変化'], x.history.map((c) => ({ id: c.id, cells: [c.id, c] })))],
  }[tab]();
  app.replaceChildren(h('main', { class: 'lab' }, h('h1', {}, '検査室'), back && h('button', { onclick: back }, 'ゲームへ戻る'), h('p', { class: 'dim' }, `「${def.subtitle}」の複製。ここでの編集は保存に影響しない。${message}`),
    h('div', { class: 'picks' }, TABS.map((t) => h('button', { 'aria-pressed': String(t === tab), class: t === tab ? 'primary' : '', onclick: () => { tab = t; render(); } }, t))),
    h('div', { class: 'row' }, h('button', { onclick: () => save(`world-${def.worldSeed}.json`, worldDump(def, ses)) }, '世界の全JSONを書き出す'), h('button', { onclick: () => save(`commands-${def.worldSeed}-${ses.playSeed}.json`, JSON.stringify({ version: def.version, worldSeed: def.worldSeed, playSeed: ses.playSeed, commands: ses.commands })) }, '操作列を書き出す')), ...[body].flat()));
}
async function make(text, play = null) {
  const w = parseSeed(text); if (w === null) { message = 'シードが正しくない'; render(); return; }
  message = '生成している'; render();
  const r = await requestWorld(GENERATOR_VERSION, w, () => {}).promise;
  if (!r.ok) { message = JSON.stringify(r.failures); render(); return; }
  def = r.definition; ses = start(def, play ?? defaultPlaySeed(GENERATOR_VERSION, w)); message = ''; render();
}
async function loadAuto() {
  try { const v = await readSlot('auto'); if (v) { const p = parseSave(v); def = p.definition; ses = p.session; } else message = '自動保存がない'; } catch { message = '自動保存を読めない'; }
  render();
}
// Opens inside the game page, where a second tab is not available.
export function openLab(onBack) {
  if (!document.querySelector('link[href="styles/debug.css"]')) document.head.append(h('link', { rel: 'stylesheet', href: 'styles/debug.css' }));
  back = onBack; def = ses = null; fired = []; message = ''; tab = '概要'; loadAuto();
}
if (document.documentElement.dataset.page === 'lab') {
  const s = parseShare(location.hash);
  if (s) make(s.w, s.p === null ? null : parseSeed(s.p)); else loadAuto();
}
