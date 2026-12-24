// Seeded randomness contract: FNV-1a over the JSON of typed arguments, then Mulberry32.
const encoder = new TextEncoder();

export function derive(...args) {
  let h = 2166136261;
  for (const byte of encoder.encode(JSON.stringify(args))) h = Math.imul(h ^ byte, 16777619) >>> 0;
  return h >>> 0;
}

export class Rng {
  constructor(state) { this.state = state >>> 0; }
  next() {
    this.state = (this.state + 0x6D2B79F5) >>> 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(n) { return Math.floor(this.next() * n); }
  range(lo, hi) { return lo + this.int(hi - lo + 1); }
  chance(p) { return this.next() < p; }
  pick(list) { return list[this.int(list.length)]; }
  weighted(list, weightOf) {
    const weights = list.map((x) => Math.max(0, weightOf(x)));
    const total = weights.reduce((a, b) => a + b, 0);
    if (total <= 0) return list[this.int(list.length)];
    let r = this.next() * total;
    for (let i = 0; i < list.length; i++) { r -= weights[i]; if (r < 0) return list[i]; }
    return list[list.length - 1];
  }
  shuffle(list) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = this.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  sample(list, n) { return this.shuffle(list).slice(0, n); }
}

export const stream = (...args) => new Rng(derive(...args));

// Accepts decimal integers in the unsigned 32-bit range. Returns null when invalid.
export function parseSeed(text) {
  const s = String(text).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n <= 4294967295 ? n : null;
}

export const compareIds = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

// Key-order independent serialization, used for state comparison and signatures.
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).filter((k) => value[k] !== undefined).sort(compareIds)
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}
