// Tiny element builder. Strings always become text nodes, never markup.
type Child = Node | string | number | boolean | null | undefined;
export type Children = Child | readonly Children[];
// biome-ignore lint/suspicious/noExplicitAny: each event name has its own event type
type Handler = (e: any) => unknown;
export type Attrs = { [K in `on${string}`]?: Handler } & {
  style?: Record<string, string | number>;
  [name: string]: unknown;
};

const flatten = (list: readonly Children[]): Child[] =>
  list.flatMap((c) => (Array.isArray(c) ? flatten(c) : [c as Child]));

const SVG = new Set([
  "svg",
  "path",
  "circle",
  "clipPath",
  "g",
  "line",
  "text",
  "rect",
  "polygon",
  "ellipse",
  "title",
  "polyline",
  "radialGradient",
  "stop",
]);
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs,
  ...children: Children[]
): HTMLElementTagNameMap[K];
export function h(
  tag: string,
  attrs?: Attrs,
  ...children: Children[]
): HTMLElement | SVGElement;
export function h(
  tag: string,
  attrs?: Attrs,
  ...children: Children[]
): HTMLElement | SVGElement {
  const el: HTMLElement | SVGElement = SVG.has(tag)
    ? document.createElementNS("http://www.w3.org/2000/svg", tag)
    : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v as Handler);
    else if (k === "style" && typeof v === "object")
      for (const [p, x] of Object.entries(v as Record<string, string | number>))
        el.style.setProperty(p, String(x));
    else if (k === "value") (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  el.append(
    ...flatten(children)
      .filter((c) => c !== null && c !== undefined && c !== false)
      .map((c) => (c instanceof Node ? c : document.createTextNode(String(c)))),
  );
  return el;
}
