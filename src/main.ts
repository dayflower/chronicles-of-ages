// Boot, screen flow, and translation of input into commands with stable IDs.

import { parseSeed } from "./core/rng.ts";
import { GENERATOR_VERSION } from "./core/version.ts";
import { defaultPlaySeed } from "./generation/generate.ts";
import {
  keepSaves,
  type LoadedSave,
  listSlots,
  parseSave,
  parseShare,
  readSlot,
  SaveError,
  type SlotName,
  shareHash,
  toSave,
  writeSlot,
} from "./persistence/storage.ts";
import { paintTerrain } from "./presentation/art.ts";
import {
  cue,
  hushCues,
  playCues,
  setCueWorld,
  unlock,
} from "./presentation/audio.ts";
import { cuesOf, sceneOf as fightOf } from "./presentation/cues.ts";
import { h } from "./presentation/dom.ts";
import {
  canStage,
  openFight,
  stageFight,
  stopFight,
} from "./presentation/fight.ts";
import { hosted, saveFile } from "./presentation/host.ts";
import {
  type MenuTab,
  menuView,
  type SavesHandlers,
  type Slots,
  savesPane,
  slotLabel,
  slotText,
} from "./presentation/menu.ts";
import { nudge, type Place, refuse, watch } from "./presentation/motion.ts";
import { playMusic, sceneOf } from "./presentation/music.ts";
import {
  clampPan,
  enableGestures,
  type Pan,
  spreadFrame,
  viewFrame,
} from "./presentation/pan.ts";
import { reel } from "./presentation/reel.ts";
import { relationChart } from "./presentation/relations.ts";
import { loadSound, soundButton, soundPanel } from "./presentation/sound.ts";
import { strikeOf } from "./presentation/strike.ts";
import { applyTheme, clearTheme } from "./presentation/theme.ts";
import * as view from "./presentation/views.ts";
import { type MapModel, project } from "./simulation/project.ts";
import { reduce, start } from "./simulation/session.ts";
import type { Battle, Command, Definition, Session } from "./types.ts";
import { requestWorld } from "./worker/client.ts";
import { acceptUpdate, installApp, lookForUpdate } from "./worker/install.ts";
import type { ServiceStatus } from "./worker/service.ts";

const app = document.getElementById("app") as HTMLElement,
  toastEl = document.getElementById("toast") as HTMLElement;
type Screen = "title" | "loading" | "failure" | "game" | "lab";
const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0];
// The world and session being played. `def` and `ses` are set together, and every in-game handler runs only while they are.
let def: Definition,
  ses: Session,
  playing = false;
let screen: Screen = "title",
  job: ReturnType<typeof requestWorld> | null = null,
  slots: Slots = {},
  storageOk = true,
  overlay: (() => HTMLElement) | null = null,
  under: (() => HTMLElement) | null = null, // what comes back when a question on top of it is declined
  disclose = false,
  closing: HTMLElement | null = null; // the closing sequence while it runs
let titleModel: Omit<view.TitleModel, "canResume" | "sky" | "update"> = {},
  update: ServiceStatus | null = null, // a newer build, offered on the title screen
  sky = newSeed(), // stays the same until the title screen is opened again
  loading: view.LoadingModel = { w: 0, progress: 0, label: "" },
  failure: view.FailureModel = { w: 0, v: GENERATOR_VERSION, failures: [] };
const ui: view.UiState = {
  tab: "goal",
  side: false,
  sheet: true,
  trade: null,
};

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function toast(text: string) {
  // A new message in a box already open would be easy to miss.
  if (toastEl.classList.contains?.("on")) nudge(toastEl);
  toastEl.textContent = text;
  toastEl.classList.add("on");
  clearTimeout(toastTimer);
  // Long messages stay for as long as it takes to read them.
  toastTimer = setTimeout(
    () => toastEl.classList.remove("on"),
    Math.max(3200, text.length * 110),
  );
}

async function refreshSlots() {
  try {
    slots = await listSlots();
    storageOk = true;
  } catch {
    storageOk = false;
  }
}
let writing = Promise.resolve(),
  kept = false;
function autosave() {
  const save = toSave(def, ses);
  writing = writing
    .then(() => writeSlot("auto", save))
    .then(() => {
      storageOk = true;
      if (!kept) keepSaves();
      kept = true;
    })
    .catch(() => {
      if (storageOk) toast("この端末に保存できない。メニューから書き出せる");
      storageOk = false;
    });
}

