// Save slots in IndexedDB with an in-memory fallback that the UI reports as unavailable.

import { checkExpr } from "../core/expr.ts";
import { RELATIONS } from "../core/state.ts";
import { GENERATOR_VERSION, SCHEMA_VERSION } from "../core/version.ts";
import type { Definition, RelationType, SaveData, Session } from "../types.ts";

export type SlotName = "auto" | "slot1" | "slot2" | "slot3";
export interface SlotSummary {
  subtitle?: string;
  w?: number;
  p?: number;
  moves?: number;
  version?: number;
  over: boolean;
}
export const SLOTS: SlotName[] = ["auto", "slot1", "slot2", "slot3"];
const DB = "chronicles-of-ages",
  STORE = "saves";
const open = () =>
  new Promise<IDBDatabase>((res, rej) => {
    const q = indexedDB.open(DB, 1);
    q.onupgradeneeded = () => q.result.createObjectStore(STORE);
    q.onsuccess = () => res(q.result);
    q.onerror = () => rej(q.error);
    q.onblocked = () => rej(new Error("blocked"));
  });
async function run<T>(
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((res, rej) => {
      const t = db.transaction(STORE, mode),
        q = fn(t.objectStore(STORE));
      t.oncomplete = () => res(q.result);
      t.onerror = t.onabort = () => rej(t.error ?? new Error("aborted"));
    });
  } finally {
    db.close();
  }
}
export const writeSlot = (slot: SlotName, save: SaveData) =>
  run("readwrite", (s) => s.put(save, slot));
// Asks the browser not to evict the saves when space runs short. It may refuse, and some ask the player.
export async function keepSaves() {
  try {
    if (!(await navigator.storage.persisted()))
      await navigator.storage.persist();
  } catch {
    /* unsupported, or not a secure page */
  }
}
export const readSlot = (slot: SlotName) =>
  run<SaveData | undefined>("readonly", (s) => s.get(slot));
export async function listSlots() {
  const out: Partial<Record<SlotName, SlotSummary>> = {};
  for (const k of SLOTS) {
    const v = await readSlot(k);
    if (v) out[k] = summary(v);
  }
  return out;
}
export const summary = (v: SaveData): SlotSummary => ({
  subtitle: v.definition?.subtitle,
  w: v.session?.worldSeed,
  p: v.session?.playSeed,
  moves: v.session?.stats?.moves,
  version: v.generatorVersion,
  over: Boolean(v.session?.over),
});

// Combat is never stored: a save made during a fight resumes right before it.
export function toSave(definition: Definition, session: Session): SaveData {
  return {
    schemaVersion: SCHEMA_VERSION,
    generatorVersion: GENERATOR_VERSION,
    worldSeed: definition.worldSeed,
    playSeed: session.playSeed,
    preBattle: Boolean(session.battle),
    definition,
    session: { ...session, battle: null },
  };
}

