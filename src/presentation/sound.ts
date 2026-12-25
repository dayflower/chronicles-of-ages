// Volume of music and cues: the settings, kept on the device, and the controls for them.
import { cue, setCueVolume, unlock } from "./audio.ts";
import { h } from "./dom.ts";
import { setMusicVolume } from "./music.ts";

interface Channel {
  level: number; // 0 to 1, as shown on the slider
  muted: boolean;
}
const CHANNELS = ["master", "music", "cues"] as const;
export type ChannelName = (typeof CHANNELS)[number];
export type SoundSettings = Record<ChannelName, Channel>;
const LABEL: Record<ChannelName, string> = {
  master: "全体",
  music: "音楽",
  cues: "効果音",
};
// The master only turns things down; the other two can go either way.
const USUAL: Record<ChannelName, number> = { master: 1, music: 0.5, cues: 0.5 };
const KEY = "seisou-sound";

// Anything missing or unreadable falls back to the usual level.
export function parseSound(text: string | null): SoundSettings {
  let saved: Partial<Record<ChannelName, Partial<Channel>>> = {};
  try {
    saved = JSON.parse(text ?? "{}") ?? {};
  } catch {
    /* damaged settings are not worth a message */
  }
  const channel = (name: ChannelName): Channel => {
    const level = saved[name]?.level;
    return {
      level:
        typeof level === "number" && level >= 0 && level <= 1
          ? level
          : USUAL[name],
      muted: saved[name]?.muted === true,
    };
  };
  return {
    master: channel("master"),
    music: channel("music"),
    cues: channel("cues"),
  };
}
const silent = (c: Channel) => c.muted || c.level === 0;

let settings = parseSound(null);
function apply() {
  const own = (c: Channel) => (silent(c) ? 0 : c.level),
    volume = (c: Channel) => own(settings.master) * own(c);
  // Music plays all the time and the cues only now and then, so it stays behind them.
  setMusicVolume(volume(settings.music) * 0.75);
  setCueVolume(volume(settings.cues) * 2);
}
export function loadSound() {
  try {
    settings = parseSound(localStorage.getItem(KEY));
  } catch {
    /* embedded pages may refuse */
  }
  apply();
}
function save() {
  apply();
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* the choice then lasts until the page is closed */
  }
}

const icon = (off: boolean) =>
  h(
    "svg",
    { viewBox: "0 0 24 24", "aria-hidden": "true" },
    h("path", { class: "body", d: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" }),
    h("path", {
      d: off
        ? "M16 9.5l5 5M21 9.5l-5 5"
        : "M15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11",
    }),
  );
// Opens the panel. Crossed out only when nothing at all can be heard.
export const soundButton = (onclick: () => void) =>
  h(
    "button",
    { class: "speaker opener", "aria-label": "音量", title: "音量", onclick },
    icon(
      silent(settings.master) ||
        (silent(settings.music) && silent(settings.cues)),
    ),
  );

// `changed` is called after each change. The controls update in place, so that a slider keeps hold of the finger.
export const soundPanel = (
  changed: () => void,
  names: readonly ChannelName[] = CHANNELS,
) =>
  names.map((name) => {
    const c = settings[name];
    const slider = h("input", {
      type: "range",
      min: 0,
      max: 100,
      value: Math.round(c.level * 100),
      "aria-label": `${LABEL[name]}の音量`,
      oninput: () => {
        c.level = Number(slider.value) / 100;
        c.muted = false;
        update();
      },
      // Let the new loudness be heard once the slider is let go.
      onchange: () => {
        if (name !== "music") sample();
      },
    });
    const sample = () => {
      unlock();
      cue("change");
    };
    const mute = h("button", {
      class: "speaker",
      onclick: () => {
        c.muted = !silent(c);
        if (!c.muted && c.level === 0) {
          c.level = USUAL[name];
          slider.value = String(c.level * 100);
        }
        update();
        if (name !== "music") sample();
      },
    });
    const draw = () => {
      const off = silent(c);
      mute.replaceChildren(icon(off));
      mute.setAttribute("aria-pressed", String(off));
      mute.setAttribute("aria-label", `${LABEL[name]}を消す`);
    };
    const update = () => {
      save();
      draw();
      changed();
    };
    draw();
    return h(
      "div",
      { class: "volume" },
      mute,
      h("span", {}, LABEL[name]),
      slider,
    );
  });