// --- Starting ---
function begin(wText: string, pText: string) {
  const w = wText.trim() ? parseSeed(wText) : newSeed();
  const p = pText?.trim() ? parseSeed(pText) : null;
  if (w === null || (pText?.trim() && p === null)) {
    titleModel = {
      ...titleModel,
      w: wText,
      p: pText,
      error: "シードは0から4294967295までの整数で入力してください",
    };
    screen = "title";
    render();
    return;
  }
  if (!slots.auto) return generateWorld(w, p);
  confirmBox("新しい世界へ", losing(), "始める", () => generateWorld(w, p));
}
function generateWorld(w: number, p: number | null) {
  job?.cancel();
  screen = "loading";
  loading = { w, progress: 0, label: "候補を組み立てている" };
  overlay = null;
  render();
  const mine = requestWorld(GENERATOR_VERSION, w, (s) => {
    if (job !== mine) return;
    loading.progress = s.progress;
    loading.label = `候補 ${s.candidate + 1} / 8`;
    view.updateLoading(app, loading);
  });
  job = mine;
  const dived = view.diveEnd(app);
  mine.promise
    .then(async (r) => {
      await dived; // a world made quickly must not cut the dive short
      if (job !== mine) return;
      job = null;
      if (!r.ok) {
        failure = { w, v: r.version, failures: r.failures };
        screen = "failure";
        render();
        return;
      }
      def = r.definition;
      ses = start(def, p ?? defaultPlaySeed(GENERATOR_VERSION, w));
      enter();
      autosave();
    })
    .catch((e) => {
      if (job !== mine) return;
      job = null;
      failure = {
        w,
        v: GENERATOR_VERSION,
        failures: [{ stage: "crash", reason: e.message.split("\n")[0] }],
      };
      screen = "failure";
      render();
    });
}
function enter() {
  screen = "game";
  playing = true;
  overlay = null;
  disclose = false;
  closing = null;
  Object.assign(ui, { tab: "goal", side: false, sheet: true, trade: null });
  applyTheme(def.visual);
  setCueWorld(def);
  if (!hosted())
    try {
      history.replaceState(
        null,
        "",
        shareHash({ v: def.version, w: def.worldSeed, p: ses.playSeed }),
      );
    } catch {
      /* embedded pages may refuse */
    }
  document.title = `${def.title}　${def.subtitle}`;
  render();
}
function toTitle() {
  job?.cancel();
  job = null;
  clearTheme();
  playing = false;
  screen = "title";
  overlay = null;
  titleModel = {};
  sky = newSeed();
  document.title = "星霜異聞録";
  writing.then(refreshSlots).then(render);
  lookForUpdate();
}

