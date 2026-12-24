// Boot, screen flow, and translation of input into commands with stable IDs.
import { GENERATOR_VERSION } from './core/version.js';
import { parseSeed } from './core/rng.js';
import { defaultPlaySeed } from './generation/generate.js';
import { requestWorld } from './worker/client.js';
import { hosted, saveFile } from './presentation/host.js';
import { start, reduce } from './simulation/session.js';
import { project } from './simulation/project.js';
import { h } from './presentation/dom.js';
import { applyTheme, clearTheme } from './presentation/theme.js';
import { paintTerrain } from './presentation/art.js';
import { unlock, cue, setVoice, setMuted } from './presentation/audio.js';
import * as view from './presentation/views.js';
import { SLOTS, writeSlot, readSlot, listSlots, toSave, parseSave, SaveError, parseShare, shareHash } from './persistence/storage.js';

const app = document.getElementById('app'), toastEl = document.getElementById('toast');
let def = null, ses = null, screen = 'title', job = null, slots = {}, storageOk = true, overlay = null, disclose = false;
let titleModel = {}, loading = {}, failure = null;
const ui = { tab: 'goal', side: false, sheet: true, trade: null, muted: false };

function toast(text) { toastEl.textContent = text; toastEl.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => toastEl.classList.remove('on'), 3200); }
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];

async function refreshSlots() { try { slots = await listSlots(); storageOk = true; } catch { storageOk = false; } }
let writing = Promise.resolve();
function autosave() {
  const save = toSave(def, ses);
  writing = writing.then(() => writeSlot('auto', save)).then(() => { storageOk = true; }).catch(() => { if (storageOk) toast('この端末に保存できない。メニューから書き出せる'); storageOk = false; });
}

// --- Starting ---
function begin(wText, pText) {
  const w = wText.trim() ? parseSeed(wText) : newSeed();
  const p = pText?.trim() ? parseSeed(pText) : null;
  if (w === null || (pText?.trim() && p === null)) { titleModel = { ...titleModel, w: wText, p: pText, error: 'シードは0から4294967295までの整数で入力してください' }; screen = 'title'; render(); return; }
  generateWorld(w, p);
}
function generateWorld(w, p) {
  job?.cancel();
  screen = 'loading'; loading = { w, progress: 0, label: '候補を組み立てている' }; overlay = null; render();
  const mine = job = requestWorld(GENERATOR_VERSION, w, (s) => { if (job !== mine) return; loading.progress = s.progress; loading.label = `候補 ${s.candidate + 1} / 8`; render(); });
  mine.promise.then((r) => {
    if (job !== mine) return; job = null;
    if (!r.ok) { failure = { w, v: r.version, failures: r.failures }; screen = 'failure'; render(); return; }
    def = r.definition; ses = start(def, p ?? defaultPlaySeed(GENERATOR_VERSION, w)); enter(); autosave();
  }).catch((e) => { if (job !== mine) return; job = null; failure = { w, v: GENERATOR_VERSION, failures: [{ stage: 'crash', reason: e.message.split('\n')[0] }] }; screen = 'failure'; render(); });
}
function enter() {
  screen = 'game'; overlay = null; disclose = false; Object.assign(ui, { tab: 'goal', side: false, sheet: true, trade: null });
  applyTheme(def.visual); setVoice(def.audio);
  if (!hosted()) try { history.replaceState(null, '', shareHash({ v: def.version, w: def.worldSeed, p: ses.playSeed })); } catch { /* embedded pages may refuse */ }
  document.title = `${def.title}　${def.subtitle}`;
  render();
}
function toTitle() { job?.cancel(); job = null; clearTheme(); def = ses = null; screen = 'title'; overlay = null; titleModel = {}; document.title = '星霜異聞録'; refreshSlots().then(render); }

