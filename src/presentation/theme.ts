// Palette and patterns per world, with contrast corrected after synthesis.
import type { Visual } from "../types.ts";
export type Hsl = [hue: number, saturation: number, lightness: number];
type Rgb = [number, number, number];
export function hslToRgb(hue: number, s: number, l: number): Rgb {
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}
const lum = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((c) =>
    c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: Hsl, b: Hsl) => {
  const [x, y] = [lum(hslToRgb(...a)), lum(hslToRgb(...b))].sort(
    (p, q) => q - p,
  );
  return (x + 0.05) / (y + 0.05);
};
export function readable(color: Hsl, against: Hsl, ratio: number): Hsl {
  let [hue, s, l] = color;
  const up = lum(hslToRgb(...against)) < 0.3;
  for (let i = 0; i < 60 && contrast([hue, s, l], against) < ratio; i++)
    l = Math.min(0.98, Math.max(0.04, l + (up ? 0.015 : -0.015)));
  return [hue, s, l];
}
export const css = ([hue, s, l]: Hsl, alpha = 1) =>
  `hsl(${hue.toFixed(0)} ${(s * 100).toFixed(1)}% ${(l * 100).toFixed(1)}% / ${alpha})`;
export function palette(
  v: Pick<Visual, "hue" | "accent" | "light" | "glow" | "ground" | "gap">,
) {
  const s = 0.14 + v.glow * 0.2,
    light = v.light;
  const bg: Hsl = [v.hue, s, light ? 0.9 : 0.1],
    panel: Hsl = [v.hue, s * 0.9, light ? 0.95 : 0.145],
    raise: Hsl = [v.hue, s * 0.8, light ? 0.985 : 0.2];
  const ground: Hsl = [v.ground.hue, v.ground.sat, light ? 0.9 : 0.23],
    gap: Hsl = [v.gap.hue, v.gap.sat, light ? 0.79 : 0.13],
    edge: Hsl = [v.ground.hue, v.ground.sat, light ? 0.55 : 0.42];
  // Text and lines sit on any of these, so correct against the one closest to them.
  const worst = [bg, panel, raise, ground, gap].reduce((a, b) =>
    // biome-ignore lint/performance/noAccumulatingSpread: passes three colour channels as arguments, nothing accumulates
    lum(hslToRgb(...a)) < lum(hslToRgb(...b)) === light ? a : b,
  );
  const accent = readable([v.accent, 0.62, light ? 0.36 : 0.66], worst, 4.8);
  return {
    bg,
    panel,
    raise,
    ground,
    gap,
    edge,
    line: [v.hue, s * 0.7, light ? 0.62 : 0.38] as Hsl,
    ink: readable([v.hue, 0.12, light ? 0.13 : 0.93], worst, 10),
    dim: readable([v.hue, 0.1, light ? 0.36 : 0.7], worst, 5),
    accent,
    "on-accent": readable([v.accent, 0.4, light ? 0.97 : 0.08], accent, 4.6),
    mark: readable(
      [(v.accent + 160) % 360, 0.45, light ? 0.32 : 0.72],
      worst,
      4.8,
    ),
    bad: readable([8, 0.65, light ? 0.4 : 0.72], worst, 4.8),
    blight: readable([212, 0.7, light ? 0.4 : 0.7], worst, 4.8),
    good: readable([130, 0.35, light ? 0.3 : 0.7], worst, 4.8),
  };
}
// Every property that follows from the colours alone.
export function themeVars(
  v: Parameters<typeof palette>[0],
): Record<string, string> {
  // Lightness of portraits: card and silhouette, then the same for the sunken look of shades.
  const lightness = v.light
    ? { card: 0.86, figure: 0.56, "shade-card": 0.7, shade: 0.5 }
    : { card: 0.34, figure: 0.7, "shade-card": 0.42, shade: 0.24 };
  return {
    ...Object.fromEntries(
      Object.entries(palette(v)).map(([k, c]) => [`--${k}`, css(c)]),
    ),
    ...Object.fromEntries(
      Object.entries(lightness).map(([k, l]) => [`--${k}-l`, String(l)]),
    ),
    "color-scheme": v.light ? "light" : "dark",
  };
}
export function applyTheme(v: Visual) {
  const root = document.documentElement.style;
  for (const [k, x] of Object.entries(themeVars(v))) root.setProperty(k, x);
  const c = encodeURIComponent(css([v.accent, 0.4, 0.5]));
  const w = Math.round(14 + v.geometry * 16),
    shapes = [
      `<path d='M0 ${w}L${w} 0'/>`,
      `<circle cx='${w / 2}' cy='${w / 2}' r='${w / 5}'/>`,
      `<path d='M0 ${w / 2}H${w}M${w / 2} 0V${w}'/>`,
      `<path d='M0 ${w / 2}Q${w / 4} 0 ${w / 2} ${w / 2}T${w} ${w / 2}'/>`,
    ][v.ornament];
  root.setProperty(
    "--pattern",
    `url("data:image/svg+xml,${`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${w}' fill='none' stroke='`.replace(/</g, "%3C").replace(/>/g, "%3E")}${c}${`' stroke-opacity='.13'>${shapes}</svg>`.replace(/</g, "%3C").replace(/>/g, "%3E")}")`,
  );
}
export function clearTheme() {
  document.documentElement.removeAttribute("style");
}