// --- Commands ---
const SAVE_AFTER: Command["type"][] = [
  "act",
  "move",
  "choose",
  "offer",
  "respond",
  "encounter",
  "claim",
  "retreat",
  "finalize",
  "withdraw",
  "close",
];
function send(cmd: Command) {
  const before = ses,
    r = reduce(def, ses, cmd);
  if (r.error) {
    toast(r.error);
    cue("error");
    render();
    return false;
  }
  ses = r.session;
  ui.trade = null;
  if (cmd.type === "move") ui.sheet = true;
  // The music of the battle withdraws during the last blow, and the cue of its outcome is gone before other music starts.
  if (ses.battle?.outcome) playMusic(def, sceneOf(ses));
  else if (before.battle?.outcome) hushCues();
  playCues(cuesOf(def, before, ses, cmd, r.changes.length > 0));
  if (
    SAVE_AFTER.includes(cmd.type) ||
    (ses.pending?.type === "prepare" && !ses.battle)
  )
    autosave();
  if (ses.notice) toast(ses.notice);
  if (ses.over && !before.over) playClosing();
  else if (
    before.battle &&
    ses.battle &&
    (cmd.type === "play" || cmd.type === "endTurn") &&
    canStage()
  )
    showFight(before, before.battle, ses.battle, cmd);
  else {
    render();
    if (ses.battle && (!before.battle || cmd.type === "retry") && canStage()) {
      const vm = project(ses, def);
      if (vm.mode === "battle") openFight(app, vm.battle);
    }
  }
  return true;
}
function showFight(old: Session, before: Battle, after: Battle, cmd: Command) {
  const from = project(old, def),
    to = project(ses, def);
  if (from.mode !== "battle" || to.mode !== "battle") return render();
  stageFight({
    app,
    scene: fightOf(def, before, after, cmd),
    from: from.battle,
    to: to.battle,
    card: cmd.type === "play" ? cmd.card : null,
    strike: strikeOf(def.version, def.worldSeed, def.frame.medium.id),
    draw: render,
    skipped: () => {
      hushCues();
      cue(after.outcome === "won" ? "win" : after.outcome ? "lose" : "deal");
    },
  });
}
// Plays only right after the ending or on request; a loaded save opens the last page.
function playClosing() {
  const vm = project(ses, def);
  if (vm.mode !== "epilogue") return;
  const mine = reel(vm, () => {
    if (closing !== mine) return;
    closing = null;
    render();
  });
  closing = mine;
  render();
  mine.focus({ preventScroll: true });
}
const on: view.Handlers = {
  begin,
  roll: newSeed,
  load: async (slot) => {
    try {
      const raw = await readSlot(slot);
      if (!raw) return toast("保存がない");
      const save = parseSave(raw);
      // From the title, the automatic save is simply carried on.
      if (slot === "auto" && !playing) open(save);
      else replaceProgress(`${slotLabel(slot)}を読み込む`, () => open(save));
    } catch (e) {
      toast(e instanceof SaveError ? e.message : "保存を読み込めない");
    }
  },
  saves: () => showSaves(),
  cancel: toTitle,
  title: toTitle,
  another: () => generateWorld(newSeed(), null),
  menu: () => showMenu(ses.over ? "world" : "saves"),
  sound: () => showSound(),
  relations: () => showRelations(),
  toast,
  tab: (k) => {
    if (k === null) ui.side = false;
    else {
      ui.tab = k;
      ui.side = true;
    }
    render();
  },
  sheet: () => {
    ui.sheet = !ui.sheet;
    ui.side = false;
    render();
  },
  open: (target) => send({ type: "open", target }),
  quick: (target, action) => send({ type: "act", target, action }),
  close: () => send({ type: "close" }),
  trade: (id) => {
    ui.trade = id;
    render();
  },
  act: (action, offer) =>
    send({ type: "act", action, ...(offer ? { offer } : {}) }),
  offer: (accept) => send({ type: "offer", accept }),
  choose: (card) => send({ type: "choose", card }),
  respond: (option) => send({ type: "respond", option }),
  encounter: (action) => send({ type: "encounter", action }),
  fight: () => send({ type: "fight" }),
  withdraw: () => send({ type: "withdraw" }),
  play: (card) => send({ type: "play", card }),
  endTurn: () => send({ type: "endTurn" }),
  claim: () => send({ type: "claim" }),
  retry: () => send({ type: "retry" }),
  retreat: () => send({ type: "retreat" }),
  far: (p) =>
    toast(
      p.visited
        ? `${p.name}へは、隣の土地を伝って行く`
        : (p.barrier ?? `${p.name}までの道は、まだつながっていない`),
    ),
  ask: (x) =>
    x.warnings.length
      ? confirmBox(
          `${x.to}へ向かう`,
          [x.name, ...x.warnings].join("。"),
          "向かう",
          () => send({ type: "move", route: x.route }),
        )
      : send({ type: "move", route: x.route }),
  finalize: (e) =>
    confirmBox(
      "結末を見届ける",
      `「${e.title}」。この物語をここで結ぶ。`,
      "見届ける",
      () => send({ type: "finalize", ending: e.id }),
    ),
  disclose: () => {
    disclose = true;
    render();
  },
  replay: playClosing,
  update: () =>
    confirmBox(
      "新しい版へ切り替える",
      update?.lossy && Object.keys(slots).length
        ? "新しい版では、今ある保存も書き出したファイルも開けない。遊び終えてから切り替えることもできる。"
        : "ゲームを読み込み直す。今ある保存はそのまま使える。",
      "切り替える",
      acceptUpdate,
    ),
};
function open(s: LoadedSave) {
  def = s.definition;
  ses = s.session;
  enter();
  if (s.preBattle) toast("戦いの直前から再開した");
}