// --- Commands ---
const SAVE_AFTER = ['act', 'move', 'choose', 'offer', 'respond', 'encounter', 'claim', 'retreat', 'finalize', 'withdraw', 'close'];
function send(cmd) {
  const before = ses, r = reduce(def, ses, cmd);
  if (r.error) { toast(r.error); cue('error'); render(); return false; }
  ses = r.session; ui.trade = null;
  if (cmd.type === 'move') ui.sheet = true;
  cue(cmd.type === 'move' ? 'move' : ses.battle?.outcome === 'won' && !before.battle?.outcome ? 'win' : ses.battle?.outcome === 'lost' && !before.battle?.outcome ? 'lose' : cmd.type === 'play' ? 'play' : ses.battle && ses.battle.hero.hp < (before.battle?.hero.hp ?? 0) ? 'hurt' : r.changes.length ? 'change' : 'tap');
  if (SAVE_AFTER.includes(cmd.type) || (ses.pending?.type === 'prepare' && !ses.battle)) autosave();
  if (ses.notice) toast(ses.notice);
  render();
  return true;
}
const on = {
  begin, load: async (slot) => { try { const s = await readSlot(slot); if (!s) return toast('保存がない'); open(s); } catch (e) { toast(e instanceof SaveError ? e.message : '保存を読み込めない'); } },
  saves: () => showSaves(), cancel: toTitle, title: toTitle, another: () => generateWorld(newSeed(), null), menu: () => showMenu(), toast,
  tab: (k) => { if (k === null) ui.side = false; else { ui.tab = k; ui.side = true; } render(); }, sheet: () => { ui.sheet = !ui.sheet; ui.side = false; render(); },
  open: (event) => send({ type: 'open', event }), close: () => send({ type: 'close' }), trade: (id) => { ui.trade = id; render(); },
  act: (action, offer) => send({ type: 'act', action, ...(offer ? { offer } : {}) }), offer: (accept) => send({ type: 'offer', accept }), choose: (card) => send({ type: 'choose', card }),
  respond: (option) => send({ type: 'respond', option }), encounter: (action) => send({ type: 'encounter', action }), fight: () => send({ type: 'fight' }), withdraw: () => send({ type: 'withdraw' }),
  play: (card) => send({ type: 'play', card }), endTurn: () => send({ type: 'endTurn' }), claim: () => send({ type: 'claim' }), retry: () => send({ type: 'retry' }), retreat: () => send({ type: 'retreat' }),
  far: (p) => toast(p.visited ? `${p.name}へは、隣の土地を伝って行く` : `${p.name}までの道は、まだつながっていない`),
  ask: (x) => (x.warnings.length ? confirmBox(`${x.to}へ向かう`, [x.name, ...x.warnings].join('。'), '向かう', () => send({ type: 'move', route: x.route })) : send({ type: 'move', route: x.route })),
  finalize: (e) => confirmBox('結末を見届ける', `「${e.title}」。この物語をここで結ぶ。`, '見届ける', () => send({ type: 'finalize', ending: e.id })),
  disclose: () => { disclose = true; render(); },
};
function open(raw) {
  const s = parseSave(raw);
  def = s.definition; ses = s.session; enter();
  if (s.preBattle) toast('戦いの直前から再開した');
}

// --- Overlays ---
const closeOverlay = () => { overlay = null; render(); };
function confirmBox(title, text, yes, act) { overlay = () => view.modal(title, [h('p', { class: 'prose' }, text), h('div', { class: 'row' }, h('button', { class: 'primary', onclick: () => { overlay = null; act(); } }, yes), h('button', { onclick: closeOverlay }, 'やめる'))], closeOverlay); render(); }
async function copy(text) { try { await navigator.clipboard.writeText(text); toast('写し取った'); } catch { overlay = () => view.modal('コピー', [h('p', {}, '次の文字を選んで写してください。'), h('input', { type: 'text', readonly: true, value: text, onfocus: (e) => e.target.select() })], closeOverlay); render(); } }
function showMenu() {
  const link = `${location.origin}${location.pathname}${shareHash({ v: def.version, w: def.worldSeed, p: ses.playSeed })}`;
  overlay = () => view.modal('メニュー', [
    h('p', {}, `世界シード ${def.worldSeed}`, h('br'), `プレイシード ${ses.playSeed}`),
    h('div', { class: 'row' }, !hosted() && h('button', { onclick: () => copy(link) }, '共有URLをコピー'), h('button', { onclick: () => copy(`${def.worldSeed} / ${ses.playSeed}`) }, 'シードをコピー')),
    h('p', { class: 'small dim' }, `${hosted() ? 'ここでは共有URLを使えない。シード' : '共有URL'}が渡すのは始まりの条件だけ。途中の進み具合は、保存から書き出したファイルで渡せる。`),
    h('div', { class: 'list' }, h('button', { onclick: showSaves }, '保存と読込'),
      h('button', { onclick: () => confirmBox('同じ条件で始め直す', '今の進行は自動保存から消える。', '始め直す', () => { ses = start(def, ses.playSeed); enter(); autosave(); }) }, '同じ条件で始め直す'),
      h('button', { onclick: () => confirmBox('同じ世界で運だけ変える', '今の進行は自動保存から消える。', '始め直す', () => { ses = start(def, newSeed()); enter(); autosave(); }) }, '同じ世界で、プレイシードだけ変える'),
      h('button', { onclick: () => confirmBox('別の世界へ', 'プレイシードを保ち、世界シードだけを変える。今の進行は自動保存から消える。', '生成する', () => generateWorld(newSeed(), ses.playSeed)) }, '世界シードだけ変える'),
      h('button', { 'aria-pressed': String(ui.muted), onclick: () => { ui.muted = !ui.muted; setMuted(ui.muted); render(); } }, ui.muted ? '音を出す' : '音を消す'),
      h('button', { onclick: openLaboratory }, '検査室を開く（物語の秘密が見える）'), h('button', { onclick: toTitle }, 'タイトルへ')),
  ], closeOverlay);
  render();
}
async function showSaves() {
  await refreshSlots();
  const label = { auto: '自動保存', slot1: '保存1', slot2: '保存2', slot3: '保存3' };
  overlay = () => view.modal('保存と読込', [
    !storageOk && h('p', { class: 'warn' }, 'この環境では端末に保存できない。ファイルへの書き出しを使ってほしい。'),
    ses?.battle && h('p', { class: 'small' }, '戦闘中の保存と書き出しは、戦いが始まる直前の状態になる。'),
    h('div', {}, SLOTS.map((k) => h('div', { class: 'slot' }, h('div', {}, h('strong', {}, label[k]), h('div', { class: 'small dim' }, slots[k] ? `${slots[k].subtitle}／移動${slots[k].moves}回${slots[k].over ? '／完結' : ''}` : '空き')), k !== 'auto' && ses && h('button', { disabled: !storageOk, onclick: async () => { try { await writeSlot(k, toSave(def, ses)); toast('保存した'); } catch { storageOk = false; toast('保存できなかった。書き出しを使ってほしい'); } showSaves(); } }, '保存'), slots[k] && h('button', { onclick: () => on.load(k) }, '読込')))),
    h('div', { class: 'row' }, ses && h('button', { onclick: exportFile }, 'ファイルに書き出す'), h('label', { class: 'grow' }, h('span', { class: 'small' }, 'ファイルから読み込む'), h('input', { type: 'file', accept: 'application/json,.json', onchange: importFile }))),
  ], closeOverlay);
  render();
}
async function exportFile() {
  const ok = await saveFile(`seisou-${def.worldSeed}-${ses.playSeed}.json`, JSON.stringify(toSave(def, ses)));
  if (!ok) toast('書き出せなかった');
}
async function openLaboratory() {
  await writing;
  if (!hosted()) { window.open('debug.html', '_blank', 'noopener'); return; }
  const { openLab } = await import('./debug/debug.js'); // the frame cannot open another tab
  overlay = null; screen = 'lab'; openLab(() => { screen = 'game'; render(); });
}
async function importFile(e) {
  const f = e.target.files[0]; if (!f) return;
  if (f.size > 20e6) { toast('ファイルが大きすぎる'); return; }
  try { open(await f.text()); autosave(); } catch (x) { toast(x instanceof SaveError ? x.message : '読み込めないファイル'); }
}

