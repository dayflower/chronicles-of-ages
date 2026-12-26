// Lets screens, dialogs and panels come and go. Drawing replaces every element at once, so this compares
// what was on show before with what is there now, and moves only what is new or gone.
import { calm, canStage } from "./fight.ts";

export interface Place {
  screen: string;
  tab: string; // the open tab of the side panel
  hold?: Hold; // only on the map
}
interface Hold {
  run: string; // which game this is; loading another one is no gain or loss
  coin: number;
  items: string;
}
interface Box {
  veil: HTMLElement;
  name: string;
  top: number; // how far it was scrolled; an element taken off the page forgets it
}

const IN = "cubic-bezier(0.2, 0.9, 0.3, 1)";
const OUT = 130, // ms
  TALLY = 1300;
let last: Place | null = null,
  held: Hold | null = null; // what the player has been shown to own

const boxes = (app: HTMLElement): Box[] =>
  [...app.querySelectorAll<HTMLElement>(".veil")].map((veil) => {
    const box = veil.querySelector(".dialog");
    return {
      veil,
      name: box?.getAttribute("aria-label") ?? "",
      top: box?.scrollTop ?? 0,
    };
  });
const sheetOf = (app: HTMLElement) =>
  app.querySelector<HTMLElement>(".sheet")?.getAttribute("aria-label");
const rise = (el: Element | null | undefined, px: number, ms: number) =>
  el?.animate([{ opacity: 0, translate: `0 ${px}px` }, {}], {
    duration: ms,
    easing: IN,
  });
const fade = (el: Element | null | undefined, ms: number) =>
  el?.animate([{ opacity: 0 }, {}], { duration: ms, easing: "ease-out" });
const shrunk = (veil: Element): Keyframe =>
  veil.classList.contains("drop")
    ? { opacity: 0, scale: 0.92 }
    : { opacity: 0, translate: "0 14px" };

// The old box stays for a moment as a picture that cannot be touched or found by the game.
function leave({ veil, top }: Box) {
  veil.inert = true;
  veil.style.pointerEvents = "none";
  document.body.append(veil);
  const box = veil.querySelector(".dialog");
  if (box) box.scrollTop = top;
  const timing = {
    duration: OUT,
    easing: "ease-in",
    fill: "forwards",
  } as const;
  box?.animate([{}, shrunk(veil)], timing);
  veil.animate([{}, { opacity: 0 }], timing);
  // A timer, because a page in the background does not report the end of an animation.
  setTimeout(() => veil.remove(), OUT);
}

const moving = () => canStage() && !calm();
export function nudge(el: Element | null) {
  if (moving())
    el?.animate(
      [{ scale: 1 }, { scale: 1.12, offset: 0.35 }, { scale: 0.98 }, {}],
      { duration: 320, easing: "ease-out" },
    );
}
// A button that cannot be used shakes its head. Scrolling from it ends in a cancelled pointer and does nothing.
export function refuse(e: Event) {
  const el = (e.target as Element | null)?.closest?.("button:disabled");
  if (el && moving())
    el.animate(
      ["0", "-4px", "4px", "-3px", "2px", "0"].map((translate) => ({
        translate,
      })),
      { duration: 260, easing: "ease-out" },
    );
}
function tally(app: HTMLElement, now: Hold) {
  const before = held;
  // Behind a dialog nobody would see it; it waits until the last one closes.
  if (before?.run === now.run && app.querySelector(".veil")) return;
  held = now;
  if (before?.run !== now.run) return;
  if (before.items !== now.items)
    for (const b of app.querySelectorAll('[data-tab="items"]')) nudge(b);
  const purse = app.querySelector(".purse"),
    gain = now.coin - before.coin;
  if (!purse || !gain) return;
  nudge(purse);
  const at = purse.getBoundingClientRect(),
    note = document.createElement("span");
  note.className = `tally ${gain > 0 ? "good" : "bad"}`;
  note.ariaHidden = "true";
  note.textContent = gain > 0 ? `＋${gain}` : `−${-gain}`;
  note.style.left = `${at.left + at.width / 2}px`;
  note.style.top = `${at.bottom + 4}px`;
  document.body.append(note);
  note.animate(
    [
      { opacity: 0, translate: "-50% -10px" },
      { opacity: 1, translate: "-50% 0", offset: 0.15 },
      { opacity: 1, translate: "-50% 0", offset: 0.7 },
      { opacity: 0, translate: "-50% 6px" },
    ],
    { duration: TALLY, fill: "forwards", easing: "ease-out" },
  );
  setTimeout(() => note.remove(), TALLY);
}

// Call before drawing, and the result after it.
export function watch(app: HTMLElement): (now: Place) => void {
  if (!moving())
    return (now) => {
      last = now;
      held = now.hold ?? held;
    };
  const old = boxes(app),
    sheet = sheetOf(app);
  return (now) => {
    const before = last,
      fresh = boxes(app);
    last = now;
    if (now.hold) tally(app, now.hold);
    if (before?.screen !== now.screen) {
      // The star chart runs on from the title into the loading screen, and the closing sequence has its own fades.
      if (before && now.screen !== "loading" && now.screen !== "closing")
        fade(app.querySelector("main"), 240);
      return;
    }
    for (const { veil, name } of fresh) {
      if (old.some((o) => o.name === name)) continue;
      const box = veil.querySelector(".dialog");
      box?.animate([shrunk(veil), {}], { duration: 200, easing: IN });
      // When one box follows another, the shade behind them stays.
      if (fresh.length > old.length) fade(veil, 160);
    }
    if (fresh.length < old.length)
      for (const o of old) if (!fresh.some((f) => f.name === o.name)) leave(o);
    if (sheetOf(app) !== sheet) rise(app.querySelector(".sheet"), 14, 220);
    if (before.tab !== now.tab) rise(app.querySelector(".pane"), 8, 180);
  };
}