// --- Overlays ---
const closeOverlay = () => {
  overlay = under;
  under = null;
  render();
};
// What is lost once another game takes over the automatic save.
const losing = () =>
  playing
    ? "今の進行は失われる。残したいときは、先に「保存」の枠かファイルに残しておく。"
    : "「続きから」で再開できる進行は失われる。";
function replaceProgress(title: string, act: () => void) {
  if (playing || slots.auto) confirmBox(title, losing(), "読み込む", act);
  else act();
}
function confirmBox(title: string, text: string, yes: string, act: () => void) {
  under = overlay;
  overlay = () =>
    view.modal(
      title,
      [
        h("p", { class: "prose" }, text),
        h(
          "div",
          { class: "row" },
          h(
            "button",
            {
              class: "primary",
              onclick: () => {
                overlay = under = null;
                act();
              },
            },
            yes,
          ),
          h("button", { onclick: closeOverlay }, "やめる"),
        ),
      ],
      closeOverlay,
    );
  render();
}
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast("写し取った");
  } catch {
    under = overlay;
    overlay = () =>
      view.modal(
        "コピー",
        [
          h("p", {}, "次の文字を選んで写してください。"),
          h("input", {
            type: "text",
            readonly: true,
            value: text,
            onfocus: (e: FocusEvent) => (e.target as HTMLInputElement).select(),
          }),
        ],
        closeOverlay,
      );
    render();
  }
}
function showRelations() {
  overlay = () => {
    const vm = project(ses, def);
    return view.modal(
      "相関図",
      vm.mode === "field"
        ? [relationChart(vm, Math.min(576, innerWidth - 32))]
        : [],
      closeOverlay,
    );
  };
  render();
}
const openerOfSound = () => app.querySelector(".opener");
// Only the icon behind the panel changes; drawing everything again would interrupt the slider.
const refreshSoundButton = () =>
  openerOfSound()?.replaceWith(soundButton(on.sound));
function showSound() {
  overlay = () =>
    view.dropdown(
      "音量",
      // Before a world is chosen there is nothing to balance.
      soundPanel(
        refreshSoundButton,
        screen === "title" ? ["master"] : undefined,
      ),
      openerOfSound(),
      closeOverlay,
    );
  render();
}
const savesModel = () => ({
  slots,
  storageOk,
  playing,
  fighting: playing && Boolean(ses.battle),
});
const saving: SavesHandlers = {
  save: (slot) => {
    if (!slots[slot]) return store(slot);
    const back = overlay;
    confirmBox(
      `${slotLabel(slot)}に上書きする`,
      `「${slotText(slots, slot)}」の記録は消える。`,
      "上書きする",
      () => {
        overlay = back;
        render();
        store(slot);
      },
    );
  },
  load: (slot) => on.load(slot),
  exportFile: () => exportFile(),
  importFile: (e) => importFile(e),
};
async function store(slot: SlotName) {
  try {
    await writeSlot(slot, toSave(def, ses));
    toast("保存した");
  } catch {
    storageOk = false;
    toast("保存できなかった。書き出しを使ってほしい");
  }
  relist();
}
// The list is read again behind the open box, which is drawn afresh only if it is still there.
async function relist() {
  const box = overlay;
  await writing;
  await refreshSlots();
  if (box && overlay === box) render();
}
function restart(playSeed: number) {
  ses = start(def, playSeed);
  enter();
  autosave();
}
function showMenu(tab: MenuTab) {
  const link = `${location.origin}${location.pathname}${shareHash({ v: def.version, w: def.worldSeed, p: ses.playSeed })}`;
  overlay = () =>
    menuView(
      {
        ...savesModel(),
        tab,
        subtitle: def.subtitle,
        w: def.worldSeed,
        p: ses.playSeed,
        over: Boolean(ses.over),
        shareable: !hosted(),
      },
      () => soundPanel(refreshSoundButton),
      {
        ...saving,
        tab: (name) => {
          tab = name;
          render();
        },
        close: closeOverlay,
        title: () =>
          storageOk
            ? toTitle()
            : confirmBox("タイトルへ戻る", losing(), "戻る", toTitle),
        copyLink: () => copy(link),
        copySeeds: () => copy(`${def.worldSeed} / ${ses.playSeed}`),
        restart: () =>
          confirmBox("最初からやり直す", losing(), "やり直す", () =>
            restart(ses.playSeed),
          ),
        reroll: () =>
          confirmBox("運だけ変えてやり直す", losing(), "やり直す", () =>
            restart(newSeed()),
          ),
        otherWorld: () =>
          confirmBox(
            "別の世界で始める",
            `${losing()}プレイシードは今のまま引き継ぐ。`,
            "始める",
            () => generateWorld(newSeed(), ses.playSeed),
          ),
        laboratory: openLaboratory,
      },
    );
  render();
  relist();
}
function showSaves() {
  overlay = () =>
    view.modal("保存と読込", savesPane(savesModel(), saving), closeOverlay);
  render();
  relist();
}
async function exportFile() {
  const ok = await saveFile(
    `seisou-${def.worldSeed}-${ses.playSeed}.json`,
    JSON.stringify(toSave(def, ses)),
  );
  if (!ok) toast("書き出せなかった");
}
async function openLaboratory() {
  await writing;
  if (!hosted()) {
    window.open("debug.html", "_blank", "noopener");
    return;
  }
  const { openLab } = await import("./debug/debug.ts"); // the frame cannot open another tab
  overlay = null;
  screen = "lab";
  openLab(() => {
    screen = "game";
    render();
  });
}
async function importFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  if (f.size > 20e6) {
    toast("ファイルが大きすぎる");
    return;
  }
  try {
    const save = parseSave(await f.text());
    replaceProgress("ファイルから読み込む", () => {
      open(save);
      autosave();
    });
  } catch (x) {
    toast(x instanceof SaveError ? x.message : "読み込めないファイル");
  }
}