// --- Rendering ---
function render() {
  const focus = document.activeElement?.closest?.('.pane') ? app.querySelector('.pane')?.scrollTop : null;
  const hand = app.querySelector('.hand')?.scrollLeft, sheet = app.querySelector('.sheet')?.scrollTop, boxTop = ui.trade ? app.querySelector('.dialog')?.scrollTop : 0;
  let node;
  if (screen === 'title') node = view.titleView({ ...titleModel, canResume: Boolean(slots.auto) }, on);
  else if (screen === 'loading') node = view.loadingView(loading, on);
  else if (screen === 'failure') node = view.failureView(failure, on);
  else {
    const vm = project(ses, def, { disclose });
    node = vm.mode === 'battle' ? view.battleView(vm, on) : vm.mode === 'epilogue' ? view.epilogueView(vm, on) : view.fieldView(vm, ui, on);
    const d = vm.mode === 'field' ? view.dialog(vm, ui, on) : null;
    app.replaceChildren(node, ...(d ? [d] : []), ...(overlay ? [overlay()] : []));
    const canvas = app.querySelector('canvas');
    if (canvas) paintTerrain(canvas, vm.map, def.visual, view.mapFrame(vm.map, ui.sheet));
    if (focus) app.querySelector('.pane').scrollTop = focus;
    if (hand && app.querySelector('.hand')) app.querySelector('.hand').scrollLeft = hand;
    if (sheet && app.querySelector('.sheet')) app.querySelector('.sheet').scrollTop = sheet;
    if (boxTop && app.querySelector('.dialog')) app.querySelector('.dialog').scrollTop = boxTop;
    const boxes = app.querySelectorAll('.dialog'); if (boxes.length) { const b = boxes[boxes.length - 1]; b.tabIndex = -1; b.focus({ preventScroll: true }); }
    return;
  }
  app.replaceChildren(node, ...(overlay ? [overlay()] : []));
}
let lastWidth = globalThis.innerWidth; // a phone keyboard changes only the height and must not disturb typing
addEventListener('resize', () => { if (innerWidth === lastWidth) return; lastWidth = innerWidth; if (screen === 'game') render(); });
addEventListener('pointerdown', unlock, { passive: true }); addEventListener('keydown', (e) => { unlock(); if (e.key === 'Escape' && overlay) closeOverlay(); });

(async () => {
  const shared = parseShare(location.hash);
  await refreshSlots();
  if (shared) {
    const old = shared.v !== null && Number(shared.v) !== GENERATOR_VERSION;
    titleModel = { w: shared.w, p: shared.p ?? '', warning: old ? `この共有URLは第${shared.v}版のもの。今は第${GENERATOR_VERSION}版なので、同じ世界になるとは限らない。このまま現行版で新しく生成できる。` : null, error: parseSeed(shared.w) === null ? '共有URLのシードが正しくない' : null };
  }
  render();
})();
