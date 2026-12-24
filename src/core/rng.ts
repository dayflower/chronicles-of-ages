// Seeded randomness contract: FNV-1a over the JSON of typed arguments, then Mulberry32.
const encoder = new TextEncoder();

export function derive(...args: unknown[]) {
  let h = 2166136261;
  for (const byte of encoder.encode(JSON.stringify(args)))
    h = Math.imul(h ^ byte, 16777619) >>> 0;
  return h >>> 0;
}

export class Rng {
  state: number;
  constructor(state: number) {
    this.state = state >>> 0;
  }
  next() {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n: number) {
    return Math.floor(this.next() * n);
  }
  range(lo: number, hi: number) {
    return lo + this.int(hi - lo + 1);
  }
  chance(p: number) {
    return this.next() < p;
  }
  pick<T>(list: readonly T[]): T {
    return list[this.int(list.length)];
  }
  weighted<T>(list: readonly T[], weightOf: (x: T) => number): T {
    const weights = list.map((x) => Math.max(0, weightOf(x)));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return list[this.int(list.length)];
    let r = this.next() * total;
    for (let i = 0; i < list.length; i++) {
      r -= weights[i];
      if (r < 0) return list[i];
    }
    return list[list.length - 1];
  }
  shuffle<T>(list: readonly T[]): T[] {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = this.int(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  sample<T>(list: readonly T[], n: number): T[] {
    return this.shuffle(list).slice(0, n);
  }
}

export const stream = (...args: unknown[]) => new Rng(derive(...args));

// Accepts decimal integers in the unsigned 32-bit range. Returns null when invalid.
export function parseSeed(text: unknown) {
  const s = String(text).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n <= 4294967295 ? n : null;
}

export const compareIds = (a: string, b: string) =>
  a < b ? -1 : a > b ? 1 : 0;

// Key-order independent serialization, used for state comparison and signatures.
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o)
      .filter((k) => o[k] !== undefined)
      .sort(compareIds)
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}