// --- Rendering ---
// How far the map has been dragged and zoomed. Forgotten when the player moves or the framing changes.
let pan: Pan & { key: string } = { key: "", x: 0, y: 0, zoom: 1 };
function showMap(canvas: HTMLCanvasElement, map: MapModel) {
  const frame = view.mapFrame(map, ui.sheet),
    svg = app.querySelector<SVGSVGElement>(".stage svg"),
    clear = app.querySelector(".stage .clear"),
    key = [
      def.worldSeed,
      map.places.find((p) => p.here)?.id,
      frame.x,
      frame.y,
      frame.w,
      frame.h,
    ].join();
  if (pan.key !== key) pan = { key, x: 0, y: 0, zoom: 1 };
  const draw = () => {
    const fitted = viewFrame(frame, pan),
      shown = clear
        ? spreadFrame(
            fitted,
            clear.getBoundingClientRect(),
            canvas.getBoundingClientRect(),
          )
        : fitted;
    svg?.setAttribute("viewBox", `${shown.x} ${shown.y} ${shown.w} ${shown.h}`);
    paintTerrain(canvas, map, def.visual, shown);
  };
  draw();
  if (!svg || !clear) return;
  const whole = view.mapFrame(map, false, true); // zooming out ends at half the size where every known place fits
  let queued = false;
  enableGestures(
    svg,
    clear,
    frame,
    Math.min(1, frame.w / whole.w, frame.h / whole.h) / 2,
    () => pan,
    (to) => {
      pan = { key, ...clampPan(map, frame, to) };
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        if (svg.isConnected) draw();
      });
    },
  );
}
function render() {
  const settle = watch(app);
  settle({ ...draw(), tab: `${ui.tab} ${ui.side}` });
}
let handWidth = 0; // the width of the window when the hand was last drawn
// Returns what is now on show.
function draw(): Omit<Place, "tab"> {
  stopFight();
  if (screen === "game") playMusic(def, sceneOf(ses));
  else playMusic(screen === "lab" ? null : sky);
  if (screen === "title")
    // Drawing the form again must not lose what was typed.
    for (const name of ["w", "p"] as const) {
      const field = app.querySelector<HTMLInputElement>(
        `.fields input[name="${name}"]`,
      );
      if (field) titleModel[name] = field.value;
    }
  if (closing) {
    // Putting the same element back would restart its fades.
    if (app.childNodes[0] !== closing) app.replaceChildren(closing);
    return { screen: "closing" };
  }
  const focus = document.activeElement?.closest?.(".pane")
    ? app.querySelector(".pane")?.scrollTop
    : null;
  const oldHand = app.querySelector<HTMLElement>(".hand"),
    hand = oldHand?.scrollLeft,
    // The hand never gets lower during a battle, however few cards are left. Another width starts afresh.
    room = handWidth === innerWidth ? oldHand?.offsetHeight : 0,
    sheet = app.querySelector(".sheet")?.scrollTop,
    box = app.querySelector(".dialog"),
    boxTop = box?.scrollTop,
    boxName = box?.getAttribute("aria-label"),
    body = app.querySelector(".menu-body"),
    bodyTop = body?.scrollTop,
    bodyTab = body?.getAttribute("data-tab");
  let node: HTMLElement;
  if (screen === "title")
    node = view.titleView(
      {
        ...titleModel,
        sky,
        canResume: Boolean(slots.auto),
        update: Boolean(update),
      },
      on,
    );
  else if (screen === "loading")
    node = view.loadingView(
      loading,
      on,
      app.querySelector<SVGElement>(".chart"),
    );
  else if (screen === "failure") node = view.failureView(failure, on);
  else {
    const vm = project(ses, def, { disclose });
    node =
      vm.mode === "battle"
        ? view.battleView(vm, on)
        : vm.mode === "epilogue"
          ? view.epilogueView(vm, on)
          : view.fieldView(vm, ui, on);
    const d = vm.mode === "field" ? view.dialog(vm, ui, on) : null;
    app.replaceChildren(
      node,
      ...(d ? [d] : []),
      ...(overlay ? [overlay()] : []),
    );
    const canvas = app.querySelector("canvas");
    if (canvas && vm.mode !== "battle") showMap(canvas, vm.map);
    const restore = (
      q: string,
      side: "scrollTop" | "scrollLeft",
      at: number | null | undefined,
    ) => {
      const el = app.querySelector(q);
      if (at && el) el[side] = at;
    };
    restore(".pane", "scrollTop", focus);
    const newHand = app.querySelector<HTMLElement>(".hand");
    if (newHand && room) newHand.style.minHeight = `${room}px`;
    handWidth = innerWidth;
    restore(".hand", "scrollLeft", hand);
    restore(".sheet", "scrollTop", sheet);
    // The same box drawn again keeps its place; a new one starts at the top.
    if (app.querySelector(".dialog")?.getAttribute("aria-label") === boxName)
      restore(".dialog", "scrollTop", boxTop);
    if (app.querySelector(".menu-body")?.getAttribute("data-tab") === bodyTab)
      restore(".menu-body", "scrollTop", bodyTop);
    const boxes = app.querySelectorAll<HTMLElement>(".dialog");
    if (boxes.length) {
      const b = boxes[boxes.length - 1];
      b.tabIndex = -1;
      b.focus({ preventScroll: true });
    }
    return {
      screen: vm.mode,
      hold:
        vm.mode === "field"
          ? {
              run: `${def.worldSeed} ${ses.playSeed}`,
              coin: vm.hero.coin?.n ?? 0,
              items: vm.items.map((i) => i.name).join(),
            }
          : undefined,
    };
  }
  app.replaceChildren(node, ...(overlay ? [overlay()] : []));
  return { screen };
}
let lastWidth = globalThis.innerWidth; // a phone keyboard changes only the height and must not disturb typing
addEventListener("resize", () => {
  if (innerWidth === lastWidth) return;
  lastWidth = innerWidth;
  // An open panel hangs from a button that has just moved.
  if (screen === "game" || (screen === "title" && overlay)) render();
});
addEventListener("pointerdown", unlock, { passive: true });
addEventListener("pointerup", refuse, { passive: true });
// Safari on phones shows a button as pressed only when somebody listens for touches.
addEventListener("touchstart", () => {}, { passive: true });
addEventListener("keydown", (e) => {
  unlock();
  if (e.key === "Escape" && overlay) closeOverlay();
});

loadSound();
(async () => {
  const shared = parseShare(location.hash);
  await refreshSlots();
  if (shared) {
    const old = shared.v !== null && Number(shared.v) !== GENERATOR_VERSION;
    titleModel = {
      w: shared.w,
      p: shared.p ?? "",
      warning: old
        ? `この共有URLは第${shared.v}版のもの。今は第${GENERATOR_VERSION}版なので、同じ世界になるとは限らない。このまま現行版で新しく生成できる。`
        : null,
      error:
        parseSeed(shared.w) === null ? "共有URLのシードが正しくない" : null,
    };
  }
  render();
  if (!hosted())
    installApp((found) => {
      update = found;
      // Drawing the title again would take the keyboard away from somebody typing a seed.
      if (screen === "title" && document.activeElement?.tagName !== "INPUT")
        render();
    });
})();