const OPS = [
  "set",
  "add",
  "link",
  "move",
  "unlink",
  "feel",
  "create",
  "retire",
  "reveal",
];
export class SaveError extends Error {}
export interface LoadedSave {
  definition: Definition;
  session: Session;
  preBattle: boolean;
}
// The checks below look at whatever the file contains, so nothing may be assumed about its shape.
// biome-ignore lint/suspicious/noExplicitAny: untrusted JSON is inspected field by field
type Untrusted = any;
export function parseSave(text: unknown): LoadedSave {
  let v: Untrusted;
  try {
    v = typeof text === "string" ? JSON.parse(text) : structuredClone(text);
  } catch {
    throw new SaveError("JSONとして読み取れません");
  }
  const bad: (why: string) => never = (why) => {
    throw new SaveError(why);
  };
  if (!v || typeof v !== "object") bad("保存データではありません");
  if (
    v.schemaVersion !== SCHEMA_VERSION ||
    v.generatorVersion !== GENERATOR_VERSION
  )
    bad("版が異なるため読み込めません");
  const { definition: d, session: s } = v;
  if (!d || !s || typeof d !== "object" || typeof s !== "object")
    bad("保存内容が欠けています");
  const depth = (x: Untrusted, n: number) => {
    if (n > 40) bad("入れ子が深すぎます");
    if (
      typeof x === "number" &&
      (!Number.isFinite(x) || Math.abs(x) > 4294967295)
    )
      bad("数値が範囲外です");
    if (x && typeof x === "object")
      for (const k of Object.keys(x)) {
        if (k === "__proto__") bad("不正なキーです");
        depth(x[k], n + 1);
      }
  };
  depth(v, 0);
  if (s.worldSeed !== d.worldSeed || s.generatorVersion !== d.version)
    bad("世界と進行が一致しません");
  for (const S of [d.initial, s.S]) {
    if (!S?.ents || !S?.rels) bad("世界の状態が欠けています");
    for (const [id, e] of Object.entries<Untrusted>(S.ents)) {
      if (
        e.id !== id ||
        typeof e.kind !== "string" ||
        !e.props ||
        typeof e.props !== "object" ||
        !Array.isArray(e.tags)
      )
        bad(`実体 ${id} が壊れています`);
      try {
        if (e.req) checkExpr(e.req, S);
        if (e.drive) checkExpr(e.drive, S);
        for (const x of e.values ?? []) checkExpr(x.desired, S);
      } catch {
        bad(`実体 ${id} の条件が不正です`);
      }
    }
    const single = new Set();
    for (const [id, r] of Object.entries<Untrusted>(S.rels)) {
      const spec = Object.hasOwn(RELATIONS, r.type)
        ? RELATIONS[r.type as RelationType]
        : null;
      if (
        !spec ||
        id !== `${r.type}:${r.from}>${r.to}` ||
        r.id !== id ||
        !S.ents[r.from] ||
        !S.ents[r.to]
      )
        bad(`関係 ${id} が不正です`);
      if (
        !spec.from.includes(S.ents[r.from].kind) ||
        !spec.to.includes(S.ents[r.to].kind)
      )
        bad(`関係 ${id} の型が不正です`);
      if (spec.single) {
        const k = `${r.type}|${r.from}`;
        if (single.has(k)) bad(`関係 ${id} が重複しています`);
        single.add(k);
      }
    }
  }
  if (
    !s.S.ents[d.hero] ||
    !Array.isArray(s.deck) ||
    !Array.isArray(s.history) ||
    !Array.isArray(s.endings) ||
    !Array.isArray(s.commands)
  )
    bad("進行データが欠けています");
  if (
    s.heard !== undefined &&
    (!s.heard ||
      typeof s.heard !== "object" ||
      Object.entries<Untrusted>(s.heard).some(
        ([p, h]) =>
          s.S.ents[p]?.kind !== "person" ||
          typeof h?.wish !== "string" ||
          typeof h.done !== "boolean",
      ))
  )
    bad("聞いた願いの記録が不正です");
  const ids = new Set();
  for (const c of s.deck) {
    if (
      ids.has(c.id) ||
      !Object.hasOwn(d.cards ?? {}, c.defId) ||
      !Number.isInteger(c.numericUpgrades) ||
      c.numericUpgrades < 0 ||
      c.numericUpgrades > 3
    )
      bad("山札が不正です");
    ids.add(c.id);
  }
  try {
    for (const e of s.endings) checkExpr(e.condition, s.S);
  } catch {
    bad("結末の条件が不正です");
  }
  const ops = (x: Untrusted) => {
    if (!x || typeof x !== "object") return;
    if (Array.isArray(x.ops))
      for (const o of x.ops)
        if (!OPS.includes(o?.op)) bad("許可されていない操作が含まれています");
    Object.values(x).forEach(ops);
  };
  ops(s.pending);
  ops(s.queue);
  for (const n of Object.values<Untrusted>(s.counters ?? {}))
    if (!Number.isInteger(n) || n < 0) bad("連番が不正です");
  s.battle = null;
  return { definition: d, session: s, preBattle: Boolean(v.preBattle) };
}

export function parseShare(hash: string) {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  return q.has("w")
    ? { v: q.get("v"), w: q.get("w") ?? "", p: q.get("p") }
    : null;
}
export const shareHash = ({ v, w, p }: { v: number; w: number; p: number }) =>
  `#v=${v}&w=${w}&p=${p}`;
